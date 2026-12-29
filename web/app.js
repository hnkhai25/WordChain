import { Game, buildDictionary, candidates, groupOf, initialsOf, shuffle, suggestLetters, tidy, wordKey } from "./logic.js";
import { isOnWiki } from "./wiki.js";
import { Room } from "./room.js";
import { isMuted, play, setMuted, unlock } from "./sound.js";
import "./scene.js";
import "./snow.js";

const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 6;
let dict, game, botTimer;
let room = null; // khác null khi đang ở phòng chơi qua mạng
let replaying = false; // đang xem lại sự kiện cũ của phòng thì không phát tiếng
let listTimer, listShown; // danh sách phòng đang mở
let lookup = 0; // tăng lên để bỏ qua kết quả Wikipedia về trễ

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

// ---------- Thiết lập ván ----------

const letterOf = (input) => {
  const v = tidy(input.value);
  return v ? initialsOf(v)[0] : "";
};
const chosenLetters = () => letterOf($("letter1")) + letterOf($("letter2"));

function groupText(letters) {
  const { name, total } = groupOf(dict, letters);
  return `Nhóm ${name} · ${total} từ`;
}

function updateCount() {
  const letters = chosenLetters();
  const n = letters.length === 2 ? candidates(dict, letters).length : 0;
  $("count").textContent = letters.length < 2
    ? "Nhập hai chữ cái, hoặc để máy đề xuất."
    : n ? `${groupText(letters)} trong từ điển.` : "Không có từ nào cho cặp này, hãy chọn cặp khác.";
  $("start").disabled = !n && selected("mode") !== "online";
  $("start").textContent = selected("mode") !== "online" ? "Bắt đầu" : $("code").value.trim() ? "Vào phòng" : "Tạo phòng";
  $("room-start").disabled = !n || !room || room.members.size < 2;
}

function suggest() {
  const [a, b] = suggestLetters(dict, selected("group"), chosenLetters());
  $("letter1").value = a.toUpperCase();
  $("letter2").value = b.toUpperCase();
  updateCount();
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
  // Màu gắn với người (theo ô đã nhập), còn thứ tự đánh thì bốc ngẫu nhiên
  const players = selected("mode") === "bot"
    ? [{ name: "Bạn", you: true }, { name: "Máy", bot: selected("level") }]
    : [...$("names").querySelectorAll("input")].map((i) => ({ name: i.value.trim() || i.placeholder }));
  startGame(chosenLetters(), shuffle(players.map((p, color) => ({ ...p, color }))));
}

function startGame(letters, players) {
  game = new Game(dict, letters, players);
  $("tile1").textContent = game.letters[0];
  $("tile2").textContent = game.letters[1];
  $("group").textContent = groupText(game.letters);
  $("leave").textContent = room ? "Rời phòng" : "Ván mới";
  $("left").replaceChildren();
  $("right").replaceChildren();
  $("play").style.setProperty("--per-side", Math.ceil(game.players.length / 2)); // để chia chiều cao cho các thẻ
  game.players.forEach((p, i) => {
    p.card = el("section");
    p.count = el("span", 0);
    p.list = el("ol");
    const title = el("h2");
    title.append(el("span", room && p.you ? `${p.name} (bạn)` : p.name, "name"), p.count);
    p.card.append(title, p.list);
    $(i % 2 ? "right" : "left").append(p.card);
  });
  $("chat").hidden = !room; // chỉ phòng nhiều máy mới có người để nhắn
  show("play");
  scrollChat();
  nextTurn();
}

// Về màn hình chọn chữ, giữ nguyên chế độ, độ khó và tên người chơi.
function newGame() {
  clearTimeout(botTimer); // máy có thể đang "nghĩ" dở
  hideUnknown(); // bỏ lượt tra Wikipedia đang dở
  suggest();
  show("setup");
  $("start").focus();
}

// ---------- Trong ván ----------

function sfx(name) {
  if (!replaying) play(name);
}

