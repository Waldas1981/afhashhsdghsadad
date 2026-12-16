import { drawLetterboxed } from './effects.js';

let runtimePromise;
let sessionPromise;

function asset(path) {
  return new URL(path, document.baseURI).href;
}

async function loadRuntime() {
  if (!runtimePromise) {
    runtimePromise = import('onnxruntime-web/wasm').then((module) => {
      const ort = module.default || module;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = asset('wasm/');
      return ort;
    }).catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}

async function modelBytes(onProgress) {
  const response = await fetch(asset('models/animegan-face.onnx'));
  if (!response.ok) throw new Error(`The anime model could not be downloaded (HTTP ${response.status}).`);
  const length = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !length) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value); received += value.length;
    onProgress(`Loading anime model… ${Math.min(99, Math.round(received / length * 100))}%`);
  }
  const output = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}

async function loadSession(onProgress) {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await loadRuntime();
      if (typeof WebAssembly === 'undefined') throw new Error('This browser does not support WebAssembly. Try a current Chrome, Edge, Firefox or Safari.');
      const model = await modelBytes(onProgress);
      onProgress('Starting anime model…');
      return ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    })().catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

export function imageToTensor(data) {
  const pixels = data.length / 4;
  const tensor = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    tensor[i] = data[i * 4] / 127.5 - 1;
    tensor[pixels + i] = data[i * 4 + 1] / 127.5 - 1;
    tensor[pixels * 2 + i] = data[i * 4 + 2] / 127.5 - 1;
  }
  return tensor;
}

export function tensorToImage(data, size) {
  const pixels = size * size;
  const output = new Uint8ClampedArray(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    output[i * 4] = Math.max(0, Math.min(255, Math.round((data[i] * 0.5 + 0.5) * 255)));
    output[i * 4 + 1] = Math.max(0, Math.min(255, Math.round((data[pixels + i] * 0.5 + 0.5) * 255)));
    output[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((data[pixels * 2 + i] * 0.5 + 0.5) * 255)));
    output[i * 4 + 3] = 255;
  }
  return output;
}

export async function stylizeImage(source, onProgress = () => {}) {
  onProgress('Loading anime model…');
  const ort = await loadRuntime();
  const session = await loadSession(onProgress);
  onProgress('Applying anime style…');
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const rect = drawLetterboxed(source, canvas);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const input = imageToTensor(context.getImageData(0, 0, size, size).data);
  const inputName = session.inputNames[0] || 'input.1';
  const outputName = session.outputNames[0] || '940';
  const result = await session.run({ [inputName]: new ort.Tensor('float32', input, [1, 3, size, size]) });
  const resultTensor = result[outputName];
  if (!resultTensor || resultTensor.data.length < size * size * 3) throw new Error('The anime model returned an unexpected result.');
  const pixels = tensorToImage(resultTensor.data, size);
  context.putImageData(new ImageData(pixels, size, size), 0, 0);
  const output = document.createElement('canvas');
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const scale = Math.min(1, 2048 / Math.max(width, height));
  output.width = Math.max(1, Math.round(width * scale));
  output.height = Math.max(1, Math.round(height * scale));
  output.getContext('2d').drawImage(canvas, rect.x, rect.y, rect.width, rect.height, 0, 0, output.width, output.height);
  onProgress('Anime style ready.');
  return output;
}
