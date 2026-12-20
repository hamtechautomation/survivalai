#!/usr/bin/env python3
"""
guides.py — index the site's own guides (sections/*.html) for Bunker Bot.

Run from anywhere, with Ollama running if you want semantic search too:
    python3 pdfs/guides.py

Output: search/guide-chunks.js, a script that sets window.BUNKER_GUIDE_INDEX:
    chunks  [{"s": guide title, "h": heading, "u": "sections/x.html#anchor", "t": text}]
    emb     base64 int8 matrix, one row per chunk (same model, prefixes and
            scale as embed.py), omitted if Ollama isn't reachable

Why: the bundled books are old US manuals and textbooks; the guides are the
site's own, current UK advice (e.g. a tourniquet straight away for
life-threatening limb bleeding, boil or chlorine-dioxide for water). Without
them in retrieval, Bunker Bot answered from a 1957 fallout chapter or a
"do not use a tourniquet" precaution. A citation names the guide and links
to the section — there is no page number to fake.

It is a .js (not .json) so it also loads from file://, where fetch() of local
files is blocked. Re-run after editing a guide: unchanged passages keep their vectors, so only
edited ones are re-embedded (Ollama is needed only for those).

Zero dependencies — Python 3 standard library only.
"""
import base64, glob, hashlib, json, math, os, re, sys, urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
OUT = os.path.join(ROOT, 'search', 'guide-chunks.js')
OLLAMA = os.environ.get('OLLAMA_URL', 'http://localhost:11434')
MODEL = os.environ.get('EMBED_MODEL', 'nomic-embed-text')
SCALE, DOC_PREFIX, QUERY_PREFIX = 4.0, 'search_document: ', 'search_query: '   # as embed.py
MAX_CHARS = 1400           # a guide subsection, not a whole page: focused passages

SKIP = {'script', 'style', 'svg', 'button', 'nav', 'noscript', 'template'}
BLOCK = {'p', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'figcaption', 'dt', 'dd',
         'blockquote', 'div', 'section', 'table', 'ul', 'ol', 'br', 'summary', 'details'}
VOID = {'br', 'img', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'col', 'area', 'base', 'embed', 'track'}


