// Small pieces shared by the word game and the chess game.
import { isMuted, setMuted, unlock } from "./sound.js";

export const $ = (id) => document.getElementById(id);

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// The light/dark and sound buttons in the corner
export function initTools() {
  const renderMute = () => $("mute").setAttribute("aria-pressed", isMuted());
  $("mute").onclick = () => { setMuted(!isMuted()); renderMute(); };
  renderMute();
  for (const type of ["pointerdown", "click", "keydown"]) document.addEventListener(type, unlock, true);

  const renderTheme = () => $("theme").setAttribute("aria-pressed", document.documentElement.dataset.theme === "dark");
  $("theme").onclick = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    renderTheme();
  };
  renderTheme();

  // This page may have been loaded ahead of time, before the theme or sound was changed on the other one
  document.addEventListener("prerenderingchange", () => {
    document.documentElement.dataset.theme = localStorage.getItem("theme") || "dark";
    renderTheme();
    renderMute();
  }, { once: true });
}

// The open rooms of one game, refreshed every 3 seconds while visible() says so.
export function roomList({ game, visible, onPick }) {
  let timer, shown;

  function render(rooms) {
    const data = JSON.stringify(rooms);
    if (data === shown) return; // do not redraw, so a button being clicked is not replaced
    shown = data;
    const items = rooms.map((r) => {
      const info = el("div", `Phòng của ${r.host}`);
      info.append(el("small", `${r.code} · ${r.players}/${r.max || 8} người · ${r.playing ? "đang chơi" : "đang chờ"}`));
      const button = el("button", r.full ? "Đầy" : r.playing ? "Vào xem" : "Vào");
      button.type = "button";
      button.disabled = r.full;
      button.onclick = () => { button.disabled = true; onPick(r.code); };
      const li = el("li");
      li.append(info, button);
      return li;
    });
    $("room-list").replaceChildren(...(items.length ? items : [el("li", "Chưa có phòng nào. Hãy tạo phòng mới.")]));
  }

  async function refresh() {
    clearTimeout(timer);
    if (!visible()) return;
    try {
      const res = await fetch("api/rooms", { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(res.status);
      render((await res.json()).rooms.filter((r) => (r.game || "words") === game));
    } catch {
      shown = null;
      $("room-list").replaceChildren(el("li", "Không tải được danh sách phòng."));
    }
    clearTimeout(timer);
    timer = setTimeout(refresh, 3000);
  }

  // Rebuild the list even if nothing changed, so a clicked button works again
  return { refresh, redraw() { shown = null; return refresh(); } };
}
