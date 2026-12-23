import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkFrameHtml, checkGlb, checkMainHtml, checkPicture, GLB_EXPECTATIONS, PICTURE_SIZES, readGlb, readWebpSize } from '../scripts/validate-hand3d.mjs';

const assetUrl = name => new URL(`../assets/hand3d/${name}`, import.meta.url);
const RIGHT = 'trumpet_right_hand_web.glb';
const LEFT = 'trumpet_left_hand_web.glb';

/** Rebuilds a GLB with an edited JSON chunk so structural checks can be exercised. */
function withJson(original, edit) {
  const glb = readGlb(original);
  const json = structuredClone(glb.json);
  edit(json);
  let text = JSON.stringify(json);
  while (Buffer.byteLength(text) % 4) text += ' ';
  const jsonBytes = Buffer.from(text, 'utf8');
  const rest = original.subarray(glb.chunks[1].start - 8);
  const header = Buffer.alloc(20);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jsonBytes.length + rest.length, 8);
  header.writeUInt32LE(jsonBytes.length, 12);
  header.write('JSON', 16, 'ascii');
  return Buffer.concat([header, jsonBytes, rest]);
}

test('the shipped GLBs satisfy the structure the rig depends on', async () => {
  for (const name of Object.keys(GLB_EXPECTATIONS)) {
    const { errors, summary } = checkGlb(name, await readFile(assetUrl(name)));
    assert.deepEqual(errors, [], name);
    assert.equal(summary.bones, 26);
  }
});

test('GLB validation reports a missing press clip, a wrong clip length, and lost anchors', async () => {
  const right = await readFile(assetUrl(RIGHT));

  const noClip = withJson(right, json => {
    json.animations = json.animations.filter(animation => animation.name !== 'middle-press');
  });
  assert.match(checkGlb(RIGHT, noClip).errors.join('\n'), /middle-press이 없습니다/);

  const longClip = withJson(right, json => {
    const ring = json.animations.find(animation => animation.name === 'ring-press');
    json.accessors[ring.samplers[0].input].max = [2];
  });
  assert.match(checkGlb(RIGHT, longClip).errors.join('\n'), /ring-press 길이가 2초/);

  const noAnchor = withJson(right, json => {
    json.nodes.find(node => node.name === 'ref-valve-2-button-top').name = 'renamed';
  });
  assert.match(checkGlb(RIGHT, noAnchor).errors.join('\n'), /ref-valve-2-button-top이 없습니다/);

  const wrongTravel = withJson(right, json => {
    json.nodes.find(node => node.name === 'ref-valve-1-button-top').extras.valve_travel_m = 0.02;
  });
  assert.match(checkGlb(RIGHT, wrongTravel).errors.join('\n'), /valve_travel_m=0.02/);
});

test('GLB validation rejects files the frame could not load offline', async () => {
  const left = await readFile(assetUrl(LEFT));

  assert.match(checkGlb(LEFT, left.subarray(0, left.length - 10)).errors.join('\n'), /헤더 길이/);
  assert.match(checkGlb(LEFT, Buffer.from('not a glb at all, just some text')).errors.join('\n'), /magic|JSON|청크/);

  const draco = withJson(left, json => { json.extensionsRequired = ['KHR_draco_mesh_compression']; });
  assert.match(checkGlb(LEFT, draco).errors.join('\n'), /KHR_draco_mesh_compression/);

  const external = withJson(left, json => { json.images = [{ uri: 'https://example.com/a.jpg' }]; });
  assert.match(checkGlb(LEFT, external).errors.join('\n'), /images\[0\]가 외부/);

  const embedded = withJson(left, json => { json.images = [{ mimeType: 'image/jpeg', bufferView: 0 }]; });
  assert.match(checkGlb(LEFT, embedded).errors.join('\n'), /그림 1장이 GLB 안에/, 'pictures are shared files, not copies in each hand');

  const fewBones = withJson(left, json => { json.skins[0].joints = json.skins[0].joints.slice(0, 10); });
  assert.match(checkGlb(LEFT, fewBones).errors.join('\n'), /뼈대가 10개/);
});

