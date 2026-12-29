// Pixel art winter landscape: night sky, snowy mountains, pine forest, stream.
// Drawn at low resolution and scaled up for the pixel look. Light mode is the same scene by day.

const PALETTES = {
  dark: {
    sky: ["#121943", "#1a2355", "#25326d", "#34478b", "#4a62a8", "#6c86c6"],
    cloud: ["#182052", "#2a3977", "#5a72b8"],
    star: "#e8efff",
    far: "#3d5396",
    lit: ["#ffdda0", "#e6a57a"],
    peak: ["#415aa0", "#6480c4", "#a6bdf0"],
    hill: ["#344785", "#232f63"],
    snow: ["#cbdcff", "#96b0e8", "#6b85c6", "#46599a"],
    river: ["#2b3c7a", "#48609f", "#a8c2f6"],
    rock: ["#35284a", "#66475c", "#b47c64"],
    pine: ["#0c112e", "#171f47", "#2c3c72"],
    pineSnow: "#8ca5e2",
  },
  light: {
    sky: ["#6f97e0", "#83a9e8", "#98baf0", "#afcbf6", "#c8ddfb", "#e2eeff"],
    cloud: ["#b9d0f6", "#dce9fd", "#ffffff"],
    star: null,
    far: "#a3bbea",
    lit: ["#fff0cf", "#ffd3a6"],
    peak: ["#6f8acb", "#93ace2", "#f1f6ff"],
    hill: ["#7590c8", "#526ca9"],
    snow: ["#ffffff", "#dde9ff", "#bdd0f5", "#99b0e0"],
    river: ["#6d8fd6", "#93b0e8", "#eef5ff"],
    rock: ["#5d4a68", "#8d6a78", "#d29c80"],
    pine: ["#1c2f5e", "#2a4377", "#44619a"],
    pineSnow: "#e4eeff",
  },
};

// Main peaks: horizontal position (of width), summit height (of height, smaller is higher)
const PEAKS = [[0.02, 0.42], [0.17, 0.37], [0.31, 0.45], [0.45, 0.39], [0.6, 0.25], [0.73, 0.38], [0.84, 0.15], [1, 0.35]];
// Pine trees: horizontal position, base, height (all as ratios)
const TREES = [
  [0.19, 0.79, 0.24], [0.8, 0.8, 0.26], [0.06, 0.8, 0.46], [0.94, 0.81, 0.42], [0.235, 0.83, 0.17],
  [0.11, 0.87, 0.5], [0.87, 0.91, 0.64], [0.15, 0.92, 0.33], [0.015, 0.97, 0.76], [0.975, 0.96, 0.6],
];
const ROCKS = [[0.05, 0.93, 9], [0.12, 0.965, 6], [0.2, 0.9, 5], [0.27, 0.985, 7], [0.76, 0.92, 6], [0.83, 0.97, 9], [0.935, 0.985, 7]];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const canvas = document.createElement("canvas");
canvas.id = "scene";
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);
const ctx = canvas.getContext("2d");

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dither = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

// "Random" numbers fixed by coordinates, so a redraw gives the same scene
function hash(x, y = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = (x - x0) ** 2 * (3 - 2 * (x - x0));
  const fy = (y - y0) ** 2 * (3 - 2 * (y - y0));
  const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * fx;
  const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * fx;
  return top + (bottom - top) * fy;
}

const fbm = (x, y) => (noise(x, y) * 4 + noise(x * 2.1, y * 2.1) * 2 + noise(x * 4.3, y * 4.3)) / 7;

function dot(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

function drawSky(W, H, p) {
  const last = p.sky.length - 1;
  for (let y = 0; y < H; y++) {
    const at = clamp(y / (H * 0.6), 0, 1) * last;
    const i = Math.min(Math.floor(at), last - 1);
    const mix = clamp((at - i - 0.3) / 0.4, 0, 1); // flat color bands, dithered only at the edges
    for (let x = 0; x < W; x++) dot(x, y, p.sky[mix > dither(x, y) ? i + 1 : i]);
  }
  if (p.star) {
    for (let i = 0; i < (W * H) / 500; i++) {
      const x = hash(i, 1) * W;
      const y = hash(i, 2) * H * 0.45;
      dot(x, y, p.star);
      if (hash(i, 3) > 0.93) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, p.cloud[2]);
    }
  }
  const cloud = (x, y) => fbm(x / 42 + 7, y / 9) - Math.max(0, y / H - 0.3) * 1.4;
  for (let y = 0; y < H * 0.45; y++) {
    for (let x = 0; x < W; x++) {
      const v = cloud(x, y);
      if (v < 0.57) continue;
      dot(x, y, cloud(x, y + 2) < 0.57 ? p.cloud[2] : p.cloud[v > 0.67 ? 0 : 1]);
    }
  }
}

