#!/bin/sh
set -eu

mkdir -p "$WINEPREFIX" "$HOME/Downloads"
Xvfb "$DISPLAY" -screen 0 1280x800x24 -nolisten tcp -noreset &
xvfb_pid=$!
trap 'kill "$xvfb_pid" 2>/dev/null || true' INT TERM

attempt=0
until xdpyinfo -display "$DISPLAY" >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 30 ]; then
    printf 'Xvfb did not become ready on %s\n' "$DISPLAY" >&2
    exit 1
  fi
  sleep 1
done

fluxbox -display "$DISPLAY" >/tmp/fluxbox.log 2>&1 &
x11vnc -display "$DISPLAY" -forever -shared -passwdfile /run/secrets/vnc.pass -rfbport 5900 -listen 0.0.0.0 -quiet &
xterm -display "$DISPLAY" -geometry 110x35+20+20 -title "PipOrbit MT5 setup" -e /bin/bash -l &
wait
