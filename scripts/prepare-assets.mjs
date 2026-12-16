import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = resolve(root, 'node_modules/onnxruntime-web/dist');
const wasmDir = resolve(root, 'public/wasm');
const modelDir = resolve(root, 'public/models');
const modelPath = resolve(modelDir, 'animegan-face.onnx');
const model = {
  url: 'https://api.github.com/repos/josephrocca/anime-gan-v2-web/git/blobs/6eac40035d84611c5262e4a1dd3edb39aab74670',
  size: 8610838,
  sha256: 'd389e9ceddeca2a81aa6c6283c90a919a478f0c81762d3387261ec666a65ae61',
};

const hash = (data) => createHash('sha256').update(data).digest('hex');
const valid = (data) => data.length === model.size && hash(data) === model.sha256;

await Promise.all([mkdir(wasmDir, { recursive: true }), mkdir(modelDir, { recursive: true })]);
for (const name of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  await copyFile(resolve(runtime, name), resolve(wasmDir, name));
}

try {
  if (valid(await readFile(modelPath))) {
    console.log('Model already present and verified.');
    process.exit(0);
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const headers = { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'kira-anime-editor' };
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (token) headers.Authorization = `Bearer ${token}`;
let data;
try {
  const response = await fetch(model.url, { headers, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Could not download the pinned anime model: HTTP ${response.status}`);
  data = Buffer.from(await response.arrayBuffer());
} catch (error) {
  if (error.message?.includes('HTTP ')) throw error;
  try {
    data = execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '60', '--header', 'Accept: application/vnd.github.raw+json', '--user-agent', 'kira-anime-editor', model.url], { maxBuffer: 20 * 1024 * 1024 });
  } catch (fallbackError) {
    const detail = (fallbackError.stderr?.toString().trim() || fallbackError.message || '').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');
    throw new Error(`Could not download the pinned anime model. Check your GitHub connection and try again.${detail ? ` ${detail}` : ''}`);
  }
}
if (!valid(data)) throw new Error(`The anime model failed its SHA-256 check (${data.length} bytes).`);
await writeFile(modelPath, data);
console.log(`Verified anime model: ${model.sha256}`);
