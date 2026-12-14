import { SoundManager } from '../../../src/audio.js';
import { MusicEngine } from '../../../src/music_engine.js';
import { HybridMusicController } from '../../../src/audio/stem_bgm_player.js';
import { SCENES, comparisonFile } from './dark_alchemy_music_layer_demo_data.js';
import { createVisualizer } from './dark_alchemy_music_layer_visualizer.js';

const control = (name) => document.querySelector(`[data-control="${name}"]`);
const action = (name) => document.querySelector(`[data-action="${name}"]`);
const text = (id, value) => { document.getElementById(id).textContent = value; };
const SCENE_INTENSITY = Object.freeze({ sanctuary: 0.3, combat: 0.58, boss_calm: 0.85, boss_rage: 1 });
const state = {
  scene: 'sanctuary', source: 'C', blindSource: null, blindRevealed: false,
  comparison: 'scene', arrangement: 'auto', running: false, loop: false,
  match: false, metrics: null, veil: false, level: 1, threat: 0, danger: 0, loadGeneration: 0,
  sceneStartBeat: 0, fixtureStartTime: null,
  scenario: { id: null, running: false, completed: false }, scenarioPromise: Promise.resolve(),
};
let sm = null;
let synth = null;
let music = null;
let referenceVoice = null;
const referenceVoices = new Set();
let scenarioGeneration = 0;
let scenarioResolve = null;
let scenarioArrangement = null;
const pendingTimers = new Set();
const scheduledEvents = new Set();
const buffers = new Map();
// The score subscriptions run on the scheduler. DOM work stays on the
// visualizer's throttled animation frame, never inside an audio callback.
const tracks = [
  ['counterA','Counter A',3], ['counterB','Counter B',4],
  ['celloBow','Cello Bow',2], ['violaInner','Viola Inner',2],
  ['ostinato','Ostinato',1], ['metalSync','Metal Sync',3],
];
const trackLabels = new Map([
  ...tracks.map(([id,label]) => [id,label]),
  ['pedal','持续低音'], ['stringBed','弦乐铺底'], ['choirBed','合唱'], ['bellAnchor','钟琴'],
  ['bassPulse','低音脉冲'], ['warDrum','战鼓'], ['brassCall','铜管'], ['leadAccent','主奏重音'], ['microPulse','微律动'],
]);
const texture = { version:2, solo:null, muted:new Set(), restore:null, flavor:'', unsubscribe:null };
const trackRows = new Map();
const phraseTiles = Array.from({length:16}, () => document.createElement('i'));
document.getElementById('phraseTrack').append(...phraseTiles);
let lastBar = null;
let lastActivity = '';
let lastTrigger = '';

function updateTextureControls() {
  const live = isLiveSource() && state.source !== 'X' && !state.scenario.running;
  const enabled = live && texture.version === 2;
  for (const button of document.querySelectorAll('[data-version]')) {
    button.disabled = !live;
    button.setAttribute('aria-pressed', String(button.dataset.version === 'v' + texture.version));
  }
  for (const [id, row] of trackRows) {
    for (const button of row.querySelectorAll('button')) {
      button.disabled = !enabled;
      button.setAttribute('aria-pressed', String(button.hasAttribute('data-solo')
        ? texture.solo === id : texture.muted.has(id)));
    }
  }
  control('flavor').disabled = !enabled;
  control('arrangement').disabled = !!texture.solo;
  const hint = !live ? '在 C 的实时场景下可切换编配，剧本结束后可操作。'
    : !enabled ? '当前为 v1。切回 v2 后可以单独控制六个织体声部。'
    : texture.solo ? '正在独听 ' + trackLabels.get(texture.solo) + '，休止时会留白。再次点击独听返回合奏。'
    : '独听会暂时切到纯分层，并补足声部所需的强度。静音可多选。';
  text('textureHint', hint);
}

