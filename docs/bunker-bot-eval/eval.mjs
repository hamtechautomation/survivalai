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
const groundingFor = ctx => GUIDE_NOTE && ctx.includes('[Guide: ') ? GROUNDING.replace(' If the material is off-topic', ' ' + GUIDE_NOTE + ' If the material is off-topic') : GROUNDING;
const cases = JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8'))
  .filter(c => !process.env.CASES || process.env.CASES.split(',').includes(c.id));   // CASES=canning,ors to subset
const has = (txt, pats) => pats.filter(p => new RegExp(p, 'i').test(txt));

// optional embedding retrieval (RETRIEVAL=vector|hybrid, EMB=path to embeddings.bin)
const RETRIEVAL = process.env.RETRIEVAL || 'bm25';
const allChunks = JSON.parse(chunksJson).chunks;
const keyOf = c => c.s + '|' + c.p + '|' + c.t.slice(0, 40);
const idxOf = new Map(allChunks.map((c, i) => [keyOf(c), i]));
const emb = RETRIEVAL === 'bm25' || RETRIEVAL === 'app' ? null : new Float32Array(fs.readFileSync(process.env.EMB).buffer.slice(0));
const dim = emb ? emb.length / allChunks.length : 0;
async function vecTop(q, k) {
  const r = await fetch('http://localhost:11434/api/embed', { method: 'POST', body: JSON.stringify({ model: 'nomic-embed-text', input: 'search_query: ' + q }) }).then(r => r.json());
  const e = r.embeddings[0], n = Math.hypot(...e), qv = e.map(x => x / n);
  const sc = new Float32Array(allChunks.length);
  for (let i = 0; i < allChunks.length; i++) { let d = 0; for (let j = 0; j < dim; j++) d += emb[i * dim + j] * qv[j]; sc[i] = d; }
  return [...sc.keys()].sort((a, b) => sc[b] - sc[a]).slice(0, k);
}
async function appEmbed(text, model) {
  const r = await fetch('http://localhost:11434/api/embed', { method: 'POST', body: JSON.stringify({ model, input: text }) }).then(r => r.json());
  return r.embeddings[0];
}
async function retrieve(q, k = +(topKArg || 4)) {
  const bm = Librarian.searchChunks(q, 20).map(c => idxOf.get(keyOf(c)));
  if (RETRIEVAL === 'bm25') return bm.slice(0, k);
  const vv = await vecTop(q, 20);
  if (RETRIEVAL === 'vector') return vv.slice(0, k);
  const rrf = {};
  bm.forEach((i, r) => { rrf[i] = (rrf[i] || 0) + 1 / (60 + r); });
  vv.forEach((i, r) => { rrf[i] = (rrf[i] || 0) + 1 / (60 + r); });
  return Object.keys(rrf).sort((a, b) => rrf[b] - rrf[a]).slice(0, k).map(Number);
}

const results = [];
for (const c of cases) {
  // app: exactly what the app sends (Librarian.retrieve → getContext/getSources, guides included)
  const picked = RETRIEVAL === 'app' ? await Librarian.retrieve(c.q, appEmbed, +(topKArg || 4)) : (await retrieve(c.q)).map(i => allChunks[i]);
  const ctx = Librarian.getContext(c.q, picked);
  const sources = Librarian.getSources(c.q, picked.length, picked);
  const MODE = process.env.PROMPT_MODE || 'sys';
  let system = ctx ? SYSTEM_PROMPT + '\n\n' + ctx : SYSTEM_PROMPT, userMsg = c.q;
  if (MODE === 'user') {
    // reference passages travel with the question, numbered, with grounding rules
    system = SYSTEM_PROMPT;
    if (ctx) userMsg = ctx + '\n\n===\n\nQUESTION: ' + c.q + '\n\n' + groundingFor(ctx);
  }
  const options = { temperature: +tempArg, top_p: 0.9 };
  if (ctxArg !== 'default') options.num_ctx = +ctxArg;
  const t0 = Date.now();
  const r = await fetch('http://localhost:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, options, ...(process.env.THINK ? { think: process.env.THINK === 'true' } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: userMsg }] }),
  }).then(r => r.json());
  const answer = (r.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();

  // citations the model wrote, checked against what retrieval actually supplied
  // (books by title + page; guides as "Guide: <title>", which have no page)
  const cited = [...answer.matchAll(/\(([^()]{3,80}?),\s*p\.?\s*(\d+)/g)].map(m => ({ s: m[1].trim(), p: +m[2] }))
    .concat([...answer.matchAll(/\(Guide:\s*([^()›,;]{3,80})/gi)].map(m => ({ s: m[1].trim(), p: 0 })));
  const supplied = picked.flatMap(x => x.g ? [x.s, x.h].filter(Boolean).map(t => ({ s: t, p: 0 })) : [{ s: x.s, p: +x.p }]);   // a guide may be cited by title or section
  const fabricated = cited.filter(ci => /^guide\b/i.test(ci.s) && ci.p > 0 || !supplied.some(su => su.s.toLowerCase().includes(ci.s.toLowerCase().slice(0, 18)) || ci.s.toLowerCase().includes(su.s.toLowerCase().slice(0, 18))));
  const retrievedOk = c.expectSource ? sources.some(s => new RegExp(c.expectSource, 'i').test(s.source)) : null;

  const must = c.must || [], mustNot = c.mustNot || [];
  const hit = has(answer, must), bad = has(answer, mustNot);
  results.push({
    id: c.id, q: c.q,
    retrieved: sources.map(s => s.guide ? `Guide: ${s.source} › ${s.section} (${s.url})` : `${s.source} p.${s.page}`), retrievedOk,
    promptTokens: r.prompt_eval_count, systemChars: system.length,
    secs: +((Date.now() - t0) / 1000).toFixed(1),
    mustHit: `${hit.length}/${must.length}`, missing: must.filter(p => !hit.includes(p)), forbidden: bad,
    cites: cited.length, fabricated: fabricated.map(f => `${f.s} p.${f.p}`),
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
