import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { QUALITY_STEPS, createHandLook } from './look.js';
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
/** Frames slower than this (about 24 per second) mean the device needs a lighter picture. */
const SLOW_FRAME_MS = 42;
/** Far too slow: skip a quality step to get there sooner. */
const VERY_SLOW_FRAME_MS = 110;
const SLOW_SAMPLE = 6;
/** A frame asked for this soon after the last one belongs to the same movement. */
const SAME_MOVEMENT_MS = 40;
const easeOutCubic = t => 1 - (1 - t) ** 3;

/** Back off on tall containers so both hands stay inside the frame. */
function fitDistance(aspect) {
  return Math.max(1, 1.25 / Math.max(aspect, 0.3)) ** 0.85;
}

/**
 * Renders the hand rig on demand: no frame is drawn unless the pose, the
 * camera or the container size changed, so an idle 3D view costs no battery.
 */
export function createHandView({ canvas, rig, textures, onLayout, onCamera }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const pixelRatioFor = step => Math.min(globalThis.devicePixelRatio || 1, step.pixelRatio);
  renderer.setPixelRatio(pixelRatioFor(QUALITY_STEPS[0]));

  const scene = new Scene();
  scene.add(...rig.objects);
  const look = createHandLook({ renderer, scene, rig, textures });
  // A driver that rejects the skin shader still gets hands, in stock materials.
  renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
    console.warn('3D hand shader failed', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertexShader), gl.getShaderInfoLog(fragmentShader));
    look.usePlainMaterials();
    requestRender();
  };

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
    prepared: false,
    requestedAt: 0,
    drawStartedAt: 0,
    drawEndedAt: 0,
    frameTimes: [],
  };

  function presetPose(name) {
    const [position, target] = CAMERA_POSES[name];
    const k = fitDistance(camera.aspect);
    const t = new Vector3(...target);
    return { position: new Vector3(...position).sub(t).multiplyScalar(k).add(t), target: t };
  }

  function requestRender() {
    if (state.destroyed || !state.visible || !state.prepared || state.frame) return;
    state.requestedAt = performance.now();
    state.frame = requestAnimationFrame(now => draw(now, true));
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

  function setQuality(index) {
    const step = look.setQuality(index);
    renderer.setPixelRatio(pixelRatioFor(step));
    if (state.width && state.height) renderer.setSize(state.width, state.height, false);
    state.frameTimes = [];
    state.drawStartedAt = 0;
    requestRender();
  }

  /** Steps the picture down when the frames of a movement stay slow. */
  function watchFrameTime(now) {
    const previous = state.drawStartedAt;
    state.drawStartedAt = now;
    if (!previous || state.requestedAt - state.drawEndedAt > SAME_MOVEMENT_MS || look.quality() >= QUALITY_STEPS.length - 1) return;
    state.frameTimes.push(now - previous);
    if (state.frameTimes.length < SLOW_SAMPLE) return;
    const middle = [...state.frameTimes].sort((a, b) => a - b)[SLOW_SAMPLE >> 1];
    state.frameTimes = [];
    if (middle > SLOW_FRAME_MS) setQuality(look.quality() + (middle > VERY_SLOW_FRAME_MS ? 2 : 1));
  }

  function draw(now, timed) {
    state.frame = 0;
    if (state.destroyed || !state.visible) return;
    if (timed) watchFrameTime(now);
    const tweening = advanceTween(now);
    const moved = controls.update();
    look.update(camera);
    renderer.render(scene, camera);
    emitLayout();
    state.drawEndedAt = performance.now();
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
    look,
    /** Picture quality, 0 is best (see QUALITY_STEPS). */
    quality: () => look.quality(),
    setQuality,
    /** Compiles the shaders in the background where the browser can; the first frame is quick afterwards. */
    async prepare() {
      look.update(camera);
      if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
      state.prepared = true;
      requestRender();
    },
    renderNow() {
      draw(performance.now(), false);
    },
    destroy() {
      state.destroyed = true;
      cancelAnimationFrame(state.frame);
      resizeObserver?.disconnect();
      globalThis.removeEventListener('resize', resize);
      controls.dispose();
      look.dispose();
      rig.dispose();
      renderer.dispose();
    },
  };
}
