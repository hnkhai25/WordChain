// The chess page: two players, on one machine or each on their own in a room.
import { createArrows } from "./chess-arrows.js";
import { ChessMatch, Tally, VALUES, other, seatPlayers } from "./chess-logic.js";
import { SLIDE_MS, cheer, dropIn, flash, hop, shake, slash, topple } from "./chess-effects.js";
import { PIECE_NAMES, pieceIcon } from "./chess-pieces.js";
import { floatUp } from "./react.js";
import { Room } from "./room.js";
import { play, playHit } from "./sound.js";
import { createSocial } from "./social.js";
import { $, el, initTools, roomList } from "./ui.js";
import "./scene.js";
import "./snow.js";

const SIDE_NAMES = { w: "Trắng", b: "Đen" };
const DRAWS = {
  stalemate: "hết nước đi mà không bị chiếu", material: "không đủ quân để chiếu hết",
  repetition: "thế cờ lặp lại 3 lần", fifty: "50 nước không ăn quân, không đi tốt", agreement: "hai bên đồng ý",
  "time-material": "hết giờ nhưng đối phương chỉ còn vua",
};

let match = null; // the game on the board
let seats = null; // { w: player, b: player }
let room = null; // not null while in a networked room
let replaying = false; // no sounds while replaying old room events
let flipped = false; // black at the bottom
let selected = null; // square of the piece picked up
let promoting = null; // { from, to } while the pawn's new piece is being chosen
let sending = false; // waiting for the server to take a move
let shown = null; // that move, already animated before the server answered
let localTally = new Tally(), localNames = "", localSeats = null;
let warned = 0; // the last second a low clock ticked for
let flagSent = 0; // when the room was last told that a clock ran out
const tally = () => (room ? room.tally : localTally);
const squares = new Map(); // "e4" -> its button

const social = createSocial({
  room: () => room,
  cardOf: (id) => seats && Object.values(seats).find((p) => p.id === id)?.card,
});
const rooms = roomList({
  game: "chess",
  visible: () => !$("setup").hidden && mode() === "online",
  onPick: (code) => enterRoom(code),
});

const mode = () => document.querySelector("input[name=mode]:checked").value;
const chosenMinutes = () => Number(document.querySelector("input[name=minutes]:checked").value);
// In a room everyone goes by the server's clock
const clockNow = () => (room ? room.now() : performance.now() / 1000);
const arrows = createArrows($("squares"), {
  flipped: () => flipped,
  changed: ({ tool, empty }) => {
    $("arrow-mode").setAttribute("aria-pressed", tool === "draw");
    $("arrow-erase").setAttribute("aria-pressed", tool === "erase");
    $("arrow-erase").disabled = empty;
  },
});

function show(id) {
  for (const s of ["setup", "lobby", "play"]) $(s).hidden = s !== id;
  if (id === "setup") rooms.refresh();
}

// Whether this side is moved from this machine
const isMine = (side) => !room || !!seats[side].you;
const mySide = () => (room && seats ? ["w", "b"].find((side) => seats[side].you) : null);
const nameOf = (side) => seats[side].name;

function sfx(name) {
  if (!replaying) play(name);
}

// ---------- Board ----------

const FILES = "abcdefgh";

function buildBoard() {
  for (let rank = 8; rank >= 1; rank--) {
    for (let file = 0; file < 8; file++) {
      const square = FILES[file] + rank;
      const button = el("button", null, (file + rank) % 2 ? "square dark" : "square light");
      button.type = "button";
      button.dataset.square = square;
      button.onclick = () => clickSquare(square);
      squares.set(square, button);
    }
  }
}

// Put the squares in viewing order, with the coordinates along the two edges
function arrange() {
  const order = [...squares.keys()];
  if (flipped) order.reverse();
  order.forEach((square, i) => {
    const button = squares.get(square);
    button.dataset.file = i >= 56 ? square[0] : "";
    button.dataset.rank = i % 8 === 0 ? square[1] : "";
  });
  $("squares").replaceChildren(...order.map((square) => squares.get(square)), arrows.layer, $("promotion"));
  arrows.render();
}

const kingSquare = (color) => [...squares.keys()].find((square) => {
  const piece = match.pieceAt(square);
  return piece?.type === "k" && piece.color === color;
});

