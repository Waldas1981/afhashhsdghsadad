import { test, expect } from '@playwright/test';
import { stat } from 'node:fs/promises';

const open = async (page) => {
  await page.goto('/');
  await expect(page.locator('#fileName')).toHaveText('night-city.jpg');
  await expect(page.locator('#previewCanvas')).toBeVisible();
  await expect.poll(() => page.locator('#previewCanvas').evaluate((canvas) => canvas.getContext('2d').getImageData(10, 10, 1, 1).data[3])).toBe(255);
};

test('demo, presets, comparison and keyword suggestions work', async ({ page }) => {
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(page.getByRole('heading', { name: 'Make it anime.' })).toBeVisible();
  await expect(page.locator('[data-preset="cinematic"]')).toHaveAttribute('aria-pressed', 'true');
  const initial = await page.locator('#previewCanvas').evaluate((canvas) => canvas.toDataURL());
  await page.locator('[data-preset="neon"]').click();
  await expect(page.locator('[data-preset="neon"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.locator('#previewCanvas').evaluate((canvas) => canvas.toDataURL())).not.toBe(initial);
  await page.getByRole('button', { name: 'Split' }).click();
  await expect(page.locator('#splitLine')).toBeVisible();
  await page.locator('[data-compare="original"]').click();
  await expect(page.locator('#splitLine')).toBeHidden();
  await page.locator('#directionInput').fill('dreamy pastel');
  await page.getByRole('button', { name: 'Suggest a look' }).click();
  await expect(page.locator('[data-preset="dream"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('exports a real PNG and opens help', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Export edit' }).first().click();
  await expect(page.locator('#exportDialog')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PNG' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('kira-night-city.png');
  expect((await stat(await download.path())).size).toBeGreaterThan(10000);
  await page.getByRole('button', { name: /How it works/ }).click();
  await expect(page.locator('#helpDialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).first().click();
  await expect(page.locator('#helpDialog')).toBeHidden();
});

test('runs real AnimeGAN inference from same-origin assets', async ({ page }) => {
  const external = [];
  page.on('request', (request) => { if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:5173')) external.push(request.url()); });
  await open(page);
  const initial = await page.locator('#previewCanvas').evaluate((canvas) => canvas.toDataURL());
  await page.getByRole('button', { name: 'Apply anime AI' }).click();
  await expect(page.locator('#aiToggle')).toHaveAttribute('aria-checked', 'true', { timeout: 90000 });
  await expect(page.locator('#aiStrengthRow')).toBeVisible();
  await expect.poll(() => page.locator('#previewCanvas').evaluate((canvas) => canvas.toDataURL())).not.toBe(initial);
  expect(external).toEqual([]);
});

test('opens and exports a short uploaded video', async ({ page }) => {
  await open(page);
  const data = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90;
    const context = canvas.getContext('2d');
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const finished = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start(); let frame = 0;
    const timer = setInterval(() => { context.fillStyle = frame++ % 2 ? '#f970ac' : '#3159b5'; context.fillRect(0, 0, 160, 90); }, 65);
    await new Promise((resolve) => setTimeout(resolve, 1000)); clearInterval(timer); recorder.stop(); await finished;
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()));
  });
  await page.locator('#fileInput').setInputFiles({ name: 'sample.webm', mimeType: 'video/webm', buffer: Buffer.from(data) });
  await expect(page.locator('#fileName')).toHaveText('sample.webm');
  await expect(page.locator('#previewMode')).toHaveText('Video');
  await expect(page.locator('#videoControls')).toBeVisible();
  await page.getByRole('button', { name: 'Export edit' }).first().click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#downloadButton').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/kira-sample\.(webm|mp4)$/);
  expect((await stat(await download.path())).size).toBeGreaterThan(1000);
});

test('mobile layout fits the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.locator('.mobile-export')).toBeVisible();
});

test('local scene builder generates an original anime still', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Generate scenes/ }).click();
  await page.locator('#generationPrompt').fill('forest shrine with fireflies and a quiet anime character');
  await page.locator('#animateScene').uncheck();
  await page.locator('#generateButton').click();
  await expect(page.locator('#fileName')).toHaveText('kira-forest.png');
  await expect(page.locator('#previewMode')).toHaveText('Image');
  await expect(page.locator('#generateDialog')).toBeHidden();
});

test('local scene builder animates an original anime scene', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Generate scenes/ }).click();
  await page.locator('#generationPrompt').fill('action swordsman with cyan energy');
  await page.locator('#sceneDuration').selectOption('3');
  await page.locator('#generateButton').click();
  await expect(page.locator('#fileName')).toHaveText(/kira-action\.(webm|mp4)$/);
  await expect(page.locator('#previewMode')).toHaveText('Video');
  await expect(page.locator('#videoControls')).toBeVisible();
});

