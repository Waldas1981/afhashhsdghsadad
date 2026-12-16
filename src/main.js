import './style.css';
import { DEFAULTS, PRESETS, clamp, outputDimensions, renderComparison, renderFrame, settingsForPreset, suggestPreset } from './effects.js';
import { icon, hydrateIcons } from './icons.js';
import { exportVideo, formatTime, getRecordingType, getTrim, MAX_CLIP_SECONDS, readDuration, seekVideo } from './video.js';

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
  trim: { start: 0, end: 0 }, duration: 0, exporting: false, exportController: null,
};
let toastTimer;
let frameRequest;
let sourceGeneration = 0;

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
  const options = { aiCanvas: state.aiCanvas, surface: editedSurface, filterSurface, frame: state.type === 'video' ? Math.floor(video.currentTime * 30) : 0 };
  renderComparison(canvas, state.source, state.settings, state.compare, state.settings.split, options);
  $('#splitLine').hidden = state.compare !== 'split';
  $('#splitLine').style.left = `${state.settings.split}%`;
}
function updateTime() {
  if (state.type !== 'video') return;
  $('#timeLabel').innerHTML = `${formatTime(video.currentTime)} <i>/</i> ${formatTime(state.duration)}`;
  if (Number($('#scrub').max) !== state.duration) $('#scrub').max = String(state.duration || 1);
  $('#scrub').value = String(video.currentTime || 0);
  $('#trackDuration').textContent = formatTime(state.trim.end - state.trim.start);
  setRange($('#scrub'));
}
function frameLoop() {
  if (state.type !== 'video' || video.paused) { frameRequest = null; return; }
  if (video.currentTime >= state.trim.end && state.trim.end > 0) { pauseVideo(); return; }
  updatePreview(); updateTime();
  frameRequest = requestAnimationFrame(frameLoop);
}
function updatePlayIcon() { $('#playButton').innerHTML = icon(video.paused ? 'play' : 'pause'); $('#playButton').setAttribute('aria-label', video.paused ? 'Play video' : 'Pause video'); $('#playButton').title = video.paused ? 'Play video' : 'Pause video'; }
function pauseVideo() { video.pause(); if (state.musicURL) music.pause(); if (frameRequest) cancelAnimationFrame(frameRequest); frameRequest = null; updatePlayIcon(); }
async function playVideo() {
  if (state.type !== 'video') return;
  if (!video.paused) { pauseVideo(); return; }
  if (video.currentTime < state.trim.start || video.currentTime >= state.trim.end) await seekVideo(video, state.trim.start);
  try { await video.play(); } catch { notify('Playback was blocked. Click play again or try another video.'); return; }
  if (state.musicURL) {
    music.volume = state.musicVolume / 100;
    if (Number.isFinite(music.duration) && music.duration > 0) music.currentTime = Math.max(0, (video.currentTime - state.trim.start) % music.duration);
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
  $('#trackDuration').textContent = isVideo ? formatTime(state.trim.end - state.trim.start) : '01';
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
  if (state.objectURL) URL.revokeObjectURL(state.objectURL);
  state.objectURL = null; state.aiCanvas = null; state.settings.ai = false;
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
async function loadFile(file) {
  if (!file) return;
  if (state.aiBusy) { notify('Wait for Anime AI to finish before replacing the media.'); return; }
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
      state.duration = duration; state.trim = getTrim(duration, 0, Math.min(duration, MAX_CLIP_SECONDS));
      await seekVideo(video, Math.min(0.05, duration / 2));
      if (generation !== sourceGeneration) return;
      state.source = video; state.type = 'video';
      const thumbnail = document.createElement('canvas'); thumbnail.width = 160; thumbnail.height = 90;
      const context = thumbnail.getContext('2d'); context.drawImage(video, 0, 0, thumbnail.width, thumbnail.height);
      setFile(file.name, `${sourceDimensionsLabel()} · ${formatTime(state.duration)}`, thumbnail.toDataURL('image/jpeg', .75));
    } else {
      const image = new Image(); image.decoding = 'async'; image.src = url; await image.decode();
      if (generation !== sourceGeneration) return;
      state.source = image; state.type = 'image';
      setFile(file.name, `${sourceDimensionsLabel()} · local file`, url);
    }
    state.name = file.name; state.demo = false; state.compare = 'edited';
    $$('.compare-group button').forEach((button) => { const active = button.dataset.compare === state.compare; button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active)); });
    updateVideoUI(); syncControls(); updatePreview();
  } catch (error) { notify(error.message || 'Could not open this file. Try another format.'); await loadDemo(); }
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
  state.settings = { ...DEFAULTS }; state.compare = 'edited'; state.musicVolume = 65;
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
  const trim = getTrim(state.duration, start, end);
  if (trim.end - trim.start <= 0) { notify('Choose an end time after the start time.'); $('#trimStart').value = String(state.trim.start); $('#trimEnd').value = String(state.trim.end); return; }
  if (end - start > MAX_CLIP_SECONDS) notify('Exports are limited to 60 seconds. The selected segment was shortened.');
  state.trim = trim; $('#trimStart').value = String(trim.start.toFixed(1)); $('#trimEnd').value = String(trim.end.toFixed(1));
  if (video.currentTime < trim.start || video.currentTime > trim.end) seekVideo(video, trim.start).then(updatePreview);
  updateVideoUI();
}
async function addMusic(file) {
  if (!file) return;
  if (state.aiBusy) { notify('Wait for Anime AI to finish before replacing the media.'); return; }
  if (file.size > 100 * 1024 * 1024) { notify('That audio file is over 100 MB. Choose a smaller file.'); return; }
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) { notify('Choose an audio file such as MP3, WAV or OGG.'); return; }
  if (state.musicURL) { music.pause(); URL.revokeObjectURL(state.musicURL); }
  state.musicURL = URL.createObjectURL(file); state.musicName = file.name;
  music.src = state.musicURL; music.load(); music.volume = state.musicVolume / 100;
  $('#musicLabel').textContent = file.name; $('#removeMusic').hidden = false; updateVideoUI();
  notify(state.type === 'video' ? 'Music added. It will be mixed into your video export.' : 'Music added. It will be available when you load a video.');
}
function removeMusic() {
  music.pause(); if (state.musicURL) URL.revokeObjectURL(state.musicURL); state.musicURL = null; state.musicName = ''; music.removeAttribute('src'); music.load();
  $('#musicLabel').innerHTML = 'Add music <small>optional</small>'; $('#removeMusic').hidden = true; $('#musicInput').value = ''; updateVideoUI();
}
function openExport() {
  if (!state.source) { notify('Add an image or video first.'); return; }
  if (state.aiBusy) { notify('Wait for Anime AI to finish before exporting.'); return; }
  const isVideo = state.type === 'video';
  const type = isVideo ? getRecordingType() : null;
  $('#exportFormat').textContent = isVideo ? type?.includes('mp4') ? 'MP4 video' : type ? 'WebM video' : 'Not supported' : 'PNG image';
  $('#downloadText').textContent = isVideo ? type?.includes('mp4') ? 'Download MP4' : type ? 'Download WebM' : 'Video export unavailable' : 'Download PNG';
  $('#downloadButton').disabled = isVideo && !type;
  $('#exportDescription').textContent = isVideo ? `Your ${formatTime(state.trim.end - state.trim.start)} edit will download directly to your device. Video export runs in real time.` : 'Your edit will download directly to your device. No account, no watermark.';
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
  const base = state.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'edit';
  const source = dimensions(); const size = outputDimensions(source.width, source.height, state.settings.aspect, state.settings.quality);
  const output = document.createElement('canvas'); output.width = size.width; output.height = size.height;
  const surface = document.createElement('canvas');
  try {
    if (state.type === 'image') {
      renderFrame(output, state.source, state.settings, { aiCanvas: state.aiCanvas, surface });
      const blob = await new Promise((resolve, reject) => output.toBlob((result) => result ? resolve(result) : reject(new Error('Could not create the PNG.')), 'image/png'));
      $('#progressBar').value = 1; download(blob, `kira-${base}.png`);
    } else {
      const result = await exportVideo({ source: video, settings: state.settings, trim: state.trim, canvas: output, music: state.musicURL ? music : null, musicVolume: state.musicVolume, signal: controller.signal, onProgress: (progress) => { $('#progressBar').value = progress; $('#progressLabel').textContent = `Rendering… ${Math.round(progress * 100)}%`; } });
      $('#progressBar').value = 1; download(result.blob, `kira-${base}.${result.extension}`);
    }
    $('#exportDialog').close(); notify('Your edit is ready. Download started!');
  } catch (error) { if (controller.signal.aborted) notify('Export cancelled.'); else notify(error.message || 'Export failed. Try a lower resolution or a different browser.', 6500); }
  finally { state.exporting = false; state.exportController = null; $('#downloadButton').disabled = false; $('#downloadText').textContent = state.type === 'video' ? 'Download video' : 'Download PNG'; $('#exportProgress').hidden = true; }
}

