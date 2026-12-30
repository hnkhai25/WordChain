import {
  ChainGame, Game, Scoreboard, buildDictionary, buildMisspellings, candidates, followers, groupOf, hasUnknownSyllable, initialsOf, isKnown, lookalike, nextRoundOrder, shuffle,
  suggestLetters, suggestStart, syllablesOf, tidy, wordKey, wordList as parseList,
} from "./logic.js";
import { isOnWiki } from "./wiki.js";
import { Room } from "./room.js";
import { EMOTIONS, THROWS, emotionIcon, floatUp, throwAt } from "./react.js";
import { isMuted, play, setMuted, unlock } from "./sound.js";
import "./scene.js";
import "./snow.js";

const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 8;
let dict, game, botTimer;
let room = null; // not null while in a networked room
let replaying = false; // no sounds while replaying old room events
let listTimer, listShown; // open room list
let lookup = 0; // bumped to ignore late Wikipedia results
const chats = new Map(); // message number -> { name, color, text, thread }, what replies point at
let replyTo = null; // number of the message being replied to
let localScore = new Scoreboard(), localRoster = ""; // score on this machine, for the same players
const scoreboard = () => (room ? room.score : localScore); // a room keeps its own

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function show(id) {
  for (const s of ["loading", "setup", "lobby", "play", "result"]) $(s).hidden = s !== id;
  if (id === "setup") refreshRooms();
}

// ---------- Game setup ----------

const letterOf = (input) => {
  const v = tidy(input.value);
  return v ? initialsOf(v)[0] : "";
};
const chosenLetters = () => letterOf($("letter1")) + letterOf($("letter2"));

function groupText(letters) {
  const { name, total } = groupOf(dict, letters);
  return `Nhóm ${name} · ${total} từ`;
}

const chaining = () => selected("game") === "chain";
// What a new game starts from: the opening word of a chain, or the two letters
const chosenStart = () => (chaining() ? { word: tidy($("start-word").value) } : { letters: chosenLetters() });

// Says what the chosen start gives, and whether a game can begin with it
function describeStart() {
  if (chaining()) {
    const { word } = chosenStart();
    if (word.split(" ").length !== 2) return { note: "Nhập từ mở đầu 2 tiếng, hoặc để máy đề xuất." };
    if (!isKnown(dict, word)) return { note: `“${word}” không có trong từ điển, hãy chọn từ khác.` };
    const next = word.split(" ")[1];
    const n = followers(dict, next).filter((w) => w.key !== wordKey(word)).length;
    return n ? { note: `Có ${n} từ bắt đầu bằng “${next}”.`, ready: true }
      : { note: `Không có từ nào nối được sau “${word}”.` };
  }
  const letters = chosenLetters();
  if (letters.length < 2) return { note: "Nhập hai chữ cái, hoặc để máy đề xuất." };
  return candidates(dict, letters).length ? { note: `${groupText(letters)} trong từ điển.`, ready: true }
    : { note: "Không có từ nào cho cặp này, hãy chọn cặp khác." };
}

function updateCount() {
  const { note, ready } = describeStart();
  $("count").textContent = note;
  $("start").disabled = !ready && selected("mode") !== "online";
  $("start").textContent = selected("mode") !== "online" ? "Bắt đầu" : $("code").value.trim() ? "Vào phòng" : "Tạo phòng";
  $("room-start").disabled = !ready || !room || room.members.size < 2;
}

function suggest() {
  if (chaining()) {
    $("start-word").value = suggestStart(dict, tidy($("start-word").value));
  } else {
    const [a, b] = suggestLetters(dict, selected("group"), chosenLetters());
    $("letter1").value = a.toUpperCase();
    $("letter2").value = b.toUpperCase();
  }
  updateCount();
}

function changeGame() {
  $("letter-options").hidden = chaining();
  $("chain-options").hidden = !chaining();
  if (chaining() && !$("start-word").value) suggest();
  else updateCount();
}

function addPlayer() {
  const row = el("div", null, "row");
  const input = el("input");
  input.maxLength = 20;
  const remove = el("button", "Xoá");
  remove.type = "button";
  remove.onclick = () => { row.remove(); renumberPlayers(); };
  row.append(input, remove);
  $("names").append(row);
  renumberPlayers();
}

