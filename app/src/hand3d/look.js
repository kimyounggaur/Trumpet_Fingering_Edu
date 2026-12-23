import {
  DirectionalLight,
  Euler,
  Matrix4,
  PCFShadowMap,
  PMREMGenerator,
  Vector3,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createNailMaterial,
  createPlainMaterials,
  createSkinMaterial,
  createStudio,
  setShadowQuality,
} from './skin.js';

/**
 * Rendering cost, best first. The view steps down (never up) when frames stay
 * slow, so an older phone trades sharpness and shadow detail for motion.
 */
export const QUALITY_STEPS = Object.freeze([
  Object.freeze({ pixelRatio: 2, shadowMap: 2048, shadows: 'full' }),
  Object.freeze({ pixelRatio: 1.5, shadowMap: 2048, shadows: 'full' }),
  Object.freeze({ pixelRatio: 1.25, shadowMap: 1024, shadows: 'light' }),
  Object.freeze({ pixelRatio: 1, shadowMap: 1024, shadows: 'light' }),
]);

/** Box the key light has to cover: both hands and the valve block. */
const AIM = Object.freeze([0.012, -0.075, 0.035]);
const HALF = 0.165;
const NEAR = 0.32;
const FAR = 1.1;
const LIGHT_DISTANCE = 0.7;
/** Where the key light sits, seen from the camera: above the left shoulder. */
const LIGHT_FROM_VIEWER = Object.freeze([-0.42, 0.5, 0.46]);
/** Apparent size of the light; sets how fast shadow edges soften with distance. */
const LIGHT_SIZE = 0.16;
/** The left fingers hold the instrument the whole time, lightly. */
const HOLDING_PRESS = Object.freeze([0.35, 0.35, 0.2]);

/**
 * Dresses the hand rig: one shared set of skin pictures on both hands, a key
 * light and studio that turn with the viewer, and shadows between the fingers.
 */
export function createHandLook({ renderer, scene, rig, textures }) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const texture of Object.values(textures)) texture.anisotropy = anisotropy;

  const studio = createStudio(renderer);
  scene.environment = studio;
  scene.environmentIntensity = 0.5;

  // Brass keeps the plainer room reflections it was tuned for.
  const generator = new PMREMGenerator(renderer);
  const room = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  generator.dispose();

  const key = new DirectionalLight(0xfffaf4, 2.3);
  const aim = new Vector3(...AIM);
  key.target.position.copy(aim);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(QUALITY_STEPS[0].shadowMap);
  Object.assign(key.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: NEAR, far: FAR });
  key.shadow.bias = -0.0012;
  key.shadow.normalBias = 0.0007;
  scene.add(key, key.target);

  const softness = new Vector3(((FAR - NEAR) * LIGHT_SIZE) / (HALF * 2), 0.0009, 0.0145);
  const press = { right: new Vector3(), left: new Vector3(...HOLDING_PRESS) };
  const skinMaps = { color: textures.skinColor, normal: textures.skinNormal, surface: textures.skinSurface };
  const nailMaps = { color: textures.nailColor, normal: textures.nailNormal };
  const materials = {};
  for (const side of ['right', 'left']) {
    materials[side] = {
      skin: createSkinMaterial(skinMaps, press[side], softness),
      nail: createNailMaterial(nailMaps, press[side], softness),
    };
  }

  const meshes = [];
  for (const side of ['right', 'left']) {
    rig.hands[side].traverse(node => {
      if (!node.isMesh) return;
      const { geometry } = node;
      // Not vertex colours: hand them to the skin shader under their own names.
      for (const [from, to] of [['color', 'aSkin'], ['_finger', 'aFinger']]) {
        if (!geometry.attributes[from]) continue;
        geometry.setAttribute(to, geometry.attributes[from]);
        geometry.deleteAttribute(from);
      }
      const part = node.material.name === 'Nail' ? 'nail' : 'skin';
      node.material.dispose();
      node.material = materials[side][part];
      node.castShadow = true;
      node.receiveShadow = true;
      meshes.push({ node, part });
    });
  }
  rig.trumpet.traverse(node => {
    if (!node.isMesh || node.material.isMeshBasicMaterial) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.material.envMap = room;
  });

  const state = { quality: 0, plain: false };
  const offset = new Vector3(...LIGHT_FROM_VIEWER).normalize().multiplyScalar(LIGHT_DISTANCE);
  const moved = new Vector3();
  const turn = new Matrix4();
  const tilt = new Euler();

  return {
    key,
    materials,
    /** Call before every frame: the light, the studio and the pressed fingertips follow the scene. */
    update(camera) {
      camera.updateMatrixWorld();
      key.position.copy(aim).add(moved.copy(offset).applyQuaternion(camera.quaternion));
      turn.makeRotationFromQuaternion(camera.quaternion).transpose();
      scene.environmentRotation.copy(tilt.setFromRotationMatrix(turn));
      press.right.set(...rig.state.progress);
      renderer.shadowMap.needsUpdate = true;
    },
    quality: () => state.quality,
    setQuality(index) {
      const next = Math.max(0, Math.min(QUALITY_STEPS.length - 1, index));
      const step = QUALITY_STEPS[next];
      state.quality = next;
      if (key.shadow.mapSize.x !== step.shadowMap) {
        key.shadow.mapSize.setScalar(step.shadowMap);
        key.shadow.map?.dispose();
        key.shadow.map = null;
      }
      for (const side of ['right', 'left']) {
        for (const material of Object.values(materials[side])) {
          if (material.defines.SHADOW_TAPS !== undefined) setShadowQuality(material, step.shadows);
        }
      }
      return step;
    },
    isPlain: () => state.plain,
    /** The skin shader did not compile on this GPU: show the same pictures with stock materials. */
    usePlainMaterials() {
      if (state.plain) return;
      state.plain = true;
      const plain = createPlainMaterials({ ...skinMaps, nailColor: textures.nailColor });
      for (const { node, part } of meshes) node.material = plain[part];
      materials.plain = plain;
      // Without the skin shader's own occlusion the studio is too bright.
      scene.environmentIntensity = 0.5;
      key.intensity = 1.5;
    },
    dispose() {
      for (const set of Object.values(materials)) for (const material of Object.values(set)) material.dispose();
      for (const texture of [...Object.values(textures), studio, room]) texture.dispose();
      key.shadow.map?.dispose();
    },
  };
}
