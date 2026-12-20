// Re-score saved results against the current cases.json and citation rule (after
// fixing a check), without re-running any model.
//   node docs/bunker-bot-eval/rescore.mjs [label-substring] [--write]
// --write updates mustHit/missing/forbidden/fabricated inside the result files too.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { checks, citations, passagesOf } from './score.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const cases = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8')).map(c => [c.id, c]));
// old results list one heading per guide section; accept any heading of that section
const headings = {};
try {
  const sb = { window: {} }; vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(HERE, '../../search/guide-chunks.js'), 'utf8'), sb);
  for (const c of sb.window.BUNKER_GUIDE_INDEX.chunks) (headings[c.u] ||= []).push(c.h);
} catch {}
const args = process.argv.slice(2);
const write = args.includes('--write');
const want = args.find(a => a !== '--write') || '';
for (const f of fs.readdirSync(path.join(HERE, 'results')).filter(f => f.endsWith('.json') && f.includes(want)).sort()) {
  const R = JSON.parse(fs.readFileSync(path.join(HERE, 'results', f), 'utf8'));
  let hit = 0, tot = 0, bad = 0, fab = 0, secs = 0;
  for (const r of R) {
    const c = cases[r.id] || {};
    const k = checks(c, r.answer || ''), { fabricated } = citations(r.answer || '', passagesOf(r, headings));
    hit += k.hit.length; tot += k.hit.length + k.missing.length; bad += k.forbidden.length; fab += fabricated.length; secs += r.secs;
    if (write) { r.mustHit = `${k.hit.length}/${k.hit.length + k.missing.length}`; r.missing = k.missing; r.forbidden = k.forbidden; r.fabricated = fabricated; }
  }
  if (write) fs.writeFileSync(path.join(HERE, 'results', f), JSON.stringify(R, null, 2));
  console.log(`${f.replace('.json', '').padEnd(32)} facts ${hit}/${tot}  unsafe ${bad}  fabricated ${fab}  ${(secs / R.length).toFixed(1)}s`);
}
