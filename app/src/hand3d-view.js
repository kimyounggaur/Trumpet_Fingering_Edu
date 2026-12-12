import { CAMERA_LABELS, DEFAULT_CAMERA, isCameraPreset } from './hand3d/protocol.js';
import { HAND3D_REASON, HAND3D_STATE, Hand3DBridge } from './hand3d-bridge.js';

/**
 * Wires the 3D hand view into the scene card: the 2D/3D switch, the
 * camera chips, the loading and failure notices, and the learner's saved
 * choice. The 2D SVG scene stays underneath and is always the fallback.
 */

const VIEW_KEY = 'trumpet-fingering-view-v1';
const VIEW_VERSION = 1;
const HINT_MS = 4200;
/**
 * The view a first visit opens in, unless the page says otherwise (see firstVisitMode).
 * 2D stays the fallback whenever 3D cannot show.
 */
export const DEFAULT_MODE = '3d';

const FAILURE_TEXT = Object.freeze({
  [HAND3D_REASON.nested]: '3D 손 파일 대신 앱 화면이 열렸어요. 2D 장면으로 계속 볼 수 있습니다.',
  [HAND3D_REASON.fileProtocol]: '3D 손은 웹 주소로 열었을 때만 쓸 수 있어요. 2D 장면으로 계속 볼 수 있습니다.',
  [HAND3D_REASON.noWebGL]: '이 기기에서는 3D(WebGL)를 쓸 수 없어요. 2D 장면으로 계속 볼 수 있습니다.',
  [HAND3D_REASON.frameMissing]: '3D 손 파일을 찾지 못했어요. 2D 장면으로 돌아왔습니다.',
  [HAND3D_REASON.stalled]: '3D 손을 불러오는 데 너무 오래 걸려 2D 장면으로 돌아왔어요. 연결을 확인하고 다시 눌러 보세요.',
  [HAND3D_REASON.frameError]: '3D 손을 표시하는 중 문제가 생겨 2D 장면으로 돌아왔어요.',
});

/** The saved view record, or null when nothing valid is saved. */
function readStored(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(VIEW_KEY) ?? 'null');
    return saved && saved.version === VIEW_VERSION ? saved : null;
  } catch {
    return null;
  }
}

export function loadPreference(storage, defaultMode = DEFAULT_MODE) {
  const saved = readStored(storage);
  return {
    mode: saved?.mode === '2d' || saved?.mode === '3d' ? saved.mode : defaultMode,
    camera: isCameraPreset(saved?.camera) ? saved.camera : DEFAULT_CAMERA,
  };
}

/**
 * The view a first visit opens in. The deployed page sits next to the 3D files and opens in 3D;
 * the single-file page has none and sets `<meta name="hand3d-default" content="2d">`.
 */
function firstVisitMode(doc) {
  return doc.querySelector('meta[name="hand3d-default"]')?.getAttribute('content') === '2d' ? '2d' : DEFAULT_MODE;
}

/** Writes only the fields in `patch`, so a camera change never records a mode. */
function savePreference(storage, patch) {
  try {
    storage?.setItem(VIEW_KEY, JSON.stringify({ ...readStored(storage), version: VIEW_VERSION, ...patch }));
  } catch {
    // Storage can be denied (private modes, file://); the choice just is not kept.
  }
}

