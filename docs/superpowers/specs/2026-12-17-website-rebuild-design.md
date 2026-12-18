# bunkerbot.co.uk rebuild — design

Date: 17 December 2026. Status: draft for owner approval.
Source review: the scheduled UX review of 17 Dec 2026 (scored the site 2.2/5), held as a private artifact.

## Intent

A stranger who lands on bunkerbot.co.uk should know in five seconds what it is: **a free survival library for UK homes
that works with the internet off**. The site then walks them through the owner's order: **what it is → what it does →
how to install it → what's inside → the book**. The book's art draws people in; the content earns their trust.

Why now: the owner's verdict is that the site "looks a bit AI slop and badly laid out". The review agrees: the
root page is the reading app (180 links, four equal buttons), the site has two names, install is spread over four pages
that contradict each other, the look is a template (emoji cards, caps eyebrows, count-ups, fake terminal), and the book
appears nowhere.

## Goals

1. One clear front door at `/` in the owner's order, with one main action: **Install it free**.
2. One name everywhere: **Bunker Bot**. "The Last Light" goes from titles, headers, H1s, SEO names, zip names and the
   pixel-city label.
3. One install page with a tab per device and one command or button each.
4. A book page: a snapshot of the best plates, then a buy button.
5. The whole site in one look (owner chose "B: everything"), including the reading app (`index.html`) and all 59
   topic pages in `sections/`.
6. Every count, size, version and date comes from one facts file, so pages stop contradicting each other.

## Non-goals

- No new content topics; no rewriting of the guidance itself, apart from the UK pass on units and services (below).
- No accounts, no email capture, no server code. The site stays static on S3 and CloudFront.
- No change to how the offline AI, search, calculators, 3D scenes or region maps work.
- The region maps' look was restyled separately on 17 Dec 2026 and is kept; they only pick up the new header and footer.

## Anti-goals (a failure even if it works)

- It still reads as AI-made: emoji used as icons, a caps eyebrow over every heading, one coloured word in every headline,
  count-up stat bands, fade-up-on-scroll reveals, fake typing terminals, rows of tick badges, "No X, no Y, no catch" copy,
  heavy em dashes.
- The downloaded offline copy breaks or changes structure (people already have copies; `index.html` must stay the app).
- Any content from the private book kit is published other than the chosen sample plates, the QR landing pages and
  the cover.
- A fact or number on the site disagrees with another page.

## Constraints

- Static HTML/CSS/JS, no build step at serve time, no framework. Pages must open from a USB stick (`file://`) too.
- `index.html` stays the reading app: it is the PWA `start_url`, it is what the download packages open, and 78 pages
  link back to it.
- Service worker (`sw.js`) precaches the app; any renamed or new file must be in `PRECACHE`, and the `CACHE` version is
  bumped on every content deploy.
- `tests/site-check.js` must pass (`node tests/site-check.js`, plus `--static`). It already checks broken links,
  precache entries, the standard section layout, site-wide counts and 390 px phone fit.
- The book kit (`BunkerBot_Local_Kit/`, private repo) never goes to the public repo. Only generated sample images
  are copied into the site, by script.
- Owner rules: commit and push only on "commit and push it"; deploy only with explicit approval.
- Keep the three display modes in `app.js` (high contrast, night vision red, day) working.

## Approaches considered

1. **Rewrite shared parts in place with a script (chosen).** A new `tools/site.py`, in the same style as
   `tools/seo.py`, owns marked blocks (`<!-- site:header:start -->` … `end`) in every page: header, footer, the
   facts spans, and the book snapshot. It runs before deploy, is idempotent, and leaves plain HTML files. New front-door
   pages are written fresh; the 59 topic pages keep their content and get the new style.
   Trade-off: changing the header means running the script, which deploy already does for SEO.
2. **A template system** (content files plus a build that assembles pages). Cleaner long-term, but every page is
   rewritten into a new format, deploy and packaging change, and the topic pages' inline scripts are at risk.
3. **Header injected by JavaScript at runtime.** Ruled out: late flash of the header and pages that look broken to
   search engines and link previews.

Owner picked 1.

## Decided by the owner

