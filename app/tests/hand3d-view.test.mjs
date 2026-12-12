import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CAMERA } from '../src/hand3d/protocol.js';
import { DEFAULT_MODE, loadPreference } from '../src/hand3d-view.js';

const KEY = 'trumpet-fingering-view-v1';
const DEFAULTS = { mode: '3d', camera: DEFAULT_CAMERA };

function storageWith(value) {
  return { getItem: key => (key === KEY ? value : null) };
}

test('the 3D view is the default when nothing is saved', () => {
  assert.equal(DEFAULT_MODE, '3d');
  assert.deepEqual(loadPreference(storageWith(null)), DEFAULTS);
  assert.deepEqual(loadPreference(undefined), DEFAULTS);
});

test('a page that ships without 3D opens in its own first-visit view, and a saved choice still wins', () => {
  assert.deepEqual(loadPreference(storageWith(null), '2d'), { mode: '2d', camera: DEFAULT_CAMERA });
  const saved = JSON.stringify({ version: 1, mode: '3d', camera: 'top' });
  assert.deepEqual(loadPreference(storageWith(saved), '2d'), { mode: '3d', camera: 'top' });
});

test('a saved 2D choice is respected', () => {
  const saved = JSON.stringify({ version: 1, mode: '2d', camera: 'top' });
  assert.deepEqual(loadPreference(storageWith(saved)), { mode: '2d', camera: 'top' });
});

test('a saved 3D choice and its camera are kept', () => {
  const saved = JSON.stringify({ version: 1, mode: '3d', camera: 'left' });
  assert.deepEqual(loadPreference(storageWith(saved)), { mode: '3d', camera: 'left' });
});

test('a camera saved without a mode still opens in the default 3D', () => {
  const saved = JSON.stringify({ version: 1, camera: 'side' });
  assert.deepEqual(loadPreference(storageWith(saved)), { mode: '3d', camera: 'side' });
});

test('unreadable or unknown saved values fall back to the default', () => {
  const cases = [
    JSON.stringify({ version: 1, mode: 'vr', camera: 'moon' }),
    JSON.stringify({ version: 2, mode: '2d', camera: 'top' }),
    JSON.stringify({ mode: '2d', camera: 'top' }),
    '{not json',
    '42',
    'null',
  ];
  for (const value of cases) {
    assert.deepEqual(loadPreference(storageWith(value)), DEFAULTS, value);
  }
});

test('a storage that throws falls back to the default', () => {
  const storage = {
    getItem() {
      throw new Error('storage denied');
    },
  };
  assert.deepEqual(loadPreference(storage), DEFAULTS);
});
