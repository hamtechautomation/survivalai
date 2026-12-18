#!/usr/bin/env python3
"""Shared page furniture and site-wide facts, stamped into every page.

    python3 tools/site.py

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
PLAIN = {'404.html', 'home.html', 'index-print.html', 'install.html',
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
    out = ['', '<header class="site-header%s">' % ('' if app else ' site-header--plain')]
    if app:
        out.append('  <button id="menu-toggle" class="btn-icon" aria-label="Toggle navigation">%s</button>' % icon('menu'))
    out += [
        '  <a class="wordmark" href="%s/">Bunker Bot</a>' % SITE,
        '  <nav class="site-nav" aria-label="Site">',
        '    <a href="%s/#what">What it does</a>' % SITE,
        '    <a href="%s/install.html">Install</a>' % SITE,
        '    <a href="%sindex.html"%s>Library</a>' % (p, lib),
        '    <a href="%s/book.html">The book</a>' % SITE,
        '  </nav>',
        '  <div class="header-actions">',
        '    <a href="%sindex.html#sos" class="btn btn-sm sos-btn no-print" aria-label="Emergency: step-by-step first aid">%s'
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
        '    <p class="footer-note">Payments show as TRADETRACKHQ, the company behind Bunker Bot.</p>',
        '    <p class="footer-meta"><a href="%s">Licence CC BY-SA 4.0</a>, except the book&rsquo;s images '
        '(&copy; the author, all rights reserved) &middot; v<span data-fact="version"></span> &middot; '
        '<span data-fact="release_date"></span></p>' % LICENCE,
        '  </div>',
        '</footer>',
        '',
    ])


# name -> function(page, facts) -> html body for that block. Later tasks add more (buy).
BLOCKS = {
    'header': lambda page, facts: header_html(page),
    'footer': footer_html,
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


def fill_facts(html, facts):
    def sub(m):
        return '%s%s</span>' % (m.group(1), facts[m.group(2)])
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


if __name__ == '__main__':
    facts = load_facts(ROOT)
    ps = pages(ROOT)
    changed = [p for p in ps if process(ROOT, p, facts)]
    print('%d of %d pages updated' % (len(changed), len(ps)))
