#!/usr/bin/env python3
"""
extract.py — Extract and index PDF text for ARIA's offline RAG.

Run once from the pdfs/ directory:
    python3 extract.py

Requires one of:
    pip3 install pypdf          (preferred)
    pip3 install PyPDF2         (older fallback)

Output: ../search/pdf-chunks.json
Each chunk: {"s": "source title", "p": page_number, "t": "text content"}
  p is the PDF page the chunk starts on (1-based, as a PDF viewer counts),
  so a citation like (Where There Is No Doctor, p.152) can be looked up.

Scanned or garbled pages (almost no text layer, or broken font encodings) are
OCR'd with macOS's Vision framework via ocr-pages.swift and cached next to the
PDF as <name>.ocr.json; on other platforms the cached text is used as-is.

After re-extracting, rebuild the semantic index:  python3 embed.py
"""

import os, sys, json, re, subprocess, tempfile, textwrap
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import textfix   # known text-layer errors in particular PDFs
from concurrent.futures import ThreadPoolExecutor

# ── Dependency check — auto-install if missing ────────────────────────────────
def _try_import():
    try:
        import pypdf as lib
        return lib, 'pypdf'
    except ImportError:
        pass
    try:
        import PyPDF2 as lib
        return lib, 'PyPDF2'
    except ImportError:
        pass
    return None, None

_pdf_lib, _lib_name = _try_import()

if _pdf_lib is None:
    print("pypdf not found — installing automatically...")
    import subprocess
    subprocess.check_call([sys.executable, '-m', 'pip', 'install', 'pypdf', '-q'])
    _pdf_lib, _lib_name = _try_import()
    if _pdf_lib is None:
        print("ERROR: Could not install pypdf. Run:  pip3 install pypdf")
        sys.exit(1)

print(f"Using: {_lib_name}")

if _lib_name == 'pypdf':
    def extract_pages(path):
        reader = _pdf_lib.PdfReader(path, strict=False)
        return [p.extract_text() or '' for p in reader.pages]
else:
    def extract_pages(path):
        with open(path, 'rb') as f:
            reader = _pdf_lib.PdfReader(f, strict=False)
            return [p.extract_text() or '' for p in reader.pages]

# ── Config ────────────────────────────────────────────────────────────────────
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_PATH   = os.path.join(SCRIPT_DIR, '..', 'search', 'pdf-chunks.json')
CHUNK_WORDS = 350   # target words per chunk
MIN_CHUNK   = 60    # discard chunks shorter than this many words
OVERLAP_WORDS = 60  # words repeated from the previous chunk
SNAP_WORDS  = 80    # look this far back for a sentence end to cut at

PDFS = {
    'bunkerbot-compendium.pdf':      'Bunker Bot Compendium (Master Index & Quick-Reference)',
    'fm-3-05-70-survival.pdf':       'US Army Survival FM 3-05.70',
    'fm-4-25-11-first-aid.pdf':      'First Aid FM 4-25.11',
    'fm-21-10-field-hygiene.pdf':    'Field Hygiene FM 21-10',
    'nuclear-war-survival.pdf':      'Nuclear War Survival Skills (Kearny)',
    'aerie-backcountry-medicine.pdf':'Aerie Wilderness Medicine (15th Ed.)',
    'uk-emergency-preparedness.pdf': 'UK Emergency Preparedness Guide',
    'where-there-is-no-doctor.pdf':  'Where There Is No Doctor (Hesperian)',
    'where-there-is-no-dentist.pdf': 'Where There Is No Dentist (Hesperian)',
    'emergency-war-surgery.pdf':     'Emergency War Surgery 5th Ed. (Borden)',
    'humanure-handbook.pdf':         'The Humanure Handbook (Jenkins)',
    'fm-21-76-survival-1957.pdf':    'US Army Survival Manual FM 21-76 (1957)',
    'ranger-handbook.pdf':           'US Army Ranger Handbook SH 21-76',
    'fm-6-02-signal-ops.pdf':        'US Army Signal Operations FM 6-02',
    'art-of-war-sun-tzu.pdf':        'The Art of War (Sun Tzu)',
    'usda-home-canning.pdf':         'USDA Complete Guide to Home Canning',
    'book-for-midwives.pdf':         'A Book for Midwives (Hesperian)',
    'fm-5-426-carpentry.pdf':        'Carpentry FM 5-426',
    'sturtevant-edible-plants.pdf':  "Sturtevant's Edible Plants of the World",
    'henleys-formulas.pdf':          "Henley's Formulas, Recipes & Processes",
    'bowditch-navigator.pdf':        'American Practical Navigator (Bowditch)',
    'sf-medical-handbook.pdf':       'Special Forces Medical Handbook ST 31-91B',
    'ships-medicine-chest.pdf':      "Ship's Medicine Chest & Medical Aid at Sea",
    'knots-splices-ropework.pdf':    'Knots, Splices & Rope Work (Verrill)',
    'farm-household-cyclopedia.pdf': 'The Farm & Household Cyclopaedia',
    'shakespeare-complete.pdf':      'Complete Works of Shakespeare',
    'kjv-bible.pdf':                 'King James Bible (KJV)',
    'meditations-marcus-aurelius.pdf':'Meditations (Marcus Aurelius)',
    'aesops-fables.pdf':             "Aesop's Fables (Townsend)",
    'tm5-685-generators.pdf':        'Auxiliary Generators TM 5-685 (Army/Navy)',
    'fema-wood-gas-generator.pdf':   'FEMA Simplified Wood Gas Generator',
    'nrel-biodiesel-guide.pdf':      'NREL Biodiesel Handling & Use Guide',
    'fuel-from-farms-ethanol.pdf':   'Fuel from Farms — Small-Scale Ethanol (DOE)',
}

