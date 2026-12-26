/* Drawn clips for the guide. Each scene is a function of f (0 to 1 through the clip) on a 960x600 canvas, so any
   frame can be drawn alone. render.py turns them into assets/media/anim-*.mp4 and the matching pictures.
   The words and numbers come from the pages the clips sit on: change them there first. */
'use strict';
const W = 960, H = 600, TAU = Math.PI * 2;
let c;                                                    // the 2D context being drawn on
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const seg = (f, a, b) => ease((f - a) / (b - a));
const rnd = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const lin = (x0, y0, x1, y1, ...st) => { const g = c.createLinearGradient(x0, y0, x1, y1); st.forEach((s, i) => g.addColorStop(i / (st.length - 1), s)); return g; };
const rad = (x, y, r, ...st) => { const g = c.createRadialGradient(x, y, 0, x, y, r); st.forEach((s, i) => g.addColorStop(i / (st.length - 1), s)); return g; };
const at = (x, y, rot, fn, sx = 1, sy = sx) => { c.save(); c.translate(x, y); c.rotate(rot); c.scale(sx, sy); fn(); c.restore(); };
const fade = (a, fn) => { if (a <= .003) return; c.save(); c.globalAlpha *= clamp(a); fn(); c.restore(); };
const path = d => new Path2D(d);
const fill = (p, s) => { c.fillStyle = s; typeof p === 'string' ? c.fill(path(p)) : c.fill(p); };
const stroke = (p, s, w = 1.5) => { c.strokeStyle = s; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; typeof p === 'string' ? c.stroke(path(p)) : c.stroke(p); };
const circ = (x, y, r, s, ry = r) => { c.beginPath(); c.ellipse(x, y, Math.max(0, r), Math.max(0, ry), 0, 0, TAU); c.fillStyle = s; c.fill(); };
const box = (x, y, w, h, r, s, edge, ew = 1.5) => { c.beginPath(); c.roundRect(x, y, w, h, r); if (s) { c.fillStyle = s; c.fill(); } if (edge) { c.strokeStyle = edge; c.lineWidth = ew; c.stroke(); } };
const text = (s, x, y, size, col, align = 'left', weight = 600) => { c.font = `${weight} ${size}px Inter`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = col; c.fillText(s, x, y); };

const AMBER = '#f5a51d', PAPER = '#f3f5f2';
function backdrop(a = '#15201f', b = '#24312f') { c.fillStyle = lin(0, 0, 0, H, '#0a100f', a, b); c.fillRect(0, 0, W, H); }
function header(tag, title, sub) {
  c.fillStyle = lin(0, 0, 0, 122, 'rgba(6,10,9,.94)', 'rgba(6,10,9,.86)', 'rgba(6,10,9,0)'); c.fillRect(0, 0, W, 122);
  c.font = '800 12px Inter'; const w = c.measureText(tag).width;
  box(28, 20, w + 18, 21, 4, AMBER); text(tag, 37, 35, 12, '#17130a', 'left', 800);
  text(title, 28, 72, 28, PAPER, 'left', 800); text(sub, 28, 95, 15, '#c8d0cb', 'left', 500);
}
/* A label with its line to the point (px, py). side: 'l' box starts at x, line leaves its left edge; 'r' box ends at x,
   line leaves its right edge; 't'/'b' box starts at x, line leaves its top/bottom edge at the spot nearest the point. */
function label(s, x, y, px, py, side = 'l', a = 1) {
  fade(a, () => {
    c.font = '600 15px Inter'; const w = c.measureText(s).width + 20, h = 27, bx = side === 'r' ? x - w : x;
    const ex = side === 'l' ? bx : side === 'r' ? bx + w : clamp(px, bx + 12, bx + w - 12), ey = side === 't' ? y - h / 2 : side === 'b' ? y + h / 2 : y;
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(ex, ey); c.lineTo(px, py); c.stroke();
    circ(px, py, 4.2, '#17130a'); circ(px, py, 2.8, AMBER);
    box(bx, y - h / 2, w, h, 5, 'rgba(12,17,16,.94)', AMBER, 1.4); text(s, bx + 10, y + 5.3, 15, PAPER);
  });
}
/* Step captions: [from, to, words]. They cross-fade at the joins. */
function captions(f, steps) {
  steps.forEach(([a, b, s]) => {
    const k = Math.min(a === 0 ? 1 : clamp((f - a) / .02), b === 1 ? 1 : clamp((b - f) / .02));
    fade(k, () => { c.font = '700 17px Inter'; const w = c.measureText(s).width + 32; box(W / 2 - w / 2, 552, w, 33, 6, AMBER); text(s, W / 2, 574, 17, '#17130a', 'center', 700); });
  });
}
function arrow(x0, y0, x1, y1, col, w = 3) {
  const a = Math.atan2(y1 - y0, x1 - x0); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - Math.cos(a) * w * 2, y1 - Math.sin(a) * w * 2); c.stroke();
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - Math.cos(a - .45) * w * 4, y1 - Math.sin(a - .45) * w * 4); c.lineTo(x1 - Math.cos(a + .45) * w * 4, y1 - Math.sin(a + .45) * w * 4); c.fillStyle = col; c.fill();
}
/* A flame of nested tongues; t in seconds. */
function flame(x, y, w, h, t, cols) {
  cols.forEach((col, i) => {
    const k = 1 - i * .27, ww = w * k, hh = h * k * (1 + .07 * Math.sin(t * 13 + i * 2 + x)), s = ww * .22 * Math.sin(t * 8 + i + x);
    fill(`M${x - ww / 2},${y} C${x - ww * .62},${y - hh * .42} ${x - ww * .12 + s * .3},${y - hh * .55} ${x + s},${y - hh} C${x + ww * .16 + s * .4},${y - hh * .6} ${x + ww * .62},${y - hh * .42} ${x + ww / 2},${y} Z`, col);
  });
}

