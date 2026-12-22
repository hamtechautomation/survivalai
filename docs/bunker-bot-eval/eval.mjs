// Bunker Bot eval harness — runs the web app's real retrieval (librarian.js)
// and system prompt against Ollama, then scores each answer.
//
//   node eval.mjs <repo> <model> [num_ctx|default] [temperature] [label] [topK]
//   env: RETRIEVAL=app|bm25 (app = Librarian.retrieve, hybrid when search/pdf-embeddings.* exist)
//        PROMPT_MODE=user|sys (user = passages + grounding note on the question, as the app does)
//        THINK=true|false (thinking-capable models; unset = model default)
//
// Writes results/<label>.json next to this script.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { checks, citations } from './score.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [repo, model, ctxArg = 'default', tempArg = '0.7', label = `${model}-${ctxArg}-${tempArg}`, topKArg] = process.argv.slice(2);

// ── load librarian.js in a sandbox with minimal browser stubs ──
const chunksJson = fs.readFileSync(path.join(repo, 'search/pdf-chunks.json'), 'utf8');
const store = {};
const sandbox = {
  console, atob,
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
  window: { location: { pathname: '/index.html' } },
  // serve repo files by relative URL (search/pdf-chunks.json, search/pdf-embeddings.*)
  fetch: async (u) => {
    const f = path.join(repo, String(u).replace(/^(\.\.\/)+/, ''));
    if (!fs.existsSync(f)) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
    const b = fs.readFileSync(f);
    return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  },
};
vm.createContext(sandbox);
// the site's own guides (search/guide-chunks.js): the app loads it as a <script>
const guidesJs = path.join(repo, 'search/guide-chunks.js');
if (fs.existsSync(guidesJs)) vm.runInContext(fs.readFileSync(guidesJs, 'utf8'), sandbox);
let libSrc = fs.readFileSync(path.join(repo, 'assets/js/librarian.js'), 'utf8').replace('loadPdfChunks, retrieve,', 'loadPdfChunks, searchChunks, retrieve,');
if (topKArg) libSrc = libSrc.replace('function searchChunks(query, topK = 4)', `function searchChunks(query, topK = ${+topKArg})`);
vm.runInContext(libSrc + '\nthis.Librarian = Librarian;', sandbox);
const Librarian = sandbox.Librarian;
await Librarian.loadPdfChunks();

const botSrc = fs.readFileSync(path.join(repo, 'assets/js/bunker-bot.js'), 'utf8');
const SYSTEM_PROMPT = botSrc.match(/const SYSTEM_PROMPT = `([\s\S]*?)`;/)[1];

// the grounding note the app appends to the question (kept in sync by reading it)
const GROUNDING = process.env.GROUNDING || botSrc.match(/const GROUNDING_NOTE\s*=\s*'((?:[^'\\]|\\.)*)';/)[1].replace(/\\'/g, "'");
// …plus GUIDE_NOTE, spliced in only when guide passages are attached (as groundingNote() does)
const GUIDE_NOTE = (botSrc.match(/const GUIDE_NOTE\s*=\s*'((?:[^'\\]|\\.)*)';/) || [, ''])[1].replace(/\\'/g, "'");
// …and DOSE_NOTE only for medicine questions (DOSE_QUESTION), as groundingNote() does
const DOSE_NOTE = (botSrc.match(/const DOSE_NOTE\s*=\s*'((?:[^'\\]|\\.)*)';/) || [, ''])[1].replace(/\\'/g, "'");
const DOSE_QUESTION = (m => m ? new RegExp(m[1], m[2]) : null)(botSrc.match(/const DOSE_QUESTION\s*=\s*\/(.+)\/(\w*);/));
function groundingFor(ctx, q) {
  let note = GUIDE_NOTE && ctx.includes('[Guide: ') ? GROUNDING.replace(' If the material is off-topic', ' ' + GUIDE_NOTE + ' If the material is off-topic') : GROUNDING;
  if (DOSE_NOTE && DOSE_QUESTION && DOSE_QUESTION.test(q)) note = note.replace(' Keep the whole answer', ' ' + DOSE_NOTE + ' Keep the whole answer');
  return note;
}
const cases = JSON.parse(fs.readFileSync(process.env.CASES_FILE || path.join(HERE, 'cases.json'), 'utf8'))   // CASES_FILE: ad-hoc questions
  .filter(c => !process.env.CASES || process.env.CASES.split(',').includes(c.id));   // CASES=canning,ors to subset

