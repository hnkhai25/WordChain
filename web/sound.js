// Sound effects made with Web Audio, no files needed.

// Each note: [frequency in Hz, start (s), duration (s)]
const SOUNDS = {
  turn: { type: "triangle", volume: 0.25, notes: [[659, 0, 0.12], [880, 0.12, 0.22]] },
  correct: { type: "sine", volume: 0.3, notes: [[523, 0, 0.09], [659, 0.08, 0.09], [784, 0.16, 0.2]] },
  wrong: { type: "sawtooth", volume: 0.12, notes: [[196, 0, 0.14], [147, 0.15, 0.25]] },
  // chess: a piece set down, a piece taken, the king attacked
  move: { type: "square", volume: 0.08, notes: [[330, 0, 0.05]] },
  tick: { type: "square", volume: 0.06, notes: [[1200, 0, 0.04]] },
  check: { type: "triangle", volume: 0.3, notes: [[988, 0, 0.09], [988, 0.12, 0.14]] },
};
const STORAGE_KEY = "muted";

let context;
let freeAt = 0;

// Read each time: the other game's page may have changed it
export const isMuted = () => localStorage.getItem(STORAGE_KEY) === "1";

export function setMuted(value) {
  localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
}

// Browsers only allow sound after the user has clicked or typed.
export function unlock() {
  context ??= new AudioContext();
  if (context.state === "suspended") context.resume();
}

export function play(name) {
  if (isMuted() || context?.state !== "running") return;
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

// Something landing on a card. Each part: [wave ("noise" or an oscillator type), from Hz, to Hz,
// start (s), duration (s), volume]. For noise the pitch is the cutoff of a low-pass filter.
const HITS = {
  slash: [["noise", 9000, 2000, 0, 0.16, 0.8], ["sawtooth", 2400, 500, 0, 0.09, 0.14], ["sine", 160, 50, 0.1, 0.18, 0.5]],
  tomato: [["noise", 1500, 200, 0, 0.24, 0.6], ["sine", 190, 60, 0, 0.16, 0.45]],
  egg: [["noise", 7000, 4000, 0, 0.04, 0.45], ["noise", 2000, 300, 0.06, 0.2, 0.5]],
  snowball: [["noise", 1400, 200, 0, 0.32, 1]],
  shoe: [["sine", 150, 40, 0, 0.24, 0.8], ["noise", 800, 200, 0, 0.09, 0.5]],
  flower: [["sine", 1047, 1047, 0, 0.3, 0.16], ["sine", 1319, 1319, 0.1, 0.3, 0.16],
    ["sine", 1568, 1568, 0.2, 0.3, 0.16], ["sine", 2093, 2093, 0.3, 0.7, 0.14]],
};
let noise; // one second of white noise, made once

function noiseBuffer() {
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  return noise;
}

// Played at once, not queued like play(): it has to match the moment of impact.
export function playHit(kind) {
  if (isMuted() || context?.state !== "running") return;
  for (const [wave, from, to, at, length, volume] of HITS[kind]) {
    const start = context.currentTime + at;
    let source, output, pitch;
    if (wave === "noise") {
      source = context.createBufferSource();
      source.buffer = noiseBuffer();
      output = context.createBiquadFilter(); // low-pass by default
      source.connect(output);
      pitch = output.frequency;
    } else {
      source = output = context.createOscillator();
      source.type = wave;
      pitch = source.frequency;
    }
    pitch.setValueAtTime(from, start);
    pitch.exponentialRampToValueAtTime(to, start + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    output.connect(gain).connect(context.destination);
    source.start(start);
    source.stop(start + length);
  }
}
