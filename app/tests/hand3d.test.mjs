import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PRESETS,
  DEFAULT_CAMERA,
  FRAME_URL,
  PROTOCOL,
  cameraMessage,
  isCameraPreset,
  readFrameMessage,
  readParentMessage,
  sameSnap,
  snapMessage,
  visibleMessage,
} from '../src/hand3d/protocol.js';
import {
  HAND3D_FRAME_NAME,
  HAND3D_REASON,
  HAND3D_STATE,
  HAND3D_TIMING,
  Hand3DBridge,
  createBrowserEnvironment,
} from '../src/hand3d-bridge.js';
import { MirroredRenderer } from '../src/scene-mirrors.js';
import { MotionController } from '../src/motion.js';

// ---------------------------------------------------------------- protocol

const frameMessage = (type, extra = {}) => ({ protocol: PROTOCOL, type, ...extra });
const goodLayout = {
  centers: { 1: [300, 180], 2: [250, 160], 3: [200, 140] },
  travel: { 1: [0.5, 28], 2: [2, 27.5], 3: [3, 27] },
};

test('snapMessage reduces a MotionController snapshot to clamped 3D inputs', () => {
  const message = snapMessage({
    progress: { 1: 0.25, 2: 7, 3: Number.NaN },
    targets: { 1: true, 2: false, 3: 'yes' },
    slideProgress: -3,
    reducedMotion: true,
    poseKey: '100',
    revision: 9,
  });
  assert.deepEqual(message, {
    protocol: PROTOCOL,
    type: 'snap',
    p: [0.25, 1, 0],
    s: 0,
    on: [true, false, false],
    reduced: true,
  });
  assert.deepEqual(snapMessage(undefined).p, [0, 0, 0]);
});

test('sameSnap compares every field that changes what 3D draws', () => {
  const base = snapMessage({ progress: { 1: 0.5, 2: 0, 3: 1 }, targets: { 1: true, 3: true }, slideProgress: 0.2 });
  assert.equal(sameSnap(base, { ...base, p: [...base.p] }), true);
  assert.equal(sameSnap(base, { ...base, p: [0.5, 0, 0.99] }), false);
  assert.equal(sameSnap(base, { ...base, s: 0.3 }), false);
  assert.equal(sameSnap(base, { ...base, on: [true, true, true] }), false);
  assert.equal(sameSnap(base, { ...base, reduced: true }), false);
  assert.equal(sameSnap(base, null), false);
});

test('camera presets are a closed set with a valid default', () => {
  assert.deepEqual([...CAMERA_PRESETS], ['player', 'top', 'side', 'left']);
  assert.ok(isCameraPreset(DEFAULT_CAMERA));
  assert.equal(isCameraPreset('behind'), false);
  assert.equal(isCameraPreset(undefined), false);
  assert.equal(FRAME_URL, '3d/hand3d.html');
});

test('frame messages are validated like untrusted input', () => {
  assert.equal(readFrameMessage(null), null);
  assert.equal(readFrameMessage('ready'), null);
  assert.equal(readFrameMessage({ type: 'ready' }), null, 'protocol tag is required');
  assert.equal(readFrameMessage(frameMessage('nope')), null);
  assert.equal(readFrameMessage({ protocol: 'other/9', type: 'ready' }), null);

  assert.deepEqual(readFrameMessage(frameMessage('hello')), { type: 'hello' });
  assert.deepEqual(readFrameMessage(frameMessage('ready', { triangles: 158780 })), { type: 'ready', triangles: 158780 });
  assert.deepEqual(readFrameMessage(frameMessage('ready', { triangles: 'many' })), { type: 'ready', triangles: 0 });

  assert.deepEqual(readFrameMessage(frameMessage('progress', { loaded: 10, total: 40 })), { type: 'progress', loaded: 10, total: 40 });
  assert.equal(readFrameMessage(frameMessage('progress', { loaded: 10, total: 0 })), null);
  assert.equal(readFrameMessage(frameMessage('progress', { loaded: '10', total: 40 })), null);
  assert.equal(readFrameMessage(frameMessage('progress', { loaded: -5, total: 40 })).loaded, 0);

  const error = readFrameMessage(frameMessage('error', { code: 'x'.repeat(100), message: 'y'.repeat(500) }));
  assert.equal(error.code.length, 40);
  assert.equal(error.message.length, 200);
  assert.deepEqual(readFrameMessage(frameMessage('error', { code: 7 })), { type: 'error', code: 'unknown', message: '' });

  assert.deepEqual(readFrameMessage(frameMessage('camera', { name: 'top' })), { type: 'camera', name: 'top' });
  assert.deepEqual(readFrameMessage(frameMessage('camera', { name: null })), { type: 'camera', name: null });
  assert.deepEqual(readFrameMessage(frameMessage('camera', { name: 'ceiling' })), { type: 'camera', name: null });
});

