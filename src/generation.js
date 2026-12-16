import { clamp, getCoverRect } from './effects.js';

export const SCENES = {
  city: { name: 'Neon city', asset: 'demo/night-city.jpg', keywords: /(city|neon|night|street|urban|rain|rooftop)/, preset: 'neon', motion: 'pan', particles: 'rain' },
  sunset: { name: 'Sunset rooftop', asset: 'demo/sunset-rooftop.jpg', keywords: /(sunset|sunrise|warm|golden|orange|rooftop|sky)/, preset: 'vintage', motion: 'zoom', particles: 'spark' },
  forest: { name: 'Forest shrine', asset: 'demo/forest-shrine.jpg', keywords: /(forest|shrine|tree|nature|green|temple|spirit|firefl)/, preset: 'dream', motion: 'pan', particles: 'firefly' },
  action: { name: 'Action sky', asset: 'demo/action-sky.jpg', keywords: /(action|fight|battle|sword|energy|power|speed|lightning)/, preset: 'cinematic', motion: 'zoom', particles: 'spark' },
};

export function selectScene(prompt, explicit = 'auto') {
  if (explicit !== 'auto' && SCENES[explicit]) return explicit;
  const text = String(prompt || '').toLowerCase();
  if (SCENES.action.keywords.test(text)) return 'action';
  if (SCENES.forest.keywords.test(text)) return 'forest';
  if (/(sunset|sunrise|warm|golden|orange)/.test(text)) return 'sunset';
  if (SCENES.city.keywords.test(text)) return 'city';
  return 'city';
}

export function hashSeed(value) {
  const text = String(value || 'kira');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}

export function seededRandom(seed) {
  let value = hashSeed(seed) || 1;
  return () => { value = (value * 16807) % 2147483647; return (value - 1) / 2147483646; };
}

export function sceneAsset(key) {
  return new URL(SCENES[key]?.asset || SCENES.city.asset, document.baseURI).href;
}

export async function loadSceneImage(key) {
  const image = new Image(); image.decoding = 'async'; image.src = sceneAsset(key); await image.decode(); return image;
}

export function sceneParticles(prompt, key) {
  const text = String(prompt || '').toLowerCase();
  if (/(snow|winter|ice)/.test(text)) return 'snow';
  if (/(rain|storm|wet)/.test(text)) return 'rain';
  if (/(firefl|spirit|magic)/.test(text)) return 'firefly';
  if (/(spark|energy|action|battle|fight)/.test(text)) return 'spark';
  return SCENES[key]?.particles || 'none';
}

export function renderScene(canvas, image, { time = 0, duration = 4, motion = 'zoom', seed = 'kira', prompt = '', key = 'city' } = {}) {
  const context = canvas.getContext('2d');
  const width = canvas.width, height = canvas.height;
  const progress = duration > 0 ? clamp(time / duration) : 0;
  const base = getCoverRect(image.naturalWidth || image.width, image.naturalHeight || image.height, width, height);
  let zoom = 1, x = base.x, y = base.y;
  if (motion === 'zoom') zoom = 1.04 + progress * 0.10;
  if (motion === 'pan') { zoom = 1.10; x += (progress - 0.5) * width * 0.08; }
  if (motion === 'pulse') zoom = 1.04 + Math.sin(progress * Math.PI * 2) * 0.025;
  const drawWidth = base.width * zoom, drawHeight = base.height * zoom;
  x -= (drawWidth - base.width) / 2; y -= (drawHeight - base.height) / 2;
  context.clearRect(0, 0, width, height); context.fillStyle = '#080a14'; context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
  context.drawImage(image, x, y, drawWidth, drawHeight);
  const random = seededRandom(seed);
  const kind = sceneParticles(prompt, key);
  if (kind === 'rain') {
    context.strokeStyle = 'rgba(155,220,255,.28)'; context.lineWidth = Math.max(1, width / 900);
    for (let i = 0; i < 65; i++) { const rx = random() * width, ry = random() * height, speed = 0.5 + random(); const yy = (ry + time * height * speed * 0.35) % height; context.beginPath(); context.moveTo(rx, yy); context.lineTo(rx - width * 0.012, yy + height * 0.045); context.stroke(); }
  } else if (kind === 'snow') {
    context.fillStyle = 'rgba(240,249,255,.75)';
    for (let i = 0; i < 55; i++) { const rx = random() * width, ry = random() * height, radius = 1 + random() * 2; const yy = (ry + time * 22) % height; context.beginPath(); context.arc(rx + Math.sin(time + i) * 8, yy, radius, 0, Math.PI * 2); context.fill(); }
  } else if (kind === 'firefly' || kind === 'spark') {
    for (let i = 0; i < 35; i++) { const rx = random() * width, ry = random() * height, radius = 1 + random() * 2.2; const xx = rx + Math.sin(time * 0.7 + i) * 18, yy = ry + Math.cos(time * 0.6 + i) * 12; context.fillStyle = kind === 'firefly' ? `rgba(156,255,196,${0.3 + random() * 0.6})` : `rgba(255,171,217,${0.3 + random() * 0.6})`; context.shadowColor = kind === 'firefly' ? '#8dffc0' : '#ff75bd'; context.shadowBlur = 9; context.beginPath(); context.arc(xx, yy, radius, 0, Math.PI * 2); context.fill(); }
    context.shadowBlur = 0;
  }
  if (key === 'action' || /speed|impact|action/.test(String(prompt).toLowerCase())) {
    context.save(); context.strokeStyle = 'rgba(210,230,255,.28)'; context.lineWidth = 1;
    for (let i = 0; i < 20; i++) { const angle = random() * Math.PI * 2; const distance = width * (0.32 + random() * 0.3); const x1 = width / 2 + Math.cos(angle) * distance, y1 = height / 2 + Math.sin(angle) * distance; context.beginPath(); context.moveTo(x1, y1); context.lineTo(x1 + Math.cos(angle) * 70, y1 + Math.sin(angle) * 70); context.stroke(); }
    context.restore();
  }
}