/* ── 1. Reading the float ─────────────────────────────────────────────────────────────── */
function fish(x, y, dir, t, s = 1, mouth = 0) {
  at(x, y, 0, () => {
    const wag = Math.sin(t * 7), tail = wag * 7;
    fill(`M-58,0 C-76,${-4 + tail * .4} -86,${-22 + tail} -98,${-26 + tail} C-91,${-8 + tail} -91,${8 + tail} -98,${25 + tail} C-86,${20 + tail} -76,${6 + tail * .4} -58,2 Z`, lin(-98, 0, -56, 0, '#a8562f', '#6e6a45'));
    fill('M-22,-24 C-12,-46 14,-46 30,-25 Z', '#8a5a37'); fill(`M-26,20 C-28,36 -16,38 -8,22 Z`, '#b25a30'); fill(`M8,23 C6,${38 + wag * 2} 20,${38 + wag * 2} 26,21 Z`, '#b25a30');
    const body = 'M-64,0 C-40,-27 14,-36 48,-16 C58,-10 65,-4 67,1 C64,8 56,13 46,17 C12,33 -40,25 -64,2 Z';
    fill(body, lin(0, -32, 0, 28, '#4d5b3c', '#8f9a62', '#e3dcae'));
    c.save(); c.clip(path(body)); c.strokeStyle = 'rgba(40,48,30,.28)'; c.lineWidth = 1;
    for (let i = -58; i < 34; i += 8) for (let j = -28; j < 28; j += 8) { c.beginPath(); c.arc(i + (j / 8 % 2 ? 4 : 0), j, 5, -1.2, 1.2); c.stroke(); }
    c.fillStyle = 'rgba(38,48,30,.36)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(-40 + i * 17, -14, 4, 17, 0, 0, TAU); c.fill(); }
    c.restore(); stroke(body, 'rgba(24,30,20,.55)', 1.3);
    stroke('M38,-20 C31,-8 31,8 38,19', 'rgba(24,30,20,.6)', 1.6); fill(`M22,2 C10,${-5 + wag * 2} 2,${6 + wag * 3} 6,12 C14,13 20,9 22,2 Z`, 'rgba(190,104,56,.85)');
    circ(50, -7, 5, '#e9c65c'); circ(51, -7, 2.7, '#10140f'); circ(52, -8.2, .9, '#fff');
    stroke(`M67,1 L${58 - mouth * 2},${5 + mouth * 3}`, 'rgba(20,24,16,.8)', 1.6);
  }, s * dir, s);
}
function floatScene(f, t, still) {
  const surf = 236, bed = 508, X = 500;
  c.fillStyle = lin(0, 0, 0, surf, '#172729', '#33545c', '#7fa3a6'); c.fillRect(0, 0, W, surf);
  fill(`M0,${surf} L0,204 C90,188 170,202 270,196 C400,188 520,206 660,194 C780,186 880,200 960,190 L960,${surf} Z`, lin(0, 186, 0, surf, '#26423c', '#1b322f'));
  c.fillStyle = lin(0, surf, 0, H, '#2f7f8b', '#1d5966', '#123b47'); c.fillRect(0, surf, W, H - surf);
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) { const x = 90 + i * 160 + 18 * Math.sin(t * .5 + i); c.fillStyle = lin(0, surf, 0, bed, 'rgba(160,220,215,.10)', 'rgba(160,220,215,0)'); c.beginPath(); c.moveTo(x, surf); c.lineTo(x + 46, surf); c.lineTo(x - 30, bed); c.lineTo(x - 120, bed); c.fill(); }
  c.restore();
  /* times: bite, dip, strike, line out, cast back */
  const nibble = seg(f, .42, .5), dip = seg(f, .55, .62), hit = seg(f, .70, .75), back = seg(f, .86, .94);
  const bob = Math.sin(t * 2.1) * 1.6 + (f > .44 && f < .55 ? Math.sin(t * 17) * 3.4 * nibble : 0);
  const gone = still ? 0 : hit * (1 - back);
  let fx, fy; fy = surf + bob + (still ? 0 : dip * 52 * (1 - hit)) - gone * 84; fx = X + gone * 150 + dip * (1 - hit) * -10;
  /* bed, weed, stones */
  fill(`M0,${bed} C120,${bed - 12} 260,${bed + 8} 420,${bed - 4} C600,${bed - 14} 780,${bed + 6} 960,${bed - 8} L960,600 L0,600 Z`, lin(0, bed - 14, 0, 600, '#b9a273', '#7d6b49', '#4b4231'));
  for (let i = 0; i < 26; i++) circ(rnd(i) * W, bed + 14 + rnd(i + 40) * 60, 4 + rnd(i + 9) * 9, ['#8d7d5c', '#6b6250', '#a8976c'][i % 3], 3 + rnd(i + 9) * 5);
  const weed = (x, n, h) => { for (let i = 0; i < n; i++) { const X0 = x + i * 13, hh = h * (.7 + .3 * rnd(i + x)), s = Math.sin(t * 1.1 + i * .8) * 14; stroke(`M${X0},${bed + 8} C${X0 + 3},${bed - hh * .4} ${X0 + s * .5 - 8},${bed - hh * .7} ${X0 + s},${bed - hh}`, i % 2 ? '#2f6b45' : '#24563b', 7); } };
  weed(52, 5, 190); weed(800, 6, 214);
  /* fish: drifts in, takes the bait, then misses and turns away */
  const bait = [X, bed - 26], come = seg(f, .08, .47), away = seg(f, .72, .9);
  let fishX = lerp(-90, X - 69, come), fishY = lerp(420, bait[1] - 1, come) + Math.sin(t * 1.7) * 5 * (1 - come), dir = 1;
  if (dip) { fishX -= 26 * dip; fishY += -14 * dip; }
  if (away) { dir = lerp(1, -1, clamp(away * 5)); fishX = lerp(X - 95, -120, away); fishY = lerp(bait[1] - 15, 440, away); }
  if (still) { fishX = 250; fishY = 408; dir = 1; }
  const hookX = still ? X : fx + (dip && !hit ? -18 * dip : 0) + (gone ? -36 * gone : 0), hookY = still ? bait[1] : bait[1] - 14 * dip * (1 - hit) - gone * 176;
  fish(fishX, fishY, Math.abs(dir) < .15 ? .15 : dir, t, 1.02, nibble * (1 - dip));
  /* rig: rod line, float, shot, hook */
  const lean = gone * .5 + dip * (1 - hit) * -.08, fx0 = fx; fx -= Math.sin(lean) * 65; const low = fy + Math.cos(lean) * 65;   // the line ties on at the float's foot
  stroke(`M960,${110 - hit * 26} Q${fx + 210},${surf + 10 - (dip + gone) * 40} ${fx},${low}`, 'rgba(240,244,240,.55)', 1.2);
  stroke(`M${fx},${low} Q${(fx + hookX) / 2 + 5 * (1 - dip)},${(low + hookY) / 2} ${hookX},${hookY - 15}`, 'rgba(240,244,240,.9)', 1.3);
  const on = k => [lerp(fx, hookX, k), lerp(low, hookY - 15, k)];
  [.05, .11].forEach(k => { const p = on(k); circ(p[0], p[1], 6, rad(p[0] - 2, p[1] - 2, 8, '#a9b1b2', '#454d50')); });
  const tell = on(.74); circ(tell[0], tell[1], 4.4, rad(tell[0] - 1.5, tell[1] - 1.5, 6, '#a9b1b2', '#454d50'));
  stroke(`M${hookX},${hookY - 15} L${hookX},${hookY} C${hookX},${hookY + 13} ${hookX - 14},${hookY + 13} ${hookX - 14},${hookY + 1}`, '#d7dcda', 2.2);
  if (still || f < .72 || back > .1) stroke(`M${hookX + 3},${hookY - 5} C${hookX + 10},${hookY + 6} ${hookX - 4},${hookY + 16} ${hookX - 9},${hookY + 8} C${hookX - 14},${hookY} ${hookX - 22},${hookY + 8} ${hookX - 26},${hookY + 3 + Math.sin(t * 5) * 3}`, '#c9705e', 5);
  at(fx0, fy, lean, () => {
    fill('M-3,-30 L3,-30 L3.6,0 L-3.6,0 Z', lin(0, -30, 0, 0, '#ff5a36', '#ff9a3c'));
    fill('M-3.6,0 C-13,8 -12,34 -3,50 L-1.6,58 L1.6,58 L3,50 C12,34 13,8 3.6,0 Z', lin(-12, 0, 12, 0, '#1f4a33', '#4d8a5c', '#17392a')); stroke('M-10,16 L10,16', '#f2d27a', 2.5);
  }, 1.12);
  /* water over everything below the surface, and rings where the float cuts it */
  c.fillStyle = 'rgba(40,110,122,.16)'; c.fillRect(0, surf, W, H - surf);
  stroke(`M0,${surf} ` + Array.from({ length: 49 }, (_, i) => `L${i * 20},${surf + Math.sin(i * .7 + t * 1.8) * 1.6}`).join(' '), 'rgba(214,240,238,.85)', 2);
  const ring = (t0, amp) => { const k = (f - t0) / .16; if (k > 0 && k < 1) for (let j = 0; j < 3; j++) { const q = k - j * .16; if (q > 0) { c.strokeStyle = `rgba(230,248,246,${(1 - k) * .8})`; c.lineWidth = 1.6; c.beginPath(); c.ellipse(X, surf, q * amp, q * amp * .11, 0, 0, TAU); c.stroke(); } } };
  if (!still) { ring(.44, 90); ring(.49, 90); ring(.56, 170); ring(.71, 200); ring(.92, 190); }
  if (still) {
    header('LEGAL NOW · ROD LICENCE', 'Float Rig: Coarse & Trout Basics', 'The most reliable way to catch fish for the pot: float, split shot, size 12–16 hook, worm or maggot.');
    label('Float: tip dips = bite', 590, 176, X + 2, surf - 24); label('Bulk shot cocks the float', 590, 306, X + 6, low + 12); label('Small dropper shot', 590, 416, tell[0] + 3, tell[1]);
    label('Size 12–16 hook + worm', 590, 474, X + 1, bait[1] + 3); label('Plumb the depth first: bait just off bottom', 408, 556, X - 14, bed - 4, 'r');
    return;
  }
  header('FISHING · READING A BITE', 'Reading the Float', 'Shot cocks the float so only the tip shows. When it dips, slides or lifts, strike.');
  label('Only the tip showing', 590, 176, fx0 + 3, fy - 22, 'l', 1 - seg(f, .5, .55)); label('DIP = BITE', 590, 176, X + 6, surf + 3, 'l', seg(f, .57, .6) * (1 - seg(f, .69, .71)));
  captions(f, [[0, .35, 'Float cocked: bait sits just off the bottom'], [.35, .55, 'A fish finds the bait'], [.55, .8, 'The float dips under: STRIKE (a firm lift of the rod)'], [.8, 1, 'Missed? Re-bait, re-cast to the same spot']]);
}

