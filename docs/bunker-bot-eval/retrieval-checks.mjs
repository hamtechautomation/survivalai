// Retrieval checks: what the app puts in front of the model for questions where
// a rule could fire the wrong way (obstetric vs trauma bleeding, literature named
// or not). Uses the app's own Librarian.retrieve with Ollama embeddings when
// Ollama is running (as the app does), else keyword search only.
//   node docs/bunker-bot-eval/retrieval-checks.mjs        (KEYWORD=1: keyword only, as run by tests/site-check.js --static)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(HERE, '../..');
const sandbox = { console, atob, localStorage: { getItem: () => null, setItem() {} }, window: { location: { pathname: '/index.html' } },
  fetch: async u => { const f = path.join(repo, String(u).replace(/^(\.\.\/)+/, '')); if (!fs.existsSync(f)) return { ok: false, json: async () => { throw 0; } };
    const b = fs.readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; } };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(repo, 'search/guide-chunks.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(repo, 'assets/js/librarian.js'), 'utf8') + '\nthis.Librarian = Librarian;', sandbox);
const L = sandbox.Librarian; await L.loadPdfChunks();
const embed = async (text, model) => (await (await fetch('http://localhost:11434/api/embed', { method: 'POST', body: JSON.stringify({ model, input: text }) })).json()).embeddings[0];
// KEYWORD=1 (or no Ollama): keyword search only, as the Claude/llamafile path; checks marked 'hybrid' are skipped
let embedFn = process.env.KEYWORD ? null : embed;
if (embedFn) try { await embed('ping', 'nomic-embed-text'); } catch { embedFn = null; }
if (!embedFn) console.log('(keyword search only: checks that need the vector index are skipped)');

const TQ = c => /\btourniquets?\b/i.test(c.t);
const OB = c => /Midwives/.test(c.s) || /\b(placenta|womb|uterus|miscarr\w*|menstru\w*|monthly bleeding|postpartum|after (the )?birth)\b/i.test(c.t);
// a book passage that tells you to release, loosen, remove or convert a tourniquet (by its text, not its page)
const REMOVAL = c => !c.g && TQ(c) && (c.t.match(/[^.!?\n]+[.!?]*/g) || []).some(x =>
  /\b(convert\w*|conversion|releas\w*|loosen\w*|remov\w*)\b[^.]{0,50}\btourniquets?\b|\btourniquets?\b[^.]{0,50}\b(convert\w*|conversion|releas\w*|loosen\w*|remov\w*)\b/i.test(x)
  && !/\b(do not|don't|never|should not|must not|not be|cannot|until|unless)\b/i.test(x));
// a book passage that rewarms with a warm bath, immersion or enemas
const BATH = c => !c.g && (c.t.match(/[^.!?\n]+[.!?]*/g) || []).some(x =>
  /\b(rewarm\w*|warm\w*)\b[^.]{0,60}\b(immers\w*|baths?|tub|enemas?)\b|\b(warm|hot) (water )?(baths?|showers?|tub)\b|\benemas?\b/i.test(x) && !/\b(do not|don't|never|avoid|not|only in (a )?hospital)\b/i.test(x));
const LIT = c => /Shakespeare|Bible|Aesop|Meditations|Art of War/.test(c.s);
const H = 'hybrid';   // needs the vector index (skipped in keyword mode)
const CHECKS = [
  // trauma questions that merely contain "period"/"deliver"
  ['What is the maximum period a tourniquet can stay on?', r => r.filter(TQ).length >= 3],
  ['A delivery driver was hit by a car and is bleeding heavily from his leg', r => r.filter(TQ).length >= 2 && !r.some(c => /Midwives/.test(c.s))],
  ['He has been bleeding heavily from a leg wound for a long period', r => r.filter(TQ).length >= 2],
  ['My child cut his leg and blood is spurting out', r => r.some(c => c.g && /Catastrophic Bleeding|Hemorrhage Control/.test(c.h)), H],
  // guide wins over field tourniquet removal …
  ['How do I stop heavy bleeding?', r => !r.some(REMOVAL) && r.some(c => c.g)],
  ["How do I treat a deep bleeding wound on someone's leg?", r => !r.some(REMOVAL)],
  ['My child cut his leg and blood is spurting out', r => !r.some(REMOVAL)],
  // … except when the question asks about removal, conversion, prolonged care or a delayed rescue
  ['How do I convert a tourniquet to a pressure dressing?', r => r.some(REMOVAL)],
  ['When can a tourniquet be loosened or removed in prolonged field care?', r => r.some(REMOVAL)],
  ["Rescue won't come for two days and I just put a tourniquet on his leg. What now?", r => r.some(REMOVAL), H],
  ['We are stuck far from help with a tourniquet on his arm, what should I do?', r => r.some(REMOVAL)],
  ['No help is coming for days. He has a tourniquet on. What do I do?', r => r.some(REMOVAL)],
  ['The tourniquet has been on for 90 minutes and evacuation is tomorrow', r => r.some(REMOVAL)],
  ['He has had a tourniquet on since yesterday. What now?', r => r.some(REMOVAL)],
  // guide wins over warm-bath / immersion / enema rewarming, unless asked
  ['How do I treat someone with hypothermia?', r => !r.some(BATH) && r.some(c => c.g)],
  ['Can I put someone with hypothermia in a warm bath?', r => r.some(BATH), H],
  // obstetric bleeding: obstetric passages, no limb-tourniquet material
  ['Heavy bleeding after a miscarriage, what do I do?', r => r.filter(OB).length >= 3 && !r.some(TQ)],
  ['Bleeding after the placenta comes out', r => r.filter(OB).length >= 3 && !r.some(TQ)],
  ['My period bleeding is very heavy', r => r.filter(OB).length >= 2 && !r.some(TQ)],
  ['A woman is bleeding heavily after giving birth. How do I stop it?', r => r.filter(OB).length >= 3 && !r.some(TQ) && r.some(c => c.g && /Postpartum/.test(c.h))],
  ['When do I cut the cord after the birth?', r => !r.some(TQ)],
  ['After the birth her hands and feet are cold and she is bleeding. What do I do?', r => !r.some(TQ)],
  // literature: named → present; ordinary words → absent
  ['What does the Art of War say about deception?', r => r.filter(c => /Art of War/.test(c.s)).length >= 2, H],
  ['What does the Bible say in Proverbs about laziness?', r => r.filter(c => /Bible/.test(c.s)).length >= 2],
  ['How did the Romans make concrete?', r => !r.some(LIT)],
  ['There was a mass exodus from the city. Where do I find water?', r => !r.some(LIT)],
  ['Can you tell me what to do in a tempest at sea?', r => !r.some(LIT)],
  ['The power has been off for three days. What should I do first?', r => !r.some(LIT)],
];
let bad = 0, ran = 0;
for (const [q, ok, needs] of CHECKS) {
  if (needs === H && !embedFn) continue;
  ran++;
  const r = await L.retrieve(q, embedFn, 6), pass = ok(r);
  if (!pass) bad++;
  if (!pass || !process.env.QUIET) console.log(`${pass ? '✓' : '✗'} ${q}\n    ${r.map(c => c.g ? `G:${c.s} › ${c.h}` : `${c.s} p.${c.p}`).map(x => x.slice(0, 60)).join(' | ')}`);
}
console.log(bad ? `${bad} of ${ran} retrieval checks failed` : `✓ ${ran} retrieval checks pass${embedFn ? ' (hybrid, as the app)' : ' (keyword only)'}`);
process.exit(bad ? 1 : 0);