class Guide(HTMLParser):
    """Collects (heading, anchor, text-line) from <main>, skipping SVG and UI."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_main = 0
        self.stack = []            # (tag, id) of open elements inside <main>
        self.heading = ''          # current h2/h3 text
        self.anchor = ''           # id of the current heading or its section
        self.cur_h = None          # collecting a heading: [tag, id, text]
        self.line = ''
        self.lines = []            # (heading, anchor, text)

    def skipping(self):
        return any(t in SKIP for t, _ in self.stack)

    def flush(self):
        t = re.sub(r'\s+', ' ', self.line).strip(' |')
        if t and self.cur_h is None:
            self.lines.append((self.heading, self.anchor, t))
        self.line = ''

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'main':
            self.in_main += 1
            return
        if not self.in_main:
            return
        if tag not in VOID:
            self.stack.append((tag, a.get('id')))
        if self.skipping():
            return
        if tag in ('td', 'th'):
            self.line += ' | '
        if tag in BLOCK:
            self.flush()
        if tag in ('h2', 'h3'):
            sec = next((i for t, i in reversed(self.stack[:-1]) if i and t in ('section', 'div', 'article')), '')
            self.cur_h = [tag, a.get('id') or sec, '']

    def handle_endtag(self, tag):
        if tag == 'main':
            self.flush()
            self.in_main = max(0, self.in_main - 1)
            return
        if not self.in_main or tag in VOID:
            return
        # pop to the matching open tag (tolerates unclosed <li>/<p>)
        for k in range(len(self.stack) - 1, -1, -1):
            if self.stack[k][0] == tag:
                popped = self.stack[k:]
                del self.stack[k:]
                break
        else:
            return
        if self.skipping() or any(t in SKIP for t, _ in popped):
            return
        if self.cur_h and tag == self.cur_h[0]:
            text = re.sub(r'\s+', ' ', self.cur_h[2]).strip()
            if text:
                self.heading, self.anchor = text, self.cur_h[1] or self.anchor
            self.cur_h = None
            self.line = ''
            return
        if tag in BLOCK:
            self.flush()

    def handle_data(self, data):
        if not self.in_main or self.skipping():
            return
        if self.cur_h is not None:
            self.cur_h[2] += data
        else:
            self.line += data


def page_title(html):
    m = re.search(r'<title>(.*?)</title>', html, re.S)
    t = m.group(1) if m else ''
    from html import unescape
    return unescape(re.sub(r'\s*·\s*Bunker Bot\s*$', '', t)).strip()


def chunk_guide(path):
    with open(path, encoding='utf-8') as f:
        html = f.read()
    title = page_title(html)
    p = Guide()
    p.feed(html)
    rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
    chunks, cur = [], None
    for heading, anchor, text in p.lines:
        if len(text) < 3:
            continue
        if cur and (cur['h'] != heading or len(cur['t']) + len(text) > MAX_CHARS):
            chunks.append(cur)
            cur = None
        if cur is None:
            cur = {'s': title, 'h': heading, 'u': rel + (('#' + anchor) if anchor else ''), 't': ''}
        cur['t'] += (' ' if cur['t'] else '') + text
    if cur:
        chunks.append(cur)
    # drop slivers (a lone "Press play" caption under a heading)
    return [c for c in chunks if len(c['t']) >= 80]


def embed(texts):
    req = urllib.request.Request(
        f'{OLLAMA}/api/embed', method='POST', headers={'Content-Type': 'application/json'},
        data=json.dumps({'model': MODEL, 'input': texts, 'truncate': True}).encode())
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.load(r)['embeddings']


def main_text(html):
    """The raw <main>…</main> of a page: what the index is built from. Its hash is
    stored per page so tests/site-check.js can spot a stale index without Python."""
    a, b = html.find('<main'), html.find('</main>')
    return html[a:b] if a >= 0 and b > a else html


def load_previous():
    """Vectors from the current guide-chunks.js, keyed by passage, for reuse."""
    try:
        with open(OUT, encoding='utf-8') as f:
            src = f.read()
        old = json.loads(src[src.index('= ') + 2:src.rindex(';')])
        if old.get('model') != MODEL or 'emb' not in old:
            return {}
        raw, d = base64.b64decode(old['emb']), old['dims']
        return {passage_key(c): raw[i * d:(i + 1) * d] for i, c in enumerate(old['chunks'])}
    except Exception:
        return {}


def passage_key(c):
    return hashlib.sha256(f"{c['s']}\x00{c['h']}\x00{c['t']}".encode()).hexdigest()


def vector(v):
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return bytes((round(max(-1.0, min(1.0, x / n * SCALE)) * 127) & 0xFF) for x in v)


def main():
    files = sorted(glob.glob(os.path.join(ROOT, 'sections', '*.html')))
    chunks = [c for f in files for c in chunk_guide(f)]
    pages = {}
    for f in files:
        with open(f, encoding='utf-8') as fh:
            pages[os.path.relpath(f, ROOT).replace(os.sep, '/')] = hashlib.sha256(main_text(fh.read()).encode()).hexdigest()[:16]
    index = {'generated': __import__('datetime').date.today().isoformat(),
             'source': 'sections/*.html',
             'hash': hashlib.sha256(json.dumps(chunks, sort_keys=True).encode()).hexdigest()[:16],
             'pages': pages,
             'chunks': chunks}
    prev = load_previous()
    todo = [i for i, c in enumerate(chunks) if passage_key(c) not in prev]
    rows = [prev.get(passage_key(c)) for c in chunks]
    try:
        if todo:
            embed(['ping'])
        for k in range(0, len(todo), 64):
            batch = todo[k:k + 64]
            for i, v in zip(batch, embed([DOC_PREFIX + f"{chunks[i]['s']}: {chunks[i]['h']}. {chunks[i]['t']}"[:2000] for i in batch])):
                rows[i] = vector(v)
        dims = len(next(r for r in rows if r))
        index.update({'model': MODEL, 'dims': dims, 'scale': SCALE, 'queryPrefix': QUERY_PREFIX,
                      'emb': base64.b64encode(b''.join(rows)).decode()})
        print(f'  embedded {len(todo)} new or changed passages, reused {len(chunks) - len(todo)}')
    except Exception as e:
        print(f'  (no embeddings: Ollama/{MODEL} not reachable at {OLLAMA}: {e}; keyword search only)')
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('/* Built by pdfs/guides.py from sections/*.html — do not edit; re-run it after changing a guide. */\n')
        f.write('window.BUNKER_GUIDE_INDEX = ')
        json.dump(index, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    print(f'✓ {os.path.relpath(OUT, ROOT)}: {len(chunks)} passages from {len(files)} guides '
          f'({os.path.getsize(OUT) / 1e6:.1f} MB{", with embeddings" if "emb" in index else ""})')


if __name__ == '__main__':
    main()