function drawMountains(W, H, p) {
  const base = Math.round(H * 0.7);
  // Faint mountain range at the back
  for (let x = 0; x < W; x++) {
    const top = H * (0.4 + noise(x / 23 + 3) * 0.16 + noise(x / 6) * 0.03);
    ctx.fillStyle = p.far;
    ctx.fillRect(x, top, 1, base - top);
  }
  const slope = clamp((H * 0.4) / (W * 0.15), 0.65, 1.7);
  for (let x = 0; x < W; x++) {
    let top = Infinity;
    let peak;
    for (const q of PEAKS) {
      const y = q[1] * H + Math.abs(x - q[0] * W) * slope;
      if (y < top) [top, peak] = [y, q];
    }
    top = Math.round(Math.min(top + (noise(x / 6) - 0.5) * H * 0.05 + (noise(x / 2) - 0.5) * 3, H * 0.6));
    const tall = peak[1] < 0.3; // only the tall peaks catch much sun
    for (let y = top; y < base; y++) {
      const depth = (y - top) / H;
      // A ridge zigzags down from the summit, splitting the lit slope from the shaded one
      const spine = peak[0] * W + (y - peak[1] * H) * 0.3 + (noise(y / 5, peak[0] * 50) - 0.5) * 9;
      const lit = x < spine;
      const bend = (noise(x / 7, y / 7) - 0.5) * 11 + (noise(x / 2.5, y / 2.5) - 0.5) * 4;
      const streak = noise(((lit ? x + y : x - y * 0.8) + bend) / 3.4, ((lit ? x - y : x + y) + bend) / 14);
      let color;
      if (lit) {
        const reach = (tall ? 0.17 : 0.07) * streak * streak * 2;
        if (depth < reach) color = p.lit[depth < reach * 0.55 ? 0 : 1];
        else color = p.peak[streak > 0.6 ? 2 : 1];
      } else {
        color = p.peak[streak > 0.66 && depth < 0.16 ? 2 : streak > 0.46 ? 1 : 0];
      }
      if ((y - (base - H * 0.17)) / (H * 0.17) > dither(x, y)) color = p.sky[4]; // mist at the foot of the mountains
      dot(x, y, color);
    }
  }
}

// Dark forested hills, high at the sides and low in the middle, edges jagged like treetops
function drawHills(W, H, p) {
  [[0.63, 0.13, p.hill[0], 5], [0.695, 0.09, p.hill[1], 7]].forEach(([level, rise, color, tooth], layer) => {
    for (let x = 0; x < W; x++) {
      const side = Math.abs(x / W - 0.5) * 2;
      const spike = Math.abs(((x + layer * 3) % tooth) - tooth / 2) * 1.3 * (0.4 + noise(x / 9, layer));
      const top = H * (level - side * side * rise + (noise(x / 28, layer * 9) - 0.5) * 0.07) + spike;
      ctx.fillStyle = color;
      ctx.fillRect(x, Math.round(top), 1, H - top);
    }
  });
}

function drawGround(W, H, p) {
  const start = Math.round(H * 0.72);
  for (let y = start; y < H; y++) {
    const t = (y - start) / (H - start);
    const center = W * (0.53 + 0.1 * Math.sin(t * 6) * t - 0.07 * t);
    const half = 1 + t * t * W * 0.12 + t * W * 0.025;
    for (let x = 0; x < W; x++) {
      const off = Math.abs(x - center) + (noise(x / 5, y / 3) - 0.5) * 3;
      let color;
      if (off < half - 2) color = p.river[noise(x / 7, y * 0.9) > 0.73 ? 2 : noise(x / 16, y / 2) > 0.55 ? 1 : 0];
      else if (off < half) color = p.river[1];
      else if (off < half + 2) color = p.snow[0];
      else {
        const v = fbm(x / 34, y / 5) + (y - start < dither(x, y) * 5 ? -0.3 : 0);
        color = p.snow[v > 0.6 ? 0 : v > 0.46 ? 1 : 2];
      }
      dot(x, y, color);
    }
  }
  // Two snow mounds in front
  for (let x = 0; x < W; x++) {
    const edge = Math.min(x, W - 1 - x) / (W * 0.37);
    if (edge >= 1) continue;
    const top = Math.round(H * (0.75 + edge ** 1.6 * 0.28) + (noise(x / 11, 4) - 0.5) * 8);
    for (let y = top; y < H; y++) {
      const depth = y - top;
      const v = fbm(x / 20 + 5, y / 6);
      let color = p.snow[v > 0.57 ? 1 : v > 0.43 ? 2 : 3];
      if (depth < 2) color = p.snow[0];
      else if (depth < 6 && dither(x, y) > depth / 6) color = p.snow[1];
      dot(x, y, color);
    }
  }
}