function renumberPlayers() {
  const rows = [...$("names").children];
  rows.forEach((row, i) => {
    const input = row.querySelector("input");
    input.placeholder = `Người chơi ${i + 1}`;
    input.setAttribute("aria-label", `Tên người chơi ${i + 1}`);
    row.querySelector("button").hidden = rows.length <= 2;
  });
  $("add-player").hidden = rows.length >= MAX_PLAYERS;
}

const selected = (name) => document.querySelector(`input[name=${name}]:checked`).value;

function submitSetup() {
  if (selected("mode") === "online") return enterRoom();
  // The color belongs to the player (by input box), the turn order is random
  const players = selected("mode") === "bot"
    ? [{ name: "Bạn", you: true }, { name: "Máy", bot: selected("level") }]
    : [...$("names").querySelectorAll("input")].map((i) => ({ name: i.value.trim() || i.placeholder }));
  // Different players or another bot level start the score again
  const roster = JSON.stringify(players);
  if (roster !== localRoster) [localScore, localRoster] = [new Scoreboard(), roster];
  startGame(chosenStart(), shuffle(players.map((p, color) => ({ ...p, color }))));
}

// rounds: words per player in the earlier rounds of this game, one Map per round
function startGame({ word, letters }, players, rounds = []) {
  game = word ? new ChainGame(dict, word, players) : new Game(dict, letters, players);
  game.rounds = rounds;
  // the host may move on when the players are stuck
  $("next-round").hidden = !(room && room.hostId === room.id);
  $("next-round").disabled = false;
  $("next-round").textContent = word ? "Đổi từ mới" : "Đổi chữ mới";
  $("tiles").hidden = !!game.chain;
  $("chain").hidden = !game.chain;
  $("tile1").textContent = game.letters[0] || "";
  $("tile2").textContent = game.letters[1] || "";
  $("group").textContent = game.chain ? "" : groupText(game.letters); // a chain fills it in every turn
  $("word").placeholder = "";
  $("leave").textContent = room ? "Rời phòng" : "Ván mới";
  $("left").replaceChildren();
  $("right").replaceChildren();
  $("play").style.setProperty("--per-side", Math.ceil(game.players.length / 2)); // used to share the height between cards
  game.players.forEach((p, i) => {
    p.card = el("section");
    p.count = el("span", 0);
    p.list = el("ol");
    const title = el("h2");
    title.append(el("span", room && p.you ? `${p.name} (bạn)` : p.name, "name"));
    if (room) {
      title.append(reactButton(p));
      p.card.onclick = (e) => { if (!e.target.closest(".react-pop")) openReactions(p.card, p); };
    }
    title.append(p.count);
    p.card.append(title, p.list);
    $(i % 2 ? "right" : "left").append(p.card);
  });
  $("chat").hidden = !room; // only networked rooms have someone to chat with
  closeReactions();
  renderScore($("score"), game.players);
  // A spectator who joined mid-game has no card, so they send emotions from the chat box
  $("react-toggle").hidden = game.players.some((p) => p.you);
  show("play");
  scrollChat();
  nextTurn();
}

// Back to the letter screen, keeping mode, level and player names.
function newGame() {
  clearTimeout(botTimer); // the bot may still be "thinking"
  hideUnknown(); // drop any pending Wikipedia lookup
  suggest();
  show("setup");
  $("start").focus();
}

// Games won so far: "An 2 – 1 Bình" for two players, a ranking for more
function renderScore(node, players) {
  const score = scoreboard();
  node.hidden = !score.played;
  const name = (p) => el("span", p.name, `c${p.color}`);
  const wins = (p) => el("b", score.of(p));
  const seated = [...players].sort((a, b) => a.color - b.color); // the turn order changes every game
  const line = seated.length === 2
    ? [name(seated[0]), " ", wins(seated[0]), " – ", wins(seated[1]), " ", name(seated[1])]
    : seated.sort((a, b) => score.of(b) - score.of(a))
      .flatMap((p, i) => [i ? " · " : "", name(p), " ", wins(p)]);
  node.replaceChildren(el("small", `Tỉ số sau ${score.played} lượt`), ...line);
}

