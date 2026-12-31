// Rules of a two-player chess game. chess.js checks the moves, this adds players, resigning,
// draw offers, takebacks, the clock with its pauses and how the game ended. No DOM here, so it can be tested with node.
// Times are in seconds, on whatever clock the caller uses (the server's in a room).
import { Chess } from "./vendor/chess.js";

export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const other = (color) => (color === "w" ? "b" : "w");

export class ChessMatch {
  // clock: { seconds each side has, now }, or nothing for a game without time limit. fen is only for tests.
  constructor(fen, clock) {
    this.chess = fen ? new Chess(fen) : new Chess();
    this.left = clock?.seconds ? { w: clock.seconds, b: clock.seconds } : null;
    this.since = clock?.now; // when the clock of the side to move started running
    this.moves = []; // every move made, as chess.js describes it
    this.ended = null; // { winner: "w" | "b" | null, reason }, set by resigning, leaving or agreeing
    this.offer = null; // color that is offering a draw
    this.undoFrom = null; // color asking to take a move back
    this.pausedBy = null; // color that stopped the clock
  }

  get turn() { return this.chess.turn(); }
  get check() { return this.chess.inCheck(); }
  get last() { return this.moves[this.moves.length - 1]; }
  get over() { return this.result !== null; }

  // null while the game goes on. A draw has no winner.
  get result() {
    if (this.ended) return this.ended;
    // looking for mate and draws is slow and asked for often, so it is done once after each move
    if (this.checked?.moves !== this.moves.length) this.checked = { moves: this.moves.length, result: this.byRules() };
    return this.checked.result;
  }

  byRules() {
    const { chess } = this;
    if (chess.isCheckmate()) return { winner: other(chess.turn()), reason: "checkmate" };
    const draw = chess.isStalemate() ? "stalemate"
      : chess.isInsufficientMaterial() ? "material"
      : chess.isThreefoldRepetition() ? "repetition"
      : chess.isDrawByFiftyMoves() ? "fifty" : null;
    return draw ? { winner: null, reason: draw } : null;
  }

  pieceAt(square) { return this.chess.get(square) || null; }

  // Legal moves of the piece on that square
  movesFrom(square) {
    return this.over ? [] : this.chess.moves({ square, verbose: true });
  }

  // A pawn reaching the last row has to say what it becomes
  needsPromotion(from, to) {
    return this.movesFrom(from).some((m) => m.to === to && m.promotion);
  }

  // Time left for a side, or null without a time limit
  remaining(color, now) {
    if (!this.left) return null;
    const running = !this.over && !this.pausedBy && color === this.turn && now != null ? now - this.since : 0;
    return Math.max(0, this.left[color] - running);
  }

  // Take the time used off the side to move
  charge(now) {
    if (!this.left || now == null || this.over) return;
    this.left[this.turn] = this.remaining(this.turn, now);
    this.since = now;
  }

  // End the game if the side to move has no time left. Returns true if that just happened.
  flag(now) {
    if (this.over || !this.left || this.remaining(this.turn, now) > 0) return false;
    const rival = other(this.turn);
    this.charge(now);
    // a king on its own can never checkmate, so running out of time against it is only a draw
    const alone = this.chess.board().flat().filter((p) => p?.color === rival).length === 1;
    this.ended = { winner: alone ? null : rival, reason: alone ? "time-material" : "time" };
    return true;
  }

  // While paused the clock stands still and nothing moves
  pause(color, now) {
    if (this.over || this.pausedBy) return false;
    this.charge(now);
    this.pausedBy = color;
    return true;
  }

  resume(now) {
    if (this.over || !this.pausedBy) return false;
    this.pausedBy = null;
    this.since = now;
    return true;
  }

  // How many moves taking back means for a side: its last one and any reply to it, 0 if it has made none
  takeback(color) {
    if (this.over) return 0;
    if (this.last?.color === color) return 1;
    return this.moves.length > 1 ? 2 : 0;
  }

  // Take that side's last move back. Time already used stays used. Returns the moves undone, latest first.
  undo(color, now) {
    const count = this.takeback(color);
    if (!count) return [];
    this.charge(now);
    const undone = this.moves.splice(-count).reverse();
    for (let i = 0; i < count; i++) this.chess.undo();
    this.checked = this.offer = this.undoFrom = null;
    return undone;
  }

  // The first call asks to take a move back, the same call from the other side agrees.
  // Returns the moves undone, latest first.
  askUndo(color, now) {
    if (this.undoFrom && this.undoFrom !== color) return this.undo(this.undoFrom, now);
    if (this.takeback(color)) this.undoFrom = color;
    return [];
  }

  // Turn down the other side's request
  refuseUndo(color) {
    if (!this.undoFrom || this.undoFrom === color) return false;
    this.undoFrom = null;
    return true;
  }

  // Returns the move, or null if it is not allowed
  move(from, to, promotion, now) {
    if (this.pausedBy || this.flag(now ?? this.since)) return null;
    const found = this.movesFrom(from).find((m) => m.to === to && (!m.promotion || m.promotion === promotion));
    if (!found) return null;
    const mover = this.turn;
    this.charge(now);
    this.chess.move({ from, to, promotion: found.promotion });
    this.moves.push(found);
    if (this.offer && this.offer !== mover) this.offer = null; // moving on turns the offer down
    this.undoFrom = null; // and so does it with a takeback
    return found;
  }

  resign(color, reason = "resign", now) {
    if (this.over) return false;
    this.charge(now);
    this.ended = { winner: other(color), reason };
    return true;
  }

  // The first call offers a draw, the same call from the other side accepts it
  offerDraw(color, now) {
    if (this.over || this.offer === color) return false;
    if (this.offer) this.agreeDraw(now);
    else this.offer = color;
    return true;
  }

  agreeDraw(now) {
    if (this.over) return;
    this.charge(now);
    this.ended = { winner: null, reason: "agreement" };
  }

  // Pieces each side has lost, strongest first. Counted from the moves, so promotions do not confuse it.
  get captured() {
    const lost = { w: [], b: [] };
    for (const m of this.moves) if (m.captured) lost[other(m.color)].push(m.captured);
    for (const list of Object.values(lost)) list.sort((a, b) => VALUES[b] - VALUES[a]);
    return lost;
  }

  // Moves in pairs for the score sheet: [["e4", "e5"], ["Nf3"]]
  get sheet() {
    const rows = [];
    this.moves.forEach((m, i) => (i % 2 ? rows[rows.length - 1].push(m.san) : rows.push([m.san])));
    return rows;
  }
}

// Games won so far between two players, a draw gives half a point each
export class Tally {
  constructor() {
    this.played = 0;
    this.points = new Map(); // player key -> points
  }

  of(key) { return this.points.get(key) || 0; }

  // players: { w: key, b: key }
  add(result, players) {
    this.played++;
    const winners = result.winner ? [players[result.winner]] : [players.w, players.b];
    for (const key of winners) this.points.set(key, this.of(key) + 1 / winners.length);
  }
}

// Who plays which color: swapped when the same two meet again, otherwise the order given (drawn at random)
export function seatPlayers(order, previous) {
  const [a, b] = order;
  if (previous && [previous.w, previous.b].includes(a) && [previous.w, previous.b].includes(b)) {
    return { w: previous.b, b: previous.w };
  }
  return { w: a, b };
}
