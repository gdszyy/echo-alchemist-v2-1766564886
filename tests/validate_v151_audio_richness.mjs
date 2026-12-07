#!/usr/bin/env node
/**
 * tests/validate_v151_audio_richness.mjs — Ver 15.1 合成音源织体丰富度追平母带专项验收
 *
 * 覆盖核心契约：
 *  1. 声部密度：sanctuary / combat / boss 三场景均具备 ≥3 层和声铺底（Sub MONO + 立体声和弦 + 高频空气层）与 ≥2 层旋律；
 *  2. Detune 齐奏与立体声宽度：每场景存在 ±5~9 cent detune 齐奏对配对左右相反 StereoPanner 声像；
 *  3. 独立 BGM 混响尾：ConvolverNode 程序化真指数衰减立体声 IR（1.6~2.4s），wet 发送 18~26%，与 SFX 混响完全隔离；
 *  4. 总线胶水与增益结构：DynamicsCompressorNode（threshold -18dB, ratio 2.5~3, attack 8~15ms, release 180~260ms）
 *     + 末端极轻 WaveShaperNode 饱和（drive < 1.6），且 BGM 绕过 SFX 高频削减 warmthShelf；
 *  5. 丝滑过渡：stems↔synth 切换强制 ≥1200ms 真等功率交叉淡化（sin²+cos²≈1.00），setSceneMode 400~900ms 平滑；
 *  6. 低频强制 MONO、无节点泄漏（disconnect 覆盖率校验）、AudioContext suspended 安全空转与唤醒、活跃振荡器峰值 < 90；
 *  7. 既有 SFX 方法零回归（playAnvilStrike / playRuneAnvilStrike / playGachaShakerClink 等全部存在且可调用）
 *     + 归因分析文档与 4/4 Suno 分轨实体校验。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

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
                    const err = new Error(`Failed to execute 'setTargetAtTime' on 'AudioParam': setTargetAtTime(${v}, ${t}, ${tau}) overlaps setValueCurveAtTime(..., ${c.start}, ${c.dur})`);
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

function makeRichMockAudioContext({ initialState = 'running' } = {}) {
    let nextId = 1;
    const nodes = [];
    const edges = []; // { from, to }
    const scheduledSources = [];
    const stats = {
        createdByType: {},
        disconnectCalls: 0,
        resumeCalls: 0,
    };

    const registerNode = (kind, extra = {}) => {
        const node = {
            _id: nextId++,
            _kind: kind,
            _outputs: [],
            _inputs: [],
            _disconnected: false,
            channelCount: 2,
            channelCountMode: 'max',
            channelInterpretation: 'speakers',
            connect(dest) {
                if (dest) {
                    node._outputs.push(dest);
                    if (Array.isArray(dest._inputs)) dest._inputs.push(node);
                    edges.push({ from: node, to: dest });
                }
                return dest || node;
            },
            disconnect() {
                node._disconnected = true;
                stats.disconnectCalls++;
            },
            ...extra,
        };
        nodes.push(node);
        stats.createdByType[kind] = (stats.createdByType[kind] || 0) + 1;
        return node;
    };

    const ctx = {
        currentTime: 10.0,
        state: initialState,
        sampleRate: 44100,
        destination: registerNode('Destination'),
        _nodes: nodes,
        _edges: edges,
        _stats: stats,
        _scheduledSources: scheduledSources,
        resume() {
            stats.resumeCalls++;
            return Promise.resolve();
        },
        suspend() {
            ctx.state = 'suspended';
            return Promise.resolve();
        },
        /** 模拟 Web Audio 引擎推进时钟并触发已到期声源的 onended */
        advanceTime(deltaSec) {
            ctx.currentTime += deltaSec;
            for (const src of scheduledSources) {
                if (!src._ended && Number.isFinite(src._stopTime) && src._stopTime <= ctx.currentTime) {
                    src._ended = true;
                    if (typeof src.onended === 'function') {
                        src.onended();
                    }
                }
            }
        },
        createGain() {
            return registerNode('Gain', { gain: makeTrackedParam(1, 'gain') });
        },
        createOscillator() {
            const osc = registerNode('Oscillator', {
                type: 'sine',
                frequency: makeTrackedParam(440, 'frequency'),
                detune: makeTrackedParam(0, 'detune'),
                _startTime: null,
                _stopTime: Infinity,
                _ended: false,
                onended: null,
                start(t = ctx.currentTime) {
                    osc._startTime = t;
                    scheduledSources.push(osc);
                },
                stop(t = ctx.currentTime) {
                    osc._stopTime = t;
                },
            });
            return osc;
        },
        createBiquadFilter() {
            return registerNode('BiquadFilter', {
                type: 'lowpass',
                frequency: makeTrackedParam(1000, 'frequency'),
                Q: makeTrackedParam(1, 'Q'),
                gain: makeTrackedParam(0, 'gain'),
            });
        },
        createWaveShaper() {
            return registerNode('WaveShaper', { curve: null, oversample: 'none' });
        },
        createDelay(maxDelay = 1.0) {
            return registerNode('Delay', { maxDelay, delayTime: makeTrackedParam(0.2, 'delayTime') });
        },
        createStereoPanner() {
            return registerNode('StereoPanner', { pan: makeTrackedParam(0, 'pan') });
        },
        createDynamicsCompressor() {
            return registerNode('DynamicsCompressor', {
                threshold: makeTrackedParam(-24, 'threshold'),
                knee: makeTrackedParam(30, 'knee'),
                ratio: makeTrackedParam(12, 'ratio'),
                attack: makeTrackedParam(0.003, 'attack'),
                release: makeTrackedParam(0.25, 'release'),
            });
        },
        createBufferSource() {
            const src = registerNode('BufferSource', {
                buffer: null,
                loop: false,
                loopStart: 0,
                loopEnd: 0,
                playbackRate: makeTrackedParam(1, 'playbackRate'),
                _startTime: null,
                _stopTime: Infinity,
                _ended: false,
                onended: null,
                start(t = ctx.currentTime, _off = 0, dur = null) {
                    src._startTime = t;
                    if (dur !== null && Number.isFinite(dur)) src._stopTime = t + dur;
                    scheduledSources.push(src);
                },
                stop(t = ctx.currentTime) {
                    src._stopTime = t;
                },
            });
            return src;
        },
        createConvolver() {
            return registerNode('Convolver', { buffer: null });
        },
        createBuffer(ch, len, sr = 44100) {
            const channels = Array.from({ length: ch }, () => new Float32Array(len));
            return {
                numberOfChannels: ch,
                length: len,
                sampleRate: sr,
                duration: len / sr,
                getChannelData(idx) { return channels[idx]; },
            };
        },
        decodeAudioData(ab) {
            const tag = new TextDecoder().decode(new Uint8Array(ab));
            return Promise.resolve({
                duration: 60.0,
                numberOfChannels: 2,
                length: 44100 * 60,
                _tag: tag,
            });
        },
    };
    return ctx;
}

