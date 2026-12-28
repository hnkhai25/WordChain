"""Chạy Vua Tiếng Việt.

python server.py          chỉ máy này truy cập được
python server.py --lan    các máy cùng mạng Wi-Fi/LAN cũng truy cập được
python server.py 8001     dùng cổng khác (mặc định 8000)
"""
import argparse
import json
import socket
import sys
import threading
import unicodedata
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).parent / "web"
EXTRA_WORDS = WEB / "custom-words.txt"
save_lock = threading.Lock()


def save_word(word):
    """Thêm từ vào custom-words.txt. Trả về False nếu từ không hợp lệ."""
    if not isinstance(word, str) or len(word) > 40:
        return False
    parts = unicodedata.normalize("NFC", word).lower().split()
    if len(parts) != 2 or not all(p.isalpha() for p in parts):
        return False
    word = " ".join(parts)
    with save_lock:
        text = EXTRA_WORDS.read_text(encoding="utf-8-sig") if EXTRA_WORDS.exists() else ""
        if word not in (line.strip().lstrip("*") for line in text.splitlines()):
            with EXTRA_WORDS.open("a", encoding="utf-8", newline="\n") as f:
                f.write(("" if not text or text.endswith("\n") else "\n") + word + "\n")
    return True


def lan_ips():
    ips = socket.gethostbyname_ex(socket.gethostname())[2]
    # Bỏ địa chỉ nội bộ, địa chỉ tự cấp khi không có mạng, và địa chỉ ảo của Cloudflare WARP
    return [ip for ip in ips if not ip.startswith(("127.", "169.254.")) and ip != "172.16.0.2"]


class Handler(SimpleHTTPRequestHandler):
    # Khai báo rõ vì registry của Windows có thể trả sai kiểu cho .js
    extensions_map = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
        "": "application/octet-stream",
    }

    def do_POST(self):
        # Chỉ trang game mở trên chính máy này được ghi file; chặn máy khác và trang web lạ
        port = self.server.server_port
        hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}
        if (self.client_address[0] != "127.0.0.1" or self.headers.get("Host") not in hosts
                or self.headers.get("Origin") not in {f"http://{h}" for h in hosts}):
            return self.reply(403)
        if self.path != "/api/words":
            return self.reply(404)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 1000:
                return self.reply(400)
            ok = save_word(json.loads(self.rfile.read(length))["word"])
        except (ValueError, KeyError, TypeError):
            return self.reply(400)
        except OSError:
            return self.reply(500)
        self.reply(204 if ok else 400)

    def reply(self, status):
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # trên Windows, True cho phép hai server trùng cổng


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("port", nargs="?", type=int, default=8000)
    parser.add_argument("--lan", action="store_true")
    args = parser.parse_args()
    handler = partial(Handler, directory=str(WEB))
    try:
        server = Server(("0.0.0.0" if args.lan else "127.0.0.1", args.port), handler)
    except OSError:
        sys.exit(f"Port {args.port} is in use. Try: python server.py {args.port + 1}")
    url = f"http://localhost:{args.port}"
    print(f"Vua Tiếng Việt: {url}  (Ctrl+C để dừng)", flush=True)
    if args.lan:
        for ip in lan_ips():
            print(f"Máy khác cùng mạng: http://{ip}:{args.port}", flush=True)
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