// Redraw only a square that changed, so that pieces in motion are not replaced
function drawPiece(square, type, color) {
  const button = squares.get(square);
  const drawn = type ? color + type : "";
  if ((button.dataset.piece || "") === drawn) return;
  button.dataset.piece = drawn;
  button.replaceChildren(...(type ? [pieceIcon(type, color)] : []));
}

function renderBoard() {
  const beaten = match.result?.winner ? other(match.result.winner) : null;
  const moves = selected ? match.movesFrom(selected) : [];
  const { last, turn, over, check } = match;
  const movable = !over && !match.pausedBy && isMine(turn);
  for (const [square, button] of squares) {
    const piece = match.pieceAt(square);
    const target = moves.some((m) => m.to === square);
    const capture = moves.some((m) => m.to === square && m.captured);
    button.classList.toggle("selected", square === selected);
    button.classList.toggle("target", target && !capture);
    button.classList.toggle("capture", capture);
    button.classList.toggle("last", last?.from === square || last?.to === square);
    button.classList.toggle("check", check && piece?.type === "k" && piece.color === turn);
    button.classList.toggle("movable", movable && piece?.color === turn);
    drawPiece(square, piece?.type, piece?.color);
    button.querySelector(".piece:not(.ghost)")?.classList.toggle("fallen", piece?.type === "k" && piece.color === beaten);
    button.setAttribute("aria-label", [square, piece && `${PIECE_NAMES[piece.type]} ${SIDE_NAMES[piece.color]}`,
      target && "đi được"].filter(Boolean).join(", "));
    button.setAttribute("aria-pressed", square === selected);
  }
}

function clickSquare(square) {
  if (arrows.tool || match.over || match.pausedBy || sending || promoting || !isMine(match.turn)) return;
  if (selected && match.movesFrom(selected).some((m) => m.to === square)) {
    const from = selected;
    selected = null;
    if (match.needsPromotion(from, square)) return askPromotion(from, square);
    return submitMove(from, square);
  }
  // picking up another piece of the side to move, or putting this one back
  selected = square !== selected && match.pieceAt(square)?.color === match.turn ? square : null;
  renderBoard();
}

function askPromotion(from, to) {
  promoting = { from, to };
  renderBoard();
  $("promotion").replaceChildren(...["q", "r", "b", "n"].map((type) => {
    const button = el("button");
    button.type = "button";
    button.title = PIECE_NAMES[type];
    button.setAttribute("aria-label", PIECE_NAMES[type]);
    button.append(pieceIcon(type, match.turn));
    button.onclick = () => { closePromotion(); submitMove(from, to, type); };
    return button;
  }));
  $("promotion").hidden = false;
  $("promotion").firstChild.focus();
}

function closePromotion() {
  promoting = null;
  $("promotion").hidden = true;
}

async function submitMove(from, to, promotion) {
  if (!room) {
    if (match.move(from, to, promotion, clockNow())) afterMove();
    else if (match.over) finish(); // the time had just run out
    return;
  }
  renderBoard();
  const found = match.movesFrom(from).find((m) => m.to === to && (!m.promotion || m.promotion === promotion));
  if (!found) return;
  sending = true; // the move counts once it comes back from the server, but it is shown at once
  preview(found);
  await send({ type: "move", from, to, promotion });
}

function preview(m) {
  shown = m.from + m.to;
  for (const button of squares.values()) button.classList.remove("last", "movable");
  for (const square of [m.from, m.to]) squares.get(square).classList.add("last");
  drawPiece(m.from);
  if (m.flags.includes("e")) drawPiece(m.to[0] + m.from[1]);
  drawPiece(m.to, m.promotion || m.piece, m.color);
  const rook = castlingRook(m);
  if (rook) {
    drawPiece(rook.from);
    drawPiece(rook.to, "r", m.color);
  }
  showMove(m);
  landingSound(m);
}

async function send(action) {
  const sender = room;
  $("error").textContent = "";
  try {
    await sender.send(action);
  } catch {
    if (room !== sender) return;
    sending = false;
    if (shown) {
      shown = null;
      renderBoard(); // put the piece back
    }
    $("error").textContent = "Không gửi được, hãy thử lại.";
  }
}