function routeTextures() {
  if (texture.solo && !texture.restore) {
    texture.restore = { arrangement:state.arrangement, level:state.level };
    state.arrangement = 'layered';
    music?.setArrangement('layered');
  } else if (!texture.solo && texture.restore) {
    state.arrangement = texture.restore.arrangement;
    music?.setArrangement(state.arrangement);
    setIntensityLevel(texture.restore.level);
    texture.restore = null;
  }
  music?.setTextureSolo(texture.solo ? [texture.solo] : []);
  music?.setTextureMuted([...texture.muted]);
}

function resetTracks() {
  texture.solo = null;
  texture.muted.clear();
  routeTextures();
}

function setTextureVersion(version) {
  if (!['v1','v2'].includes(version)) throw new RangeError('未知编配版本');
  resetTracks();
  texture.version = Number(version.slice(1));
  music?.setTextureVersion(texture.version);
  refreshUi();
  if (state.running) refreshSource().catch(reportError);
}

function toggleTrack(id, solo) {
  if (solo) {
    texture.solo = texture.solo === id ? null : id;
    texture.muted.delete(id);
  } else {
    if (texture.solo === id) texture.solo = null;
    if (texture.muted.has(id)) texture.muted.delete(id);
    else texture.muted.add(id);
  }
  routeTextures();
  if (texture.solo) {
    const minimum = tracks.find(([key]) => key === texture.solo)[2];
    if (state.level < minimum) setIntensityLevel(minimum);
  }
  refreshUi();
  if (state.running && state.match) refreshSource().catch(reportError);
}

for (const [id, label, level] of tracks) {
  const row = document.createElement('div');
  row.className = 'texture-track';
  const name = document.createElement('span');
  name.textContent = label + ' · L' + level;
  row.append(name);
  for (const [key, title] of [['solo','独听'],['mute','静音']]) {
    const button = document.createElement('button');
    button.dataset[key] = id;
    button.setAttribute('aria-label', title + ' ' + label);
    button.textContent = title;
    button.onclick = () => toggleTrack(id, key === 'solo');
    row.append(button);
  }
  trackRows.set(id,row);
  document.getElementById('textureTracks').append(row);
}
for (const button of document.querySelectorAll('[data-version]')) {
  button.onclick = () => setTextureVersion(button.dataset.version);
}

function describeFlavor(theme) {
  const percent = value => Number((100 * value).toFixed(1)) + '%';
  const steps = theme.motif.slice(1).filter((n,i) => Math.abs(n - theme.motif[i]) === 1).length;
  const offbeat = theme.slots.filter(slot => slot % 4 !== 0).length;
  return '动机 ' + theme.motif.join(' ') + ' · 主奏 ' + theme.instruments.join(' / ') +
    '\n半音 ' + percent(steps/(theme.motif.length-1)) + ' · 非整拍 ' + percent(offbeat/theme.slots.length) +
    '\n共振 ' + theme.formant + ' Hz · 释放 ' + Math.round(theme.release*1000) + ' ms · 踏板 ' + percent(theme.pedal);
}

function drawTexture() {
  const active = state.running && isLiveSource() && state.source !== 'X';
  const d = active ? music?.getTextureDiagnostics() : null;
  const v2 = d?.textureVersion === 2;
  const bar = v2 ? d.barInPhrase : 0;
  const caption = !d ? (state.running ? '非实时来源' : '等待播放') : !v2 ? 'v1 · 原编配'
    : d.section + ' · ' + bar + ' / 16';
  if (caption !== lastBar) {
    lastBar = caption;
    text('phraseNow', caption);
    phraseTiles.forEach((tile,i) => {
      tile.className = i+1 === bar ? 'current' : i+1 < bar ? 'past' : '';
    });
  }
  const ids = d ? [...new Set(v2 ? d.activeTextureIds : d.activeRecipeIds)].sort() : [];
  const summary = ids.map(id => trackLabels.get(id) || id).join(' · ') || '—';
  if (lastActivity !== summary) {
    lastActivity = summary;
    text('textureActive', summary);
    for (const [id,row] of trackRows) row.classList.toggle('playing', ids.includes(id));
  }
  const profile = v2 && music.director.profile;
  const flavor = profile?.theme ? profile.id : '';
  const signature = document.getElementById('bossSignature');
  const label = flavor ? describeFlavor(profile.theme) : '选择风味可切到 Boss 主奏。';
  if (signature.textContent !== label) signature.textContent = label;
  if (state.scenario.running && control('flavor').value !== flavor) control('flavor').value = flavor;
  if (!v2) lastTrigger = '';
  if (!v2 && document.getElementById('latestVoice').textContent !== '—') text('latestVoice', '—');
  if (lastTrigger) {
    text('latestVoice', trackLabels.get(lastTrigger) || lastTrigger);
    lastTrigger = '';
  }
}

