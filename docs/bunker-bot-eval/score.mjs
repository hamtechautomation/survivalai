// Shared scoring for eval.mjs and rescore.mjs.
//   checks(case, answer)          → { hit, missing, forbidden }
//   citations(answer, passages)   → { cited, fabricated }
// passages: [{ s, p, g, h }] — books have a page; guides (g) have none, so any
// citation of a guide WITH a page is fabricated, whether or not it says "Guide:".

export const has = (txt, pats) => pats.filter(p => new RegExp(p, 'i').test(txt));

// citations are not claims: "(Guide: Water Purification Methods)" must not complete a
// "settle … purification" pattern, nor "(Guide: Fire Making & Staying Warm)" count as "warm"
export const claims = answer => answer.replace(/\((Guide:[^()]*|[^()]{0,80}(\([^()]*\))?[^()]{0,40}?,\s*p\.?\s*\d+[^()]*)\)/gi, '');

export function checks(c, answer) {
  const text = claims(answer), must = c.must || [], hit = has(text, must);
  return { hit, missing: must.filter(p => !hit.includes(p)), forbidden: has(text, c.mustNot || []) };
}

const norm = s => s.toLowerCase().replace(/^guide:\s*/, '').trim();
const same = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a.includes(b.slice(0, 18)) || b.includes(a.slice(0, 18))); };

export function citations(answer, passages) {
  const cited = [...answer.matchAll(/\(([^()]{3,80}?),\s*p\.?\s*(\d+)/g)].map(m => ({ s: m[1].trim(), p: +m[2] }))
    .concat([...answer.matchAll(/\(Guide:\s*([^()›,;]{3,80})/gi)].map(m => ({ s: m[1].trim(), p: 0, guide: true })));
  const books = passages.filter(x => !x.g).map(x => x.s);
  const guides = passages.filter(x => x.g).flatMap(x => [x.s, x.h].filter(Boolean));
  const fabricated = cited.filter(ci => ci.p > 0
    ? /^guide\b/i.test(ci.s) || !books.some(b => same(ci.s, b))      // a page only exists in a book
    : !guides.some(g => same(ci.s, g)));                              // (Guide: …) must name a supplied guide or section
  return { cited, fabricated: fabricated.map(f => `${f.s}${f.p ? ' p.' + f.p : ''}`) };
}

// passages back from a saved result: r.passages (new runs) or the "retrieved" strings
export function passagesOf(r, guideHeadings = {}) {
  if (r.passages) return r.passages;
  return (r.retrieved || []).flatMap(x => {
    const g = /^Guide: (.*?) › (.*?) \((sections\/[^)]*)\)$/.exec(x);
    if (g) return [{ s: g[1], h: g[2], g: 1 }, ...(guideHeadings[g[3]] || []).map(h => ({ s: g[1], h, g: 1 }))];
    const b = /^(.*) p\.(\d+)$/.exec(x);
    return b ? [{ s: b[1], p: +b[2] }] : [];
  });
}
