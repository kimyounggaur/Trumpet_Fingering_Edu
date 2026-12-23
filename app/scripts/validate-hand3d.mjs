import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { HAND3D_BUDGET, HAND3D_LICENSE, HAND3D_MODELS, HAND3D_PICTURES } from './build-hand3d.mjs';

/**
 * Validates the optional 3D hand module without a browser:
 *   - the GLB assets keep the structure the rig and the skin shader rely on
 *     (clips, anchors, bones, shape keys, per-vertex skin data),
 *   - the shared skin pictures are square WebP files of the expected size,
 *   - the licence of the hand shape ships next to the models,
 *   - the built dist/3d output is complete, identical to the sources and within budget,
 *   - the frame document keeps its own strict CSP,
 *   - the single-file app only gained `frame-src 'self'` and did not pull three.js in.
 * Run `npm run build` first; this reads app/index.html and dist/.
 */

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(scriptDir, '..');
const distDir = path.resolve(appDir, '..', 'dist');
const assetDir = path.join(appDir, 'assets', 'hand3d');
const outputDir = path.join(distDir, '3d');

const POSES = ['000', '001', '010', '011', '100', '101', '110', '111'].map(key => `pose-${key}`);
const FINGER_PADS = ['index-finger-pad', 'middle-finger-pad', 'ring-finger-pad', 'thumb-pad'];

export const GLB_EXPECTATIONS = Object.freeze({
  'trumpet_right_hand_web.glb': {
    animations: ['index-press', 'middle-press', 'ring-press', ...POSES],
    unitClips: ['index-press', 'middle-press', 'ring-press'],
    nodes: [...FINGER_PADS, 'ref-valve-1-button-top', 'ref-valve-2-button-top', 'ref-valve-3-button-top'],
    shapeKeys: 3,
    extras: { 'ref-valve-1-button-top': ['valve_travel_m', 0.015], 'ref-valve-2-button-top': ['valve_travel_m', 0.015], 'ref-valve-3-button-top': ['valve_travel_m', 0.015] },
  },
  'trumpet_left_hand_web.glb': {
    animations: ['slide3-extend', 'pose-grip'],
    unitClips: ['slide3-extend'],
    nodes: [...FINGER_PADS, 'ref-slide1-saddle', 'ref-slide3-ring-center'],
    shapeKeys: 1,
    extras: { 'ref-slide3-ring-center': ['slide_travel_m', 0.012] },
  },
});

const REQUIRED_BONES = 26;
/** Extensions the frame can read: three.js knows the first, the bundled decoder handles the second. */
const READABLE_EXTENSIONS = ['KHR_mesh_quantization', 'EXT_meshopt_compression'];
const SKIN_ATTRIBUTES = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0', 'COLOR_0', '_FINGER'];

/** Edge length in pixels of each shared picture (all are square). */
export const PICTURE_SIZES = Object.freeze({
  'skin_color_2k.webp': 2048,
  'skin_normal_2k.webp': 2048,
  'skin_surface_2k.webp': 2048,
  'nail_color.webp': 256,
  'nail_normal.webp': 256,
});

/** Splits a binary glTF into its header fields, JSON document and chunk list. */
export function readGlb(buffer) {
  if (buffer.length < 20) throw new Error('GLB가 너무 짧습니다.');
  const magic = buffer.toString('ascii', 0, 4);
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);
  const chunks = [];
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32LE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8).replace(/\0/g, '');
    chunks.push({ type, length, start: offset + 8 });
    offset += 8 + length;
  }
  const first = chunks[0];
  const json = first?.type === 'JSON'
    ? JSON.parse(buffer.toString('utf8', first.start, first.start + first.length))
    : null;
  return { magic, version, declaredLength, size: buffer.length, chunks, json, trailing: offset - buffer.length };
}

