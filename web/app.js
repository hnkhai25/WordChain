import { Game, buildDictionary, candidates, initialsOf, parseSyllables, suggestLetters, tidy } from "./logic.js";
import { isOnWiki } from "./wiki.js";

const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 6;
let dict, game, botTimer;
let lookup = 0; // tăng lên để bỏ qua kết quả Wikipedia về trễ

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function show(id) {
  for (const s of ["loading", "setup", "play", "result"]) $(s).hidden = s !== id;
}

// ---------- Thiết lập ván ----------

const letterOf = (input) => {
  const v = tidy(input.value);
  return v ? initialsOf(v) : "";
};
const chosenLetters = () => letterOf($("letter1")) + letterOf($("letter2"));

function updateCount() {
  const letters = chosenLetters();
  const n = letters.length === 2 ? candidates(dict, letters).length : 0;
  $("count").textContent = letters.length < 2
    ? "Nhập hai chữ cái, hoặc để máy đề xuất."
    : n ? `Từ điển có ${n} từ cho cặp này.` : "Không có từ nào cho cặp này, hãy chọn cặp khác.";
  $("start").disabled = !n;
}

function suggest() {
  const [a, b] = suggestLetters(dict, chosenLetters());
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

function startGame() {
  const players = selected("mode") === "bot"
    ? [{ name: "Bạn" }, { name: "Máy", bot: selected("level") }]
    : [...$("names").querySelectorAll("input")].map((i) => ({ name: i.value.trim() || i.placeholder }));
  game = new Game(dict, chosenLetters(), players);
  $("tile1").textContent = game.letters[0];
  $("tile2").textContent = game.letters[1];
  $("left").replaceChildren();
  $("right").replaceChildren();
  game.players.forEach((p, i) => {
    p.card = el("section");
    p.count = el("span", 0);
    p.list = el("ol");
    const title = el("h2");
    title.append(el("span", p.name, "name"), p.count);
    p.card.append(title, p.list);
    $(i % 2 ? "right" : "left").append(p.card);
  });
  show("play");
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

function nextTurn() {
  if (game.over) return showResult();
  const { current } = game;
  for (const p of game.players) {
    p.card.className = `player ${p.out ? "out" : p === current ? "active" : ""}`;
    p.count.textContent = p.score;
  }
  $("turn").textContent = current.bot ? "Máy đang nghĩ…"
    : current.name === "Bạn" ? "Đến lượt bạn" : `Đến lượt ${current.name}`;
  $("error").textContent = "";
  hideUnknown();
  $("word").value = "";
  for (const c of $("answer").elements) c.disabled = Boolean(current.bot);
  if (current.bot) botTimer = setTimeout(botTurn, 900);
  else $("word").focus();
}

function botTurn() {
  const word = game.botWord();
  if (word) playWord(word);
  else { game.giveUp(); nextTurn(); }
}

function playWord(input, accepted = false) {
  const player = game.current;
  const error = accepted ? game.accept(input) : game.play(input);
  if (error) {
    hideUnknown();
    const unknown = game.isUnknown(input);
    $("error").textContent = unknown ? "" : error;
    if (unknown) checkOnline(tidy(input));
    $("word").select();
    return;
  }
  player.list.prepend(el("li", tidy(input))); // từ mới nhất nằm trên cùng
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
    found = await isOnWiki(word);
  } catch {
    message = `“${word}” không có trong từ điển, và không kiểm tra thêm trên mạng được.`;
  }
  if (id !== lookup) return; // đã gõ từ khác, chịu thua hoặc sang ván mới
  if (found) return acceptWord(word);
  $("checking").hidden = true;
  $("error").textContent = message;
  $("accept").hidden = false;
}

// Tính từ và lưu vào custom-words.txt. Server chỉ cho máy chủ lưu, máy khác thì từ có hiệu lực tới khi tải lại trang.
async function acceptWord(word) {
  playWord(word, true);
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
  const [winner] = game.winners;
  $("verdict").textContent = game.exhausted ? "Hoà! Đã tìm hết mọi từ."
    : winner.bot ? "Máy thắng rồi!"
    : winner.name === "Bạn" ? "Bạn là Vua Tiếng Việt!" : `${winner.name} là Vua Tiếng Việt!`;
  $("summary").textContent = `Hai chữ cái: ${game.letters.toUpperCase().split("").join(" – ")}`;
  $("faces").replaceChildren(...game.players.map((p) => {
    const face = el("span", p.out ? "😭" : "😄", "face");
    face.setAttribute("role", "img");
    face.setAttribute("aria-label", p.out ? "Thua" : "Thắng");
    const li = el("li", null, p.out ? "" : "winner");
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

// ---------- Khởi động ----------

$("suggest").onclick = suggest;
$("add-player").onclick = addPlayer;
for (const id of ["letter1", "letter2"]) {
  $(id).oninput = updateCount;
  $(id).onfocus = (e) => e.target.select();
  // Bỏ dấu thanh và viết hoa khi rời ô; độ dài đã do maxlength giới hạn.
  $(id).onblur = (e) => { e.target.value = letterOf(e.target).toUpperCase(); };
}
for (const radio of document.querySelectorAll("input[name=mode]")) {
  radio.onchange = () => {
    $("bot-options").hidden = selected("mode") !== "bot";
    $("friend-options").hidden = selected("mode") !== "friends";
  };
}
$("setup").onsubmit = (e) => { e.preventDefault(); startGame(); };
$("answer").onsubmit = (e) => { e.preventDefault(); playWord($("word").value); };
$("accept").onclick = () => acceptWord(tidy($("word").value));
$("word").oninput = hideUnknown;
$("give-up").onclick = () => { game.giveUp(); nextTurn(); };
$("again").onclick = newGame;
$("leave").onclick = () => {
  if (!game.used.size || confirm("Bỏ ván đang chơi để bắt đầu ván mới?")) newGame();
};

async function load(file, optional = false) {
  const res = await fetch(file);
  if (res.ok) return res.text();
  if (optional) return "";
  throw new Error(`${file}: ${res.status}`);
}

try {
  const [main, extra, classifiers, nouns] = await Promise.all([
    load("dictionary.txt"), load("custom-words.txt", true), load("classifiers.txt", true), load("nouns.txt", true),
  ]);
  dict = buildDictionary([main, extra], parseSyllables(classifiers), parseSyllables(nouns));
  addPlayer();
  addPlayer();
  suggest();
  // Firefox giữ lại lựa chọn cũ khi tải lại trang
  document.querySelector("input[name=mode]:checked").onchange();
  show("setup");
} catch (err) {
  $("loading").textContent = `Không tải được từ điển (${err.message}). Hãy chạy game bằng play.bat.`;
}
