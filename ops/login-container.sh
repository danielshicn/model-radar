#!/bin/sh
set -eu
case "${1:-}" in huanchangai|yseeai) ;; *) printf '%s\n' 'unknown_site' >&2; exit 1 ;; esac
exec xvfb-run -a -s '-screen 0 1440x900x24 -nolisten tcp' sh -c '
  openbox >/tmp/radar-openbox.log 2>&1 &
  wm=$!
  x11vnc -localhost -rfbport 5900 -forever -shared -nopw -quiet >/tmp/radar-x11vnc.log 2>&1 &
  vnc=$!
  websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 >/tmp/radar-websockify.log 2>&1 &
  web=$!
  trap '\''kill "$vnc" "$web" "$wm" 2>/dev/null || true'\'' EXIT
  node --import tsx src/login.ts "$1"
' sh "$1"
