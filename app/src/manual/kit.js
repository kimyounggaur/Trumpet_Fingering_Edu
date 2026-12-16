/**
 * Drawing helpers for the manual's illustrations. Every helper returns an SVG string, so a
 * figure is a short function body and the heavy markup only exists once the manual is opened.
 * Colours match the app's own palette (styles.css); text tones are limited to the pairs in TONES.
 */
export const C = Object.freeze({
  ink: '#17222d', velvet: '#17302e', v2: '#214440', v3: '#2d5751', brass: '#d6ae38', brassD: '#8a6a1f',
  pale: '#f6e8af', pearl: '#f7f1e5', navy: '#14243a', red: '#b4232d', green: '#16704b', line: '#d9e1e4',
  mute: '#56626e', mint: '#dcebe7', skin: '#f0c19a', skinD: '#9d684a', white: '#ffffff', grey: '#edf2f0',
  paper: '#fbf9f2', steel: '#76908b', redBg: '#fbe9ea', greenBg: '#e3f1ea', gold: '#f3dc8a',
});

/** Text colour → backgrounds it may sit on. The unit test checks every pair for 4.5:1 contrast. */
export const TONES = Object.freeze({
  k: ['#17222d', ['#fbf9f2', '#ffffff', '#dcebe7', '#f6e8af', '#edf2f0', '#f3dc8a', '#fbe9ea', '#e3f1ea', '#d6ae38', '#f4f7f6', '#e3eae8', '#e8a93a', '#8fc7b4', '#e59a6a', '#e6eef8', '#c3d2e8']],
  m: ['#56626e', ['#fbf9f2', '#ffffff', '#edf2f0', '#dcebe7', '#f4f7f6', '#e3eae8']],
  w: ['#ffffff', ['#17302e', '#214440', '#2d5751', '#14243a', '#b4232d', '#16704b', '#56626e', '#8a6a1f', '#0f5c3b']],
  b: ['#6b4f0b', ['#fbf9f2', '#ffffff', '#f6e8af', '#f3dc8a']],
  g: ['#0f5c3b', ['#fbf9f2', '#ffffff', '#e3f1ea']],
  r: ['#9e1c26', ['#fbf9f2', '#ffffff', '#fbe9ea']],
  y: ['#f3dc8a', ['#17302e', '#214440', '#14243a', '#2d5751']],
});

const ATTR = { r: 'rx', s: 'stroke', w: 'stroke-width', op: 'opacity', d: 'stroke-dasharray', c: 'class', t: 'transform' };
const n = value => Math.round(value * 10) / 10;
const at = (o = {}) => {
  let out = '';
  for (const key in o) if (o[key] != null && o[key] !== false) out += ` ${ATTR[key] ?? key}="${o[key]}"`;
  return out;
};

