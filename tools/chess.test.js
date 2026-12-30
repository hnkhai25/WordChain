import test from "node:test";
import assert from "node:assert/strict";
import { ChessMatch, Tally, seatPlayers } from "../web/chess-logic.js";

const play = (match, ...moves) => {
  for (const m of moves) assert.ok(match.move(m.slice(0, 2), m.slice(2, 4), m[4]), `move ${m}`);
  return match;
};

test("only legal moves, in turn", () => {
  const match = new ChessMatch();
  assert.equal(match.move("e2", "e5"), null);
  assert.equal(match.move("e7", "e5"), null); // white starts
  play(match, "e2e4", "e7e5", "g1f3");
  assert.equal(match.turn, "b");
  assert.deepEqual(match.sheet, [["e4", "e5"], ["Nf3"]]);
});

test("checkmate ends the game", () => {
  const match = play(new ChessMatch(), "f2f3", "e7e5", "g2g4", "d8h4");
  assert.deepEqual(match.result, { winner: "b", reason: "checkmate" });
  assert.equal(match.move("a2", "a3"), null);
  assert.equal(match.resign("w"), false);
});

test("castling, en passant and captured pieces", () => {
  const castle = play(new ChessMatch(), "e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1");
  assert.equal(castle.pieceAt("f1").type, "r");
  const passant = play(new ChessMatch(), "e2e4", "a7a6", "e4e5", "d7d5", "e5d6");
  assert.equal(passant.pieceAt("d5"), null);
  assert.deepEqual(passant.captured, { w: [], b: ["p"] });
});

test("promotion needs a choice", () => {
  const match = new ChessMatch("7k/P7/8/8/8/8/8/K7 w - - 0 1");
  assert.equal(match.needsPromotion("a7", "a8"), true);
  assert.equal(match.move("a7", "a8"), null);
  assert.ok(match.move("a7", "a8", "n"));
  assert.equal(match.pieceAt("a8").type, "n");
});

test("draws by the rules", () => {
  assert.equal(new ChessMatch("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").result.reason, "stalemate");
  assert.equal(new ChessMatch("7k/8/6K1/8/8/8/8/8 w - - 0 1").result.reason, "material");
  assert.equal(new ChessMatch("7k/8/8/8/8/8/R7/K7 w - - 100 80").result.reason, "fifty");
  const back = ["g1f3", "g8f6", "f3g1", "f6g8"];
  assert.equal(play(new ChessMatch(), ...back, ...back).result.reason, "repetition");
});

test("resigning and draw offers", () => {
  const resigned = new ChessMatch();
  resigned.resign("w");
  assert.deepEqual(resigned.result, { winner: "b", reason: "resign" });

  const match = new ChessMatch();
  assert.equal(match.offerDraw("w"), true);
  assert.equal(match.offerDraw("w"), false); // offering twice does not accept
  play(match, "e2e4"); // the offer stays after the offerer's own move
  assert.equal(match.offer, "w");
  match.offerDraw("b");
  assert.deepEqual(match.result, { winner: null, reason: "agreement" });

  const declined = new ChessMatch();
  declined.offerDraw("b");
  play(declined, "e2e4"); // white moves on
  assert.equal(declined.offer, null);
});

test("score and colors", () => {
  const tally = new Tally();
  tally.add({ winner: "w" }, { w: 1, b: 2 });
  tally.add({ winner: null }, { w: 2, b: 1 });
  assert.deepEqual([tally.played, tally.of(1), tally.of(2)], [2, 1.5, 0.5]);
  assert.deepEqual(seatPlayers([2, 1], null), { w: 2, b: 1 });
  assert.deepEqual(seatPlayers([2, 1], { w: 2, b: 1 }), { w: 1, b: 2 }); // rematch swaps
  assert.deepEqual(seatPlayers([3, 1], { w: 2, b: 1 }), { w: 3, b: 1 }); // new opponent
});

test("the clock charges the side to move", () => {
  const match = new ChessMatch(null, { seconds: 60, now: 100 });
  assert.equal(match.remaining("w", 110), 50);
  assert.equal(match.remaining("b", 110), 60);
  assert.ok(match.move("e2", "e4", undefined, 110));
  assert.equal(match.remaining("w", 130), 50); // stopped while black thinks
  assert.equal(match.remaining("b", 130), 40);
  match.resign("b", "resign", 140);
  assert.deepEqual([match.remaining("w", 999), match.remaining("b", 999)], [50, 30]); // stopped for good
  assert.equal(new ChessMatch().remaining("w", 5), null);
});

test("running out of time loses", () => {
  const match = new ChessMatch(null, { seconds: 60, now: 0 });
  assert.equal(match.flag(59.9), false);
  assert.equal(match.move("e2", "e4", undefined, 61), null); // too late
  assert.deepEqual(match.result, { winner: "b", reason: "time" });
  assert.equal(match.remaining("w", 61), 0);
  assert.equal(match.flag(70), false);

  const lone = new ChessMatch("7k/8/8/8/8/8/R7/K7 w - - 0 1", { seconds: 10, now: 0 });
  assert.equal(lone.flag(10), true);
  assert.deepEqual(lone.result, { winner: null, reason: "time-material" });
});