// Người chơi này có đang dùng máy này không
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
  $("turn").textContent = current.bot ? "Máy đang nghĩ…"
    : current.you ? "Đến lượt bạn" : `Đến lượt ${current.name}`;
  $("turn").className = `c${current.color}`;
  $("error").textContent = "";
  hideUnknown();
  $("word").value = "";
  setInputs(mine);
  if (current.bot) botTimer = setTimeout(botTurn, 900);
  else if (mine && !$("chat-text").value) $("word").focus(); // đang gõ dở tin nhắn thì không giành ô
  if (mine) sfx("turn");
}

function botTurn() {
  const word = game.botWord();
  if (word) applyWord(word);
  else { game.giveUp(); nextTurn(); }
}

// Người chơi gửi từ: báo lỗi nếu sai luật, tra thêm nếu từ điển không có.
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
  player.list.prepend(el("li", tidy(input))); // từ mới nhất nằm trên cùng
  player.list.scrollTop = 0; // đang cuộn xem từ cũ thì quay lại để thấy từ mới
  if (isMine(player)) sfx("correct");
  nextTurn();
}

function giveUp() {
  if (room) return sendAction({ type: "giveup" });
  game.giveUp();
  nextTurn();
}

function hideUnknown() {
  lookup++;
  $("accept").hidden = $("checking").hidden = true;
}

// Từ điển không có thì tra Wikipedia: có thì tính luôn, không thì để người chơi tự quyết.
async function checkOnline(word) {
  const id = lookup;
  $("checking").hidden = false;
  let found = false;
  let message = `Không tìm thấy “${word}”.`;
  try {
    found = await isOnWiki(word, (w) => dict.words.has(wordKey(w)));
  } catch {
    message = `“${word}” không có trong từ điển, và không kiểm tra thêm trên mạng được.`;
  }
  if (id !== lookup) return; // đã gõ từ khác, chịu thua hoặc sang ván mới
  if (found) return acceptWord(word);
  $("checking").hidden = true;
  $("error").textContent = message;
  $("accept").hidden = false;
  sfx("wrong");
}

// Tính từ và lưu vào custom-words.txt. Nếu server không cho máy này lưu (403), từ chỉ có hiệu lực tới khi tải lại.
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

// ---------- Kết quả ----------

function wordList(words) {
  const ul = el("ul", null, "words");
  const sorted = [...words].sort((a, b) => a.text.localeCompare(b.text, "vi"));
  ul.append(...sorted.map((w) => el("li", w.text)));
  return ul;
}

function showResult() {
  hideUnknown();
  if (room && !replaying && room.hostId === room.id) room.send({ type: "end" }).catch(() => {});
  const [winner] = game.winners;
  $("verdict").textContent = game.exhausted ? "Hoà! Đã tìm hết mọi từ."
    : winner.bot ? "Máy thắng rồi!"
    : winner.you ? "Bạn là Vua Tiếng Việt!" : `${winner.name} là Vua Tiếng Việt!`;
  $("summary").textContent = `Hai chữ cái: ${game.letters.toUpperCase().split("").join(" – ")} · ${groupText(game.letters)}`;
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
  if (!game.missed.length) $("missed").append(el("p", "Không bỏ lỡ từ nào.", "note"));
  show("result");
  $("verdict").focus();
}

// ---------- Phòng chơi qua mạng ----------

