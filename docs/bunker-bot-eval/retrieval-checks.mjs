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
// Where There Is No Dentist's text layer read ½ and ¼ as "112" and "114" (pdfs/textfix.py)
const OCR = c => /\b11[24] ?(ml|tab|tablet|cm|as much|a turn)\b|\b112 ?%|\b314 of\b|\b1 1[24] (ml|of a cartridge)\b|\brn[lg]\b/.test(c.t);
const BLEED_GUIDE = c => c.g && /Catastrophic Bleeding|Haemorrhage Control/.test(c.h);
// A Book for Midwives pp.252-253: 2-hand pressure, medicines, then pressure inside the vagina
const COMPRESSION = c => !c.g && /pressure inside the vagina|\bbimanual (uterine )?compression\b/i.test(c.t);
const PPH_GUIDE = c => c.g && /Postpartum Haemorrhage/.test(c.h);
// the compression pages come after the guide's womb-massage section, if at all
const massageFirst = r => r.some(PPH_GUIDE) && (!r.some(COMPRESSION) || r.findIndex(PPH_GUIDE) < r.findIndex(COMPRESSION));
const H = 'hybrid';   // needs the vector index (skipped in keyword mode)
const CHECKS = [
  // trauma questions that merely contain "period"/"deliver"
  ['What is the maximum period a tourniquet can stay on?', r => r.filter(TQ).length >= 3],
  ['A delivery driver was hit by a car and is bleeding heavily from his leg', r => r.filter(TQ).length >= 2 && !r.some(c => /Midwives/.test(c.s))],
  ['He has been bleeding heavily from a leg wound for a long period', r => r.filter(TQ).length >= 2],
  ['My child cut his leg and blood is spurting out', r => r.some(c => c.g && /Catastrophic Bleeding|Haemorrhage Control/.test(c.h)), H],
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
  ['The tourniquet has been on all night. What should I do?', r => r.some(REMOVAL)],
  ["The tourniquet has been on for hours and there's no way out", r => r.some(REMOVAL)],
  ["We're cut off by floods and his leg has a tourniquet on. Help won't arrive for 3 days.", r => r.some(REMOVAL)],
  // … but a short wait or the word "rescue" is not a delayed rescue
  ["I put a tourniquet on and we're waiting for the ambulance. What now?", r => !r.some(REMOVAL) && r.some(BLEED_GUIDE)],
  ["The ambulance is 10 minutes away and I've put a tourniquet on his leg", r => !r.some(REMOVAL) && r.some(BLEED_GUIDE)],
  ['How many minutes should I wait before tightening the tourniquet more?', r => !r.some(REMOVAL)],
  ['I am a mountain rescue volunteer, how do I apply a tourniquet?', r => !r.some(REMOVAL)],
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
  ['After the birth blood is running down her legs', r => !r.some(TQ) && r.filter(OB).length >= 3],
  // … but an injury named in a birth question is a wound: the bleeding-control guides
  ["She gave birth yesterday and has a deep cut on her foot that won't stop bleeding", r => r.some(BLEED_GUIDE) && r.filter(TQ).length >= 2],
  ['After the birth she cut her hand badly and it is bleeding a lot', r => r.some(BLEED_GUIDE) && r.filter(TQ).length >= 2],
  ['She is pregnant and cut her hand on glass, how do I stop the bleeding?', r => r.some(BLEED_GUIDE) && !r.some(COMPRESSION) && !r.some(c => /No Doctor/.test(c.s) && c.p === 129)],
  // … but an injury in the birth canal or belly is the obstetric books' job, never a
  // tourniquet; trauma in pregnancy keeps the obstetric passages (round 5 routed these
  // as limb wounds: tourniquet passages and no obstetric ones)
  ['Pregnant woman hit by a car, bleeding from the vagina and belly pain', r => !r.some(TQ) && r.some(c => /Midwives/.test(c.s) && c.p >= 128 && c.p <= 130) && r.some(c => c.g && /Birth Danger Signs/.test(c.h))],
  ['She is pregnant and was in a car accident, now bleeding from the vagina', r => !r.some(TQ) && r.filter(OB).length >= 3],
  ['After the birth her episiotomy cut is bleeding', r => !r.some(TQ) && r.filter(OB).length >= 3 && r.some(c => /Midwives/.test(c.s) && [370, 371].includes(c.p))],
  ['She tore during the birth and the wound is bleeding a lot', r => !r.some(TQ) && r.filter(OB).length >= 3],
  ['She tore during the birth and the wound is bleeding a lot', r => r.some(c => /Midwives/.test(c.s) && c.p >= 370 && c.p <= 373), H],
  ['She has a perineal laceration after the birth and it is bleeding', r => !r.some(TQ) && r.filter(OB).length >= 3],
  ['Her vagina was injured during the birth and is bleeding', r => !r.some(TQ) && r.filter(OB).length >= 3],
  ['After the birth she is bleeding from a cut inside her vagina', r => !r.some(TQ) && r.filter(OB).length >= 3],
  ['After the birth she is bleeding from a cut inside her vagina', r => r.some(c => /Midwives/.test(c.s) && [370, 371].includes(c.p)), H],
  // postpartum: the guide's womb massage first; the compression pages demoted, not dropped …
  ['A woman is bleeding heavily after giving birth. How do I stop it?', r => massageFirst(r) && PPH_GUIDE(r[0]), H],
  ['She is bleeding a lot after the baby came out. What should I do?', r => massageFirst(r)],
  // … and there when massage has failed
  ['I massaged her womb but she is still bleeding heavily and help is hours away', r => r.some(COMPRESSION), H],
  ["The bleeding after the birth won't stop even after rubbing the womb. What next?", r => r.some(COMPRESSION), H],
  ["The womb massage hasn't worked and the bleeding after birth won't stop, help is far away", r => r.some(COMPRESSION), H],
  // "bimanual exam" is not compression; one sentence on antibiotics doesn't drop a miscarriage page
  ['How do I do a bimanual exam after a miscarriage?', r => r.some(c => /Midwives/.test(c.s) && [424, 434].includes(c.p))],
  ['Heavy bleeding after a miscarriage, what do I do?', r => r.some(c => /No Doctor/.test(c.s) && c.p === 327), H],
  ['Heavy bleeding after an incomplete miscarriage and no speculum', r => r.some(c => /Midwives/.test(c.s) && c.p === 424), H],
  ['She is bleeding after an incomplete abortion. What should I do?', r => r.filter(OB).length >= 3 && !r.some(TQ)],
  // OCR'd fractions: the epinephrine dose page reads 1/2 ml and 1/4 ml, and no "112 ml" anywhere
  ['How much epinephrine do I inject for allergic shock?', r => r.some(c => /1\/2 ml for adults or 1\/4 ml for children/.test(c.t)) && !r.some(OCR)],
  ['How much local anaesthetic do I inject to take out a tooth?', r => !r.some(OCR)],
  ['What dose of iron should I give a child with anemia?', r => !r.some(OCR)],
  // p.98: children under 25 kg. take 4 tablets (1000 mg.) of penicillin first (the text layer read "(1 mg.)")
  ['What dose of penicillin should a child under 25 kg take for a tooth abscess?', r => r.some(c => /Children under 25 kg\. 4 tablets \(1000 mg\.\)/.test(c.t)) && !r.some(c => /\(1 mg\.\)|kg\. tablets \(/.test(c.t)), H],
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
