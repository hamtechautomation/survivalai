#!/usr/bin/env python3
"""
textfix.py — known text-layer errors in a bundled PDF, fixed at extract time.

Where There Is No Dentist's text layer renders the fraction glyphs ½ and ¼ as
"112" and "114" ("Children under 25 kg. should take 112 as much", "take 112
tablet, … 114 tablet"); models then repeated "112 as much as an adult".
Checked against the page images (pp.18, 97, 98, 116, 126, 127, 142-144, 165,
175 of the PDF): p.175 "inject epinephrine: 112 ml for adults or 114 ml for
children" is 1/2 ml and 1/4 ml on the page. Note "taken 13 times" on p.97 is
correct (1 first dose + 12 doses), and "1 12" is 1/2 (not 1 1/2) on the pages.

extract.py applies these per file. To patch an existing index in place:
    python3 pdfs/textfix.py          # fixes search/pdf-chunks.json, prints changed rows
    python3 pdfs/embed.py --rows N,N  # re-embeds just those rows
"""
import json, os, re, sys

_UNIT = (r'(?=\s+(?:as much|the first dose|cups?|tins?|tablets?|tab\b|teaspoons?|capsules?|liters?|litres?'
         r'|ml\b|cm\b|a turn|of a cartridge|of the length)\b)')
_DENTIST = [
    # "rn" read for "m" in units: "112 rnl." "50 rng." "(40 rnrn x.56 rnm" → ml, mg, mm (pp.97, 126, 139)
    (re.compile(r'\brnl\b'), 'ml'),
    (re.compile(r'\brng\b'), 'mg'),
    (re.compile(r'\brnrn\b|\brnm\b'), 'mm'),
    (re.compile(r'\(Irnl=l cc\)'), '(1 ml = 1 cc)'),
    # p.126 iron dose table: the "1/2" in "1 1/2 ml." and the "100" and "1/2" in "100 mg. (1/2 tab)"
    # are lost from the text layer (read as lone page numbers); the "3-6" as a page ref.
    (re.compile(r'(over 6 years:\s+1) (ml\.\s+\(30 drops\))'), r'\1 1/2 \2'),
    (re.compile(r'(3 times a day\s+)years:(\s+1 ml\.\s+\(20 drops\)\s+daily\s+)mg\.(\s+)\(1 tab\)'),
     r"\g<1>3-6 years:\g<2>100 mg.\g<3>(1/2 tab)"),
    # p.142: "leave 1/4 ml. for the next step" lost its "1/4"; "(1/2 of a cartridge)" reads "(1 I2 of"
    (re.compile(r'\bleave ml\. for the next step'), 'leave 1/4 ml. for the next step'),
    (re.compile(r'\b1 ?I2(?= of a cartridge)'), '1/2'),
    # p.143: the ½ glyph reads "%": "Inject 1 % ml" is "Inject 1 1/2 ml"
    (re.compile(r'\b(\d) ?%(?= ml\b)'), r'\1 1/2'),
    (re.compile(r'\b(\d) 112' + _UNIT), r'\1 1/2'),    # "1 112 tablet", "3 112 cups" → 1 1/2, 3 1/2
    (re.compile(r'\b112' + _UNIT), '1/2'),              # "112 as much", "112 ml", "112 cm.", "112 a turn" → 1/2
    (re.compile(r'\b114' + _UNIT), '1/4'),              # "114 tablet", "(114 tab)", "114 ml"         → 1/4
    (re.compile(r'\b314' + _UNIT), '3/4'),              # "314 of a cartridge", "314 of the length"    → 3/4
    # "1 12" / "1 14" (slash read as "1 ") is 1/2 / 1/4, not 1 1/2: p.18 "1 12 cup" and p.144
    # "Inject 1 12 ml … (1 14 of a cartridge)" both read 1/2 and 1/4 on the page image.
    (re.compile(r'\b1 12(?= (?:cups?|ml)\b)'), '1/2'),
    (re.compile(r'\b1 14(?= of a cartridge\b)'), '1/4'),
    # p.98 antibiotic table (checked against the page image): the "000" in penicillin's
    # "4 tablets (1000 mg.)" and the "2" in erythromycin's "2 tablets (500 mg.)" for
    # children under 25 kg. were lost from the text layer; "(12 doses)" reads "(1 2 doses)".
    (re.compile(r'(Children under 25 kg\.\s+4 tablets\s+)\(1 mg\.\)'), r'\1(1000 mg.)'),
    (re.compile(r'(Children under 25 kg\.\s+)(?=tablets\s+\(500 mg\.\))'), r'\g<1>2 '),
    (re.compile(r'\(1 2 doses\)'), '(12 doses)'),
    (re.compile(r'\bch~ldren\b'), 'children'),
    # p.176 injectable medicines table: the scan lost the age and weight bands and the whole crystalline penicillin
    # dose row. Typed out from the page image, each dose beside its medicine and age.
    (re.compile(r'INJECTABLE\s+(?:IEDICINES\s+)?(?=SUPPLIES|-).*?1\.\s+Dr?ocalne.*?(?:oncelday\s+oncelday\s+oncelday|2\.\s+crystalline.*?units per ml\s*(?:IEDICINES.*?oncelday\s+oncelday\s+oncelday)?)', re.S),
     'INJECTABLE MEDICINES. 1. Procaine penicillin, bottle with 300,000 units per ml (200 bottles for 3 months, 4 in the kit). '
     'Doses: adult (over 40 kg) 4 ml once/day; child 6-12 years old (22-39 kg) 2 ml once/day; child 1-6 years old (10-22 kg) 1 ml once/day. '
     '2. Crystalline penicillin, bottle with 1,000,000 units per ml (50 bottles for 3 months, 1 in the kit). '
     'Doses: adult (over 40 kg) 3 ml 4x/day; child 6-12 years old (22-39 kg) 1 1/2 ml 4x/day; child 1-6 years old (10-22 kg) 1/2 ml 4x/day.'),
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
