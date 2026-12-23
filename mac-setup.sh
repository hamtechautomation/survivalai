#!/bin/sh
# mac-setup.sh — one command, on a Mac, that leaves you with the offline
# library AND Bunker Bot (the local AI) ready to use:
#
#   curl -fsSL https://raw.githubusercontent.com/hamtechautomation/survivalai/main/mac-setup.sh | sh
#
#   1. Library: downloads the Standard package (~600 MB) to ~/last-light and
#      verifies it. (Run from inside a guide checkout — a git clone or the
#      unzipped download, this file sitting next to index.html — it uses that
#      folder instead and downloads nothing.)
#   2. Bunker Bot: installs & starts Ollama (as a persistent background
#      service — survives reboots), picks a model sized to THIS machine's real
#      RAM/CPU, pulls it, and proves it actually answers a prompt.
#   3. Serves the library to your network on boot, port 8080, with serve.py,
#      which also passes Bunker Bot's questions on to Ollama, so phones and
#      tablets on your Wi-Fi get the AI too — the macOS equivalent of
#      pi-setup.sh's systemd service — and opens it in your browser. Turns an
#      old Mac mini into a backup server other devices on your network can reach.
#   4. Only with --expansion: downloads the full Project Gutenberg library and
#      full Wikipedia (maxi, with images) into ./zim — the two biggest
#      Expansion Library archives (~300 GB) — using get-knowledge.sh's
#      checkpointed/resumable/verified downloader.
#
#   sh mac-setup.sh              # library + Bunker Bot + serve
#   sh mac-setup.sh --yes        # unattended: no prompts
#   sh mac-setup.sh --ai-only    # Bunker Bot only — skip library and serving
#   sh mac-setup.sh --no-serve   # skip serving (still library + Bunker Bot)
#   sh mac-setup.sh --expansion  # also the ~300 GB Wikipedia/Gutenberg phase
#   DRY_RUN=1 sh mac-setup.sh    # print the plan, change nothing, no network
#
# Old Intel Macs (i5/i7, no GPU) run Ollama fine on CPU — just slower than
# Apple Silicon. This script picks a small, fast model on Intel regardless of
# how much RAM is installed, because on CPU-only hardware extra RAM buys you
# headroom for the ZIM archives, not faster inference. See the RAM/ARCH
# table below if you want to override that with --model.
#
# Safe to re-run: every step here is idempotent (skips what's already done),
# and the ZIM downloads resume from a checkpoint if interrupted — see
# get-knowledge.sh for that machinery.

ZIP_URL="https://bunkerbot.co.uk/downloads/last-light-survival-guide-standard.zip"
# Test hook (tests/test_installers.sh only): needs BB_TEST=1 as well.
[ "${BB_TEST:-}" = "1" ] && [ -n "${BB_ZIP_URL:-}" ] && ZIP_URL="$BB_ZIP_URL"

SERVE_PORT=8080
SERVE_LABEL="uk.co.bunkerbot.guide"

