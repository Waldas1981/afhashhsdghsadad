import { renderFrame } from './effects.js';
import { beatPulse } from './beats.js';

export const MAX_CLIP_SECONDS = 60;

export function getTrim(duration, start, end) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  let safeStart = Math.max(0, Math.min(Number(start) || 0, safeDuration));
  let safeEnd = end !== undefined && end !== null && end !== '' && Number.isFinite(Number(end)) ? Number(end) : safeDuration;
  safeEnd = Math.max(safeStart, Math.min(safeEnd, safeDuration));
  if (safeEnd - safeStart > MAX_CLIP_SECONDS) safeEnd = safeStart + MAX_CLIP_SECONDS;
  if (safeEnd > safeDuration) { safeEnd = safeDuration; safeStart = Math.max(0, safeEnd - MAX_CLIP_SECONDS); }
  return { start: safeStart, end: safeEnd };
}

export function getRecordingType() {
  if (typeof MediaRecorder === 'undefined') return null;
  const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return types.find((type) => MediaRecorder.isTypeSupported?.(type)) || null;
}

export function formatTime(value) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

const waitFor = (element, event, timeout = 8000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => { cleanup(); reject(new Error('The video could not be loaded in time.')); }, timeout);
  const done = () => { cleanup(); resolve(); };
  const failure = () => { cleanup(); reject(new Error('The browser could not decode this media. Try MP4 (H.264) or WebM.')); };
  const cleanup = () => { clearTimeout(timer); element.removeEventListener(event, done); element.removeEventListener('error', failure); };
  element.addEventListener(event, done, { once: true }); element.addEventListener('error', failure, { once: true });
});

export async function readDuration(video) {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  if (video.seekable.length && Number.isFinite(video.seekable.end(video.seekable.length - 1)) && video.seekable.end(video.seekable.length - 1) > 0) return video.seekable.end(video.seekable.length - 1);
  await new Promise((resolve) => {
    let timer;
    const done = () => { clearTimeout(timer); video.removeEventListener('durationchange', done); video.removeEventListener('timeupdate', done); resolve(); };
    timer = setTimeout(done, 2500);
    video.addEventListener('durationchange', done, { once: true });
    video.addEventListener('timeupdate', done, { once: true });
    video.currentTime = 1e10;
  });
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  if (video.seekable.length && Number.isFinite(video.seekable.end(video.seekable.length - 1))) return video.seekable.end(video.seekable.length - 1);
  return 0;
}

export async function seekVideo(video, time) {
  if (Math.abs(video.currentTime - time) < 0.035) {
    if (video.readyState >= 2) return;
    if (video.preload !== 'auto') video.preload = 'auto';
    if (video.readyState >= 2) return;
    await waitFor(video, 'loadeddata'); return;
  }
  const ready = waitFor(video, 'seeked');
  video.currentTime = time;
  await ready;
}

function canvasStream(canvas) {
  if (!canvas.captureStream) throw new Error('This browser cannot record canvas video. Try current Chrome or Edge.');
  return canvas.captureStream(30);
}

let audioContext;
let monitorGain;
const audioNodes = new WeakMap();
function audioNode(element) {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    monitorGain = audioContext.createGain();
    monitorGain.gain.value = 1;
    monitorGain.connect(audioContext.destination);
  }
  if (!audioNodes.has(element)) {
    const node = audioContext.createMediaElementSource(element);
    node.connect(monitorGain);
    audioNodes.set(element, node);
  }
  return audioNodes.get(element);
}