- Scope: everything, not just the front door (choice B).
- Look: **A · Night field manual** (mockup shown 17 Dec). Today's near-black green and amber stay; the book's stencil
  font for headings; the book's plates and 3D figures appear as paper sheets on the dark ground, taped at the corners.
  The owner likes the home page mockup.
- Book page: show a snapshot of "the best bits" and send people to the buy link. The book is still being improved, so
  the snapshot must refresh from the kit rather than be hand-copied.
- Build approach 1.
- **Install (owner chose A):** every device's one command ends with the library *and* Bunker Bot, ready to use.
  The Mac and Windows scripts change to do this (see Install page).
- **Book art is not public code (owner: "No").** No plate, figure or robot drawing from the book is committed to
  the public repo or shipped in the download packages. Book images reach the live site only by upload at deploy, the
  same way the `/p/N` QR pages do today.

## The design

### Site map

| Page | URL | Made from |
|---|---|---|
| Home | `/` (new `home.html`, set as CloudFront `DefaultRootObject`) | written fresh |
| Install | `/install.html` | merges `download.html`, `ai-setup.html`, `expansion.html`, `offline.html` |
| Library | `/index.html` (the existing app) | restyled; sidebar regrouped into shelves |
| The book | `/book.html` | new |
| About | `/about.html` | rewritten |

Old URLs keep working: `download.html`, `ai-setup.html`, `expansion.html` and `offline.html` become short pages that
redirect to the matching tab or section of `install.html` (meta refresh plus a link, since S3 has no server redirects
here). `changelog.html` and `bunker-bot-prompt.html` move out of the main navigation into About ("For tinkerers").
The four print pages (`cards`, `quick-reference`, `print-essentials`, `index-print`) are linked from one "Print" entry
in the Library.

A fixed **Emergency** button (the existing emergency card, `emergency.js`) is on every page and is the only thing that
outranks the five.

### Header and footer (every page, written by `tools/site.py`)

```
Bunker Bot   What it does   Install   Library   The book              [Emergency]  [Search]
```
On the reading app and topic pages the header keeps the app's search, display-mode and Bunker Bot buttons on the right.
Footer: About · Changelog · Source on GitHub · Support the project (one line saying TRADETRACKHQ is the owner's
company) · Licence CC BY-SA · version and date from the facts file.

### Visual language (applies to every page)

- Colours: keep the tokens in `assets/css/style.css` (`--bg-0 #070a09`, `--text-0 #eceee0`, amber `#c9a94e`/`#e8c96e`);
  add a paper token (`#f3ecdc`) for plate sheets and a tape token (amber at ~55% opacity).