# Step 3 — serve the library to your network (the "backup server" part).
# A function so tests can run it on its own (BB_TEST=1 BB_TEST_SERVE=1).
serve_step() {
SERVED=0
if [ "$NO_SERVE" -eq 1 ]; then
  echo "--no-serve requested — skipping."
  return 0
fi
if [ ! -f "$GUIDE_DIR/index.html" ] || [ ! -f "$GUIDE_DIR/sw.js" ]; then
  echo "No library at $GUIDE_DIR (no index.html) — skipping."
  return 0
fi
SERVE_PLIST="$HOME/Library/LaunchAgents/$SERVE_LABEL.plist"
SERVE_BAK="$HOME/Library/Logs/bunkerbot-guide.plist.bak"
# An existing agent at this path is ours only if it runs Python with http.server
# or serve.py directly (an older install, perhaps pointing at another folder):
# that one is backed up and replaced. Anything else (a wrapper, a launcher, a
# NAS setup) was made by hand, so it is left alone and serving is skipped.
OLD_AGENT=0
if [ -f "$SERVE_PLIST" ]; then
  FIRST_ARG=$(tr -d '\n' < "$SERVE_PLIST" | sed 's/.*<key>ProgramArguments<\/key>//' \
    | grep -o '<string>[^<]*</string>' | head -1 | sed 's/<[^>]*>//g')
  if grep -q "<string>$SERVE_LABEL</string>" "$SERVE_PLIST" 2>/dev/null \
     && printf '%s' "${FIRST_ARG##*/}" | grep -qE '^python[0-9.]*$' \
     && grep -qE '<string>http\.server</string>|<string>[^<]*/serve\.py</string>' "$SERVE_PLIST"; then
    OLD_AGENT=1
  else
    echo "$SERVE_LABEL exists and runs something custom; leaving it alone."
    echo "  Serving skipped. To let this script manage it, remove $SERVE_PLIST and re-run."
    return 0
  fi
fi
if [ "$OLD_AGENT" -eq 1 ]; then
  launchctl unload "$SERVE_PLIST" >/dev/null 2>&1
  i=0
  while [ "$i" -lt 6 ] && lsof -nP -iTCP:"$SERVE_PORT" -sTCP:LISTEN >/dev/null 2>&1; do
    sleep 0.5; i=$((i + 1))
  done
fi
PORT_OWNER=$(lsof -nP -iTCP:"$SERVE_PORT" -sTCP:LISTEN 2>/dev/null | awk 'NR==2{print $1, $2}')
if [ -n "$PORT_OWNER" ]; then
  echo "⚠ Port $SERVE_PORT is already in use by: $PORT_OWNER"
  echo "  Skipping — free the port or edit SERVE_PORT in this script and re-run."
  # leave an existing agent of ours as it was
  [ "$OLD_AGENT" -eq 1 ] && launchctl load -w "$SERVE_PLIST" >/dev/null 2>&1
  return 0
fi
PY3=$(command -v python3)
if [ -z "$PY3" ]; then
  echo "✗ python3 not found — needed to serve the guide. Skipping."
  [ "$OLD_AGENT" -eq 1 ] && launchctl load -w "$SERVE_PLIST" >/dev/null 2>&1
  return 0
fi
# serve.py (guide + Bunker Bot for phones) on every address, IPv4 and IPv6,
# as `python3 -m http.server` did before. An older library without serve.py
# gets the plain server: the guide works on phones, Bunker Bot only on this Mac.
if [ -f "$GUIDE_DIR/serve.py" ]; then
  SERVE_ARGS="<string>$PY3</string><string>$GUIDE_DIR/serve.py</string>
    <string>--root</string><string>$GUIDE_DIR</string>
    <string>--port</string><string>$SERVE_PORT</string><string>--bind</string><string>::</string>"
else
  echo "! $GUIDE_DIR has no serve.py (an older copy): phones get the guide but not Bunker Bot."
  SERVE_ARGS="<string>$PY3</string><string>-m</string><string>http.server</string><string>$SERVE_PORT</string>
    <string>--directory</string><string>$GUIDE_DIR</string>"
fi
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
# The backup lives outside LaunchAgents so launchd never loads it as a second agent.
[ "$OLD_AGENT" -eq 1 ] && cp "$SERVE_PLIST" "$SERVE_BAK"
cat > "$SERVE_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$SERVE_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    $SERVE_ARGS
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/bunkerbot-guide.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/bunkerbot-guide.err.log</string>
</dict>
</plist>
EOF
launchctl unload "$SERVE_PLIST" >/dev/null 2>&1
launchctl load -w "$SERVE_PLIST" 2>&1 | grep -v '^$'
LAN_IP=$(ifconfig 2>/dev/null | awk '/inet /{print $2}' | grep -v '^127\.' | head -1)
SERVED=1
[ "$OLD_AGENT" -eq 1 ] && echo "Replaced the earlier $SERVE_LABEL service (old copy: $SERVE_BAK)."
echo "✓ Serving $GUIDE_DIR on boot ($SERVE_LABEL), restarts if it crashes."
echo "  On this Mac:         http://localhost:$SERVE_PORT"
[ -n "$LAN_IP" ] && echo "  From other devices:   http://$LAN_IP:$SERVE_PORT (guide and Bunker Bot)"
return 0
}