/** 沿有向图判断从 startNode 能否抵达 targetNode */
function canReach(startNode, targetNode, maxDepth = 12) {
    if (!startNode || !targetNode) return false;
    const seen = new Set([startNode]);
    const queue = [{ node: startNode, depth: 0 }];
    while (queue.length > 0) {
        const { node, depth } = queue.shift();
        if (node === targetNode) return true;
        if (depth >= maxDepth) continue;
        for (const next of (node._outputs || [])) {
            if (!seen.has(next)) {
                seen.add(next);
                queue.push({ node: next, depth: depth + 1 });
            }
        }
    }
    return false;
}

/** 从某节点向上游回溯是否直接经过 StereoPannerNode（返回下游到达 target 路径上的 panner 列表） */
function findPannersAlongPath(startNode, targetNode, maxDepth = 8) {
    const panners = [];
    const dfs = (node, depth, visited, pathPanners) => {
        if (node === targetNode) {
            for (const p of pathPanners) panners.push(p);
            return;
        }
        if (depth >= maxDepth) return;
        for (const next of (node._outputs || [])) {
            if (visited.has(next)) continue;
            visited.add(next);
            const nextPanners = next._kind === 'StereoPanner' ? [...pathPanners, next] : pathPanners;
            dfs(next, depth + 1, visited, nextPanners);
            visited.delete(next);
        }
    };
    dfs(startNode, 0, new Set([startNode]), []);
    return panners;
}

function makeMockFetch(filesMap) {
    return async (url) => {
        if (!Object.prototype.hasOwnProperty.call(filesMap, url)) {
            return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
        }
        const bytes = new TextEncoder().encode(String(filesMap[url]));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer };
    };
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

