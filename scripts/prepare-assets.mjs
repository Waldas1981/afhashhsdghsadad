import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = resolve(root, 'node_modules/onnxruntime-web/dist');
const wasmDir = resolve(root, 'public/wasm');
const modelDir = resolve(root, 'public/models');
const modelPath = resolve(modelDir, 'animegan-face.onnx');
const model = {
  url: 'https://api.github.com/repos/josephrocca/anime-gan-v2-web/git/blobs/6eac40035d84611c5262e4a1dd3edb39aab74670',
  archiveUrl: 'https://codeload.github.com/josephrocca/anime-gan-v2-web/tar.gz/c46f6b02f5e4c3941fae5aca4473a1b58e807f90',
  archiveFile: 'anime-gan-v2.onnx',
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

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const errors = [];
async function download(url, raw = false) {
  const headers = { 'User-Agent': 'kira-anime-editor' };
  if (raw) headers.Accept = 'application/vnd.github.raw+json';
  if (raw && token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    try {
      const args = ['--fail', '--silent', '--show-error', '--location', '--max-time', '75', '--user-agent', 'kira-anime-editor'];
      if (raw) args.push('--header', 'Accept: application/vnd.github.raw+json');
      args.push(url);
      return execFileSync('curl', args, { maxBuffer: 64 * 1024 * 1024 });
    } catch (fallbackError) {
      const detail = fallbackError.stderr?.toString().trim() || fallbackError.message || '';
      throw new Error(`${error.message}; ${detail.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')}`);
    }
  }
}
function fromArchive(archive) {
  const tar = gunzipSync(archive);
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (!header[0]) break;
    const name = header.subarray(0, 100).toString().split('\0')[0];
    const size = Number.parseInt(header.subarray(124, 136).toString().replace(/\0/g, '').trim(), 8) || 0;
    if (name === model.archiveFile || name.endsWith(`/${model.archiveFile}`)) return tar.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error('The pinned model was not found in the source archive.');
}
let data;
try {
  data = await download(model.url, true);
  if (!valid(data)) throw new Error(`Pinned blob failed SHA-256 verification (${data.length} bytes).`);
} catch (error) {
  errors.push(error.message);
  try {
    data = fromArchive(await download(model.archiveUrl));
    if (!valid(data)) throw new Error(`Archive model failed SHA-256 verification (${data.length} bytes).`);
  } catch (archiveError) {
    errors.push(archiveError.message);
    throw new Error(`Could not download the pinned anime model. ${errors.join(' | ')}`);
  }
}
await writeFile(modelPath, data);
console.log(`Verified anime model: ${model.sha256}`);
