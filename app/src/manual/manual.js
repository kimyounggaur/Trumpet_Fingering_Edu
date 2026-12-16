import { CHAPTERS } from './chapters.js';
import { FIGS, figureHTML } from './registry.js';

const STORE = 'trumpet-manual-v1';
const KIND = { tip: '알아두기', warn: '주의', try: '해 보기', teach: '수업 팁' };
const inline = s => s.replace(/\{ch:([\w-]+)\|([^}]+)\}/g, '<button type="button" class="mlink" data-m-ch="$1">$2</button>');
const plain = s => s.replace(/<[^>]+>/g, ' ').replace(/\{ch:[\w-]+\|([^}]+)\}/g, '$1');
const label = c => (/\d/.test(c.n) ? `${c.n}장` : `부록 ${c.n}`);
const esc = s => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const block = ([type, a, b, c], ctx) => {
  if (type === 'p') return `<p>${inline(a)}</p>`;
  if (type === 'h') return `<h3>${a}</h3>`;
  if (type === 'ul' || type === 'ol') return `<${type}>${a.map(x => `<li>${inline(x)}</li>`).join('')}</${type}>`;
  if (type === 'fig') return figureHTML(a, `그림 ${ctx.n}-${++ctx.k}`);
  if (type === 'go') return `<p><button type="button" class="mgo" data-m-go='${b}'>${a}</button></p>`;
  if (type === 'table') {
    return `<div class="mtable" role="region" tabindex="0" aria-label="${c}"><table><caption>${c}</caption><thead><tr>${a.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${b
      .map(row => `<tr>${row.map((cell, i) => (i ? `<td>${inline(cell)}</td>` : `<th scope="row">${inline(cell)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  return `<aside class="mnote ${type}"><b>${KIND[type]}</b> ${inline(a)}</aside>`;
};

/** Online manual: a modal dialog with a table of contents, search, figure list and prev/next. */
export function createManual({ openDialog, doc = document }) {
  const $ = selector => doc.querySelector(selector);
  const dlg = $('#manual-dialog');
  const main = $('#manual-main');
  const list = $('#manual-list');
  const body = $('.manual-body');
  const toggle = $('#manual-toc-toggle');
  const query = $('#manual-q');
  if (!dlg || !main || !list || !body || !toggle || !query) return null;
  const prev = $('[data-m-nav="-1"]');
  const next = $('[data-m-nav="1"]');
  const pos = $('.manual-pos');
  let cur = 0;
  let tab = 'ch';
  let figIndex = null;
  let textIndex = null;

  const indexOf = id => Math.max(0, CHAPTERS.findIndex(c => c.id === id));
  const read = () => { try { return localStorage.getItem(STORE); } catch { return null; } };
  const write = id => { try { localStorage.setItem(STORE, id); } catch { /* private mode */ } };

  const figures = () => {
    if (figIndex) return figIndex;
    figIndex = [];
    CHAPTERS.forEach((c, ci) => {
      let k = 0;
      for (const [type, id] of c.b) if (type === 'fig') figIndex.push({ id, ci, label: `그림 ${c.n}-${++k}`, title: FIGS.get(id)[3], cap: FIGS.get(id)[4] });
    });
    return figIndex;
  };
  const words = ([type, ...rest]) => (type === 'fig' ? [] : type === 'go' ? [rest[0]] : rest.flat(2).filter(v => typeof v === 'string'));
  const texts = () => textIndex ?? (textIndex = CHAPTERS.map(c => plain(`${c.t} ${c.s} ${c.b.map(x => words(x).join(' ')).join(' ')}`)));

  const chItem = (c, i) => `<li><button type="button" data-m-ch="${c.id}"${i === cur ? ' aria-current="true"' : ''}><span class="mn">${c.n}</span><span><b>${c.t}</b><small>${c.s}</small></span></button></li>`;
  const figItem = f => `<li><button type="button" data-m-ch="${CHAPTERS[f.ci].id}" data-m-fig="${f.id}"><span class="mn">${CHAPTERS[f.ci].n}</span><span><b>${f.title}</b><small>${f.label}</small></span></button></li>`;

  const renderList = () => {
    const q = query.value.trim().toLowerCase();
    let html;
    if (q) {
      const hitCh = CHAPTERS.map((c, i) => ({ c, i, at: texts()[i].toLowerCase().indexOf(q) })).filter(x => x.at >= 0);
      const hitFig = figures().filter(f => `${f.title} ${f.cap}`.toLowerCase().includes(q));
      html = `<p class="mcount">‘${esc(query.value.trim())}’ 검색: 장 ${hitCh.length}개 · 그림 ${hitFig.length}개</p><ul>${hitCh.map(({ c, i, at }) => `<li><button type="button" data-m-ch="${c.id}"><span class="mn">${c.n}</span><span><b>${c.t}</b><small>…${texts()[i].slice(Math.max(0, at - 18), at + 44).replace(/\s+/g, ' ')}…</small></span></button></li>`).join('')}${hitFig.map(figItem).join('')}</ul>`;
    } else if (tab === 'ch') {
      html = `<ul>${CHAPTERS.map(chItem).join('')}</ul>`;
    } else {
      html = `<ul>${figures().map(figItem).join('')}</ul>`;
    }
    list.innerHTML = html;
    doc.querySelectorAll('[data-m-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mTab === tab)));
  };

  const setToc = on => {
    body.classList.toggle('toc-open', on);
    toggle.setAttribute('aria-expanded', String(on));
  };

  const show = (i, figId, focus = true) => {
    cur = i;
    const c = CHAPTERS[i];
    const ctx = { n: c.n, k: 0 };
    main.innerHTML = `<header class="mch"><span class="mk">${label(c)}</span><h2>${c.t}</h2><p>${c.s}</p></header>${c.b.map(b => block(b, ctx)).join('')}`;
    main.setAttribute('aria-label', `${label(c)} ${c.t}`);
    main.dataset.chapter = c.id;
    main.scrollTop = 0;
    if (figId) main.querySelector(`[data-fig="${figId}"]`)?.scrollIntoView({ block: 'start' });
    pos.textContent = `${i + 1} / ${CHAPTERS.length}`;
    prev.disabled = i === 0;
    next.disabled = i === CHAPTERS.length - 1;
    prev.textContent = i ? `‹ ${CHAPTERS[i - 1].t}` : '‹ 처음';
    next.textContent = i < CHAPTERS.length - 1 ? `${CHAPTERS[i + 1].t} ›` : '마지막 ›';
    renderList();
    setToc(false);
    write(c.id);
    if (focus) main.focus({ preventScroll: true });
  };

  const open = (id, figId) => {
    if (!dlg.open) openDialog('manual-dialog');
    show(id ? indexOf(id) : indexOf(read()), figId);
  };

  /** Run `after` once every other open dialog has finished closing (so app state stays consistent). */
  const afterOthersClose = after => {
    const other = [...doc.querySelectorAll('dialog[open]')].find(d => d !== dlg);
    if (!other) return after();
    other.addEventListener('close', () => setTimeout(after, 0), { once: true });
    other.close();
    return undefined;
  };

  doc.addEventListener('click', event => {
    const t = event.target.closest?.('[data-m-ch],[data-m-go],[data-m-nav],[data-m-close],[data-m-tab],#manual-open,#manual-toc-toggle');
    if (!t) return;
    if (t.id === 'manual-open') {
      afterOthersClose(() => open());
    } else if (t.id === 'manual-toc-toggle') {
      setToc(!body.classList.contains('toc-open'));
    } else if (t.dataset.mCh) {
      const { mCh, mFig } = t.dataset;
      if (dlg.open) open(mCh, mFig); else afterOthersClose(() => open(mCh, mFig));
    } else if (t.dataset.mNav) {
      show(Math.min(CHAPTERS.length - 1, Math.max(0, cur + Number(t.dataset.mNav))));
    } else if (t.dataset.mClose !== undefined) {
      dlg.close();
    } else if (t.dataset.mTab) {
      tab = t.dataset.mTab;
      query.value = '';
      renderList();
    } else if (t.dataset.mGo) {
      const target = $(t.dataset.mGo);
      dlg.addEventListener('close', () => setTimeout(() => target?.click(), 0), { once: true });
      dlg.close();
    }
  });
  query.addEventListener('input', renderList);
  return { open, show };
}