# Everything runs inside main() so that when this is piped from curl the shell
# has read the whole script before anything (brew, ollama...) can touch stdin.
main() {

YES=0
AI_ONLY=0
NO_SERVE=0
EXPANSION=0
MODEL_OVERRIDE=""
while [ $# -gt 0 ]; do
  case "$1" in
    -y|--yes) YES=1 ;;
    --ai-only) AI_ONLY=1 ;;
    --no-serve) NO_SERVE=1 ;;
    --expansion) EXPANSION=1 ;;
    --model) shift; MODEL_OVERRIDE="$1" ;;
    -h|--help)
      echo "Usage: sh mac-setup.sh [--yes] [--ai-only] [--no-serve] [--expansion] [--model NAME]"
      exit 0 ;;
    *) echo "Unknown option: $1"; exit 2 ;;
  esac
  shift
done

# Where is the library? Inside a checkout (this file next to index.html and
# sw.js) it is that folder. Piped from curl, $0 is "sh", not a file, so it is
# always ~/last-light.
SELF_DIR=""
[ -f "$0" ] && SELF_DIR=$(cd "$(dirname "$0")" 2>/dev/null && pwd)
if [ -n "$SELF_DIR" ] && [ -f "$SELF_DIR/index.html" ] && [ -f "$SELF_DIR/sw.js" ]; then
  GUIDE_DIR="$SELF_DIR"
else
  GUIDE_DIR="$HOME/last-light"
fi

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "plan (DRY_RUN=1 — no network, nothing changed):"
  if [ "$AI_ONLY" -eq 1 ]; then
    echo "library: skipped (--ai-only)"
  elif [ -f "$GUIDE_DIR/index.html" ]; then
    echo "library: already present"
  else
    echo "library: download"
  fi
  echo "library folder: $GUIDE_DIR"
  echo "bunker bot: ollama + model sized to this machine"
  [ "$AI_ONLY" -eq 0 ] && [ "$NO_SERVE" -eq 0 ] && echo "serve: http://localhost:8080 (serve.py: guide + Bunker Bot for your network)"
  [ "$EXPANSION" -eq 1 ] && echo "expansion: wikipedia + gutenberg"
  exit 0
fi

# Test hook (tests/test_installers.sh only): just the serve step, with fake launchctl/lsof.
if [ "${BB_TEST:-}" = "1" ] && [ "${BB_TEST_SERVE:-}" = "1" ]; then
  serve_step; exit 0
fi

if [ "$(uname)" != "Darwin" ]; then
  echo "This script is for macOS. For Linux/Raspberry Pi, use pi-setup.sh instead."
  exit 2
fi

echo "══════════════════════════════════════════════════════════"
echo "  Step 0 — What are we working with?"
echo "══════════════════════════════════════════════════════════"
ARCH=$(uname -m)
CHIP=$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo "unknown")
RAM_BYTES=$(sysctl -n hw.memsize 2>/dev/null || echo 0)
RAM_GB=$(( RAM_BYTES / 1024 / 1024 / 1024 ))
FREE_KB=$(df -Pk . 2>/dev/null | awk 'NR==2{print $4}')
FREE_GB=$(( FREE_KB / 1024 / 1024 ))

MACOS_VER=$(sw_vers -productVersion 2>/dev/null || echo "unknown")
MACOS_MAJOR=$(printf '%s' "$MACOS_VER" | cut -d. -f1)

echo "  Chip:        $CHIP ($ARCH)"
echo "  macOS:       $MACOS_VER"
echo "  RAM:         ${RAM_GB} GB"
echo "  Free disk:   ${FREE_GB} GB at $(pwd)"
if [ "$ARCH" != "arm64" ]; then
  echo "  Note: Intel Mac — Ollama runs on CPU only here (no Metal/GPU"
  echo "  acceleration like Apple Silicon gets). It will work, just at a few"
  echo "  tokens/second rather than near-instant. That's normal, not broken."
