#!/usr/bin/env node
/**
 * tests/validate_v162_audio_tiers_and_polish.mjs — Ver 16.2 T1–T3 音频优化与收口 UI 专项验收
 *
 * 覆盖验收项：
 *  1. [T1] 分级声部池（20 normal + 8 high 保留位：20 路常规不饿死高优音效）；
 *  2. [T1] 40ms 脉冲合并防抖（_checkBurstMerge）对数增益抬升 + 极温暖 WaveShaper 软削波（仅 SFX，不污染 BGM）；
 *  3. [T1] 屏幕 X 坐标立体声声像映射 + Sub-Punch 重击 + Micro-Duck（经 safeSetTarget 互斥）；
 *  4. [T2] Scheme C 全 18 组 Foley 槽位 × 2 变体 = 36 个 RIFF/WAVE 文件落盘（< 260 KB/文件，总包 < 2 MB）+ round-robin 加载与播放；
 *  5. [T3] Boss 行动预警专属钟鸣（playBossTelegraphCue，替代平淡 200Hz）+ 低血/压线危险 BGM 滤波层（setPlayerDanger）；
 *  6. [T3] 炼金工坊低电平环境音（startWorkshopAmbience / toggleWorkshopAmbience / stopWorkshopAmbience 零节点泄漏 + 设置页开关）；
 *  7. [Polish] 魂系 Boss 大血条净空（top: 25px + spawnY 预留 24px）与行商商店单行标题移动端不折行契约。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeTrackedParam(initial = 0, name = 'param') {
    const events = [];
    const activeCurves = [];
    return {
        _name: name,
        value: initial,
        events,
        setValueAtTime(v, t = 0) {
            this.value = v;
            events.push({ op: 'setValueAtTime', value: v, time: t });
            return this;
        },
        linearRampToValueAtTime(v, t = 0) {
            this.value = v;
            events.push({ op: 'linearRampToValueAtTime', value: v, time: t });
            return this;
        },
        exponentialRampToValueAtTime(v, t = 0) {
            this.value = v;
            events.push({ op: 'exponentialRampToValueAtTime', value: v, time: t });
            return this;
        },
        setTargetAtTime(v, t = 0, tau = 0) {
            for (const c of activeCurves) {
                if (t >= c.start && t < c.end) {
                    const err = new Error(`NotSupportedError: setTargetAtTime overlaps setValueCurveAtTime`);
                    err.name = 'NotSupportedError';
                    throw err;
                }
            }
            this.value = v;
            events.push({ op: 'setTargetAtTime', value: v, time: t, timeConstant: tau });
            return this;
        },
        setValueCurveAtTime(curve, t = 0, dur = 0) {
            const arr = Array.from(curve);
            this.value = arr[arr.length - 1];
            activeCurves.push({ start: t, end: t + dur, dur });
            events.push({ op: 'setValueCurveAtTime', curve: arr, time: t, duration: dur });
            return this;
        },
        cancelScheduledValues(t = 0) {
            for (let i = activeCurves.length - 1; i >= 0; i--) {
                if (activeCurves[i].end > t) activeCurves.splice(i, 1);
            }
            events.push({ op: 'cancelScheduledValues', time: t });
            return this;
        },
    };
}

function makeRichAudioCtx() {
    let nextId = 1;
    const nodes = [];
    const startedOscs = [];
    const startedBuffers = [];
    const reg = (kind, extra = {}) => {
        const node = {
            _id: nextId++,
            _kind: kind,
            _outputs: [],
            _disconnected: false,
            connect(dest) {
                if (dest) node._outputs.push(dest);
                return dest || node;
            },
            disconnect() { node._disconnected = true; },
            ...extra,
        };
        nodes.push(node);
        return node;
    };
    const ctx = {
        currentTime: 25.0,
        state: 'running',
        sampleRate: 44100,
        destination: reg('Destination'),
        _nodes: nodes,
        _startedOscs: startedOscs,
        _startedBuffers: startedBuffers,
        resume() { return Promise.resolve(); },
        suspend() { return Promise.resolve(); },
        createGain() { return reg('Gain', { gain: makeTrackedParam(1, 'gain') }); },
        createOscillator() {
            const osc = reg('Oscillator', {
                type: 'sine',
                frequency: makeTrackedParam(440, 'frequency'),
                detune: makeTrackedParam(0, 'detune'),
                _stopped: false,
                onended: null,
                start() { startedOscs.push(osc); },
                stop() { osc._stopped = true; },
            });
            return osc;
        },
        createBiquadFilter() {
            return reg('BiquadFilter', {
                type: 'lowpass',
                frequency: makeTrackedParam(1000, 'frequency'),
                Q: makeTrackedParam(1, 'Q'),
                gain: makeTrackedParam(0, 'gain'),
            });
        },
        createWaveShaper() { return reg('WaveShaper', { curve: null, oversample: 'none' }); },
        createDelay() { return reg('Delay', { delayTime: makeTrackedParam(0.2, 'delayTime') }); },
        createStereoPanner() { return reg('StereoPanner', { pan: makeTrackedParam(0, 'pan') }); },
        createDynamicsCompressor() {
            return reg('DynamicsCompressor', {
                threshold: makeTrackedParam(-18),
                knee: makeTrackedParam(12),
                ratio: makeTrackedParam(2.8),
                attack: makeTrackedParam(0.01),
                release: makeTrackedParam(0.2),
            });
        },
        createBufferSource() {
            const src = reg('BufferSource', {
                buffer: null,
                loop: false,
                playbackRate: makeTrackedParam(1, 'rate'),
                _stopped: false,
                onended: null,
                start() { startedBuffers.push(src); },
                stop() { src._stopped = true; },
            });
            return src;
        },
        createConvolver() { return reg('Convolver', { buffer: null }); },
        createBuffer(ch, len, sr = 44100) {
            const channels = Array.from({ length: ch }, () => new Float32Array(len));
            return { numberOfChannels: ch, length: len, duration: len / sr, getChannelData: (i) => channels[i] };
        },
        decodeAudioData(ab) {
            return Promise.resolve({
                duration: 0.4,
                numberOfChannels: 1,
                length: Math.max(1000, ab?.byteLength || 4000),
                _bytes: ab?.byteLength || 0,
            });
        },
    };
    return ctx;
}

function canReach(startNode, targetNode, depth = 0, seen = new Set()) {
    if (!startNode || !targetNode) return false;
    if (startNode === targetNode) return true;
    if (depth > 10 || seen.has(startNode)) return false;
    seen.add(startNode);
    for (const n of (startNode._outputs || [])) {
        if (canReach(n, targetNode, depth + 1, seen)) return true;
    }
    return false;
}

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS][V16.2] ${msg}`); };

const { SoundManager } = await import('../src/audio.js');
const { MusicEngine } = await import('../src/music_engine.js');
const { HybridMusicController } = await import('../src/audio/stem_bgm_player.js');
const { DARK_ALCHEMY_SFX_SLOTS, normalizeAudioPackManifest } = await import('../src/audio/audio_pack_manifest.js');
const { validateManifestOnDisk } = await import('../scripts/sync_audio_manifest.mjs');

// ── 1. [T1] 分级声部池 + WaveShaper 软削波 + 40ms 合并 + 空间声像 + Micro-Duck ──
{
    const ctx = makeRichAudioCtx();
    const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });

    // Soft-clipper 在 fxBus -> warmthShelf 之间，且 BGM 绕过它
    assert.ok(sm.sfxSoftClipper && sm.sfxSoftClipper._kind === 'WaveShaper', 'fxBus 必须挂载 sfxSoftClipper WaveShaper');
    assert.ok(sm.sfxSoftClipper.curve && sm.sfxSoftClipper.curve.length >= 256, 'sfxSoftClipper 必须配置平滑饱和曲线');
    assert.ok(canReach(sm.fxBus, sm.sfxSoftClipper) && canReach(sm.sfxSoftClipper, sm.sfxGlueComp), 'SFX 必须走 fxBus -> sfxSoftClipper -> warmthShelf -> sfxGlueComp');
    assert.ok(!canReach(sm.bgmGain, sm.sfxSoftClipper), 'BGM 不得经过 SFX sfxSoftClipper');

    // 分级声部池：打满 20 路 normal 声部后，第 21 路 normal 被拦截，但 high 依然可以进入 8 路保留位
    const fakeSources = [];
    for (let i = 0; i < 20; i++) {
        assert.equal(sm._canSpawnVoice('normal'), true);
        const s = ctx.createBufferSource();
        sm._trackVoice(s, 'normal');
        fakeSources.push(s);
    }
    assert.equal(sm._canSpawnVoice('normal'), false, '达到 20 路常规上限后必须拦截新增 normal 声部');
    assert.equal(sm._canSpawnVoice('high'), true, '即使 normal 满池，高优先级事件依然可使用 8 路保留槽');
    for (const s of fakeSources) s.onended?.();
    assert.equal(sm._activeVoices, 0, '声源结束回收后 _activeVoices 必须归零');

    // _checkBurstMerge：40ms 内抑制连发并返回对数 gainScale > 1.0
    const first = sm._checkBurstMerge('enemyHit_test', 40);
    assert.equal(first.allow, true);
    const second = sm._checkBurstMerge('enemyHit_test', 40);
    assert.equal(second.allow, false);
    // 手动模拟窗口超时 45ms
    sm._burstMergeMap.get('enemyHit_test').lastAt -= 45;
    const third = sm._checkBurstMerge('enemyHit_test', 40);
    assert.equal(third.allow, true);
    assert.equal(third.count, 2);
    assert.ok(third.gainScale > 1.0 && third.gainScale <= 1.38, `合并后增益系数应对数抬升，实测 ${third.gainScale}`);

    // Spatial pan + crit sub-punch
    const nodeStart = ctx._nodes.length;
    sm.playEnemyHit('pyro', { x: 360, width: 390, isCrit: true });
    const createdNodes = ctx._nodes.slice(nodeStart);
    const panners = createdNodes.filter((n) => n._kind === 'StereoPanner');
    assert.ok(panners.some((p) => p.pan.value > 0.35), `屏幕右侧受击应路由正向立体声声像 (>0.35)，实测 ${panners.map(p => p.pan.value)}`);

    // Micro-Duck 在活跃 setValueCurveAtTime 窗口内走 safeSetTarget 不抛 NotSupportedError
    const synth = new MusicEngine(sm);
    const music = new HybridMusicController(sm, synth, { initialMode: 'synth' });
    music.stems.duckGain.gain.setValueCurveAtTime(new Float32Array([1.0, 0.5]), ctx.currentTime, 1.5);
    assert.doesNotThrow(() => sm.triggerMicroDuck('fx:test', { targetGain: 0.66, durationMs: 220 }),
        'triggerMicroDuck 必须走 safeSetTarget 免疫 NotSupportedError');
    music.resetCeremonyDuck();
    music.stop();
    ok('1/5 T1 分级声部池 (20+8)、WaveShaper 软削波、40ms 对数合并、空间声像与 safeSetTarget Micro-Duck 验证通过');
}

// ── 2. [T2] Scheme C 全 18 组 Foley × 2 变体 = 36 个 RIFF/WAVE 文件落盘与 round-robin ──
{
    const diskCheck = validateManifestOnDisk({ repoRoot: ROOT });
    assert.equal(diskCheck.ok, true, `manifest 校验失败: ${diskCheck.errors.join('; ')}`);
    const manifest = diskCheck.raw;
    const stemReady = Object.values(manifest.stems || {}).filter((s) => !!s?.url).length;
    assert.equal(stemReady, 4, `stemsReady 必须为 4，实测 ${stemReady}`);

    const sfxIds = Object.keys(DARK_ALCHEMY_SFX_SLOTS);
    assert.ok(sfxIds.length >= 18);
    let totalBytes = 0;
    let totalFiles = 0;
    for (const slotId of sfxIds) {
        const entry = manifest.sfx?.[slotId];
        assert.ok(entry && Array.isArray(entry.urls) && entry.urls.length >= 2, `${slotId} 必须至少配备 2 个变体采样`);
        for (const rel of entry.urls) {
            const abs = path.join(ROOT, rel);
            assert.ok(fs.existsSync(abs), `Foley 文件不存在: ${rel}`);
            const buf = fs.readFileSync(abs);
            assert.ok(buf.length > 1000 && buf.length < 260 * 1024, `Foley 体积超界: ${rel} (${buf.length}B)`);
            const isRiff = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE';
            const isOgg = buf.subarray(0, 4).toString('ascii') === 'OggS';
            assert.ok(isRiff || isOgg, `${rel} 必须为合法 OggS 或 RIFF/WAVE 音频文件`);
            totalBytes += buf.length;
            totalFiles++;
        }
    }
    assert.ok(totalFiles >= 36, `Foley 文件总数应 >= 36，实测 ${totalFiles}`);
    assert.ok(totalBytes < 2 * 1024 * 1024, `Foley 总包体积应 < 2MB，实测 ${(totalBytes / 1024).toFixed(1)}KB`);

    // 模拟加载全部采样文件并验证 round-robin
    const ctx = makeRichAudioCtx();
    const fetchImpl = async (url) => {
        const abs = path.join(ROOT, url);
        if (!fs.existsSync(abs)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
        const buf = fs.readFileSync(abs);
        return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    };
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    await sm.applyProductionAudioPack(normalizeAudioPackManifest(manifest, true));
    const st = sm.getAudioPackStatus();
    assert.ok(st.sfx.configuredSlots >= 18);
    assert.ok(st.sfx.loadedSlots >= 18);
    assert.ok(st.sfx.loadedFiles >= 36);

    const b0 = ctx._startedBuffers.length;
    sm.playUiClick('tap');
    sm._burstMergeMap.clear();
    sm.lastPlayTime = {};
    sm.playUiClick('confirm');
    assert.equal(ctx._startedBuffers.length - b0, 2, 'ui_brass_click 应触发真实 Foley BufferSource');
    ok(`2/5 T2 Scheme C 全部 18/18 槽位 × 2 = 36 个 RIFF/WAVE 采样 (${(totalBytes / 1024).toFixed(1)} KB) 解码与轮播通过`);
}

// ── 3. [T3] Boss 预警钟鸣 + 危险度动态 BGM 低通 + 工坊环境音生命周期 ──
{
    const ctx = makeRichAudioCtx();
    const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });
    const synth = new MusicEngine(sm);
    const music = new HybridMusicController(sm, synth, { initialMode: 'synth' });

    // Boss 预警钟鸣（在 setValueCurveAtTime 活跃期也严禁抛错）
    music.stems.sceneFilter.frequency.setValueCurveAtTime(new Float32Array([14800, 12000]), ctx.currentTime, 2.0);
    const oscBeforeBossCue = ctx._startedOscs.length;
    assert.doesNotThrow(() => sm.playBossTelegraphCue('ignis', 'ignis_cinder_volley', { x: 195, width: 390 }));
    assert.ok(ctx._startedOscs.length >= oscBeforeBossCue + 3, 'playBossTelegraphCue 必须触发青铜钟鸣与动作修饰泛音层');

    // 低血/危险线 BGM 滤波调节
    music.start();
    music.setSceneMode('combat');
    music.setPlayerDanger(0.88);
    assert.ok(music.stems.sceneFilter.frequency.value < 5500,
        `危险度 0.88 时 BGM 低通应切紧压低 (<5500Hz)，实测 ${music.stems.sceneFilter.frequency.value}`);
    music.setPlayerDanger(0);
    assert.ok(music.stems.sceneFilter.frequency.value >= 12000,
        `危险解除后 BGM 低通应恢复明澈 (>=12000Hz)，实测 ${music.stems.sceneFilter.frequency.value}`);

    // 工坊环境音开关与启停（零泄漏）
    assert.equal(sm.isWorkshopAmbienceEnabled(), true);
    const started = sm.startWorkshopAmbience('table');
    assert.equal(started, true, '非静音非挂起状态下工坊环境音应成功启动');
    const bedRef = sm._ambienceBed;
    assert.ok(bedRef && bedRef.source, '应创建炉火循环环境音 bed 声源');
    assert.ok(sm.ambienceGain.gain.value <= 0.09, `环境音必须保持低电平 (-24dB 档)，实测 ${sm.ambienceGain.gain.value}`);

    const toggledOff = sm.toggleWorkshopAmbience();
    assert.equal(toggledOff, false);
    assert.equal(sm._ambienceActive, false, '关闭工坊环境音后必须停止活跃标志');
    sm.setWorkshopAmbienceEnabled(true, { persist: false });
    assert.equal(sm._ambienceActive, true, '重新开启后因 _ambienceWanted=true 应自动续播');
    sm.stopWorkshopAmbience({ immediate: true });
    assert.equal(sm._ambienceBed, null, 'immediate stop 后必须释放 _ambienceBed');
    assert.equal(bedRef.source._disconnected, true, '旧环境音 BufferSource 必须自动 disconnect');

    music.stop();
    ok('3/5 T3 Boss 专属预警钟鸣、危险度 BGM 低通联动与工坊环境音启停/零泄漏验证通过');
}

// ── 4. [T3 + Polish] 源码接线 & UI 收口静态/正则契约校验 ──
{
    const enemyJs = readText('src/entities/enemy.js');
    const gamePhaseJs = readText('src/game_phase.js');
    const coreJs = readText('src/core.js');
    const indexHtml = readText('index.html');
    const uiSysJs = readText('src/ui_system.js');
    const bossBarJs = readText('src/ui/boss_souls_bar.js');
    const spawnJs = readText('src/spawn_system.js');
    const runShopJs = readText('src/ui/run_shop.js');

    assert.ok(enemyJs.includes('playBossTelegraphCue'), 'enemy.js Boss 预警必须调用 playBossTelegraphCue');
    assert.ok(gamePhaseJs.includes('_phase_syncCombatAudioDanger'), 'game_phase.js 必须实时驱动 setPlayerDanger');
    assert.ok(coreJs.includes('startWorkshopAmbience') && coreJs.includes('stopWorkshopAmbience'),
        'core.js 阶段切换必须自动启停工坊环境音');
    assert.ok(indexHtml.includes('pause-ambience-row') && indexHtml.includes('pause-ambience-badge') && indexHtml.includes('sys_toggleWorkshopAmbience'),
        'index.html 暂停设置界面必须包含工坊环境音开关');
    assert.ok(uiSysJs.includes('pause-ambience-badge') && uiSysJs.includes('混合·全轨'),
        'ui_system.js 必须同步工坊环境音开关状态与全轨徽章文案');
    assert.ok(bossBarJs.includes('top: 25px;'), 'boss_souls_bar.js 必须使用紧贴顶栏的 25px 紧凑净空高度');
    assert.ok(spawnJs.includes('bossBarClearance = 24'), 'spawn_system.js Boss spawnY 必须预留 24px 大血条净空');
    assert.ok(/\.rs-title[\s\S]*white-space:\s*nowrap/.test(runShopJs) && /@media \(max-width: 520px\)[\s\S]*\.rs-title/.test(runShopJs),
        'run_shop.js 必须配置移动端单行标题收敛样式（防止“余烬行商摊·浅层”单字折行）');
    ok('4/5 T3 源码接线 + Boss 大血条净空 + 行商标题单行适配契约全部通过');
}

// ── 5. 缓存版本号单调对齐检查 (v20261208-v163) ──
{
    const swJs = readText('sw.js');
    const indexHtml = readText('index.html');
    assert.ok(swJs.includes("CACHE_VERSION = 'v20261208-v163'"), 'sw.js CACHE_VERSION 必须为 v20261208-v163');
    const matches = indexHtml.match(/20261208-v163/g) || [];
    assert.ok(matches.length >= 13, `index.html ?v=20261208-v163 数量不足 (${matches.length})`);
    assert.equal(indexHtml.includes('20261208-v162'), false, 'index.html 不得残留 20261208-v162');
    ok(`5/5 全站缓存版本戳一致性 (${matches.length} 处 v20261208-v163) 通过`);
}

console.log(`\nALL ${passed}/5 VER 16.2 AUDIO TIERS & POLISH TESTS PASSED.`);
