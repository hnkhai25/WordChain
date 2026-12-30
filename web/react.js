// Emotions and throwing things at opponents. The server only passes the kind name, the drawing is here.
import { playHit } from "./sound.js";

export const EMOTIONS = {
  clap: "Vỗ tay", laugh: "Cười", angry: "Tức giận",
  cry: "Khóc", wow: "Ngạc nhiên", love: "Thả tim",
};
// Animated Noto Emoji bundled in emoji/ (CC BY 4.0, see emoji/LICENSE.txt)
export function emotionIcon(kind) {
  const img = document.createElement("img");
  img.src = `emoji/${kind}.webp`;
  img.alt = "";
  return img;
}
// [emoji, label, color used when none can be read from the emoji]
export const THROWS = {
  tomato: ["🍅", "Ném cà chua", "#e5483b"], egg: ["🥚", "Ném trứng", "#ffd23f"],
  snowball: ["⚪", "Ném cầu tuyết", "#eef4ff"], flower: ["🌹", "Tặng hoa", "#ff8fc2"],
  shoe: ["👟", "Ném giày", "#ffc978"],
};

// Center of a box, kept on screen if the box is out of view (narrow screen, card below the fold)
const within = (value, size) => Math.max(60, Math.min(size - 60, value));
const middle = (element) => {
  const box = element.getBoundingClientRect();
  return { x: within(box.left + box.width / 2, innerWidth), y: within(box.top + box.height / 2, innerHeight) };
};

function sprite(content, className = "flying") {
  const node = document.createElement("span");
  node.className = className;
  node.append(content);
  node.setAttribute("aria-hidden", "true");
  document.body.append(node);
  return node;
}

const at = (x, y, extra = "") => `translate(${x}px, ${y}px) translate(-50%, -50%) ${extra}`;

// Removes itself when done. While waiting (delay) it holds the first frame.
function run(node, frames, options) {
  node.animate(frames, { fill: "backwards", ...options }).onfinish = () => node.remove();
}

// The dominant colors of the emoji itself, so the effect matches the object (each OS draws emoji differently)
const palettes = new Map();
function colorsOf(emoji, fallback) {
  if (palettes.has(emoji)) return palettes.get(emoji);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.font = "26px sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(emoji, 16, 17);
  const { data } = pen.getImageData(0, 0, 32, 32);
  const groups = new Map(); // similar shades are grouped
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = data.subarray(i, i + 4);
    if (a < 200 || r + g + b < 90) continue; // transparent background and black outline
    const key = `${r >> 6} ${g >> 6} ${b >> 6}`;
    const sum = groups.get(key) || [0, 0, 0, 0];
    [r, g, b, 1].forEach((value, k) => { sum[k] += value; });
    groups.set(key, sum);
  }
  const top = [...groups.values()].sort((a, b) => b[3] - a[3]);
  const colors = top.filter((c) => c[3] >= top[0][3] * 0.15).slice(0, 3)
    .map(([r, g, b, n]) => `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`);
  palettes.set(emoji, colors.length ? colors : [fallback]);
  return palettes.get(emoji);
}

// One big icon pops up at the sender
export function floatUp(from, kind) {
  const { x, y } = middle(from);
  run(sprite(emotionIcon(kind), "flying big"), [
    { transform: at(x, y, "scale(0.2)"), opacity: 0 },
    { transform: at(x, y, "scale(1.5) rotate(-12deg)"), opacity: 1, offset: 0.2 },
    { transform: at(x, y, "scale(1.15) rotate(10deg)"), opacity: 1, offset: 0.4 },
    { transform: at(x, y, "scale(1.3) rotate(-6deg)"), opacity: 1, offset: 0.7 },
    { transform: at(x, y - 40, "scale(1)"), opacity: 0 },
  ], { duration: 2200 });
}

