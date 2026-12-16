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
