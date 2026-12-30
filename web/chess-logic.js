// Rules of a two-player chess game. chess.js checks the moves, this adds players, resigning,
// draw offers and how the game ended. No DOM here, so it can be tested with node.
import { Chess } from "./vendor/chess.js";

export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const other = (color) => (color === "w" ? "b" : "w");

export class ChessMatch {
  // fen is only for tests
  constructor(fen) {
    this.chess = fen ? new Chess(fen) : new Chess();
    this.moves = []; // every move made, as chess.js describes it
    this.ended = null; // { winner: "w" | "b" | null, reason }, set by resigning, leaving or agreeing
    this.offer = null; // color that is offering a draw
  }

  get turn() { return this.chess.turn(); }
  get check() { return this.chess.inCheck(); }
  get last() { return this.moves[this.moves.length - 1]; }
  get over() { return this.result !== null; }

  // null while the game goes on. A draw has no winner.
  get result() {
    if (this.ended) return this.ended;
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

  // Returns the move, or null if it is not allowed
  move(from, to, promotion) {
    const found = this.movesFrom(from).find((m) => m.to === to && (!m.promotion || m.promotion === promotion));
    if (!found) return null;
    const mover = this.turn;
    this.chess.move({ from, to, promotion: found.promotion });
    this.moves.push(found);
    if (this.offer && this.offer !== mover) this.offer = null; // moving on turns the offer down
    return found;
  }

  resign(color, reason = "resign") {
    if (this.over) return false;
    this.ended = { winner: other(color), reason };
    return true;
  }

  // The first call offers a draw, the same call from the other side accepts it
  offerDraw(color) {
    if (this.over || this.offer === color) return false;
    if (this.offer) this.agreeDraw();
    else this.offer = color;
    return true;
  }

  agreeDraw() {
    if (!this.over) this.ended = { winner: null, reason: "agreement" };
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
