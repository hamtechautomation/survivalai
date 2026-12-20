#!/bin/sh
# Offline checks for the one-line installers. No network, nothing installed.
# Run from anywhere:  sh tests/test_installers.sh
ROOT=$(cd "$(dirname "$0")/.." && pwd)
FAIL=0
ZIP="https://bunkerbot.co.uk/downloads/last-light-survival-guide-standard.zip"
ok()   { echo "  ok   $1"; }
bad()  { echo "  FAIL $1"; FAIL=1; }
check() { if eval "$2" >/dev/null 2>&1; then ok "$1"; else bad "$1"; fi; }

check "mac-setup.sh parses"  "sh -n '$ROOT/mac-setup.sh'"
check "pi-setup.sh parses"   "sh -n '$ROOT/pi-setup.sh'"
check "mac --help lists --expansion" "sh '$ROOT/mac-setup.sh' --help | grep -q -- --expansion"
check "mac-setup.sh uses the Standard zip URL" "grep -qF '$ZIP' '$ROOT/mac-setup.sh'"
check "windows-setup.ps1 uses the Standard zip URL" "grep -qF '$ZIP' '$ROOT/windows-setup.ps1'"
check "pi-setup.sh uses the Standard zip URL" "grep -qF '$ZIP' '$ROOT/pi-setup.sh'"
check "no 'The Last Light' in pi-setup.sh echo lines" "! grep -E '^ *echo .*The Last Light' '$ROOT/pi-setup.sh'"
check "no 'The Last Light' in mac/windows scripts" "! grep -l 'The Last Light' '$ROOT/mac-setup.sh' '$ROOT/windows-setup.ps1'"

check "no 'The Last Light' or ARIA in start.command / start.bat" "! grep -nE 'The Last Light|ARIA' '$ROOT/start.command' '$ROOT/start.bat'"
check "bunkerbot.py banner says Bunker Bot only" "! grep -nE 'print.*The Last Light' '$ROOT/bunkerbot.py'"
check "pi-setup.sh service Description says Bunker Bot" "grep -q '^Description=Bunker Bot' '$ROOT/pi-setup.sh' && ! grep -q '^Description=The Last Light' '$ROOT/pi-setup.sh'"

# Dry runs use a copy of the script outside any checkout and a throwaway HOME.
# Safety: only run them if the script supports DRY_RUN, or an old script would
# really install things.
if ! grep -q DRY_RUN "$ROOT/mac-setup.sh"; then
  bad "mac-setup.sh has no DRY_RUN mode (dry-run checks not run)"
else
  T=$(mktemp -d)
  cp "$ROOT/mac-setup.sh" "$T/mac-setup.sh"
  H1="$T/home one"; mkdir -p "$H1"
  OUT=$(cd "$T" && HOME="$H1" DRY_RUN=1 sh ./mac-setup.sh --yes 2>&1)
  case "$OUT" in *"library: download"*) ok "dry run, fresh HOME: library: download";; *) bad "dry run, fresh HOME: library: download"; echo "$OUT";; esac
  H2="$T/home two"; mkdir -p "$H2/last-light"; : > "$H2/last-light/index.html"
  OUT=$(cd "$T" && HOME="$H2" DRY_RUN=1 sh ./mac-setup.sh --yes 2>&1)
  case "$OUT" in *"library: already present"*) ok "dry run, existing library: library: already present";; *) bad "dry run, existing library: library: already present"; echo "$OUT";; esac
  OUT=$(cd "$T" && cat ./mac-setup.sh | HOME="$H1" DRY_RUN=1 sh -s -- --yes 2>&1)
  case "$OUT" in *"library: download"*) ok "dry run piped to sh: library: download";; *) bad "dry run piped to sh"; echo "$OUT";; esac
  OUT=$(cd "$T" && HOME="$H1" DRY_RUN=1 sh "$ROOT/mac-setup.sh" 2>&1)
  case "$OUT" in *"library: already present"*) ok "dry run from a checkout: serves it, no download";; *) bad "dry run from a checkout"; echo "$OUT";; esac
  [ -z "$(ls -A "$H1")" ] && ok "dry run left HOME untouched" || bad "dry run left HOME untouched"
  rm -rf "$T"
