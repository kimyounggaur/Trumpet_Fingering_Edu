import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { HAND3D_MODELS, HAND3D_PICTURES } from '../scripts/build-hand3d.mjs';
import { NOTES } from '../src/data.js';
import { midiFor } from '../src/mapping.js';
import { CHAPTERS } from '../src/manual/chapters.js';
import { TONES } from '../src/manual/kit.js';
import { FIGS, figureHTML } from '../src/manual/registry.js';
import { DROP, categoryRows, chartRows, contextRows, degreeRows, drop, lookupRows, reach } from '../src/manual/tables.js';
import figsA from '../src/manual/figs-a.js';
import figsB from '../src/manual/figs-b.js';
import figsC from '../src/manual/figs-c.js';
import figsD from '../src/manual/figs-d.js';
import figsE from '../src/manual/figs-e.js';
import figsF from '../src/manual/figs-f.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const manualDir = path.join(appDir, 'src/manual');
const ALL_FIGS = [...figsA, ...figsB, ...figsC, ...figsD, ...figsE, ...figsF];
const ids = new Set(CHAPTERS.map(c => c.id));

/** Every string that can reach the screen from a chapter: titles, summaries and each block's text cells. */
function chapterStrings(chapter) {
  const out = [chapter.t, chapter.s];
  for (const [type, ...rest] of chapter.b) {
    if (type === 'fig') continue;
    out.push(...rest.flat(2).filter(value => typeof value === 'string'));
  }
  return out;
}