export function checkGlb(name, buffer, expectation = GLB_EXPECTATIONS[name]) {
  const errors = [];
  const fail = message => errors.push(`${name}: ${message}`);
  let glb;
  try {
    glb = readGlb(buffer);
  } catch (error) {
    return { errors: [`${name}: ${error.message}`], summary: null };
  }
  const { json } = glb;
  if (glb.magic !== 'glTF') fail(`magic이 glTF가 아닙니다(${glb.magic}).`);
  if (glb.version !== 2) fail(`glTF 버전 ${glb.version}은 지원하지 않습니다.`);
  if (glb.declaredLength !== glb.size) fail(`헤더 길이 ${glb.declaredLength}가 파일 크기 ${glb.size}와 다릅니다.`);
  if (glb.trailing !== 0) fail('청크 경계가 맞지 않습니다.');
  if (!json) {
    fail('첫 청크가 JSON이 아닙니다.');
    return { errors, summary: null };
  }
  if (glb.chunks[1]?.type !== 'BIN') fail('BIN 청크가 없습니다.');
  if (json.asset?.version !== '2.0') fail(`asset.version=${json.asset?.version}`);
  const unreadable = (json.extensionsRequired ?? []).filter(name => !READABLE_EXTENSIONS.includes(name));
  if (unreadable.length) fail(`필수 확장 ${unreadable.join(', ')}은 프레임이 읽을 수 없습니다.`);
  if (!/Momentum Human Rig/.test(json.asset?.copyright ?? '')) fail('asset.copyright에 손 모양의 출처(Momentum Human Rig)가 없습니다.');

  for (const kind of ['buffers', 'images']) {
    for (const [index, entry] of (json[kind] ?? []).entries()) {
      if (entry.uri !== undefined) fail(`${kind}[${index}]가 외부/data URI를 씁니다. 모든 데이터는 GLB 안에 있어야 합니다.`);
    }
  }
  if (json.images?.length) fail(`그림 ${json.images.length}장이 GLB 안에 있습니다. 피부 그림은 두 손이 함께 쓰는 webp 파일로 둡니다.`);

  if (json.skins?.length !== 1) fail(`skins가 ${json.skins?.length ?? 0}개입니다(1개 필요).`);
  const bones = json.skins?.[0]?.joints?.length ?? 0;
  if (bones < REQUIRED_BONES) fail(`뼈대가 ${bones}개입니다(${REQUIRED_BONES}개 이상 필요).`);
  if (json.meshes?.length !== 1) fail(`meshes가 ${json.meshes?.length ?? 0}개입니다(1개 필요).`);
  const parts = json.meshes?.[0]?.primitives ?? [];
  const partNames = parts.map(part => json.materials?.[part.material]?.name);
  if (partNames.join() !== 'Skin,Nail') fail(`메시가 Skin, Nail 두 부분이어야 하는데 ${partNames.join(', ') || '없음'}입니다.`);
  for (const [index, part] of parts.entries()) {
    const missing = SKIN_ATTRIBUTES.filter(name => part.attributes?.[name] === undefined);
    if (missing.length) fail(`${partNames[index]}에 정점 정보 ${missing.join(', ')}가 없습니다.`);
    if (expectation && (part.targets?.length ?? 0) !== expectation.shapeKeys) {
      fail(`${partNames[index]}의 보정 모양이 ${part.targets?.length ?? 0}개입니다(${expectation.shapeKeys}개 필요).`);
    }
  }

  if (expectation) {
    const clips = new Map((json.animations ?? []).map(animation => [animation.name, animation]));
    for (const clipName of expectation.animations) {
      if (!clips.has(clipName)) fail(`클립 ${clipName}이 없습니다.`);
    }
    for (const clipName of expectation.unitClips) {
      const clip = clips.get(clipName);
      if (!clip) continue;
      const duration = Math.max(...clip.samplers.map(sampler => json.accessors[sampler.input]?.max?.[0] ?? 0));
      if (Math.abs(duration - 1) > 1e-3) fail(`클립 ${clipName} 길이가 ${duration}초입니다(진행도 0..1을 그대로 쓰려면 1초여야 합니다).`);
    }
    const nodes = new Map((json.nodes ?? []).map(node => [node.name, node]));
    for (const nodeName of expectation.nodes) {
      if (!nodes.has(nodeName)) fail(`노드 ${nodeName}이 없습니다.`);
    }
    for (const [nodeName, [key, value]] of Object.entries(expectation.extras)) {
      const actual = nodes.get(nodeName)?.extras?.[key];
      if (actual !== value) fail(`${nodeName}.extras.${key}=${actual} (기대값 ${value})`);
    }
  }

  return {
    errors,
    summary: {
      bytes: glb.size,
      bones,
      clips: (json.animations ?? []).length,
      triangles: parts.reduce((sum, part) => sum + (json.accessors?.[part.indices]?.count ?? 0) / 3, 0),
      vertices: (json.accessors ?? []).filter(accessor => accessor.type === 'VEC3' && accessor.count > 1000).map(accessor => accessor.count)[0] ?? null,
    },
  };
}

