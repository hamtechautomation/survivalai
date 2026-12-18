# bunkerbot.co.uk Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild bunkerbot.co.uk as one simple, art-led site under one name (Bunker Bot): a real home page, one
install page, a book page, an honest About page, and the reading app plus 59 topic pages restyled to match.

**Architecture:** Static HTML stays. A new idempotent `tools/site.py` (same pattern as `tools/seo.py`) owns marked
blocks in every page (header, footer, facts) and makes the web-size book images at deploy from the private kit. New
front-door pages are written by hand; existing pages keep their content and get the new stylesheet, header and a
one-off clean-up of AI-template patterns.

**Tech Stack:** HTML, CSS, vanilla JS, Python 3 standard library (`unittest`, `re`, `json`, `html.parser`), `sips`
(macOS) for image resizing, Node + Playwright for `tests/site-check.js`, POSIX sh and PowerShell for installers.

**Spec:** `docs/superpowers/specs/2026-12-17-website-rebuild-design.md` (approved 18 Dec 2026)

## Global Constraints

- Static site, no build step at serve time, no framework; pages must also work opened from a USB stick (`file://`).
- `index.html` stays the reading app (PWA `start_url`, opened by the download packages, linked from 78 pages).
- One name, **Bunker Bot**, in everything people read. Zip names (`last-light-survival-guide-*.zip`), the zip's
  top-level folder `last-light-survival-guide/`, and the `sw.js` cache prefix `last-light-vN` stay unchanged.
- Look "A · Night field manual": keep tokens `--bg-0 #070a09`, `--bg-1 #0c110f`, `--text-0 #eceee0`, amber `#c9a94e` /
  `#e8c96e`; add `--paper #f3ecdc` and `--tape rgba(232,201,110,.55)`; headings in Big Shoulders Stencil EB
  (self-hosted, OFL); sentence-case headings; no caps-tracked eyebrows.
- Banned on every page: emoji used as icons, count-up animations, scroll-reveal (`class="reveal"`), fake typing
  terminals, tick-badge rows, "No X, no Y, no catch" copy. Allowed non-emoji marks: ✓ ✗ © ® ™ → ← · —.
- Book images (plates, 3D figures, robot) are never committed to this repo and never in packages; they live in a
  gitignored `book/` folder made at deploy and are served only on online pages (home, book). Book page, footer and
  `LICENSE` say book images are © the owner, all rights reserved, not CC BY-SA.
- Header links: wordmark, What it does, Install, The book → absolute `https://bunkerbot.co.uk/...`; Library and
  topic links → relative (`index.html` / `../index.html`).
- Every count, size, version and date shown on a page comes from `assets/facts.json` via `data-fact` spans.
- Contrast ≥ 4.5:1 body text, targets ≥ 24 px, visible focus, alt text on every image, no motion under
  `prefers-reduced-motion`. The three display modes in `app.js` (`mode-hc`, `mode-nv`, `mode-day`) keep working.
- `node tests/site-check.js --static` and `node tests/site-check.js` (with `python3 -m http.server 8765`) pass after
  every task; `python3 -m unittest discover -s tests -p 'test_*.py'` passes after every task.
- Owner rules: commit locally per task, but **push only when the owner says "commit and push it"**; **deploy only with
  explicit approval**; the CloudFront root change needs its own approval.
- UK first: litres, grams/kg, gsm, Met Office and UK radio sources; no other guidance text changes.

## Review Focus

1. Page opened from a USB stick (`file:///…/sections/medical.html`): header Library link must resolve to
   `../index.html`, not `/index.html`; Install/Book links go to the live site. Pinned in Task 2.
2. `tools/site.py` run twice in a row, or on a page that already has blocks: zero diff the second time, no duplicate
   blocks. Pinned in Task 1.
3. Public-repo clone with no `BunkerBot_Local_Kit/`: `tools/site.py book` exits 0 with a message, and `book.html` /
   `home.html` show a plain placeholder instead of broken images. Pinned in Task 5.
4. Mac or Windows one-liner run on a machine that already has the library (or run twice): skips the 600 MB download
   and still ends with Bunker Bot answering. Pinned in Task 3.
5. Old install URLs (`download.html`, `ai-setup.html`, `expansion.html`, `offline.html`) bookmarked or linked from
   elsewhere: each must still open and forward to the right part of `install.html`. Pinned in Task 4.

---

## File Structure

