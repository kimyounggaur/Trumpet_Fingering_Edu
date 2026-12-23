import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { HAND3D_MODELS, HAND3D_PICTURES } from '../../scripts/build-hand3d.mjs';

/**
 * End-to-end check of the optional 3D hand view in real Chrome.
 *
 * It serves dist/ over HTTP (the 3D view needs http(s); file:// is covered as a
 * failure path) and drives the real app. WebGL comes from SwiftShader when the
 * machine has no GPU. Without any WebGL the suite is skipped loudly, unless
 * REQUIRE_WEBGL=1 turns that into a failure.
 *
 * Run `npm run build` first (npm run qa does).
 */

const testDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(testDir, '../..');
const distDir = path.resolve(appDir, '..', 'dist');
const artifactDir = path.join(appDir, '.qa-artifacts', 'hand3d');
const poseDir = path.join(artifactDir, 'poses');
const sceneDir = path.join(artifactDir, 'scenarios');
const fileUrl = pathToFileURL(path.join(appDir, 'index.html')).href;

const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const FRAME_FILES = ['hand3d.html', 'hand3d.js', ...HAND3D_MODELS, ...HAND3D_PICTURES].map(name => `/3d/${name}`).sort();
const VIEW_KEY = 'trumpet-fingering-view-v1';
// What a learner who picked the 2D view on an earlier visit has saved.
const SAVED_2D = JSON.stringify({ version: 1, mode: '2d', camera: 'player' });
const VALVE_TRAVEL_MM = 15;

// Degrees of the "낮은 계이름" row and the pose each one must produce.
const DEGREE_POSES = { 1: '000', 2: '101', 3: '110', 4: '100', 5: '000', 6: '110', 7: '010', 8: '000' };

// Headless Chrome on software GL (SwiftShader) logs this performance note on its
// own: it comes from the browser's compositor readback, not from page code. The
// silent run below counts the page's own readPixels calls and requires zero, so
// the allowance cannot hide a real problem. Nothing else is ever tolerated.
const DRIVER_NOISE = /GL Driver Message .*GPU stall due to ReadPixels/;

const result = {
  browser: null,
  webgl: null,
  silentRun: {},
  firstVisit: {},
  optIn: {},
  poses: {},
  contact: {},
  slide: {},
  camera: {},
  keyboard: {},
  quiz: {},
  switching: {},
  visibility: {},
  reducedMotion: {},
  spoofing: {},
  failures: {},
  mobile: {},
  performance: {},
  console: { errors: [], warnings: [], pageErrors: [] },
};

await Promise.all([poseDir, sceneDir].map(dir => mkdir(dir, { recursive: true })));

try {
  await stat(path.join(distDir, '3d', 'hand3d.html'));
} catch {
  throw new Error('dist/3d가 없습니다. 먼저 npm run build를 실행하세요.');
}

class SkipSuite extends Error {}

// ------------------------------------------------------------------ server

/**
 * Serves dist/ the way Vercel does with this repository's vercel.json: the
 * response headers, `cleanUrls` (an .html address is redirected to the address
 * without the extension, which is then served from the .html file) and the
 * catch-all rewrite to /index.html for anything that is not a file. The 3D
 * view has to work behind exactly these rules, so every scenario runs on them.
 *
 * `hits` lists what was served as a real file (by its file path); a request
 * answered by the catch-all shows up as "<path> (rewritten)", and `redirects`
 * lists the 308 hops. Adding a file path to `hidden` makes the server behave as
 * if that file had not been deployed.
 */
