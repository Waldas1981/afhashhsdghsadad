export const PRESETS = {
  original: { name: 'Original', description: 'Keep it natural', color: '#b6b8ce', brightness: 1, contrast: 1, saturation: 1, hue: 0, tint: null, vignette: 0, grain: 0, letterbox: false },
  cinematic: { name: 'Cinematic', description: 'Deep shadows, rich color', color: '#f06b9e', brightness: 1.02, contrast: 1.15, saturation: 1.14, hue: -4, tint: [130, 75, 210], tintOpacity: 0.13, vignette: 0.23, grain: 0.11, letterbox: false },
  neon: { name: 'Neon nights', description: 'Electric pink & cyan', color: '#a98cff', brightness: 1.05, contrast: 1.22, saturation: 1.38, hue: 8, tint: [246, 43, 153], tintOpacity: 0.22, vignette: 0.30, grain: 0.13, letterbox: false },
  dream: { name: 'Dreamscape', description: 'Soft, luminous & pastel', color: '#78d9ef', brightness: 1.13, contrast: 0.91, saturation: 0.87, hue: -7, tint: [132, 151, 255], tintOpacity: 0.22, vignette: 0.13, grain: 0.07, letterbox: false },
  manga: { name: 'Manga ink', description: 'Graphic & monochrome', color: '#e9e8f2', brightness: 1.05, contrast: 1.42, saturation: 0, hue: 0, tint: null, vignette: 0.26, grain: 0.21, letterbox: true },
  vintage: { name: 'Vintage film', description: 'Warm, nostalgic grain', color: '#ffba7b', brightness: 1.04, contrast: 0.95, saturation: 0.85, hue: -5, tint: [255, 151, 75], tintOpacity: 0.22, vignette: 0.28, grain: 0.25, letterbox: true },
};

export const DEFAULTS = { preset: 'cinematic', intensity: 72, saturation: 100, contrast: 100, grain: 14, vignette: true, letterbox: false, ai: false, aiStrength: 70, aspect: 'original', quality: '1080', split: 50, speed: 1, transition: 'none', beatSync: false, speedLines: false };

export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function getCoverRect(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  if (!sourceWidth || !sourceHeight || !targetWidth || !targetHeight) return { x: 0, y: 0, width: 0, height: 0 };
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: (targetWidth - width) / 2, y: (targetHeight - height) / 2, width, height };
}

export function getContainRect(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  if (!sourceWidth || !sourceHeight || !targetWidth || !targetHeight) return { x: 0, y: 0, width: 0, height: 0 };
  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: (targetWidth - width) / 2, y: (targetHeight - height) / 2, width, height };
}

export function outputDimensions(sourceWidth, sourceHeight, aspect = 'original', quality = '1080') {
  const ratios = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };
  const ratio = ratios[aspect] || (sourceWidth / sourceHeight) || 16 / 9;
  const limit = quality === '720' ? 1280 : quality === '1080' ? 1920 : 2048;
  let width = ratio >= 1 ? Math.min(limit, sourceWidth || limit) : Math.min(limit, sourceHeight || limit) * ratio;
  let height = ratio >= 1 ? width / ratio : Math.min(limit, sourceHeight || limit);
  if (aspect !== 'original') {
    width = ratio >= 1 ? limit : limit * ratio;
    height = ratio >= 1 ? limit / ratio : limit;
  }
  width = Math.max(2, Math.round(width / 2) * 2);
  height = Math.max(2, Math.round(height / 2) * 2);
  return { width, height };
}

export function settingsForPreset(name) {
  const preset = PRESETS[name] || PRESETS.original;
  return {
    intensity: preset === PRESETS.original ? 0 : DEFAULTS.intensity,
    saturation: 100,
    contrast: 100,
    grain: Math.round((preset.grain || 0) * 100),
    vignette: Boolean(preset.vignette),
    letterbox: Boolean(preset.letterbox),
  };
}

export function suggestPreset(text) {
  const value = String(text || '').toLowerCase();
  if (/(\b(?:manga|monochrome|ink|comic|noir)\b|black.?and.?white)/.test(value)) return 'manga';
  if (/(neon|cyber|electric|pink|purple|night|vibrant)/.test(value)) return 'neon';
  if (/(dream|soft|pastel|light|cloud|ethereal|calm)/.test(value)) return 'dream';
  if (/(vintage|retro|nostalg|warm|film|grain|sunset)/.test(value)) return 'vintage';
  if (/(natural|original|normal|none|clean)/.test(value)) return 'original';
  if (/(cinema|moody|dramatic|dark|anime|edit|cool|blue)/.test(value)) return 'cinematic';
  return null;
}

