#!/usr/bin/env python3
"""Shared page furniture and site-wide facts, stamped into every page.

    python3 tools/site.py          stamp blocks and facts into every page
    python3 tools/site.py book     make book/ (web copies of the chosen plates) from the private kit

Same pattern as tools/seo.py: idempotent, run it before deploying. Two things
are managed here:

  - Marked blocks: everything between <!-- site:NAME:start --> and
    <!-- site:NAME:end --> is replaced with the output of BLOCKS[NAME].
    Pages without a marker are left alone.
  - Facts: the text of every <span data-fact="KEY">...</span> is set from
    assets/facts.json, so a number is edited in one place.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Built separately or not part of the public site (same as tools/seo.py).
SKIP = {'pdfs/index.html'}

SITE = 'https://bunkerbot.co.uk'
REPO = 'https://github.com/hamtechautomation/survivalai'
SUPPORT = 'https://buy.stripe.com/14A00lgJM72a1wNcES9Zm00'
LICENCE = 'https://creativecommons.org/licenses/by-sa/4.0/'

# Pages that do not load assets/js/app.js (no sidebar, no Bunker Bot panel): their
# header has no menu, print or Bunker Bot buttons and sits in the page flow.
# New stand-alone pages (install, book) belong here too.
PLAIN = {'404.html', 'home.html', 'index-print.html', 'install.html', 'book.html',
         'download.html', 'ai-setup.html', 'expansion.html', 'offline.html'}  # the last four forward to install.html


def prefix(page):
    """Relative path from a page back to the site root ('../' for sections/*)."""
    return '../' if page.startswith('sections/') else ''


_ICONS = None


def icon(key):
    """A line icon from assets/js/icons.js (the one icon set), as button markup."""
    global _ICONS
    if _ICONS is None:
        with open(os.path.join(ROOT, 'assets', 'js', 'icons.js'), encoding='utf-8') as f:
            _ICONS = dict(re.findall(r"^\s+(\w+):\s+'([^']*)'", f.read(), flags=re.M))
    return ('<span class="ui-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="%s"/></svg></span>' % _ICONS[key])


def header_html(page):
    p = prefix(page)
    app = page not in PLAIN
    lib = ' aria-current="page"' if page == 'index.html' else ''
    book = ' aria-current="page"' if page == 'book.html' else ''
    out = ['', '<header class="site-header%s">' % ('' if app else ' site-header--plain')]
    if app:
        out.append('  <button id="menu-toggle" class="btn-icon" aria-label="Toggle navigation">%s</button>' % icon('menu'))
    out += [
        '  <a class="wordmark" href="%s/">Bunker Bot</a>' % SITE,
        '  <nav class="site-nav" aria-label="Site">',
        '    <a href="%s/#what">What it does</a>' % SITE,
        '    <a href="%s/install.html">Install</a>' % SITE,
        '    <a href="%sindex.html"%s>Library</a>' % (p, lib),
        '    <a href="%s/book.html"%s>The book</a>' % (SITE, book),
        '  </nav>',
        '  <div class="header-actions">',
        '    <a href="%sindex.html#sos" class="btn btn-sm sos-btn no-print" aria-label="Emergency SOS: step-by-step first aid">%s'
        '<span class="sos-l-long">Emergency</span><span class="sos-l-short">SOS</span></a>' % (p, icon('warning')),
    ]
    if app:
        out += [
            '    <button type="button" onclick="window.print()" class="btn btn-sm btn-outline" data-print>%s'
            '<span class="btn-label">Print</span></button>' % icon('print'),
            '    <button type="button" id="aria-toggle" class="btn btn-sm btn-primary" title="Open Bunker Bot, the offline assistant">%s'
            '<span class="btn-label">Bunker Bot</span></button>' % icon('bot'),
        ]
    out += ['  </div>', '</header>', '']
    return '\n'.join(out)


def footer_html(page, facts):
    p = prefix(page)
    return '\n'.join([
        '',
        '<footer class="site-footer no-print">',
        '  <div class="footer-inner">',
        '    <nav class="footer-links" aria-label="About this site">',
        '      <a href="%sabout.html">About</a>' % p,
        '      <a href="%schangelog.html">Changelog</a>' % p,
        '      <a href="%s">Source on GitHub</a>' % REPO,
        '      <a href="%s">Support the project</a>' % SUPPORT,
        '    </nav>',
        '    <p class="footer-note">Payments show as HAMTECHAUTOMATION, the company behind Bunker Bot.</p>',
        '    <p class="footer-meta"><a href="%s">Licence CC BY-SA 4.0</a>, except the book&rsquo;s images '
        '(&copy; the author, all rights reserved) &middot; v<span data-fact="version"></span> &middot; '
        '<span data-fact="release_date"></span></p>' % LICENCE,
        '  </div>',
        '</footer>',
        '',
    ])


def buy_html(page, facts):
    """The book's buy button: a link once facts['book_url'] is set, a disabled "Coming soon" until then."""
    url = facts.get('book_url', '')
    if url:
        return '\n<a class="btn btn-primary buy-btn" href="%s">Buy on Amazon</a>\n' % url
    return '\n<button type="button" class="btn btn-primary buy-btn" disabled>Coming soon</button>\n'


ART_FALLBACK = 'onerror="this.closest(\'.sheet\').classList.add(\'sheet--empty\')"'
ROTATIONS = ('-2.5deg', '2deg', '1.5deg', '-3deg', '-1.5deg', '2.5deg')   # hand-placed, never more than 5deg


def plate_title(name):
    """'Plate29_Water_In_The_House' -> 'Water in the house'."""
    words = name.split('_')[1:]
    return ' '.join(words).capitalize()


def snapshot_html(page, facts):
    """The chosen plates (facts['snapshot']) as taped paper sheets; tapping one opens the larger copy."""
    out = ['']
    for i, name in enumerate(facts.get('snapshot', [])):
        n, title = plate_number(name), plate_title(name)
        out += [
            '<figure class="sheet plate" style="--rot:%s">' % ROTATIONS[i % len(ROTATIONS)],
            '  <span class="tape" aria-hidden="true"></span>',
            '  <button type="button" class="book-frame plate-open" data-full="book/%s.jpg" '
            'aria-label="Plate %s, %s: see it larger">' % (n, n, title.lower()),
            '    <img class="book-art" src="book/%s-sm.jpg" width="360" height="480" loading="lazy" '
            'alt="Plate %s from Bunker Bot&rsquo;s Logbook: %s" %s>' % (n, n, title.lower(), ART_FALLBACK),
            '    <span class="sheet-empty-label" aria-hidden="true">Plate %s</span>' % n,
            '  </button>',
            '  <figcaption>Plate %s &middot; %s</figcaption>' % (n, title),
            '</figure>',
        ]
    return '\n'.join(out) + '\n'


def _esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def _inline(s):
    s = _esc(s)
    # The model sometimes starts a warning with the emoji; the page draws it with the site's own line icon instead.
    s = re.sub('\u26a0\ufe0f?\\s*', lambda m: icon('warning') + ' ', s)
    s = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', s)
    return re.sub(r'(?<![*\w])\*([^*\n]+)\*(?![*\w])', r'<em>\1</em>', s)


def answer_markup(text):
    """Bunker Bot's reply (Markdown, as the model wrote it) as HTML: paragraphs, lists, bold. The words are not changed.
    Indented items nest inside the item above them, so a numbered list keeps its numbers around a sub-list."""
    out, items, kind, start = [], [], None, 1
    sub, sub_kind = [], None

    def end_sub():
        nonlocal sub, sub_kind
        if sub:
            items[-1] += '<%s>%s</%s>' % (sub_kind, ''.join('<li>%s</li>' % i for i in sub), sub_kind)
        sub, sub_kind = [], None

    def flush():
        nonlocal items, kind
        end_sub()
        if items:
            attr = ' start="%d"' % start if kind == 'ol' and start != 1 else ''
            out.append('<%s%s>%s</%s>' % (kind, attr, ''.join('<li>%s</li>' % i for i in items), kind))
        items, kind = [], None

    para = []

    def end_para():
        if para:
            out.append('<p>%s</p>' % '<br>'.join(_inline(l) for l in para))
            para.clear()

    for line in text.split('\n'):
        s = line.strip()
        indented = len(line) - len(line.lstrip()) >= 2
        m_ol = re.match(r'^(\d+)[.)]\s+(.*)', s)
        m_ul = re.match(r'^[-*•]\s+(.*)', s)
        if m_ol or m_ul:
            end_para()
            k = 'ol' if m_ol else 'ul'
            body = _inline(m_ol.group(2) if m_ol else m_ul.group(1))
            if indented and items:
                if sub_kind and sub_kind != k:
                    end_sub()
                sub_kind = k
                sub.append(body)
                continue
            end_sub()
            if kind and kind != k:
                flush()
            if not kind:
                start = int(m_ol.group(1)) if m_ol else 1
            kind = k
            items.append(body)
        elif not s:
            end_para()
            flush()
        else:
            flush()
            s = re.sub(r'^#{1,6}\s+(.*)', r'**\1**', s)        # a heading reads as a bold line
            para.append(s)
    end_para()
    flush()
    return ''.join(out)


MONTHS = ('January February March April May June July August September October November December').split()


# A line the site adds under a recorded answer (not part of the recording, which is never edited).
ANSWER_NOTES = {'How do I treat hypothermia?': 'In an emergency call 999. If they are not breathing, start CPR.'}


def cite_label(c):
    return '%s &middot; p.%d' % (_esc(c['book']), c['page'])


def answers_html(page, facts, answers=None):
    """The home page's "Ask it something": one chip and one recorded answer per item in assets/home-answers.json."""
    if answers is None:
        with open(os.path.join(ROOT, 'assets', 'home-answers.json'), encoding='utf-8') as f:
            answers = json.load(f)
    chips, panels = [], []
    for i, a in enumerate(answers, 1):
        chips.append('  <button type="button" class="ask-chip" aria-pressed="%s" aria-controls="ans-%d">%s</button>'
                     % ('true' if i == 1 else 'false', i, _esc(a['q'])))
        y, m, d = (int(n) for n in a['recorded'].split('-'))
        cites = ''.join(('<li><a href="pdfs/%s#page=%d">%s</a></li>' % (_esc(c['file']), c['page'], cite_label(c))
                         if c.get('file') else '<li>%s</li>' % cite_label(c)) for c in a['cites'])
        panels += [
            '<article class="ask-answer" id="ans-%d"%s aria-label="Bunker Bot&rsquo;s answer">' % (i, '' if i == 1 else ' hidden'),
            '  <p class="ask-q">%s</p>' % _esc(a['q']),
            '  <div class="ask-text">%s</div>' % answer_markup(a['answer']),
        ] + (['  <p class="ask-after">%s</p>' % _esc(ANSWER_NOTES[a['q']])] if a['q'] in ANSWER_NOTES else []) + [
            '  <ul class="ask-cites" aria-label="Sources it used">%s</ul>' % cites,
            '  <p class="ask-meta">Recorded %d %s %d with %s</p>' % (d, MONTHS[m - 1], y, _esc(a['model'])),
            '</article>',
        ]
    return '\n'.join(['', '<div class="ask-chips" role="group" aria-label="Questions to ask">'] + chips + ['</div>',
                      '<div class="ask-panel">'] + panels + ['</div>', ''])


# ── The Library's shelves, read from NAV_PAGES in assets/js/app.js (the one list of pages and shelves) ──

def nav_shelves(root=ROOT):
    """[(shelf name, [(href, label), ...]), ...] in NAV_PAGES order. Entries before the first `section:` (Home and
    the tools) are not on a shelf and are left out."""
    with open(os.path.join(root, 'assets', 'js', 'app.js'), encoding='utf-8') as f:
        src = f.read()
    start = src.index('const NAV_PAGES = [')
    body = src[start:src.index('];', start)]
    shelves = []
    for line in body.split('\n'):
        href = re.search(r"href: '([^']+)'", line)
        if not href:
            continue
        section = re.search(r"section: '([^']+)'", line)
        if section:
            shelves.append((section.group(1), []))
        if shelves:
            shelves[-1][1].append((href.group(1), re.search(r"label: '([^']+)'", line).group(1)))
    return shelves


def shelf_key(name):
    """'Water & food' -> 'shelf_water_food', the facts key for that shelf's guide count."""
    return 'shelf_' + re.sub(r'[^a-z]+', '_', name.lower()).strip('_')


def shelf_facts(root=ROOT):
    """{'shelf_water_food': 5, ...}: how many guides each shelf holds, so pages can show it with data-fact spans."""
    return {shelf_key(name): len(items) for name, items in nav_shelves(root)}


def shelves_html(page, facts, shelves=None):
    """index.html's shelves: one row per shelf (name, count, its guides as links), in NAV_PAGES order."""
    if shelves is None:
        shelves = nav_shelves()
    p = prefix(page)
    out = ['']
    for name, items in shelves:
        sid = shelf_key(name).replace('_', '-')
        out += [
            '<section class="lib-shelf" id="%s" aria-labelledby="%s-h">' % (sid, sid),
            '  <div class="lib-shelf-head"><h2 id="%s-h">%s</h2><span class="lib-shelf-count"><span data-fact="%s">%d</span> guides'
            '</span></div>' % (sid, _esc(name), shelf_key(name), len(items)),
            '  <ul class="lib-shelf-list">',
        ]
        out += ['    <li><a href="%s%s">%s</a></li>' % (p, href, _esc(label)) for href, label in items]
        out += ['  </ul>', '</section>']
    return '\n'.join(out) + '\n'


# name -> function(page, facts) -> html body for that block.
BLOCKS = {
    'header': lambda page, facts: header_html(page),
    'footer': footer_html,
    'buy': buy_html,
    'snapshot': snapshot_html,
    'answers': answers_html,
    'shelves': shelves_html,
}


def load_facts(root):
    with open(os.path.join(root, 'assets', 'facts.json'), encoding='utf-8') as f:
        return json.load(f)


def replace_block(html, name, body):
    start = '<!-- site:%s:start -->' % name
    end = '<!-- site:%s:end -->' % name
    if html.count(start) != 1 or html.count(end) != 1:
        raise ValueError('site:%s markers: expected exactly one start and one end, found %d and %d'
                         % (name, html.count(start), html.count(end)))
    i = html.index(start) + len(start)
    j = html.index(end)
    if j < i:
        raise ValueError('site:%s end marker comes before start marker' % name)
    return html[:i] + body + html[j:]


def display_fact(key, value):
    """How a fact reads on a page. Dates stay ISO in facts.json and show as "23 November 2026"."""
    if key.endswith('_date') and value:
        y, m, d = (int(n) for n in str(value).split('-'))
        return '%d %s %d' % (d, MONTHS[m - 1], y)
    return value


def fill_facts(html, facts):
    def sub(m):
        return '%s%s</span>' % (m.group(1), display_fact(m.group(2), facts[m.group(2)]))
    return re.sub(r'(<span data-fact="([^"]+)">).*?</span>', sub, html, flags=re.S)


def process_html(html, page, facts):
    for name, fn in BLOCKS.items():
        if '<!-- site:%s:start -->' % name in html:
            html = replace_block(html, name, fn(page, facts))
    return fill_facts(html, facts)


def pages(root):
    out = sorted(f for f in os.listdir(root) if f.endswith('.html'))
    out += sorted('sections/' + f for f in os.listdir(os.path.join(root, 'sections')) if f.endswith('.html'))
    return [p for p in out if p not in SKIP]


def process(root, page, facts):
    path = os.path.join(root, page)
    with open(path, encoding='utf-8') as f:
        src = f.read()
    out = process_html(src, page, facts)
    if out != src:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(out)
        return True
    return False


# ── Book art, made at deploy ──────────────────────────────────────────────────
# The book (Bunker Bot's Logbook) is private and its images are all rights reserved, so they are never committed
# here or put in packages. `site.py book` writes web-sized copies of the chosen plates into book/ (gitignored,
# excluded from packages) and deploy-s3.sh uploads them. A clone without the kit gets no book/ and the pages
# show a plain placeholder instead.
KIT = os.path.join(ROOT, 'BunkerBot_Local_Kit')
BIG, SMALL = 1000, 480          # longest side: enlarged view, sheet on the page
# The cover PNG is the whole KDP wrap (bleed, back, spine, front, bleed). Trim 8.25 x 11 in, 0.125 in bleed
# (BunkerBot_Local_Kit/plate/cover.py). The front board is cut from the right-hand edge using those
# proportions, so it does not depend on the spine width, which changes with the page count.
TRIM_W, TRIM_H, BLEED = 8.25, 11.0, 0.125


def _sips(args):
    subprocess.run(['sips'] + args, capture_output=True, check=True)


def _jpeg(src, dest, px):
    _sips(['-Z', str(px), '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', src, '--out', dest])


def _size(path):
    out = subprocess.run(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', path],
                         capture_output=True, text=True, check=True).stdout
    return tuple(int(n) for n in re.findall(r'pixel(?:Width|Height): (\d+)', out))


def plate_number(name):
    """'Plate11_Car_Power_Station' -> '11' (digits in the name, no leading zeros)."""
    return str(int(re.search(r'\d+', name).group()))


def make_book_images(root, kit, facts):
    """Write book/<n>.jpg and book/<n>-sm.jpg for each snapshot plate, and book/cover.jpg; return the paths.

    Images are made in a staging folder first. Old images in book/ are cleared (so a plate taken out of the
    snapshot doesn't stay online) only once at least one plate has been made: an empty or half-built
    plate/out must never leave book/ empty, because the deploy's sync --delete would then wipe the live images.
    """
    out_dir = os.path.join(kit, 'plate', 'out')
    if not os.path.isdir(out_dir):
        print('book: kit not found, skipping')
        return []
    stage = tempfile.mkdtemp(prefix='bunkerbot-book-')
    try:
        made, plates = [], 0
        for name in facts.get('snapshot', []):
            src = os.path.join(out_dir, name + '.png')
            if not os.path.exists(src):
                print('book: %s not in the kit, skipping' % name)
                continue
            n = plate_number(name)
            for fname, px in ((n + '.jpg', BIG), (n + '-sm.jpg', SMALL)):
                _jpeg(src, os.path.join(stage, fname), px)
                made.append(fname)
            plates += 1
        wrap = os.path.join(out_dir, 'Cover_full.png')
        if os.path.exists(wrap):
            w, h = _size(wrap)
            bleed = round(h * BLEED / (TRIM_H + 2 * BLEED))
            fh = h - 2 * bleed
            fw = round(fh * TRIM_W / TRIM_H)
            front = os.path.join(stage, 'cover-front.png')
            _sips(['-c', str(fh), str(fw), '--cropOffset', str(bleed), str(w - bleed - fw), wrap, '--out', front])
            _jpeg(front, os.path.join(stage, 'cover.jpg'), BIG)
            os.remove(front)
            made.append('cover.jpg')
        if not made:
            print('book: no images made, leaving book/ as it is')
            return []
        book = os.path.join(root, 'book')
        os.makedirs(book, exist_ok=True)
        if plates:
            for f in os.listdir(book):
                if f.endswith(('.jpg', '.png')):
                    os.remove(os.path.join(book, f))
        else:
            print('book: no plates made, keeping the plates already in book/')
        written = []
        for fname in made:
            dest = os.path.join(book, fname)
            shutil.move(os.path.join(stage, fname), dest)
            written.append(dest)
        return written
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['book']:
        made = make_book_images(ROOT, KIT, load_facts(ROOT))
        print('book: %d images written to book/' % len(made))
        sys.exit(0)
    facts = dict(load_facts(ROOT), **shelf_facts(ROOT))     # shelf counts come from NAV_PAGES, not the facts file
    ps = pages(ROOT)
    changed = [p for p in ps if process(ROOT, p, facts)]
    print('%d of %d pages updated' % (len(changed), len(ps)))
