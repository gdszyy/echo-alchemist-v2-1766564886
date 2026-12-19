import { SoundManager } from '../../../src/audio.js';
import { MusicEngine } from '../../../src/music_engine.js';
import { HybridMusicController } from '../../../src/audio/stem_bgm_player.js';
import { SCENES, ROLES, comparisonFile } from './dark_alchemy_music_layer_demo_data.js';
import { resolveBgmProfile } from '../../../src/audio/bgm_profiles.js';
import { LEITMOTIF_BARS, LEITMOTIF_ID, LEAD_TIMBRE_PRESETS, getSharedHarmony } from '../../../src/audio/bgm_leitmotif.js';
import { DEFAULT_LEAD_FX } from '../../../src/audio/bgm_depth.js';
import { createVisualizer } from './dark_alchemy_music_layer_visualizer.js';

const control = (name) => document.querySelector(`[data-control="${name}"]`);
const action = (name) => document.querySelector(`[data-action="${name}"]`);
const text = (id, value) => { document.getElementById(id).textContent = value; };
const SCENE_INTENSITY = Object.freeze({ sanctuary: 0.3, combat: 0.58, boss_calm: 0.85, boss_rage: 1 });
const params = new URLSearchParams(location.search);
const initialScore = params.get('bgmScore') === 'legacy' ? 'legacy' : 'leitmotif';
const score = {
  active: true, mode: initialScore,
  leadTimbre:'relay', leadFx:{...DEFAULT_LEAD_FX},
  transition: ['barCut','seamless'].includes(params.get('bgmTransition'))
    ? params.get('bgmTransition') : initialScore === 'legacy' ? 'barCut' : 'seamless',
  engine: params.get('voiceEngine') === 'synth' ? 'synth' : 'sample',
  run: null, frame: 0, unsubscribe: null, message: '',
};
const state = {
  scene: 'sanctuary', source: 'C', blindSource: null, blindRevealed: false,
  comparison: 'scene', arrangement: params.get('bgmArrangement') === 'auto' ? 'auto' : 'layered',
  running: false, loop: false,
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
let manifestReady, samplesReady, licenseFiles;
let auditionGeneration = 0, auditionTimer, audition;
const multisample = () => state.comparison.startsWith('sample_');
const melodies = {
  bass:[38,41,45,38], cello:[50,53,57,60], strings:[50,57,65,74,81],
  pluck:[50,57,62,65,69,74,81], bell:[62,74,78,79,86,93], brass:[46,50,57,60,63,69],
  choir:[50,57,62,69,71,72,77], perc:[36,58,67,72,36,58,58,72],
};
const drums = ['bassDrum','anvil','frameDrum','cymbal','timpani','gong','rim','crash'];
const panel = document.getElementById('samplePanel');
function bankLabel(status) {
  const {loaded,declaredCount,residentTarget} = status;
  if (!declaredCount) return '等待清单';
  return loaded+'/'+residentTarget+(residentTarget===declaredCount ? '' : ' · 全包 '+declaredCount);
}
function sampleStatus(status) {
  const unavailable = status.invalidRoles.length ? ' · 回落 '+status.invalidRoles.join(' / ') : '';
  text('sampleStatus',bankLabel(status)+' · '+status.bytes.toLocaleString()+' B · PCM '+
    (status.pcmBytes/2**20).toFixed(1)+' MiB'+unavailable);
}
async function preloadSamples(roles) {
  ensureAudio();
  if (sm.ctx.state==='suspended') await sm.ctx.resume();
  if (!samplesReady) samplesReady = manifestReady.then(async manifest => {
    if (music.disposed) return;
    const entry = await (await fetch('/'+manifest.instruments.entry)).json();
    const ledger = await (await fetch('/assets/audio/bgm_samples/packs/'+manifest.instruments.packHash+
      '/bgm_sample_license_manifest.json')).json();
    if (ledger.packHash!==entry.packHash) throw Error('许可台账版本不匹配');
    licenseFiles = new Map(ledger.files.map(f=>[f.assetId,f]));
    return music.loadSamples(manifest,{full:true});
  });
  await samplesReady;
  if (music.disposed) return {stale:true};
  if (roles) await synth.sampler.preloadRoles(roles);
  const status = synth.sampler.getDiagnostics();
  sampleStatus(status);
  return status;
}

function stopAudition() {
  auditionGeneration++;
  clearTimeout(auditionTimer);
  if (!audition) return;
  for (const v of audition.voices) v.release(sm.ctx.currentTime,0.035);
  notify('auditionEnd',{role:audition.role,generation:auditionGeneration});
  audition = null;
  panel.querySelectorAll('button[aria-pressed]').forEach(b=>b.setAttribute('aria-pressed','false'));
}

async function auditionRole(role, {engine='sample',velocity=85,phrase=false,dry=false,repeat=false}={}) {
  if (!Object.hasOwn(melodies,role) || music?.disposed) return;
  stop();
  leaveScoreRoom();
  const generation = auditionGeneration;
  state.comparison='sample_instrument';
  refreshUi();
  await preloadSamples();
  if (generation!==auditionGeneration || music.disposed) return;
  music.setVoiceEngine(engine);
  const now = sm.ctx.currentTime;
  fade(sm.bgmGain.gain,1,0.025);
  synth.bedGain.gain.cancelScheduledValues(now);
  synth.bedGain.gain.setValueAtTime(1,now);
  synth.mix.overlay.gain.cancelScheduledValues(now);
  synth.mix.overlay.gain.setValueAtTime(0,now);
  const profile = resolveBgmProfile('combat');
  synth.mix.setScene(profile,now);
  const notes = phrase ? melodies[role] : melodies[role].slice(0,1);
  const play = () => {
    if (generation!==auditionGeneration || music.disposed) return;
    const voices = [];
    const start = sm.ctx.currentTime+0.06;
    notes.forEach((midi,i)=>{
      const articulation = role==='perc' ? drums[i] : i%2 ? 'shortBow' : 'legato';
      const note = {id:'lab/'+role+'/'+i,role,midi,articulation,velocity,fixed:false};
      const voice = synth.voices.scheduleNote(note,{when:start+i*0.52,durationSec:phrase?0.41:1.15,
        profile,destination:dry ? synth.mix.input : undefined});
      if (!voice) return;
      voices.push(voice);
      notify('audition',{role,source:voice.voiceSource,articulation,midi,velocity,startedAt:voice.startedAt});
    });
    if (!voices.length) throw Error('未能启动声部 '+role);
    audition = {role,voices};
    const first = voices[0], file = licenseFiles.get(first.zoneId);
    const zone = synth.sampler.zones.find(z=>z.id===first.zoneId);
    const info = file?.measurements;
    text('sampleDetails',zone ? [
      'Sample · '+zone.id+' · MIDI '+notes[0]+' · 根音 '+(zone.rootMidi ?? '打击')+' · '+first.playbackRate.toFixed(5)+'×',
      '音偏 '+(info.pitch?.cents?.toFixed(2) ?? '—')+' ct · tuneCents '+zone.tuneCents.toFixed(2)+
      (zone.loop ? ' · 循环 '+zone.loopStart.toFixed(3)+'–'+zone.loopEnd.toFixed(3)+' s' : ' · 自然衰减'),
      zone.bytes+' B · '+info.rmsDb.toFixed(1)+' dBFS · '+info.truePeakDbtp.toFixed(1)+' dBTP',
      file.license.spdx+' · '+file.source.repo+' / '+file.source.path,
    ].join('\n') : (engine==='sample'?'采样不可用 · 回落 ':'')+'Synth · '+role+' · MIDI '+notes.join(' / '));
    panel.querySelector('[data-instrument="'+role+'"][data-backend="'+engine+'"]').setAttribute('aria-pressed','true');
    auditionTimer = setTimeout(repeat ? play : stopAudition,phrase ? notes.length*520+550 : 1950);
    return first;
  };
  return play();
}

for (const [role,label] of ROLES) {
  const row = document.createElement('div');
  row.className='sample-line';
  row.innerHTML='<strong>'+label+'<small>'+role+'</small></strong>';
  for (const engine of ['sample','synth']) {
    const button=document.createElement('button');
    button.dataset.instrument=role;
    button.dataset.backend=engine;
    button.textContent=engine==='sample'?'真乐器':'振荡器';
    button.setAttribute('aria-pressed','false');
    button.onclick=()=>{
      const length=document.getElementById('sampleLength').value;
      auditionRole(role,{engine,phrase:length!=='single',repeat:length==='repeat',
        velocity:Number(document.getElementById('sampleVelocity').value),
        dry:document.getElementById('sampleSpace').value==='dry'}).catch(reportError);
    };
    row.append(button);
  }
  document.getElementById('sampleRoles').append(row);
}
action('sample-stop').onclick=stopAudition;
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
  control('arrangement').disabled = !!texture.solo || multisample();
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

// Keep the clock tiles compact while the tempo is fractional. The lab API
// still exposes the full-precision engine values, never the formatted labels.
const scoreReadout = {
  get playing() { return music.playing; },
  get transport() { return music.transport; },
  get stems() { return music.stems; },
  getMusicDiagnostics() {
    const diagnostics = music.getMusicDiagnostics();
    const bridge = music.getTransitionState();
    return {
      ...diagnostics,
      position:{...diagnostics.position,bpm:Number(diagnostics.position.bpm.toFixed(1))},
      transition:bridge.state === 'idle' ? diagnostics.transition : bridge.phase,
    };
  },
};

const visualizer = createVisualizer(() => ({
  music: music && score.active ? scoreReadout : music,
  drawTexture,
  blind: (state.source === 'X' && !state.blindRevealed) || mixHidden(),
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
  if (multisample()) return visibleSource() !== 'A';
  return visibleSource() === 'C' && state.comparison === 'scene';
}

function isSceneComparison() {
  return state.comparison === 'scene' || state.comparison === 'scene_fixed';
}

function refreshUi() {
  updateTextureControls();
  const hidden = state.source === 'X' && !state.blindRevealed;
  refreshScoreControls(hidden);
  panel.hidden = !multisample() || hidden;
  for (const button of document.querySelectorAll('[data-mode]')) {
    const mode = score.active ? 'leitmotif' : !multisample() ? 'scene' : state.comparison==='sample_instrument'?'sample_instrument':'sample_scene';
    button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
  }
  for (const [key,title,sub] of multisample()
    ? [['B','真乐器','Sample · 实时'],['C','振荡器','Synth · 实时']]
    : [['B','迭代前','固定合成渲染'],['C','新版音乐','生产引擎']]) {
    const card = document.querySelector('[data-source="'+key+'"]');
    const live = key === 'C' && score.active;
    card.querySelector('strong').textContent=live ? (score.mode === 'leitmotif' ? '全局主旋律' : '独立编曲') : title;
    card.querySelector('small').textContent=live ? (score.engine === 'sample' ? '真乐器多采样' : '振荡器') : sub;
  }
  document.querySelectorAll('[data-source]').forEach((button) => {
    const active = button.dataset.source === state.source;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  control('scene').value = state.scene;
  control('comparison').value = state.comparison;
  control('arrangement').value = state.arrangement;
  control('arrangement').disabled = multisample();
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
  if (multisample() && source!=='A') detail=source==='B'?'B · 真乐器多采样 · Sample':'C · 纯振荡器 · Synth';
  if (multisample() && source==='B' && synth) {
    const status=synth.sampler.getDiagnostics();
    if (status.invalidRoles.length) detail+=' · 部分回落 '+status.invalidRoles.join(' / ');
    else if (!status.readyForPerformance) detail+=' · 等待采样就绪';
  }
  if (hidden) detail = 'X · 盲听中，来源及响度信息已隐藏';
  if (score.active && !hidden) detail = 'C · ' + (score.mode === 'leitmotif' ? '全局主旋律' : '原版独立编曲')
    + (score.transition === 'seamless' ? ' · 丝滑转场' : ' · 小节硬切')
    + (state.arrangement === 'auto' ? ' · Hybrid 母带锁速' : ' · Layered');
  text('sourceDetail', detail);
  text('comparisonNote', multisample() ? 'B 与 C 共用乐谱和拍序，下一拍换音色。A 是不同编曲的 Suno 母带。' : isSceneComparison()
    ? '场景比较非逐音比较，默认循环 16 小节。母带按名义速度对齐，首拍与循环尚未校准。'
    : 'B/C 使用同一事件的固定渲染，A 仅为场景参考，并非同谱。循环时按片段长度播放。');
  text('scenarioStatus', state.scenario.running ? `${state.scenario.id} 进行中`
    : state.scenario.completed ? `${state.scenario.id} 已完成` : '选择剧本开始');
  updateMatchReadout();
}

// Reference LUFS-I over bars 3–18, at each scene's default intensity.
// A is the unprocessed reference; B/C are the paired v18x DSP renders.
const referenceLevels = {
  sanctuary: [-11.886,-14.842,-14.529],
  combat: [-11.314,-13.178,-13.640],
  boss_calm: [-10.825,-13.045,-13.071],
  boss_rage: [-10.897,-12.188,-12.352],
};
function matchGains() {
  if (multisample()) {
    if (!state.match || state.comparison==='sample_instrument') return null;
    const [a,b,c]=referenceLevels[state.scene];
    const target=Math.min(a,b,c);
    const trim=value=>10**((target-value)/20);
    return {A:trim(a),B:trim(b),C:trim(c),target};
  }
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
  return (gains?.[visibleSource()] ?? 1) * 10**(monitorTrim()/20);
}

function updateMatchReadout() {
  const blind = state.source === 'X' && !state.blindRevealed;
  if (blind) return text('matchReadout', '已隐藏');
  if (!state.match) return text('matchReadout', '关闭');
  if (!isSceneComparison() && !multisample()) return text('matchReadout', '同谱未匹配');
  if (multisample() && matchGains()) return text('matchReadout', '标准谱参考 '+matchGains().target.toFixed(1)+' LUFS');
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
  if (score.active && state.arrangement === 'layered') {
    music.requestMusicalScene({scene,level:state.level,bossId:texture.flavor || undefined});
    music.setIntensityLevel(state.level,{immediate:true});
    return;
  }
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
  music = new HybridMusicController(sm, synth, {mixProfile:comparison.choice});
  music.setLeadTimbre(score.leadTimbre);
  music.setLeadFx(score.leadFx);
  score.unsubscribe = music.subscribeTransition(event => {
    if (event.type === 'bgm:transitionBlocked') score.message = '无法接力 · ' + event.reason;
    notify(event.type.slice(4),event);
  });
  music.setTextureVersion(texture.version);
  score.unsubscribeBank = synth.sampler.subscribe(status=>{
    if (music.disposed) return;
    sampleStatus(status);
    notify('sampleLoad',{generation:status.generation, requested:status.requested,
      decoded:status.loaded, failed:status.failed, bytes:status.bytes, byRole:status.byRole});
    notify('sampleReady',{generation:status.generation,readyRoles:status.readyRoles,
      loadedZones:status.loaded,residentTarget:status.residentTarget,declaredCount:status.declaredCount,
      coverage:status.declaredCount ? status.verifiedCount/status.declaredCount : 0});
  });
  texture.unsubscribe = music.subscribeTexture(event => {
    if (macroEvents.has(event.type)) {
      if (event.type==='bgm:drumHit') {
        if (drumHits.length===128) drumHits.shift();
        drumHits.push(event);
      }
      notify(event.type.slice(4),event);
    }
    if (['bgm:samplePlayed','bgm:sampleFallback','bgm:note','bgm:phrase','bgm:motif',
      'bgm:harmony','bgm:budget','bgm:variation','bgm:texture','bgm:scoreMode'].includes(event.type)) {
      notify(event.type.slice(4),event);
    }
    if (event.type === 'bgm:note' && event.played) lastTrigger = event.textureId;
  });
  routeTextures();
  sm.music = music;
  music.setAudioMode('hybrid', { persist: false });
  music.setArrangement(state.arrangement);
  applyScoreSettings();
  music.setThreat(state.threat);
  music.setPlayerDanger(state.danger);
  applyScene(state.scene, false);
  if (texture.flavor) music.setBossProfile(texture.flavor, {section:state.scene === 'boss_rage' ? 'rage' : 'calm'});
  Promise.resolve(music.ready).then(() => {
    if (music.disposed) return;
    visualizer.attach(sm);
    for (const port of [synth.mix.depth.stage?.port,synth.mix.limiter?.port]) {
      if (!port) continue;
      port.onmessage=({data})=>Object.assign(comparison.meters,data);
      comparison.ports.push(port);
    }
  }).catch(reportError);
  // The document lives below the root, so resolve manifest paths against the server root.
  manifestReady = fetch('/assets/audio/manifest.json')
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
      return music.loadManifest({ ...manifest, loaded: true }).then(()=>manifest);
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
  if (multisample()) {
    const status = await preloadSamples();
    if (generation!==state.loadGeneration || !state.running) return;
    if (state.source==='X' && !status.readyForPerformance) { stop(); throw Error('盲听需先完整加载采样库'); }
    const engine = visibleSource()==='B'?'sample':'synth';
    const transport = music.transport;
    transport.cancel('lab-backend');
    if (music.getVoiceEngine()!==engine) {
      const boundary = transport.quantize('beat');
      transport.schedule({id:'lab-backend',kind:'commit',callback:(when,beat)=>{
        synth.voices.releaseAll(when);
        music.setVoiceEngine(engine);
        notify('voiceEngine',{requested:engine,effective:engine,effectiveBeat:beat,generation});
      }},boundary);
    }
  }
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
  if (music?.disposed) return;
  const generation = state.loadGeneration;
  stopAudition();
  ensureAudio();
  if (sm.ctx.state !== 'running') await sm.ctx.resume();
  if (generation !== state.loadGeneration || music.disposed) return;
  if (!state.running) {
    if (multisample() || (score.active && score.engine === 'sample')) {
      text('playStatus', '载入采样');
      const status=await preloadSamples();
      if (generation!==state.loadGeneration || music.disposed) return;
      if (state.source==='X' && !status.readyForPerformance) throw Error('采样未齐，无法盲听');
    }
    if (multisample()) {
      music.setArrangement('layered');
      music.setVoiceEngine(visibleSource()==='B'?'sample':'synth');
    }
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
  resetDrumControls();
  cancelLeitmotif();
  stopAudition();
  music?.transport.cancel('lab-backend');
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
  resetDrumControls();
  stopAudition();
  if (score.active && source !== 'C') leaveScoreRoom();
  if (multisample()) state.comparison=source==='X'?'sample_blind':'sample_scene';
  const value = String(source).toUpperCase();
  if (!['A', 'B', 'C', 'X'].includes(value)) throw new Error('未知试听来源');
  state.source = value;
  state.blindRevealed = false;
  const candidates = multisample() ? ['B','C'] : ['A','B','C'];
  state.blindSource = value === 'X' ? candidates[Math.floor(Math.random()*candidates.length)] : null;
  notify('sourceChanged', { source: value });
  refreshUi();
  await refreshSource();
}

async function selectSampleSource(source) {
  stopAudition();
  leaveScoreRoom();
  state.comparison=source==='X'?'sample_blind':'sample_scene';
  state.arrangement='layered';
  music?.setArrangement('layered');
  await selectSource(source);
}

async function selectScene(scene) {
  if (!SCENES[scene]) throw new Error('未知音乐场景');
  if (score.active && state.running && state.arrangement === 'layered' &&
      (score.mode === 'leitmotif' || score.transition === 'seamless')) {
    return requestScene(scene).finished;
  }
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
  let timer;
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
        timer = setTimeout(() => {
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
  return () => {
    scheduled.cancel();
    scheduledEvents.delete(scheduled);
    clearTimeout(timer);
    pendingTimers.delete(timer);
  };
}

function runScenario(id) {
  const key = String(id).toUpperCase();
  if (!['S1', 'S2', 'S3', 'S4'].includes(key)) return Promise.reject(new Error('未知情景剧本'));
  cancelScenario();
  leaveScoreRoom();
  resetTracks();
  if (texture.version !== 2) setTextureVersion('v2');
  const generation = scenarioGeneration;
  state.scenario = { id: key, running: true, completed: false };
  state.scenarioPromise = new Promise((resolve, reject) => {
    scenarioResolve = resolve;
    (async () => {
      if (multisample()) await selectSampleSource('B');
      else {
        state.comparison = 'scene';
        await selectSource('C');
      }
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
  if (state.match && !state.metrics && !multisample()) await loadMetrics();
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
  return publicDiagnostics(music?.getMusicDiagnostics());
}

async function dispose() {
  if (music?.disposed && sm?.ctx?.state === 'closed') return;
  stop();
  texture.unsubscribe?.();
  score.unsubscribeBank?.();
  drumHits.length = 0;
  score.unsubscribe?.();
  document.removeEventListener('visibilitychange', syncScoreFrame);
  mixListeners.abort();
  for (const port of comparison.ports) port.onmessage=null;
  comparison.ports.length=0;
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
function changeMode(mode) {
  if (mode === 'leitmotif') return playPreset('sample').catch(reportError);
  leaveScoreRoom();
  stopAudition();
  state.comparison = mode;
  state.fixtureStartTime = null;
  if (mode==='sample_instrument') {
    stop();
    refreshUi();
    panel.scrollIntoView({block:'nearest'});
    return;
  }
  if (multisample()) {
    selectSampleSource(mode==='sample_blind'?'X':'B').catch(reportError);
    return;
  }
  music?.transport.cancel('lab-backend');
  music?.setVoiceEngine('synth');
  refreshUi();
  refreshSource().catch(reportError);
}
control('comparison').onchange=event=>changeMode(event.target.value);
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>changeMode(b.dataset.mode));
control('arrangement').addEventListener('change', (event) => {
  cancelLeitmotif();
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

// The lab selects an arrangement explicitly. Game defaults and the original
// A/B/C reference room and S1–S4 remain independent of the score demos.
const stages = [
  ['sanctuary', '圣所', '大提琴', 1],
  ['combat', '战斗', '弦乐 + 羽管键琴', 3],
  ['boss_calm', '首领', '铜管 + 圣咏 + 管钟', 4],
  ['boss_rage', '狂暴', '高八度弦乐 + 全编制', 5],
];
const stageOf = scene => stages.find(([key]) => key === scene);
const scorePanel = document.getElementById('scorePanel');
const mixListeners = new AbortController();
const comparison = {
  choice:params.get('bgmMix')==='classic' ? 'classic' : 'modern',
  match:false, blind:false, revealed:false, first:'modern', next:0, ports:[], meters:{},
};
const profiles=['modern','classic'];
const labels={modern:'现代混音 (Modern)',classic:'上一版 (Classic)'};
// Measured Classic minus Modern LUFS, aligned takes. Attenuate the louder
// version at the lab monitor only. Never feed this trim into the score mix.
const matchDeltaV1={sanctuary:.331,combat:.295,boss_calm:-.385,boss_rage:.588};
const combatDeltaV1={harpsichord_bell:1.259,glass_bell:.375,organ_choir:.394,warm_cello:.365,dark_brass:.438};
// v2 bars 3–10, including the action bus transient compensation.
const matchDeltaV2={sanctuary:.678,combat:1.70,boss_calm:.90,boss_rage:1.30};
const mixScene=()=>music?.director.profile.scene ?? state.scene;
const mixHidden=()=>comparison.blind && !comparison.revealed;
const mixSlot=()=>comparison.choice===comparison.first ? 'X' : 'Y';
function mixFallback() {
  if (visibleSource()==='A') return '母带直通';
  if (multisample() ? visibleSource()==='C' : score.engine==='synth') return 'Classic 原始引擎';
  if (!score.active || !isLiveSource() || score.mode!=='leitmotif' || state.arrangement!=='layered')
    return '请选择主旋律真乐器采样';
  return '';
}
function monitorTrim() {
  if (!comparison.match || mixFallback()) return 0;
  const scene=mixScene();
  const delta=synth?.sampler?.packVersion===2 ? matchDeltaV2[scene] :
    (scene==='combat' && combatDeltaV1[score.leadTimbre]) || matchDeltaV1[scene];
  return Math.min(0,comparison.choice==='modern' ? delta : -delta);
}
function getMixBlindState() {
  return {enabled:comparison.blind,revealed:comparison.revealed,
    slot:comparison.blind ? mixSlot() : null,profile:mixHidden() ? null : comparison.choice};
}
function publicDiagnostics(data) {
  if (!data || !mixHidden()) return data ?? null;
  const result={...data};
  for (const key of ['mixProfile','requestedMixProfile','effectiveMixProfile','irVersion','processingMode',
    'leadPocketDb','compensationDb']) delete result[key];
  return result;
}
function getMixProfile() {
  if (mixFallback()) return visibleSource()==='A' ? 'master' : 'classic';
  return mixHidden() ? mixSlot() : comparison.choice;
}
function getMixDiagnostics() {
  const d=music?.getMixDiagnostics();
  return publicDiagnostics({...d,profile:getMixProfile(),matched:comparison.match,blind:getMixBlindState(),
    compensationDb:monitorTrim(),...comparison.meters,peakDb:visualizer.peakDb});
}
function syncComparison() {
  const reason=mixFallback();
  const x=comparison.blind ? comparison.first : 'modern';
  const current=getMixProfile();
  document.getElementById('mixControls').disabled=!!reason;
  [x,x==='modern'?'classic':'modern'].forEach((key,i)=>{
    const button=action(i?'mix-b':'mix-a');
    button.textContent=comparison.blind ? (i?'Y':'X') : labels[key];
    button.setAttribute('aria-pressed',String(!reason && comparison.choice===key));
  });
  control('mix-match').checked=comparison.match;
  control('mix-blind').checked=comparison.blind;
  action('mix-reveal').hidden=!mixHidden();
  const status=comparison.blind ? '盲听 '+mixSlot()+(comparison.revealed?' · '+labels[current]:'') : labels[current];
  display('mixStatus',reason || status);
  if (reason || mixHidden() || !state.running) display('mixMeter','');
  if (reason!==comparison.reason && reason)
    notify('mixFallback',{requested:mixHidden()?mixSlot():comparison.choice,effective:current,reason});
  comparison.reason=reason;
}
function calibrateMonitor() {
  const scene=mixScene();
  comparison.scene=scene;
  if (state.running && isLiveSource() && sm) fade(sm.bgmGain.gain,sourceGain(),.18);
  notify('mixCalibration',{scene,preset:score.leadTimbre,profile:getMixProfile(),
    compensationDb:mixHidden()?null:monitorTrim(),matched:comparison.match});
}
function setMixProfile(value) {
  if (mixFallback() || music?.disposed) return false;
  const other=comparison.first==='modern'?'classic':'modern';
  const key=comparison.blind && value==='X' ? comparison.first : comparison.blind && value==='Y' ? other : value;
  if (!profiles.includes(key) || (mixHidden() && profiles.includes(value))) return false;
  notify('mixProfileRequested',{requested:value,effective:getMixProfile(),when:sm?.ctx.currentTime ?? 0,
    mixGeneration:synth?.mix.mixGeneration ?? 0});
  if (music && !music.setMixProfile(key)) return false;
  comparison.choice=key;
  syncComparison();
  calibrateMonitor();
  notify('mixProfileChanged',{profile:getMixProfile(),scene:mixScene(),level:state.level,
    beat:music?.transport.getPosition().beat ?? 0,durationSec:synth?.mix.mixDuration ?? 0,
    mixGeneration:synth?.mix.mixGeneration ?? 0});
  return true;
}
function toggleMixProfile() {
  if (comparison.blind) return setMixProfile(mixSlot()==='X'?'Y':'X');
  return setMixProfile(comparison.choice==='modern'?'classic':'modern');
}
function setMixLoudnessMatch(on) {
  if (mixFallback() || music?.disposed) return false;
  comparison.match=!!on;
  syncComparison();
  calibrateMonitor();
  return true;
}
function setMixBlindMode(on) {
  if (mixFallback() || music?.disposed) return false;
  comparison.blind=!!on;
  comparison.revealed=false;
  if (on) {
    comparison.first=profiles[crypto.getRandomValues(new Uint8Array(1))[0]&1];
    setMixProfile('X');
  } else syncComparison();
  return getMixBlindState();
}
function revealMixBlind() {
  if (comparison.blind) comparison.revealed=true;
  syncComparison();
  return getMixBlindState();
}
function updateMixMeters() {
  if (performance.now()<comparison.next || mixFallback()) return;
  if (comparison.scene!==mixScene()) calibrateMonitor();
  if (mixHidden()) return;
  for (const port of comparison.ports) port.postMessage('meter');
  const d=getMixDiagnostics();
  const reading=x=>Number.isFinite(x)?x.toFixed(1):'—';
  display('mixMeter',[(d.stageReady?'Stage Ready':'原生回退'), 'GR '+reading(d.compressorReductionDb)+' dB',
    '主奏让位 '+reading(d.leadPocketDb)+' dB', '采样峰值 '+reading(d.peakDb)+' dBFS'].join(' · '));
  comparison.next=performance.now()+125;
  notify('mixDiagnostics',{grDb:d.compressorReductionDb,limiterDb:d.limiterDb ?? null,
    leadPocketDb:d.leadPocketDb ?? null,peakDb:d.peakDb,nodes:d.ownedNodes,
    osc:d.activeOscillators,buffers:d.activeBufferSources});
}
function onMix(element,event,fn) {
  element.addEventListener(event,fn,{signal:mixListeners.signal});
}
onMix(action('mix-a'),'click',()=>setMixProfile(comparison.blind?'X':'modern'));
onMix(action('mix-b'),'click',()=>setMixProfile(comparison.blind?'Y':'classic'));
onMix(action('mix-reveal'),'click',revealMixBlind);
onMix(control('mix-match'),'change',e=>setMixLoudnessMatch(e.target.checked));
onMix(control('mix-blind'),'change',e=>setMixBlindMode(e.target.checked));
onMix(document,'keydown',e=>{
  if (e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
      e.key.toLowerCase()!=='m' || e.target.isContentEditable ||
      e.target.closest?.('input,textarea,select') || mixFallback()) return;
  e.preventDefault();
  toggleMixProfile();
});
const routes = {
  L1: [0, [[16,1]]], L2: [1, [[16,2]]], L3: [2, [[13,3]]], L4: [3, [[16,0]]],
  L5: [0, [[16,1],[48,2],[93,3],[128,0]]],
  rapid: [0, [[1,1],[1.25,2],[1.5,3],[1.75,0],[2,1]]],
};

function getLeitmotifDiagnostics() {
  return {
    scoreMode:score.mode, transitionMode:score.transition,
    leadTimbre:getLeadTimbre(), leadFx:getLeadFx(),
    voiceEngine:score.engine, arrangement:state.arrangement,
    ...publicDiagnostics(music?.getTransitionDiagnostics()), scoreRoom:score.active,
    rehearsal:score.run?.id ?? null, running:state.running, message:score.message,
    scene:music?.director.profile.scene ?? state.scene,
    pendingSteps:(score.run?.steps.size ?? 0) + Number(!!score.run?.cancelEnd),
  };
}

function applyScoreSettings() {
  music.transport.cancel('lab-backend');
  music.setVoiceEngine(score.engine);
  music.setScoreMode(score.mode,{transitionMode:score.transition});
}

function leaveScoreRoom() {
  if (!score.active) return;
  resetDrumControls();
  cancelLeitmotif();
  score.active = false;
  score.message = '';
  score.mode = 'legacy';
  score.transition = 'barCut';
  score.engine = 'synth';
  state.arrangement = 'auto';
  if (music && !music.disposed) {
    applyScoreSettings();
    music.setArrangement(state.arrangement);
  }
}

function setScoreMode(mode, {transitionMode = mode === 'legacy' ? 'barCut' : 'seamless',
  voiceEngine = score.active ? score.engine : 'sample'} = {}) {
  if (!['legacy','leitmotif'].includes(mode) || !['seamless','barCut'].includes(transitionMode) ||
      !['sample','synth'].includes(voiceEngine) || music?.disposed) return false;
  const resume = state.running;
  if (resume || score.run || audition || state.scenario.running) stop();
  else ++state.loadGeneration;
  resetTracks();
  Object.assign(score,{active:true,mode,transition:transitionMode,engine:voiceEngine,message:''});
  Object.assign(state,{source:'C',comparison:'scene',arrangement:'layered'});
  if (texture.version !== 2) setTextureVersion('v2');
  if (music) {
    music.setArrangement('layered');
    applyScoreSettings();
    applyScene(state.scene,false);
  }
  refreshUi();
  if (resume) start().catch(reportError);
  return true;
}

async function playPreset(preset) {
  if (music?.disposed) return;
  stop();
  if (preset === 'master') {
    changeMode('scene');
    await selectSource('A');
  } else {
    setScoreMode(preset === 'legacy' ? 'legacy' : 'leitmotif',
      {voiceEngine:preset === 'synth' ? 'synth' : 'sample'});
  }
  return start();
}

function requestScene(value, options) {
  if (score.run) cancelLeitmotif();
  score.message = '';
  return submitScene(value,options);
}

function submitScene(value,options) {
  const target = typeof value === 'string' ? {scene:value} : {...value};
  const stage = stageOf(target.scene);
  if (!stage) throw new RangeError('未知音乐场景');
  ensureAudio();
  target.level ??= stage[3];
  const handle = music.requestMusicalScene(target,options);
  score.handle = handle;
  handle.finished.then(result => {
    if (music.disposed || score.handle !== handle) return;
    score.handle = null;
    if (result.status !== 'completed' && result.status !== 'scheduled') return;
    state.scene = target.scene;
    state.level = target.level;
    control('flavor').value = texture.flavor = target.bossId || '';
    control('intensity').value = state.level;
    text('intensityValue',state.level+' / 5');
    notify('profileChanged',{scene:state.scene});
    refreshUi();
  });
  return handle;
}

function cancelLeitmotif() {
  const run = score.run;
  score.run = null;
  if (score.active) music?.cancelMusicalTransition('cancelled');
  score.handle = null;
  if (!run) return;
  if (run.previousAhead != null) music.transport.scheduleAheadSec = run.previousAhead;
  if (!state.running) ++state.loadGeneration;
  run.cancelEnd?.();
  for (const step of run.steps) step.cancel();
  const scheduler = music.director.transitions;
  if (run.riser && scheduler.getLandingAt(run.riser.beat) === run.riser) scheduler.pending.delete(run.riser.beat);
  score.message = '演练已取消';
  run.resolve({id:run.id,status:'cancelled'});
  refreshUi();
}

function runLeitmotif(id) {
  if (!Object.hasOwn(routes,id) || music?.disposed) return Promise.reject(new Error('无法启动演练'));
  const [index,route] = routes[id];
  stop();
  state.scene = stages[index][0];
  state.level = stages[index][3];
  texture.flavor = index >= 2 ? 'boss.crucible' : '';
  control('flavor').value = texture.flavor;
  control('intensity').value = state.level;
  text('intensityValue',state.level+' / 5');
  setScoreMode('leitmotif',{voiceEngine:'sample'});
  const run = {id,steps:new Set(),...Promise.withResolvers()};
  score.run = run;
  score.promise = run.promise;
  const fail = error => {
    if (score.run !== run) return;
    run.reject(error);
    cancelLeitmotif();
  };
  // Schedule commands on the existing Transport, never from the paint loop.
  // Its lookahead also lets the Riser reserve its full 16 beats before landing.
  function at(beat, fn) {
    const step = music.transport.schedule({id:'lab-score-'+id+'-'+beat,kind:'commit',callback:()=>{
      run.steps.delete(step);
      if (score.run !== run) return;
      try { fn(); } catch (error) { fail(error); }
    }},{beat});
    if (!step) throw new Error('错过演练拍点 '+beat);
    run.steps.add(step);
  }
  start().then(() => {
    if (score.run !== run) return;
    run.transport = music.transport.generation;
    // Rehearsals have a fixed itinerary. Buffer two extra pump periods so a
    // busy paint cannot eat the last sixteenth of a fast melodic statement.
    // Interactive playback keeps its original input latency.
    run.previousAhead = music.transport.scheduleAheadSec;
    music.transport.scheduleAheadSec += 2 * music.transport.schedulerIntervalMs / 1000;
    for (const [beat,to] of route) at(beat,() => {
      const [scene,,,level] = stages[to];
      const target = {scene,level,bossId:to >= 2 ? 'boss.crucible' : undefined};
      if (to === 3 && id !== 'rapid') {
        run.riser = music.director.transitions.request('fx.4barRiser',{landDrop:true});
        if (!run.riser) throw new Error('渐强过渡未排入');
        target.landingBeat = run.riser.beat;
      }
      const handle = submitScene(target);
      handle.finished.then(({status})=>{
        if (score.run !== run || (id === 'rapid' && status === 'superseded')) return;
        if (status !== 'completed') return fail(new Error('转场未完成 · '+status));
        if (beat !== route.at(-1)[0]) return;
        const endBeat = id === 'L5' ? 160 : Math.ceil(handle.landingBeat + 16);
        // Check the audio clock at the end of the lookahead, not wall time.
        run.cancelEnd = scheduleAtBeat(endBeat,'lab-finish-'+id,()=>{
          if (score.run !== run) return;
          music.transport.scheduleAheadSec = run.previousAhead;
          score.run = null;
          score.message = id+' 演练完成 · '+stageOf(state.scene)[1];
          run.resolve({id,status:'completed',endBeat,transport:run.transport});
          refreshUi();
        },scenarioGeneration);
      }).catch(fail);
    });
  }).catch(fail);
  refreshUi();
  return run.promise;
}

for (const button of document.querySelectorAll('[data-preset]')) {
  button.onclick = () => playPreset(button.dataset.preset).catch(reportError);
}
for (const button of document.querySelectorAll('[data-rehearsal]')) {
  button.onclick = () => runLeitmotif(button.dataset.rehearsal).catch(reportError);
}
control('score').onchange = control('transition').onchange = () =>
  setScoreMode(control('score').value,{transitionMode:control('transition').value,voiceEngine:score.engine});
action('score-stop').onclick = stop;
action('score-play').onclick = () => state.running ? stop() : start().catch(reportError);
action('score-veil').onclick = () => pauseVeil(!state.veil);

// The time axis is in beats. Only the display samples the transport; the
// canvas clock never starts, cancels or advances a note.
const tempoCanvas = document.getElementById('tempoCurve');
const pen = tempoCanvas.getContext('2d');
const tempoTrace = new Float32Array(129);
const colors = {phrygian:'弗里吉亚',dorian:'多利亚',minor:'自然小调',harmonic:'和声小调'};
const pitchNames = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const pitch = midi => pitchNames[midi%12] + (Math.floor(midi/12)-1);
function cell(parent,label) {
  const node = document.createElement('span');
  node.textContent = label;
  document.getElementById(parent).append(node);
  return node;
}
const barCells = LEITMOTIF_BARS.map((bar,i) => cell('scoreBars',i+1));
const roleCells = ROLES.map(([,name]) => cell('scoreRoles',name));
const relayCells = stages.map(([,name,lead]) => cell('scoreRelay',name+' · '+lead));
const leadSelect = control('lead-timbre');
for (const [id,preset] of Object.entries(LEAD_TIMBRE_PRESETS)) {
  leadSelect.add(new Option(preset.label,id));
}
const getLeadTimbre = () => music?.getLeadTimbre() ?? score.leadTimbre;
const getLeadFx = () => music?.getLeadFx() ?? {...score.leadFx};
function syncLeadControls() {
  const preset = getLeadTimbre();
  const {reverb,delay} = getLeadFx();
  document.getElementById('leadControls').disabled = !score.active || score.mode!=='leitmotif';
  leadSelect.value = preset;
  control('lead-reverb').value = Math.round(reverb*100);
  control('lead-delay').value = Math.round(delay*100);
  display('leadReverbValue',control('lead-reverb').value+'%');
  display('leadDelayValue',control('lead-delay').value+'%');
  action('lead-dry').setAttribute('aria-pressed',String(!reverb && !delay));
  action('lead-cathedral').setAttribute('aria-pressed',String(
    reverb===DEFAULT_LEAD_FX.reverb && delay===DEFAULT_LEAD_FX.delay));
  relayCells.forEach((node,i)=>{
    const [,name,lead]=stages[i];
    const label=name+' · '+(preset==='relay' ? lead : LEAD_TIMBRE_PRESETS[preset].label);
    if (node.textContent!==label) node.textContent=label;
  });
}
function setLeadTimbre(preset) {
  if (typeof preset!=='string' || !Object.hasOwn(LEAD_TIMBRE_PRESETS,preset) ||
      (music && !music.setLeadTimbre(preset))) return false;
  score.leadTimbre = preset;
  if (comparison.match) calibrateMonitor();
  syncLeadControls();
  return true;
}
function setLeadFx(values) {
  // Controls also work before the first play gesture, without opening AudioContext.
  if (music) score.leadFx = music.setLeadFx(values);
  else for (const key of ['reverb','delay']) {
    if (Number.isFinite(values?.[key])) score.leadFx[key] = Math.max(0,Math.min(1.5,values[key]));
  }
  syncLeadControls();
  return getLeadFx();
}
leadSelect.onchange = () => setLeadTimbre(leadSelect.value);
for (const key of ['reverb','delay']) {
  const slider = control('lead-'+key);
  slider.oninput = () => setLeadFx({[key]:slider.valueAsNumber/100});
}
action('lead-dry').onclick = () => setLeadFx({reverb:0,delay:0});
action('lead-cathedral').onclick = () => setLeadFx(DEFAULT_LEAD_FX);
function display(id,value) {
  const node = document.getElementById(id);
  if (node.textContent !== value) node.textContent = value;
}

function drawTempo(beat) {
  const {width:w,height:h} = tempoCanvas;
  pen.clearRect(0,0,w,h);
  const y = bpm => h * (156-bpm)/72;
  pen.lineWidth = 1;
  pen.strokeStyle = '#303933';
  pen.beginPath();
  for (let i=0;i<=16;i++) {
    pen.moveTo(w*i/16,0);
    pen.lineTo(w*i/16,h);
  }
  for (const bpm of [96,118,132,144]) {
    pen.moveTo(0,y(bpm));
    pen.lineTo(w,y(bpm));
  }
  pen.stroke();
  if (!state.running || !isLiveSource()) return;
  for (let i=0;i<tempoTrace.length;i++) {
    tempoTrace[i] = music.transport.tempoAtBeat(Math.max(0,beat-8+i/8));
  }
  for (const start of [0,64]) {
    pen.strokeStyle = start ? '#a6bda5' : '#dfb96e';
    pen.lineWidth = 4;
    pen.setLineDash(start ? [10,7] : []);
    pen.beginPath();
    for (let i=start;i<=start+64;i++) pen.lineTo(w*i/128,y(tempoTrace[i]));
    pen.stroke();
  }
  pen.setLineDash([]);
  pen.fillStyle = '#ffe6aa';
  pen.fillRect(w/2-1,0,2,h);
  pen.beginPath();
  pen.arc(w/2,y(tempoTrace[64]),8,0,Math.PI*2);
  pen.fill();
}

const macroControls = document.getElementById('macroControls');
const macroEvents = new Set(['formChanged','formSeekRequested','formSeekLanded','drumMonitorChanged',
  'drumFill','drumHit','hatChoke','formBudget'].map(name=>'bgm:'+name));
const drumHits = [];
let macroRequest = 0;
const getMacroFormState = () => music?.getMacroFormState() ?? null;
const getDrumMonitorMode = () => music?.getDrumMonitorMode() ?? 'normal';
const setDrumMonitorMode = mode => !!music && music.setDrumMonitorMode(mode);
const cancelDrumPreview = () => {
  macroRequest++;
  return music?.cancelDrumPreview() ?? false;
};
function resetDrumControls() {
  cancelDrumPreview();
  if (getDrumMonitorMode()!=='normal') setDrumMonitorMode('normal');
  drumHits.length=0;
}
function seekMacroBar(bar,options) {
  cancelDrumPreview();
  return music?.seekMacroBar(bar,options) ?? false;
}
function triggerDrumFillPreview(id,options) {
  if (getDrumMonitorMode()==='mute') setDrumMonitorMode('normal');
  return music?.triggerDrumFillPreview(id,options) ?? false;
}

macroControls.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if (!button || music?.disposed) return;
  if (button===action('drum-cancel')) return cancelDrumPreview();
  const request=++macroRequest;
  try {
    if (!state.running) await start();
    if (request!==macroRequest || !state.running || music.disposed) return;
    const {macro,monitor,fill}=button.dataset;
    const ok=macro ? seekMacroBar(macro) : monitor ? setDrumMonitorMode(monitor) :
      triggerDrumFillPreview(fill ?? control('drum-fill').value);
    if (!ok) throw Error('请使用已加载的真乐器多采样和 64 小节曲式');
    reportError(null);
  } catch (error) { reportError(error); }
},{signal:mixListeners.signal});

function paintMacro(live,d,pos) {
  const form=d?.macro;
  const enabled=score.active && score.mode==='leitmotif' && score.engine==='sample' &&
    state.arrangement==='layered' && !score.run && (!live || form?.effectiveMode==='macro64');
  macroControls.disabled=!enabled;
  const active=live && form?.effectiveMode==='macro64';
  const bar=active ? form.barInForm : 0;
  display('macroPosition',active ? 'Cycle '+form.cycle+' · '+form.section+' · Bar '+bar+'/64' : '宏观曲式 · 64 小节');
  display('macroPending',form?.pendingBar ? '下一小节 → Bar '+form.pendingBar :
    form?.preview ? '过门试听 · '+form.preview : '');
  document.getElementById('macroProgress').value=active ? bar-1+(pos.beat%4)/4 : 0;
  for (const button of macroControls.querySelectorAll('[data-macro]')) {
    button.setAttribute('aria-pressed',String(active && form.section===button.dataset.macro));
  }
  for (const button of macroControls.querySelectorAll('[data-monitor]'))
    button.setAttribute('aria-pressed',String(button.dataset.monitor===getDrumMonitorMode()));
  action('drum-cancel').hidden=!form?.preview;
  const voices=active ? [...new Set([...synth.voices.active].filter(v=>v.startedAt<=sm.ctx.currentTime &&
    v.stopAt>sm.ctx.currentTime).map(v=>v.articulation || v.role))] : [];
  display('macroVoices',active ? 'Sample · '+Math.round(d.currentBpm)+' BPM · '+voices.join(' / ') :
    enabled ? '选择段落开始试听，播放时在下一小节跳转。' : '使用真乐器多采样播放，演练结束后可自由跳段。');
}

function paintScore(now) {
  const live = state.running && isLiveSource() && !music?.disposed;
  const d = live ? music.getTransitionDiagnostics() : null;
  const pos = d && music.transport.getPosition();
  const enabled = score.active && score.mode === 'leitmotif';
  const active = d && enabled && d.mode !== 'stemLocked';
  const bar = active ? d.barInPhrase : 0;
  const stage = d ? music.director.profile.scene : null;
  const changing = d && d.state !== 'idle';
  const distance = changing ? d.landingBeat-pos.beat : 0;
  paintMacro(live,d,pos);
  drawTempo(pos?.beat ?? 0);
  display('tempoValue',d ? d.currentBpm.toFixed(1)+' → '+d.targetBpm+' BPM' : '— BPM');
  display('bridgeState',changing ? d.state+' · '+d.phase+(distance>0?' · 余 '+distance.toFixed(1)+' 拍':'')
    : d?.mode === 'stemLocked' ? '母带锁速' : 'idle');
  const run = score.run;
  const build = run?.riser;
  const prompt = run ? run.id+' · '+(pos ? '第 '+(pos.bar+1)+' 小节' : '准备中')
    +(build ? ' · 渐强 '+((build.beat-build.lead)/4+1)+'–'+build.beat/4+' 小节' : '')
    : score.message || '单段先听四小节，完整演练共 40 小节。';
  display('rehearsalStatus',prompt);
  display('phraseValue',bar ? d.section+'　'+bar+' / 16' : 'A / A′ / B / Turn');
  const chord = active && getSharedHarmony(d.absoluteBar,pos.slot16);
  display('harmonyValue',chord ? 'D minor · '+colors[chord.color]+'　'+chord.id+' → '+getSharedHarmony(d.absoluteBar+1).id
    : enabled ? 'D minor' : '独立编曲');
  barCells.forEach((node,i) => node.classList.toggle('lit',i+1===bar));
  const line = LEITMOTIF_BARS[bar ? bar-1 : 0].midi.map(pitch).join(' – ');
  const note = active && d.motif;
  display('motifValue',enabled ? LEITMOTIF_ID+' · '+line+(note ? '　♪ '+pitch(note.performedMidi)+' ('+note.performedMidi+')' : '') : '主旋律未启用');
  const pivot = changing && d.pivotMidi.length ? d.pivotMidi : chord?.pivot;
  const pickup = changing && d.pickupMidi.length ? d.pickupMidi : chord?.pickup;
  display('bridgeNotes',pivot ? 'Pivot '+pivot.map(pitch).join('/')+' · Pickup '+pickup.map(pitch).join('/') : '—');
  if (now >= score.nextRoles || !live) {
    score.nextRoles = now+125;
    roleCells.forEach((node,i) => node.classList.toggle('lit',!!d?.activeRoles.includes(ROLES[i][0])));
    relayCells.forEach((node,i) => {
      node.classList.toggle('lit',!!active && stages[i][0]===stage);
      const next = !!changing && stages[i][0]===d.targetScene && stage!==d.targetScene;
      node.classList.toggle('next',next);
      if (next && d.landingBeat > d.bridgeStartBeat) {
        const progress = Math.max(0,Math.min(1,1-distance/(d.landingBeat-d.bridgeStartBeat)));
        const percent = Math.round(100*progress)+'%';
        if (node.style.getPropertyValue('--relay') !== percent) node.style.setProperty('--relay',percent);
      }
    });
  }
  if (now >= score.nextBudget || !live) {
    score.nextBudget = now+250;
    const m = live && getDiagnostics();
    display('scoreBudget',m ? [d.voiceEngine,'采样 '+bankLabel(m.sampleBank)+' · '+(m.sampleBank.pcmBytes/2**20).toFixed(1)+' MiB','节点 '+m.ownedNodes,
      'Osc '+m.activeOscillators,'Buffer '+m.activeBufferSources,'Late '+m.lateSlots,
      '回落 '+m.sampleFallbacks,'丢音 '+m.drops,'代际 '+d.generation].join(' · ') : '播放后显示实时声部与采样状态');
  }
}
function scoreFrame(now) {
  updateMixMeters();
  if (now >= score.nextFrame) {
    score.nextFrame = now+125;
    paintScore(now);
  }
  score.frame = requestAnimationFrame(scoreFrame);
}
function syncScoreFrame() {
  cancelAnimationFrame(score.frame);
  score.frame = score.nextFrame = score.nextRoles = score.nextBudget = 0;
  if (document.hidden || scorePanel.hidden) cancelDrumPreview();
  if (document.hidden || scorePanel.hidden || music?.disposed) return;
  if (state.running) score.frame = requestAnimationFrame(scoreFrame);
  else paintScore(0);
}
function refreshScoreControls(hidden) {
  syncComparison();
  syncLeadControls();
  scorePanel.hidden = hidden;
  document.getElementById('scoreJump').hidden = hidden;
  action('score-play').textContent = state.running ? '■ 停止' : '▶ 播放';
  control('score').value = score.mode;
  control('transition').value = score.transition;
  action('score-veil').setAttribute('aria-pressed',String(state.veil));
  action('score-veil').textContent = state.veil ? '解除帷幕' : '暂停帷幕';
  action('score-stop').hidden = !score.run;
  // Completion and cancellation are observable before the next animation frame.
  if (!score.run && score.message) display('rehearsalStatus',score.message);
  const preset = state.source === 'A' ? 'master' : !score.active ? null
    : score.mode==='legacy' && score.transition==='barCut' ? 'legacy'
    : score.mode==='leitmotif' && score.transition==='seamless' ? score.engine : null;
  for (const b of scorePanel.querySelectorAll('[data-preset]')) b.setAttribute('aria-pressed',String(preset===b.dataset.preset));
  for (const b of scorePanel.querySelectorAll('[data-rehearsal]')) b.setAttribute('aria-pressed',String(score.run?.id===b.dataset.rehearsal));
  syncScoreFrame();
}
document.addEventListener('visibilitychange', syncScoreFrame);

window.bgmLab = {
  get sm() { return sm; },
  get synth() { return synth; },
  get music() { return music; },
  get scenario() { return { ...state.scenario }; },
  get scenarioPromise() { return state.scenarioPromise; },
  setScoreMode, runLeitmotif, cancelLeitmotif, requestScene, requestMusicalScene: requestScene,
  getTransitionDiagnostics: () => publicDiagnostics(music?.getTransitionDiagnostics()),
  setMixProfile, getMixProfile, getMixDiagnostics, toggleMixProfile,
  setMixLoudnessMatch, setMixBlindMode, getMixBlindState, revealMixBlind,
  getTransitionState: () => music?.getTransitionState() ?? null,
  getLeitmotifDiagnostics,
  setLeadTimbre, getLeadTimbre, setLeadFx, getLeadFx,
  getMacroFormState, getMacroDiagnostics:()=>music?.getMacroDiagnostics() ?? null,
  setFormMode:mode=>music?.setFormMode(mode) ?? false, getFormMode:()=>music?.getFormMode() ?? 'auto',
  seekMacroBar, jumpToMacroSection:seekMacroBar, setDrumMonitorMode, getDrumMonitorMode,
  setDrumMonitor:mode=>setDrumMonitorMode(mode==='full'?'normal':mode),
  getDrumMonitor:()=>music?.getDrumMonitor() ?? 'full',
  triggerDrumFillPreview, previewDrumFill:triggerDrumFillPreview,
  cancelDrumPreview, getDrumHits:()=>drumHits.map(hit=>({...hit})),
  get rehearsalPromise() { return score.promise; },
  start, stop, selectSource, selectScene, setIntensityLevel, pauseVeil, emitMusicEvent, setTextureVersion,
  runScenario, setLoudnessMatch, setBlindMode, getDiagnostics, dispose,
  selectSampleSource, preloadSamples, auditionRole, stopAudition,
  setVoiceEngine: engine=>selectSampleSource(engine==='sample'?'B':'C'),
  getSampleDiagnostics:()=>synth?.sampler.getDiagnostics(),
};
if (params.get('mode')==='sample_scene') changeMode('sample_scene');
refreshUi();
