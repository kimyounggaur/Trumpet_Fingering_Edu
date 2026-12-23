import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import * as esbuild from 'esbuild';

/**
 * Builds the optional 3D hand module next to the single-file app:
 *
 *   dist/3d/hand3d.html   frame document (own CSP, loaded in an iframe)
 *   dist/3d/hand3d.js     three.js + GLTFLoader + the hand rig, one IIFE
 *   dist/3d/*.glb         the two hands: mesh, bones, clips (no pictures inside)
 *   dist/3d/*.webp        skin and nail pictures, shared by both hands
 *   dist/3d/LICENSES.txt  licences of the hand shape, the skin photographs and the 3D code
 *
 * The main index.html never imports any of this; it only opens the frame when
 * the learner switches to the 3D view, so its 350 KB / no-network contract holds.
 */

export const HAND3D_MODELS = Object.freeze([
  'trumpet_right_hand_web.glb',
  'trumpet_left_hand_web.glb',
]);

export const HAND3D_PICTURES = Object.freeze([
  'skin_color_2k.webp',
  'skin_normal_2k.webp',
  'skin_surface_2k.webp',
  'nail_color.webp',
  'nail_normal.webp',
]);

export const HAND3D_LICENSE = 'LICENSES.txt';

/** scriptBytes and modelBytes are per file, pictureBytes and totalBytes for all of them together. */
export const HAND3D_BUDGET = Object.freeze({
  scriptBytes: 1_000_000,
  modelBytes: 900_000,
  pictureBytes: 1_800_000,
  totalBytes: 4_000_000,
});

export async function buildHand3D({ appDir, distDir }) {
  const sourceDir = path.join(appDir, 'src', 'hand3d');
  const assetDir = path.join(appDir, 'assets', 'hand3d');
  const outputDir = path.join(distDir, '3d');

  const sizes = {};
  for (const name of [...HAND3D_MODELS, ...HAND3D_PICTURES]) sizes[name] = (await stat(path.join(assetDir, name))).size;
  const overBudget = HAND3D_MODELS.find(name => sizes[name] > HAND3D_BUDGET.modelBytes);
  if (overBudget) {
    throw new Error(`${overBudget} ${sizes[overBudget]} bytes가 ${HAND3D_BUDGET.modelBytes} bytes 예산을 초과했습니다.`);
  }
  const pictureBytes = HAND3D_PICTURES.reduce((sum, name) => sum + sizes[name], 0);
  if (pictureBytes > HAND3D_BUDGET.pictureBytes) {
    throw new Error(`피부 그림 ${pictureBytes} bytes가 ${HAND3D_BUDGET.pictureBytes} bytes 예산을 초과했습니다.`);
  }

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
    define: { __HAND3D_BYTES__: JSON.stringify(sizes) },
  });
  const script = bundle.outputFiles[0].text.trim();
  const html = await readFile(path.join(sourceDir, 'frame.html'), 'utf8');

  const scriptBytes = Buffer.byteLength(script, 'utf8');
  if (scriptBytes > HAND3D_BUDGET.scriptBytes) {
    throw new Error(`3D 모듈 ${scriptBytes} bytes가 ${HAND3D_BUDGET.scriptBytes} bytes 예산을 초과했습니다.`);
  }

  // Start clean, so a file dropped from the list above does not linger in the deployment.
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });
  await Promise.all([
    writeFile(path.join(outputDir, 'hand3d.js'), `${script}\n`, 'utf8'),
    writeFile(path.join(outputDir, 'hand3d.html'), html, 'utf8'),
  ]);

  for (const name of [...Object.keys(sizes), HAND3D_LICENSE]) {
    await copyFile(path.join(assetDir, name), path.join(outputDir, name));
  }

  return { output: 'dist/3d', scriptBytes, files: sizes };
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