export async function exportVideo({ source, settings, trim, canvas, music, musicVolume, beats = [], onProgress = () => {}, signal }) {
  const mimeType = getRecordingType();
  if (!mimeType) throw new Error('This browser cannot record video. Try current Chrome, Edge or Firefox.');
  const speed = settings.speed || 1;
  const length = (trim.end - trim.start) / speed;
  if (length <= 0) throw new Error('Choose a video segment longer than zero seconds.');
  if (length > MAX_CLIP_SECONDS + 0.1) throw new Error('Keep the full sequence under 60 seconds.');
  const canvasStreamOutput = canvasStream(canvas);
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const context = AudioContextClass ? (audioContext || new AudioContextClass()) : null;
  if (context && !audioContext) { audioContext = context; monitorGain = context.createGain(); monitorGain.gain.value = 1; monitorGain.connect(context.destination); }
  const audioDestination = context?.createMediaStreamDestination();
  const exportGains = [];
  let recorder;
  let frameRequest;
  let previousVolume = source.volume;
  let previousMuted = source.muted;
  let previousRate = source.playbackRate;
  let previousMusicVolume = music?.volume;
  let previousMusicMuted = music?.muted;
  let onAbort;
  try {
    if (context) {
      await context.resume();
      monitorGain.gain.value = 0;
      const sourceNode = audioNode(source);
      const gain = context.createGain();
      gain.gain.value = 0.75;
      sourceNode.connect(gain); gain.connect(audioDestination); exportGains.push(gain);
      if (music) {
        const musicNode = audioNode(music);
        const gain = context.createGain();
        gain.gain.value = (musicVolume || 0) / 100;
        musicNode.connect(gain); gain.connect(audioDestination); exportGains.push(gain);
      }
      if (audioDestination.stream.getAudioTracks().length) audioDestination.stream.getAudioTracks().forEach((track) => canvasStreamOutput.addTrack(track));
    }
    source.muted = false;
    source.volume = 1; source.playbackRate = speed;
    if (music) { music.muted = false; music.volume = 1; music.currentTime = 0; }
    await seekVideo(source, trim.start);
    renderFrame(canvas, source, settings, { frame: 0, time: 0, beat: 0 });
    recorder = new MediaRecorder(canvasStreamOutput, { mimeType, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
    const chunks = [];
    const finished = new Promise((resolve, reject) => {
      recorder.addEventListener('dataavailable', (event) => { if (event.data?.size) chunks.push(event.data); });
      recorder.addEventListener('stop', () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] })), { once: true });
      recorder.addEventListener('error', (event) => reject(event.error || new Error('Video recording failed.')), { once: true });
    });
    if (signal) {
      if (signal.aborted) throw new Error('Export was cancelled.');
      onAbort = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      signal.addEventListener('abort', onAbort, { once: true });
    }
    recorder.start(250);
    await source.play();
    if (music) { try { await music.play(); } catch { /* The original clip can still export without optional music. */ } }
    const start = performance.now();
    let lastFrame = -1;
    await new Promise((resolve) => {
      const draw = () => {
        if (signal?.aborted || source.currentTime >= trim.end || source.ended || performance.now() - start >= length * 1000 + 1800) { resolve(); return; }
        const frame = Math.floor((source.currentTime - trim.start) / speed * 30);
        if (frame !== lastFrame) { const elapsed = (source.currentTime - trim.start) / speed; const edge = Math.min(elapsed, length - elapsed); const transitionAlpha = settings.transition !== 'none' && edge < 0.22 ? 1 - edge / 0.22 : 0; renderFrame(canvas, source, settings, { frame, time: elapsed, beat: beatPulse(elapsed, beats), transitionAlpha, transition: settings.transition }); lastFrame = frame; }
        onProgress(Math.min(1, (source.currentTime - trim.start) / (trim.end - trim.start)));
        frameRequest = requestAnimationFrame(draw);
      };
      frameRequest = requestAnimationFrame(draw);
    });
    source.pause(); if (music) music.pause();
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await finished;
    if (signal?.aborted) throw new Error('Export was cancelled.');
    return { blob, extension: mimeType.includes('mp4') ? 'mp4' : 'webm' };
  } finally {
    if (frameRequest) cancelAnimationFrame(frameRequest);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    source.pause(); if (music) music.pause();
    source.volume = previousVolume; source.muted = previousMuted; source.playbackRate = previousRate;
    if (music) { music.volume = previousMusicVolume; music.muted = previousMusicMuted; }
    canvasStreamOutput.getTracks().forEach((track) => track.stop());
    if (onAbort) signal.removeEventListener('abort', onAbort);
    exportGains.forEach((gain) => { try { gain.disconnect(); } catch { /* already disconnected */ } });
    if (monitorGain) monitorGain.gain.value = 1;
  }
}

