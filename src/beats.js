export function detectPeaks(samples, sampleRate, { window = 0.05, minGap = 0.28 } = {}) {
  if (!samples?.length || !sampleRate) return [];
  const size = Math.max(1, Math.round(sampleRate * window));
  const energies = [];
  for (let offset = 0; offset < samples.length; offset += size) {
    let sum = 0; const end = Math.min(samples.length, offset + size);
    for (let i = offset; i < end; i++) sum += samples[i] * samples[i];
    energies.push(Math.sqrt(sum / (end - offset)));
  }
  const mean = energies.reduce((sum, value) => sum + value, 0) / energies.length;
  const variance = energies.reduce((sum, value) => sum + (value - mean) ** 2, 0) / energies.length;
  const threshold = mean + Math.sqrt(variance) * 0.65;
  const beats = [];
  for (let i = 1; i < energies.length - 1; i++) {
    if (energies[i] > threshold && energies[i] > energies[i - 1] * 1.12 && energies[i] >= energies[i + 1]) {
      const time = i * window;
      if (!beats.length || time - beats[beats.length - 1] >= minGap) beats.push(Number(time.toFixed(3)));
    }
  }
  return beats;
}

export function estimateBpm(beats) {
  if (beats.length < 3) return null;
  const intervals = beats.slice(1).map((beat, index) => beat - beats[index]).filter((value) => value > 0.2 && value < 1.5).sort((a, b) => a - b);
  if (!intervals.length) return null;
  const median = intervals[Math.floor(intervals.length / 2)];
  return Math.round(60 / median);
}

export function beatPulse(time, beats, window = 0.14) {
  if (!beats?.length || !Number.isFinite(time)) return 0;
  for (const beat of beats) { const distance = Math.abs(time - beat); if (distance < window) return 1 - distance / window; }
  return 0;
}

export async function analyzeAudio(file) {
  if (!file || file.size > 30 * 1024 * 1024) throw new Error('Use a music file under 30 MB for beat detection.');
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error('This browser cannot analyze audio. Try Chrome or Edge.');
  const context = new AudioContextClass();
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const channel = buffer.getChannelData(0);
    const beats = detectPeaks(channel, buffer.sampleRate);
    return { beats, bpm: estimateBpm(beats), duration: buffer.duration };
  } finally { await context.close(); }
}