/* ── 2. Rolling boil ──────────────────────────────────────────────────────────────────── */
function boil(f, t) {
  backdrop('#1a2524', '#2c3836');
  fill('M0,486 L960,486 L960,600 L0,600 Z', lin(0, 486, 0, 600, '#4a4338', '#2b2822'));
  const L = 330, R = 610, T = 236, B = 408, water = 272;
  /* stove: burner, legs, gas can */
  box(428, 454, 84, 78, 16, lin(428, 0, 512, 0, '#8e3320', '#e0603c', '#a53d26'), '#3a1710'); box(452, 438, 36, 18, 4, lin(452, 0, 488, 0, '#6d7475', '#c4cac9', '#6d7475'));
  stroke('M452,446 L352,420 M488,446 L588,420', '#8d9594', 7); stroke('M352,420 L352,412 M588,420 L588,412', '#8d9594', 9); box(436, 428, 68, 12, 5, '#5a6263');
  for (let i = 0; i < 7; i++) flame(440 + i * 10, 430, 13, 21, t + i * .37, ['rgba(74,140,255,.75)', 'rgba(150,205,255,.85)']);
  c.save(); c.globalCompositeOperation = 'lighter'; circ(470, 418, 170, rad(470, 418, 170, 'rgba(90,150,255,.20)', 'rgba(90,150,255,0)'), 60); c.restore();
  /* pot, front cut away */
  stroke(`M${L},262 L${L - 54},256 M${R},262 L${R + 54},256`, '#46524f', 15);
  const pot = `M${L},${T} L${L},${B - 16} Q${L},${B} ${L + 16},${B} L${R - 16},${B} Q${R},${B} ${R},${B - 16} L${R},${T}`;
  fill(pot + ' Z', lin(L, 0, R, 0, '#39474a', '#56686b', '#39474a'));
  c.save(); c.beginPath(); c.rect(L + 7, 140, R - L - 14, B - 7 - 140); c.clip();
  const top = x => water + Math.sin(x * .055 + t * 9) * 4 + Math.sin(x * .021 - t * 7) * 5;
  let d = `M${L},${B} `; for (let x = L; x <= R; x += 6) d += `L${x},${top(x)} `; d += `L${R},${B} Z`;
  fill(d, lin(0, water, 0, B, 'rgba(142,208,226,.92)', 'rgba(74,152,184,.95)', 'rgba(52,118,156,.97)'));
  /* bubbles: born on the hot base, grow as they rise, break at the top */
  for (let i = 0; i < 64; i++) {
    const life = .75 + rnd(i) * .5, k = (t / life + rnd(i + 70)) % 1, n = Math.floor(t / life + rnd(i + 70)), x = L + 26 + rnd(i * 3.1 + n * 17) * (R - L - 52);
    const y = lerp(B - 10, top(x), Math.pow(k, 1.25)), r = (3 + 11 * rnd(i + 5)) * (.35 + .75 * k);
    const xx = x + Math.sin(k * 9 + i) * 6;
    circ(xx, y, r, 'rgba(226,246,250,.22)', r * .9); c.strokeStyle = 'rgba(240,252,255,.85)'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(xx, y, r, r * .9, 0, 0, TAU); c.stroke(); circ(xx - r * .35, y - r * .35, r * .18, '#fff');
  }
  /* domes and spray where they break */
  for (let i = 0; i < 15; i++) {
    const life = .42 + rnd(i + 20) * .3, k = (t / life + rnd(i + 90)) % 1, n = Math.floor(t / life + rnd(i + 90)), x = L + 24 + rnd(i * 5 + n * 11) * (R - L - 48), y = top(x), r = 7 + 13 * rnd(i + n);
    if (k < .6) { c.beginPath(); c.arc(x, y + 2, r * (.4 + k), Math.PI, 0); c.fillStyle = 'rgba(214,242,248,.45)'; c.fill(); c.strokeStyle = 'rgba(246,254,255,.9)'; c.lineWidth = 1.5; c.stroke(); }
    else for (let j = -1; j <= 1; j++) { const q = (k - .6) / .4; circ(x + (j + (rnd(i + n + j) - .5)) * 15 * q, y - (14 + 26 * rnd(i * 3 + n + j)) * q * (1 - q) * 3.4 - 2, 1.4 + 1.5 * rnd(i + j + n) * (1 - q), `rgba(239,251,255,${1 - q})`); }
  }
  c.restore();
  stroke(pot, lin(L, 0, R, 0, '#aeb8b8', '#eef2f1', '#8c9797'), 8); stroke(`M${L - 7},${T} L${L + 5},${T} M${R - 5},${T} L${R + 7},${T}`, '#eef2f1', 6);
  /* steam */
  c.save(); c.filter = 'blur(9px)';
  for (let i = 0; i < 34; i++) { const k = (t * .32 + i / 34) % 1, x = 356 + ((i * .618) % 1) * 228 + Math.sin(t * 1.3 + i * 2 + k * 4) * 22 * k; circ(x, 250 - k * 170, 14 + k * 34, `rgba(226,238,238,${.15 * Math.sin(k * Math.PI)})`); }
  c.restore();
  /* the lid, and a one-minute dial that fills */
  at(792, 516, 0, () => { circ(0, 9, 104, 'rgba(0,0,0,.32)', 18); circ(0, 0, 100, lin(-100, 0, 100, 0, '#8f9a9a', '#eef2f1', '#8f9a9a'), 18); circ(0, -3, 84, lin(-84, 0, 84, 0, '#c9d1d0', '#f7f9f8', '#b4bebd'), 13); box(-16, -26, 32, 20, 7, '#262d2f'); });
  const k = seg(f, .06, .94), dx = 800, dy = 236;
  circ(dx, dy, 50, 'rgba(10,15,14,.9)'); c.lineWidth = 7; c.strokeStyle = '#33413e'; c.beginPath(); c.arc(dx, dy, 42, 0, TAU); c.stroke();
  c.strokeStyle = AMBER; c.lineCap = 'round'; c.beginPath(); c.arc(dx, dy, 42, -TAU / 4, -TAU / 4 + TAU * Math.max(.001, k)); c.stroke();
  text('1 min', dx, dy + 6, 18, PAPER, 'center', 800);
  header('WATER · BOILING', 'Boil It: The Gold Standard', 'Bring to a full rolling boil for 1 minute. That kills bacteria, viruses and parasites. Lid on to save fuel.');
  label2('Rolling boil: big bubbles that', 'keep breaking even when stirred', 28, 196, 372, 268); label('Keep it there for 1 minute', 700, 308, 800, 284, 't');
  label('Let it cool covered; store in clean containers', 28, 536, 344, 396, 't'); label('Pot lid: saves ~20% fuel', 700, 452, 792, 494, 'b');
}
/* two-line label, for the boil clip's long one */
function label2(a, b, x, y, px, py) {
  c.font = '600 15px Inter'; const w = Math.max(c.measureText(a).width, c.measureText(b).width) + 20;
  c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x + w, y); c.lineTo(px, py); c.stroke(); circ(px, py, 4.2, '#17130a'); circ(px, py, 2.8, AMBER);
  box(x, y - 23, w, 46, 5, 'rgba(12,17,16,.94)', AMBER, 1.4); text(a, x + 10, y - 4, 15, PAPER); text(b, x + 10, y + 15, 15, PAPER);
}

