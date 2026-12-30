#!/bin/sh
# pi-setup.sh — turn a Raspberry Pi into a self-contained survival AI server.
#
#   curl -fsSL https://raw.githubusercontent.com/hamtechautomation/survivalai/main/pi-setup.sh | sh
#
# What it does (Raspberry Pi OS / any Debian-ish Linux, 64-bit or 32-bit):
#   1. Downloads the full guide (~600 MB) to ~/last-light
#   2. Installs Ollama and pulls a model sized to your RAM (down to 512MB)
#   3. Sets OLLAMA_ORIGINS so the browser app can talk to it
#   4. Installs a systemd service that serves the guide on boot, port 8080,
#      with serve.py, which also passes Bunker Bot's questions on to Ollama,
#      so phones and tablets on your network get the AI too
#
# After it finishes: open  http://<pi-address>:8080  from any device on your
# network. Everything — guide, books, maps, AI — then runs with zero internet.
#
# Old/tiny hardware (Pi Zero/1/2, 32-bit installs, <512MB RAM): Ollama needs a
# 64-bit CPU and doesn't ship 32-bit builds, and a model needs real RAM to sit
# in. On hardware that can't clear that bar, this script still downloads and
# serves the guide (steps 1+4 need nothing but Python) and skips step 2 with
# an explanation — you get the full library and Bunker Bot's search-only
# fallback (bunkerbot.py cites the books with no model running) instead of a
# confusing failure.
#
# Re-running is safe: each step skips what's already done.

set -e

GUIDE_DIR="$HOME/last-light"
ZIP_URL="https://bunkerbot.co.uk/downloads/last-light-survival-guide-standard.zip"
PORT=8080

echo "── Bunker Bot — Raspberry Pi setup ──────────────────────"

# 0. sanity
command -v python3 >/dev/null 2>&1 || { echo "python3 not found — install it first (sudo apt install python3)"; exit 2; }
command -v curl >/dev/null 2>&1 || { echo "curl not found — install it first (sudo apt install curl)"; exit 2; }
command -v unzip >/dev/null 2>&1 || { echo "unzip not found — install it first (sudo apt install unzip)"; exit 2; }

# 1. the guide
if [ -f "$GUIDE_DIR/index.html" ]; then
  echo "1/4  Guide already at $GUIDE_DIR — skipping download."
else
  if [ -e "$GUIDE_DIR" ]; then
    echo "✗ $GUIDE_DIR exists but has no index.html (an earlier install was interrupted?)."
    echo "  Remove it (rm -rf \"$GUIDE_DIR\") and re-run."
    exit 1
  fi
  echo "1/4  Downloading the guide (~600 MB — go make a brew)…"
  TMPZIP=$(mktemp /tmp/lastlight.XXXXXX)
  curl -fL --progress-bar -o "$TMPZIP" "$ZIP_URL"
  # Unpack beside the final folder, verify there, then one rename into place:
  # a failed run never leaves a copy that later runs would accept.
  STAGE="$GUIDE_DIR.unpack.$$"
  mkdir -p "$STAGE"
  unzip -q "$TMPZIP" -d "$STAGE" || { rm -rf "$STAGE" "$TMPZIP"; echo "✗ unpack failed — re-run"; exit 1; }
  rm -f "$TMPZIP"
  echo "     Verifying the copy…"
  sh "$STAGE/last-light-survival-guide/verify.sh" || { rm -rf "$STAGE"; echo "✗ verification failed — nothing installed, re-run to re-download"; exit 1; }
  mv "$STAGE/last-light-survival-guide" "$GUIDE_DIR"
  rm -rf "$STAGE"
fi

# 2. Ollama — needs a 64-bit CPU; Ollama has no 32-bit builds
ARCH=$(uname -m)
AI_SKIPPED=""
case "$ARCH" in
  x86_64|aarch64|arm64) AI_OK=1 ;;
  *) AI_OK=0 ;;
esac

