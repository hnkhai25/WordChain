// Movement and effects on the chess board. They only animate what chess-app.js has already drawn,
// and use the translate and scale properties where two effects may run on one piece.
import { pieceIcon } from "./chess-pieces.js";

export const SLIDE_MS = 300; // how long a piece takes to land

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

// The taken piece is cut in two as the attacker arrives: a blade flashes across, the halves fall apart
export function slash(square, type, color) {
  const hit = SLIDE_MS - 30;
  const size = square.clientWidth;
  const add = (node) => {
    square.append(node);
    return node;
  };
  // [part of the piece above or below the cut, which way it is thrown, how far it turns]
  for (const [half, dx, dy, turn] of [["upper", -0.55, -0.35, -55], ["lower", 0.5, 0.45, 40]]) {
    const piece = pieceIcon(type, color);
    piece.classList.add("ghost", half); // the class cuts it along the diagonal
    add(piece).animate([
      { transform: "none", opacity: 1 },
      { transform: `translate(${dx * size * 0.3}px, ${dy * size * 0.3}px) rotate(${turn / 5}deg)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${dx * size * 0.8}px, ${(dy + 0.3) * size}px) rotate(${turn * 0.7}deg)`, opacity: 1, offset: 0.65 },
      { transform: `translate(${dx * size}px, ${(dy + 0.8) * size}px) rotate(${turn}deg)`, opacity: 0 },
    ], { delay: hit, duration: 850, easing: "cubic-bezier(.3, .1, .7, 1)", fill: "both" }).onfinish = () => piece.remove();
  }
  const blade = document.createElement("span");
  blade.className = "blade"; // hidden until its animation starts
  add(blade).animate([
    { transform: "rotate(-29deg) translateX(-35%) scaleX(.05)", opacity: 1 },
    { transform: "rotate(-29deg) scaleX(1)", opacity: 1, offset: 0.35 },
    { transform: "rotate(-29deg) scaleX(1.1) scaleY(.15)", opacity: 0 },
  ], { delay: hit - 60, duration: 360, easing: "ease-out", fill: "forwards" }).onfinish = () => blade.remove();
  // sparks leave from both ends of the cut
  for (let i = 0; i < 10; i++) {
    const spark = document.createElement("span");
    spark.className = "spark";
    const angle = (-29 + (i % 2) * 180 + (Math.random() - 0.5) * 70) * (Math.PI / 180);
    const far = size * (0.6 + Math.random() * 0.6);
    const turned = `rotate(${angle}rad)`;
    add(spark).animate([
      { transform: `${turned} translateX(${size * 0.1}px)`, opacity: 1 },
      { transform: `${turned} translateX(${far}px) scaleX(.2)`, opacity: 0 },
    ], { delay: hit, duration: 320 + Math.random() * 160, easing: "ease-out", fill: "forwards" }).onfinish = () => spark.remove();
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
