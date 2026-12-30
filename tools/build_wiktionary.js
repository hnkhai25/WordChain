// Build web/wiktionary.txt: Vietnamese words from Wiktionary that dictionary.txt lacks. Only needed to update it.
// Usage: node tools/build_wiktionary.js [folder that already holds the two downloaded files]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { buildDictionary, buildMisspellings, isKnown, wordKey } from "../web/logic.js";

// Wiktionary text extracted by wiktextract, from the Vietnamese and the English edition
const SOURCES = {
  "viwikt.jsonl.gz": "https://kaikki.org/viwiktionary/raw-wiktextract-data.jsonl.gz",
  "enwikt-vi.jsonl": "https://kaikki.org/dictionary/Vietnamese/kaikki.org-dictionary-Vietnamese.jsonl",
};

// Left out although no rule catches them: doubtful spellings, spellings changed for fun, slang for something else
const SKIP = `a giay, át xít, bà chằng, binh bông, bường an, cà ry, chời ơi, cổ chướng, dấm đài, dắng dỏi, dẫy dàng,
  dớ mồm, dùi giắng, dư lào, dữu dân, đa ta, đệt mợ, gét gô, giạy mặt, giặt dịa, giê dưới, gu dông, hấp diêm, iu ấp,
  kách mệnh, mai thúy, muôn thú, ngạn nhiên, nọc nọc, phên dậu, phĩnh bày, pữa bĩ, ráo rục, se duyên, tấn xuất,
  tẩn xuất, thả tym, thăng long, tráo trác, trùm gọng, tuởng uẩn, tức nhiên, xủ quẻ, xung huyết`;
// Added although a rule would drop them: established loanwords, and "thiếu gia" (flagged for one rare sense)
const KEEP = `thiếu gia, bom hiđrô, mỏ pecmatit, mỏ scacnơ, ancol etylic, cacbon đioxit, axit đêôxiribônuclêic,
  trống prôvăng, kèn fagôt, kèn ôboa, rượu cốctay, axít oxalic, axit sunfurơ, tầng ôzôn, đường cônic, sol khí,
  đôla hoá, ađênôzin triphotphat, oxi hoá, oxi già, rau bina, trang web, game thủ, quán net, siêu virus, virus corona`;

const list = (text) => new Set(text.split(",").map((w) => wordKey(w)));
const skip = list(SKIP);
const keep = list(KEEP);

const read = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url), "utf8");
const dict = buildDictionary(read("dictionary.txt"));
const misspelled = buildMisspellings(read("misspelled.txt"));

// A Vietnamese syllable, so that English words are dropped. Endings c, ch, p, t only take sắc or nặng.
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g;
const SHAPE = /^(ngh|ng|nh|ch|gh|gi|kh|ph|th|tr|qu|b|c|d|đ|g|h|k|l|m|n|p|r|s|t|v|x)?[aăâeêioôơuưy]{1,3}(ch|ng|nh|c|m|n|p|t)?$/;
function isSyllable(s) {
  const nfd = s.normalize("NFD");
  const tone = (nfd.match(TONES) || [])[0];
  const base = nfd.replace(TONES, "").normalize("NFC");
  const match = base.match(SHAPE);
  if (!match) return /^gi(n|m|ng|t|p|c|ch|nh)?$/.test(base); // gì, gìn, giết
  return !["c", "ch", "p", "t"].includes(match[2]) || tone === "\u0301" || tone === "\u0323";
}

async function load(name, folder) {
  const local = folder && `${folder}/${name}`;
  let data = local && existsSync(local) ? readFileSync(local) : null;
  if (!data) {
    const res = await fetch(SOURCES[name]);
    if (!res.ok) throw new Error(`${SOURCES[name]}: ${res.status}`);
    data = Buffer.from(await res.arrayBuffer());
  }
  return (name.endsWith(".gz") && data[0] === 0x1f ? gunzipSync(data) : data).toString("utf8");
}

const found = new Map(); // key -> { text, senses }
for (const name of Object.keys(SOURCES)) {
  for (const line of (await load(name, process.argv[2])).split("\n")) {
    if (!line) continue;
    const entry = JSON.parse(line);
    if (entry.lang_code !== "vi" || entry.pos === "name") continue;
    const text = (entry.word || "").normalize("NFC").split(/\s+/).filter(Boolean).join(" ");
    // two lowercase syllables, which also leaves out proper names
    if (!/^\p{L}+ \p{L}+$/u.test(text) || text !== text.toLowerCase() || isKnown(dict, text)) continue;
    const key = wordKey(text);
    if (!found.has(key)) found.set(key, { text, senses: [] });
    for (const s of entry.senses || []) {
      found.get(key).senses.push({ tags: (s.tags || []).concat(s.raw_tags || []), gloss: (s.glosses || []).join(" / ") });
    }
  }
}

const words = [...found].filter(([key, { text, senses }]) => {
  if (skip.has(key) || misspelled.has(key)) return false;
  if (keep.has(key)) return true;
  if (!text.split(" ").every(isSyllable)) return false;
  if (senses.some((s) => /eggcorn of|misspelling of|sai chính tả/i.test(s.gloss))) return false;
  return !(senses.length && senses.every((s) => s.tags.includes("pronunciation-spelling")));
}).map(([, w]) => w.text).sort((a, b) => a.localeCompare(b, "vi"));

const header = [
  "# Nguồn: Wiktionary tiếng Việt và tiếng Anh (vi.wiktionary.org, en.wiktionary.org), trích bằng wiktextract (kaikki.org).",
  "# Giấy phép CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/deed.vi",
  "# Đã thay đổi: chỉ lấy từ 2 tiếng mà dictionary.txt chưa có, bỏ tên riêng và từ viết sai.",
  "# Tạo bởi tools/build_wiktionary.js.",
];
writeFileSync(new URL("../web/wiktionary.txt", import.meta.url), [...header, ...words].join("\n") + "\n");
console.log(`${words.length} words`);
