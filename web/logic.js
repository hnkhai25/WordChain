// Luật chơi thuần, không đụng tới giao diện.

const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g; // huyền, sắc, ngã, hỏi, nặng

export const tidy = (s) => s.normalize("NFC").toLowerCase().trim().split(/\s+/).join(" ");
const stripTone = (s) => s.normalize("NFD").replace(TONES, "").normalize("NFC");

// Đưa một tiếng về dạng chuẩn để "hòa" = "hoà", "kỹ" = "kĩ", "quý" = "quí".
// Dấu thanh vẫn được giữ, nên "hổ" khác "hồ".
function syllableKey(s) {
  const tone = (s.normalize("NFD").match(TONES) || []).join("");
  const base = stripTone(s).replace(/^(h|k|l|m|s|t|v|qu)y$/, "$1i");
  return base + tone;
}

export const wordKey = (w) => tidy(w).split(" ").map(syllableKey).join(" ");

// Hư từ: ghép với tiếng khác thường không thành từ ("lông không", "của tôi"), nên máy không tự tính.
// Từ có sẵn trong từ điển ("không khí", "của cải") không bị ảnh hưởng.
const FUNCTION_WORDS = new Set(
  ("không chẳng chả chưa đã đang sẽ vẫn cũng còn rất quá lắm của là và hoặc nhưng mà thì " +
    "nếu vì nên bởi do với các những một này đó kia ấy đều chỉ được bị").split(" ").map(syllableKey));

export const hasFunctionWord = (w) => wordKey(w).split(" ").some((s) => FUNCTION_WORDS.has(s));

// "ăn uống" -> "ău". Bỏ dấu thanh, nhưng Đ/D, Ă/Â/A, Ô/Ơ/O... là các chữ khác nhau.
export const initialsOf = (w) => tidy(w).split(" ").map((s) => stripTone(s)[0]).join("");

// Mỗi dòng một từ, "*" ở đầu nghĩa là từ thông dụng, "#" là ghi chú.
// Hai danh sách của luật ghép: từ chỉ loại + danh từ một tiếng ("khúc vải", "con hổ").
export function parseSyllables(text) {
  const lines = text.split("\n").filter((l) => !l.trim().startsWith("#"));
  return new Set(lines.join(" ").split(/\s+/).filter(Boolean).map(wordKey));
}

export function buildDictionary(texts, classifiers = new Set(), nouns = new Set()) {
  const words = new Map(); // key -> { key, text, common }
  const byInitials = new Map(); // "ch" -> [từ]
  for (const line of [].concat(texts).join("\n").split("\n")) {
    const raw = line.trim();
    if (!raw || raw.startsWith("#")) continue;
    const common = raw.startsWith("*");
    const text = tidy(common ? raw.slice(1) : raw);
    const key = wordKey(text);
    if (text.split(" ").length !== 2 || words.has(key)) continue;
    const entry = { key, text, common };
    words.set(key, entry);
    const ini = initialsOf(text);
    if (!byInitials.has(ini)) byInitials.set(ini, []);
    byInitials.get(ini).push(entry);
  }
  return { words, byInitials, classifiers, nouns };
}

export function isKnown(dict, text) {
  const key = wordKey(text);
  const [a, b] = key.split(" ");
  return dict.words.has(key)
    || (!hasFunctionWord(text) && dict.classifiers.has(a) && dict.nouns.has(b));
}

// Thêm từ người chơi tự chấp nhận, để các ván sau cũng nhận.
export function addWord(dict, input) {
  const text = tidy(input);
  const entry = { key: wordKey(text), text, common: false };
  if (dict.words.has(entry.key)) return;
  dict.words.set(entry.key, entry);
  const ini = initialsOf(text);
  if (!dict.byInitials.has(ini)) dict.byInitials.set(ini, []);
  dict.byInitials.get(ini).push(entry);
}

export const candidates = (dict, letters) => dict.byInitials.get(letters) || [];

// Nhóm chữ theo tổng số từ trong từ điển: càng ít từ càng khó. Xếp từ nhiều đến ít.
const GROUPS = [
  { id: "easy", name: "dễ", min: 200 },
  { id: "medium", name: "vừa", min: 100 },
  { id: "hard", name: "khó", min: 0 },
];

