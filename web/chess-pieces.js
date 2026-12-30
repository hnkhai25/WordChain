// Pixel art chess pieces, drawn from the little maps below: # body, + the band in shadow.
// The dark outline around each shape is added by the code, so a gap inside a shape becomes a detail.
const SHAPES = {
  p: [
    "", "", "",
    "......####......",
    ".....######.....",
    ".....######.....",
    "......####......",
    ".....######.....",
    "......####......",
    "......####......",
    ".....######.....",
    "....########....",
    "...##########...",
    "...++++++++++...",
  ],
  r: [
    "",
    "...##..##..##...",
    "...##..##..##...",
    "...##########...",
    "....########....",
    ".....######.....",
    ".....######.....",
    ".....######.....",
    ".....######.....",
    ".....######.....",
    "....########....",
    "...##########...",
    "..############..",
    "..++++++++++++..",
  ],
  n: [
    "",
    ".......#.#......",
    "......#####.....",
    ".....#######....",
    "....##.######...",
    "...##########...",
    "..###########...",
    "..####..######..",
    "...##..######...",
    "......######....",
    ".....######.....",
    "....########....",
    "...##########...",
    "..++++++++++++..",
  ],
  b: [
    "",
    ".......##.......",
    "......####......",
    ".....###.##.....",
    "....###.####....",
    "....##.#####....",
    "....########....",
    ".....######.....",
    "......####......",
    "......####......",
    "....########....",
    "...##########...",
    "..############..",
    "..++++++++++++..",
  ],
  q: [
    "",
    "..#....##....#..",
    ".###..####..###.",
    "..#....##....#..",
    "..##..####..##..",
    "..###.####.###..",
    "...##########...",
    "...##########...",
    "....########....",
    ".....++++++.....",
    ".....######.....",
    "....########....",
    "...##########...",
    "..++++++++++++..",
  ],
  k: [
    ".......##.......",
    ".....######.....",
    ".......##.......",
    ".......##.......",
    "..####.##.####..",
    ".######..######.",
    ".##############.",
    ".##############.",
    "..############..",
    "...##########...",
    "....++++++++....",
    "....########....",
    "...##########...",
    "..++++++++++++..",
  ],
};

const COLORS = {
  w: { line: "#232a50", body: "#f4f7ff", light: "#ffffff", dark: "#b9c8ee" },
  b: { line: "#0d0a1c", body: "#46396a", light: "#7563a6", dark: "#2b2244" },
};

export const PIECE_NAMES = { p: "Tốt", r: "Xe", n: "Mã", b: "Tượng", q: "Hậu", k: "Vua" };

// One path per tone, made of one-pixel-high runs
function paths(rows) {
  const filled = (x, y) => "#+".includes(rows[y]?.[x] || " ");
  const toneAt = (x, y) => {
    if (rows[y]?.[x] === "+") return "dark";
    if (filled(x, y)) return !filled(x - 1, y) ? "light" : !filled(x + 1, y) ? "dark" : "body";
    return filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1) ? "line" : null;
  };
  const found = { line: "", body: "", light: "", dark: "" };
  for (let y = -1; y <= 16; y++) {
    for (let x = -1; x <= 16; x++) {
      const tone = toneAt(x, y);
      if (!tone) continue;
      let end = x + 1;
      while (end <= 16 && toneAt(end, y) === tone) end++;
      found[tone] += `M${x} ${y}h${end - x}v1h${x - end}z`;
      x = end - 1;
    }
  }
  return found;
}

const cache = new Map();

export function pieceIcon(type, color) {
  const key = color + type;
  if (!cache.has(key)) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "-1 -1 18 18");
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("piece");
    for (const [tone, d] of Object.entries(paths(SHAPES[type]))) {
      const path = document.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", COLORS[color][tone]);
      svg.append(path);
    }
    cache.set(key, svg);
  }
  return cache.get(key).cloneNode(true);
}