if [ "$AI_OK" -eq 0 ]; then
  echo "2/4  This is a 32-bit system ($ARCH) — Ollama only ships 64-bit builds, so"
  echo "     skipping local AI. The guide + Bunker Bot's search-only mode (cites"
  echo "     the books with no model running) still work great here."
  AI_SKIPPED=1
elif command -v ollama >/dev/null 2>&1; then
  echo "2/4  Ollama already installed — skipping."
else
  echo "2/4  Installing Ollama…"
  curl -fsSL https://ollama.com/install.sh | sh
fi

# 3. model sized to RAM — down to 512MB (tiny Pis/old boards still get *something*)
if [ "$AI_OK" -eq 1 ]; then
  MEM_KB=$(awk '/MemTotal/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)
  # 8 GB and up: 3B made 19 false citations over two eval runs (Dec 2026), 1B made 101; not yet timed on a real Pi.
  if   [ "$MEM_KB" -ge 7000000 ]; then MODEL="llama3.2:3b"
  elif [ "$MEM_KB" -ge 3500000 ]; then MODEL="llama3.2:1b"
  elif [ "$MEM_KB" -ge 1200000 ]; then MODEL="qwen2.5:0.5b"
  elif [ "$MEM_KB" -ge 450000 ];  then MODEL="smollm2:135m"
  else
    echo "3/4  Only $(( MEM_KB / 1024 )) MB RAM — too little for any local model to"
    echo "     run reliably alongside the OS. Skipping AI; the guide + Bunker Bot's"
    echo "     search-only mode still work great here."
    AI_SKIPPED=1
  fi
  if [ -z "$AI_SKIPPED" ]; then
    if ollama list 2>/dev/null | grep -q "$MODEL"; then
      echo "3/4  Model $MODEL already pulled — skipping."
    else
      echo "3/4  Pulling $MODEL (sized to your $(( MEM_KB / 1024 / 1024 + 1 )) GB RAM)…"
      ollama pull "$MODEL"
    fi
  fi
fi

# 4. services: CORS for the browser app + serve the guide on boot
echo "4/4  Configuring services (needs sudo)…"
if [ -z "$AI_SKIPPED" ]; then
  sudo mkdir -p /etc/systemd/system/ollama.service.d
  printf '[Service]\nEnvironment="OLLAMA_ORIGINS=*"\n' | sudo tee /etc/systemd/system/ollama.service.d/override.conf >/dev/null
fi
# serve.py on every address, IPv4 and IPv6, as `python3 -m http.server` did
# before. An older library without serve.py gets the plain server (guide only).
if [ -f "$GUIDE_DIR/serve.py" ]; then
  SERVE_CMD="/usr/bin/python3 $GUIDE_DIR/serve.py --root $GUIDE_DIR --port $PORT --bind ::"
else
  echo "     $GUIDE_DIR has no serve.py (an older copy): phones get the guide but not Bunker Bot."
  SERVE_CMD="/usr/bin/python3 -m http.server $PORT --directory $GUIDE_DIR"
fi
sudo tee /etc/systemd/system/lastlight.service >/dev/null <<EOF
[Unit]
Description=Bunker Bot (offline web server)
After=network.target

[Service]
ExecStart=$SERVE_CMD
Restart=always
User=$USER

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable lastlight.service
sudo systemctl restart lastlight.service   # a re-run picks up the new ExecStart
[ -z "$AI_SKIPPED" ] && sudo systemctl restart ollama 2>/dev/null || true

IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo ""
echo "✓ Done. Bunker Bot and the library are serving on boot."
echo "  On this Pi:            http://localhost:$PORT"
[ -n "$IP" ] && echo "  From other devices:    http://$IP:$PORT (guide and Bunker Bot)"
if [ -n "$AI_SKIPPED" ]; then
  echo "  Bunker Bot:            search-only mode (no local model — see note above)"
else
  echo "  Bunker Bot model:      $MODEL (local, offline)"
fi
echo "  Terminal client:       python3 $GUIDE_DIR/bunkerbot.py"
