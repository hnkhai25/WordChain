"""Chạy Vua Tiếng Việt.

python server.py          chỉ máy này truy cập được
python server.py --lan    các máy cùng mạng Wi-Fi/LAN cũng truy cập được
python server.py 8001     dùng cổng khác (mặc định 8000)
python server.py --lan --no-browser   chạy trên server, không mở trình duyệt
--shared-words            cho mọi máy lưu từ mới vào từ điển chung
--reload                  tự nạp lại khi server.py hay rooms.py thay đổi (chỉ dùng trên Linux)
"""
import argparse
import json
import os
import socket
import sys
import threading
import time
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from rooms import RoomError, Rooms, clean_word

ROOT = Path(__file__).parent
WEB = ROOT / "web"
SOURCES = [ROOT / "server.py", ROOT / "rooms.py"]
ROOMS_STATE = ROOT / "rooms.state.json"  # chỉ tồn tại trong lúc nạp lại
EXTRA_WORDS = WEB / "custom-words.txt"
save_lock = threading.Lock()
rooms = Rooms()
MAX_EXTRA_SIZE = 200_000  # chặn việc ghi đầy file khi mở cho cả mạng


def save_word(word):
    """Thêm từ vào custom-words.txt. Trả về False nếu từ không hợp lệ."""
    word = clean_word(word)
    if not word:
        return False
    with save_lock:
        text = EXTRA_WORDS.read_text(encoding="utf-8-sig") if EXTRA_WORDS.exists() else ""
        if word not in (line.strip().lstrip("*") for line in text.splitlines()):
            if len(text) > MAX_EXTRA_SIZE:
                return False
            with EXTRA_WORDS.open("a", encoding="utf-8", newline="\n") as f:
                f.write(("" if not text or text.endswith("\n") else "\n") + word + "\n")
    return True


def lan_ips():
    try:
        ips = socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:  # một số server không phân giải được tên của chính nó
        return []
    # Bỏ địa chỉ nội bộ, địa chỉ tự cấp khi không có mạng, và địa chỉ ảo của Cloudflare WARP
    return [ip for ip in ips if not ip.startswith(("127.", "169.254.")) and ip != "172.16.0.2"]


def source_times():
    return [path.stat().st_mtime_ns for path in SOURCES]


def watch_sources():
    """Chạy lại server khi code Python đổi, giữ nguyên các phòng."""
    loaded = previous = current = source_times()
    while True:
        time.sleep(1)
        try:
            current = source_times()
            settled, previous = current == previous, current  # chờ chép xong
            if current == loaded or not settled:
                continue
            for path in SOURCES:
                compile(path.read_bytes(), str(path), "exec")  # code lỗi cú pháp thì giữ bản đang chạy
            with save_lock, rooms.lock:
                ROOMS_STATE.write_text(rooms.dump(), encoding="utf-8")
                print("Code đã đổi, đang nạp lại...", flush=True)
                os.execv(sys.executable, [sys.executable, "-B", *sys.argv])
        except (OSError, SyntaxError, ValueError) as err:
            print(f"Chưa nạp lại được: {err}", flush=True)
            loaded = current  # đợi lần sửa tiếp theo


def restore_rooms():
    if not ROOMS_STATE.exists():
        return
    try:
        rooms.restore(ROOMS_STATE.read_text(encoding="utf-8"))
    except (ValueError, KeyError, TypeError, AttributeError) as err:
        print(f"Không khôi phục được các phòng: {err}", flush=True)
    ROOMS_STATE.unlink()


class Handler(SimpleHTTPRequestHandler):
    # Khai báo rõ vì registry của Windows có thể trả sai kiểu cho .js
    extensions_map = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
        "": "application/octet-stream",
    }

    timeout = 15

    def do_GET(self):
        url = urlsplit(self.path)
        if not url.path.startswith("/api/"):
            return super().do_GET()
        self.handle_api(lambda: self.get_events(url))

    def get_events(self, url):
        if url.path == "/api/rooms":
            return {"rooms": rooms.listing()}
        code = url.path[len("/api/rooms/"):]
        since = int(parse_qs(url.query).get("since", ["0"])[0])
        return {"events": rooms.events(code, self.headers.get("X-Token"), since)}

    def do_POST(self):
        self.handle_api(self.post)

    def post(self):
        # Chặn trang web lạ gửi yêu cầu thay người chơi
        host = self.headers.get("Host")
        if not host or urlsplit(self.headers.get("Origin", "")).netloc != host:
            raise RoomError(403)
        length = int(self.headers.get("Content-Length", 0))
        if not 0 < length <= 1000:
            raise RoomError(400)
        data = json.loads(self.rfile.read(length))
        if not isinstance(data, dict):
            raise RoomError(400)

        parts = self.path.strip("/").split("/")
        if parts == ["api", "words"]:
            # Mặc định chỉ trang game mở trên chính máy này được ghi file
            port = self.server.server_port
            local = (self.client_address[0] == "127.0.0.1"
                     and self.headers.get("Host") in {f"localhost:{port}", f"127.0.0.1:{port}"})
            if not (local or self.server.shared_words):
                raise RoomError(403)
            if not save_word(data.get("word")):
                raise RoomError(400)
            return {}
        if parts == ["api", "rooms"]:
            return dict(rooms.create(data.get("name")), links=self.server.links)
        if len(parts) == 4 and parts[:2] == ["api", "rooms"]:
            if parts[3] == "join":
                return dict(rooms.join(parts[2], data.get("name")), links=self.server.links)
            if parts[3] == "act":
                rooms.act(parts[2], data.get("token"), data)
                return {}
        raise RoomError(404)

    def handle_api(self, action):
        try:
            status, body = 200, action()
        except RoomError as err:
            status, body = err.status, {}
        except (ValueError, TypeError):
            status, body = 400, {}
        except OSError:
            status, body = 500, {}
        payload = json.dumps(body).encode()
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    # Trên Windows, True cho phép hai server trùng cổng. Trên Linux, cần True để khởi động lại được ngay.
    allow_reuse_address = os.name != "nt"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("port", nargs="?", type=int, default=8000)
    parser.add_argument("--lan", action="store_true")
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--shared-words", action="store_true")
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()
    handler = partial(Handler, directory=str(WEB))
    try:
        server = Server(("0.0.0.0" if args.lan else "127.0.0.1", args.port), handler)
    except OSError:
        sys.exit(f"Port {args.port} is in use. Try: python server.py {args.port + 1}")
    url = f"http://localhost:{args.port}"
    print(f"Vua Tiếng Việt: {url}  (Ctrl+C để dừng)", flush=True)
    server.shared_words = args.shared_words
    restore_rooms()
    if args.reload:
        threading.Thread(target=watch_sources, daemon=True).start()
    server.links = [f"http://{ip}:{args.port}" for ip in lan_ips()] if args.lan else []
    for link in server.links:
        print(f"Máy khác cùng mạng: {link}", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
