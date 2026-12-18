#!/usr/bin/env python3
"""Clean-up pass: no emoji used as icons, no scroll-reveal class.

    python3 tools/deslop.py        prints "N of M pages changed"

Emoji in page text become the inline SVG line icon of the same meaning (the markup assets/js/icons.js
`svgIcon` makes, written straight into the HTML so pages work without JS). An emoji with no icon is
removed together with the space after it. Allowed marks are kept: check, cross, (c), (R), TM, arrows, middle dot, dash.
Never touched: <script>, <style>, comments and the blocks tools/site.py regenerates (site:NAME:start/end),
because site.py owns them - fix those at the source in tools/site.py.
Idempotent: a second run changes nothing.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Extended_Pictographic code points, less the allowed marks (generated from the Unicode data in Node).
_RANGES = (
    (0x203c, 0x203c), (0x2049, 0x2049), (0x2139, 0x2139), (0x2194, 0x2199), (0x21a9, 0x21aa), (0x231a, 0x231b),
    (0x2328, 0x2328), (0x23cf, 0x23cf), (0x23e9, 0x23f3), (0x23f8, 0x23fa), (0x24c2, 0x24c2), (0x25aa, 0x25ab),
    (0x25b6, 0x25b6), (0x25c0, 0x25c0), (0x25fb, 0x25fe), (0x2600, 0x2604), (0x260e, 0x260e), (0x2611, 0x2611),
    (0x2614, 0x2615), (0x2618, 0x2618), (0x261d, 0x261d), (0x2620, 0x2620), (0x2622, 0x2623), (0x2626, 0x2626),
    (0x262a, 0x262a), (0x262e, 0x262f), (0x2638, 0x263a), (0x2640, 0x2640), (0x2642, 0x2642), (0x2648, 0x2653),
    (0x265f, 0x2660), (0x2663, 0x2663), (0x2665, 0x2666), (0x2668, 0x2668), (0x267b, 0x267b), (0x267e, 0x267f),
    (0x2692, 0x2697), (0x2699, 0x2699), (0x269b, 0x269c), (0x26a0, 0x26a1), (0x26a7, 0x26a7), (0x26aa, 0x26ab),
    (0x26b0, 0x26b1), (0x26bd, 0x26be), (0x26c4, 0x26c5), (0x26c8, 0x26c8), (0x26ce, 0x26cf), (0x26d1, 0x26d1),
    (0x26d3, 0x26d4), (0x26e9, 0x26ea), (0x26f0, 0x26f5), (0x26f7, 0x26fa), (0x26fd, 0x26fd), (0x2702, 0x2702),
    (0x2705, 0x2705), (0x2708, 0x270d), (0x270f, 0x270f), (0x2712, 0x2712), (0x2714, 0x2714), (0x2716, 0x2716),
    (0x271d, 0x271d), (0x2721, 0x2721), (0x2728, 0x2728), (0x2733, 0x2734), (0x2744, 0x2744), (0x2747, 0x2747),
    (0x274c, 0x274c), (0x274e, 0x274e), (0x2753, 0x2755), (0x2757, 0x2757), (0x2763, 0x2764), (0x2795, 0x2797),
    (0x27a1, 0x27a1), (0x27b0, 0x27b0), (0x27bf, 0x27bf), (0x2934, 0x2935), (0x2b05, 0x2b07), (0x2b1b, 0x2b1c),
    (0x2b50, 0x2b50), (0x2b55, 0x2b55), (0x3030, 0x3030), (0x303d, 0x303d), (0x3297, 0x3297), (0x3299, 0x3299),
    (0x1f004, 0x1f004), (0x1f02c, 0x1f02f), (0x1f094, 0x1f09f), (0x1f0af, 0x1f0b0), (0x1f0c0, 0x1f0c0), (0x1f0cf, 0x1f0d0),
    (0x1f0f6, 0x1f0ff), (0x1f170, 0x1f171), (0x1f17e, 0x1f17f), (0x1f18e, 0x1f18e), (0x1f191, 0x1f19a), (0x1f1af, 0x1f1e5),
    (0x1f201, 0x1f20f), (0x1f21a, 0x1f21a), (0x1f22f, 0x1f22f), (0x1f232, 0x1f23a), (0x1f23c, 0x1f23f), (0x1f249, 0x1f25f),
    (0x1f266, 0x1f321), (0x1f324, 0x1f393), (0x1f396, 0x1f397), (0x1f399, 0x1f39b), (0x1f39e, 0x1f3f0), (0x1f3f3, 0x1f3f5),
    (0x1f3f7, 0x1f3fa), (0x1f400, 0x1f4fd), (0x1f4ff, 0x1f53d), (0x1f549, 0x1f54e), (0x1f550, 0x1f567), (0x1f56f, 0x1f570),
    (0x1f573, 0x1f57a), (0x1f587, 0x1f587), (0x1f58a, 0x1f58d), (0x1f590, 0x1f590), (0x1f595, 0x1f596), (0x1f5a4, 0x1f5a5),
    (0x1f5a8, 0x1f5a8), (0x1f5b1, 0x1f5b2), (0x1f5bc, 0x1f5bc), (0x1f5c2, 0x1f5c4), (0x1f5d1, 0x1f5d3), (0x1f5dc, 0x1f5de),
    (0x1f5e1, 0x1f5e1), (0x1f5e3, 0x1f5e3), (0x1f5e8, 0x1f5e8), (0x1f5ef, 0x1f5ef), (0x1f5f3, 0x1f5f3), (0x1f5fa, 0x1f64f),
    (0x1f680, 0x1f6c5), (0x1f6cb, 0x1f6d2), (0x1f6d5, 0x1f6e5), (0x1f6e9, 0x1f6e9), (0x1f6eb, 0x1f6f0), (0x1f6f3, 0x1f6ff),
    (0x1f7dc, 0x1f7f0), (0x1f80c, 0x1f80f), (0x1f848, 0x1f84f), (0x1f85a, 0x1f85f), (0x1f888, 0x1f88f), (0x1f8ae, 0x1f8af),
    (0x1f8bc, 0x1f8bf), (0x1f8c2, 0x1f8cf), (0x1f8d9, 0x1f8ff), (0x1f90c, 0x1f93a), (0x1f93c, 0x1f945), (0x1f947, 0x1f9ff),
    (0x1fa58, 0x1fa5f), (0x1fa6e, 0x1faff), (0x1fc00, 0x1fffd),
)
_BASE = '[' + ''.join('\\U%08x-\\U%08x' % r for r in _RANGES) + ']'
_REGION = '[\U0001F1E6-\U0001F1FF]'
_MOD = '(?:\uFE0F|[\U0001F3FB-\U0001F3FF]|\u200d%s)' % _BASE
EMOJI = re.compile('(?:%s{2}|%s)%s*\uFE0F?' % (_REGION, _BASE, _MOD))

# emoji -> icon key (keys of assets/js/icons.js). Anything not listed is removed.
_GROUPS = {
    'warning': '\u26a0\u2622\u2623\u2620\U0001f6a8\U0001f534\U0001f7e1',
    'info': '\u2139\U0001f4a1',
    'clock': '\u23f1\u23f0\u231b\u23f3\u23f2\U0001f570',
    'calendar': '\U0001f4c5\U0001f5d3\U0001f4c6',
    'book': '\U0001f4d6\U0001f4da\U0001f4d5\U0001f4d7\U0001f4d8\U0001f4d9\U0001f4d1\U0001f4cb',
    'print': '\U0001f5a8',
    'bot': '\U0001f916',
    'search': '\U0001f50d',
    'phone': '\U0001f4de\U0001f4f1',
    'water': '\U0001f4a7\U0001f6b0\U0001f30a\U0001f327',
    'fire': '\U0001f525',
    'power': '\u26a1\U0001f50b\U0001f50c',
    'medical': '\U0001f3e5\U0001f691\U0001fa7a\U0001fa79\U0001f489\U0001f48a\U0001fa78\u2695',
    'map': '\U0001f5fa\U0001f4cd\U0001f9ed',
    'radio': '\U0001f4fb\U0001f4e1\U0001f4f6',
    'check': '\u2705\u2714\u2611\U0001f7e2',
    'cross': '\u274c\u274e\u2716\u26d4\U0001f6ab',
    'home': '\U0001f3e0\U0001f3da',
    'tool': '\U0001f527\U0001f6e0\U0001f9f0\U0001fa93',
}
EMOJI_ICON = {ch: key for key, chars in _GROUPS.items() for ch in chars}

_PATHS = None


def svg(key):
    """Same markup as svgIcon(key) in assets/js/icons.js."""
    global _PATHS
    if _PATHS is None:
        with open(os.path.join(ROOT, 'assets', 'js', 'icons.js'), encoding='utf-8') as f:
            _PATHS = dict(re.findall(r"^\s+(\w+):\s+'([^']*)'", f.read(), flags=re.M))
    return ('<svg class="bb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" '
            'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'
            '<path d="%s"/></svg>' % _PATHS[key])


_PROTECT = re.compile(r'(<script\b.*?</script>|<style\b.*?</style>)', re.S | re.I)
_BLOCK = re.compile(r'<!-- site:(\w+):start -->.*?<!-- site:\1:end -->', re.S)
_TOKEN = re.compile(r'(<!--.*?-->|<[^>]*>)', re.S)
_NO_ICON = ('title', 'option', 'textarea', 'svg')       # markup cannot go inside these
_REVEAL = re.compile(r'\s+class="\s*"')


def _text(s, icons):
    out = []
    pos = 0
    for m in EMOJI.finditer(s):
        out.append(s[pos:m.start()])
        key = EMOJI_ICON.get(m.group(0)[0])
        pos = m.end()
        if icons and key:
            out.append(svg(key))
        else:
            while pos < len(s) and s[pos] in ' \u00a0':
                pos += 1
    out.append(s[pos:])
    return ''.join(out)


def _tag(t):
    t = re.sub(EMOJI.pattern + r' ?', '', t)
    t = re.sub(r'\bclass="([^"]*)"', lambda m: 'class="%s"' % ' '.join(c for c in m.group(1).split() if c != 'reveal'), t)
    return _REVEAL.sub('', t)


# Check and cross icons carry a yes/no answer (table cells, lists), so they get a visually hidden word beside
# the aria-hidden SVG. Not for callout icons, which are decoration. Existing icons without a label get one too.
_YESNO = {'check': 'Yes', 'cross': 'No'}
_ICON_LABEL = re.compile(r'(<svg class="bb-ico"[^>]*><path d="(%s)"/></svg>)(?!<span class="sr-only">)')


def _label(s):
    paths = {None: None}
    def sub(m):
        if re.search(r'callout-icon[^>]*>\s*$', s[max(0, m.start() - 120):m.start()]):
            return m.group(0)
        return '%s<span class="sr-only">%s</span>' % (m.group(1), paths[m.group(2)])
    for key, word in _YESNO.items():
        paths[_path(key)] = word
    rx = re.compile(_ICON_LABEL.pattern % '|'.join(re.escape(p) for p in paths if p))
    return rx.sub(sub, s)


def _path(key):
    svg(key)
    return _PATHS[key]


def _clean_plain(s):
    depth = {k: 0 for k in _NO_ICON}
    out = []
    for tok in _TOKEN.split(s):
        if tok.startswith('<!--'):
            out.append(tok)
        elif tok.startswith('<') and tok.endswith('>'):
            m = re.match(r'<(/?)(\w+)', tok)
            if m and m.group(2).lower() in depth:
                depth[m.group(2).lower()] += -1 if m.group(1) else 1
                depth[m.group(2).lower()] = max(0, depth[m.group(2).lower()])
            out.append(_tag(tok))
        else:
            out.append(_text(tok, not any(depth.values())))
    return _label(''.join(out))


def clean(html, page):
    """Return html with emoji icons and the reveal class removed. `page` is only for messages/future per-page rules."""
    # Split off the protected parts: scripts, styles, comments, and whole site: blocks.
    parts = []
    pos = 0
    for b in _BLOCK.finditer(html):
        parts.append((False, html[pos:b.start()]))
        parts.append((True, b.group(0)))
        pos = b.end()
    parts.append((False, html[pos:]))
    out = []
    for protected, chunk in parts:
        if protected:
            out.append(chunk)
            continue
        for i, piece in enumerate(_PROTECT.split(chunk)):
            out.append(piece if i % 2 else _clean_plain(piece))
    return ''.join(out)


def pages(root=ROOT):
    out = sorted(f for f in os.listdir(root) if f.endswith('.html'))
    out += sorted('sections/' + f for f in os.listdir(os.path.join(root, 'sections')) if f.endswith('.html'))
    return out + ['pdfs/index.html']


def main():
    changed = 0
    todo = pages()
    for page in todo:
        path = os.path.join(ROOT, page)
        with open(path, encoding='utf-8') as f:
            src = f.read()
        new = clean(src, page)
        if new != src:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new)
            changed += 1
    print('%d of %d pages changed' % (changed, len(todo)))


if __name__ == '__main__':
    main()