export async function exportSequence({ clips, settings, canvas, music, musicVolume, beats = [], onProgress = () => {}, signal }) {
  if (!clips?.length) throw new Error('Add at least one video clip.');
  const mimeType = getRecordingType();
  if (!mimeType) throw new Error('This browser cannot record video. Try current Chrome, Edge or Firefox.');
  const speed = settings.speed || 1;
  const total = clips.reduce((sum, clip) => sum + (clip.trim.end - clip.trim.start) / speed, 0);
  if (total <= 0) throw new Error('Choose clips with a duration longer than zero.');
  if (total > MAX_CLIP_SECONDS + 0.1) throw new Error('Keep the full sequence under 60 seconds.');
  const stream = canvasStream(canvas);
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const context = AudioContextClass ? (audioContext || new AudioContextClass()) : null;
  if (context && !audioContext) { audioContext = context; monitorGain = context.createGain(); monitorGain.gain.value = 1; monitorGain.connect(context.destination); }
  const destination = context?.createMediaStreamDestination();
  const gains = [];
  const elements = [];
  let recorder;
  let frameRequest;
  let previousMusicVolume = music?.volume;
  let previousMusicMuted = music?.muted;
  let abortHandler;
  try {
    if (context) { await context.resume(); monitorGain.gain.value = 0; }
    if (music && context) { const node = audioNode(music); const gain = context.createGain(); gain.gain.value = (musicVolume || 0) / 100; node.connect(gain); gain.connect(destination); gains.push(gain); music.muted = false; music.volume = 1; music.currentTime = 0; }
    if (destination?.stream.getAudioTracks().length) destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    for (const clip of clips) { const element = document.createElement('video'); element.playsInline = true; element.preload = 'auto'; element.muted = false; element.volume = 1; element.playbackRate = speed; element.src = clip.url; elements.push(element); const ready = waitFor(element, 'loadedmetadata'); element.load(); await ready; }
    await seekVideo(elements[0], clips[0].trim.start);
    renderFrame(canvas, elements[0], settings, { frame: 0, time: 0, beat: 0 });
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
    const chunks = [];
    const finished = new Promise((resolve, reject) => { recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); }; recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] })); recorder.onerror = (event) => reject(event.error || new Error('Sequence recording failed.')); });
    if (signal?.aborted) throw new Error('Export was cancelled.');
    abortHandler = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    signal?.addEventListener('abort', abortHandler, { once: true });
    recorder.start(250);
    if (music) { try { await music.play(); } catch { /* optional */ } }
    let offset = 0;
    for (let index = 0; index < clips.length; index++) {
      const clip = clips[index];
      const element = elements[index];
      await seekVideo(element, clip.trim.start);
      renderFrame(canvas, element, settings, { frame: 0, time: offset, beat: beatPulse(offset, beats) });
      if (context) { const node = audioNode(element); const gain = context.createGain(); gain.gain.value = 0.75; node.connect(gain); gain.connect(destination); gains.push(gain); }
      await element.play();
      const segment = (clip.trim.end - clip.trim.start) / speed;
      const wallStart = performance.now(); let lastFrame = -1;
      await new Promise((resolve) => {
        const draw = () => {
          const elapsed = (element.currentTime - clip.trim.start) / speed;
          if (signal?.aborted || element.currentTime >= clip.trim.end || element.ended || performance.now() - wallStart >= segment * 1000 + 1800) { resolve(); return; }
          const frame = Math.floor(elapsed * 30);
          if (frame !== lastFrame) {
            const edge = Math.min(elapsed, segment - elapsed);
            const transitionAlpha = settings.transition !== 'none' && edge < 0.22 ? 1 - edge / 0.22 : 0;
            renderFrame(canvas, element, settings, { frame, time: offset + elapsed, beat: beatPulse(offset + elapsed, beats), transitionAlpha, transition: settings.transition });
            lastFrame = frame;
          }
          onProgress(Math.min(1, (offset + elapsed) / total));
          frameRequest = requestAnimationFrame(draw);
        };
        frameRequest = requestAnimationFrame(draw);
      });
      element.pause(); offset += segment;
      if (signal?.aborted) break;
      if (elements[index + 1]) { try { await seekVideo(elements[index + 1], clips[index + 1].trim.start); } catch { /* the next iteration reports a decoding failure */ } }
    }
    if (music) music.pause();
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await finished;
    if (signal?.aborted) throw new Error('Export was cancelled.');
    return { blob, extension: mimeType.includes('mp4') ? 'mp4' : 'webm' };
  } finally {
    if (frameRequest) cancelAnimationFrame(frameRequest);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    elements.forEach((element) => { element.pause(); element.removeAttribute('src'); element.load(); });
    if (music) { music.pause(); music.volume = previousMusicVolume; music.muted = previousMusicMuted; }
    stream.getTracks().forEach((track) => track.stop());
    if (abortHandler) signal?.removeEventListener('abort', abortHandler);
    gains.forEach((gain) => { try { gain.disconnect(); } catch { /* already disconnected */ } });
    if (monitorGain) monitorGain.gain.value = 1;
  }
}