export async function recordScene({ image, duration = 4, motion = 'zoom', seed = 'kira', prompt = '', key = 'city', width = 1280, height = 720, onProgress = () => {}, signal }) {
  if (signal?.aborted) throw new Error('Scene generation was cancelled.');
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) throw new Error('Scene animation needs a browser with MediaRecorder support. Try Chrome or Edge.');
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const stream = canvas.captureStream(30);
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const mimeType = types.find((type) => MediaRecorder.isTypeSupported?.(type));
  if (!mimeType) { stream.getTracks().forEach((track) => track.stop()); throw new Error('This browser cannot record generated scenes. Try Chrome or Edge.'); }
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks = [];
  const finished = new Promise((resolve, reject) => { recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); }; recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] })); recorder.onerror = (event) => reject(event.error || new Error('Scene recording failed.')); });
  const abort = () => { if (recorder.state !== 'inactive') recorder.stop(); };
  signal?.addEventListener('abort', abort, { once: true });
  renderScene(canvas, image, { time: 0, duration, motion, seed, prompt, key });
  recorder.start(250);
  const start = performance.now();
  try {
    await new Promise((resolve) => {
      const frame = () => {
        const elapsed = (performance.now() - start) / 1000;
        if (elapsed >= duration || signal?.aborted) { resolve(); return; }
        renderScene(canvas, image, { time: elapsed, duration, motion, seed, prompt, key });
        onProgress(clamp(elapsed / duration)); requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await finished;
    if (signal?.aborted) throw new Error('Scene generation was cancelled.');
    return { blob, extension: mimeType.includes('mp4') ? 'mp4' : 'webm' };
  } finally { stream.getTracks().forEach((track) => track.stop()); signal?.removeEventListener('abort', abort); }
}

export function validateEndpoint(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Enter a valid HTTPS ComfyUI URL.'); }
  if (url.protocol !== 'https:') throw new Error('The ComfyUI endpoint must use HTTPS.');
  if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname)) throw new Error('Use a hosted HTTPS endpoint, not localhost.');
  if (url.username || url.password || url.search || url.hash) throw new Error('Use a base endpoint URL without credentials, query parameters or fragments.');
  return url.href.replace(/\/$/, '');
}

