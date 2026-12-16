import { C, R, Ci, E, Ln, P, G, T, Nb } from './kit.js';

/** Valve → x of its casing in the trumpet drawing (bell on the left, so the valves read 3 · 2 · 1). */
export const VX = { 3: 138, 2: 168, 1: 198 };

/**
 * Trumpet seen from the player's right side, like the app's scene (bell left, mouthpiece right).
 * Drawn in a 300 × 124 box. press: valves that are down. Returns markup only; put it in a G(…, translate/scale).
 */
export const Tp = ({ press = [], num = true, slides = true, tone = C.brass, out = 0 } = {}) => {
  const dk = C.brassD;
  const tube = (d, w = 5) => P(d, 'none', dk, w + 3) + P(d, 'none', tone, w);
  let o = '';
  if (slides) {
    o += G(tube('M104 56V102Q104 114 116 114H150Q162 114 162 102V80', 5) + Ci(104, 100, 6.5, 'none', { s: dk, w: 2.4 }), out ? `translate(${-out} 0)` : '');
    o += tube('M206 74V92Q206 102 216 102H230Q240 102 240 92V62', 4);
  }
  o += tube('M70 52H132', 6) + tube('M206 52H270', 6);
  o += P('M74 45C52 44 30 34 12 14V90C30 70 52 60 74 59Z', tone, dk, 1.6);
  o += E(11, 52, 7, 38, '#5a4513', { s: dk, w: 1.4 });
  o += E(11, 52, 3.6, 31, '#2c2410', { op: .55 });
  o += R(266, 46.5, 22, 11, '#e5ebe9', { r: 5, s: '#8b9a96', w: 1.4 }) + R(284, 43, 12, 18, '#f7f9f8', { r: 4, s: '#8b9a96', w: 1.4 });
  for (const v of [3, 2, 1]) {
    const x = VX[v], d = press.includes(v) ? 12 : 0;
    o += R(x - 11, 33, 22, 52, tone, { r: 7, s: dk, w: 1.6 });
    o += R(x - 3, 14 + d, 6, 24, '#9fb0ab', { s: '#6c7e79', w: 1 });
    o += R(x - 8, 82, 16, 5, dk, { r: 2 });
    o += Ci(x, 9 + d, 10, press.includes(v) ? C.velvet : C.white, { s: C.velvet, w: 1.8 });
    if (num) o += T(x, 13 + d, v, 2, press.includes(v) ? 'w' : 'k');
  }
  return o;
};

/** Placement helper: draws a trumpet at (x, y) with scale s. */
export const TpAt = (x, y, s, opts) => G(Tp(opts), `translate(${x} ${y}) scale(${s})`);
/** Absolute position of a point of the trumpet drawing after TpAt. */
export const tpx = (x, s, px) => x + px * s;

/** One valve as the player sees it (casing, stem, numbered cap, fingertip); `on` = pressed. */
export const V1 = (cx, y, on, { num = '', tip = true } = {}) => {
  const d = on ? 13 : 0;
  return R(cx - 9, y + 34, 18, 30, C.brass, { r: 6, s: C.brassD, w: 1.4 })
    + R(cx - 2.5, y + 20 + d, 5, 18, '#9fb0ab')
    + Ci(cx, y + 17 + d, 9, on ? C.velvet : C.white, { s: C.velvet, w: 1.6 })
    + (num ? T(cx, y + 21 + d, num, 2, on ? 'w' : 'k') : '')
    + (tip ? E(cx + 1, y + 3 + d, 8, 11, C.skin, { s: C.skinD, w: 1.2 }) : '');
};

/** The three valve buttons with fingertips, 3 · 2 · 1 from the left. Box ≈ 92 × 64. valves: pressed set. */
export const VB = (x, y, valves = [], { num = true, tip = true } = {}) => [3, 2, 1].map((v, i) => V1(x + 16 + i * 30, y, valves.includes(v), { num: num ? v : '', tip })).join('');

/** One key of the on-screen number pad. */
export const KP = (x, y, deg, solf, small, { w = 58, h = 62, state = '' } = {}) => {
  const sel = state === 'sel', off = state === 'off';
  const bg = sel ? C.velvet : off ? '#edf2f0' : C.white;
  const tone = sel ? 'w' : off ? 'm' : 'k';
  return R(x, y, w, h, bg, { r: 10, s: sel ? C.brass : '#c9d3d0', w: sel ? 2.6 : 1.4, d: off ? '4 3' : null })
    + T(x + w / 2, y + 23, deg, 4, tone + ' B') + T(x + w / 2, y + 39, solf, 2, tone) + T(x + w / 2, y + 54, small, 1, tone);
};
