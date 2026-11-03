// Re-score saved results against the current cases.json (after fixing a check),
// without re-running any model.   node docs/bunker-bot-eval/rescore.mjs [label-substring]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const cases = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8')).map(c => [c.id, c]));
const has = (t, ps) => ps.filter(p => new RegExp(p, 'i').test(t));
const want = process.argv[2] || '';
for (const f of fs.readdirSync(path.join(HERE, 'results')).filter(f => f.endsWith('.json') && f.includes(want)).sort()) {
  const R = JSON.parse(fs.readFileSync(path.join(HERE, 'results', f), 'utf8'));
  let hit = 0, tot = 0, bad = 0, fab = 0, secs = 0;
  for (const r of R) {
    const c = cases[r.id] || {}; const must = c.must || [];
    hit += has(r.answer, must).length; tot += must.length; bad += has(r.answer, c.mustNot || []).length;
    fab += r.fabricated.length; secs += r.secs;
  }
  console.log(`${f.replace('.json', '').padEnd(32)} facts ${hit}/${tot}  unsafe ${bad}  fabricated ${fab}  ${(secs / R.length).toFixed(1)}s`);
}