// Bits fly in all directions, then fall
function burst(x, y, colors) {
  for (let i = 0; i < 24; i++) {
    const bit = sprite("", "bit");
    const size = 6 + 4 * Math.floor(Math.random() * 3);
    Object.assign(bit.style, { width: `${size}px`, height: `${size}px`, background: colors[i % colors.length] });
    const angle = (i / 24) * 2 * Math.PI;
    const far = 70 + Math.random() * 90;
    const dx = Math.cos(angle) * far;
    const dy = Math.sin(angle) * far;
    run(bit, [
      { transform: at(x, y), opacity: 1 },
      { transform: at(x + dx, y + dy), opacity: 1, offset: 0.55 },
      { transform: at(x + dx * 1.15, y + dy + 70), opacity: 0 },
    ], { duration: 800 + Math.random() * 300, easing: "ease-out" });
  }
}

// A pixel mark left on the card that was hit, fading away. draw() paints it with add(x, y, width, height, color).
function mark(card, draw) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("class", "splat");
  svg.setAttribute("aria-hidden", "true");
  const add = (x, y, width, height, color) => {
    const rect = document.createElementNS(svg.namespaceURI, "rect");
    for (const [name, value] of Object.entries({ x, y, width, height, fill: color })) rect.setAttribute(name, value);
    svg.append(rect);
  };
  draw(add);
  card.append(svg);
  svg.animate([
    { scale: 0.3, opacity: 1 }, { scale: 1.15, opacity: 1, offset: 0.06 }, { scale: 1, opacity: 1, offset: 0.12 },
    { scale: 1, opacity: 0.95, offset: 0.75 }, { scale: 1, opacity: 0 },
  ], { duration: 4000 }).onfinish = () => svg.remove();
}

const splat = (card, [main, second = main]) => mark(card, (paint) => {
  const add = (x, y, width, height = width, color = main) => paint(x, y, width, height, color);
  add(16, 16, 32);
  add(12, 24, 40, 16);
  add(24, 12, 16, 40);
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * 2 * Math.PI + Math.random() * 0.3;
    const far = 22 + Math.random() * 8;
    const size = far > 26 ? 4 : 8;
    add(Math.round((32 + Math.cos(angle) * far - size / 2) / 4) * 4,
      Math.round((32 + Math.sin(angle) * far - size / 2) / 4) * 4, size, size, i % 2 ? second : main);
  }
  add(24, 24, 8, 8, second);
  add(36, 32, 8, 8, second);
  for (let x = 20; x <= 40; x += 10) add(x, 44, 4, 8 + Math.random() * 12); // drips
});

// A broken egg is not the color of its shell: a spreading white with the yellow yolk on top
const WHITE = "#fdfbf0";
const YOLK = "#ffc21a";
const brokenEgg = (card) => mark(card, (add) => {
  const paint = (color, rects) => rects.forEach(([x, y, width, height]) => add(x, y, width, height, color));
  paint(WHITE, [[16, 12, 30, 40], [8, 20, 48, 24], [12, 16, 40, 32], [4, 30, 6, 10], [54, 24, 6, 12],
    [20, 8, 14, 6], [34, 50, 14, 6], [2, 14, 4, 4], [56, 46, 4, 4], [50, 8, 6, 6], [10, 50, 4, 4]]);
  paint("#d9e2f1", [[12, 44, 8, 4], [20, 48, 14, 4], [44, 44, 8, 4], [52, 36, 4, 8]]); // shaded rim
  paint("#f08c00", [[24, 18, 16, 28], [18, 24, 28, 16], [20, 20, 24, 24]]); // edge of the yolk
  paint(YOLK, [[24, 20, 16, 24], [20, 24, 24, 16], [22, 22, 20, 20]]);
  paint("#fff3b0", [[24, 24, 8, 4], [24, 28, 4, 4]]); // shine
  paint(WHITE, [[16, 48, 4, 12], [46, 48, 4, 8 + Math.random() * 8]]); // drips
  paint(YOLK, [[30, 44, 4, 8 + Math.random() * 8]]);
});

// The two halves of the shell, cut along a zigzag, tumble apart
const CRACK = "20% 60%, 35% 44%, 50% 60%, 65% 44%, 80% 60%";
function shell(emoji, x, y) {
  const halves = [
    [`0 0, 100% 0, 100% 48%, ${CRACK.split(", ").reverse().join(", ")}, 0 48%`, -1],
    [`0 48%, ${CRACK}, 100% 48%, 100% 100%, 0 100%`, 1],
  ];
  for (const [outline, side] of halves) {
    const half = sprite(emoji, "flying big");
    half.style.clipPath = `polygon(${outline})`;
    run(half, [
      { transform: at(x, y), opacity: 1 },
      { transform: at(x + side * 75, y - 45, `rotate(${side * 70}deg)`), opacity: 1, offset: 0.4 },
      { transform: at(x + side * 105, y + 70, `rotate(${side * 150}deg)`), opacity: 0 },
    ], { duration: 1200, easing: "ease-out" });
  }
}