export function mediaMime(name, kind, supplied = '') {
  if (/^(image|video)\//i.test(supplied)) return supplied;
  const extension = String(name || '').split('.').pop().toLowerCase();
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' })[extension] || (kind === 'video' ? 'video/mp4' : 'image/png');
}

export function buildWorkflow({ prompt, negative = 'blurry, low quality, watermark, text', checkpoint = 'anime-model.safetensors', width = 768, height = 432, seed = 123456 }) {
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: checkpoint } },
    '2': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['1', 1] } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['1', 1] } },
    '4': { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
    '5': { class_type: 'KSampler', inputs: { seed, steps: 24, cfg: 7, sampler_name: 'euler', scheduler: 'normal', denoise: 1, model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0] } },
    '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
    '7': { class_type: 'SaveImage', inputs: { filename_prefix: 'kira', images: ['6', 0] } },
  };
}

export function prepareWorkflow(workflow, { prompt, negative, seed, width, height } = {}) {
  const graph = JSON.parse(JSON.stringify(workflow));
  const textNodes = Object.values(graph).filter((node) => /CLIPTextEncode|Text Multiline|TextEncode/i.test(node.class_type || '') && typeof node.inputs?.text === 'string');
  if (textNodes[0] && prompt) textNodes[0].inputs.text = prompt;
  if (textNodes[1] && negative) textNodes[1].inputs.text = negative;
  for (const node of Object.values(graph)) {
    if (/KSampler/i.test(node.class_type || '') && node.inputs && Number.isFinite(seed)) node.inputs.seed = seed;
    if (/EmptyLatentImage/i.test(node.class_type || '') && node.inputs) { if (width) node.inputs.width = width; if (height) node.inputs.height = height; }
  }
  return graph;
}

async function jsonRequest(url, options) {
  let response;
  try { response = await fetch(url, options); } catch { throw new Error('Could not reach ComfyUI. Use an HTTPS endpoint that allows this site via CORS.'); }
  if (!response.ok) {
    let detail = ''; try { detail = (await response.json()).error?.message || ''; } catch { /* non-JSON error */ }
    throw new Error(`ComfyUI returned HTTP ${response.status}${detail ? `: ${detail}` : ''}.`);
  }
  return response.json();
}

export async function generateComfy({ endpoint, workflow, prompt, negative, seed, width, height, onProgress = () => {}, signal }) {
  const base = validateEndpoint(endpoint);
  const graph = prepareWorkflow(workflow, { prompt, negative, seed, width, height });
  onProgress('Submitting anime scene to ComfyUI…');
  const queued = await jsonRequest(`${base}/prompt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: graph, client_id: crypto.randomUUID() }), signal });
  if (queued.node_errors && Object.keys(queued.node_errors).length) throw new Error('ComfyUI rejected the workflow. Check the checkpoint name and installed nodes.');
  if (!queued.prompt_id) throw new Error('ComfyUI did not return a job ID.');
  const id = queued.prompt_id;
  const deadline = Date.now() + 10 * 60 * 1000;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error('Generation was cancelled.');
    const history = await jsonRequest(`${base}/history/${encodeURIComponent(id)}`, { signal });
    const entry = history[id];
    if (entry?.status?.status_str === 'error') throw new Error('ComfyUI reported a generation error. Check the workflow and model.');
    if (entry?.outputs && Object.keys(entry.outputs).length) {
      const files = Object.values(entry.outputs).flatMap((output) => [...(output.images || []), ...(output.gifs || []), ...(output.videos || [])]);
      const supported = files.filter((item) => /\.(png|jpe?g|webp|mp4|webm)$/i.test(item.filename || ''));
      const file = supported.find((item) => /\.(mp4|webm)$/i.test(item.filename) && item.type === 'output') || supported.find((item) => /\.(mp4|webm)$/i.test(item.filename)) || supported.find((item) => item.type === 'output') || supported[0];
      if (!file) throw new Error('ComfyUI completed but returned no supported image or video.');
      const url = new URL(`${base}/view`); url.searchParams.set('filename', file.filename); url.searchParams.set('subfolder', file.subfolder || ''); url.searchParams.set('type', file.type || 'output');
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`ComfyUI could not return the generated file (HTTP ${response.status}).`);
      const blob = await response.blob();
      return { blob, name: file.filename, kind: /\.(mp4|webm)$/i.test(file.filename) ? 'video' : 'image' };
    }
    onProgress('ComfyUI is generating your anime scene…');
    await new Promise((resolve) => { const timer = setTimeout(done, 1500); function done() { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); } signal?.addEventListener('abort', done, { once: true }); });
  }
  throw new Error('ComfyUI timed out after 10 minutes. Try a smaller workflow or a faster GPU.');
}