export function createHand3DView({
  document: doc = document,
  scene,
  ui,
  storage = globalThis.localStorage,
  bridgeOptions = {},
}) {
  const wrapper = doc.querySelector('#scene-wrapper');
  const toggle = doc.querySelector('#view-toggle');
  const chips = doc.querySelector('#camera-chips');
  const status = doc.querySelector('#hand3d-status');
  const preference = loadPreference(storage, firstVisitMode(doc));
  let hintTimer = null;
  let visibilityObserver = null;
  // True while a 3D view the learner asked for is loading; it is saved once it shows.
  let rememberWhenReady = false;

  function showStatus(text, { error = false } = {}) {
    clearTimeout(hintTimer);
    status.textContent = text;
    status.classList.toggle('is-error', error);
    status.hidden = false;
  }

  function hideStatus() {
    clearTimeout(hintTimer);
    status.hidden = true;
    status.textContent = '';
    status.classList.remove('is-error');
  }

  function showHint() {
    showStatus('화면을 끌어서 손을 돌려 볼 수 있어요.');
    hintTimer = setTimeout(hideStatus, HINT_MS);
  }

  function syncToggle(active) {
    for (const button of toggle.querySelectorAll('[data-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.view === (active ? '3d' : '2d')));
    }
  }

  function syncChips(name) {
    for (const button of chips.querySelectorAll('[data-camera]')) {
      button.setAttribute('aria-pressed', String(button.dataset.camera === name));
    }
  }

  const bridge = new Hand3DBridge({
    host: wrapper,
    onState: handleState,
    onLayout: () => ui.positionValveOverlay(),
    onCamera: name => {
      syncChips(name);
      if (name === null && !status.classList.contains('is-error')) hideStatus();
    },
    ...bridgeOptions,
  });

  function handleState({ state, reason, detail, progress }) {
    const ready = state === HAND3D_STATE.READY;
    wrapper.classList.toggle('is-3d', ready);
    chips.hidden = !ready;
    syncToggle(state === HAND3D_STATE.LOADING || ready);

    if (state === HAND3D_STATE.LOADING) {
      const percent = progress ? Math.floor((100 * progress.loaded) / progress.total) : 0;
      showStatus(`3D 손을 불러오는 중… ${percent}%`);
    } else if (ready) {
      if (rememberWhenReady) {
        rememberWhenReady = false;
        preference.mode = '3d';
        savePreference(storage, { mode: '3d' });
      }
      syncChips(bridge.atPreset ? bridge.camera : null);
      showHint();
      ui.announce('3D 손 장면입니다. 시점 버튼으로 각도를 바꾸거나 장면을 끌어서 돌릴 수 있습니다.');
    } else if (state === HAND3D_STATE.ERROR) {
      // A failure leaves the saved choice alone, so the next visit tries 3D again.
      rememberWhenReady = false;
      scene.detachMirror(bridge);
      const message = FAILURE_TEXT[reason] ?? FAILURE_TEXT[HAND3D_REASON.frameError];
      showStatus(message, { error: true });
      ui.announce(message);
      if (detail) console.warn(`3D hand view: ${reason} ${detail}`);
    } else {
      hideStatus();
    }
    ui.positionValveOverlay();
  }

  ui.setValveOverlayProvider(() => (bridge.state === HAND3D_STATE.READY ? bridge.layout : null));
  ui.onSceneText = (title, description) => {
    bridge.setTitle(`3D 손 모션 장면. ${title}. ${description}`);
  };

  if (typeof globalThis.IntersectionObserver === 'function') {
    // Nothing is drawn while the scene is scrolled out of view.
    visibilityObserver = new IntersectionObserver(entries => {
      bridge.setVisible(entries.at(-1).isIntersecting);
    });
    visibilityObserver.observe(wrapper);
  }

  function setMode(mode, { silent = false } = {}) {
    if (mode === '3d') {
      if (bridge.isActive()) return;
      scene.attachMirror(bridge);
      bridge.setCamera(preference.camera);
      // Only a 3D view the learner picks is saved, and only once it shows. A silent (startup)
      // open is the default, not a choice, so it saves nothing.
      rememberWhenReady = !silent;
      if (!silent) ui.announce('3D 손 장면을 불러옵니다.');
      bridge.enable();
    } else {
      const wasActive = bridge.isActive();
      rememberWhenReady = false;
      bridge.disable();
      scene.detachMirror(bridge);
      preference.mode = '2d';
      savePreference(storage, { mode: '2d' });
      if (wasActive && !silent) ui.announce('2D 장면으로 돌아왔습니다.');
    }
  }

  function setCamera(name) {
    if (!isCameraPreset(name)) return;
    preference.camera = name;
    savePreference(storage, { camera: name });
    bridge.setCamera(name);
    syncChips(name);
    ui.announce(`${CAMERA_LABELS[name]} 시점입니다.`);
  }

  return Object.freeze({
    bridge,
    setMode,
    setCamera,
    /**
     * Opens 3D at startup: by default, or because the learner left it on. It stays quiet,
     * with 2D on screen, when data saving is on or this device cannot draw 3D.
     */
    restore() {
      if (preference.mode !== '3d') return;
      const saveData = globalThis.navigator?.connection?.saveData === true;
      if (saveData || !bridge.env.capability().ok) return;
      setMode('3d', { silent: true });
    },
    destroy() {
      clearTimeout(hintTimer);
      visibilityObserver?.disconnect();
      bridge.destroy();
    },
  });
}
