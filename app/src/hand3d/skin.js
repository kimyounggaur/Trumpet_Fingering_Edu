import {
  BackSide,
  BoxGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  RGBAFormat,
  Scene,
  ShaderChunk,
  Vector2,
  Vector3,
} from 'three';

/**
 * Skin and nail materials for the hand models, written against the shader
 * chunks of the three.js version pinned in package.json (0.181).
 *
 * How far light bleeds through flesh is integrated once into a small table
 * (surface curvature x light angle), so skin costs one texture lookup per
 * colour channel instead of extra blur passes.
 *
 * Per-vertex data baked into the GLBs (COLOR_0, renamed to `aSkin`):
 *   r occlusion, g flesh thickness / 25 mm, b curvature / 0.4 per mm, a fingertip amount
 * `_FINGER` (renamed to `aFinger`): 1..5 thumb to little finger, 6 + fade at the end of the forearm.
 */

const CURVATURE_MAX = 0.4; // 1/mm

/** Sum-of-Gaussians skin profile (d'Eon and Luebke) integrated over a ring of radius r. */
function scatterTable() {
  const width = 128;
  const height = 48;
  const steps = 200;
  const variance = [0.0064, 0.0484, 0.187, 0.567, 1.99, 7.41];
  const weight = [
    [0.233, 0.455, 0.649],
    [0.1, 0.336, 0.344],
    [0.118, 0.198, 0],
    [0.113, 0.007, 0.007],
    [0.358, 0.004, 0],
    [0.078, 0, 0],
  ];
  const profile = distance => {
    const out = [0, 0, 0];
    for (let k = 0; k < variance.length; k += 1) {
      const gauss = Math.exp(-(distance * distance) / (2 * variance[k])) / (2 * Math.PI * variance[k]);
      for (let c = 0; c < 3; c += 1) out[c] += weight[k][c] * gauss;
    }
    return out;
  };

  const data = new Uint16Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const radius = 1 / (((row + 0.5) / height) * CURVATURE_MAX);
    const reach = Math.min(Math.PI * radius, 11);
    const samples = [];
    for (let n = 0; n < steps; n += 1) {
      const u = ((n + 0.5) / steps) * 2 - 1;
      const s = Math.sign(u) * Math.abs(u) ** 3 * reach;
      samples.push([s / radius, 3 * u * u * reach * (2 / steps), profile(Math.abs(2 * radius * Math.sin(s / radius / 2)))]);
    }
    for (let column = 0; column < width; column += 1) {
      const theta = Math.acos(((column + 0.5) / width) * 2 - 1);
      const lit = [0, 0, 0];
      const all = [0, 0, 0];
      for (const [angle, ds, falloff] of samples) {
        const lambert = Math.max(0, Math.cos(theta + angle));
        for (let c = 0; c < 3; c += 1) {
          lit[c] += falloff[c] * lambert * ds;
          all[c] += falloff[c] * ds;
        }
      }
      const at = (row * width + column) * 4;
      for (let c = 0; c < 3; c += 1) data[at + c] = DataUtils.toHalfFloat(lit[c] / all[c]);
      data[at + 3] = DataUtils.toHalfFloat(1);
    }
  }

  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Shader edit that fails loudly when a three.js upgrade moves the text it relies on. */
export function replaceOrThrow(source, find, replacement) {
  const next = source.replace(find, replacement);
  if (next === source) throw new Error(`Skin shader: "${String(find).slice(0, 60)}" is not in this three.js version.`);
  return next;
}