| File | Responsibility |
|---|---|
| `assets/facts.json` (new) | The single source of every shown number: sections, books, sizes, version, date, plates, `book_url`, snapshot list |
| `tools/site.py` (new) | `python3 tools/site.py` rewrites header/footer/facts blocks in all pages; `python3 tools/site.py book` makes `book/` images from the kit |
| `tests/test_site.py` (new) | Unit tests for `tools/site.py` |
| `tools/deslop.py` (new, one-off, kept for re-runs) | Replaces emoji icons with SVG icons, strips eyebrows/reveal/count-up markup across pages |
| `tests/test_deslop.py` (new) | Unit tests for `tools/deslop.py` |
| `assets/css/style.css` | Tokens, stencil face, `.sheet`/`.tape` components, header/footer styles; old reveal/count-up rules removed |
| `assets/fonts/big-shoulders-stencil-eb.ttf` + `OFL-BigShouldersStencil.txt` (new) | Heading font, copied from the kit's `fonts/` |
| `assets/js/icons.js` (new) | `ICON_PATHS` + `svgIcon(key)` shared by pages (moved from the pattern in `assets/regions/region-map.js`) |
| `home.html` (rewrite), `install.html`, `book.html` (new), `about.html` (rewrite) | Front door |
| `assets/home-answers.json` (new) | Recorded real Bunker Bot answers for "Watch it answer" |
| `download.html`, `ai-setup.html`, `expansion.html`, `offline.html` | Become redirect stubs to `install.html#…` |
| `index.html`, `assets/js/app.js` | Library: hero removed, shelves, conditional preparedness block |
| `mac-setup.sh`, `windows-setup.ps1`, `pi-setup.sh` | Every one-liner ends with library + Bunker Bot |
| `deploy-s3.sh`, `build-packages.sh`, `make-usb.sh`, `.gitignore` | Run `site.py`, ship `book/` online only, never package kit or `book/` |
| `tools/seo.py` | `NAME = 'Bunker Bot'` |
| `tests/site-check.js` | New checks: facts, header block, brand, emoji, book placeholder, install forwards |
| `LICENSE`, `README.md` | Book-image carve-out, name |

---

### Task 1: Facts file and `tools/site.py` block engine

**Files:**
- Create: `assets/facts.json`, `tools/site.py`, `tests/test_site.py`
- Modify: `build-packages.sh`, `make-usb.sh` (kit exclusion already edited, uncommitted), `.gitignore`

**Interfaces:**
- Produces:
  - `assets/facts.json` keys: `sections` (int), `books` (int), `lite_mb` (int), `standard_mb` (int), `model_gb`
    (string, e.g. `"1–5"`), `version` (string), `release_date` (ISO `YYYY-MM-DD`), `plates` (int), `book_url`
    (string, `""` until listed), `snapshot` (list of kit plate basenames, e.g. `"Plate11_Car_Power_Station"`).
  - `site.load_facts(root: str) -> dict`
  - `site.replace_block(html: str, name: str, body: str) -> str` — replaces everything between
    `<!-- site:NAME:start -->` and `<!-- site:NAME:end -->` (markers kept); raises `ValueError` if markers missing
    or duplicated.
  - `site.fill_facts(html: str, facts: dict) -> str` — sets the text of every `<span data-fact="KEY">…</span>`;
    unknown key raises `KeyError`.
  - `site.pages(root: str) -> list[str]` — same page set as `tools/seo.py`'s `pages()`.
  - CLI: `python3 tools/site.py` processes all pages, prints `N of M pages updated`.

- [ ] **Step 1: Write failing tests in `tests/test_site.py`**

```python
class BlockTests(unittest.TestCase):
    def test_replace_block_swaps_body_keeps_markers(self):
        h = 'a<!-- site:header:start -->old<!-- site:header:end -->b'
        self.assertEqual(site.replace_block(h, 'header', 'new'),
                         'a<!-- site:header:start -->new<!-- site:header:end -->b')
    def test_replace_block_missing_markers_raises(self):
        with self.assertRaises(ValueError): site.replace_block('no markers', 'header', 'x')
    def test_replace_block_duplicate_markers_raises(self):
        h = '<!-- site:header:start --><!-- site:header:end -->' * 2
        with self.assertRaises(ValueError): site.replace_block(h, 'header', 'x')
    def test_fill_facts(self):
        self.assertEqual(site.fill_facts('<span data-fact="sections">29</span>', {'sections': 59}),
                         '<span data-fact="sections">59</span>')
    def test_fill_facts_unknown_key(self):
        with self.assertRaises(KeyError): site.fill_facts('<span data-fact="nope">1</span>', {})
    def test_idempotent_second_run_no_change(self):   # Review Focus 2
        once = site.process_html(SAMPLE_PAGE, 'about.html', FACTS)
        self.assertEqual(site.process_html(once, 'about.html', FACTS), once)
    def test_facts_file_matches_repo(self):
        f = site.load_facts(ROOT)
        self.assertEqual(f['sections'], len([p for p in os.listdir(os.path.join(ROOT, 'sections')) if p.endswith('.html')]))
        self.assertEqual(f['plates'], 174)
```