// Words per player in every round of the finished game, shown if it had more than one round
function renderRounds() {
  const rounds = game.rounds.length
    ? [...game.rounds, new Map(game.players.map((p) => [Scoreboard.keyOf(p), p.score]))] : [];
  const first = Math.max(0, rounds.length - 5); // only the latest rounds fit
  const total = (p) => rounds.reduce((sum, r) => sum + (r.get(Scoreboard.keyOf(p)) || 0), 0);
  const box = $("rounds");
  box.hidden = !rounds.length;
  if (rounds.length) {
    const row = (cells) => {
      const tr = el("tr");
      tr.append(...cells);
      return tr;
    };
    const head = row([el("th", "Tỉ số"), ...rounds.slice(first).map((_, i) => el("th", `Lượt ${first + i + 1}`)),
      el("th", "Tổng")]);
    const body = [...game.players].sort((a, b) => total(b) - total(a)).map((p) => row([
      el("td", p.name, `c${p.color}`),
      ...rounds.slice(first).map((r) => el("td", r.get(Scoreboard.keyOf(p)) ?? "–")),
      el("td", total(p)),
    ]));
    const table = el("table");
    table.append(head, ...body);
    box.replaceChildren(table);
  }
}

// ---------- During a game ----------

function sfx(name) {
  if (!replaying) play(name);
}

// Whether this player is playing on this machine
const isMine = (player) => !player.bot && (!room || player.you);

function renderCards() {
  for (const p of game.players) {
    p.card.className = `player c${p.color} ${p.out ? "out" : p === game.current ? "active" : ""}`;
    p.count.textContent = p.score;
  }
}

function setInputs(enabled) {
  for (const c of $("answer").elements) c.disabled = !enabled;
}

function nextTurn() {
  if (game.over) return showResult();
  const { current } = game;
  const mine = isMine(current);
  renderCards();
  if (game.chain) {
    $("chain-head").textContent = game.last.split(" ")[0];
    $("chain-next").textContent = game.syllable;
    $("group").textContent = `Nối tiếp tiếng “${game.syllable}” · còn ${game.missed.length} từ trong từ điển`;
    $("word").placeholder = `${game.syllable} …`;
  }
  $("turn").textContent = current.bot ? "Máy đang nghĩ…"
    : current.you ? "Đến lượt bạn" : `Đến lượt ${current.name}`;
  $("turn").className = `c${current.color}`;
  if (room && game.players.some((p) => p.you && p.out)) {
    $("turn").textContent = `Bạn đã bị loại, đang xem · lượt ${current.bot ? "Máy" : current.name}`;
  }
  $("error").textContent = "";
  hideUnknown();
  $("word").value = "";
  setInputs(mine);
  if (current.bot) botTimer = setTimeout(botTurn, 900);
  else if (mine && !$("chat-text").value && !replyTo) $("word").focus(); // do not take focus from a half-typed chat message
  if (mine) sfx("turn");
}

function botTurn() {
  const word = game.botWord();
  if (word) applyWord(word);
  else { game.giveUp(); nextTurn(); }
}

// A player submits a word: show rule errors, look further if the dictionary lacks it.
function submitWord(input, accepted = false) {
  hideUnknown();
  const error = game.checkRules(input);
  $("error").textContent = error || "";
  if (error) {
    sfx("wrong");
    return $("word").select();
  }
  if (!accepted && game.isUnknown(input)) {
    $("word").select();
    return checkOnline(tidy(input));
  }
  if (room) sendAction({ type: "word", word: tidy(input) });
  else applyWord(input);
}

function applyWord(input) {
  const player = game.current;
  if (game.isUnknown(input) ? game.accept(input) : game.play(input)) return;
  player.list.prepend(el("li", tidy(input))); // newest word on top
  player.list.scrollTop = 0; // if scrolled down to old words, go back to show the new one
  if (isMine(player)) sfx("correct");
  nextTurn();
}

function giveUp() {
  if (room) return sendAction({ type: "giveup" });
  floatUp(game.current.card, "cry"); // called before the result screen can hide the card
  game.giveUp();
  nextTurn();
}

function hideUnknown() {
  lookup++;
  $("accept").hidden = $("checking").hidden = true;
}