fi

# Real library step, offline: a tiny file:// zip with a dotfile and a manifest.
if grep -q BB_TEST "$ROOT/mac-setup.sh"; then
  T=$(mktemp -d)
  P="$T/pkg/last-light-survival-guide"
  mkdir -p "$P/.well-known"
  echo "<html>" > "$P/index.html"; echo "//sw" > "$P/sw.js"; echo x > "$P/.well-known/x"
  cp "$ROOT/verify.sh" "$P/verify.sh"
  ( cd "$P" && shasum -a 256 index.html sw.js .well-known/x verify.sh > MANIFEST.sha256 )
  ( cd "$T/pkg" && zip -qr "$T/good.zip" last-light-survival-guide )
  cp "$ROOT/mac-setup.sh" "$T/mac-setup.sh"
  H="$T/home x"; mkdir -p "$H"
  OUT=$(cd "$T" && HOME="$H" BB_TEST=1 BB_ZIP_URL="file://$T/good.zip" sh ./mac-setup.sh 2>&1); RC=$?
  [ "$RC" -eq 0 ] && [ -f "$H/last-light/index.html" ] && [ -f "$H/last-light/.well-known/x" ] \
    && ok "library step: downloads, verifies, keeps dotfiles" || { bad "library step: downloads, verifies, keeps dotfiles"; echo "$OUT"; }
  case "$OUT" in *"All 4 files"*) ok "library step: verify.sh passed";; *) bad "library step: verify.sh passed"; echo "$OUT";; esac
  ls -d "$H"/last-light.unpack* >/dev/null 2>&1 && bad "library step: no staging folder left" || ok "library step: no staging folder left"
  OUT=$(cd "$T" && HOME="$H" BB_TEST=1 BB_ZIP_URL="file:///nonexistent.zip" sh ./mac-setup.sh 2>&1)
  case "$OUT" in *"already at"*) ok "library step: second run says already present, no download";; *) bad "library step: second run"; echo "$OUT";; esac
  # corrupt: a file changed after the manifest was made
  echo tampered > "$P/sw.js"; ( cd "$T/pkg" && zip -qr "$T/bad.zip" last-light-survival-guide )
  H3="$T/home bad"; mkdir -p "$H3"
  OUT=$(cd "$T" && HOME="$H3" BB_TEST=1 BB_ZIP_URL="file://$T/bad.zip" sh ./mac-setup.sh 2>&1); RC=$?
  [ "$RC" -ne 0 ] && [ ! -e "$H3/last-light" ] && ok "corrupt zip: fails, installs nothing" || { bad "corrupt zip: fails, installs nothing"; echo "$OUT"; }
  # half-installed folder: clear message, no download
  H4="$T/home half"; mkdir -p "$H4/last-light/sub"
  OUT=$(cd "$T" && HOME="$H4" BB_TEST=1 BB_ZIP_URL="file://$T/good.zip" sh ./mac-setup.sh 2>&1); RC=$?
  [ "$RC" -ne 0 ] && case "$OUT" in *"Remove it"*) true;; *) false;; esac && ok "existing folder without index.html: clear message" || { bad "existing folder without index.html"; echo "$OUT"; }
  rm -rf "$T"
else
  bad "mac-setup.sh has no BB_TEST hook (library step not exercised)"
fi