- [ ] **Step 2: Run, expect FAIL**

Run: `python3 -m unittest tests.test_site -v`
Expected: FAIL / ERROR `No module named 'site'` or missing attributes (import `tools/site.py` via `importlib` by path, since `site` is a stdlib name).

- [ ] **Step 3: Implement `assets/facts.json` and `tools/site.py`**

Values: `sections` 59, `books` 33 (from `LIBRARY_PDFS` in `assets/js/library-data.js`), `lite_mb` and `standard_mb`
from the real zips in `downloads/` (`du -m`), `version` and `release_date` from the newest `changelog.html` entry,
`plates` 174, `book_url` `""`, `snapshot` six plates the owner approves (propose: 11, 29, 40, 61, 132, 134 — ask the
owner before Task 5; at most one house cutaway among them). `process_html(html, page, facts) -> str` applies every block that exists in the page and
`fill_facts`; pages without markers are left alone in this task. Add `book/` to `.gitignore`; add
`--exclude 'book'` next to `--exclude 'BunkerBot_Local_Kit'` in `build-packages.sh` and `make-usb.sh`.

- [ ] **Step 4: Run, expect PASS**

Run: `python3 -m unittest tests.test_site -v && python3 tools/site.py && python3 tools/site.py | grep '^0 of'`
Expected: all tests OK; second run prints `0 of N pages updated`.

- [ ] **Step 5: Commit**

```bash
git add assets/facts.json tools/site.py tests/test_site.py .gitignore build-packages.sh make-usb.sh
git commit -m "site.py: facts file and marked-block engine; keep book kit and book/ out of packages"
```

### Task 2: Stylesheet, stencil font, shared header and footer, one name

**Files:**
- Create: `assets/fonts/big-shoulders-stencil-eb.ttf`, `assets/fonts/OFL-BigShouldersStencil.txt`, `assets/js/icons.js`
- Modify: `assets/css/style.css`, `tools/site.py`, `tools/seo.py`, every page in `tools/site.py pages()` (via the
  script), `sw.js` (precache the font and `icons.js`), `tests/site-check.js`, `LICENSE`, `README.md`

**Interfaces:**
- Consumes: `site.replace_block`, `site.process_html`, `facts`.
- Produces:
  - `site.header_html(page: str) -> str` and `site.footer_html(page: str, facts: dict) -> str`; relative prefix is
    `'../'` for `sections/*`, `''` otherwise.
  - CSS classes for later tasks: `.sheet` (paper, shadow, `--rot` custom property for rotation), `.tape`,
    `.btn-primary` (solid amber), `.btn-outline`, `.wordmark`, `.site-footer`, `.lede`.
  - `svgIcon(key: string) -> string` in `assets/js/icons.js`, keys at least: `warning, info, clock, calendar, book,
    print, bot, search, phone, water, fire, power, medical, map, radio, check, cross, home, tool`.

- [ ] **Step 1: Add failing checks to `tests/site-check.js` (static section)**

```js
/* ── 7. Shared header/footer and one name ── */
for (const page of htmlPages.filter(p => p !== 'pdfs/index.html')) {
  const html = read(page);
  for (const b of ['header', 'footer']) if (!html.includes(`<!-- site:${b}:start`)) fail('chrome', `${page}: no site:${b} block — run python3 tools/site.py`);
  const lib = page.startsWith('sections/') ? 'href="../index.html"' : 'href="index.html"';
  if (!html.includes(lib)) fail('chrome', `${page}: header Library link must be ${lib}`);   // Review Focus 1
  const visible = html.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, '');
  if (/Last Light/.test(visible.replace(/last-light-survival-guide[\w.-]*/g, ''))) fail('brand', `${page}: still says "Last Light"`);
}
```

- [ ] **Step 2: Run, expect FAIL**

Run: `node tests/site-check.js --static`
Expected: FAIL with `[chrome] … no site:header block` and `[brand] … still says "Last Light"` on most pages.

- [ ] **Step 3: Implement**