// ---------- Around the board ----------

const points = (n) => (n % 1 ? `${Math.floor(n) || ""}½` : n);

function renderScore() {
  const score = tally();
  $("score").hidden = !score.played;
  const [a, b] = Object.values(seats).sort((x, y) => x.color - y.color); // same order when colors swap
  const name = (p) => el("span", p.name, `c${p.color}`);
  const wins = (p) => el("b", points(score.of(p.key)));
  $("score").replaceChildren(el("small", `Tỉ số sau ${score.played} ván`),
    name(a), " ", wins(a), " – ", wins(b), " ", name(b));
}

function statusText() {
  const { result, turn } = match;
  if (result) {
    if (!result.winner) return `Hòa: ${DRAWS[result.reason]}`;
    const winner = nameOf(result.winner), loser = nameOf(other(result.winner));
    const how = result.reason === "checkmate" ? "Chiếu hết!"
      : result.reason === "time" ? `${loser} hết giờ.`
      : result.reason === "left" ? `${loser} đã rời ván.` : `${loser} chịu thua.`;
    return `${how} ${winner} (${SIDE_NAMES[result.winner]}) thắng`;
  }
  const who = room && seats[turn].you ? `Đến lượt bạn (${SIDE_NAMES[turn]})`
    : `Lượt ${SIDE_NAMES[turn]}: ${nameOf(turn)}`;
  const offer = match.offer ? ` · ${nameOf(match.offer)} xin hòa` : "";
  const undo = match.undoFrom ? ` · ${nameOf(match.undoFrom)} xin đi lại` : "";
  if (match.pausedBy) {
    return `Tạm dừng${room ? ` (${nameOf(match.pausedBy)})` : ""} · lượt ${SIDE_NAMES[turn]}` + offer + undo;
  }
  return who + (match.check ? " · Chiếu!" : "") + offer + undo;
}

const clockText = (t) => (t < 10 ? t.toFixed(1)
  : `${Math.floor(Math.ceil(t) / 60)}:${String(Math.ceil(t) % 60).padStart(2, "0")}`);

function renderClocks() {
  const now = clockNow();
  for (const side of ["w", "b"]) {
    const clock = seats[side].time, left = match.remaining(side, now);
    clock.hidden = left === null;
    if (left === null) continue;
    clock.textContent = clockText(left);
    clock.classList.toggle("running", !match.over && !match.pausedBy && side === match.turn);
    clock.classList.toggle("low", left <= 20);
    clock.classList.toggle("paused", !match.over && !!match.pausedBy);
  }
}

// Runs the countdown, and ends the game when a clock reaches zero
function tickClocks() {
  if (!match?.left || match.over || match.pausedBy || $("play").hidden) return;
  renderClocks();
  const now = clockNow(), left = match.remaining(match.turn, now);
  if (left > 0) {
    const second = Math.ceil(left);
    if (second <= 10 && second !== warned && isMine(match.turn)) {
      warned = second;
      play("tick");
    }
    return;
  }
  if (!room) {
    if (match.flag(now)) finish();
  } else if (performance.now() - flagSent > 1000) { // the event carries the time, that settles it for everyone
    flagSent = performance.now();
    room.send({ type: "flag" }).catch(() => {});
  }
}

function renderCards() {
  const { captured, result } = match;
  const worth = (side) => captured[side].reduce((sum, type) => sum + VALUES[type], 0);
  for (const side of ["w", "b"]) {
    const player = seats[side];
    const state = result ? (result.winner === side ? "winner" : "") : side === match.turn ? "active" : "";
    player.card.className = `player c${player.color} ${state}`;
    // what this player has taken from the other side
    const lead = worth(other(side)) - worth(side);
    player.taken.replaceChildren(...captured[other(side)].map((type) => pieceIcon(type, other(side))),
      ...(lead > 0 ? [el("b", `+${lead}`)] : []));
  }
  $("top-player").replaceChildren(seats[flipped ? "w" : "b"].card);
  $("bottom-player").replaceChildren(seats[flipped ? "b" : "w"].card);
  renderClocks();
}