// Not in the dictionary: ask Wikipedia. Found means accepted, otherwise the player decides.
async function checkOnline(word) {
  if (dict.banned.has(wordKey(word))) {
    $("error").textContent = `“${word}” là từ tục, không được tính.`;
    return sfx("wrong");
  }
  const right = dict.misspelled.get(wordKey(word));
  if (right) { // a known misspelling is refused, even though Wikipedia may contain it
    $("error").textContent = `“${word}” viết sai chính tả, đúng là “${right}”.`;
    return sfx("wrong");
  }
  // Wikipedia has typos too, so it is not asked about a likely one: the players decide
  const meant = lookalike(dict, word);
  if (meant || hasUnknownSyllable(dict.syllables, word)) {
    $("error").textContent = meant ? `Có phải bạn muốn gõ “${meant}”?`
      : `Không tìm thấy “${word}”, hãy kiểm tra lại chính tả.`;
    $("accept").hidden = false;
    return sfx("wrong");
  }
  const id = lookup;
  $("checking").hidden = false;
  let found = false;
  let message = `“${word}” không có trong từ điển và ít thấy trên Wikipedia.`;
  try {
    found = await isOnWiki(word, (w) => dict.words.has(wordKey(w)));
  } catch {
    message = `“${word}” không có trong từ điển, và không kiểm tra thêm trên mạng được.`;
  }
  if (id !== lookup) return; // another word was typed, the player gave up or a new game began
  if (found) return acceptWord(word);
  $("checking").hidden = true;
  $("error").textContent = message;
  $("accept").hidden = false;
  sfx("wrong");
}

// Accept a word and save it to custom-words.txt. If the server refuses this machine (403), it lasts until reload.
async function acceptWord(word) {
  submitWord(word, true);
  try {
    const res = await fetch("api/words", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word }),
    });
    if (!res.ok && res.status !== 403) throw new Error(res.status);
  } catch (err) {
    alert(`Từ “${word}” được tính trong ván này nhưng chưa lưu được vào custom-words.txt.`);
  }
}

// ---------- Result ----------

function wordList(words) {
  const ul = el("ul", null, "words");
  const sorted = [...words].sort((a, b) => a.text.localeCompare(b.text, "vi"));
  ul.append(...sorted.map((w) => el("li", w.text)));
  return ul;
}

function showResult() {
  hideUnknown();
  if (room && !replaying && room.hostId === room.id) room.send({ type: "end" }).catch(() => {});
  scoreboard().add(game); // runs once per game, also while a room is replayed after a reload
  renderScore($("result-score"), game.players);
  renderRounds();
  const [winner] = game.winners;
  $("verdict").textContent = winner.bot ? "Máy thắng rồi!"
    : winner.you ? "Bạn là Vua Tiếng Việt!" : `${winner.name} là Vua Tiếng Việt!`;
  const chained = game.players.reduce((sum, p) => sum + p.score, 0);
  $("summary").textContent = game.chain
    ? `Nối từ · mở đầu “${game.start}” · đã nối ${chained} từ`
    : `Hai chữ cái: ${game.letters.toUpperCase().split("").join(" – ")} · ${groupText(game.letters)}`;
  $("missed-title").textContent = game.chain ? `Có thể nối tiếp “${game.syllable}”` : "Từ bỏ lỡ";
  $("faces").replaceChildren(...game.players.map((p) => {
    const face = el("span", p.out ? "😭" : "😄", "face");
    face.setAttribute("role", "img");
    face.setAttribute("aria-label", p.out ? "Thua" : "Thắng");
    const li = el("li", null, `c${p.color}${p.out ? "" : " winner"}`);
    li.append(face, el("strong", p.name), el("span", `${p.score} từ`));
    return li;
  }));

  const common = game.missed.filter((w) => w.common);
  const rare = game.missed.filter((w) => !w.common);
  $("missed").replaceChildren();
  if (common.length) $("missed").append(el("p", `${common.length} từ thông dụng`, "note"), wordList(common));
  if (rare.length) {
    const details = el("details");
    details.append(el("summary", `${rare.length} từ ít gặp hơn`), wordList(rare));
    $("missed").append(details);
  }
  if (!game.missed.length) {
    $("missed").append(el("p", game.chain ? "Không còn từ nào nối được." : "Không bỏ lỡ từ nào.", "note"));
  }
  show("result");
  $("verdict").focus();
}

// ---------- Networked rooms ----------

