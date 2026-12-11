/**
 * Message contract between the app page and the isolated 3D hand frame.
 *
 * The app page keeps ownership of timing (MotionController). The frame is a
 * pure renderer: it receives the progress values the 2D scene already uses and
 * maps them onto the GLB clip times. This module is shared by both bundles, so
 * it must stay free of DOM and three.js imports.
 */

export const PROTOCOL = 'trumpet-hand3d/1';

export const CAMERA_PRESETS = Object.freeze(['player', 'top', 'side', 'left']);
export const DEFAULT_CAMERA = 'player';

export const CAMERA_LABELS = Object.freeze({
  player: '연주자 시점',
  top: '위에서',
  side: '오른쪽',
  left: '왼손 쪽',
});

/** Relative to the app page; the build writes the frame next to its assets. */
export const FRAME_URL = '3d/hand3d.html';

const clamp01 = value => Math.max(0, Math.min(1, Number(value) || 0));
const isObject = value => value !== null && typeof value === 'object';
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function isCameraPreset(name) {
  return CAMERA_PRESETS.includes(name);
}

/** Parent -> frame: one MotionController snapshot, reduced to what 3D needs. */
export function snapMessage(snapshot) {
  const progress = snapshot?.progress ?? {};
  const targets = snapshot?.targets ?? {};
  return {
    protocol: PROTOCOL,
    type: 'snap',
    p: [clamp01(progress[1]), clamp01(progress[2]), clamp01(progress[3])],
    s: clamp01(snapshot?.slideProgress),
    on: [targets[1] === true, targets[2] === true, targets[3] === true],
    reduced: snapshot?.reducedMotion === true,
  };
}

export function sameSnap(a, b) {
  if (!a || !b) return false;
  return a.s === b.s
    && a.reduced === b.reduced
    && a.p.every((value, index) => value === b.p[index])
    && a.on.every((value, index) => value === b.on[index]);
}

export function cameraMessage(name) {
  return { protocol: PROTOCOL, type: 'camera', name };
}

export function visibleMessage(on) {
  return { protocol: PROTOCOL, type: 'visible', on: on === true };
}

function readPoint(value) {
  return Array.isArray(value) && value.length === 2 && value.every(finite)
    ? [value[0], value[1]]
    : null;
}

function readLayout(data) {
  const centers = {};
  const travel = {};
  for (const valve of [1, 2, 3]) {
    const center = readPoint(data.centers?.[valve]);
    const vector = readPoint(data.travel?.[valve]);
    if (!center || !vector) return null;
    centers[valve] = center;
    travel[valve] = vector;
  }
  return { centers, travel };
}

/** Frame -> parent messages are untrusted input: validate before use. */
export function readFrameMessage(data) {
  if (!isObject(data) || data.protocol !== PROTOCOL || typeof data.type !== 'string') return null;
  switch (data.type) {
    case 'hello':
      return { type: 'hello' };
    case 'progress':
      return finite(data.loaded) && finite(data.total) && data.total > 0
        ? { type: 'progress', loaded: Math.max(0, data.loaded), total: data.total }
        : null;
    case 'ready':
      return { type: 'ready', triangles: finite(data.triangles) ? data.triangles : 0 };
    case 'error':
      return {
        type: 'error',
        code: typeof data.code === 'string' ? data.code.slice(0, 40) : 'unknown',
        message: typeof data.message === 'string' ? data.message.slice(0, 200) : '',
      };
    case 'layout': {
      const layout = readLayout(data);
      return layout ? { type: 'layout', ...layout } : null;
    }
    case 'camera':
      return { type: 'camera', name: isCameraPreset(data.name) ? data.name : null };
    default:
      return null;
  }
}

/** Parent -> frame messages are validated by the frame with the same rules. */
export function readParentMessage(data) {
  if (!isObject(data) || data.protocol !== PROTOCOL || typeof data.type !== 'string') return null;
  switch (data.type) {
    case 'snap':
      if (!Array.isArray(data.p) || data.p.length !== 3 || !Array.isArray(data.on) || data.on.length !== 3) return null;
      return {
        type: 'snap',
        p: data.p.map(clamp01),
        s: clamp01(data.s),
        on: data.on.map(value => value === true),
        reduced: data.reduced === true,
      };
    case 'camera':
      return isCameraPreset(data.name) ? { type: 'camera', name: data.name } : null;
    case 'visible':
      return { type: 'visible', on: data.on === true };
    default:
      return null;
  }
}
