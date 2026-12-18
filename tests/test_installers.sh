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

check "build-packages.sh and make-usb.sh exclude .superpowers" "grep -q \"exclude '.superpowers'\" '$ROOT/build-packages.sh' && grep -q \"exclude '.superpowers'\" '$ROOT/make-usb.sh'"

if command -v pwsh >/dev/null 2>&1; then
  check "windows-setup.ps1 parses" "pwsh -NoProfile -Command \"[ScriptBlock]::Create((Get-Content '$ROOT/windows-setup.ps1' -Raw)) | Out-Null\""
else
  echo "  skip windows-setup.ps1 syntax (pwsh not installed)"
fi

[ "$FAIL" -eq 0 ] && echo "installers: all checks passed" || { echo "installers: FAILED"; exit 1; }
