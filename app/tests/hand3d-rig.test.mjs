import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ShaderLib, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createHandRig } from '../src/hand3d/rig.js';
import { createNailMaterial, createSkinMaterial, replaceOrThrow, setShadowQuality } from '../src/hand3d/skin.js';
import { QUALITY_STEPS } from '../src/hand3d/look.js';
import { MeshoptDecoder } from '../src/hand3d/vendor/meshopt-decoder.js';

/**
 * Opens the shipped hands the way the frame does (three.js loader and the
 * bundled decoder, no WebGL) and measures them against the instrument.
 */

globalThis.self ??= globalThis; // GLTFLoader expects a browser-like global.

const MM = 1000;

async function openHand(name) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const file = await readFile(new URL(`../assets/hand3d/${name}`, import.meta.url));
  return loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
}

async function openRig() {
  const [right, left] = await Promise.all([openHand('trumpet_right_hand_web.glb'), openHand('trumpet_left_hand_web.glb')]);
  return createHandRig({ right, left });
}

function partOf(root, material) {
  let found = null;
  root.traverse(node => { if (node.isMesh && node.material.name === material) found = node; });
  return found;
}

/** Skin vertices in millimetres, in the pose the rig is in now. */
function posedSkin(root) {
  root.updateMatrixWorld(true);
  const mesh = partOf(root, 'Skin');
  mesh.skeleton.update();
  const { count } = mesh.geometry.attributes.position;
  return Array.from({ length: count }, (_, index) => mesh.getVertexPosition(index, new Vector3()).applyMatrix4(mesh.matrixWorld).multiplyScalar(MM));
}

/** Depth (mm) of the deepest skin vertex inside an upright cylinder of the valve block. */
function depthInCylinder(points, { z, radius, bottom, top }) {
  let deepest = 0;
  for (const point of points) {
    if (point.y < bottom || point.y > top) continue;
    deepest = Math.max(deepest, Math.min(radius - Math.hypot(point.x, point.z - z), point.y - bottom, top - point.y));
  }
  return deepest;
}

const VALVE_Z = { 1: 25.5, 2: 0, 3: -25.5 };
const CASINGS = [1, 2, 3].map(valve => ({ z: VALVE_Z[valve], radius: 10.6, bottom: -104, top: -34 }));

test('each fingertip sits on its button through the whole stroke, alone and together', async () => {
  const rig = await openRig();
  for (const valve of [1, 2, 3]) {
    for (const depth of [0, 0.25, 0.5, 0.75, 1]) {
      const progress = [0, 0, 0];
      progress[valve - 1] = depth;
      rig.setProgress(progress, 0);
      const pad = rig.padOf(valve).multiplyScalar(MM);
      assert.ok(Math.abs(pad.y + 15 * depth) < 0.05, `valve ${valve} at ${depth}: marker height ${pad.y}`);
      assert.ok(Math.hypot(pad.x, pad.z - VALVE_Z[valve]) < 0.1, `valve ${valve} at ${depth}: marker is centred`);
    }
  }
  for (const pose of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]) {
    rig.setProgress(pose, 0);
    const skin = posedSkin(rig.hands.right);
    for (const valve of [1, 2, 3]) {
      const top = -15 * pose[valve - 1];
      const over = skin.filter(point => Math.hypot(point.x, point.z - VALVE_Z[valve]) < 5.5 && point.y > top - 4 && point.y < top + 20);
      const gap = Math.min(...over.map(point => point.y)) - top;
      assert.ok(Math.abs(gap) < 0.1, `pose ${pose.join('')}, valve ${valve}: skin is ${gap} mm from the button`);
    }
    for (const casing of CASINGS) assert.ok(depthInCylinder(skin, casing) < 0.6, `pose ${pose.join('')}: no finger runs through a valve casing`);
  }
  rig.dispose();
});