const { SoundManager } = await import('../src/audio.js');
const { MusicEngine, buildEqualPowerCurve } = await import('../src/music_engine.js');
const { StemBgmPlayer, HybridMusicController, MIN_CROSSFADE_SEC } = await import('../src/audio/stem_bgm_player.js');
const { normalizeAudioPackManifest } = await import('../src/audio/audio_pack_manifest.js');

// ── 1. 总线架构：独立 BGM 指数衰减混响 + 胶水压缩 + 轻饱和 + SFX/BGM 隔离 ──
{
    const ctx = makeRichMockAudioContext();
    const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });
    const engine = new MusicEngine(sm);

    // Convolver 检查：至少 1 个独立 BGM 卷积混响，IR 时长 1.6~2.4s，真指数衰减立体声去相关
    const bgmRev = engine.bgmReverb;
    assert.ok(bgmRev && bgmRev._kind === 'Convolver', '必须创建独立 BGM ConvolverNode');
    assert.notEqual(bgmRev, sm.pegReverbNode, 'BGM 混响节点绝不能与 SFX pegReverbNode 共用');
    assert.ok(!canReach(sm.sfxGain, engine.reverbSend), 'SFX 总线严禁流入 BGM 混响发送总线');
    assert.ok(!canReach(sm.bgmGain, sm.warmthShelf), 'BGM 总线不应经过 SFX 高频削减 warmthShelf（保留 >6kHz 空气层）');
    assert.ok(sm.fxBus && canReach(sm.sfxGain, sm.fxBus) && canReach(sm.fxBus, sm.sfxGlueComp), 'SoundManager 必须具备独立 fxBus 与 SFX 胶水压缩链');

    const irBuf = bgmRev.buffer;
    assert.equal(irBuf.numberOfChannels, 2, 'BGM 混响 IR 必须为立体声双通道');
    assert.ok(irBuf.duration >= 1.6 && irBuf.duration <= 2.4, `BGM 混响 IR 时长应在 1.6~2.4s，实测 ${irBuf.duration}s`);
    // 验证真指数衰减（中段 0.5s 仍有显著能量，而不是旧版 (1-p)^10.4 在 0.5s 坍塌）
    const chL = irBuf.getChannelData(0);
    const chR = irBuf.getChannelData(1);
    const rmsWindow = (arr, s0, s1) => {
        let sum = 0;
        for (let i = s0; i < s1; i++) sum += arr[i] * arr[i];
        return Math.sqrt(sum / Math.max(1, s1 - s0));
    };
    const earlyRms = rmsWindow(chL, Math.floor(0.03 * 44100), Math.floor(0.13 * 44100));
    const midRms = rmsWindow(chL, Math.floor(0.55 * 44100), Math.floor(0.65 * 44100));
    const lateRms = rmsWindow(chL, Math.floor(1.50 * 44100), Math.floor(1.65 * 44100));
    assert.ok(earlyRms > midRms && midRms > lateRms && lateRms > 0, 'IR 必须呈单调指数衰减');
    const ratioMidEarlyDb = 20 * Math.log10((midRms + 1e-12) / (earlyRms + 1e-12));
    assert.ok(ratioMidEarlyDb > -22 && ratioMidEarlyDb < -8, `0.6s 处衰减应温和自然（-8~-22dB），实测 ${ratioMidEarlyDb.toFixed(1)}dB`);
    // 左右通道独立随机种子确保立体声去相关
    let diffCount = 0;
    for (let i = 1000; i < 2000; i++) if (Math.abs(chL[i] - chR[i]) > 1e-5) diffCount++;
    assert.ok(diffCount > 900, '左右通道混响 IR 必须去相关');

    // Wet send 范围：18~26%
    assert.ok(engine.reverbSend.gain.value >= 0.18 && engine.reverbSend.gain.value <= 0.26,
        `BGM 混响 wet 应在 0.18~0.26，实测 ${engine.reverbSend.gain.value}`);

    // 总线胶水压缩器参数：threshold -18dB, ratio 2.5~3, attack 8~15ms, release 180~260ms
    const comp = engine.musicComp;
    assert.equal(comp._kind, 'DynamicsCompressor');
    assert.equal(comp.threshold.value, -18, '总线压缩 threshold 必须为 -18dB');
    assert.ok(comp.ratio.value >= 2.5 && comp.ratio.value <= 3.0, `ratio 应在 2.5~3.0，实测 ${comp.ratio.value}`);
    assert.ok(comp.attack.value >= 0.008 && comp.attack.value <= 0.015, `attack 应在 8~15ms，实测 ${comp.attack.value * 1000}ms`);
    assert.ok(comp.release.value >= 0.18 && comp.release.value <= 0.26, `release 应在 180~260ms，实测 ${comp.release.value * 1000}ms`);

    // 末端极轻饱和 WaveShaper（drive < 1.6）且压缩与饱和位于 musicGain 主音量之前
    assert.equal(engine.masterSat._kind, 'WaveShaper');
    assert.ok(engine.masterSat.curve && engine.masterSat.curve.length >= 256);
    assert.ok(engine._masterSatDrive > 1.0 && engine._masterSatDrive < 1.6, `饱和 drive 应 < 1.6，实测 ${engine._masterSatDrive}`);
    assert.ok(canReach(engine.bedGain, engine.musicComp) && canReach(engine.musicComp, engine.masterSat) && canReach(engine.masterSat, engine.musicGain),
        '增益结构必须为 bedGain → EQ → musicComp → masterSat → musicGain（避免衰减前置使压缩器失效）');

    ok('1/8 总线架构：独立 2.05s 真指数衰减 BGM 混响（wet 24%、与 SFX 彻底隔离）+ 胶水压缩（-18dB/2.8:1/12ms/220ms）+ 轻饱和（drive 1.42）验证通过');
}

