#!/bin/sh
# deploy-s3.sh — publish the guide to an AWS S3 bucket (served via CloudFront).
#
# Unlike GitHub Pages, S3 has no per-file size limit, so it holds the big PDFs
# and map files too. This script just SYNCS the folder and sets sensible
# cache/content-type headers; you create the bucket + CloudFront once (see
# README → "Hosting on AWS S3").
#
#   BUCKET=my-survival-guide  CF_DIST=E123ABC  sh deploy-s3.sh
#
#   BUCKET   (required)  the S3 bucket name
#   CF_DIST  (optional)  CloudFront distribution ID — if set, the script
#                        invalidates the cache so updates go live immediately
#
# Needs the AWS CLI configured (`aws configure`) with write access to the bucket.

set -e
# -f (noglob): the $EXCLUDES patterns below (*.sh, *.md, .git/*) are passed
# UNQUOTED so word-splitting separates them — but without noglob the shell also
# pathname-expands them into real local filenames, which aws s3 sync then rejects
# as unknown options. Disable globbing so the patterns reach aws literally.
set -f
cd "$(dirname "$0")"

# Load your private hosting config (bucket / distribution / domain) if present.
# .env.deploy is gitignored, so your personal infra never lands in the repo.
# Copy .env.deploy.example to .env.deploy and fill it in.
if [ -f .env.deploy ]; then
  . ./.env.deploy
fi

# Release order: build the packages AFTER the last commit, then deploy. The site states each zip's size and
# contents, so refuse to upload downloads that are missing or older than the newest commit.
# Emergency override (e.g. a copy-only fix):  ALLOW_STALE_ZIPS=1 sh deploy-s3.sh
# ZIP_GATE_ONLY=1 runs just this check and stops (used by tests/test_installers.sh; no network).
file_mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }   # GNU first: BSD stat -c fails cleanly
zips_fresh() {
  last_commit=$(git log -1 --format=%ct 2>/dev/null) || last_commit=""
  if [ -z "$last_commit" ]; then
    echo "✗ Can't read the last commit time (not a git checkout?), so can't tell if downloads/ is current."
    return 1
  fi
  stale=0
  for z in downloads/last-light-survival-guide-lite.zip downloads/last-light-survival-guide-standard.zip; do
    if [ ! -f "$z" ]; then
      echo "✗ $z is missing."
      stale=1
    elif [ "$(file_mtime "$z")" -lt "$last_commit" ]; then
      echo "✗ $z is older than the last commit ($(git log -1 --format='%h %cd' --date=short))."
      stale=1
    fi
  done
  [ "$stale" -eq 0 ]
}
if ! zips_fresh; then
  if [ "${ALLOW_STALE_ZIPS:-0}" = "1" ]; then
    echo "⚠ ALLOW_STALE_ZIPS=1 — deploying the download zips as they are."
  else
    echo "  Build them first:  sh build-packages.sh   (then re-run this script)"
    echo "  Emergency only:    ALLOW_STALE_ZIPS=1 sh deploy-s3.sh"
    exit 1
  fi
fi
if [ "${ZIP_GATE_ONLY:-0}" = "1" ]; then
  echo "Download zips checked (ZIP_GATE_ONLY=1, stopping here)."
  exit 0
fi

if [ -z "$BUCKET" ]; then
  echo "No bucket set. Create .env.deploy (copy .env.deploy.example) or run:"
  echo "  BUCKET=my-bucket CF_DIST=E123 sh deploy-s3.sh"
  exit 2
fi
command -v aws >/dev/null 2>&1 || { echo "AWS CLI not found — install it and run 'aws configure'."; exit 2; }

echo "0/3  Refreshing page furniture and facts, the book's web images, search metadata, sitemap.xml and llms.txt…"
# book/ = web copies of the chosen plates and the cover, made from the private kit (BunkerBot_Local_Kit). It is
# gitignored and left out of packages; the sync in step 1 uploads it. Without the kit, the book page shows placeholders.
python3 tools/site.py || exit 1
# SITE_ONLY=1 publishes the website and leaves every live book page alone (its web images, QR pages and online book),
# for a website fix while the book has changes nobody has approved yet.
if [ "${SITE_ONLY:-0}" = "1" ]; then
  echo "     SITE_ONLY=1: the book's pages stay as they are."
else
  python3 tools/site.py book || exit 1
fi
python3 tools/seo.py

EXCLUDES="--exclude .git/* --exclude .claude/* --exclude .superpowers/* --exclude node_modules/* \
  --exclude .DS_Store --exclude */.DS_Store --exclude .gitignore \
  --exclude .env* --exclude *.sh --exclude *.md --exclude docs/* \
  --exclude infra/* --exclude marketing/* --exclude LICENSE* --exclude pmtiles \
  --exclude .github/* --exclude tests/* --exclude tools/* \
  --exclude __pycache__/* --exclude */__pycache__/* \
  --exclude BunkerBot_Local_Kit/* --exclude p/* --exclude logbook --exclude logbook/*"
