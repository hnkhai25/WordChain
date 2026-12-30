// Checks a word missing from the dictionary by searching Vietnamese Wikipedia.
import { hasFunctionWord, wordKey } from "./logic.js";

// Only counts when the two syllables really are adjacent: rejects "quả, thịt" and "Toy-Con Bàn phím".
// Also rejects a syllable belonging to a neighbouring word, as "phu sắc" in "công phu sắc nét"
// or "bè phát" in "cá bè phát triển". isWord looks up the dictionary.
export function hasPhrase(text, word, isWord = () => false) {
  const target = wordKey(word);
  const tokens = [...text.matchAll(/\p{L}+/gu)];
  const adjacent = (a, b) => /^\s+$/.test(text.slice(a.index + a[0].length, b.index));
  const takenByPrevious = (p, a) => p && adjacent(p, a) && isWord(`${p[0]} ${a[0]}`);
  const takenByNext = (b, n) => n && adjacent(b, n) && isWord(`${b[0]} ${n[0]}`);
  return tokens.slice(1).some((b, i) => {
    const a = tokens[i];
    const secondIsCapital = b[0][0] !== b[0][0].toLowerCase();
    return adjacent(a, b) && !secondIsCapital && text[a.index - 1] !== "-"
      && wordKey(`${a[0]} ${b[0]}`) === target
      && !takenByPrevious(tokens[i - 1], a) && !takenByNext(b, tokens[i + 2]);
  });
}

// A typo shows up in an article or two, a word people really use in many. At most 20 are looked at.
export const MIN_ARTICLES = 2;
export const enoughArticles = (texts, word, isWord) =>
  texts.filter((text) => hasPhrase(text, word, isWord)).length >= MIN_ARTICLES;

const plainText = (html) => new DOMParser().parseFromString(html, "text/html").body.textContent;
const cache = new Map();

// Throws when offline or rate limited.
export async function isOnWiki(word, isWord) {
  if (hasFunctionWord(word)) return false; // let the player decide
  const key = wordKey(word);
  if (cache.has(key)) return cache.get(key);
  const params = new URLSearchParams({
    action: "query", list: "search", srsearch: `"${word}"`, srlimit: 20, srprop: "snippet",
    format: "json", origin: "*",
  });
  const res = await fetch(`https://vi.wikipedia.org/w/api.php?${params}`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Wikipedia: ${res.status}`);
  const data = await res.json();
  if (!data.query) throw new Error("Wikipedia: không có kết quả hợp lệ");
  const found = enoughArticles(data.query.search.map((r) => plainText(r.snippet)), word, isWord); // one snippet per article
  cache.set(key, found);
  return found;
}