/* ── 3. Gravity filter ────────────────────────────────────────────────────────────────── */
function filter(f, t) {
  backdrop('#1a2422', '#2d3734');
  fill('M0,520 L960,512 L960,600 L0,600 Z', lin(0, 512, 0, 600, '#514a3b', '#2d2a22'));
  const cx = 470, T = 134, neck = 404, hw = 78;
  stroke(`M${cx - 6},112 L300,556`, lin(300, 0, cx, 0, '#7a5a39', '#a97f52'), 12); stroke(`M${cx + 6},112 L648,556`, lin(cx, 0, 648, 0, '#a97f52', '#6d5033'), 12);
  /* bottle, upside down, base cut off */
  const shape = `M${cx - hw},${T} L${cx - hw},340 C${cx - hw},372 ${cx - 24},380 ${cx - 20},${neck} L${cx + 20},${neck} C${cx + 24},380 ${cx + hw},372 ${cx + hw},340 L${cx + hw},${T} Z`;
  stroke(`M${cx - hw - 4},172 L${cx - 40},128 M${cx + hw + 4},172 L${cx + 40},128`, '#c9b48a', 3);
  c.save(); c.clip(path(shape)); c.fillStyle = 'rgba(160,190,190,.14)'; c.fillRect(300, T, 340, 300);
  const lay = (y0, y1, col) => { c.fillStyle = col; c.fillRect(cx - hw, y0, hw * 2, y1 - y0); };
  lay(150, 194, lin(0, 150, 0, 194, '#9a7647', '#7f5f38'));
  for (let i = 0; i < 40; i++) circ(cx - hw + rnd(i + 3) * hw * 2, 153 + ((rnd(i) * 40 + t * (5 + 6 * rnd(i + 8))) % 40), 1.6 + rnd(i) * 1.6, 'rgba(62,42,20,.75)');
  lay(192, 238, '#5b5c57');
  for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) circ(cx - hw + 4 + i * 14 + (r % 2) * 7, 199 + r * 12, 7.4, ['#8f9088', '#a9a79c', '#77786f', '#99907e'][Math.floor(rnd(i + r * 13) * 4)], 6.2);
  lay(240, 276, '#c9a45f'); for (let i = 0; i < 260; i++) circ(cx - hw + rnd(i) * hw * 2, 241 + rnd(i + 300) * 34, 1.7, i % 3 ? '#a98343' : '#e6c98a');
  lay(276, 308, '#dcc188'); for (let i = 0; i < 300; i++) circ(cx - hw + rnd(i + 11) * hw * 2, 277 + rnd(i + 500) * 30, .9, i % 2 ? '#bfa163' : '#f0dcae');
  lay(308, 366, '#1f1f20'); for (let i = 0; i < 90; i++) { const x = cx - hw + rnd(i + 5) * hw * 2, y = 311 + rnd(i + 800) * 54, s = 3 + rnd(i) * 4; fill(`M${x - s},${y} L${x},${y - s} L${x + s},${y + s * .3} L${x - s * .2},${y + s} Z`, ['#38383a', '#2a2a2c', '#4a4a4d'][i % 3]); }
  lay(366, neck, '#e4ddcb'); for (let i = 0; i < 7; i++) stroke(`M${cx - 60},${370 + i * 6} Q${cx},${364 + i * 6} ${cx + 60},${371 + i * 6}`, 'rgba(120,108,84,.45)', 1);
  /* water working down: brown at the top, losing its dirt layer by layer */
  for (let i = 0; i < 46; i++) {
    const k = (t * (.13 + .05 * rnd(i)) + rnd(i + 60)) % 1, y = lerp(190, neck, k), pinch = y > 340 ? lerp(1, .22, (y - 340) / 64) : 1, x = cx + (rnd(i + 30) - .5) * 2 * (hw - 8) * pinch + Math.sin(y * .16 + i) * 3;
    const mud = clamp(1 - (y - 190) / 170), col = `rgba(${Math.round(lerp(150, 126, mud))},${Math.round(lerp(212, 92, mud))},${Math.round(lerp(232, 46, mud))},.95)`;
    stroke(`M${x},${y - 7} L${x},${y}`, col, 3.2);
  }
  c.restore();
  stroke(shape, 'rgba(226,240,240,.85)', 2.6); stroke(`M${cx - hw + 10},${T + 14} L${cx - hw + 10},334`, 'rgba(255,255,255,.35)', 4); box(cx - 23, neck, 46, 9, 3, '#4e8fb5');
  /* drops into the pot, which fills through the clip */
  const pt = 474, pb = 552, lvl = lerp(536, 502, f);
  fill(`M${cx - 82},${pt} L${cx - 76},${pb} L${cx + 76},${pb} L${cx + 82},${pt} Z`, lin(cx - 82, 0, cx + 82, 0, '#4c595b', '#6d7b7d', '#3e494b'));
  c.save(); c.clip(path(`M${cx - 82},${pt} L${cx - 76},${pb} L${cx + 76},${pb} L${cx + 82},${pt} Z`)); c.fillStyle = lin(0, lvl, 0, pb, 'rgba(172,214,214,.92)', 'rgba(104,160,172,.95)'); c.fillRect(cx - 90, lvl, 180, 90);
  const k0 = (t * 1.5) % 1; for (let j = 0; j < 2; j++) { const q = k0 - j * .22; if (q > 0) { c.strokeStyle = `rgba(240,252,252,${(1 - q) * .85})`; c.lineWidth = 1.5; c.beginPath(); c.ellipse(cx, lvl + 1, q * 64, q * 6, 0, 0, TAU); c.stroke(); } } c.restore();
  stroke(`M${cx - 82},${pt} L${cx - 76},${pb} L${cx + 76},${pb} L${cx + 82},${pt}`, '#d5dcdb', 5);
  for (let j = 0; j < 3; j++) { const k = (t * 1.5 + j) % 3 / 3 * 3; if (k < 1) { const y = lerp(neck + 14, lvl, k * k); fill(`M${cx},${y - 9} C${cx + 6},${y - 1} ${cx + 5},${y + 6} ${cx},${y + 6} C${cx - 5},${y + 6} ${cx - 6},${y - 1} ${cx},${y - 9} Z`, '#a9dbe6'); } }
  const hang = (t * 1.5) % 1; circ(cx, neck + 10 + hang * 3, 2 + hang * 3, '#a9dbe6', 2 + hang * 4.5);
  header('WATER · FILTER THEN DISINFECT', 'Improvised Gravity Filter', 'Layers strip mud and debris. They do NOT make water safe. Boil, chemically treat or micro-filter afterwards.');
  label('Muddy water in', 300, 168, cx - 52, 170, 'r'); label('Gravel', 640, 200, cx + 60, 214); label('Coarse then fine sand', 640, 262, cx + 60, 274);
  label('Crushed charcoal (taste, some chemicals)', 620, 326, cx + 56, 336); label('Cloth plug', 300, 384, cx - 18, 390, 'r'); label('Clearer, still unsafe: now boil it', 640, 500, cx + 50, 524);
}