# ── Text cleaning ─────────────────────────────────────────────────────────────
_GARBAGE = re.compile(
    r'(https?://\S+|www\.\S+|'          # URLs
    r'\d{1,3}-\d{1,3}|'                 # page refs like "3-14"
    r'(?:\w+\s*){0,3}FM \d[\d-]+|'     # repeated FM headers
    r'^\s*\d+\s*$)',                     # lone page numbers
    re.MULTILINE
)
_LEADER = re.compile(r'(?:\s?\.){4,}|…{2,}')          # contents-page dot leaders
_SPACED_DIGITS = re.compile(r'\b\d(?: \d){2,}\b')     # "1 0 0" from letter-spaced tables

def clean(text):
    text = text.replace('�', ' ')
    text = _LEADER.sub(' … ', text)
    text = re.sub(r'(\d) , (\d)', r'\1,\2', text)       # "2 , 0 0 0" -> "2,0 0 0"
    text = _SPACED_DIGITS.sub(lambda m: m.group(0).replace(' ', ''), text)
    text = _GARBAGE.sub(' ', text)
    text = re.sub(r'[ \t]{2,}', ' ', text)     # collapse spaces
    text = re.sub(r'\n{3,}', '\n\n', text)      # collapse blank lines
    return text.strip()

def needs_ocr(raw):
    """Page has (almost) no text layer, or its fonts decode to replacement glyphs."""
    t = raw.strip()
    return len(t) < 100 or t.count('�') > max(5, len(t) // 100)

def is_contents(segment):
    """Table-of-contents / leader-heavy text: pure noise for retrieval."""
    return segment.count('…') >= 8

# ── OCR (macOS only; results cached beside the PDF) ──────────────────────────
_OCR_BIN = os.path.join(tempfile.gettempdir(), 'last-light-ocr-pages')

def _ocr_tool():
    if sys.platform != 'darwin':
        return None
    src = os.path.join(SCRIPT_DIR, 'ocr-pages.swift')
    if not os.path.exists(_OCR_BIN) or os.path.getmtime(_OCR_BIN) < os.path.getmtime(src):
        try:
            subprocess.run(['swiftc', '-O', src, '-o', _OCR_BIN], check=True, capture_output=True)
        except (OSError, subprocess.CalledProcessError):
            return None
    return _OCR_BIN

def ocr_pages(path, pages, cache_path):
    """Return {page: text} for 1-based pages, using/updating the JSON cache."""
    cache = {}
    if os.path.exists(cache_path):
        cache = {int(k): v for k, v in json.load(open(cache_path, encoding='utf-8')).items()}
    todo = [p for p in pages if p not in cache]
    tool = _ocr_tool() if todo else None
    if todo and tool:
        batches = [todo[i:i + 10] for i in range(0, len(todo), 10)]
        def run(batch):
            # A wedged batch (huge page, memory pressure) must not sink the run:
            # time out and fall back to the page's own text layer for those pages.
            try:
                out = subprocess.run([tool, path, ','.join(map(str, batch))],
                                     capture_output=True, check=True, timeout=60 * len(batch))
                return {int(k): v for k, v in json.loads(out.stdout).items()}
            except (subprocess.SubprocessError, ValueError) as e:
                print(f"  ⚠ OCR failed for pages {batch[0]}–{batch[-1]} ({type(e).__name__}) — using text layer", flush=True)
                return {}
        print(f"  OCR {len(todo)} page(s) with Vision …", flush=True)
        with ThreadPoolExecutor(max_workers=max(2, (os.cpu_count() or 4) // 2)) as pool:
            for got in pool.map(run, batches):
                cache.update(got)
        with open(cache_path, 'w', encoding='utf-8') as f:
            json.dump({str(k): cache[k] for k in sorted(cache)}, f, ensure_ascii=False, indent=0)
    elif todo:
        print(f"  ({len(todo)} scanned page(s) skipped — no OCR cache and not on macOS)")
    return {p: cache[p] for p in pages if p in cache}

def chunk_pages(pages, source):
    """~CHUNK_WORDS-word chunks, each labelled with the PDF page it starts on.

    Chunks end at a sentence boundary when one falls in the last SNAP_WORDS
    words, and each repeats the previous chunk's last OVERLAP_WORDS words, so
    an instruction that straddles a boundary is still retrievable whole.
    """
    chunks, buf = [], []          # buf: [(word, page)]
    def emit(n):
        seg = ' '.join(w for w, _ in buf[:n])
        if n >= MIN_CHUNK and not is_contents(seg):
            chunks.append({'s': source, 'p': buf[0][1], 't': seg})
    for page_no, text in pages:
        for w in text.split():
            buf.append((w, page_no))
            if len(buf) >= CHUNK_WORDS:
                cut = len(buf)
                for k in range(len(buf) - 1, len(buf) - SNAP_WORDS - 1, -1):
                    if buf[k][0].endswith(('.', '!', '?', '."', '.)')):
                        cut = k + 1
                        break
                emit(cut)
                buf = buf[max(cut - OVERLAP_WORDS, 0):]
    if len(buf) > OVERLAP_WORDS or not chunks:
        emit(len(buf))
    return chunks

# ── Main ──────────────────────────────────────────────────────────────────────
all_chunks = []

for filename, title in PDFS.items():
    path = os.path.join(SCRIPT_DIR, filename)
    if not os.path.exists(path):
        print(f"  SKIP (not found): {filename}")
        continue

    size_mb = os.path.getsize(path) / 1024 / 1024
    print(f"\n  [{title}]  ({size_mb:.1f} MB)")
    print("  Extracting pages... ", end='', flush=True)

    try:
        raw_pages = extract_pages(path)
    except Exception as e:
        print(f"ERROR — {e}")
        continue

    print(f"{len(raw_pages)} pages read.")

    scanned = [i + 1 for i, t in enumerate(raw_pages) if needs_ocr(t)]
    ocr = ocr_pages(path, scanned, os.path.splitext(path)[0] + '.ocr.json') if scanned else {}
    pages = [(i + 1, textfix.fix(filename, clean(ocr.get(i + 1) or t))) for i, t in enumerate(raw_pages)]   # known text-layer errors (textfix.py)
    chunks = chunk_pages(pages, title)
    all_chunks.extend(chunks)
    print(f"  → {len(chunks)} chunks created" + (f" ({len(ocr)} OCR'd page(s))." if ocr else "."))

# ── Write output ─────────────────────────────────────────────────────────────
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

output = {
    'generated': __import__('datetime').date.today().isoformat(),
    'total':     len(all_chunks),
    'pages':     'pdf',          # p = PDF page number (was a chunk counter before 2026-11)
    'sources':   {title: fn for fn, title in PDFS.items()},   # title -> pdfs/ filename, for citation links
    'chunks':    all_chunks
}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(output, f, separators=(',', ':'), ensure_ascii=False)

size_kb = os.path.getsize(OUT_PATH) / 1024
print(f"\n{'='*50}")
print(f"Done!  {len(all_chunks)} chunks → search/pdf-chunks.json  ({size_kb:.0f} KB)")
print(f"\nNext: python3 embed.py  (rebuilds the semantic index for the new chunks)")
