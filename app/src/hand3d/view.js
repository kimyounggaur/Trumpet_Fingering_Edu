import {
  ACESFilmicToneMapping,
  DirectionalLight,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DEFAULT_CAMERA, isCameraPreset } from './protocol.js';
import { VALVE_TRAVEL_M } from './trumpet.js';

/**
 * [camera position, look-at target] in meters, same space as the GLB anchors.
 * Framed for the scene card's 760:460 box so both hands fill it.
 */
export const CAMERA_POSES = Object.freeze({
  player: Object.freeze([[-0.264, 0.216, 0.147], [0.02, -0.04, 0.03]]),
  top: Object.freeze([[-0.062, 0.367, 0.043], [0.02, -0.045, 0.02]]),
  side: Object.freeze([[0.372, 0.101, 0.153], [0.03, -0.05, 0.01]]),
  left: Object.freeze([[-0.344, 0.073, -0.190], [-0.01, -0.055, -0.01]]),
});

const TWEEN_MS = 380;
const easeOutCubic = t => 1 - (1 - t) ** 3;

/** Back off on tall containers so both hands stay inside the frame. */
function fitDistance(aspect) {
  return Math.max(1, 1.25 / Math.max(aspect, 0.3)) ** 0.85;
}

/**
 * Renders the hand rig on demand: no frame is drawn unless the pose, the
 * camera or the container size changed, so an idle 3D view costs no battery.
 */
export function createHandView({ canvas, rig, onLayout, onCamera, devicePixelRatioCap = 2 }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, devicePixelRatioCap));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const environment = new PMREMGenerator(renderer);
  scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture;
  environment.dispose();
  const key = new DirectionalLight(0xfff3e6, 1.5);
  key.position.set(-0.3, 0.6, 0.35);
  scene.add(key, ...rig.objects);

  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  for (const object of rig.objects) {
    object.traverse(node => {
      const material = node.isMesh && !Array.isArray(node.material) ? node.material : null;
      if (!material) return;
      for (const map of [material.map, material.normalMap, material.roughnessMap]) {
        if (map) map.anisotropy = anisotropy;
      }
    });
  }

  const camera = new PerspectiveCamera(30, 1, 0.005, 5);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.14;
  controls.enablePan = false;
  // Wheel and pinch stay with the page; presets handle framing.
  controls.enableZoom = false;
  controls.rotateSpeed = 0.75;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.62;

  const state = {
    preset: DEFAULT_CAMERA,
    reduced: false,
    visible: true,
    frame: 0,
    tween: null,
    width: 0,
    height: 0,
    lastLayout: null,
    atPreset: true,
    contextLost: null,
    destroyed: false,
  };

  function presetPose(name) {
    const [position, target] = CAMERA_POSES[name];
    const k = fitDistance(camera.aspect);
    const t = new Vector3(...target);
    return { position: new Vector3(...position).sub(t).multiplyScalar(k).add(t), target: t };
  }

  function requestRender() {
    if (state.destroyed || !state.visible || state.frame) return;
    state.frame = requestAnimationFrame(draw);
  }

  function setCamera(name, { animate = true, notify = false } = {}) {
    if (!isCameraPreset(name)) return;
    state.preset = name;
    const to = presetPose(name);
    if (!animate || state.reduced) {
      camera.position.copy(to.position);
      controls.target.copy(to.target);
      controls.update();
      state.tween = null;
    } else {
      state.tween = {
        startedAt: performance.now(),
        fromPosition: camera.position.clone(),
        fromTarget: controls.target.clone(),
        to,
      };
    }
    state.atPreset = true;
    if (notify) onCamera?.(name);
    requestRender();
  }

  function advanceTween(now) {
    const tween = state.tween;
    if (!tween) return false;
    const t = Math.min(1, (now - tween.startedAt) / TWEEN_MS);
    const eased = easeOutCubic(t);
    camera.position.lerpVectors(tween.fromPosition, tween.to.position, eased);
    controls.target.lerpVectors(tween.fromTarget, tween.to.target, eased);
    if (t >= 1) state.tween = null;
    return true;
  }

  const projected = new Vector3();
  function toCss(point) {
    projected.copy(point).project(camera);
    return [(projected.x * 0.5 + 0.5) * state.width, (-projected.y * 0.5 + 0.5) * state.height];
  }

  /** Where the (resting) valve caps are on screen, for the quiz overlay. */
  function measureLayout() {
    camera.updateMatrixWorld();
    const centers = {};
    const travel = {};
    for (const valve of [1, 2, 3]) {
      const top = rig.anchors.valveTops[valve];
      const a = toCss(top);
      const b = toCss(top.clone().add(new Vector3(0, -VALVE_TRAVEL_M, 0)));
      centers[valve] = a;
      travel[valve] = [b[0] - a[0], b[1] - a[1]];
    }
    return { centers, travel };
  }

  function layoutChanged(next, previous) {
    if (!previous) return true;
    return [1, 2, 3].some(valve => [0, 1].some(axis => (
      Math.abs(next.centers[valve][axis] - previous.centers[valve][axis]) > 0.5
      || Math.abs(next.travel[valve][axis] - previous.travel[valve][axis]) > 0.5
    )));
  }

  function emitLayout() {
    if (!onLayout || !state.width || !state.height) return;
    const next = measureLayout();
    if (!layoutChanged(next, state.lastLayout)) return;
    state.lastLayout = next;
    onLayout(next);
  }

  function draw(now) {
    state.frame = 0;
    if (state.destroyed || !state.visible) return;
    const tweening = advanceTween(now);
    const moved = controls.update();
    renderer.render(scene, camera);
    emitLayout();
    if (moved || tweening || state.tween) requestRender();
  }

  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    if (width === state.width && height === state.height) return;
    state.width = width;
    state.height = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Re-frame the active preset for the new aspect, unless the user orbited.
    if (state.atPreset) setCamera(state.preset, { animate: false });
    state.lastLayout = null;
    requestRender();
  }

  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);
  globalThis.addEventListener('resize', resize);

  // A drag leaves the preset: tell the app so its chip is not left selected.
  controls.addEventListener('start', () => {
    state.tween = null;
    if (state.atPreset) {
      state.atPreset = false;
      onCamera?.(null);
    }
  });
  controls.addEventListener('change', requestRender);

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    state.contextLost?.();
  });

  resize();
  setCamera(DEFAULT_CAMERA, { animate: false });

  return {
    renderer,
    camera,
    scene,
    setCamera,
    requestRender,
    setReduced(reduced) {
      state.reduced = reduced === true;
      controls.enableDamping = !state.reduced;
    },
    setVisible(visible) {
      state.visible = visible === true;
      if (state.visible) requestRender();
    },
    /** True while a camera preset change is still animating (always false with reduced motion). */
    isTweening() {
      return state.tween !== null;
    },
    isVisible() {
      return state.visible;
    },
    onContextLost(handler) {
      state.contextLost = handler;
    },
    /** Pixel size of the drawing surface, for diagnostics. */
    surface() {
      return { width: state.width, height: state.height, pixelRatio: renderer.getPixelRatio() };
    },
    measureLayout,
    renderNow() {
      draw(performance.now());
    },
    destroy() {
      state.destroyed = true;
      cancelAnimationFrame(state.frame);
      resizeObserver?.disconnect();
      globalThis.removeEventListener('resize', resize);
      controls.dispose();
      rig.dispose();
      renderer.dispose();
    },
  };
}