- Copy the font from `BunkerBot_Local_Kit/fonts/BigShouldersStencilEB-Regular.ttf` (OFL; font files are not book
  art). `@font-face` family `'Stencil'`; `--font-display: 'Stencil', 'Bitter', serif`. Body font stays the current
  `--font` (builder's call between Bitter and Inter; no new body font).
- Header markup (wrapped in `<!-- site:header:start/end -->`, replacing each page's existing `<header class="site-header">`
  and keeping the app's buttons `#menu-toggle`, `#aria-toggle`, search and display-mode buttons where the page had them):
  `Bunker Bot` wordmark · What it does (`https://bunkerbot.co.uk/#what`) · Install (`https://bunkerbot.co.uk/install.html`)
  · Library (relative) · The book (`https://bunkerbot.co.uk/book.html`) · Emergency button (existing `emergency.js` trigger).
- Footer: About · Changelog · Source on GitHub · Support the project ("Payments show as TRADETRACKHQ, the company
  behind Bunker Bot.") · Licence CC BY-SA (book images excepted) · `v<span data-fact="version">` ·
  `<span data-fact="release_date">`.
- Remove the old crumb text "Last Light Guide" and every visible "The Last Light" (titles, H1s, `quick-reference.html`
  caps H1, the pixel-city "THE LAST LIGHT" label → "BUNKER BOT"). `tools/seo.py` `NAME = 'Bunker Bot'`, title pattern
  "Topic · Bunker Bot". `LICENSE`: add the book-image carve-out paragraph. `README.md`: name.
- Delete CSS for `.reveal`, count-up and terminal animations from `style.css` (markup removal is Task 10).
- `sw.js`: add the font and `assets/js/icons.js` to `PRECACHE`, bump `CACHE` to `last-light-v113`.

- [ ] **Step 4: Run, expect PASS**

Run: `python3 tools/site.py && python3 tools/seo.py && python3 -m unittest discover -s tests -p 'test_*.py' && node tests/site-check.js --static`
Expected: `0 failures` from site-check static; unit tests OK.

- [ ] **Step 5: Browser check and screenshots**

Run: `python3 -m http.server 8765 >/dev/null 2>&1 & node tests/site-check.js`
Expected: PASS (phone fit, no script errors). Screenshot `index.html`, `sections/medical.html` at 1280 and 390 px in
all three display modes and read them.

- [ ] **Step 6: Commit**

```bash
git add -A assets tools tests sw.js LICENSE README.md *.html sections/*.html sitemap.xml llms.txt
git commit -m "One name (Bunker Bot), stencil headings, shared header and footer on every page"
```

### Task 3: Install scripts end with library plus Bunker Bot

**Files:**
- Modify: `mac-setup.sh`, `windows-setup.ps1`, `pi-setup.sh`
- Create: `tests/test_installers.sh`

**Interfaces:**
- Produces (used by the install page in Task 4): the commands
  - Mac: `curl -fsSL https://raw.githubusercontent.com/hamtechautomation/survivalai/main/mac-setup.sh | sh`
  - Windows: `irm https://raw.githubusercontent.com/hamtechautomation/survivalai/main/windows-setup.ps1 | iex`
  - Pi/Linux: `curl -fsSL https://raw.githubusercontent.com/hamtechautomation/survivalai/main/pi-setup.sh | sh`
  - All three install the library to `~/last-light` (Windows: `$HOME\last-light`), keeping today's Pi location.
  - New Mac flag `--expansion` runs the old ~300 GB Wikipedia/Gutenberg phase; it no longer runs by default.

- [ ] **Step 1: Write `tests/test_installers.sh` (failing)**

Checks without network: `sh -n mac-setup.sh pi-setup.sh`; `sh mac-setup.sh --help` lists `--expansion`; `grep` that
`mac-setup.sh` and `windows-setup.ps1` both reference
`https://bunkerbot.co.uk/downloads/last-light-survival-guide-standard.zip`; a dry-run mode `DRY_RUN=1 sh mac-setup.sh`
prints the plan lines `library: download` (fresh `HOME=$(mktemp -d)`) and `library: already present` (when
`$HOME/last-light/index.html` exists) without touching the network (Review Focus 4). If `pwsh` is installed, run
`pwsh -NoProfile -Command "[ScriptBlock]::Create((Get-Content windows-setup.ps1 -Raw)) | Out-Null"` for syntax.

- [ ] **Step 2: Run, expect FAIL**

Run: `sh tests/test_installers.sh`
Expected: FAIL at the `--expansion` and zip-URL checks.

- [ ] **Step 3: Implement**

`mac-setup.sh`: new step 0 "library" (same download/unzip/`verify.sh` logic as `pi-setup.sh` lines 41–52) when not
run from inside a checkout; then AI; then serve from `~/last-light`; open `http://localhost:8080` at the end;
Wikipedia/Gutenberg only with `--expansion`; `--ai-only` unchanged. `windows-setup.ps1`: after the model passes its test
prompt, download the Standard zip with `Invoke-WebRequest`, `Expand-Archive`, move `last-light-survival-guide\*` to
`$HOME\last-light` (skip if `index.html` exists), then `Start-Process "$HOME\last-light\index.html"`. Keep the header
comments truthful; update the "only handles Ollama" paragraph. `pi-setup.sh`: wording "The Last Light" → "Bunker Bot"
in echo lines only.

- [ ] **Step 4: Run, expect PASS**

Run: `sh tests/test_installers.sh`
Expected: `installers: all checks passed`.

- [ ] **Step 5: Real run on this Mac**

Ollama installs system-wide, so a real run changes this Mac. Ask the owner first; if they agree, run
`sh mac-setup.sh --yes` once and confirm Bunker Bot answers at `http://localhost:8080`. Record the result in the
ledger. Windows: ask whether a Windows machine is available; otherwise ledger it as untested.

- [ ] **Step 6: Commit**

```bash
git add mac-setup.sh windows-setup.ps1 pi-setup.sh tests/test_installers.sh
git commit -m "Installers: every one-liner ends with the library and Bunker Bot; Wikipedia is opt-in"
```

### Task 4: Install page and redirect stubs

**Files:**
- Create: `install.html`
- Modify: `download.html`, `ai-setup.html`, `expansion.html`, `offline.html` (to stubs), `sw.js`, `tests/site-check.js`

**Interfaces:**
- Consumes: commands from Task 3, header/footer from Task 2, `data-fact` keys `standard_mb`, `lite_mb`, `model_gb`.
- Produces: anchors `install.html#mac`, `#windows`, `#pi`, `#phone`, `#usb`, `#add-more`, `#advanced`.

- [ ] **Step 1: Failing checks in `tests/site-check.js`**

```js
/* ── 8. Install page ── */
{
  const h = read('install.html');
  for (const id of ['mac','windows','pi','phone','usb','add-more','advanced']) if (!idsIn(h).has(id)) fail('install', `install.html has no #${id}`);
  for (const bad of ['No install, no setup', '2-minute']) for (const p of htmlPages) if (read(p).includes(bad)) fail('install', `${p}: still claims "${bad}"`);
  for (const [stub, anchor] of [['download.html','#phone'],['ai-setup.html','#advanced'],['expansion.html','#add-more'],['offline.html','']])
    if (!new RegExp(`http-equiv="refresh"[^>]+install\\.html${anchor}`).test(read(stub))) fail('install', `${stub} should forward to install.html${anchor}`);
}
```

- [ ] **Step 2: Run, expect FAIL** — `node tests/site-check.js --static` → `[install] install.html …` (file missing).

- [ ] **Step 3: Implement**

Tabs (buttons with `role="tab"`, panels with the ids above, work without JS by showing all panels stacked; JS turns
them into tabs). Each panel: one command in a `<pre>` with a Copy button, "What it downloads": Standard library
`<span data-fact="standard_mb">` MB plus an AI model of `<span data-fact="model_gb">` GB chosen for your machine, and
what happens after (Bunker Bot opens in your browser). Phone: the existing 3-step add-to-home-screen content from
`download.html`, collapsed per browser in `<details>`. USB: existing `make-usb.sh` instructions. `#add-more` (Wikipedia,
Gutenberg, expansion library, from `expansion.html`) and `#advanced` (manual Ollama, llamafile, CORS, model choice, from
`ai-setup.html`) are `<details>` closed by default. Windows panel line: "PowerShell asks before running scripts from the
internet; this one only installs Ollama and the library." Stubs: `<meta http-equiv="refresh" content="0; url=install.html#…">`
plus a visible link and the site header. `sw.js`: precache `install.html`, bump `CACHE`.

- [ ] **Step 4: Run, expect PASS** — `python3 tools/site.py && python3 tools/seo.py && node tests/site-check.js --static && node tests/site-check.js`; screenshot 1280/390 and read.

- [ ] **Step 5: Commit** — `git commit -m "One install page with a tab per device; old install pages forward to it"`

### Task 5: Book images at deploy, book page

**Files:**
- Create: `book.html`
- Modify: `tools/site.py` (`book` subcommand), `tests/test_site.py`, `deploy-s3.sh`, `tests/site-check.js`

**Interfaces:**
- Consumes: `facts['snapshot']`, `facts['book_url']`, `facts['plates']`.
- Produces:
  - `site.make_book_images(root: str, kit: str, facts: dict) -> list[str]` writes `book/<n>.jpg` (≤ 1000 px longest
    side) and `book/<n>-sm.jpg` (≤ 480 px) for each snapshot plate, `<n>` = plate number without leading zeros;
    returns written paths; returns `[]` and prints `book: kit not found, skipping` when `kit` is missing.
  - `book/cover.jpg` from `BunkerBot_Local_Kit/plate/out/Cover_full.png` (front half only).
  - HTML contract for pages that show book art: `<img class="book-art" src="book/<n>-sm.jpg" alt="…" onerror="this.closest('.sheet').classList.add('sheet--empty')">`.

- [ ] **Step 1: Failing tests**

```python
def test_book_images_skip_without_kit(self):          # Review Focus 3
    self.assertEqual(site.make_book_images(TMP, '/nonexistent', FACTS), [])
def test_book_images_from_kit(self):
    paths = site.make_book_images(TMP, FAKE_KIT, {'snapshot': ['Plate11_Car_Power_Station']})
    self.assertIn(os.path.join(TMP, 'book', '11.jpg'), paths)
    self.assertLessEqual(max(image_size(os.path.join(TMP, 'book', '11.jpg'))), 1000)
```
`FAKE_KIT` is a temp dir with `plate/out/Plate11_Car_Power_Station.png` made by `sips` from any PNG in the repo.

site-check additions:
```js
/* ── 9. Book page ── */
if (!/\.sheet--empty/.test(read('assets/css/style.css'))) fail('book', 'no placeholder style for missing book art');
if (/© [^<]*all rights reserved/i.test(read('book.html')) === false) fail('book', 'book.html must state the image copyright');
```

- [ ] **Step 2: Run, expect FAIL** — `python3 -m unittest tests.test_site -v` and `node tests/site-check.js --static`.

- [ ] **Step 3: Implement**

`make_book_images` uses `sips -Z <px> -s format jpeg -s formatOptions 82`. `deploy-s3.sh`: before step 1 run
`python3 tools/site.py && python3 tools/site.py book` (the `book/` folder then goes up with the normal sync; it is
gitignored and excluded from packages). `book.html`: hero with `book/cover.jpg` and "Bunker Bot's Logbook.
<span data-fact="plates">174</span> illustrated plates for UK households."; six `.sheet` plates (tap opens the
1000 px version in a `<dialog>`); buy button text "Coming soon" (disabled) when `book_url` is empty, else "Buy on
Amazon" linking to it — written by `site.py` into a `site:buy` block; the QR line; the copyright line.