function renderRooms(rooms) {
  const data = JSON.stringify(rooms);
  if (data === listShown) return; // do not redraw, so a button being clicked is not replaced
  listShown = data;
  const items = rooms.map((r) => {
    const info = el("div", `Phòng của ${r.host}`);
    info.append(el("small", `${r.code} · ${r.players}/8 người · ${r.playing ? "đang chơi" : "đang chờ"}`));
    const button = el("button", r.full ? "Đầy" : r.playing ? "Vào xem" : "Vào");
    button.type = "button";
    button.disabled = r.full;
    button.onclick = () => { button.disabled = true; enterRoom(r.code); };
    const li = el("li");
    li.append(info, button);
    return li;
  });
  $("room-list").replaceChildren(...(items.length ? items : [el("li", "Chưa có phòng nào. Hãy tạo phòng mới.")]));
}

// Refresh the list every 3 seconds, only while it is visible.
async function refreshRooms() {
  clearTimeout(listTimer);
  if ($("setup").hidden || selected("mode") !== "online") return;
  try {
    const res = await fetch("api/rooms", { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(res.status);
    renderRooms((await res.json()).rooms);
  } catch {
    listShown = null;
    $("room-list").replaceChildren(el("li", "Không tải được danh sách phòng."));
  }
  clearTimeout(listTimer);
  listTimer = setTimeout(refreshRooms, 3000);
}

async function enterRoom(code = $("code").value.trim().toUpperCase()) {
  $("room-error").textContent = "";
  const name = $("my-name").value.trim();
  if (!name) {
    $("room-error").textContent = "Hãy nhập tên của bạn trước khi vào phòng.";
    $("my-name").focus();
    listShown = null; // redraw so a clicked room button works again
    return refreshRooms();
  }
  $("start").disabled = true;
  try {
    openRoom(await Room.enter(code, name));
  } catch (err) {
    $("room-error").textContent = [404, 410].includes(err.status) ? "Không có phòng này, hãy kiểm tra lại mã."
      : err.status === 409 ? "Phòng đã đủ 8 người." : "Không vào được phòng, hãy thử lại.";
    listShown = null; // redraw so the button can be clicked again
    refreshRooms();
  }
  updateCount();
}

function openRoom(newRoom) {
  room = newRoom;
  room.score = new Scoreboard();
  game = null;
  $("lobby-letters").append($("letters-field"));
  showLobby();
  room.listen({
    onEvent: async (event, live) => {
      replaying = !live;
      try {
        await applyEvent(event);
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
  game = null;
  hideUnknown();
  $("offline").hidden = true;
  $("chat").hidden = true;
  closeReactions();
  $("chat-log").replaceChildren();
  chats.clear();
  setReply(null);
  $("chat-text").value = "";
  $("code").value = "";
  $("setup").prepend($("letters-field"));
  updateMode();
  show("setup");
}

// The host leaving closes the room for everyone, so ask first
const closesRoomForOthers = () => room.hostId === room.id && room.members.size > 1;
const HOST_WARNING = "Bạn là chủ phòng, rời đi sẽ đóng phòng của mọi người. Rời phòng?";

async function leaveRoom() {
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
    const a = el("a", `${link}/?room=${room.code}`);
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
    el("li", name + (id === room.id ? " (bạn)" : "") + (id === room.hostId ? " – chủ phòng" : "")
      + (room.score.played ? ` · ${room.score.of({ id })} điểm` : ""), `c${room.colors.get(id)}`)));
  $("letters-field").hidden = $("room-start").hidden = !isHost;
  $("lobby-status").textContent = room.members.size < 2 ? "Đang chờ người khác vào phòng…"
    : isHost ? "" : `Đang chờ ${room.members.get(room.hostId)} bắt đầu…`;
  updateCount();
}

async function sendAction(action) {
  const sender = room;
  setInputs(false); // wait for the server to confirm, to avoid sending twice
  try {
    await sender.send(action);
  } catch {
    if (room !== sender) return;
    $("error").textContent = "Không gửi được, hãy thử lại.";
    if (game && !game.over && game.current.you) setInputs(true);
  }
}

function scrollChat() {
  $("chat-log").scrollTop = $("chat-log").scrollHeight;
}

function addChat(event) {
  const name = room.members.get(event.id), color = room.colors.get(event.id);
  const line = el("li", null, `c${color}`);
  line.append(el("strong", `${name}: `), event.text); // inserted as text, never as HTML
  // A reply sits indented under the message it answers, replies to a reply stay in that same thread
  const answered = chats.get(event.reply)?.thread;
  const thread = answered?.isConnected ? answered : line; // the old message may have been dropped
  if (event.n) {
    chats.set(event.n, { name, color, text: event.text, thread });
    const reply = el("button", "↩", "reply");
    reply.type = "button";
    reply.title = "Trả lời";
    reply.setAttribute("aria-label", "Trả lời");
    reply.onclick = () => { setReply(event.n); $("chat-text").focus(); };
    line.append(" ", reply);
  }
  if (thread !== line) {
    const replies = thread.querySelector("ul") || thread.appendChild(el("ul"));
    replies.append(line);
  }
  $("chat-log").append(thread); // a thread with a new reply moves down, so nobody misses it
  while ($("chat-log").children.length > 100) $("chat-log").firstChild.remove();
  scrollChat();
}

// Show which message the next one replies to, or nothing
function setReply(number) {
  replyTo = number;
  const quoted = chats.get(number);
  $("reply-bar").hidden = !quoted;
  if (!quoted) return $("reply-to").replaceChildren();
  $("reply-to").className = `c${quoted.color}`;
  $("reply-to").replaceChildren("Trả lời ", el("strong", `${quoted.name}: `), quoted.text);
}

async function sendChat(event) {
  event.preventDefault();
  const input = $("chat-text");
  const text = input.value.trim();
  if (!text || !room) return;
  input.value = "";
  const reply = replyTo;
  setReply(null);
  try {
    await room.send({ type: "chat", text, reply });
  } catch {
    if (room && !input.value) { // put it back so it can be sent again
      input.value = text;
      setReply(reply);
    }
  }
}

// ---------- Emotions and throwing ----------

let popup = null; // the open picker

function closeReactions() {
  popup?.remove();
  popup = null;
}

// Small button next to the name, showing the card is clickable (clicking anywhere on it works too)
function reactButton(player) {
  const button = el("button", player.you ? null : "🍅", "react-open");
  button.type = "button";
  if (player.you) button.append($("react-toggle").querySelector("svg").cloneNode(true));
  button.title = player.you ? "Thả cảm xúc" : `Ném đồ vào ${player.name}`;
  button.setAttribute("aria-label", button.title);
  return button;
}

// Own card (or the chat button) offers emotions, another card offers things to throw at that player
function openReactions(anchor, player) {
  const wasOpen = popup?.parentElement === anchor;
  closeReactions();
  if (wasOpen) return;
  const own = !player || player.you;
  if (!own && !room.members.has(player.id)) return; // that player has left the room
  popup = el("div", null, "react-pop");
  popup.setAttribute("role", "group");
  popup.setAttribute("aria-label", own ? "Cảm xúc" : `Ném vào ${player.name}`);
  const choices = own
    ? Object.entries(EMOTIONS).map(([kind, label]) => [kind, emotionIcon(kind), label])
    : Object.entries(THROWS).map(([kind, [emoji, label]]) => [kind, emoji, label]);
  for (const [kind, icon, label] of choices) {
    const button = el("button", null, "emoji");
    button.append(icon);
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.onclick = () => { closeReactions(); sendReaction(kind, own ? undefined : player.id); };
    popup.append(button);
  }
  anchor.append(popup);
}

function sendReaction(what, to) {
  room.send({ type: "react", what, to }).catch(() => {}); // the server ignores clicks that come too fast
  if (game && !game.over && isMine(game.current)) $("word").focus();
}

function showReaction(event) {
  if ($("play").hidden) return;
  const cardOf = (id) => game.players.find((p) => p.id === id)?.card;
  const from = cardOf(event.id) || $("chat"); // spectators have no card
  if (Object.hasOwn(EMOTIONS, event.what)) return floatUp(from, event.what);
  const card = cardOf(event.to);
  if (card && Object.hasOwn(THROWS, event.what)) throwAt(from, card, event.what);
}

// Every machine runs the same event sequence. Out-of-turn events are ignored the same way everywhere.
async function applyEvent(event) {
  const playing = game && !game.over;
  const player = game?.players.find((p) => p.id === event.id);
  const isTurn = playing && player === game.current;
  if (event.type === "join") {
    room.members.set(event.id, event.name);
    const taken = new Set(room.colors.values());
    room.colors.set(event.id, [0, 1, 2, 3, 4, 5, 6, 7].find((color) => !taken.has(color)));
  } else if (event.type === "react") {
    if (!replaying) showReaction(event); // not replayed after a reload
  } else if (event.type === "chat") {
    addChat(event);
  } else if (event.type === "leave") {
    room.members.delete(event.id);
    room.colors.delete(event.id);
    if (playing && player && !player.out) {
      game.remove(player);
      if (isTurn || game.over) nextTurn();
      else renderCards();
    }
  } else if (event.type === "start") {
    // "next" moves a running game on to a new round, any other start needs no game running
    if (Boolean(event.next) !== Boolean(playing) || event.id !== room.hostId || room.members.size < 2) return;
    const current = room;
    const fresh = await loadDictionary(); // so every machine uses the same dictionary
    if (room !== current) return;
    dict = fresh;
    const drawn = (event.order || []).filter((id) => room.members.has(id));
    const ids = event.next ? nextRoundOrder(game.players.map((p) => p.id), game.turn, room.members)
      : [...drawn, ...[...room.members.keys()].filter((id) => !drawn.includes(id))];
    const rounds = event.next
      ? [...game.rounds, new Map(game.players.map((p) => [Scoreboard.keyOf(p), p.score]))] : [];
    // the round that is cut short goes to whoever gave its last word
    const scorer = event.next ? room.score.addRound(game) : null;
    startGame(event, ids.map((id) => ({
      id, name: room.members.get(id), you: id === room.id, color: room.colors.get(id),
    })), rounds);
    if (event.next) {
      const point = scorer ? ` ${scorer.name} được 1 điểm.` : " Lượt trước không ai được điểm.";
      $("chat-log").append(el("li", `— Chủ phòng mở lượt ${rounds.length + 1}.${point} —`, "note"));
      scrollChat();
    }
  } else if (isTurn && event.type === "word") {
    applyWord(event.word);
  } else if (isTurn && event.type === "giveup") {
    if (!replaying) floatUp(player.card, "cry"); // everyone in the room sees it
    game.giveUp();
    nextTurn();
  }
  if (!$("lobby").hidden) renderLobby();
}

// ---------- Startup ----------

function renderMute() {
  $("mute").setAttribute("aria-pressed", isMuted());
}
$("mute").onclick = () => { setMuted(!isMuted()); renderMute(); };
renderMute();
for (const type of ["pointerdown", "click", "keydown"]) document.addEventListener(type, unlock, true);

function renderTheme() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("theme").setAttribute("aria-pressed", dark);
}
$("theme").onclick = () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("theme", next);
  renderTheme();
};
renderTheme();

$("suggest").onclick = $("suggest-word").onclick = suggest;
for (const radio of document.querySelectorAll("input[name=game]")) radio.onchange = changeGame;
$("start-word").oninput = updateCount;
// Changing the group immediately suggests a new pair from it
for (const radio of document.querySelectorAll("input[name=group]")) radio.onchange = suggest;
$("add-player").onclick = addPlayer;
// Each box holds exactly one letter: the newly typed one (just before the caret) replaces the old.
// No maxlength: it blocks typing over an unselected letter and is ignored while an IME is composing.
function clampLetter(input) {
  const onlyLetters = (s) => s.normalize("NFC").replace(/[^\p{L}]/gu, "");
  const typed = onlyLetters(input.value.slice(0, input.selectionStart)).slice(-1) || onlyLetters(input.value)[0];
  const letter = typed ? initialsOf(typed).toUpperCase() : "";
  if (input.value !== letter) input.value = letter;
  if (document.activeElement === input) input.select(); // always selected, so typing replaces it
  updateCount();
}
for (const id of ["letter1", "letter2"]) {
  $(id).oninput = (e) => {
    // Leave it while composing one letter (d → đ), cut at once when it becomes two ("sê").
    if (e.isComposing && e.target.value.normalize("NFC").length <= 1) return;
    clampLetter(e.target);
  };
  $(id).addEventListener("compositionend", (e) => clampLetter(e.target));
  // Select on mouse clicks too, because the click moves the caret after focus
  $(id).onfocus = $(id).onclick = (e) => e.target.select();
}

function updateMode() {
  const mode = selected("mode");
  $("bot-options").hidden = mode !== "bot";
  $("friend-options").hidden = mode !== "friends";
  $("online-options").hidden = mode !== "online";
  // The room creator picks letters now (can still change in the room), someone joining by code does not
  $("letters-field").hidden = mode === "online" && $("code").value.trim() !== "";
  updateCount();
}
for (const radio of document.querySelectorAll("input[name=mode]")) {
  radio.onchange = () => { updateMode(); refreshRooms(); };
}
$("code").oninput = updateMode;
$("my-name").oninput = () => { $("room-error").textContent = ""; };
$("setup").onsubmit = (e) => { e.preventDefault(); submitSetup(); };
$("answer").onsubmit = (e) => { e.preventDefault(); submitWord($("word").value); };
$("accept").onclick = () => acceptWord(tidy($("word").value));
$("word").oninput = hideUnknown;
$("give-up").onclick = giveUp;
$("room-start").onclick = () => room.send({ type: "start", ...chosenStart() }).catch(() => {});
$("next-round").onclick = async () => {
  if (!confirm("Bỏ lượt này và bắt đầu lượt mới cho mọi người?")) return;
  const start = game.chain ? { word: suggestStart(dict, game.start) }
    : { letters: suggestLetters(dict, selected("group"), game.letters) };
  $("next-round").disabled = true; // a double click would skip a round
  try {
    await room.send({ type: "start", next: true, ...start });
  } catch {
    $("next-round").disabled = false;
    $("error").textContent = "Không gửi được, hãy thử lại.";
  }
};
$("room-leave").onclick = () => { if (!closesRoomForOthers() || confirm(HOST_WARNING)) leaveRoom(); };
addEventListener("pagehide", () => room?.away());
$("chat-form").onsubmit = sendChat;
$("react-toggle").onclick = () => openReactions($("chat"));
// Clicking outside or pressing Esc closes the picker
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".react-pop, .player, #react-toggle")) closeReactions();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeReactions(); setReply(null); } });
$("reply-cancel").onclick = () => { setReply(null); $("chat-text").focus(); };
$("again").onclick = () => (room ? (suggest(), showLobby()) : newGame());
$("leave").onclick = () => {
  if (room) {
    const stillIn = game.players.some((p) => p.you && !p.out); // a spectator loses nothing
    const warning = closesRoomForOthers() ? HOST_WARNING
      : stillIn ? "Rời phòng? Nếu đang chơi, bạn sẽ bị tính thua." : null;
    if (!warning || confirm(warning)) leaveRoom();
    return;
  }
  if (!game.players.some((p) => p.score) || confirm("Bỏ ván đang chơi để bắt đầu ván mới?")) newGame();
};

