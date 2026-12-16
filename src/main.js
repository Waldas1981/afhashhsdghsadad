import './style.css';
import { DEFAULTS, PRESETS, clamp, outputDimensions, renderComparison, renderFrame, settingsForPreset, suggestPreset } from './effects.js';
import { icon, hydrateIcons } from './icons.js';
import { exportSequence, exportVideo, formatTime, getRecordingType, getTrim, MAX_CLIP_SECONDS, readDuration, seekVideo } from './video.js';
import { analyzeAudio, beatPulse } from './beats.js';
import { SCENES, buildWorkflow, generateComfy, hashSeed, loadSceneImage, mediaMime, recordScene, renderScene, selectScene } from './generation.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const canvas = $('#previewCanvas');
const stage = $('#previewStage');
const video = $('#sourceVideo');
const music = $('#musicAudio');
const editedSurface = document.createElement('canvas');
const filterSurface = document.createElement('canvas');
const state = {
  settings: { ...DEFAULTS }, compare: 'edited', source: null, type: 'image', name: 'night-city.jpg', demo: true,
  objectURL: null, musicURL: null, musicName: '', musicVolume: 65, aiCanvas: null, aiBusy: false,
  trim: { start: 0, end: 0 }, duration: 0, exporting: false, exportController: null, clips: [], currentClipIndex: 0, beats: [], bpm: null, musicFile: null, generationBusy: false, generationController: null,
};
let toastTimer;
let frameRequest;
let sourceGeneration = 0;
let advancingClip = false;

hydrateIcons();

function asset(path) { return new URL(path, document.baseURI).href; }
function notify(message, time = 4500) {
  clearTimeout(toastTimer);
  $('#toastText').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, time);
}
function setSwitch(button, value) { button.setAttribute('aria-checked', String(Boolean(value))); }
function setRange(input) {
  const percentage = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
  input.style.setProperty('--range', `${percentage}%`);
}
function setRanges() { $$('input[type="range"]').forEach(setRange); }
function setLoading(show, text = 'Loading…') {
  $('#previewLoading').hidden = !show;
  $('#loadingText').textContent = text;
}
function dimensions(source = state.source) {
  if (!source) return { width: 1360, height: 768 };
  if (state.type === 'video' && state.clips.length > 1) return { width: state.clips[0].width, height: state.clips[0].height };
  return { width: source.videoWidth || source.naturalWidth || source.width, height: source.videoHeight || source.naturalHeight || source.height };
}
function setTrackImage(url) { document.documentElement.style.setProperty('--track-image', `url("${url}")`); }
function setFile(name, detail, thumbnail) {
  $('#fileName').textContent = name;
  $('#fileDetails').textContent = detail;
  if (thumbnail) { $('#sourceThumb').src = thumbnail; setTrackImage(thumbnail); }
  $('#trackName').textContent = name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}
