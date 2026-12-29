"""Phòng chơi qua mạng.

Server chỉ giữ danh sách sự kiện theo thứ tự (vào, rời, bắt đầu, đánh từ, chịu thua, nhắn tin)
và đủ thông tin để liệt kê các phòng đang mở.
Mỗi trình duyệt chạy lại cùng danh sách đó bằng logic.js nên luôn thấy cùng một ván.
"""
import json
import random
import secrets
import threading
import time
import unicodedata

MAX_MEMBERS = 6
MAX_ROOMS = 50
MEMBER_TIMEOUT = 75  # giây; tab chạy nền có thể chỉ hỏi server mỗi phút một lần
ROOM_TIMEOUT = 600
AWAY_GRACE = 5  # giây chờ quay lại sau khi trang bị đóng (tải lại trang thì kịp), quá thì xử thua
CODE_CHARS = "ABCDEGHKLMNPQRSTUVXY"
CHAT_LENGTH = 200
CHAT_GAP = 0.5  # giây giữa hai tin của một người
MAX_CHAT = 500  # mỗi phòng, để danh sách sự kiện không phình mãi


class RoomError(Exception):
    def __init__(self, status):
        super().__init__(status)
        self.status = status


def clean_word(word):
    """Chuẩn hoá từ 2 tiếng, trả về None nếu không hợp lệ."""
    if not isinstance(word, str) or len(word) > 40:
        return None
    parts = unicodedata.normalize("NFC", word).lower().split()
    return " ".join(parts) if len(parts) == 2 and all(p.isalpha() for p in parts) else None


def clean_message(text):
    """Gộp về một dòng và cắt bớt, trả về None nếu không còn gì."""
    if not isinstance(text, str):
        return None
    text = text.encode("utf-8", "ignore").decode("utf-8")  # bỏ ký tự hỏng làm server không gửi lại được
    return " ".join(text.split())[:CHAT_LENGTH] or None


class Rooms:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Lock()
        self.rooms = {}

    def create(self, name):
        with self.lock:
            now = self.clock()
            self.rooms = {c: r for c, r in self.rooms.items() if now - r["seen"] < ROOM_TIMEOUT}
            if sum(not r.get("closed") for r in self.rooms.values()) >= MAX_ROOMS:
                raise RoomError(503)
            code = None
            while code is None or code in self.rooms:
                code = "".join(secrets.choice(CODE_CHARS) for _ in range(4))
            self.rooms[code] = {"events": [], "members": {}, "next_id": 1, "seen": now, "playing": False}
            return self._add(code, name)

    def join(self, code, name):
        with self.lock:
            room = self._room(code)
            self._drop_silent(room)
            room = self._room(code)  # chủ phòng vừa bị loại thì phòng đã đóng
            if len(room["members"]) >= MAX_MEMBERS:
                raise RoomError(409)
            return self._add(code, name)

    def dump(self):
        """Toàn bộ trạng thái để giữ qua lần khởi động lại. Gọi khi đang giữ self.lock."""
        return json.dumps(self.rooms)

    def restore(self, data):
        with self.lock:
            now = self.clock()
            self.rooms = json.loads(data)
            for room in self.rooms.values():
                room["seen"] = now  # thời gian khởi động lại không tính là vắng mặt
                for member in room["members"].values():
                    member["seen"] = now

    def listing(self):
        """Các phòng còn người, mới tạo đứng trước."""
        with self.lock:
            result = []
            for code, room in reversed(self.rooms.items()):
                self._drop_silent(room)
                members = list(room["members"].values())
                if members:
                    result.append({"code": code, "host": members[0]["name"], "players": len(members),
                                   "full": len(members) >= MAX_MEMBERS,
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
            if kind == "end":  # chủ phòng báo hết ván, chỉ để danh sách phòng hiện đúng
                if is_host:
                    room["playing"] = False
                return
            if kind == "away":  # trang của một người đang đóng hoặc tải lại
                # không thấy quay lại trong ít giây thì coi như đã rời
                member["seen"] = self.clock() - MEMBER_TIMEOUT + AWAY_GRACE
                return
            if kind == "leave" and is_host:
                return self._close(room)
            event = {"type": kind, "id": player}
            if kind == "word":
                event["word"] = clean_word(action.get("word"))
                if not event["word"]:
                    raise RoomError(400)
            elif kind == "start":
                letters = action.get("letters")
                if not isinstance(letters, str) or len(letters) != 2 or not letters.isalpha():
                    raise RoomError(400)
                event["letters"] = letters.lower()
                # Server bốc thứ tự để mọi máy thấy giống nhau
                ids = [m["id"] for m in room["members"].values()]
                event["order"] = random.sample(ids, len(ids))
                if is_host and len(room["members"]) > 1:
                    room["playing"] = True
            elif kind == "chat":
                event["text"] = clean_message(action.get("text"))
                if not event["text"]:
                    raise RoomError(400)
                now = self.clock()
                if 0 <= now - member.get("chatted", -CHAT_GAP) < CHAT_GAP or room.get("chats", 0) >= MAX_CHAT:
                    raise RoomError(429)
                member["chatted"] = now
                room["chats"] = room.get("chats", 0) + 1
            elif kind == "leave":
                del room["members"][token]
            elif kind != "giveup":
                raise RoomError(400)
            room["events"].append(event)

    def _room(self, code):
        if code not in self.rooms:
            raise RoomError(404)
        if self.rooms[code].get("closed"):
            raise RoomError(410)
        return self.rooms[code]

    def _close(self, room):
        """Chủ phòng đi thì đóng phòng. Giữ lại cái vỏ một lúc để người còn lại biết vì sao."""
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
        name = " ".join(name.split())[:20] if isinstance(name, str) else ""
        name = name or f"Người chơi {player}"
        token = secrets.token_urlsafe(16)
        room["members"][token] = {"id": player, "name": name, "seen": self.clock()}
        room["events"].append({"type": "join", "id": player, "name": name})
        return {"code": code, "token": token, "id": player}

    def _drop_silent(self, room):
        now = self.clock()
        host = next(iter(room["members"]), None)  # đứng đầu danh sách nên được xét trước tiên
        for token, member in list(room["members"].items()):
            if now - member["seen"] > MEMBER_TIMEOUT:
                if token == host:
                    return self._close(room)
                del room["members"][token]
                room["events"].append({"type": "leave", "id": member["id"]})