async function chooseFlavor(id) {
  resetTracks();
  if (id && !state.scene.startsWith('boss_')) await selectScene('boss_calm');
  control('flavor').value = texture.flavor = id;
  if (id) {
    if (state.level < 4) setIntensityLevel(4);
    music?.setBossProfile(id,{section:state.scene === 'boss_rage' ? 'rage' : 'calm'});
  } else if (music) {
    music.clearBossProfile();
    applyScene(state.scene, false);
  }
  refreshUi();
}

control('flavor').onchange = event => chooseFlavor(event.target.value).catch(reportError);

const visualizer = createVisualizer(() => ({
  music,
  drawTexture,
  blind: state.source === 'X' && !state.blindRevealed,
  source: visibleSource(),
  scene: state.scene,
  comparison: state.comparison,
  arrangement: state.arrangement,
  metrics: state.metrics,
}));

function notify(name, detail) {
  window.dispatchEvent(new CustomEvent(`bgm:${name}`, { detail }));
}

function reportError(error) {
  const box = document.getElementById('errorText');
  box.hidden = !error;
  const blind = state.source === 'X' && !state.blindRevealed;
  box.textContent = error ? (blind ? '盲听音频不可用，请切换来源或稍后重试。' : error.message || String(error)) : '';
}

function visibleSource() {
  return state.source === 'X' ? state.blindSource : state.source;
}

function isLiveSource() {
  return visibleSource() === 'C' && state.comparison === 'scene';
}

function isSceneComparison() {
  return state.comparison === 'scene' || state.comparison === 'scene_fixed';
}