/* ── 4. Panel tilt ────────────────────────────────────────────────────────────────────── */
function tilt(f, t) {
  const winter = seg(f, .14, .50) * (1 - seg(f, .68, .98));                       // 0 in June, 1 in December
  const alt = 38.5 + 23.4 * Math.cos(Math.PI * winter), tl = lerp(35, 60, winter);  // London noon sun; the page's 35 and 60 degree tilts
  const mix = (a, b) => a.map((v, i) => Math.round(lerp(v, b[i], winter ** 3))), rgb = a => `rgb(${a})`;
  c.fillStyle = lin(0, 0, 0, 470, rgb(mix([32, 74, 104], [40, 56, 76])), rgb(mix([92, 158, 190], [112, 132, 152])), rgb(mix([206, 226, 214], [214, 206, 196]))); c.fillRect(0, 0, W, H);
  const gy = 470, px = 700, py = 384, sun = a => { const q = a / 57.2958, D = Math.pow(Math.pow(1 / 520, 4) + Math.pow(Math.sin(q) / 206, 4), -.25); return [px - Math.cos(q) * D, py - Math.sin(q) * D]; };
  /* the sun sits at its true angle from the panel; only its distance changes, to keep it on the picture */
  const S = sun(alt);
  fill(`M0,${gy} L0,428 C120,404 240,430 380,418 C520,406 700,432 960,410 L960,${gy} Z`, rgb(mix([96, 142, 98], [150, 160, 164])));
  fill(`M0,${gy - 4} L960,${gy - 4} L960,600 L0,600 Z`, lin(0, gy, 0, 600, rgb(mix([98, 146, 74], [226, 232, 236])), rgb(mix([54, 92, 48], [168, 180, 188]))));
  c.strokeStyle = 'rgba(255,240,190,.6)'; c.setLineDash([3, 8]); c.lineWidth = 2; c.beginPath(); for (let a = 15; a <= 62; a++) { const p = sun(a); a === 15 ? c.moveTo(...p) : c.lineTo(...p); } c.stroke(); c.setLineDash([]);
  const pr = tl / 57.2958, ux = Math.cos(pr), uy = Math.sin(pr);                   // up the panel's face, away from the sun
  c.save(); c.globalCompositeOperation = 'lighter';
  circ(S[0], S[1], 130, rad(S[0], S[1], 130, 'rgba(255,226,140,.75)', 'rgba(255,210,110,.18)', 'rgba(255,210,110,0)'));
  for (let i = -2; i <= 2; i++) {
    const dx = Math.cos(alt / 57.2958), dy = Math.sin(alt / 57.2958), ex = px + ux * i * 46, ey = py - uy * i * 46, across = (ex - px) * -dy + (ey - py) * dx;
    const sx = S[0] - dy * across + dx * 46, sy = S[1] + dx * across + dy * 46;           // parallel, as sunlight is
    c.strokeStyle = 'rgba(255,232,160,.40)'; c.lineWidth = 2; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke();
    for (let j = 0; j < 3; j++) { const k = (t * .7 + i * .13 + 9 + j / 3) % 1, k2 = Math.min(1, k + .08); c.strokeStyle = 'rgba(255,240,180,.95)'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(lerp(sx, ex, k), lerp(sy, ey, k)); c.lineTo(lerp(sx, ex, k2), lerp(sy, ey, k2)); c.stroke(); }
  }
  c.restore(); circ(S[0], S[1], 31, rad(S[0], S[1], 31, '#fffbe6', '#ffe58c', '#ffc445'));
  /* stand and panel */
  circ(px + 24, gy + 14, 150, 'rgba(0,0,0,.20)', 13);
  stroke(`M${px},${py + 4} L${px},${gy + 10}`, '#737d80', 13); stroke(`M${px + ux * 82},${py - uy * 82 + 6} L${px + 104},${gy + 10}`, '#8d979a', 7); stroke(`M${px - 34},${gy + 11} L${px + 134},${gy + 11}`, '#5d6669', 9);
  at(px, py, -pr, () => { box(-116, -1, 232, 13, 3, '#c9d0d2', '#6a7477'); box(-112, -9, 224, 9, 2, lin(-112, 0, 112, 0, '#12305c', '#2d62a8', '#173c70'), '#dfe6e8', 1.6); for (let i = -4; i <= 4; i++) stroke(`M${i * 24.5},-9 L${i * 24.5},0`, 'rgba(220,235,255,.55)', 1); });
  /* tilt arc at the foot of the panel */
  const bx = px - ux * 116, by = py + uy * 116; c.setLineDash([5, 5]); stroke(`M${bx},${by} L${bx + 126},${by}`, '#17201f', 2); c.setLineDash([]);
  c.strokeStyle = AMBER; c.lineWidth = 5; c.beginPath(); c.arc(bx, by, 62, -pr, 0); c.stroke();
  /* a little snow sliding off in winter */
  if (f > .46 && f < .72) for (let i = 0; i < 44; i++) { const k = (t * .24 + rnd(i)) % 1; fade(seg(f, .46, .5) * (1 - seg(f, .67, .72)), () => circ(rnd(i + 9) * W + Math.sin(t + i) * 12, 110 + k * 370, 1.6 + rnd(i) * 2, 'rgba(255,255,255,.9)')); }
  const read = (x, y, big, small) => { box(x, y, 150, 62, 8, 'rgba(12,17,16,.92)', AMBER, 1.4); text(big, x + 75, y + 33, 27, PAPER, 'center', 800); text(small, x + 75, y + 52, 13, '#c8d0cb', 'center', 600); };
  read(780, 150, Math.round(alt) + '°', 'sun height at noon'); read(780, 222, Math.round(tl) + '°', 'panel tilt');
  header('SOLAR · SEASONS', 'Tilt for the Season', 'London noon sun: ~62° high in June, ~15° in December. Steeper panels catch low winter sun and shed snow.');
  label('Sun at noon (June)', S[0] - 62, S[1] + 6, S[0] - 24, S[1] + 6, 'r', 1 - seg(f, .13, .17) + seg(f, .97, 1)); label('Sun at noon (December)', S[0] - 40, S[1] - 62, S[0], S[1] - 20, 'b', seg(f, .47, .51) * (1 - seg(f, .67, .7)));
  captions(f, [[0, .2, 'Summer: 30–35° tilt suits the high sun'], [.2, .45, 'Autumn: steepen as the sun drops'], [.45, .7, 'Winter: 55–60° faces the low sun and sheds snow'], [.7, 1, 'Spring: lower the tilt again']]);
}

/* ── 5. SOS by torch: 23 units of signal, then 7 of pause ─────────────────────────────── */
const SOS = (() => { let u = 0; return '...---...'.split('').map(ch => { const n = ch === '.' ? 1 : 3, o = { a: u, n }; u += n + 1; return o; }); })();
function sos(f, t) {
  const u = f * 30, lit = SOS.some(m => u >= m.a && u < m.a + m.n), on = lit ? 1 : 0;
  c.fillStyle = lin(0, 0, 0, 460, '#060a12', '#0d1726', '#1b2a3b'); c.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) circ(rnd(i) * W, 110 + rnd(i + 200) * 230, .6 + rnd(i + 7) * .9, `rgba(230,238,255,${.25 + .5 * rnd(i + 3)})`);
  fill('M0,430 L0,356 C150,300 260,372 400,344 C540,316 640,250 780,268 C860,278 920,310 960,300 L960,430 Z', '#101c26');
  fill('M0,470 L0,412 C200,384 420,420 640,400 C800,386 900,402 960,394 L960,470 Z', '#0b141b'); c.fillStyle = lin(0, 440, 0, 600, '#0a1116', '#05080b'); c.fillRect(0, 440, W, 160);
  const tx = 300, ty = 318;
  if (on) {
    c.save(); c.globalCompositeOperation = 'lighter'; const g = lin(tx, 0, W, 0, 'rgba(255,240,190,.72)', 'rgba(255,232,170,.26)', 'rgba(255,228,160,.05)'); c.filter = 'blur(5px)';
    fill(`M${tx},${ty - 24} L960,${ty - 170} L960,${ty + 84} L${tx},${ty + 24} Z`, g); c.filter = 'blur(2px)'; fill(`M${tx},${ty - 15} L960,${ty - 92} L960,${ty + 26} L${tx},${ty + 15} Z`, lin(tx, 0, W, 0, 'rgba(255,248,214,.55)', 'rgba(255,240,190,.05)'));
    c.filter = 'none'; circ(tx + 4, ty, 110, rad(tx + 4, ty, 110, 'rgba(255,250,224,.95)', 'rgba(255,232,170,.28)', 'rgba(255,232,170,0)')); c.restore();
  }
  /* torch in a gloved hand, thumb on the switch */
  fill('M-10,470 C40,452 96,420 128,372 L196,392 C176,450 120,520 40,560 L-10,570 Z', lin(0, 380, 160, 520, '#5e4a2c', '#2f2a22'));
  box(96, ty - 17, 152, 34, 7, lin(0, ty - 17, 0, ty + 17, '#8b9598', '#3c4548', '#20272a'), '#12181a'); for (let i = 0; i < 9; i++) stroke(`M${112 + i * 7},${ty - 13} L${112 + i * 7},${ty + 13}`, 'rgba(0,0,0,.35)', 2);
  fill(`M246,${ty - 17} L272,${ty - 27} L${tx},${ty - 27} L${tx},${ty + 27} L272,${ty + 27} L246,${ty + 17} Z`, lin(0, ty - 27, 0, ty + 27, '#a5afb1', '#4c5659', '#262e31')); box(tx - 3, ty - 25, 7, 50, 3, on ? '#fffbe8' : '#46525a');
  box(190, ty - 23 + on * 3, 24, 9, 4, on ? AMBER : '#c0461f');
  for (let i = 0; i < 4; i++) box(120 + i * 23, ty + 4 - i * 1.5, 25, 46, 12, lin(0, ty, 0, ty + 50, '#c08a55', '#8a5c34'), '#4a3019'); fill(`M112,${ty + 34} C108,${ty + 4} 132,${ty - 32} 170,${ty - 34 + on * 3} C190,${ty - 36 + on * 3} 210,${ty - 34 + on * 3} 211,${ty - 27 + on * 3} C212,${ty - 19 + on * 3} 190,${ty - 18} 174,${ty - 14} C152,${ty - 8} 146,${ty + 14} 144,${ty + 40} Z`, lin(110, 0, 210, 0, '#96643a', '#d09a63')); stroke(`M112,${ty + 34} C108,${ty + 4} 132,${ty - 32} 170,${ty - 34 + on * 3} C190,${ty - 36 + on * 3} 210,${ty - 34 + on * 3} 211,${ty - 27 + on * 3}`, '#4a3019', 1.5);
  /* the signal as a strip of 30 equal units */
  const x0 = 90, uw = 26, sy = 470; box(x0 - 18, sy - 40, 30 * uw + 36, 82, 10, 'rgba(10,15,18,.88)', '#2b3b46');
  for (let i = 0; i <= 30; i++) stroke(`M${x0 + i * uw},${sy + 26} L${x0 + i * uw},${sy + 32}`, '#4c5f6b', 1.2);
  SOS.forEach(m => { const x = x0 + m.a * uw, w = m.n * uw, k = clamp((u - m.a) / m.n); box(x + 1, sy - 8, w - 2, 26, 6, '#2a3841', '#4c5f6b', 1.2); if (k > 0) { c.save(); c.beginPath(); c.rect(x, sy - 12, w * k, 34); c.clip(); box(x + 1, sy - 8, w - 2, 26, 6, '#ffe9a8'); c.restore(); } });
  [['S', 2.5], ['O', 11.5], ['S', 20.5], ['pause', 26.5]].forEach(([s, m]) => text(s, x0 + m * uw, sy - 20, 14, '#c8d0cb', 'center', 700));
  stroke(`M${x0 + u * uw},${sy - 13} L${x0 + u * uw},${sy + 34}`, AMBER, 3);
  header('SIGNALS · MORSE CODE', 'SOS by Torch', '· · · – – – · · · sent as one unbroken signal: dot = 1 unit, dash = 3, gaps = 1. Pause, then repeat until answered.');
  label('Torch: thumb on the switch, steady rhythm', 28, 200, 200, ty - 34, 'b');
  captions(f, [[0, .2, 'S: three short flashes'], [.2, .6, 'O: three long flashes'], [.6, .77, 'S: three short flashes'], [.77, 1, 'Pause (7 units), then repeat']]);
}

