"""Networked game rooms.

The server only keeps an ordered list of events (join, leave, start, word or chess move, give up,
draw offer, chat, reaction) and enough information to list the open rooms.
Each browser replays that list with logic.js or chess-logic.js, so everyone always sees the same game.
"""
import json
import random
import re
import secrets
import threading
import time
import unicodedata

MAX_MEMBERS = 8
CHESS_MEMBERS = 2
CHESS_ONLY = ("move", "draw", "flag", "pause", "resume", "undo")
MAX_MINUTES = 180  # chess clock of one side, 0 for no limit
MAX_ROOMS = 50
SEATS = {"words": MAX_MEMBERS, "chess": CHESS_MEMBERS}  # a room is for one of these games
SQUARE = re.compile("[a-h][1-8]")
PROMOTIONS = ("q", "r", "b", "n")
MEMBER_TIMEOUT = 75  # seconds; a background tab may poll only once a minute
ROOM_TIMEOUT = 600
AWAY_GRACE = 5  # seconds to come back after the page is closed (enough for a reload), then the player loses
CODE_CHARS = "ABCDEGHKLMNPQRSTUVXY"
CHAT_LENGTH = 200
CHAT_GAP = 0.5  # seconds between two messages from one person
MAX_CHAT = 5000  # per room, so the event list cannot grow forever
EMOTIONS = ("clap", "laugh", "angry", "cry", "wow", "love")
THROWS = ("tomato", "egg", "snowball", "flower", "shoe")  # must be thrown at another player
MAX_REACTIONS = 1000


class RoomError(Exception):
    def __init__(self, status):
        super().__init__(status)
        self.status = status


def clean_word(word):
    """Normalize a 2-syllable word, returning None if it is invalid."""
    if not isinstance(word, str) or len(word) > 40:
        return None
    parts = unicodedata.normalize("NFC", word).lower().split()
    return " ".join(parts) if len(parts) == 2 and all(p.isalpha() for p in parts) else None


def clean_message(text):
    """Collapse to one line and truncate, returning None if nothing is left."""
    if not isinstance(text, str):
        return None
    text = text.encode("utf-8", "ignore").decode("utf-8")  # drop broken characters that would stop the server from sending it back
    return " ".join(text.split())[:CHAT_LENGTH] or None


def clean_name(name):
    """A player must give a name. Raises 400 if nothing is left of it."""
    name = (clean_message(name) or "")[:20].strip()
    if not name:
        raise RoomError(400)
    return name