# Serve step (Mac), offline: fake launchctl and lsof, a throwaway HOME. Phones on the Wi-Fi need
# serve.py (it forwards Bunker Bot to Ollama); an old uk.co.bunkerbot.guide agent pointing anywhere
# else is ours and gets replaced; a port held by something else is left alone.
if grep -q BB_TEST_SERVE "$ROOT/mac-setup.sh"; then
  T=$(mktemp -d)
  mkdir -p "$T/bin"
  # launchctl logs its calls; "unload" frees the port when the old agent was the one holding it.
  printf '#!/bin/sh\necho "$*" >> "%s/launchctl.log"\n[ "$1" = unload ] && [ -f "%s/held-by-agent" ] && rm -f "%s/port-busy"\nexit 0\n' "$T" "$T" "$T" > "$T/bin/launchctl"
  printf '#!/bin/sh\n[ -f "%s/port-busy" ] || exit 1\necho "COMMAND PID USER"; cat "%s/port-busy"\n' "$T" "$T" > "$T/bin/lsof"
  chmod +x "$T/bin/launchctl" "$T/bin/lsof"
  cp "$ROOT/mac-setup.sh" "$T/mac-setup.sh"
  newhome() { H="$T/$1"; G="$H/last-light"; mkdir -p "$G" "$H/Library/LaunchAgents"; : > "$G/index.html"; : > "$G/sw.js"; : > "$G/serve.py"
              PL="$H/Library/LaunchAgents/uk.co.bunkerbot.guide.plist"; rm -f "$T/launchctl.log" "$T/port-busy" "$T/held-by-agent"; }
  serve() { ( cd "$T" && PATH="$T/bin:$PATH" HOME="$H" BB_TEST=1 BB_TEST_SERVE=1 sh ./mac-setup.sh 2>&1 ); }

  newhome "home fresh"; OUT=$(serve)
  grep -qF "<string>$G/serve.py</string>" "$PL" && grep -qF "<string>--root</string><string>$G</string>" "$PL" \
    && grep -qF '<string>--port</string><string>8080</string><string>--bind</string><string>::</string>' "$PL" \
    && ! grep -q 'http.server' "$PL" && grep -q '^load -w' "$T/launchctl.log" \
    && ok "serve step: LaunchAgent runs serve.py --root --port 8080 --bind :: and is loaded" || { bad "serve step: LaunchAgent runs serve.py"; echo "$OUT"; cat "$PL"; }
  cp "$PL" "$T/first.plist"; OUT=$(serve)
  cmp -s "$PL" "$T/first.plist" && ok "serve step: re-run writes the same agent (idempotent)" || { bad "serve step: re-run writes the same agent"; echo "$OUT"; }

  # The owner's own agent: a launcher serving a NAS copy. Hand-made, so it must not be touched.
  newhome "home custom agent"
  printf '<plist><dict><key>Label</key><string>uk.co.bunkerbot.guide</string><key>ProgramArguments</key><array><string>/Users/x/.local/bunkerbot/BunkerBotLauncher</string><string>/Users/x/.local/bunkerbot/guide.sh</string></array></dict></plist>\n' > "$PL"
  cp "$PL" "$T/custom.plist"; echo "Python 4242 x" > "$T/port-busy"; : > "$T/held-by-agent"
  OUT=$(serve)
  cmp -s "$PL" "$T/custom.plist" && [ ! -e "$T/launchctl.log" ] && [ -e "$T/port-busy" ] \
    && case "$OUT" in *"uk.co.bunkerbot.guide exists and runs something custom; leaving it alone"*) true;; *) false;; esac \
    && ok "serve step: a custom agent with our label is left alone (not unloaded, not overwritten)" || { bad "serve step: custom agent left alone"; echo "$OUT"; cat "$PL"; }
  # A custom agent that passes serve.py to a launcher is still custom (first argument is not Python).
  newhome "home launcher serve.py"
  printf '<plist><dict><key>Label</key><string>uk.co.bunkerbot.guide</string><key>ProgramArguments</key>\n<array>\n<string>/usr/local/bin/launcher</string>\n<string>/Volumes/nas/serve.py</string>\n</array></dict></plist>\n' > "$PL"
  cp "$PL" "$T/custom.plist"; OUT=$(serve)
  cmp -s "$PL" "$T/custom.plist" && case "$OUT" in *"something custom"*) true;; *) false;; esac \
    && ok "serve step: a launcher running serve.py counts as custom" || { bad "serve step: launcher running serve.py counts as custom"; echo "$OUT"; }
  # An older install of ours: python3 -m http.server on another folder. Backed up, then replaced.
  newhome "home old agent"
  printf '<plist><dict><key>Label</key><string>uk.co.bunkerbot.guide</string><key>ProgramArguments</key>\n  <array>\n    <string>/usr/bin/python3</string><string>-m</string><string>http.server</string><string>8080</string>\n    <string>--directory</string><string>/Volumes/old/last-light</string>\n  </array></dict></plist>\n' > "$PL"
  cp "$PL" "$T/old.plist"; echo "Python 4242 x" > "$T/port-busy"; : > "$T/held-by-agent"
  OUT=$(serve)
  grep -qF "$G/serve.py" "$PL" && ! grep -q /Volumes/old "$PL" && cmp -s "$H/Library/Logs/bunkerbot-guide.plist.bak" "$T/old.plist" \
    && [ ! -e "$H/Library/LaunchAgents/uk.co.bunkerbot.guide.plist.bak" ] && case "$OUT" in *"Replaced the earlier"*) true;; *) false;; esac \
    && ok "serve step: an old http.server agent pointing elsewhere is replaced, with a backup outside LaunchAgents" || { bad "serve step: old http.server agent is replaced"; echo "$OUT"; cat "$PL"; }

  newhome "home busy"; echo "nginx 99 x" > "$T/port-busy"; OUT=$(serve)
  [ ! -e "$PL" ] && case "$OUT" in *"Port 8080 is already in use by: nginx 99"*) true;; *) false;; esac \
    && ok "serve step: port 8080 held by another program: warns, writes nothing" || { bad "serve step: port in use"; echo "$OUT"; }

  newhome "home busy ours"; printf '<plist><key>Label</key><string>uk.co.bunkerbot.guide</string><key>ProgramArguments</key><array><string>/opt/homebrew/bin/python3.12</string><string>/elsewhere/serve.py</string></array></plist>\n' > "$PL"; cp "$PL" "$T/old.plist"
  echo "nginx 99 x" > "$T/port-busy"; OUT=$(serve)
  cmp -s "$PL" "$T/old.plist" && tail -1 "$T/launchctl.log" | grep -q '^load -w' && case "$OUT" in *"already in use"*) true;; *) false;; esac \
    && ok "serve step: port held by another program: our old agent is left as it was and reloaded" || { bad "serve step: old agent left as it was"; echo "$OUT"; }

  newhome "home no serve.py"; rm -f "$G/serve.py"; OUT=$(serve)
  grep -q '<string>http.server</string>' "$PL" && case "$OUT" in *"no serve.py"*) true;; *) false;; esac \
    && ok "serve step: an older library without serve.py falls back to http.server" || { bad "serve step: no serve.py fallback"; echo "$OUT"; }
  rm -rf "$T"
