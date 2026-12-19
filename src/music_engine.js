import { BgmTransport } from './audio/bgm_transport.js';
import { BgmDirector } from './audio/bgm_director.js';
import { BgmMix } from './audio/bgm_mix.js';
import { BIOMES } from './audio/bgm_profiles.js';
import { createBgmSampler } from './audio/bgm_sampler.js';
import { BgmVoiceFactory } from './audio/bgm_voices.js';

/**
 * music_engine.js - 暗黑炼金哥特室内乐与钟表管弦引擎 v3（Ver 15.1 合成织体饱满度追平母带版）
 *
 * Ver 13.5 编曲基线 + Ver 15.1 声学饱满度重构：
 * - 调式与音律：D 和声小调 / D 弗里几亚属调（D2 = 73.42Hz，与 src/audio.js ALCHEMY_SCALE_HZ 同源锁定），
 *   8 小节哥特炼金和声进行：Dm → Dm(add9) → E♭(♭II拿波里) → A7♭9 → Gm → B♭maj7 → E♭/C#dim → A7。
 * - Ver 15.1 核心升级（归因见 docs/architecture/music_processing/synth_timbre_fullness_analysis.md）：
 *   1. 三层持续和声铺底（全场景激活，小节边界丝滑移调）：
 *      - Layer 1: Sub 八度踏板层（D1+D2 → 强制 MONO subMonoBus，杜绝低频相位抵消）
 *      - Layer 2: 立体声失谐和弦铺底（3 和弦音 × ±7c 双音齐奏，L/R pan ±0.64，风箱 LFO 呼吸低通）
 *      - Layer 3: 高频空气与泛音辉光层（+2/+3 八度 ±8c 双音齐奏 pan ±0.74 + 4.2~10.5kHz 丝绒气声）
 *   2. 双层立体声旋律：
 *      - 羽管键琴（±6c 双弦 L/R ±0.36 + 八度偶弦）、玻璃琴（±5.5c 双层 L/R ±0.40）、
 *      - 哥特簧管与教堂钟鸣主奏（±6.5c 双载波 L/R ±0.28，门槛降至 intensity>=0.45 补齐常规战斗主奏）、
 *      - 三音立体声修道院圣咏（-7.5c/0/+7.5c，pan -0.62/0/+0.62，三共振峰 420/960/2450Hz 消除单声道梳状抵消）
 *   3. 专属 BGM 大教堂真指数衰减发送混响（ConvolverNode，2.05s / RT60 1.95s，wet 20~25%，与 SFX 混响完全隔离）
 *   4. 正确增益结构总线胶水链：bedGain/fxBus → 280Hz 清淤 EQ → 2.3kHz 临场 EQ → 6.5kHz 空气架
 *      → DynamicsCompressor(-18dB, ratio 2.8, atk 12ms, rel 220ms) → Makeup(1.36) → WaveShaper(drive 1.42) → musicGain(0.70)
 *   5. 等功率交叉淡化（setBedGain sin/cos 曲线）、setSceneMode 450~750ms 丝滑过渡、
 *      AudioContext suspended 安全空转、全声部 onended 自动 disconnect 防泄漏、活跃振荡器峰值硬限 < 90（上限 84）。
 */

/**
 * 8 小节暗黑炼金和声进行（相对 D2 = 73.42Hz 的半音偏移）
 * D Harmonic Minor / Phrygian Dominant: Dm → Dm(add9) → Eb(bII) → A7b9 → Gm → Bbmaj7 → Eb6/C#dim → A7b9
 */
export const DARK_ALCHEMY_PROGRESSION = [
    {
        name: 'Dm',
        rootSemis: 0,
        chord: [0, 3, 7, 12],
        arp: [0, 7, 12, 15, 19, 15, 12, 7,  0, 7, 12, 14, 15, 12, 7, 3],
        bell: 27, // F4
        cello: [0, null, null, 0, null, null, 7, null, 0, null, null, 3, null, null, 7, null],
    },
    {
        name: 'Dm(add9)',
        rootSemis: 0,
        chord: [0, 2, 3, 7],
        arp: [0, 7, 14, 15, 19, 15, 14, 7,  0, 7, 12, 15, 24, 19, 15, 12],
        bell: 26, // E4
        cello: [0, null, null, 0, null, null, 2, null, 3, null, null, 7, null, null, 0, null],
    },
    {
        name: 'Eb(bII)',
        rootSemis: 1,
        chord: [1, 5, 8, 13],
        arp: [1, 8, 13, 17, 20, 17, 13, 8,  1, 8, 13, 15, 17, 13, 8, 5],
        bell: 29, // G4
        cello: [1, null, null, 1, null, null, 8, null, 1, null, null, 5, null, null, 8, null],
    },
    {
        name: 'A7b9',
        rootSemis: 7,
        chord: [7, 11, 14, 20],
        arp: [7, 11, 14, 19, 20, 19, 14, 11,  7, 11, 17, 19, 23, 19, 17, 11],
        bell: 23, // C#4 (leading tone!)
        cello: [7, null, null, 7, null, null, 11, null, 7, null, null, 10, null, null, 7, null],
    },
    {
        name: 'Gm',
        rootSemis: 5,
        chord: [5, 8, 12, 17],
        arp: [5, 12, 17, 20, 24, 20, 17, 12,  5, 12, 17, 19, 20, 17, 12, 8],
        bell: 32, // Bb4
        cello: [5, null, null, 5, null, null, 12, null, 5, null, null, 8, null, null, 12, null],
    },
    {
        name: 'Bbmaj7',
        rootSemis: 8,
        chord: [8, 12, 15, 19],
        arp: [8, 15, 19, 20, 24, 20, 19, 15,  8, 12, 15, 19, 22, 19, 15, 12],
        bell: 31, // A4
        cello: [8, null, null, 8, null, null, 12, null, 8, null, null, 15, null, null, 12, null],
    },
    {
        name: 'Eb/C#dim',
        rootSemis: 1,
        chord: [1, 5, 8, 11],
        arp: [1, 8, 11, 17, 20, 17, 11, 8,  11, 14, 17, 20, 23, 20, 17, 14],
        bell: 29, // G4
        cello: [1, null, null, 1, null, null, 11, null, 11, null, null, 8, null, null, 7, null],
    },
    {
        name: 'A7b9_cadence',
        rootSemis: 7,
        chord: [7, 11, 14, 17],
        arp: [7, 14, 17, 19, 23, 19, 17, 14,  7, 11, 14, 19, 23, 24, 23, 19],
        bell: 24, // D4 resolution anticipation
        cello: [7, null, 7, null, 10, null, 11, null, 7, null, null, 11, null, 14, 7, null],
    },
];

const DEFAULT_ROOT_HZ = 73.42; // D2 — 与 src/audio.js 炼金谐振音阶 D 和声小调严格同频
const MAX_ACTIVE_OSCILLATORS = 84; // CPU 硬约束：活跃振荡器峰值严格 < 90
const EQUAL_POWER_CURVE_STEPS = 32;

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

/**
 * 构建等功率交叉淡化曲线（sin 淡入 / cos 淡出，中点功率恒为 sin²(π/4)+cos²(π/4) = 1.000）
 */
export function buildEqualPowerCurve(fromVal, toVal, steps = EQUAL_POWER_CURVE_STEPS) {
    const n = Math.max(4, Math.floor(steps) || EQUAL_POWER_CURVE_STEPS);
    const curve = new Float32Array(n);
    const start = Math.max(0.0001, Number(fromVal) || 0.0001);
    const end = Math.max(0.0001, Number(toVal) || 0.0001);
    const rising = end >= start;
    for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const w = rising ? Math.sin(u * Math.PI * 0.5) : (1 - Math.cos(u * Math.PI * 0.5));
        curve[i] = Math.max(0.0001, start + (end - start) * w);
    }
    curve[0] = start;
    curve[n - 1] = end;
    return curve;
}

/**
 * 在 AudioParam 上安排等功率平滑渐变（优先 setValueCurveAtTime，旧 mock 自动降级分段拟合）
 */
function scheduleEqualPowerRamp(param, fromVal, toVal, startTime, durationSec, steps = EQUAL_POWER_CURVE_STEPS) {
    const dur = Math.max(0.04, Number(durationSec) || 0.5);
    const curve = buildEqualPowerCurve(fromVal, toVal, steps);
    try {
        if (typeof param.cancelScheduledValues === 'function') {
            param.cancelScheduledValues(startTime);
        }
        if (typeof param.setValueCurveAtTime === 'function') {
            param.setValueAtTime(curve[0], startTime);
            param.setValueCurveAtTime(curve, startTime, dur);
            return curve;
        }
        param.setValueAtTime(curve[0], startTime);
        const segs = Math.min(16, curve.length - 1);
        for (let i = 1; i <= segs; i++) {
            const idx = Math.round((i / segs) * (curve.length - 1));
            param.linearRampToValueAtTime(curve[idx], startTime + (i / segs) * dur);
        }
    } catch {
        try {
            param.setTargetAtTime(curve[curve.length - 1], startTime, dur * 0.35);
        } catch { /* ignore */ }
    }
    return curve;
}

function forceMonoNode(node) {
    if (!node) return node;
    try {
        if ('channelCount' in node) node.channelCount = 1;
        if ('channelCountMode' in node) node.channelCountMode = 'explicit';
        if ('channelInterpretation' in node) node.channelInterpretation = 'speakers';
    } catch { /* minimal mock fallback */ }
    node._monoLocked = true;
    return node;
}

