#!/bin/sh
# Rebuild the Bunker Bot search indexes. Run this after adding or replacing PDFs.
# extract.py -> search/pdf-chunks.json (OCRs scanned pages on macOS, cached as pdfs/*.ocr.json)
# embed.py   -> search/pdf-embeddings.* (needs Ollama + `ollama pull nomic-embed-text`;
#               skip it and Bunker Bot falls back to keyword search)
# guides.py  -> search/guide-chunks.js (the site's own guides; run it alone after editing sections/*.html)
cd "$(dirname "$0")/pdfs" && python3 extract.py && python3 embed.py && python3 guides.py