else
  bad "mac-setup.sh has no BB_TEST_SERVE hook (serve step not exercised)"
fi
check "pi-setup.sh serves with serve.py --root --port --bind ::" "grep -qF 'serve.py --root \$GUIDE_DIR --port \$PORT --bind ::' '$ROOT/pi-setup.sh' && grep -qx 'ExecStart=\$SERVE_CMD' '$ROOT/pi-setup.sh'"
check "pi-setup.sh restarts the service so a re-run takes the new ExecStart" "grep -q '^sudo systemctl restart lastlight.service' '$ROOT/pi-setup.sh'"
check "serve.py ships in the packages (not excluded)" "! grep -q \"exclude 'serve.py'\" '$ROOT/build-packages.sh' && ! grep -q \"exclude 'serve.py'\" '$ROOT/make-usb.sh'"

# start.bat must reach Windows users with CRLF even when the checkout it is built from still has LF
# (one made before .gitattributes). Tiny fake repos, offline: build-packages.sh and make-usb.sh --lite.
is_crlf() { [ "$(grep -c "$(printf '\r')\$" "$1")" -gt 0 ] && [ "$(grep -c "$(printf '\r')\$" "$1")" -eq "$(wc -l < "$1" | tr -d ' ')" ]; }
T=$(mktemp -d)
mkdir -p "$T/repo"
printf '@echo off\necho one\necho two\n' > "$T/repo/start.bat"     # LF, as in an old checkout
echo "<html>" > "$T/repo/index.html"; cp "$ROOT/verify.sh" "$ROOT/build-packages.sh" "$ROOT/make-usb.sh" "$T/repo/"
if command -v zip >/dev/null 2>&1 && command -v rsync >/dev/null 2>&1; then
  OUT=$( cd "$T/repo" && sh build-packages.sh 2>&1 ); RC=$?
  mkdir -p "$T/unz" && ( cd "$T/unz" && unzip -q "$T/repo/downloads/last-light-survival-guide-lite.zip" )
  [ "$RC" -eq 0 ] && is_crlf "$T/unz/last-light-survival-guide/start.bat" \
    && ( cd "$T/unz/last-light-survival-guide" && sh verify.sh >/dev/null 2>&1 ) \
    && ok "build-packages.sh: start.bat in the zip has CRLF (from an LF checkout) and verify.sh passes" \
    || { bad "build-packages.sh: start.bat in the zip has CRLF"; echo "$OUT"; }
  mkdir -p "$T/usb"
  OUT=$( cd "$T/repo" && sh make-usb.sh "$T/usb" --lite 2>&1 ); RC=$?
  [ "$RC" -eq 0 ] && is_crlf "$T/usb/last-light-survival-guide/start.bat" \
    && ok "make-usb.sh: start.bat on the drive has CRLF and the drive verifies" \
    || { bad "make-usb.sh: start.bat on the drive has CRLF"; echo "$OUT"; }
  ! is_crlf "$T/repo/start.bat" && ok "packaging leaves the source start.bat alone" || bad "packaging leaves the source start.bat alone"