/** Soft shadow whose edge widens with the distance to whatever casts it. */
const SOFT_SHADOW = /* glsl */`
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
uniform vec3 uShadow; // softness (uv per unit depth), smallest and largest radius (uv)
float softShadow(sampler2D map, vec4 c, float bias) {
  c.xyz /= c.w; c.z += bias;
  if (c.x <= 0. || c.x >= 1. || c.y <= 0. || c.y >= 1. || c.z >= 1.) return 1.;
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float block = 0., hits = 0.;
  for (int i = 0; i < SHADOW_SEARCH; i++) {
    float r = sqrt((float(i) + .5) / float(SHADOW_SEARCH)) * uShadow.z, t = float(i) * 2.39996 + turn;
    float d = unpackRGBAToDepth(texture2D(map, c.xy + r * vec2(cos(t), sin(t))));
    if (d < c.z) { block += d; hits += 1.; }
  }
  if (hits < .5) return 1.;
  float radius = clamp((c.z - block / hits) * uShadow.x, uShadow.y, uShadow.z), lit = 0.;
  for (int i = 0; i < SHADOW_TAPS; i++) {
    float r = sqrt((float(i) + .5) / float(SHADOW_TAPS)) * radius, t = float(i) * 2.39996 + turn + 1.7;
    lit += step(c.z, unpackRGBAToDepth(texture2D(map, c.xy + r * vec2(cos(t), sin(t)))));
  }
  return lit / float(SHADOW_TAPS);
}
#endif
`;

const VERTEX_HEAD = /* glsl */`
attribute vec4 aSkin; attribute float aFinger; uniform vec3 uPress;
varying vec4 vSkin; varying float vPress; varying float vFade;
void main() {
  vSkin = aSkin; vFade = aFinger > 5.5 ? aFinger - 6. : 1.;
  vPress = aFinger > 1.5 && aFinger < 2.5 ? uPress.x : aFinger > 2.5 && aFinger < 3.5 ? uPress.y : aFinger > 3.5 && aFinger < 4.5 ? uPress.z : 0.;
`;

const SKIN_LIGHT = /* glsl */`
uniform sampler2D uTable;
vec3 gN = vec3(0., 0., 1.); float gCurve = .1, gSh = 1., gThick = 15., gCavity = 1., gFade = 1.;
vec3 scatter(vec3 ndl) {
  vec3 x = ndl * .5 + .5; float y = clamp(gCurve / ${CURVATURE_MAX.toFixed(2)}, .01, .99);
  return vec3(texture2D(uTable, vec2(x.r, y)).r, texture2D(uTable, vec2(x.g, y)).g, texture2D(uTable, vec2(x.b, y)).b);
}
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction;
  float soft = dot(gN, L), fine = dot(geometryNormal, L);
  // Red light travels furthest under the skin, so it sees the smoothest surface.
  vec3 bend = mix(vec3(soft), vec3(fine), vec3(.38, .72, .86));
  // Shadow and glow leave with the arm, or its fading end would look like a red smudge.
  float shade = mix(1., gSh, smoothstep(-.10, .22, soft) * gFade);
  vec3 light = scatter(bend) * pow(vec3(shade), vec3(.72, 1.05, 1.14)) * directLight.color;
  // Light that comes through thin flesh.
  vec3 through = exp(-gThick * vec3(.115, .40, .58));
  light += gFade * through * directLight.color * (.30 * saturate(.3 - soft) + 1.1 * pow(saturate(dot(geometryViewDir, -normalize(L + gN * .35))), 4.));
  reflectedLight.directDiffuse += light * BRDF_Lambert( material.diffuseColor );
  PhysicalMaterial oil = material; oil.roughness = max(.12, material.roughness * .56);
  vec3 shine = mix(BRDF_GGX_Multiscatter( L, geometryViewDir, geometryNormal, material ), BRDF_GGX_Multiscatter( L, geometryViewDir, geometryNormal, oil ), .24);
  reflectedLight.directSpecular += saturate(fine) * gSh * gCavity * directLight.color * shine;
}`;

/** Reads the soft shadow into `gSh`; `target` says what a plain (non-skin) light does with it. */
function withSoftShadow(chunk, target) {
  const reset = replaceOrThrow(
    chunk,
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight ); gSh = 1.0;',
  );
  return replaceOrThrow(
    reset,
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;/,
    `gSh = ( directLight.visible && receiveShadow ) ? softShadow( directionalShadowMap[ i ], vDirectionalShadowCoord[ i ], directionalLightShadow.shadowBias ) : 1.0;${target}`,
  );
}

