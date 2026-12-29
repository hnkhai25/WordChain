// Pure game rules, no UI.

const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g; // the five tone marks

export const tidy = (s) => s.normalize("NFC").toLowerCase().trim().split(/\s+/).join(" ");
const stripTone = (s) => s.normalize("NFD").replace(TONES, "").normalize("NFC");

// Normalize a syllable so that "hòa" = "hoà", "kỹ" = "kĩ", "quý" = "quí".
// The tone mark is kept, so "hổ" differs from "hồ".
function syllableKey(s) {
  const tone = (s.normalize("NFD").match(TONES) || []).join("");
  const base = stripTone(s).replace(/^(h|k|l|m|s|t|v|qu)y$/, "$1i");
  return base + tone;
}

export const wordKey = (w) => tidy(w).split(" ").map(syllableKey).join(" ");

// Function words: paired with another syllable they rarely make a word ("lông không", "của tôi"), so no auto-accept.
// Words already in the dictionary ("không khí", "của cải") are not affected.
const FUNCTION_WORDS = new Set(
  ("không chẳng chả chưa đã đang sẽ vẫn cũng còn rất quá lắm của là và hoặc nhưng mà thì " +
    "nếu vì nên bởi do với các những một này đó kia ấy đều chỉ được bị").split(" ").map(syllableKey));

export const hasFunctionWord = (w) => wordKey(w).split(" ").some((s) => FUNCTION_WORDS.has(s));

// "ăn uống" -> "ău". Tone marks are dropped, but Đ/D, Ă/Â/A, Ô/Ơ/O... are different letters.
export const initialsOf = (w) => tidy(w).split(" ").map((s) => stripTone(s)[0]).join("");

// One word per line, a leading "*" marks a common word, "#" marks a comment.
export function buildDictionary(texts) {
  const words = new Map(); // key -> { key, text, common }
  const byInitials = new Map(); // "ch" -> [words]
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
  return { words, byInitials };
}

export const isKnown = (dict, text) => dict.words.has(wordKey(text));

// Add a word a player accepted, so later games accept it too.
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

// Letter groups by total words in the dictionary: fewer words is harder. Ordered from most to fewest.
const GROUPS = [
  { id: "easy", name: "dễ", min: 200 },
  { id: "medium", name: "vừa", min: 100 },
  { id: "hard", name: "khó", min: 0 },
];

export function groupOf(dict, letters) {
  const total = candidates(dict, letters).length;
  return { ...GROUPS.find((g) => total >= g.min), total };
}

// Only suggest pairs with at least 5 common words, so the hard group stays playable.
export function suggestLetters(dict, group = "medium", exclude = "", random = Math.random) {
  const good = [...dict.byInitials]
    .filter(([ini, ws]) => ini !== exclude && ws.filter((w) => w.common).length >= 5
      && groupOf(dict, ini).id === group)
    .map(([ini]) => ini);
  return good[Math.floor(random() * good.length)];
}

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// How many words the bot "knows" in one game. When they run out, it is stuck.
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
        // Hard level: play common words first and keep rare ones for later.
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

  // Returns null if valid, otherwise the reason. Does not check whether the word means anything.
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

  // Follows the rules but unknown to us: the players may decide with accept().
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

  // Remove a player, even when it is not their turn (left the room).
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

  // The word the bot intends to play, or null if it is stuck.
  botWord() {
    const w = this.current.vocabulary.find((v) => !this.used.has(v.key));
    return w ? w.text : null;
  }
}