export const R = (x, y, w, h, f, o = {}) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${f}"${at(o)}/>`;
export const Ci = (x, y, r, f, o = {}) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}"${at(o)}/>`;
export const E = (x, y, rx, ry, f, o = {}) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${f}"${at(o)}/>`;
export const Ln = (x1, y1, x2, y2, s, w = 1.5, o = {}) => `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round"${at(o)}/>`;
export const P = (d, f = 'none', s = '', w = 1.5, o = {}) => `<path d="${d}" fill="${f}"${s ? ` stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ''}${at(o)}/>`;
export const G = (inner, t, o = {}) => `<g${t ? ` transform="${t}"` : ''}${at(o)}>${inner}</g>`;
export const T = (x, y, s, z = 2, tone = 'k', a = 'middle', o = {}) => `<text x="${n(x)}" y="${n(y)}" class="${tone} z${z}" text-anchor="${a}"${at(o)}>${s}</text>`;
/** Several text lines, `lh` apart. */
export const TL = (x, y, lines, z = 2, tone = 'k', a = 'middle', lh = 15) => lines.map((s, i) => T(x, y + i * lh, s, z, tone, a)).join('');
/** Labelled box. */
export const Bx = (x, y, w, h, text, f = C.mint, tone = 'k', z = 2, o = {}) => R(x, y, w, h, f, { r: 8, ...o }) + T(x + w / 2, y + h / 2 + (z >= 3 ? 5 : 4.2), text, z, tone);
/** Numbered bubble. */
export const Nb = (x, y, label, f = C.velvet, tone = 'w', r = 9) => Ci(x, y, r, f) + T(x, y + 4.2, label, 2, tone);
export const Ar = (x1, y1, x2, y2, c = C.ink, w = 1.6, o = {}) => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const l = 4.5 + w * 1.4;
  const pt = ang => `${n(x2 - l * Math.cos(ang))} ${n(y2 - l * Math.sin(ang))}`;
  return Ln(x1, y1, x2 - Math.cos(a) * 2, y2 - Math.sin(a) * 2, c, w, o)
    + `<path d="M${n(x2)} ${n(y2)}L${pt(a - .5)}L${pt(a + .5)}Z" fill="${c}"/>`;
};

/** The three valves as a row of dots: pressed = filled, open = hollow. */
export const VD = (x, y, valves, r = 6, gap = 16) => [1, 2, 3].map((v, i) => (valves.includes(v)
  ? Ci(x + i * gap, y, r, C.velvet)
  : Ci(x + i * gap, y, r - .8, C.white, { s: C.velvet, w: 1.5 }))).join('');

/** The three valves as numbered discs (the "pose" of the right hand). */
export const VN = (x, y, valves, r = 9, gap = 24) => [1, 2, 3].map((v, i) => {
  const on = valves.includes(v);
  return Ci(x + i * gap, y, r, on ? C.velvet : C.white, on ? {} : { s: C.velvet, w: 1.6 })
    + T(x + i * gap, y + 4, v, 2, on ? 'w' : 'k');
}).join('');

/** Keycap. */
export const Kb = (x, y, label, w = 28, z = 2) => R(x, y, w, 24, C.white, { r: 6, s: '#b9c5c1', w: 1.4 })
  + R(x + 2, y + 21, w - 4, 3, '#cdd7d3', { r: 1.5 })
  + T(x + w / 2, y + 15.5, label, z, 'k');

/* ---------------------------------------------------------------- music notation */

const LETTER = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
/** Diatonic steps above E4, the bottom line of the treble staff. */
export const staffStep = name => {
  const m = /^([A-G])([♯♭]?)(\d)$/.exec(name);
  return +m[3] * 7 + LETTER[m[1]] - 30;
};
const sharpGlyph = (x, y, c) => G(P('M-1.5-6.5V6M1.7-7V5.5', 'none', c, 1) + P('M-3.6-1.8L3.8-3.8M-3.6 3L3.8 1', 'none', c, 2.1), `translate(${n(x)} ${n(y)})`);
const flatGlyph = (x, y, c) => G(P('M0-9.5V5.5', 'none', c, 1.1) + P('M0 5.5C6.5 1.5 6.5-3.6 0-2.4', 'none', c, 1.3), `translate(${n(x)} ${n(y)})`);
export const clefGlyph = (x, gY, s, c = C.ink) => G(
  P('M3-38V21C3 29-6 29-6 22M3-38C14-46 19-30 9-20C3-14-9-10-10 0C-11 10 0 15 8 11C15 7 15-5 6-8C-1-10-5-3-2 2C0 5 5 4 5 0', 'none', c, 2.5)
  + Ci(-6, 22, 2.6, c), `translate(${n(x)} ${n(gY)}) scale(${n(s / 10)})`);

/**
 * A five-line staff whose top line is at `y` (line spacing `s`). notes: [{ n: 'C4', x, fill?, stem?: 1|-1 }].
 * Ledger lines and the accidental (♯ ♭ in the name) are added automatically.
 */
export const Stf = (x, y, w, notes = [], { s = 8, clef = true, line = C.ink } = {}) => {
  let out = '';
  for (let i = 0; i < 5; i += 1) out += Ln(x, y + i * s, x + w, y + i * s, line, 1, { op: .9 });
  if (clef) out += clefGlyph(x + 12, y + 3 * s, s, line);
  const yAt = st => y + 4 * s - st * s / 2;
  for (const note of notes) {
    const st = staffStep(note.n);
    const ny = yAt(st);
    const fill = note.fill ?? line;
    const ledger = l => Ln(note.x - s * .95, yAt(l), note.x + s * .95, yAt(l), line, 1);
    for (let l = -2; l >= st; l -= 2) out += ledger(l);
    for (let l = 10; l <= st; l += 2) out += ledger(l);
    if (note.n[1] === '♯') out += sharpGlyph(note.x - s * 1.45, ny, fill);
    if (note.n[1] === '♭') out += flatGlyph(note.x - s * 1.4, ny, fill);
    out += E(note.x, ny, s * .62, s * .46, fill, { t: `rotate(-20 ${n(note.x)} ${n(ny)})` });
    if (note.stem) {
      const sx = note.x + (note.stem > 0 ? s * .56 : -s * .56);
      out += Ln(sx, ny, sx, ny - note.stem * 3.4 * s, fill, 1.2);
    }
  }
  return out;
};

/* ---------------------------------------------------------------- piano strip */

const BLACK = new Set([1, 3, 6, 8, 10]);
/** Mini piano from MIDI `lo` to `hi`. hl: { midi: fill }. names: draw the note name under each C. */
export const Pn = (x, y, w, h, lo, hi, hl = {}, { names = false, edge = C.ink } = {}) => {
  const whites = [];
  for (let m = lo; m <= hi; m += 1) if (!BLACK.has(m % 12)) whites.push(m);
  const kw = w / whites.length;
  let out = '';
  whites.forEach((m, i) => {
    out += R(x + i * kw, y, kw, h, hl[m] ?? C.white, { s: edge, w: .9 });
    if (names && m % 12 === 0) out += T(x + i * kw + kw / 2, y + h + 12, `C${m / 12 - 1}`, 1, 'm');
  });
  for (let m = lo; m <= hi; m += 1) {
    if (!BLACK.has(m % 12)) continue;
    const idx = whites.findIndex(v => v > m);
    if (idx < 1) continue;
    out += R(x + idx * kw - kw * .31, y, kw * .62, h * .6, hl[m] ?? C.ink, { r: 1.5, s: edge, w: .8 });
  }
  return out;
};

/** Centre x of any piano key (white or black) for a strip drawn with Pn(x, …, w, …, lo, hi). */
export const pk = (x, w, lo, hi) => {
  const whites = [];
  for (let m = lo; m <= hi; m += 1) if (!BLACK.has(m % 12)) whites.push(m);
  const kw = w / whites.length;
  return m => (BLACK.has(m % 12) ? x + whites.findIndex(v => v > m) * kw : x + (whites.indexOf(m) + .5) * kw);
};
/** Rounded phone outline. */
export const Ph = (x, y, w, h) => R(x, y, w, h, C.white, { r: 14, s: '#9aa7a3', w: 2 });
/** Bracket under a span: x1…x2 at y, with a label. */
export const Br = (x1, x2, y, label, c = C.brassD, tone = 'b') => P(`M${n(x1)} ${n(y - 5)}V${n(y)}H${n(x2)}V${n(y - 5)}`, 'none', c, 1.6) + T((x1 + x2) / 2, y + 14, label, 2, tone);

/** Numbered legend, one bubble + name + muted description per item. */
export const Lg = (x, y, items, gap = 46, from = 1) => items.map(([a, b], i) => Nb(x + 9, y + i * gap + 6, i + from, C.red, 'w')
  + T(x + 24, y + i * gap + 6, a, 2, 'k B', 'start') + (b ? T(x + 24, y + i * gap + 22, b, 1, 'm', 'start') : '')).join('');
/** One-line legend: bubble + "<b>name</b> — description". */
export const Ll = (x, y, items, gap = 19, from = 1) => items.map((t, i) => Nb(x + 8, y + i * gap, i + from, C.red, 'w', 8)
  + T(x + 22, y + i * gap + 4, t, 1, 'k', 'start')).join('');

/** Pill / chip with a centred label. */
export const Pl = (x, y, w, h, text, { f = C.white, s = '#b9c5c1', tone = 'k', z = 2, d } = {}) => R(x, y, w, h, f, { r: h / 2, s, w: 1.3, d })
  + T(x + w / 2, y + h / 2 + (z >= 3 ? 5 : 4.2), text, z, tone);
/** Row of boxes joined by arrows. items: [[line, line…], …]. */
export const Fl = (x, y, w, h, items, gap = 16, { fills = [], z = 1, lh = 14 } = {}) => items.map((lines, i) => {
  const bx = x + i * (w + gap);
  return R(bx, y, w, h, fills[i] ?? C.mint, { r: 9, s: '#a9bdb8', w: 1.2 })
    + TL(bx + w / 2, y + h / 2 - (lines.length - 1) * lh / 2 + 4, lines, z, 'k', 'middle', lh)
    + (i < items.length - 1 ? Ar(bx + w + 2, y + h / 2, bx + w + gap - 2, y + h / 2, C.brassD, 1.8) : '');
}).join('');
/** Two-column one-line legend (reads down the first column, then the second). */
export const Ll2 = (x, y, items, colW = 156, gap = 18, from = 1) => {
  const half = Math.ceil(items.length / 2);
  return items.map((t, i) => {
    const cx = x + (i < half ? 0 : colW), cy = y + (i % half) * gap;
    return Nb(cx + 8, cy, i + from, C.red, 'w', 8) + T(cx + 22, cy + 4, t, 1, 'k', 'start');
  }).join('');
};
/** Speaker icon centred at x, y. on: sound waves; off: a red cross. */
export const Spk = (x, y, on = true, c = C.ink) => P(`M${n(x - 9)} ${n(y - 4)}H${n(x - 4)}L${n(x + 3)} ${n(y - 9)}V${n(y + 9)}L${n(x - 4)} ${n(y + 4)}H${n(x - 9)}Z`, c)
  + (on ? P(`M${n(x + 7)} ${n(y - 5)}Q${n(x + 11)} ${n(y)} ${n(x + 7)} ${n(y + 5)}M${n(x + 10)} ${n(y - 9)}Q${n(x + 17)} ${n(y)} ${n(x + 10)} ${n(y + 9)}`, 'none', c, 1.6)
    : Ln(x + 7, y - 5, x + 16, y + 5, C.red, 2) + Ln(x + 16, y - 5, x + 7, y + 5, C.red, 2));
/** Toggle switch, 40 × 22. */
export const Tg = (x, y, on) => R(x, y, 40, 22, on ? C.green : '#b9c5c1', { r: 11 }) + Ci(on ? x + 29 : x + 11, y + 11, 8, C.white);
/** Check mark centred at x, y. */
export const Ck = (x, y, c = C.green, k = 1) => P(`M${n(x - 5 * k)} ${n(y)}L${n(x - k)} ${n(y + 4 * k)}L${n(x + 6 * k)} ${n(y - 5 * k)}`, 'none', c, 2.2);
/** Black / white piano key helpers: { midi: fill } for the keys of one colour in lo…hi. */
export const keysOf = (lo, hi, fill, black = false) => {
  const out = {};
  for (let m = lo; m <= hi; m += 1) if ([1, 3, 6, 8, 10].includes(m % 12) === black) out[m] = fill;
  return out;
};
