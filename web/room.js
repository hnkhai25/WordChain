// Connection to a room on the server (rooms.py): sends actions and receives events in order.

const POLL_MS = 1000;
// Kept per tab, so a reload stays in the room. One key per game, the two pages may share a tab.
const storageKey = (game) => (game === "words" ? "room" : `room-${game}`);

async function post(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(new Error(`${path}: ${res.status}`), { status: res.status });
  return res.json();
}

export class Room {
  constructor({ code, token, id, links }, game = "words") {
    Object.assign(this, { code, token, id, links, game });
    this.members = new Map(); // id -> name, in join order
    this.colors = new Map(); // id -> color index
    this.seen = 0; // number of events handled
    this.pollMs = POLL_MS;
    this.offset = 0; // the server's clock minus this page's
  }

  // An empty room code creates a new room.
  static async enter(code, name, game = "words") {
    const info = await post(code ? `api/rooms/${encodeURIComponent(code)}/join` : "api/rooms", { name, game });
    sessionStorage.setItem(storageKey(game), JSON.stringify(info));
    return new Room(info, game);
  }

  static resume(game = "words") {
    const info = sessionStorage.getItem(storageKey(game));
    return info ? new Room(JSON.parse(info), game) : null;
  }

  // The server's time in seconds, never ahead of it
  now() { return performance.now() / 1000 + this.offset; }

  // Whoever has been in the room longest is the host.
  get hostId() { return this.members.keys().next().value; }

  listen(handlers) {
    this.handlers = handlers;
    this.sync();
  }

  // Called as the page closes: sendBeacon still delivers after the page is gone
  away() {
    const body = JSON.stringify({ type: "away", token: this.token });
    navigator.sendBeacon(`api/rooms/${this.code}/act`, new Blob([body], { type: "application/json" }));
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    sessionStorage.removeItem(storageKey(this.game));
  }

  async send(action) {
    await post(`api/rooms/${this.code}/act`, { ...action, token: this.token });
    if (!this.closed) this.sync();
  }

  // Only one poll at a time, so events are always handled in order.
  async sync() {
    if (this.syncing) { this.again = true; return; }
    this.syncing = true;
    clearTimeout(this.timer);
    this.again = false;
    try {
      const res = await fetch(`api/rooms/${this.code}?since=${this.seen}`, {
        headers: { "X-Token": this.token }, signal: AbortSignal.timeout(8000),
      });
      if (this.closed) return;
      if ([403, 404, 410].includes(res.status)) return this.handlers.onClosed(res.status);
      if (!res.ok) throw new Error(res.status);
      const { events, now } = await res.json();
      if (now != null) this.offset = now - performance.now() / 1000;
      for (const event of events) {
        if (this.closed) return;
        await this.handlers.onEvent(event, this.live);
        this.seen++;
      }
      this.live = true; // the first round only replays what already happened
      this.handlers.onOffline(false);
    } catch (err) {
      if (this.closed) return;
      console.warn(err);
      this.handlers.onOffline(true);
    } finally {
      this.syncing = false;
      if (!this.closed) this.timer = setTimeout(() => this.sync(), this.again ? 0 : this.pollMs);
    }
  }
}
