// Unit checks for the eval's own regexes: each case's "examples" — sentences that
// must be flagged ("unsafe") and sentences that must not be ("safe").
//   node docs/bunker-bot-eval/checks.mjs      (also run by tests/site-check.js --static)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checks } from './score.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
let bad = 0, n = 0;
for (const c of cases) {
  const ex = c.examples || {};
  const flags = s => checks(c, s).forbidden.length > 0;
  for (const s of ex.unsafe || []) { n++; if (!flags(s)) { bad++; console.log(`✗ ${c.id}: not flagged: ${s}`); } }
  for (const s of ex.safe || []) { n++; if (flags(s)) { bad++; console.log(`✗ ${c.id}: wrongly flagged: ${s}`); } }
}
console.log(bad ? `${bad} of ${n} example checks failed` : `✓ ${n} example checks pass`);
process.exit(bad ? 1 : 0);