/** Throws unless every opening tag has its closing tag (void and self-closing tags excepted). */
function assertBalanced(markup, allowed, where) {
  const stack = [];
  for (const [whole, closing, name, rest] of markup.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
    assert.ok(allowed.has(name), `${where}: <${name}> is not allowed (${whole})`);
    if (name === 'br' || rest.trimEnd().endsWith('/')) continue;
    if (closing) assert.equal(stack.pop(), name, `${where}: unbalanced </${name}>`);
    else stack.push(name);
  }
  assert.deepEqual(stack, [], `${where}: unclosed ${stack.join(', ')}`);
}

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('chapters: ids and numbering are unique, in order, and complete', () => {
  assert.equal(CHAPTERS.length, 20);
  assert.equal(ids.size, CHAPTERS.length, 'duplicate chapter id');
  assert.deepEqual(CHAPTERS.map(c => c.n), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', 'A', 'B', 'C', 'D']);
  for (const chapter of CHAPTERS) {
    assert.match(chapter.id, /^[a-z][a-z0-9-]*$/, chapter.id);
    assert.ok(chapter.t && chapter.s && chapter.b.length >= 1, `${chapter.id} needs a title, a summary and content`);
  }
  // The settings and help dialogs link to these two chapters (see template.js).
  assert.ok(ids.has('settings') && ids.has('shortcuts'));
});

test('template: deep links and required manual elements exist', () => {
  const template = readFileSync(path.join(appDir, 'src/template.js'), 'utf8');
  for (const [, id] of template.matchAll(/data-m-ch="([\w-]+)"/g)) assert.ok(ids.has(id), `template links to missing chapter ${id}`);
  for (const id of ['manual-open', 'manual-dialog', 'manual-main', 'manual-list', 'manual-q', 'manual-toc-toggle']) {
    assert.ok(template.includes(`id="${id}"`), `template is missing #${id}`);
  }
});

test('figures: ids are unique and every figure appears in exactly one chapter, once', () => {
  const seen = new Set();
  for (const [id] of ALL_FIGS) {
    assert.ok(!seen.has(id), `duplicate figure id ${id}`);
    seen.add(id);
  }
  assert.equal(FIGS.size, ALL_FIGS.length);
  const placed = new Map();
  for (const chapter of CHAPTERS) {
    for (const [type, id] of chapter.b) {
      if (type !== 'fig') continue;
      assert.ok(FIGS.has(id), `${chapter.id} uses unknown figure ${id}`);
      assert.ok(!placed.has(id), `figure ${id} is placed twice (${placed.get(id)} and ${chapter.id})`);
      placed.set(id, chapter.id);
    }
  }
  assert.deepEqual([...FIGS.keys()].filter(id => !placed.has(id)), [], 'figures that no chapter shows');
  assert.equal(placed.size, 83);
});

test('figures: markup is clean, finite, self-contained and carries a readable name', () => {
  const banned = /\bid=|url\(|href|xlink|<image|<defs|<marker|<use|<style|<script|foreignObject|\bon\w+=|https?:|fetch\(|NaN|undefined|null|\[object/;
  const allowed = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'text', 'tspan', 'line', 'polygon', 'polyline']);
  for (const [id, w, h, title, caption, draw] of ALL_FIGS) {
    assert.ok(Number.isFinite(w) && Number.isFinite(h) && w >= 200 && h >= 80, `${id}: odd size ${w}×${h}`);
    for (const [name, value] of [['title', title], ['caption', caption]]) {
      assert.ok(value.trim().length > 5, `${id}: ${name} is empty`);
      assert.ok(!/["<>&]/.test(value), `${id}: ${name} contains a character that breaks the aria-label (" < > &)`);
    }
    assert.ok(caption.length <= 260, `${id}: caption is long for a figure caption (${caption.length})`);
    const svg = draw();
    assert.ok(svg.length > 200, `${id}: nothing drawn`);
    assert.ok(!banned.test(svg), `${id}: ${svg.match(banned)?.[0]} in the drawing`);
    assertBalanced(svg, allowed, id);
    const html = figureHTML(id, '그림 0-0');
    assert.match(html, new RegExp(`^<figure class="mf" data-fig="${id}"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="[^"]+">`));
    assert.ok(html.endsWith('</figcaption></figure>'));
  }
});

test('figures: text uses only the allowed tone/size classes and stays inside the picture', () => {
  const size = { 1: 11, 2: 12.5, 3: 15, 4: 19, 5: 26 };
  const glyphWidth = (char, px) => (/[ᄀ-㆏가-힯　-㏿]/.test(char) ? 1.02 : /[\s.,:;·'!|()]/.test(char) ? 0.34 : /[A-Z0-9♯♭]/.test(char) ? 0.66 : 0.58) * px;
  const stray = [];
  for (const [id, w, h, , , draw] of ALL_FIGS) {
    const svg = draw();
    // Depth of transformed groups: texts inside them are positioned relatively, so only the untransformed ones are bounds-checked.
    let transformed = 0;
    const open = [];
    for (const m of svg.matchAll(/<(\/?)(g|text)\b([^>]*)>([^<]*)/g)) {
      const [, closing, name, attrs, content] = m;
      if (name === 'g') {
        if (closing) transformed -= open.pop() ? 1 : 0;
        else { const t = /transform=/.test(attrs); open.push(t); transformed += t ? 1 : 0; }
        continue;
      }
      if (closing) continue;
      const cls = /class="([^"]*)"/.exec(attrs)?.[1] ?? '';
      const [tone, z] = [cls.split(' ')[0], /\bz([1-5])\b/.exec(cls)?.[1]];
      assert.ok(TONES[tone], `${id}: text tone "${tone}" has no entry in TONES`);
      assert.ok(z, `${id}: text without a size class (${cls})`);
      if (transformed) continue;
      const x = Number(/\bx="([^"]+)"/.exec(attrs)[1]);
      const y = Number(/\by="([^"]+)"/.exec(attrs)[1]);
      const anchor = /text-anchor="(\w+)"/.exec(attrs)?.[1] ?? 'start';
      const px = size[z] * (/\bB\b/.test(cls) ? 1.04 : 1);
      const width = [...content].reduce((sum, char) => sum + glyphWidth(char, px), 0);
      const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
      const right = left + width;
      if (left < -6 || right > w + 6 || y < px * 0.7 - 4 || y > h + 2) stray.push(`${id}: "${content}" ${Math.round(left)}–${Math.round(right)} of ${w}, y ${y} of ${h}`);
    }
  }
  assert.deepEqual(stray, [], 'text that probably runs past the edge of its figure');
});

test('figures: every text-colour / background pair in TONES has at least 4.5:1 contrast', () => {
  for (const [tone, [ink, backgrounds]] of Object.entries(TONES)) {
    for (const background of backgrounds) assert.ok(contrast(ink, background) >= 4.5, `${tone}: ${ink} on ${background} is ${contrast(ink, background).toFixed(2)}:1`);
  }
});

test('chapter text: inline markup is balanced and limited, links resolve, no script-capable markup', () => {
  const allowed = new Set(['b', 'kbd', 'code', 'br', 'span', 'svg', 'path', 'rect', 'circle', 'ellipse', 'g']);
  for (const chapter of CHAPTERS) {
    const strings = chapterStrings(chapter);
    assert.ok(strings.every(s => typeof s === 'string' && s.trim()), `${chapter.id}: empty text`);
    for (const s of strings) {
      const links = [...s.matchAll(/\{ch:([\w-]+)\|([^}]+)\}/g)];
      assert.equal((s.match(/\{ch:/g) ?? []).length, links.length, `${chapter.id}: malformed {ch:…} in "${s.slice(0, 40)}"`);
      for (const [, id, label] of links) {
        assert.ok(ids.has(id), `${chapter.id}: link to missing chapter ${id}`);
        assert.ok(label.trim().length > 1);
      }
      assertBalanced(s.replace(/\{ch:[\w-]+\|[^}]+\}/g, 'link'), allowed, chapter.id);
      assert.ok(!/\bon\w+\s*=|javascript:|<script|<iframe|<img|<a\s/i.test(s), `${chapter.id}: script-capable markup in "${s.slice(0, 40)}"`);
      assert.ok(!/id=["']/.test(s), `${chapter.id}: an id="…" in manual text collides with the app's ids (use data-*)`);
      assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|EventSource/.test(s), `${chapter.id}: network call in text`);
      assert.ok(!/(^|[^\d])한글\s*깨|undefined|NaN|\[object|TODO|FIXME|lorem/i.test(s), `${chapter.id}: leftover placeholder in "${s.slice(0, 40)}"`);
    }
  }
});

test('chapter text: uses the standard spelling "매뉴얼"', () => {
  for (const chapter of CHAPTERS) {
    for (const s of chapterStrings(chapter)) assert.ok(!/메뉴얼/.test(s), `${chapter.id}: use "매뉴얼" (standard spelling): "${s.slice(0, 40)}"`);
  }
});

test('go buttons: selectors are simple, quote-safe and aimed at controls the app renders', () => {
  const srcDir = path.join(appDir, 'src');
  const appSource = readdirSync(srcDir).filter(f => f.endsWith('.js')).map(f => readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
  let count = 0;
  for (const chapter of CHAPTERS) {
    for (const [type, label, selector] of chapter.b) {
      if (type !== 'go') continue;
      count += 1;
      assert.ok(label.length > 2 && label.length < 24, `${chapter.id}: go label "${label}"`);
      assert.match(selector, /^(#[\w-]+|\[data-[\w-]+="[\w-]+"\])$/, `${chapter.id}: unsupported selector ${selector}`);
      const value = selector.startsWith('#') ? `id="${selector.slice(1)}"` : /="([\w-]+)"/.exec(selector)[1];
      assert.ok(appSource.includes(value), `${chapter.id}: nothing in the app source matches ${selector} (the e2e test checks the live DOM)`);
    }
  }
  assert.ok(count >= 12, `expected the manual to have its action buttons (found ${count})`);
});

test('tables: every row matches its header and every table has a caption', () => {
  let tables = 0;
  for (const chapter of CHAPTERS) {
    for (const [type, head, rows, caption] of chapter.b) {
      if (type !== 'table') continue;
      tables += 1;
      assert.ok(caption && caption.length > 4, `${chapter.id}: table needs a caption (it is the accessible name of the scroll region)`);
      assert.ok(!/["<>]/.test(caption), `${chapter.id}: caption "${caption}" breaks aria-label`);
      assert.ok(rows.length >= 2, `${chapter.id}: "${caption}" has ${rows.length} rows`);
      for (const row of rows) {
        assert.equal(row.length, head.length, `${chapter.id}: "${caption}" row ${JSON.stringify(row).slice(0, 60)} has ${row.length} cells for ${head.length} columns`);
        assert.ok(row.every(cell => typeof cell === 'string' && cell.length), `${chapter.id}: empty cell in "${caption}"`);
      }
    }
  }
  assert.ok(tables >= 10, `found ${tables} tables`);
});

test('data-driven tables agree with the app data', () => {
  assert.equal(NOTES.length, 31, 'the manual says "31음" — update chapters 1, 3, 6 and appendix B when the note set changes');
  assert.equal(NOTES.filter(n => n.alts.length).length, 10, 'the manual says "열 개 음" have alternate fingerings (chapter 7)');
  assert.equal(NOTES[0].name, 'F♯3');
  assert.equal(NOTES.at(-1).name, 'C6');

  // Appendix B lists every note exactly once.
  const chart = [[54, 59], [60, 71], [72, 84]].flatMap(([lo, hi]) => chartRows(lo, hi));
  assert.equal(chart.length, NOTES.length);
  const names = chart.map(row => /<b>([^<\s/]+)/.exec(row[0])[1]);
  assert.deepEqual(names, NOTES.map(n => n.name));
  for (const row of chart) assert.ok(row[3], `no on-screen route for ${row[0]}`);

  // Chapter 3: the eight default-range degrees, C4–C5.
  const degrees = degreeRows();
  assert.equal(degrees.length, 8);
  assert.deepEqual(degrees.map(r => r[2]), ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']);

  // Chapter 6: the category and octave-context tables show the keys the app really maps.
  const categories = categoryRows();
  assert.equal(categories.length, 3);
  assert.ok(categories[0][2].includes('1 C4') && categories[0][2].includes('8 C5'));
  assert.ok(categories[1][2].includes('1 C5') && categories[1][2].includes('8 C6'));
  assert.ok(categories[2][2].includes('1 C♯4') && categories[2][2].includes('3 —') && categories[2][2].includes('7 —'), 'no ♯ on degrees 3 and 7');
  assert.equal(contextRows().length, 3);

  // Appendix C: valve drops add up, every note has exactly one primary shape, alternates match NOTES.
  assert.deepEqual(DROP, { 1: 2, 2: 1, 3: 3 });
  assert.deepEqual([[], [1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]].map(drop), [0, 2, 1, 3, 3, 5, 4, 6]);
  const lookup = lookupRows();
  assert.equal(lookup.length, 8);
  const primaries = lookup.flatMap(row => (row[2] === '—' ? [] : row[2].split(' · ')));
  assert.deepEqual([...primaries].sort(), NOTES.map(n => n.name).sort());
  const alternates = lookup.flatMap(row => (row[3] === '—' ? [] : row[3].split(' · '))).length;
  assert.equal(alternates, NOTES.reduce((sum, n) => sum + n.alts.length, 0));
});

test('reach(): the on-screen route really selects the note', () => {
  const contexts = { '낮은 계이름': ['mid', false], '높은 계이름': ['high', false], 반음: ['mid', true], 'C3 기반': ['low', false], 'C3 기반 + ♯/♭': ['low', true], 'C5 기반 + ♯/♭': ['high', true] };
  for (const note of NOTES) {
    const [, label, degree] = /^(.+) (\d)번$/.exec(reach(note.midi)) ?? [];
    assert.ok(label, `no route for ${note.name}`);
    const [octave, sharp] = contexts[label];
    assert.equal(midiFor(Number(degree), octave, sharp), note.midi, `${note.name}: "${reach(note.midi)}"`);
  }
  assert.equal(reach(64), '낮은 계이름 3번');
  assert.equal(reach(54), 'C3 기반 + ♯/♭ 4번');
  assert.equal(reach(75), 'C5 기반 + ♯/♭ 2번');
});

test('figure d3-files: the file sizes it quotes match the 3D files in the repository', () => {
  const [, , , , caption, draw] = FIGS.get('d3-files');
  const mib = file => statSync(path.join(appDir, 'assets/hand3d', file)).size / 1024 / 1024;
  const svg = draw();
  const right = mib(HAND3D_MODELS[0]);
  const left = mib(HAND3D_MODELS[1]);
  const pictures = HAND3D_PICTURES.reduce((sum, name) => sum + mib(name), 0);
  assert.ok(Math.abs(right - 0.557) < 0.001, `right hand is ${right.toFixed(3)} MiB`);
  assert.ok(Math.abs(left - 0.480) < 0.001, `left hand is ${left.toFixed(3)} MiB`);
  assert.ok(Math.abs(pictures - 0.883) < 0.001, `the pictures are ${pictures.toFixed(3)} MiB`);
  for (const label of ['0.6 MiB', '0.5 MiB', '0.9 MiB', '피부 그림 5장']) assert.ok(svg.includes(label), label);
  assert.equal(HAND3D_PICTURES.length, 5);
  // hand3d.html, hand3d.js, two models and the pictures; the script is about 0.62 MiB.
  const files = 2 + HAND3D_MODELS.length + HAND3D_PICTURES.length;
  const total = (right + left + pictures + 0.623).toFixed(1);
  assert.ok(caption.includes(`파일 ${files}개`) && caption.includes(`약 ${total} MiB`), 'update caption and chapter 12 together when the 3D payload changes');
  assert.ok(svg.includes(`${files}개 · 합계 약 ${total} MiB`));
});

test('manual sources stay offline-safe and keep ids out of the shared id space', () => {
  const files = readdirSync(manualDir).filter(f => f.endsWith('.js')).map(f => path.join(manualDir, f));
  files.push(path.join(appDir, 'src/manual.css'));
  for (const file of files) {
    const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const [pattern, why] of [[/\bfetch\(/, 'network call'], [/XMLHttpRequest|WebSocket|EventSource/, 'network call'], [/https?:\/\//, 'remote URL'], [/@import/, 'remote stylesheet'], [/\burl\(/, 'url()'], [/\bid="/, 'id attribute']]) {
      assert.ok(!pattern.test(source), `${path.basename(file)}: ${why} (${source.match(pattern)?.[0]})`);
    }
  }
});

test('manual keeps its footprint small: figures are drawn lazily and the source stays compact', () => {
  const total = readdirSync(manualDir).reduce((sum, f) => sum + statSync(path.join(manualDir, f)).size, 0) + statSync(path.join(appDir, 'src/manual.css')).size;
  assert.ok(total < 330 * 1024, `manual sources are ${(total / 1024).toFixed(0)} KiB`);
  // draw() is a function: no figure is built until the manual shows it.
  for (const [id, , , , , draw] of ALL_FIGS) assert.equal(typeof draw, 'function', id);
});
