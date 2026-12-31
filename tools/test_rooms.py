import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from rooms import AWAY_GRACE, MAX_MEMBERS, MEMBER_TIMEOUT, RoomError, Rooms


class RoomsTest(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.rooms = Rooms(clock=lambda: self.now)
        self.a = self.rooms.create("  An  ")
        self.code = self.a["code"]
        self.b = self.rooms.join(self.code, "Bình")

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
        start, word = self.events(self.b, 2)
        self.assertEqual(sorted(start.pop("order")), [1, 2])
        self.assertEqual(start, {"type": "start", "id": 1, "letters": "ch"})
        self.assertEqual(word, {"type": "word", "id": 1, "word": "cá heo"})
        self.assertEqual([e["name"] for e in self.events(self.a)[:2]], ["An", "Bình"])

    def test_start_word_chain(self):
        self.rooms.act(self.code, self.a["token"], {"type": "start", "word": " Con  CÁ "})
        start = self.events(self.b, 2)[0]
        self.assertEqual(start["word"], "con cá")
        self.assertNotIn("letters", start)
        for bad in ("cá", "", None, 5):
            self.assertEqual(self.status(self.rooms.act, self.code, self.a["token"], {"type": "start", "word": bad}), 400)

    def test_next_round(self):
        self.rooms.act(self.code, self.a["token"], {"type": "start", "letters": "ch", "next": True})
        self.assertIs(self.events(self.b, 2)[0]["next"], True)
        self.rooms.act(self.code, self.a["token"], {"type": "start", "letters": "ch", "next": "yes"})
        self.assertNotIn("next", self.events(self.b, 3)[0])

    def test_turn_order_is_random(self):
        for _ in range(60):
            self.rooms.act(self.code, self.a["token"], {"type": "start", "letters": "ch"})
        self.assertEqual({tuple(e["order"]) for e in self.events(self.a, 2)}, {(1, 2), (2, 1)})

    def test_rejects_bad_requests(self):
        self.assertEqual(self.status(self.rooms.join, "ZZZZ", "x"), 404)
        self.assertEqual(self.status(self.rooms.events, self.code, "sai", 0), 403)
        for action in ({"type": "word", "word": "một"}, {"type": "word"}, {"type": "start", "letters": "c"}, {}):
            self.assertEqual(self.status(self.rooms.act, self.code, self.a["token"], action), 400)
        for _ in range(MAX_MEMBERS - 2):
            self.rooms.join(self.code, "x")
        self.assertEqual(self.status(self.rooms.join, self.code, "x"), 409)

    def test_name_is_required(self):
        for bad in ("", "   ", None, 5):
            self.assertEqual(self.status(self.rooms.create, bad), 400)
            self.assertEqual(self.status(self.rooms.join, self.code, bad), 400)
        self.assertEqual([(r["code"], r["players"]) for r in self.rooms.listing()], [(self.code, 2)])

    def assert_closed(self):
        self.assertEqual(self.status(self.events, self.b), 410)
        self.assertEqual(self.status(self.rooms.join, self.code, "x"), 410)
        self.assertEqual(self.rooms.listing(), [])

    def test_room_closes_when_host_leaves(self):
        self.rooms.act(self.code, self.b["token"], {"type": "leave"})  # a guest leaving keeps the room open
        self.assertEqual(self.events(self.a)[-1], {"type": "leave", "id": 2})
        self.b = self.rooms.join(self.code, "B")
        self.rooms.act(self.code, self.a["token"], {"type": "leave"})
        self.assert_closed()

    def test_room_closes_when_host_goes_silent(self):
        self.now = MEMBER_TIMEOUT + 1
        self.assert_closed()

    def test_closing_the_page(self):
        self.rooms.act(self.code, self.a["token"], {"type": "away"})
        self.now = AWAY_GRACE - 1
        self.events(self.a)  # page reload: back in time, so the room stays
        self.now = AWAY_GRACE + 2
        self.assertEqual(len(self.events(self.b)), 2)
        self.rooms.act(self.code, self.b["token"], {"type": "away"})  # a guest closing the tab is removed
        self.now += AWAY_GRACE + 1
        self.assertEqual(self.events(self.a)[-1], {"type": "leave", "id": 2})
        self.assertEqual(self.status(self.events, self.b), 403)
        self.b = self.rooms.join(self.code, "B")
        self.rooms.act(self.code, self.a["token"], {"type": "away"})  # the host closing the tab closes the room
        self.now += AWAY_GRACE + 1
        self.assert_closed()

    def test_reactions(self):
        def react(who, **action):
            self.rooms.act(self.code, who["token"], {"type": "react", **action})

        react(self.a, what="tomato", to=2)
        self.assertEqual(self.events(self.b)[-1], {"type": "react", "id": 1, "to": 2, "what": "tomato"})
        self.assertEqual(self.status(lambda: react(self.a, what="clap")), 429)
        react(self.b, what="clap", to=99)  # an emotion needs no target
        self.assertEqual(self.events(self.a)[-1], {"type": "react", "id": 2, "what": "clap"})
        self.now = 1
        for bad in ({"what": "bom"}, {"what": ["egg"]}, {}, {"what": "egg"}, {"what": "egg", "to": 1},
                    {"what": "egg", "to": 9}, {"what": "egg", "to": True}):
            self.assertEqual(self.status(lambda: react(self.a, **bad)), 400, bad)

    def test_chat(self):
        def say(who, text):
            self.rooms.act(self.code, who["token"], {"type": "chat", "text": text})

        say(self.b, "  chào \n cả   nhà ")
        self.assertEqual(self.events(self.a)[-1], {"type": "chat", "id": 2, "text": "chào cả nhà", "n": 1})
        self.assertEqual(self.status(say, self.b, "liên tục"), 429)
        say(self.a, "x" * 500)  # others are not blocked by it
        self.assertEqual(len(self.events(self.a)[-1]["text"]), 200)
        self.now = 1
        for text in ("   ", None, 5, "\ud800"):
            self.assertEqual(self.status(say, self.b, text), 400)
        say(self.b, "tiếp")
        for number, bad in enumerate((None, 0, 99, "1", True)):
            self.now = 2 + number
            self.rooms.act(self.code, self.a["token"], {"type": "chat", "text": "?", "reply": bad})
            self.assertNotIn("reply", self.events(self.a)[-1])
        self.now = 10
        self.rooms.act(self.code, self.a["token"], {"type": "chat", "text": "chào B", "reply": 1})
        self.assertEqual(self.events(self.b)[-1]["reply"], 1)

    def test_listing(self):
        def act(who, **action):
            self.rooms.act(self.code, who["token"], action)

        entry = {"code": self.code, "game": "words", "max": MAX_MEMBERS, "host": "An", "players": 2, "full": False, "playing": False}
        self.assertEqual(self.rooms.listing(), [entry])
        act(self.b, type="start", letters="ch")  # not the host
        self.assertFalse(self.rooms.listing()[0]["playing"])
        act(self.a, type="start", letters="ch")
        self.assertTrue(self.rooms.listing()[0]["playing"])
        act(self.b, type="end")
        self.assertTrue(self.rooms.listing()[0]["playing"])
        act(self.a, type="end")
        self.assertFalse(self.rooms.listing()[0]["playing"])
        self.assertNotIn("end", [e["type"] for e in self.events(self.a)])
        other = self.rooms.create("Bình")
        self.assertEqual([r["host"] for r in self.rooms.listing()], ["Bình", "An"])
        self.now = MEMBER_TIMEOUT + 1
        self.assertEqual(self.rooms.listing(), [])
        self.assertTrue(other)

    def test_survives_restart(self):
        with self.rooms.lock:
            data = self.rooms.dump()
        self.now = 10_000
        fresh = Rooms(clock=lambda: self.now)
        fresh.restore(data)
        self.assertEqual([e["type"] for e in fresh.events(self.code, self.b["token"], 0)], ["join", "join"])
        self.assertEqual(fresh.listing()[0]["host"], "An")

    def test_silent_member_is_dropped(self):
        self.now = MEMBER_TIMEOUT + 1
        self.assertEqual(self.events(self.a)[-1], {"type": "leave", "id": 2})
        self.assertEqual(self.status(self.events, self.b), 403)


    def test_chess_room(self):
        a = self.rooms.create("An", "chess")
        code = a["code"]
        self.assertEqual(self.status(self.rooms.join, code, "Bình"), 422)  # from the word game
        b = self.rooms.join(code, "Bình", "chess")
        self.assertEqual(self.status(self.rooms.join, code, "Cường", "chess"), 409)  # two players only
        entry = self.rooms.listing()[0]
        self.assertEqual((entry["game"], entry["max"], entry["full"]), ("chess", 2, True))
        self.rooms.act(code, a["token"], {"type": "start"})
        self.rooms.act(code, a["token"], {"type": "move", "from": "e2", "to": "e4", "promotion": "k"})
        self.rooms.act(code, b["token"], {"type": "draw"})
        self.rooms.act(code, b["token"], {"type": "giveup"})
        start, move, draw, giveup = self.rooms.events(code, a["token"], 2)
        self.assertEqual([e.pop("at") for e in (start, move, draw, giveup)], [0, 0, 0, 0])
        self.assertEqual(sorted(start.pop("order")), [1, 2])
        self.assertEqual(start, {"type": "start", "id": 1, "minutes": 0})
        self.assertEqual(move, {"type": "move", "id": 1, "from": "e2", "to": "e4"})
        self.assertEqual((draw["type"], giveup["type"]), ("draw", "giveup"))
        for bad in ({"type": "move"}, {"type": "move", "from": "e2", "to": "e9"},
                    {"type": "move", "from": 5, "to": "e4"}, {"type": "word", "word": "con cá"}):
            self.assertEqual(self.status(self.rooms.act, code, a["token"], bad), 400)

    def test_chess_clock(self):
        a = self.rooms.create("An", "chess")
        self.now = 5
        b = self.rooms.join(a["code"], "Bình", "chess")
        self.now = 7.5
        self.rooms.act(a["code"], a["token"], {"type": "start", "minutes": 10})
        self.now = 9
        self.rooms.act(a["code"], b["token"], {"type": "flag"})
        start, flag = self.rooms.events(a["code"], a["token"], 2)
        self.assertEqual((start["minutes"], start["at"], flag["type"], flag["at"]), (10, 7.5, "flag", 9))
        for bad in (-1, 181, "10", 2.5, True):
            self.assertEqual(self.status(self.rooms.act, a["code"], a["token"], {"type": "start", "minutes": bad}), 400)
        self.assertEqual(self.status(self.rooms.act, self.code, self.a["token"], {"type": "flag"}), 400)
        self.assertNotIn("at", self.events(self.a)[0])  # only chess rooms need the time

    def test_pause_and_takeback(self):
        a = self.rooms.create("An", "chess")
        for action in ({"type": "pause"}, {"type": "resume"}, {"type": "undo"}, {"type": "undo", "no": True}):
            self.rooms.act(a["code"], a["token"], action)
            self.assertEqual(self.status(self.rooms.act, self.code, self.a["token"], action), 400)
        sent = self.rooms.events(a["code"], a["token"], 1)
        self.assertEqual([(e["type"], e.get("no", False)) for e in sent],
                         [("pause", False), ("resume", False), ("undo", False), ("undo", True)])

    def test_rooms_of_one_game(self):
        self.assertEqual(self.status(self.rooms.create, "An", "go"), 400)
        self.assertEqual(self.status(self.rooms.join, self.code, "x", "chess"), 422)
        for action in ({"type": "move", "from": "e2", "to": "e4"}, {"type": "draw"}):
            self.assertEqual(self.status(self.rooms.act, self.code, self.a["token"], action), 400)

if __name__ == "__main__":
    unittest.main()
