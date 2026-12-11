import {
  DEFAULT_CAMERA,
  FRAME_URL,
  cameraMessage,
  isCameraPreset,
  readFrameMessage,
  sameSnap,
  snapMessage,
  visibleMessage,
} from './hand3d/protocol.js';

/**
 * App-side owner of the optional 3D hand view.
 *
 * The 3D renderer lives in a same-origin iframe (3d/hand3d.html) so the
 * single-file app keeps its size budget and strict CSP. This bridge:
 *   - opens and closes that frame on demand,
 *   - mirrors MotionController snapshots into it (it is a scene "mirror":
 *     anything with render(snapshot)),
 *   - turns failures into a reason the UI can explain, never an exception.
 *
 * Timing is never duplicated here: the frame only receives progress values.
 */

export const HAND3D_STATE = Object.freeze({
  IDLE: 'idle',
  LOADING: 'loading',
  READY: 'ready',
  ERROR: 'error',
});

/** Name of the frame element's browsing context; an app that finds itself in it must stay 2D. */
export const HAND3D_FRAME_NAME = 'trumpet-hand3d-frame';

export const HAND3D_REASON = Object.freeze({
  nested: 'nested-frame',
  fileProtocol: 'file-protocol',
  noWebGL: 'no-webgl',
  frameMissing: 'frame-missing',
  stalled: 'load-stalled',
  frameError: 'frame-error',
});

export const HAND3D_TIMING = Object.freeze({
  /** After the frame document loaded, how long to wait for its first message. */
  helloMs: 8000,
  /** Without any download progress for this long, loading is considered stuck. */
  stallMs: 25000,
});

export function createBrowserEnvironment(doc = document, win = window) {
  return {
    capability() {
      // A server that answers the frame URL with the app itself (single-page
      // fallback) would otherwise nest the app, and its 3D view, without end.
      if (win.name === HAND3D_FRAME_NAME) return { ok: false, reason: HAND3D_REASON.nested };
      if (win.location.protocol === 'file:') return { ok: false, reason: HAND3D_REASON.fileProtocol };
      try {
        const canvas = doc.createElement('canvas');
        const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        if (!context) return { ok: false, reason: HAND3D_REASON.noWebGL };
        context.getExtension('WEBGL_lose_context')?.loseContext();
        return { ok: true };
      } catch {
        return { ok: false, reason: HAND3D_REASON.noWebGL };
      }
    },
    createFrame({ url, host, title, onMessage, onLoad }) {
      const element = doc.createElement('iframe');
      element.className = 'hand3d-frame';
      element.name = HAND3D_FRAME_NAME;
      element.title = title;
      element.tabIndex = -1;
      element.setAttribute('referrerpolicy', 'no-referrer');
      const listener = event => {
        if (event.source !== element.contentWindow || event.origin !== win.location.origin) return;
        onMessage(event.data);
      };
      win.addEventListener('message', listener);
      element.addEventListener('load', onLoad);
      element.src = url;
      host.append(element);
      return {
        element,
        post(message) {
          element.contentWindow?.postMessage(message, win.location.origin);
        },
        setTitle(text) {
          element.title = text;
        },
        setReady(ready) {
          element.classList.toggle('is-ready', ready);
        },
        /** true: the frame document is ours; false: a 404/blank page loaded. */
        hasFrameDocument() {
          try {
            return Boolean(element.contentDocument?.getElementById('hand3d-canvas'));
          } catch {
            return undefined;
          }
        },
        destroy() {
          win.removeEventListener('message', listener);
          element.removeEventListener('load', onLoad);
          element.remove();
        },
      };
    },
    setTimeout: (callback, ms) => win.setTimeout(callback, ms),
    clearTimeout: handle => win.clearTimeout(handle),
  };
}

export class Hand3DBridge {
  constructor({
    host,
    env = createBrowserEnvironment(),
    frameUrl = FRAME_URL,
    timing = HAND3D_TIMING,
    title = '3D 손 모션 장면',
    onState,
    onLayout,
    onCamera,
  } = {}) {
    this.host = host;
    this.env = env;
    this.frameUrl = frameUrl;
    this.timing = timing;
    this.title = title;
    this.handlers = { onState, onLayout, onCamera };

    this.state = HAND3D_STATE.IDLE;
    this.reason = null;
    this.detail = '';
    this.progress = null;
    this.camera = DEFAULT_CAMERA;
    this.atPreset = true;
    this.layout = null;
    this.triangles = 0;

    this._frame = null;
    this._helloSeen = false;
    this._helloTimer = null;
    this._stallTimer = null;
    this._lastSnapshot = null;
    this._lastPosted = null;
    this._visible = true;
  }

  isActive() {
    return this.state === HAND3D_STATE.LOADING || this.state === HAND3D_STATE.READY;
  }

