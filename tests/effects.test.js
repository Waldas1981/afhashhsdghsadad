import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, clamp, filterFor, getContainRect, getCoverRect, outputDimensions, settingsForPreset, suggestPreset } from '../src/effects.js';
import { formatTime, getRecordingType, getTrim } from '../src/video.js';
import { imageToTensor, tensorToImage } from '../src/ai.js';

test('presets provide distinct, valid looks and reset settings', () => {
  assert.equal(Object.keys(PRESETS).length, 6);
  assert.equal(settingsForPreset('original').intensity, 0);
  assert.equal(settingsForPreset('manga').letterbox, true);
  assert.equal(settingsForPreset('dream').letterbox, false);
  assert.equal(settingsForPreset('missing').intensity, 0);
  assert.match(filterFor(PRESETS.cinematic, DEFAULTS), /saturate\(/);
  assert.match(filterFor(PRESETS.manga, { ...DEFAULTS, intensity: 100 }), /saturate\(0\.000\)/);
});

test('keyword suggestions are transparent and return null for unknown text', () => {
  assert.equal(suggestPreset('electric pink neon'), 'neon');
  assert.equal(suggestPreset('soft pastel clouds'), 'dream');
  assert.equal(suggestPreset('black and white manga'), 'manga');
  assert.equal(suggestPreset('nostalgic sunset'), 'vintage');
  assert.equal(suggestPreset('dramatic cinematic'), 'cinematic');
  assert.equal(suggestPreset('keep it natural'), 'original');
  assert.equal(suggestPreset('something unrecognized'), null);
});

test('cover and contain calculations preserve aspect and center media', () => {
  assert.deepEqual(getCoverRect(1600, 900, 900, 900), { x: -350, y: 0, width: 1600, height: 900 });
  assert.deepEqual(getContainRect(1600, 900, 900, 900), { x: 0, y: 196.875, width: 900, height: 506.25 });
  assert.deepEqual(getCoverRect(0, 0, 1, 1), { x: 0, y: 0, width: 0, height: 0 });
  assert.equal(clamp(120), 1); assert.equal(clamp(-2), 0);
});

test('output dimensions are even and support landscape, portrait and square', () => {
  assert.deepEqual(outputDimensions(1920, 1080, 'original', '1080'), { width: 1920, height: 1080 });
  assert.deepEqual(outputDimensions(1920, 1080, '16:9', '720'), { width: 1280, height: 720 });
  assert.deepEqual(outputDimensions(1920, 1080, '9:16', '1080'), { width: 1080, height: 1920 });
  assert.deepEqual(outputDimensions(1920, 1080, '1:1', '720'), { width: 1280, height: 1280 });
  assert.deepEqual(outputDimensions(4000, 2000, 'original', 'original'), { width: 2048, height: 1024 });
});

test('video trims clamp to duration and 60 seconds', () => {
  assert.deepEqual(getTrim(120, 0, 120), { start: 0, end: 60 });
  assert.deepEqual(getTrim(120, 75, 120), { start: 75, end: 120 });
  assert.deepEqual(getTrim(20, -10, 100), { start: 0, end: 20 });
  assert.deepEqual(getTrim(20, 10, 5), { start: 10, end: 10 });
  assert.deepEqual(getTrim(20, 0, null), { start: 0, end: 20 });
  assert.equal(formatTime(65.9), '01:05'); assert.equal(formatTime(NaN), '00:00');
  assert.equal(getRecordingType(), null);
});

test('AI tensor conversion uses planar RGB and restores it', () => {
  const rgba = new Uint8ClampedArray([0, 127, 255, 255, 255, 0, 64, 255]);
  const input = imageToTensor(rgba);
  assert.equal(input.length, 6);
  assert.equal(input[0], -1); assert.equal(input[1], 1);
  assert.ok(Math.abs(input[2] - (127 / 127.5 - 1)) < 1e-7); assert.equal(input[3], -1);
  assert.equal(input[4], 1); assert.ok(Math.abs(input[5] - (64 / 127.5 - 1)) < 1e-7);
  const output = tensorToImage(new Float32Array([-1, 0, 1]), 1);
  assert.equal(output.length, 4);
  assert.equal(output[0], 0); assert.equal(output[1], 128); assert.equal(output[2], 255); assert.equal(output[3], 255);
});