- Type: **Big Shoulders Stencil** (self-hosted, OFL, from the kit's `fonts/`) for H1–H3 and the wordmark; body stays a
  readable serif or sans already self-hosted (builder's call between Bitter and Inter; no new body font). JetBrains Mono
  stays for data. Sentence case for headings; no caps-tracked eyebrows.
- Art: plates and 3D figures as paper sheets with a soft shadow and tape corners, slightly rotated (≤ 5°). At most one
  or two sheets per screen. Because book art is not public code, book images appear only on online pages (home, book,
  `/p/N`), loaded from `/book/` on the live site. Offline pages (the reading app and topic pages) use the site's own
  existing illustrations and the same paper-sheet and tape treatment, never book images.
- Remove everywhere: emoji used as icons (replace with the inline SVG line icons pattern already used in
  `assets/regions/region-map.js`, or with nothing), count-up animations, scroll-reveal (`class="reveal"`), the fake
  terminal, tick-badge rows.
- Accessibility: body text contrast ≥ 4.5:1, targets ≥ 24 px, visible focus, alt text on every image, motion off under
  `prefers-reduced-motion`.

### Home page (top to bottom)

1. **Hero:** H1 "The survival library that works with the internet off." Line: "Free for UK homes. 59 guides, 33
   reference books, offline maps, and a small AI that answers from them and shows you the page." Buttons: **Install it
   free** (primary) and **Watch it answer**. Art: two plate sheets (e.g. Plate 11 car power, Plate 61 rocket stove).
2. **What it does: "Ask it something."** Three question chips; tapping one plays a recorded real answer from Bunker
   Bot with its citation shown (book and page). Answers are recorded from the real local Bunker Bot, not written by hand,
   with the line "Recorded offline. Medical answers are not checked by a clinician." *(Builder's call how to capture;
   if Bunker Bot can't give a good cited answer to a question, choose another question rather than edit the answer.)*
3. **Three things it does:** Read · Ask · Find your way. Three wide rows with real screenshots, not cards.
4. **Install:** device tabs with one command and a Copy button, linking to the full install page.
5. **What's inside:** the eight shelves with a count and one example each, and the drawn bookshelf from
   `literature.html`.
6. **The book:** one full-width plate, two lines, **See inside** and the buy button.
7. **Honest bit:** two sentences in the owner's voice, drafted by the builder for the owner to approve, shown without a
   name until the owner adds one; and the medical caveat with 999 / 111.

### Install page

Tabs: **Mac · Windows · Raspberry Pi / Linux · Phone · USB stick**. Each tab: one command (or one button for phone and
USB), a Copy button, what it downloads and how big (from the facts file), and what happens after. "Add more"
(Wikipedia, extra books, the expansion library) and "Advanced" (manual Ollama, llamafile, CORS, model choice) sit at the
bottom, collapsed. Remove the claims "No install, no setup" and "2-minute setup".

Every command ends in the same place: the Standard library on disk, Ollama with a model sized for the machine, and
Bunker Bot opening in the browser. That changes two scripts:
- `mac-setup.sh`: the default (no flag) downloads and unpacks the Standard package, installs Ollama and a model, and
  opens the guide. The ~300 GB Wikipedia/Gutenberg download is no longer part of the default; it moves to an opt-in
  flag listed under "Add more". `--ai-only` keeps working for people who already have the library.
- `windows-setup.ps1`: also downloads and unpacks the Standard package and opens the guide after installing Ollama.
  The tab explains in one line why PowerShell asks permission.
- `pi-setup.sh` already does this; only its wording and sizes are checked.
These scripts are run straight from GitHub `main` by the public one-liners, so they change in a release of their
own, tested on each platform (or the closest available), before the install page that describes them goes live.
"What it downloads and how big" comes from the facts file: the Standard package size plus the model size range.

### Library (the reading app, `index.html`) and the 59 topic pages

- The root page's hero and four-button row go; the app opens on search plus the shelves.
- Remove the empty "Preparedness status" block for first-time visitors (show it only once the gear checklist has data).
- Sidebar (`NAV_PAGES` in `assets/js/app.js`) regrouped into **8 shelves**: Water & food · First aid · Power & heat ·
  Home & shelter · Comms & navigation · Growing & animals · Disasters · Making & mending. Every one of the 59 sections
  goes on exactly one shelf; the region pages sit together under one "British regions" entry. *(Builder proposes the
  mapping; owner checks it.)*
- Topic pages keep their content and layout class (`site-check.js` checks it) and get the new type, colours and
  header. On long pages (e.g. `sections/medical.html`, 95,000 px on a phone) the medical caveat moves to the top and the
  "If this is happening now" block loads fully visible. Splitting long pages is out of scope.
- `literature.html`: remove maintainer internals ("Parsing index…", the `pip3 install pypdf` instructions, the
  "Books obtained 0 / 60" tracker), add alt text to all book images, fix the "33BUNDLED BOOKS" badge, and mark which
  books are bundled and which are recommended to buy.
- `maps.html`: lead with what it does for a person, not "pmtiles".

### The book page

- Hero: the cover and one line: "Bunker Bot's Logbook. 174 illustrated plates for UK households."
- **Snapshot:** about six of the best plates as taped paper sheets; tap to see one larger. The owner picks which
  (builder proposes six). Plus one or two 3D figures.
- **Buy button** reading **Coming soon** while there's no link; the link lives in the facts file (`book_url`). When it
  is set, the button reads "Buy on Amazon" and points there on the next deploy. No email capture.
- A line on the QR codes: "Every plate has a QR code that opens its guide here." The `/p/N` QR landing pages get the
  new header and a link back to the book page.
- Snapshot images are produced at deploy from the kit's latest output (`BunkerBot_Local_Kit/plate/out/PlateNN_*.png`),
  resized for the web (longest side ≤ 1000 px for the enlarged view, smaller for the sheets) and uploaded to
  `s3://<bucket>/book/` by `deploy-s3.sh`, next to the existing `/p/N` step. They are never written into the repo
  (`book/` is gitignored and excluded from packages). Re-deploying after a book change refreshes them. The list of chosen
  plates lives in the facts file. Without the kit (a clone of the public repo), pages show a plain placeholder.
- The book page and footer say the book's images are © the owner, all rights reserved, and not covered by the site's
  CC BY-SA licence; `LICENSE` says the same.

### Facts file

`assets/facts.json`: section count, bundled book count, package sizes (Lite, Standard), version, release date, book
plate count, `book_url`, chosen snapshot plates. `tools/site.py` writes each value into marked spans
(`<span data-fact="sections">59</span>`) across pages. `site-check.js`'s existing count check reads the same file.

### UK pass

On the reading app's quick reference and the print pages: litres and grams instead of gallons and pounds, UK weather
and radio sources instead of NOAA, gsm instead of "110lb cardstock", calories per kilogram. Facts only change units or
swap a US source for the UK equivalent; no other guidance changes.

### Brand change details

- `<title>` pattern "Topic · Bunker Bot"; `tools/seo.py` `NAME` becomes "Bunker Bot".
- Zip names `last-light-survival-guide-*.zip` become `bunkerbot-*.zip` in `build-packages.sh`, with the old names kept
  as redirects on the install page for one release.
- `sw.js` cache name prefix can stay (`last-light-vN`) to avoid orphaning caches; only the number is bumped.
- README and `about.html` updated.

## Calls made while writing this up (owner to check)

- **Mockup reference.** The approved look is the "A · Night field manual" mockup from 17 Dec: dark ground
  (`#0c110f`), header with the stencil wordmark in amber and small uppercase links, a large stencil H1 at left
  (~52 px desktop), body line in serif, a solid amber primary button and an outlined secondary, and two plate sheets
  at right (one ~290 px wide rotated +3°, one ~190 px rotated −5°), each with an amber tape strip across its top
  edge and a deep shadow. The mockup file stays out of the public repo because it embeds book plates.
- **Existing `home.html` is replaced**, not tidied.
- **QR pages (`/p/N`), deferred to the book's launch (owner, 18 Dec).** They keep the book's paper look (they are where a reader of the paper book lands) and gain a
  slim site header and a "Back to the book" link. The change is made in the kit's generator (owner's own private repo),
  not by rewriting copies at deploy.
- **Header in offline copies.** Packages keep their contents. In the header, Library and the topic links stay local;
  What it does, Install and The book point to `https://bunkerbot.co.uk/...` (they need the internet anyway to install
  or buy). `site-check.js` treats those as external links.
- **Zip and folder names stay** (`last-light-survival-guide-*.zip` and the `last-light-survival-guide/` folder) for this
  release, because `pi-setup.sh`, `make-usb.sh` and existing NAS copies depend on them and GitHub `main` and the site
  deploy at different times. Only what people read changes to Bunker Bot. A rename can follow later as its own job.
- **CloudFront root change** (`DefaultRootObject` to `home.html`) is an infrastructure change; it is made only with
  the owner's approval at deploy time, in `infra/cloudformation.yaml` if that stack manages the live distribution,
  otherwise in the console.
- **Private kit kept out of packages.** `build-packages.sh` and `make-usb.sh` now exclude `BunkerBot_Local_Kit`
  (they didn't; the current zips, built 3 Nov, are clean).

## Left to the builder

- Body font choice (Bitter or Inter, no new font).
- The shelf mapping and the six snapshot plates (proposed to the owner before building pages).
- How the "Watch it answer" answers are captured.
- Exact SVG icons, spacing scale, and the sheet rotation and tape details within the rules above.
- Order of work, as long as the front door (home, install, book) ships first and the topic-page restyle follows.


## Open items, not blocking

The buy link (when the book is listed), and the owner's name for the About page and the "honest bit".
