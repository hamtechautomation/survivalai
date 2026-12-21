#!/usr/bin/env python3
"""
embed.py — build the semantic-search index Bunker Bot uses alongside BM25.

Run after extract.py, from the pdfs/ directory, with Ollama running:
    ollama pull nomic-embed-text
    python3 embed.py

Output:
    ../search/pdf-embeddings.bin   int8 matrix, one 768-dim row per chunk (~12 MB)
    ../search/pdf-embeddings.json  model, dims, scale, and a fingerprint of
                                   pdf-chunks.json so a stale index is ignored

Why: keyword (BM25) search misses questions phrased differently from the
books ("make river water safe to drink" vs "purification", "disinfect").
Bunker Bot embeds the question with the same model and fuses both rankings.
If this file is missing, or Ollama isn't reachable, it falls back to BM25.

Zero dependencies — Python 3 standard library only.
"""
import json, math, os, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CHUNKS = os.path.join(HERE, '..', 'search', 'pdf-chunks.json')
OUT_BIN = os.path.join(HERE, '..', 'search', 'pdf-embeddings.bin')
OUT_META = os.path.join(HERE, '..', 'search', 'pdf-embeddings.json')
OLLAMA = os.environ.get('OLLAMA_URL', 'http://localhost:11434')
MODEL = os.environ.get('EMBED_MODEL', 'nomic-embed-text')
BATCH = 64
# Unit vectors in 768 dims rarely exceed ±0.25 per component; scaling by 4
# before int8 keeps ~97% of the float32 top-4 results at a quarter the size.
SCALE = 4.0
DOC_PREFIX = 'search_document: '     # nomic-embed-text task prefixes
QUERY_PREFIX = 'search_query: '
MAX_CHARS = 2000                     # stays inside the model's 2k-token window


def fingerprint(chunks):
    # Cheap to recompute in the browser: count + every 1000th chunk's source/page
    return f"{len(chunks)}:" + ','.join(f"{c['s']}|{c['p']}" for c in chunks[::1000])


def embed(texts):
    req = urllib.request.Request(
        f'{OLLAMA}/api/embed', method='POST',
        headers={'Content-Type': 'application/json'},
        data=json.dumps({'model': MODEL, 'input': texts, 'truncate': True}).encode())
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.load(r)['embeddings']


def quantize(v):
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return bytes((round(max(-1.0, min(1.0, x / n * SCALE)) * 127) & 0xFF) for x in v)


def update_rows(rows):
    """--rows N,N: re-embed just those chunks in place (after a text fix such as
    textfix.py). The chunk count, order and fingerprint stay the same."""
    chunks = json.load(open(CHUNKS, encoding='utf-8'))['chunks']
    meta = json.load(open(OUT_META))
    if meta.get('fingerprint') != fingerprint(chunks) or meta.get('model') != MODEL:
        sys.exit('pdf-embeddings.json does not match pdf-chunks.json: run a full python3 embed.py')
    d = meta['dims']
    data = bytearray(open(OUT_BIN, 'rb').read())
    if len(data) != len(chunks) * d:
        sys.exit('pdf-embeddings.bin has the wrong size: run a full python3 embed.py')
    vecs = embed([DOC_PREFIX + f"{chunks[i]['s']}. {chunks[i]['t']}"[:MAX_CHARS] for i in rows])
    for i, v in zip(rows, vecs):
        data[i * d:(i + 1) * d] = quantize(v)
    with open(OUT_BIN, 'wb') as f:
        f.write(data)
    print(f'✓ re-embedded {len(rows)} row(s): {", ".join(map(str, rows))}')


def main():
    if '--rows' in sys.argv:
        return update_rows([int(x) for x in sys.argv[sys.argv.index('--rows') + 1].split(',') if x.strip()])
    try:
        chunks = json.load(open(CHUNKS, encoding='utf-8'))['chunks']
    except FileNotFoundError:
        sys.exit('search/pdf-chunks.json not found — run extract.py first.')
    try:
        embed(['ping'])
    except Exception as e:
        sys.exit(f'Ollama/{MODEL} not reachable at {OLLAMA} ({e}).\n'
                 f'Start Ollama and run: ollama pull {MODEL}')

    print(f'Embedding {len(chunks):,} chunks with {MODEL} …')
    out = bytearray()
    dims = 0
    t0 = time.time()
    for i in range(0, len(chunks), BATCH):
        batch = chunks[i:i + BATCH]
        vecs = embed([DOC_PREFIX + f"{c['s']}. {c['t']}"[:MAX_CHARS] for c in batch])
        for v in vecs:
            dims = dims or len(v)
            out += quantize(v)
        done = min(i + BATCH, len(chunks))
        if done % (BATCH * 20) == 0 or done == len(chunks):
            print(f'  {done:,}/{len(chunks):,}  ({time.time() - t0:.0f}s)', flush=True)

    with open(OUT_BIN, 'wb') as f:
        f.write(out)
    meta = {'model': MODEL, 'dims': dims, 'count': len(chunks), 'scale': SCALE,
            'queryPrefix': QUERY_PREFIX, 'fingerprint': fingerprint(chunks)}
    with open(OUT_META, 'w') as f:
        json.dump(meta, f, indent=1)
    print(f'✓ {OUT_BIN} ({len(out) / 1e6:.1f} MB) + {os.path.basename(OUT_META)}')


if __name__ == '__main__':
    main()
