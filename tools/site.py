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

# name -> function(page, facts) -> html body for that block. Later tasks add header/footer/buy.
BLOCKS = {}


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