class Rooms:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Lock()
        self.rooms = {}

    def create(self, name, game="words"):
        name = clean_name(name)  # before the room exists, so a refused request leaves nothing behind
        if game not in SEATS:
            raise RoomError(400)
        with self.lock:
            now = self.clock()
            self.rooms = {c: r for c, r in self.rooms.items() if now - r["seen"] < ROOM_TIMEOUT}
            if sum(not r.get("closed") for r in self.rooms.values()) >= MAX_ROOMS:
                raise RoomError(503)
            code = None
            while code is None or code in self.rooms:
                code = "".join(secrets.choice(CODE_CHARS) for _ in range(4))
            self.rooms[code] = {"events": [], "members": {}, "next_id": 1, "seen": now, "playing": False,
                                "game": game}
            return self._add(code, name)

    def join(self, code, name, game="words"):
        name = clean_name(name)
        with self.lock:
            room = self._room(code)
            if room.get("game", "words") != game:
                raise RoomError(422)
            self._drop_silent(room)
            room = self._room(code)  # the host was just removed, so the room is closed
            if len(room["members"]) >= SEATS[game]:
                raise RoomError(409)
            return self._add(code, name)

    def dump(self):
        """The whole state, kept across a restart. Call while holding self.lock."""
        return json.dumps(self.rooms)

    def restore(self, data):
        with self.lock:
            now = self.clock()
            self.rooms = json.loads(data)
            for room in self.rooms.values():
                room["seen"] = now  # restart time does not count as being away
                for member in room["members"].values():
                    member["seen"] = now

    def listing(self):
        """Rooms that still have people, newest first."""
        with self.lock:
            result = []
            for code, room in reversed(self.rooms.items()):
                self._drop_silent(room)
                members = list(room["members"].values())
                if members:
                    game = room.get("game", "words")
                    result.append({"code": code, "game": game, "host": members[0]["name"],
                                   "players": len(members), "max": SEATS[game],
                                   "full": len(members) >= SEATS[game],
                                   "playing": room["playing"] and len(members) > 1})
            return result

    def events(self, code, token, since):
        with self.lock:
            room = self._room(code)
            self._member(room, token)
            self._drop_silent(room)
            return self._room(code)["events"][max(0, since):]

    def act(self, code, token, action):
        with self.lock:
            room = self._room(code)
            member = self._member(room, token)
            player = member["id"]
            is_host = next(iter(room["members"].values()))["id"] == player
            kind = action.get("type")
            if kind == "end":  # the host reports the game is over, only so the room list is accurate
                if is_host:
                    room["playing"] = False
                return
            if kind == "away":  # someone's page is closing or reloading
                # if they do not come back within a few seconds, they have left
                member["seen"] = self.clock() - MEMBER_TIMEOUT + AWAY_GRACE
                return
            if kind == "leave" and is_host:
                return self._close(room)
            chess = room.get("game") == "chess"
            if kind in (("word",) if chess else CHESS_ONLY):  # belongs to the other game
                raise RoomError(400)
            event = {"type": kind, "id": player}
            if kind == "move":
                # only the shape is checked here, the browsers check that the move is legal
                for key in ("from", "to"):
                    square = action.get(key)
                    if not isinstance(square, str) or not SQUARE.fullmatch(square):
                        raise RoomError(400)
                    event[key] = square
                if action.get("promotion") in PROMOTIONS:
                    event["promotion"] = action["promotion"]
            elif kind == "word":
                event["word"] = clean_word(action.get("word"))
                if not event["word"]:
                    raise RoomError(400)
            elif kind == "start":
                if chess:  # the order below picks the colors, the host picks the time each side has
                    minutes = action.get("minutes", 0)
                    if type(minutes) is not int or not 0 <= minutes <= MAX_MINUTES:
                        raise RoomError(400)
                    event["minutes"] = minutes
                elif "word" in action:  # word chain: the opening word
                    event["word"] = clean_word(action["word"])
                    if not event["word"]:
                        raise RoomError(400)
                else:
                    letters = action.get("letters")
                    if not isinstance(letters, str) or len(letters) != 2 or not letters.isalpha():
                        raise RoomError(400)
                    event["letters"] = letters.lower()
                if action.get("next") is True:  # a new round within the game: the browsers pass the turn on
                    event["next"] = True
                # The server draws the order so every machine sees the same one
                ids = [m["id"] for m in room["members"].values()]
                event["order"] = random.sample(ids, len(ids))
                if is_host and len(room["members"]) > 1:
                    room["playing"] = True
            elif kind == "chat":
                event["text"] = clean_message(action.get("text"))
                if not event["text"]:
                    raise RoomError(400)
                self._limit(room, member, "chats", MAX_CHAT)
                event["n"] = room["chats"]  # message number, what a reply points at
                reply = action.get("reply")
                if type(reply) is int and 0 < reply < event["n"]:  # only earlier messages
                    event["reply"] = reply
            elif kind == "react":
                what, to = action.get("what"), action.get("to")
                if what in THROWS:
                    others = [m["id"] for m in room["members"].values() if m is not member]
                    if type(to) is not int or to not in others:
                        raise RoomError(400)
                    event["to"] = to
                elif what not in EMOTIONS:
                    raise RoomError(400)
                self._limit(room, member, "reactions", MAX_REACTIONS)
                event["what"] = what
            elif kind == "leave":
                del room["members"][token]
            elif kind == "undo":
                if action.get("no") is True:  # turning the other player's request down
                    event["no"] = True
            elif kind not in ("giveup", "draw", "flag", "pause", "resume"):
                raise RoomError(400)
            self._log(room, event)

    def _log(self, room, event):
        """Add an event. In chess it carries the server's time, which every browser runs the clocks on."""
        if room.get("game") == "chess":
            event["at"] = round(self.clock(), 3)
        room["events"].append(event)

    def _limit(self, room, member, key, most):
        """Block flooding: CHAT_GAP seconds between one person's messages, at most `most` per room."""
        now = self.clock()
        if 0 <= now - member.get(key, -CHAT_GAP) < CHAT_GAP or room.get(key, 0) >= most:
            raise RoomError(429)
        member[key] = now
        room[key] = room.get(key, 0) + 1

    def _room(self, code):
        if code not in self.rooms:
            raise RoomError(404)
        if self.rooms[code].get("closed"):
            raise RoomError(410)
        return self.rooms[code]

    def _close(self, room):
        """The host leaving closes the room. Keep an empty shell for a while so the others learn why."""
        room.update(closed=True, members={}, events=[], playing=False, seen=self.clock())

    def _member(self, room, token):
        member = room["members"].get(token)
        if not member:
            raise RoomError(403)
        member["seen"] = room["seen"] = self.clock()
        return member

    def _add(self, code, name):
        room = self.rooms[code]
        player = room["next_id"]
        room["next_id"] += 1
        token = secrets.token_urlsafe(16)
        room["members"][token] = {"id": player, "name": name, "seen": self.clock()}
        self._log(room, {"type": "join", "id": player, "name": name})
        return {"code": code, "token": token, "id": player}

    def _drop_silent(self, room):
        now = self.clock()
        host = next(iter(room["members"]), None)  # first in the list, so checked before the others
        for token, member in list(room["members"].items()):
            if now - member["seen"] > MEMBER_TIMEOUT:
                if token == host:
                    return self._close(room)
                del room["members"][token]
                self._log(room, {"type": "leave", "id": member["id"]})