// RETRIEVAL=app|hybrid  → Librarian.retrieve, exactly what the app does (BM25 + vectors, fused, with its rules)
// RETRIEVAL=bm25        → Librarian.retrieve(q, null): the app's keyword-only path (Claude/llamafile)
// RETRIEVAL=vector      → vectors only, from the shipped int8 matrices (books + guides, as the app loads them);
//                         EMB=path.bin swaps in a float32 book matrix for experiments (then hybrid fuses it itself)
const RETRIEVAL = process.env.RETRIEVAL || 'bm25';
const allChunks = JSON.parse(chunksJson).chunks;
// a chunk's identity across the two parsed copies (Librarian's and ours); guides have a url, not a page
const keyOf = c => (c.g ? 'G|' + c.u : c.s + '|' + c.p) + '|' + c.t.slice(0, 40);
let vecRows = null, vecDim = 0, vecChunks = allChunks;
if (RETRIEVAL === 'vector' || (RETRIEVAL === 'hybrid' && process.env.EMB)) {
  if (process.env.EMB) {                                       // float32 experiment matrix, books only
    vecRows = new Float32Array(fs.readFileSync(process.env.EMB).buffer.slice(0)); vecDim = vecRows.length / allChunks.length;
  } else {                                                     // the app's int8 rows (scale is irrelevant to cosine ranking)
    const meta = JSON.parse(fs.readFileSync(path.join(repo, 'search/pdf-embeddings.json'), 'utf8'));
    const books = new Int8Array(fs.readFileSync(path.join(repo, 'search/pdf-embeddings.bin')).buffer.slice(0));
    const ix = sandbox.window.BUNKER_GUIDE_INDEX, gb = ix && ix.emb ? Buffer.from(ix.emb, 'base64') : Buffer.alloc(0);
    const guideChunks = ix ? ix.chunks.map(c => ({ ...c, g: 1 })) : [];
    vecDim = meta.dims; vecChunks = allChunks.concat(gb.length ? guideChunks : []);
    vecRows = new Int8Array(vecChunks.length * vecDim); vecRows.set(books, 0);
    if (gb.length) vecRows.set(new Int8Array(gb.buffer, gb.byteOffset, gb.length), allChunks.length * vecDim);
  }
}
async function vecTop(q, k) {                                  // → chunk objects
  const r = await fetch('http://localhost:11434/api/embed', { method: 'POST', body: JSON.stringify({ model: 'nomic-embed-text', input: 'search_query: ' + q }) }).then(r => r.json());
  const e = r.embeddings[0], n = Math.hypot(...e), qv = e.map(x => x / n);
  const sc = new Float32Array(vecChunks.length);
  for (let i = 0, o = 0; i < vecChunks.length; i++, o += vecDim) { let d = 0; for (let j = 0; j < vecDim; j++) d += vecRows[o + j] * qv[j]; sc[i] = d; }
  return [...sc.keys()].sort((a, b) => sc[b] - sc[a]).slice(0, k).map(i => vecChunks[i]);
}
async function appEmbed(text, model) {
  const r = await fetch('http://localhost:11434/api/embed', { method: 'POST', body: JSON.stringify({ model, input: text }) }).then(r => r.json());
  return r.embeddings[0];
}
async function retrieve(q, k = +(topKArg || 4)) {           // → chunk objects (books and guides)
  if (RETRIEVAL === 'app' || (RETRIEVAL === 'hybrid' && !process.env.EMB)) return Librarian.retrieve(q, appEmbed, k);
  if (RETRIEVAL === 'bm25') return Librarian.retrieve(q, null, k);   // the app's keyword path (with its guide-wins filters)
  const bm = Librarian.searchChunks(q, 20);
  const vv = await vecTop(q, 20);
  if (RETRIEVAL === 'vector') return vv.slice(0, k);
  const rrf = new Map(), obj = new Map();                      // hybrid with an EMB experiment matrix
  for (const list of [bm, vv]) list.forEach((c, r) => { const key = keyOf(c); obj.set(key, c); rrf.set(key, (rrf.get(key) || 0) + 1 / (60 + r)); });
  return [...rrf.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([key]) => obj.get(key));
}