test('layout messages need three finite centers and travel vectors', () => {
  assert.deepEqual(readFrameMessage(frameMessage('layout', goodLayout)), { type: 'layout', ...goodLayout });
  for (const valve of [1, 2, 3]) {
    const missing = { ...goodLayout, centers: { ...goodLayout.centers } };
    delete missing.centers[valve];
    assert.equal(readFrameMessage(frameMessage('layout', missing)), null, `center ${valve}`);
    const broken = { ...goodLayout, travel: { ...goodLayout.travel, [valve]: [Number.NaN, 1] } };
    assert.equal(readFrameMessage(frameMessage('layout', broken)), null, `travel ${valve}`);
  }
  assert.equal(readFrameMessage(frameMessage('layout', { ...goodLayout, centers: { 1: [1, 2, 3], 2: [1, 2], 3: [1, 2] } })), null);
});

test('parent messages are validated by the frame with the same strictness', () => {
  assert.equal(readParentMessage({ type: 'snap' }), null);
  assert.equal(readParentMessage({ protocol: PROTOCOL, type: 'snap', p: [0, 1], on: [false, false, false] }), null);
  const snap = readParentMessage({ protocol: PROTOCOL, type: 'snap', p: [2, -1, 0.5], s: 4, on: [true, 0, 'x'], reduced: 1 });
  assert.deepEqual(snap, { type: 'snap', p: [1, 0, 0.5], s: 1, on: [true, false, false], reduced: false });
  assert.deepEqual(readParentMessage(cameraMessage('side')), { type: 'camera', name: 'side' });
  assert.equal(readParentMessage(cameraMessage('roof')), null);
  assert.deepEqual(readParentMessage(visibleMessage(true)), { type: 'visible', on: true });
  assert.deepEqual(readParentMessage(visibleMessage('yes')), { type: 'visible', on: false });
});

// ------------------------------------------------------- bridge test double

function createFakeEnvironment({ capability = { ok: true }, frameDocument = true } = {}) {
  let now = 0;
  let nextTimer = 1;
  const timers = [];
  const frames = [];
  const env = {
    capability: () => capability,
    createFrame(options) {
      const frame = {
        options,
        posted: [],
        readyFlag: false,
        destroyed: false,
        title: options.title,
        post(message) { this.posted.push(message); },
        setTitle(text) { this.title = text; },
        setReady(value) { this.readyFlag = value; },
        hasFrameDocument: () => frameDocument,
        destroy() { this.destroyed = true; },
      };
      frames.push(frame);
      return frame;
    },
    setTimeout(callback, ms) {
      const id = nextTimer++;
      timers.push({ id, at: now + ms, callback });
      return id;
    },
    clearTimeout(id) {
      const index = timers.findIndex(timer => timer.id === id);
      if (index >= 0) timers.splice(index, 1);
    },
  };
  return {
    env,
    frames,
    pendingTimers: () => timers.length,
    advance(ms) {
      now += ms;
      for (const timer of timers.filter(entry => entry.at <= now).sort((a, b) => a.at - b.at)) {
        const index = timers.indexOf(timer);
        if (index >= 0) {
          timers.splice(index, 1);
          timer.callback();
        }
      }
    },
  };
}

function createBridge(options = {}) {
  const fake = createFakeEnvironment(options.environment);
  const events = { states: [], layouts: [], cameras: [] };
  const bridge = new Hand3DBridge({
    host: { id: 'host' },
    env: fake.env,
    title: 'test title',
    onState: change => events.states.push(change),
    onLayout: layout => events.layouts.push(layout),
    onCamera: name => events.cameras.push(name),
    ...options.bridge,
  });
  const frame = () => fake.frames.at(-1);
  const send = (type, extra) => frame().options.onMessage(frameMessage(type, extra));
  return { bridge, fake, events, frame, send };
}

