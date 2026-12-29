// Kết nối tới phòng chơi trên server (rooms.py): gửi hành động và nhận sự kiện theo thứ tự.

const POLL_MS = 1000;
const STORAGE_KEY = "room"; // theo từng tab, để tải lại trang vẫn ở trong phòng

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
  constructor({ code, token, id, links }) {
    Object.assign(this, { code, token, id, links });
    this.members = new Map(); // id -> tên, theo thứ tự vào phòng
    this.colors = new Map(); // id -> số thứ tự màu
    this.seen = 0; // số sự kiện đã xử lý
  }

  // Để trống mã phòng thì tạo phòng mới.
  static async enter(code, name) {
    const info = await post(code ? `api/rooms/${encodeURIComponent(code)}/join` : "api/rooms", { name });
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(info));
    return new Room(info);
  }

  static resume() {
    const info = sessionStorage.getItem(STORAGE_KEY);
    return info ? new Room(JSON.parse(info)) : null;
  }

  // Người ở trong phòng lâu nhất là chủ phòng.
  get hostId() { return this.members.keys().next().value; }

  listen(handlers) {
    this.handlers = handlers;
    this.sync();
  }

  // Gọi lúc trang sắp đóng: sendBeacon vẫn gửi được khi trang đã tắt
  away() {
    const body = JSON.stringify({ type: "away", token: this.token });
    navigator.sendBeacon(`api/rooms/${this.code}/act`, new Blob([body], { type: "application/json" }));
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    sessionStorage.removeItem(STORAGE_KEY);
  }

  async send(action) {
    await post(`api/rooms/${this.code}/act`, { ...action, token: this.token });
    if (!this.closed) this.sync();
  }

  // Mỗi lúc chỉ chạy một lượt để sự kiện luôn được xử lý đúng thứ tự.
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
      const { events } = await res.json();
      for (const event of events) {
        if (this.closed) return;
        await this.handlers.onEvent(event, this.live);
        this.seen++;
      }
      this.live = true; // lượt đầu chỉ là xem lại chuyện đã xảy ra
      this.handlers.onOffline(false);
    } catch (err) {
      if (this.closed) return;
      console.warn(err);
      this.handlers.onOffline(true);
    } finally {
      this.syncing = false;
      if (!this.closed) this.timer = setTimeout(() => this.sync(), this.again ? 0 : POLL_MS);
    }
  }
}
