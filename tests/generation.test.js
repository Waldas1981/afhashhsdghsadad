import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkflow, hashSeed, mediaMime, prepareWorkflow, selectScene, seededRandom, validateEndpoint } from '../src/generation.js';
import { beatPulse, detectPeaks, estimateBpm } from '../src/beats.js';

test('scene selection maps prompts to original anime scenes', () => {
  assert.equal(selectScene('neon city in the rain'), 'city');
  assert.equal(selectScene('warm sunset on a rooftop'), 'sunset');
  assert.equal(selectScene('forest shrine with fireflies'), 'forest');
  assert.equal(selectScene('swordsman action and lightning'), 'action');
  assert.equal(selectScene('anything', 'forest'), 'forest');
  assert.equal(selectScene('unrecognized'), 'city');
});

test('seeded generation is deterministic', () => {
  const a = seededRandom('kira'); const b = seededRandom('kira');
  assert.equal(a(), b()); assert.equal(a(), b()); assert.notEqual(hashSeed('kira'), hashSeed('other'));
});

test('ComfyUI workflow is valid and can be updated without mutating input', () => {
  const workflow = buildWorkflow({ prompt: 'anime city', checkpoint: 'test.safetensors', seed: 7 });
  assert.equal(workflow['1'].inputs.ckpt_name, 'test.safetensors');
  const updated = prepareWorkflow(workflow, { prompt: 'new scene', negative: 'bad', seed: 9, width: 512, height: 768 });
  assert.equal(updated['2'].inputs.text, 'new scene'); assert.equal(updated['3'].inputs.text, 'bad');
  assert.equal(updated['4'].inputs.width, 512); assert.equal(updated['4'].inputs.height, 768); assert.equal(updated['5'].inputs.seed, 9);
  assert.equal(workflow['2'].inputs.text, 'anime city');
});

test('ComfyUI endpoint validation rejects insecure and local URLs', () => {
  assert.equal(validateEndpoint('https://example.com/comfy/'), 'https://example.com/comfy');
  assert.throws(() => validateEndpoint('http://example.com'), /HTTPS/);
  assert.throws(() => validateEndpoint('https://localhost:8188'), /localhost/);
  assert.throws(() => validateEndpoint('not a url'), /valid/);
  assert.throws(() => validateEndpoint('https://example.com?token=123'), /query/);
});

test('beat detection finds strong periodic peaks and estimates BPM', () => {
  const sampleRate = 1000; const samples = new Float32Array(sampleRate * 4);
  for (const second of [0.5, 1, 1.5, 2, 2.5, 3]) { for (let i = 0; i < 35; i++) samples[Math.round(second * sampleRate) + i] = 0.9; }
  const beats = detectPeaks(samples, sampleRate, { window: 0.05, minGap: 0.28 });
  assert.ok(beats.length >= 4); assert.ok(estimateBpm(beats) >= 100 && estimateBpm(beats) <= 140);
  assert.equal(beatPulse(1, [1]), 1); assert.equal(beatPulse(2, [1]), 0);
});

test('ComfyUI output MIME types are inferred when a host returns generic data', () => {
  assert.equal(mediaMime('scene.jpg', 'image', 'application/octet-stream'), 'image/jpeg');
  assert.equal(mediaMime('scene.webm', 'video', ''), 'video/webm');
  assert.equal(mediaMime('scene.png', 'image', 'image/png'), 'image/png');
});