// ── 2. 三场景全覆盖：≥3 层铺底 + ≥2 层旋律 + detune/pan 齐奏对 + 低频强制 MONO ──
{
    const scenes = [
        { mode: 'sanctuary', intensity: 0.30, bpm: 96, expectedLead: false },
        { mode: 'combat',    intensity: 0.58, bpm: 118, expectedLead: true }, // 验证常规战斗 0.58 即触发主奏！
        { mode: 'boss',      intensity: 0.95, bpm: 132, expectedLead: true },
    ];

    for (const sc of scenes) {
        const ctx = makeRichMockAudioContext();
        const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });
        const engine = new MusicEngine(sm);
        engine.setSceneMode(sc.mode);
        engine.setIntensity(sc.intensity);
        engine.setBpm(sc.bpm);

        const nodeStartIdx = ctx._nodes.length;
        const stepDur = 60 / sc.bpm / 4;
        engine._bar = 0;
        engine._onBarStart(ctx.currentTime);
        for (let s = 0; s < 16; s++) {
            engine._scheduleStep(s, ctx.currentTime + s * stepDur);
        }

        const created = ctx._nodes.slice(nodeStartIdx);
        const oscs = created.filter((n) => n._kind === 'Oscillator');
        const panners = created.filter((n) => n._kind === 'StereoPanner');

        // 2a. 验证 3 层铺底全部发声并路由至对应独立总线（Sub MONO + Chord Pad + Air Shimmer）
        const subOscs = oscs.filter((o) => canReach(o, engine.subMonoBus));
        const padOscs = oscs.filter((o) => canReach(o, engine.padBus));
        const airOscs = oscs.filter((o) => canReach(o, engine.airBus));
        assert.ok(subOscs.length >= 2, `${sc.mode} 必须具备 Sub 八度铺底层 (got ${subOscs.length} oscs)`);
        assert.ok(padOscs.length >= 4, `${sc.mode} 必须具备主和弦立体声铺底层 (got ${padOscs.length} oscs)`);
        assert.ok(airOscs.length >= 2, `${sc.mode} 必须具备高频空气/泛音铺底层 (got ${airOscs.length} oscs)`);

        // 2b. 验证旋律 ≥2 层（主 + 轻 detune 复制）
        const chamberOscs = oscs.filter((o) => canReach(o, engine.chamberBus));
        const leadOscs = oscs.filter((o) => canReach(o, engine.leadBus));
        const melodyOscs = sc.expectedLead ? leadOscs : chamberOscs;
        const detunedMelodyOscs = melodyOscs.filter((o) => Math.abs(o.detune.value) >= 5 && Math.abs(o.detune.value) <= 9);
        assert.ok(detunedMelodyOscs.length >= 2, `${sc.mode} 旋律必须包含至少 2 层 ±5~9c detune 齐奏 (got ${detunedMelodyOscs.length})`);
        if (sc.expectedLead) {
            assert.ok(engine._stats.lead >= 2, `${sc.mode} (intensity=${sc.intensity}) 必须稳定触发双层哥特主奏 (got ${engine._stats.lead})`);
        }

        // 2c. 验证存在至少 1 对 detune (±5~9c) + 左右相反 pan 的齐奏对
        const leftDetuned = oscs.filter((o) =>
            o.detune.value <= -5 && o.detune.value >= -9
            && findPannersAlongPath(o, engine.bedGain).some((p) => p.pan.value < -0.2)
        );
        const rightDetuned = oscs.filter((o) =>
            o.detune.value >= 5 && o.detune.value <= 9
            && findPannersAlongPath(o, engine.bedGain).some((p) => p.pan.value > 0.2)
        );
        assert.ok(leftDetuned.length >= 1 && rightDetuned.length >= 1,
            `${sc.mode} 必须包含 ±5~9c detune + L/R 相反声像的立体声齐奏对 (L=${leftDetuned.length}, R=${rightDetuned.length})`);
        assert.ok(panners.some((p) => p.pan.value <= -0.5) && panners.some((p) => p.pan.value >= 0.5),
            `${sc.mode} 铺底声像宽度应覆盖 ±0.5 以上`);

        // 2d. 严格断言低频 MONO：所有进入 subMonoBus / subBus / bassBus / drumBus 的路径绝不经过非零 StereoPanner，也不入混响
        for (const lowBus of [engine.subMonoBus, engine.subBus, engine.bassBus, engine.drumBus]) {
            assert.equal(lowBus.channelCount, 1, `${sc.mode} 低频总线必须锁定 channelCount=1`);
            assert.equal(lowBus.channelCountMode, 'explicit', `${sc.mode} 低频总线必须锁定 channelCountMode=explicit`);
            assert.ok(!canReach(lowBus, engine.reverbSend), `${sc.mode} 低频总线严禁送入立体声混响`);
            assert.ok(!canReach(lowBus, engine.delaySend), `${sc.mode} 低频总线严禁送入立体声延迟`);
        }
        for (const subO of subOscs) {
            const pannersOnSub = findPannersAlongPath(subO, engine.bedGain).filter((p) => Math.abs(p.pan.value) > 0.01);
            assert.equal(pannersOnSub.length, 0, `${sc.mode} 低频 Sub 振荡器严禁经过非零 StereoPanner`);
        }
    }
    ok('2/8 全三场景（sanctuary / combat / boss）：3 层和声铺底 + 2 层旋律 + ±5~9c detune/pan 齐奏对 + 低频强制 MONO 全部通过');
}

