import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

/**
 * End-to-end checks for the online manual (header button, dialog, navigation, deep links, action buttons,
 * layout on phones and desktops, text contrast, offline behaviour, cost). Opens the committed single file
 * (app/index.html) from disk, exactly as a person without a server would.
 */
const testDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(testDir, '../..');
const fileUrl = pathToFileURL(path.join(appDir, 'index.html')).href;
const distDir = path.resolve(appDir, '..', 'dist');
const artifactDir = path.join(appDir, '.qa-artifacts', 'manual');
await mkdir(artifactDir, { recursive: true });

const STORE = 'trumpet-manual-v1';
const CHAPTER_COUNT = 20;
const FIGURE_COUNT = 83;
const result = {
  browser: null,
  header: {},
  dialog: {},
  navigation: {},
  deepLinks: {},
  actions: {},
  layout: {},
  contrast: {},
  performance: {},
  network: { extraRequests: [] },
  console: { errors: [], warnings: [], pageErrors: [] },
};

// Headless Chrome on software GL logs this note by itself (see hand3d.spec.mjs); nothing else is tolerated.
const DRIVER_NOISE = /GL Driver Message .*GPU stall due to ReadPixels/;

function observePage(page, label, { trackRequests = true } = {}) {
  page.on('console', message => {
    if (DRIVER_NOISE.test(message.text())) return;
    if (message.type() === 'error') result.console.errors.push(`${label}: ${message.text()}`);
    if (message.type() === 'warning') result.console.warnings.push(`${label}: ${message.text()}`);
  });
  page.on('pageerror', error => result.console.pageErrors.push(`${label}: ${error.message}`));
  if (trackRequests) page.on('request', request => {
    const url = request.url();
    if (url !== fileUrl && !url.startsWith('data:') && !url.startsWith('blob:') && url !== 'about:blank') result.network.extraRequests.push(`${label}: ${url}`);
  });
}

async function newPage(browser, label, width, height, options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', colorScheme: 'light', ...options });
  const page = await context.newPage();
  observePage(page, label);
  await page.goto(fileUrl);
  await page.waitForSelector('#manual-open');
  return { context, page };
}

const openManual = async page => {
  await page.click('#manual-open');
  await page.waitForSelector('#manual-dialog[open]');
  await page.waitForSelector('#manual-main h2');
};
const chapterLabel = page => page.locator('#manual-main').getAttribute('aria-label');
const gotoChapter = async (page, id) => {
  await page.evaluate(chapterId => document.querySelector(`#manual-list [data-m-ch="${chapterId}"]`).click(), id);
  await page.waitForFunction(chapterId => document.querySelector('#manual-main')?.dataset.chapter === chapterId, id);
};
const openDialogCount = page => page.evaluate(() => document.querySelectorAll('dialog[open]').length);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
result.browser = { name: browser.browserType().name(), version: browser.version(), platform: process.platform, arch: process.arch };

