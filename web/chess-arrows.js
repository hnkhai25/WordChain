// Arrows and marked squares for working out moves. Only the player who draws them sees them.
// Drag with the right mouse button (or with the main button while drawing is switched on),
// the same stroke again removes it, a plain click on the board removes them all.
const SVG = "http://www.w3.org/2000/svg";
const HEAD = 0.42; // length of an arrow head, in squares

export function createArrows(board, { flipped }) {
  const layer = document.createElementNS(SVG, "svg");
  layer.setAttribute("viewBox", "0 0 8 8");
  layer.setAttribute("aria-hidden", "true");
  layer.classList.add("arrows");
  const marks = new Set(); // "e2e4" is an arrow, "e4e4" a marked square
  let from = null, preview = null; // the stroke being drawn
  let drawing = false; // the main button draws too, for touch screens

  const center = (square) => {
    const file = "abcdefgh".indexOf(square[0]), rank = Number(square[1]) - 1;
    return flipped() ? [7.5 - file, rank + 0.5] : [file + 0.5, 7.5 - rank];
  };

  function node(tag, attributes) {
    const made = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
    return made;
  }

  function shape(mark) {
    const [x1, y1] = center(mark.slice(0, 2)), [x2, y2] = center(mark.slice(2));
    if (x1 === x2 && y1 === y2) return node("circle", { cx: x1, cy: y1, r: 0.44, class: "ring" });
    // a knight's move bends the way the knight goes, the long side first
    let [cx, cy] = [x1, y1];
    if (Math.abs((x2 - x1) * (y2 - y1)) === 2) [cx, cy] = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? [x2, y1] : [x1, y2];
    const unit = (x, y) => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
    const [ux, uy] = unit(x2 - cx, y2 - cy); // the way the head points
    const [vx, vy] = cx === x1 && cy === y1 ? [ux, uy] : unit(cx - x1, cy - y1); // the way it leaves
    const bx = x2 - ux * HEAD, by = y2 - uy * HEAD; // back of the head
    const arrow = node("g", {});
    arrow.append(
      node("path", { class: "shaft", d: `M${x1 + vx * 0.3} ${y1 + vy * 0.3}L${cx === x1 && cy === y1 ? "" : `${cx} ${cy}L`}${bx} ${by}` }),
      node("path", { class: "head", d: `M${x2} ${y2}L${bx - uy * 0.27} ${by + ux * 0.27}L${bx + uy * 0.27} ${by - ux * 0.27}z` }),
    );
    return arrow;
  }

  function render() {
    layer.replaceChildren(...[...marks, preview].filter(Boolean).map(shape));
  }

  function clear() {
    marks.clear();
    from = preview = null;
    render();
  }

  const squareAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest(".square")?.dataset.square;

  board.addEventListener("contextmenu", (e) => e.preventDefault());
  board.addEventListener("pointerdown", (e) => {
    const square = e.target.closest(".square")?.dataset.square;
    if (!square) return;
    if (e.button === 2 || (drawing && e.button === 0)) {
      e.preventDefault();
      from = square;
      preview = square + square;
      render();
    } else if (e.button === 0) {
      clear();
    }
  });
  addEventListener("pointermove", (e) => {
    if (!from) return;
    const square = squareAt(e);
    const next = square ? from + square : null;
    if (next !== preview) {
      preview = next;
      render();
    }
  });
  addEventListener("pointerup", (e) => {
    if (!from) return;
    const square = squareAt(e);
    if (square) {
      const mark = from + square;
      if (!marks.delete(mark)) marks.add(mark);
    }
    from = preview = null;
    render();
  });
  addEventListener("pointercancel", () => { from = preview = null; render(); });

  return {
    layer, render, clear,
    get drawing() { return drawing; },
    // Returns whether drawing with the main button is now on
    toggle() {
      drawing = !drawing;
      board.classList.toggle("drawing", drawing);
      return drawing;
    },
  };
}
