import { AnimationClip, AnimationMixer, LoopOnce, Vector3 } from 'three';
import { SLIDE_TRAVEL_M, VALVE_TRAVEL_M, createReferenceTrumpet } from './trumpet.js';

export { SLIDE_TRAVEL_M, VALVE_TRAVEL_M };

/** Valve number -> finger prefix used by the GLB bones, clips and pads. */
export const FINGER_BY_VALVE = Object.freeze({ 1: 'index', 2: 'middle', 3: 'ring' });

const clamp01 = value => Math.max(0, Math.min(1, Number(value) || 0));

function pausedAction(mixer, gltf, name) {
  const clip = AnimationClip.findByName(gltf.animations, name);
  if (!clip) throw new Error(`3D hand model is missing the "${name}" clip.`);
  const action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  // Time is owned by the app (MotionController), never by the mixer clock.
  action.paused = true;
  return action;
}

function worldOf(root, name) {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`3D hand model is missing the "${name}" node.`);
  node.updateWorldMatrix(true, false);
  return node.getWorldPosition(new Vector3());
}

function countTriangles(root) {
  let triangles = 0;
  root.traverse(node => {
    if (!node.isMesh) return;
    const { index, attributes } = node.geometry;
    triangles += (index ? index.count : attributes.position.count) / 3;
  });
  return triangles;
}

/**
 * Binds the two hand GLBs to the app's progress model.
 * One press clip per right-hand finger (clip time = press progress, 0..1 s)
 * and the left ring finger's `slide3-extend` clip for the third slide.
 */
export function createHandRig({ right, left }) {
  const rightMixer = new AnimationMixer(right.scene);
  const leftMixer = new AnimationMixer(left.scene);
  const press = {};
  for (const valve of [1, 2, 3]) {
    press[valve] = pausedAction(rightMixer, right, `${FINGER_BY_VALVE[valve]}-press`);
  }
  const slide = pausedAction(leftMixer, left, 'slide3-extend');

  const anchors = {
    valveTops: {
      1: worldOf(right.scene, 'ref-valve-1-button-top'),
      2: worldOf(right.scene, 'ref-valve-2-button-top'),
      3: worldOf(right.scene, 'ref-valve-3-button-top'),
    },
    saddle: worldOf(left.scene, 'ref-slide1-saddle'),
    ring: worldOf(left.scene, 'ref-slide3-ring-center'),
  };
  const trumpet = createReferenceTrumpet(anchors);

  // Skinned meshes are posed by bones; the bind-pose bounds would cull them.
  // Each clip has one shape key that keeps the bent joint and the flattened pad true to life.
  const shapes = { right: [], left: [] };
  for (const [side, root] of [['right', right.scene], ['left', left.scene]]) {
    root.traverse(node => {
      if (!node.isMesh) return;
      node.frustumCulled = false;
      if (node.morphTargetInfluences) shapes[side].push(node.morphTargetInfluences);
    });
  }

  const state = { progress: [0, 0, 0], slide: 0 };

  function apply() {
    for (const valve of [1, 2, 3]) {
      const action = press[valve];
      action.time = clamp01(state.progress[valve - 1]) * action.getClip().duration;
    }
    slide.time = clamp01(state.slide) * slide.getClip().duration;
    for (const influences of shapes.right) state.progress.forEach((value, index) => { influences[index] = value; });
    for (const influences of shapes.left) influences[0] = state.slide;
    rightMixer.update(0);
    leftMixer.update(0);
    trumpet.setProgress(state.progress, state.slide);
  }
  apply();

  return {
    anchors,
    objects: [right.scene, left.scene, trumpet.group],
    hands: { right: right.scene, left: left.scene },
    trumpet: trumpet.group,
    /** Current pose, read-only for the renderer: { progress: [p1, p2, p3], slide }. */
    state,
    triangles: countTriangles(right.scene) + countTriangles(left.scene),
    /** progress: [p1, p2, p3] and slide, all 0..1. Returns true when changed. */
    setProgress(progress, slideProgress) {
      const next = [clamp01(progress[0]), clamp01(progress[1]), clamp01(progress[2])];
      const nextSlide = clamp01(slideProgress);
      const changed = nextSlide !== state.slide || next.some((value, index) => value !== state.progress[index]);
      if (!changed) return false;
      state.progress = next;
      state.slide = nextSlide;
      apply();
      return true;
    },
    /** World position of a right-hand fingertip contact node in the current pose. */
    padOf(valve) {
      right.scene.updateMatrixWorld(true);
      return worldOf(right.scene, `${FINGER_BY_VALVE[valve]}-finger-pad`);
    },
    /** World position of the left ring fingertip, which pushes the third slide. */
    leftRingPad() {
      left.scene.updateMatrixWorld(true);
      return worldOf(left.scene, 'ring-finger-pad');
    },
    dispose() {
      trumpet.dispose();
      for (const root of [right.scene, left.scene]) {
        root.traverse(node => {
          node.geometry?.dispose?.();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          for (const material of materials) {
            if (!material) continue;
            for (const value of Object.values(material)) value?.isTexture && value.dispose();
            material.dispose();
          }
        });
      }
    },
  };
}
