// Tìm câu ví dụ trên Wikipedia tiếng Việt cho từ mà từ điển không có.
import { wordKey } from "./logic.js";

const CONTEXT = 60; // số ký tự giữ lại mỗi bên

// Chỉ nhận khi hai tiếng thật sự đi liền nhau: bỏ "quả, thịt" và "Toy-Con Bàn phím".
export function findExample(text, word) {
  const target = wordKey(word);
  const tokens = [...text.matchAll(/\p{L}+/gu)];
  for (let i = 0; i + 1 < tokens.length; i++) {
    const [a, b] = [tokens[i], tokens[i + 1]];
    const start = a.index;
    const end = b.index + b[0].length;
    const between = text.slice(start + a[0].length, b.index);
    const secondIsCapital = b[0][0] !== b[0][0].toLowerCase();
    if (!/^\s+$/.test(between) || secondIsCapital || text[start - 1] === "-") continue;
    if (wordKey(`${a[0]} ${b[0]}`) !== target) continue;
    let before = text.slice(0, start);
    let after = text.slice(end);
    if (before.length > CONTEXT) before = "…" + before.slice(-CONTEXT).replace(/^\S*\s/, "");
    if (after.length > CONTEXT) after = after.slice(0, CONTEXT).replace(/\s\S*$/, "") + "…";
    return { before, match: text.slice(start, end), after };
  }
  return null;
}

const plainText = (html) => new DOMParser().parseFromString(html, "text/html").body.textContent;
const cache = new Map();

// Trả về { title, before, match, after }, hoặc null nếu không có. Ném lỗi khi mất mạng hay bị giới hạn.
export async function searchWiki(word) {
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
  let found = null;
  for (const { title, snippet } of data.query.search) {
    const example = findExample(plainText(snippet), word);
    if (example) { found = { title, ...example }; break; }
  }
  cache.set(key, found);
  return found;
}