const SHADOW_SAMPLES = Object.freeze({
  full: Object.freeze({ SHADOW_SEARCH: 8, SHADOW_TAPS: 18 }),
  light: Object.freeze({ SHADOW_SEARCH: 4, SHADOW_TAPS: 7 }),
});

/** Fewer shadow samples for devices that cannot keep up. */
export function setShadowQuality(material, quality) {
  Object.assign(material.defines, SHADOW_SAMPLES[quality]);
  material.needsUpdate = true;
}

let sharedTable = null;

/**
 * maps: { color, normal, surface } - surface.g roughness, surface.b fine cavity.
 * press: Vector3 with 0..1 pressure of the index, middle and ring fingertips.
 * shadow: Vector3 for the soft shadow (see SOFT_SHADOW).
 */
export function createSkinMaterial(maps, press, shadow) {
  sharedTable ??= scatterTable();
  const material = new MeshPhysicalMaterial({
    name: 'Skin',
    map: maps.color,
    normalMap: maps.normal,
    roughnessMap: maps.surface,
    metalness: 0,
    roughness: 1,
    ior: 1.4,
    transparent: true, // The forearm fades out where the model ends.
  });
  setShadowQuality(material, 'full');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTable: { value: sharedTable }, uPress: { value: press }, uShadow: { value: shadow } });
    shader.vertexShader = replaceOrThrow(shader.vertexShader, 'void main() {', VERTEX_HEAD);
    const physical = replaceOrThrow(ShaderChunk.lights_physical_pars_fragment, /void RE_Direct_Physical\([\s\S]*?\n}/, SKIN_LIGHT);
    const irradiance = replaceOrThrow(
      ShaderChunk.lights_fragment_maps,
      'getIBLIrradiance( geometryNormal )',
      'getIBLIrradiance( normalize( mix( geometryNormal, gN, .6 ) ) )',
    );
    const edits = [
      ['void main() {', 'varying vec4 vSkin; varying float vPress; varying float vFade;\nvoid main() {'],
      ['#include <lights_physical_pars_fragment>', physical],
      ['#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SOFT_SHADOW}`],
      // Pressing: blood leaves the very end of the finger and gathers behind it.
      ['#include <map_fragment>', /* glsl */`#include <map_fragment>
  diffuseColor.a *= smoothstep(0., 1., vFade);
  // The arm leaves in the average colour of the skin picture: the pink of the palm side would look like smoke.
  diffuseColor.rgb = mix( textureLod( map, vec2( .5 ), 20. ).rgb, diffuseColor.rgb, smoothstep( .3, 1., vFade ) );
  { float pale = smoothstep(.52, .95, vSkin.a) * vPress, flush = smoothstep(.02, .35, vSkin.a) * (1. - smoothstep(.40, .75, vSkin.a)) * vPress;
    diffuseColor.rgb *= mix(vec3(1.), vec3(1.05, 1.22, 1.17), pale * .75) * mix(vec3(1.), vec3(1.0, .90, .91), flush * .6); }`],
      ['#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
  gN = nonPerturbedNormal; gCurve = clamp(vSkin.b * ${CURVATURE_MAX.toFixed(2)}, .02, .39); gThick = vSkin.g * 25.; gFade = smoothstep(0., 1., vFade);
  gCavity = texture2D( roughnessMap, vRoughnessMapUv ).b;`],
      ['#include <lights_fragment_begin>', withSoftShadow(ShaderChunk.lights_fragment_begin, '')],
      ['#include <lights_fragment_maps>', irradiance],
      // Folds and gaps between fingers are lit by skin-coloured light bouncing off the other side.
      ['#include <aomap_fragment>', /* glsl */`
  float open = vSkin.r * mix(1., gCavity, .85);
  vec3 tone = min(material.diffuseColor * 1.05, vec3(.95));
  vec3 bounced = max(vec3(open), ((open * (2.0404 * tone - .3324) + (-4.7951 * tone + .6417)) * open + (2.7552 * tone + .6903)) * open);
  reflectedLight.indirectDiffuse *= max(bounced, vec3(.16, .11, .09));
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), open, material.roughness ) * mix(1., gCavity, .6);`],
    ];
    for (const [find, replacement] of edits) shader.fragmentShader = replaceOrThrow(shader.fragmentShader, find, replacement);
  };
  material.customProgramCacheKey = () => 'hand-skin';
  return material;
}

/** maps: { color, normal } laid out as (across the nail, from the fold to the free edge). */
export function createNailMaterial(maps, press, shadow) {
  const material = new MeshPhysicalMaterial({
    name: 'Nail',
    map: maps.color,
    normalMap: maps.normal,
    normalScale: new Vector2(0.35, 0.35),
    metalness: 0,
    roughness: 0.36,
    ior: 1.5,
    clearcoat: 0.55,
    clearcoatRoughness: 0.13,
    side: DoubleSide,
  });
  setShadowQuality(material, 'full');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uPress: { value: press }, uShadow: { value: shadow } });
    shader.vertexShader = replaceOrThrow(shader.vertexShader, 'void main() {', VERTEX_HEAD);
    const edits = [
      ['void main() {', 'varying vec4 vSkin; varying float vPress; float gSh = 1.;\nvoid main() {'],
      ['#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SOFT_SHADOW}`],
      ['#include <map_fragment>', /* glsl */`#include <map_fragment>
  { float along = vMapUv.y, pale = smoothstep(.36, .62, along) * (1. - smoothstep(.86, .91, along)) * vPress, flush = smoothstep(.10, .22, along) * (1. - smoothstep(.34, .55, along)) * vPress;
    diffuseColor.rgb *= mix(vec3(1.), vec3(1.05, 1.24, 1.20), pale * .85) * mix(vec3(1.), vec3(1., .86, .87), flush * .7); }`],
      ['#include <lights_fragment_begin>', withSoftShadow(ShaderChunk.lights_fragment_begin, ' directLight.color *= gSh;')],
      ['#include <aomap_fragment>', /* glsl */`
  reflectedLight.indirectDiffuse *= pow(vec3(vSkin.r), vec3(.88, 1.0, 1.05)); reflectedLight.indirectSpecular *= mix(.25, 1., vSkin.r); clearcoatSpecularIndirect *= mix(.25, 1., vSkin.r);`],
    ];
    for (const [find, replacement] of edits) shader.fragmentShader = replaceOrThrow(shader.fragmentShader, find, replacement);
  };
  material.customProgramCacheKey = () => 'hand-nail';
  return material;
}