function renderSheet() {
  $("sheet").replaceChildren(...match.sheet.map(([white, black]) => {
    const li = el("li");
    li.append(el("span", white), el("span", black || ""));
    return li;
  }));
  $("sheet").scrollTop = $("sheet").scrollHeight;
}

function renderButtons() {
  const over = match.over, side = mySide(), playing = !over && (!room || !!side);
  const host = room && room.hostId === room.id;
  $("draw").hidden = $("resign").hidden = !playing;
  const offeredToMe = side && match.offer === other(side);
  $("draw").textContent = !room ? "Hòa" : offeredToMe ? "Đồng ý hòa" : match.offer ? "Đã xin hòa" : "Xin hòa";
  $("draw").disabled = !!room && match.offer === side;
  $("draw").classList.toggle("primary", !!offeredToMe);
  $("pause").hidden = !playing || !match.left;
  $("pause").textContent = match.pausedBy ? "Tiếp tục" : "Tạm dừng";
  $("pause").classList.toggle("primary", !!match.pausedBy);
  const asked = side && match.undoFrom === other(side); // the other player wants a takeback
  $("undo").hidden = !playing;
  $("undo").textContent = !room ? "Đi lại" : asked ? "Cho đi lại" : match.undoFrom ? "Đã xin đi lại" : "Xin đi lại";
  $("undo").disabled = !room ? !match.moves.length : !asked && (match.undoFrom === side || !match.takeback(side));
  $("undo").classList.toggle("primary", !!asked);
  $("undo-no").hidden = !playing || !asked;
  $("squares").classList.toggle("paused", !over && !!match.pausedBy);
  $("again").hidden = !over || (!!room && !host);
  $("again").disabled = !!room && room.members.size < 2;
  $("leave").textContent = room ? "Rời phòng" : "Thoát";
  $("waiting").textContent = !over || !room ? ""
    : room.members.size < 2 ? "Đang chờ người chơi thứ hai…"
    : host ? "" : `Đang chờ ${room.members.get(room.hostId)} mở ván mới…`;
}

function render() {
  renderBoard();
  renderCards();
  renderButtons();
  renderScore();
  $("status").textContent = statusText();
  const shown = match.result?.winner || match.turn;
  $("status").className = match.result && !match.result.winner ? "" : `c${seats[shown].color}`;
}

// ---------- The game ----------

// time: { minutes for each side (0: no limit), at: when the game started }
function startGame(players, time) {
  match = new ChessMatch(null, { seconds: time.minutes * 60, now: time.at });
  warned = 0;
  arrows.clear();
  seats = players;
  selected = null;
  sending = false;
  shown = null;
  closePromotion();
  for (const button of squares.values()) { // nothing is left over from the last game
    button.replaceChildren();
    delete button.dataset.piece;
  }
  for (const [side, player] of Object.entries(seats)) {
    player.card = el("section");
    player.taken = el("div", null, "taken");
    player.time = el("div", null, "clock");
    const foot = el("div", null, "foot");
    foot.append(player.taken, player.time);
    const title = el("h2");
    title.append(el("span", room && player.you ? `${player.name} (bạn)` : player.name, "name"));
    if (room) social.makeReactive(player.card, title, player);
    title.append(el("small", SIDE_NAMES[side]));
    player.card.append(title, foot);
  }
  flipped = !!room && !!seats.b.you; // your own pieces are at the bottom
  arrange();
  $("chat").hidden = !room;
  social.closeReactions();
  // Someone who joined after the game has no card yet, so they send emotions from the chat box
  $("react-toggle").hidden = !!mySide();
  $("error").textContent = "";
  renderSheet();
  render();
  show("play");
  social.scrollChat();
  if (!replaying) for (const [square, button] of squares) dropIn(button, FILES.indexOf(square[0]));
  if (room && seats.w.you) sfx("turn");
}

function castlingRook(m) {
  if (!m.flags.includes("k") && !m.flags.includes("q")) return null;
  const [from, to] = m.flags.includes("k") ? ["h", "f"] : ["a", "d"];
  return { from: from + m.from[1], to: to + m.from[1] };
}

// Heard as the piece lands
function landingSound(m) {
  setTimeout(() => (m.captured ? playHit("slash") : play("move")), SLIDE_MS);
}