fi
if [ "$MACOS_MAJOR" != "unknown" ] && [ "$MACOS_MAJOR" -lt 12 ] 2>/dev/null; then
  echo "  Note: macOS $MACOS_VER is old enough that Homebrew may not have a"
  echo "  precompiled Ollama for it — 'brew install' may fall back to building"
  echo "  from source, which is slow but should still work eventually."
fi
echo ""

# ---------------------------------------------------------------------------
# Step 1 — the library (Standard package -> ~/last-light)
# ---------------------------------------------------------------------------
if [ "$AI_ONLY" -eq 0 ]; then
  echo "══════════════════════════════════════════════════════════"
  echo "  Step 1 — The library"
  echo "══════════════════════════════════════════════════════════"
  if [ -f "$GUIDE_DIR/index.html" ]; then
    echo "Library already at $GUIDE_DIR — skipping download."
  else
    for tool in curl unzip; do
      command -v "$tool" >/dev/null 2>&1 || { echo "✗ $tool not found — needed to fetch the library."; exit 2; }
    done
    if [ -e "$GUIDE_DIR" ]; then
      echo "✗ $GUIDE_DIR exists but has no index.html (an earlier install was interrupted?)."
      echo "  Remove it (rm -rf \"$GUIDE_DIR\") and re-run this script."
      exit 1
    fi
    echo "Downloading the library (~600 MB — go make a brew)…"
    LIB_TMP=$(mktemp -d "${TMPDIR:-/tmp}/bunkerbot.XXXXXX") || { echo "✗ could not make a temp folder."; exit 1; }
    # Unpack beside the final folder so the last step is one same-volume rename.
    STAGE="$GUIDE_DIR.unpack.$$"
    if ! curl -fL --progress-bar -o "$LIB_TMP/library.zip" "$ZIP_URL"; then
      rm -rf "$LIB_TMP"; echo "✗ download failed — check your connection and re-run."; exit 1
    fi
    if ! mkdir -p "$STAGE" || ! unzip -q "$LIB_TMP/library.zip" -d "$STAGE" || [ ! -d "$STAGE/last-light-survival-guide" ]; then
      rm -rf "$LIB_TMP" "$STAGE"; echo "✗ the download did not unpack — re-run to try again."; exit 1
    fi
    rm -rf "$LIB_TMP"
    echo "Verifying the copy…"
    if ! sh "$STAGE/last-light-survival-guide/verify.sh"; then
      rm -rf "$STAGE"; echo "✗ verification failed — nothing was installed. Re-run to download again."; exit 1
    fi
    if ! mv "$STAGE/last-light-survival-guide" "$GUIDE_DIR"; then
      rm -rf "$STAGE"; echo "✗ could not install into $GUIDE_DIR."; exit 1
    fi
    rm -rf "$STAGE"
    echo "✓ Library installed at $GUIDE_DIR."
  fi
  echo ""
  [ "${BB_TEST:-}" = "1" ] && { echo "BB_TEST: library step done."; exit 0; }
fi

# ---------------------------------------------------------------------------
# Step 2 — Ollama: install, start as a persistent service, pick+pull+test model
# ---------------------------------------------------------------------------
echo "══════════════════════════════════════════════════════════"
echo "  Step 2 — Bunker Bot (Ollama + a model)"
echo "══════════════════════════════════════════════════════════"

if ! command -v ollama >/dev/null 2>&1; then
  if ! command -v brew >/dev/null 2>&1; then
    echo "✗ Neither Ollama nor Homebrew is installed."
    echo "  Install Homebrew first (one line, from https://brew.sh):"
    echo "    /bin/bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\""
    echo "  Then re-run this script."
    exit 2
  fi
  echo "Installing Ollama via Homebrew…"
  brew install ollama || { echo "✗ brew install ollama failed — see output above."; exit 1; }