test('GLB validation protects what the skin shader reads and the credit of the hand shape', async () => {
  const right = await readFile(assetUrl(RIGHT));

  const noSkinData = withJson(right, json => { delete json.meshes[0].primitives[0].attributes.COLOR_0; });
  assert.match(checkGlb(RIGHT, noSkinData).errors.join('\n'), /Skin에 정점 정보 COLOR_0/);

  const noNails = withJson(right, json => { json.meshes[0].primitives.pop(); });
  assert.match(checkGlb(RIGHT, noNails).errors.join('\n'), /Skin, Nail 두 부분/);

  const lostShape = withJson(right, json => { json.meshes[0].primitives[0].targets.pop(); });
  assert.match(checkGlb(RIGHT, lostShape).errors.join('\n'), /보정 모양이 2개/);

  const noCredit = withJson(right, json => { delete json.asset.copyright; });
  assert.match(checkGlb(RIGHT, noCredit).errors.join('\n'), /Momentum Human Rig/);
});

test('the shared skin pictures are square WebP files of the expected size', async () => {
  for (const name of Object.keys(PICTURE_SIZES)) {
    assert.deepEqual(checkPicture(name, await readFile(assetUrl(name))), [], name);
  }
  const color = await readFile(assetUrl('skin_color_2k.webp'));
  assert.deepEqual(readWebpSize(color), { width: 2048, height: 2048 });
  assert.match(checkPicture('skin_color_2k.webp', color, 1024).join(), /2048x2048입니다\(1024x1024 필요\)/);
  assert.match(checkPicture('skin_color_2k.webp', Buffer.from('GIF89a, not the picture you are looking for')).join(), /WebP 파일이 아닙니다/);
  assert.match(checkPicture('skin_color_2k.webp', Buffer.from('')).join(), /WebP 파일이 아닙니다/);
});

const goodFrame = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' blob:; img-src 'self' blob: data:; object-src 'none'">
<canvas id="hand3d-canvas" role="img" aria-label="3D"></canvas><script src="hand3d.js" defer></script>`;

test('frame document validation enforces its own strict CSP', async () => {
  assert.deepEqual(checkFrameHtml(goodFrame), []);
  const real = await readFile(new URL('../src/hand3d/frame.html', import.meta.url), 'utf8');
  assert.deepEqual(checkFrameHtml(real), []);

  const inline = goodFrame.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
  assert.match(checkFrameHtml(inline).join('\n'), /script-src는 'self'만/);
  const remoteConnect = goodFrame.replace("connect-src 'self' blob:", "connect-src 'self' https://cdn.example.com");
  assert.match(checkFrameHtml(remoteConnect).join('\n'), /connect-src/);
  const evalAllowed = goodFrame.replace("object-src 'none'", "object-src 'none'; worker-src 'unsafe-eval'");
  assert.match(checkFrameHtml(evalAllowed).join('\n'), /unsafe-eval/);
  assert.match(checkFrameHtml(goodFrame.replace(/<meta[^>]+>/, '')).join('\n'), /CSP meta가 없습니다/);
  assert.match(checkFrameHtml(goodFrame.replace('src="hand3d.js"', 'src="https://cdn.example.com/three.js"')).join('\n'), /로드 태그|외부 리소스/);
});

test('main page validation allows frame-src self and nothing else new', () => {
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; media-src data:; connect-src 'none'; font-src 'none'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const page = content => `<meta http-equiv="Content-Security-Policy" content="${content}"><body>app</body>`;
  assert.deepEqual(checkMainHtml(page(csp)), []);
  assert.match(checkMainHtml(page(csp.replace("frame-src 'self'", "frame-src *"))).join('\n'), /CSP가 예상과 다릅니다/);
  assert.match(checkMainHtml(page(csp.replace("connect-src 'none'", "connect-src 'self'"))).join('\n'), /CSP가 예상과 다릅니다/);
  assert.match(checkMainHtml(`${page(csp)}<iframe src="3d/hand3d.html"></iframe>`).join('\n'), /정적 <iframe>/);
  assert.match(checkMainHtml(`${page(csp)}<script>new WebGLRenderer()</script>`).join('\n'), /three\.js가 단일 파일 앱에/);
});