try {
  /* ---------- 1. Startup: lazy, silent, and the header button is reachable on every screen ---------- */
  {
    const { context, page } = await newPage(browser, 'startup', 390, 844);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), STORE), null, 'the manual must not write storage at startup');
    assert.equal(await page.locator('#manual-main').evaluate(el => el.children.length), 0, 'chapters are built when the manual opens, not at startup');
    const button = page.locator('#manual-open');
    assert.equal(await button.getAttribute('aria-label'), '온라인 매뉴얼 열기');
    assert.equal(await button.getAttribute('aria-haspopup'), 'dialog');
    assert.equal((await button.innerText()).trim(), '매뉴얼');
    result.header.startup = { storageWritten: false, mainChildren: 0 };
    await context.close();
  }

  const headerViewports = [[320, 640], [360, 640], [390, 844], [412, 915], [700, 500], [844, 390], [1100, 420], [1280, 800]];
  result.header.viewports = {};
  for (const [width, height] of headerViewports) {
    const { context, page } = await newPage(browser, `header-${width}x${height}`, width, height);
    const metrics = await page.evaluate(() => {
      const rect = element => {
        const r = element.getBoundingClientRect();
        return { id: element.id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      const button = document.querySelector('#manual-open');
      const box = rect(button);
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        box,
        reachable: button.contains(hit),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        viewport: { width: innerWidth, height: innerHeight },
        siblings: [...document.querySelectorAll('.header-actions button')].map(rect),
      };
    });
    const { box } = metrics;
    assert.ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `${width}×${height}: the manual button is off screen ${JSON.stringify(box)}`);
    assert.ok(box.height >= 44 && box.width >= 44, `${width}×${height}: touch target ${box.width}×${box.height}`);
    assert.equal(metrics.reachable, true, `${width}×${height}: something covers the manual button`);
    assert.ok(metrics.overflow <= 0, `${width}×${height}: page scrolls sideways by ${metrics.overflow}px`);
    for (const [index, a] of metrics.siblings.entries()) {
      assert.ok(a.left >= -0.5 && a.right <= width + 0.5, `${width}×${height}: #${a.id || 'button'} is off screen`);
      for (const b of metrics.siblings.slice(index + 1)) {
        const overlap = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        assert.ok(!overlap, `${width}×${height}: header buttons #${a.id} and #${b.id} overlap`);
      }
    }
    result.header.viewports[`${width}x${height}`] = { width: Math.round(box.width), height: Math.round(box.height), top: Math.round(box.top), overflow: metrics.overflow };
    if ([320, 390, 1280].includes(width)) await page.screenshot({ path: path.join(artifactDir, `header-${width}x${height}.png`) });
    await context.close();
  }

  /* ---------- 2. Dialog: open, focus, Escape, restore, prev/next, focus containment ---------- */
  {
    const { context, page } = await newPage(browser, 'dialog', 390, 844);
    await openManual(page);
    const dialog = page.locator('#manual-dialog');
    assert.equal(await dialog.evaluate(el => el.matches(':modal')), true, 'the manual is a modal dialog');
    assert.equal(await dialog.getAttribute('aria-labelledby'), 'manual-title');
    assert.equal(await page.locator('#manual-title').innerText(), '온라인 매뉴얼');
    assert.equal(await chapterLabel(page), '1장 시작하기');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'manual-main', 'focus moves to the chapter text');
    assert.equal(await page.locator('.manual-pos').innerText(), `1 / ${CHAPTER_COUNT}`);
    assert.equal(await page.locator('[data-m-nav="-1"]').isDisabled(), true);
    assert.equal(await page.locator('[data-m-nav="-1"]').innerText(), '‹ 처음');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), STORE), 'start');

    // The app's shortcuts stay quiet while the manual is open — also when digits are typed into the search box.
    assert.equal(await page.locator('#note-name').innerText(), 'C4');
    await page.keyboard.press('Control+5');
    await page.keyboard.press('5');
    assert.equal(await page.locator('#note-name').innerText(), 'C4', 'Ctrl+5 must not play a note behind the manual');
    await page.click('#manual-toc-toggle');
    await page.focus('#manual-q');
    await page.keyboard.type('5 7');
    assert.equal(await page.locator('#manual-q').inputValue(), '5 7');
    assert.equal(await page.locator('#note-name').innerText(), 'C4', 'digits typed into the search box must not play notes');
    await page.fill('#manual-q', '');
    await page.click('#manual-toc-toggle');

    // Escape closes and hands focus back to the button that opened it.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'manual-open', 'focus returns to the header button');
    await page.keyboard.press('Control+5');
    await page.waitForFunction(() => document.querySelector('#note-name')?.textContent === 'G4');
    result.dialog.shortcutsResumeAfterClose = true;

    // Table-of-contents drawer, chapter pick, remembered chapter.
    await openManual(page);
    assert.equal(await page.locator('#manual-toc-toggle').getAttribute('aria-expanded'), 'false');
    await page.click('#manual-toc-toggle');
    assert.equal(await page.locator('#manual-toc-toggle').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#manual-list li').count(), CHAPTER_COUNT);
    await page.click('#manual-list [data-m-ch="settings"]');
    await page.waitForFunction(() => document.querySelector('#manual-main').getAttribute('aria-label')?.startsWith('14장'));
    assert.equal(await page.locator('#manual-toc-toggle').getAttribute('aria-expanded'), 'false', 'choosing a chapter closes the drawer');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), STORE), 'settings');
    await page.click('[data-m-close]');
    await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
    await openManual(page);
    assert.equal(await chapterLabel(page), '14장 설정과 접근성', 'the manual reopens where it was left');

    // Previous / next and the ends of the book.
    await page.click('[data-m-nav="1"]');
    assert.equal(await chapterLabel(page), '15장 수업과 연습에 쓰기');
    assert.equal(await page.locator('.manual-pos').innerText(), `15 / ${CHAPTER_COUNT}`);
    await page.click('[data-m-nav="-1"]');
    await page.click('[data-m-nav="-1"]');
    assert.equal(await chapterLabel(page), '13장 키보드 단축키');
    await page.click('#manual-toc-toggle');
    await page.click('#manual-list [data-m-ch="about"]');
    assert.equal(await page.locator('[data-m-nav="1"]').isDisabled(), true);
    assert.equal(await page.locator('[data-m-nav="1"]').innerText(), '마지막 ›');
    assert.equal(await chapterLabel(page), '부록 D 한계와 참고');

    // Keyboard focus never reaches the app behind the modal, in either direction. (Like any native modal, the
    // Tab cycle passes through the browser's own controls, which show up here as document.body.)
    const behind = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press(i < 28 ? 'Tab' : 'Shift+Tab');
      const where = await page.evaluate(() => {
        const element = document.activeElement;
        return document.querySelector('#manual-dialog').contains(element) || element === document.body ? '' : (element?.id || element?.tagName);
      });
      if (where) behind.push(`${i}:${where}`);
    }
    assert.deepEqual(behind, [], 'focus reached the app behind the manual dialog');
    Object.assign(result.dialog, { modal: true, focusOnOpen: 'manual-main', returnsFocus: true, remembersChapter: true, focusContained: true, shortcutsQuietWhileOpen: true });
    await context.close();
  }

  /* ---------- 3. Contents drawer on phones, always-visible list on desktops, gallery, search ---------- */
  {
    const { context, page } = await newPage(browser, 'navigation', 390, 844);
    await openManual(page);
    assert.equal(await page.locator('.manual-toc').isVisible(), false, 'drawer starts closed on a phone');

    await page.click('#manual-toc-toggle');
    await page.click('[data-m-tab="fig"]');
    assert.equal(await page.locator('[data-m-tab="fig"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-m-tab="ch"]').getAttribute('aria-pressed'), 'false');
    const gallery = await page.locator('#manual-list li button').evaluateAll(buttons => buttons.map(b => ({ chapter: b.dataset.mCh, fig: b.dataset.mFig })));
    assert.equal(gallery.length, FIGURE_COUNT, 'the gallery lists every figure');
    assert.equal(new Set(gallery.map(g => g.fig)).size, FIGURE_COUNT);
    const pick = gallery[57];
    await page.locator(`#manual-list [data-m-fig="${pick.fig}"]`).click();
    await page.waitForSelector(`#manual-main figure[data-fig="${pick.fig}"]`);
    const visible = await page.evaluate(id => {
      const main = document.querySelector('#manual-main').getBoundingClientRect();
      const fig = document.querySelector(`#manual-main figure[data-fig="${id}"]`).getBoundingClientRect();
      return fig.top < main.bottom - 20 && fig.bottom > main.top + 20;
    }, pick.fig);
    assert.equal(visible, true, `picking ${pick.fig} in the gallery scrolls it into view`);

    await page.click('#manual-toc-toggle');
    await page.click('[data-m-tab="ch"]');
    await page.fill('#manual-q', '슬라이드');
    const found = await page.locator('.mcount').innerText();
    assert.match(found, /^‘슬라이드’ 검색: 장 [1-9]\d*개 · 그림 [1-9]\d*개$/, found);
    assert.ok(await page.locator('#manual-list [data-m-ch="alts"]').count() >= 1, 'chapter 7 explains the slide');
    await page.fill('#manual-q', 'zzzqqq');
    assert.equal(await page.locator('.mcount').innerText(), '‘zzzqqq’ 검색: 장 0개 · 그림 0개');
    await page.fill('#manual-q', '<img src=x onerror="window.__xss=1">&');
    assert.equal(await page.locator('.mcount img').count(), 0, 'the echoed query is text, not markup');
    assert.ok((await page.locator('.mcount').innerText()).includes('<img src=x onerror="window.__xss=1">&'));
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    await page.fill('#manual-q', '');
    assert.equal(await page.locator('#manual-list li').count(), CHAPTER_COUNT, 'an empty query restores the chapter list');
    result.navigation.narrow = { gallery: gallery.length, searchHits: found };
    await context.close();
  }
  {
    const { context, page } = await newPage(browser, 'navigation-wide', 1280, 800);
    await openManual(page);
    assert.equal(await page.locator('.manual-toc').isVisible(), true, 'the contents list is always shown on wide screens');
    assert.equal(await page.locator('#manual-toc-toggle').isVisible(), false);
    assert.equal(await page.locator('#manual-list li').count(), CHAPTER_COUNT);
    const widths = await page.evaluate(() => ({ toc: document.querySelector('.manual-toc').getBoundingClientRect().width, main: document.querySelector('#manual-main').getBoundingClientRect().width }));
    assert.ok(widths.toc >= 280 && widths.main >= 600, JSON.stringify(widths));
    await page.click('#manual-list [data-m-ch="chart"]');
    assert.equal(await chapterLabel(page), '부록 B 전체 운지표');
    await page.screenshot({ path: path.join(artifactDir, 'manual-1280x800-chart.png') });
    result.navigation.wide = widths;
    await context.close();
  }

  /* ---------- 4. Deep links from the help and settings dialogs ---------- */
  {
    const { context, page } = await newPage(browser, 'deeplinks', 390, 844);
    for (const [opener, dialogId, chapterPrefix] of [['#settings-open', 'settings-dialog', '14장'], ['#help-open', 'help-dialog', '13장']]) {
      await page.click(opener);
      await page.waitForSelector(`#${dialogId}[open]`);
      await page.locator(`#${dialogId} .manual-deeplink`).click();
      await page.waitForSelector('#manual-dialog[open]');
      await page.waitForFunction(prefix => document.querySelector('#manual-main').getAttribute('aria-label')?.startsWith(prefix), chapterPrefix);
      assert.equal(await openDialogCount(page), 1, `${dialogId} closes when the manual opens`);
      assert.equal(await page.evaluate(id => document.getElementById(id).open, dialogId), false);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
      assert.equal(await openDialogCount(page), 0);
    }
    result.deepLinks = { settings: '14장', help: '13장', singleDialogOpen: true };
    await context.close();
  }

  /* ---------- 5. Action buttons ("해 보기"): every target exists, and the main ones do their job ---------- */
  {
    const { context, page } = await newPage(browser, 'actions', 390, 844);
    await openManual(page);
    const ids = await page.locator('#manual-list [data-m-ch]').evaluateAll(buttons => buttons.map(b => b.dataset.mCh));
    assert.equal(ids.length, CHAPTER_COUNT);
    const goTargets = [];
    for (const id of ids) {
      await gotoChapter(page, id);
      const found = await page.evaluate(() => [...document.querySelectorAll('#manual-main .mgo')].map(b => ({
        label: b.textContent.trim(),
        selector: b.dataset.mGo,
        matches: document.querySelectorAll(b.dataset.mGo).length,
        height: Math.round(b.getBoundingClientRect().height),
      })));
      goTargets.push(...found.map(f => ({ chapter: id, ...f })));
    }
    assert.ok(goTargets.length >= 12, `found ${goTargets.length} action buttons`);
    for (const target of goTargets) {
      assert.equal(target.matches, 1, `${target.chapter}: "${target.label}" → ${target.selector} matches ${target.matches} elements`);
      assert.ok(target.height >= 44, `${target.chapter}: "${target.label}" is ${target.height}px tall`);
    }
    result.actions.buttons = goTargets;

    const run = async (chapter, label, after) => {
      if (!(await page.locator('#manual-dialog').evaluate(el => el.open))) await openManual(page);
      await gotoChapter(page, chapter);
      await page.locator('#manual-main .mgo', { hasText: label }).click();
      await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
      await after();
      assert.ok(await openDialogCount(page) <= 1);
    };
    await run('start', '숫자 3 눌러 보기', async () => {
      await page.waitForFunction(() => document.querySelector('#note-name')?.textContent === 'E4');
      assert.equal(await page.locator('#trumpet-scene').getAttribute('data-pose'), '110');
    });
    await run('ranges', '높은 계이름으로 바꿔 보기', async () => {
      await page.waitForSelector('[data-category="highNatural"][aria-pressed="true"]');
    });
    await run('scale', '스케일 모드로 바꾸기', async () => {
      await page.waitForSelector('[data-mode="scale"][aria-pressed="true"]');
    });
    await run('learn', '배우기 모드로 바꾸기', async () => {
      await page.waitForSelector('[data-mode="learn"][aria-pressed="true"]');
    });
    await run('quiznum', '숫자 퀴즈 시작하기', async () => {
      await page.waitForSelector('[data-mode="quiz-number"][aria-pressed="true"]');
    });
    await run('quizvalve', '밸브 퀴즈 시작하기', async () => {
      await page.waitForSelector('[data-mode="quiz-valves"][aria-pressed="true"]');
    });
    await run('screen', '도움말 열기', async () => {
      await page.waitForSelector('#help-dialog[open]');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#help-dialog').open);
    });
    await run('screen', '설정 열기', async () => {
      await page.waitForSelector('#settings-dialog[open]');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
    });
    result.actions.verified = ['start', 'ranges', 'scale', 'learn', 'quiznum', 'quizvalve', 'screen×2'];
    await context.close();
  }

  /* ---------- 6. Layout of all chapters on phones, tablets and desktops ---------- */
  const audit = () => {
    const main = document.querySelector('#manual-main');
    const frame = main.getBoundingClientRect();
    const doc = document.documentElement;
    const issues = [];
    if (doc.scrollWidth > doc.clientWidth) issues.push(`page scrolls sideways ${doc.scrollWidth}>${doc.clientWidth}`);
    if (main.scrollWidth > main.clientWidth + 1) issues.push(`chapter scrolls sideways ${main.scrollWidth}>${main.clientWidth}`);
    for (const element of main.querySelectorAll('h2,h3,p,li,aside,button,figure,.mtable,code,kbd')) {
      if (element.closest('.mtable') && !element.classList.contains('mtable')) continue;
      const box = element.getBoundingClientRect();
      if (!box.width) continue;
      if (box.right > frame.right + 1 || box.left < frame.left - 1) issues.push(`${element.tagName.toLowerCase()}.${element.className} sticks out ${Math.round(box.left - frame.left)}…${Math.round(box.right - frame.right)}`);
    }
    const figures = [...main.querySelectorAll('figure.mf')].map(figure => {
      const svg = figure.querySelector('svg');
      const box = svg.getBoundingClientRect();
      const scale = box.width / svg.viewBox.baseVal.width;
      let minText = Infinity;
      for (const text of svg.querySelectorAll('text')) {
        if (!text.textContent.trim()) continue;
        minText = Math.min(minText, parseFloat(getComputedStyle(text).fontSize) * scale);
      }
      // Anything drawn outside the viewBox is cut off by the svg's own clipping (a pill or card losing its right edge, say).
      const frame = svg.viewBox.baseVal;
      const drawn = svg.getBBox();
      const clipped = Object.entries({ left: -drawn.x, top: -drawn.y, right: drawn.x + drawn.width - frame.width, bottom: drawn.y + drawn.height - frame.height })
        .filter(([, overshoot]) => overshoot > 0.5)
        .map(([side, overshoot]) => `${side} ${overshoot.toFixed(1)}`);
      return { id: figure.dataset.fig, width: box.width, height: box.height, minText, clipped, named: (svg.getAttribute('aria-label') ?? '').length >= 10 && svg.getAttribute('role') === 'img' };
    });
    const tables = [...main.querySelectorAll('.mtable')].map(table => ({
      name: table.getAttribute('aria-label'),
      keyboard: table.getAttribute('tabindex') === '0' && table.getAttribute('role') === 'region',
      caption: Boolean(table.querySelector('caption')?.textContent.trim()),
      headers: [...table.querySelectorAll('thead th')].every(th => th.getAttribute('scope') === 'col') && [...table.querySelectorAll('tbody th')].every(th => th.getAttribute('scope') === 'row'),
      scrolls: table.scrollWidth > table.clientWidth + 1,
    }));
    let minHtmlText = Infinity;
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim() || node.parentElement.closest('svg')) continue;
      minHtmlText = Math.min(minHtmlText, parseFloat(getComputedStyle(node.parentElement).fontSize));
    }
    const links = [...main.querySelectorAll('[data-m-ch]')].map(b => b.dataset.mCh);
    const known = new Set([...document.querySelectorAll('#manual-list [data-m-ch]')].map(b => b.dataset.mCh));
    return {
      issues,
      figures,
      tables,
      minHtmlText,
      headings: { h2: main.querySelectorAll('h2').length, h3: main.querySelectorAll('h3').length },
      brokenLinks: links.filter(id => !known.has(id)),
      height: main.scrollHeight,
    };
  };

  const layoutViewports = [[320, 640], [390, 844], [768, 1024], [1280, 800]];
  result.layout.viewports = {};
  for (const [width, height] of layoutViewports) {
    const { context, page } = await newPage(browser, `layout-${width}`, width, height);
    await openManual(page);
    const ids = await page.locator('#manual-list [data-m-ch]').evaluateAll(buttons => buttons.map(b => b.dataset.mCh));
    let figures = 0;
    let scrollingTables = 0;
    let tables = 0;
    let minFigureText = Infinity;
    let minHtmlText = Infinity;
    let tallest = 0;
    for (const id of ids) {
      await gotoChapter(page, id);
      const report = await page.evaluate(audit);
      assert.deepEqual(report.issues, [], `${width}px, chapter ${id}`);
      assert.deepEqual(report.brokenLinks, [], `${width}px, chapter ${id}: links to missing chapters`);
      assert.deepEqual(report.headings, { h2: 1, h3: report.headings.h3 }, `${id}: one chapter title`);
      for (const figure of report.figures) {
        assert.ok(figure.named, `${id}/${figure.id}: figure needs role=img and a long enough name`);
        assert.deepEqual(figure.clipped, [], `${width}px ${id}/${figure.id}: drawn shapes or text leave the figure frame and get cut off`);
        assert.ok(figure.width >= Math.min(260, width - 60) && figure.height > 60, `${width}px ${id}/${figure.id}: drawn at ${Math.round(figure.width)}×${Math.round(figure.height)}`);
        minFigureText = Math.min(minFigureText, figure.minText);
      }
      for (const table of report.tables) {
        assert.ok(table.keyboard && table.caption && table.headers, `${id}: table "${table.name}" needs role=region, tabindex, caption and scoped headers`);
        if (table.scrolls) scrollingTables += 1;
      }
      figures += report.figures.length;
      tables += report.tables.length;
      minHtmlText = Math.min(minHtmlText, report.minHtmlText);
      tallest = Math.max(tallest, report.height);
    }
    assert.equal(figures, FIGURE_COUNT, `${width}px: every figure renders exactly once`);
    assert.ok(minHtmlText >= 11, `${width}px: smallest body text is ${minHtmlText}px`);
    assert.ok(minFigureText >= (width <= 360 ? 6.5 : 7.5), `${width}px: smallest drawn figure text is ${minFigureText.toFixed(1)}px`);
    result.layout.viewports[`${width}x${height}`] = { chapters: ids.length, figures, tables, scrollingTables, smallestFigureTextPx: Number(minFigureText.toFixed(1)), smallestBodyTextPx: Number(minHtmlText.toFixed(1)), tallestChapterPx: tallest };
    if (width === 320 || width === 1280) {
      await gotoChapter(page, 'notes');
      await page.screenshot({ path: path.join(artifactDir, `manual-${width}x${height}-notes.png`) });
    }
    await context.close();
  }

  /* ---------- 7. Contrast: figures (rendered) and text (rendered) ---------- */
  {
    const { context, page } = await newPage(browser, 'contrast', 1280, 800);
    await openManual(page);
    const ids = await page.locator('#manual-list [data-m-ch]').evaluateAll(buttons => buttons.map(b => b.dataset.mCh));
    const figureFailures = [];
    let figureTexts = 0;
    let covered = 0;
    for (const id of ids) {
      await gotoChapter(page, id);
      const report = await page.evaluate(async () => {
        const parse = value => {
          const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number);
          return { r, g, b, a };
        };
        const lum = ({ r, g, b }) => [r, g, b].map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
        const over = (top, bottom) => {
          const a = top.a + bottom.a * (1 - top.a);
          return { r: (top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / a, g: (top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / a, b: (top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / a, a };
        };
        const alphaOf = element => {
          let alpha = parseFloat(getComputedStyle(element).fillOpacity);
          for (let node = element; node && node.tagName !== 'svg'; node = node.parentElement) alpha *= parseFloat(getComputedStyle(node).opacity);
          return alpha;
        };
        const shapes = new Set(['rect', 'circle', 'ellipse', 'path', 'polygon']);
        const failures = [];
        let count = 0;
        let covered = 0;
        for (const figure of document.querySelectorAll('#manual-main figure.mf')) {
          figure.scrollIntoView({ block: 'center' });
          await new Promise(resolve => requestAnimationFrame(resolve));
          const paper = parse(getComputedStyle(figure).backgroundColor);
          const svg = figure.querySelector('svg');
          for (const text of svg.querySelectorAll('text')) {
            if (!text.textContent.trim()) continue;
            const box = text.getBoundingClientRect();
            if (box.width < 2 || box.bottom < 0 || box.top > innerHeight) continue;
            count += 1;
            const fill = parse(getComputedStyle(text).fill);
            let worst = Infinity;
            let background = null;
            for (const at of [0.12, 0.5, 0.88]) {
              const stack = document.elementsFromPoint(box.left + box.width * at, box.top + box.height * 0.55).filter(element => svg.contains(element) && element !== svg);
              const index = stack.indexOf(text);
              const above = (index < 0 ? [] : stack.slice(0, index)).filter(element => shapes.has(element.tagName) && getComputedStyle(element).fill !== 'none' && alphaOf(element) > 0.5);
              if (above.length) covered += 1;
              const below = (index < 0 ? stack : stack.slice(index + 1)).filter(element => shapes.has(element.tagName) && getComputedStyle(element).fill !== 'none' && alphaOf(element) > 0.02);
              let backdrop = { ...paper, a: 1 };
              for (const element of below.reverse()) backdrop = over({ ...parse(getComputedStyle(element).fill), a: alphaOf(element) }, backdrop);
              const value = ratio(over({ ...fill, a: Math.min(1, fill.a * alphaOf(text)) }, backdrop), backdrop);
              if (value < worst) { worst = value; background = `rgb(${Math.round(backdrop.r)},${Math.round(backdrop.g)},${Math.round(backdrop.b)})`; }
            }
            if (worst < 4.5) failures.push({ figure: figure.dataset.fig, text: text.textContent.trim().slice(0, 30), ratio: Number(worst.toFixed(2)), fill: getComputedStyle(text).fill, background });
          }
        }
        return { failures, count, covered };
      });
      figureFailures.push(...report.failures.map(f => ({ chapter: id, ...f })));
      figureTexts += report.count;
      covered += report.covered;
    }
    assert.deepEqual(figureFailures, [], 'text inside figures with less than 4.5:1 contrast');
    assert.equal(covered, 0, 'figure text hidden behind a later shape');
    assert.ok(figureTexts > 800, `audited ${figureTexts} figure texts`);

    // Body text, controls, notes, tables, footer, contents list: every rendered text node against its real background.
    const textFailures = [];
    let textNodes = 0;
    const textAudit = () => {
      const parse = value => { const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number); return { r, g, b, a }; };
      const lum = ({ r, g, b }) => [r, g, b].map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
      const over = (top, bottom) => { const a = top.a + bottom.a * (1 - top.a); return { r: (top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / a, g: (top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / a, b: (top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / a, a }; };
      const backdropOf = element => {
        const layers = [];
        for (let node = element; node; node = node.parentElement) {
          const color = parse(getComputedStyle(node).backgroundColor);
          if (color.a > 0) { layers.push(color); if (color.a >= 1) break; }
        }
        let base = { r: 255, g: 255, b: 255, a: 1 };
        for (const layer of layers.reverse()) base = over(layer, base);
        return base;
      };
      const failures = [];
      let count = 0;
      const walker = document.createTreeWalker(document.querySelector('#manual-dialog'), NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node.parentElement;
        if (!node.textContent.trim() || element.closest('svg') || element.closest(':disabled') || !element.getClientRects().length) continue;
        const style = getComputedStyle(element);
        if (style.visibility === 'hidden') continue;
        count += 1;
        const background = backdropOf(element);
        const color = over({ ...parse(style.color), a: parse(style.color).a * parseFloat(style.opacity) }, background);
        const size = parseFloat(style.fontSize);
        const need = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
        const value = ratio(color, background);
        if (value < need) failures.push({ text: node.textContent.trim().slice(0, 28), ratio: Number(value.toFixed(2)), need, color: style.color });
      }
      return { failures, count };
    };
    for (const id of ids) {
      await gotoChapter(page, id);
      const report = await page.evaluate(textAudit);
      textFailures.push(...report.failures.map(f => ({ chapter: id, ...f })));
      textNodes += report.count;
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#manual-toc-toggle');
    for (const tab of ['ch', 'fig']) {
      await page.click(`[data-m-tab="${tab}"]`);
      const report = await page.evaluate(textAudit);
      textFailures.push(...report.failures.map(f => ({ chapter: `list:${tab}`, ...f })));
      textNodes += report.count;
    }
    assert.deepEqual(textFailures, [], 'text with less than 4.5:1 contrast');
    result.contrast = { figureTextsAudited: figureTexts, htmlTextNodesAudited: textNodes, minimum: '4.5:1' };

    // The scrollable table regions show a visible focus ring when reached with the keyboard.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoChapter(page, 'chart');
    let ring = null;
    for (let i = 0; i < 12 && !ring; i += 1) {
      await page.keyboard.press('Tab');
      ring = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element?.classList.contains('mtable')) return null;
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
      });
    }
    assert.ok(ring && ring.style !== 'none' && ring.width >= 2, `table focus ring ${JSON.stringify(ring)}`);
    result.contrast.tableFocusRing = ring;
    await context.close();
  }

  /* ---------- 8. Cost: opening and paging stay cheap, nothing is fetched, nothing breaks the app underneath ---------- */
  {
    const { context, page } = await newPage(browser, 'performance', 390, 844);
    await page.evaluate(() => {
      window.__long = [];
      new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__long.push(entry.duration); }).observe({ entryTypes: ['longtask'] });
    });
    // (page.evaluate is not subject to the page's CSP, but new Function() inside it would be, so pass a selector.)
    const timedClick = selector => page.evaluate(async target => {
      const started = performance.now();
      document.querySelector(target).click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return performance.now() - started;
    }, selector);
    const openMs = await timedClick('#manual-open');
    await page.waitForSelector('#manual-dialog[open]');
    const ids = await page.locator('#manual-list [data-m-ch]').evaluateAll(buttons => buttons.map(b => b.dataset.mCh));
    const switches = [];
    for (const id of ids) switches.push(await timedClick(`#manual-list [data-m-ch="${id}"]`));
    const longTasks = await page.evaluate(() => window.__long);
    assert.ok(openMs < 400, `opening took ${openMs.toFixed(0)} ms`);
    assert.ok(Math.max(...switches) < 400, `slowest chapter took ${Math.max(...switches).toFixed(0)} ms`);
    assert.ok(Math.max(0, ...longTasks) < 250, `long task of ${Math.max(0, ...longTasks).toFixed(0)} ms`);
    result.performance = {
      openMs: Math.round(openMs),
      chapterSwitchMsMedian: Math.round([...switches].sort((a, b) => a - b)[Math.floor(switches.length / 2)]),
      chapterSwitchMsMax: Math.round(Math.max(...switches)),
      longTasks: longTasks.length,
      longestTaskMs: Math.round(Math.max(0, ...longTasks)),
    };

    // After the whole tour the app underneath still answers, and the manual left only its own key in storage.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
    await page.click('[data-degree="6"]');
    await page.waitForFunction(() => document.querySelector('#note-name')?.textContent === 'A4');
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert.ok(keys.includes(STORE));
    result.performance.storageKeys = keys;
    await context.close();
  }

  /* ---------- 9. Deployed build: the same manual next to the 3D view, served the way vercel.json serves it ---------- */
  if (await stat(path.join(distDir, '3d', 'hand3d.html')).then(() => true, () => false)) {
    const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png' };
    const headers = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
    const server = createServer(async (request, response) => {
      try {
        const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
        if (pathname.endsWith('.html')) { // cleanUrls
          response.writeHead(308, { ...headers, location: pathname.endsWith('/index.html') ? pathname.slice(0, -'index.html'.length) : pathname.slice(0, -'.html'.length) }).end();
          return;
        }
        for (const candidate of pathname.endsWith('/') ? [`${pathname}index.html`] : [pathname, `${pathname}.html`]) {
          const file = path.join(distDir, candidate);
          if (!file.startsWith(distDir)) throw new Error('outside dist');
          if ((await stat(file).catch(() => null))?.isFile()) {
            const body = await readFile(file);
            response.writeHead(200, { ...headers, 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'content-length': body.length }).end(body);
            return;
          }
        }
        const body = await readFile(path.join(distDir, 'index.html')); // catch-all rewrite
        response.writeHead(200, { ...headers, 'content-type': MIME['.html'] }).end(body);
      } catch {
        response.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const glBrowser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
      const context = await glBrowser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', colorScheme: 'light' });
      const page = await context.newPage();
      observePage(page, 'deployed', { trackRequests: false });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForSelector('[data-view="3d"][aria-pressed="true"]', { timeout: 30_000 });
      await page.waitForSelector('iframe', { timeout: 30_000 });
      assert.equal(await page.locator('#manual-open').isVisible(), true);

      await openManual(page);
      assert.equal(await page.evaluate(() => document.querySelector('#manual-dialog').matches(':modal')), true);
      await gotoChapter(page, 'view3d');
      assert.equal(await chapterLabel(page), '12장 3D 손');
      const report = await page.evaluate(audit);
      assert.deepEqual(report.issues, [], 'chapter 12 layout next to the live 3D view');

      await page.locator('#manual-main .mgo', { hasText: '2D 장면으로 바꾸기' }).click();
      await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
      await page.waitForSelector('[data-view="2d"][aria-pressed="true"]');
      await openManual(page);
      assert.equal(await chapterLabel(page), '12장 3D 손', 'the manual reopens on chapter 12');
      await page.locator('#manual-main .mgo', { hasText: '3D 손으로 바꾸기' }).click();
      await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
      await page.waitForSelector('[data-view="3d"][aria-pressed="true"]');
      await page.waitForSelector('iframe');

      // With the 3D view live, the manual still opens, takes the keyboard, and closes with Escape.
      await openManual(page);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'manual-main');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#manual-dialog').open);
      await page.screenshot({ path: path.join(artifactDir, 'deployed-390x844.png') });
      result.deployed = { defaultView: '3d', goButtonsSwitchView: true, escapeCloses: true };
      await context.close();
    } finally {
      await glBrowser.close();
      await new Promise(resolve => server.close(resolve));
    }
  } else {
    result.deployed = { skipped: 'dist/ is not built (run npm run build first)' };
  }

  assert.deepEqual(result.network.extraRequests, [], 'the manual must not request anything besides the page itself');
  assert.deepEqual(result.console.errors, []);
  assert.deepEqual(result.console.warnings, []);
  assert.deepEqual(result.console.pageErrors, []);
} finally {
  await browser.close();
}

const reportPath = path.join(artifactDir, 'manual-e2e-results.json');
await writeFile(reportPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  report: path.relative(appDir, reportPath),
  header: result.header.viewports,
  navigation: result.navigation,
  layout: result.layout.viewports,
  contrast: result.contrast,
  performance: result.performance,
  deployed: result.deployed,
  extraRequests: result.network.extraRequests.length,
  consoleErrors: result.console.errors.length,
  consoleWarnings: result.console.warnings.length,
}, null, 2));