const snapshot = (p1, p2 = 0, p3 = 0, extra = {}) => ({
  progress: { 1: p1, 2: p2, 3: p3 },
  targets: { 1: p1 > 0.5, 2: p2 > 0.5, 3: p3 > 0.5 },
  slideProgress: 0,
  reducedMotion: false,
  ...extra,
});

function boot(ctx) {
  ctx.bridge.enable();
  ctx.send('hello');
  ctx.send('ready', { triangles: 1234 });
}

// ------------------------------------------------------------------ bridge

test('bridge stays idle and creates nothing until enabled', () => {
  const ctx = createBridge();
  assert.equal(ctx.bridge.state, HAND3D_STATE.IDLE);
  assert.equal(ctx.fake.frames.length, 0);
  ctx.bridge.render(snapshot(1));
  assert.equal(ctx.fake.frames.length, 0, 'render must not open the frame');
});

test('bridge refuses to load when the capability check fails', () => {
  for (const reason of [HAND3D_REASON.fileProtocol, HAND3D_REASON.noWebGL]) {
    const ctx = createBridge({ environment: { capability: { ok: false, reason } } });
    ctx.bridge.enable();
    assert.equal(ctx.bridge.state, HAND3D_STATE.ERROR);
    assert.equal(ctx.bridge.reason, reason);
    assert.equal(ctx.fake.frames.length, 0);
    assert.equal(ctx.events.states.at(-1).state, HAND3D_STATE.ERROR);
  }
});

test('bridge loads, reports progress, and becomes ready exactly once', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING);
  assert.equal(ctx.fake.frames.length, 1);
  assert.deepEqual(
    { url: ctx.frame().options.url, host: ctx.frame().options.host.id, title: ctx.frame().options.title },
    { url: FRAME_URL, host: 'host', title: 'test title' },
  );

  ctx.send('hello');
  ctx.send('progress', { loaded: 3_000_000, total: 7_500_000 });
  assert.deepEqual(ctx.events.states.at(-1).progress, { loaded: 3_000_000, total: 7_500_000 });

  ctx.send('ready', { triangles: 158780 });
  assert.equal(ctx.bridge.state, HAND3D_STATE.READY);
  assert.equal(ctx.bridge.triangles, 158780);
  assert.equal(ctx.frame().readyFlag, true);
  assert.equal(ctx.fake.pendingTimers(), 0, 'watchdogs end when the frame is ready');

  const countBefore = ctx.events.states.length;
  ctx.send('ready', { triangles: 1 });
  assert.equal(ctx.events.states.length, countBefore, 'a repeated ready is ignored');
  assert.equal(ctx.bridge.triangles, 158780);
});

test('bridge posts the camera and visibility on ready, then only changed snapshots', () => {
  const ctx = createBridge();
  ctx.bridge.setCamera('side');
  boot(ctx);
  assert.deepEqual(ctx.frame().posted, [cameraMessage('side'), visibleMessage(true)]);

  ctx.bridge.render(snapshot(0.25));
  ctx.bridge.render(snapshot(0.25));
  ctx.bridge.render(snapshot(0.5));
  const snaps = ctx.frame().posted.filter(message => message.type === 'snap');
  assert.deepEqual(snaps.map(message => message.p[0]), [0.25, 0.5]);
});

test('a pose that arrived while loading is replayed once the frame is ready', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.bridge.render(snapshot(0.2));
  ctx.bridge.render(snapshot(1, 0, 1));
  assert.equal(ctx.frame().posted.length, 0, 'nothing is posted before ready');
  ctx.send('hello');
  ctx.send('ready', { triangles: 10 });
  const snaps = ctx.frame().posted.filter(message => message.type === 'snap');
  assert.equal(snaps.length, 1);
  assert.deepEqual(snaps[0].p, [1, 0, 1]);
});

test('malformed, unknown, and untagged frame messages never change state', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  const { onMessage } = ctx.frame().options;
  for (const junk of [null, 'ready', 7, { type: 'ready' }, frameMessage('teapot'), frameMessage('progress', { loaded: 1, total: 0 })]) {
    onMessage(junk);
  }
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING);
  assert.equal(ctx.frame().readyFlag, false);
});