/** Pixel size of a WebP file, or null when it is not one. */
export function readWebpSize(buffer) {
  if (buffer.length < 30 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  switch (buffer.toString('ascii', 12, 16)) {
    case 'VP8 ':
      return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    case 'VP8L': {
      const bits = buffer.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8X':
      return { width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
    default:
      return null;
  }
}

export function checkPicture(name, buffer, edge = PICTURE_SIZES[name]) {
  const size = readWebpSize(buffer);
  if (!size) return [`${name}: WebP 파일이 아닙니다.`];
  if (size.width !== edge || size.height !== edge) return [`${name}: ${size.width}x${size.height}입니다(${edge}x${edge} 필요).`];
  return [];
}

export function checkFrameHtml(html) {
  const errors = [];
  const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1];
  if (!csp) {
    errors.push('hand3d.html: CSP meta가 없습니다.');
  } else {
    const directives = Object.fromEntries(csp.split(';').map(part => part.trim()).filter(Boolean).map(part => {
      const [name, ...values] = part.split(/\s+/);
      return [name, values];
    }));
    if (!directives['default-src']?.includes("'none'")) errors.push("hand3d.html: default-src 'none'이 필요합니다.");
    const scripts = directives['script-src'] ?? [];
    if (scripts.join(' ') !== "'self'") errors.push(`hand3d.html: script-src는 'self'만 허용합니다(${scripts.join(' ')}).`);
    const connect = directives['connect-src'] ?? [];
    if (!connect.includes("'self'") || connect.some(source => /^(?:https?:|\*|wss?:)/.test(source))) {
      errors.push(`hand3d.html: connect-src는 'self'와 blob:만 허용합니다(${connect.join(' ')}).`);
    }
    for (const [name, values] of Object.entries(directives)) {
      if (values.some(value => value === "'unsafe-eval'" || value === '*' || /^https?:/.test(value))) {
        errors.push(`hand3d.html: ${name}에 허용하면 안 되는 값이 있습니다(${values.join(' ')}).`);
      }
    }
  }
  if (!/<script src="hand3d\.js" defer><\/script>/.test(html)) errors.push('hand3d.html: hand3d.js 로드 태그가 없습니다.');
  if (!/<canvas id="hand3d-canvas"[^>]*\baria-label="[^"]+"/.test(html)) errors.push('hand3d.html: 설명이 있는 #hand3d-canvas가 필요합니다.');
  if (/\s(?:src|href)="(?:https?:)?\/\//i.test(html)) errors.push('hand3d.html: 외부 리소스를 참조합니다.');
  return errors;
}

export function checkMainHtml(html) {
  const errors = [];
  const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? '';
  const expected = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; media-src data:; connect-src 'none'; font-src 'none'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
  if (csp !== expected) errors.push(`index.html: CSP가 예상과 다릅니다. frame-src 'self' 외에는 바뀌면 안 됩니다.\n  실제: ${csp}`);
  if (/<iframe\b/i.test(html)) errors.push('index.html: 정적 <iframe>이 있습니다. 3D 프레임은 사용자가 켤 때만 만들어져야 합니다.');
  if (/WebGLRenderer|GLTFLoader|OrbitControls/.test(html)) errors.push('index.html: three.js가 단일 파일 앱에 포함되었습니다.');
  return errors;
}

/** The view a first visit opens in: the single-file copy 2D (no 3D files beside it), the deployed copy 3D. */
export function checkFirstVisitView(html, expected) {
  const value = html.match(/<meta name="hand3d-default" content="([^"]*)">/)?.[1];
  return value === expected ? [] : [`index.html: 첫 방문 보기(hand3d-default)가 ${expected}이어야 하는데 ${value ?? '없음'}입니다.`];
}

/** The two pages may differ only in the first-visit view. */
const withoutFirstVisitView = buffer => buffer.toString('utf8').replace(/<meta name="hand3d-default" content="[^"]*">/, '');

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

async function readOptional(file) {
  try {
    return await readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function validateHand3D() {
  const errors = [];
  const report = { models: {}, pictures: {}, output: {} };

  /** Reads an asset and makes sure the build copied it unchanged. */
  const readAsset = async name => {
    const [source, built] = await Promise.all([readOptional(path.join(assetDir, name)), readOptional(path.join(outputDir, name))]);
    if (!source) errors.push(`assets/hand3d/${name}가 없습니다.`);
    else if (!built) errors.push(`dist/3d/${name}가 없습니다. npm run build를 먼저 실행하세요.`);
    else if (sha256(built) !== sha256(source)) errors.push(`dist/3d/${name}가 assets/hand3d/${name}와 다릅니다. 다시 빌드하세요.`);
    return source;
  };

  for (const name of HAND3D_MODELS) {
    const source = await readAsset(name);
    if (!source) continue;
    const { errors: glbErrors, summary } = checkGlb(name, source);
    errors.push(...glbErrors);
    if (source.length > HAND3D_BUDGET.modelBytes) errors.push(`${name} ${source.length} bytes가 ${HAND3D_BUDGET.modelBytes} bytes 예산을 초과했습니다.`);
    report.models[name] = { ...summary, sha256: sha256(source).slice(0, 16) };
  }

  let pictureBytes = 0;
  for (const name of HAND3D_PICTURES) {
    const source = await readAsset(name);
    if (!source) continue;
    errors.push(...checkPicture(name, source));
    pictureBytes += source.length;
    report.pictures[name] = { bytes: source.length, sha256: sha256(source).slice(0, 16) };
  }
  if (pictureBytes > HAND3D_BUDGET.pictureBytes) errors.push(`피부 그림 ${pictureBytes} bytes가 ${HAND3D_BUDGET.pictureBytes} bytes 예산을 초과했습니다.`);
  const licences = (await readAsset(HAND3D_LICENSE))?.toString('utf8') ?? '';
  for (const needed of ['Momentum Human Rig', 'Apache License', 'Microsoft Rocketbox', 'MIT License']) {
    if (!licences.includes(needed)) errors.push(`${HAND3D_LICENSE}에 "${needed}" 내용이 없습니다.`);
  }

  const [script, html] = await Promise.all([readOptional(path.join(outputDir, 'hand3d.js')), readOptional(path.join(outputDir, 'hand3d.html'))]);
  if (!script) errors.push('dist/3d/hand3d.js가 없습니다.');
  else {
    report.output.scriptBytes = script.length;
    if (script.length > HAND3D_BUDGET.scriptBytes) errors.push(`hand3d.js ${script.length} bytes가 ${HAND3D_BUDGET.scriptBytes} bytes 예산을 초과했습니다.`);
    if (/\beval\s*\(|new Function\s*\(/.test(script.toString('utf8'))) errors.push('hand3d.js에 eval/new Function이 있습니다.');
  }
  if (!html) errors.push('dist/3d/hand3d.html이 없습니다.');
  else errors.push(...checkFrameHtml(html.toString('utf8')));

  const [appHtml, distHtml] = await Promise.all([readOptional(path.join(appDir, 'index.html')), readOptional(path.join(distDir, 'index.html'))]);
  if (!appHtml) errors.push('app/index.html이 없습니다.');
  else {
    errors.push(...checkMainHtml(appHtml.toString('utf8')));
    errors.push(...checkFirstVisitView(appHtml.toString('utf8'), '2d'));
    report.output.mainHtmlBytes = appHtml.length;
  }
  if (distHtml) {
    errors.push(...checkFirstVisitView(distHtml.toString('utf8'), '3d'));
    if (appHtml && sha256(withoutFirstVisitView(distHtml)) !== sha256(withoutFirstVisitView(appHtml))) {
      errors.push('dist/index.html이 app/index.html과 첫 방문 보기 설정을 뺀 나머지가 다릅니다.');
    }
  }

  const modelTotal = Object.values(report.models).reduce((sum, model) => sum + (model.bytes ?? 0), 0);
  report.output.downloadBytesOnFirstUse = modelTotal + pictureBytes + (script?.length ?? 0) + (html?.length ?? 0);
  if (report.output.downloadBytesOnFirstUse > HAND3D_BUDGET.totalBytes) {
    errors.push(`3D 첫 사용 다운로드 ${report.output.downloadBytesOnFirstUse} bytes가 ${HAND3D_BUDGET.totalBytes} bytes 예산을 초과했습니다.`);
  }
  return { ...report, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await validateHand3D();
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}
