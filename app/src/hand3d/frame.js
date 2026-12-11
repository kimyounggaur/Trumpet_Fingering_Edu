import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DEFAULT_CAMERA, PROTOCOL, readParentMessage } from './protocol.js';
import { createHandRig } from './rig.js';
import { createHandView } from './view.js';

/** Entry of the isolated 3D frame (built to 3d/hand3d.js, loaded by hand3d.html). */

const ASSETS = Object.freeze({
  right: 'trumpet_right_hand_web.glb',
  left: 'trumpet_left_hand_web.glb',
});
// Shipped file sizes: used for the progress bar until the server reports a length.
const EXPECTED_BYTES = Object.freeze({ right: 3787540, left: 3756516 });

const parentWindow = window.parent !== window ? window.parent : null;
let failed = false;

function send(message) {
  if (!parentWindow) return;
  parentWindow.postMessage({ protocol: PROTOCOL, ...message }, location.origin);
}

function fail(code, error) {
  if (failed) return;
  failed = true;
  const message = String(error?.message ?? error ?? '');
  send({ type: 'error', code, message });
  const note = document.getElementById('hand3d-note');
  if (note) {
    note.hidden = false;
    note.textContent = `3D 손을 표시하지 못했습니다 (${code}).`;
  }
}

window.addEventListener('error', event => fail('runtime', event.error ?? event.message));
window.addEventListener('unhandledrejection', event => fail('runtime', event.reason));

function loadModels() {
  const loader = new GLTFLoader();
  const loaded = { right: 0, left: 0 };
  const total = { ...EXPECTED_BYTES };
  let lastSent = 0;
  let lastAt = 0;

  const report = (key, event) => {
    loaded[key] = event.loaded;
    if (event.total > 0) total[key] = event.total;
    const sum = loaded.right + loaded.left;
    const whole = total.right + total.left;
    const now = performance.now();
    if (sum - lastSent < whole * 0.01 && now - lastAt < 150) return;
    lastSent = sum;
    lastAt = now;
    send({ type: 'progress', loaded: Math.min(sum, whole), total: whole });
  };

  const load = key => new Promise((resolve, reject) => {
    loader.load(ASSETS[key], resolve, event => report(key, event), reject);
  });
  return Promise.all([load('right'), load('left')]);
}

async function boot() {
  const canvas = document.getElementById('hand3d-canvas');
  const pending = { snap: null, camera: null, visible: true };
  let view = null;
  let rig = null;

  const handle = message => {
    if (!view) {
      if (message.type === 'snap') pending.snap = message;
      else if (message.type === 'camera') pending.camera = message.name;
      else if (message.type === 'visible') pending.visible = message.on;
      return;
    }
    if (message.type === 'snap') {
      view.setReduced(message.reduced);
      if (rig.setProgress(message.p, message.s)) view.requestRender();
    } else if (message.type === 'camera') {
      view.setCamera(message.name);
    } else if (message.type === 'visible') {
      view.setVisible(message.on);
    }
  };

  window.addEventListener('message', event => {
    if (event.source !== parentWindow || event.origin !== location.origin) return;
    const message = readParentMessage(event.data);
    if (message) handle(message);
  });
  send({ type: 'hello' });

  // Dragging the scene moves keyboard focus into this frame, which would silence
  // the app's number shortcuts. Hand it back to the app page when the pointer ends.
  const returnFocus = () => {
    try {
      parentWindow?.focus();
    } catch {
      // Nothing to hand back to.
    }
  };
  canvas.addEventListener('pointerup', returnFocus);
  canvas.addEventListener('pointercancel', returnFocus);

  const [right, left] = await loadModels();
  rig = createHandRig({ right, left });
  view = createHandView({
    canvas,
    rig,
    onLayout: ({ centers, travel }) => send({ type: 'layout', centers, travel }),
    onCamera: name => send({ type: 'camera', name }),
  });
  view.onContextLost(() => fail('context-lost', 'WebGL context lost'));

  view.setCamera(pending.camera ?? DEFAULT_CAMERA, { animate: false });
  view.setVisible(pending.visible);
  if (pending.snap) {
    view.setReduced(pending.snap.reduced);
    rig.setProgress(pending.snap.p, pending.snap.s);
  }
  view.renderNow();

  // Read-only hooks for the QA scripts; the app page never uses them.
  window.__hand3d = {
    rig,
    view,
    triangles: rig.triangles,
    setProgress(progress, slide = 0) {
      rig.setProgress(progress, slide);
      view.renderNow();
    },
  };
  send({ type: 'ready', triangles: rig.triangles });
}

boot().catch(error => fail('boot', error));