test('a frame document that never says hello is reported as missing', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.frame().options.onLoad();
  ctx.fake.advance(HAND3D_TIMING.helloMs - 1);
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING);
  ctx.fake.advance(1);
  assert.equal(ctx.bridge.state, HAND3D_STATE.ERROR);
  assert.equal(ctx.bridge.reason, HAND3D_REASON.frameMissing);
  assert.equal(ctx.fake.frames[0].destroyed, true);
  assert.equal(ctx.fake.pendingTimers(), 0);
});

test('a hello cancels the missing-frame watchdog', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.frame().options.onLoad();
  ctx.send('hello');
  ctx.fake.advance(HAND3D_TIMING.helloMs * 2);
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING, 'only the stall watchdog is left, and it is longer');
});

test('a frame document that never finishes loading times out as stalled', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.fake.advance(HAND3D_TIMING.stallMs - 1);
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING);
  ctx.fake.advance(1);
  assert.equal(ctx.bridge.state, HAND3D_STATE.ERROR);
  assert.equal(ctx.bridge.reason, HAND3D_REASON.stalled);
  assert.equal(ctx.fake.frames[0].destroyed, true);
  assert.equal(ctx.fake.pendingTimers(), 0);
});

test('an error page that fires load is detected immediately', () => {
  const ctx = createBridge({ environment: { frameDocument: false } });
  ctx.bridge.enable();
  ctx.frame().options.onLoad();
  assert.equal(ctx.bridge.state, HAND3D_STATE.ERROR);
  assert.equal(ctx.bridge.reason, HAND3D_REASON.frameMissing);
  assert.equal(ctx.fake.pendingTimers(), 0);
});

test('loading that stops making progress times out; progress keeps it alive', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.send('hello');
  ctx.fake.advance(HAND3D_TIMING.stallMs - 1_000);
  ctx.send('progress', { loaded: 1, total: 10 });
  ctx.fake.advance(HAND3D_TIMING.stallMs - 1_000);
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING, 'progress restarted the stall timer');
  ctx.fake.advance(1_000);
  assert.equal(ctx.bridge.state, HAND3D_STATE.ERROR);
  assert.equal(ctx.bridge.reason, HAND3D_REASON.stalled);
});

test('a frame error becomes a failure with its code, and retry opens a fresh frame', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.send('error', { code: 'boot', message: 'fetch failed' });
  assert.equal(ctx.bridge.state, HAND3D_STATE.ERROR);
  assert.equal(ctx.bridge.reason, HAND3D_REASON.frameError);
  assert.equal(ctx.bridge.detail, 'boot: fetch failed');
  assert.equal(ctx.fake.frames[0].destroyed, true);

  ctx.bridge.enable();
  assert.equal(ctx.bridge.state, HAND3D_STATE.LOADING);
  assert.equal(ctx.fake.frames.length, 2);
  assert.equal(ctx.bridge.reason, null);
});

test('enable is idempotent while a frame is loading or ready', () => {
  const ctx = createBridge();
  ctx.bridge.enable();
  ctx.bridge.enable();
  assert.equal(ctx.fake.frames.length, 1);
  ctx.send('hello');
  ctx.send('ready', { triangles: 1 });
  ctx.bridge.enable();
  assert.equal(ctx.fake.frames.length, 1);
  assert.equal(ctx.bridge.state, HAND3D_STATE.READY);
});

test('disable tears everything down and clears the published layout', () => {
  const ctx = createBridge();
  boot(ctx);
  ctx.send('layout', goodLayout);
  assert.deepEqual(ctx.bridge.layout, goodLayout);
  assert.deepEqual(ctx.events.layouts.at(-1), goodLayout);

  ctx.bridge.disable();
  assert.equal(ctx.bridge.state, HAND3D_STATE.IDLE);
  assert.equal(ctx.fake.frames[0].destroyed, true);
  assert.equal(ctx.bridge.layout, null);
  assert.equal(ctx.events.layouts.at(-1), null, 'the UI is told to stop using 3D geometry');
  assert.equal(ctx.fake.pendingTimers(), 0);

  ctx.bridge.render(snapshot(1));
  assert.equal(ctx.fake.frames.length, 1, 'render after disable does not reopen anything');
});