function renderRooms(rooms) {
  const data = JSON.stringify(rooms);
  if (data === listShown) return; // không vẽ lại để nút đang bấm không bị thay mất
  listShown = data;
  const items = rooms.map((r) => {
    const info = el("div", `Phòng của ${r.host}`);
    info.append(el("small", `${r.code} · ${r.players}/6 người · ${r.playing ? "đang chơi" : "đang chờ"}`));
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

// Cập nhật danh sách mỗi 3 giây, chỉ khi đang xem nó.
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
  $("start").disabled = true;
  try {
    openRoom(await Room.enter(code, $("my-name").value.trim()));
  } catch (err) {
    $("room-error").textContent = [404, 410].includes(err.status) ? "Không có phòng này, hãy kiểm tra lại mã."
      : err.status === 409 ? "Phòng đã đủ 6 người." : "Không vào được phòng, hãy thử lại.";
    listShown = null; // vẽ lại để nút bấm được tiếp
    refreshRooms();
  }
  updateCount();
}

function openRoom(newRoom) {
  room = newRoom;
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
  $("chat-log").replaceChildren();
  $("chat-text").value = "";
  $("code").value = "";
  $("setup").prepend($("letters-field"));
  updateMode();
  show("setup");
}

// Chủ phòng rời là đóng phòng của mọi người, nên hỏi lại cho chắc
const closesRoomForOthers = () => room.hostId === room.id && room.members.size > 1;
const HOST_WARNING = "Bạn là chủ phòng, rời đi sẽ đóng phòng của mọi người. Rời phòng?";

async function leaveRoom() {
  room.send({ type: "leave" }).catch(() => {}); // không gửi được thì server tự loại sau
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
    el("li", name + (id === room.id ? " (bạn)" : "") + (id === room.hostId ? " – chủ phòng" : ""), `c${room.colors.get(id)}`)));
  $("letters-field").hidden = $("room-start").hidden = !isHost;
  $("lobby-status").textContent = room.members.size < 2 ? "Đang chờ người khác vào phòng…"
    : isHost ? "" : `Đang chờ ${room.members.get(room.hostId)} bắt đầu…`;
  updateCount();
}