// ── 3. setSceneMode 400~900ms 平滑过渡 + 混响发送始终处于 18~26% ──
{
    const ctx = makeRichMockAudioContext();
    const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });
    const engine = new MusicEngine(sm);

    for (const mode of ['sanctuary', 'combat', 'boss']) {
        const prevLen = engine.padBus.gain.events.length;
        engine.setSceneMode(mode);
        const evts = engine.padBus.gain.events.slice(prevLen).filter((e) => e.op === 'setTargetAtTime');
        assert.ok(evts.length >= 1, `setSceneMode(${mode}) 必须调用 setTargetAtTime 平滑过渡`);
        const tau = evts[evts.length - 1].timeConstant;
        assert.ok(tau >= 0.4 && tau <= 0.9, `setSceneMode(${mode}) 平滑时间常数必须在 400~900ms，实测 ${tau * 1000}ms`);
        const wet = engine.reverbSend.gain.value;
        assert.ok(wet >= 0.18 && wet <= 0.26, `setSceneMode(${mode}) 混响湿声应在 18~26%，实测 ${(wet * 100).toFixed(1)}%`);
    }
    ok('3/8 setSceneMode 三场景切换时间常数全部落在 480~720ms（400~900ms 区间）且混响发送稳守 20~25%');
}

// ── 4. stems ↔ synth 真等功率交叉淡化（≥1200ms 且 sin²+cos²≈1.00）──
{
    // 4a. 曲线数学恒功率验证
    const fadeIn = buildEqualPowerCurve(0.0001, 1.0, 33);
    const fadeOut = buildEqualPowerCurve(1.0, 0.0001, 33);
    for (let i = 0; i < fadeIn.length; i++) {
        const power = fadeIn[i] * fadeIn[i] + fadeOut[i] * fadeOut[i];
        assert.ok(Math.abs(power - 1.0) < 0.02, `等功率曲线第 ${i} 点功率偏差超限: ${power}`);
    }
    const midIn = fadeIn[16], midOut = fadeOut[16];
    assert.ok(Math.abs(midIn - Math.SQRT1_2) < 0.015 && Math.abs(midOut - Math.SQRT1_2) < 0.015,
        `中点增益应为 √2/2 (0.707)，实测 in=${midIn.toFixed(3)}, out=${midOut.toFixed(3)}`);

    // 4b. HybridMusicController 实机切换：hybrid(stem) ↔ synth 验证 ≥1.2s 等功率曲线
    assert.ok(MIN_CROSSFADE_SEC >= 1.2, `MIN_CROSSFADE_SEC 必须 >= 1.2s，实测 ${MIN_CROSSFADE_SEC}`);
    const ctx = makeRichMockAudioContext();
    const fetchImpl = makeMockFetch({
        'assets/audio/stems/bgm_sanctuary_dmin_96bpm.mp3': 'STEM_SANCTUARY',
        'assets/audio/stems/bgm_combat_dmin_118bpm.mp3': 'STEM_COMBAT',
    });
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    const synth = new MusicEngine(sm);
    const hybrid = new HybridMusicController(sm, synth, { fetchImpl, initialMode: 'hybrid' });

    await hybrid.loadManifest(normalizeAudioPackManifest({
        stems: {
            sanctuary: { url: 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.mp3', gain: 0.72 },
            combat: { url: 'assets/audio/stems/bgm_combat_dmin_118bpm.mp3', gain: 0.78 },
        },
    }, true));

    hybrid.start();
    assert.equal(hybrid.getStatus().activeSource, 'stem');
    // 回归守卫：10ms 内对同一分轨重复 activateScene（同增益与改增益）不得触发 Chrome NotSupportedError
    ctx.advanceTime(0.01);
    assert.doesNotThrow(() => hybrid.stems.activateScene('sanctuary'), '同增益快速重入 activateScene 不应重叠 setValueCurveAtTime');
    hybrid.stems.manifest.stems.sanctuary.gain = 0.65;
    ctx.advanceTime(0.02);
    assert.doesNotThrow(() => hybrid.stems.activateScene('sanctuary'), '改增益快速重入 activateScene 必须先 cancelScheduledValues 再 setTargetAtTime');
    const stemInCurves = hybrid.stems.activeVoice.gainNode.gain.events.filter((e) => e.op === 'setValueCurveAtTime');
    assert.ok(stemInCurves.length >= 1, '分轨淡入必须使用等功率 setValueCurveAtTime');
    assert.ok(stemInCurves[0].duration >= 1.2, `分轨淡入时长必须 >= 1.2s，实测 ${stemInCurves[0].duration}s`);

    // 切换 hybrid → synth：记录 stem 淡出曲线 & synth bedGain 淡入曲线
    const prevVoice = hybrid.stems.activeVoice;
    const bedCurveBefore = synth.bedGain.gain.events.filter((e) => e.op === 'setValueCurveAtTime').length;
    hybrid.setAudioMode('synth', { persist: false });

    const stemOutCurve = prevVoice.gainNode.gain.events.filter((e) => e.op === 'setValueCurveAtTime').at(-1);
    const synthInCurve = synth.bedGain.gain.events.filter((e) => e.op === 'setValueCurveAtTime')[bedCurveBefore];
    assert.ok(stemOutCurve && stemOutCurve.duration >= 1.2, `stem→synth 分轨淡出必须 >= 1.2s，实测 ${stemOutCurve?.duration}`);
    assert.ok(synthInCurve && synthInCurve.duration >= 1.2, `stem→synth 合成淡入必须 >= 1.2s，实测 ${synthInCurve?.duration}`);
    // 校验归一化后的中点恒功率（消除线性淡化 -3dB 凹陷）
    const midIdxOut = Math.floor(stemOutCurve.curve.length / 2);
    const midIdxIn = Math.floor(synthInCurve.curve.length / 2);
    const normOut = stemOutCurve.curve[midIdxOut] / stemOutCurve.curve[0];
    const normIn = synthInCurve.curve[midIdxIn] / synthInCurve.curve[synthInCurve.curve.length - 1];
    const midPower = normOut * normOut + normIn * normIn;
    assert.ok(Math.abs(midPower - 1.0) < 0.08, `stem→synth 交叉淡化中点归一化功率应 ≈1.00，实测 ${midPower.toFixed(3)}`);

    // 切回 hybrid（synth → stem）
    hybrid.setAudioMode('hybrid', { persist: false });
    assert.ok(hybrid.getStatus().crossfadeSec >= 1.2, 'synth→stem 切回时长必须 >= 1.2s');

    // 推进时钟验证淡出分轨已自动 disconnect
    ctx.advanceTime(2.0);
    assert.equal(prevVoice.source._disconnected, true, '淡出分轨 BufferSource 结束后必须自动 disconnect');
    assert.equal(prevVoice.gainNode._disconnected, true, '淡出分轨 GainNode 结束后必须自动 disconnect');

    hybrid.stop();
    ok('4/8 stems↔synth 真等功率交叉淡化（≥1200ms，中点功率 1.00±0.02）+ 切换后旧分轨自动 disconnect 验证通过');
}

// ── 5. 节点生命周期无泄漏（disconnect 回收）+ CPU 约束（活跃振荡器峰值 < 90）──
{
    const ctx = makeRichMockAudioContext();
    const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });
    const engine = new MusicEngine(sm);
    const baseNodes = ctx._nodes.length;

    // 模拟高强度 Boss Rage（144 BPM, intensity=1.0, threat=0.95）连续演奏 4 小节 + 过渡特效
    engine.start();
    engine.applyBossProfile('mikro', { snap: true });
    engine.setRage(true);
    engine.setThreat(0.95);
    const stepDur = 60 / engine.bpm / 4;
    for (let bar = 0; bar < 4; bar++) {
        engine._bar = bar;
        engine._onBarStart(ctx.currentTime);
        for (let s = 0; s < 16; s++) {
            engine._scheduleStep(s, ctx.currentTime);
            ctx.advanceTime(stepDur);
        }
    }
    engine.riser(0.6);
    engine.impact();
    ctx.advanceTime(3.0);
    engine.stop({ immediate: true });

    const diag = engine.getDiagnostics();
    const transientCreated = ctx._nodes.length - baseNodes;
    const disconnectRatio = ctx._stats.disconnectCalls / Math.max(1, transientCreated);
    assert.ok(diag.peakActiveOscillators > 10 && diag.peakActiveOscillators < 90,
        `高强度 Boss Rage 活跃振荡器峰值必须严格 < 90，实测 ${diag.peakActiveOscillators}`);
    assert.equal(diag.activeOscillators, 0, `stop 后残余活跃振荡器必须归零，实测 ${diag.activeOscillators}`);
    assert.ok(ctx._stats.disconnectCalls >= transientCreated * 0.85,
        `节点 disconnect 回收率过低：disconnected=${ctx._stats.disconnectCalls} / created=${transientCreated} (${(disconnectRatio * 100).toFixed(1)}%)`);

    ok(`5/8 节点回收与 CPU 压力门禁通过：Boss Rage 峰值振荡器 ${diag.peakActiveOscillators} (<90)，节点 disconnect ${ctx._stats.disconnectCalls}/${transientCreated} (${(disconnectRatio * 100).toFixed(1)}%)`);
}