test('the left hand holds the casings from outside and its ring finger travels with the third slide', async () => {
  const rig = await openRig();
  const start = rig.leftRingPad().multiplyScalar(MM);
  for (const slide of [0, 0.5, 1]) {
    rig.setProgress([0, 0, 0], slide);
    const pad = rig.leftRingPad().multiplyScalar(MM);
    assert.ok(Math.abs(start.z - pad.z - 12 * slide) < 0.05, `slide ${slide}: marker moved ${start.z - pad.z} mm`);
    assert.ok(Math.hypot(pad.x - start.x, pad.y - start.y) < 0.05, `slide ${slide}: marker stays on the ring`);
    const skin = posedSkin(rig.hands.left);
    for (const casing of CASINGS) assert.ok(depthInCylinder(skin, casing) < 0.3, `slide ${slide}: no finger runs through a valve casing`);
    // Index and middle fingers rest on the far side of the third casing.
    for (const [low, high] of [[-60, -46], [-80, -64]]) {
      const near = skin.filter(point => point.y > low && point.y < high && point.z < -30).map(point => Math.hypot(point.x, point.z + 25.5) - 10.6);
      assert.ok(Math.min(...near) < 0.3, `slide ${slide}: a finger between ${low} and ${high} mm touches the casing (${Math.min(...near)} mm)`);
    }
  }
  rig.dispose();
});

test('the right thumb supports the lead pipe from below, between the first and second valves', async () => {
  const rig = await openRig();
  rig.setProgress([0, 0, 0], 0);
  const pad = rig.hands.right.getObjectByName('thumb-pad').getWorldPosition(new Vector3()).multiplyScalar(MM);
  assert.ok(pad.z > VALVE_Z[2] + 4 && pad.z < VALVE_Z[1] - 4, `thumb is at z ${pad.z}`);
  const pipe = { x: 19.6, y: -47, radius: 6.4 };
  assert.ok(pad.y < pipe.y, 'the thumb is under the pipe');
  const gap = Math.min(...posedSkin(rig.hands.right).filter(p => p.z > -58 && p.z < 60).map(p => Math.hypot(p.x - pipe.x, p.y - pipe.y) - pipe.radius));
  assert.ok(Math.abs(gap) < 0.3, `skin is ${gap} mm from the pipe`);
  rig.dispose();
});

test('the two hands never touch each other', async () => {
  const rig = await openRig();
  rig.setProgress([1, 1, 1], 1);
  const right = posedSkin(rig.hands.right);
  const left = posedSkin(rig.hands.left);
  const cell = 10;
  const cells = new Map();
  const keyOf = (x, y, z) => `${x},${y},${z}`;
  for (const point of left) {
    const key = keyOf(...[point.x, point.y, point.z].map(value => Math.floor(value / cell)));
    cells.has(key) ? cells.get(key).push(point) : cells.set(key, [point]);
  }
  let closest = Infinity;
  for (const point of right) {
    const [cx, cy, cz] = [point.x, point.y, point.z].map(value => Math.floor(value / cell));
    for (let x = -1; x <= 1; x += 1) for (let y = -1; y <= 1; y += 1) for (let z = -1; z <= 1; z += 1) {
      for (const other of cells.get(keyOf(cx + x, cy + y, cz + z)) ?? []) closest = Math.min(closest, point.distanceTo(other));
    }
  }
  assert.ok(closest > 5, `hands are ${closest} mm apart`);
  rig.dispose();
});

