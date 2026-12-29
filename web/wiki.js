// Kiểm tra từ mà từ điển không có bằng cách tìm trên Wikipedia tiếng Việt.
import { hasFunctionWord, wordKey } from "./logic.js";

// Chỉ nhận khi hai tiếng thật sự đi liền nhau: bỏ "quả, thịt" và "Toy-Con Bàn phím".
// Cũng bỏ chỗ tiếng đầu đã thuộc từ đứng trước, như "phu sắc" trong "công phu sắc nét". isWord tra từ điển.
export function hasPhrase(text, word, isWord = () => false) {
  const target = wordKey(word);
  const tokens = [...text.matchAll(/\p{L}+/gu)];
  const adjacent = (a, b) => /^\s+$/.test(text.slice(a.index + a[0].length, b.index));
  const takenByPrevious = (p, a) => p && adjacent(p, a) && isWord(`${p[0]} ${a[0]}`);
  return tokens.slice(1).some((b, i) => {
    const a = tokens[i];
    const secondIsCapital = b[0][0] !== b[0][0].toLowerCase();
    return adjacent(a, b) && !secondIsCapital && text[a.index - 1] !== "-"
      && wordKey(`${a[0]} ${b[0]}`) === target
      && !takenByPrevious(tokens[i - 1], a);
  });
}

const plainText = (html) => new DOMParser().parseFromString(html, "text/html").body.textContent;
const cache = new Map();

// Ném lỗi khi mất mạng hay bị giới hạn.
export async function isOnWiki(word, isWord) {
  if (hasFunctionWord(word)) return false; // để người chơi tự quyết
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
  const found = data.query.search.some((r) => hasPhrase(plainText(r.snippet), word, isWord));
  cache.set(key, found);
  return found;
}