else
  echo "Ollama already installed ($(ollama --version 2>/dev/null | head -1))."
fi

OLLAMA_BIN=$(command -v ollama)

# If Ollama was installed via `brew install ollama`, Homebrew registers its own
# launchd service (homebrew.mxcl.ollama) with RunAtLoad+KeepAlive and no CORS
# env var. Our own service below binds the same port (11434) — left running,
# Homebrew's copy wins the race on every boot/crash-restart and silently
# re-blocks the browser (Bunker Bot looks "broken" with no error explaining
# why). Stop and disable it first so only our CORS-enabled copy owns the port.
if command -v brew >/dev/null 2>&1 && brew services list 2>/dev/null | grep -q "^ollama "; then
  echo "Stopping Homebrew's own Ollama service (replacing with a CORS-enabled one)…"
  brew services stop ollama >/dev/null 2>&1
fi

# Persistent background service (survives reboots), CORS open so the browser
# guide can reach it — the LaunchAgent equivalent of pi-setup.sh's systemd unit.
PLIST="$HOME/Library/LaunchAgents/uk.co.bunkerbot.ollama.plist"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>uk.co.bunkerbot.ollama</string>
  <key>ProgramArguments</key>
  <array><string>$OLLAMA_BIN</string><string>serve</string></array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>OLLAMA_ORIGINS</key><string>*</string>
    <!-- Server default for clients that don't ask (the guide asks for 8192):
         4096 truncates system prompt + reference passages + history. -->
    <key>OLLAMA_CONTEXT_LENGTH</key><string>8192</string>
    <!-- Flash attention + 8-bit KV cache: ~half the context memory, same answers. -->
    <key>OLLAMA_FLASH_ATTENTION</key><string>1</string>
    <key>OLLAMA_KV_CACHE_TYPE</key><string>q8_0</string>
    <!-- Keep the chat model warm (cold loads take 15-20s) and allow the
         embedding model to stay loaded alongside it for hybrid search. -->
    <key>OLLAMA_KEEP_ALIVE</key><string>30m</string>
    <key>OLLAMA_MAX_LOADED_MODELS</key><string>2</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/bunkerbot-ollama.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/bunkerbot-ollama.err.log</string>
</dict>
</plist>
EOF
launchctl unload "$PLIST" >/dev/null 2>&1
launchctl load -w "$PLIST" 2>&1 | grep -v '^$'
echo "Ollama registered as a login service (uk.co.bunkerbot.ollama) — starts on boot, restarts if it crashes."

echo "Waiting for Ollama to answer on :11434 …"
i=0
while [ "$i" -lt 30 ]; do
  if curl -fsS --max-time 2 http://localhost:11434/api/tags >/dev/null 2>&1; then break; fi
  i=$((i + 1)); sleep 1
done
if [ "$i" -ge 30 ]; then
  echo "✗ Ollama didn't come up after 30s. Check $HOME/Library/Logs/bunkerbot-ollama.err.log"
  exit 1
fi
echo "✓ Ollama is running."

# Ensure OLLAMA_ORIGINS is also set for interactive shells (documented in
# README's macOS section) — harmless if already present.
for RC in "$HOME/.zshrc" "$HOME/.bash_profile"; do
  [ -f "$RC" ] || continue
  grep -q "OLLAMA_ORIGINS" "$RC" 2>/dev/null || echo "export OLLAMA_ORIGINS='*'" >> "$RC"
done

# Pick a model sized to this machine, unless the user forced one. Old/low-RAM
# Macs (2012-era minis, 4GB MacBook Airs) still get *something* — down to a
# 270MB model — rather than the script just failing on constrained hardware.
if [ -n "$MODEL_OVERRIDE" ]; then
  MODEL="$MODEL_OVERRIDE"