test('no flesh pokes through a fingernail', async () => {
  const rig = await openRig();
  for (const [side, pose, slide] of [['right', [0, 0, 0], 0], ['right', [1, 1, 1], 0], ['left', [0, 0, 0], 0], ['left', [0, 0, 0], 1]]) {
    rig.setProgress(pose, slide);
    const root = rig.hands[side];
    const skin = posedSkin(root);
    const nail = partOf(root, 'Nail');
    nail.skeleton.update();
    const { position, _finger: finger } = nail.geometry.attributes;
    for (const [index, name] of ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].entries()) {
      // In the bone's own axes: y runs to the fingertip, -z points out of the nail.
      const toBone = root.getObjectByName(`${name}-phalanx-distal`).matrixWorld.clone().invert();
      const local = point => point.divideScalar(MM).applyMatrix4(toBone).multiplyScalar(MM);
      const plate = [];
      const slot = new Map();
      for (let i = 0; i < position.count; i += 1) {
        if (Math.round(finger.getX(i)) !== index + 1) continue;
        slot.set(i, plate.length);
        plate.push(local(nail.getVertexPosition(i, new Vector3()).applyMatrix4(nail.matrixWorld).multiplyScalar(MM)));
      }
      assert.ok(plate.length > 100, `${side} ${name}: found the nail`);
      const faces = [];
      const { array: order } = nail.geometry.index;
      for (let i = 0; i < order.length; i += 3) {
        if (slot.has(order[i])) faces.push([order[i], order[i + 1], order[i + 2]].map(v => plate[slot.get(v)]));
      }
      const range = axis => [Math.min(...plate.map(p => p[axis])), Math.max(...plate.map(p => p[axis]))];
      const [x0, x1] = range('x');
      const [y0, y1] = range('y');
      /** Height of the outer face right above (x, y), or Infinity beside the nail. */
      const outerFace = (x, y) => {
        let top = Infinity;
        for (const [a, b, c] of faces) {
          const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
          if (Math.abs(area) < 1e-9) continue;
          const v = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area;
          const w = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area;
          if (v >= 0 && w >= 0 && v + w <= 1) top = Math.min(top, a.z + v * (b.z - a.z) + w * (c.z - a.z));
        }
        return top;
      };
      let worst = -Infinity;
      for (const point of skin) {
        const p = local(point.clone());
        // The folds around the edge do lie on the nail, so look at its middle only.
        if (p.z > 0 || Math.abs(p.x - (x0 + x1) / 2) > (x1 - x0) * 0.32) continue;
        if (p.y < y0 + (y1 - y0) * 0.25 || p.y > y0 + (y1 - y0) * 0.85) continue;
        const top = outerFace(p.x, p.y);
        if (top !== Infinity) worst = Math.max(worst, top - p.z);
      }
      assert.ok(worst > -3, `${side} ${name}: found the skin under the nail`);
      assert.ok(worst < 0.05, `${side} ${name}: skin is ${worst.toFixed(2)} mm above the nail`);
    }
  }
  rig.dispose();
});

test('shape keys follow the same progress as the bones', async () => {
  const rig = await openRig();
  rig.setProgress([0.25, 0.5, 1], 0.75);
  assert.deepEqual([...partOf(rig.hands.right, 'Skin').morphTargetInfluences], [0.25, 0.5, 1]);
  assert.deepEqual([...partOf(rig.hands.right, 'Nail').morphTargetInfluences], [0.25, 0.5, 1]);
  assert.deepEqual([...partOf(rig.hands.left, 'Skin').morphTargetInfluences], [0.75]);
  assert.deepEqual(rig.state, { progress: [0.25, 0.5, 1], slide: 0.75 });
  rig.dispose();
});

test('both hands wear the same pictures: identical texture layout on the skin', async () => {
  const [right, left] = await Promise.all([openHand('trumpet_right_hand_web.glb'), openHand('trumpet_left_hand_web.glb')]);
  const layout = root => {
    const { uv } = partOf(root.scene, 'Skin').geometry.attributes;
    return new Set(Array.from({ length: uv.count }, (_, index) => `${uv.getX(index).toFixed(2)},${uv.getY(index).toFixed(2)}`));
  };
  const a = layout(right);
  const b = layout(left);
  const shared = [...a].filter(key => b.has(key)).length;
  assert.ok(shared / Math.max(a.size, b.size) > 0.97, `${shared} of ${a.size} and ${b.size} cells of the picture are used by both hands`);
});

test('the skin and nail shader edits fit the pinned three.js version', () => {
  const maps = { color: new Texture(), normal: new Texture(), surface: new Texture() };
  const press = new Vector3();
  const shadow = new Vector3();
  for (const create of [createSkinMaterial, createNailMaterial]) {
    const material = create(maps, press, shadow);
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /attribute vec4 aSkin/);
    assert.match(shader.fragmentShader, /softShadow\( directionalShadowMap/);
    assert.equal(shader.uniforms.uPress.value, press, 'the pressure is shared by reference, so it follows the pose');
    assert.equal(material.defines.SHADOW_TAPS, 18);
    setShadowQuality(material, 'light');
    assert.equal(material.defines.SHADOW_TAPS, 7);
    material.dispose();
  }
  assert.throws(() => replaceOrThrow('void main() {}', 'not there', ''), /not in this three\.js version/);
});

test('quality steps only ever get cheaper', () => {
  for (let index = 1; index < QUALITY_STEPS.length; index += 1) {
    assert.ok(QUALITY_STEPS[index].pixelRatio < QUALITY_STEPS[index - 1].pixelRatio);
    assert.ok(QUALITY_STEPS[index].shadowMap <= QUALITY_STEPS[index - 1].shadowMap);
  }
});
