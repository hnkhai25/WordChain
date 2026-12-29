// Snow falls and piles up on every screen, drawn on an overlay that does not block the mouse.

const STEP = 4; // width of each pile column (px)
const SPREAD = [0.2, 0.5, 0.8, 1, 0.8, 0.5, 0.2]; // one landing flake builds up the columns around it
const DEPOSIT = 1.2; // larger makes the snow pile up faster

const canvas = document.createElement("canvas");
canvas.id = "snow";
canvas.setAttribute("aria-hidden", "true");
document.body.append(canvas);
const ctx = canvas.getContext("2d");

let last = 0;
let flakes = [];
let heights = []; // snow depth per column

const maxHeight = () => Math.min(72, innerHeight * 0.1); // keep the snow from covering the board

function newFlake(y) {
  const r = 4 + Math.random() * 6; // length of one arm
  return {
    x: Math.random() * innerWidth, y: y ?? -r, r, speed: 20 + r * 5, phase: Math.random() * 2 * Math.PI,
    angle: Math.random() * Math.PI, spin: Math.random() - 0.5,
  };
}

// Six-armed snowflake, each arm with two side branches
function drawFlake({ x, y, r, angle }) {
  ctx.lineWidth = Math.max(1.1, r * 0.18);
  ctx.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    const a = angle + (arm * Math.PI) / 3;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    for (const side of [-1, 1]) {
      const b = a + (side * Math.PI) / 4;
      ctx.moveTo(x + dx * 0.55, y + dy * 0.55);
      ctx.lineTo(x + dx * 0.55 + Math.cos(b) * r * 0.35, y + dy * 0.55 + Math.sin(b) * r * 0.35);
    }
  }
  ctx.stroke();
}

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const count = Math.min(90, Math.round((innerWidth * innerHeight) / 14000));
  flakes = Array.from({ length: count }, () => newFlake(Math.random() * innerHeight));
  // Keep the piled snow when the window is resized
  heights = Array.from({ length: Math.ceil(innerWidth / STEP) + 1 }, (_, i) => Math.min(heights[i] || 0, maxHeight()));
}

const column = (x) => Math.max(0, Math.min(heights.length - 1, Math.round(x / STEP)));

function land(flake) {
  const middle = column(flake.x);
  SPREAD.forEach((weight, i) => {
    const c = middle + i - (SPREAD.length >> 1);
    if (c < 0 || c >= heights.length) return;
    // builds more slowly near the maximum, so the surface stays uneven
    heights[c] += flake.r * DEPOSIT * weight * Math.max(0, 1 - heights[c] / maxHeight());
  });
}

function drawPile() {
  ctx.beginPath();
  ctx.moveTo(0, innerHeight);
  heights.forEach((h, i) => ctx.lineTo(i * STEP, innerHeight - h));
  ctx.lineTo(innerWidth, innerHeight);
  ctx.fill();
}

function draw(now) {
  const seconds = Math.min((now - last) / 1000, 0.05); // no sudden jump after returning to the tab
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.fillStyle = ctx.strokeStyle = getComputedStyle(canvas).color; // follows the light / dark theme
  ctx.lineCap = "round";
  for (const f of flakes) {
    f.y += f.speed * seconds;
    f.x += Math.sin(now / 1000 + f.phase) * 14 * seconds;
    f.angle += f.spin * seconds;
    if (f.y + f.r / 2 >= innerHeight - heights[column(f.x)]) {
      land(f);
      Object.assign(f, newFlake());
    }
    drawFlake(f);
  }
  drawPile();
  requestAnimationFrame(draw);
}

addEventListener("resize", resize);
resize();
last = performance.now();
requestAnimationFrame(draw); // snow falls from the moment the page opens; the browser pauses it in hidden tabs