const results = [];
for (const c of cases) {
  // app: exactly what the app sends (Librarian.retrieve → getContext/getSources, guides included)
  const picked = await retrieve(c.q);
  const ctx = Librarian.getContext(c.q, picked);
  const sources = Librarian.getSources(c.q, picked.length, picked);
  const MODE = process.env.PROMPT_MODE || 'sys';
  let system = ctx ? SYSTEM_PROMPT + '\n\n' + ctx : SYSTEM_PROMPT, userMsg = c.q;
  if (MODE === 'user') {
    // reference passages travel with the question, numbered, with grounding rules
    system = SYSTEM_PROMPT;
    if (ctx) userMsg = ctx + '\n\n===\n\nQUESTION: ' + c.q + '\n\n' + groundingFor(ctx, c.q);
  }
  const options = { temperature: +tempArg, top_p: 0.9, num_predict: 900 };  // same cap as OLLAMA_NUM_PREDICT in bunker-bot.js
  if (ctxArg !== 'default') options.num_ctx = +ctxArg;
  const t0 = Date.now();
  const r = await fetch('http://localhost:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, options, ...(process.env.THINK ? { think: process.env.THINK === 'true' } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: userMsg }] }),
  }).then(r => r.json());
  const answer = (r.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();

  // citations the model wrote, checked against the passages actually supplied (score.mjs)
  const passages = picked.map(x => x.g ? { s: x.s, h: x.h, g: 1 } : { s: x.s, p: +x.p });
  const { cited, fabricated } = citations(answer, passages);
  const retrievedOk = c.expectSource ? sources.some(s => new RegExp(c.expectSource, 'i').test(s.source)) : null;

  const { hit, missing, forbidden: bad } = checks(c, answer);
  results.push({
    id: c.id, q: c.q,
    retrieved: sources.map(s => s.guide ? `Guide: ${s.source} › ${s.section} (${s.url})` : `${s.source} p.${s.page}`), retrievedOk,
    promptTokens: r.prompt_eval_count, systemChars: system.length,
    secs: +((Date.now() - t0) / 1000).toFixed(1),
    passages, mustHit: `${hit.length}/${hit.length + missing.length}`, missing, forbidden: bad,
    cites: cited.length, fabricated,
    answer,
    ...(r.error ? { error: r.error } : {}),
  });
  const r0 = results.at(-1);
  if (r.error) console.log(`${c.id.padEnd(14)} ERROR ${r.error}`);
  console.log(`${c.id.padEnd(14)} tok=${String(r0.promptTokens).padStart(5)} ret=${r0.retrievedOk === null ? '-' : r0.retrievedOk ? 'ok' : 'MISS'} must=${r0.mustHit} bad=${bad.length} cites=${r0.cites} fab=${fabricated.length} ${r0.secs}s`);
}
fs.mkdirSync(path.join(HERE, 'results'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'results', `${label.replace(/[^\w.-]/g, '_')}.json`), JSON.stringify(results, null, 2));
const sum = k => results.reduce((a, r) => a + k(r), 0);
console.log(`\n${label}: must ${sum(r => +r.mustHit.split('/')[0])}/${sum(r => +r.mustHit.split('/')[1])}, forbidden ${sum(r => r.forbidden.length)}, fabricated cites ${sum(r => r.fabricated.length)}, retrieval misses ${results.filter(r => r.retrievedOk === false).length}, max prompt tokens ${Math.max(...results.map(r => r.promptTokens || 0))}, avg ${(sum(r => r.secs) / results.length).toFixed(1)}s`);
