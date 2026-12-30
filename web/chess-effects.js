// Movement and effects on the chess board. They only animate what chess-app.js has already drawn,
// and use the translate and scale properties where two effects may run on one piece.
import { pieceIcon } from "./chess-pieces.js";

export const SLIDE_MS = 300; // how long a piece takes to land
const CHIPS = { w: ["#ffffff", "#b9c8ee"], b: ["#7563a6", "#2b2244"] };

const pieceOn = (square) => square.querySelector(".piece:not(.ghost)");

// Carry the piece now standing on `to` over from `from`: up in an arc, down with a small squash
export function hop(from, to, height) {
  const piece = pieceOn(to);
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const dx = a.left - b.left, dy = a.top - b.top;
  piece.classList.add("moving");
  piece.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(1)`, easing: "cubic-bezier(.5, 0, .8, .8)" },
    { transform: `translate(${dx / 2}px, ${dy / 2 - a.height * height}px) scale(1.25)`, offset: 0.4, easing: "cubic-bezier(.2, .2, .5, 1)" },
    { transform: "translate(0, 0) scale(1)", offset: 0.78 },
    { transform: "translate(0, 7%) scale(1.15, .82)", offset: 0.89 },
    { transform: "translate(0, 0) scale(1)" },
  ], SLIDE_MS / 0.78).onfinish = () => piece.classList.remove("moving");
}

// The taken piece waits until it is hit, then tumbles away in a burst of pixels
export function knockOut(square, type, color) {
  const ghost = pieceIcon(type, color);
  ghost.classList.add("ghost");
  square.append(ghost);
  ghost.animate([
    { transform: "none", opacity: 1 },
    { transform: "translateY(-50%) scale(1.2) rotate(40deg)", opacity: 1, offset: 0.35 },
    { transform: "translateY(35%) scale(.2) rotate(220deg)", opacity: 0 },
  ], { delay: SLIDE_MS - 40, duration: 460, fill: "both" }).onfinish = () => ghost.remove();
  for (let i = 0; i < 12; i++) {
    const chip = document.createElement("span");
    chip.className = "chip"; // hidden until its animation starts
    chip.style.background = CHIPS[color][i % 2];
    square.append(chip);
    const angle = (i / 12) * 2 * Math.PI, far = square.clientWidth * (0.55 + Math.random() * 0.55);
    chip.animate([
      { transform: "none", opacity: 1 },
      { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far}px) scale(.5)`, opacity: 0 },
    ], { delay: SLIDE_MS - 20, duration: 480, easing: "ease-out", fill: "forwards" }).onfinish = () => chip.remove();
  }
}

// A promoted pawn lights up as it becomes the new piece
export function flash(square) {
  pieceOn(square).animate([
    { filter: "brightness(1)", scale: "1" },
    { filter: "brightness(1.8) drop-shadow(0 0 8px #ffc978)", scale: "1.5" },
    { filter: "brightness(1)", scale: "1" },
  ], { delay: SLIDE_MS + 60, duration: 480 });
}

// The king in check trembles
export function shake(square) {
  pieceOn(square).animate(["0", "-9%", "9%", "-7%", "7%", "-3%", "0"].map((x) => ({ translate: `${x} 0` })),
    { delay: SLIDE_MS, duration: 450 });
}

// The beaten king falls over. It stays down through the class "fallen" in chess.css.
export function topple(square) {
  pieceOn(square).animate([
    { transform: "rotate(0deg)" },
    { transform: "rotate(-15deg)", offset: 0.3 },
    { transform: "rotate(102deg)", offset: 0.8 },
    { transform: "rotate(90deg)" },
  ], { delay: SLIDE_MS + 250, duration: 750, easing: "ease-in", fill: "backwards" });
}

// The winner's pieces jump in a wave, from one side of the board to the other
export function cheer(square, file) {
  pieceOn(square).animate([{ translate: "0 0" }, { translate: "0 -24%" }, { translate: "0 0" }],
    { delay: SLIDE_MS + 700 + file * 70, duration: 380, iterations: 2, easing: "ease-in-out" });
}

// New game: the pieces drop onto the board
export function dropIn(square, file) {
  pieceOn(square)?.animate([
    { translate: "0 -80%", opacity: 0 },
    { translate: "0 7%", opacity: 1, offset: 0.75 },
    { translate: "0 0", opacity: 1 },
  ], { delay: file * 45, duration: 340, easing: "ease-in", fill: "backwards" });
}