function sourceDimensionsLabel() {
  const source = dimensions();
  return `${source.width} × ${source.height}`;
}
function updateResolution() {
  const source = dimensions();
  const output = outputDimensions(source.width, source.height, state.settings.aspect, state.settings.quality);
  $('#previewResolution').textContent = `${output.width} × ${output.height}`;
  $('#exportSize').textContent = `${output.width} × ${output.height}`;
}
function syncControls() {
  $$('.preset').forEach((button) => { const active = button.dataset.preset === state.settings.preset; button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active)); });
  for (const name of ['intensity', 'saturation', 'contrast', 'grain', 'aiStrength']) {
    const input = $(`#${name}`);
    if (input) input.value = state.settings[name];
    const output = $(`#${name}Value`);
    if (output) output.textContent = `${state.settings[name]}%`;
  }
  setSwitch($('#vignette'), state.settings.vignette);
  setSwitch($('#letterbox'), state.settings.letterbox);
  setSwitch($('#aiToggle'), state.settings.ai);
  $('#aspect').value = state.settings.aspect;
  $('#quality').value = state.settings.quality;
  $('#speed').value = String(state.settings.speed); $('#transition').value = state.settings.transition;
  setSwitch($('#speedLines'), state.settings.speedLines); setSwitch($('#beatSync'), state.settings.beatSync);
  $('#beatSync').disabled = !state.beats.length; $('#detectBeats').disabled = !state.musicFile;
  $('#beatsStatus').textContent = state.beats.length ? state.bpm ? `${state.bpm} BPM · ${state.beats.length} beats` : `${state.beats.length} beats detected` : 'Detect beats from music';
  $('#musicVolume').value = state.musicVolume;
  $('#musicVolumeValue').textContent = `${state.musicVolume}%`;
  $('#aiStrengthRow').hidden = !state.settings.ai;
  $('#aiButtonText').textContent = state.aiBusy ? 'Applying anime AI…' : state.aiCanvas ? state.settings.ai ? 'Anime AI is on' : 'Reapply anime AI' : 'Apply anime AI';
  $('#aiToggle').disabled = state.aiBusy || state.type === 'video';
  $('#applyAI').disabled = state.aiBusy || state.type === 'video';
  $('#aiDescription').innerHTML = state.type === 'video' ? 'Anime AI is for still photos. <span>Video color effects are ready below.</span>' : 'Turn photos into anime art. No uploads, no API key. <span>Best on portraits. Still images only.</span>';
  setRanges();
  updateResolution();
}
function updatePreview() {
  if (!state.source) return;
  const source = dimensions();
  const size = outputDimensions(source.width, source.height, state.settings.aspect, '720');
  if (canvas.width !== size.width || canvas.height !== size.height) { canvas.width = size.width; canvas.height = size.height; }
  stage.style.aspectRatio = `${size.width} / ${size.height}`;
  const elapsed = state.type === 'video' ? Math.max(0, (video.currentTime - state.trim.start) / (state.settings.speed || 1)) : 0;
  const edge = state.type === 'video' ? Math.min(elapsed, (state.trim.end - state.trim.start) / (state.settings.speed || 1) - elapsed) : 1;
  const transitionAlpha = state.type === 'video' && !video.paused && state.settings.transition !== 'none' && edge < 0.22 ? 1 - edge / 0.22 : 0;
  const options = { aiCanvas: state.aiCanvas, surface: editedSurface, filterSurface, frame: state.type === 'video' ? Math.floor(video.currentTime * 30) : 0, time: elapsed, beat: beatPulse(elapsed + clipOffset(), state.beats), transitionAlpha, transition: state.settings.transition };
  renderComparison(canvas, state.source, state.settings, state.compare, state.settings.split, options);
  $('#splitLine').hidden = state.compare !== 'split';
  $('#splitLine').style.left = `${state.settings.split}%`;
}
function updateTime() {
  if (state.type !== 'video') return;
  $('#timeLabel').innerHTML = `${formatTime(video.currentTime)} <i>/</i> ${formatTime(state.duration)}`;
  if (Number($('#scrub').max) !== state.duration) $('#scrub').max = String(state.duration || 1);
  $('#scrub').value = String(video.currentTime || 0);
  $('#trackDuration').textContent = formatTime((state.trim.end - state.trim.start) / (state.settings.speed || 1));
  setRange($('#scrub'));
}
function frameLoop() {
  if (state.type !== 'video' || video.paused) { frameRequest = null; return; }
  if (video.currentTime >= state.trim.end && state.trim.end > 0) { advanceClip(); return; }
  updatePreview(); updateTime();
  frameRequest = requestAnimationFrame(frameLoop);
}
function updatePlayIcon() { $('#playButton').innerHTML = icon(video.paused ? 'play' : 'pause'); $('#playButton').setAttribute('aria-label', video.paused ? 'Play video' : 'Pause video'); $('#playButton').title = video.paused ? 'Play video' : 'Pause video'; }
function pauseVideo() { video.pause(); if (state.musicURL) music.pause(); if (frameRequest) cancelAnimationFrame(frameRequest); frameRequest = null; updatePlayIcon(); }
async function playVideo() {
  if (state.type !== 'video') return;
  if (!video.paused) { pauseVideo(); return; }
  if (video.currentTime < state.trim.start || video.currentTime >= state.trim.end) await seekVideo(video, state.trim.start);
  video.playbackRate = state.settings.speed || 1;
  try { await video.play(); } catch { notify('Playback was blocked. Click play again or try another video.'); return; }
  if (state.musicURL) {
    music.volume = state.musicVolume / 100;
    if (Number.isFinite(music.duration) && music.duration > 0) music.currentTime = Math.max(0, (clipOffset() + (video.currentTime - state.trim.start) / (state.settings.speed || 1)) % music.duration);
    try { await music.play(); } catch { /* optional music */ }
  }
  updatePlayIcon(); if (!frameRequest) frameRequest = requestAnimationFrame(frameLoop);
}
function updateVideoUI() {
  const isVideo = state.type === 'video';
  $('#playButton').disabled = !isVideo;
  $('#videoControls').hidden = !isVideo;
  $('#videoScrub').hidden = !isVideo;
  $('#musicVolumeRow').hidden = !isVideo || !state.musicURL;
  $('#previewMode').textContent = isVideo ? 'Video' : 'Image';
  $('#trackInfo').textContent = isVideo ? 'Video · color effects enabled' : 'Still image · ready to edit';
  $('#trackDuration').textContent = isVideo ? formatTime((state.trim.end - state.trim.start) / (state.settings.speed || 1)) : '01';
  $('#timelineUpload').textContent = isVideo ? 'Add another clip to the sequence' : 'Add another file to replace this media';
  $('#timelineCount').textContent = isVideo && state.clips.length > 1 ? `${state.clips.length} clips` : '1 item';
  renderSequenceList();
  $('#stageLabel').textContent = state.demo ? 'DEMO SCENE / 01' : `${isVideo ? 'YOUR CLIP' : 'YOUR IMAGE'} / 01`;
  $('#trimStart').max = String(state.duration || 0);
  $('#trimEnd').max = String(state.duration || 0);
  $('#trimStart').value = String(state.trim.start.toFixed(1));
  $('#trimEnd').value = String(state.trim.end.toFixed(1));
  if (!isVideo) $('#timeLabel').innerHTML = '00:00 <i>/</i> 00:00';
  updatePlayIcon(); updateTime();
}
function resetMedia() {
  pauseVideo();
  const urls = new Set([state.objectURL, ...state.clips.map((clip) => clip.url)].filter(Boolean)); urls.forEach((url) => URL.revokeObjectURL(url));
  state.objectURL = null; state.clips = []; state.currentClipIndex = 0; state.aiCanvas = null; state.settings.ai = false;
  state.trim = { start: 0, end: 0 }; state.duration = 0; state.source = null;
  video.removeAttribute('src'); video.load();
}
async function loadDemo() {
  resetMedia();
  const generation = ++sourceGeneration;
  const image = new Image(); image.decoding = 'async'; image.src = asset('demo/night-city.jpg');
  try { await image.decode(); } catch { notify('The demo could not load. You can still upload your own file.'); return; }
  if (generation !== sourceGeneration) return;
  state.source = image; state.type = 'image'; state.demo = true; state.name = 'night-city.jpg';
  setFile(state.name, `Demo scene · ${sourceDimensionsLabel()}`, asset('demo/night-city.jpg'));
  updateVideoUI(); syncControls(); updatePreview();
}
function waitForMedia(element, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('The browser could not read this file.')); }, 10000);
    const done = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error('This format is not supported in your browser. Try JPG, PNG, WebP, MP4 (H.264) or WebM.')); };
    const cleanup = () => { clearTimeout(timer); element.removeEventListener(event, done); element.removeEventListener('error', failed); };
    element.addEventListener(event, done, { once: true }); element.addEventListener('error', failed, { once: true });
  });
}
async function loadFile(file, { internal = false } = {}) {
  if (!file) return;
  if (state.aiBusy) { notify('Wait for Anime AI to finish before replacing the media.'); return; }
  if (state.exporting || (state.generationBusy && !internal)) { notify('Finish the current operation before replacing the media.'); return; }
  if (file.size > 100 * 1024 * 1024) { notify('That file is over 100 MB. Choose a smaller file or trim it first.'); return; }
  if (!file.type.startsWith('image/') && !file.type.startsWith('video/') && !/\.(jpe?g|png|webp|mp4|webm|mov)$/i.test(file.name)) { notify('Choose a JPG, PNG, WebP, MP4 or WebM file.'); return; }
  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
  resetMedia();
  const generation = ++sourceGeneration;
  setLoading(true, 'Opening your media…');
  try {
    const url = URL.createObjectURL(file); state.objectURL = url;
    if (isVideo) {
      const ready = waitForMedia(video, 'loadedmetadata'); video.src = url; video.load(); await ready;
      if (generation !== sourceGeneration) return;
      const duration = await readDuration(video);
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('This video has no readable duration. Try an MP4 or WebM file.');
      if (duration > 60) notify('Videos are limited to 60 seconds per export. The first 60 seconds are selected; you can trim another section.');
      state.duration = duration; state.trim = getTrim(duration, 0, Math.min(duration, MAX_CLIP_SECONDS * (state.settings.speed || 1)));
      await seekVideo(video, Math.min(0.05, duration / 2));
      if (generation !== sourceGeneration) return;
      state.source = video; state.type = 'video';
      const thumbnail = document.createElement('canvas'); thumbnail.width = 160; thumbnail.height = 90;
      const context = thumbnail.getContext('2d'); context.drawImage(video, 0, 0, thumbnail.width, thumbnail.height);
      const thumbnailURL = thumbnail.toDataURL('image/jpeg', .75);
      state.clips = [{ id: crypto.randomUUID(), name: file.name, url, duration: state.duration, trim: { ...state.trim }, thumbnail: thumbnailURL, width: video.videoWidth, height: video.videoHeight }]; state.currentClipIndex = 0;
      setFile(file.name, `${sourceDimensionsLabel()} · ${formatTime(state.duration)}`, thumbnailURL);
    } else {
      const image = new Image(); image.decoding = 'async'; image.src = url; await image.decode();
      if (generation !== sourceGeneration) return;
      state.source = image; state.type = 'image';
      setFile(file.name, `${sourceDimensionsLabel()} · local file`, url);
    }
    state.name = file.name; state.demo = false; state.compare = 'edited';
    $$('.compare-group button').forEach((button) => { const active = button.dataset.compare === state.compare; button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active)); });
    updateVideoUI(); syncControls(); updatePreview(); return true;
  } catch (error) { notify(error.message || 'Could not open this file. Try another format.'); await loadDemo(); return false; }
  finally { if (generation === sourceGeneration) setLoading(false); }
}
function setPreset(name) {
  if (!PRESETS[name]) return;
  state.settings.preset = name;
  Object.assign(state.settings, settingsForPreset(name));
  syncControls(); updatePreview();
}
function buildPresets() {
  const grid = $('#presetGrid');
  for (const [key, preset] of Object.entries(PRESETS)) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'preset'; button.dataset.preset = key;
    button.style.setProperty('--preset-color', preset.color); button.setAttribute('aria-pressed', String(key === state.settings.preset)); button.title = preset.description;
    button.innerHTML = `<span class="preset-art"><img src="${asset('demo/night-city.jpg')}" alt="" loading="lazy"/><span class="preset-check">${icon('check')}</span></span><span class="preset-label"><i></i>${preset.name}</span>`;
    button.addEventListener('click', () => setPreset(key)); grid.append(button);
  }
}
async function applyAI() {
  if (state.type !== 'image' || !state.source) { notify('Anime AI is for still photos. Video color effects are available below.'); return; }
  if (state.aiBusy) return;
  if (state.aiCanvas) { state.settings.ai = true; syncControls(); updatePreview(); notify('Anime AI is on. Use the strength slider to blend it with your original.'); return; }
  state.aiBusy = true; syncControls(); setLoading(true, 'Loading anime model…');
  const generation = sourceGeneration;
  try {
    const { stylizeImage } = await import('./ai.js');
    const styled = await stylizeImage(state.source, (message) => setLoading(true, message));
    if (generation !== sourceGeneration) return;
    state.aiCanvas = styled; state.settings.ai = true;
    notify('Anime AI is ready. Drag the strength slider to blend it with your original.');
  } catch (error) {
    console.error('Anime AI:', error);
    notify('Anime AI could not load. Check your connection and try again; color effects still work.', 6500);
  } finally {
    state.aiBusy = false; if (generation === sourceGeneration) { setLoading(false); syncControls(); updatePreview(); }
  }
}
function toggleAI() {
  if (state.type !== 'image') return;
  if (state.settings.ai) { state.settings.ai = false; syncControls(); updatePreview(); }
  else if (state.aiCanvas) { state.settings.ai = true; syncControls(); updatePreview(); }
  else applyAI();
}
function resetEffects() {
  state.settings = { ...DEFAULTS, preset: state.settings.preset, aspect: state.settings.aspect, quality: state.settings.quality, ...settingsForPreset(state.settings.preset) };
  syncControls(); updatePreview(); notify('Editing controls reset.');
}
function resetProject() {
  if (state.exporting) { notify('Finish or cancel the current export first.'); return; }
  if (state.aiBusy) { notify('Wait for Anime AI to finish before resetting.'); return; }
  if (state.generationBusy) { notify('Finish or cancel scene generation before resetting.'); return; }
  state.settings = { ...DEFAULTS }; state.compare = 'edited'; state.musicVolume = 65; state.beats = []; state.bpm = null; state.musicFile = null;
  $('#directionInput').value = '';
  if (state.musicURL) { music.pause(); URL.revokeObjectURL(state.musicURL); state.musicURL = null; music.removeAttribute('src'); music.load(); }
  state.musicName = ''; $('#musicLabel').innerHTML = 'Add music <small>optional</small>'; $('#removeMusic').hidden = true; $('#fileInput').value = ''; $('#musicInput').value = '';
  $$('.compare-group button').forEach((button) => { const active = button.dataset.compare === state.compare; button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active)); });
  loadDemo(); notify('Fresh canvas. Let’s make something good.');
}
function updateTrim() {
  if (state.type !== 'video') return;
  const start = Number($('#trimStart').value);
  const end = Number($('#trimEnd').value);
  let trim = getTrim(state.duration, start, end);
  if (state.clips.length) { const other = state.clips.reduce((sum, clip, index) => index === state.currentClipIndex ? sum : sum + (clip.trim.end - clip.trim.start) / (state.settings.speed || 1), 0); const available = Math.max(0, MAX_CLIP_SECONDS - other) * (state.settings.speed || 1); if (trim.end - trim.start > available) { trim.end = trim.start + available; notify('The full sequence is limited to 60 seconds.'); } }
  if (trim.end - trim.start <= 0) { notify('Choose an end time after the start time.'); $('#trimStart').value = String(state.trim.start); $('#trimEnd').value = String(state.trim.end); return; }
  if (end - start > MAX_CLIP_SECONDS * (state.settings.speed || 1)) notify('Exports are limited to 60 seconds. The selected segment was shortened.');
  state.trim = trim; if (state.clips[state.currentClipIndex]) state.clips[state.currentClipIndex].trim = { ...trim }; $('#trimStart').value = String(trim.start.toFixed(1)); $('#trimEnd').value = String(trim.end.toFixed(1));
  if (video.currentTime < trim.start || video.currentTime > trim.end) seekVideo(video, trim.start).then(updatePreview);
  updateVideoUI();
}
async function addMusic(file) {
  if (!file) return;
  if (state.aiBusy) { notify('Wait for Anime AI to finish before replacing the media.'); return; }
  if (file.size > 100 * 1024 * 1024) { notify('That audio file is over 100 MB. Choose a smaller file.'); return; }
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) { notify('Choose an audio file such as MP3, WAV or OGG.'); return; }
  if (state.musicURL) { music.pause(); URL.revokeObjectURL(state.musicURL); }
  state.musicURL = URL.createObjectURL(file); state.musicName = file.name; state.musicFile = file; state.beats = []; state.bpm = null; state.settings.beatSync = false;
  music.src = state.musicURL; music.load(); music.volume = state.musicVolume / 100;
  $('#musicLabel').textContent = file.name; $('#removeMusic').hidden = false; updateVideoUI(); syncControls();
  notify(state.type === 'video' ? 'Music added. It will be mixed into your video export.' : 'Music added. It will be available when you load a video.');
}
function removeMusic() {
  music.pause(); if (state.musicURL) URL.revokeObjectURL(state.musicURL); state.musicURL = null; state.musicName = ''; state.musicFile = null; state.beats = []; state.bpm = null; state.settings.beatSync = false; music.removeAttribute('src'); music.load();
  $('#musicLabel').innerHTML = 'Add music <small>optional</small>'; $('#removeMusic').hidden = true; $('#musicInput').value = ''; updateVideoUI(); syncControls();
}
function openExport() {
  if (!state.source) { notify('Add an image or video first.'); return; }
  if (state.aiBusy || state.generationBusy) { notify('Finish the current operation before exporting.'); return; }
  const isVideo = state.type === 'video';
  const type = isVideo ? getRecordingType() : null;
  const total = state.clips.length > 1 ? sequenceDuration() : (state.trim.end - state.trim.start) / (state.settings.speed || 1);
  $('#exportFormat').textContent = isVideo ? type?.includes('mp4') ? 'MP4 video' : type ? 'WebM video' : 'Not supported' : 'PNG image';
  $('#downloadText').textContent = isVideo ? type?.includes('mp4') ? 'Download MP4' : type ? 'Download WebM' : 'Video export unavailable' : 'Download PNG';
  $('#downloadButton').disabled = isVideo && !type;
  $('#exportDescription').textContent = isVideo ? `Your ${formatTime(total)} edit will download directly to your device. Video export runs in real time.` : 'Your edit will download directly to your device. No account, no watermark.';
  $('#exportNote').textContent = isVideo ? 'Keep this tab open. Original audio and optional music are included when available.' : 'No uploads. No waiting for a server.';
  $('#exportProgress').hidden = true; $('#progressBar').value = 0; updateResolution(); $('#exportDialog').showModal();
}
function download(blob, name) {
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function doExport() {
  if (state.exporting || !state.source) return;
  state.exporting = true; state.exportController = new AbortController();
  const controller = state.exportController;
  $('#downloadButton').disabled = true; $('#downloadText').textContent = 'Preparing…'; $('#exportProgress').hidden = false; $('#progressBar').value = 0; $('#progressLabel').textContent = 'Preparing your edit…';
  pauseVideo();
  const base = state.name.replace(/\.[^.]+$/, '').replace(/^kira-/i, '').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'edit';
  const source = dimensions(); const size = outputDimensions(source.width, source.height, state.settings.aspect, state.settings.quality);
  const output = document.createElement('canvas'); output.width = size.width; output.height = size.height;
  const surface = document.createElement('canvas');
  try {
    if (state.type === 'image') {
      renderFrame(output, state.source, state.settings, { aiCanvas: state.aiCanvas, surface });
      const blob = await new Promise((resolve, reject) => output.toBlob((result) => result ? resolve(result) : reject(new Error('Could not create the PNG.')), 'image/png'));
      $('#progressBar').value = 1; download(blob, `kira-${base}.png`);
    } else {
      const options = { settings: state.settings, canvas: output, music: state.musicURL ? music : null, musicVolume: state.musicVolume, beats: state.beats, signal: controller.signal, onProgress: (progress) => { $('#progressBar').value = progress; $('#progressLabel').textContent = `Rendering… ${Math.round(progress * 100)}%`; } };
      const result = state.clips.length > 1 ? await exportSequence({ ...options, clips: state.clips }) : await exportVideo({ ...options, source: video, trim: state.trim });
      $('#progressBar').value = 1; download(result.blob, `kira-${base}.${result.extension}`);
    }
    $('#exportDialog').close(); notify('Your edit is ready. Download started!');
  } catch (error) { if (controller.signal.aborted) notify('Export cancelled.'); else notify(error.message || 'Export failed. Try a lower resolution or a different browser.', 6500); }
  finally { state.exporting = false; state.exportController = null; $('#downloadButton').disabled = false; $('#downloadText').textContent = state.type === 'video' ? 'Download video' : 'Download PNG'; $('#exportProgress').hidden = true; }
}

function clipOffset() {
  if (state.clips.length < 2) return 0;
  return state.clips.slice(0, state.currentClipIndex).reduce((sum, clip) => sum + (clip.trim.end - clip.trim.start) / (state.settings.speed || 1), 0);
}
function sequenceDuration() { return state.clips.reduce((sum, clip) => sum + (clip.trim.end - clip.trim.start) / (state.settings.speed || 1), 0); }
function capSequenceToLimit() {
  const speed = state.settings.speed || 1; const total = sequenceDuration(); if (total <= MAX_CLIP_SECONDS || !state.clips.length) return;
  const scale = MAX_CLIP_SECONDS / total;
  for (const clip of state.clips) { const length = clip.trim.end - clip.trim.start; clip.trim.end = Math.min(clip.duration, clip.trim.start + length * scale); }
  if (state.clips[state.currentClipIndex]) state.trim = { ...state.clips[state.currentClipIndex].trim };
  notify('The sequence was shortened to 60 seconds at this speed.');
}
async function advanceClip() {
  if (advancingClip) return;
  if (state.currentClipIndex + 1 >= state.clips.length) { pauseVideo(); return; }
  advancingClip = true;
  try {
    await selectClip(state.currentClipIndex + 1, { keepMusic: true });
    video.playbackRate = state.settings.speed || 1; await video.play(); updatePlayIcon();
    if (!frameRequest) frameRequest = requestAnimationFrame(frameLoop);
  } catch { notify('The next clip could not play. Select it in the timeline to try again.'); pauseVideo(); }
  finally { advancingClip = false; }
}
function renderSequenceList() {
  const list = $('#sequenceList'); list.innerHTML = ''; list.hidden = state.clips.length < 2;
  $('#timelineCount').textContent = state.clips.length > 1 ? `${state.clips.length} clips` : '1 item';
  if (list.hidden) return;
  state.clips.forEach((clip, index) => {
    const item = document.createElement('div'); item.className = `sequence-clip${index === state.currentClipIndex ? ' selected' : ''}`;
    const select = document.createElement('button'); select.type = 'button'; select.className = 'sequence-select'; select.setAttribute('aria-label', `Select ${clip.name}`); select.setAttribute('aria-pressed', String(index === state.currentClipIndex));
    const image = document.createElement('img'); image.src = clip.thumbnail; image.alt = '';
    const title = document.createElement('strong'); title.textContent = clip.name;
    const duration = document.createElement('small'); duration.textContent = formatTime((clip.trim.end - clip.trim.start) / (state.settings.speed || 1));
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-clip'; remove.textContent = '×'; remove.setAttribute('aria-label', `Remove ${clip.name}`); remove.addEventListener('click', (event) => { event.stopPropagation(); removeClip(index); });
    select.append(image, title, duration); select.addEventListener('click', () => selectClip(index)); item.append(select, remove); list.append(item);
  });
}
async function selectClip(index, { keepMusic = false } = {}) {
  const clip = state.clips[index]; if (!clip) return;
  if (keepMusic) { video.pause(); if (frameRequest) cancelAnimationFrame(frameRequest); frameRequest = null; updatePlayIcon(); } else pauseVideo(); state.currentClipIndex = index; state.objectURL = clip.url; state.name = clip.name; state.duration = clip.duration; state.trim = { ...clip.trim }; state.type = 'video'; state.source = video; state.demo = false;
  try {
    if (video.src !== clip.url) { const ready = waitForMedia(video, 'loadedmetadata'); video.src = clip.url; video.load(); await ready; }
    await seekVideo(video, clip.trim.start); setFile(clip.name, `${clip.width} × ${clip.height} · ${formatTime(clip.duration)}`, clip.thumbnail); updateVideoUI(); syncControls(); updatePreview();
  } catch (error) { notify(error.message || 'Could not open this clip.'); }
}
function removeClip(index) {
  if (state.clips.length < 2) return;
  const [clip] = state.clips.splice(index, 1); URL.revokeObjectURL(clip.url);
  if (index === state.currentClipIndex) selectClip(Math.min(index, state.clips.length - 1));
  else { if (index < state.currentClipIndex) state.currentClipIndex--; renderSequenceList(); }
  notify('Clip removed from the sequence.');
}
async function appendClip(file) {
  if (!file) return;
  if (state.type !== 'video') { await loadFile(file); return; }
  if (state.aiBusy || state.exporting || state.generationBusy) { notify('Finish the current operation before adding another clip.'); return; }
  if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov)$/i.test(file.name)) { notify('Choose a video clip to add to the sequence.'); return; }
  if (file.size > 100 * 1024 * 1024) { notify('That clip is over 100 MB. Choose a smaller file.'); return; }
  if (state.clips.length >= 8) { notify('Keep the sequence to 8 clips or fewer.'); return; }
  const url = URL.createObjectURL(file); const temp = document.createElement('video'); temp.preload = 'metadata'; temp.playsInline = true;
  try {
    const ready = waitForMedia(temp, 'loadedmetadata'); temp.src = url; temp.load(); await ready; const duration = await readDuration(temp);
    if (!duration) throw new Error('This clip has no readable duration.');
    const remaining = MAX_CLIP_SECONDS - sequenceDuration();
    if (remaining <= 0.1) throw new Error('The sequence is already 60 seconds. Trim or remove a clip first.');
    const trim = getTrim(duration, 0, Math.min(duration, remaining * (state.settings.speed || 1)));
    await seekVideo(temp, Math.min(0.05, duration / 2));
    const thumbnail = document.createElement('canvas'); thumbnail.width = 160; thumbnail.height = 90; thumbnail.getContext('2d').drawImage(temp, 0, 0, 160, 90);
    state.clips.push({ id: crypto.randomUUID(), name: file.name, url, duration, trim, thumbnail: thumbnail.toDataURL('image/jpeg', .75), width: temp.videoWidth, height: temp.videoHeight });
    renderSequenceList(); $('#timelineCount').textContent = `${state.clips.length} clips`; notify(`Added ${file.name} to the sequence.`);
  } catch (error) { URL.revokeObjectURL(url); notify(error.message || 'Could not add that clip.'); }
  finally { temp.pause(); temp.removeAttribute('src'); temp.load(); }
}
async function detectMusicBeats() {
  if (!state.musicFile) { notify('Add a music file first.'); return; }
  $('#detectBeats').disabled = true; $('#beatsStatus').textContent = 'Analyzing music…';
  try { const result = await analyzeAudio(state.musicFile); state.beats = result.beats; state.bpm = result.bpm; state.settings.beatSync = result.beats.length > 0; $('#beatsStatus').textContent = result.bpm ? `${result.bpm} BPM · ${result.beats.length} beats` : `${result.beats.length} beats detected`; syncControls(); notify(result.beats.length ? `Detected ${result.beats.length} beats${result.bpm ? ` at about ${result.bpm} BPM` : ''}.` : 'No strong beats detected. Try a track with a clearer beat.'); }
  catch (error) { notify(error.message || 'Could not analyze that audio file.'); }
  finally { $('#detectBeats').disabled = false; }
}
function updateGenerationEngine() {
  const comfy = $('#generationEngine').value === 'comfy'; $('#comfySettings').hidden = !comfy; $('#animateScene').parentElement.hidden = comfy;
  for (const id of ['sceneStyle', 'sceneMotion', 'sceneDuration']) $(`#${id}`).disabled = comfy;
  $('#comfyCheckpoint').disabled = Boolean($('#workflowFile').files.length);
  $('#generationNote').textContent = comfy ? 'ComfyUI runs on your hosted GPU. The endpoint must allow CORS; no API key is stored.' : 'Local mode uses original anime artwork and procedural motion, not a diffusion model.';
}
function generatedStill(canvas, key) {
  resetMedia(); sourceGeneration++; state.source = canvas; state.type = 'image'; state.demo = false; state.name = `kira-${key}.png`; state.settings.ai = false;
  const thumbnail = canvas.toDataURL('image/jpeg', .8); setFile(state.name, `Generated scene · ${key}`, thumbnail); setPreset(SCENES[key].preset); updateVideoUI(); syncControls(); updatePreview();
}
async function generateScene() {
  if (state.generationBusy) return;
  if (state.aiBusy || state.exporting) { notify('Finish the current operation before generating a scene.'); return; }
  $('#generationError').hidden = true;
  const prompt = $('#generationPrompt').value.trim(); if (prompt.length < 3) { $('#generationError').textContent = 'Describe the anime scene you want to generate.'; $('#generationError').hidden = false; return; }
  state.generationBusy = true; state.generationController = new AbortController(); const controller = state.generationController;
  $('#generateButton').disabled = true; $('#generateButtonText').textContent = 'Generating…'; $('#generationStatus').hidden = false; $('#generationProgress').value = 0; $('#generationStatusText').textContent = 'Preparing scene…';
  try {
    if ($('#generationEngine').value === 'local') {
      const key = selectScene(prompt, $('#sceneStyle').value); const image = await loadSceneImage(key); const motion = $('#sceneMotion').value; const duration = Number($('#sceneDuration').value); const seed = $('#sceneSeed').value || prompt;
      if ($('#animateScene').checked) {
        const result = await recordScene({ image, duration, motion, seed, prompt, key, onProgress: (progress) => { $('#generationProgress').value = progress; $('#generationStatusText').textContent = `Animating scene… ${Math.round(progress * 100)}%`; }, signal: controller.signal });
        if (!await loadFile(new File([result.blob], `kira-${key}.${result.extension}`, { type: result.blob.type }), { internal: true })) return; setPreset(SCENES[key].preset);
      } else {
        const output = document.createElement('canvas'); output.width = 1280; output.height = 720; renderScene(output, image, { time: 0, duration, motion, seed, prompt, key }); generatedStill(output, key);
      }
      notify(`Generated ${SCENES[key].name}. You can now edit and export it.`);
    } else {
      const endpoint = $('#comfyEndpoint').value.trim(); if (!endpoint) throw new Error('Enter your hosted ComfyUI HTTPS URL.');
      const file = $('#workflowFile').files[0]; let workflow;
      if (file) { try { workflow = JSON.parse(await file.text()); } catch { throw new Error('The workflow file is not valid JSON.'); } }
      else workflow = buildWorkflow({ prompt, negative: $('#comfyNegative').value, checkpoint: $('#comfyCheckpoint').value || 'anime-model.safetensors', width: 768, height: 432, seed: $('#sceneSeed').value.trim() !== '' && Number.isFinite(Number($('#sceneSeed').value)) ? Number($('#sceneSeed').value) : hashSeed($('#sceneSeed').value || prompt) });
      if (!workflow || Array.isArray(workflow) || workflow.nodes) throw new Error('Use a ComfyUI API-format workflow, not the visual workflow export.');
      const result = await generateComfy({ endpoint, workflow, prompt, negative: $('#comfyNegative').value, seed: $('#sceneSeed').value.trim() !== '' && Number.isFinite(Number($('#sceneSeed').value)) ? Number($('#sceneSeed').value) : hashSeed($('#sceneSeed').value || prompt), width: 768, height: 432, signal: controller.signal, onProgress: (message) => { $('#generationStatusText').textContent = message; $('#generationProgress').removeAttribute('value'); } });
      const name = result.name || `kira-generated.${result.kind === 'video' ? 'mp4' : 'png'}`;
      const type = mediaMime(name, result.kind, result.blob.type); $('#generationProgress').value = 1;
      if (!await loadFile(new File([result.blob], name, { type }), { internal: true })) return; notify('ComfyUI scene received. You can now edit and export it.');
    }
    state.generationBusy = false; $('#generateDialog').close();
  } catch (error) { if (controller.signal.aborted) notify('Scene generation cancelled.'); else { const message = error.message || 'Scene generation failed.'; $('#generationError').textContent = message; $('#generationError').hidden = false; notify(message, 6500); } }
  finally { state.generationBusy = false; state.generationController = null; $('#generateButton').disabled = false; $('#generateButtonText').textContent = 'Generate scene'; $('#generationStatus').hidden = true; }
}

