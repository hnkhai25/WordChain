// Tuyết rơi lúc đang chơi, vẽ trên một lớp phủ màn hình không chặn chuột.

const STORAGE_KEY = "snow";

const canvas = document.createElement("canvas");
canvas.id = "snow";
canvas.hidden = true;
canvas.setAttribute("aria-hidden", "true");
document.body.append(canvas);
const ctx = canvas.getContext("2d");

let enabled = localStorage.getItem(STORAGE_KEY) !== "0"; // bật sẵn, tắt bằng nút ❄️
let playing = false;
let frame = 0; // 0 là đang dừng
let last = 0;
let flakes = [];

function newFlake(y) {
  const r = 1 + Math.random() * 2.5;
  return { x: Math.random() * innerWidth, y: y ?? -r, r, speed: 20 + r * 16, phase: Math.random() * 2 * Math.PI };
}

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const count = Math.min(150, Math.round((innerWidth * innerHeight) / 9000));
  flakes = Array.from({ length: count }, () => newFlake(Math.random() * innerHeight));
}

function draw(now) {
  const seconds = Math.min((now - last) / 1000, 0.05); // quay lại tab thì tuyết không nhảy cóc
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.fillStyle = getComputedStyle(canvas).color; // đổi theo giao diện sáng / tối
  for (const f of flakes) {
    f.y += f.speed * seconds;
    f.x += Math.sin(now / 1000 + f.phase) * 14 * seconds;
    if (f.y > innerHeight + f.r) Object.assign(f, newFlake());
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, 2 * Math.PI);
    ctx.fill();
  }
  frame = requestAnimationFrame(draw);
}

function update() {
  const run = enabled && playing;
  canvas.hidden = !run;
  if (run && !frame) {
    resize();
    last = performance.now();
    frame = requestAnimationFrame(draw);
  } else if (!run) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

addEventListener("resize", () => { if (frame) resize(); });

export const isSnowEnabled = () => enabled;

export function setSnowEnabled(value) {
  enabled = value;
  localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  update();
}

export function setSnowing(value) {
  playing = value;
  update();
}