// Animate the move that was just drawn
function showMove(m) {
  const to = squares.get(m.to);
  hop(squares.get(m.from), to, m.piece === "n" ? 0.45 : 0.1);
  if (m.captured) {
    const taken = m.flags.includes("e") ? m.to[0] + m.from[1] : m.to; // en passant takes beside the target
    slash(squares.get(taken), m.captured, other(m.color));
  }
  const rook = castlingRook(m);
  if (rook) hop(squares.get(rook.from), squares.get(rook.to), 0.45);
  if (m.promotion) flash(to);
}

function afterMove() {
  selected = null;
  warned = 0;
  closePromotion();
  const { last, check } = match;
  const already = shown === last.from + last.to; // seen when the piece was clicked
  shown = null;
  renderSheet();
  render();
  if (!replaying) {
    if (!already) showMove(last);
    if (check) shake(squares.get(kingSquare(match.turn)));
    if (!already) landingSound(last);
  }
  if (match.over) return finish();
  if (replaying) return;
  const yours = room && seats[match.turn].you;
  setTimeout(() => {
    if (check) play("check");
    if (yours) play("turn");
  }, SLIDE_MS);
}

// Moves were taken back: slide the pieces home
function afterUndo(undone) {
  selected = null;
  sending = false;
  shown = null;
  warned = 0;
  closePromotion();
  arrows.clear();
  renderSheet();
  render();
  if (replaying) return;
  for (const m of undone) {
    hop(squares.get(m.to), squares.get(m.from), 0.1);
    const rook = castlingRook(m);
    if (rook) hop(squares.get(rook.to), squares.get(rook.from), 0.1);
  }
  play("move");
}

// The game has just ended
function finish() {
  const { result } = match;
  tally().add(result, { w: seats.w.key, b: seats.b.key });
  selected = null;
  closePromotion();
  render();
  if (replaying) return;
  const side = mySide();
  play(result.winner && side && result.winner !== side ? "wrong" : "correct");
  if (result.winner) {
    topple(squares.get(kingSquare(other(result.winner))));
    for (const [square, button] of squares) {
      if (match.pieceAt(square)?.color === result.winner) cheer(button, FILES.indexOf(square[0]));
    }
    floatUp(seats[result.winner].card, "laugh");
    floatUp(seats[other(result.winner)].card, "cry");
  }
}

// Two players sharing this machine
function startLocal() {
  const names = ["white-name", "black-name"].map((id, i) => $(id).value.trim() || `Người chơi ${i + 1}`);
  if (JSON.stringify(names) !== localNames) { // other people: a new score
    localNames = JSON.stringify(names);
    localTally = new Tally();
    localSeats = null;
  }
  localSeats = seatPlayers([0, 1], localSeats);
  const player = (i) => ({ id: i, key: i, name: names[i], color: i });
  startGame({ w: player(localSeats.w), b: player(localSeats.b) }, { minutes: chosenMinutes(), at: clockNow() });
}

// ---------- Networked rooms ----------

async function enterRoom(code = $("code").value.trim().toUpperCase()) {
  $("room-error").textContent = "";
  const name = $("my-name").value.trim();
  if (!name) {
    $("room-error").textContent = "Hãy nhập tên của bạn trước khi vào phòng.";
    $("my-name").focus();
    return rooms.redraw(); // so a clicked room button works again
  }
  $("start").disabled = true;
  try {
    openRoom(await Room.enter(code, name, "chess"));
  } catch (err) {
    $("room-error").textContent = [404, 410].includes(err.status) ? "Không có phòng này, hãy kiểm tra lại mã."
      : err.status === 409 ? "Phòng đã đủ 2 người."
      : err.status === 422 ? "Mã này là phòng đố chữ." : "Không vào được phòng, hãy thử lại.";
    rooms.redraw();
  }
  $("start").disabled = false;
}

function openRoom(newRoom) {
  room = newRoom;
  room.tally = new Tally();
  room.seats = null; // { w: id, b: id } of the last game
  room.pollMs = 250; // the opponent's move shows sooner, and their clock starts sooner
  $("lobby-time").append($("time-field")); // the host can still change the time there
  match = seats = null;
  showLobby();
  room.listen({
    onEvent: (event, live) => {
      replaying = !live;
      try {
        applyEvent(event);
      } finally {
        replaying = false;
      }
    },
    onOffline: (offline) => { $("offline").hidden = !offline; },
    onClosed: (status) => {
      closeRoom();
      $("room-error").textContent = status === 410 ? "Chủ phòng đã rời nên phòng đã đóng." : "Bạn đã bị ngắt khỏi phòng.";
      $("room-error").scrollIntoView({ block: "center" });
    },
  });
}

