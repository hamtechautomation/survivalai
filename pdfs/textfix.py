#!/usr/bin/env python3
"""
textfix.py — known text-layer errors in a bundled PDF, fixed at extract time.

Where There Is No Dentist's text layer renders the fraction glyphs ½ and ¼ as
"112" and "114" ("Children under 25 kg. should take 112 as much", "take 112
tablet, … 114 tablet"); models then repeated "112 as much as an adult".
Checked against the page images (pp.18, 97, 98, 127 of the PDF). Note "taken
13 times" on p.97 is correct (1 first dose + 12 doses).

extract.py applies these per file. To patch an existing index in place:
    python3 pdfs/textfix.py          # fixes search/pdf-chunks.json, prints changed rows
    python3 pdfs/embed.py --rows N,N  # re-embeds just those rows
"""
import json, os, re, sys

_UNIT = r'(?=\s+(?:as much|the first dose|cups?|tins?|tablets?|teaspoons?|capsules?|liters?|litres?)\b)'
_DENTIST = [
    (re.compile(r'\b(\d) 112' + _UNIT), r'\1 1/2'),    # "1 112 tablet", "3 112 cups" → 1 1/2, 3 1/2
    (re.compile(r'\b112' + _UNIT), '1/2'),              # "112 as much", "112 cup"     → 1/2
    (re.compile(r'\b114' + _UNIT), '1/4'),              # "114 tablet"                 → 1/4
    (re.compile(r'\b1 12(?= cups?\b)'), '1/2'),          # "1 12 cup of water"          → 1/2 (p.18)
]
FIXES = {'where-there-is-no-dentist.pdf': _DENTIST}
SOURCES = {'where-there-is-no-dentist.pdf': 'Where There Is No Dentist (Hesperian)'}


def fix(filename, text):
    for pat, rep in FIXES.get(filename, []):
        text = pat.sub(rep, text)
    return text


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, '..', 'search', 'pdf-chunks.json')
    data = json.load(open(path, encoding='utf-8'))
    changed = []
    for fn, title in SOURCES.items():
        for i, c in enumerate(data['chunks']):
            if c['s'] == title:
                t = fix(fn, c['t'])
                if t != c['t']:
                    c['t'] = t
                    changed.append(i)
    if changed:
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(','.join(map(str, changed)) if changed else 'nothing to fix', file=sys.stdout)
