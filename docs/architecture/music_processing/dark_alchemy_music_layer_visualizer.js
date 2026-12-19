import { ROLES } from './dark_alchemy_music_layer_demo_data.js';

const element = (id) => document.getElementById(id);
const show = (id, value) => {
  const target = element(id);
  const next = String(value ?? '—');
  if (target.textContent !== next) target.textContent = next;
};

export function createVisualizer(getState) {
  const canvas = element('scope');
  const context = canvas.getContext('2d');
  const lanes = element('lanes');
  const laneElements = new Map();
  for (const [key, label] of ROLES) {
    const lane = document.createElement('div');
    lane.className = 'lane';
    lane.dataset.role = key;
    const title = document.createElement('span');
    title.textContent = label;
    const track = document.createElement('div');
    track.className = 'lane-track';
    const fill = document.createElement('div');
    fill.className = 'lane-fill';
    track.append(fill);
    const count = document.createElement('span');
    count.className = 'lane-count';
    count.textContent = '—';
    lane.append(title, track, count);
    lanes.append(lane);
    laneElements.set(key, { fill, count });
  }

  let analyser = null;
  let peakDb = null;
  let splitter = null;
  let left = null;
  let right = null;
  let output = null;
  let frame = 0;
  let disposed = false;

  function attach(sm) {
    if (analyser || disposed) return;
    const ctx = sm.ctx;
    output = sm.masterLimiter || sm.compressor;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
    splitter = ctx.createChannelSplitter(2);
    left = ctx.createAnalyser();
    right = ctx.createAnalyser();
    left.fftSize = right.fftSize = 1024;
    output.connect(analyser);
    output.connect(splitter);
    splitter.connect(left, 0);
    splitter.connect(right, 1);
  }

  function drawSpectrum(blind) {
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#121715';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#28332a';
    context.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      context.beginPath();
      context.moveTo(0, height * i / 4);
      context.lineTo(width, height * i / 4);
      context.stroke();
    }
    if (blind) {
      context.fillStyle = '#899486';
      context.font = '14px sans-serif';
      context.fillText('盲听中隐藏输出电平', 20, height / 2);
      return;
    }
    if (!analyser) return;
    const bins = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(bins);
    const barCount = 72;
    const barWidth = width / barCount;
    for (let i = 0; i < barCount; i++) {
      const start = Math.floor(Math.pow(i / barCount, 2) * (bins.length - 1));
      const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / barCount, 2) * (bins.length - 1)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += bins[j];
      const barHeight = Math.max(2, (sum / (end - start)) / 255 * (height - 18));
      context.fillStyle = i < 22 ? '#c9a86d' : i < 48 ? '#a6aa7c' : '#78917d';
      context.globalAlpha = 0.82;
      context.fillRect(i * barWidth + 2, height - barHeight, Math.max(1, barWidth - 4), barHeight);
    }
    context.globalAlpha = 1;
  }

  function measure(blind) {
    if (!analyser || !left || !right) return;
    const samples = new Float32Array(analyser.fftSize);
    const l = new Float32Array(left.fftSize);
    const r = new Float32Array(right.fftSize);
    analyser.getFloatTimeDomainData(samples);
    left.getFloatTimeDomainData(l);
    right.getFloatTimeDomainData(r);
    let peak = 0;
    let power = 0;
    let cross = 0;
    let leftPower = 0;
    let rightPower = 0;
    for (const sample of samples) {
      peak = Math.max(peak, Math.abs(sample));
      power += sample * sample;
    }
    for (let i = 0; i < l.length; i++) {
      cross += l[i] * r[i];
      leftPower += l[i] * l[i];
      rightPower += r[i] * r[i];
    }
    const correlation = leftPower * rightPower > 1e-12 ? cross / Math.sqrt(leftPower * rightPower) : null;
    peakDb = peak > 0 ? 20 * Math.log10(peak) : null;
    const peakText = peakDb == null ? '—' : `${peakDb.toFixed(1)} dBFS`;
    const rms = Math.sqrt(power / samples.length);
    const crestText = rms > 0 ? `${(20 * Math.log10(peak / rms)).toFixed(1)} dB` : '—';
    show('peakReadout', blind ? '采样峰值 已隐藏' : `采样峰值 ${peakText}`);
    show('crestReadout', blind ? '已隐藏' : crestText);
    show('stereoReadout', blind ? '已隐藏' : correlation == null ? '—' : correlation.toFixed(2));
  }

  let lastPaint = -Infinity;
  function update(now) {
    frame = requestAnimationFrame(update);
    if (now - lastPaint < 125) return;
    lastPaint = now;
    const { music, blind, source, scene, comparison, arrangement, metrics, drawTexture } = getState();
    drawTexture?.();
    const diagnostics = music?.getMusicDiagnostics?.();
    const position = diagnostics?.position || {};
    show('bpmReadout', position.bpm ?? '—');
    show('barReadout', Number.isFinite(position.bar) ? position.bar + 1 : '—');
    show('beatReadout', Number.isFinite(position.beatInBar) ? Math.floor(position.beatInBar) + 1 : position.beat ?? '—');
    show('slotReadout', position.slot16 ?? '—');
    show('profileReadout', diagnostics?.profileId ?? '—');
    show('emotionReadout', diagnostics?.emotionId ?? '—');
    const stemActive = music?.stems?.isStemActive?.();
    const backend = diagnostics?.sampleSources ? '真乐器采样' : '合成音床';
    const reference = source === 'A' && comparison.startsWith('sample_');
    show('engineSourceReadout', blind ? '已隐藏' : !music?.playing ? '—' :
      reference ? 'Suno 母带' : stemActive ? '母带 + 分层' : backend);
    const transition = diagnostics?.transition;
    show('transitionReadout', typeof transition === 'string' ? transition : transition?.type || transition?.state || '无');
    const veil = diagnostics?.veil;
    show('veilReadout', typeof veil === 'object' ? (veil.active ? '开启' : '关闭') : veil ? '开启' : '关闭');
    const guard = diagnostics?.guard?.db;
    show('guardReadout', Number.isFinite(guard) ? `${guard.toFixed(1)} dB` : '—');
    show('voicesReadout', blind ? '已隐藏' : diagnostics?.activeOscillators ?? '—');
    const measurementKey = source === 'A' ? 'P0' : source === 'B' ? 'P2' : 'P3';
    const measuredLufs = metrics?.[scene]?.[measurementKey]?.lufs;
    const sceneComparison = comparison === 'scene' || comparison === 'scene_fixed';
    const canShowLufs = sceneComparison && (source !== 'C' || comparison === 'scene_fixed' ||
      (arrangement === 'layered' && diagnostics?.textureVersion === 1));
    show('lufsReadout', blind ? '已隐藏'
      : canShowLufs && Number.isFinite(measuredLufs) ? `${measuredLufs.toFixed(1)} LUFS` : '—');
    show('scheduledReadout', music?.transport?.queue?.size ?? '—');
    show('lateReadout', music?.transport?.lateSlots ?? '—');
    const tail = diagnostics?.tail;
    show('tailReadout', typeof tail === 'number' ? tail.toFixed(2) : typeof tail === 'string' ? tail : '—');
    const protection = diagnostics?.truePeakProtection;
    let protectionText = '—';
    if (typeof protection === 'string') protectionText = protection;
    else if (typeof protection === 'boolean') protectionText = protection ? '已启用' : '关闭';
    else if (protection?.active != null) protectionText = protection.active ? '已启用' : '关闭';
    show('protectionReadout', protectionText);
    for (const [key, lane] of laneElements) {
      const count = diagnostics?.roles ? diagnostics.roles[key] ?? 0 : null;
      lane.count.textContent = Number.isFinite(count) ? String(count) : '—';
      lane.fill.style.width = Number.isFinite(count) ? `${Math.min(100, count * 20)}%` : '0%';
    }
    drawSpectrum(blind);
    measure(blind);
  }
  function syncFrame() {
    cancelAnimationFrame(frame);
    if (!disposed && !document.hidden) frame = requestAnimationFrame(update);
  }
  document.addEventListener('visibilitychange',syncFrame);
  syncFrame();

  function dispose() {
    disposed = true;
    document.removeEventListener('visibilitychange',syncFrame);
    cancelAnimationFrame(frame);
    if (output && analyser) output.disconnect(analyser);
    if (output && splitter) output.disconnect(splitter);
    analyser?.disconnect();
    splitter?.disconnect();
    left?.disconnect();
    right?.disconnect();
  }
  return { attach, dispose, get peakDb() { return peakDb; } };
}