elif [ "$ARCH" = "arm64" ]; then
  # Apple Silicon gets Metal acceleration — can comfortably run bigger models.
  # 16 GB+ tiers picked by docs/bunker-bot-eval (Nov 2026, Mac mini M4 Pro):
  # macOS lets the GPU wire only ~2/3 of RAM, so a model must fit in that or it
  # spills onto the CPU — gemma4:26b scored best but took ~105 s/answer on 24 GB.
  if   [ "$RAM_GB" -ge 32 ]; then MODEL="gemma4:26b"        # 18 GB — best answers in testing
  elif [ "$RAM_GB" -ge 24 ]; then MODEL="qwen3-coder:30b"   # 18 GB MoE — 21-23/23 facts, ~17 s/answer on 24 GB
  elif [ "$RAM_GB" -ge 16 ]; then MODEL="gemma4:12b"        # 8 GB — fits the GPU budget on 16 GB
  elif [ "$RAM_GB" -ge 8 ];  then MODEL="llama3.1:8b"       # 4.9 GB; phi3:mini ran on or looped in the Dec 2026 chat tests
  elif [ "$RAM_GB" -ge 4 ];  then MODEL="qwen2.5:0.5b"
  else MODEL="smollm2:135m"; fi
else
  # Intel/CPU-only — stay small so replies remain usable regardless of RAM.
  if   [ "$RAM_GB" -ge 8 ]; then MODEL="llama3.1:8b"
  elif [ "$RAM_GB" -ge 4 ]; then MODEL="llama3.2:1b"
  elif [ "$RAM_GB" -ge 2 ]; then MODEL="qwen2.5:0.5b"
  else MODEL="smollm2:135m"; fi
fi
if [ "$RAM_GB" -le 2 ]; then
  echo "Note: ${RAM_GB}GB RAM is tight for any local model alongside macOS —"
  echo "picking the smallest option ($MODEL). If it feels too slow, Bunker Bot"
  echo "still works with no model running (search-only mode, still cites the"
  echo "books) via bunkerbot.py or the browser panel showing 'Offline'."
fi

if ollama list 2>/dev/null | awk '{print $1}' | grep -qx "$MODEL"; then
  echo "Model $MODEL already pulled — skipping."
else
  echo "Pulling $MODEL (sized to ${RAM_GB}GB RAM on $ARCH) …"
  ollama pull "$MODEL" || { echo "✗ ollama pull $MODEL failed."; exit 1; }
fi

# Small (274 MB) embedding model for Bunker Bot's hybrid search; without it the
# guide quietly falls back to keyword-only retrieval.
if ! ollama list 2>/dev/null | awk '{print $1}' | grep -q '^nomic-embed-text'; then
  echo "Pulling nomic-embed-text (semantic search, 274 MB) …"
  ollama pull nomic-embed-text || echo "⚠ nomic-embed-text pull failed — search falls back to keywords only."
fi

echo "Testing that $MODEL actually answers …"
RESP_JSON=$(curl -fsS --max-time 120 http://localhost:11434/api/generate \
  -d "{\"model\":\"$MODEL\",\"prompt\":\"Reply with exactly one word: OK\",\"stream\":false}" 2>/dev/null)