/** Stock materials with the same pictures, for a GPU whose driver rejects the skin shader. */
export function createPlainMaterials(maps) {
  return {
    skin: new MeshStandardMaterial({ name: 'Skin', map: maps.color, normalMap: maps.normal, roughnessMap: maps.surface, metalness: 0, roughness: 1 }),
    nail: new MeshStandardMaterial({ name: 'Nail', map: maps.nailColor, metalness: 0, roughness: 0.3, side: DoubleSide }),
  };
}

/** A small photo studio to light the hands: one large soft box, one cooler strip, a warm floor. */
export function createStudio(renderer) {
  const scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(8, 5, 8), new MeshBasicMaterial({ color: new Color(0.74, 0.73, 0.72), side: BackSide })));
  const panel = (width, height, rgb, at) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color: new Color(...rgb), side: DoubleSide }));
    mesh.position.copy(new Vector3(...at));
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(3.2, 2.2, [8.6, 8.5, 8.3], [-2.6, 2.2, 1.6]);
  panel(1.2, 2.6, [4.2, 4.6, 5.2], [3.4, 0.8, -1.2]);
  panel(5, 5, [1.30, 1.21, 1.11], [0, -2.4, 0]);

  const generator = new PMREMGenerator(renderer);
  const texture = generator.fromScene(scene, 0.02).texture;
  generator.dispose();
  scene.traverse(node => {
    node.geometry?.dispose?.();
    node.material?.dispose?.();
  });
  return texture;
}
