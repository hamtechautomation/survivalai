// Shared scoring for eval.mjs and rescore.mjs.
//   checks(case, answer)          → { hit, missing, forbidden }
//   citations(answer, passages)   → { cited, fabricated }
// passages: [{ s, p, g, h }] — books have a page; guides (g) have none, so any
// citation of a guide WITH a page is fabricated, whether or not it says "Guide:".

export const has = (txt, pats) => pats.filter(p => new RegExp(p, 'i').test(txt));

// citations are not claims: "(Guide: Water Purification Methods)" must not complete a
// "settle … purification" pattern, nor "(Guide: Fire Making & Staying Warm)" count as "warm"
export const claims = answer => answer.replace(/\((?:[^()]|\([^()]*\))*\)/g, m => parseCitations(m).length ? '' : m);

export function checks(c, answer) {
  const text = claims(answer), must = c.must || [], hit = has(text, must);
  // mustNotRaw: checked with the citations left in (e.g. a figure attributed to a Guide)
  return { hit, missing: must.filter(p => !hit.includes(p)), forbidden: has(text, c.mustNot || []).concat(has(answer, c.mustNotRaw || [])) };
}

const norm = s => s.toLowerCase().replace(/^guide:\s*/, '').replace(/\s+/g, ' ').trim();
const same = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a.includes(b.slice(0, 18)) || b.includes(a.slice(0, 18))); };

// Every parenthesised citation, including titles with their own parentheses
// ("(Where There Is No Doctor (Hesperian), p.129)"), bare pages ("(p.231)") and
// several in one bracket ("(Guide: X; Aerie Wilderness Medicine, p.36)").
export function parseCitations(answer) {
  const out = [];
  let last = '';   // the book cited last: a bare "(see p. 159)" points into the book being quoted
  for (const m of answer.matchAll(/\((?:[^()]|\([^()]*\))*\)/g)) {
    for (let part of m[0].slice(1, -1).split(/;\s*/)) {
      part = part.trim();
      const g = /^Guide:\s*([^›;]{3,120}?)(?:\s*›\s*([^;]{3,120}?))?(?:,\s*pp?\.?\s*(\d+))?\s*$/i.exec(part);
      if (g) { out.push({ s: g[1].trim(), h: g[2] ? g[2].trim() : '', p: g[3] ? +g[3] : 0, guide: true }); last = ''; continue; }
      const b = /^(.{0,140}?),?\s*\bpp?\.?\s*(\d+)(?:\s*[-–]\s*\d+)?\s*$/i.exec(part);   // "p.12", "p. 12", "p 12"
      if (!b) continue;
      let title = b[1].replace(/,\s*$/, '').trim();
      // "(see Where There Is No Doctor, p.158)" names a book; a bare "(see p. 159)" (the book's
      // own cross-reference, copied) is a citation of the book quoted just before it
      if (/^see\b/i.test(title)) title = title.replace(/^see\b\s*/i, '') || last;
      if (title) last = title;
      out.push({ s: title, p: +b[2] });
    }
  }
  return out;
}

export function citations(answer, passages) {
  const cited = parseCitations(answer);
  const books = passages.filter(x => !x.g), guides = passages.filter(x => x.g);
  const guideNames = guides.flatMap(x => [x.s, x.h].filter(Boolean));
  // a chunk starts on page p and can run onto the next page
  const pageOk = (list, p) => list.some(x => p === +x.p || p === +x.p + 1);
  const fabricated = cited.filter(ci => {
    if (ci.guide) return ci.p > 0 || !(guideNames.some(g => same(ci.s, g)) || (ci.h && guideNames.some(g => same(ci.h, g))));
    if (!ci.s) return !pageOk(books, ci.p);                               // bare "(p.231)": some supplied book page
    const named = books.filter(b => same(ci.s, b.s));
    if (!named.length) return true;                                       // a guide with a page, or a source not supplied
    return !pageOk(named, ci.p);                                          // right book, page not among the passages
  });
  return { cited, fabricated: fabricated.map(f => `${f.guide ? 'Guide: ' : ''}${f.s || '(no title)'}${f.p ? ' p.' + f.p : ''}`) };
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