// Snow banked around the foot of trees and rocks
function drawDrift(cx, cy, half, p) {
  for (let dx = -half; dx <= half; dx++) {
    const rise = (1 - (dx / half) ** 2) * half * 0.22 + (noise((cx + dx) / 3, cy) - 0.5) * 2;
    for (let dy = -Math.round(rise); dy <= 2; dy++) {
      if (dy > 0 && dither(cx + dx, cy + dy) > 0.5) continue;
      dot(cx + dx, cy + dy, p.snow[dy < -rise + 1.5 ? 0 : dx > half * 0.3 ? 2 : 1]);
    }
  }
}

function drawRock(cx, cy, r, p) {
  for (let dy = -r; dy <= r * 0.5; dy++) {
    for (let dx = -r * 1.4; dx <= r * 1.4; dx++) {
      const d = (dx / (r * 1.3)) ** 2 + (dy / r) ** 2 + (noise((cx + dx) / 3.5, (cy + dy) / 3.5) - 0.5) * 1.5;
      if (d > 1) continue;
      const lit = dy - dx * 0.35 + (noise((cx + dx) / 4, (cy + dy) / 4) - 0.5) * r < -r * 0.15;
      let color = p.rock[lit ? 1 : 0];
      if (lit && noise((cx + dx - cy - dy) / 2, 8) > 0.66) color = p.rock[2];
      if (dy < -r * 0.55 + (noise((cx + dx) / 3, 2) - 0.5) * r * 0.6) color = p.snow[0];
      dot(cx + dx, cy + dy, color);
    }
  }
  drawDrift(cx, Math.round(cy + r * 0.45), Math.round(r * 1.7), p);
}

function drawPine(cx, base, height, p) {
  const tier = Math.max(4, Math.round(height * 0.13));
  ctx.fillStyle = p.rock[0];
  ctx.fillRect(Math.round(cx - height * 0.025), Math.round(base - height * 0.12), Math.max(2, height * 0.05), height * 0.14);
  for (let row = 0; row < height * 0.95; row++) {
    const y = Math.round(base - height + row);
    const f = (row % tier) / tier; // 0 at the top of a tier, near 1 where it is widest
    const half = (row / height) * height * 0.23 * (0.5 + 0.75 * f) + 0.5;
    for (let dx = Math.floor(-half - 2); dx <= half + 2; dx++) {
      const reach = half + (hash(Math.round(cx) + dx, y) - 0.5) * 3;
      if (Math.abs(dx) > reach) continue;
      // The bottom tier hangs jagged instead of being cut into a straight line
      if (row > height * (0.8 + noise((cx + dx) / 2.2, base) * 0.15)) continue;
      let color = p.pine[dx < 0 && noise((cx + dx) / 2, y / 2) > 0.4 ? 1 : 0];
      const clump = noise((cx + dx) / 2.5, y / 1.6);
      if (f > 0.62 && Math.abs(dx) > half * 0.3 && clump > 0.56) color = dx < 0 && clump > 0.66 ? p.pineSnow : p.pine[2];
      dot(cx + dx, y, color);
    }
  }
  drawDrift(Math.round(cx), Math.round(base), Math.max(4, Math.round(height * 0.14)), p);
}

function draw() {
  const scale = innerWidth < 700 ? 3 : Math.max(4, Math.round(innerWidth / 400));
  const W = Math.ceil(innerWidth / scale);
  const H = Math.ceil(innerHeight / scale);
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  const p = PALETTES[document.documentElement.dataset.theme] || PALETTES.dark;
  drawSky(W, H, p);
  drawMountains(W, H, p);
  drawHills(W, H, p);
  drawGround(W, H, p);
  const unit = Math.min(H, W * 0.85); // on portrait screens trees and rocks shrink so they do not crowd the view
  for (const [x, y, r] of ROCKS) drawRock(Math.round(x * W), Math.round(y * H), Math.max(3, Math.round((r * unit) / 200)), p);
  for (const [x, base, height] of TREES) drawPine(Math.round(x * W), base * H, height * unit, p);
}

let pending = 0;
const redraw = () => {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(draw);
};
addEventListener("resize", redraw);
new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ["data-theme"] });
draw();
