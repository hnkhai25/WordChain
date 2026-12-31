// Arrows and marked squares for working out moves. Only the player who draws them sees them.
// Drag with the right mouse button (or with the main button while drawing is switched on),
// the same stroke again removes it, a plain click on the board removes them all.
// With the eraser on, a click removes only the mark under the pointer.
const SVG = "http://www.w3.org/2000/svg";
const HEAD = 0.42; // length of an arrow head, in squares
const REACH = 0.3; // how close to a mark, in squares, the eraser still picks it

function toSegment(x, y, [x1, y1], [x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
}

export function createArrows(board, { flipped, changed }) {
  const layer = document.createElementNS(SVG, "svg");
  layer.setAttribute("viewBox", "0 0 8 8");
  layer.setAttribute("aria-hidden", "true");
  layer.classList.add("arrows");
  const marks = new Set(); // "e2e4" is an arrow, "e4e4" a marked square
  let from = null, preview = null; // the stroke being drawn
  let tool = null; // what the main button does: "draw", "erase", or nothing (it moves pieces)
  let picked = null; // the mark the eraser is over

  const center = (square) => {
    const file = "abcdefgh".indexOf(square[0]), rank = Number(square[1]) - 1;
    return flipped() ? [7.5 - file, rank + 0.5] : [file + 0.5, 7.5 - rank];
  };

  function node(tag, attributes) {
    const made = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
    return made;
  }

  // The points a mark runs through: its start, the corner of a knight's move, its end
  function route(mark) {
    const [x1, y1] = center(mark.slice(0, 2)), [x2, y2] = center(mark.slice(2));
    // a knight's move bends the way the knight goes, the long side first
    let corner = [x1, y1];
    if (Math.abs((x2 - x1) * (y2 - y1)) === 2) corner = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? [x2, y1] : [x1, y2];
    return [[x1, y1], corner, [x2, y2]];
  }

  function shape(mark) {
    const [[x1, y1], [cx, cy], [x2, y2]] = route(mark);
    if (x1 === x2 && y1 === y2) return node("circle", { cx: x1, cy: y1, r: 0.44, class: "ring" });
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
    if (tool === "erase" && !marks.size) tool = null; // nothing left: back to moving pieces
    if (tool !== "erase" || !marks.has(picked)) picked = null;
    board.classList.toggle("drawing", tool === "draw");
    board.classList.toggle("erasing", tool === "erase");
    // the picked mark is drawn last, on top of the others
    const order = [...marks].filter((mark) => mark !== picked);
    layer.replaceChildren(...[...order, preview, picked].filter(Boolean).map((mark) => {
      const drawn = shape(mark);
      if (mark === picked) drawn.classList.add("picked");
      return drawn;
    }));
    changed({ tool, empty: !marks.size });
  }

  // The mark under the pointer. Of two that lie on each other the shorter one is taken:
  // the longer one can still be picked where it sticks out.
  function markAt(e) {
    const box = layer.getBoundingClientRect();
    const x = ((e.clientX - box.left) * 8) / box.width, y = ((e.clientY - box.top) * 8) / box.height;
    let best = null, nearest = REACH, shortest = Infinity;
    for (const mark of marks) {
      const [a, b, c] = route(mark);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]);
      const out = Math.hypot(x - a[0], y - a[1]) - 0.44; // distance from a ring
      // anywhere inside a ring picks it, unless an arrow is closer
      const distance = length ? Math.min(toSegment(x, y, a, b), toSegment(x, y, b, c)) : out > 0 ? out : Math.min(-out, 0.2);
      if (distance < nearest - 0.01 || (distance <= nearest + 0.01 && length < shortest)) {
        [best, nearest, shortest] = [mark, distance, length];
      }
    }
    return best;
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
    if (e.button === 2 || (tool === "draw" && e.button === 0)) {
      e.preventDefault();
      from = square;
      preview = square + square;
      render();
    } else if (tool === "erase" && e.button === 0) {
      if (marks.delete(markAt(e))) render();
    } else if (e.button === 0) {
      clear();
    }
  });
  addEventListener("pointermove", (e) => {
    if (!from) {
      const next = tool === "erase" ? markAt(e) : null;
      if (next !== picked) {
        picked = next;
        render();
      }
      return;
    }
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
    get tool() { return tool; },
    // Switch drawing or erasing with the main button on, or off if it is already on
    use(name) {
      tool = tool === name ? null : name;
      render();
    },
  };
}