async function sendAction(action) {
  const sender = room;
  setInputs(false); // chờ server xác nhận, tránh gửi hai lần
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

function addChat(name, text, color) {
  const line = el("li", null, `c${color}`);
  line.append(el("strong", `${name}: `), text); // chèn dạng chữ, không bao giờ thành HTML
  $("chat-log").append(line);
  while ($("chat-log").children.length > 100) $("chat-log").firstChild.remove();
  scrollChat();
}

async function sendChat(event) {
  event.preventDefault();
  const input = $("chat-text");
  const text = input.value.trim();
  if (!text || !room) return;
  input.value = "";
  try {
    await room.send({ type: "chat", text });
  } catch {
    if (room && !input.value) input.value = text; // trả lại để bấm gửi lần nữa
  }
}

// Mọi máy chạy cùng chuỗi sự kiện này. Sự kiện sai lượt bị bỏ qua giống nhau ở mọi máy.
async function applyEvent(event) {
  const playing = game && !game.over;
  const player = game?.players.find((p) => p.id === event.id);
  const isTurn = playing && player === game.current;
  if (event.type === "join") {
    room.members.set(event.id, event.name);
    const taken = new Set(room.colors.values());
    room.colors.set(event.id, [0, 1, 2, 3, 4, 5].find((color) => !taken.has(color)));
  } else if (event.type === "chat") {
    addChat(room.members.get(event.id), event.text, room.colors.get(event.id));
  } else if (event.type === "leave") {
    room.members.delete(event.id);
    room.colors.delete(event.id);
    if (playing && player && !player.out) {
      game.remove(player);
      if (isTurn || game.over) nextTurn();
      else renderCards();
    }
  } else if (event.type === "start") {
    if (playing || event.id !== room.hostId || room.members.size < 2) return;
    const current = room;
    const fresh = await loadDictionary(); // để mọi máy dùng cùng một từ điển
    if (room !== current) return;
    dict = fresh;
    const drawn = (event.order || []).filter((id) => room.members.has(id));
    const ids = [...drawn, ...[...room.members.keys()].filter((id) => !drawn.includes(id))];
    startGame(event.letters, ids.map((id) => ({
      id, name: room.members.get(id), you: id === room.id, color: room.colors.get(id),
    })));
  } else if (isTurn && event.type === "word") {
    applyWord(event.word);
  } else if (isTurn && event.type === "giveup") {
    game.giveUp();
    nextTurn();
  }
  if (!$("lobby").hidden) renderLobby();
}

// ---------- Khởi động ----------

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

$("suggest").onclick = suggest;
// Đổi nhóm là ra ngay cặp chữ mới của nhóm đó
for (const radio of document.querySelectorAll("input[name=group]")) radio.onchange = suggest;
$("add-player").onclick = addPlayer;
// Mỗi ô đúng một chữ: chữ mới gõ (ngay trước con trỏ) thay cho chữ cũ. Không dùng maxlength vì nó
// chặn việc gõ đè khi chữ cũ không được bôi đen, và không có tác dụng khi bộ gõ đang ghép chữ.
function clampLetter(input) {
  const onlyLetters = (s) => s.normalize("NFC").replace(/[^\p{L}]/gu, "");
  const typed = onlyLetters(input.value.slice(0, input.selectionStart)).slice(-1) || onlyLetters(input.value)[0];
  const letter = typed ? initialsOf(typed).toUpperCase() : "";
  if (input.value !== letter) input.value = letter;
  if (document.activeElement === input) input.select(); // luôn bôi đen để gõ tiếp là thay
  updateCount();
}
for (const id of ["letter1", "letter2"]) {
  $(id).oninput = (e) => {
    // Đang ghép ra một chữ (d → đ) thì để yên, đã thành hai chữ ("sê") thì cắt ngay.
    if (e.isComposing && e.target.value.normalize("NFC").length <= 1) return;
    clampLetter(e.target);
  };
  $(id).addEventListener("compositionend", (e) => clampLetter(e.target));
  // Bôi đen cả khi bấm chuột, vì cú bấm đặt lại con trỏ sau khi focus
  $(id).onfocus = $(id).onclick = (e) => e.target.select();
}

function updateMode() {
  const mode = selected("mode");
  $("bot-options").hidden = mode !== "bot";
  $("friend-options").hidden = mode !== "friends";
  $("online-options").hidden = mode !== "online";
  // Người tạo phòng chọn chữ luôn (vẫn đổi được trong phòng), người vào bằng mã thì không
  $("letters-field").hidden = mode === "online" && $("code").value.trim() !== "";
  updateCount();
}
for (const radio of document.querySelectorAll("input[name=mode]")) {
  radio.onchange = () => { updateMode(); refreshRooms(); };
}
$("code").oninput = updateMode;
$("setup").onsubmit = (e) => { e.preventDefault(); submitSetup(); };
$("answer").onsubmit = (e) => { e.preventDefault(); submitWord($("word").value); };
$("accept").onclick = () => acceptWord(tidy($("word").value));
$("word").oninput = hideUnknown;
$("give-up").onclick = giveUp;
$("room-start").onclick = () => room.send({ type: "start", letters: chosenLetters() }).catch(() => {});
$("room-leave").onclick = () => { if (!closesRoomForOthers() || confirm(HOST_WARNING)) leaveRoom(); };
addEventListener("pagehide", () => room?.away());
$("chat-form").onsubmit = sendChat;
$("again").onclick = () => (room ? (suggest(), showLobby()) : newGame());
$("leave").onclick = () => {
  if (room) {
    const stillIn = game.players.some((p) => p.you && !p.out); // người vào xem thì không mất gì
    const warning = closesRoomForOthers() ? HOST_WARNING
      : stillIn ? "Rời phòng? Nếu đang chơi, bạn sẽ bị tính thua." : null;
    if (!warning || confirm(warning)) leaveRoom();
    return;
  }
  if (!game.used.size || confirm("Bỏ ván đang chơi để bắt đầu ván mới?")) newGame();
};

async function load(file, optional = false) {
  const res = await fetch(file);
  if (res.ok) return res.text();
  if (optional) return "";
  throw new Error(`${file}: ${res.status}`);
}

async function loadDictionary() {
  const texts = await Promise.all([load("dictionary.txt"), load("custom-words.txt", true)]);
  return buildDictionary(texts);
}

try {
  dict = await loadDictionary();
  addPlayer();
  addPlayer();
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
