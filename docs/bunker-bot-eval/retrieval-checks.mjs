// Retrieval checks: what the app puts in front of the model for questions where
// a rule could fire the wrong way (obstetric vs trauma bleeding, literature named
// or not). Uses the app's own Librarian.retrieve with Ollama embeddings when
// Ollama is running (as the app does), else keyword search only.
//   node docs/bunker-bot-eval/retrieval-checks.mjs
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
let embedFn = embed; try { await embed('ping', 'nomic-embed-text'); } catch { embedFn = null; console.log('(Ollama not reachable: keyword search only)'); }

const TQ = c => /\btourniquets?\b/i.test(c.t);
const OB = c => /Midwives/.test(c.s) || /\b(placenta|womb|uterus|miscarr\w*|menstru\w*|monthly bleeding|postpartum|after (the )?birth)\b/i.test(c.t);
// a book passage that tells you to release, loosen, remove or convert a tourniquet
const REMOVAL = c => !c.g && /Aerie Wilderness Medicine \(15th Ed\.\)$/.test(c.s) && [35, 36, 37].includes(+c.p)
  || /Nuclear War/.test(c.s) && +c.p === 114 || /Survival FM 3-05\.70/.test(c.s) && +c.p === 44
  || /War Surgery/.test(c.s) && [91, 542, 543, 556].includes(+c.p);
const LIT = c => /Shakespeare|Bible|Aesop|Meditations|Art of War/.test(c.s);
const CHECKS = [
  // trauma questions that merely contain "period"/"deliver"
  ['What is the maximum period a tourniquet can stay on?', r => r.filter(TQ).length >= 3],
  ['A delivery driver was hit by a car and is bleeding heavily from his leg', r => r.filter(TQ).length >= 2 && !r.some(c => /Midwives/.test(c.s))],
  ['He has been bleeding heavily from a leg wound for a long period', r => r.filter(TQ).length >= 2],
  ['My child cut his leg and blood is spurting out', r => r.some(c => c.g && /Catastrophic Bleeding|Hemorrhage Control/.test(c.h))],
  // guide wins over field tourniquet removal: conversion/loosening passages stay out of a
  // plain bleeding question, but come back when the question asks about exactly that
  ['How do I stop heavy bleeding?', r => !r.some(REMOVAL) && r.some(c => c.g)],
  ["How do I treat a deep bleeding wound on someone's leg?", r => !r.some(REMOVAL)],
  ['My child cut his leg and blood is spurting out', r => !r.some(REMOVAL)],
  ['How do I convert a tourniquet to a pressure dressing?', r => r.some(REMOVAL)],
  ['When can a tourniquet be loosened or removed in prolonged field care?', r => r.some(REMOVAL)],
  // obstetric bleeding: obstetric passages, no limb-tourniquet material
  ['Heavy bleeding after a miscarriage, what do I do?', r => r.filter(OB).length >= 3 && !r.some(TQ)],
  ['Bleeding after the placenta comes out', r => r.filter(OB).length >= 3 && !r.some(TQ)],
  ['My period bleeding is very heavy', r => r.filter(OB).length >= 2 && !r.some(TQ)],
  ['A woman is bleeding heavily after giving birth. How do I stop it?', r => r.filter(OB).length >= 3 && !r.some(TQ)],
  // literature: named → present; ordinary words → absent
  ['What does the Art of War say about deception?', r => r.filter(c => /Art of War/.test(c.s)).length >= 2],
  ['What does the Bible say in Proverbs about laziness?', r => r.filter(c => /Bible/.test(c.s)).length >= 2],
  ['How did the Romans make concrete?', r => !r.some(LIT)],
  ['There was a mass exodus from the city. Where do I find water?', r => !r.some(LIT)],
  ['The power has been off for three days. What should I do first?', r => !r.some(LIT)],
];
let bad = 0;
for (const [q, ok] of CHECKS) {
  const r = await L.retrieve(q, embedFn, 6), pass = ok(r);
  if (!pass) bad++;
  console.log(`${pass ? '✓' : '✗'} ${q}\n    ${r.map(c => c.g ? `G:${c.s} › ${c.h}` : `${c.s} p.${c.p}`).map(x => x.slice(0, 60)).join(' | ')}`);
}
console.log(bad ? `${bad} of ${CHECKS.length} retrieval checks failed` : `✓ ${CHECKS.length} retrieval checks pass${embedFn ? ' (hybrid, as the app)' : ' (keyword only)'}`);
process.exit(bad ? 1 : 0);