function refreshUi() {
  updateTextureControls();
  const hidden = state.source === 'X' && !state.blindRevealed;
  document.querySelectorAll('[data-source]').forEach((button) => {
    const active = button.dataset.source === state.source;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  control('scene').value = state.scene;
  control('comparison').value = state.comparison;
  control('arrangement').value = state.arrangement;
  control('loop').checked = state.loop;
  control('match').checked = state.match;
  action('reveal').hidden = state.source !== 'X' || state.blindRevealed;
  action('veil').setAttribute('aria-pressed', String(state.veil));
  action('veil').textContent = state.veil ? '关闭暂停纱罩' : '开启暂停纱罩';
  text('connectionText', state.running ? '音频运行中' : sm ? '音频已就绪' : '等待启动音频');
  text('playStatus', state.running ? '播放中' : '未播放');
  const source = visibleSource();
  const file = source && !isLiveSource() ? comparisonFile(source, state.scene, state.comparison).split('/').pop() : '';
  let detail = source === 'A'
    ? `A · 原始母带 · ${file} · 名义 ${SCENES[state.scene].bpm} BPM`
    : source === 'B'
      ? `B · 迭代前固定渲染 · ${file}`
      : state.comparison === 'scene'
        ? `C · 生产引擎实时播放 · ${state.arrangement === 'auto' ? 'Hybrid' : 'Layered'}`
        : `C · 新版固定渲染 · ${file}`;
  if (hidden) detail = 'X · 盲听中，来源及响度信息已隐藏';
  text('sourceDetail', detail);
  text('comparisonNote', isSceneComparison()
    ? '场景比较非逐音比较，默认循环 16 小节。母带按名义速度对齐，首拍与循环尚未校准。'
    : 'B/C 使用同一事件的固定渲染，A 仅为场景参考，并非同谱。循环时按片段长度播放。');
  text('scenarioStatus', state.scenario.running ? `${state.scenario.id} 进行中`
    : state.scenario.completed ? `${state.scenario.id} 已完成` : '选择剧本开始');
  updateMatchReadout();
}

function matchGains() {
  if (state.comparison === 'scene' && (texture.version === 2 || texture.solo || texture.muted.size)) return null;
  if (!state.match || !isSceneComparison() || !state.metrics) return null;
  if (state.comparison === 'scene' && state.arrangement !== 'layered') return null;
  const values = state.metrics[state.scene];
  const lufs = ['P0', 'P2', 'P3'].map((key) => values?.[key]?.lufs);
  if (lufs.some((value) => !Number.isFinite(value))) return null;
  const target = Math.min(...lufs);
  return { A: 10 ** ((target - lufs[0]) / 20), B: 10 ** ((target - lufs[1]) / 20), C: 10 ** ((target - lufs[2]) / 20), target };
}

function sourceGain() {
  const gains = matchGains();
  if (!gains) return 1;
  return gains[visibleSource()] ?? 1;
}

function updateMatchReadout() {
  const blind = state.source === 'X' && !state.blindRevealed;
  if (blind) return text('matchReadout', '已隐藏');
  if (!state.match) return text('matchReadout', '关闭');
  if (!isSceneComparison()) return text('matchReadout', '同谱未匹配');
  if (state.comparison === 'scene' && state.arrangement !== 'layered') return text('matchReadout', 'Hybrid 未匹配');
  if (!matchGains()) return text('matchReadout', '缺少测量数据');
  text('matchReadout', `参考 ${matchGains().target.toFixed(1)} LUFS`);
}

async function loadMetrics() {
  try {
    const response = await fetch('/scratch/bgm_alignment_audio/metrics.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('没有响度测量文件');
    state.metrics = await response.json();
  } catch {
    state.metrics = null;
  }
  if (state.running && state.match && sm) {
    if (isLiveSource()) fade(sm.bgmGain.gain, sourceGain());
    else if (referenceVoice) fade(referenceVoice.gain.gain, sourceGain(), 0.1,
      Math.max(sm.ctx.currentTime, referenceVoice.startAt));
  }
  refreshUi();
}

function applyScene(scene, resetLevel = true) {
  state.fixtureStartTime = null;
  state.sceneStartBeat = music?.transport?.running ? music.transport.quantize('1bar').beat : 0;
  if (resetLevel) state.level = SCENES[scene].level;
  control('intensity').value = state.level;
  text('intensityValue', `${state.level} / 5`);
  if (!music) return;
  music.setSceneMode(scene.startsWith('boss_') ? 'boss' : scene);
  music.setRage(scene === 'boss_rage');
  music.setIntensity(SCENE_INTENSITY[scene]);
  music.setIntensityLevel(state.level, { immediate: true });
  notify('profileChanged', { scene });
}

function ensureAudio() {
  if (sm) return;
  sm = new SoundManager({ autoLoadManifest: false });
  synth = new MusicEngine(sm);
  music = new HybridMusicController(sm, synth);
  music.setTextureVersion(texture.version);
  texture.unsubscribe = music.subscribeTexture(event => {
    if (event.type === 'bgm:note' && event.played) lastTrigger = event.textureId;
  });
  routeTextures();
  sm.music = music;
  music.setAudioMode('hybrid', { persist: false });
  music.setArrangement(state.arrangement);
  music.setThreat(state.threat);
  music.setPlayerDanger(state.danger);
  applyScene(state.scene, false);
  if (texture.flavor) music.setBossProfile(texture.flavor, {section:state.scene === 'boss_rage' ? 'rage' : 'calm'});
  Promise.resolve(music.ready).then(() => visualizer.attach(sm)).catch(reportError);
  // The document lives below the root, so resolve manifest paths against the server root.
  fetch('/assets/audio/manifest.json')
    .then((response) => {
      if (!response.ok) throw new Error('无法读取生产音乐资源清单');
      return response.json();
    })
    .then((manifest) => {
      for (const entry of Object.values(manifest.stems || {})) {
        if (entry.url && !/^(?:https?:|\/)/.test(entry.url)) entry.url = `/${entry.url}`;
      }
      for (const entry of Object.values(manifest.bossThemes || {})) {
        if (entry.url && !/^(?:https?:|\/)/.test(entry.url)) entry.url = `/${entry.url}`;
      }
      return music.loadManifest({ ...manifest, loaded: true });
    })
    .catch((error) => reportError(error));
  loadMetrics();
}

function fade(param, target, duration = 0.1, atTime = sm.ctx.currentTime) {
  const now = sm.ctx.currentTime;
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
  else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
  }
  param.setValueAtTime(param.value, atTime);
  param.linearRampToValueAtTime(target, atTime + duration);
}

function retireReference(duration = 0.1, atTime = sm.ctx.currentTime) {
  referenceVoice = null;
  for (const old of referenceVoices) {
    fade(old.gain.gain, 0, duration, atTime);
    try { old.source.stop(atTime + duration + 0.02); } catch { /* already stopped */ }
  }
}

async function decode(url) {
  const productionBuffer = music?.stems?.buffers?.get(url);
  if (productionBuffer) return productionBuffer;
  const pendingStem = music?.stems?.loadPromises?.get(url);
  if (pendingStem) {
    const pendingBuffer = await pendingStem;
    if (pendingBuffer) return pendingBuffer;
  }
  if (buffers.has(url)) return buffers.get(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`试听文件不可用：${url.split('/').pop()}`);
  const buffer = await sm.ctx.decodeAudioData(await response.arrayBuffer());
  buffers.set(url, buffer);
  return buffer;
}

function playbackPlan(source, buffer) {
  const now = sm.ctx.currentTime;
  const barSeconds = 240 / SCENES[state.scene].bpm;
  const sceneReference = source === 'A' || isSceneComparison();
  if (sceneReference) {
    const startAt = Math.max(now, music.transport.timeAtBeat(state.sceneStartBeat));
    const elapsedBeats = Math.max(0, music.transport.beatAtTime(startAt) - state.sceneStartBeat);
    const loopStart = 2 * barSeconds + (source === 'A' ? 0 : 0.08);
    const loopDuration = (state.loop ? 8 : 16) * barSeconds;
    const loopEnd = loopStart + loopDuration;
    if (loopEnd > buffer.duration + 0.01) throw new Error('场景试听文件不包含完整的对齐片段');
    const elapsedSeconds = elapsedBeats * 60 / SCENES[state.scene].bpm;
    return { startAt, offset: loopStart + elapsedSeconds % loopDuration, loopStart, loopEnd };
  }

  if (state.fixtureStartTime == null) state.fixtureStartTime = now;
  const elapsed = Math.max(0, now - state.fixtureStartTime);
  const loopStart = 0.08;
  if (loopStart >= buffer.duration) throw new Error('同谱试听文件过短');
  if (!state.loop) {
    if (loopStart + elapsed >= buffer.duration) return { ended: true };
    return { startAt: now, offset: loopStart + elapsed };
  }
  const loopDuration = state.comparison === 'ignis' ? 8 * 240 / 148
    : state.comparison === 'phrase' ? 4 * barSeconds : buffer.duration - loopStart;
  const loopEnd = Math.min(buffer.duration, loopStart + loopDuration);
  const length = loopEnd - loopStart;
  return { startAt: now, offset: loopStart + elapsed % length, loopStart, loopEnd };
}

async function refreshSource() {
  if (!state.running) return;
  const generation = ++state.loadGeneration;
  if (isLiveSource()) {
    retireReference();
    fade(sm.bgmGain.gain, sourceGain());
    reportError(null);
    refreshUi();
    return;
  }
  const source = visibleSource();
  const url = comparisonFile(source, state.scene, state.comparison);
  text('playStatus', '准备片段');
  try {
    const buffer = await decode(url);
    if (generation !== state.loadGeneration || !state.running) return;
    const plan = playbackPlan(source, buffer);
    if (plan.ended) {
      retireReference();
      fade(sm.bgmGain.gain, 0);
      reportError(null);
      text('playStatus', '片段结束');
      return;
    }
    const node = sm.ctx.createBufferSource();
    const gain = sm.ctx.createGain();
    node.buffer = buffer;
    gain.gain.value = 0;
    node.connect(gain);
    gain.connect(sm.bgmToneBus);
    if (plan.loopEnd != null) {
      node.loop = true;
      node.loopStart = plan.loopStart;
      node.loopEnd = plan.loopEnd;
    }
    const voice = { source: node, gain, startAt: plan.startAt };
    node.onended = () => {
      node.disconnect();
      gain.disconnect();
      referenceVoices.delete(voice);
      if (referenceVoice?.source === node) {
        referenceVoice = null;
        if (state.running) text('playStatus', '片段结束');
      }
    };
    retireReference(0.1, plan.startAt);
    referenceVoice = voice;
    referenceVoices.add(voice);
    node.start(plan.startAt, plan.offset);
    fade(gain.gain, sourceGain(), 0.1, plan.startAt);
    fade(sm.bgmGain.gain, 0, 0.1, plan.startAt);
    reportError(null);
    refreshUi();
  } catch (error) {
    if (generation === state.loadGeneration) {
      retireReference();
      fade(sm.bgmGain.gain, 0);
      reportError(error);
      text('playStatus', '试听不可用');
      throw error;
    }
  }
}

async function start() {
  ensureAudio();
  if (sm.ctx.state !== 'running') await sm.ctx.resume();
  if (!state.running) {
    state.running = true;
    if (!isLiveSource()) sm.bgmGain.gain.setValueAtTime(0, sm.ctx.currentTime);
    music.start();
    if (state.veil) music.pauseVeil(true);
  }
  await refreshSource();
  refreshUi();
  return music;
}

function cancelScenario() {
  scenarioGeneration += 1;
  for (const timer of pendingTimers) clearTimeout(timer);
  pendingTimers.clear();
  for (const scheduled of scheduledEvents) scheduled.cancel();
  scheduledEvents.clear();
  if (state.scenario.running && state.scenario.id === 'S2' && state.veil) {
    music?.pauseVeil(false);
    state.veil = false;
  }
  restoreScenarioArrangement();
  if (scenarioResolve) scenarioResolve({ ...state.scenario, running: false, completed: false });
  scenarioResolve = null;
  state.scenario.running = false;
}

function restoreScenarioArrangement() {
  if (scenarioArrangement == null) return;
  state.arrangement = scenarioArrangement;
  scenarioArrangement = null;
  music?.setArrangement(state.arrangement);
}

function stop() {
  if (music?.disposed) return;
  ++state.loadGeneration;
  cancelScenario();
  state.running = false;
  state.sceneStartBeat = 0;
  state.fixtureStartTime = null;
  if (music) {
    music.pauseVeil(false);
    state.veil = false;
    retireReference(0.08);
    music.stop();
  }
  refreshUi();
}

async function selectSource(source) {
  const value = String(source).toUpperCase();
  if (!['A', 'B', 'C', 'X'].includes(value)) throw new Error('未知试听来源');
  state.source = value;
  state.blindRevealed = false;
  state.blindSource = value === 'X' ? ['A', 'B', 'C'][Math.floor(Math.random() * 3)] : null;
  notify('sourceChanged', { source: value });
  refreshUi();
  await refreshSource();
}

async function selectScene(scene) {
  if (!SCENES[scene]) throw new Error('未知音乐场景');
  resetTracks();
  if (texture.flavor) music?.clearBossProfile();
  control('flavor').value = texture.flavor = '';
  state.scene = scene;
  applyScene(scene);
  refreshUi();
  await refreshSource();
}

function setIntensityLevel(level) {
  const value = Math.max(0, Math.min(5, Math.round(Number(level) || 0)));
  state.level = value;
  control('intensity').value = value;
  text('intensityValue', `${value} / 5`);
  music?.setIntensityLevel(value, { immediate: true });
  notify('levelChanged', { level: value });
}

function pauseVeil(on) {
  state.veil = !!on;
  music?.pauseVeil(state.veil);
  notify('veilChanged', { active: state.veil });
  refreshUi();
}

function emitMusicEvent(name, payload) {
  if (!music) return;
  if (name === 'collision') sm.playHit('normal', 5);
  else music.emitMusicEvent(name, payload);
}

function scheduleAtBeat(beat, id, callback, generation) {
  const scheduled = music.transport.schedule({
    id,
    callback: (when) => {
      scheduledEvents.delete(scheduled);
      if (generation !== scenarioGeneration) return;
      const waitForAudioTime = () => {
        if (generation !== scenarioGeneration) return;
        const remaining = (when - sm.ctx.currentTime) * 1000;
        if (sm.ctx.state === 'running' && remaining <= 2) {
          callback();
          return;
        }
        const delay = sm.ctx.state === 'running' ? Math.max(2, remaining) : 50;
        const timer = setTimeout(() => {
          pendingTimers.delete(timer);
          waitForAudioTime();
        }, delay);
        pendingTimers.add(timer);
      };
      waitForAudioTime();
    },
  }, { beat });
  if (!scheduled) throw new Error('无法在音乐拍序中安排剧本');
  scheduledEvents.add(scheduled);
}

function runScenario(id) {
  const key = String(id).toUpperCase();
  if (!['S1', 'S2', 'S3', 'S4'].includes(key)) return Promise.reject(new Error('未知情景剧本'));
  cancelScenario();
  resetTracks();
  if (texture.version !== 2) setTextureVersion('v2');
  const generation = scenarioGeneration;
  state.scenario = { id: key, running: true, completed: false };
  state.scenarioPromise = new Promise((resolve, reject) => {
    scenarioResolve = resolve;
    (async () => {
      state.comparison = 'scene';
      await selectSource('C');
      if (key === 'S1') await selectScene('combat');
      await start();
      if (generation !== scenarioGeneration) return;
      const transport = music.transport;
      const current = typeof transport.beatAtTime === 'function'
        ? transport.beatAtTime(sm.ctx.currentTime)
        : (transport.getPosition().absoluteSlot || 0) / 4;
      const baseBeat = Math.ceil((current + 1) / 4) * 4;
      let sequence = 0;
      const at = (offset, fn) => scheduleAtBeat(baseBeat + offset, `lab-${generation}-${sequence++}`, fn, generation);
      let end = 0;
      if (key === 'S1') {
        [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 0].forEach((level, index) => at(index * 8, () => setIntensityLevel(level)));
        end = 88;
      } else if (key === 'S2') {
        for (let cycle = 0; cycle < 6; cycle++) {
          at(cycle * 16 + 4, () => pauseVeil(true));
          at(cycle * 16 + 12, () => pauseVeil(false));
        }
        end = 96;
      } else if (key === 'S3') {
        at(0, () => setIntensityLevel(5));
        const roomBoundary = Math.ceil((baseBeat + 2) / 32) * 32;
        at(roomBoundary - baseBeat - 2, () => emitMusicEvent('roomClear'));
        at(roomBoundary - baseBeat + 5, () => {
          setIntensityLevel(5);
          emitMusicEvent('dropTrigger');
        });
        for (let i = 0; i < 8; i++) {
          at(roomBoundary - baseBeat + 7 + i / 4, () => {
            for (let hit = 0; hit < 4; hit++) {
              sm.playHit('normal', 5);
              sm.playEnemyHit('pyro', { x: 20, width: 390, isCrit: true });
            }
          });
        }
        end = roomBoundary - baseBeat + 12;
      } else {
        scenarioArrangement = state.arrangement;
        at(0, () => {
          music.clearBossProfile();
          state.scene = 'boss_calm';
          applyScene(state.scene);
          refreshUi();
        });
        at(8, () => {
          state.scene = 'boss_rage';
          applyScene(state.scene);
          refreshUi();
        });
        // The next 16-beat grid can add almost four bars before the four-bar
        // Riser starts. Leave the landing and its two-beat tail uninterrupted.
        at(44, () => {
          state.scene = 'boss_calm';
          applyScene(state.scene);
          refreshUi();
        });
        at(48, () => {
          state.arrangement = 'layered';
          music.setArrangement('layered');
          refreshUi();
        });
        ['boss.crucible', 'boss.venom', 'boss.abyssRite'].forEach((profile, index) => {
          at(52 + index * 8, () => music.setBossProfile(profile));
        });
        end = 76;
      }
      at(end, () => {
        restoreScenarioArrangement();
        state.scenario = { id: key, running: false, completed: true };
        scenarioResolve = null;
        refreshUi();
        resolve({ ...state.scenario });
      });
      refreshUi();
    })().catch((error) => {
      if (generation === scenarioGeneration) {
        scenarioResolve = null;
        cancelScenario();
        reportError(error);
        refreshUi();
      }
      reject(error);
    });
  });
  refreshUi();
  return state.scenarioPromise;
}

async function setLoudnessMatch(on) {
  state.match = !!on;
  if (state.match && !state.metrics) await loadMetrics();
  if (state.running) {
    if (isLiveSource()) fade(sm.bgmGain.gain, sourceGain());
    else if (referenceVoice) fade(referenceVoice.gain.gain, sourceGain(), 0.1,
      Math.max(sm.ctx.currentTime, referenceVoice.startAt));
  }
  refreshUi();
}

function setBlindMode(on) {
  if (on) return selectSource('X');
  if (state.source === 'X') {
    state.blindRevealed = true;
    refreshUi();
  }
  return Promise.resolve();
}

function getDiagnostics() {
  return music?.getMusicDiagnostics?.() ?? null;
}

async function dispose() {
  if (music?.disposed && sm?.ctx?.state === 'closed') return;
  stop();
  texture.unsubscribe?.();
  visualizer.dispose();
  await music?.dispose?.();
  if (sm?.ctx?.state !== 'closed') await sm?.ctx?.close();
}

action('start').addEventListener('click', () => start().catch(reportError));
action('stop').addEventListener('click', stop);
action('veil').addEventListener('click', () => pauseVeil(!state.veil));
action('reveal').addEventListener('click', () => setBlindMode(false));
document.querySelectorAll('[data-source]').forEach((button) => {
  button.addEventListener('click', () => selectSource(button.dataset.source).catch(reportError));
});
document.querySelectorAll('[data-scenario]').forEach((button) => {
  button.addEventListener('click', () => runScenario(button.dataset.scenario).catch(reportError));
});
document.querySelectorAll('[data-event]').forEach((button) => {
  button.addEventListener('click', () => emitMusicEvent(button.dataset.event));
});
control('scene').addEventListener('change', (event) => selectScene(event.target.value).catch(reportError));
control('comparison').addEventListener('change', (event) => {
  state.comparison = event.target.value;
  state.fixtureStartTime = null;
  refreshUi();
  refreshSource().catch(reportError);
});
control('arrangement').addEventListener('change', (event) => {
  state.arrangement = event.target.value;
  music?.setArrangement(state.arrangement);
  refreshUi();
  refreshSource().catch(reportError);
});
control('loop').addEventListener('change', (event) => {
  state.loop = event.target.checked;
  refreshSource().catch(reportError);
});
control('match').addEventListener('change', (event) => setLoudnessMatch(event.target.checked));
control('intensity').addEventListener('input', (event) => setIntensityLevel(event.target.value));
control('threat').addEventListener('input', (event) => {
  state.threat = Number(event.target.value);
  text('threatValue', `${Math.round(state.threat * 100)}%`);
  music?.setThreat(state.threat);
});
control('danger').addEventListener('input', (event) => {
  state.danger = Number(event.target.value);
  text('dangerValue', `${Math.round(state.danger * 100)}%`);
  music?.setPlayerDanger(state.danger);
});

window.bgmLab = {
  get sm() { return sm; },
  get synth() { return synth; },
  get music() { return music; },
  get scenario() { return { ...state.scenario }; },
  get scenarioPromise() { return state.scenarioPromise; },
  start, stop, selectSource, selectScene, setIntensityLevel, pauseVeil, emitMusicEvent, setTextureVersion,
  runScenario, setLoudnessMatch, setBlindMode, getDiagnostics, dispose,
};
refreshUi();