export function filterFor(preset, settings) {
  const mix = clamp(settings.intensity / 100);
  const interpolation = (value) => 1 + (value - 1) * mix;
  const brightness = interpolation(preset.brightness);
  const contrast = interpolation(preset.contrast) * (settings.contrast / 100);
  const saturation = interpolation(preset.saturation) * (settings.saturation / 100);
  const hue = preset.hue * mix;
  return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturation.toFixed(3)}) hue-rotate(${hue.toFixed(2)}deg)`;
}

const grainCanvas = typeof document === 'undefined' ? null : document.createElement('canvas');
const filterSurfaces = new WeakMap();

function pixelFilter(context, width, height, preset, settings) {
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  const mix = clamp(settings.intensity / 100);
  const brightness = 1 + (preset.brightness - 1) * mix;
  const contrast = (1 + (preset.contrast - 1) * mix) * settings.contrast / 100;
  const saturation = (1 + (preset.saturation - 1) * mix) * settings.saturation / 100;
  const angle = preset.hue * mix * Math.PI / 180;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const hue = [0.213 + cosine * 0.787 - sine * 0.213, 0.715 - cosine * 0.715 - sine * 0.715, 0.072 - cosine * 0.072 + sine * 0.928, 0.213 - cosine * 0.213 + sine * 0.143, 0.715 + cosine * 0.285 + sine * 0.140, 0.072 - cosine * 0.072 - sine * 0.283, 0.213 - cosine * 0.213 - sine * 0.787, 0.715 - cosine * 0.715 + sine * 0.715, 0.072 + cosine * 0.928 + sine * 0.072];
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * brightness, g = data[i + 1] * brightness, b = data[i + 2] * brightness;
    r = (r - 128) * contrast + 128; g = (g - 128) * contrast + 128; b = (b - 128) * contrast + 128;
    const luminance = r * 0.213 + g * 0.715 + b * 0.072;
    r = luminance + (r - luminance) * saturation; g = luminance + (g - luminance) * saturation; b = luminance + (b - luminance) * saturation;
    data[i] = clamp(r * hue[0] + g * hue[1] + b * hue[2], 0, 255);
    data[i + 1] = clamp(r * hue[3] + g * hue[4] + b * hue[5], 0, 255);
    data[i + 2] = clamp(r * hue[6] + g * hue[7] + b * hue[8], 0, 255);
  }
  context.putImageData(image, 0, 0);
}
let grainReady = false;
function grainPattern(ctx) {
  if (!grainCanvas) return null;
  if (!grainReady) {
    grainCanvas.width = 160;
    grainCanvas.height = 160;
    const grainContext = grainCanvas.getContext('2d');
    const pixels = grainContext.createImageData(160, 160);
    let seed = 84721;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const shade = seed % 256;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade;
      pixels.data[i + 3] = 255;
    }
    grainContext.putImageData(pixels, 0, 0);
    grainReady = true;
  }
  return ctx.createPattern(grainCanvas, 'repeat');
}

function tintColor(tint, opacity) {
  return `rgba(${tint[0]},${tint[1]},${tint[2]},${opacity})`;
}

export function renderFrame(canvas, source, settings, options = {}) {
  if (!source || !canvas.width || !canvas.height) return;
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
  const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) return;
  const rect = getCoverRect(sourceWidth, sourceHeight, width, height);
  const draw = (image) => context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
  context.clearRect(0, 0, width, height);
  context.save();
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#10111a';
  context.fillRect(0, 0, width, height);

  if (options.original) {
    draw(source);
    context.restore();
    return;
  }

  const preset = PRESETS[settings.preset] || PRESETS.original;
  const intensity = clamp(settings.intensity / 100);
  const ai = options.aiCanvas;
  if (ai && settings.ai && settings.aiStrength > 0) {
    draw(source);
    context.globalAlpha = clamp(settings.aiStrength / 100);
    draw(ai);
    context.globalAlpha = 1;
  } else {
    draw(source);
  }

  if (intensity || settings.contrast !== 100 || settings.saturation !== 100) {
    // Use a separate pass so the AI blend and all browser filters share one input.
    if ('filter' in context) {
      let surface = options.surface || filterSurfaces.get(canvas);
      if (!surface) { surface = document.createElement('canvas'); filterSurfaces.set(canvas, surface); }
      surface.width = width; surface.height = height;
      surface.getContext('2d').drawImage(canvas, 0, 0);
      context.filter = filterFor(preset, settings);
      context.drawImage(surface, 0, 0, width, height);
      context.filter = 'none';
    } else {
      pixelFilter(context, width, height, preset, settings);
    }
  }

  if (preset.tint && intensity && preset.tintOpacity) {
    context.globalCompositeOperation = 'soft-light';
    context.fillStyle = tintColor(preset.tint, preset.tintOpacity * intensity);
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = 'source-over';
  }

  if (settings.vignette && (preset.vignette || settings.preset === 'original')) {
    const amount = (preset.vignette || 0.20) * (settings.preset === 'original' ? 1 : Math.max(0.35, intensity));
    const gradient = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.18, width / 2, height / 2, Math.max(width, height) * 0.65);
    gradient.addColorStop(0, 'rgba(8,8,19,0)');
    gradient.addColorStop(0.52, 'rgba(8,8,19,0.02)');
    gradient.addColorStop(1, `rgba(8,8,19,${amount * 1.7})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }

  if (settings.grain > 0) {
    const pattern = grainPattern(context);
    if (pattern) {
      context.save();
      context.globalCompositeOperation = 'soft-light';
      context.globalAlpha = clamp(settings.grain / 100 * 0.48, 0, 0.48);
      const frame = Number(options.frame) || 0;
      context.translate((frame * 17) % 160, (frame * 31) % 160);
      context.fillStyle = pattern;
      context.fillRect(-160, -160, width + 320, height + 320);
      context.restore();
    }
  }

  if (settings.speedLines) {
    context.save(); context.strokeStyle = 'rgba(214,235,255,.38)'; context.lineWidth = Math.max(1, width / 900);
    const frame = Number(options.frame) || 0;
    for (let i = 0; i < 24; i++) { const angle = (i * 2.39996) + frame * 0.002; const distance = Math.min(width, height) * (0.30 + ((i * 37) % 100) / 220); const x = width / 2 + Math.cos(angle) * distance, y = height / 2 + Math.sin(angle) * distance; context.beginPath(); context.moveTo(x, y); context.lineTo(x + Math.cos(angle) * (35 + (i % 4) * 12), y + Math.sin(angle) * (35 + (i % 4) * 12)); context.stroke(); }
    context.restore();
  }

  if (settings.beatSync && options.beat > 0) {
    context.fillStyle = `rgba(255,125,194,${clamp(options.beat) * 0.18})`; context.fillRect(0, 0, width, height);
  }

  if (options.transitionAlpha > 0) {
    const kind = options.transition || settings.transition;
    context.fillStyle = kind === 'flash' ? `rgba(255,239,250,${clamp(options.transitionAlpha)})` : `rgba(5,6,11,${clamp(options.transitionAlpha)})`;
    context.fillRect(0, 0, width, height);
  }

  if (settings.letterbox) {
    const bar = Math.round(height * 0.085);
    context.fillStyle = '#05060b';
    context.fillRect(0, 0, width, bar);
    context.fillRect(0, height - bar, width, bar);
  }
  context.restore();
}