else
  echo "  skip start.bat CRLF packaging checks (zip or rsync missing)"
fi
rm -rf "$T"

# The server LaunchAgent starts a moment after load: the script must poll it before opening the browser.
waits_before_open() {
  w=$(grep -nF 'curl -fs -o /dev/null --max-time 1 "http://localhost:$SERVE_PORT/"' "$ROOT/mac-setup.sh" | head -1 | cut -d: -f1)
  o=$(grep -nF 'open "http://localhost:$SERVE_PORT"' "$ROOT/mac-setup.sh" | head -1 | cut -d: -f1)
  [ -n "$w" ] && [ -n "$o" ] && [ "$w" -lt "$o" ]
}
check "mac-setup.sh waits for localhost:8080 before opening it" "waits_before_open"
check "build-packages.sh and make-usb.sh exclude .superpowers" "grep -q \"exclude '.superpowers'\" '$ROOT/build-packages.sh' && grep -q \"exclude '.superpowers'\" '$ROOT/make-usb.sh'"
check "deploy-s3.sh excludes .superpowers from the S3 sync" "grep -qF -- '--exclude .superpowers/*' '$ROOT/deploy-s3.sh'"
check ".gitignore ignores .superpowers/" "grep -qx '.superpowers/' '$ROOT/.gitignore'"