if command -v python3 >/dev/null 2>&1; then
  RESP_TEXT=$(printf '%s' "$RESP_JSON" | python3 -c "import json,sys
try: print(json.load(sys.stdin).get('response','').strip())
except Exception: print('')" 2>/dev/null)
else
  RESP_TEXT=$(printf '%s' "$RESP_JSON" | grep -o '"response":"[^"]*"' | head -1)
fi
if [ -n "$RESP_TEXT" ]; then
  echo "✓ $MODEL is working. Sample reply: $RESP_TEXT"
else
  echo "✗ $MODEL didn't return a usable reply. Raw response:"
  echo "  $RESP_JSON" | head -c 300
  echo ""
  echo "  Ollama is running, but something's off with this model — try"
  echo "  'ollama run $MODEL' directly to see the error."
  exit 1
fi
echo ""

if [ "$AI_ONLY" -eq 1 ]; then
  echo "✓ --ai-only requested — stopping here. AI setup complete."
  exit 0
fi

# ---------------------------------------------------------------------------
# Step 3 — serve the library to your network (the "backup server" part)
# ---------------------------------------------------------------------------
echo "══════════════════════════════════════════════════════════"
echo "  Step 3 — Serve the library to your network"
echo "══════════════════════════════════════════════════════════"
serve_step
echo ""

# ---------------------------------------------------------------------------
# Step 4 (--expansion only) — the two big Expansion Library archives
# ---------------------------------------------------------------------------
result=0
if [ "$EXPANSION" -eq 1 ]; then
if [ ! -f "$GUIDE_DIR/get-knowledge.sh" ] || [ ! -f "$GUIDE_DIR/get-library.sh" ]; then
  echo "✗ --expansion needs get-knowledge.sh and get-library.sh in $GUIDE_DIR — not found."
  exit 1
fi
cd "$GUIDE_DIR" || exit 2
FREE_KB=$(df -Pk . 2>/dev/null | awk 'NR==2{print $4}')
FREE_GB=$(( FREE_KB / 1024 / 1024 ))
echo "══════════════════════════════════════════════════════════"
echo "  Step 4 — Project Gutenberg (full) + Wikipedia (maxi)"
echo "══════════════════════════════════════════════════════════"
echo "Checking current sizes on download.kiwix.org (live — no download yet) …"
LIST_OUT=$(sh get-knowledge.sh list 2>/dev/null)
echo "  gutenberg        $(printf '%s\n' "$LIST_OUT" | awk '$1=="gutenberg"{print $2, $3}')"
echo "  wikipedia-maxi   $(printf '%s\n' "$LIST_OUT" | awk '$1=="wikipedia-maxi"{print $2, $3}')"
echo "  Free disk here:  ${FREE_GB} GB"
echo ""
echo "This is commonly 250-350 GB combined and can take hours to days on a"
echo "home connection — it WILL resume automatically if interrupted."

if [ "$YES" -ne 1 ]; then
  printf "Continue with the download? [y/N] "
  ans=""
  { read -r ans </dev/tty; } 2>/dev/null || echo "(no terminal to ask — skipping; use --yes to run unattended)"
  case "$ans" in y|Y|yes|YES) ;; *) echo "Skipped. Run 'sh get-library.sh gutenberg wikipedia-maxi' in $GUIDE_DIR whenever you're ready."; EXPANSION=0 ;; esac
fi

if [ "$EXPANSION" -eq 1 ]; then
  sh get-library.sh gutenberg wikipedia-maxi
  result=$?
fi
fi

echo ""
echo "══════════════════════════════════════════════════════════"
echo "  Done"
echo "══════════════════════════════════════════════════════════"
echo "AI:  $MODEL, running as a login service, reachable at http://localhost:11434"
[ -n "$LAN_IP" ] && echo "Guide: serving at http://localhost:$SERVE_PORT and http://$LAN_IP:$SERVE_PORT"
[ "$EXPANSION" -eq 1 ] && echo "Zim: see $GUIDE_DIR/zim — 'sh get-knowledge.sh --recheck' re-verifies anytime"
echo "Want Wikipedia and Gutenberg too (~300 GB)? Re-run with --expansion."
if [ "$SERVED" -eq 1 ]; then
  # launchd starts the server a moment after load: wait up to ~5 s so the browser doesn't open on a refused connection.
  i=0
  while [ "$i" -lt 10 ] && ! curl -fs -o /dev/null --max-time 1 "http://localhost:$SERVE_PORT/"; do
    sleep 0.5; i=$((i + 1))
  done
  echo "Opening http://localhost:$SERVE_PORT — try Bunker Bot there."
  open "http://localhost:$SERVE_PORT" >/dev/null 2>&1
elif [ -f "$GUIDE_DIR/index.html" ]; then
  echo "Open $GUIDE_DIR/index.html in a browser and try Bunker Bot."
fi
exit $result
}

main "$@"