test('hosted ComfyUI generation loads into the editor', async ({ page }) => {
  const { readFile } = await import('node:fs/promises');
  const image = await readFile('public/demo/night-city.jpg');
  await page.route('https://comfy.example.test/**', async (route) => {
    const url = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname === '/prompt') return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ prompt_id: 'job-1', node_errors: {} }) });
    if (url.pathname === '/history/job-1') return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ 'job-1': { status: { status_str: 'success' }, outputs: { '7': { images: [{ filename: 'anime.jpg', subfolder: '', type: 'output' }] } } } }) });
    if (url.pathname === '/view') return route.fulfill({ status: 200, headers, contentType: 'image/jpeg', body: image });
    return route.fulfill({ status: 404, headers });
  });
  await open(page);
  await page.getByRole('button', { name: /Generate scenes/ }).click();
  await page.locator('#generationEngine').selectOption('comfy');
  await page.locator('#generationPrompt').fill('original anime scene in a neon city');
  await page.locator('#comfyEndpoint').fill('https://comfy.example.test');
  await page.locator('#generateButton').click();
  await expect(page.locator('#fileName')).toHaveText('anime.jpg');
  await expect(page.locator('#previewMode')).toHaveText('Image');
});

test('multi-clip sequence can select, remove and export with speed and transitions', async ({ page }) => {
  await open(page);
  const data = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90;
    const context = canvas.getContext('2d'); const stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const finished = new Promise((resolve) => { recorder.onstop = resolve; }); recorder.start(); let frame = 0;
    const timer = setInterval(() => { context.fillStyle = frame++ % 2 ? '#f970ac' : '#3159b5'; context.fillRect(0, 0, 160, 90); }, 60);
    await new Promise((resolve) => setTimeout(resolve, 1100)); clearInterval(timer); recorder.stop(); await finished; stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()));
  });
  const file = (name) => ({ name, mimeType: 'video/webm', buffer: Buffer.from(data) });
  await page.locator('#fileInput').setInputFiles(file('one.webm'));
  await expect(page.locator('#fileName')).toHaveText('one.webm');
  await page.locator('#clipInput').setInputFiles([file('two.webm'), file('three.webm')]);
  await expect(page.locator('#timelineCount')).toHaveText('3 clips');
  await page.getByRole('button', { name: 'Play video' }).click();
  await expect(page.locator('#fileName')).toHaveText('two.webm', { timeout: 7000 });
  await page.getByRole('button', { name: 'Pause video' }).click();
  await page.getByRole('button', { name: 'Select two.webm' }).click();
  await expect(page.locator('#fileName')).toHaveText('two.webm');
  await page.locator('#speed').selectOption('2'); await page.locator('#transition').selectOption('flash'); await page.locator('#speedLines').click();
  await expect(page.locator('#speedLines')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Remove three.webm' }).click();
  await expect(page.locator('#timelineCount')).toHaveText('2 clips');
  await page.getByRole('button', { name: 'Export edit' }).first().click();
  const downloadPromise = page.waitForEvent('download'); await page.locator('#downloadButton').click();
  const download = await downloadPromise; expect(download.suggestedFilename()).toMatch(/kira-two\.(webm|mp4)$/); expect((await stat(await download.path())).size).toBeGreaterThan(1000);
  await page.getByRole('button', { name: 'Remove two.webm' }).click();
  await expect(page.locator('#timelineCount')).toHaveText('1 item'); await expect(page.locator('#sequenceList')).toBeHidden();
});

test('music beat detection enables beat pulses', async ({ page }) => {
  await open(page);
  const data = await page.evaluate(() => {
    const rate = 8000; const samples = rate * 4; const buffer = new ArrayBuffer(44 + samples * 2); const view = new DataView(buffer);
    const write = (offset, text) => { for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index)); };
    write(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); write(8, 'WAVE'); write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, samples * 2, true);
    for (let i = 0; i < samples; i++) { const second = i / rate; const phase = (second * 2) % 1; const value = phase < 0.08 ? 24000 : 0; view.setInt16(44 + i * 2, value, true); }
    return Array.from(new Uint8Array(buffer));
  });
  await page.locator('#musicInput').setInputFiles({ name: 'beat.wav', mimeType: 'audio/wav', buffer: Buffer.from(data) });
  await expect(page.locator('#musicLabel')).toHaveText('beat.wav');
  await page.getByRole('button', { name: /Generate scenes/ }).click(); await page.locator('#generationPrompt').fill('action scene'); await page.locator('#sceneDuration').selectOption('3'); await page.locator('#generateButton').click();
  await expect(page.locator('#fileName')).toHaveText(/kira-action\.(webm|mp4)$/);
  await page.locator('#detectBeats').click(); await expect(page.locator('#beatSync')).toHaveAttribute('aria-checked', 'true'); await expect(page.locator('#beatsStatus')).toContainText('BPM');
});

test('generation validation is visible inside the dialog', async ({ page }) => {
  await open(page); await page.getByRole('button', { name: 'Generate scenes' }).click();
  await page.locator('#generateButton').click(); await expect(page.locator('#generationError')).toBeVisible();
  await expect(page.locator('#generationError')).toContainText('Describe the anime scene');
  await page.locator('#generationPrompt').fill('anime city'); await page.locator('#generationEngine').selectOption('comfy');
  await page.locator('#generateButton').click(); await expect(page.locator('#generationError')).toContainText('hosted ComfyUI HTTPS URL');
});