# windows-setup.ps1 runs under "irm | iex" in the user's own window: an unguarded exit would close the window,
# so the only exit is Stop-Setup's, taken only when run as a file ($PSCommandPath set), where a failure must
# give exit code 1. Body inside "& { ... }" so $ErrorActionPreference doesn't leak; opens via start.bat.
check "windows-setup.ps1: the only exit is Stop-Setup's, guarded by \$PSCommandPath" "[ \"\$(grep -cE '^[^#]*\\bexit\\b' '$ROOT/windows-setup.ps1')\" = 1 ] && grep -qF 'function Stop-Setup { if (\$PSCommandPath) { exit 1 } }' '$ROOT/windows-setup.ps1'"
check "windows-setup.ps1: every failure calls Stop-Setup before return" "! grep -nE '(^|[;{ ])return *}? *\$' '$ROOT/windows-setup.ps1' | grep -v 'Stop-Setup; return'"
check "windows-setup.ps1: ten failure paths call Stop-Setup" "[ \"\$(grep -c 'Stop-Setup; return' '$ROOT/windows-setup.ps1')\" -ge 10 ]"
check "windows-setup.ps1 body is wrapped in & { }" "grep -qx '& {' '$ROOT/windows-setup.ps1' && tail -1 '$ROOT/windows-setup.ps1' | grep -qx '}'"
check "windows-setup.ps1 opens start.bat when Python is found" "grep -q 'Test-Python' '$ROOT/windows-setup.ps1' && grep -q 'start.bat' '$ROOT/windows-setup.ps1'"

# deploy-s3.sh refuses stale or missing download zips. Offline: a throwaway git repo, a fake aws that
# fails, no bucket, and ZIP_GATE_ONLY=1 so the script stops right after the check.
T=$(mktemp -d)
mkdir -p "$T/repo/downloads" "$T/bin"
printf '#!/bin/sh\necho "fake aws must not run" >&2\nexit 99\n' > "$T/bin/aws"; chmod +x "$T/bin/aws"
cp "$ROOT/deploy-s3.sh" "$T/repo/"
( cd "$T/repo" && git init -q && git add deploy-s3.sh \
  && GIT_AUTHOR_DATE="2021-01-01T00:00:00" GIT_COMMITTER_DATE="2021-01-01T00:00:00" \
     git -c user.name=t -c user.email=t@t commit -qm t ) >/dev/null 2>&1
gate() { ( cd "$T/repo" && PATH="$T/bin:$PATH" BUCKET= CF_DIST= ZIP_GATE_ONLY=1 "$@" sh ./deploy-s3.sh 2>&1 ); }
Z="$T/repo/downloads/last-light-survival-guide"
OUT=$(gate env); RC=$?
[ "$RC" -eq 1 ] && case "$OUT" in *"missing"*) true;; *) false;; esac \
  && ok "deploy gate: refuses when the zips are missing" || { bad "deploy gate: refuses when the zips are missing"; echo "$OUT"; }
: > "$Z-lite.zip"; : > "$Z-standard.zip"; touch -t 202001010000 "$Z-lite.zip" "$Z-standard.zip"
OUT=$(gate env); RC=$?
[ "$RC" -eq 1 ] && case "$OUT" in *"older than"*) true;; *) false;; esac \
  && ok "deploy gate: refuses zips older than the last commit" || { bad "deploy gate: refuses zips older than the last commit"; echo "$OUT"; }
OUT=$(gate env ALLOW_STALE_ZIPS=1); RC=$?
[ "$RC" -eq 0 ] && ok "deploy gate: ALLOW_STALE_ZIPS=1 overrides" || { bad "deploy gate: ALLOW_STALE_ZIPS=1 overrides"; echo "$OUT"; }
touch "$Z-lite.zip"
OUT=$(gate env); RC=$?
[ "$RC" -eq 1 ] && ok "deploy gate: one stale zip is enough to refuse" || { bad "deploy gate: one stale zip is enough to refuse"; echo "$OUT"; }
touch "$Z-standard.zip"
OUT=$(gate env); RC=$?
[ "$RC" -eq 0 ] && ok "deploy gate: fresh zips pass" || { bad "deploy gate: fresh zips pass"; echo "$OUT"; }
rm -rf "$T"

if command -v pwsh >/dev/null 2>&1; then
  check "windows-setup.ps1 parses" "pwsh -NoProfile -Command \"[ScriptBlock]::Create((Get-Content '$ROOT/windows-setup.ps1' -Raw)) | Out-Null\""
else
  echo "  skip windows-setup.ps1 syntax (pwsh not installed)"
fi

[ "$FAIL" -eq 0 ] && echo "installers: all checks passed" || { echo "installers: FAILED"; exit 1; }
