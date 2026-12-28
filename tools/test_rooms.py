import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from rooms import MEMBER_TIMEOUT, RoomError, Rooms


class RoomsTest(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.rooms = Rooms(clock=lambda: self.now)
        self.a = self.rooms.create("  An  ")
        self.code = self.a["code"]
        self.b = self.rooms.join(self.code, "")

    def status(self, call, *args):
        with self.assertRaises(RoomError) as caught:
            call(*args)
        return caught.exception.status

    def events(self, who, since=0):
        return self.rooms.events(self.code, who["token"], since)

    def test_shared_ordered_log(self):
        self.rooms.act(self.code, self.a["token"], {"type": "start", "letters": "CH"})
        self.rooms.act(self.code, self.a["token"], {"type": "word", "word": " Cá  HEO "})
        self.assertEqual(self.events(self.a), self.events(self.b))
        self.assertEqual(self.events(self.b, 2), [
            {"type": "start", "id": 1, "letters": "ch"}, {"type": "word", "id": 1, "word": "cá heo"}])
        self.assertEqual([e["name"] for e in self.events(self.a)[:2]], ["An", "Người chơi 2"])

    def test_rejects_bad_requests(self):
        self.assertEqual(self.status(self.rooms.join, "ZZZZ", "x"), 404)
        self.assertEqual(self.status(self.rooms.events, self.code, "sai", 0), 403)
        for action in ({"type": "word", "word": "một"}, {"type": "word"}, {"type": "start", "letters": "c"}, {}):
            self.assertEqual(self.status(self.rooms.act, self.code, self.a["token"], action), 400)
        for _ in range(4):
            self.rooms.join(self.code, "x")
        self.assertEqual(self.status(self.rooms.join, self.code, "x"), 409)

    def test_silent_member_is_dropped(self):
        self.now = MEMBER_TIMEOUT + 1
        self.assertEqual(self.events(self.a)[-1], {"type": "leave", "id": 2})
        self.assertEqual(self.status(self.events, self.b), 403)


if __name__ == "__main__":
    unittest.main()