function closeRoom() {
  room.close();
  room = null;
  match = seats = null;
  $("offline").hidden = true;
  social.reset();
  $("code").value = "";
  $("online-options").before($("time-field"));
  updateMode();
  show("setup");
}

// The host leaving closes the room for everyone, so ask first
const closesRoomForOthers = () => room.hostId === room.id && room.members.size > 1;
const HOST_WARNING = "Bạn là chủ phòng, rời đi sẽ đóng phòng của mọi người. Rời phòng?";

function leaveRoom() {
  room.send({ type: "leave" }).catch(() => {}); // if it cannot be sent, the server removes us later
  closeRoom();
}

function showLobby() {
  $("room-code").textContent = room.code;
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const links = local ? room.links : [location.origin];
  $("invite").replaceChildren(el("p", links.length
    ? "Gửi link này cho bạn bè cùng mạng:"
    : "Máy khác chưa vào được. Hãy tắt game rồi chạy play-lan.bat thay cho play.bat."));
  for (const link of links) {
    const a = el("a", `${link}/chess.html?room=${room.code}`);
    a.href = a.textContent;
    const p = el("p");
    p.append(a);
    $("invite").append(p);
  }
  renderLobby();
  show("lobby");
}

function renderLobby() {
  const isHost = room.hostId === room.id;
  $("members").replaceChildren(...[...room.members].map(([id, name]) =>
    el("li", name + (id === room.id ? " (bạn)" : "") + (id === room.hostId ? " – chủ phòng" : ""),
      `c${room.colors.get(id)}`)));
  $("time-field").hidden = $("room-start").hidden = !isHost;
  $("room-start").disabled = room.members.size < 2;
  $("lobby-status").textContent = room.members.size < 2 ? "Đang chờ người chơi thứ hai…"
    : isHost ? "Màu quân được chia ngẫu nhiên." : `Đang chờ ${room.members.get(room.hostId)} bắt đầu…`;
}

// Every machine runs the same event sequence, so an event that is not allowed is ignored everywhere.
function applyEvent(event) {
  // chess events carry the server's time: any of them can show that a clock had run out before it
  if (match && !match.over && event.at != null && match.flag(event.at)) finish();
  const playing = !!match && !match.over;
  const side = seats && ["w", "b"].find((s) => seats[s].id === event.id);
  if (event.type === "join") {
    room.members.set(event.id, event.name);
    const taken = new Set(room.colors.values());
    room.colors.set(event.id, [0, 1, 2, 3, 4, 5, 6, 7].find((color) => !taken.has(color)));
  } else if (event.type === "react") {
    if (!replaying) social.showReaction(event);
  } else if (event.type === "chat") {
    social.addChat(event);
  } else if (event.type === "leave") {
    room.members.delete(event.id);
    room.colors.delete(event.id);
    if (playing && side && match.resign(side, "left", event.at)) finish();
  } else if (event.type === "start") {
    if (playing || event.id !== room.hostId || room.members.size < 2) return;
    const two = [...room.members.keys()]; // a chess room holds no more
    const order = (event.order || []).filter((id) => two.includes(id));
    // the score is between these two, so it starts again with a new opponent
    if (room.seats && !two.every((id) => id === room.seats.w || id === room.seats.b)) room.tally = new Tally();
    room.seats = seatPlayers(order.length === 2 ? order : two, room.seats);
    const player = (id) => ({ id, key: id, name: room.members.get(id), you: id === room.id, color: room.colors.get(id) });
    startGame({ w: player(room.seats.w), b: player(room.seats.b) }, { minutes: event.minutes || 0, at: event.at });
  } else if (playing && side && event.type === "move") {
    if (side === match.turn && match.move(event.from, event.to, event.promotion, event.at)) {
      if (seats[side].you) sending = false;
      afterMove();
    } else if (seats[side].you) { // it came too late, after a pause or a takeback: put the piece back
      sending = false;
      shown = null;
      render();
    }
  } else if (playing && side && event.type === "pause") {
    if (match.pause(side, event.at)) render();
  } else if (playing && side && event.type === "resume") {
    if (match.resume(event.at)) render();
  } else if (playing && side && event.type === "undo") {
    const undone = event.no ? [] : match.askUndo(side, event.at);
    if (event.no) match.refuseUndo(side);
    if (undone.length) afterUndo(undone);
    else render();
  } else if (playing && side && event.type === "giveup") {
    if (match.resign(side, "resign", event.at)) finish();
  } else if (playing && side && event.type === "draw") {
    if (match.offerDraw(side, event.at)) match.over ? finish() : render();
  }
  if (!$("lobby").hidden) renderLobby();
  else if (match && !$("play").hidden) renderButtons(); // who is in the room may have changed
}