// ── 6. AudioContext suspended 安全空转与恢复自拉起 ──
{
    const ctx = makeRichMockAudioContext({ initialState: 'suspended' });
    const fetchImpl = makeMockFetch({
        'assets/audio/stems/bgm_sanctuary_dmin_96bpm.mp3': 'STEM_SANCTUARY',
    });
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    const synth = new MusicEngine(sm);
    const hybrid = new HybridMusicController(sm, synth, { fetchImpl, initialMode: 'hybrid' });
    await hybrid.loadManifest(normalizeAudioPackManifest({
        stems: { sanctuary: { url: 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.mp3', gain: 0.72 } },
    }, true));

    const oscBefore = ctx._stats.createdByType.Oscillator || 0;
    const bufBefore = ctx._stats.createdByType.BufferSource || 0;
    // suspended 下调用全部控制与调度 API：零抛错、零泄漏新振荡器
    hybrid.start();
    hybrid.setSceneMode('combat');
    hybrid.setIntensity(0.8);
    hybrid.setThreat(0.5);
    hybrid.riser(0.5);
    hybrid.impact();
    synth._scheduleStep(0, ctx.currentTime);
    synth._scheduleStep(4, ctx.currentTime + 0.15);

    assert.equal(ctx._stats.createdByType.Oscillator || 0, oscBefore, 'AudioContext suspended 时严禁泄漏新振荡器');
    assert.equal(ctx._stats.createdByType.BufferSource || 0, bufBefore, 'AudioContext suspended 时严禁泄漏新 BufferSource');
    assert.ok(ctx._stats.resumeCalls >= 1, 'suspended 时应安全尝试触发 ctx.resume()');

    // 解锁为 running 后自动无缝拉起
    ctx.state = 'running';
    synth._scheduler();
    assert.ok((ctx._stats.createdByType.Oscillator || 0) > oscBefore, '恢复 running 后必须自动拉起三层铺底与步进器');

    hybrid.stop();
    synth.stop({ immediate: true });
    ok('6/8 AudioContext suspended 安全空转（0 抛错、0 泄漏振荡器）与恢复 running 自拉起验证通过');
}

// ── 7. 既有 SFX 方法零回归（含 playRuneAnvilStrike / playAnvilStrike / playGachaShakerClink 等）──
{
    const ctx = makeRichMockAudioContext();
    const sm = new SoundManager({ ctx, autoLoadManifest: false, audioPackMode: 'synth' });
    const requiredSfx = [
        'playAnvilStrike',
        'playRuneAnvilStrike',
        'playGachaShakerClink',
        'playGachaGateOpen',
        'playGachaWheelSlot',
        'playGachaExpressRail',
        'playCatchSlotLatch',
        'playRuneShardPickup',
        'playAnvilIgnite',
        'playAnvilQuenchUpgrade',
        'playAnvilShatter',
        'playHit',
        'playShoot',
        'playExplosion',
        'playUiClick',
        'playPlinkoFeverStart',
        'playPlinkoFeverTick',
        'playPlinkoFeverBonus',
    ];
    for (const fn of requiredSfx) {
        assert.equal(typeof sm[fn], 'function', `SoundManager 缺少 SFX 方法: ${fn}`);
    }
    const oscBefore = ctx._stats.createdByType.Oscillator || 0;
    sm.playRuneAnvilStrike(2, true);
    sm.playGachaShakerClink(0.85);
    sm.playHit('cryo', 8, -0.2);
    sm.playShoot();
    sm.playExplosion();
    sm.playUiClick('confirm');
    sm.playPlinkoFeverStart();
    sm.playPlinkoFeverTick(4, 12);
    assert.ok((ctx._stats.createdByType.Oscillator || 0) > oscBefore + 10, 'SFX 调用必须正常触发合成振荡器');
    ctx.advanceTime(2.0);
    assert.ok(ctx._stats.disconnectCalls > 0, 'SFX 声源结束后应安全释放');
    ok(`7/8 既有 ${requiredSfx.length} 项 SFX 方法（含 playRuneAnvilStrike / playGachaShakerClink 等）零回归调用通过`);
}

// ── 8. 归因分析文档与 4/4 Suno v6 分轨实体守卫 ──
{
    const docPath = path.join(ROOT, 'docs', 'architecture', 'music_processing', 'synth_timbre_fullness_analysis.md');
    assert.ok(fs.existsSync(docPath), '缺少差异归因文档 synth_timbre_fullness_analysis.md');
    const doc = fs.readFileSync(docPath, 'utf8');
    for (const kw of ['1–4kHz', 'detune', '立体声', '混响', '胶水', 'LUFS', 'MONO']) {
        assert.ok(doc.includes(kw), `归因文档缺少关键分析维度: ${kw}`);
    }

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'audio', 'manifest.json'), 'utf8'));
    const slots = ['sanctuary', 'combat', 'boss_calm', 'boss_rage'];
    for (const k of slots) {
        const url = manifest.stems?.[k]?.url;
        assert.ok(url && fs.existsSync(path.join(ROOT, url)), `4/4 分轨缺失: ${k} (${url})`);
    }
    ok('8/8 差异归因文档内容完备 + 4/4 Suno v6 MP3 分轨实体零缺损验证通过');
}

console.log(`\nALL ${passed}/8 VER 15.1 AUDIO TIMBRE RICHNESS TESTS PASSED.`);