class MusicEngine {
    /**
     * @param {SoundManager} soundManager - 已初始化的 SoundManager 实例
     */
    constructor(soundManager, {quality='high', seed=12086, offline=false, scoreSeed=12086, textureVersion=2,
        sampler, voiceEngine, fetchImpl, scoreMode='legacy', transitionMode,mixProfile} = {}) {
        this.offline=offline;
        this.sm = soundManager;
        this.ctx = soundManager.ctx;
        this.out = soundManager.bgmGain;

        // ── CPU 约束与节点生命周期追踪（活跃振荡器峰值 < 90 + 全声部自动 disconnect）──
        this._maxActiveOscillators = MAX_ACTIVE_OSCILLATORS;
        this._activeOscCount = 0;
        this._peakActiveOscCount = 0;
        this._activeVoices = new Set();
        this._activeVoiceCleanups = new Set();
        this._cleanupTimers = new Set();
        this._disconnectedCount = 0;

        // ── 合成乐床淡入淡出总线 & 汇流总线（确保增益结构在压缩/饱和之前，且 fxBus 独立于 bedGain）──
        this.bedGain = this.ctx.createGain();
        this.bedGain.gain.value = 1.0;

        this.busSum = this.ctx.createGain();
        this.busSum.gain.value = 1.0;
        this.bedGain.connect(this.busSum);

        // ── 过渡特效总线（riser / downlifter / impact / 迫近警报，独立绕过 bedGain，AI 分轨激活时仍可叠加转场）──
        this.fxBus = this.ctx.createGain();
        this.fxBus.gain.value = 0.85;
        this.fxBus.connect(this.busSum);

        // ── 乐器分总线 ──
        this._bassGain = 0.56;
        this.drumBus    = forceMonoNode(this.ctx.createGain()); this.drumBus.gain.value    = 0.54;
        this.bassBus    = forceMonoNode(this.ctx.createGain()); this.bassBus.gain.value    = this._bassGain;
        this.hatBus     = this.ctx.createGain(); this.hatBus.gain.value     = 0.28; // 钟表擒纵与铁砧
        this.chamberBus = this.ctx.createGain(); this.chamberBus.gain.value = 0.56; // 羽管键琴 + 玻璃琴（立体声）
        this.leadBus    = this.ctx.createGain(); this.leadBus.gain.value    = 0.0;  // 哥特簧管与钟鸣主奏（双层立体声）
        this.droneBus   = this.ctx.createGain(); this.droneBus.gain.value   = 0.30; // 和声圣咏与铺底总控
        this.padBus     = this.ctx.createGain(); this.padBus.gain.value     = 0.38; // Layer 2: 立体声失谐和弦铺底
        this.airBus     = this.ctx.createGain(); this.airBus.gain.value     = 0.24; // Layer 3: 高频空气与泛音辉光层

        // ── 轻度呼吸动态总线（pumpBus）—— 仅在战斗战鼓敲下时产生克制的声场呼吸 ──
        this.pumpBus = this.ctx.createGain(); this.pumpBus.gain.value = 1.0;
        this._pumpDepth = 0.76;
        this.pumpBus.connect(this.bedGain);

        // ── 严格 MONO 低频 Sub 总线（Layer 1 管风琴 Sub 八度 + 弓弦大提琴基频 + 心跳，强制单声道防低频相位抵消）──
        this.subMonoBus = forceMonoNode(this.ctx.createGain());
        this.subMonoBus.gain.value = 0.48;
        this.subMonoBus.connect(this.pumpBus);

        this.subBus = forceMonoNode(this.ctx.createGain());
        this.subBus.gain.value = 0.52;
        this.subBus.connect(this.subMonoBus);

        this.drumBus.connect(this.bedGain);
        this.hatBus.connect(this.bedGain);

        // ════════════ 暗黑炼金声学机架（Ver 15.1 饱满度重构）════════════
        // (1) 弓弦大提琴低音温润饱和与 280Hz 清淤 EQ（严格单声道，不送立体声混响）
        this.bassDrive  = forceMonoNode(this.ctx.createGain()); this.bassDrive.gain.value = 1.05;
        this.bassShaper = forceMonoNode(this.ctx.createWaveShaper());
        this.bassShaper.curve = this._makeSoftClipCurve(1.40);
        this.bassShaper.oversample = '2x';
        this.bassEQ = forceMonoNode(this.ctx.createBiquadFilter());
        this.bassEQ.type = 'peaking';
        this.bassEQ.frequency.value = 280;
        this.bassEQ.Q.value = 1.0;
        this.bassEQ.gain.value = -4.0;
        this.bassBus.connect(this.bassDrive);
        this.bassDrive.connect(this.bassShaper);
        this.bassShaper.connect(this.bassEQ);
        this.bassEQ.connect(this.pumpBus);

        // (2) 炼金石室立体声乒乓回声（附点八分 / 八分乒乓延迟，低通 3800Hz 模拟古石墙吸音）
        this.delaySend = this.ctx.createGain(); this.delaySend.gain.value = 0.22;
        const eighth0 = (60 / 96) / 2;
        const dA = this.ctx.createDelay(1.2); dA.delayTime.value = eighth0;
        const dB = this.ctx.createDelay(1.2); dB.delayTime.value = Math.min(1.1, eighth0 * 1.5);
        this._delayRepeat = this.ctx.createDelay(2.15);
        this._delayRepeat.delayTime.value = dA.delayTime.value + dB.delayTime.value;
        const dfb = this.ctx.createGain(); dfb.gain.value = 0.34;
        const dLP = this.ctx.createBiquadFilter(); dLP.type = 'lowpass'; dLP.frequency.value = 3800;
        const panL = this._createPanner(-0.78);
        const panR = this._createPanner(0.78);
        this._delayA = dA; this._delayB = dB;
        this._feedback=dfb;
        this.delayReturns=[panL,panR];
        this.delaySend.connect(dLP);
        // Keep the taps at A and A+B. A single-exit feedback loop repeats
        // their input every A+B, independent of which panner is pulled first.
        dLP.connect(dA);
        dA.connect(dB);
        dLP.connect(this._delayRepeat);
        this._delayRepeat.connect(dfb);
        dfb.connect(this._delayRepeat);
        dfb.connect(dA);
        dA.connect(panL); dB.connect(panR);
        panL.connect(this.bedGain); panR.connect(this.bedGain);

        this.leadHPF = this.ctx.createBiquadFilter();
        this.leadHPF.type = 'highpass'; this.leadHPF.frequency.value = 140; this.leadHPF.Q.value = 0.7;
        this.leadBus.connect(this.leadHPF);
        this.leadHPF.connect(this.delaySend);
        this.chamberBus.connect(this.delaySend);
        this.hatBus.connect(this.delaySend);

        // (3) 独立 BGM 大教堂真指数衰减卷积混响（2.05s / RT60 1.95s，wet 20~25%，绝不与 SFX 共享发送总线）
        this._reverbDurationSec = 2.05;
        this._reverbRt60Sec = 1.95;
        this.bgmReverb = this._createCathedralReverb(this._reverbDurationSec, this._reverbRt60Sec);
        this.reverb = this.bgmReverb; // 兼容旧属性引用
        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 0.24; // 落在 18~26% 黄金区间
        this._wet = this.reverbSend;       // 兼容旧内部别名
        this.bgmReverb.connect(this.bedGain);

        this._wetHPF = this.ctx.createBiquadFilter();
        this._wetHPF.type = 'highpass'; this._wetHPF.frequency.value = 320;
        this._wetLPF = this.ctx.createBiquadFilter();
        this._wetLPF.type = 'lowpass'; this._wetLPF.frequency.value = 7200;
        this.reverbSend.connect(this._wetHPF);
        this._wetHPF.connect(this._wetLPF);
        this._wetLPF.connect(this.bgmReverb);

        // 干声 + 立体声混响发送路由（仅中高频总线入混响，subMonoBus/bassBus/drumBus 严格不入混响！）
        this.chamberBus.connect(this.bedGain);
        this.chamberBus.connect(this.reverbSend);
        this.leadHPF.connect(this.pumpBus);
        this.leadHPF.connect(this.reverbSend);
        this.droneBus.connect(this.pumpBus);
        this.droneBus.connect(this.reverbSend);
        this.padBus.connect(this.pumpBus);
        this.padBus.connect(this.reverbSend);
        this.airBus.connect(this.bedGain);
        this.airBus.connect(this.reverbSend);
        this.fxBus.connect(this.reverbSend);

        // (4) 总线塑形 EQ + 胶水压缩器 + 极轻模拟饱和（位于 musicGain 主音量之前，确保压缩器持续工作在最佳胶水区间！）
        this.masterEQ = this.ctx.createBiquadFilter();
        this.masterEQ.type = 'peaking';
        this.masterEQ.frequency.value = 280;
        this.masterEQ.Q.value = 1.0;
        this.masterEQ.gain.value = -2.0;

        this.presenceEQ = this.ctx.createBiquadFilter();
        this.presenceEQ.type = 'peaking';
        this.presenceEQ.frequency.value = 2300;
        this.presenceEQ.Q.value = 0.8;
        this.presenceEQ.gain.value = 3.2; // 补齐 1~4kHz 临场与饱满度

        this.airShelf = this.ctx.createBiquadFilter();
        this.airShelf.type = 'highshelf';
        this.airShelf.frequency.value = 6500;
        this.airShelf.gain.value = 2.4; // 补齐 4~16kHz 空气光泽

        this.musicComp = this.ctx.createDynamicsCompressor();
        this.musicComp.threshold.value = -18;  // 精准命中 -18 dB
        this.musicComp.knee.value = 10;
        this.musicComp.ratio.value = 2.8;      // 精准命中 2.5~3
        this.musicComp.attack.value = 0.012;   // 12ms (8~15ms)
        this.musicComp.release.value = 0.22;   // 220ms (180~260ms)

        this.compMakeupGain = this.ctx.createGain();
        this.compMakeupGain.gain.value = 1.36; // +2.67 dB 压缩补偿，拉升感知响度与密度

        this._masterSatDrive = 1.42; // 严格 < 1.6 极轻模拟饱和
        this.masterSat = this.ctx.createWaveShaper();
        this.masterSat.curve = this._makeSoftClipCurve(this._masterSatDrive, true);
        this.masterSat.oversample = '2x';

        // 主音量放在胶水与饱和之后（默认 0.70，与 Suno v6 MP3 分轨到达 bgmGain 的 -14.7~-12.8 LUFS 对齐！）
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.70;

        this.busSum.connect(this.masterEQ);
        this.masterEQ.connect(this.presenceEQ);
        this.presenceEQ.connect(this.airShelf);
        this.airShelf.connect(this.musicComp);
        this.musicComp.connect(this.compMakeupGain);
        this.compMakeupGain.connect(this.masterSat);
        this.masterSat.connect(this.musicGain);

        // ── 节拍 / 场景 / 调式状态 ──
        this.bpm = 96;
        this._bpmTarget = 96;
        this._bpmGlide = 0.06;
        this.rootFreq = DEFAULT_ROOT_HZ; // D2 = 73.42Hz
        this.sceneMode = 'sanctuary';    // 'sanctuary' | 'combat' | 'boss'
        this._lastSceneTransitionSec = 0.72;
        this.intensity = 0.30;
        this.playing = false;
        this._step = 0;
        this._bar = 0;
        this._rootOffset = 0;
        this._nextStepTime = 0;
        this._timer = null;
        this._drone = null;

        this._progression = DARK_ALCHEMY_PROGRESSION;
        this._defaultBassPatterns = DARK_ALCHEMY_PROGRESSION.map((b) => b.cello);
        this._bassPatterns = this._defaultBassPatterns;
        this._activePattern = this._bassPatterns[0];
        this._defaultRootCycle = [0, 0, 1, 7, 5, 8, 1, 7];
        this._rootCycle = this._defaultRootCycle;
        this._defaultLeadNotes = [24, 27, 25, 23, 29, 31, 27, 23]; // D4/F4/Eb4/C#4/G4/A4/F4/C#4
        this._leadNotes = this._defaultLeadNotes;
        this._leadDriveCurve = this._makeSoftClipCurve(1.48, true);

        // ── Boss profile 兼容层 ──
        this.profile = null;
        this.bossId = null;
        this.section = 'calm';
        this._padChord = [0, 3, 7, 12];
        this._bassFill = 'auto';
        this._sig = {};
        this._drumShaker = true;
        this._drumTom = false;
        this._kickHalf = false;
        this._allowLead = true;
        this._allowOoh = true;
        this._driftCycle = null;
        this._fxCycleDeg = null;
        this._fxCycleIdx = 0;

        // ── 威胁/逼近轴 ──
        this.threat = 0;
        this._baseIntensity = 0.30;
        this._threatZone = 'safe';
        this._approach = null;
        this._threatToBoss = true;

        // ── 可观测声部计数器（供调试与自动化回归验收）──
        this._stats = {
            kicks: 0,
            harpsichord: 0,
            glassHarmonica: 0,
            bass: 0,
            choir: 0,
            lead: 0,
            clockTicks: 0,
            anvil: 0,
            padLayers: 0,
            airShimmer: 0,
        };
        // The controller borrows this graph. Never disconnect the shared manager's outputs.
        this.fixedNodes=new Set([dLP,panL,panR,...Object.values(this).filter(node=>
            node!==this.out && node!==this.ctx && typeof node?.disconnect==='function')]);
        this.transport=new BgmTransport(this.ctx);
        this.mix=new BgmMix(this.ctx,{destination:this.out,engine:this,quality,
            mixProfile:mixProfile ?? new URLSearchParams(globalThis.location?.search).get('bgmMix')});
        this.ownsSampler = !sampler;
        this.sampler = sampler ?? createBgmSampler(this.ctx,{quality,engine:voiceEngine,fetchImpl});
        this.voices=new BgmVoiceFactory(this.ctx,{buses:this.mix,quality,seed,offline,sampler:this.sampler});
        this.unsubscribeBank = this.sampler.subscribe(status =>
            this.mix.setSampleBalance(status.loaded > 0 && this.getVoiceEngine()==='sample'));
        if (sampler) this.setVoiceEngine(voiceEngine ?? sampler.getEngine());
        this.director=new BgmDirector({transport:this.transport,mix:this.mix,
            voices:this.voices,progression:this._progression});
        this.director.setScoreSeed(scoreSeed);
        this.director.setTextureVersion(textureVersion);
        if (scoreMode!=='legacy' || transitionMode) this.setScoreMode(scoreMode,{transitionMode});
        this.ready=this.mix.ready;
    }

    // ─────────────────────────────────────────────
    //  安全运行态守卫 / 节点追踪 / 立体声工具
    // ─────────────────────────────────────────────

    _isContextSuspended() {
        return !this.ctx || this.disposed || (!this.offline && this.ctx.state === 'suspended');
    }

    _countConcurrentOscsAt(atTime) {
        const refT = Number.isFinite(atTime) ? atTime : (this.ctx ? this.ctx.currentTime : 0);
        const now = this.ctx ? this.ctx.currentTime : 0;
        let concurrent = 0;
        for (const v of Array.from(this._activeVoices)) {
            // 若真实时钟已越过结束时间且宿主未触发 onended，及时兜底清理防泄漏
            if (Number.isFinite(v.stopTime) && now >= v.stopTime + 0.05) {
                v.cleanup();
                continue;
            }
            if (!Number.isFinite(v.stopTime) || v.stopTime > refT) {
                concurrent += v.oscCount;
            }
        }
        return concurrent;
    }

    _canSpawnOscs(count = 1, atTime = null, noise = false, lead = false) {
        if (this.sm.muted || this._isContextSuspended()) return false;
        this._countConcurrentOscsAt(atTime);
        // Compatibility instruments can also run alone, between director notes.
        // Charge a conservative graph bound including optional transient noise.
        const usage = this.voices._usage(atTime ?? this.ctx.currentTime);
        const limits = this.voices.allocator.limits;
        const buffers = Number(noise && !!this.sm.noiseBuffer);
        const nodes = count === 0 ? 4 : Math.max(5 * count, buffers ? 6 : 0);
        // The old bar-at-once entry schedules accompaniment before beat four's lead.
        const reserveLead = !lead && this._allowLead && this.intensity >= 0.45;
        return usage.osc + count + (reserveLead ? 4 : 0) <= limits.osc &&
            usage.nodes + nodes + (reserveLead ? 13 : 0) <= limits.levels.at(-1) &&
            usage.buffers + buffers <= limits.buffers;
    }

    _disconnectNodeList(nodes) {
        if (!Array.isArray(nodes)) return;
        for (const n of nodes) {
            if (!n || typeof n.disconnect !== 'function') continue;
            try {
                n.disconnect();
                this._disconnectedCount++;
            } catch { /* already disconnected */ }
        }
    }