// ---------- Startup ----------

initTools();
buildBoard();

function updateMode() {
  $("friend-options").hidden = mode() !== "friends";
  $("online-options").hidden = mode() !== "online";
  // whoever joins by code plays with the host's time
  $("time-field").hidden = mode() === "online" && $("code").value.trim() !== "";
}
for (const radio of document.querySelectorAll("input[name=mode]")) {
  radio.onchange = () => { updateMode(); rooms.refresh(); };
}
$("my-name").oninput = () => { $("room-error").textContent = ""; };
$("code").oninput = updateMode;
$("setup").onsubmit = (e) => {
  e.preventDefault();
  if (mode() === "online") enterRoom();
  else startLocal();
};
const startRoomGame = () => ({ type: "start", minutes: chosenMinutes() });
$("room-start").onclick = () => room.send(startRoomGame()).catch(() => {});
$("room-leave").onclick = () => { if (!closesRoomForOthers() || confirm(HOST_WARNING)) leaveRoom(); };
addEventListener("pagehide", () => room?.away());

$("flip").onclick = () => { flipped = !flipped; arrange(); renderCards(); };
$("arrow-mode").onclick = () => arrows.use("draw");
$("arrow-erase").onclick = () => {
  // a piece left picked up would move on the click that erases the last mark
  selected = null;
  arrows.use("erase");
  if (!sending) renderBoard();
};
$("resign").onclick = () => {
  const side = mySide() || match.turn;
  if (!confirm(room ? "Chịu thua ván này?" : `${nameOf(side)} (${SIDE_NAMES[side]}) chịu thua?`)) return;
  if (room) return send({ type: "giveup" });
  if (match.resign(side, "resign", clockNow())) finish();
};
$("draw").onclick = () => {
  if (room) return send({ type: "draw" });
  if (!confirm("Hai bên cùng đồng ý hòa?")) return;
  match.agreeDraw(clockNow());
  finish();
};
$("pause").onclick = () => {
  if (room) return send({ type: match.pausedBy ? "resume" : "pause" });
  if (match.pausedBy) match.resume(clockNow());
  else match.pause(match.turn, clockNow());
  selected = null;
  closePromotion();
  render();
};
$("undo").onclick = () => {
  if (room) return send({ type: "undo" });
  if (match.last) afterUndo(match.undo(match.last.color, clockNow()));
};
$("undo-no").onclick = () => send({ type: "undo", no: true });
$("again").onclick = () => (room ? send(startRoomGame()) : startLocal());
$("leave").onclick = () => {
  if (room) {
    const warning = closesRoomForOthers() ? HOST_WARNING
      : mySide() && !match.over ? "Rời phòng? Bạn sẽ bị tính thua." : null;
    if (!warning || confirm(warning)) leaveRoom();
    return;
  }
  if (match.over || !match.moves.length || confirm("Bỏ ván đang chơi?")) show("setup");
};
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !match) return;
  selected = null;
  arrows.clear();
  closePromotion();
  if (!sending) renderBoard();
});
setInterval(tickClocks, 100);

const invited = new URLSearchParams(location.search).get("room");
if (invited) {
  $("code").value = invited.slice(0, 4);
  document.querySelector("input[value=online]").checked = true;
}
updateMode();
const saved = Room.resume("chess");
if (saved) openRoom(saved);
else show("setup");