- [ ] **Step 4: Run, expect PASS** — unit tests OK; `python3 tools/site.py book` writes 6 + 6 + 1 files;
  `node tests/site-check.js --static` 0 failures; screenshot `book.html` 1280/390 with and without `book/` present.

- [ ] **Step 5: Commit** — `git commit -m "Book page; book images made at deploy, never committed"`

### Task 6: Home page

**Files:**
- Rewrite: `home.html`
- Create: `assets/home-answers.json`, `assets/js/home.js`
- Modify: `tests/site-check.js`, `sw.js` (precache `home.js` and `home-answers.json`)

**Interfaces:**
- Consumes: header/footer, `.sheet`/`.tape`, book image contract (Task 5), install commands (Task 3), shelves list
  (Task 8 defines the same eight names; use them verbatim: Water & food · First aid · Power & heat · Home & shelter ·
  Comms & navigation · Growing & animals · Disasters · Making & mending).
- Produces: `assets/home-answers.json` = `[{ "q": str, "answer": str, "cites": [{ "book": str, "page": int }], "model": str, "recorded": "YYYY-MM-DD" }]`, exactly 3 items.

- [ ] **Step 1: Failing checks**

```js
/* ── 10. Home page ── */
{
  const h = read('home.html');
  for (const id of ['what','try','install','inside','book','honest']) if (!idsIn(h).has(id)) fail('home', `home.html has no #${id}`);
  if (!h.includes('The survival library that works with the internet off.')) fail('home', 'hero H1 text changed');
  const a = JSON.parse(read('assets/home-answers.json'));
  if (a.length !== 3 || a.some(x => !x.cites.length || !x.model || !x.recorded)) fail('home', 'home-answers.json needs 3 recorded answers with citations');
}
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Record answers**

