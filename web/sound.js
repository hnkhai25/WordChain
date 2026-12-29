// Sound effects made with Web Audio, no files needed.

// Each note: [frequency in Hz, start (s), duration (s)]
const SOUNDS = {
  turn: { type: "triangle", volume: 0.25, notes: [[659, 0, 0.12], [880, 0.12, 0.22]] },
  correct: { type: "sine", volume: 0.3, notes: [[523, 0, 0.09], [659, 0.08, 0.09], [784, 0.16, 0.2]] },
  wrong: { type: "sawtooth", volume: 0.12, notes: [[196, 0, 0.14], [147, 0.15, 0.25]] },
};
const STORAGE_KEY = "muted";

let context;
let freeAt = 0;
let muted = localStorage.getItem(STORAGE_KEY) === "1";

export const isMuted = () => muted;

export function setMuted(value) {
  muted = value;
  localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
}

// Browsers only allow sound after the user has clicked or typed.
export function unlock() {
  context ??= new AudioContext();
  if (context.state === "suspended") context.resume();
}

export function play(name) {
  if (muted || context?.state !== "running") return;
  const { type, volume, notes } = SOUNDS[name];
  const start = Math.max(context.currentTime, freeAt); // queued so two sounds do not overlap
  for (const [frequency, at, length] of notes) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start + at);
    gain.gain.exponentialRampToValueAtTime(0.001, start + at + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start + at);
    oscillator.stop(start + at + length);
  }
  const [, at, length] = notes[notes.length - 1];
  freeAt = start + at + length;
}
