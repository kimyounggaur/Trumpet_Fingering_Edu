import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import * as esbuild from 'esbuild';

/**
 * Builds the optional 3D hand module next to the single-file app:
 *
 *   dist/3d/hand3d.html   frame document (own CSP, loaded in an iframe)
 *   dist/3d/hand3d.js     three.js + GLTFLoader + the hand rig, one IIFE
 *   dist/3d/*.glb         web-size hand models (1K textures)
 *
 * The main index.html never imports any of this; it only opens the frame when
 * the learner switches to the 3D view, so its 350 KB / no-network contract holds.
 */

export const HAND3D_MODELS = Object.freeze([
  'trumpet_right_hand_web.glb',
  'trumpet_left_hand_web.glb',
]);

export const HAND3D_BUDGET = Object.freeze({
  scriptBytes: 1_000_000,
  modelBytes: 4_200_000,
});

export async function buildHand3D({ appDir, distDir }) {
  const sourceDir = path.join(appDir, 'src', 'hand3d');
  const assetDir = path.join(appDir, 'assets', 'hand3d');
  const outputDir = path.join(distDir, '3d');

  const bundle = await esbuild.build({
    entryPoints: [path.join(sourceDir, 'frame.js')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    legalComments: 'none',
    treeShaking: true,
    charset: 'utf8',
  });
  const script = bundle.outputFiles[0].text.trim();
  const html = await readFile(path.join(sourceDir, 'frame.html'), 'utf8');

  const scriptBytes = Buffer.byteLength(script, 'utf8');
  if (scriptBytes > HAND3D_BUDGET.scriptBytes) {
    throw new Error(`3D 모듈 ${scriptBytes} bytes가 ${HAND3D_BUDGET.scriptBytes} bytes 예산을 초과했습니다.`);
  }

  await mkdir(outputDir, { recursive: true });
  await Promise.all([
    writeFile(path.join(outputDir, 'hand3d.js'), `${script}\n`, 'utf8'),
    writeFile(path.join(outputDir, 'hand3d.html'), html, 'utf8'),
  ]);

  const models = {};
  for (const name of HAND3D_MODELS) {
    const source = path.join(assetDir, name);
    const { size } = await stat(source);
    if (size > HAND3D_BUDGET.modelBytes) {
      throw new Error(`${name} ${size} bytes가 ${HAND3D_BUDGET.modelBytes} bytes 예산을 초과했습니다.`);
    }
    await copyFile(source, path.join(outputDir, name));
    models[name] = size;
  }

  return { output: 'dist/3d', scriptBytes, models };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const appDir = path.resolve(scriptDir, '..');
  console.log(JSON.stringify(
    await buildHand3D({ appDir, distDir: path.resolve(appDir, '..', 'dist') }),
    null,
    2,
  ));
}