test('late messages from a closed frame are ignored, whatever their type', () => {
  const ctx = createBridge();
  boot(ctx);
  const staleHandler = ctx.frame().options.onMessage;
  ctx.bridge.disable();
  const layoutCalls = ctx.events.layouts.length;
  const stateCalls = ctx.events.states.length;

  staleHandler(frameMessage('ready', { triangles: 5 }));
  staleHandler(frameMessage('layout', goodLayout));
  staleHandler(frameMessage('camera', { name: 'top' }));
  staleHandler(frameMessage('error', { code: 'late' }));
  staleHandler(frameMessage('progress', { loaded: 1, total: 2 }));

  assert.equal(ctx.bridge.state, HAND3D_STATE.IDLE);
  assert.equal(ctx.bridge.layout, null, 'a stale layout must not steer the quiz overlay');
  assert.equal(ctx.bridge.camera, DEFAULT_CAMERA);
  assert.equal(ctx.events.layouts.length, layoutCalls);
  assert.equal(ctx.events.states.length, stateCalls);
});

test('camera: presets are validated, drag releases the preset, choosing one re-arms it', () => {
  const ctx = createBridge();
  assert.equal(ctx.bridge.setCamera('ceiling'), false);
  assert.equal(ctx.bridge.camera, DEFAULT_CAMERA);

  boot(ctx);
  assert.equal(ctx.bridge.atPreset, true);
  ctx.send('camera', { name: null });
  assert.equal(ctx.bridge.atPreset, false);
  assert.equal(ctx.bridge.camera, DEFAULT_CAMERA, 'the last preset is remembered');
  assert.equal(ctx.events.cameras.at(-1), null);

  assert.equal(ctx.bridge.setCamera('left'), true);
  assert.equal(ctx.bridge.atPreset, true);
  assert.deepEqual(ctx.frame().posted.at(-1), cameraMessage('left'));
  ctx.send('camera', { name: 'top' });
  assert.equal(ctx.bridge.camera, 'top');
  assert.equal(ctx.events.cameras.at(-1), 'top');
});

test('visibility and title reach the frame only when it can use them', () => {
  const ctx = createBridge();
  ctx.bridge.setVisible(false);
  ctx.bridge.setTitle('before open');
  assert.equal(ctx.fake.frames.length, 0);
  ctx.bridge.enable();
  assert.equal(ctx.frame().title, 'before open');
  ctx.send('hello');
  ctx.send('ready', { triangles: 1 });
  assert.deepEqual(ctx.frame().posted.at(-1), visibleMessage(false), 'a hidden scene starts hidden');
  ctx.bridge.setVisible(true);
  assert.deepEqual(ctx.frame().posted.at(-1), visibleMessage(true));
  ctx.bridge.setTitle('after');
  assert.equal(ctx.frame().title, 'after');
  ctx.bridge.setTitle('');
  assert.equal(ctx.frame().title, 'after');
});

// ------------------------------------------------------------ scene mirrors

test('MirroredRenderer calls the primary first and then every mirror', () => {
  const order = [];
  const primary = { render: snap => order.push(['primary', snap.id]) };
  const renderer = new MirroredRenderer(primary);
  renderer.attach({ render: snap => order.push(['a', snap.id]) }, { id: 0 });
  renderer.attach({ render: snap => order.push(['b', snap.id]) }, { id: 0 });
  order.length = 0;
  renderer.render({ id: 1 });
  assert.deepEqual(order, [['primary', 1], ['a', 1], ['b', 1]]);
});

test('attach brings a mirror to the current pose; detach stops delivery', () => {
  const received = [];
  const renderer = new MirroredRenderer({ render() {} });
  const mirror = { render: snap => received.push(snap.id) };
  const detach = renderer.attach(mirror, { id: 'now' });
  assert.deepEqual(received, ['now']);
  renderer.render({ id: 'later' });
  detach();
  renderer.render({ id: 'ignored' });
  assert.deepEqual(received, ['now', 'later']);
  assert.equal(renderer.detach(mirror), false);
});

test('a throwing mirror is dropped without disturbing 2D or the other mirrors', () => {
  const errors = [];
  const primaryFrames = [];
  const healthy = [];
  const renderer = new MirroredRenderer(
    { render: snap => primaryFrames.push(snap.id) },
    { onMirrorError: error => errors.push(error.message) },
  );
  renderer.attach({ render() { throw new Error('boom'); } }, { id: 0 });
  renderer.attach({ render: snap => healthy.push(snap.id) }, { id: 0 });
  assert.deepEqual(errors, ['boom']);
  renderer.render({ id: 1 });
  renderer.render({ id: 2 });
  assert.deepEqual(primaryFrames, [1, 2]);
  assert.deepEqual(healthy, [0, 1, 2]);
  assert.equal(errors.length, 1, 'the broken mirror is not called again');
});