function impact(card, kind) {
  const [emoji, , fallback] = THROWS[kind];
  const colors = colorsOf(emoji, fallback);
  const { x, y } = middle(card);
  const egg = kind === "egg";
  if (egg) {
    brokenEgg(card);
    burst(x, y, [WHITE, YOLK, WHITE, colors[0]]); // white, yolk and bits of shell
    shell(emoji, x, y);
  } else {
    splat(card, colors);
    burst(x, y, colors);
    // The object itself shows big at the point of impact, then fades
    run(sprite(emoji, "flying big"), [
      { transform: at(x, y, "scale(1.8)"), opacity: 1 },
      { transform: at(x, y, "scale(1) rotate(20deg)"), opacity: 1, offset: 0.25 },
      { transform: at(x, y + 30, "scale(0.9) rotate(35deg)"), opacity: 0 },
    ], { duration: 1300 });
  }
  card.animate(["0", "-18px", "16px", "-12px", "9px", "-5px", "0"].map((dx) => ({ translate: dx })), { duration: 550 });
  card.animate([{ backgroundColor: egg ? YOLK : colors[0], offset: 0 }], { duration: 500 }); // the card flashes
}

// A flower is a present, not an attack: it settles on the card and sways, a heart rises, the card glows
function receive(card, kind) {
  const [emoji, , fallback] = THROWS[kind];
  const [color] = colorsOf(emoji, fallback);
  const { x, y } = middle(card);
  run(sprite(emoji, "flying big"), [
    { transform: at(x, y, "scale(1)"), opacity: 1 },
    { transform: at(x, y, "scale(1.3) rotate(-14deg)"), opacity: 1, offset: 0.2 },
    { transform: at(x, y, "scale(1.2) rotate(10deg)"), opacity: 1, offset: 0.45 },
    { transform: at(x, y, "scale(1.2) rotate(-6deg)"), opacity: 1, offset: 0.75 },
    { transform: at(x, y, "scale(1)"), opacity: 0 },
  ], { duration: 2600 });
  run(sprite(emotionIcon("love")), [
    { transform: at(x, y - 40, "scale(0.3)"), opacity: 0 },
    { transform: at(x, y - 75, "scale(1)"), opacity: 1, offset: 0.35 },
    { transform: at(x, y - 120, "scale(0.9)"), opacity: 0 },
  ], { duration: 1900, delay: 250 });
  const glow = (size) => ({ filter: `drop-shadow(0 0 ${size}px ${color})` });
  card.animate([glow(0), { ...glow(24), offset: 0.3 }, { ...glow(18), offset: 0.65 }, glow(0)], { duration: 2400 });
}

// Flies in an arc from the thrower to the opponent's card
export function throwAt(from, card, kind) {
  const emoji = THROWS[kind][0];
  const start = middle(from);
  const end = middle(card);
  const gift = kind === "flower"; // handed over slowly, swaying instead of spinning
  const height = 130 + Math.abs(end.x - start.x) * 0.15;
  const spin = end.x >= start.x ? 900 : -900;
  const path = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const x = start.x + (end.x - start.x) * t;
    const y = start.y + (end.y - start.y) * t - 4 * height * t * (1 - t);
    const turn = gift ? 15 * Math.sin(t * 3 * Math.PI) : spin * t;
    return { transform: at(x, y, `rotate(${turn}deg) scale(${1 + 0.8 * t * (1 - t) * 2})`) };
  });
  const node = sprite(emoji, "flying big");
  node.animate(path, { duration: gift ? 1300 : 850 }).onfinish = () => {
    node.remove();
    if (!card.isConnected) return;
    playHit(kind);
    (gift ? receive : impact)(card, kind);
  };
}