/* ── 6. Jointing a rabbit ─────────────────────────────────────────────────────────────── */
const CUT = { fore: ['#e98a4e', '#b9562a'], saddle: ['#f1cd62', '#bd9230'], ribs: ['#86b765', '#4f8238'], hind: ['#62a7cb', '#2f6c92'], head: ['#c9ccc8', '#868c89'] };
/* Pieces of a skinned carcass seen from its right-hand side, head to the right, legs stretched. Coordinates share one drawing. */
const RAB = {
  hindFar: 'M286,300 C262,286 226,286 196,306 C168,326 140,356 104,370 C92,376 92,390 106,390 C146,390 182,374 214,362 C250,352 280,340 292,326 Z',
  hind: 'M318,250 C282,240 248,252 230,284 C214,314 190,350 148,390 C122,412 96,424 78,432 C68,438 70,452 84,450 C120,446 158,430 190,408 C228,384 286,372 314,340 C330,320 330,270 318,250 Z',
  saddle: 'M318,250 C360,228 430,224 492,234 L492,300 C430,300 372,302 326,306 C330,286 328,264 318,250 Z',
  ribs: 'M326,306 C372,302 430,300 492,300 L492,234 C530,238 566,246 592,258 L586,346 C540,376 470,380 408,364 C370,356 336,346 314,340 C324,328 326,318 326,306 Z',
  foreFar: 'M590,322 C612,336 640,356 668,384 C682,398 700,406 716,408 C726,410 726,422 714,424 C688,424 664,412 646,394 C620,370 598,352 582,344 Z',
  fore: 'M560,252 C590,246 616,258 624,284 C630,312 634,340 652,374 C664,398 684,420 700,432 C708,440 700,450 690,446 C660,434 634,406 616,376 C600,350 566,338 556,308 C550,288 550,266 560,252 Z',
  head: 'M612,266 C632,252 648,244 664,232 C690,212 734,214 758,238 C772,252 782,264 778,276 C770,288 742,290 720,290 C694,292 660,306 632,308 C622,296 614,282 612,266 Z'
};
function rabbit(f, t, still) {
  backdrop('#182322', '#293634');
  c.save(); if (still) { c.translate(-4, 22); c.scale(.935, .935); }                  // room for the longer key
  /* board */
  box(28, 176, 758, 352, 26, lin(0, 176, 0, 528, '#a47b4d', '#8a6339'), '#4e371f', 3); c.save(); c.beginPath(); c.roundRect(28, 176, 758, 352, 26); c.clip(); for (let i = 0; i < 24; i++) stroke(`M40,${184 + i * 15} C240,${176 + i * 15 + rnd(i) * 16} 560,${192 + i * 15 - rnd(i + 4) * 16} 800,${184 + i * 15}`, 'rgba(70,45,20,.22)', 1.4); c.restore();
  const k = still ? { hind: 0, fore: 0, head: 0, ribs: 0, saddle: 0 } : { hind: seg(f, .14, .28), fore: seg(f, .32, .46), head: seg(f, .50, .56), ribs: seg(f, .57, .65), saddle: seg(f, .68, .76) };
  const piece = (p, col, dx, dy, on, far) => at(dx, dy + 34, 0, () => {
    c.save(); c.shadowColor = 'rgba(30,16,4,.5)'; c.shadowBlur = 10 + on * 10; c.shadowOffsetY = 5 + on * 7; fill(RAB[p], lin(0, 230, 0, 440, col[0], col[1])); c.restore();
    c.save(); c.clip(path(RAB[p])); if (far) { c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, 0, W, H); }
    c.strokeStyle = 'rgba(255,255,255,.20)'; c.lineWidth = 9; c.stroke(path(RAB[p])); c.restore(); stroke(RAB[p], 'rgba(255,250,238,.92)', 2.6);
  });
  piece('hindFar', CUT.hind, -26 * k.hind + 26, -56 * k.hind, k.hind, 1); piece('foreFar', CUT.fore, 60 * k.fore, -22 * k.fore, k.fore, 1);
  piece('head', CUT.head, 0, -30 * k.head, k.head);
  const rx = -14 * k.ribs, ry = 58 * k.ribs; piece('ribs', CUT.ribs, rx, ry, k.ribs);
  at(rx, ry + 34, 0, () => { c.save(); c.clip(path(RAB.ribs)); for (let i = 0; i < 7; i++) stroke(`M${502 + i * 13},236 C${494 + i * 13},270 ${490 + i * 12},310 ${478 + i * 12},348`, 'rgba(255,255,255,.34)', 3); c.restore(); });
  piece('saddle', CUT.saddle, 0, -26 * k.saddle, k.saddle); at(0, 34 - 26 * k.saddle, 0, () => stroke('M330,262 C380,246 440,244 488,250', 'rgba(255,255,255,.45)', 3));
  piece('hind', CUT.hind, -34 * k.hind, 14 * k.hind, k.hind); piece('fore', CUT.fore, 44 * k.fore, 26 * k.fore, k.fore);
  at(0, 34 - 30 * k.head, 0, () => { circ(722, 246, 5.5, '#2a2f2e'); stroke('M776,276 C764,278 754,276 746,272', 'rgba(50,56,54,.8)', 2); });
  /* the knife line for each cut, drawn just before the piece moves */
  const cut = (d, a, b) => { const q = seg(f, a, b) * (1 - seg(f, b + .01, b + .04)); if (still || q <= 0) return; fade(q, () => at(0, 34, 0, () => { c.setLineDash([9, 7]); stroke(d, '#fff', 4); c.setLineDash([]); })); };
  cut('M322,240 C334,268 332,312 306,352', .125, .15); cut('M552,242 C542,272 546,312 566,334', .305, .33); cut('M606,248 C608,276 622,300 640,318', .485, .505); cut('M322,308 C380,301 440,300 496,300 L496,228', .555, .58);
  c.restore();
  /* key */
  const key = still ? [['Hind legs: most meat;', 'roast, confit', CUT.hind], ['Saddle: loin,', 'the prime cut', CUT.saddle], ['Ribs & belly flaps:', 'stock', CUT.ribs], ['Forelegs:', 'braise, stew', CUT.fore], ['Head & feet:', 'discard / stock', CUT.head]]
    : [['Hind legs', '', CUT.hind], ['Forelegs', '', CUT.fore], ['Head', '(discard/stock)', CUT.head], ['Ribs &', 'belly flaps', CUT.ribs], ['Saddle', '', CUT.saddle]];
  const kw = still ? 206 : 142, kx = W - kw - 12; box(kx, 200, kw, 292, 10, 'rgba(10,15,14,.92)', '#33413e');
  key.forEach(([a, b, col], i) => { const y = 226 + i * 56; box(kx + 12, y - 9, 18, 18, 4, col[0]); text(a, kx + 38, y + (b ? -1 : 5), 13.5, PAPER); if (b) text(b, kx + 38, y + 16, 13.5, '#c8d0cb', 'left', 500); });
  if (still) { header('BUTCHERY · CUT GUIDE', 'Rabbit: Jointing Guide', 'Paunch in the field within an hour, skin, then joint into 5–6 pieces.'); return; }
  header('BUTCHERY · JOINTING SEQUENCE', 'Jointing a Rabbit', 'Skinned and paunched → 2 hind legs, 2 forelegs, saddle, and ribs for stock.');
  captions(f, [[0, .12, 'Start: skinned, paunched, feet off'], [.12, .3, '1 · Hind legs: cut along the pelvis, pop the ball joint'], [.3, .48, '2 · Forelegs: no joint, cut under the shoulder blade'], [.48, .66, '3 · Head off; ribs & belly flaps off behind the last rib'], [.66, 1, '4 · Saddle: the tenderest cut, whole or halved']]);
}