async function startServer() {
  const config = JSON.parse(await readFile(path.join(appDir, '..', 'vercel.json'), 'utf8'));
  const headerRules = (config.headers ?? []).map(rule => ({ pattern: new RegExp(`^${rule.source}$`), headers: rule.headers }));
  const rewriteRules = (config.rewrites ?? []).map(rule => ({ pattern: new RegExp(`^${rule.source}$`), destination: rule.destination }));
  const hits = [];
  const redirects = [];
  const hidden = new Set();

  const send = async (response, pathname, status, file, headers) => {
    const body = await readFile(file);
    response.writeHead(status, {
      ...headers,
      'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'content-length': body.length,
    });
    response.end(body);
  };

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://local');
      const pathname = decodeURIComponent(url.pathname);
      const headers = {};
      for (const rule of headerRules) {
        if (rule.pattern.test(pathname.slice(1)) || rule.pattern.test(pathname)) {
          for (const { key, value } of rule.headers) headers[key.toLowerCase()] = value;
        }
      }
      const inDist = relative => {
        const file = path.join(distDir, relative);
        if (!file.startsWith(distDir)) throw new Error('outside dist');
        return file;
      };
      const isFile = async file => (await stat(file).catch(() => null))?.isFile() === true;

      if (config.cleanUrls && pathname.endsWith('.html')) {
        const clean = pathname.endsWith('/index.html') ? pathname.slice(0, -'index.html'.length) : pathname.slice(0, -'.html'.length);
        redirects.push(`${pathname} -> ${clean}`);
        response.writeHead(308, { ...headers, location: clean + url.search }).end();
        return;
      }
      const candidates = pathname.endsWith('/') ? [`${pathname}index.html`] : [pathname, `${pathname}.html`];
      for (const candidate of candidates) {
        const file = inDist(candidate);
        if (!hidden.has(candidate) && await isFile(file)) {
          hits.push(candidate);
          await send(response, candidate, 200, file, headers);
          return;
        }
      }
      if (rewriteRules.some(rule => rule.pattern.test(pathname.slice(1)) || rule.pattern.test(pathname))) {
        hits.push(`${pathname} (rewritten)`);
        await send(response, pathname, 200, inDist(rewriteRules[0].destination), headers);
        return;
      }
      response.writeHead(404, { ...headers, 'content-type': 'text/plain' }).end('not found');
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({ server, hits, redirects, hidden, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

// ----------------------------------------------------------------- helpers

function observe(page, label, { expected = [] } = {}) {
  const matches = (text, patterns) => patterns.some(pattern => pattern.test(text));
  page.on('console', message => {
    const text = message.text();
    if (matches(text, expected) || DRIVER_NOISE.test(text)) return;
    if (message.type() === 'error') result.console.errors.push(`${label}: ${text}`);
    if (message.type() === 'warning') result.console.warnings.push(`${label}: ${text}`);
  });
  page.on('pageerror', error => result.console.pageErrors.push(`${label}: ${error.message}`));
}

const wait3D = (page, timeout = 90_000) => page.waitForFunction(
  () => document.querySelector('#scene-wrapper')?.classList.contains('is-3d'),
  null,
  { timeout },
);

// Behind cleanUrls the frame ends up at /3d/hand3d (the .html address is redirected).
const frameOf = page => page.frames().find(frame => /\/3d\/hand3d(\.html)?$/.test(new URL(frame.url()).pathname));

const progress2D = page => page.evaluate(() => [1, 2, 3].map(number => Number(
  document.querySelector(`#scene-valve-${number}`)?.dataset.progress,
)));

const depthsMm = frame => frame.evaluate(() => {
  const rig = window.__hand3d.rig;
  return [1, 2, 3].map(valve => (rig.anchors.valveTops[valve].y - rig.padOf(valve).y) * 1000);
});

/** Waits until the 2D scene reached `pose` and the 3D hand shows the same depths. */
async function waitSynced(page, pose, timeout = 6_000) {
  const target = [...pose].map(Number);
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    const [two, three] = await Promise.all([progress2D(page), depthsMm(frameOf(page))]);
    last = { two, three };
    const settled = two.every((value, index) => Math.abs(value - target[index]) < 0.001);
    const matched = three.every((depth, index) => Math.abs(depth - target[index] * VALVE_TRAVEL_MM) < 0.05);
    if (settled && matched) return last;
    await page.waitForTimeout(40);
  }
  throw new Error(`3D 손이 자세 ${pose}에 맞춰지지 않았습니다: ${JSON.stringify(last)}`);
}

/** Clicks a camera chip and waits until the camera moved and the transition ended. */
async function goToPreset(page, frame, name, from) {
  await page.locator(`#camera-chips [data-camera="${name}"]`).click();
  await frame.waitForFunction(previous => {
    const { position } = window.__hand3d.view.camera;
    return Math.hypot(position.x - previous[0], position.y - previous[1], position.z - previous[2]) > 0.02;
  }, from, { polling: 20, timeout: 20_000 });
  await frame.waitForFunction(() => !window.__hand3d.view.isTweening(), null, { polling: 20, timeout: 20_000 });
  return frame.evaluate(() => window.__hand3d.view.camera.position.toArray());
}

/** Waits until the 3D view is on screen and the frame has published its QA hook. */
async function settle3D(page) {
  await wait3D(page);
  const frame = frameOf(page);
  assert.ok(frame, 'the 3D frame document is attached');
  // The frame publishes its QA hook before it reports ready.
  await frame.waitForFunction(() => Boolean(window.__hand3d), null, { timeout: 30_000 });
  return frame;
}

/** Picks 3D with the toggle (a no-op when 3D already opened by itself), then waits for it. */
async function openThreeD(page) {
  await page.locator('#view-toggle [data-view="3d"]').click();
  return settle3D(page);
}

const pressedAttributes = (page, selector) => page.evaluate(
  query => Object.fromEntries([...document.querySelectorAll(query)].map(button => [
    button.dataset.view ?? button.dataset.camera,
    button.getAttribute('aria-pressed'),
  ])),
  selector,
);

const sceneState = page => page.evaluate(() => ({
  iframes: document.querySelectorAll('iframe').length,
  is3d: document.querySelector('#scene-wrapper').classList.contains('is-3d'),
  svgVisibility: getComputedStyle(document.querySelector('#trumpet-scene')).visibility,
  chipsHidden: document.querySelector('#camera-chips').hidden,
  status: document.querySelector('#hand3d-status').hidden ? null : document.querySelector('#hand3d-status').textContent,
  statusIsError: document.querySelector('#hand3d-status').classList.contains('is-error'),
  views: Object.fromEntries([...document.querySelectorAll('#view-toggle button')].map(button => [button.dataset.view, button.getAttribute('aria-pressed')])),
  stored: localStorage.getItem('trumpet-fingering-view-v1'),
}));

const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));

/** Saves the 2D view before the page loads, like a learner who picked 2D on an earlier visit. */
async function rememberTwoD(context) {
  await context.addInitScript(([key, value]) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }, [VIEW_KEY, SAVED_2D]);
}

/**
 * Forces one 3D failure and checks that 2D takes over without losing the saved choice.
 * On a first visit 3D opens by itself, so most failures show up at startup; `clickThreeD`
 * is for the cases that only show once the learner asks (no WebGL).
 */
async function failureScenario(browser, origin, label, { route, expected, waitMs = 30_000, viewport, savedTwoD = false, clickThreeD = false }) {
  const context = await browser.newContext({ viewport: viewport ?? { width: 1000, height: 800 } });
  if (savedTwoD) await rememberTwoD(context);
  const page = await context.newPage();
  observe(page, label, { expected });
  if (route) await route(page);
  await page.goto(`${origin}/`);
  await page.locator('#trumpet-scene').waitFor();
  if (clickThreeD) {
    // When 3D is not offered at startup, nothing is announced; the message comes when asked.
    const quiet = await sceneState(page);
    assert.equal(quiet.status, null, `${label}: nothing is announced at startup`);
    assert.equal(quiet.iframes, 0, `${label}: no 3D frame is created at startup`);
    await page.locator('#view-toggle [data-view="3d"]').click();
  }
  await page.waitForFunction(() => document.querySelector('#hand3d-status')?.classList.contains('is-error'), null, { timeout: waitMs });
  const state = await sceneState(page);
  assert.equal(state.iframes, 0, `${label}: the failed frame is removed`);
  assert.equal(state.is3d, false, `${label}: 2D stays on screen`);
  assert.equal(state.svgVisibility, 'visible', `${label}: the SVG scene is visible`);
  assert.equal(state.chipsHidden, true, `${label}: camera chips are hidden`);
  assert.deepEqual(state.views, { '2d': 'true', '3d': 'false' }, `${label}: toggle returns to 2D`);
  assert.equal(state.stored, savedTwoD ? SAVED_2D : null, `${label}: a failing 3D view does not change the saved choice`);
  // The 2D scene still works after the failure.
  await page.locator('[data-degree="3"]').click();
  await page.waitForFunction(() => document.querySelector('#trumpet-scene')?.dataset.pose === '110');
  await context.close();
  return state.status;
}

// ------------------------------------------------------------------- main

const { server, hits, redirects, hidden, origin } = await startServer();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: CHROME_ARGS });
result.browser = browser.version();

