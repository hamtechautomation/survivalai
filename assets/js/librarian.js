/* librarian.js — Personal Library Manager + PDF RAG for Bunker Bot */
'use strict';

const Librarian = (() => {

  const LS_ENTRIES = 'll-library-entries';
  const LS_NOTES   = 'll-library-notes';

  // ── Personal library entries ──────────────────────────────
  let entries = [];

  function loadEntries() {
    try { entries = JSON.parse(localStorage.getItem(LS_ENTRIES) || '[]'); }
    catch { entries = []; }
    return entries;
  }

  function saveEntries() {
    localStorage.setItem(LS_ENTRIES, JSON.stringify(entries));
  }

  function addEntry(data) {
    const entry = {
      id:     Date.now().toString(36) + Math.random().toString(36).slice(2),
      title:  data.title  || 'Untitled',
      author: data.author || '',
      url:    data.url    || '',
      desc:   data.desc   || '',
      tags:   (data.tags  || '').split(',').map(t => t.trim()).filter(Boolean),
      notes:  data.notes  || '',
      added:  new Date().toISOString().slice(0, 10)
    };
    entries.unshift(entry);
    saveEntries();
    return entry;
  }

  function updateEntry(id, data) {
    const i = entries.findIndex(e => e.id === id);
    if (i === -1) return null;
    entries[i] = {
      ...entries[i], ...data,
      tags: (data.tags || '').split(',').map(t => t.trim()).filter(Boolean)
    };
    saveEntries();
    return entries[i];
  }

  function removeEntry(id) {
    entries = entries.filter(e => e.id !== id);
    saveEntries();
  }

  function exportLibrary() {
    const blob = new Blob(
      [JSON.stringify({ entries, notes: getNotes(), exported: new Date().toISOString() }, null, 2)],
      { type: 'application/json' }
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'last-light-library.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function importLibrary(jsonText) {
    try {
      const data = JSON.parse(jsonText);
      if (Array.isArray(data.entries)) {
        const seen = new Set(entries.map(e => e.id));
        data.entries.forEach(e => { if (!seen.has(e.id)) entries.push(e); });
        saveEntries();
      }
      if (data.notes) localStorage.setItem(LS_NOTES, data.notes);
      return true;
    } catch { return false; }
  }

  // ── Knowledge-base notes ──────────────────────────────────
  function getNotes() {
    return localStorage.getItem(LS_NOTES) || '';
  }

  function saveNotes(text) {
    localStorage.setItem(LS_NOTES, text);
  }

  // ── PDF RAG ───────────────────────────────────────────────
  let pdfChunks  = null;
  let pdfSources = {};          // source title → PDF filename (citation links)
  let pdfPageNumbers = false;   // chunk .p is a real PDF page (index built after 2026-11)
  let pdfLoaded  = false;
  let pdfLoading = false;
  let corpus = [];              // what retrieval searches: book chunks + guide passages

  // ── The site's own guides (search/guide-chunks.js, built by pdfs/guides.py) ──
  // Current UK advice, written for this site, so it should be in front of the
  // model next to the older books it overrules where they disagree. Loaded as
  // a <script> rather than fetched so it works from file:// too. A guide
  // passage has no page: .u is its section link and .g marks it as a guide.
  let guideChunks = [], guideEmb = null, guideMeta = null, guidesPromise = null;
  function rootPrefix() {
    return window.location.pathname.match(/\/(sections|pdfs)\//) ? '../' : '';
  }
  function loadGuides() {
    if (guidesPromise) return guidesPromise;
    guidesPromise = new Promise(resolve => {
      if (window.BUNKER_GUIDE_INDEX || typeof document === 'undefined') return resolve();
      const s = document.createElement('script');
      s.src = rootPrefix() + 'search/guide-chunks.js';
      s.onload = s.onerror = () => resolve();
      document.head.appendChild(s);
    }).then(() => {
      const ix = window.BUNKER_GUIDE_INDEX;
      if (!ix || !Array.isArray(ix.chunks)) return false;
      guideChunks = ix.chunks.map(c => ({ ...c, g: 1 }));
      if (ix.emb && ix.dims) {
        try {
          const bin = atob(ix.emb), m = new Int8Array(bin.length);
          for (let i = 0; i < bin.length; i++) m[i] = bin.charCodeAt(i);
          if (m.length === guideChunks.length * ix.dims) { guideEmb = m; guideMeta = ix; }
        } catch { guideEmb = null; }
      }
      return true;
    }).catch(() => false);
    return guidesPromise;
  }

  async function loadPdfChunks(onProgress) {
    if (pdfLoaded || pdfLoading) return pdfLoaded;
    pdfLoading = true;
    try {
      onProgress?.('Loading the book index…');
      const guides = loadGuides();
      const inSub = window.location.pathname.match(/\/(sections|pdfs)\//);
      /* no-cache = revalidate (a cheap 304 when unchanged). The site is served
         with a 1-year max-age, so a plain fetch would keep a stale index —
         e.g. one with pre-2026-11 fake page numbers — in the HTTP cache forever. */
      const r = await fetch((inSub ? '../' : '') + 'search/pdf-chunks.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      onProgress?.('Reading the book index…');
      const data = await r.json();
      pdfChunks = data.chunks || [];
      pdfSources = data.sources || {};
      pdfPageNumbers = data.pages === 'pdf';
      pdfLoaded = pdfChunks.length > 0;
      onProgress?.(pdfLoaded ? 'Book index ready.' : 'The book index is empty.');
    } catch (e) {
      pdfChunks = [];
      pdfLoaded = false;
      onProgress?.('This copy has no book index, so Bunker Bot answers from the guides only.');
    }
    await loadGuides();
    corpus = pdfChunks.concat(guideChunks);
    _idf = null;
    pdfLoading = false;
    return pdfLoaded;
  }

  // The guides use British spelling and most of the books American: index and
  // search both as one word, or a rare spelling outweighs the common one.
  const SPELLING = new Map(Object.entries({
    mould:'mold', fibre:'fiber', aluminium:'aluminum', anaemia:'anemia', faeces:'feces', faecal:'fecal',
    oedema:'edema', sulphur:'sulfur', sulphate:'sulfate', fertiliser:'fertilizer', hypoglycaemia:'hypoglycemia', hyperglycaemia:'hyperglycemia',
    haemorrhage:'hemorrhage', haemorrhaging:'hemorrhaging', haemorrhagic:'hemorrhagic', diarrhoea:'diarrhea', anaesthetic:'anesthetic', anaesthesia:'anesthesia',
    vapour:'vapor', colour:'color', defence:'defense', metre:'meter', metres:'meters',
    litre:'liter', litres:'liters', tyre:'tire', tyres:'tires', plough:'plow', behaviour:'behavior',
    neighbour:'neighbor', pasteurise:'pasteurize', pasteurisation:'pasteurization', sterilise:'sterilize', galvanised:'galvanized', centre:'center',
    grey:'gray',
  }));
  const oneSpelling = t => SPELLING.get(t) || t;

  function tokenise(text) {
    return (text || '').toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
  }

  // ── Survival-domain query expansion (keep in sync with bunkerbot.py) ──
  // BM25 alone matches words, not intent: "stop heavy bleeding" used to surface
  // postpartum chapters because they say "bleeding" most often. Expanding the
  // query with domain synonyms (at reduced weight, so the user's own words still
  // dominate) pulls in the chunks that say "tourniquet" and "direct pressure".
  const SYNONYMS = {
    bleeding: ['hemorrhage','haemorrhage','tourniquet','wound','pressure','dressing'],
    bleed:    ['hemorrhage','tourniquet','wound','pressure'],
    blood:    ['bleeding','hemorrhage'],
    broken:   ['fracture','splint','bone'],
    fracture: ['splint','bone','broken'],
    sprain:   ['splint','swelling','ligament'],
    burn:     ['scald','blister','dressing'],
    choking:  ['airway','heimlich','obstruction'],
    poison:   ['poisoning','toxin','antidote','venom'],
    snakebite:['venom','snake','bite','antivenom'],
    infection:['antibiotic','sepsis','pus','infected'],
    infected: ['antibiotic','infection','pus'],
    fever:    ['temperature','infection'],
    purify:   ['purification','disinfect','boil','chlorine','iodine','filter','potable'],
    filter:   ['filtration','purify','sand','charcoal'],
    // the guides and most of the books use different words for these
    petrol:['gasoline'], torch:['flashlight'], paracetamol:['acetaminophen'], adrenaline:['epinephrine'], gasoline:['petrol'], flashlight:['torch'],
    acetaminophen:['paracetamol'], epinephrine:['adrenaline'],
    diarrhea: ['diarrhoea','dehydration','rehydration','dysentery'],
    diarrhoea:['diarrhea','dehydration','rehydration','dysentery'],
    dehydration: ['rehydration','fluids','salts'],
    rehydration: ['drink','salt','sugar','dehydration'],
    ors:      ['rehydration','salts','drink','dehydration'],
    drink:    ['potable','purify','purification'],
    dirty:    ['contaminated','purify'],
    hypothermia: ['cold','exposure','shivering','warming'],
    frostbite:['freezing','thaw','extremities'],
    heatstroke: ['hyperthermia','cooling','dehydration'],
    stitches: ['suture','laceration','closure'],
    suture:   ['stitches','laceration','wound'],
    birth:    ['labor','labour','delivery','childbirth'],
    pregnant: ['pregnancy','labor','birth','danger'],
    baby:     ['infant','newborn'],
    tooth:    ['dental','toothache','teeth'],
    toothache:['dental','tooth','cavity'],
    fire:     ['tinder','kindling','ignite','ember'],
    navigation: ['compass','bearing','chart','position'],
    latitude: ['celestial','sextant','polaris','altitude'],
    antenna:  ['dipole','wavelength','wire','aerial'],
    radio:    ['transmitter','receiver','frequency','antenna'],
    signal:   ['mirror','flare','rescue','distress'],
    shelter:  ['insulation','lean','tarp'],
    forage:   ['edible','plants','wild'],
    edible:   ['forage','plants','poisonous'],
    trap:     ['snare','deadfall','bait'],
    knot:     ['rope','lashing','hitch','bend'],
    solar:    ['panel','photovoltaic','battery','charge'],
    radiation:['fallout','nuclear','iodide','shielding'],
    compost:  ['humanure','manure','soil'],
  };
  const SYN_WEIGHT = 0.55, STEM_WEIGHT = 0.7;

  // Domain routing: when a query is clearly about X, gently boost the books
  // that are authorities on X (and cool obviously-wrong ones). Multipliers are
  // mild — BM25 relevance still decides within a domain. Substring source match.
  const DOMAIN_RULES = [
    // (no bare "period"/"deliver": "the maximum period a tourniquet can stay on" and
    // "a delivery driver … bleeding from his leg" are not obstetric; see OBSTETRIC_PHRASES)
    { name:'obstetric', triggers:['pregnan','birth','labour','postpartum','midwif','uterus','breastfeed','infant','newborn','childbirth',
      'miscarr','abortion','placent','womb','afterbirth','menstru','vagin'],
      phrases:/\b((heavy|painful|long|irregular|monthly) periods?|periods? (are|is|so|very|too) (heavy|painful|long)|my periods?|her periods?|after (the )?(birth|delivery|delivering)|delivering (the |a |her )?baby|gave birth|giving birth|just delivered|in labor)\b/i,
      boost:{ 'Midwives':1.4 },
      // the guides' own sections on birth (Postpartum Haemorrhage leads with
      // massaging the womb from outside) rather than every medical-guide chunk
      guideHeadings:[/postpartum|childbirth|birth|labou?r|pregnan|miscarr|placenta/i, 2.0] },
    { name:'dental', triggers:['tooth','teeth','dental','gum','cavit','denture','toothache'],
      boost:{ 'Dentist':1.5 } },
    // (not for bleeding in pregnancy, after birth or with periods: those are the obstetric books' job)
    { name:'trauma', unless:'obstetric', triggers:['bleed','hemorrhag','haemorrhag','wound','fractur','tourniquet','gunshot','lacerat','splint','sprain','burn','suture','stitch'],
      boost:{ 'War Surgery':1.3, 'Special Forces':1.3, 'Wilderness Medicine':1.3, 'First Aid':1.3, 'No Doctor':1.15 },
      guideBoost:{ 'Field First Aid':1.3, 'Medical & First Aid':1.3 },   // by exact guide title
      demote:{ 'Midwives':['obstetric',0.7], 'Dentist':['dental',0.7] } },
    // Bleeding control changed after these books were written: Where There Is No
    // Doctor (2010 text) says "do not use a tourniquet"; FM 4-25.11 (2002) and the
    // Army survival manuals (2002, 1957) make it a last resort after 30 minutes of
    // pressure. The guides, Aerie (15th ed.) and current UK first aid say a
    // tourniquet straight away for life-threatening limb bleeding.
    { name:'haemorrhage', triggers:['bleed','hemorrhag','haemorrhag','tourniquet'],
      demote:{ 'No Doctor':['obstetric',0.5], 'FM 4-25.11':['obstetric',0.5],
               'Survival FM 3-05.70':['obstetric',0.5], 'FM 21-76 (1957)':['obstetric',0.5] } },
    { name:'water', triggers:['purif','disinfect','potable','chlorin','iodin','filtrat'],
      boost:{ 'Hygiene':1.4, 'Survival FM':1.2, 'No Doctor':1.1 } },
    { name:'navigation', triggers:['navigat','latitude','longitude','sextant','celestial','bearing','compass','chart','polaris'],
      boost:{ 'Navigator':1.35 } },
    { name:'radio', triggers:['radio','antenna','frequenc','transmit','receiver','morse','dipole','shortwave','aerial'],
      boost:{ 'Signal':1.4 } },
    { name:'nbc', triggers:['radiat','fallout','nuclear','iodide'],
      boost:{ 'Nuclear War':1.5, 'Survival FM':1.15 } },
  ];
  // Literary/scripture sources are ~40% of the corpus and pure noise for how-to
  // queries ("The power has been off for three days…" ranked King John first),
  // so they are cooled unless the question names one of these works.
  const LITERARY = ['Shakespeare','Bible','Aesop','Meditations','Art of War'];
  const LITERARY_DEMOTE = 0.5;
  // Names of those works, their authors, books and plays (matched on the raw question,
  // so "the Art of War", "Sun Tzu" or "Psalm 23" keep their source at full weight).
  // Words that are also ordinary English ("the Romans", "a mass exodus", "a tempest",
  // "oh god") count only when the question asks what a text says.
  const cueRe = words => new RegExp('\\b(' + words.join('|') + ')\\b', 'i');
  const LITERARY_CUES = cueRe([
    'shakespeare', 'hamlet', 'macbeth', 'king lear', 'othello', 'romeo', 'juliet', 'julius caesar',
    'midsummer', 'twelfth night', 'merchant of venice', 'much ado', 'coriolanus', 'sonnets?', 'bible', 'biblical',
    'king james', 'kjv', 'scriptures?', 'psalms?', 'ecclesiastes', 'leviticus', 'deuteronomy', 'isaiah', 'jeremiah',
    'corinthians', 'gospels?', 'aesop', 'fables?', 'marcus aurelius', 'aurelius', 'stoics?', 'stoicism', 'sun tzu',
    'art of war', 'literature', 'poems?', 'poetry']);
  const LITERARY_MAYBE = cueRe(['genesis', 'exodus', 'romans', 'revelation', 'proverbs?', 'tempest', 'testament',
    'god', 'jesus', 'prayers?', 'verses?', 'meditations', 'king john', 'henry (iv|v|vi|viii)', 'richard (ii|iii)',
    'as you like it']);
  const LITERARY_ASK = /\b(say|says|said|teach|teaches|quotes?|quotation|chapter|passage|book of|line from|lines from|written in)\b/i;
  const namesLiterature = q => LITERARY_CUES.test(q) || (LITERARY_MAYBE.test(q) && LITERARY_ASK.test(q));
  // The site's own guides are current UK advice; where a 1950s–2000s manual
  // disagrees (tourniquets, spring water) the guide should be in front of the
  // model. Applied to the BM25 score (which feeds the fused rank), so a guide
  // still has to match the question.
  const GUIDE_WEIGHT = 1.5;
  // Question words that only add noise to BM25 ("what should I do first" matched
  // Shakespeare). Dropped from the query only; the index keeps every word.
  const STOP = new Set(('the and for are was were has have had been being how what when where which who whom why '
    + 'can could would should will shall may might must does did doing done this that these those there their they them '
    + 'then than from into onto about with without you your yours our ours its his her hers she him any all some just '
    + 'also very much many more most other such only own same too not nor yet out off get got let lets one ive dont im').split(' '));

  // A trauma question that isn't about birth or periods: cool postpartum passages wherever
  // they sit (Where There Is No Doctor's "HEMORRHAGING (HEAVY BLEEDING)" after
  // childbirth was the top vector match for "How do I stop heavy bleeding?").
  const OBSTETRIC_TEXT = /\b(placenta|womb|uterus|postpartum|afterbirth|miscarriage)\b/i;
  const OBSTETRIC_TEXT_DEMOTE = 0.5;
  // …and the other way round: bleeding in pregnancy, after birth or with periods
  // is never a tourniquet question ("bleeding" expands to "tourniquet" above).
  const TOURNIQUET_TEXT = /\btourniquets?\b/i;
  const TRAUMA_WORDS = /\b(tourniquets?|legs?|arms?|thighs?|limbs?|hands?|feet|foot|necks?|wounds?|wounded|cuts?|hit|crash\w*|collision|stab\w*|spurt\w*|gunshot|shot|lacerat\w*|amputat\w*|knife|glass|injur\w*|accident)\b/i;
  // In a birth question an injury has to be named as one: "a deep cut on her foot",
  // "she cut her hand badly", "bleeding from his leg", "a knife wound" are; "cut the
  // cord", "her hands and feet are cold", "a hand inside", "blood running down her
  // legs", "an oxytocin shot", "a glass of water" are not.
  const BODY = '(hands?|feet|foot|fingers?|toes?|legs?|arms?|thighs?|limbs?|necks?|head|face|scalp)';
  const BIRTH_INJURY = new RegExp('\\b(tourniquets?|wounds?|wounded|cuts?|cutting|gash\\w*|hit by|was hit|crash\\w*|collision|stab\\w*|gunshot|shot (in|through|by)|lacerat\\w*|amputat\\w*|knife|(broken |on |piece of )glass|injur\\w*|accident)\\b'
    + '|\\b' + BODY + ' (is |are |was |were |keeps? )?(bleed\\w*|gash\\w*|crush\\w*|broken|spurt\\w*)\\b'
    + '|\\b(bleed\\w*|spurt\\w*|pour\\w*) (badly |heavily |a lot )?(out )?from (her|his|the|my|their|a|one) ' + BODY + '\\b'
    + '|\\b(crush\\w*|broke|broken|hurt) (her|his|the|my|their) ' + BODY + '\\b', 'i');
  const NOT_INJURY = /\b(cut|cuts|cutting)\b[^.?!]{0,20}\bcord\b|\bcord\b[^.?!]{0,15}\b(cut|cutting)\b|\bepisiotom\w*/gi;
  const namesInjury = (q, birth) => birth ? BIRTH_INJURY.test(q.replace(NOT_INJURY, ' ')) : TRAUMA_WORDS.test(q);
  // Where the injury is. In the birth canal or belly ("her episiotomy cut", "she tore
  // and the wound is bleeding", "a perineal laceration", "a cut inside her vagina",
  // "bleeding from the vagina" after a car accident) it is the obstetric books' job,
  // never a tourniquet. Only a wound named on a limb or the head ("a deep cut on her
  // foot", "she cut her hand") makes a birth question a wound question; a pregnancy
  // with trauma and no such place ("hit by a car") keeps both obstetric and trauma books.
  const BIRTH_CANAL = /\b(vagina\w*|perine\w*|tear|tore|torn|episiotom\w*|stitch\w*|womb|uterus|cervix|belly|abdom\w*)\b/i;
  const LIMB = new RegExp('\\b' + BODY + '\\b', 'i');
  const OUTSIDE_TRAUMA = /\b(hit by|was hit|crash\w*|collision|stab\w*|gunshot|shot (in|through|by)|knife|glass|accident|amputat\w*|tourniquets?)\b/i;

  // tokens → [ [term, weight] ] with synonyms + naive singular/plural variants
  function expandQuery(query) {
    const base = [...new Set(tokenise(query).map(oneSpelling))].filter(t => !STOP.has(t));
    const weights = {};
    for (const t of base) weights[t] = 1.0;
    for (const t of base) {
      for (const s of (SYNONYMS[t] || []))
        if (!(weights[s] >= SYN_WEIGHT)) weights[s] = SYN_WEIGHT;
      const v = t.endsWith('s') ? t.slice(0, -1) : t + 's';
      if (v.length >= 3 && !(weights[v] >= STEM_WEIGHT)) weights[v] = STEM_WEIGHT;
    }
    return Object.entries(weights);
  }

  // which domain rules fire for these (expanded) terms → per-source factor
  function sourceMultipliers(terms, query = '') {
    const fired = new Set();
    for (const rule of DOMAIN_RULES)
      if (terms.some(([t]) => rule.triggers.some(trig => t.startsWith(trig))) || (rule.phrases && rule.phrases.test(query)))
        fired.add(rule.name);
    // An injury named in the question keeps it a trauma question even when it also
    // mentions birth or periods ("she gave birth last week and cut her leg badly").
    // ("cut the cord", "her hands and feet are cold" are not injuries in a birth question)
    const birth = fired.has('obstetric'), canal = birth && BIRTH_CANAL.test(query);
    let injury = namesInjury(query, birth);
    // a tear, episiotomy or injury inside the birth canal is a birth injury, not a trauma wound
    if (injury && canal && !OUTSIDE_TRAUMA.test(query) && !LIMB.test(query)) injury = false;
    if (!injury) for (const rule of DOMAIN_RULES) if (rule.unless && fired.has(rule.unless)) fired.delete(rule.name);
    const mult = {};
    // an injury on a limb or the head in a birth question ("she gave birth yesterday and
    // cut her foot") makes it a wound question: no birth boosts, outdated tourniquet
    // books still turned down, birth passages turned down (not dropped)
    const woundAfterBirth = birth && injury && fired.has('trauma') && LIMB.test(query) && !canal;
    if (fired.has('trauma') && (!birth || woundAfterBirth)) mult.offObstetric = OBSTETRIC_TEXT_DEMOTE;
    // bleeding in the birth canal or belly is never a tourniquet question, trauma or not
    if (birth && (!injury || canal)) mult.offTourniquet = OBSTETRIC_TEXT_DEMOTE;
    if (!namesLiterature(query))
      for (const src of LITERARY) mult[src] = LITERARY_DEMOTE;
    for (const rule of DOMAIN_RULES) {
      if (!fired.has(rule.name)) continue;
      if (rule.name === 'obstetric' && woundAfterBirth) continue;
      for (const src in (rule.boost || {})) mult[src] = (mult[src] || 1) * rule.boost[src];
      for (const g in (rule.guideBoost || {})) mult['guide:' + g] = (mult['guide:' + g] || 1) * rule.guideBoost[g];
      if (rule.guideHeadings) (mult.guideHeadings = mult.guideHeadings || []).push(rule.guideHeadings);
      for (const src in (rule.demote || {})) {
        const [unless, f] = rule.demote[src];
        if (!fired.has(unless) || (unless === 'obstetric' && woundAfterBirth)) mult[src] = (mult[src] || 1) * f;
      }
    }
    return mult;
  }

  // ── BM25 index stats (built once, cached) ──
  // Proper IDF weighting matters: with large literary texts (Bible,
  // Shakespeare) in the same flat index, raw term-frequency lets common
  // words drown out concentrated technical terms. IDF rewards rare,
  // discriminative terms so a medical query surfaces the medical books.
  let _idf = null, _avgdl = 1, _docTokens = null;
  function buildStats() {
    const N = corpus.length;
    const df = {};
    _docTokens = new Array(N);
    let total = 0;
    for (let i = 0; i < N; i++) {
      const c = corpus[i];
      const words = tokenise(c.g ? `${c.s} ${c.h} ${c.t}` : c.t).map(oneSpelling);
      _docTokens[i] = words;
      total += words.length;
      for (const w of new Set(words)) df[w] = (df[w] || 0) + 1;
    }
    _avgdl = total / N || 1;
    _idf = {};
    for (const w in df) _idf[w] = Math.log(1 + (N - df[w] + 0.5) / (df[w] + 0.5));
  }

  // BM25 ranking over the chunk corpus — with weighted query expansion and
  // domain-aware source routing (see expandQuery / sourceMultipliers above)
  function searchChunks(query, topK = 4) {
    if (!corpus.length) return [];
    if (!_idf) buildStats();
    const qTerms = expandQuery(query);
    if (!qTerms.length) return [];
    const mult = sourceMultipliers(qTerms, query);

    const k1 = 1.5, b = 0.75;
    const scored = corpus.map((chunk, i) => {
      const words = _docTokens[i];
      const dl = words.length || 1;
      const freq = {};
      for (const w of words) freq[w] = (freq[w] || 0) + 1;
      let score = 0;
      for (const [t, wgt] of qTerms) {
        const f = freq[t]; if (!f) continue;
        const idf = _idf[t] || 0;
        score += wgt * idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * dl / _avgdl));
      }
      // book-title keys ('First Aid') must not also hit guide titles ("Field First Aid");
      // guides get their own boosts by exact title (rule.guideBoost)
      if (score > 0 && !chunk.g) for (const key in mult) {
        if (chunk.s.includes(key)) score *= mult[key];
      }
      if (chunk.g && mult['guide:' + chunk.s]) score *= mult['guide:' + chunk.s];
      if (chunk.g && mult.guideHeadings) for (const [re, f] of mult.guideHeadings) if (re.test(chunk.h || '')) score *= f;
      if (mult.offObstetric && OBSTETRIC_TEXT.test(chunk.t)) score *= mult.offObstetric;
      if (mult.offTourniquet && TOURNIQUET_TEXT.test(chunk.t)) score *= mult.offTourniquet;
      if (chunk.g) score *= GUIDE_WEIGHT;
      return { i, score };
    });

    return scored
      .filter(s => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map(s => corpus[s.i]);
  }

  // ── Semantic index (optional — built by pdfs/embed.py) ──
  // BM25 misses questions worded differently from the books ("make river
  // water safe to drink" never says "purification"), so when the int8
  // embedding matrix is present and the caller can embed the query (Ollama),
  // both rankings are fused with reciprocal-rank fusion. In a 15-question
  // eval this fixed the retrieval misses and removed fabricated citations.
  let emb = null, embMeta = null, embTried = false;

  async function loadEmbeddings() {
    if (embTried) return !!emb;
    embTried = true;
    if (!corpus.length) return false;
    let pdfEmb = null, meta = null;
    if (pdfLoaded) try {
      const base = rootPrefix() + 'search/pdf-embeddings';
      const m0 = await (await fetch(base + '.json', { cache: 'no-cache' })).json();
      const fp = `${pdfChunks.length}:` + pdfChunks.filter((_, i) => i % 1000 === 0).map(c => `${c.s}|${c.p}`).join(',');
      const r = m0.fingerprint === fp && await fetch(base + '.bin', { cache: 'no-cache' });   // stale if chunks rebuilt since embed.py ran
      const m = r && r.ok ? new Int8Array(await r.arrayBuffer()) : null;
      if (m && m.length === m0.count * m0.dims) { pdfEmb = m; meta = m0; }
    } catch { pdfEmb = null; }
    const gOk = guideEmb && (!meta || (guideMeta.model === meta.model && guideMeta.dims === meta.dims));
    if (!pdfEmb && !gOk) return false;
    meta = meta || guideMeta;
    // one matrix in corpus order; rows without a vector stay zero (never match)
    emb = new Int8Array(corpus.length * meta.dims);
    if (pdfEmb) emb.set(pdfEmb, 0);
    if (gOk) emb.set(guideEmb, pdfChunks.length * meta.dims);
    embMeta = { model: meta.model, dims: meta.dims, queryPrefix: meta.queryPrefix, count: corpus.length };
    return true;
  }

  function vectorSearch(qv, topK) {
    const d = embMeta.dims, n = embMeta.count;
    let norm = 0;
    for (let j = 0; j < d; j++) norm += qv[j] * qv[j];
    norm = Math.sqrt(norm) || 1;
    const q = Float32Array.from(qv, x => x / norm);
    const scores = new Float32Array(n);
    for (let i = 0, o = 0; i < n; i++, o += d) {
      let s = 0;
      for (let j = 0; j < d; j++) s += emb[o + j] * q[j];
      scores[i] = s;
    }
    const idx = Array.from({ length: n }, (_, i) => i);
    return idx.sort((a, b) => scores[b] - scores[a]).slice(0, topK);
  }

  // Hybrid retrieval. embedFn(text) → Promise<number[]> (or throws); without
  // it, or without the index, this is exactly searchChunks().
  // ── Guide wins over expert or outdated book advice ──
  // Where a guide gives the current UK first-aid line, book passages that tell a
  // layperson to do the opposite are left out of the retrieved set, if a guide
  // passage on that topic is among the candidates. Small models otherwise mix
  // them in: "be prepared to remove the tourniquet if bleeding stops" (from
  // Aerie's conversion protocol and the War Surgery TCCC card), "immerse the trunk
  // in warm water … warm-water enemas" (FM 3-05.70) against the guides' "don't put
  // them in a hot bath". Each rule steps aside when the question asks about
  // exactly that (conversion, prolonged care or delayed rescue with a tourniquet
  // on; a bath, immersion or hospital rewarming).
  const sentences = t => t.match(/[^.!?\n]+[.!?]*/g) || [];   // no lookbehind: Safari < 16.4
  const TQ_REMOVAL = /\b(convert\w*|conversion|releas\w*|loosen\w*|remov\w*|tak(e|ing) (it|them) off)\b[^.]{0,50}\btourniquets?\b|\btourniquets?\b[^.]{0,50}\b(convert\w*|conversion|releas\w*|loosen\w*|remov\w*)\b|\btransition\w* (a |the )?tourniquets? to\b|\btourniquets?\b[^.]{0,40}\btransition\w* to (a )?(pressure|hemostatic|haemostatic)/i;
  const TQ_REMOVAL_ASK = /\b(convert\w*|conversion|remov\w*|releas\w*|loosen\w*|transition\w*|take (it |the tourniquet )?off|taking (it |the tourniquet )?off|prolonged|extended care|long.term care|stay on|left on)\b/i;
  // delayed rescue with a tourniquet on: Aerie's conversion rules (within 2 h, not
  // in shock, bleeding controlled, never for an amputation) are what they need.
  // Only genuinely long delays: "waiting for the ambulance", "10 minutes away",
  // "how many minutes should I wait" and a "mountain rescue volunteer" are not.
  const DELAYED_CARE = /\b(days?|tomorrow|overnight|all night|since yesterday|far from (help|a hospital|hospital|anyone)|no help|help is far|cut off|stuck|won.?t come|isn.?t coming|not coming|no way out|trapped|for hours|hours? away|more than (an?|one|two|three|a few|several|\d+) hours?|(two|three|four|five|six|eight|ten|twelve|several|many|[2-9]|\d\d) hours)\b/i;
  const GUIDE_WINS = [
    { name: 'tourniquet removal',
      applies: (q, m) => !m.offTourniquet && /\b(bleed\w*|ha?emorrhag\w*|tourniquets?)\b/i.test(q),
      asks: q => TQ_REMOVAL_ASK.test(q) || (/\btourniquets?\b/i.test(q) && DELAYED_CARE.test(q)),
      guide: /\btourniquets?\b/i,
      advises: TQ_REMOVAL,
      keeps: /\b(do not|don't|never|should not|must not|not be|cannot|until|unless)\b|\bonly\b[^.]{0,40}\b(skilled|medical|trained|physician|doctor|personnel)\b/i },
    { name: 'bath rewarming',
      applies: q => /\b(hypotherm\w*|rewarm\w*|frozen|freezing|cold casualty|too cold|so cold)\b/i.test(q),
      asks: q => /\b(bath|baths|immers\w*|enemas?|shower|tub|hospital)\b/i.test(q),
      guide: /\bhypotherm/i,
      advises: /\b(rewarm\w*|warm\w*)\b[^.]{0,60}\b(immers\w*|baths?|tub|enemas?)\b|\b(immers\w*|baths?)\b[^.]{0,40}\b(warm|hot) (water|bath)\b|\b(warm|hot) (water )?(baths?|showers?|tub)\b|\benemas?\b/i,
      keeps: /\b(do not|don't|never|avoid|not|only in (a )?hospital|hospital only)\b/i },
    // the guides: every untreated source, rain included, still needs treating;
    // FM 3-05.70 calls rainwater "usually safe" and springs "your safest sources"
    { name: 'untreated water safe',
      applies: q => /\b(drink\w*|potable|purif\w*|safe water|water safe|treat\w* water)\b/i.test(q),
      asks: () => false,
      guide: /\b(boil\w*|chlorine dioxide|disinfect\w*)\b/i,
      advises: /\b(rain\w*|springs?|wells?|snow|stream\w*)\b[^.]{0,60}\b(usually |generally |normally )?(safe for drinking|safe to drink|safe source|safest)\b|\bsafest (water )?sources?\b/i,
      keeps: /\b(not|never|still|treat\w*|boil\w*|purif\w*|disinfect\w*|radioactiv\w*)\b/i },
    // the guide's postpartum steps start outside (massage the womb, breastfeed,
    // misoprostol, aortic compression, get help); llama led with A Book for
    // Midwives' "if nothing else will stop the bleeding" internal compression.
    // Demoted, not dropped: those pages (pp.252-253) also hold 2-hand pressure on
    // the belly and the medicines, and are the next step when massage has failed
    // (then they keep their rank). 10 places, because at 3 places (rank 4-6 of 6)
    // both models put the fist-in-the-vagina steps in 5 of 6 first-line answers.
    { name: 'internal compression', demote: 10,
      applies: (q, m) => !!m.offTourniquet && /\b(bleed\w*|ha?emorrhag\w*)\b/i.test(q),
      asks: q => /\b(inside|internal|bimanual|vagina\w*|fist|nothing else|what else|what next|next step|did ?n.?t work|does ?n.?t work|has ?n.?t worked|have ?n.?t worked|not working|no use|failed|still bleeding|won.?t stop|does ?n.?t stop|not stopping|keeps? (on )?bleeding|hours? away|far (away|from)|help is far|no help|not coming)\b/i.test(q),
      guide: /\b(massage the uterus|fundal massage|massag\w* (the )?(womb|uterus))\b/i,
      // ("bimanual exam" is an examination, not compression)
      advises: /\b(hand|fist)\b[^.]{0,60}\b(into|inside) the vagina\b|\b(into|inside) the vagina\b[^.]{0,80}\bfist\b|\bpressure inside the vagina\b|\bbimanual (uterine )?(compression|pressure)\b/i,
      keeps: /\b(do not|don't|never)\b[^.]{0,20}\b(put|push)\b/i },
    // …and A Book for Midwives' womb-infection pages ("If you cannot get medical
    // help, treat the woman at home … Giving antibiotics at home") answered a
    // bleeding question. Demoted, not dropped, and only for home treatment of an
    // infection: "seek medical help fast … and give antibiotics" (Where There Is
    // No Doctor's miscarriage page) is not that.
    { name: 'infection antibiotics', demote: 3,
      applies: (q, m) => !!m.offTourniquet && /\b(bleed\w*|ha?emorrhag\w*)\b/i.test(q) && !/\b(infect\w*|fever|smell\w*|pus|temperature|antibiotics?)\b/i.test(q),
      asks: () => false,
      guide: /\b(massage the uterus|fundal massage|massag\w* (the )?(womb|uterus))\b/i,
      advises: /\bantibiotics? at home\b|\btreat (the woman|the mother|her) at home\b/i,
      keeps: /\b(do not|don't|never)\b/i },
  ];
  function advises(rule, c) {
    if (c.g) return false;
    const key = '_gw_' + rule.name;
    if (c[key] === undefined) c[key] = sentences(c.t).some(x => rule.advises.test(x) && !rule.keeps.test(x));
    return c[key];
  }
  function advisesTourniquetRemoval(c) { return TOURNIQUET_TEXT.test(c.t) && advises(GUIDE_WINS[0], c); }
  function guideWins(query, candidates) {
    const m = sourceMultipliers(expandQuery(query), query);
    for (const rule of GUIDE_WINS) {
      if (!rule.applies(query, m) || rule.asks(query)) continue;
      if (!candidates.some(c => c.g && rule.guide.test(c.t))) continue;
      candidates = rule.demote ? demote(candidates, c => advises(rule, c), rule.demote, rule.guide)
        : candidates.filter(c => !advises(rule, c));
    }
    return candidates;
  }
  // move each hit `by` places down the ranking, and behind the first guide passage
  // on the topic; it can still be retrieved, after the guide
  function demote(list, hit, by, guide) {
    const g = list.findIndex(c => c.g && guide.test(c.t));
    return list.map((c, i) => [c, hit(c) ? Math.max(i + by, g) + 0.5 : i])
      .sort((a, b) => a[1] - b[1]).map(([c]) => c);
  }

  async function retrieve(query, embedFn, topK = 4) {
    const bm = searchChunks(query, 20);
    if (!embedFn || !(await loadEmbeddings())) return guideWins(query, bm).slice(0, topK);
    let vec;
    try { vec = vectorSearch(await embedFn(embMeta.queryPrefix + query, embMeta.model), 20); }
    catch { return guideWins(query, bm).slice(0, topK); }
    const pos = new Map(corpus.map((c, i) => [c, i]));
    const rrf = new Map();
    bm.forEach((c, r) => { const i = pos.get(c); rrf.set(i, (rrf.get(i) || 0) + 1 / (60 + r)); });
    vec.forEach((i, r) => { rrf.set(i, (rrf.get(i) || 0) + 1 / (60 + r)); });
    // the vector list knows nothing of sources: apply the demotions (literature,
    // outdated or off-topic books, birth passages) here too
    const lit = sourceMultipliers(expandQuery(query), query);
    for (const [i, sc] of rrf) {
      const c = corpus[i];
      let f = 1;
      if (!c.g) for (const src in lit) if (lit[src] < 1 && !src.startsWith('guide:') && c.s.includes(src)) f *= lit[src];   // demotions only
      if (lit.offObstetric && OBSTETRIC_TEXT.test(c.t)) f *= lit.offObstetric;
      if (lit.offTourniquet && TOURNIQUET_TEXT.test(c.t)) f *= lit.offTourniquet;
      rrf.set(i, sc * f);
    }
    const ranked = [...rrf.entries()].sort((a, b) => b[1] - a[1]).map(([i]) => corpus[i]);
    return guideWins(query, ranked).slice(0, topK);
  }

  // A passage's [label]: the book and page, or "Guide: <title> › <heading>".
  // Heading numbers are dropped: "12. Blackout Power Plan" came back as "p. 12".
  function label(c) {
    const h = (c.h || '').replace(/^\d+[a-z]?\.\s*/, '');
    return c.g ? `Guide: ${c.s}${h ? ' › ' + h : ''}` : `${c.s}, p.${c.p}`;
  }

  // Returns formatted context string for injection into Bunker Bot system prompt
  function getContext(query, chunks = searchChunks(query)) {
    const parts = [];

    if (chunks.length) {
      const block = chunks.map(c => `[${label(c)}]\n${c.t}`).join('\n---\n');
      parts.push('REFERENCE MATERIAL (from bundled library — use this to support your answer):\n' + block);
    }

    const notes = getNotes().trim();
    if (notes) {
      const qTerms = tokenise(query);
      const notesLow = notes.toLowerCase();
      const hit = qTerms.some(t => notesLow.includes(t));
      if (hit) {
        const snippet = notes.length > 1200 ? notes.slice(0, 1200) + '…' : notes;
        parts.push('PERSONAL KNOWLEDGE BASE NOTES:\n' + snippet);
      }
    }

    const entryNotes = entries
      .filter(e => e.notes && tokenise(query).some(t => e.notes.toLowerCase().includes(t)))
      .slice(0, 2)
      .map(e => `[${e.title}]\n${e.notes}`)
      .join('\n---\n');
    if (entryNotes) parts.push('BOOK NOTES:\n' + entryNotes);

    return parts.join('\n\n===\n\n');
  }

  // Distinct sources (with page) backing a query — for UI citation chips
  function getSources(query, topK = 4, chunks = searchChunks(query, topK)) {
    const seen = new Set();
    const out = [];
    for (const c of chunks) {
      const key = c.g ? c.u : c.s + '|' + c.p;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c.g ? { source: c.s, section: c.h, url: c.u, guide: true } : { source: c.s, page: c.p });
    }
    return out;
  }

  // Link for a citation chip: the bundled PDF opened at the cited page.
  // Older indexes numbered chunks, not pages, so they link to the book only.
  // A guide passage links to its section (pass the getSources() entry's url).
  function sourceLink(source, page, url) {
    if (url) return rootPrefix() + url;
    const file = pdfSources[source];
    if (!file) return '';
    return `${rootPrefix()}pdfs/${encodeURIComponent(file)}${pdfPageNumbers ? '#page=' + page : ''}`;
  }

  function isPdfIndexed() { return pdfLoaded && pdfChunks.length > 0; }
  function getPdfChunkCount() { return pdfChunks ? pdfChunks.length : 0; }

  // ── Download-all helper ───────────────────────────────────
  // NOTE: programmatic multi-download is blocked by browsers.
  // Callers should show a guide modal instead — this is kept
  // for single-file use only (i.e. files.length === 1).
  function downloadAll(files) {
    if (files.length === 1) {
      const a = document.createElement('a');
      a.href = files[0];
      a.download = '';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }

  return {
    loadEntries, addEntry, updateEntry, removeEntry,
    exportLibrary, importLibrary,
    getNotes, saveNotes,
    loadPdfChunks, retrieve, getContext, getSources, sourceLink, isPdfIndexed, getPdfChunkCount,
    downloadAll
  };
})();