/* ── 7. Rain shadow ───────────────────────────────────────────────────────────────────── */
const LAND = [[0, 452], [120, 448], [210, 430], [280, 372], [330, 296], [372, 268], [412, 288], [470, 372], [540, 436], [620, 446], [690, 436], [740, 404], [784, 386], [826, 404], [868, 444], [896, 470], [960, 474]];
const SLOPE = LAND.map((p, i) => { const a = LAND[Math.max(0, i - 1)], b = LAND[Math.min(LAND.length - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
const ground = x => { for (let i = 1; i < LAND.length; i++) if (x <= LAND[i][0]) { const a = LAND[i - 1], b = LAND[i], w = b[0] - a[0], k = (x - a[0]) / w, q = k * k, u = q * k; return (2 * u - 3 * q + 1) * a[1] + (u - 2 * q + k) * w * SLOPE[i - 1] + (3 * q - 2 * u) * b[1] + (u - q) * w * SLOPE[i]; } return 474; };
function cloud(x, y, s, dark, a) {
  fade(a, () => at(x, y, 0, () => {
    const puffs = [[-52, 6, 28], [-24, -10, 36], [12, -18, 42], [46, -4, 32], [70, 8, 22], [0, 10, 36], [34, 12, 30], [-30, 12, 28]];
    const v = Math.round(lerp(238, 122, dark)), w = Math.round(lerp(210, 84, dark));
    puffs.forEach(p => circ(p[0], p[1] + 5, p[2], `rgb(${w},${w + 7},${w + 14})`)); puffs.forEach(p => circ(p[0] - 2, p[1] - 3, p[2] * .9, rad(p[0] - 8, p[1] - 14, p[2] * 1.3, `rgb(${v + 12},${v + 14},${v + 16})`, `rgb(${w + 12},${w + 18},${w + 24})`)));
  }, s));
}
function shadow(f, t) {
  c.fillStyle = lin(0, 100, 0, 470, '#2c4a5c', '#6f9bb0', '#cfdfdd'); c.fillRect(0, 0, W, H);
  const east = seg(f, .75, .82), rise = seg(f, .2, .32), sink = seg(f, .48, .58);
  c.fillStyle = lin(0, 462, 0, 600, '#2e7389', '#194455'); c.fillRect(860, 466, 100, 134);
  let d = 'M0,600 '; for (let x = 0; x <= 904; x += 8) d += `L${x},${ground(x)} `; d += 'L904,600 Z';
  fill(d, lin(0, 268, 0, 560, '#8b7657', '#6f5b41', '#43382a'));
  c.save(); c.clip(path(d)); let e = ''; for (let x = -8; x <= 910; x += 8) e += `${e ? 'L' : 'M'}${x},${ground(Math.max(0, x)) + 3} `;
  stroke(e, lin(0, 0, W, 0, '#5f8f47', '#6b9450', '#8a8462', '#8fae58', '#8fae58', '#79a24c'), 17); c.restore();
  /* air: streamlines over the ground, wet and blue on the way up, dry and warm on the way down */
  const line = (x, h) => ground(x) - h - (x > 200 && x < 560 ? 0 : 10);
  for (let r = 0; r < 4; r++) for (let j = 0; j < 9; j++) {
    const k = (t * .085 + j / 9 + r * .031) % 1, x = k * 860, h = 34 + r * 28; if (east && x > 560 && r < 3) continue;
    const y0 = line(x, h), y1 = line(x + 26, h), dry = seg(x, 330, 470), show = Math.sin(clamp(k * 1.02) * Math.PI) * (x > 440 ? .35 + .65 * sink : x > 250 ? .4 + .6 * rise : 1);
    fade(show * .95, () => arrow(x, y0, x + 26, y1, `rgb(${Math.round(lerp(64, 250, dry))},${Math.round(lerp(130, 206, dry))},${Math.round(lerp(196, 120, dry))})`, 3));
  }
  if (east) for (let r = 0; r < 3; r++) for (let j = 0; j < 5; j++) { const k = (t * .12 + j / 5 + r * .07) % 1, x = 950 - k * 260; fade(east * Math.sin(k * Math.PI), () => arrow(x, ground(x) - 30 - r * 26, x - 24, ground(x - 24) - 30 - r * 26, '#dceaf2', 3)); }
  /* cloud builds on the windward side and rains out; it thins over the vale */
  const drift = Math.sin(t * .5) * 7;
  const rain = (x0, x1, y, n, a) => { for (let i = 0; i < n; i++) { const x = lerp(x0, x1, rnd(i + x0)), k = (t * 1.5 + rnd(i + 31)) % 1, g = ground(x), yy = lerp(y, g, k); fade(a * (1 - k * .3), () => stroke(`M${x + 3},${yy - 11} L${x},${yy}`, '#d3ecf7', 1.7)); } };
  rain(180, 400, 226, 120, rise); rain(480, 590, 222, 8, rise * (1 - sink) * .6);
  cloud(112 + drift, 206, .66, .12, 1); cloud(226 + drift, 200, lerp(.62, 1, rise), .2 + .65 * rise, 1); cloud(340 + drift * .7, 188, lerp(.5, 1.16, rise), .15 + .85 * rise, 1); cloud(530 + drift, 206, lerp(.6, .34, sink), .1, 1); cloud(706 - drift, 200, lerp(.46, .28, sink), 0, 1);
  /* sea fret and snow from the east */
  fade(east, () => { c.save(); c.filter = 'blur(11px)'; for (let i = 0; i < 14; i++) { const x = 960 - i * 17 + Math.sin(t * .6 + i) * 12; circ(x, ground(x) - 14 - rnd(i) * 26, 34, 'rgba(236,242,244,.40)', 17); } c.restore(); for (let i = 0; i < 46; i++) { const k = (t * .3 + rnd(i)) % 1, x = 950 - rnd(i + 3) * 200 - k * 40; circ(x, lerp(210, ground(x), k), 2.1, '#fff'); } });
  header('YORKSHIRE · WEATHER PATTERNS', 'Why the Dales Are Wet and the Vale Is Dry', 'Prevailing south-westerlies rise over the Pennines, cool and rain out. Air sinking into the Vale of York is drier: the rain shadow.');
  label('Prevailing SW wind', 20, 318, 86, 402, 'b'); label('Lancashire', 24, 512, 90, 456, 't');
  label('Yorkshire Dales / Pennines (~1,600 mm)', 178, 512, 372, 276, 't'); label('Vale of York (~630 mm)', 500, 512, 600, 450, 't'); label('Wolds (~750 mm)', 728, 344, 784, 390, 'b'); label('North Sea', 852, 512, 926, 474, 't');
  captions(f, [[0, .25, 'Moist Atlantic air arrives on the prevailing south-westerly'], [.25, .5, 'Forced up over the Pennines it cools: cloud and heavy rain (Malham ~1,590 mm/yr)'], [.5, .75, 'Sinking air in the Vale of York is drier (Leeming ~650 mm/yr)'], [.75, 1, 'East coast: drier again, but easterlies bring sea fret (haar) and snow']]);
}

/* ── 8. Off-grid board ────────────────────────────────────────────────────────────────── */
function board(f, t, still) {
  backdrop('#1a2423', '#2b3634');
  box(40, 118, 880, 416, 10, lin(0, 118, 0, 534, '#c9a672', '#b18b58'), '#5d4527', 3); c.save(); c.beginPath(); c.roundRect(40, 118, 880, 416, 10); c.clip(); for (let i = 0; i < 28; i++) stroke(`M30,${124 + i * 15} C260,${118 + i * 15 + rnd(i) * 13} 640,${130 + i * 15 - rnd(i + 5) * 13} 930,${124 + i * 15}`, 'rgba(92,62,26,.18)', 1.5); c.restore();
  const RED = '#c8402f', BLK = '#23282a', wires = {
    pvp: [[118, 190], [118, 246]], pvn: [[146, 190], [146, 246]], mp: [[200, 292], [352, 292]], mn: [[200, 330], [326, 330], [326, 362], [352, 362]],
    bp: [[380, 470], [300, 470], [300, 306], [352, 306]], bn: [[468, 470], [468, 376]], ip: [[504, 292], [620, 292]], in: [[504, 362], [586, 362], [586, 330], [620, 330]], ac: [[760, 268], [812, 268]]
  };
  const d = p => p.map((q, i) => (i ? 'L' : 'M') + q).join(' ');
  const wire = (p, col, w = 8) => { stroke(d(p), 'rgba(40,24,8,.35)', w + 4); stroke(d(p), col, w); stroke(d(p), 'rgba(255,255,255,.22)', 1.6); };
  /* moving dots: n along a polyline, one direction */
  const flow = (p, col, speed, gap = 34) => { const len = []; let L = 0; for (let i = 1; i < p.length; i++) { len.push(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); L += len[i - 1]; } for (let s = (t * speed) % gap; s < L; s += gap) { let q = s, i = 0; while (q > len[i]) q -= len[i++]; const k = q / len[i], x = lerp(p[i][0], p[i + 1][0], k), y = lerp(p[i][1], p[i + 1][1], k); circ(x, y, 6.4, 'rgba(255,240,170,.35)'); circ(x, y, 3.9, '#fff3b8'); } };
  wire([[118, 112], [118, 150]], RED); wire([[146, 112], [146, 150]], BLK);
  wire(wires.pvp, RED); wire(wires.pvn, BLK); wire(wires.mp, RED); wire(wires.mn, BLK); wire(wires.bp, RED, 11); wire(wires.bn, BLK, 11); wire(wires.ip, RED, 11); wire(wires.in, BLK, 11); wire(wires.ac, '#e7e9e6', 9);
  const bar = (y, col) => { box(348, y - 11, 160, 22, 4, lin(0, y - 11, 0, y + 11, '#f0b06d', '#b8703a'), '#6a3a18'); for (let i = 0; i < 6; i++) circ(362 + i * 26.5, y, 5, '#d9dedc'); box(348, y + (col === RED ? -22 : 13), 160, 7, 3, col); };
  bar(299, RED); bar(362, BLK);
  const fuse = (x, y, w = 34, v) => at(x, y, v ? Math.PI / 2 : 0, () => { box(-w / 2 - 8, -7, w + 16, 14, 3, '#b9c0bf', '#4e5858'); box(-w / 2, -11, w, 22, 5, '#f2efe4', '#4e5858'); box(-w / 2 + 5, -3, w - 10, 6, 2, '#c8402f'); });
  flow(wires.pvp, '', 70); flow([[118, 112], [118, 150]], '', 70); flow(wires.mp, '', 70); flow(wires.bp.slice().reverse(), '', 60); flow(wires.ip, '', 80); flow(wires.ac, '', 70);
  fuse(276, 292); fuse(562, 292); fuse(300, 402, 40, 1);
  box(446, 398, 44, 34, 4, lin(446, 0, 490, 0, '#a8b0af', '#e2e6e4', '#8b9493'), '#4e5858'); text('SHUNT', 468, 419, 10.5, '#23282a', 'center', 800);
  /* equipment */
  const unit = (x, y, w, h, a, b) => { c.save(); c.shadowColor = 'rgba(30,16,4,.45)'; c.shadowBlur = 12; c.shadowOffsetY = 6; box(x, y, w, h, 9, lin(x, y, x, y + h, a, b)); c.restore(); box(x, y, w, h, 9, null, 'rgba(20,28,28,.55)', 1.6); };
  unit(96, 148, 74, 48, '#e8c04a', '#b98c1f'); circ(133, 172, 15, '#c8402f'); box(129, 158, 8, 28, 3, '#f3e9d8');
  unit(74, 244, 128, 106, '#4d9cc0', '#2b6684'); box(92, 260, 92, 30, 4, '#10201f'); text('MPPT', 138, 281, 15, '#8df0c0', 'center', 800); for (let i = 0; i < 6; i++) stroke(`M${94 + i * 17},308 L${94 + i * 17},338`, 'rgba(0,0,0,.25)', 4);
  unit(618, 206, 144, 160, '#f1f3f0', '#c4cac7'); box(640, 226, 100, 34, 4, '#10201f'); c.strokeStyle = '#8df0c0'; c.lineWidth = 2.4; c.beginPath(); for (let i = 0; i <= 80; i++) { const y = 243 - Math.sin(i / 80 * TAU * 2 - t * 5) * 9; i ? c.lineTo(650 + i, y) : c.moveTo(650, y); } c.stroke(); for (let i = 0; i < 6; i++) stroke(`M642,${284 + i * 12} L738,${284 + i * 12}`, 'rgba(0,0,0,.14)', 4);
  unit(810, 222, 92, 92, '#f4f6f3', '#cdd3d0'); for (let i = 0; i < 5; i++) { box(819 + i * 15.4, 246, 12, 40, 2, '#2d3536'); box(821.5 + i * 15.4, 252, 7, 14, 2, i ? '#e8ecea' : AMBER); }
  for (let i = 0; i < 2; i++) { unit(352, 452 + i * 36, 210, 33, '#59646a', '#353e43'); for (let j = 0; j < 5; j++) box(480 + j * 14, 464 + i * 36, 10, 9, 2, (still ? 4 : 1 + Math.floor((t * 1.6) % 4)) >= j ? '#6fe08f' : '#24302c'); text('LiFePO4', 366, 474 + i * 36, 13, '#dfe6e2', 'left', 700); }
  circ(846, 158, 21, '#f4f6f3'); c.strokeStyle = '#8b9493'; c.lineWidth = 2; c.stroke(); circ(846, 158, 9, '#d5dad7'); circ(854, 150, 2.6, (t % 2) < .25 ? '#ff4a35' : '#7a2d24');
  header('POWER · ' + (still ? 'OFF-GRID SYSTEM' : 'ENERGY FLOW'), 'Off-Grid System Board (48 V)', 'Panels → isolator → MPPT → fused busbars → LiFePO4 bank → inverter → AC board. Every positive is fused.');
  label('1  PV DC isolator', 206, 172, 166, 172); label('2  MPPT charge controller', 58, 384, 120, 346, 't'); label('3  Main battery fuse (class-T)', 278, 434, 298, 408, 'r');
  label('4  Busbars + shunt (monitor)', 392, 236, 430, 296, 'b'); label('5  LiFePO4 bank with BMS', 600, 492, 556, 486); label('6  Inverter/charger (pure sine)', 566, 398, 690, 362, 't'); label('7  AC board: RCD + MCBs', 712, 440, 856, 308, 't'); label('Smoke/heat alarm', 802, 160, 828, 158, 'r');
}

/* name: [seconds, draw, extra still pictures {file: function}] */
const CLIPS = {
  'anim-fish-float-bite': [11, floatScene, .62, { 'fish-float-rig': (f, t) => floatScene(.1, 2, true) }],
  'anim-boil-water': [6, boil, .5, {}],
  'anim-water-filter': [8, filter, .6, {}],
  'anim-sun-path-tilt': [12, tilt, .05, {}],
  'anim-morse-sos': [9, sos, .27, {}],
  'anim-rabbit-jointing': [12, rabbit, .9, { 'butcher-rabbit': () => rabbit(0, 0, true) }],
  'anim-yorkshire-rain-shadow': [14, shadow, .42, {}],
  'anim-solar-flow': [6, board, .4, { 'power-offgrid-system': () => board(0, 1.1, true) }]
};