# No book/ here (deploying without the kit): leave the live book images alone rather than --delete them.
if [ ! -d book ] || [ "${SITE_ONLY:-0}" = "1" ]; then EXCLUDES="$EXCLUDES --exclude book/*"; fi
# The free Household Logbook PDF is put in downloads/ by hand once Josh approves a version (kit: household/out/household-full.pdf).
# If it isn't on this machine, leave the live copy alone rather than --delete it.
[ -f downloads/my-household-logbook.pdf ] || EXCLUDES="$EXCLUDES --exclude downloads/my-household-logbook.pdf"
# BunkerBot_Local_Kit/ is the private book: never upload it. p/* are the book's QR landing pages, uploaded in
# step 2b from the kit; excluding them here stops --delete from wiping them.
# logbook/* is the online book (step 2c), also uploaded from the kit.

echo "1/3  Syncing site to s3://$BUCKET (browsers 5 min, CloudFront until the next deploy)…"
# Filenames are stable, so browsers must not keep them long: max-age=300 makes a browser re-check after
# five minutes (a cheap 304 when nothing changed), which reaches visitors the service worker doesn't
# (first visits, the switched front page). s-maxage keeps CloudFront's copy until step 3's invalidation.
# delete = remove files from the bucket that no longer exist locally.
CACHE="public,max-age=300,s-maxage=31536000"
# shellcheck disable=SC2086
aws s3 sync . "s3://$BUCKET" --delete $EXCLUDES --cache-control "$CACHE"
# sync skips unchanged files, so they keep the Cache-Control they were uploaded with. Objects from before
# 21 Dec 2026 had max-age=31536000; they were rewritten once with an in-place copy (--metadata-directive REPLACE).

echo "2/3  No-cache for the service worker (the update trigger)…"
# sw.js must always revalidate — it's how updates reach already-cached visitors.
aws s3 cp sw.js "s3://$BUCKET/sw.js" \
  --content-type "application/javascript" --cache-control "no-cache" >/dev/null

if [ -d book ] && [ "${SITE_ONLY:-0}" != "1" ]; then
  echo "2a   Book images: one-day cache, so a re-deploy after a book change shows the new plates…"
  aws s3 cp book "s3://$BUCKET/book" --recursive --content-type "image/jpeg" \
    --cache-control "public,max-age=86400" >/dev/null
fi

QR=BunkerBot_Local_Kit/plate/site/p
if [ -d "$QR" ] && [ "${SITE_ONLY:-0}" != "1" ]; then
  echo "2b   Book QR pages: $QR -> s3://$BUCKET/p/N (no .html, so bunkerbot.co.uk/p/61 works)…"
  set +f   # globbing back on for this loop only (noglob is set above for $EXCLUDES)
  for f in "$QR"/*.html; do
    n=$(basename "$f" .html)
    aws s3 cp "$f" "s3://$BUCKET/p/$n" --content-type "text/html; charset=utf-8" \
      --cache-control "public,max-age=86400" >/dev/null || exit 1
  done
  echo "      uploaded $(ls "$QR"/*.html | wc -l | tr -d ' ') pages"
  set -f
fi

# The online book, free with the printed book: bunkerbot.co.uk/logbook/ asks for the codeword printed in the book.
# Every page under logbook/book/ is encrypted with a key made from that codeword (kit: plate/online.py), so the
# files are unreadable without it. Built in the kit with: cd plate && .venv/bin/python online.py   (codeword in plate/codeword.txt)
OB=BunkerBot_Local_Kit/plate/online
if [ -f "$OB/index.html" ] && [ "${SITE_ONLY:-0}" != "1" ]; then
  if grep -rlq 'class="plate"' "$OB"; then echo "Online book: a page is not encrypted. Stopping."; exit 1; fi
  echo "2c   Online book: $OB -> s3://$BUCKET/logbook/ (encrypted pages)…"
  aws s3 sync "$OB" "s3://$BUCKET/logbook" --delete --exclude .DS_Store --exclude */.DS_Store \
    --cache-control "public,max-age=300,s-maxage=31536000" >/dev/null || exit 1
  # The bucket has no folder index, so the codeword page is also stored under the two addresses people will type:
  # bunkerbot.co.uk/logbook and bunkerbot.co.uk/logbook/
  for key in logbook logbook/; do
    aws s3api put-object --bucket "$BUCKET" --key "$key" --body "$OB/index.html" --content-type "text/html; charset=utf-8" \
      --cache-control "public,max-age=300,s-maxage=31536000" >/dev/null || exit 1
  done
fi

echo "3/3  CloudFront invalidation…"
if [ -n "$CF_DIST" ]; then
  aws cloudfront create-invalidation --distribution-id "$CF_DIST" --paths "/*" >/dev/null
  echo "      invalidated /* on $CF_DIST"
else
  echo "      (skipped — set CF_DIST=<id> to auto-invalidate; otherwise the CDN may serve old files for up to an hour)"
fi

echo ""
echo "ℹ  Reminder: when you change site CONTENT, bump the CACHE version in sw.js"
echo "   (e.g. last-light-v28 -> v29) before deploying, so returning visitors update."

echo ""
echo "✓ Deployed to s3://$BUCKET"
echo "  Serve it over HTTPS via CloudFront (required for the offline/PWA features)."
