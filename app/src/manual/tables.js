import { NOTES } from '../data.js';
import { midiFor } from '../mapping.js';
import { VD } from './kit.js';

/** Decorative valve dots for table cells (the text next to them carries the meaning). */
export const dots = valves => `<svg class="vdot" viewBox="0 0 44 14" aria-hidden="true" focusable="false">${VD(7, 7, valves, 5.4, 15)}</svg>`;
export const fing = (valves, tag = '') => `<span class="fg">${tag ? `<span class="alt">${tag}</span>` : ''}${dots(valves)}${valves.length ? valves.join('-') : '개방'}</span>`;

/** How many semitones each valve lowers the pitch; combinations simply add up. */
export const DROP = { 1: 2, 2: 1, 3: 3 };
export const drop = valves => valves.reduce((sum, v) => sum + DROP[v], 0);

const CONTEXTS = [['mid', false, '낮은 계이름'], ['high', false, '높은 계이름'], ['mid', true, '반음'], ['low', false, 'C3 기반'], ['low', true, 'C3 기반 + ♯/♭'], ['high', true, 'C5 기반 + ♯/♭']];

/** The on-screen route to a note: the quick category when there is one, otherwise the octave context. */
export const reach = midi => {
  for (const [octave, sharp, label] of CONTEXTS) {
    for (let degree = 1; degree <= 8; degree += 1) if (midiFor(degree, octave, sharp) === midi) return `${label} ${degree}번`;
  }
  return '';
};

const note = midi => NOTES.find(n => n.midi === midi);
const nameOf = n => `${n.name}${n.enh ? ` / ${n.enh}` : ''}`;

/** Chapter 3: the eight natural degrees of the default range. */
export const degreeRows = () => [1, 2, 3, 4, 5, 6, 7, 8].map(d => {
  const n = note(midiFor(d, 'mid', false));
  return [`${d}번`, d === 8 ? '위 도' : n.solfege, n.name, fing(n.valves), n.concert];
});

/** Chapter 6: what keys 1–8 mean in each quick category and in each octave context. */
const keysIn = (octave, sharp) => [1, 2, 3, 4, 5, 6, 7, 8]
  .map(d => [d, note(midiFor(d, octave, sharp))])
  .filter(([, n]) => n);
export const categoryRows = () => [
  ['낮은 계이름', '<kbd>Ctrl</kbd>+숫자', 'mid', false],
  ['높은 계이름', '<kbd>Shift</kbd>+숫자', 'high', false],
  ['반음 (C4 기준)', '<kbd>Alt</kbd>+숫자', 'mid', true],
].map(([label, keys, octave, sharp]) => {
  const have = new Map(keysIn(octave, sharp).map(([d, n]) => [d, n.name]));
  return [label, keys, [1, 2, 3, 4, 5, 6, 7, 8].map(d => `${d}\u00a0${have.get(d) ?? '—'}`).join(' · ')];
});
export const contextRows = () => [['low', 'C3 기반'], ['mid', 'C4 기반'], ['high', 'C5 기반']].map(([octave, label]) => [
  label,
  keysIn(octave, false).map(([d, n]) => `${d}\u00a0${n.name}`).join(' · '),
  keysIn(octave, true).map(([d, n]) => `${d}\u00a0${n.name}`).join(' · '),
]);

/** Chapter 7: notes that have an alternate fingering. */
export const altRows = () => NOTES.filter(n => n.alts.length).map(n => [
  `<b>${n.name}</b>${n.enh ? ` / ${n.enh}` : ''}`,
  fing(n.valves),
  n.alts.map((a, i) => fing(a, n.alts.length > 1 ? `대체 ${i + 1}` : '')).join('<br>'),
]);

/** Appendix B: the full chart, one table per register. */
export const chartRows = (lo, hi) => NOTES.filter(n => n.midi >= lo && n.midi <= hi).map(n => [
  `<b>${nameOf(n)}</b><br>${n.solfege}`,
  fing(n.valves) + n.alts.map(a => `<br>${fing(a, '대체')}`).join(''),
  n.concert,
  reach(n.midi),
]);

/** Appendix C: find a note from the hand shape. Primary fingerings and alternate-only uses are listed apart. */
export const lookupRows = () => [[], [1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]].map(valves => {
  const same = list => list.length === valves.length && list.every((v, i) => v === valves[i]);
  const primary = NOTES.filter(n => same(n.valves)).map(n => n.name);
  const alternate = NOTES.filter(n => n.alts.some(same)).map(n => n.name);
  return [fing(valves), valves.length ? `−${drop(valves)}` : '기준', primary.length ? primary.join(' · ') : '—', alternate.length ? alternate.join(' · ') : '—'];
});