export function renderComparison(canvas, source, settings, compare, split, options = {}) {
  if (!source || !canvas.width || !canvas.height) return;
  const context = canvas.getContext('2d');
  if (compare === 'original') {
    renderFrame(canvas, source, settings, { ...options, original: true });
    return;
  }
  if (compare !== 'split') {
    renderFrame(canvas, source, settings, options);
    return;
  }
  const surface = options.surface;
  if (!surface) return;
  surface.width = canvas.width;
  surface.height = canvas.height;
  renderFrame(surface, source, settings, { ...options, surface: options.filterSurface });
  renderFrame(canvas, source, settings, { ...options, original: true });
  const x = Math.round(canvas.width * clamp(split / 100));
  context.save();
  context.beginPath();
  context.rect(x, 0, canvas.width - x, canvas.height);
  context.clip();
  context.drawImage(surface, 0, 0);
  context.restore();
}

export function drawLetterboxed(source, canvas) {
  const context = canvas.getContext('2d');
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  const rect = getContainRect(width, height, canvas.width, canvas.height);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#181b27';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (rect.x > 0) {
    context.drawImage(source, 0, 0, 1, height, 0, rect.y, rect.x + 1, rect.height);
    context.drawImage(source, width - 1, 0, 1, height, rect.x + rect.width - 1, rect.y, rect.x + 1, rect.height);
  }
  if (rect.y > 0) {
    context.drawImage(source, 0, 0, width, 1, rect.x, 0, rect.width, rect.y + 1);
    context.drawImage(source, 0, height - 1, width, 1, rect.x, rect.y + rect.height - 1, rect.width, rect.y + 1);
  }
  if (rect.x > 0 && rect.y > 0) {
    context.drawImage(source, 0, 0, 1, 1, 0, 0, rect.x, rect.y);
    context.drawImage(source, width - 1, 0, 1, 1, rect.x + rect.width, 0, rect.x, rect.y);
    context.drawImage(source, 0, height - 1, 1, 1, 0, rect.y + rect.height, rect.x, rect.y);
    context.drawImage(source, width - 1, height - 1, 1, 1, rect.x + rect.width, rect.y + rect.height, rect.x, rect.y);
  }
  context.drawImage(source, rect.x, rect.y, rect.width, rect.height);
  return rect;
}