  /** Opens the frame. Resolves nothing: observe progress through onState. */
  enable() {
    if (this.isActive()) return this.state;

    const capability = this.env.capability();
    if (!capability.ok) {
      this._fail(capability.reason);
      return this.state;
    }

    this._helloSeen = false;
    this._lastPosted = null;
    this.progress = null;
    this.reason = null;
    this.detail = '';
    this._frame = this.env.createFrame({
      url: this.frameUrl,
      host: this.host,
      title: this.title,
      onMessage: data => this._onMessage(data),
      onLoad: () => this._onFrameLoad(),
    });
    // Covers a frame document that never finishes loading; hello/progress re-arm it.
    this._armStallTimer();
    this._setState(HAND3D_STATE.LOADING);
    return this.state;
  }

  disable() {
    this._teardown();
    this.reason = null;
    this.detail = '';
    this.progress = null;
    this._setState(HAND3D_STATE.IDLE);
  }

  destroy() {
    this._teardown();
    this.state = HAND3D_STATE.IDLE;
  }

  /** Scene mirror contract: called with every MotionController snapshot. */
  render(snapshot) {
    this._lastSnapshot = snapshot;
    if (this.state !== HAND3D_STATE.READY) return;
    const message = snapMessage(snapshot);
    if (sameSnap(message, this._lastPosted)) return;
    this._lastPosted = message;
    this._frame.post(message);
  }

  setCamera(name) {
    if (!isCameraPreset(name)) return false;
    this.camera = name;
    this.atPreset = true;
    if (this.state === HAND3D_STATE.READY) this._frame.post(cameraMessage(name));
    return true;
  }

  setVisible(visible) {
    this._visible = visible === true;
    if (this.state === HAND3D_STATE.READY) this._frame.post(visibleMessage(this._visible));
  }

  setTitle(text) {
    if (typeof text !== 'string' || !text) return;
    this.title = text;
    this._frame?.setTitle(text);
  }

  _setState(state) {
    this.state = state;
    this.handlers.onState?.({
      state,
      reason: this.reason,
      detail: this.detail,
      progress: this.progress,
    });
  }

  _teardown() {
    this._clearTimers();
    this._frame?.destroy();
    this._frame = null;
    this._lastPosted = null;
    if (this.layout) {
      this.layout = null;
      this.handlers.onLayout?.(null);
    }
  }

  _clearTimers() {
    if (this._helloTimer !== null) this.env.clearTimeout(this._helloTimer);
    if (this._stallTimer !== null) this.env.clearTimeout(this._stallTimer);
    this._helloTimer = null;
    this._stallTimer = null;
  }

  _armStallTimer() {
    if (this._stallTimer !== null) this.env.clearTimeout(this._stallTimer);
    this._stallTimer = this.env.setTimeout(() => this._fail(HAND3D_REASON.stalled), this.timing.stallMs);
  }

  _fail(reason, detail = '') {
    this._teardown();
    this.reason = reason;
    this.detail = detail;
    this.progress = null;
    this._setState(HAND3D_STATE.ERROR);
  }

  _onFrameLoad() {
    if (this.state !== HAND3D_STATE.LOADING || this._helloSeen) return;
    // A 404 page also fires "load"; our own document has the canvas.
    if (this._frame?.hasFrameDocument?.() === false) {
      this._fail(HAND3D_REASON.frameMissing);
      return;
    }
    this._helloTimer = this.env.setTimeout(
      () => this._fail(HAND3D_REASON.frameMissing),
      this.timing.helloMs,
    );
  }

  _onMessage(data) {
    if (this.state !== HAND3D_STATE.LOADING && this.state !== HAND3D_STATE.READY) return;
    const message = readFrameMessage(data);
    if (!message) return;

    if (message.type === 'hello') {
      this._helloSeen = true;
      if (this._helloTimer !== null) this.env.clearTimeout(this._helloTimer);
      this._helloTimer = null;
      if (this.state === HAND3D_STATE.LOADING) this._armStallTimer();
    } else if (message.type === 'progress') {
      if (this.state !== HAND3D_STATE.LOADING) return;
      this.progress = { loaded: message.loaded, total: message.total };
      this._armStallTimer();
      this._setState(HAND3D_STATE.LOADING);
    } else if (message.type === 'ready') {
      if (this.state !== HAND3D_STATE.LOADING) return;
      this._clearTimers();
      this.triangles = message.triangles;
      this.progress = { loaded: 1, total: 1 };
      this._frame.setReady(true);
      this._frame.post(cameraMessage(this.camera));
      this._frame.post(visibleMessage(this._visible));
      this._setState(HAND3D_STATE.READY);
      // Bring the frame to the current pose right away.
      if (this._lastSnapshot) this.render(this._lastSnapshot);
    } else if (message.type === 'error') {
      this._fail(HAND3D_REASON.frameError, `${message.code}${message.message ? `: ${message.message}` : ''}`);
    } else if (message.type === 'layout') {
      this.layout = { centers: message.centers, travel: message.travel };
      this.handlers.onLayout?.(this.layout);
    } else if (message.type === 'camera') {
      this.atPreset = message.name !== null;
      if (message.name) this.camera = message.name;
      this.handlers.onCamera?.(message.name);
    }
  }
}
