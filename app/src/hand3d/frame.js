import { FileLoader, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DEFAULT_CAMERA, PROTOCOL, readParentMessage } from './protocol.js';
import { createHandRig } from './rig.js';
import { MeshoptDecoder } from './vendor/meshopt-decoder.js';
import { createHandView } from './view.js';

/** Entry of the isolated 3D frame (built to 3d/hand3d.js, loaded by hand3d.html). */

const MODELS = Object.freeze({
  right: 'trumpet_right_hand_web.glb',
  left: 'trumpet_left_hand_web.glb',
});
/** Both hands wear the same pictures. */
const PICTURES = Object.freeze({
  skinColor: 'skin_color_2k.webp',
  skinNormal: 'skin_normal_2k.webp',
  skinSurface: 'skin_surface_2k.webp',
  nailColor: 'nail_color.webp',
  nailNormal: 'nail_normal.webp',
});
// Shipped file sizes, filled in by the build: used for the progress bar until the server reports a length.
const SHIPPED_BYTES = typeof __HAND3D_BYTES__ === 'undefined' ? {} : __HAND3D_BYTES__;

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

async function toTexture(blob, { srgb }) {
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const texture = new Texture(image);
  texture.flipY = false; // Same corner as the GLB texture coordinates.
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Downloads both hands and their pictures, reporting one combined progress. */
async function loadHands() {
  const files = [...Object.values(MODELS), ...Object.values(PICTURES)];
  const loaded = Object.fromEntries(files.map(name => [name, 0]));
  const total = Object.fromEntries(files.map(name => [name, SHIPPED_BYTES[name] ?? 0]));
  const sum = counts => Object.values(counts).reduce((a, b) => a + b, 0);
  let lastSent = 0;
  let lastAt = 0;

  const report = (name, event) => {
    loaded[name] = event.loaded;
    // A compressed response reports its packed length; the shipped size is the safer total then.
    if (event.total > 0 && event.total >= event.loaded) total[name] = event.total;
    const done = sum(loaded);
    const whole = Math.max(sum(total), 1);
    const now = performance.now();
    if (done - lastSent < whole * 0.01 && now - lastAt < 150) return;
    lastSent = done;
    lastAt = now;
    send({ type: 'progress', loaded: Math.min(done, whole), total: whole });
  };
  const fetchFile = (name, responseType) => new Promise((resolve, reject) => {
    const loader = new FileLoader();
    loader.setResponseType(responseType);
    loader.load(name, resolve, event => report(name, event), reject);
  });

  const gltf = new GLTFLoader();
  gltf.setMeshoptDecoder(MeshoptDecoder);
  const model = async name => gltf.parseAsync(await fetchFile(name, 'arraybuffer'), '');
  const picture = async key => toTexture(await fetchFile(PICTURES[key], 'blob'), { srgb: key.endsWith('Color') });

  const keys = Object.keys(PICTURES);
  const [right, left, ...pictures] = await Promise.all([model(MODELS.right), model(MODELS.left), ...keys.map(picture)]);
  return { right, left, textures: Object.fromEntries(keys.map((key, index) => [key, pictures[index]])) };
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

  const { right, left, textures } = await loadHands();
  rig = createHandRig({ right, left });
  const created = createHandView({
    canvas,
    rig,
    textures,
    onLayout: ({ centers, travel }) => send({ type: 'layout', centers, travel }),
    onCamera: name => send({ type: 'camera', name }),
  });
  await created.prepare();
  view = created;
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