Start local Ollama and the guide (`python3 -m http.server 8765`), open `index.html`, ask Bunker Bot each question
(start with: "How do I make water safe to drink?", "The power's been off for three days. What first?", "How do I stop
heavy bleeding?") and save its exact reply and citations into `assets/home-answers.json` with the model name and date.
Drive it with Playwright or copy by hand; never edit the answer text. If an answer has no citation or is wrong, pick a
different question and note it in the ledger.

- [ ] **Step 4: Build `home.html`** to the spec's seven sections, exact hero copy:
  H1 "The survival library that works with the internet off."; lede "Free for UK homes. <span data-fact="sections">59</span>
  guides, <span data-fact="books">33</span> reference books, offline maps, and a small AI that answers from them and
  shows you the page."; buttons "Install it free" (→ `install.html`) and "Watch it answer" (→ `#try`). `#try` chips play
  answers from the JSON in `home.js` (typed out at most 40 chars/frame, instantly under reduced motion) with the line
  "Recorded offline. Medical answers are not checked by a clinician." `#honest`: two sentences drafted for the owner's
  approval (ask in the moment; no name until given) plus the medical caveat with 999 / 111. No eyebrows, no emoji, no
  count-ups, no reveal. Art: two `.sheet` plates in the hero from `book/` with the placeholder contract.

- [ ] **Step 5: Run, expect PASS**; screenshots 1280/390; owner approves the `#honest` wording before commit.

- [ ] **Step 6: Commit** — `git commit -m "New home page: what it is, what it does, install, inside, the book"`

### Task 7: About page

**Files:** Rewrite `about.html`; modify `tests/site-check.js`.

- [ ] **Step 1: Failing check** — `about.html` contains `id="tinkerers"` linking `changelog.html` and
  `bunker-bot-prompt.html`, contains "TRADETRACKHQ", and its medical caveat appears before the first `<h2>`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** — who makes it and why (owner's words or a draft for approval, no name until given),
  medical review status (AI-assisted, not yet reviewed by a clinician), licence with the book-image carve-out, support
  line, `#tinkerers` (changelog, system prompt). Remove changelog and prompt links from any other navigation.
- [ ] **Step 4: Run, expect PASS**; screenshot.
- [ ] **Step 5: Commit** — `git commit -m "About: who makes it, honest medical status, for tinkerers"`

### Task 8: Library — reading app home and shelves

**Files:** Modify `index.html`, `assets/js/app.js`, `tests/site-check.js`.

**Interfaces:**
- Produces: `NAV_PAGES` entries keep `{id, href, icon, label}`; `section` values become exactly the eight shelf names
  (Task 6 list) plus a final "British regions" group holding `regions.html` and the five `region-*.html` pages. Prev/Next
  order follows the new order (site-check's existing browser check enforces it).

- [ ] **Step 1: Failing checks**

```js
/* ── 11. Shelves ── */
{
  const app = read('assets/js/app.js');
  const shelves = [...app.matchAll(/section: '([^']+)'/g)].map(m => m[1]);
  const want = ['Water & food','First aid','Power & heat','Home & shelter','Comms & navigation','Growing & animals','Disasters','Making & mending','British regions'];
  if (JSON.stringify(shelves) !== JSON.stringify(want)) fail('shelves', `sidebar groups are ${shelves.join(', ')}`);
  const hrefs = [...app.matchAll(/href: '(sections\/[^']+)'/g)].map(m => m[1]);
  for (const s of sectionPages) if (hrefs.filter(h => h === s).length !== 1) fail('shelves', `${s} must be on exactly one shelf`);
}
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Propose the 59→8 mapping to the owner** (a table in chat), adjust, then implement. In `index.html`:
  remove the hero block and its four buttons; open on search plus the shelves grid (eight shelf rows, not 59 equal
  cards); render the "Preparedness status" block only when `localStorage` holds gear-checklist data (wrap reads in
  try/catch). Add one "Print" entry to the Library that links the four print pages (`cards.html`,
  `quick-reference.html`, `print-essentials.html`, `index-print.html`); remove them from other navigation.
- [ ] **Step 4: Run, expect PASS** (static and browser: Prev/Next, search, emergency mode); screenshots all three modes.
- [ ] **Step 5: Commit** — `git commit -m "Library: eight shelves, search first, no empty dashboard"`

### Task 9: Clean-up pass across every page (`tools/deslop.py`)

**Files:** Create `tools/deslop.py`, `tests/test_deslop.py`; modify all pages (via the script), `tests/site-check.js`.

**Interfaces:**
- Consumes: `svgIcon` keys (Task 2).
- Produces: `deslop.clean(html: str, page: str) -> str`; CLI `python3 tools/deslop.py` prints `N of M pages changed`.
  `EMOJI_ICON = {'⚠️': 'warning', 'ℹ️': 'info', '📅': 'calendar', '⏱️': 'clock', '📖': 'book', '🖨️': 'print', '🤖': 'bot', …}`;
  an emoji with no mapping is removed (with a trailing space). Inline SVG is written directly (same markup as `svgIcon`),
  not a JS call, so pages stay correct without JS.

- [ ] **Step 1: Failing tests**

```python
def test_callout_emoji_becomes_svg(self):
    out = deslop.clean('<span class="callout-icon">⚠️</span>', 'x.html')
    self.assertIn('<svg class="bb-ico"', out); self.assertNotIn('⚠', out)
def test_unknown_emoji_removed(self):
    self.assertEqual(deslop.clean('<p>🦙 Ollama</p>', 'x.html'), '<p>Ollama</p>')
def test_reveal_class_removed(self):
    self.assertEqual(deslop.clean('<section class="reveal card">', 'x.html'), '<section class="card">')
def test_allowed_marks_kept(self):
    self.assertEqual(deslop.clean('<p>✓ done → next</p>', 'x.html'), '<p>✓ done → next</p>')
def test_scripts_untouched(self):
    s = '<script>const a="⚠️";</script>'
    self.assertEqual(deslop.clean(s, 'x.html'), s)
def test_idempotent(self):
    once = deslop.clean(SAMPLE, 'x.html'); self.assertEqual(deslop.clean(once, 'x.html'), once)
```
Browser check in `tests/site-check.js`: for every page, `document.body.innerText` (after load, so JS-inserted text
counts) has no `\p{Extended_Pictographic}` except ✓ ✗ © ® ™; and no element with `class~="reveal"` or `data-count`.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement and run** `python3 tools/deslop.py`; then fix by hand what the script can't: emoji inside
  JS data (`assets/js/*.js` strings rendered into pages, e.g. `tools.html` headings, `offline.html` list, search
  results), caps-tracked eyebrow labels (replace with sentence-case headings or remove), the fake terminal and count-up
  markup in any remaining page, the "33BUNDLED BOOKS" badge.
- [ ] **Step 4: Run, expect PASS** (unit, static, browser); spot-screenshot 6 pages.
- [ ] **Step 5: Commit** — `git commit -m "Remove emoji icons, reveal and count-up markup across the site"`

### Task 10: UK pass and page fixes

**Files:** Modify `index.html` (quick reference), `quick-reference.html`, `cards.html`, `print-essentials.html`,
`index-print.html`, `literature.html`, `maps.html`, `sections/medical.html` and any section whose "If this is happening
now" block loads faded, `tests/site-check.js`.

- [ ] **Step 1: Failing checks** — static: none of the pages above contains `NOAA`, `gallon`, `/lb`, ` lb `,
  `110lb`, `pip3 install pypdf`, `Parsing index`, `Books obtained`; every `<img>` in `literature.html` and `maps.html`
  has non-empty `alt`; in `sections/medical.html` the `callout-danger` caveat is the first element after the section
  header. Browser: the "If this is happening now" block on `sections/medical.html` has computed opacity 1 at load.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** — units to litres/grams/kg/gsm with the same values converted (1 US gal = 3.785 L, 1 lb =
  453.6 g; "8 drops bleach per gallon" → "2 drops per litre" only if the source guidance says so for UK bleach; otherwise
  state the UK source's figure and cite it); NOAA → Met Office warnings and BBC local radio; literature internals removed,
  bundled vs recommended marked; maps lede "Zoom into your area with no signal." No other guidance wording changes.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `git commit -m "UK units and sources; literature and maps fixes; medical caveat first"`

### Task 11: Release check and deploy (approval gates)

**Files:** Modify `sw.js` (final `CACHE` bump), `infra/cloudformation.yaml` (`DefaultRootObject: home.html`), ledger.

- [ ] **Step 1: Full verification**

Run: `python3 tools/site.py && python3 tools/seo.py && python3 -m unittest discover -s tests -p 'test_*.py' && sh tests/test_installers.sh && node tests/site-check.js --static && (python3 -m http.server 8765 >/dev/null 2>&1 &) && node tests/site-check.js`
Expected: every suite passes. Screenshot home, install, book, about, index, three topic pages at 1280 and 390, light
sanity check of all three display modes; read every screenshot.

- [ ] **Step 2: Package check** — `sh build-packages.sh` into a temp out dir; `unzip -l` shows 0 entries under
  `BunkerBot_Local_Kit/` and `book/`; `sh verify.sh` passes inside the extracted Standard package.

- [ ] **Step 3: Ask the owner** for "commit and push it" (survivalai and kit), deploy approval, and separately the
  CloudFront root change. Do none of these without the words.

- [ ] **Step 4: Deploy** — `sh deploy-s3.sh`; then, if approved, update `DefaultRootObject` (stack `last-light` if it
  manages distribution `E2TWEH1MH02M65`; confirm with `aws cloudformation describe-stack-resources --stack-name
  last-light`; otherwise `aws cloudfront update-distribution`), and invalidate `/*`.

- [ ] **Step 5: Live check** — `curl` `/`, `/install.html`, `/book.html`, `/book/11.jpg`, `/p/61`, `/download.html`
  (forwards); `/BunkerBot_Local_Kit/README.md` is 403; open `/` at 390 px and read the screenshot.

---

## Not in this plan: when the book goes live

The book is a separate track in its own private repo (more varied 3D figures are in progress there). When it is listed:
1. Set `book_url` in `assets/facts.json` and redeploy (Task 5 already switches the button).
2. QR pages: add a slim site header and a "Back to the book" link in `BunkerBot_Local_Kit/plate/tools/make_qr_pages.py`.
3. Check every QR page's link lands on a real site page (some forward to `/tools.html` and `/sections/*.html`) and
   add that check to `tests/site-check.js` (skipped when the kit is absent).
4. Refresh the book-page snapshot if better plates exist by then.