    /**
     * 追踪一组声部节点：按时间窗统计真实并发振荡器峰值，并在结束时自动 disconnect 防泄漏
     */
    _registerVoiceGroup(oscCount, primarySource, allNodes, stopTime = Infinity, startTime = null) {
        const count = Math.max(0, Number(oscCount) || 0);
        const refT = Number.isFinite(startTime) ? startTime : (this.ctx ? this.ctx.currentTime : 0);
        const concurrentBefore = this._countConcurrentOscsAt(refT);
        const concurrentNow = concurrentBefore + count;
        this._activeOscCount = concurrentNow;
        if (concurrentNow > this._peakActiveOscCount) {
            this._peakActiveOscCount = concurrentNow;
        }

        let cleaned = false;
        let timerId = null;
        const sources=allNodes.filter(node=>typeof node?.stop==='function');
        const entry = { oscCount: count, stopTime, cleanup: null, nodes:allNodes, sources };
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            if (timerId) {
                clearTimeout(timerId);
                this._cleanupTimers.delete(timerId);
                timerId = null;
            }
            this._activeVoices.delete(entry);
            this._activeVoiceCleanups.delete(cleanup);
            this._activeOscCount = this._countConcurrentOscsAt(this.ctx ? this.ctx.currentTime : 0);
            for (const source of sources) {
                source.onended=null;
                if (this.ctx.currentTime<stopTime) {
                    try { source.stop(); } catch { /* already ended */ }
                }
            }
            this._disconnectNodeList(allNodes);
        };
        entry.cleanup = cleanup;
        this._activeVoices.add(entry);
        this._activeVoiceCleanups.add(cleanup);
        let remaining=sources.length;
        for (const source of sources) source.onended=()=>{ if (--remaining===0) cleanup(); };
        return cleanup;
    }

    _createPanner(panVal = 0) {
        const p = clamp(Number(panVal) || 0, -1, 1);
        if (typeof this.ctx.createStereoPanner === 'function') {
            try {
                const panner = this.ctx.createStereoPanner();
                panner.pan.value = p;
                return panner;
            } catch { /* fallback below */ }
        }
        const g = this.ctx.createGain();
        g.gain.value = 1.0;
        g._fallbackPan = p;
        return g;
    }

    /**
     * 独立 BGM 大教堂真指数衰减立体声卷积混响 IR（1.6~2.4s，默认 2.05s / RT60 1.95s）
     * 修复旧版 SoundManager._createReverbNode(1.6, 2.3) 指数 10.4 过快截断的问题，且与 SFX 混响彻底隔离
     */
    _createCathedralReverb(durationSec = 2.05, rt60Sec = 1.95) {
        const dur = clamp(Number(durationSec) || 2.05, 1.6, 2.4);
        const rt60 = clamp(Number(rt60Sec) || 1.95, 1.4, 2.35);
        const sampleRate = this.ctx.sampleRate || 44100;
        const length = Math.max(512, Math.floor(sampleRate * dur));
        const impulse = this.ctx.createBuffer(2, length, sampleRate);
        const preDelaySamples = Math.floor(sampleRate * 0.016); // 16ms 教堂预延迟保留瞬态清晰度
        const decayRate = 6.907755 / rt60; // ln(1000) / RT60 → t=rt60 时精确衰减 -60dB

        // 双声道使用独立确定性 PRNG 种子确保左右完全去相关（真实宽阔大教堂立体声尾）
        for (let ch = 0; ch < 2; ch++) {
            const data = impulse.getChannelData(ch);
            let seed = (ch === 0 ? 0x1a2b3c4d : 0x5e6f7a8b) >>> 0;
            let lp = 0;
            for (let i = 0; i < length; i++) {
                if (i < preDelaySamples) {
                    data[i] = 0;
                    continue;
                }
                const tSec = (i - preDelaySamples) / sampleRate;
                const progress = tSec / Math.max(0.01, dur - 0.016);
                const env = Math.exp(-decayRate * tSec);
                // 早期反射清亮（保留 6~7kHz 空气感），后期柔和阻尼变暖
                const alpha = clamp(0.62 * (1 - progress * 0.65), 0.14, 0.62);
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                const white = (seed / 4294967296) * 2 - 1;
                lp = lp + alpha * (white - lp);
                data[i] = lp * env;
            }
        }
        const convolver = this.ctx.createConvolver();
        convolver.buffer = impulse;
        convolver._bgmDedicated = true;
        convolver._irDurationSec = dur;
        convolver._rt60Sec = rt60;
        return convolver;
    }

    getDiagnostics() {
        return {
            sceneMode: this.sceneMode,
            activeOscillators: this._activeOscCount,
            peakActiveOscillators: this._peakActiveOscCount,
            maxActiveOscillators: this._maxActiveOscillators,
            disconnectedNodes: this._disconnectedCount,
            reverbDurationSec: this._reverbDurationSec,
            reverbRt60Sec: this._reverbRt60Sec,
            reverbWetGain: this.reverbSend.gain.value,
            compThreshold: this.musicComp.threshold.value,
            compRatio: this.musicComp.ratio.value,
            compAttack: this.musicComp.attack.value,
            compRelease: this.musicComp.release.value,
            satDrive: this._masterSatDrive,
            lastSceneTransitionSec: this._lastSceneTransitionSec,
            stats: { ...this._stats },
        };
    }

    // ─────────────────────────────────────────────
    //  音高与当前小节和声工具
    // ─────────────────────────────────────────────

    _noteFreq(semis) {
        return this.rootFreq * Math.pow(2, (this._rootOffset + semis) / 12);
    }

    /** 相对于主调 D2（不受 _rootOffset 二次叠加）的绝对音阶音高 */
    _absNoteFreq(semis) {
        return this.rootFreq * Math.pow(2, semis / 12);
    }

    _currentBarSpec() {
        return this._progression[this._bar % this._progression.length];
    }

    /** 是否处于工坊/菜单/选卡静谧圣所状态 */
    _isSanctuary() {
        if (this.profile || this.sceneMode === 'boss') return false;
        if (this.sceneMode === 'sanctuary') return this.intensity <= 0.42 && this.threat < 0.35;
        return this.intensity <= 0.36 && this.threat < 0.25;
    }

    /**
     * 切换场景模式：'sanctuary'（工坊/圣所）| 'combat'（战斗）| 'boss'（Boss 决战）
     * 采用 450~750ms（位于 400~900ms 区间）指数平滑，模拟管弦乐团呼吸般自然过渡
     */
    setSceneMode(mode) {
        const next = (mode === 'combat' || mode === 'boss') ? mode : 'sanctuary';
        if (!this.controlled && this.playing && this.getScoreMode()==='leitmotif')
            return this.requestMusicalScene({scene:next==='boss'?'boss_calm':next});
        this.sceneMode = next;
        if (!this.controlled) this.syncProfile();
        const t = this.ctx.currentTime;
        const tau = next === 'sanctuary' ? 0.72 : (next === 'combat' ? 0.56 : 0.48);
        this._lastSceneTransitionSec = tau;

        if (next === 'sanctuary') {
            this.chamberBus.gain.setTargetAtTime(0.60, t, tau);
            this.droneBus.gain.setTargetAtTime(0.32, t, tau);
            this.padBus.gain.setTargetAtTime(0.40, t, tau);
            this.airBus.gain.setTargetAtTime(0.24, t, tau);
            this.subMonoBus.gain.setTargetAtTime(0.44, t, tau);
            this.drumBus.gain.setTargetAtTime(0.38, t, tau);
            this.leadBus.gain.setTargetAtTime(0.0, t, tau);
            this.reverbSend.gain.setTargetAtTime(0.25, t, tau); // 25% 圣所穹顶混响
        } else if (next === 'combat') {
            this.chamberBus.gain.setTargetAtTime(0.52, t, tau);
            this.droneBus.gain.setTargetAtTime(0.28, t, tau);
            this.padBus.gain.setTargetAtTime(0.36, t, tau);
            this.airBus.gain.setTargetAtTime(0.26, t, tau);
            this.subMonoBus.gain.setTargetAtTime(0.50, t, tau);
            this.drumBus.gain.setTargetAtTime(0.62, t, tau);
            this.leadBus.gain.setTargetAtTime(0.48, t, tau); // 补齐常规战斗主奏
            this.reverbSend.gain.setTargetAtTime(0.20, t, tau); // 20% 紧凑战斗空间
        } else {
            this.chamberBus.gain.setTargetAtTime(0.54, t, tau);
            this.droneBus.gain.setTargetAtTime(0.34, t, tau);
            this.padBus.gain.setTargetAtTime(0.42, t, tau);
            this.airBus.gain.setTargetAtTime(0.28, t, tau);
            this.subMonoBus.gain.setTargetAtTime(0.54, t, tau);
            this.drumBus.gain.setTargetAtTime(0.70, t, tau);
            this.leadBus.gain.setTargetAtTime(0.76, t, tau);
            this.reverbSend.gain.setTargetAtTime(0.23, t, tau); // 23% 史诗殿堂混响
        }

        // 同步平滑调整持续和弦铺底滤波器开合度
        if (this._drone && this._drone.chordFilter) {
            const targetCutoff = next === 'sanctuary' ? 3000 : (next === 'combat' ? 3600 : 4200);
            this._drone.chordFilter.frequency.setTargetAtTime(targetCutoff, t, tau);
        }
    }

    // ─────────────────────────────────────────────
    //  效果器工具
    // ─────────────────────────────────────────────

    _makeSoftClipCurve(k = 1.42, normalize = false) {
        const n = 1024, curve = new Float32Array(n);
        const norm = normalize ? (Math.tanh(k) || 1) : 1;
        for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * 2 - 1;
            curve[i] = Math.tanh(k * x) / norm;
        }
        return curve;
    }

    _syncDelay(landingTime) {
        if (!this._delayA) return;
        const t = landingTime ?? this.ctx.currentTime;
        if (landingTime != null) {
            for (const tap of [this._delayA,this._delayB,this._delayRepeat])
                tap.delayTime.cancelScheduledValues(t);
        }
        const eighth = (60 / this.bpm) / 2;
        const left = Math.min(1.0, eighth);
        const right = Math.min(1.15, eighth * 1.5);
        this._delayA.delayTime.setTargetAtTime(left, t, 0.06);
        this._delayB.delayTime.setTargetAtTime(right, t, 0.06);
        this._delayRepeat.delayTime.setTargetAtTime(left + right, t, 0.06);
    }

    // ─────────────────────────────────────────────
    //  暗黑炼金合成乐器族（Ver 15.1 立体声齐奏 & 三层铺底）
    // ─────────────────────────────────────────────

    /**
     * ① 皮革仪式战鼓 / 定音鼓（强制 MONO 低频，防低频相位抵消）
     */
    playKick(t, gain = 0.85) {
        if (!this._canSpawnOscs(2, t, true)) return;
        this._stats.kicks++;
        const c = this.ctx;
        const nodes = [];

        // 鼓腔基频（D2 附近定音下扫，强制 MONO 入 drumBus）
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(118, t);
        o.frequency.exponentialRampToValueAtTime(44, t + 0.15);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain * 0.88, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(g); g.connect(this.drumBus);
        o.start(t); o.stop(t + 0.30);
        nodes.push(o, g);

        // 鼓膜非谐泛音（1.58× 三角波，模拟羊皮框架鼓共振）
        const skin = c.createOscillator(), sg = c.createGain();
        skin.type = 'triangle';
        skin.frequency.setValueAtTime(186, t);
        skin.frequency.exponentialRampToValueAtTime(73.42, t + 0.09);
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.linearRampToValueAtTime(gain * 0.24, t + 0.004);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        skin.connect(sg); sg.connect(this.drumBus);
        skin.start(t); skin.stop(t + 0.13);
        nodes.push(skin, sg);

        // 皮槌敲击低频气团（带通 260Hz，零刺耳电子 click）
        if (this.sm.noiseBuffer) {
            const n = c.createBufferSource(); n.buffer = this.sm.noiseBuffer;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 1.4;
            const ng = c.createGain();
            ng.gain.setValueAtTime(0.0001, t);
            ng.gain.linearRampToValueAtTime(gain * 0.22, t + 0.003);
            ng.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
            n.connect(bp); bp.connect(ng); ng.connect(this.drumBus);
            n.start(t); n.stop(t + 0.05);
            nodes.push(n, bp, ng);
        }

        this._registerVoiceGroup(2, o, nodes, t + 0.30, t);
    }

    /**
     * ② 炼金羽管键琴 / 鲁特古琴拨弦（Ver 15.1：±6c 立体声双弦齐奏 + 八度偶弦 + 木质琴箱共鸣）
     */
    playHarpsichordPluck(t, freq, gain = 0.28, dur = 0.38) {
        if (!this._canSpawnOscs(3, t, true)) return;
        this._stats.harpsichord++;
        const c = this.ctx;
        const oL = c.createOscillator(), oR = c.createOscillator(), oOct = c.createOscillator();
        const filtL = c.createBiquadFilter(), filtR = c.createBiquadFilter();
        const body = c.createBiquadFilter();
        const gOct = c.createGain(), gL = c.createGain(), gR = c.createGain(), outG = c.createGain();
        const panL = this._createPanner(-0.36);
        const panR = this._createPanner(0.36);
        const nodes = [oL, oR, oOct, filtL, filtR, body, gOct, gL, gR, outG, panL, panR];

        // 双主弦 ±6 cent 齐奏 + 左右声像分离制造古键琴真实琴身宽度
        oL.type = 'sawtooth';
        oR.type = 'sawtooth';
        oOct.type = 'triangle';
        oL.frequency.setValueAtTime(freq, t);
        oL.detune.setValueAtTime(-6, t);
        oR.frequency.setValueAtTime(freq, t);
        oR.detune.setValueAtTime(6, t);
        oOct.frequency.setValueAtTime(freq * 2.0, t);
        oOct.detune.setValueAtTime(4, t);

        gOct.gain.value = 0.38;
        gL.gain.value = 0.62;
        gR.gain.value = 0.62;

        const openCut = Math.min(6200, freq * 8.0);
        const closeCut = Math.max(460, freq * 2.2);
        const sweepDur = Math.min(0.24, dur * 0.72);
        for (const f of [filtL, filtR]) {
            f.type = 'lowpass';
            f.Q.value = 2.0;
            f.frequency.setValueAtTime(openCut, t);
            f.frequency.exponentialRampToValueAtTime(closeCut, t + sweepDur);
        }

        // 琴箱木质共鸣峰（880Hz + 清晰临场）
        body.type = 'peaking';
        body.frequency.value = 880;
        body.Q.value = 1.4;
        body.gain.value = 3.2;

        outG.gain.setValueAtTime(0.0001, t);
        outG.gain.linearRampToValueAtTime(gain, t + 0.004);
        outG.gain.exponentialRampToValueAtTime(gain * 0.30, t + 0.09);
        outG.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        oL.connect(filtL); filtL.connect(gL); gL.connect(panL); panL.connect(body);
        oR.connect(filtR); oOct.connect(gOct); gOct.connect(filtR);
        filtR.connect(gR); gR.connect(panR); panR.connect(body);
        body.connect(outG); outG.connect(this.chamberBus);

        const stopAt = t + dur + 0.04;
        oL.start(t); oR.start(t); oOct.start(t);
        oL.stop(stopAt); oR.stop(stopAt); oOct.stop(stopAt);

        // 拨片细微木击瞬态（3.2kHz 临场质感）
        if (this.sm.noiseBuffer) {
            const p = c.createBufferSource(); p.buffer = this.sm.noiseBuffer;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 2.4;
            const pg = c.createGain();
            pg.gain.setValueAtTime(0.0001, t);
            pg.gain.linearRampToValueAtTime(gain * 0.16, t + 0.0015);
            pg.gain.exponentialRampToValueAtTime(0.0005, t + 0.013);
            p.connect(bp); bp.connect(pg); pg.connect(this.chamberBus);
            p.start(t); p.stop(t + 0.02);
            nodes.push(p, bp, pg);
        }

        this._registerVoiceGroup(3, oL, nodes, stopAt, t);
    }

    /**
     * ③ 幽邃玻璃琴（Ver 15.1：双层 ±5.5c 立体声旋律齐奏 + 晶莹 2×/3× 泛音 + 3.4Hz 呼吸颤音）
     */
    playGlassHarmonica(t, freq, dur = 1.45, gain = 0.20) {
        if (!this._canSpawnOscs(5, t)) return;
        this._stats.glassHarmonica++;
        const c = this.ctx;
        const oL = c.createOscillator(), oR = c.createOscillator();
        const o2 = c.createOscillator(), o3 = c.createOscillator();
        const vib = c.createOscillator(), vibG = c.createGain();
        const gL = c.createGain(), gR = c.createGain(), g2 = c.createGain(), g3 = c.createGain();
        const panL = this._createPanner(-0.40), panR = this._createPanner(0.40);
        const outG = c.createGain();
        const nodes = [oL, oR, o2, o3, vib, vibG, gL, gR, g2, g3, panL, panR, outG];

        // 双旋律层：主声部 (-5.5c, pan -0.40) + 轻 detune 复制层 (+5.5c, pan +0.40)
        oL.type = 'sine'; oL.frequency.setValueAtTime(freq, t); oL.detune.setValueAtTime(-5.5, t);
        oR.type = 'sine'; oR.frequency.setValueAtTime(freq, t); oR.detune.setValueAtTime(5.5, t);
        o2.type = 'sine'; o2.frequency.setValueAtTime(freq * 2.0, t); o2.detune.setValueAtTime(-5, t);
        o3.type = 'sine'; o3.frequency.setValueAtTime(freq * 3.0, t); o3.detune.setValueAtTime(6, t);

        gL.gain.value = 0.72; gR.gain.value = 0.72;
        g2.gain.value = 0.34; g3.gain.value = 0.14;

        vib.type = 'sine'; vib.frequency.value = 3.4;
        vibG.gain.value = freq * 0.0045;
        vib.connect(vibG); vibG.connect(oL.frequency); vibG.connect(oR.frequency);

        const attack = Math.min(0.22, dur * 0.25);
        outG.gain.setValueAtTime(0.0001, t);
        outG.gain.linearRampToValueAtTime(gain, t + attack);
        outG.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        oL.connect(gL); gL.connect(panL); panL.connect(outG);
        oR.connect(gR); gR.connect(panR); panR.connect(outG);
        o2.connect(g2); g2.connect(panL);
        o3.connect(g3); g3.connect(panR);
        outG.connect(this.chamberBus);

        const stopAt = t + dur + 0.06;
        oL.start(t); oR.start(t); o2.start(t); o3.start(t); vib.start(t);
        oL.stop(stopAt); oR.stop(stopAt); o2.stop(stopAt); o3.stop(stopAt); vib.stop(stopAt);

        this._registerVoiceGroup(5, oL, nodes, stopAt, t);
    }

    /**
     * ④ 暗黑弓弦大提琴低音（严格 MONO，sub 基频直入 subBus，弓弦泛音直入 bassBus）
     */
    playBass(t, freq, dur = 0.26) {
        if (!this._canSpawnOscs(3, t)) return;
        this._stats.bass++;
        const c = this.ctx;
        const safeDur = Math.max(0.16, dur);
        const nodes = [];

        // ① 干净低音提琴基频（强制 MONO，绕过失真进 subBus → subMonoBus）
        const sub = c.createOscillator(), subG = c.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq, t);
        subG.gain.setValueAtTime(0.0001, t);
        subG.gain.linearRampToValueAtTime(0.62, t + 0.012);
        subG.gain.exponentialRampToValueAtTime(0.001, t + safeDur);
        sub.connect(subG); subG.connect(this.subBus);
        sub.start(t); sub.stop(t + safeDur + 0.03);
        nodes.push(sub, subG);

        // ② 弓弦大提琴泛音层（sawtooth + triangle 八度微失谐 6 cents → 温润共鸣低通，保持低频 MONO 凝聚）
        const oA = c.createOscillator(), oB = c.createOscillator();
        const hp = c.createBiquadFilter(), f = c.createBiquadFilter(), g = c.createGain();
        oA.type = 'sawtooth'; oB.type = 'triangle';
        oA.frequency.setValueAtTime(freq, t);
        oB.frequency.setValueAtTime(freq * 2, t); oB.detune.setValueAtTime(6, t);

        hp.type = 'highpass'; hp.frequency.value = 95;
        f.type = 'lowpass'; f.Q.value = 1.9;
        const peak = 520 + this.intensity * 760;
        f.frequency.setValueAtTime(peak, t);
        f.frequency.exponentialRampToValueAtTime(190, t + safeDur * 0.85);

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.46, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.001, t + safeDur);

        oA.connect(hp); oB.connect(hp); hp.connect(f); f.connect(g); g.connect(this.bassBus);
        const stopAt = t + safeDur + 0.04;
        oA.start(t); oB.start(t); oA.stop(stopAt); oB.stop(stopAt);
        nodes.push(oA, oB, hp, f, g);

        this._registerVoiceGroup(3, oA, nodes, stopAt, t);
    }

    /** 轻度声场呼吸（仅在战鼓敲响时微压 pumpBus） */
    duck(t) {
        if (this._isContextSuspended()) return;
        const p = this.pumpBus.gain;
        const beat = 60 / this.bpm;
        p.cancelScheduledValues(t);
        p.setValueAtTime(this._pumpDepth, t);
        p.setTargetAtTime(1.0, t, beat * 0.16);
    }

    /**
     * ⑤ 黄铜钟表擒纵滴答（左右交替微声像 ±0.36，清脆点染 2.8~5.4kHz 空气感）
     */
    playHat(t, open = false, gain = 0.45) {
        if (!this._canSpawnOscs(1, t, true)) return;
        this._stats.clockTicks++;
        const c = this.ctx;
        const tickFreq = open ? 3680 : 2840;
        const pan = this._createPanner(open ? 0.36 : -0.36);
        const o = c.createOscillator(), og = c.createGain();
        const nodes = [o, og, pan];

        o.type = 'triangle';
        o.frequency.setValueAtTime(tickFreq, t);
        o.frequency.exponentialRampToValueAtTime(tickFreq * 0.72, t + 0.018);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(gain * 0.28, t + 0.0015);
        og.gain.exponentialRampToValueAtTime(0.0005, t + 0.024);
        o.connect(og); og.connect(pan); pan.connect(this.hatBus);
        o.start(t); o.stop(t + 0.03);

        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer;
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = open ? 5800 : 4400;
            bp.Q.value = open ? 2.2 : 4.8;
            const g = c.createGain();
            const dur = open ? 0.085 : 0.024;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(gain * (open ? 0.38 : 0.28), t + 0.002);
            g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            src.connect(bp); bp.connect(g); g.connect(pan);
            src.start(t); src.stop(t + dur + 0.02);
            nodes.push(src, bp, g);
            this._registerVoiceGroup(1, src, nodes, t + dur + 0.02, t);
        } else {
            this._registerVoiceGroup(1, o, nodes, t + 0.03, t);
        }
    }

    /** ⑥ 炼金沙漏 / 药杵轻刷 */
    playShaker(t) {
        if (!this.sm.noiseBuffer || !this._canSpawnOscs(0, t, true)) return;
        const c = this.ctx;
        const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5400; bp.Q.value = 1.9;
        const pan = this._createPanner((this._step % 4 === 1) ? -0.44 : 0.44);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.085, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);
        src.connect(bp); bp.connect(g); g.connect(pan); pan.connect(this.hatBus);
        src.start(t); src.stop(t + 0.07);
        this._registerVoiceGroup(0, src, [src, bp, g, pan], t + 0.07, t);
    }

    /** ⑦ 锻铁炼金砧边击（金属模态泛音 + 轻立体声偏移） */
    playAnvilRim(t, gain = 0.22) {
        if (!this._canSpawnOscs(3, t)) return;
        this._stats.anvil++;
        const c = this.ctx;
        const freqs = [688, 1142, 1986];
        const pan = this._createPanner(0.28);
        pan.connect(this.hatBus);
        const nodes = [pan];
        let primary = null;
        freqs.forEach((f, idx) => {
            const o = c.createOscillator(), g = c.createGain();
            o.type = idx === 0 ? 'triangle' : 'sine';
            o.frequency.setValueAtTime(f, t);
            const lv = gain * (idx === 0 ? 0.62 : idx === 1 ? 0.34 : 0.18);
            const dur = idx === 0 ? 0.15 : 0.10;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(lv, t + 0.002);
            g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
            o.connect(g); g.connect(pan);
            o.start(t); o.stop(t + dur + 0.02);
            nodes.push(o, g);
            if (idx === 0) primary = o;
        });
        this._registerVoiceGroup(3, primary, nodes, t + 0.17, t);
    }

    /**
     * ⑧ 三音立体声修道院圣咏合唱（Ver 15.1：-7.5c/0/+7.5c 齐奏 + L/C/R 声像分离 + 三共振峰 420/960/2450Hz）
     * 彻底修复旧版三音单声道直加导致的相位梳状抵消与 1150Hz 过暗发闷问题
     */
    playOoh(t, freq, dur = 0.65, dest = null) {
        if (!this._canSpawnOscs(3, t)) return;
        this._stats.choir++;
        const c = this.ctx;
        const oL = c.createOscillator(), oC = c.createOscillator(), oR = c.createOscillator();
        const panL = this._createPanner(-0.62), panR = this._createPanner(0.62);
        const gL = c.createGain(), gC = c.createGain(), gR = c.createGain();
        const lp = c.createBiquadFilter();
        const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), f3 = c.createBiquadFilter();
        const outG = c.createGain();
        const nodes = [oL, oC, oR, panL, panR, gL, gC, gR, lp, f1, f2, f3, outG];

        oL.type = 'sawtooth'; oC.type = 'triangle'; oR.type = 'sawtooth';
        oL.frequency.setValueAtTime(freq, t); oL.detune.setValueAtTime(-7.5, t);
        oC.frequency.setValueAtTime(freq, t); oC.detune.setValueAtTime(0, t);
        oR.frequency.setValueAtTime(freq, t); oR.detune.setValueAtTime(7.5, t);

        gL.gain.value = 0.42; gC.gain.value = 0.34; gR.gain.value = 0.42;

        lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.7;
        f1.type = 'peaking'; f1.frequency.value = 420;  f1.Q.value = 1.9; f1.gain.value = 5.5; // 第一共振峰
        f2.type = 'peaking'; f2.frequency.value = 960;  f2.Q.value = 2.0; f2.gain.value = 4.2; // 第二共振峰
        f3.type = 'peaking'; f3.frequency.value = 2450; f3.Q.value = 2.0; f3.gain.value = 4.0; // 歌剧临场泛音峰

        const attack = Math.min(0.11, dur * 0.26);
        outG.gain.setValueAtTime(0.0001, t);
        outG.gain.linearRampToValueAtTime(0.42, t + attack);
        outG.gain.exponentialRampToValueAtTime(0.001, t + dur);

        oL.connect(gL); gL.connect(panL); panL.connect(lp);
        oC.connect(gC); gC.connect(lp);
        oR.connect(gR); gR.connect(panR); panR.connect(lp);
        lp.connect(f1); f1.connect(f2); f2.connect(f3); f3.connect(outG);
        outG.connect(dest || this.droneBus);

        const stopAt = t + dur + 0.06;
        oL.start(t); oC.start(t); oR.start(t);
        oL.stop(stopAt); oC.stop(stopAt); oR.stop(stopAt);

        this._registerVoiceGroup(3, oL, nodes, stopAt, t);
    }

    /**
     * ⑨ 哥特簧管与大教堂钟鸣主奏（Ver 15.1：双层 ±6.5c 立体声齐奏主奏，保留 playScreech 兼容名）
     * 主层 carrierA (-6.5c, pan -0.28) + 轻 detune 复制层 carrierB (+6.5c, pan +0.28) + 2.756:1 钟泛音 FM + 4.8Hz 揉弦
     */
    playScreech(t, carrierFreq, dur = 0.48) {
        if (!this._canSpawnOscs(4, t, false, true)) return;
        this._stats.lead++;
        const c = this.ctx;
        const carrierA = c.createOscillator(), carrierB = c.createOscillator();
        const bell = c.createOscillator(), vib = c.createOscillator();
        const modGain = c.createGain(), vibGain = c.createGain();
        const panA = this._createPanner(-0.28), panB = this._createPanner(0.28);
        const gA = c.createGain(), gB = c.createGain();
        const shaper = c.createWaveShaper(), filt = c.createBiquadFilter(), outG = c.createGain();
        const nodes = [carrierA, carrierB, bell, vib, modGain, vibGain, panA, panB, gA, gB, shaper, filt, outG];

        // 双主奏载波 ±6.5 cent 齐奏 + 左右声像分离
        carrierA.type = 'sawtooth';
        carrierB.type = 'sawtooth';
        carrierA.frequency.setValueAtTime(carrierFreq, t);
        carrierA.detune.setValueAtTime(-6.5, t);
        carrierB.frequency.setValueAtTime(carrierFreq, t);
        carrierB.detune.setValueAtTime(6.5, t);

        // 大教堂钟声泛音 FM 调制（2.756:1 金属色，克制优美）
        bell.type = 'sine';
        bell.frequency.setValueAtTime(carrierFreq * 2.756, t);
        modGain.gain.setValueAtTime(carrierFreq * 0.78, t);
        modGain.gain.exponentialRampToValueAtTime(carrierFreq * 0.08, t + dur);
        bell.connect(modGain);
        modGain.connect(carrierA.frequency);
        modGain.connect(carrierB.frequency);

        // 古典管弦揉弦（4.8Hz）
        vib.type = 'sine'; vib.frequency.value = 4.8;
        vibGain.gain.value = carrierFreq * 0.0085;
        vib.connect(vibGain);
        vibGain.connect(carrierA.frequency);
        vibGain.connect(carrierB.frequency);

        gA.gain.value = 0.62;
        gB.gain.value = 0.58;

        // 温润簧管共振低通（放宽至 5800Hz，强化 1~4kHz 存在感）
        filt.type = 'lowpass'; filt.Q.value = 2.4;
        filt.frequency.setValueAtTime(Math.min(5800, carrierFreq * 6.5), t);
        filt.frequency.exponentialRampToValueAtTime(Math.max(680, carrierFreq * 1.8), t + dur);

        shaper.curve = this._leadDriveCurve; shaper.oversample = '2x';

        outG.gain.setValueAtTime(0.0001, t);
        outG.gain.linearRampToValueAtTime(0.28, t + 0.024);
        outG.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        carrierA.connect(gA); gA.connect(panA); panA.connect(shaper);
        carrierB.connect(gB); gB.connect(panB); panB.connect(shaper);
        shaper.connect(filt); filt.connect(outG); outG.connect(this.leadBus);

        const stopAt = t + dur + 0.06;
        carrierA.start(t); carrierA.stop(stopAt);
        carrierB.start(t); carrierB.stop(stopAt);
        bell.start(t); bell.stop(stopAt);
        vib.start(t); vib.stop(stopAt);

        this._registerVoiceGroup(4, carrierA, nodes, stopAt, t);
    }

    /**
     * ⑩ 三层立体声暗黑炼金和声铺底（单小节脉冲版，供未启动常驻床的离线步进或小节呼吸增强使用）
     * Layer 1: Sub 八度 MONO → subMonoBus
     * Layer 2: 主和弦 ±7c 立体声齐奏 (pan ±0.64) → padBus
     * Layer 3: 高频空气/泛音层 ±8c 立体声齐奏 (pan ±0.74) → airBus
     */
    playHarmonicPadBed(t, barSpec, dur = 2.2) {
        if (!this._canSpawnOscs(10, t)) return;
        this._stats.padLayers++;
        this._stats.airShimmer++;
        const c = this.ctx;
        const safeDur = Math.max(0.6, dur);
        const attack = Math.min(0.28, safeDur * 0.25);
        const chordSemis = (this.profile ? this._padChord : barSpec.chord).slice(0, 3);
        const rootSemi = this.profile ? 0 : barSpec.rootSemis;
        const subBase = (this.profile ? this._noteFreq(0) : this._absNoteFreq(rootSemi)) / 2;
        const stopAt = t + safeDur + 0.08;
        const nodes = [];

        // Layer 1: Sub 八度层（严格 MONO → subMonoBus）
        const sub1 = c.createOscillator(), sub2 = c.createOscillator();
        const subLp = forceMonoNode(c.createBiquadFilter()), subG = forceMonoNode(c.createGain());
        sub1.type = 'sine'; sub1.frequency.setValueAtTime(subBase, t);
        sub2.type = 'triangle'; sub2.frequency.setValueAtTime(subBase * 2, t);
        subLp.type = 'lowpass'; subLp.frequency.value = 200; subLp.Q.value = 0.8;
        subG.gain.setValueAtTime(0.0001, t);
        subG.gain.linearRampToValueAtTime(0.22, t + attack);
        subG.gain.exponentialRampToValueAtTime(0.0008, t + safeDur);
        sub1.connect(subLp); sub2.connect(subLp); subLp.connect(subG); subG.connect(this.subMonoBus);
        sub1.start(t); sub2.start(t); sub1.stop(stopAt); sub2.stop(stopAt);
        nodes.push(sub1, sub2, subLp, subG);

        // Layer 2: 主和弦立体声齐奏层（每和弦音 ±7c + pan ±0.64 → padBus）
        const padHp = c.createBiquadFilter(), padLp = c.createBiquadFilter(), padG = c.createGain();
        padHp.type = 'highpass'; padHp.frequency.value = 175;
        padLp.type = 'lowpass'; padLp.Q.value = 1.1;
        padLp.frequency.value = this.sceneMode === 'sanctuary' ? 3000 : (this.sceneMode === 'combat' ? 3600 : 4200);
        padG.gain.setValueAtTime(0.0001, t);
        padG.gain.linearRampToValueAtTime(0.28, t + attack);
        padG.gain.exponentialRampToValueAtTime(0.0008, t + safeDur);
        padHp.connect(padLp); padLp.connect(padG); padG.connect(this.padBus);
        nodes.push(padHp, padLp, padG);

        let oscCount = 2;
        chordSemis.forEach((semi) => {
            const hz = this.profile ? this._noteFreq(12 + semi) : this._absNoteFreq(12 + semi);
            const oL = c.createOscillator(), oR = c.createOscillator();
            const pL = this._createPanner(-0.64), pR = this._createPanner(0.64);
            const gV = c.createGain(); gV.gain.value = 1 / Math.max(1, chordSemis.length);
            oL.type = 'sawtooth'; oL.frequency.setValueAtTime(hz, t); oL.detune.setValueAtTime(-7, t);
            oR.type = 'sawtooth'; oR.frequency.setValueAtTime(hz, t); oR.detune.setValueAtTime(7, t);
            oL.connect(pL); pL.connect(gV);
            oR.connect(pR); pR.connect(gV);
            gV.connect(padHp);
            oL.start(t); oR.start(t); oL.stop(stopAt); oR.stop(stopAt);
            nodes.push(oL, oR, pL, pR, gV);
            oscCount += 2;
        });

        // Layer 3: 高频空气/泛音辉光层（+2 八度五度 ±8c + pan ±0.74 → airBus）
        const airHp = c.createBiquadFilter(), airLp = c.createBiquadFilter(), airG = c.createGain();
        airHp.type = 'highpass'; airHp.frequency.value = 1200;
        airLp.type = 'lowpass'; airLp.frequency.value = 9800;
        airG.gain.setValueAtTime(0.0001, t);
        airG.gain.linearRampToValueAtTime(0.16, t + attack * 1.2);
        airG.gain.exponentialRampToValueAtTime(0.0008, t + safeDur);
        airHp.connect(airLp); airLp.connect(airG); airG.connect(this.airBus);
        nodes.push(airHp, airLp, airG);

        const airHz = this.profile ? this._noteFreq(24) : this._absNoteFreq(24 + rootSemi);
        const aL = c.createOscillator(), aR = c.createOscillator();
        const apL = this._createPanner(-0.74), apR = this._createPanner(0.74);
        aL.type = 'triangle'; aL.frequency.setValueAtTime(airHz, t); aL.detune.setValueAtTime(-8, t);
        aR.type = 'sine';     aR.frequency.setValueAtTime(airHz * 1.5, t); aR.detune.setValueAtTime(8, t);
        aL.connect(apL); apL.connect(airHp);
        aR.connect(apR); apR.connect(airHp);
        aL.start(t); aR.start(t); aL.stop(stopAt); aR.stop(stopAt);
        nodes.push(aL, aR, apL, apR);
        oscCount += 2;

        this._registerVoiceGroup(oscCount, sub1, nodes, stopAt, t);
    }

    /**
     * ⑪ 常驻三层暗黑炼金大教堂和声铺底（start() 启动，小节切换平滑移调，总计 12 常驻振荡器）
     * - Layer 1 (Sub MONO): D1 sine + D2 warm triangle → LPF 200Hz → subMonoBus
     * - Layer 2 (Stereo Chord Pad): 3 和弦音 × ±7c 双音齐奏 (pan ±0.64) → HPF 175Hz → 呼吸 LPF → padBus
     * - Layer 3 (Stereo Air Shimmer): 2 高频泛音 × ±8c 双音齐奏 (pan ±0.74) + 丝绒风箱气声 → airBus
     */
    _startDrone() {
        if (this._drone || !this._canSpawnOscs(13, null, true)) return;
        const c = this.ctx, t = c.currentTime;
        const barSpec = this._currentBarSpec();
        const chordSemis = (this.profile ? this._padChord : barSpec.chord).slice(0, 3);
        const base = this._noteFreq(0) / 2; // D1 = 36.71Hz 教堂踏板低音
        const allNodes = [];

        // ── Layer 1: Sub 八度踏板层（强制 MONO → subMonoBus，绝不入立体声混响）──
        const oA = c.createOscillator(); // 保留 oA/oB 命名兼容 _applyThreatToDrone
        const oB = c.createOscillator();
        const subLP = forceMonoNode(c.createBiquadFilter());
        const subGain = forceMonoNode(c.createGain());
        const subAWeight = forceMonoNode(c.createGain());
        const subBWeight = forceMonoNode(c.createGain());

        oA.type = 'sine';
        oB.type = 'triangle';
        oA.frequency.value = base;
        oB.frequency.value = base * 2; // D2 温暖八度支撑
        subAWeight.gain.value = 0.56;
        subBWeight.gain.value = 0.44;
        subLP.type = 'lowpass'; subLP.Q.value = 0.9; subLP.frequency.value = 200;
        subGain.gain.setValueAtTime(0.0001, t);
        subGain.gain.linearRampToValueAtTime(0.32, t + 1.6);

        oA.connect(subAWeight); subAWeight.connect(subLP);
        oB.connect(subBWeight); subBWeight.connect(subLP);
        subLP.connect(subGain); subGain.connect(this.subMonoBus);
        allNodes.push(oA, oB, subAWeight, subBWeight, subLP, subGain);

        // ── Layer 2: 立体声失谐和弦铺底（3 和弦音 × ±7c 双音齐奏，pan ±0.64 → padBus）──
        const chordHPF = c.createBiquadFilter();
        chordHPF.type = 'highpass'; chordHPF.frequency.value = 175; chordHPF.Q.value = 0.7;
        const chordFilter = c.createBiquadFilter();
        chordFilter.type = 'lowpass'; chordFilter.Q.value = 1.1;
        chordFilter.frequency.value = this.sceneMode === 'sanctuary' ? 3000 : (this.sceneMode === 'combat' ? 3600 : 4200);
        const chordGain = c.createGain();
        chordGain.gain.setValueAtTime(0.0001, t);
        chordGain.gain.linearRampToValueAtTime(0.55, t + 1.8);

        // 教堂风箱缓慢呼吸 LFO 调制和弦低通
        const lfo = c.createOscillator(), lfoGain = c.createGain();
        lfo.type = 'sine'; lfo.frequency.value = 0.065;
        lfoGain.gain.value = 280;
        lfo.connect(lfoGain); lfoGain.connect(chordFilter.frequency);
        allNodes.push(chordHPF, chordFilter, chordGain, lfo, lfoGain);

        chordHPF.connect(chordFilter);
        chordFilter.connect(chordGain);
        chordGain.connect(this.padBus);

        const chordVoices = [];
        for (let idx = 0; idx < 3; idx++) {
            const semi = chordSemis[idx % chordSemis.length];
            const hz = this.profile ? this._noteFreq(12 + semi) : this._absNoteFreq(12 + semi);
            const vL = c.createOscillator(), vR = c.createOscillator();
            const pL = this._createPanner(-0.64), pR = this._createPanner(0.64);
            const vG = c.createGain(); vG.gain.value = 0.30;
            vL.type = 'sawtooth'; vL.frequency.value = hz; vL.detune.value = -7;
            vR.type = 'sawtooth'; vR.frequency.value = hz; vR.detune.value = 7;
            vL.connect(pL); pL.connect(vG);
            vR.connect(pR); pR.connect(vG);
            vG.connect(chordHPF);
            vL.start(t); vR.start(t);
            chordVoices.push({ vL, vR });
            allNodes.push(vL, vR, pL, pR, vG);
        }

        // ── Layer 3: 高频空气 / 泛音辉光层（+2/+3 八度 ±8c 齐奏，pan ±0.74 + 轻风箱气声 → airBus）──
        const airHPF = c.createBiquadFilter();
        airHPF.type = 'highpass'; airHPF.frequency.value = 1200;
        const airLPF = c.createBiquadFilter();
        airLPF.type = 'lowpass'; airLPF.frequency.value = 9800;
        const airGain = c.createGain();
        airGain.gain.setValueAtTime(0.0001, t);
        airGain.gain.linearRampToValueAtTime(0.42, t + 2.0);
        airHPF.connect(airLPF); airLPF.connect(airGain); airGain.connect(this.airBus);
        allNodes.push(airHPF, airLPF, airGain);

        const airVoices = [];
        const airSemis = [24, 31]; // +2 八度根音 + 高五度空气层
        airSemis.forEach((semi, idx) => {
            const hz = this.profile ? this._noteFreq(semi) : this._absNoteFreq(semi + (barSpec.rootSemis || 0));
            const aL = c.createOscillator(), aR = c.createOscillator();
            const apL = this._createPanner(-0.74), apR = this._createPanner(0.74);
            const aG = c.createGain(); aG.gain.value = idx === 0 ? 0.24 : 0.18;
            aL.type = idx === 0 ? 'triangle' : 'sine';
            aR.type = idx === 0 ? 'triangle' : 'sine';
            aL.frequency.value = hz; aL.detune.value = -8;
            aR.frequency.value = hz; aR.detune.value = 8;
            aL.connect(apL); apL.connect(aG);
            aR.connect(apR); apR.connect(aG);
            aG.connect(airHPF);
            aL.start(t); aR.start(t);
            airVoices.push({ aL, aR, offsetSemis: semi });
            allNodes.push(aL, aR, apL, apR, aG);
        });

        // 极轻高频管风琴风箱/松香空气气声（4.2~10.5kHz）
        let airNoise = null;
        if (this.sm.noiseBuffer) {
            airNoise = c.createBufferSource();
            airNoise.buffer = this.sm.noiseBuffer;
            airNoise.loop = true;
            const nBP = c.createBiquadFilter();
            nBP.type = 'bandpass'; nBP.frequency.value = 6400; nBP.Q.value = 0.85;
            const nG = c.createGain();
            nG.gain.setValueAtTime(0.0001, t);
            nG.gain.linearRampToValueAtTime(0.048, t + 2.2);
            airNoise.connect(nBP); nBP.connect(nG); nG.connect(this.airBus);
            airNoise.start(t);
            allNodes.push(airNoise, nBP, nG);
        }

        oA.start(t); oB.start(t); lfo.start(t);
        this._stats.padLayers++;
        this._stats.airShimmer++;

        // 共 13 个振荡器（2 sub + 6 chord + 4 air + 1 LFO）
        const cleanup = this._registerVoiceGroup(13, oA, allNodes);
        this._drone = {
            oA, oB, lfo,
            g: subGain,
            f: subLP,
            chordFilter, chordGain, chordVoices,
            airGain, airVoices, airNoise,
            allNodes,
            cleanup,
        };
    }

    _retuneDrone(t) {
        if (!this._drone || this._isContextSuspended()) return;
        const barSpec = this._currentBarSpec();
        const base = this._noteFreq(0) / 2;
        const { oA, oB, chordVoices, airVoices } = this._drone;
        oA.frequency.setTargetAtTime(base, t, 0.42);
        oB.frequency.setTargetAtTime(base * 2 * (1.0 + this.threat * 0.008), t, 0.42);

        const chordSemis = (this.profile ? this._padChord : barSpec.chord).slice(0, 3);
        if (Array.isArray(chordVoices)) {
            chordVoices.forEach(({ vL, vR }, idx) => {
                const semi = chordSemis[idx % chordSemis.length];
                const hz = this.profile ? this._noteFreq(12 + semi) : this._absNoteFreq(12 + semi);
                vL.frequency.setTargetAtTime(hz, t, 0.38);
                vR.frequency.setTargetAtTime(hz, t, 0.38);
            });
        }
        if (Array.isArray(airVoices)) {
            const rootSemi = this.profile ? 0 : (barSpec.rootSemis || 0);
            airVoices.forEach(({ aL, aR, offsetSemis }) => {
                const hz = this.profile ? this._noteFreq(offsetSemis) : this._absNoteFreq(offsetSemis + rootSemi);
                aL.frequency.setTargetAtTime(hz, t, 0.42);
                aR.frequency.setTargetAtTime(hz, t, 0.42);
            });
        }
    }

    _stopDrone(immediate = false) {
        if (!this._drone) return;
        const drone = this._drone;
        this._drone = null;
        const { oA, oB, lfo, g, chordGain, chordVoices, airGain, airVoices, airNoise, cleanup } = drone;
        const t = this.ctx.currentTime;
        const stopAt = immediate ? t + 0.01 : t + 0.48;
        try {
            for (const gainNode of [g, chordGain, airGain]) {
                if (!gainNode) continue;
                gainNode.gain.cancelScheduledValues(t);
                gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value || 0.0001), t);
                gainNode.gain.linearRampToValueAtTime(0.0001, Math.max(t + 0.01, stopAt - 0.04));
            }
            oA.stop(stopAt);
            oB.stop(stopAt);
            lfo.stop(stopAt);
            if (Array.isArray(chordVoices)) {
                chordVoices.forEach(({ vL, vR }) => { vL.stop(stopAt); vR.stop(stopAt); });
            }
            if (Array.isArray(airVoices)) {
                airVoices.forEach(({ aL, aR }) => { aL.stop(stopAt); aR.stop(stopAt); });
            }
            if (airNoise) airNoise.stop(stopAt);
        } catch { /* ignore */ }

        if (immediate) {
            cleanup();
        } else {
            const tid = setTimeout(()=>{ this._cleanupTimers.delete(tid); cleanup(); }, 540);
            if (tid && typeof tid.unref === 'function') tid.unref();
            this._cleanupTimers.add(tid);
        }
    }

    // ─────────────────────────────────────────────
    //  过渡特效（炼金风箱蓄力 / 沉降 / 铜钟震击 / 定音鼓过门）
    // ─────────────────────────────────────────────

    riser(dur = 1.2) {
        if (!this._canSpawnOscs(1, null, true)) return;
        const c = this.ctx, t = c.currentTime;
        const nodes = [];
        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer; src.loop = true;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.6;
            bp.frequency.setValueAtTime(240, t);
            bp.frequency.exponentialRampToValueAtTime(4600, t + dur);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.24, t + dur);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
            src.connect(bp); bp.connect(g); g.connect(this.fxBus);
            src.start(t); src.stop(t + dur + 0.25);
            nodes.push(src, bp, g);
        }
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(this._noteFreq(0), t);
        o.frequency.exponentialRampToValueAtTime(this._noteFreq(12), t + dur);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.exponentialRampToValueAtTime(0.11, t + dur);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
        o.connect(og); og.connect(this.fxBus);
        o.start(t); o.stop(t + dur + 0.25);
        nodes.push(o, og);
        this._registerVoiceGroup(1, o, nodes, t + dur + 0.25, t);
    }

    downlifter(dur = 1.0) {
        if (!this._canSpawnOscs(1, null, true)) return;
        const c = this.ctx, t = c.currentTime;
        const nodes = [];
        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer; src.loop = true;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.3;
            bp.frequency.setValueAtTime(3800, t);
            bp.frequency.exponentialRampToValueAtTime(220, t + dur);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.18, t + 0.08);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            src.connect(bp); bp.connect(g); g.connect(this.fxBus);
            src.start(t); src.stop(t + dur + 0.1);
            nodes.push(src, bp, g);
        }
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(this._noteFreq(12), t);
        o.frequency.exponentialRampToValueAtTime(this._noteFreq(-12), t + dur);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.exponentialRampToValueAtTime(0.09, t + 0.08);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(og); og.connect(this.fxBus);
        o.start(t); o.stop(t + dur + 0.1);
        nodes.push(o, og);
        this._registerVoiceGroup(1, o, nodes, t + dur + 0.1, t);
    }

    impact() {
        if (!this._canSpawnOscs(1, null, true)) return;
        const c = this.ctx, t = c.currentTime;
        const nodes = [];
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(110, t);
        o.frequency.exponentialRampToValueAtTime(36.71, t + 0.55);
        g.gain.setValueAtTime(0.75, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        o.connect(g); g.connect(this.fxBus);
        o.start(t); o.stop(t + 0.70);
        nodes.push(o, g);
        this.playGlassHarmonica(t, this._noteFreq(12), 0.9, 0.14);
        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer;
            const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
            const ng = c.createGain();
            ng.gain.setValueAtTime(0.32, t);
            ng.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
            src.connect(lp); lp.connect(ng); ng.connect(this.fxBus);
            src.start(t); src.stop(t + 0.3);
            nodes.push(src, lp, ng);
        }
        this._registerVoiceGroup(1, o, nodes, t + 0.70, t);
    }

    playTom(t, freq = 146.83, gain = 0.58) {
        if (!this._canSpawnOscs(1, t)) return;
        const c = this.ctx;
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq * 1.28, t);
        o.frequency.exponentialRampToValueAtTime(freq, t + 0.14);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g); g.connect(this.drumBus);
        o.start(t); o.stop(t + 0.24);
        this._registerVoiceGroup(1, o, [o, g], t + 0.24, t);
    }

    drumFill() {
        if (this.sm.muted || this._isContextSuspended()) return;
        const eighth = 60 / this.bpm / 2, sixteenth = eighth / 2;
        let t = this.ctx.currentTime + 0.02;
        for (let i = 0; i < 8; i++) {
            const fast = i >= 4;
            this.playTom(t, 185 - i * 13, 0.52 + i * 0.03);
            t += fast ? sixteenth : eighth;
        }
    }

    finalCue() {
        if (this.sm.muted || this._isContextSuspended()) return;
        const beat = 60 / this.bpm;
        const t = this.ctx.currentTime + 0.02;
        this.playOoh(t, this._noteFreq(12), beat * 1.9);
        this.playGlassHarmonica(t, this._noteFreq(24), beat * 2.2, 0.22);
        this.playOoh(t + beat * 0.95, this._noteFreq(19), beat * 2.2);
    }

    // ─────────────────────────────────────────────
    //  Boss profile 层（保留 8 Boss 独特调性与签名）
    // ─────────────────────────────────────────────

    _bossProfiles() {
        return {
            ignis: {
                bpm: 128, rootHz: 82.41, rootCycle: [0, 0, 1, 0],
                padChord: [0, 1, 7, 12], allowLead: true, allowOoh: false,
                calm: { intensity: 0.55, bassFill: 'straight8',
                        leadNotes: [12, 13, 19, 18], sig: { buildSweep: true } },
                rage: { intensity: 1.0, bpm: 138, bassFill: 'driving16',
                        leadNotes: [18, 13, 18, 19],
                        sig: { buildSweep: true, impactOnEnter: true } },
            },
            glacies: {
                bpm: 122, rootHz: 77.78, rootCycle: [0, 0, 0, 0],
                bassPatterns: [[null, 0, 0, 4, null, 0, 7, 0, null, 0, 4, 0, null, 7, 0, 12]],
                padChord: [0, 4, 7, 12], allowLead: false, allowOoh: true,
                calm: { intensity: 0.48, bassFill: 'sparse', sig: { glassBells: true } },
                rage: { intensity: 0.88, bpm: 132, bassFill: 'offbeat',
                        sig: { glassBells: true, vocalChop: true, chopDeg: 1, chopN: 4, chopStep: 4 } },
            },
            mikro: {
                bpm: 138, rootHz: 87.31, rootCycle: [0, 0, 0, 0],
                bassPatterns: [[null, 0, 10, 0, null, 11, 0, 7, null, 0, 10, 0, null, 7, 0, 11]],
                padChord: [0, 3, 7, 11], leadNotes: [12, 23, 12, 18],
                allowLead: true, allowOoh: false,
                calm: { intensity: 0.62, bassFill: 'offbeat' },
                rage: { intensity: 1.0, bpm: 146, bassFill: 'straight8',
                        sig: { vocalChop: true, chopDeg: 6, chopN: 6, chopStep: 2 } },
            },
            devourer: {
                bpm: 116, rootHz: 65.41, rootCycle: [0, 0, 0, 0],
                padChord: [0, 3, 7, 12], allowLead: false, allowOoh: true,
                shaker: false, kickHalf: true,
                calm: { intensity: 0.45, bassFill: 'pedal' },
                rage: { intensity: 0.95, bpm: 124, bassFill: 'avalanche', sig: { impactOnEnter: true } },
            },
            viridis: {
                bpm: 124, rootHz: 87.31, rootCycle: [0, 0, 0, 0],
                padChord: [0, 9, 12, 9], allowLead: false, allowOoh: true,
                calm: { intensity: 0.52, bassFill: 'pedal' },
                rage: { intensity: 0.88, bpm: 134, bassFill: 'driving16' },
            },
            tesla: {
                bpm: 132, rootHz: 87.31, rootCycle: [0, 0, 0, 0],
                bassPatterns: [[null, 0, 0, 8, null, 0, 5, 0, null, 0, 8, 0, null, 5, 0, 0]],
                padChord: [0, 3, 7, 12], allowLead: true, allowOoh: false,
                calm: { intensity: 0.58, bassFill: 'offbeat', leadNotes: [12, 19, 17, 12] },
                rage: { intensity: 1.0, bpm: 142, bassFill: 'driving16',
                        leadNotes: [18, 23, 12, 19], sig: { tomRoll: true } },
            },
            chimera: {
                bpm: 142, rootHz: 82.41, rootCycle: [0, 0, -1, 0],
                bassPatterns: [[null, 0, 0, 0, null, 0, 11, 0, null, 0, 0, 0, null, 7, 0, 6]],
                padChord: [0, 3, 6, 12], allowLead: true, allowOoh: false,
                calm: { intensity: 0.62, bassFill: 'offbeat', driftCycle: [0, 0, -1, 0],
                        leadNotes: [18, 12, 18, 15] },
                rage: { intensity: 1.0, bpm: 146, bassFill: 'offbeat', driftCycle: [-1, 0, -1, -1],
                        leadNotes: [18, 15, 18, 18], sig: { burstImpact: true } },
            },
            ouroboros: {
                bpm: 118, rootHz: 77.78, rootCycle: [0, 0, 0, 0],
                padChord: [0, 1, 9, 6], allowLead: false, allowOoh: true,
                fxCycleDeg: [1, 6, 9],
                calm: { intensity: 0.48, bassFill: 'pedal', sig: { fxCycle: true, fxPeriod: 8 } },
                rage: { intensity: 0.92, bpm: 128, bassFill: 'pedal',
                        sig: { fxCycle: true, fxPeriod: 2, fifthStab: true } },
            },
            custos: {
                bpm: 118, rootHz: 73.42, rootCycle: [0, 1, 7, 0],
                padChord: [0, 3, 7, 12], allowLead: true, allowOoh: true,
                calm: { intensity: 0.64, bassFill: 'pedal', sig: { churchBell: true } },
                rage: { intensity: 0.96, bpm: 130, bassFill: 'driving16', sig: { churchBell: true, impactOnEnter: true } },
            },
            arche: {
                bpm: 124, rootHz: 73.42, rootCycle: [0, 1, 7, 8],
                padChord: [0, 3, 7, 14], allowLead: true, allowOoh: true,
                calm: { intensity: 0.72, bassFill: 'straight8', sig: { harpsichordArp: true } },
                rage: { intensity: 1.0, bpm: 144, bassFill: 'driving16', sig: { keyShiftSemis: 2, fullChoir: true, impactOnEnter: true } },
            },
        };
    }

    setCampaignActTheme(actNum = 1) {
        const bpmByAct = { 1: 102, 2: 112, 3: 122, 4: 118, 5: 128 };
        const intensityByAct = { 1: 0.42, 2: 0.56, 3: 0.70, 4: 0.78, 5: 0.88 };
        const act = Math.max(1, Math.min(5, Math.floor(Number(actNum) || 1)));
        if (this.sceneMode === 'combat' && !this.bossId) {
            if (!this.sm._musicController?.stems.isStemActive()) this.glideBpm(bpmByAct[act] || 108);
            this.setIntensity?.(intensityByAct[act] || 0.5);
        }
    }

    setBossProfile(id, options) {
        const owner = this.sm._musicController;
        if (this.controlled && owner?.synth === this) return owner.setBossProfile(id, options);
        if (this.playing && this.getScoreMode()==='leitmotif') return this.requestMusicalScene({
            scene:options?.section==='rage'?'boss_rage':'boss_calm',bossId:id}).accepted;
        return this.applyBossProfile(id, options);
    }

    applyBossProfile(bossId, opts = {}) {
        const P = this._bossProfiles()[bossId] ?? BIOMES[bossId];
        if (!P) {
            this.clearBossProfile();
            return false;
        }
        if (this.bossId!==bossId) this.clearBossProfile();
        this.profile = P;
        this.bossId = bossId;
        this.setSceneMode('boss');
        if (P.rootHz) this.setRootFreq(P.rootHz);
        if (P.bassPatterns) { this._bassPatterns = P.bassPatterns; this._activePattern = P.bassPatterns[0]; }
        if (P.rootCycle) this._rootCycle = P.rootCycle;
        this._padChord = P.padChord || [0, 3, 7, 12];
        this._fxCycleDeg = P.fxCycleDeg || null;
        this._fxCycleIdx = 0;
        this._kickHalf = !!P.kickHalf;
        const snap = !!opts.snap;
        this.setSection(opts.section || 'calm', snap);
        if (!this.controlled) this.syncProfile();
        return true;
    }

    clearBossProfile() {
        this.profile = null;
        this.bossId = null;
        this.section = 'calm';
        this._bassFill = 'auto';
        this._sig = {};
        this._drumShaker = true;
        this._drumTom = false;
        this._kickHalf = false;
        this._allowLead = true;
        this._allowOoh = true;
        this._driftCycle = null;
        this._fxCycleDeg = null;
        this._bassPatterns = this._defaultBassPatterns;
        this._activePattern = this._bassPatterns[0];
        this._rootCycle = this._defaultRootCycle;
        this._leadNotes = this._defaultLeadNotes;
        this._padChord = [0, 3, 7, 12];
        this.setRootFreq(DEFAULT_ROOT_HZ);
        this._retuneDrone(this.ctx.currentTime);
        if (!this.controlled) this.syncProfile();
    }

    setSection(sec, snap = false) {
        this.section = (sec === 'rage') ? 'rage' : 'calm';
        if (!this.profile) return;
        const P = this.profile, S = P[this.section] || {};
        this._bassFill   = S.bassFill || P.bassFill || 'auto';
        this._sig        = S.sig || {};
        this._drumShaker = (S.shaker !== undefined) ? S.shaker : (P.shaker !== undefined ? P.shaker : true);
        this._drumTom    = !!S.tom;
        this._allowLead  = (S.allowLead !== undefined) ? S.allowLead : (P.allowLead !== false);
        this._allowOoh   = (S.allowOoh  !== undefined) ? S.allowOoh  : (P.allowOoh === true);
        this._driftCycle = S.driftCycle || P.driftCycle || null;
        if (S.leadNotes) this._leadNotes = S.leadNotes;
        else if (P.leadNotes) this._leadNotes = P.leadNotes;
        if (S.intensity !== undefined) this.setIntensity(S.intensity);
        const bpm = S.bpm || P.bpm;
        if (bpm && !this.controlled) { snap ? this.setBpm(bpm) : this.glideBpm(bpm); }
        const needLead = this._allowLead ||
            this._sig.glassBells || this._sig.fxCycle || this._sig.fifthStab || this._sig.vocalChop;
        const t = this.ctx.currentTime;
        const leadByInt = this.intensity > 0.42 ? (this.intensity - 0.42) / 0.58 : 0;
        this.leadBus.gain.setTargetAtTime(Math.max(leadByInt * 0.85, needLead ? 0.55 : 0), t, 0.48);
        if (!this.controlled && this._sig.impactOnEnter) this.impact();
    }

    setRage(on) {
        const owner = this.sm._musicController;
        if (this.controlled && owner?.synth === this) return owner.setRage(on);
        if (this.playing && this.getScoreMode()==='leitmotif') return this.requestMusicalScene({
            scene:on?'boss_rage':'boss_calm',bossId:this.director.bridge.intent?.target.bossId ?? this.bossId});
        this.setSection(on ? 'rage' : 'calm');
        if (!this.controlled) this.syncProfile();
    }

    _scheduleBass(s, t, barSpec) {
        const fill = this._bassFill || 'auto';
        const I = this.intensity;
        const stepDur = 60 / this.bpm / 4;
        switch (fill) {
            case 'pedal':
                if (s % 4 === 0) this.playBass(t, this._noteFreq(0), stepDur * 2.4);
                else if (s % 2 === 0 && I > 0.55) this.playBass(t, this._noteFreq(0), stepDur * 1.4);
                else if (I > 0.85) this.playBass(t, this._noteFreq(0), stepDur * 1.1);
                return;
            case 'avalanche':
            case 'driving16':
                this.playBass(t, this._noteFreq(0), stepDur * 1.15);
                return;
            case 'straight8':
                if (s % 2 === 0) this.playBass(t, this._noteFreq(0), stepDur * 1.6);
                return;
            case 'sparse':
                if (s % 4 === 2) this.playBass(t, this._noteFreq(0), stepDur * 2.2);
                else if (s % 2 === 0 && I > 0.7) this.playBass(t, this._noteFreq(0), stepDur * 1.4);
                return;
            default: {
                if (this.profile) {
                    const off = this._activePattern[s];
                    if (off !== null && off !== undefined && this._bassStepActive(s)) {
                        this.playBass(t, this._noteFreq(off), stepDur * 1.7);
                    }
                    return;
                }
                const semi = barSpec.cello[s];
                if (semi !== null && semi !== undefined) {
                    const isSanct = this._isSanctuary();
                    if (!isSanct || s === 0 || s === 8) {
                        this.playBass(t, this._absNoteFreq(semi), stepDur * (isSanct ? 4.2 : 2.1));
                    }
                }
            }
        }
    }

    _scheduleSignatures(s, t, phrase) {
        const sig = this._sig;
        if (!sig) return;
        if (sig.fxCycle && this._fxCycleDeg && s % (sig.fxPeriod || 4) === 0) {
            const deg = this._fxCycleDeg[this._fxCycleIdx % this._fxCycleDeg.length];
            this._fxCycleIdx++;
            this.playScreech(t, this._noteFreq(12 + deg), 0.52);
        }
        if (sig.vocalChop && s % (sig.chopStep || 4) === 2 % (sig.chopStep || 4)) {
            const deg = (sig.chopDeg !== undefined) ? sig.chopDeg : 6;
            this._vocalChop(t, this._noteFreq(24 + deg), sig.chopN || 6, (60 / this.bpm) * 0.5);
        }
        if (sig.glassBells && s % 4 === 2) {
            const deg = this._padChord[phrase % this._padChord.length];
            this._glassBell(t, this._noteFreq(24 + deg));
        }
        if (sig.fifthStab && (s === 4 || s === 12)) {
            this.playScreech(t, this._noteFreq(19), 0.22);
        }
        if (sig.tomRoll && s % 4 === 3) {
            this.playTom(t, 146.83, 0.5);
        }
    }

    _vocalChop(t, freq, n = 6, span = 0.3) {
        const dt = span / Math.max(1, n);
        for (let i = 0; i < n; i++) {
            this.playOoh(t + i * dt, freq, dt * 0.9, this.leadBus);
        }
    }

    _glassBell(t, freq) {
        this.playGlassHarmonica(t, freq, 0.9, 0.22);
    }

    // ─────────────────────────────────────────────
    //  调度器（lookahead）+ 8 小节暗黑炼金编曲排程
    // ─────────────────────────────────────────────

    _onBarStart(t) {
        this._activePattern = this._bassPatterns[this._bar % this._bassPatterns.length];

        let newOffset;
        if (this.profile) {
            const phrase = Math.floor(this._bar / 4);
            const cycle = this._driftCycle || this._rootCycle;
            newOffset = cycle[phrase % cycle.length];
        } else {
            newOffset = this._currentBarSpec().rootSemis;
        }
        const offsetChanged = newOffset !== this._rootOffset;
        this._rootOffset = newOffset;
        // 每小节平滑更新三层和声铺底（即便根音不变，和弦内部三音也可能演进如 Dm → Dm(add9)）
        if (this._drone) {
            this._retuneDrone(t);
        } else if (offsetChanged || this._bar >= 0) {
            // 若以单步调度方式运行（未调用 start()），每小节自动铺出 3 层完整立体声和声铺底
            const stepDur = 60 / this.bpm / 4;
            this.playHarmonicPadBed(t, this._currentBarSpec(), stepDur * 15.5);
        }

        if (this._sig) {
            if (this._sig.buildSweep && this._bar % 8 === 0 && this._bar > 0) {
                this.riser((60 / this.bpm) * 2);
            }
            if (this._sig.burstImpact && this._bar % 6 === 2) {
                this.impact();
            }
        }
    }

    _bassStepActive(s) {
        const sub = s % 4;
        const rank = sub === 2 ? 0.15 : (sub === 3 ? 0.4 : 0.7);
        return this.intensity >= rank;
    }

    _scheduleStep(s, t) {
        if (this.sm.muted || this._isContextSuspended()) return;

        const phrase = Math.floor(this._bar / 4);
        const barSpec = this._currentBarSpec();
        const isSanct = this._isSanctuary();
        const stepDur = 60 / this.bpm / 4;

        // ── 1. 皮革仪式战鼓（圣所静默 0 电子底鼓；战斗/Boss 庄严奏响，严格 MONO）──
        if (!isSanct) {
            let kickOn = false;
            if (this.profile) {
                kickOn = this._kickHalf ? (s === 0 || s === 8) : (s % 4 === 0);
            } else if (this.intensity >= 0.78) {
                kickOn = (s === 0 || s === 6 || s === 8 || s === 12);
            } else {
                kickOn = (s === 0 || s === 8 || (s === 14 && this._bar % 2 === 1));
            }
            if (kickOn) {
                this.playKick(t, s === 0 ? 0.84 : 0.68);
                this.duck(t);
            }
        }

        // ── 2. 加速心跳（威胁迫近）──
        if (this.threat > 0.2) {
            const hb = this.threat < 0.4 ? 8 : this.threat < 0.65 ? 4 : this.threat < 0.85 ? 2 : 1;
            if (s % hb === 0) this._heartbeat(t, 0.28 + this.threat * 0.48);
        }

        // ── 3. 第 8 小节末定音鼓过门 ──
        if (!isSanct && this._bar % 8 === 7 && this.intensity > 0.5 && s >= 12) {
            this.playTom(t, 175 - (s - 12) * 18, 0.55);
        }

        // ── 4. 暗黑弓弦大提琴低音（严格 MONO）──
        this._scheduleBass(s, t, barSpec);

        // ── 5. 炼金羽管键琴双弦立体声分解和弦 + 双层立体声玻璃琴旋律 ──
        if (isSanct) {
            if (s % 2 === 0) {
                const semi = barSpec.arp[s];
                const accent = (s === 0 || s === 8) ? 0.30 : (s % 4 === 0 ? 0.23 : 0.18);
                this.playHarpsichordPluck(t, this._absNoteFreq(12 + semi), accent, stepDur * 2.8);
            }
            if (s === 0) {
                this.playGlassHarmonica(t, this._absNoteFreq(barSpec.bell), stepDur * 10, 0.20);
            } else if (s === 8) {
                const offset = this._bar % 2 === 1 ? 5 : 3;
                this.playGlassHarmonica(t, this._absNoteFreq(barSpec.bell + offset), stepDur * 7.5, 0.15);
            }
        } else {
            const playArp = (this.intensity > 0.68) ? true : (s % 2 === 0);
            if (playArp) {
                const semi = this.profile
                    ? this._padChord[(s + this._bar) % this._padChord.length] + 12
                    : barSpec.arp[s] + 12;
                const freq = this.profile ? this._noteFreq(semi) : this._absNoteFreq(semi);
                const vel = (s % 4 === 0) ? 0.26 : 0.16;
                this.playHarpsichordPluck(t, freq, vel, stepDur * 1.9);
            }
            if (s === 0 && this._bar % 2 === 0) {
                this.playGlassHarmonica(t, this._absNoteFreq(barSpec.bell), stepDur * 8, 0.16);
            }
        }

        // ── 6. 黄铜钟表擒纵滴答 & 药杵沙刷 & 铁砧边击 ──
        if (isSanct) {
            if (s % 4 === 0) this.playHat(t, s === 8, 0.24);
        } else if (this.intensity > 0.15) {
            if (this.intensity > 0.72) {
                if (s % 2 === 0) this.playHat(t, s % 4 === 2, 0.42);
                if (this._drumShaker && s % 2 === 1) this.playShaker(t);
                if (s === 12) this.playAnvilRim(t, 0.22);
            } else if (this.intensity > 0.42) {
                if (s % 2 === 0) this.playHat(t, s % 4 === 2, 0.34);
                if (s === 12 && this._bar % 2 === 1) this.playAnvilRim(t, 0.16);
            } else {
                if (s % 4 === 2) this.playHat(t, true, 0.26);
            }
        }

        // ── 7. 三音立体声修道院圣咏合唱 ──
        if (this._allowOoh) {
            if (isSanct) {
                if (s === 0) {
                    const deg = barSpec.chord[this._bar % 2 === 0 ? 1 : 2];
                    this.playOoh(t, this._absNoteFreq(12 + deg), stepDur * 12);
                }
            } else if (this.intensity > 0.42) {
                const chord = this.profile ? this._padChord : barSpec.chord;
                if (this.intensity > 0.78) {
                    if (s % 4 === 0) {
                        const deg = chord[(s / 4) % chord.length];
                        const freq = this.profile ? this._noteFreq(12 + deg) : this._absNoteFreq(12 + deg);
                        this.playOoh(t, freq, stepDur * 3.8);
                    }
                } else if (s === 0 || s === 8) {
                    const deg = chord[(this._bar + (s === 8 ? 2 : 1)) % chord.length];
                    const freq = this.profile ? this._noteFreq(12 + deg) : this._absNoteFreq(12 + deg);
                    this.playOoh(t, freq, stepDur * 6.5);
                }
            }
        }

        // ── 8. 双层立体声哥特簧管与大教堂钟鸣主奏（常规战斗 0.58 起即饱满奏响！）──
        if (!isSanct && this._allowLead && this.intensity >= 0.45) {
            const note = this._leadNotes[this._bar % this._leadNotes.length];
            const leadFreq = this.profile ? this._noteFreq(note) : this._absNoteFreq(note);
            if (s === 0 || s === 12) {
                this.playScreech(t, leadFreq, stepDur * 4.0);
            }
            if (phrase % 2 === 1 && s === 6) {
                const ansFreq = this.profile ? this._noteFreq(note - 3) : this._absNoteFreq(note - 2);
                this.playScreech(t, ansFreq, stepDur * 3.2);
            }
        }

        // ── 9. Boss 专属签名声部 ──
        if (this.profile) this._scheduleSignatures(s, t, phrase);
    }

    setScoreMode(mode,options={}) { return this.director.setScoreMode(mode,options); }
    getScoreMode() { return this.director.scoreMode; }
    setMixProfile(profile,options={}) { return this.mix.setMixProfile(profile,options); }
    getMixProfile() { return this.mix.getMixProfile(); }
    getMixDiagnostics() { return this.mix.getMixDiagnostics(); }
    setLeadFx(values) { return this.mix.depth.setLeadFx(values); }
    getLeadFx() { return this.mix.depth.getLeadFx(); }
    setFormMode(mode) { return this.director.setFormMode(mode); }
    getFormMode() { return this.director.getFormMode(); }
    getMacroFormState() { return this.director.getMacroFormState(); }
    getMacroDiagnostics() { return this.director.getMacroDiagnostics(); }
    seekMacroBar(bar,options) { return this.director.seekMacroBar(bar,options); }
    jumpToMacroSection(section) { return this.seekMacroBar(section); }
    setDrumMonitorMode(mode) { return this.director.setDrumMonitorMode(mode); }
    getDrumMonitorMode() { return this.director.drumMonitor; }
    setDrumMonitor(mode) { return this.setDrumMonitorMode(mode==='full'?'normal':mode); }
    getDrumMonitor() { return this.getDrumMonitorMode()==='normal'?'full':this.getDrumMonitorMode(); }
    triggerDrumFillPreview(id,options) { return this.director.triggerDrumFillPreview(id,options); }
    previewDrumFill(id,options) { return this.triggerDrumFillPreview(id,options); }
    cancelDrumPreview() { return this.director.cancelDrumPreview(); }
    setLeadTimbre(preset) { return this.director.setLeadTimbre(preset); }
    getLeadTimbre() { return this.director.leadTimbre; }
    getTransitionState() { return this.director.getTransitionState(); }
    getTransitionDiagnostics() {
        return {...this.getTransitionState(),scoreMode:this.getScoreMode(),transitionMode:this.director.transitionMode,
            macro:this.getMacroDiagnostics(),leadTimbre:this.getLeadTimbre(),leadFx:this.getLeadFx(),mixProfile:this.getMixProfile(),
            voiceEngine:this.getVoiceEngine(),activeRoles:[...new Set([...this.voices.active].map(v=>v.role))],
            segments:this.transport.getTempoSegments(),morph:this.mix.getMorphState(),motif:this.director.lastMotif,
            harmony:this.director.barPlan?.resolvedChord ?? this.director.barPlan?.chord,
            nextHarmony:this.director.barPlan?.nextChord};
    }
    subscribeTransition(fn) { return this.director.subscribeTransition(fn); }
    cancelMusicalTransition(reason='cancelled') { return this.director.bridge.cancel(reason); }
    requestMusicalScene(target,options) { return this.director.requestMusicalScene(target,options); }
    commitScoreProfile(profile,target) {
        this.sceneMode=profile.scene.startsWith('boss')?'boss':profile.scene;
        this.bossId=target.bossId ?? null;
        this.profile=this._bossProfiles()[this.bossId] ?? BIOMES[this.bossId] ?? null;
        this.section=profile.scene==='boss_rage'?'rage':'calm';
        this.bpm=this._bpmTarget=profile.bpm;
        this.rootFreq=profile.rootHz;
        this.onScoreCommit?.(profile);
    }
    syncProfile(options={}, when=this.ctx.currentTime) {
        return this.director.setScene(this.sceneMode,{bossId:this.bossId,boss:this.profile,
            rage:this.section==='rage',...options},when);
    }

    _scheduler() { this.transport.pump(); }

    scheduleRange({atTime=.08,startBeat=0,endBeat}) {
        if (!this.offline || !Number.isFinite(endBeat)) throw new Error('Invalid offline range');
        this.transport.start({atTime,startBeat,manual:true});
        while (this.transport.nextSlot<endBeat*4) this.transport.dispatch();
    }

    loadSamples(manifest,options) { return this.sampler.load(manifest,options); }
    getVoiceEngine() { return this.sampler.getEngine(); }
    setVoiceEngine(engine) {
        const next = this.sampler.setEngine(engine);
        this.voices.voiceEngine = next;
        this.mix.setSampleBalance(next === 'sample' && this.sampler.getDiagnostics().loaded > 0);
        return next;
    }
    getMusicDiagnostics() { return {...this.getMixDiagnostics(),scoreMode:this.getScoreMode(),
        transitionMode:this.director.transitionMode}; }

    setIntensityLevel(level,options) { this.director.setIntensityLevel(level,options); }
    setTextureVersion(version) { return this.director.setTextureVersion(version); }
    setScoreSeed(seed) { return this.director.setScoreSeed(seed); }
    getTextureDiagnostics() { return this.director.getTextureDiagnostics(); }
    setTextureSolo(ids) { this.director.setTextureSolo(ids); }
    setTextureMuted(ids) { this.director.setTextureMuted(ids); }
    subscribeTexture(listener) { return this.director.subscribeTexture(listener); }
    pauseVeil(on) { this.director.pauseVeil(on); }
    emitMusicEvent(type,payload) { return this.director.emit(type,payload); }

    dispose() {
        if (this.disposed) return;
        this.cancelMusicalTransition('disposed');
        this.stop({immediate:true});
        this.disposed=true;
        this.director.dispose();
        this.transport.dispose();
        this.voices.dispose();
        this.unsubscribeBank();
        if (this.ownsSampler) this.sampler.dispose();
        this.mix.dispose();
        for (const tid of this._cleanupTimers) clearTimeout(tid);
        this._cleanupTimers.clear();
        this._disconnectNodeList([...this.fixedNodes]);
        this.fixedNodes.clear();
    }

    // ─────────────────────────────────────────────
    //  公共控制
    // ─────────────────────────────────────────────

    start() {
        if (this.playing || this.disposed) return;
        if (!this.controlled && this.getScoreMode()==='leitmotif') this.setBpm(this.syncProfile().bpm);
        if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
            try {
                const p = this.ctx.resume();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch { /* ignore */ }
        }
        this.playing = true;
        this.mix.syncLimiterPhase();
        this.transport.start();
    }

    stop(options = {}) {
        const immediate = !!(options && options.immediate);
        this.transport.stop();
        this.director.stop();
        this.voices.releaseAll(this.ctx.currentTime,immediate);
        this.playing = false;
        this.mix.syncLimiterPhase();
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._stopDrone(immediate);
        this._stopApproach(immediate);
        if (immediate) {
            for (const fn of Array.from(this._activeVoiceCleanups)) {
                try { fn(); } catch { /* ignore */ }
            }
        }
    }

    setIntensity(v) {
        this._baseIntensity = Math.max(0, Math.min(1, Number(v)||0));
        this.director.setIntensity(this._baseIntensity);
        this._applyIntensity();
    }

    _applyIntensity() {
        this.intensity = Math.max(this._baseIntensity, this.threat * 0.8);
        const t = this.ctx.currentTime;
        const lead = this.intensity >= 0.45 ? clamp((this.intensity - 0.35) / 0.65, 0, 1) : 0;
        this.leadBus.gain.setTargetAtTime(lead * 0.85, t, 0.5);
        this.bassDrive.gain.setTargetAtTime(0.95 + this.intensity * 0.40, t, 0.5);
        this.delaySend.gain.setTargetAtTime(0.18 + this.intensity * 0.12, t, 0.5);
        this._pumpDepth = (0.80 - this.intensity * 0.12) - this.threat * 0.06;
    }

    // ─────────────────────────────────────────────
    //  威胁/逼近轴
    // ─────────────────────────────────────────────

    setThreat(p) {
        this.threat = Math.max(0, Math.min(1, Number(p)||0));
        this.director.setThreat(this.threat);
        this._applyIntensity();
        this._rideApproach();
        this._applyThreatToDrone();
        this._updateThreatZone();
    }

    setPlayerDanger(ratio) {
        const r = Math.max(0, Math.min(1, Number(ratio) || 0));
        this._playerDanger = r;
        this.director.setPlayerDanger(r);
        if (!this.ctx || this._isContextSuspended()) return;
        const t = this.ctx.currentTime;
        const nextPresence = this.mix.presenceGain(r);
        const nextAir = r > 0.35 ? Math.max(-1.5, 2.4 - r * 3.8) : 2.4;
        try {
            if (this.presenceEQ?.gain) {
                this.presenceEQ.gain.cancelScheduledValues?.(t);
                this.presenceEQ.gain.setTargetAtTime(nextPresence, t, 0.25);
            }
            if (this.airShelf?.gain) {
                this.airShelf.gain.cancelScheduledValues?.(t);
                this.airShelf.gain.setTargetAtTime(nextAir, t, 0.25);
            }
        } catch { /* ignore */ }
    }

    setThreatToBoss(on) { this._threatToBoss = !!on; }

    _startApproach() {
        if (this._approach || !this._canSpawnOscs(1, null, true)) return;
        const c = this.ctx, t = c.currentTime;
        const nodes = [];
        let src = null, bp = null, g = null;
        if (this.sm.noiseBuffer) {
            src = c.createBufferSource();
            src.buffer = this.sm.noiseBuffer; src.loop = true;
            bp = c.createBiquadFilter();
            bp.type = 'bandpass'; bp.Q.value = 4.2; bp.frequency.value = 280;
            g = c.createGain(); g.gain.value = 0.0001;
            src.connect(bp); bp.connect(g); g.connect(this.fxBus);
            src.start(t);
            nodes.push(src, bp, g);
        }
        const sine = c.createOscillator();
        sine.type = 'sine'; sine.frequency.value = 1400;
        const sg = c.createGain(); sg.gain.value = 0.0001;
        sine.connect(sg); sg.connect(this.fxBus);
        sine.start(t);
        nodes.push(sine, sg);
        const cleanup = this._registerVoiceGroup(1, sine, nodes);
        this._approach = { src, bp, g, sine, sg, cleanup };
    }

    _stopApproach(immediate = false) {
        if (!this._approach) return;
        const { src, sine, cleanup } = this._approach;
        this._approach = null;
        const t = this.ctx.currentTime;
        const stopAt = immediate ? t + 0.01 : t + 0.06;
        try {
            if (src) src.stop(stopAt);
            sine.stop(stopAt);
        } catch { /* ignore */ }
        if (immediate) {
            cleanup();
        } else {
            const tid = setTimeout(()=>{ this._cleanupTimers.delete(tid); cleanup(); }, 120);
            if (tid && typeof tid.unref === 'function') tid.unref();
            this._cleanupTimers.add(tid);
        }
    }

    _rideApproach() {
        if (!this._approach || this._isContextSuspended()) return;
        const { bp, g, sine, sg } = this._approach;
        const t = this.ctx.currentTime, p = this.threat;
        if (bp) bp.frequency.setTargetAtTime(280 + p * p * 2600, t, 0.25);
        if (g) g.gain.setTargetAtTime(p < 0.05 ? 0.0001 : 0.04 + p * 0.18, t, 0.25);
        sine.frequency.setTargetAtTime(1400 + p * 2800, t, 0.25);
        sg.gain.setTargetAtTime(p < 0.45 ? 0.0001 : (p - 0.45) * 0.06, t, 0.25);
    }

    _applyThreatToDrone() {
        if (!this._drone || this._isContextSuspended()) return;
        const base = this._noteFreq(0) / 2;
        this._drone.oB.frequency.setTargetAtTime(base * 2 * (1.0 + this.threat * 0.008), this.ctx.currentTime, 0.3);
    }

    _zoneOf(p) { return p >= 0.85 ? 'critical' : p >= 0.6 ? 'danger' : p >= 0.3 ? 'caution' : 'safe'; }

    _updateThreatZone() {
        const z = this._zoneOf(this.threat);
        if (z === this._threatZone) return;
        const order = { safe: 0, caution: 1, danger: 2, critical: 3 };
        const dir = order[z] > order[this._threatZone] ? 'in' : 'out';
        this._threatZone = z;
        this.onThreatZone(z, dir);
    }

    onThreatZone(zone, dir) {
        if (dir === 'in') {
            if (zone === 'caution') this.riser(0.8);
            else if (zone === 'danger') this.impact();
            else if (zone === 'critical') {
                this.impact();
                this._alarm();
                if (this._threatToBoss && this.profile) (this.sm._musicController ?? this).setRage(true);
            }
        } else {
            this.downlifter(0.7);
        }
    }

    _alarm() {
        if (this._isContextSuspended()) return;
        const t = this.ctx.currentTime;
        this.playScreech(t, this._noteFreq(18), 0.32);
        this.playScreech(t + 0.14, this._noteFreq(19), 0.32);
    }

    _heartbeat(t, gain) {
        if (!this._canSpawnOscs(1, t)) return;
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(58, t);
        o.frequency.exponentialRampToValueAtTime(36.71, t + 0.13);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.01, gain), t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g); g.connect(this.subBus);
        o.start(t); o.stop(t + 0.17);
        this._registerVoiceGroup(1, o, [o, g], t + 0.17, t);
    }

    setVolume(v) {
        const vol = Math.max(0, Math.min(1, v));
        this.musicGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
    }

    /**
     * [Ver 15.1] 方案 C 混合音乐等功率平滑控制合成乐床增益（sin/cos 恒功率曲线，不影响 fxBus 过渡特效）
     */
    setBedGain(target = 1.0, fadeSec = 1.25, now = this.ctx.currentTime) {
        if (!this.bedGain) return;
        const safeTarget = Math.max(0.0001, Math.min(1.0, Number(target) || 0.0001));
        const safeFade = Math.max(0.05, Number(fadeSec) || 1.25);
        const cur = Math.max(0.0001, Number(this.bedGain.gain.value) || safeTarget);
        this._lastBedFadeSec = safeFade;
        this._lastBedFadeCurve = scheduleEqualPowerRamp(this.bedGain.gain, cur, safeTarget, now, safeFade);
    }

    getVolume() { return this.musicGain.gain.value; }

    setBpm(b) {
        this.bpm=this._bpmTarget=clamp(Number(b)||96,60,200);
        this.transport.setTempoAtBeat(this.bpm,this.transport.nextSlot/4);
        this._syncDelay();
    }
    glideBpm(b) {
        this._bpmTarget=clamp(Number(b)||96,60,200);
        if (this.transport.running) this.transport.glideTempo(this._bpmTarget);
        else this.setBpm(this._bpmTarget);
    }

    setRootFreq(f) {
        if (!Number.isFinite(f) || f <= 0) return;
        this.rootFreq = f;
        if (!this.controlled && this.director) this.director.profile.rootHz = f;
    }
    isPlaying() { return this.playing; }
}

export { MusicEngine };
