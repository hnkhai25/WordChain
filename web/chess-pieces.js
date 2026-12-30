// Chess pieces drawn as smooth vector shapes, so they stay sharp at any size.
// Each shape is painted in order: [path] is a filled part with an outline, [path, "line"] a detail stroke.
const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const BASE = ["M8.5 41.5v-2.5q0-3.5 4-3.5h20q4 0 4 3.5v2.5z"]; // every piece stands on the same foot

const SHAPES = {
  p: [
    ["M18.5 20h8q-.5 9 7 15.5h-22q7.500-6.500 7-15.500z"],
    ["M15 18.5q0-2 2-2h11q2 0 2 2t-2 2H17q-2 0-2-2z"],
    [circle(22.5, 11.5, 6.5)],
    BASE,
  ],
  r: [
    ["M11 7h5.500v4h3.500V7h5v4h3.500V7H34v9l-4.500 4v10l3.500 5.500H12l3.500-5.500V20L11 16z"],
    ["M15.500 20h14M15.500 30h14", "line"],
    BASE,
  ],
  n: [
    ["M13 35.500c1-8 11-9 11-16l-7 4q-2.500 4-6 2.500l-3.500-3q-1.500-2.500 1-5.500l7-7.500L16 3.500l6.500 5c10 .5 15.500 10 15.500 20v7z"],
    ["M27 12.500c5 4 6.500 12 6 20M10 21l3-2", "line"],
    [circle(18.5, 14, 1.4), "eye"],
    BASE,
  ],
  b: [
    ["M15.500 28.500h14l3.500 7H12z"],
    ["M22.500 9.500c-7 4.500-11 10-10 15 .5 3 2.500 4.500 4 6h12c1.500-1.500 3.500-3 4-6 1-5-3-10.500-10-15z"],
    ["M25.500 15.500l-6 8M17 30h11", "line"],
    [circle(22.5, 6.5, 3.2)],
    BASE,
  ],
  q: [
    ["M8.500 14l7 11 .5-15 6.500 14 6.500-14 .5 15 7-11-4.500 18 2 3.500h-23l2-3.500z"],
    ["M13 31.500q9.500-3 19 0", "line"],
    [circle(8.5, 13, 3) + circle(16, 9, 3) + circle(29, 9, 3) + circle(36.5, 13, 3)],
    BASE,
  ],
  k: [
    ["M22.500 18c-3-5-14.500-5-15 3.500-.3 5.500 5.500 8 6.500 12l-1 2h19l-1-2c1-4 6.800-6.500 6.500-12-.5-8.500-12-8.500-15-3.500z"],
    ["M20.200 2.500h4.600v4h4.200v4.500h-4.200v6h-4.600v-6H16V6.500h4.200z"],
    ["M22.500 18v14M14 32q8.500-3.500 17 0", "line"],
    BASE,
  ],
};

const COLORS = {
  w: { fill: "#ffffff", edge: "#10142e", detail: "#10142e" },
  b: { fill: "#2a2145", edge: "#06040d", detail: "#e4dcff" },
};

export const PIECE_NAMES = { p: "Tốt", r: "Xe", n: "Mã", b: "Tượng", q: "Hậu", k: "Vua" };

const cache = new Map();

export function pieceIcon(type, color) {
  const key = color + type;
  if (!cache.has(key)) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 45 45");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("piece");
    const { fill, edge, detail } = COLORS[color];
    for (const [d, kind] of SHAPES[type]) {
      const path = document.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", kind === "line" ? "none" : kind === "eye" ? detail : fill);
      path.setAttribute("stroke", kind === "line" ? detail : kind === "eye" ? "none" : edge);
      path.setAttribute("stroke-width", "2");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-linecap", "round");
      svg.append(path);
    }
    cache.set(key, svg);
  }
  return cache.get(key).cloneNode(true);
}