try {
  // WebGL probe: skip (loudly) where the machine cannot draw 3D at all.
  {
    // Saved 2D keeps the probe from downloading the 3D view it does not need.
    const probeContext = await browser.newContext();
    await rememberTwoD(probeContext);
    const probe = await probeContext.newPage();
    await probe.goto(`${origin}/`);
    result.webgl = await probe.evaluate(() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      return gl ? { version: 'webgl2', renderer: gl.getParameter(gl.RENDERER) } : null;
    });
    await probeContext.close();
    if (!result.webgl) {
      const message = 'WebGL2를 쓸 수 없어 3D e2e를 건너뜁니다.';
      if (process.env.REQUIRE_WEBGL === '1') throw new Error(`${message} (REQUIRE_WEBGL=1)`);
      throw new SkipSuite(message);
    }
  }

  // ---- 1. A learner who saved 2D: nothing 3D is downloaded or run, and the saved choice stays as it was.
  {
    hits.length = 0;
    redirects.length = 0;
    const context = await browser.newContext({ viewport: { width: 1100, height: 1200 } });
    await rememberTwoD(context);
    const page = await context.newPage();
    observe(page, 'silent-run');
    await page.addInitScript(() => {
      window.__longTasks = [];
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__longTasks.push(Math.round(entry.duration));
      }).observe({ entryTypes: ['longtask'] });
      // Init scripts run in every frame, including the 3D one.
      window.__readPixelCalls = 0;
      for (const prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        const original = prototype.readPixels;
        prototype.readPixels = function readPixels(...args) {
          window.__readPixelCalls += 1;
          return original.apply(this, args);
        };
      }
    });
    await page.goto(`${origin}/`);
    await page.locator('#trumpet-scene').waitFor();
    await page.waitForTimeout(1_200);
    const initial = await sceneState(page);
    result.silentRun.initial = initial;
    result.silentRun.requestsBeforeOptIn = [...hits, ...redirects].filter(hit => hit.includes('/3d/'));
    assert.deepEqual(result.silentRun.requestsBeforeOptIn, [], 'no 3D file is requested while 2D is saved');
    assert.equal(initial.iframes, 0);
    assert.equal(initial.is3d, false);
    assert.equal(initial.svgVisibility, 'visible');
    assert.equal(initial.chipsHidden, true);
    assert.deepEqual(initial.views, { '2d': 'true', '3d': 'false' });
    assert.equal(initial.stored, SAVED_2D, 'merely visiting leaves the saved 2D choice as it was');
    result.silentRun.longTasksBeforeOptInMs = await page.evaluate(() => window.__longTasks);
    assert.ok(Math.max(0, ...result.silentRun.longTasksBeforeOptInMs) < 150, 'loading the app without 3D never runs 3D code on the main thread');

    // ---- 2. Picking 3D from the saved 2D view: files, sizes, accessibility, no stray network.
    const requested = [];
    page.on('request', request => requested.push(request.url()));
    hits.length = 0;
    redirects.length = 0;
    const started = Date.now();
    const frame = await openThreeD(page);
    result.optIn.loadMs = Date.now() - started;
    await page.waitForTimeout(500);

    const files = hits.filter(hit => hit.includes('/3d/')).sort();
    assert.deepEqual(files, FRAME_FILES, 'each 3D file is fetched exactly once');
    assert.deepEqual(redirects, ['/3d/hand3d.html -> /3d/hand3d'], 'behind cleanUrls the frame is reached through exactly one redirect');
    assert.deepEqual(hits.filter(hit => hit.includes('(rewritten)')), [], 'no request fell through to the catch-all rewrite');
    result.optIn.redirects = [...redirects];
    const foreign = requested.filter(url => {
      const { protocol, origin: requestOrigin } = new URL(url);
      return !['blob:', 'data:'].includes(protocol) && requestOrigin !== origin;
    });
    assert.deepEqual(foreign, [], 'the 3D view never leaves its own origin');
    result.optIn.requests = files;

    const after = await page.evaluate(() => {
      const iframe = document.querySelector('iframe.hand3d-frame');
      const rect = iframe.getBoundingClientRect();
      const wrap = document.querySelector('#scene-wrapper').getBoundingClientRect();
      return {
        title: iframe.title,
        tabIndex: iframe.tabIndex,
        referrerPolicy: iframe.getAttribute('referrerpolicy'),
        sandbox: iframe.getAttribute('sandbox'),
        sameSize: Math.abs(rect.width - wrap.width) < 1 && Math.abs(rect.height - wrap.height) < 1,
        live: document.querySelector('#live-status').textContent,
        canvasLabel: iframe.contentDocument.querySelector('#hand3d-canvas').getAttribute('aria-label'),
      };
    });
    const state = await sceneState(page);
    result.optIn.after = { ...after, ...state };
    assert.match(after.title, /^3D 손 모션 장면\. C4/);
    assert.equal(after.tabIndex, -1, 'the frame is not a keyboard tab stop');
    assert.equal(after.referrerPolicy, 'no-referrer');
    assert.equal(after.sameSize, true, 'the frame covers exactly the scene area');
    assert.match(after.live, /3D 손 장면/, 'screen readers are told the view changed');
    assert.ok(after.canvasLabel.length > 10, 'the canvas has a text alternative');
    assert.equal(state.is3d, true);
    assert.equal(state.svgVisibility, 'hidden', 'the SVG stays in the layout but is not drawn');
    assert.equal(state.chipsHidden, false);
    assert.deepEqual(state.views, { '2d': 'false', '3d': 'true' });
    assert.match(state.stored, /"mode":"3d"/);
    assert.deepEqual(await pressedAttributes(page, '#camera-chips button'), { player: 'true', top: 'false', side: 'false', left: 'false' });
    result.optIn.triangles = await frame.evaluate(() => window.__hand3d.triangles);
    assert.ok(result.optIn.triangles > 115_000 && result.optIn.triangles < 130_000, `triangle count ${result.optIn.triangles}`);
    result.optIn.skinShader = await frame.evaluate(() => !window.__hand3d.view.look.isPlain());
    assert.equal(result.optIn.skinShader, true, 'the skin shader compiled; the hands are not in fallback materials');

    // Interact with plain pose changes so the console check covers real use.
    for (const degree of [2, 3, 4, 5]) {
      await page.locator(`[data-degree="${degree}"]`).click();
      await waitSynced(page, DEGREE_POSES[degree]);
    }
    // Informational: on software GL every draw is slow, so these say nothing about real GPUs.
    result.performance.parentLongTasksMsOnSoftwareGL = await page.evaluate(() => window.__longTasks);
    result.silentRun.readPixelCalls = {
      app: await page.evaluate(() => window.__readPixelCalls),
      frame: await frameOf(page).evaluate(() => window.__readPixelCalls),
    };
    assert.deepEqual(result.silentRun.readPixelCalls, { app: 0, frame: 0 }, 'the page never reads pixels back from WebGL itself');
    await context.close();
  }

  // ---- 2b. First visit: nothing is saved yet, so 3D opens by itself and only real choices are saved.
  {
    hits.length = 0;
    redirects.length = 0;
    const context = await browser.newContext({ viewport: { width: 1100, height: 1200 } });
    const page = await context.newPage();
    observe(page, 'first-visit');
    await page.goto(`${origin}/`);
    await settle3D(page);
    const files = hits.filter(hit => hit.includes('/3d/')).sort();
    assert.deepEqual(files, FRAME_FILES, 'a first visit fetches each 3D file once');
    assert.deepEqual(redirects, ['/3d/hand3d.html -> /3d/hand3d'], 'a first visit reaches the frame through exactly one redirect');
    assert.deepEqual(hits.filter(hit => hit.includes('(rewritten)')), [], 'no 3D request fell through to the catch-all rewrite');
    const opened = await sceneState(page);
    result.firstVisit.opened = opened;
    assert.equal(opened.is3d, true, '3D is the default view');
    assert.equal(opened.iframes, 1);
    assert.deepEqual(opened.views, { '2d': 'false', '3d': 'true' });
    assert.equal(opened.chipsHidden, false);
    assert.equal(opened.stored, null, 'opening 3D by default saves nothing');

    // Only what the learner picks is saved, and a camera change never records a mode.
    await page.locator('#camera-chips [data-camera="side"]').click();
    await page.waitForFunction(() => localStorage.getItem('trumpet-fingering-view-v1')?.includes('"side"'), null, { timeout: 5_000 });
    const afterCamera = JSON.parse(await page.evaluate(() => localStorage.getItem('trumpet-fingering-view-v1')));
    assert.deepEqual(afterCamera, { version: 1, camera: 'side' }, 'a camera change saves the camera and no mode');

    await page.locator('#view-toggle [data-view="2d"]').click();
    await page.waitForFunction(() => document.querySelectorAll('iframe').length === 0, null, { timeout: 5_000 });
    const afterTwoD = JSON.parse(await page.evaluate(() => localStorage.getItem('trumpet-fingering-view-v1')));
    assert.deepEqual(afterTwoD, { version: 1, camera: 'side', mode: '2d' }, 'an explicit 2D choice is saved and keeps the camera');

    await page.locator('#view-toggle [data-view="3d"]').click();
    await wait3D(page);
    const afterThreeD = JSON.parse(await page.evaluate(() => localStorage.getItem('trumpet-fingering-view-v1')));
    assert.deepEqual(afterThreeD, { version: 1, camera: 'side', mode: '3d' }, 'an explicit 3D choice is saved once the view shows');

    // Reload: the saved camera comes back with the 3D view.
    await page.reload();
    await page.locator('#trumpet-scene').waitFor();
    await settle3D(page);
    const reloaded = await pressedAttributes(page, '#camera-chips button');
    result.firstVisit.reloadedCameraPressed = reloaded;
    assert.equal(reloaded.side, 'true', 'the saved camera is restored with the 3D view');
    await context.close();
  }

  // ---- 3..9. Main flow with screenshots on a tall viewport (the key dock covers the scene otherwise).
  {
    const context = await browser.newContext({ viewport: { width: 1100, height: 1200 } });
    const page = await context.newPage();
    observe(page, 'desktop');
    await page.goto(`${origin}/`);
    await page.locator('#trumpet-scene').waitFor();
    const frame = await openThreeD(page);
    const wrapper = page.locator('#scene-wrapper');
    await page.waitForTimeout(400);
    await wrapper.screenshot({ path: path.join(sceneDir, 'desktop-3d-open.png') });

    // Poses: every degree of the row, 2D and 3D in lockstep.
    for (let degree = 1; degree <= 8; degree += 1) {
      await page.locator(`[data-degree="${degree}"]`).click();
      const synced = await waitSynced(page, DEGREE_POSES[degree]);
      result.poses[`degree-${degree}`] = { pose: DEGREE_POSES[degree], depthsMm: synced.three.map(value => Math.round(value * 100) / 100) };
      await wrapper.screenshot({ path: path.join(poseDir, `degree-${degree}-pose-${DEGREE_POSES[degree]}.png`) });
    }

    // Contact accuracy, measured on the rig the way the asset authors did.
    result.contact = await frame.evaluate(() => {
      const { rig } = window.__hand3d;
      const out = {};
      for (const valve of [1, 2, 3]) {
        let vertical = 0;
        let horizontal = 0;
        for (let step = 0; step <= 20; step += 1) {
          const p = step / 20;
          const progress = [0, 0, 0];
          progress[valve - 1] = p;
          rig.setProgress(progress, 0);
          const pad = rig.padOf(valve);
          const top = rig.anchors.valveTops[valve];
          vertical = Math.max(vertical, Math.abs(pad.y - (top.y - 0.015 * p)));
          horizontal = Math.max(horizontal, Math.hypot(pad.x - top.x, pad.z - top.z));
        }
        out[`valve${valve}`] = { maxVerticalErrorMm: vertical * 1000, maxHorizontalOffsetMm: horizontal * 1000 };
      }
      const mixed = [0.3, 0.8, 0.55];
      rig.setProgress(mixed, 0);
      out.simultaneousErrorMm = [1, 2, 3].map(valve => Math.abs(rig.padOf(valve).y - (rig.anchors.valveTops[valve].y - 0.015 * mixed[valve - 1])) * 1000);
      rig.setProgress([0, 0, 0], 0);
      return out;
    });
    for (const valve of [1, 2, 3]) {
      const entry = result.contact[`valve${valve}`];
      assert.ok(entry.maxVerticalErrorMm < 0.05, `valve ${valve} fingertip is ${entry.maxVerticalErrorMm} mm off the button along the stroke`);
      assert.ok(entry.maxHorizontalOffsetMm < 0.5, `valve ${valve} fingertip is ${entry.maxHorizontalOffsetMm} mm off the button center`);
    }
    assert.ok(Math.max(...result.contact.simultaneousErrorMm) < 0.05, 'independent progress per finger stays accurate');
    await page.locator('[data-degree="1"]').click();
    await waitSynced(page, '000');

    // Third slide: needs the optional setting, then D4 (valves 1+3) extends it.
    await page.locator('#settings-open').click();
    await page.locator('#setting-slide').check();
    await page.locator('#settings-dialog .dialog-close').click();
    await page.locator('[data-degree="2"]').click();
    await page.waitForFunction(() => Number(document.querySelector('#scene-slide-3')?.dataset.progress) > 0.999, null, { timeout: 5_000 });
    result.slide = await frame.evaluate(async () => {
      const { rig } = window.__hand3d;
      await new Promise(resolve => setTimeout(resolve, 300));
      const rest = rig.leftRingPad().clone();
      rig.setProgress([1, 0, 1], 0);
      const retracted = rig.leftRingPad().clone();
      rig.setProgress([1, 0, 1], 1);
      const extended = rig.leftRingPad().clone();
      return {
        padMovementMm: extended.distanceTo(retracted) * 1000,
        towardBellMm: (retracted.z - extended.z) * 1000,
        appStateVsExtendedMm: rest.distanceTo(extended) * 1000,
      };
    });
    assert.ok(Math.abs(result.slide.padMovementMm - 12) < 0.1, `the left ring finger moves ${result.slide.padMovementMm} mm with the 12 mm slide`);
    assert.ok(Math.abs(result.slide.towardBellMm - 12) < 0.1, 'the slide moves toward the bell side (-Z)');
    assert.ok(result.slide.appStateVsExtendedMm < 0.5, 'the app drove the 3D slide to the extended state');
    await wrapper.screenshot({ path: path.join(poseDir, 'degree-2-third-slide-extended.png') });
    await page.locator('#settings-open').click();
    await page.locator('#setting-slide').uncheck();
    await page.locator('#settings-dialog .dialog-close').click();
    await page.locator('[data-degree="1"]').click();
    await waitSynced(page, '000');

    // Camera chips and dragging.
    const positions = {};
    positions.initial = await frame.evaluate(() => window.__hand3d.view.camera.position.toArray());
    let previous = positions.initial;
    for (const name of ['top', 'side', 'left', 'player']) {
      if (name === 'top') {
        // Control for the reduced-motion scenario: with normal motion the change is animated.
        await page.locator(`#camera-chips [data-camera="${name}"]`).click();
        await frame.waitForFunction(() => window.__hand3d.view.isTweening(), null, { polling: 10, timeout: 5_000 });
        result.camera.tweenObservedWithNormalMotion = true;
        await frame.waitForFunction(() => !window.__hand3d.view.isTweening(), null, { polling: 20, timeout: 20_000 });
        positions[name] = await frame.evaluate(() => window.__hand3d.view.camera.position.toArray());
      } else {
        positions[name] = await goToPreset(page, frame, name, previous);
      }
      previous = positions[name];
      assert.equal((await pressedAttributes(page, '#camera-chips button'))[name], 'true', `${name} chip is pressed`);
      if (name !== 'player') await wrapper.screenshot({ path: path.join(sceneDir, `camera-${name}.png`) });
    }
    for (const [a, b] of [['top', 'side'], ['top', 'left'], ['side', 'left'], ['player', 'top']]) {
      assert.ok(distance(positions[a], positions[b]) > 0.1, `${a} and ${b} views differ`);
    }
    assert.ok(distance(positions.initial, positions.player) < 1e-3, 'the player view is the default one');
    result.camera.positions = positions;

    const box = await page.locator('iframe.hand3d-frame').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 - 20, { steps: 8 });
    await page.mouse.up();
    await frame.waitForFunction(from => {
      const { position } = window.__hand3d.view.camera;
      return Math.hypot(position.x - from[0], position.y - from[1], position.z - from[2]) > 0.01;
    }, positions.player, { polling: 20, timeout: 20_000 });
    await page.waitForFunction(() => [...document.querySelectorAll('#camera-chips button')].every(button => button.getAttribute('aria-pressed') === 'false'), null, { timeout: 10_000 });
    const afterDrag = await frame.evaluate(() => window.__hand3d.view.camera.position.toArray());
    assert.ok(distance(afterDrag, positions.player) > 0.01, 'dragging orbits the camera');
    assert.deepEqual(await pressedAttributes(page, '#camera-chips button'), { player: 'false', top: 'false', side: 'false', left: 'false' }, 'a dragged view highlights no preset');
    await wrapper.screenshot({ path: path.join(sceneDir, 'camera-dragged.png') });

    // Regression: dragging must not trap the number shortcuts inside the frame.
    result.keyboard.activeElementAfterDrag = await page.evaluate(() => document.activeElement.tagName);
    assert.equal(result.keyboard.activeElementAfterDrag, 'BODY', 'keyboard focus is handed back to the app page');
    await page.keyboard.press('5');
    await page.waitForFunction(() => document.querySelector('.degree-key.is-selected')?.dataset.degree === '5', null, { timeout: 3_000 });
    await page.keyboard.press('Control+2');
    await page.waitForFunction(() => document.querySelector('.degree-key.is-selected')?.dataset.degree === '2', null, { timeout: 3_000 });
    result.keyboard.shortcutsWorkAfterDrag = true;
    await goToPreset(page, frame, 'player', afterDrag);
    await page.locator('[data-degree="1"]').click();
    await waitSynced(page, '000');

    // Valve quiz: the overlay follows the 3D valves and the answer is never shown.
    await page.locator('[data-mode="quiz-valves"]').click();
    await page.waitForFunction(() => !document.querySelector('#valve-quiz-overlay').hidden);
    const measureOverlay = () => page.evaluate(() => {
      const wrap = document.querySelector('#scene-wrapper').getBoundingClientRect();
      return Object.fromEntries([...document.querySelectorAll('#valve-quiz-overlay [data-quiz-valve]')].map(button => {
        const rect = button.getBoundingClientRect();
        return [button.dataset.quizValve, [rect.x + rect.width / 2 - wrap.x, rect.y + rect.height / 2 - wrap.y, rect.width]];
      }));
    });
    let layout;
    let overlay;
    for (const deadline = Date.now() + 15_000; ; await page.waitForTimeout(50)) {
      layout = await frame.evaluate(() => window.__hand3d.view.measureLayout());
      overlay = await measureOverlay();
      const aligned = [1, 2, 3].every(valve => Math.abs(overlay[valve][0] - layout.centers[valve][0]) < 1.5 && Math.abs(overlay[valve][1] - layout.centers[valve][1]) < 1.5);
      if (aligned || Date.now() > deadline) break;
    }
    result.quiz.overlayCenters = overlay;
    result.quiz.layoutCenters = layout.centers;
    for (const valve of [1, 2, 3]) {
      assert.ok(Math.abs(overlay[valve][0] - layout.centers[valve][0]) < 1.5 && Math.abs(overlay[valve][1] - layout.centers[valve][1]) < 1.5,
        `quiz button ${valve} sits on its 3D valve cap`);
      assert.ok(overlay[valve][0] > 0 && overlay[valve][1] > 0, `quiz button ${valve} is inside the scene`);
    }
    assert.ok(overlay[1][0] > overlay[2][0] && overlay[2][0] > overlay[3][0], 'valve order on screen is 3, 2, 1 like the SVG scene');
    const answering = await depthsMm(frame);
    assert.ok(answering.every(depth => Math.abs(depth) < 0.05), `the 3D hand reveals no answer while answering: ${answering}`);

    await page.locator('#valve-quiz-overlay [data-quiz-valve="2"]').click();
    await waitSynced(page, '010');
    const travel = layout.travel[2];
    const moved = await page.evaluate(() => document.querySelector('#valve-quiz-overlay [data-quiz-valve="2"]').style.transform);
    result.quiz.pressedTransform = moved;
    const offsets = moved.match(/calc\(-50% \+ (-?[\d.e+-]+)px\), calc\(-50% \+ (-?[\d.e+-]+)px\)/)?.slice(1).map(Number);
    assert.ok(offsets, `unexpected overlay transform: ${moved}`);
    assert.ok(Math.abs(offsets[0] - travel[0]) < 0.1 && Math.abs(offsets[1] - travel[1]) < 0.1, 'the pressed answer button travels with the 3D valve cap');
    assert.ok(offsets[1] > 10, `the cap moved ${offsets[1]} px down on screen`);
    await wrapper.screenshot({ path: path.join(sceneDir, 'quiz-valves-3d-pressed.png') });
    await page.locator('#valve-quiz-overlay [data-quiz-valve="2"]').click();
    await waitSynced(page, '000');

    // Number quiz: the question mask is above the 3D view, and the hand stays neutral.
    await page.locator('[data-mode="quiz-number"]').click();
    await page.waitForFunction(() => !document.querySelector('#quiz-scene-mask').hidden);
    await waitSynced(page, '000');
    const mask = await page.evaluate(() => {
      const maskElement = document.querySelector('#quiz-scene-mask');
      const frameElement = document.querySelector('iframe.hand3d-frame');
      const center = maskElement.getBoundingClientRect();
      const top = document.elementFromPoint(center.x + center.width / 2, center.y + center.height / 2);
      return { topElementIsMask: maskElement.contains(top), maskZ: getComputedStyle(maskElement).zIndex, frameZ: getComputedStyle(frameElement).zIndex };
    });
    result.quiz.numberMask = mask;
    assert.equal(mask.topElementIsMask, true, 'the "answer first" mask covers the 3D view');
    assert.ok(Number(mask.maskZ) > Number(mask.frameZ));
    const hidden = await depthsMm(frame);
    assert.ok(hidden.every(depth => Math.abs(depth) < 0.05), `the 3D hand reveals no answer in the number quiz: ${hidden}`);
    await wrapper.screenshot({ path: path.join(sceneDir, 'quiz-number-3d.png') });
    await page.locator('[data-mode="learn"]').click();
    await page.waitForFunction(() => document.querySelector('#quiz-scene-mask').hidden);

    // Switching back and forth.
    await page.locator('#view-toggle [data-view="2d"]').click();
    await page.waitForFunction(() => document.querySelectorAll('iframe').length === 0, null, { timeout: 5_000 });
    result.switching.after2d = await sceneState(page);
    assert.equal(result.switching.after2d.iframes, 0, 'the frame is removed when going back to 2D');
    assert.equal(result.switching.after2d.is3d, false);
    assert.equal(result.switching.after2d.svgVisibility, 'visible');
    assert.equal(result.switching.after2d.chipsHidden, true);
    assert.match(result.switching.after2d.stored, /"mode":"2d"/);
    await page.locator('[data-degree="6"]').click();
    await page.waitForFunction(() => document.querySelector('#trumpet-scene')?.dataset.pose === '110');
    await wrapper.screenshot({ path: path.join(sceneDir, 'desktop-2d-after-3d.png') });

    // Reopening goes straight to the current pose; the choice survives a reload.
    await page.locator('#view-toggle [data-view="3d"]').click();
    await wait3D(page);
    await waitSynced(page, '110');
    result.switching.reopenedAtCurrentPose = true;
    await page.reload();
    await page.locator('#trumpet-scene').waitFor();
    await wait3D(page);
    result.switching.restoredAfterReload = (await sceneState(page)).is3d;
    assert.equal(result.switching.restoredAfterReload, true);

    // A saved 2D choice is respected on reload, even though 3D is the default.
    await page.locator('#view-toggle [data-view="2d"]').click();
    await page.waitForFunction(() => document.querySelectorAll('iframe').length === 0, null, { timeout: 5_000 });
    await page.reload();
    await page.locator('#trumpet-scene').waitFor();
    await page.waitForTimeout(300);
    const reloadedTwoD = await sceneState(page);
    result.switching.savedTwoDAfterReload = reloadedTwoD;
    assert.equal(reloadedTwoD.iframes, 0, 'a saved 2D choice opens without the 3D frame');
    assert.equal(reloadedTwoD.is3d, false);
    assert.deepEqual(reloadedTwoD.views, { '2d': 'true', '3d': 'false' });
    assert.deepEqual(JSON.parse(reloadedTwoD.stored), { version: 1, camera: 'player', mode: '2d' }, 'the reload leaves the saved 2D choice unchanged');
    await context.close();
  }

  // ---- 10. Spoofed messages from the page itself are ignored.
  {
    const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
    const page = await context.newPage();
    observe(page, 'spoofing');
    await page.goto(`${origin}/`);
    await openThreeD(page);
    await page.evaluate(() => {
      const tag = { protocol: 'trumpet-hand3d/1' };
      window.postMessage({ ...tag, type: 'error', code: 'spoof', message: 'from the page, not the frame' }, '*');
      window.postMessage({ ...tag, type: 'layout', centers: { 1: [1, 1], 2: [2, 2], 3: [3, 3] }, travel: { 1: [0, 0], 2: [0, 0], 3: [0, 0] } }, '*');
      window.postMessage({ ...tag, type: 'camera', name: 'top' }, '*');
    });
    // Message events are delivered in order, so once the sentinel arrives the spoofs were handled.
    await page.evaluate(() => new Promise(resolve => {
      window.addEventListener('message', function once(event) {
        if (event.data !== 'sentinel') return;
        window.removeEventListener('message', once);
        resolve();
      });
      window.postMessage('sentinel', '*');
    }));
    result.spoofing = await sceneState(page);
    assert.equal(result.spoofing.is3d, true, 'a message that did not come from the frame cannot end the 3D view');
    assert.equal(result.spoofing.iframes, 1);
    assert.deepEqual(await pressedAttributes(page, '#camera-chips button'), { player: 'true', top: 'false', side: 'false', left: 'false' });
    await context.close();
  }

  // ---- 11. A scene that is scrolled away is not drawn, but stays current.
  {
    const context = await browser.newContext({ viewport: { width: 700, height: 300 } });
    const page = await context.newPage();
    observe(page, 'visibility');
    await page.goto(`${origin}/`);
    const frame = await openThreeD(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await frame.waitForFunction(() => !window.__hand3d.view.isVisible(), null, { polling: 20, timeout: 10_000 });
    const offscreen = await page.evaluate(() => {
      const rect = document.querySelector('#scene-wrapper').getBoundingClientRect();
      return rect.bottom <= 0 || rect.top >= window.innerHeight;
    });
    assert.equal(offscreen, true, 'the test viewport really hides the scene');
    const frames = () => frame.evaluate(() => window.__hand3d.view.renderer.info.render.frame);
    const before = await frames();
    await page.locator('[data-degree="2"]').click();
    await waitSynced(page, '101');
    const during = await frames();
    result.visibility.framesWhileHidden = during - before;
    assert.ok(during - before <= 2, `${during - before} frames were drawn while the scene was off screen`);
    await page.locator('#scene-wrapper').evaluate(element => element.scrollIntoView({ block: 'center' }));
    await frame.waitForFunction(() => window.__hand3d.view.isVisible(), null, { polling: 20, timeout: 10_000 });
    await frame.waitForFunction(count => window.__hand3d.view.renderer.info.render.frame > count, during, { polling: 20, timeout: 10_000 });
    const after = await frames();
    result.visibility.framesAfterReturning = after - during;
    assert.ok(after - during >= 1, 'drawing resumes when the scene is visible again');
    await context.close();
  }

  // ---- 12. Reduced motion: camera presets and poses jump instead of tweening.
  {
    const context = await browser.newContext({ viewport: { width: 1000, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    observe(page, 'reduced-motion');
    await page.goto(`${origin}/`);
    const frame = await openThreeD(page);
    await page.locator('[data-degree="2"]').click();
    await waitSynced(page, '101');
    const start = await frame.evaluate(() => window.__hand3d.view.camera.position.toArray());
    await page.locator('#camera-chips [data-camera="top"]').click();
    // Wait until the frame has applied the preset, then ask whether it is still animating.
    await frame.waitForFunction(from => {
      const { position } = window.__hand3d.view.camera;
      return Math.hypot(position.x - from[0], position.y - from[1], position.z - from[2]) > 0.05;
    }, start, { polling: 10, timeout: 5_000 });
    result.reducedMotion.tweeningAfterPresetApplied = await frame.evaluate(() => window.__hand3d.view.isTweening());
    assert.equal(result.reducedMotion.tweeningAfterPresetApplied, false, 'with reduced motion the camera preset is applied at once, without animation');
    await context.close();
  }

  // ---- 13. Mobile: nothing overflows, touch targets keep their size.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    observe(page, 'mobile');
    await page.goto(`${origin}/`);
    // On a first visit 3D opens by itself, and the layout is measured on that view.
    await settle3D(page);
    await page.locator('#scene-wrapper').evaluate(element => element.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(500);
    result.mobile = await page.evaluate(() => {
      const sizes = selector => [...document.querySelectorAll(selector)].map(element => {
        const rect = element.getBoundingClientRect();
        return [Math.round(rect.width), Math.round(rect.height)];
      });
      const wrap = document.querySelector('#scene-wrapper').getBoundingClientRect();
      return {
        horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth,
        toggleButtons: sizes('#view-toggle button'),
        chips: sizes('#camera-chips button'),
        wrapper: [Math.round(wrap.width), Math.round(wrap.height)],
      };
    });
    assert.equal(result.mobile.horizontalOverflow, 0, 'no horizontal scrolling at 390 px');
    for (const [width, height] of [...result.mobile.toggleButtons, ...result.mobile.chips]) {
      assert.ok(height >= 44 && width >= 44, `a ${width}x${height} control is below the 44 px touch target`);
    }
    await page.screenshot({ path: path.join(sceneDir, 'mobile-390-3d.png') });
    await page.locator('#camera-chips [data-camera="side"]').tap();
    await page.waitForFunction(() => document.querySelector('#camera-chips [data-camera="side"]').getAttribute('aria-pressed') === 'true', null, { timeout: 5_000 });
    // Touch switching both ways: 2D by tap, then 3D by tap again.
    await page.locator('#view-toggle [data-view="2d"]').tap();
    await page.waitForFunction(() => document.querySelectorAll('iframe').length === 0, null, { timeout: 5_000 });
    await page.locator('#view-toggle [data-view="3d"]').tap();
    await settle3D(page);
    await context.close();
  }

  // ---- 14. Failure paths always land back on a working 2D scene.
  result.failures.frameMissing = await failureScenario(browser, origin, 'frame-404', {
    expected: [/Failed to load resource.*404/],
    route: page => page.route('**/3d/hand3d.html', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })),
    waitMs: 15_000,
  });
  assert.match(result.failures.frameMissing, /3D 손 파일을 찾지 못했어요/);

  // Hosts with a catch-all rewrite (like this repo's vercel.json) answer a missing
  // file with index.html and status 200. The app must not nest itself forever.
  // Two variants: an incomplete deployment (the server really lacks the frame),
  // and a proxy answering the frame request with the app's own page.
  {
    let framesAttached = 0;
    hidden.add('/3d/hand3d.html');
    try {
      result.failures.frameMissingBehindRewrite = await failureScenario(browser, origin, 'frame-not-deployed', {
        route: page => { page.on('frameattached', () => { framesAttached += 1; }); },
        waitMs: 15_000,
      });
    } finally {
      hidden.clear();
    }
    assert.match(result.failures.frameMissingBehindRewrite, /3D 손 파일을 찾지 못했어요/);
    assert.equal(framesAttached, 1, 'the app never nests copies of itself');
    result.failures.framesAttachedWhenFrameNotDeployed = framesAttached;
  }
  {
    let framesAttached = 0;
    const appHtml = await readFile(path.join(distDir, 'index.html'));
    result.failures.frameAnsweredByApp = await failureScenario(browser, origin, 'frame-spa-fallback', {
      route: async page => {
        page.on('frameattached', () => { framesAttached += 1; });
        await page.route('**/3d/hand3d.html', route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: appHtml }));
      },
      waitMs: 15_000,
    });
    assert.match(result.failures.frameAnsweredByApp, /3D 손 파일을 찾지 못했어요/);
    result.failures.framesAttachedInSpaFallback = framesAttached;
    assert.equal(framesAttached, 1, 'the app never nests copies of itself');
  }

  // A driver that rejects the skin shader: the hands still show, in stock materials.
  {
    const context = await browser.newContext({ viewport: { width: 1000, height: 1100 } });
    const page = await context.newPage();
    const warnings = [];
    page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()); });
    const script = await readFile(path.join(distDir, '3d', 'hand3d.js'), 'utf8');
    const broken = script.replaceAll('texture2D(uTable', 'textureThatDoesNotExist(uTable');
    assert.notEqual(broken, script, 'the skin shader source is in the bundle');
    await page.route('**/3d/hand3d.js', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: broken }));
    await page.goto(`${origin}/`);
    const frame = await settle3D(page);
    await frame.waitForFunction(() => window.__hand3d.view.look.isPlain(), null, { polling: 50, timeout: 20_000 });
    await page.locator('[data-degree="2"]').click();
    await waitSynced(page, DEGREE_POSES[2]);
    assert.equal((await sceneState(page)).is3d, true, 'the 3D view stays open');
    assert.ok(warnings.some(text => /3D hand shader failed/.test(text)), 'the reason is left in the console');
    await page.locator('#scene-wrapper').screenshot({ path: path.join(sceneDir, 'shader-rejected.png') });
    result.failures.shaderRejected = 'stock materials';
    await context.close();
  }

  result.failures.modelMissing = await failureScenario(browser, origin, 'model-404', {
    expected: [/Failed to load resource.*404/, /3D hand view: frame-error boot/],
    route: page => page.route('**/3d/trumpet_left_hand_web.glb', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })),
  });
  assert.match(result.failures.modelMissing, /2D 장면으로 돌아왔어요/);

  // A model that is missing behind the catch-all rewrite arrives as an HTML page with status 200.
  hidden.add('/3d/trumpet_left_hand_web.glb');
  try {
    result.failures.modelMissingBehindRewrite = await failureScenario(browser, origin, 'model-not-deployed', {
      expected: [/3D hand view: frame-error boot/],
    });
  } finally {
    hidden.clear();
  }
  assert.match(result.failures.modelMissingBehindRewrite, /2D 장면으로 돌아왔어요/);

  result.failures.corruptModel = await failureScenario(browser, origin, 'model-corrupt', {
    expected: [/3D hand view: frame-error boot/],
    route: page => page.route('**/3d/trumpet_right_hand_web.glb', route => route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: Buffer.from('this is not a glb file') })),
  });
  assert.match(result.failures.corruptModel, /2D 장면으로 돌아왔어요/);

  const withoutWebGL = page => page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...rest) {
      return ['webgl', 'webgl2', 'experimental-webgl'].includes(type) ? null : original.call(this, type, ...rest);
    };
  });
  result.failures.noWebGL = await failureScenario(browser, origin, 'no-webgl', {
    route: withoutWebGL,
    clickThreeD: true,
    waitMs: 5_000,
  });
  assert.match(result.failures.noWebGL, /WebGL/);
  // A learner who had picked 2D keeps that choice when 3D fails on a device without WebGL.
  result.failures.noWebGLAfterSavedTwoD = await failureScenario(browser, origin, 'no-webgl-after-2d', {
    route: withoutWebGL,
    savedTwoD: true,
    clickThreeD: true,
    waitMs: 5_000,
  });
  assert.match(result.failures.noWebGLAfterSavedTwoD, /WebGL/);

  {
    const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const page = await context.newPage();
    observe(page, 'file-protocol');
    await page.goto(fileUrl);
    await page.locator('#trumpet-scene').waitFor();
    // Opened as a file, 3D is not offered at startup: nothing is shown or saved until the learner asks.
    const quiet = await sceneState(page);
    assert.equal(quiet.iframes, 0, 'no 3D frame is created at startup from a file');
    assert.equal(quiet.status, null, 'nothing is announced at startup from a file');
    assert.equal(quiet.stored, null, 'nothing is saved at startup from a file');
    await page.locator('#view-toggle [data-view="3d"]').click();
    await page.waitForFunction(() => document.querySelector('#hand3d-status')?.classList.contains('is-error'), null, { timeout: 5_000 });
    const state = await sceneState(page);
    result.failures.fileProtocol = state.status;
    assert.match(state.status, /웹 주소/);
    assert.equal(state.stored, null, 'a failed 3D view saves nothing');
    assert.equal(state.iframes, 0);
    assert.equal(state.svgVisibility, 'visible');
    await context.close();
  }

  assert.deepEqual(result.console.errors, [], 'no console errors');
  assert.deepEqual(result.console.warnings, [], 'no console warnings');
  assert.deepEqual(result.console.pageErrors, [], 'no uncaught page errors');
  result.passed = true;
} catch (error) {
  if (error instanceof SkipSuite) {
    console.warn(`SKIP: ${error.message}`);
    result.skipped = error.message;
    await writeFile(path.join(artifactDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  } else {
    result.passed = false;
    result.failure = String(error?.stack ?? error);
    await writeFile(path.join(artifactDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`).catch(() => {});
    console.error(result.failure);
    console.error(JSON.stringify(result, null, 2));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
}

if (result.passed) {
  await writeFile(path.join(artifactDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
}