buildPresets();
$('#dropZone').addEventListener('click', () => $('#fileInput').click());
$('#replaceFile').addEventListener('click', () => $('#fileInput').click());
$('#timelineUpload').addEventListener('click', () => $('#fileInput').click());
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
for (const name of ['vignette', 'letterbox']) $(`#${name}`).addEventListener('click', () => { state.settings[name] = !state.settings[name]; syncControls(); updatePreview(); });
for (const name of ['aspect', 'quality']) $(`#${name}`).addEventListener('change', (event) => { state.settings[name] = event.target.value; syncControls(); updatePreview(); });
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
video.addEventListener('timeupdate', updateTime); video.addEventListener('pause', updatePlayIcon); video.addEventListener('ended', () => { pauseVideo(); updateTime(); }); video.addEventListener('seeked', updatePreview);
$('#scrub').addEventListener('input', (event) => { if (state.type === 'video') { const time = clamp(Number(event.target.value), 0, state.duration); seekVideo(video, time).then(() => { updateTime(); updatePreview(); }); } });
$('#trimStart').addEventListener('change', updateTrim); $('#trimEnd').addEventListener('change', updateTrim);
$('#addMusic').addEventListener('click', () => $('#musicInput').click()); $('#musicInput').addEventListener('change', (event) => { addMusic(event.target.files[0]); event.target.value = ''; }); $('#removeMusic').addEventListener('click', removeMusic);
$('#musicVolume').addEventListener('input', (event) => { state.musicVolume = Number(event.target.value); music.volume = state.musicVolume / 100; syncControls(); });
$$('[data-action="help"]').forEach((button) => button.addEventListener('click', () => $('#helpDialog').showModal()));
$('[data-action="editor"]').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
$$('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
$$('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); }));
$('#exportDialog').addEventListener('close', () => { if (state.exporting) state.exportController?.abort(); });
$$('.export-trigger').forEach((button) => button.addEventListener('click', openExport)); $('#downloadButton').addEventListener('click', doExport);
$('#closeToast').addEventListener('click', () => { $('#toast').hidden = true; clearTimeout(toastTimer); });

syncControls(); loadDemo();
