"""Phòng chơi qua mạng.

Server chỉ giữ danh sách sự kiện theo thứ tự (vào, rời, bắt đầu, đánh từ, chịu thua)
và đủ thông tin để liệt kê các phòng đang mở.
Mỗi trình duyệt chạy lại cùng danh sách đó bằng logic.js nên luôn thấy cùng một ván.
"""
import json
import secrets
import threading
import time
import unicodedata

MAX_MEMBERS = 6
MAX_ROOMS = 50
MEMBER_TIMEOUT = 75  # giây; tab chạy nền có thể chỉ hỏi server mỗi phút một lần
ROOM_TIMEOUT = 600
CODE_CHARS = "ABCDEGHKLMNPQRSTUVXY"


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


class Rooms:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Lock()
        self.rooms = {}

    def create(self, name):
        with self.lock:
            now = self.clock()
            self.rooms = {c: r for c, r in self.rooms.items() if now - r["seen"] < ROOM_TIMEOUT}
            if len(self.rooms) >= MAX_ROOMS:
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
            return room["events"][max(0, since):]

    def act(self, code, token, action):
        with self.lock:
            room = self._room(code)
            player = self._member(room, token)["id"]
            is_host = next(iter(room["members"].values()))["id"] == player
            kind = action.get("type")
            if kind == "end":  # chủ phòng báo hết ván, chỉ để danh sách phòng hiện đúng
                if is_host:
                    room["playing"] = False
                return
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
                if is_host and len(room["members"]) > 1:
                    room["playing"] = True
            elif kind == "leave":
                del room["members"][token]
            elif kind != "giveup":
                raise RoomError(400)
            room["events"].append(event)

    def _room(self, code):
        if code not in self.rooms:
            raise RoomError(404)
        return self.rooms[code]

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
        for token, member in list(room["members"].items()):
            if now - member["seen"] > MEMBER_TIMEOUT:
                del room["members"][token]
                room["events"].append({"type": "leave", "id": member["id"]})
