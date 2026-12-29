#!/bin/sh
# Run the game on a Linux server:  sh server.sh start | stop | restart | status
# Change the port: PORT=9000 sh server.sh start
cd "$(dirname "$0")" || exit 1
PORT=${PORT:-8025}
PIDFILE=server.pid

running() {
  [ -f "$PIDFILE" ] && grep -q server.py "/proc/$(cat "$PIDFILE")/cmdline" 2>/dev/null
}

address() {
  echo "http://$(hostname -I 2>/dev/null | awk '{print $1}'):$PORT"
}

start() {
  if running; then echo "Đang chạy rồi (PID $(cat "$PIDFILE"))."; return 0; fi
  nohup python3 -B server.py "$PORT" --lan --shared-words --no-browser --reload >server.log 2>&1 &
  echo $! >"$PIDFILE"
  sleep 1
  if running; then echo "Đã chạy: $(address)"; else cat server.log; rm -f "$PIDFILE"; return 1; fi
}

stop() {
  if running; then
    kill "$(cat "$PIDFILE")"
    while running; do sleep 0.2; done
  fi
  rm -f "$PIDFILE"
  echo "Đã dừng."
}

case "$1" in
  start) start ;;
  stop) stop ;;
  restart) stop && start ;;
  status) if running; then echo "Đang chạy: $(address)"; else echo "Không chạy."; fi ;;
  *) echo "Cách dùng: sh server.sh start|stop|restart|status"; exit 1 ;;
esac