export function groupOf(dict, letters) {
  const total = candidates(dict, letters).length;
  return { ...GROUPS.find((g) => total >= g.min), total };
}

// Chỉ đề xuất cặp có ít nhất 5 từ thông dụng, để nhóm khó vẫn chơi được.
export function suggestLetters(dict, group = "medium", exclude = "", random = Math.random) {
  const good = [...dict.byInitials]
    .filter(([ini, ws]) => ini !== exclude && ws.filter((w) => w.common).length >= 5
      && groupOf(dict, ini).id === group)
    .map(([ini]) => ini);
  return good[Math.floor(random() * good.length)];
}

function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Số từ máy "biết" trong một ván. Hết vốn từ là máy bí.
const VOCABULARY = { easy: 6, medium: 15, hard: Infinity };

export class Game {
  // players: [{ name, bot?: "easy" | "medium" | "hard" }]
  constructor(dict, letters, players, random = Math.random) {
    this.dict = dict;
    this.letters = letters;
    this.pool = candidates(dict, letters);
    this.used = new Map(); // key -> { text, player }
    this.turn = 0;
    this.over = false;
    this.exhausted = false;
    this.players = players.map((p) => {
      const player = { ...p, out: false, score: 0 };
      if (p.bot) {
        const known = p.bot === "hard" ? this.pool : this.pool.filter((w) => w.common);
        // Độ khó cao: đánh từ thông dụng trước, từ hiếm để dành.
        player.vocabulary = shuffle(known, random)
          .sort((a, b) => b.common - a.common)
          .slice(0, VOCABULARY[p.bot]);
      }
      return player;
    });
  }

  get current() { return this.players[this.turn]; }
  get winners() { return this.over ? this.players.filter((p) => !p.out) : []; }
  get missed() { return this.pool.filter((w) => !this.used.has(w.key)); }

  // Trả về null nếu hợp lệ, ngược lại là lý do. Chưa xét từ có nghĩa hay không.
  checkRules(input) {
    const text = tidy(input);
    if (!text) return "Bạn chưa nhập từ nào.";
    if (text.split(" ").length !== 2) return "Từ phải có đúng 2 tiếng.";
    const [a, b] = this.letters.toUpperCase();
    if (initialsOf(text) !== this.letters) return `Hai tiếng phải bắt đầu bằng ${a} và ${b}.`;
    if (![...text].every((c) => c === " " || /\p{L}/u.test(c))) return "Từ chỉ được gồm chữ cái.";
    if (this.used.has(wordKey(text))) return `“${text}” đã được dùng rồi.`;
    return null;
  }

  // Đúng luật nhưng máy không nhận ra: người chơi có thể tự quyết bằng accept().
  isUnknown(input) {
    return !this.checkRules(input) && !isKnown(this.dict, input);
  }

  accept(input) {
    if (!this.checkRules(input)) addWord(this.dict, input);
    return this.play(input);
  }

  play(input) {
    const error = this.checkRules(input);
    if (error) return error;
    if (!isKnown(this.dict, input)) return `Không tìm thấy “${tidy(input)}” trong từ điển.`;
    this.used.set(wordKey(input), { text: tidy(input), player: this.current });
    this.current.score++;
    if (!this.missed.length) {
      this.over = this.exhausted = true;
    } else {
      this.nextTurn();
    }
    return null;
  }

  giveUp() {
    this.remove(this.current);
  }

  // Loại một người, kể cả khi chưa đến lượt (rời phòng).
  remove(player) {
    if (this.over || player.out) return;
    player.out = true;
    if (this.players.filter((p) => !p.out).length <= 1) this.over = true;
    else if (player === this.current) this.nextTurn();
  }

  nextTurn() {
    do this.turn = (this.turn + 1) % this.players.length;
    while (this.current.out);
  }

  // Từ máy định đánh, hoặc null nếu máy bí.
  botWord() {
    const w = this.current.vocabulary.find((v) => !this.used.has(v.key));
    return w ? w.text : null;
  }
}
