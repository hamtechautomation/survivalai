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

if command -v pwsh >/dev/null 2>&1; then
  check "windows-setup.ps1 parses" "pwsh -NoProfile -Command \"[ScriptBlock]::Create((Get-Content '$ROOT/windows-setup.ps1' -Raw)) | Out-Null\""
else
  echo "  skip windows-setup.ps1 syntax (pwsh not installed)"
fi

[ "$FAIL" -eq 0 ] && echo "installers: all checks passed" || { echo "installers: FAILED"; exit 1; }