buildPresets();
$('#dropZone').addEventListener('click', () => $('#fileInput').click());
$('#replaceFile').addEventListener('click', () => $('#fileInput').click());
$('#timelineUpload').addEventListener('click', () => state.type === 'video' ? $('#clipInput').click() : $('#fileInput').click());
$('#clipInput').addEventListener('change', async (event) => { for (const file of event.target.files) await appendClip(file); event.target.value = ''; });
$('#fileInput').addEventListener('change', (event) => { loadFile(event.target.files[0]); event.target.value = ''; });
for (const target of [$('#dropZone'), stage]) {
  target.addEventListener('dragover', (event) => { event.preventDefault(); $('#dropZone').classList.add('dragging'); });
  target.addEventListener('dragleave', () => $('#dropZone').classList.remove('dragging'));
  target.addEventListener('drop', (event) => { event.preventDefault(); $('#dropZone').classList.remove('dragging'); loadFile(event.dataTransfer.files[0]); });
}
for (const name of ['intensity', 'saturation', 'contrast', 'grain', 'aiStrength']) {
  const input = $(`#${name}`); if (!input) continue;
  input.addEventListener('input', () => { state.settings[name] = Number(input.value); syncControls(); updatePreview(); });
}
for (const name of ['vignette', 'letterbox', 'speedLines', 'beatSync']) $(`#${name}`).addEventListener('click', () => { state.settings[name] = !state.settings[name]; syncControls(); updatePreview(); });
for (const name of ['aspect', 'quality', 'speed', 'transition']) $(`#${name}`).addEventListener('change', (event) => { state.settings[name] = name === 'speed' ? Number(event.target.value) : event.target.value; if (name === 'speed' && state.type === 'video') { video.playbackRate = state.settings.speed; capSequenceToLimit(); if (video.currentTime > state.trim.end) seekVideo(video, state.trim.start).then(updatePreview); updateVideoUI(); } syncControls(); updatePreview(); });
$('#detectBeats').addEventListener('click', detectMusicBeats);
$('#applyAI').addEventListener('click', applyAI); $('#aiToggle').addEventListener('click', toggleAI);
$('#suggestButton').addEventListener('click', () => { const name = suggestPreset($('#directionInput').value); if (name) { setPreset(name); notify(`Suggested look: ${PRESETS[name].name}.`); } else notify('Try words like neon, dreamy, vintage, manga or cinematic.'); });
$('#directionInput').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('#suggestButton').click(); });
$('.reset-effects').addEventListener('click', resetEffects); $('.reset-project').addEventListener('click', resetProject);
$$('[data-compare]').forEach((button) => button.addEventListener('click', () => { state.compare = button.dataset.compare; $$('[data-compare]').forEach((item) => { const active = item === button; item.classList.toggle('selected', active); item.setAttribute('aria-pressed', String(active)); }); updatePreview(); }));
let dragging = false;
const moveSplit = (event) => { if (!dragging || state.compare !== 'split') return; const rect = stage.getBoundingClientRect(); state.settings.split = Math.round(clamp((event.clientX - rect.left) / rect.width) * 100); updatePreview(); };
$('#splitLine').addEventListener('pointerdown', (event) => { dragging = true; event.preventDefault(); $('#splitLine').setPointerCapture(event.pointerId); });
$('#splitLine').addEventListener('pointermove', moveSplit); $('#splitLine').addEventListener('pointerup', () => { dragging = false; }); $('#splitLine').addEventListener('pointercancel', () => { dragging = false; });
stage.addEventListener('pointerdown', (event) => { if (state.compare === 'split' && event.target === canvas) { dragging = true; moveSplit(event); dragging = false; } });
$('#fullscreen').addEventListener('click', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else if (stage.requestFullscreen) await stage.requestFullscreen(); else notify('Fullscreen is not available in this browser.'); } catch { notify('Fullscreen is not available in this preview.'); } });
$('#fitButton').addEventListener('click', () => { stage.scrollIntoView({ behavior: 'smooth', block: 'center' }); notify('Preview fitted to your workspace.'); });
$('#playButton').addEventListener('click', playVideo);
video.addEventListener('timeupdate', updateTime); video.addEventListener('pause', updatePlayIcon); video.addEventListener('ended', () => { advanceClip(); updateTime(); }); video.addEventListener('seeked', updatePreview);
$('#scrub').addEventListener('input', (event) => { if (state.type === 'video') { const time = clamp(Number(event.target.value), 0, state.duration); seekVideo(video, time).then(() => { updateTime(); updatePreview(); }); } });
$('#trimStart').addEventListener('change', updateTrim); $('#trimEnd').addEventListener('change', updateTrim);
$('#addMusic').addEventListener('click', () => $('#musicInput').click()); $('#musicInput').addEventListener('change', (event) => { addMusic(event.target.files[0]); event.target.value = ''; }); $('#removeMusic').addEventListener('click', removeMusic);
$('#musicVolume').addEventListener('input', (event) => { state.musicVolume = Number(event.target.value); music.volume = state.musicVolume / 100; syncControls(); });
$$('[data-action="help"]').forEach((button) => button.addEventListener('click', () => $('#helpDialog').showModal()));
$('[data-action="generate"]').addEventListener('click', () => $('#generateDialog').showModal());
$('#generationEngine').addEventListener('change', updateGenerationEngine); $('#workflowFile').addEventListener('change', updateGenerationEngine); $('#generateButton').addEventListener('click', generateScene);
$('#generateDialog').addEventListener('close', () => { if (state.generationBusy) state.generationController?.abort(); });
$('[data-action="editor"]').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
$$('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
$$('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); }));
$('#exportDialog').addEventListener('close', () => { if (state.exporting) state.exportController?.abort(); });
$$('.export-trigger').forEach((button) => button.addEventListener('click', openExport)); $('#downloadButton').addEventListener('click', doExport);
$('#closeToast').addEventListener('click', () => { $('#toast').hidden = true; clearTimeout(toastTimer); });

updateGenerationEngine(); syncControls(); loadDemo();
