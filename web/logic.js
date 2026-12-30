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

// The words of a plain list, one per line, as keys. "#" marks a comment.
export const wordList = (text) => new Set(text.split("\n").map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#")).map(wordKey));

// One word per line, a leading "*" marks a common word, "#" marks a comment.
export function buildDictionary(texts, banned = new Set()) {
  const words = new Map(); // key -> { key, text, common }
  const byInitials = new Map(); // "ch" -> [words]
  const byFirst = new Map(); // first syllable -> [words], for the word chain
  for (const line of [].concat(texts).join("\n").split("\n")) {
    const raw = line.trim();
    if (!raw || raw.startsWith("#")) continue;
    const common = raw.startsWith("*");
    const text = tidy(common ? raw.slice(1) : raw);
    const key = wordKey(text);
    if (text.split(" ").length !== 2 || words.has(key) || banned.has(key)) continue;
    const entry = { key, text, common };
    words.set(key, entry);
    addTo(byInitials, initialsOf(text), entry);
    addTo(byFirst, key.split(" ")[0], entry);
  }
  return { words, byInitials, byFirst };
}

function addTo(index, key, entry) {
  if (!index.has(key)) index.set(key, []);
  index.get(key).push(entry);
}

// Common misspellings, one "wrong = right" per line. Returns wrong word -> right word.
export function buildMisspellings(text) {
  const list = new Map();
  for (const line of text.split("\n")) {
    const [wrong, right] = line.split("=").map(tidy);
    if (right && !wrong.startsWith("#")) list.set(wordKey(wrong), right);
  }
  return list;
}

// Every syllable used by these word lists
export const syllablesOf = (texts) => new Set([].concat(texts).join("\n").split("\n")
  .map((line) => line.trim()).filter((line) => line && !line.startsWith("#"))
  .flatMap((line) => wordKey(line.replace(/^\*/, "")).split(" ")));

// A syllable no dictionary word has is most likely a typo, such as "lieu" for "liệu"
export const hasUnknownSyllable = (syllables, text) => wordKey(text).split(" ").some((s) => !syllables.has(s));

// Spellings often mixed up: these starts, hỏi / ngã, and the mark on a vowel (o / ô / ơ...)
const MIXED_STARTS = [["s", "x"], ["ch", "tr"], ["d", "gi"], ["l", "n"]];
const VOWEL_MARKS = { a: ["", "\u0302", "\u0306"], e: ["", "\u0302"], o: ["", "\u0302", "\u031b"], u: ["", "\u031b"] };

// The syllables that differ from this one by a single such mistake
function variants(syllable) {
  const out = new Set();
  for (const pair of MIXED_STARTS) {
    for (const [a, b] of [pair, [...pair].reverse()]) {
      if (syllable.startsWith(a)) out.add(b + syllable.slice(a.length));
    }
  }
  const parts = syllable.normalize("NFD");
  for (const [a, b] of [["\u0309", "\u0303"], ["\u0303", "\u0309"]]) {
    if (parts.includes(a)) out.add(parts.replace(a, b).normalize("NFC"));
  }
  const letters = [...syllable.normalize("NFC")];
  letters.forEach((letter, i) => {
    const [base, ...marks] = letter.normalize("NFD");
    const tone = marks.join("").match(TONES)?.[0] ?? "";
    for (const mark of VOWEL_MARKS[base] || []) {
      out.add([...letters.slice(0, i), (base + mark + tone).normalize("NFC"), ...letters.slice(i + 1)].join(""));
    }
  });
  out.delete(syllable);
  return [...out];
}

// A dictionary word this unknown one is probably a misspelling of, common words first, or null.
export function lookalike(dict, input) {
  const [a, b] = tidy(input).split(" ");
  const found = [...variants(a).map((x) => `${x} ${b}`), ...variants(b).map((y) => `${a} ${y}`)]
    .map((w) => dict.words.get(wordKey(w)))
    .filter((entry) => entry && entry.key !== wordKey(input));
  return (found.find((entry) => entry.common) ?? found[0])?.text ?? null;
}

export const isKnown = (dict, text) => dict.words.has(wordKey(text));

// Add a word a player accepted, so later games accept it too.
export function addWord(dict, input) {
  const text = tidy(input);
  const entry = { key: wordKey(text), text, common: false };
  if (dict.words.has(entry.key)) return;
  dict.words.set(entry.key, entry);
  addTo(dict.byInitials, initialsOf(text), entry);
  addTo(dict.byFirst, entry.key.split(" ")[0], entry);
}

export const candidates = (dict, letters) => dict.byInitials.get(letters) || [];

// Words that start with this syllable.
export const followers = (dict, syllable) => dict.byFirst.get(syllableKey(tidy(syllable))) || [];

const lastSyllable = (w) => tidy(w).split(" ")[1];

// Common words still free to follow this one.
const waysOn = (dict, word, used = new Map()) => followers(dict, lastSyllable(word.text))
  .filter((w) => w.common && w.key !== word.key && !used.has(w.key)).length;

// An opening word for the chain: common, with at least 5 common ways on.
export function suggestStart(dict, exclude = "", random = Math.random) {
  const good = [...dict.words.values()]
    .filter((w) => w.common && w.text !== exclude && waysOn(dict, w) >= 5);
  return good[Math.floor(random() * good.length)]?.text ?? "";
}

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
// Word chain: how many common ways on the bot tries to leave you. Generous on easy, tight on hard.
const ESCAPES = { easy: 10, medium: 3, hard: 1 };

export class Game {
  // players: [{ name, bot?: "easy" | "medium" | "hard" }]
  constructor(dict, letters, players, random = Math.random) {
    this.dict = dict;
    this.letters = letters;
    this.random = random;
    this.used = new Map(); // key -> { text, player }
    this.turn = 0;
    this.over = false;
    this.surrendered = false; // someone has given up (leaving the room does not count)
    this.players = players.map((p) => {
      const player = { ...p, out: false, score: 0 };
      if (p.bot) this.teach(player);
      return player;
    });
  }

  // Gives a bot the words it knows for the whole game.
  teach(bot) {
    const known = bot.bot === "hard" ? this.pool : this.pool.filter((w) => w.common);
    // Hard level: play common words first and keep rare ones for later.
    bot.vocabulary = shuffle(known, this.random)
      .sort((a, b) => b.common - a.common)
      .slice(0, VOCABULARY[bot.bot]);
  }

  // Every word that fits the current turn, used ones included.
  get pool() { return candidates(this.dict, this.letters); }

  get current() { return this.players[this.turn]; }
  get winners() { return this.over ? this.players.filter((p) => !p.out) : []; }
  get missed() { return this.pool.filter((w) => !this.used.has(w.key)); }

  // Who gave the latest word, or null if nobody has yet
  get lastAuthor() { return [...this.used.values()].at(-1)?.player ?? null; }

  // Returns null if valid, otherwise the reason. Does not check whether the word means anything.
  checkRules(input) {
    const text = tidy(input);
    if (!text) return "Bạn chưa nhập từ nào.";
    if (text.split(" ").length !== 2) return "Từ phải có đúng 2 tiếng.";
    const mismatch = this.mismatch(text);
    if (mismatch) return mismatch;
    if (![...text].every((c) => c === " " || /\p{L}/u.test(c))) return "Từ chỉ được gồm chữ cái.";
    if (this.used.has(wordKey(text))) return `“${text}” đã được dùng rồi.`;
    return null;
  }

  // Why this word does not fit the current turn, or null.
  mismatch(text) {
    const [a, b] = this.letters.toUpperCase();
    return initialsOf(text) === this.letters ? null : `Hai tiếng phải bắt đầu bằng ${a} và ${b}.`;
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
    this.record(tidy(input));
    this.nextTurn(); // even with no dictionary word left: players may know one that is missing from it
    return null;
  }

  record() {}

  giveUp() {
    this.surrendered = true;
    this.remove(this.current);
  }

  // Remove a player, even when it is not their turn (left the room).
  // The game only ends this way: the last one who has not given up wins.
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

// Points over several games in a row: one for a game won, one for the last word of a round the host cut short
// after somebody had given up. A player is told apart by room id, or by seat and name.
export class Scoreboard {
  constructor() {
    this.played = 0;
    this.wins = new Map();
  }

  static keyOf(player) { return player.id ?? `${player.color}:${player.name}`; }

  of(player) { return this.wins.get(Scoreboard.keyOf(player)) || 0; }

  // Count a finished game
  add(game) {
    this.played++;
    for (const p of game.winners) this.award(p);
  }

  // Count a round the host cut short. Returns who got the point, or null if nobody did: no word was given,
  // or nobody gave up (so the host cannot play a word and move on at once to take the point).
  addRound(game) {
    const author = game.surrendered ? game.lastAuthor : null;
    if (author) {
      this.played++;
      this.award(author);
    }
    return author;
  }

  award(player) { this.wins.set(Scoreboard.keyOf(player), this.of(player) + 1); }
}

// Turn order of a new round inside the same game: the turn passes on to the player after `turn`,
// whoever has left is skipped and newcomers go last. order: ids, members: Map or Set of ids in the room.
export function nextRoundOrder(order, turn, members) {
  const rotated = [...order.slice(turn + 1), ...order.slice(0, turn + 1)];
  return [...rotated.filter((id) => members.has(id)), ...[...members.keys()].filter((id) => !order.includes(id))];
}

// Word chain: each word starts with the last syllable of the one before it.
// A dead end is not the end: whoever cannot continue gives up, the next player gets the same syllable.
export class ChainGame extends Game {
  constructor(dict, start, players, random = Math.random) {
    super(dict, "", players, random);
    this.chain = true;
    this.start = this.last = tidy(start);
    this.used.set(wordKey(start), { text: this.start, player: null });
  }

  teach() {} // a bot looks up words turn by turn
  get syllable() { return lastSyllable(this.last); }
  get pool() { return followers(this.dict, this.syllable); }
  record(word) { this.last = word; }

  mismatch(text) {
    return syllableKey(text.split(" ")[0]) === syllableKey(this.syllable) ? null
      : `Từ phải bắt đầu bằng tiếng “${this.syllable}”.`;
  }

  botWord() {
    const level = this.current.bot;
    if (this.current.score >= VOCABULARY[level]) return null;
    const known = this.missed.filter((w) => level === "hard" || w.common);
    const ways = new Map(known.map((w) => [w, waysOn(this.dict, w, this.used)]));
    let choices = known.filter((w) => ways.get(w) >= ESCAPES[level]);
    if (!choices.length) choices = known;
    if (level === "hard") {
      const fewest = Math.min(...choices.map((w) => ways.get(w)));
      choices = choices.filter((w) => ways.get(w) === fewest);
    }
    return choices[Math.floor(this.random() * choices.length)]?.text ?? null;
  }
}