async function load(file, optional = false) {
  const res = await fetch(file);
  if (res.ok) return res.text();
  if (optional) return "";
  throw new Error(`${file}: ${res.status}`);
}

async function loadDictionary() {
  const [main, custom, wiktionary, misspelled, vulgar] = await Promise.all([
    load("dictionary.txt"), load("custom-words.txt", true),
    load("wiktionary.txt", true), load("misspelled.txt", true), load("vulgar.txt", true),
  ]);
  const banned = parseList(vulgar);
  // the first line for a word wins, so the player's own words go before Wiktionary's
  return {
    ...buildDictionary([main, custom, wiktionary], banned), banned, misspelled: buildMisspellings(misspelled),
    syllables: syllablesOf([main, wiktionary]), // not the added words: one of them may itself be a typo
  };
}

try {
  dict = await loadDictionary();
  addPlayer();
  addPlayer();
  changeGame();
  suggest();
  const invited = new URLSearchParams(location.search).get("room");
  if (invited) {
    $("code").value = invited.slice(0, 4);
    document.querySelector("input[value=online]").checked = true;
  }
  updateMode();
  const saved = Room.resume();
  if (saved) openRoom(saved);
  else show("setup");
} catch (err) {
  $("loading").textContent = `Không tải được từ điển (${err.message}). Hãy chạy game bằng play.bat.`;
}