test('MirroredRenderer validates its collaborators', () => {
  assert.throws(() => new MirroredRenderer({}), TypeError);
  assert.throws(() => new MirroredRenderer(null), TypeError);
  const renderer = new MirroredRenderer({ render() {} });
  assert.throws(() => renderer.attach({}, {}), TypeError);
  assert.throws(() => renderer.attach(null, {}), TypeError);
});

test('3D mirrors receive exactly the snapshots MotionController gives 2D', () => {
  let now = 0;
  let nextId = 0;
  const callbacks = new Map();
  const media = { matches: false, addEventListener() {}, removeEventListener() {} };
  const primaryFrames = [];
  const mirrorFrames = [];
  const renderer = new MirroredRenderer({ render: snap => primaryFrames.push(snap) });
  const controller = new MotionController(renderer, {
    now: () => now,
    requestFrame: callback => {
      const id = ++nextId;
      callbacks.set(id, callback);
      return id;
    },
    cancelFrame: id => callbacks.delete(id),
    matchMedia: () => media,
  });
  renderer.attach({ render: snap => mirrorFrames.push(snap) }, controller.snapshot());
  primaryFrames.length = 0;
  mirrorFrames.length = 0;

  controller.setFingering([1, 3], { slide: false, animate: true });
  for (let step = 0; step < 40 && callbacks.size; step += 1) {
    now += 16;
    const [[id, callback]] = [...callbacks];
    callbacks.delete(id);
    callback(now);
  }

  assert.ok(primaryFrames.length > 5, 'the press animation produced several frames');
  assert.equal(mirrorFrames.length, primaryFrames.length);
  mirrorFrames.forEach((snap, index) => assert.equal(snap, primaryFrames[index], `frame ${index} is the same snapshot`));
  const last = mirrorFrames.at(-1);
  assert.deepEqual([last.progress[1], last.progress[2], last.progress[3]], [1, 0, 1]);
  assert.equal(snapMessage(last).p.join(), '1,0,1');
  controller.destroy();
});

// ------------------------------------------------------- browser environment

function fakeBrowser({ name = '', protocol = 'https:', webgl = true } = {}) {
  const calls = { lost: 0 };
  const context = webgl ? { getExtension: () => ({ loseContext: () => { calls.lost += 1; } }) } : null;
  const doc = { createElement: () => ({ getContext: type => (type === 'webgl2' ? context : null) }) };
  const win = { name, location: { protocol, origin: 'https://example.test' } };
  return { doc, win, calls };
}

test('capability: WebGL on http(s) is fine and the probe context is released', () => {
  const browser = fakeBrowser();
  assert.deepEqual(createBrowserEnvironment(browser.doc, browser.win).capability(), { ok: true });
  assert.equal(browser.calls.lost, 1, 'the probe canvas gives its GPU context back');
});

test('capability: file://, missing WebGL, and a nested app are each refused with a reason', () => {
  const reasonOf = options => {
    const browser = fakeBrowser(options);
    return createBrowserEnvironment(browser.doc, browser.win).capability();
  };
  assert.deepEqual(reasonOf({ protocol: 'file:' }), { ok: false, reason: HAND3D_REASON.fileProtocol });
  assert.deepEqual(reasonOf({ webgl: false }), { ok: false, reason: HAND3D_REASON.noWebGL });
  assert.deepEqual(
    reasonOf({ name: HAND3D_FRAME_NAME }),
    { ok: false, reason: HAND3D_REASON.nested },
    'an app that was loaded into the 3D frame (server fallback to index.html) must not open another frame',
  );
});

test('capability: a throwing canvas is treated as no WebGL, not as a crash', () => {
  const win = { name: '', location: { protocol: 'https:' } };
  const doc = { createElement: () => ({ getContext: () => { throw new Error('blocked'); } }) };
  assert.deepEqual(createBrowserEnvironment(doc, win).capability(), { ok: false, reason: HAND3D_REASON.noWebGL });
});
