import { localAudioEnabled } from './render/local_audio.js';
import { SfxPackLoader } from './audio/sfx_pack_loader.js';
import { installPeakLimiter } from './audio/bgm_mix.js';
import {
    DARK_ALCHEMY_SFX_SLOTS,
    EXTENDED_ALCHEMY_SFX_SLOTS,
    DEFAULT_AUDIO_MANIFEST_URL,
    fetchAudioPackManifest,
    getAudioPackMode,
    normalizeAudioPackManifest,
    setAudioPackModeStorage,
} from './audio/audio_pack_manifest.js';

/**
 * src/audio.js — [Ver 13.7 · v6.5] 炼金共鸣混合音频引擎（Alchemical Resonator + 方案 C Foley 采样层）
 *
 * 架构重构要点：
 *  1) 全站唯一 AudioContext（彻底收编倍率熔炉与抽弹珠的零散 AudioContext，统一受静音/音量/切后台挂起控制）；
 *  2) 信号总线：
 *     Dry SFX (StereoPan) ──┐
 *                           ├─► High-Pass (28Hz 去直流) ─► Warm High-Shelf (-2.5dB@6.5kHz) ─► masterGain ─► DynamicsCompressor ─► out
 *     Wet Send (Room/Hall) ─┴─► 阻尼低通立体声卷积混响（高频随时间自然衰减，告别白噪金属嘶嘶声）
 *  3) 统一 D 大调五声炼金音阶（ALCHEMY_SCALE_HZ）：钉盘碰撞、连击递增、熔炉滚落与 3D 展示天然和谐共鸣；
 *  4) 补全所有此前落入 400Hz 默认哔声的元素/战斗触发（pyro / cryo / lightning / venom / explosion / collect / wind / sword / prism）；
 *  5) 专属演出音景组：
 *     - 3D 合成逐颗特写慢动作（playFusionOrbShowcase / playFusionCharge / playFusionBurst / playFusionPeg / playFusionSlotLand）；
 *     - 三段式炼金分馏仪高稀有度慢动作金光（playGachaRareSlowMo / playGachaGoldenReveal / playGachaShakerClink / playGachaWheelSlot / ...）；
 *     - 淬火成败与黑曜石/黄铜触觉 UI 拟音（playRefineOutcome / playUiClick）；
 *  6) 并发声部软上限（MAX_ACTIVE_VOICES = 28）+ 按事件冷却防抖，高并发弹幕永不爆音削波。
 */

/**
 * D 大调 / B 小调五声炼金音阶（D4 → F#6，13 级和谐音高）
 */
export const ALCHEMY_SCALE_HZ = Object.freeze([
    293.66, // 0: D4
    329.63, // 1: E4
    369.99, // 2: F#4
    440.00, // 3: A4
    493.88, // 4: B4
    587.33, // 5: D5
    659.25, // 6: E5
    739.99, // 7: F#5
    880.00, // 8: A5
    987.77, // 9: B5
    1174.66, // 10: D6
    1318.51, // 11: E6
    1479.98, // 12: F#6
]);

/**
 * [Ver 14.0] 暗黑炼金铁砧专属 D 小调音阶（与 D 小调哥特战斗 BGM 天然和声共鸣）
 */
export const ANVIL_D_MINOR_SCALE_HZ = Object.freeze([
    293.66, // 0: D4  (阶段一第1锤)
    329.63, // 1: E4  (阶段一第2锤)
    349.23, // 2: F4  (阶段一第3锤 / 合格塑形基音)
    392.00, // 3: G4  (超锻 +1 T1)
    440.00, // 4: A4  (超锻 +2 T2)
    466.16, // 5: Bb4 (超锻 +3 T3 · 极度张力导音)
    523.25, // 6: C5  (极淬泛音)
    587.33, // 7: D5  (超锻 +4 T4 · 神匠封顶八度解决)
    698.46, // 8: F5  (神匠和弦上三音)
    880.00, // 9: A5  (神匠和弦高五音)
]);

const MAX_NORMAL_VOICES = 20;
const HIGH_PRIORITY_RESERVE = 8;
const MAX_ACTIVE_VOICES = MAX_NORMAL_VOICES + HIGH_PRIORITY_RESERVE;
const WORKSHOP_AMBIENCE_STORAGE_KEY = 'ea_workshop_ambience';

function readWorkshopAmbiencePref() {
    try {
        if (typeof localStorage !== 'undefined') {
            return localStorage.getItem(WORKSHOP_AMBIENCE_STORAGE_KEY) !== 'false';
        }
    } catch { /* ignore */ }
    return true;
}

function writeWorkshopAmbiencePref(enabled) {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(WORKSHOP_AMBIENCE_STORAGE_KEY, enabled ? 'true' : 'false');
        }
    } catch { /* ignore */ }
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function nowPerfMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}

/**
 * [V15.4 · QA 铁律 11] WebAudio 曲线调度互斥：任何 setTargetAtTime 之前必须先
 * `cancelAndHoldAtTime` / `cancelScheduledValues`，避免 Chrome 在
 * `setValueCurveAtTime` 活跃窗内抛 NotSupportedError。
 * 与 audio/stem_bgm_player.js 内同名实现同构（该文件私有，故此处自持一份并导出）。
 *
 * @param {AudioParam|null} param
 * @param {number} targetVal
 * @param {number} startTime  绝对 AudioContext 时间
 * @param {number} timeConstant 秒
 * @returns {boolean} 是否成功调度
 */
export function safeSetTarget(param, targetVal, startTime, timeConstant = 0.06) {
    if (!param || typeof param.setTargetAtTime !== 'function') return false;
    const t = Number.isFinite(startTime) ? startTime : 0;
    const tc = Math.max(0.005, Number(timeConstant) || 0.06);
    try {
        if (typeof param.cancelAndHoldAtTime === 'function') {
            param.cancelAndHoldAtTime(t);
        } else if (typeof param.cancelScheduledValues === 'function') {
            const curVal = Number.isFinite(param.value) ? param.value : targetVal;
            param.cancelScheduledValues(t);
            if (typeof param.setValueAtTime === 'function') param.setValueAtTime(curVal, t);
        }
        param.setTargetAtTime(targetVal, t, tc);
        return true;
    } catch {
        try { param.value = targetVal; } catch { /* ignore */ }
        return false;
    }
}

class SoundManager {
    constructor(options = {}) {
        const AudioCtx = (typeof window !== 'undefined')
            ? (window.AudioContext || window.webkitAudioContext)
            : null;
        if (!options.ctx && !AudioCtx) {
            throw new Error('Web Audio API is unavailable in this environment');
        }
        this.ctx = options.ctx || new AudioCtx();
        this._ownsContext = !options.ctx;
        this._disposed = false;
        this._voiceReleases = new Map();
        this._eventIds = new Map();
        this._onSfxEvent = options.onSfxEvent;
        this._sfxVoiceId = 0;
        this._packRequest = 0;
        this._fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
        this.muted = false;
        this.sfxVolume = 1.0;
        this.bgmVolume = 1.0;
        this._activeNormalVoices = 0;
        this._activeHighVoices = 0;
        this._activeVoices = 0;
        this._burstMergeMap = new Map();
        this._microDuckTimers = new Map();
        this._pegStreak = 0;
        this._lastPegStreakAt = 0;

        // 1. 主音量与分轨总线
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.36;

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmVolume;

        // 2. [Ver 15.1] 分轨独立音色总线（SFX 与 BGM 彻底隔离：SFX 走 fxBus 暖削毛刺+柔和胶水，BGM 保留完整高频空气层）
        this.dcBlocker = this.ctx.createBiquadFilter();
        this.dcBlocker.type = 'highpass';
        this.dcBlocker.frequency.setValueAtTime(28, this.ctx.currentTime);
        this.dcBlocker.Q.setValueAtTime(0.7, this.ctx.currentTime);

        this.fxBus = this.ctx.createGain();
        this.fxBus.gain.value = 1.0;

        this.bgmToneBus = this.ctx.createGain();
        this.bgmToneBus.gain.value = 1.0;

        this.warmthShelf = this.ctx.createBiquadFilter();
        this.warmthShelf.type = 'highshelf';
        this.warmthShelf.frequency.setValueAtTime(6800, this.ctx.currentTime);
        this.warmthShelf.gain.setValueAtTime(-2.0, this.ctx.currentTime);

        // SFX 独立胶水压缩（不污染 BGM 动态，防止密集钉盘连击刺耳）
        this.sfxGlueComp = this.ctx.createDynamicsCompressor();
        this.sfxGlueComp.threshold.setValueAtTime(-18, this.ctx.currentTime);
        this.sfxGlueComp.knee.setValueAtTime(12, this.ctx.currentTime);
        this.sfxGlueComp.ratio.setValueAtTime(2.8, this.ctx.currentTime);
        this.sfxGlueComp.attack.setValueAtTime(0.01, this.ctx.currentTime);
        this.sfxGlueComp.release.setValueAtTime(0.20, this.ctx.currentTime);

        this.sfxSoftClipper = typeof this.ctx.createWaveShaper === 'function'
            ? this.ctx.createWaveShaper()
            : null;
        if (this.sfxSoftClipper) {
            this.sfxSoftClipper.curve = this._createSoftClipperCurve(1.35, 512);
            this.sfxSoftClipper.oversample = '2x';
        }

        // 3. 柔和主总线动态压缩限幅（防多弹齐发削波）
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-18, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(24, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

        // 主链路：
        // - SFX: sfxGain -> fxBus -> sfxSoftClipper -> warmthShelf -> sfxGlueComp -> dcBlocker -> masterGain -> compressor -> destination
        // - BGM: bgmGain -> bgmToneBus -> dcBlocker -> masterGain -> compressor -> destination（保留 >6kHz 空气层）
        this.sfxGain.connect(this.fxBus);
        if (this.sfxSoftClipper) {
            this.fxBus.connect(this.sfxSoftClipper);
            this.sfxSoftClipper.connect(this.warmthShelf);
        } else {
            this.fxBus.connect(this.warmthShelf);
        }
        this.warmthShelf.connect(this.sfxGlueComp);
        this.sfxGlueComp.connect(this.dcBlocker);
        this.bgmGain.connect(this.bgmToneBus);
        this.bgmToneBus.connect(this.dcBlocker);
        this.dcBlocker.connect(this.masterGain);
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
        this.masterReady=installPeakLimiter(this.ctx, this.compressor, this.ctx.destination, () => this._disposed).then(node => {
            if (this._disposed) node?.disconnect();
            this.masterLimiter=node;
            return !!node;
        });

        // [Ver 16.2 · Tier 3] 暗黑炼金工坊低电平环境音总线（-24dB 炉火微响 + 玻璃蒸馏气泡）
        this.workshopAmbienceEnabled = typeof options.workshopAmbienceEnabled === 'boolean'
            ? options.workshopAmbienceEnabled
            : readWorkshopAmbiencePref();
        this.ambienceGain = this.ctx.createGain();
        this.ambienceGain.gain.value = 0.0001;
        this.ambienceGain.connect(this.dcBlocker);
        this._ambienceActive = false;
        this._ambienceWanted = false;
        this._ambienceScene = 'workshop';
        this._ambienceBed = null;
        this._ambienceTimer = null;
        this._ambienceStopTimer = null;

        // 4. 阻尼立体声石室混响总线（仅 SFX 钉盘弹珠 & 演出共用，绝不与 BGM 发送混响共享）
        this.pegReverbNode = this._createReverbNode(0.82, 1.9);
        this.pegReverbNode._sfxOnly = true;
        this.pegReverbNode.connect(this.sfxGain);

        this.pegDryGain = this.ctx.createGain();
        this.pegDryGain.gain.value = 0.72;
        this.pegDryGain.connect(this.sfxGain);

        this.pegWetGain = this.ctx.createGain();
        this.pegWetGain.gain.value = 0.34;
        this.pegWetGain.connect(this.pegReverbNode);

        this.hallWetGain = this.ctx.createGain();
        this.hallWetGain.gain.value = 0.52;
        this.hallWetGain.connect(this.pegReverbNode);

        // 5. 白噪声缓冲（打击瞬态 / 火焰 / 闪电 / 滚动拟音复用）
        this.noiseBuffer = this.createNoiseBuffer();
        this.lastPlayTime = {};

        // 6. 本地预览采样清单（保留兼容，生产环境无本地文件时全程序化合成）
        this.sampleBuffers = {};
        this.sampleLoadPromises = {};
        this.sampleFailed = new Set();
        this.sampleManifest = localAudioEnabled() ? {
            shoot_laser_1: 'assets/audio-local/sfx/shoot_laser_1.wav',
            shoot_laser_2: 'assets/audio-local/sfx/shoot_laser_2.wav',
            shoot_laser_5: 'assets/audio-local/sfx/shoot_laser_5.wav',
            shoot_zip_1: 'assets/audio-local/sfx/shoot_zip_1.wav',
            hit_peg_2: 'assets/audio-local/sfx/hit_peg_2.wav',
            hit_peg_3: 'assets/audio-local/sfx/hit_peg_3.wav',
            hit_peg_4: 'assets/audio-local/sfx/hit_peg_4.wav',
            hit_bounce_7: 'assets/audio-local/sfx/hit_bounce_7.wav',
            hit_switch_3: 'assets/audio-local/sfx/hit_switch_3.wav',
            enemy_hit_1: 'assets/audio-local/sfx/enemy_hit_1.wav',
            enemy_hit_5: 'assets/audio-local/sfx/enemy_hit_5.wav',
            enemy_hit_6: 'assets/audio-local/sfx/enemy_hit_6.wav',
            slash_swoosh_1: 'assets/audio-local/sfx/slash_swoosh_1.wav',
            slash_swoosh_2: 'assets/audio-local/sfx/slash_swoosh_2.wav',
            slash_swoosh_3: 'assets/audio-local/sfx/slash_swoosh_3.wav',
            slash_zip_2: 'assets/audio-local/sfx/slash_zip_2.wav',
            collect_bell_4: 'assets/audio-local/sfx/collect_bell_4.wav',
            collect_bell_5: 'assets/audio-local/sfx/collect_bell_5.wav',
            collect_switch_1: 'assets/audio-local/sfx/collect_switch_1.wav',
            split_glitch_2: 'assets/audio-local/sfx/split_glitch_2.wav',
            split_glitch_3: 'assets/audio-local/sfx/split_glitch_3.wav',
            split_glitch_4: 'assets/audio-local/sfx/split_glitch_4.wav',
            shatter_artifact_1: 'assets/audio-local/sfx/shatter_artifact_1.wav',
            shatter_artifact_3: 'assets/audio-local/sfx/shatter_artifact_3.wav',
            shatter_artifact_5: 'assets/audio-local/sfx/shatter_artifact_5.wav',
            lightning_laser_3: 'assets/audio-local/sfx/lightning_laser_3.wav',
            lightning_laser_4: 'assets/audio-local/sfx/lightning_laser_4.wav',
            explosion_sub_16: 'assets/audio-local/sfx/explosion_sub_16.wav',
            explosion_sub_18: 'assets/audio-local/sfx/explosion_sub_18.wav',
            explosion_sub_19: 'assets/audio-local/sfx/explosion_sub_19.wav',
        } : {};
        this.sampleGroups = {
            shootCore: ['shoot_laser_1', 'shoot_laser_2', 'shoot_laser_5'],
            shootTransient: ['shoot_zip_1'],
            pegCore: ['hit_peg_2', 'hit_peg_3', 'hit_peg_4'],
            bounceCore: ['hit_bounce_7', 'hit_switch_3'],
            enemyCore: ['enemy_hit_1', 'enemy_hit_5', 'enemy_hit_6'],
            slashCore: ['slash_swoosh_1', 'slash_swoosh_2', 'slash_swoosh_3'],
            slashTransient: ['slash_zip_2'],
            collectCore: ['collect_bell_4', 'collect_bell_5', 'collect_switch_1'],
            splitCore: ['split_glitch_2', 'split_glitch_3', 'split_glitch_4'],
            shatterCore: ['shatter_artifact_1', 'shatter_artifact_3', 'shatter_artifact_5'],
            lightningCore: ['lightning_laser_3', 'lightning_laser_4'],
            explosionCore: ['explosion_sub_16', 'explosion_sub_18', 'explosion_sub_19'],
            powerupCore: ['collect_bell_4', 'collect_bell_5'],
        };
        this.sampleRoundRobin = {};
        this._preloadLocalSamples();

        // 7. [Ver 13.7] 方案 C 生产级暗黑炼金 Foley 拟音包（从 assets/audio/manifest.json 静默加载，零 404，缺失自动无损回退合成）
        this.audioPackMode = options.audioPackMode === 'synth' || options.audioPackMode === 'hybrid'
            ? options.audioPackMode
            : getAudioPackMode();
        this.audioPackManifest = normalizeAudioPackManifest(null, false);
        this._sfxLoader = new SfxPackLoader(this.ctx, this._fetchImpl);
        this.packBuffers = this._sfxLoader.buffers;
        this.packLoadPromises = this._sfxLoader.pending;
        this.packFailedUrls = this._sfxLoader.failed;
        this.packRoundRobin = {};
        if (options.manifest) {
            this.packReady = this.applyProductionAudioPack(options.manifest);
        } else if (options.autoLoadManifest !== false) {
            this.packReady = this.loadProductionAudioPack(options.manifestUrl || DEFAULT_AUDIO_MANIFEST_URL, { preload: 'critical' });
        }
    }

    // ─────────────────────────────────────────────
    //  基础 DSP / 混响 / 声像 / 音阶工具
    // ─────────────────────────────────────────────

    /**
     * 阻尼石室立体声卷积混响 IR（时间越往后低通越深，呈现温暖黄铜/石室空间感而非刺耳嘶嘶声）
     */
    _createReverbNode(decay = 0.82, duration = 1.9) {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.max(256, Math.floor(sampleRate * duration));
        const impulse = this.ctx.createBuffer(2, length, sampleRate);
        const preDelaySamples = Math.floor(sampleRate * 0.012);
        for (let ch = 0; ch < 2; ch++) {
            const data = impulse.getChannelData(ch);
            let lp = 0;
            for (let i = 0; i < length; i++) {
                if (i < preDelaySamples) {
                    data[i] = 0;
                    continue;
                }
                const progress = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
                const env = Math.pow(1 - progress, decay * 6.5);
                // 动态一阶低通系数：早期反射清亮，尾音迅速转暖
                const alpha = clamp(0.42 * (1 - progress * 0.85), 0.04, 0.42);
                const white = (Math.random() * 2 - 1);
                lp = lp + alpha * (white - lp);
                data[i] = lp * env;
            }
        }
        const convolver = this.ctx.createConvolver();
        convolver.buffer = impulse;
        return convolver;
    }

    /**
     * [Ver 15.1] 大教堂真指数衰减立体声卷积混响 IR（供 BGM 分轨胶水总线独立调用，与 SFX pegReverbNode 物理隔离）
     */
    _createCathedralReverbNode(duration = 2.05, rt60 = 1.95) {
        const dur = clamp(Number(duration) || 2.05, 1.6, 2.4);
        const safeRt60 = clamp(Number(rt60) || 1.95, 1.4, 2.35);
        const sampleRate = this.ctx.sampleRate || 44100;
        const length = Math.max(512, Math.floor(sampleRate * dur));
        const impulse = this.ctx.createBuffer(2, length, sampleRate);
        const preDelaySamples = Math.floor(sampleRate * 0.016);
        const decayRate = 6.907755 / safeRt60;
        for (let ch = 0; ch < 2; ch++) {
            const data = impulse.getChannelData(ch);
            let lp = 0;
            for (let i = 0; i < length; i++) {
                if (i < preDelaySamples) {
                    data[i] = 0;
                    continue;
                }
                const tSec = (i - preDelaySamples) / sampleRate;
                const progress = tSec / Math.max(0.01, dur - 0.016);
                const env = Math.exp(-decayRate * tSec);
                const alpha = clamp(0.62 * (1 - progress * 0.65), 0.14, 0.62);
                const white = (Math.random() * 2 - 1);
                lp = lp + alpha * (white - lp);
                data[i] = lp * env;
            }
        }
        const convolver = this.ctx.createConvolver();
        convolver.buffer = impulse;
        convolver._bgmDedicated = true;
        return convolver;
    }

    _connectToPegBus(node) {
        node.connect(this.pegDryGain);
        node.connect(this.pegWetGain);
    }

    _connectOutput(node, output = 'master', pan = 0) {
        let outNode = node;
        if (pan && Math.abs(pan) > 0.01 && typeof this.ctx.createStereoPanner === 'function') {
            try {
                const panner = this.ctx.createStereoPanner();
                panner.pan.setValueAtTime(clamp(pan, -0.85, 0.85), this.ctx.currentTime);
                node.connect(panner);
                outNode = panner;
            } catch { /* fallback mono */ }
        }
        if (output === 'peg') {
            this._connectToPegBus(outNode);
        } else if (output === 'hall') {
            outNode.connect(this.sfxGain);
            outNode.connect(this.hallWetGain);
        } else {
            outNode.connect(this.sfxGain);
        }
        return outNode;
    }

    _ensureContextActive() {
        if (!this.ctx || this.muted) return;
        if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
            try {
                const p = this.ctx.resume();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch { /* ignore */ }
        }
    }

    _createSoftClipperCurve(drive = 1.35, samples = 512) {
        const n = Math.max(64, Math.floor(samples) || 512);
        const curve = new Float32Array(n);
        const d = Math.max(0.2, Number(drive) || 1.35);
        const norm = Math.tanh(d) || 1;
        for (let i = 0; i < n; i++) {
            const x = (i * 2) / (n - 1) - 1;
            curve[i] = Math.tanh(x * d) / norm;
        }
        return curve;
    }

    _resolveSpatialPan(opts = null, fallback = 0) {
        if (opts && typeof opts === 'object') {
            if (Number.isFinite(opts.pan)) return clamp(opts.pan, -0.65, 0.65);
            if (Number.isFinite(opts.x) && Number.isFinite(opts.width) && opts.width > 0) {
                return clamp(((opts.x / opts.width) * 2 - 1) * 0.65, -0.65, 0.65);
            }
        }
        return clamp(Number(fallback) || 0, -0.65, 0.65);
    }

    _canSpawnVoice(priority = 'normal') {
        if (this._disposed || this.muted || !this.ctx) return false;
        this._ensureContextActive();
        const total = this._activeNormalVoices + this._activeHighVoices;
        if (priority === 'high') {
            return total < MAX_ACTIVE_VOICES;
        }
        return this._activeNormalVoices < MAX_NORMAL_VOICES && total < MAX_ACTIVE_VOICES;
    }

    _trackVoice(sourceNode, priority = 'normal', nodes = [], onEnd = null) {
        const bucket = priority === 'high' ? '_activeHighVoices' : '_activeNormalVoices';
        this[bucket] += 1;
        this._activeVoices = this._activeNormalVoices + this._activeHighVoices;
        let released = false;
        const release = () => {
            if (released) return;
            released = true;
            this[bucket] = Math.max(0, this[bucket] - 1);
            this._activeVoices = this._activeNormalVoices + this._activeHighVoices;
            this._voiceReleases.delete(sourceNode);
            sourceNode.onended = null;
            for (const node of new Set([sourceNode, ...nodes])) {
                try { node.disconnect(); } catch { /* already detached */ }
            }
            onEnd?.();
        };
        try {
            this._voiceReleases.set(sourceNode, release);
            sourceNode.onended = release;
        } catch { /* ignore */ }
        return release;
    }

    _checkBurstMerge(key, windowMs = 40) {
        if (!key || !windowMs || windowMs <= 0) {
            return { allow: true, gainScale: 1.0, count: 1 };
        }
        const now = nowPerfMs();
        const entry = this._burstMergeMap.get(key);
        if (!entry) {
            this._burstMergeMap.set(key, { lastAt: now, pending: 0 });
            return { allow: true, gainScale: 1.0, count: 1 };
        }
        if (now - entry.lastAt < windowMs) {
            entry.pending = Math.min(32, entry.pending + 1);
            return { allow: false, gainScale: 0, count: entry.pending };
        }
        const count = 1 + entry.pending;
        const gainScale = clamp(1 + Math.log2(count) * 0.14, 1.0, 1.38);
        entry.lastAt = now;
        entry.pending = 0;
        return { allow: true, gainScale, count };
    }

    _playSubPunch({
        startFreq = 98,
        endFreq = 44,
        volume = 0.11,
        duration = 0.095,
        pan = 0,
        priority = 'normal',
        output = 'master',
    } = {}) {
        return this._playSafeToneLayer({
            type: 'sine',
            freq: startFreq,
            endFreq,
            volume,
            duration,
            attack: 0.002,
            glide: Math.max(0.025, duration * 0.42),
            output,
            pan: clamp((Number(pan) || 0) * 0.35, -0.35, 0.35),
            priority,
        });
    }

    _checkCooldown(key, ms) {
        if (!ms || ms <= 0) return true;
        const now = nowPerfMs();
        if (now - this.lastPlayTime[key] < ms) return false;
        this.lastPlayTime[key] = now;
        return true;
    }

    scaleFreq(step = 0, octaveShift = 0) {
        const len = ALCHEMY_SCALE_HZ.length;
        const safeStep = Math.floor(Number(step) || 0);
        const idx = ((safeStep % len) + len) % len;
        const extraOct = Math.floor(safeStep / len) + octaveShift;
        return ALCHEMY_SCALE_HZ[idx] * Math.pow(2, clamp(extraOct, -2, 2));
    }

    _preloadLocalSamples() {
        Object.keys(this.sampleManifest).forEach(key => this._loadSample(key));
    }

    // ─────────────────────────────────────────────
    //  [Ver 13.7] 方案 C 生产级暗黑炼金 Foley 采样包（零 404 无损回退）
    // ─────────────────────────────────────────────

    setAudioPackMode(mode, { persist = true } = {}) {
        const next = mode === 'synth' ? 'synth' : 'hybrid';
        this.audioPackMode = next;
        if (persist) setAudioPackModeStorage(next);
        return this.audioPackMode;
    }

    getAudioPackMode() {
        return this.audioPackMode;
    }

    loadProductionAudioPack(manifestUrl = DEFAULT_AUDIO_MANIFEST_URL, options = {}) {
        const request = ++this._packRequest;
        return fetchAudioPackManifest(manifestUrl)
            .then(manifest => request === this._packRequest
                ? this.applyProductionAudioPack(manifest, options) : this.audioPackManifest)
            .catch(() => this.audioPackManifest);
    }

    async applyProductionAudioPack(manifest, { preload = 'all' } = {}) {
        if (this._disposed) return this.audioPackManifest;
        this._packRequest++;
        // core passes the same input to the music controller, even when the
        // new pack intentionally removes its instruments section.
        this._appliedPackSource = manifest;
        this.audioPackManifest = normalizeAudioPackManifest(manifest, !!manifest?.loaded);
        const previous = this._sfxLoader.key;
        const ready = this._sfxLoader.prepare(this.audioPackManifest, preload);
        if (previous !== this._sfxLoader.key) this.packRoundRobin = {};
        const current = this.audioPackManifest;
        await ready;
        if (this._onSfxEvent && current === this.audioPackManifest) {
            for (const [id, slot] of Object.entries(current.sfx)) {
                const urls = slot.urls.filter(url => this.packBuffers.has(url));
                if (urls.length) this._sfxEvent('ready', id, { urls, readyCount: urls.length });
            }
        }
        return this.audioPackManifest;
    }

    _loadPackAudioUrl(url) {
        return this._sfxLoader.load(url);
    }

    _sfxEvent(type, slotId, details) {
        if (!this._onSfxEvent) return;
        try { this._onSfxEvent({ type, slotId, ...details }); } catch { /* instrumentation is optional */ }
    }

    // Only successful starts consume a turn. Keep the cursor in manifest order
    // even when individual variants finish decoding out of order.
    _playFoleySlot(slotId, options = {}) {
        if (this._disposed || this.muted || this.audioPackMode !== 'hybrid') return false;
        const slot = this.audioPackManifest.sfx[slotId];
        if (!slot?.urls.length) {
            this._sfxEvent('fallback', slotId, { reason: 'missing', synthUsed: true });
            return false;
        }
        const { urls, mixMode } = slot;
        const priority = options.priority || 'normal';
        const cursor = this.packRoundRobin[slotId] ?? 0;
        let index = -1;
        for (let i = 0; i < urls.length; i++) {
            const candidate = (cursor + i) % urls.length;
            const url = urls[candidate];
            if (!this.packBuffers.has(url)) {
                if (!this.packFailedUrls.has(url) && !this.packLoadPromises.has(url)) this._loadPackAudioUrl(url);
            } else if (index < 0 && (!options.variant || options.variant === candidate + 1)) {
                index = candidate;
            }
        }
        if (index < 0) {
            this._sfxEvent('fallback', slotId, { reason: 'not-ready', synthUsed: !options.variant });
            return false;
        }
        const result = mixMode === 'replace' ? 'replaced' : 'layered';
        const cooldown = Number(options.cooldown) || 0;
        const key = 'foley:' + (options.cooldownKey ?? slotId);
        const now = nowPerfMs();
        if (cooldown && now - this.lastPlayTime[key] < cooldown) {
            this._sfxEvent('skip', slotId, { reason: 'cooldown', cooldownRemainingMs: cooldown - (now - this.lastPlayTime[key]) });
            return result;
        }
        if (!this._canSpawnVoice(priority)) {
            this._sfxEvent('skip', slotId, { reason: 'pool' });
            return false;
        }
        let source, gain, release;
        try {
            const startAt = this.ctx.currentTime + Math.max(0, Number(options.delay) || 0);
            source = this.ctx.createBufferSource();
            gain = this.ctx.createGain();
            source.buffer = this.packBuffers.get(urls[index]);
            const rate = clamp(this._resolveRange(options.rate ?? slot.rateRange) * (options.rateMul ?? 1), 0.5, 2);
            const volume = clamp(this._resolveRange(options.volume ?? slot.gain) * (options.volumeMul ?? 1), 0.01, 1.2);
            const pan = clamp(options.pan || 0, -0.85, 0.85);
            source.playbackRate.setValueAtTime(rate, startAt);
            gain.gain.setValueAtTime(volume, startAt);
            if (options.fadeOut) gain.gain.exponentialRampToValueAtTime(0.001, startAt + options.fadeOut);
            source.connect(gain);
            const output = this._connectOutput(gain, options.output || slot.bus, pan);
            const voiceId = ++this._sfxVoiceId;
            let started = false;
            release = this._trackVoice(source, priority, [gain, output], this._onSfxEvent ? () => {
                if (started) this._sfxEvent('ended', slotId, { voiceId, duration: Math.max(0, this.ctx.currentTime - startAt) });
            } : null);
            source.start(startAt);
            started = true;
            if (options.duration) source.stop(startAt + options.duration);
            if (!options.variant) this.packRoundRobin[slotId] = (index + 1) % urls.length;
            if (cooldown) this.lastPlayTime[key] = now;
            this._sfxEvent('play', slotId, { voiceId, variant: index + 1, when: startAt, gain: volume, rate, pan, mode: mixMode });
            return result;
        } catch {
            if (release) {
                try { source.stop(); } catch { /* start failed */ }
                release();
            }
            else {
                source?.disconnect();
                gain?.disconnect();
            }
            return false;
        }
    }

    getAudioPackStatus() {
        const slots = Object.values(this.audioPackManifest.sfx);
        const baseSlots = Object.keys(DARK_ALCHEMY_SFX_SLOTS).length;
        const extendedSlots = Object.keys(EXTENDED_ALCHEMY_SFX_SLOTS).length;
        let decodedBytes = 0;
        for (const buffer of this.packBuffers.values()) {
            decodedBytes += (buffer.length || 0) * (buffer.numberOfChannels || 1) * 4;
        }
        return {
            mode: this.audioPackMode,
            manifestLoaded: this.audioPackManifest.loaded,
            packName: this.audioPackManifest.packName,
            sfx: {
                totalSlots: baseSlots + extendedSlots, baseSlots, extendedSlots,
                configuredSlots: slots.filter(s => s.urls.length).length,
                loadedSlots: slots.filter(s => s.urls.some(url => this.packBuffers.has(url))).length,
                loadedFiles: this.packBuffers.size, failedFiles: this.packFailedUrls.size,
                pendingFiles: this.packLoadPromises.size, decodedBytes,
                activeNormalVoices: this._activeNormalVoices, activeHighVoices: this._activeHighVoices,
            },
        };
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.muted = true;
        this._packRequest++;
        this._onSfxEvent = null;
        this._sfxLoader.reset();
        this.stopWorkshopAmbience({ immediate: true });
        for (const timer of this._microDuckTimers.values()) clearTimeout(timer);
        this._microDuckTimers.clear();
        for (const entry of this._fallbackDucks?.values() ?? []) clearTimeout(entry.timer);
        this._fallbackDucks?.clear();
        for (const [source, release] of this._voiceReleases) {
            try { source.stop(); } catch { /* already ended */ }
            release();
        }
        this._burstMergeMap.clear();
        this._eventIds.clear();
        this.lastPlayTime = {};
        this.packRoundRobin = {};
        this.sampleBuffers = {};
        this.sampleLoadPromises = {};
        this.sampleFailed.clear();
        for (const node of [this.pegDryGain, this.pegWetGain, this.hallWetGain, this.pegReverbNode,
            this.sfxGain, this.fxBus, this.sfxSoftClipper, this.warmthShelf, this.sfxGlueComp,
            this.bgmGain, this.bgmToneBus, this.ambienceGain, this.dcBlocker, this.masterGain,
            this.compressor, this.masterLimiter]) node?.disconnect();
        if (this._ownsContext && this.ctx.state !== 'closed') this.ctx.close?.().catch(() => {});
    }

    _loadSample(key) {
        if (this.sampleBuffers[key]) return Promise.resolve(this.sampleBuffers[key]);
        if (this.sampleLoadPromises[key]) return this.sampleLoadPromises[key];
        if (this.sampleFailed.has(key)) return Promise.resolve(null);

        const url = this.sampleManifest[key];
        if (!url || typeof fetch !== 'function') return Promise.resolve(null);

        const promise = fetch(url)
            .then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.arrayBuffer();
            })
            .then(arrayBuffer => this.ctx.decodeAudioData(arrayBuffer))
            .then(buffer => {
                if (!this._disposed) this.sampleBuffers[key] = buffer;
                return buffer;
            })
            .catch(() => {
                if (!this._disposed) this.sampleFailed.add(key);
                return null;
            })
            .finally(() => {
                delete this.sampleLoadPromises[key];
            });

        this.sampleLoadPromises[key] = promise;
        return promise;
    }

    _rand(min, max) {
        return min + Math.random() * (max - min);
    }

    _resolveRange(value) {
        return Array.isArray(value) ? this._rand(value[0], value[1]) : value;
    }

    _pickSampleKey(keyOrGroup) {
        const group = this.sampleGroups[keyOrGroup];
        if (!group || group.length === 0) return keyOrGroup;
        const cursor = this.sampleRoundRobin[keyOrGroup] || 0;
        const jitter = Math.floor(Math.random() * group.length);
        const index = (cursor + jitter) % group.length;
        this.sampleRoundRobin[keyOrGroup] = (cursor + 1) % group.length;
        return group[index];
    }

    _playSample(key, options = {}) {
        if (this.muted) return true;
        if (this.audioPackMode === 'synth') return false;
        const sampleKey = this._pickSampleKey(key);
        const buffer = this.sampleBuffers[sampleKey];
        if (!buffer) {
            this._loadSample(sampleKey);
            return false;
        }
        const {
            volume = 0.32,
            rate = 1,
            delay = 0,
            output = 'master',
            cooldown = 0,
            duration = null,
            fadeOut = null,
            pan = 0,
        } = options;
        if (cooldown > 0 && !this._checkCooldown(`sample:${key}`, cooldown)) return true;
        if (!this._canSpawnVoice('normal')) return true;

        try {
            const now = this.ctx.currentTime;
            const startAt = now + Math.max(0, delay);
            const source = this.ctx.createBufferSource();
            const gain = this.ctx.createGain();
            source.buffer = buffer;
            source.playbackRate.setValueAtTime(this._resolveRange(rate), startAt);
            gain.gain.setValueAtTime(this._resolveRange(volume), startAt);
            if (fadeOut) {
                gain.gain.exponentialRampToValueAtTime(0.001, startAt + fadeOut);
            }
            source.connect(gain);
            const routed = this._connectOutput(gain, output, pan);
            this._trackVoice(source, options.priority || 'normal', [gain, routed]);
            source.start(startAt);
            if (duration) source.stop(startAt + duration);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * 核心滤波器包络振荡器原语（支持低通/带通滤波扫频 + 立体声声像 + 防爆音平滑启停）
     */
    _playToneLayer({
        type = 'sine',
        freq = 220,
        endFreq = null,
        volume = 0.1,
        duration = 0.2,
        delay = 0,
        output = 'master',
        attack = 0.005,
        curve = 'exp',
        filterType = null,
        filterFreq = null,
        filterEndFreq = null,
        filterQ = 1.2,
        detune = 0,
        pan = 0,
        priority = 'normal',
    } = {}) {
        if (!this._canSpawnVoice(priority)) return;
        const now = this.ctx.currentTime;
        const startAt = now + Math.max(0, delay);
        const safeDur = Math.max(0.018, Number(duration) || 0.2);
        const safeAtk = Math.min(safeDur * 0.45, Math.max(0.002, Number(attack) || 0.005));
        const endAt = startAt + safeDur;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        const startFreq = Math.max(20, this._resolveRange(freq));
        osc.frequency.setValueAtTime(startFreq, startAt);
        if (detune) osc.detune.setValueAtTime(this._resolveRange(detune), startAt);
        if (endFreq !== null) {
            const targetFreq = Math.max(20, this._resolveRange(endFreq));
            if (curve === 'linear') {
                osc.frequency.linearRampToValueAtTime(targetFreq, endAt);
            } else {
                osc.frequency.exponentialRampToValueAtTime(targetFreq, endAt);
            }
        }

        const targetVol = Math.max(0.001, this._resolveRange(volume));
        gain.gain.setValueAtTime(0.0005, startAt);
        gain.gain.linearRampToValueAtTime(targetVol, startAt + safeAtk);
        gain.gain.exponentialRampToValueAtTime(0.0006, endAt);

        let chainEnd = osc;
        if (filterType && filterFreq) {
            const filter = this.ctx.createBiquadFilter();
            filter.type = filterType;
            filter.Q.setValueAtTime(filterQ, startAt);
            filter.frequency.setValueAtTime(Math.max(40, this._resolveRange(filterFreq)), startAt);
            if (filterEndFreq) {
                filter.frequency.exponentialRampToValueAtTime(Math.max(40, this._resolveRange(filterEndFreq)), endAt);
            }
            osc.connect(filter);
            chainEnd = filter;
        }

        chainEnd.connect(gain);
        const routed = this._connectOutput(gain, output, pan);
        this._trackVoice(osc, priority, [chainEnd, gain, routed]);
        osc.start(startAt);
        osc.stop(endAt + 0.025);
    }

    /**
     * 核心滤波噪声层原语（支持 Q 值共鸣与平滑起振，用于火焰/风声/击打瞬态/电弧）
     */
    _playNoiseLayer({
        volume = 0.08,
        duration = 0.18,
        delay = 0,
        output = 'master',
        filterType = 'lowpass',
        freq = 1400,
        endFreq = null,
        q = 1.0,
        attack = 0.004,
        pan = 0,
        priority = 'normal',
    } = {}) {
        if (!this._canSpawnVoice(priority)) return;
        const now = this.ctx.currentTime;
        const startAt = now + Math.max(0, delay);
        const safeDur = Math.max(0.018, Number(duration) || 0.18);
        const safeAtk = Math.min(safeDur * 0.4, Math.max(0.002, Number(attack) || 0.004));
        const endAt = startAt + safeDur;

        const source = this.ctx.createBufferSource();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        source.buffer = this.noiseBuffer;
        // 随机偏移起始点，防止高频连发噪声产生机械相位梳状滤波
        const offset = Math.random() * Math.max(0.05, (this.noiseBuffer.duration || 2) - safeDur - 0.05);

        filter.type = filterType;
        filter.Q.setValueAtTime(q, startAt);
        filter.frequency.setValueAtTime(Math.max(40, this._resolveRange(freq)), startAt);
        if (endFreq !== null) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(40, this._resolveRange(endFreq)), endAt);
        }

        const targetVol = Math.max(0.001, this._resolveRange(volume));
        gain.gain.setValueAtTime(0.0005, startAt);
        gain.gain.linearRampToValueAtTime(targetVol, startAt + safeAtk);
        gain.gain.exponentialRampToValueAtTime(0.0006, endAt);

        source.connect(filter);
        filter.connect(gain);
        const routed = this._connectOutput(gain, output, pan);
        this._trackVoice(source, priority, [filter, gain, routed]);
        source.start(startAt, offset, safeDur + 0.02);
    }

    /**
     * 炼金玻璃/黄铜钟琴复合音（基频 + 二次/三次柔和泛音 + 短促木槌瞬态，绝不单调干瘪）
     */
    _playBellNote(freq, {
        volume = 0.11,
        duration = 0.42,
        delay = 0,
        output = 'peg',
        pan = 0,
        shimmer = 0.35,
        priority = 'normal',
    } = {}) {
        const f = Math.max(60, Number(freq) || 440);
        // 基频温润正弦/三角主体
        this._playToneLayer({
            type: 'triangle',
            freq: f,
            volume,
            duration,
            delay,
            output,
            attack: 0.004,
            filterType: 'lowpass',
            filterFreq: Math.min(7200, f * 4.5),
            filterEndFreq: Math.min(2600, f * 1.6),
            pan,
            priority,
        });
        // 柔和倍频泛音（钟琴空气感）
        if (shimmer > 0) {
            this._playToneLayer({
                type: 'sine',
                freq: f * 2.0,
                detune: [-4, 4],
                volume: volume * shimmer,
                duration: duration * 0.62,
                delay: delay + 0.002,
                output,
                attack: 0.003,
                pan,
                priority,
            });
        }
    }

    createNoiseBuffer() {
        const bufferSize = this.ctx.sampleRate * 2;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    // ─────────────────────────────────────────────
    //  持续型音效（弹珠滚动）
    // ─────────────────────────────────────────────

    createRollingSound() {
        if (this.muted) return null;
        this._ensureContextActive();
        const source = this.ctx.createBufferSource();
        source.buffer = this.noiseBuffer;
        source.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.4;

        const gainNode = this.ctx.createGain();
        gainNode.gain.value = 0;

        source.connect(filter);
        filter.connect(gainNode);
        this._connectToPegBus(gainNode);
        source.start();

        return {
            node: source,
            gainNode,
            filter,
            ctx: this.ctx,
            update(speed) {
                const clampSpeed = clamp(Number(speed) || 0, 0, 25);
                const norm = clampSpeed / 25;
                const now = this.ctx.currentTime;
                const targetVol = Math.pow(norm, 1.5) * 0.55;
                this.gainNode.gain.setTargetAtTime(targetVol, now, 0.08);
                const targetFreq = 160 + norm * 720;
                this.filter.frequency.setTargetAtTime(targetFreq, now, 0.08);
            },
            stop() {
                const now = this.ctx.currentTime;
                this.gainNode.gain.setTargetAtTime(0, now, 0.14);
                setTimeout(() => {
                    try { source.stop(); source.disconnect(); } catch { /* ignore */ }
                }, 220);
            },
        };
    }

    // ─────────────────────────────────────────────
    //  基础控制方法（完全兼容原接口）
    // ─────────────────────────────────────────────

    toggleMute() {
        if (this._disposed) return true;
        this.muted = !this.muted;
        const now = this.ctx.currentTime;
        if (this.muted) {
            safeSetTarget(this.masterGain.gain, 0, now, 0.015);
            safeSetTarget(this.ambienceGain?.gain, 0.0001, now, 0.04);
        } else {
            safeSetTarget(this.masterGain.gain, 0.36, now, 0.015);
            if (this.ctx.state === 'suspended') {
                this.ctx.resume().then(() => {
                    if (this._ambienceWanted && this.workshopAmbienceEnabled) {
                        this.startWorkshopAmbience(this._ambienceScene || 'workshop');
                    }
                }).catch(() => {});
            } else if (this._ambienceWanted && this.workshopAmbienceEnabled) {
                this.startWorkshopAmbience(this._ambienceScene || 'workshop');
            }
        }
        return this.muted;
    }

    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().then(() => {
                if (this._ambienceWanted && this.workshopAmbienceEnabled && !this.muted) {
                    this.startWorkshopAmbience(this._ambienceScene || 'workshop');
                }
            }).catch(() => {});
        }
    }

    suspend() {
        if (this.ctx && this.ctx.state === 'running') {
            this.ctx.suspend().catch(() => {});
        }
    }

    pauseVeil(enabled) { this._musicController?.pauseVeil(enabled); }

    setSfxVolume(volume) {
        this.sfxVolume = clamp(Number(volume) || 0, 0, 1);
        safeSetTarget(this.sfxGain.gain, this.sfxVolume, this.ctx.currentTime, 0.02);
    }

    setBgmVolume(volume) {
        this.bgmVolume = clamp(Number(volume) || 0, 0, 1);
        safeSetTarget(this.bgmGain.gain, this.bgmVolume, this.ctx.currentTime, 0.02);
        this._syncAmbienceLevel();
    }

    // ─────────────────────────────────────────────
    //  通用音调 & 钉盘 / 战斗核心音效（v6 重构）
    // ─────────────────────────────────────────────

    playTone(freq, type = 'sine', vol = 0.22, dur = 0.2) {
        const safeFreq = Number.isFinite(Number(freq)) ? Math.max(24, Number(freq)) : 293.66;
        const safeVol = Number.isFinite(Number(vol)) ? clamp(Number(vol), 0.001, 0.45) : 0.16;
        const safeDur = Number.isFinite(Number(dur)) ? clamp(Number(dur), 0.02, 1.5) : 0.2;
        if (!this._checkCooldown(`tone:${type}:${safeFreq | 0}`, 32)) return;

        this._playToneLayer({
            type,
            freq: safeFreq,
            volume: safeVol * 0.78,
            duration: safeDur,
            filterType: type === 'sawtooth' || type === 'square' ? 'lowpass' : null,
            filterFreq: type === 'sawtooth' || type === 'square' ? Math.min(3400, safeFreq * 3.5) : null,
            output: 'master',
        });
    }

    _duplicateImpact(eventId) {
        if (eventId == null) return false;
        const now = this.ctx.currentTime;
        for (const [id, at] of this._eventIds) {
            if (now - at > 0.18) this._eventIds.delete(id);
        }
        if (this._eventIds.has(eventId)) return true;
        this._eventIds.set(eventId, now);
        if (this._eventIds.size > 256) this._eventIds.delete(this._eventIds.keys().next().value);
        return false;
    }

    /** 钉盘撞击 / 弹壁反弹 / 属性钉共鸣。 */
    playHit(type = 'normal', speed = 5, pan = 0, opts = {}) {
        if (this.muted || this._duplicateImpact(opts?.eventId)) return;
        this._musicController?.guard?.observe({type:'hit',id:opts?.eventId});
        const merge = this._checkBurstMerge(`hit:${type}`, 32);
        if (!merge.allow) return;
        const perfNow = nowPerfMs();
        if (perfNow - this._lastPegStreakAt > 550) this._pegStreak = 0;
        else this._pegStreak = Math.min(11, this._pegStreak + 1);
        this._lastPegStreakAt = perfNow;

        const spd = clamp(Number(speed) || 5, 1, 16);
        const jitterPan = this._resolveSpatialPan(opts, pan || this._rand(-0.22, 0.22));
        const pegSlot = type === 'normal' ? 'peg_hit_normal' : type === 'bounce' ? 'peg_hit_bounce' : null;
        const foley = pegSlot && this._playFoleySlot(pegSlot, { pan: jitterPan, volumeMul: merge.gainScale });
        if (foley === 'replaced') return;
        const synthScale = foley ? (type === 'bounce' ? 0.6 : 0.5) : 1;
        const dynVol = clamp((0.075 + (spd / 16) * 0.065) * merge.gainScale, 0.06, 0.19) * synthScale;

        switch (type) {
            case 'normal': {
                const f = this.scaleFreq(Math.min(10, Math.floor(spd * 0.42) + (this._pegStreak % 6)));
                this._playBellNote(f, { volume: dynVol, duration: 0.22, output: 'peg', pan: jitterPan, shimmer: 0.28 });
                this._playNoiseLayer({
                    volume: dynVol * 0.24,
                    duration: 0.022,
                    filterType: 'bandpass',
                    freq: [1600, 2400],
                    q: 2.2,
                    output: 'peg',
                    pan: jitterPan,
                });
                return;
            }
            case 'bounce': {
                const f = this.scaleFreq(Math.min(12, 3 + Math.floor(spd * 0.4) + (this._pegStreak % 5)));
                this._playToneLayer({
                    type: 'triangle',
                    freq: f * 0.88,
                    endFreq: f * 1.12,
                    volume: dynVol * 1.05,
                    duration: 0.18,
                    output: 'peg',
                    filterType: 'lowpass',
                    filterFreq: 3200,
                    pan: jitterPan,
                });
                this._playBellNote(f * 1.5, { volume: dynVol * 0.35, duration: 0.24, delay: 0.01, output: 'peg', pan: jitterPan, shimmer: 0.2 });
                return;
            }
            case 'cryo': {
                const base = this.scaleFreq(7 + (this._pegStreak % 4));
                this._playBellNote(base, { volume: 0.095, duration: 0.32, output: 'peg', pan: jitterPan, shimmer: 0.55 });
                this._playBellNote(base * 1.5, { volume: 0.05, duration: 0.26, delay: 0.022, output: 'peg', pan: jitterPan, shimmer: 0.4 });
                return;
            }
            case 'pyro': {
                this._playToneLayer({
                    type: 'sawtooth',
                    freq: [185, 225],
                    endFreq: 95,
                    volume: 0.095,
                    duration: 0.16,
                    filterType: 'lowpass',
                    filterFreq: 1400,
                    filterEndFreq: 280,
                    output: 'peg',
                    pan: jitterPan,
                });
                this._playNoiseLayer({
                    volume: 0.055,
                    duration: 0.12,
                    filterType: 'bandpass',
                    freq: [950, 1500],
                    endFreq: 420,
                    q: 1.5,
                    output: 'peg',
                    pan: jitterPan,
                });
                return;
            }
            case 'magic':
            case 'lightning': {
                const f = this.scaleFreq(8 + (this._pegStreak % 4));
                this._playBellNote(f, { volume: 0.09, duration: 0.28, output: 'hall', pan: jitterPan, shimmer: 0.5 });
                this._playBellNote(f * 1.25, { volume: 0.06, duration: 0.24, delay: 0.03, output: 'hall', pan: jitterPan, shimmer: 0.35 });
                return;
            }
            default: {
                const f = this.scaleFreq(2 + (this._pegStreak % 6));
                this._playBellNote(f, { volume: dynVol, duration: 0.2, output: 'peg', pan: jitterPan });
            }
        }
    }

    /**
     * 炮台发射：黄铜机匣击锤 + 低频气室推力 + 清脆出膛瞬态
     */
    playShoot(opts = {}) {
        if (!this._checkCooldown('shoot', 38)) return;
        const pan = this._resolveSpatialPan(opts, 0);
        const foleyRes = this._playFoleySlot('combat_shoot', { pan, cooldown: 36 });
        if (foleyRes === 'replaced') return;
        const sg = foleyRes === 'layered' ? 0.34 : 1.0;
        if (!foleyRes) this._playSample('shootCore', { volume: [0.22 * sg, 0.30 * sg], rate: [0.96, 1.10], cooldown: 40, fadeOut: 0.20, pan });
        if (!foleyRes) this._playSample('shootTransient', { volume: [0.10 * sg, 0.16 * sg], rate: [1.05, 1.24], delay: 0.004, fadeOut: 0.08, pan });
        this._playSubPunch({ startFreq: 102, endFreq: 46, volume: 0.115 * sg, duration: 0.095, pan });
        // 低频炮膛后座 thump
        this._playToneLayer({
            type: 'sine',
            freq: [135, 165],
            endFreq: 52,
            volume: 0.11 * sg,
            duration: 0.12,
            attack: 0.002,
            pan,
        });
        // 黄铜机匣短促机械击锤
        this._playToneLayer({
            type: 'triangle',
            freq: [520, 640],
            endFreq: 190,
            volume: 0.065 * sg,
            duration: 0.055,
            attack: 0.002,
            filterType: 'bandpass',
            filterFreq: 1100,
            pan,
        });
        // 出膛气浪
        this._playNoiseLayer({
            volume: 0.045 * sg,
            duration: 0.075,
            filterType: 'bandpass',
            freq: [2100, 2900],
            endFreq: 950,
            q: 1.2,
            pan,
        });
    }

    /**
     * 敌人受击：沉实石质打击主体 + 分属性微观听觉辨识（火滋/冰脆/雷裂/毒蚀）
     */
    playEnemyHit(hitType = 'normal', opts = {}) {
        if (this.muted || this._duplicateImpact(opts?.eventId)) return;
        this._musicController?.guard?.observe({type:'enemyHit',id:opts?.eventId});
        const isCrit = !!opts?.isCrit;
        const delay = Math.max(0, Math.min(0.03, Number(opts?.delay) || 0));
        const merge = isCrit
            ? { allow: true, gainScale: 1.18, count: 1 }
            : this._checkBurstMerge(`enemyHit_${hitType}`, 40);
        if (!merge.allow) return;
        const pan = this._resolveSpatialPan(opts, this._rand(-0.28, 0.28));

        const foleyMap = {
            normal: 'combat_hit_normal',
            pyro: 'combat_hit_pyro',
            cryo: 'combat_hit_cryo',
            lightning: 'combat_hit_lightning',
            venom: 'combat_hit_venom',
        };
        const slot = isCrit ? 'combat_hit_critical' : foleyMap[hitType];
        const foley = slot && this._playFoleySlot(slot, {
            pan, delay, volumeMul: isCrit ? 1 : merge.gainScale,
            priority: isCrit ? 'high' : 'normal',
        });
        if (foley === 'replaced') return;
        const layerGain = { normal: 0.35, lightning: 0.55, pyro: 0.65, venom: 0.65, cryo: 0.45 };
        const synthScale = foley ? (isCrit ? 0.4 : layerGain[hitType]) : 1;
        const sampleRate = hitType === 'pyro' ? [0.85, 0.95] : (hitType === 'cryo' ? [1.10, 1.24] : [0.95, 1.08]);
        if (!foley) this._playSample(hitType === 'lightning' ? 'lightningCore' : 'enemyCore', {
            volume: hitType === 'lightning' ? [0.15, 0.21] : [0.20, 0.28],
            rate: sampleRate,
            cooldown: 42,
            fadeOut: 0.18,
            pan,
        });

        if (isCrit || merge.count >= 2) {
            this._playSubPunch({
                startFreq: isCrit ? 112 : 96,
                endFreq: 42,
                volume: (isCrit ? 0.14 : 0.095) * synthScale,
                duration: 0.10,
                pan,
                priority: isCrit ? 'high' : 'normal',
            });
        }

        if (isCrit) {
            this._playToneLayer({
                type: 'triangle',
                freq: 1600,
                endFreq: 1100,
                volume: 0.11 * synthScale,
                duration: 0.036,
                delay,
                attack: 0.002,
                filterType: 'bandpass',
                filterFreq: 2600,
                filterQ: 2.2,
                pan,
                priority: 'high',
            });
        }

        // 扎实低频命中感
        this._playToneLayer({
            type: 'sine',
            freq: hitType === 'pyro' ? [92, 118] : [110, 145],
            endFreq: hitType === 'cryo' ? [78, 96] : [42, 58],
            volume: ((hitType === 'lightning' ? 0.065 : 0.105) * merge.gainScale) * synthScale,
            duration: 0.11,
            delay,
            attack: 0.002,
            pan,
            priority: isCrit ? 'high' : 'normal',
        });

        // 分属性微观音色辨识
        if (hitType === 'cryo') {
            this._playBellNote(this.scaleFreq(9 + Math.floor(Math.random() * 3)), {
                volume: (0.06 * merge.gainScale) * synthScale, duration: 0.18, delay, output: 'peg', pan, shimmer: 0.5,
            });
        } else if (hitType === 'pyro') {
            this._playNoiseLayer({
                volume: (0.055 * merge.gainScale) * synthScale, duration: 0.11, delay, filterType: 'bandpass', freq: [1100, 1700], endFreq: 380, q: 1.3, pan,
            });
        } else if (hitType === 'lightning') {
            this._playNoiseLayer({
                volume: (0.06 * merge.gainScale) * synthScale, duration: 0.07, delay, filterType: 'highpass', freq: [3000, 4400], endFreq: 1200, pan,
            });
        } else if (hitType === 'venom') {
            this._playToneLayer({
                type: 'triangle', freq: [310, 420], endFreq: [150, 210], volume: (0.055 * merge.gainScale) * synthScale, duration: 0.11, delay,
                filterType: 'bandpass', filterFreq: 750, filterQ: 3.5, pan,
            });
        } else {
            this._playNoiseLayer({
                volume: (0.04 * merge.gainScale) * synthScale, duration: 0.055, delay, filterType: 'bandpass', freq: [1200, 1900], q: 1.4, pan,
            });
        }
    }

    /**
     * 雷霆电弧：清脆高通电火花 + 紧实电击瞬态 + 低频爆裂收尾
     */
    playLightning(opts = {}) {
        if (!this._checkCooldown('lightning', 75)) return;
        const pan = this._resolveSpatialPan(opts, this._rand(-0.35, 0.35));
        const foley = this._playFoleySlot('combat_hit_lightning', { pan });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.55 : 1;
        if (!foley) this._playSample('lightningCore', { volume: [0.20, 0.28], rate: [1.06, 1.22], cooldown: 80, fadeOut: 0.18, pan });
        this._playNoiseLayer({
            volume: 0.12 * synthScale,
            duration: 0.15,
            filterType: 'bandpass',
            freq: [3200, 4800],
            endFreq: 950,
            q: 1.8,
            output: 'hall',
            pan,
        });
        this._playToneLayer({
            type: 'sawtooth',
            freq: [1760, 2340],
            endFreq: [220, 320],
            volume: 0.048 * synthScale,
            duration: 0.12,
            attack: 0.002,
            filterType: 'bandpass',
            filterFreq: 2400,
            filterEndFreq: 680,
            pan,
        });
        this._playToneLayer({
            type: 'sine',
            freq: 125,
            endFreq: 48,
            volume: 0.085 * synthScale,
            duration: 0.11,
            attack: 0.002,
            pan,
        });
    }

    /**
     * 炼金爆破：深沉次低频冲击 + 温暖中频轰鸣 + 滤波碎裂余波
     */
    playExplosion(opts = {}) {
        if (!this._checkCooldown('explosion', 90)) return;
        const pan = this._resolveSpatialPan(opts, 0);
        this.triggerMicroDuck('fx:explosion', { targetGain: 0.68, durationMs: 240 });
        const foley = this._playFoleySlot('combat_explosion', { pan, priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.55 : 1;
        if (!foley) this._playSample('explosionCore', { volume: [0.24, 0.34], rate: [0.88, 1.05], cooldown: 110, fadeOut: 0.62, pan, priority: 'high' });
        this._playSubPunch({ startFreq: 84, endFreq: 30, volume: 0.18 * synthScale, duration: 0.15, pan, priority: 'high', output: 'hall' });
        this._playToneLayer({
            type: 'sine',
            freq: [92, 112],
            endFreq: [28, 36],
            volume: 0.18 * synthScale,
            duration: 0.42,
            attack: 0.002,
            pan,
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: 0.18 * synthScale,
            duration: 0.34,
            filterType: 'lowpass',
            freq: [1600, 2200],
            endFreq: [110, 170],
            output: 'hall',
            pan,
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: 0.08 * synthScale,
            duration: 0.08,
            filterType: 'bandpass',
            freq: 2400,
            q: 1.5,
            pan,
        });
    }

    /**
     * 能量跃升 / 技能触发：沿 D 大调五声音阶递升双音琶音
     */
    playPowerup(pitch = 1) {
        if (!this._checkCooldown('powerup', 48)) return;
        const foley = this._playFoleySlot('pickup_powerup');
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.45 : 1;
        const lvl = clamp(Math.floor(Number(pitch) || 1), 0, 10);
        const pitchRate = Math.min(1.65, 0.92 + lvl * 0.06);
        if (!foley) this._playSample('powerupCore', { volume: [0.16, 0.24], rate: [pitchRate * 0.96, pitchRate * 1.05], cooldown: 45, fadeOut: 0.32 });

        const f1 = this.scaleFreq(Math.min(9, 2 + lvl));
        const f2 = this.scaleFreq(Math.min(12, 4 + lvl));
        this._playBellNote(f1, { volume: 0.09 * synthScale, duration: 0.28, output: 'hall', shimmer: 0.38 });
        this._playBellNote(f2, { volume: 0.075 * synthScale, duration: 0.34, delay: 0.055, output: 'hall', shimmer: 0.45 });
    }

    /**
     * 完整元素 & 战斗特效分发器（补齐 pyro / cryo / lightning / venom / explosion / collect / wind / sword / prism）
     */
    playEffect(type) {
        if (this.muted) return;
        switch (type) {
            case 'lightning':
                this.playLightning();
                return;
            case 'explosion':
                this.playExplosion();
                return;
            case 'collect':
                this.playCollect();
                return;
            case 'pyro':
            case 'burn_tick': {
                if (!this._checkCooldown(`fx:${type}`, 65)) return;
                const isTick = type === 'burn_tick';
                const foley = !isTick && this._playFoleySlot('combat_hit_pyro', { cooldown: 60 });
                if (foley === 'replaced') return;
                const synthScale = foley ? 0.65 : 1;
                this._playToneLayer({
                    type: 'sawtooth',
                    freq: isTick ? [150, 185] : [195, 245],
                    endFreq: isTick ? 82 : 76,
                    volume: (isTick ? 0.048 : 0.095) * synthScale,
                    duration: isTick ? 0.11 : 0.22,
                    filterType: 'lowpass',
                    filterFreq: isTick ? 720 : 1450,
                    filterEndFreq: 210,
                    output: isTick ? 'master' : 'hall',
                });
                this._playNoiseLayer({
                    volume: (isTick ? 0.035 : 0.085) * synthScale,
                    duration: isTick ? 0.09 : 0.22,
                    filterType: 'bandpass',
                    freq: isTick ? 950 : [1100, 1600],
                    endFreq: 320,
                    q: 1.4,
                });
                return;
            }
            case 'cryo':
            case 'freeze': {
                if (!this._checkCooldown(`fx:${type}`, 65)) return;
                const foley = this._playFoleySlot('combat_hit_cryo', { cooldown: 60 });
                if (foley === 'replaced') return;
                const synthScale = foley ? 0.45 : 1;
                const f1 = this.scaleFreq(8);
                const f2 = this.scaleFreq(11);
                this._playBellNote(f1, { volume: 0.085 * synthScale, duration: 0.34, output: 'hall', shimmer: 0.55 });
                this._playBellNote(f2, { volume: 0.06 * synthScale, duration: 0.30, delay: 0.038, output: 'hall', shimmer: 0.5 });
                this._playNoiseLayer({
                    volume: 0.05 * synthScale,
                    duration: 0.20,
                    filterType: 'highpass',
                    freq: 3600,
                    endFreq: 1900,
                    output: 'hall',
                });
                return;
            }
            case 'venom':
            case 'venom_death': {
                if (!this._checkCooldown(`fx:${type}`, 75)) return;
                const isDeath = type === 'venom_death';
                const foley = this._playFoleySlot('combat_hit_venom', { volumeMul: isDeath ? 1.2 : 0.9, cooldown: 70 });
                if (foley === 'replaced') return;
                const synthScale = foley ? 0.65 : 1;
                this._playToneLayer({
                    type: 'triangle',
                    freq: isDeath ? 240 : 320,
                    endFreq: isDeath ? 68 : 140,
                    volume: (isDeath ? 0.09 : 0.07) * synthScale,
                    duration: isDeath ? 0.34 : 0.18,
                    filterType: 'bandpass',
                    filterFreq: 860,
                    filterEndFreq: 260,
                    filterQ: 4.2,
                });
                this._playToneLayer({
                    type: 'sine',
                    freq: [420, 560],
                    endFreq: [640, 820],
                    volume: 0.045 * synthScale,
                    duration: 0.11,
                    delay: 0.04,
                    curve: 'linear',
                });
                this._playNoiseLayer({
                    volume: (isDeath ? 0.065 : 0.04) * synthScale,
                    duration: isDeath ? 0.26 : 0.14,
                    filterType: 'bandpass',
                    freq: 1700,
                    endFreq: 900,
                    q: 2.0,
                });
                return;
            }
            case 'split': {
                if (!this._checkCooldown('fx:split', 48)) return;
                const foley = this._playFoleySlot('combat_split');
                if (foley === 'replaced') return;
                const synthScale = foley ? 0.35 : 1;
                if (!foley) this._playSample('splitCore', { volume: [0.18, 0.26], rate: [0.94, 1.16], cooldown: 50, fadeOut: 0.20 });
                this._playBellNote(this.scaleFreq(5), { volume: 0.065 * synthScale, duration: 0.15, output: 'peg', pan: -0.25, shimmer: 0.3 });
                this._playBellNote(this.scaleFreq(8), { volume: 0.06 * synthScale, duration: 0.16, delay: 0.025, output: 'peg', pan: 0.25, shimmer: 0.35 });
                return;
            }
            case 'shatter': {
                if (!this._checkCooldown('fx:shatter', 65)) return;
                const foley = this._playFoleySlot('combat_shatter');
                if (foley === 'replaced') return;
                const synthScale = foley ? 0.35 : 1;
                if (!foley) this._playSample('shatterCore', { volume: [0.22, 0.30], rate: [0.90, 1.12], cooldown: 70, fadeOut: 0.22 });
                this._playToneLayer({ type: 'sine', freq: [130, 160], endFreq: 48, volume: 0.095 * synthScale, duration: 0.16 });
                this._playNoiseLayer({ volume: 0.12 * synthScale, duration: 0.18, filterType: 'highpass', freq: 2600, endFreq: 1100, output: 'hall' });
                this._playBellNote(this.scaleFreq(10), { volume: 0.06 * synthScale, duration: 0.24, delay: 0.015, output: 'hall', shimmer: 0.55 });
                return;
            }
            case 'bump': {
                if (!this._checkCooldown('fx:bump', 30)) return;
                this._playToneLayer({ type: 'sine', freq: 185, endFreq: 74, volume: 0.09, duration: 0.095, output: 'peg' });
                return;
            }
            case 'regen': {
                if (!this._checkCooldown('fx:regen', 90)) return;
                this._playBellNote(this.scaleFreq(4), { volume: 0.065, duration: 0.22, output: 'hall', shimmer: 0.25 });
                this._playBellNote(this.scaleFreq(6), { volume: 0.055, duration: 0.24, delay: 0.05, output: 'hall', shimmer: 0.25 });
                return;
            }
            case 'wind': {
                if (!this._checkCooldown('fx:wind', 80)) return;
                this._playNoiseLayer({
                    volume: 0.095, duration: 0.30, attack: 0.04, filterType: 'bandpass', freq: 520, endFreq: 1900, q: 2.8, output: 'hall',
                });
                this._playBellNote(this.scaleFreq(7), { volume: 0.045, duration: 0.30, delay: 0.04, output: 'hall', shimmer: 0.4 });
                return;
            }
            case 'sword': {
                this.playSlash();
                this._playBellNote(this.scaleFreq(10), { volume: 0.065, duration: 0.34, delay: 0.02, output: 'hall', shimmer: 0.6 });
                return;
            }
            case 'prism': {
                if (!this._checkCooldown('fx:prism', 90)) return;
                [5, 7, 9, 12].forEach((step, idx) => {
                    this._playBellNote(this.scaleFreq(step), {
                        volume: 0.065 - idx * 0.008, duration: 0.38, delay: idx * 0.028, output: 'hall', pan: (idx - 1.5) * 0.22, shimmer: 0.5,
                    });
                });
                return;
            }
            default:
                this._playBellNote(this.scaleFreq(5), { volume: 0.065, duration: 0.16, output: 'peg' });
        }
    }

    playMagic() {
        if (!this._checkCooldown('magic', 60)) return;
        this._playSample('powerupCore', { volume: [0.12, 0.18], rate: [1.18, 1.34], cooldown: 60, fadeOut: 0.30 });
        this._playBellNote(this.scaleFreq(6), { volume: 0.08, duration: 0.28, output: 'hall', pan: -0.18, shimmer: 0.45 });
        this._playBellNote(this.scaleFreq(9), { volume: 0.065, duration: 0.32, delay: 0.045, output: 'hall', pan: 0.18, shimmer: 0.5 });
    }

    /**
     * [Ver 16.6] 钉盘属性同化专属回响音效：按元素区分音高/音色，并走 DelayNode + 反馈环产生空间回响
     */
    playPegAssimilationEcho(elementType = 'bounce') {
        if (this.muted || !this._checkCooldown('pegAssimilationEcho', 75)) return;
        this.playMagic();
        if (!this.ctx || !this.sfxGain) return;
        try {
            const now = this.ctx.currentTime;
            const ELEMENT_HARMONICS = {
                pyro: { base: 392.0, ratio: 1.5, type: 'triangle', cutoff: 2600 },
                cryo: { base: 587.33, ratio: 1.498, type: 'sine', cutoff: 3400 },
                lightning: { base: 659.25, ratio: 1.25, type: 'sawtooth', cutoff: 3000 },
                venom: { base: 329.63, ratio: 1.335, type: 'triangle', cutoff: 2100 },
                bounce: { base: 523.25, ratio: 1.5, type: 'sine', cutoff: 3200 },
                pierce: { base: 493.88, ratio: 1.498, type: 'triangle', cutoff: 2900 },
                scatter: { base: 440.0, ratio: 1.26, type: 'sine', cutoff: 2800 },
                damage: { base: 349.23, ratio: 1.5, type: 'triangle', cutoff: 2400 },
                wind: { base: 622.25, ratio: 1.5, type: 'sine', cutoff: 3500 },
                flying_sword: { base: 698.46, ratio: 1.498, type: 'triangle', cutoff: 3200 },
                echo: { base: 554.37, ratio: 2.0, type: 'sine', cutoff: 3400 },
            };
            const prof = ELEMENT_HARMONICS[elementType] || ELEMENT_HARMONICS.bounce;
            const dry = this.ctx.createGain();
            dry.gain.setValueAtTime(0.11, now);
            const delay = this.ctx.createDelay(0.6);
            delay.delayTime.setValueAtTime(0.14, now);
            const feedback = this.ctx.createGain();
            feedback.gain.setValueAtTime(0.42, now);
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(prof.cutoff, now);

            dry.connect(this.sfxGain);
            dry.connect(delay);
            delay.connect(filter);
            filter.connect(feedback);
            feedback.connect(delay);
            filter.connect(this.sfxGain);

            [prof.base, prof.base * prof.ratio].forEach((freq, idx) => {
                const osc = this.ctx.createOscillator();
                const env = this.ctx.createGain();
                const t0 = now + idx * 0.045;
                osc.type = idx === 0 ? prof.type : 'sine';
                osc.frequency.setValueAtTime(freq, t0);
                env.gain.setValueAtTime(0.0001, t0);
                env.gain.exponentialRampToValueAtTime(idx === 0 ? 0.55 : 0.36, t0 + 0.015);
                env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
                osc.connect(env);
                env.connect(dry);
                osc.start(t0);
                osc.stop(t0 + 0.36);
            });
            setTimeout(() => {
                try { dry.disconnect(); delay.disconnect(); feedback.disconnect(); filter.disconnect(); } catch { /* ignore */ }
            }, 950);
        } catch {
            // headless / suspended AudioContext fallback
        }
    }

    playSlash() {
        if (!this._checkCooldown('slash', 58)) return;
        const foley = this._playFoleySlot('combat_slash');
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.35 : 1;
        if (!foley) this._playSample('slashCore', { volume: [0.20, 0.28], rate: [0.94, 1.12], cooldown: 60, fadeOut: 0.30 });
        if (!foley) this._playSample('slashTransient', { volume: [0.10, 0.16], rate: [1.0, 1.24], delay: 0.01, fadeOut: 0.10 });
        this._playNoiseLayer({
            volume: 0.10 * synthScale, duration: 0.16, attack: 0.008, filterType: 'bandpass', freq: 2600, endFreq: 520, q: 2.2, output: 'hall',
        });
        this._playToneLayer({
            type: 'triangle', freq: [880, 1080], endFreq: [210, 280], volume: 0.06 * synthScale, duration: 0.14, attack: 0.002,
            filterType: 'lowpass', filterFreq: 2800,
        });
    }

    playCollect() {
        if (!this._checkCooldown('collect', 45)) return;
        const foley = this._playFoleySlot('pickup_collect');
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.4 : 1;
        if (!foley) this._playSample('collectCore', { volume: [0.16, 0.22], rate: [1.0, 1.16], cooldown: 50, fadeOut: 0.26 });
        this._playBellNote(this.scaleFreq(6), { volume: 0.075 * synthScale, duration: 0.22, output: 'hall', shimmer: 0.4 });
        this._playBellNote(this.scaleFreq(10), { volume: 0.065 * synthScale, duration: 0.28, delay: 0.042, output: 'hall', shimmer: 0.45 });
    }

    // ─────────────────────────────────────────────
    //  [Ver 13.4] 炼金倍率熔炉 & 3D 逐颗元素慢动作合成音景
    // ─────────────────────────────────────────────

    playFusionPeg(row = 0, col = 0, pan = 0) {
        if (!this._checkCooldown('fusionPeg', 24)) return;
        const step = clamp(Math.floor(row * 0.75) + (col % 3), 0, 11);
        const clampedPan = clamp(pan, -0.7, 0.7);
        if (this._playFoleySlot('forge_peg_hit', { pan: clampedPan, rateMul: 0.88 + step * 0.032, cooldown: 22 }) === 'replaced') return;
        this._playBellNote(this.scaleFreq(step), {
            volume: 0.055,
            duration: 0.16,
            output: 'peg',
            pan: clampedPan,
            shimmer: 0.25,
        });
    }

    playFusionSlotLand(mult = 0, pan = 0) {
        if (!this._checkCooldown(`fusionSlot:${mult}`, 35)) return;
        const p = clamp(pan, -0.7, 0.7);
        if (mult <= 0) {
            if (this._playFoleySlot('gacha_wheel_locked', { pan: p, rateMul: 0.92, volumeMul: 0.44, cooldown: 32 }) === 'replaced') return;
            // ×0 熔渣：克制低沉空石闷响
            this._playToneLayer({ type: 'sine', freq: 145, endFreq: 72, volume: 0.065, duration: 0.12, output: 'peg', pan: p });
            return;
        }
        if (this._playFoleySlot('forge_slot_land', {
            pan: p,
            rateMul: 0.90 + Math.min(4, mult) * 0.10,
            volumeMul: 0.90 + Math.min(4, mult) * 0.10,
            priority: mult >= 3 ? 'high' : 'normal',
            cooldown: 32,
        }) === 'replaced') return;
        if (mult === 1) {
            this._playBellNote(this.scaleFreq(5), { volume: 0.085, duration: 0.26, output: 'hall', pan: p, shimmer: 0.35 });
            return;
        }
        if (mult === 2) {
            this._playBellNote(this.scaleFreq(7), { volume: 0.095, duration: 0.34, output: 'hall', pan: p, shimmer: 0.45 });
            this._playBellNote(this.scaleFreq(10), { volume: 0.075, duration: 0.32, delay: 0.045, output: 'hall', pan: p, shimmer: 0.45 });
            return;
        }
        // ×3 罕见外翼暴击槽：璀璨三音和弦
        [5, 7, 10, 12].forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: 0.09 - idx * 0.01, duration: 0.44, delay: idx * 0.04, output: 'hall', pan: p, shimmer: 0.55, priority: 'high',
            });
        });
    }

    /**
     * 3D 元素珠飘向镜头前特写悬停慢动作音效：
     * 低通慢动作潜艇式温润低频垫底 + 上扬折射扫频 + 元素特征微音 + 递升五声钟琴主音
     */
    playFusionOrbShowcase(attrKey = 'damage', stepIdx = 0, amount = 1) {
        if (this.muted) return;
        const baseStep = clamp(3 + stepIdx, 0, 11);
        const f = this.scaleFreq(baseStep);
        if (this._playFoleySlot('forge_orb_showcase', { rateMul: 0.94 + stepIdx * 0.035, priority: 'high' }) === 'replaced') return;

        // 1) 镜头推进感：柔和空气滑音 + 慢动作次低频托底
        this._playToneLayer({
            type: 'sine',
            freq: 130,
            endFreq: 58,
            volume: 0.105,
            duration: 0.38,
            attack: 0.035,
            output: 'hall',
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: 0.048,
            duration: 0.26,
            attack: 0.05,
            filterType: 'bandpass',
            freq: 420,
            endFreq: 1650,
            q: 2.2,
            output: 'hall',
            priority: 'high',
        });

        // 2) 特写定格主钟琴和声（随颗数沿五声音阶优雅抬升）
        this._playBellNote(f, {
            volume: 0.115,
            duration: 0.58,
            delay: 0.08,
            output: 'hall',
            pan: -0.14,
            shimmer: 0.48,
            priority: 'high',
        });
        this._playBellNote(this.scaleFreq(Math.min(12, baseStep + 2)), {
            volume: amount > 1 ? 0.08 : 0.055,
            duration: 0.52,
            delay: 0.15,
            output: 'hall',
            pan: 0.14,
            shimmer: 0.52,
            priority: 'high',
        });

        // 3) 对应元素的专属质感点缀
        if (attrKey === 'pyro' || attrKey === 'explosive') {
            this._playNoiseLayer({ volume: 0.05, duration: 0.20, delay: 0.09, filterType: 'bandpass', freq: 1200, endFreq: 420, q: 1.5, output: 'hall' });
        } else if (attrKey === 'cryo' || attrKey === 'laser') {
            this._playBellNote(f * 2.0, { volume: 0.05, duration: 0.42, delay: 0.11, output: 'hall', shimmer: 0.65 });
        } else if (attrKey === 'lightning' || attrKey === 'overcharge') {
            this._playNoiseLayer({ volume: 0.055, duration: 0.10, delay: 0.09, filterType: 'highpass', freq: 3400, endFreq: 1400, output: 'hall' });
        } else if (attrKey === 'venom') {
            this._playToneLayer({ type: 'triangle', freq: 340, endFreq: 520, volume: 0.045, duration: 0.16, delay: 0.09, filterType: 'bandpass', filterFreq: 900, filterQ: 3.8, output: 'hall' });
        }
    }

    /**
     * 全员齐聚环绕蓄力共振音效
     */
    playFusionCharge() {
        if (this.muted) return;
        if (this._playFoleySlot('fusion_charge', { priority: 'high' }) === 'replaced') return;
        this._playToneLayer({
            type: 'triangle',
            freq: 220,
            endFreq: 440,
            volume: 0.09,
            duration: 0.36,
            attack: 0.05,
            curve: 'exp',
            filterType: 'lowpass',
            filterFreq: 800,
            filterEndFreq: 2600,
            output: 'hall',
            priority: 'high',
        });
        this._playBellNote(this.scaleFreq(5), { volume: 0.07, duration: 0.42, output: 'hall', shimmer: 0.45, priority: 'high' });
    }

    /**
     * 齐心融核进化光爆：沉实低音冲击 + 华丽 D-Major-9 古铜钟琴和弦
     */
    playFusionBurst(totalGain = 1) {
        if (this.muted) return;
        const boost = clamp(1 + Math.min(8, Number(totalGain) || 1) * 0.04, 1, 1.32);
        this.triggerMicroDuck('fx:fusion', { targetGain: 0.62, durationMs: 320 });
        if (this._playFoleySlot('forge_evolve_burst', { volumeMul: boost / 1.04, priority: 'high' }) === 'replaced') return;
        // 融核重击 Sub Drop
        this._playToneLayer({
            type: 'sine',
            freq: 148,
            endFreq: 42,
            volume: 0.18 * boost,
            duration: 0.48,
            attack: 0.003,
            output: 'hall',
            priority: 'high',
        });
        // D5 - F#5 - A5 - D6 - E6 辉煌大九和弦琶音
        const chord = [5, 7, 8, 10, 11];
        chord.forEach((step, idx) => {
            this._playBellNote(this.scaleFreq(step), {
                volume: (0.105 - idx * 0.01) * boost,
                duration: 0.78 + idx * 0.06,
                delay: 0.02 + idx * 0.055,
                output: 'hall',
                pan: (idx - 2) * 0.22,
                shimmer: 0.58,
                priority: 'high',
            });
        });
    }

    // ─────────────────────────────────────────────
    //  [Ver 13.5] 三段式炼金分馏仪 & 高稀有度慢动作金光音景
    // ─────────────────────────────────────────────

    playGachaShakerClink(intensity = 0.7) {
        this._ensureContextActive();
        if (!this._checkCooldown('gachaClink', 58)) return;
        const norm = clamp(Number(intensity) || 0.7, 0.15, 1.25);
        const step = Math.floor(Math.random() * 6) + 2;
        const pan = this._rand(-0.38, 0.38);
        if (this._playFoleySlot('gacha_shaker_clink', { pan, volumeMul: 1 + (clamp(norm, 0, 1) - 0.7) * 0.45, cooldown: 55 }) === 'replaced') return;
        const baseFreq = this.scaleFreq(step);
        // 1) 玻璃珠互撞清脆高频双音（主晶音 + 轻微非谐波玻璃泛音）
        this._playBellNote(baseFreq * 1.5, {
            volume: 0.036 + clamp(norm, 0, 1) * 0.032,
            duration: 0.105,
            output: 'peg',
            pan,
            shimmer: 0.34,
        });
        this._playToneLayer({
            type: 'sine',
            freq: baseFreq * 3.12,
            endFreq: baseFreq * 2.98,
            volume: 0.018 + clamp(norm, 0, 1) * 0.014,
            duration: 0.048,
            attack: 0.002,
            output: 'peg',
            pan,
        });
        // 2) 黄铜混汞摇球釜内壁空腔低中频共鸣（赋予厚重金属容器实体感）
        this._playToneLayer({
            type: 'triangle',
            freq: [215, 275],
            endFreq: [165, 205],
            volume: 0.026 + clamp(norm, 0, 1) * 0.022,
            duration: 0.085,
            attack: 0.002,
            filterType: 'bandpass',
            filterFreq: 480,
            filterQ: 3.2,
            output: 'peg',
            pan: pan * 0.6,
        });
        // 3) 短促珠壁硬触瞬态
        this._playNoiseLayer({
            volume: 0.024 + clamp(norm, 0, 1) * 0.014,
            duration: 0.024,
            filterType: 'bandpass',
            freq: [2400, 3600],
            q: 2.8,
            output: 'peg',
            pan,
        });
    }

    playGachaGateOpen() {
        this._ensureContextActive();
        if (this.muted) return;
        if (this._playFoleySlot('gacha_gate_open', { priority: 'high' }) === 'replaced') return;
        // 1) 厚重黄铜总闸底层锻铁滑闩重响
        this._playToneLayer({
            type: 'sine',
            freq: 142,
            endFreq: 68,
            volume: 0.125,
            duration: 0.18,
            attack: 0.003,
            output: 'hall',
            priority: 'high',
        });
        // 2) 金属导轨滑行摩擦瞬态（低中频到高频划开）
        this._playNoiseLayer({
            volume: 0.068,
            duration: 0.14,
            attack: 0.008,
            filterType: 'bandpass',
            freq: 620,
            endFreq: 1980,
            q: 2.4,
            output: 'peg',
            priority: 'high',
        });
        // 3) 黄铜闸栓到位清脆回响（双音锁舌扣合）
        this._playToneLayer({
            type: 'triangle',
            freq: 293.66,
            endFreq: 440.0,
            volume: 0.085,
            duration: 0.15,
            delay: 0.025,
            filterType: 'lowpass',
            filterFreq: 2600,
            output: 'hall',
            priority: 'high',
        });
        this._playBellNote(this.scaleFreq(5), {
            volume: 0.065,
            duration: 0.24,
            delay: 0.065,
            output: 'hall',
            shimmer: 0.36,
            priority: 'high',
        });
    }

    playGachaWheelSlot(kind = 'open') {
        this._ensureContextActive();
        if (!this._checkCooldown(`gachaWheel:${kind}`, 40)) return;
        if (kind === 'locked') {
            if (this._playFoleySlot('gacha_wheel_locked', { cooldown: 38 }) === 'replaced') return;
            // 暗铁死栓重锁落栓：深沉铁砧闷撞 + 机械弹簧回震
            this._playToneLayer({
                type: 'sine',
                freq: 128,
                endFreq: 54,
                volume: 0.115,
                duration: 0.15,
                attack: 0.002,
                output: 'peg',
            });
            this._playToneLayer({
                type: 'sawtooth',
                freq: 185,
                endFreq: 88,
                volume: 0.075,
                duration: 0.13,
                filterType: 'lowpass',
                filterFreq: 540,
                filterEndFreq: 210,
                output: 'peg',
            });
            this._playNoiseLayer({
                volume: 0.062,
                duration: 0.055,
                filterType: 'bandpass',
                freq: 680,
                endFreq: 280,
                q: 2.0,
                output: 'peg',
            });
            return;
        }
        if (kind === 'deflect') {
            // 绝境顶滑通行：黄铜拨片反弹 + 明亮高亢上扬双音
            this._playNoiseLayer({
                volume: 0.042,
                duration: 0.032,
                filterType: 'bandpass',
                freq: 2900,
                q: 3.0,
                output: 'peg',
            });
            this._playBellNote(this.scaleFreq(7), { volume: 0.09, duration: 0.24, output: 'hall', shimmer: 0.46 });
            this._playBellNote(this.scaleFreq(10), { volume: 0.078, duration: 0.28, delay: 0.038, output: 'hall', shimmer: 0.52 });
            this._playToneLayer({
                type: 'sine',
                freq: this.scaleFreq(12),
                volume: 0.032,
                duration: 0.18,
                delay: 0.068,
                output: 'hall',
            });
            return;
        }
        // open 绿金通行格：精密黄铜棘轮咔哒 + 清朗通行短钟
        if (this._playFoleySlot('gacha_wheel_open', { cooldown: 38 }) === 'replaced') return;
        this._playNoiseLayer({
            volume: 0.036,
            duration: 0.022,
            filterType: 'bandpass',
            freq: 2200,
            q: 3.2,
            output: 'peg',
        });
        this._playToneLayer({
            type: 'triangle',
            freq: 620,
            endFreq: 420,
            volume: 0.048,
            duration: 0.045,
            attack: 0.002,
            output: 'peg',
        });
        this._playBellNote(this.scaleFreq(5), { volume: 0.068, duration: 0.18, delay: 0.012, output: 'hall', shimmer: 0.34 });
    }

    /**
     * [Ver 14.0] 黄金边缘直通密道高速共鸣滑音（随步进 step 攀升金轨泛音）
     */
    playGachaExpressRail(step = 0) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('gachaExpressRail', 36)) return;
        const s = clamp(Math.floor(Number(step) || 0), 0, 10);
        const fBase = this.scaleFreq(Math.min(12, 4 + s));
        const fEnd = this.scaleFreq(Math.min(12, 6 + s));
        const pan = clamp(((s % 5) - 2) * 0.22, -0.55, 0.55);
        // 1) 黄金导轨高速滑行共鸣扫频
        this._playToneLayer({
            type: 'triangle',
            freq: fBase,
            endFreq: fEnd,
            volume: 0.088,
            duration: 0.24,
            attack: 0.006,
            filterType: 'bandpass',
            filterFreq: Math.min(4800, fBase * 2.4),
            filterEndFreq: Math.min(6200, fEnd * 3.2),
            filterQ: 2.2,
            output: 'hall',
            pan,
            priority: 'high',
        });
        // 2) 鎏金微振钟琴泛音（高贵通透的“密道直通”辨识）
        this._playBellNote(fEnd, {
            volume: 0.072,
            duration: 0.34,
            delay: 0.022,
            output: 'hall',
            pan: -pan * 0.5,
            shimmer: 0.58,
            priority: 'high',
        });
        // 3) 高速金属轨风切瞬态
        this._playNoiseLayer({
            volume: 0.042,
            duration: 0.15,
            attack: 0.012,
            filterType: 'bandpass',
            freq: 1800 + s * 180,
            endFreq: 3400 + s * 160,
            q: 2.6,
            output: 'hall',
            pan,
        });
    }

    // ─────────────────────────────────────────────
    //  [Ver 14.0] 研磨底部接球导轨 & 击杀碎晶飞囊 & 暗黑炼金铁砧全套 Foley 音景
    // ─────────────────────────────────────────────

    /**
     * 研磨阶段底部黄铜接球导轨滚球微音（阻尼金属导槽摩擦 + 暖低频滚振）
     */
    playCatchRailRoll(speed = 1, pan = 0) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('catchRailRoll', 72)) return;
        const norm = clamp(Number(speed) || 1, 0.3, 2.0);
        const clampedPan = clamp(Number(pan) || 0, -0.65, 0.65);
        this._playNoiseLayer({
            volume: 0.032 + norm * 0.016,
            duration: 0.13,
            attack: 0.015,
            filterType: 'bandpass',
            freq: 420 + norm * 240,
            endFreq: 760 + norm * 260,
            q: 2.8,
            output: 'peg',
            pan: clampedPan,
        });
        this._playToneLayer({
            type: 'sine',
            freq: 148 + norm * 32,
            endFreq: 196 + norm * 36,
            volume: 0.038,
            duration: 0.11,
            attack: 0.012,
            filterType: 'lowpass',
            filterFreq: 520,
            output: 'peg',
            pan: clampedPan,
        });
    }

    /**
     * 研磨/熔炉弹珠落入黄铜卡槽清脆咔哒（机械锁舌扣合 + 递增槽位共鸣钟）
     */
    playCatchSlotLatch(slotIdx = 0, pan = 0) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('catchSlotLatch', 32)) return;
        const idx = clamp(Math.floor(Number(slotIdx) || 0), 0, 11);
        const clampedPan = clamp(Number(pan) || (((idx % 6) - 2.5) * 0.16), -0.65, 0.65);
        // 1) 黄铜卡槽机械扣合低中频瞬态
        this._playToneLayer({
            type: 'sine',
            freq: 185,
            endFreq: 78,
            volume: 0.088,
            duration: 0.075,
            attack: 0.002,
            output: 'peg',
            pan: clampedPan,
        });
        // 2) 精钢弹簧咔哒高瞬态
        this._playNoiseLayer({
            volume: 0.048,
            duration: 0.026,
            filterType: 'bandpass',
            freq: 2500 + idx * 110,
            q: 3.0,
            output: 'peg',
            pan: clampedPan,
        });
        // 3) 递增五声槽位落定钟音
        const f = this.scaleFreq(3 + (idx % 8));
        this._playBellNote(f, {
            volume: 0.074,
            duration: 0.24,
            delay: 0.008,
            output: 'hall',
            pan: clampedPan,
            shimmer: 0.36,
        });
    }

    /**
     * 击杀掉落符文碎晶首次弹跳落地微音
     */
    playShardBounce(tier = 'normal') {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('shardBounce', 45)) return;
        const isBig = tier === 'boss' || tier === 'resource_pack';
        const isElite = tier === 'elite';
        const step = isBig ? 10 : (isElite ? 9 : 8);
        const pan = this._rand(-0.24, 0.24);
        this._playBellNote(this.scaleFreq(step), {
            volume: isBig ? 0.05 : 0.036,
            duration: 0.075,
            output: 'peg',
            pan,
            shimmer: 0.42,
        });
        this._playNoiseLayer({
            volume: 0.022,
            duration: 0.022,
            filterType: 'bandpass',
            freq: [2800, 4200],
            q: 2.6,
            output: 'peg',
            pan,
        });
    }

    /**
     * 击杀碎晶飞入顶栏碎片囊的递增清脆晶石碰撞音
     */
    playRuneShardPickup(idx = 0, tier = 'normal') {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('runeShardPickup', 36)) return;
        const comboIdx = Math.max(0, Math.floor(Number(idx) || 0));
        const isBoss = tier === 'boss' || tier === 'resource_pack' || tier === 'clear_bonus';
        const isElite = tier === 'elite';
        const step = 6 + (comboIdx % 6);
        const f = this.scaleFreq(step);
        const pan = 0.28; // 微偏右上顶栏碎片囊方位

        this._playSample('collectCore', {
            volume: isBoss ? [0.15, 0.21] : [0.10, 0.15],
            rate: clamp(0.98 + (comboIdx % 6) * 0.06, 0.9, 1.45),
            cooldown: 36,
            fadeOut: 0.22,
            pan,
        });

        // 双晶石碰撞主泛音
        this._playBellNote(f, {
            volume: isBoss ? 0.095 : (isElite ? 0.082 : 0.072),
            duration: isBoss ? 0.34 : 0.24,
            output: 'hall',
            pan,
            shimmer: 0.52,
        });
        this._playBellNote(f * 1.5, {
            volume: isBoss ? 0.056 : 0.04,
            duration: 0.20,
            delay: 0.022,
            output: 'hall',
            pan,
            shimmer: 0.48,
        });
        // Boss / 精英叠加温暖八度金辉
        if (isBoss || isElite) {
            this._playBellNote(f * 2.0, {
                volume: isBoss ? 0.048 : 0.032,
                duration: 0.32,
                delay: 0.044,
                output: 'hall',
                pan,
                shimmer: 0.6,
            });
        }
        // 囊袋轻触瞬态
        this._playNoiseLayer({
            volume: 0.024,
            duration: 0.025,
            filterType: 'bandpass',
            freq: 3400,
            q: 2.5,
            output: 'peg',
            pan,
        });
    }

    /**
     * 规格别名：与 playRuneShardPickup 共用完整晶石入囊合成链路
     */
    playShardCollect(combo = 0, tier = 'normal') {
        return this.playRuneShardPickup(combo, tier);
    }

    /**
     * 符文锻铁台：投入碎片与催化珠点燃熔炉（鼓风机火浪 + 催化珠逐颗入槽脆响）
     */
    playAnvilIgnite(catalystCount = 0) {
        this._ensureContextActive();
        if (this.muted) return;
        const count = clamp(Math.floor(Number(catalystCount) || 0), 0, 5);
        // 鼓风机低沉炉火涌升
        this._playToneLayer({
            type: 'sawtooth',
            freq: 110,
            endFreq: 185,
            volume: 0.085,
            duration: 0.32,
            attack: 0.04,
            filterType: 'lowpass',
            filterFreq: 380,
            filterEndFreq: 1150,
            output: 'hall',
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: 0.095,
            duration: 0.34,
            attack: 0.035,
            filterType: 'bandpass',
            freq: 320,
            endFreq: 1120,
            q: 1.6,
            output: 'hall',
            priority: 'high',
        });
        // 催化珠落入熔槽错开 45ms 清脆玻璃共鸣
        for (let i = 0; i < count; i++) {
            const f = ANVIL_D_MINOR_SCALE_HZ[Math.min(ANVIL_D_MINOR_SCALE_HZ.length - 1, 2 + i)];
            this._playBellNote(f * 2.0, {
                volume: 0.062,
                duration: 0.22,
                delay: 0.04 + i * 0.045,
                output: 'hall',
                pan: (i - (count - 1) / 2) * 0.22,
                shimmer: 0.45,
            });
        }
    }

    /**
     * 符文锻铁台：摆锤触及导槽两端折返时的微弱黄铜节拍器“嗒”声
     */
    playAnvilPendulumTick(edge = 0) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('anvilPendulumTick', 90)) return;
        const pan = edge < 0 ? -0.18 : (edge > 0 ? 0.18 : 0);
        this._playToneLayer({
            type: 'triangle',
            freq: edge < 0 ? 740 : 820,
            endFreq: 480,
            volume: 0.024,
            duration: 0.025,
            attack: 0.002,
            filterType: 'bandpass',
            filterFreq: 1600,
            output: 'peg',
            pan,
        });
    }

    /**
     * 符文锻铁台：阶段一砸偏（炉温 -1 但未碎裂）的闷钝冷铁“咚”声
     */
    playAnvilStage1Cool() {
        this._ensureContextActive();
        if (this.muted) return;
        this._playToneLayer({
            type: 'triangle',
            freq: 190,
            endFreq: 92,
            volume: 0.105,
            duration: 0.22,
            attack: 0.003,
            filterType: 'lowpass',
            filterFreq: 520,
            filterEndFreq: 180,
            output: 'peg',
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: 0.058,
            duration: 0.16,
            filterType: 'bandpass',
            freq: 1600,
            endFreq: 680,
            q: 1.8,
            output: 'peg',
            priority: 'high',
        });
    }

    /**
     * [Ver 14.0] 符文锻铁台：沿 D 小调 ANVIL_D_MINOR_SCALE_HZ 攀升的三层物理打铁重击
     * @param {number} strikeIdx - 锤次索引（0..7+）
     * @param {boolean} isCritical - 是否命中中央极淬核心
     */
    playAnvilStrike(strikeIdx = 0, isCritical = false) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('anvilStrike', 30)) return;
        const idx = clamp(Math.floor(Number(strikeIdx) || 0), 0, ANVIL_D_MINOR_SCALE_HZ.length - 1);
        const f = ANVIL_D_MINOR_SCALE_HZ[idx];
        const critBoost = isCritical ? 1.18 : 1.0;
        if (isCritical) {
            this.triggerMicroDuck('fx:anvilCrit', { targetGain: 0.66, durationMs: 240 });
            this._playSubPunch({ startFreq: 96, endFreq: 42, volume: 0.125, duration: 0.11, priority: 'high', output: 'hall' });
        }
        if (this._playFoleySlot('anvil_strike', {
            rateMul: 0.90 + idx * 0.045,
            volumeMul: isCritical ? 1.22 : 1,
            output: 'hall',
            cooldown: 26,
            priority: 'high',
        }) === 'replaced') return;
        this._playFoleySlot('forge_peg_hit', {
            cooldownKey: 'anvil_strike_fallback',
            rateMul: isCritical ? 0.68 : 0.60,
            volumeMul: isCritical ? 1.15 : 0.88,
            output: 'hall',
            cooldown: 26,
            priority: 'high',
        });

        // 1) 次低频重锤砸击黑曜石铁砧的扎实冲击
        this._playToneLayer({
            type: 'sine',
            freq: isCritical ? 156 : 140,
            endFreq: 46,
            volume: 0.165 * critBoost,
            duration: 0.15,
            attack: 0.002,
            output: 'hall',
            priority: 'high',
        });
        // 2) 锻钢铁砧非谐波金属共鸣（基频 + ×2.76 真实铁砧金属模态 + ×4.12 锤面高瞬态）
        this._playToneLayer({
            type: 'triangle',
            freq: f,
            volume: 0.135 * critBoost,
            duration: isCritical ? 0.62 : 0.48,
            attack: 0.002,
            filterType: 'lowpass',
            filterFreq: Math.min(7600, f * 6.0),
            filterEndFreq: Math.min(2800, f * 2.1),
            output: 'hall',
            priority: 'high',
        });
        this._playToneLayer({
            type: 'sine',
            freq: f * 2.76,
            detune: [-6, 6],
            volume: 0.072 * critBoost,
            duration: isCritical ? 0.56 : 0.40,
            attack: 0.002,
            output: 'hall',
            priority: 'high',
        });
        this._playToneLayer({
            type: 'sine',
            freq: f * 4.12,
            volume: 0.036 * critBoost,
            duration: 0.22,
            attack: 0.001,
            output: 'hall',
            priority: 'high',
        });
        // 极淬核心命中：追加纯五度 (×1.5) 与高八度圣钟光辉
        if (isCritical) {
            this._playBellNote(f * 1.5, {
                volume: 0.088,
                duration: 0.58,
                delay: 0.012,
                output: 'hall',
                pan: -0.16,
                shimmer: 0.58,
                priority: 'high',
            });
            this._playBellNote(f * 2.0, {
                volume: 0.068,
                duration: 0.64,
                delay: 0.032,
                output: 'hall',
                pan: 0.16,
                shimmer: 0.65,
                priority: 'high',
            });
        }
        // 3) 火星四溅高频金属爆裂瞬态
        this._playNoiseLayer({
            volume: isCritical ? 0.095 : 0.068,
            duration: isCritical ? 0.12 : 0.085,
            attack: 0.002,
            filterType: 'bandpass',
            freq: isCritical ? 3600 : 2800,
            endFreq: 1350,
            q: 2.0,
            output: 'hall',
            priority: 'high',
        });
    }

    /**
     * 规格别名：符文锻铁台敲击重音（与 playAnvilStrike 共享完整合成链路）
     */
    playRuneAnvilStrike(strikeIdx = 0, isCritical = false) {
        return this.playAnvilStrike(strikeIdx, isCritical);
    }

    /**
     * [Ver 14.0] 符文锻铁台：赤铁入油淬火蒸汽 + 蜕变升级圣钟（按超锻阶位 T0..T4 渐盛）
     * @param {number|string} tier - 阶位 0..4 或稀有度字符串
     */
    playAnvilQuenchUpgrade(tier = 1) {
        this._ensureContextActive();
        if (this.muted) return;
        const rarityToTier = { common: 0, rare: 1, epic: 2, legendary: 4 };
        const t = typeof tier === 'string'
            ? (rarityToTier[tier] ?? 1)
            : clamp(Math.floor(Number(tier) || 0), 0, 4);

        // 优先走方案 C refine_quench_ok Foley 叠层
        const foleyRes = this._playFoleySlot('refine_quench_ok', {
            volumeMul: 0.95 + t * 0.07,
            priority: 'high',
        });
        if (foleyRes === 'replaced') return;

        // 1) 赤铁入油炽烈蒸汽嘶声（带通高频下滑）
        this._playNoiseLayer({
            volume: 0.095 + t * 0.012,
            duration: 0.34 + t * 0.04,
            attack: 0.006,
            filterType: 'bandpass',
            freq: 2900,
            endFreq: 720,
            q: 1.5,
            output: 'hall',
            priority: 'high',
        });
        // 2) 沉稳低频淬火落底
        this._playToneLayer({
            type: 'sine',
            freq: 146.83,
            endFreq: 73.42,
            volume: 0.13 + t * 0.015,
            duration: 0.42,
            attack: 0.004,
            output: 'hall',
            priority: 'high',
        });
        // 3) 沿 D 小调神圣蜕变钟琴和弦（T4 神匠封顶 D5-F5-A5 辉煌解决）
        const chordMap = [
            [0, 2, 4],           // T0: D4 - F4 - A4
            [2, 4, 7],           // T1: F4 - A4 - D5
            [3, 4, 7, 8],        // T2: G4 - A4 - D5 - F5
            [4, 6, 7, 8],        // T3: A4 - C5 - D5 - F5
            [0, 4, 7, 8, 9],     // T4: D4 - A4 - D5 - F5 - A5 (神匠绝品)
        ];
        const notes = chordMap[t] || chordMap[1];
        notes.forEach((nIdx, i) => {
            const hz = ANVIL_D_MINOR_SCALE_HZ[nIdx];
            this._playBellNote(hz, {
                volume: (0.095 + t * 0.008) - i * 0.008,
                duration: 0.68 + t * 0.08 + i * 0.05,
                delay: 0.045 + i * 0.052,
                output: 'hall',
                pan: (i - (notes.length - 1) / 2) * 0.22,
                shimmer: 0.52 + t * 0.04,
                priority: 'high',
            });
        });
    }

    /**
     * 规格别名：收锤落袋淬火确认音
     */
    playAnvilQuenchClaim(rarityOrTier = 'common') {
        return this.playAnvilQuenchUpgrade(rarityOrTier);
    }

    /**
     * [Ver 14.0] 符文锻铁台：超锻失手 / 炉温归零 — 符文胚炸裂成冷灰的沉痛崩裂 + D 小调减五度哀叹
     */
    playAnvilShatter() {
        this._ensureContextActive();
        if (this.muted) return;
        const foleyRes = this._playFoleySlot('refine_crack', { volumeMul: 1.15, priority: 'high' });
        if (foleyRes !== 'replaced') {
            this._playSample('shatterCore', { volume: [0.22, 0.30], rate: [0.82, 0.96], fadeOut: 0.30 });
        }
        // 1) 黑曜石与红铁坯崩裂低频重砸
        this._playToneLayer({
            type: 'sine',
            freq: 122,
            endFreq: 34,
            volume: 0.19,
            duration: 0.38,
            attack: 0.002,
            output: 'hall',
            priority: 'high',
        });
        // 2) 符文玻璃渣四散崩碎噪声（双段爆裂）
        this._playNoiseLayer({
            volume: 0.145,
            duration: 0.24,
            attack: 0.002,
            filterType: 'highpass',
            freq: 2400,
            endFreq: 900,
            output: 'hall',
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: 0.085,
            duration: 0.22,
            delay: 0.065,
            filterType: 'bandpass',
            freq: 1800,
            endFreq: 520,
            q: 1.8,
            output: 'hall',
            priority: 'high',
        });
        // 3) D 小调下行减五度哀叹（Bb4 466.16 → E4 329.63 → D4 293.66 低通渐暗）
        const lamentHz = [466.16, 329.63, 293.66];
        lamentHz.forEach((hz, idx) => {
            this._playToneLayer({
                type: 'triangle',
                freq: hz,
                endFreq: hz * 0.985,
                volume: 0.088 - idx * 0.012,
                duration: 0.34 + idx * 0.08,
                delay: 0.05 + idx * 0.11,
                attack: 0.008,
                filterType: 'lowpass',
                filterFreq: 1400 - idx * 320,
                filterEndFreq: 320,
                output: 'hall',
                pan: (idx - 1) * 0.18,
                priority: 'high',
            });
        });
    }

    /**
     * [Ver 14.0] 炼金倍率熔炉：多选素材弹珠清脆拨动反馈
     */
    playPlinkoDonorToggle(selected = true, count = 1) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('plinkoDonorToggle', 28)) return;
        const idx = clamp(Math.floor(Number(count) || 1), 0, 8);
        if (this._playFoleySlot('ui_brass_click', {
            rateMul: selected ? 1.04 + idx * 0.025 : 0.84,
            volumeMul: 0.76,
            cooldown: 26,
        }) === 'replaced') return;
        if (selected) {
            const f = this.scaleFreq(3 + (idx % 7));
            this._playBellNote(f, { volume: 0.062, duration: 0.14, output: 'peg', shimmer: 0.35 });
            this._playNoiseLayer({ volume: 0.024, duration: 0.018, filterType: 'bandpass', freq: 2600, q: 2.8, output: 'peg' });
        } else {
            this._playToneLayer({ type: 'triangle', freq: 340, endFreq: 230, volume: 0.048, duration: 0.07, output: 'peg' });
        }
    }

    /**
     * [Ver 14.0] 炼金倍率熔炉：连续 3 次未变异触发保底激活共鸣
     */
    playPlinkoPityActivate() {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('plinkoPityActivate', 180)) return;
        this._playToneLayer({
            type: 'sine',
            freq: 146.83,
            endFreq: 293.66,
            volume: 0.115,
            duration: 0.38,
            attack: 0.02,
            output: 'hall',
            priority: 'high',
        });
        [5, 7, 10].forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: 0.088 - idx * 0.01,
                duration: 0.48,
                delay: idx * 0.048,
                output: 'hall',
                pan: (idx - 1) * 0.24,
                shimmer: 0.56,
                priority: 'high',
            });
        });
    }

    /**
     * [Ver 15.1] 炼金倍率熔炉：Fever 狂热触发暗黑炼金金紫共鸣（低频熔炉点火 + 空气上升扫频 + 五声古铜钟琴琶音）
     */
    playPlinkoFeverStart() {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('plinkoFeverStart', 220)) return;
        if (this._playFoleySlot('forge_fever_start', { priority: 'high', cooldown: 200 }) === 'replaced') return;
        // 1) 熔炉炉膛共振低频起爆
        this._playToneLayer({
            type: 'sine',
            freq: 110.0,
            endFreq: 220.0,
            volume: 0.13,
            duration: 0.44,
            attack: 0.018,
            output: 'hall',
            priority: 'high',
        });
        this._playToneLayer({
            type: 'triangle',
            freq: 146.83,
            endFreq: 55.0,
            volume: 0.085,
            duration: 0.28,
            attack: 0.008,
            output: 'hall',
            priority: 'high',
        });
        // 2) 金紫火浪升腾空气噪波
        this._playNoiseLayer({
            volume: 0.052,
            duration: 0.36,
            attack: 0.04,
            filterType: 'bandpass',
            freq: 680,
            endFreq: 3200,
            q: 2.1,
            output: 'hall',
            priority: 'high',
        });
        // 3) 递升五声炼金古铜钟琴和弦
        [3, 5, 7, 10, 12].forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: 0.092 - idx * 0.008,
                duration: 0.56,
                delay: 0.025 + idx * 0.045,
                output: 'hall',
                pan: (idx - 2) * 0.22,
                shimmer: 0.65,
                priority: 'high',
            });
        });
    }

    /**
     * [Ver 15.1] 炼金倍率熔炉：Fever 加成游标左右巡游步进黄铜棘轮音
     */
    playPlinkoFeverTick(slotIndex = 0, bucketCount = 12) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('plinkoFeverTick', 24)) return;
        const count = Math.max(2, Math.floor(Number(bucketCount) || 12));
        const idx = clamp(Math.floor(Number(slotIndex) || 0), 0, count - 1);
        const norm = idx / (count - 1);
        const pan = clamp((norm * 2 - 1) * 0.62, -0.68, 0.68);
        const step = clamp(2 + Math.floor(norm * 6), 0, 11);
        if (this._playFoleySlot('gacha_wheel_open', {
            pan,
            rateMul: 0.94 + norm * 0.24,
            volumeMul: 0.42,
            cooldown: 24,
        }) === 'replaced') return;
        this._playToneLayer({
            type: 'triangle',
            freq: this.scaleFreq(step) * 0.92,
            endFreq: this.scaleFreq(step),
            volume: 0.042,
            duration: 0.055,
            attack: 0.004,
            output: 'peg',
            pan,
        });
        this._playNoiseLayer({
            volume: 0.018,
            duration: 0.016,
            filterType: 'bandpass',
            freq: 2200 + norm * 900,
            q: 3.2,
            output: 'peg',
            pan,
        });
    }

    /**
     * [Ver 15.1] 炼金倍率熔炉：Fever 加成槽落地 +1 倍率升格钟鸣（满 ×4 额外叠加金紫高五度泛音）
     */
    playPlinkoFeverBonus(slotIndex = 0, nextMult = 2, bucketCount = 12) {
        this._ensureContextActive();
        if (this.muted) return;
        if (!this._checkCooldown('plinkoFeverBonus', 28)) return;
        const count = Math.max(2, Math.floor(Number(bucketCount) || 12));
        const idx = clamp(Math.floor(Number(slotIndex) || 0), 0, count - 1);
        const mult = clamp(Math.floor(Number(nextMult) || 2), 1, 4);
        const pan = clamp(((idx / (count - 1)) * 2 - 1) * 0.62, -0.68, 0.68);
        const step = clamp(4 + (mult - 1) * 2, 0, 12);
        if (this._playFoleySlot('forge_slot_land', {
            pan,
            rateMul: 0.98 + (mult - 1) * 0.12,
            volumeMul: 0.84,
            priority: mult >= 4 ? 'high' : 'normal',
            cooldown: 26,
        }) === 'replaced') return;
        this._playBellNote(this.scaleFreq(step), {
            volume: 0.058 + mult * 0.008,
            duration: 0.19 + mult * 0.04,
            output: 'hall',
            pan,
            shimmer: 0.42 + mult * 0.08,
        });
        if (mult >= 4) {
            this._playBellNote(this.scaleFreq(12), {
                volume: 0.068,
                duration: 0.32,
                delay: 0.032,
                output: 'hall',
                pan: pan * 0.7,
                shimmer: 0.72,
                priority: 'high',
            });
        }
    }

    playGachaPinTick(row = 0, col = 0) {
        if (!this._checkCooldown('gachaPin', 28)) return;
        const step = clamp(2 + row + (col % 3), 0, 11);
        const pan = clamp(((col - 3) / 3.5) * 0.55, -0.6, 0.6);
        if (this._playFoleySlot('forge_peg_hit', { pan, rateMul: 0.95 + step * 0.025, volumeMul: 0.62, cooldown: 26 }) === 'replaced') return;
        this._playBellNote(this.scaleFreq(step), { volume: 0.036, duration: 0.11, output: 'peg', pan, shimmer: 0.25 });
    }

    /**
     * 高稀有度弹珠专属慢动作金光音效（第 1 层摇出 / 第 2 层通行或绝境顶滑 / 第 3 层冲出）
     * @param {'rare'|'ultra'|'miracle'} tier
     * @param {1|2|3} stage
     */
    playGachaRareSlowMo(tier = 'rare', stage = 1) {
        if (!this._checkCooldown(`gachaSlowMo:${stage}`, 260)) return;
        const isMiracle = tier === 'miracle';
        const isUltra = tier === 'ultra';
        const intensity = isMiracle ? 1.25 : (isUltra ? 1.08 : 0.92);
        if (this._playFoleySlot('gacha_rare_slowmo', { volumeMul: isMiracle || isUltra ? intensity : 1, priority: 'high', cooldown: 250 }) === 'replaced') return;

        // 1) 时间膨胀次低频下潜（标志性慢动作听感）
        this._playToneLayer({
            type: 'sine',
            freq: isMiracle ? 165 : 138,
            endFreq: 44,
            volume: 0.14 * intensity,
            duration: 0.56,
            attack: 0.015,
            output: 'hall',
            priority: 'high',
        });
        // 2) 金光涌出空气滤波扫频
        this._playNoiseLayer({
            volume: 0.055 * intensity,
            duration: 0.42,
            attack: 0.06,
            filterType: 'bandpass',
            freq: 620,
            endFreq: 2600,
            q: 2.0,
            output: 'hall',
            priority: 'high',
        });
        // 3) 圣光黄金钟琴和声（随阶段与稀有度逐级升华）
        const notes = isMiracle
            ? [5, 7, 8, 10, 12]
            : (isUltra ? [5, 7, 10, 11] : [5, 7, 10]);
        notes.forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: (0.088 - idx * 0.008) * intensity,
                duration: 0.64 + idx * 0.06,
                delay: 0.025 + idx * 0.048,
                output: 'hall',
                pan: (idx - (notes.length - 1) / 2) * 0.24,
                shimmer: isMiracle ? 0.68 : 0.52,
                priority: 'high',
            });
        });
    }

    /**
     * 第 3 层高稀有度/奇迹珠冲破出货槽：辉煌金光凯旋和弦
     */
    playGachaGoldenReveal(tier = 'rare') {
        if (this.muted) return;
        const isMiracle = tier === 'miracle';
        if (this._playFoleySlot('gacha_golden_reveal', { volumeMul: isMiracle ? 1.18 : 1.0, priority: 'high' }) === 'replaced') return;
        const scaleSteps = isMiracle ? [5, 7, 8, 10, 11, 12] : [5, 7, 10, 12];
        this._playToneLayer({
            type: 'sine',
            freq: 146.83,
            endFreq: 73.42,
            volume: isMiracle ? 0.18 : 0.13,
            duration: 0.52,
            attack: 0.004,
            output: 'hall',
            priority: 'high',
        });
        scaleSteps.forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: (isMiracle ? 0.11 : 0.09) - idx * 0.008,
                duration: 0.82,
                delay: idx * 0.052,
                output: 'hall',
                pan: (idx - (scaleSteps.length - 1) / 2) * 0.22,
                shimmer: 0.62,
                priority: 'high',
            });
        });
    }

    playGachaWinChime(winIdx = 0, isMiracle = false, isLanding = false) {
        if (isMiracle && !isLanding) {
            this.playGachaGoldenReveal('miracle');
            return;
        }
        if (this._playFoleySlot('forge_slot_land', {
            rateMul: 1.0 + (Number(winIdx) || 0) * 0.06,
            volumeMul: 0.90,
        }) === 'replaced') return;
        const step = clamp(4 + (Number(winIdx) || 0) + (isLanding ? 2 : 0), 0, 12);
        this._playBellNote(this.scaleFreq(step), {
            volume: isLanding ? 0.075 : 0.09,
            duration: isLanding ? 0.22 : 0.34,
            output: 'hall',
            shimmer: isMiracle ? 0.6 : 0.4,
        });
    }

    playGachaEmberPity() {
        if (this.muted) return;
        this._playNoiseLayer({ volume: 0.07, duration: 0.26, filterType: 'bandpass', freq: 920, endFreq: 380, q: 1.5, output: 'hall' });
        [3, 5, 7].forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), { volume: 0.085, duration: 0.42, delay: idx * 0.075, output: 'hall', shimmer: 0.35 });
        });
    }

    // ─────────────────────────────────────────────
    //  [Ver 13.4] 淬火结果与黑曜石/黄铜触觉 UI 拟音
    // ─────────────────────────────────────────────

    playRefineOutcome(succeeded = true, newlyDiscovered = false) {
        if (this.muted) return;
        if (succeeded) {
            if (this._playFoleySlot('refine_quench_ok', { volumeMul: newlyDiscovered ? 1.15 : 1.0, priority: 'high' }) === 'replaced') return;
            // 淬火蒸汽嘶声 + 觉醒和弦
            this._playNoiseLayer({ volume: 0.08, duration: 0.26, filterType: 'bandpass', freq: 2400, endFreq: 860, q: 1.6, output: 'hall' });
            const chord = newlyDiscovered ? [5, 7, 8, 10, 12] : [5, 7, 10];
            chord.forEach((st, idx) => {
                this._playBellNote(this.scaleFreq(st), {
                    volume: 0.095 - idx * 0.008, duration: 0.66, delay: 0.04 + idx * 0.055, output: 'hall', shimmer: 0.56, priority: 'high',
                });
            });
            return;
        }
        if (this._playFoleySlot('refine_crack', { priority: 'high' }) === 'replaced') return;
        // 微裂：克制陶瓷碎裂 + 柔和碎片回馈音
        this._playToneLayer({ type: 'triangle', freq: 240, endFreq: 115, volume: 0.085, duration: 0.18, filterType: 'lowpass', filterFreq: 900, output: 'peg' });
        this._playNoiseLayer({ volume: 0.07, duration: 0.14, filterType: 'highpass', freq: 2200, endFreq: 1100, output: 'peg' });
        this._playBellNote(this.scaleFreq(3), { volume: 0.06, duration: 0.28, delay: 0.11, output: 'hall', shimmer: 0.25 });
    }

    playUiClick(variant = 'tap') {
        if (!this._checkCooldown(`ui:${variant}`, 35)) return;
        const rateMul = variant === 'confirm' ? 1.08 : (variant === 'cancel' ? 0.86 : 1.0);
        if (this._playFoleySlot('ui_brass_click', { rateMul }) === 'replaced') return;
        if (variant === 'confirm') {
            this._playBellNote(this.scaleFreq(5), { volume: 0.065, duration: 0.14, output: 'peg', shimmer: 0.3 });
            this._playBellNote(this.scaleFreq(8), { volume: 0.05, duration: 0.16, delay: 0.03, output: 'peg', shimmer: 0.3 });
        } else if (variant === 'cancel') {
            this._playToneLayer({ type: 'triangle', freq: 320, endFreq: 220, volume: 0.05, duration: 0.075, output: 'peg' });
        } else if (variant === 'select') {
            this._playBellNote(this.scaleFreq(6), { volume: 0.052, duration: 0.11, output: 'peg', shimmer: 0.22 });
        } else {
            this._playToneLayer({ type: 'triangle', freq: 440, endFreq: 310, volume: 0.042, duration: 0.045, output: 'peg' });
        }
    }

    // ─────────────────────────────────────────────
    //  [Ver 15.3] 独立演出音效 & 仪式 BGM 闪避代理
    // ─────────────────────────────────────────────

    acquireCeremonyDuck(token = 'default', opts = {}) {
        if (this._musicController && typeof this._musicController.acquireCeremonyDuck === 'function') {
            return this._musicController.acquireCeremonyDuck(token, opts);
        }
        if (!this._fallbackDucks) this._fallbackDucks = new Map();
        const key = String(token || 'default');
        const prev = this._fallbackDucks.get(key);
        if (prev?.timer) clearTimeout(prev.timer);
        const targetGain = clamp(Number(opts.targetGain) || 0.35, 0.05, 1.0);
        const timer = setTimeout(() => this.releaseCeremonyDuck(key), Math.max(200, Number(opts.watchdogMs) || 2400));
        if (timer && typeof timer.unref === 'function') timer.unref();
        this._fallbackDucks.set(key, { targetGain, timer });
        this._applyFallbackCeremonyDuck(opts.attackSec ?? 0.08);
        return this._fallbackDucks.size;
    }

    releaseCeremonyDuck(token = 'default', opts = {}) {
        if (this._musicController && typeof this._musicController.releaseCeremonyDuck === 'function') {
            return this._musicController.releaseCeremonyDuck(token, opts);
        }
        if (!this._fallbackDucks) return false;
        const key = String(token || 'default');
        const entry = this._fallbackDucks.get(key);
        if (!entry) return false;
        if (entry.timer) clearTimeout(entry.timer);
        this._fallbackDucks.delete(key);
        this._applyFallbackCeremonyDuck(opts.releaseSec ?? 0.26);
        return true;
    }

    resetCeremonyDuck() {
        if (this._musicController && typeof this._musicController.resetCeremonyDuck === 'function') {
            this._musicController.resetCeremonyDuck();
        }
        if (this._fallbackDucks) {
            for (const entry of this._fallbackDucks.values()) {
                if (entry?.timer) clearTimeout(entry.timer);
            }
            this._fallbackDucks.clear();
            this._applyFallbackCeremonyDuck(0.18);
        }
    }

    triggerMicroDuck(token = 'event', opts = {}) {
        if (this.muted) return false;
        const key = `micro:${String(token || 'event')}`;
        const targetGain = clamp(Number(opts.targetGain) || 0.66, 0.25, 0.96);
        const durationMs = clamp(Number(opts.durationMs) || 250, 80, 900);
        const attackSec = clamp(Number(opts.attackSec) || 0.025, 0.008, 0.15);
        const releaseSec = clamp(Number(opts.releaseSec) || 0.16, 0.04, 0.4);
        const cutoffHz = clamp(Number(opts.cutoffHz) || 6800, 1200, 14800);

        if (this._musicController && typeof this._musicController.triggerMicroDuck === 'function') {
            return this._musicController.triggerMicroDuck(key, {
                targetGain,
                durationMs,
                attackSec,
                releaseSec,
                cutoffHz,
            });
        }
        this.acquireCeremonyDuck(key, {
            targetGain,
            cutoffHz,
            attackSec,
            watchdogMs: durationMs + 160,
        });
        if (this._microDuckTimers) {
            const prev = this._microDuckTimers.get(key);
            if (prev) clearTimeout(prev);
            const tid = setTimeout(() => {
                this._microDuckTimers.delete(key);
                this.releaseCeremonyDuck(key, { releaseSec });
            }, durationMs);
            if (tid && typeof tid.unref === 'function') tid.unref();
            this._microDuckTimers.set(key, tid);
        }
        return true;
    }

    _applyFallbackCeremonyDuck(tc = 0.12) {
        const gainParam = this.bgmToneBus?.gain;
        if (!gainParam) return;
        let target = 1.0;
        if (this._fallbackDucks && this._fallbackDucks.size > 0) {
            for (const entry of this._fallbackDucks.values()) {
                if (entry.targetGain < target) target = entry.targetGain;
            }
        }
        const now = this.ctx.currentTime;
        safeSetTarget(gainParam, target, now, Math.max(0.02, Number(tc) || 0.12));
    }

    playRoundBanner(isBossRound = false) {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('roundBanner', 180)) return;
        if (isBossRound) {
            this._playToneLayer({ type: 'sawtooth', freq: 92, endFreq: 55, volume: 0.12, duration: 0.42, attack: 0.01, filterType: 'lowpass', filterFreq: 680, output: 'hall', priority: 'high' });
            this._playBellNote(this.scaleFreq(3), { volume: 0.1, duration: 0.48, delay: 0.04, output: 'hall', shimmer: 0.4, priority: 'high' });
            this._playBellNote(this.scaleFreq(6), { volume: 0.09, duration: 0.54, delay: 0.11, output: 'hall', shimmer: 0.45, priority: 'high' });
        } else {
            this._playBellNote(this.scaleFreq(5), { volume: 0.085, duration: 0.34, output: 'hall', shimmer: 0.35, priority: 'high' });
            this._playBellNote(this.scaleFreq(7), { volume: 0.065, duration: 0.36, delay: 0.05, output: 'hall', shimmer: 0.38, priority: 'high' });
        }
    }

    playBossEntrance(bossId = '', isBigBoss = false) {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown(`bossEntrance:${bossId}`, 300)) return;
        this.triggerMicroDuck('fx:bossEntrance', { targetGain: 0.60, durationMs: 360 });
        const foley = this._playFoleySlot('boss_entrance', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.55 : 1;
        this._playToneLayer({
            type: 'sine',
            freq: isBigBoss ? 120 : 145,
            endFreq: isBigBoss ? 36 : 44,
            volume: (isBigBoss ? 0.22 : 0.17) * synthScale,
            duration: isBigBoss ? 0.72 : 0.54,
            attack: 0.008,
            output: 'hall',
            priority: 'high',
        });
        this._playNoiseLayer({
            volume: (isBigBoss ? 0.11 : 0.08) * synthScale,
            duration: 0.46,
            attack: 0.04,
            filterType: 'bandpass',
            freq: 260,
            endFreq: 1400,
            q: 1.4,
            output: 'hall',
            priority: 'high',
        });
        const notes = isBigBoss ? [1, 3, 5, 8] : [2, 5, 7];
        notes.forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st) * 0.5, {
                volume: (0.105 - idx * 0.012) * synthScale,
                duration: 0.78,
                delay: 0.06 + idx * 0.09,
                output: 'hall',
                pan: (idx - 1) * 0.2,
                shimmer: 0.55,
                priority: 'high',
            });
        });
    }

    playBossBreak() {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('bossBreak', 140)) return;
        this.triggerMicroDuck('fx:bossBreak', { targetGain: 0.60, durationMs: 280 });
        const foley = this._playFoleySlot('boss_break', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.55 : 1;
        this._playNoiseLayer({ volume: 0.11 * synthScale, duration: 0.16, filterType: 'highpass', freq: 1800, endFreq: 720, output: 'hall', priority: 'high' });
        this._playToneLayer({ type: 'sine', freq: 170, endFreq: 48, volume: 0.17 * synthScale, duration: 0.36, attack: 0.003, output: 'hall', priority: 'high' });
        [5, 7, 10].forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: (0.11 - idx * 0.015) * synthScale,
                duration: 0.46,
                delay: idx * 0.035,
                output: 'hall',
                shimmer: 0.62,
                priority: 'high',
            });
        });
    }

    playBossEnrage() {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('bossEnrage', 240)) return;
        this.triggerMicroDuck('fx:bossEnrage', { targetGain: 0.60, durationMs: 320 });
        const foley = this._playFoleySlot('boss_enrage', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.55 : 1;
        this._playToneLayer({
            type: 'sawtooth',
            freq: 110,
            endFreq: 240,
            volume: 0.14 * synthScale,
            duration: 0.48,
            attack: 0.03,
            filterType: 'lowpass',
            filterFreq: 420,
            filterEndFreq: 2200,
            output: 'hall',
            priority: 'high',
        });
        this._playNoiseLayer({ volume: 0.09 * synthScale, duration: 0.34, filterType: 'bandpass', freq: 900, endFreq: 2600, q: 1.8, output: 'hall', priority: 'high' });
        this._playBellNote(this.scaleFreq(4), { volume: 0.1 * synthScale, duration: 0.55, delay: 0.08, output: 'hall', shimmer: 0.5, priority: 'high' });
    }

    playBossDefeat(isBigBoss = false) {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('bossDefeat', 260)) return;
        const foley = this._playFoleySlot('boss_defeat', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.55 : 1;
        this._playToneLayer({ type: 'sine', freq: 160, endFreq: 38, volume: (isBigBoss ? 0.22 : 0.17) * synthScale, duration: 0.65, attack: 0.004, output: 'hall', priority: 'high' });
        const chord = isBigBoss ? [3, 5, 7, 8, 10, 12] : [3, 5, 8, 10];
        chord.forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: (0.105 - idx * 0.008) * synthScale,
                duration: 0.72 + idx * 0.06,
                delay: 0.04 + idx * 0.055,
                output: 'hall',
                pan: (idx - chord.length / 2) * 0.16,
                shimmer: 0.58,
                priority: 'high',
            });
        });
    }

    playMerchantArrival() {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('merchantArrival', 240)) return;
        const foley = this._playFoleySlot('shop_merchant_arrival', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.5 : 1;
        [5, 7, 9, 10].forEach((st, idx) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: 0.075 * synthScale,
                duration: 0.42,
                delay: idx * 0.06,
                output: 'hall',
                pan: (idx - 1.5) * 0.18,
                shimmer: 0.42,
                priority: 'high',
            });
        });
    }

    playShopPurchase(kind = 'default') {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown(`shopPurchase:${kind}`, 80)) return;
        const foley = this._playFoleySlot('shop_purchase', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.5 : 1;
        const baseStep = kind === 'relic' ? 6 : (kind === 'marble' ? 5 : 4);
        this._playBellNote(this.scaleFreq(baseStep), { volume: 0.085 * synthScale, duration: 0.24, output: 'peg', shimmer: 0.35, priority: 'high' });
        this._playBellNote(this.scaleFreq(baseStep + 3), { volume: 0.075 * synthScale, duration: 0.32, delay: 0.05, output: 'hall', shimmer: 0.45, priority: 'high' });
    }

    playRunFinale(outcome = 'defeat') {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown(`runFinale:${outcome}`, 300)) return;
        if (outcome === 'victory') {
            [3, 5, 7, 10, 12].forEach((st, idx) => {
                this._playBellNote(this.scaleFreq(st), {
                    volume: 0.11 - idx * 0.008,
                    duration: 0.9,
                    delay: idx * 0.08,
                    output: 'hall',
                    pan: (idx - 2) * 0.2,
                    shimmer: 0.65,
                    priority: 'high',
                });
            });
        } else {
            this._playToneLayer({ type: 'sine', freq: 115, endFreq: 42, volume: 0.16, duration: 0.65, attack: 0.01, output: 'hall', priority: 'high' });
            [4, 2, 0].forEach((st, idx) => {
                this._playBellNote(this.scaleFreq(st) * 0.5, {
                    volume: 0.085,
                    duration: 0.72,
                    delay: idx * 0.12,
                    output: 'hall',
                    shimmer: 0.3,
                    priority: 'high',
                });
            });
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  [V15.4] 新增 SFX —— 机构撞击 / 晶弹预警 / 自动格挡 / 技能超频
    //  QA 铁律 11：全部 AudioParam 目标值经 safeSetTarget 调度（先取消旧曲线/目标）
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * 安全滑音 + 包络振荡层（V15.4 新音效专用原语）。
     * 频率/增益的所有「目标值」一律走 safeSetTarget，绝不裸调 setTargetAtTime。
     */
    _playSafeToneLayer({
        type = 'sine',
        freq = 220,
        endFreq = null,
        volume = 0.1,
        duration = 0.18,
        delay = 0,
        output = 'master',
        attack = 0.004,
        glide = 0.06,
        filterType = null,
        filterFreq = null,
        filterEndFreq = null,
        filterQ = 1.1,
        pan = 0,
        priority = 'normal',
    } = {}) {
        if (!this._canSpawnVoice(priority)) return false;
        const now = this.ctx.currentTime;
        const startAt = now + Math.max(0, delay);
        const safeDur = Math.max(0.018, Number(duration) || 0.18);
        const endAt = startAt + safeDur;
        const safeAtk = Math.min(safeDur * 0.4, Math.max(0.002, Number(attack) || 0.004));

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, this._resolveRange(freq)), startAt);
        if (endFreq !== null && endFreq !== undefined) {
            safeSetTarget(osc.frequency, Math.max(20, this._resolveRange(endFreq)), startAt + 0.012, glide);
        }

        const targetVol = Math.max(0.001, this._resolveRange(volume));
        gain.gain.setValueAtTime(0.0006, startAt);
        gain.gain.linearRampToValueAtTime(targetVol, startAt + safeAtk);
        safeSetTarget(gain.gain, 0.0006, endAt, Math.max(0.02, safeDur * 0.3));

        let chainEnd = osc;
        if (filterType && filterFreq) {
            const filter = this.ctx.createBiquadFilter();
            filter.type = filterType;
            filter.Q.setValueAtTime(filterQ, startAt);
            filter.frequency.setValueAtTime(Math.max(40, this._resolveRange(filterFreq)), startAt);
            if (filterEndFreq) {
                safeSetTarget(filter.frequency, Math.max(40, this._resolveRange(filterEndFreq)), startAt + 0.014, glide);
            }
            osc.connect(filter);
            chainEnd = filter;
        }

        chainEnd.connect(gain);
        const routed = this._connectOutput(gain, output, pan);
        this._trackVoice(osc, priority, [chainEnd, gain, routed]);
        osc.start(startAt);
        osc.stop(endAt + 0.03);
        return true;
    }

    /**
     * 弹珠台 P0 机构撞击（§B.4 黄铜/暗铁质感，禁止元素色语义）。
     * kind: bumper | sling | spinner | drop_target | jackpot | kickout
     */
    playPinballMechHit(kind = 'bumper') {
        this._ensureContextActive();
        if (this.muted) return;
        const k = String(kind || 'bumper');
        const cooldowns = { bumper: 55, sling: 55, spinner: 70, drop_target: 70, jackpot: 240, kickout: 100 };
        if (!this._checkCooldown(`pinballMech:${k}`, cooldowns[k] || 60)) return;

        switch (k) {
            case 'sling':
                this._playNoiseLayer({ volume: 0.075, duration: 0.09, filterType: 'bandpass', freq: 2100, endFreq: 780, q: 1.6, output: 'peg', priority: 'normal' });
                this._playSafeToneLayer({ type: 'triangle', freq: 320, endFreq: 150, volume: 0.088, duration: 0.09, attack: 0.002, output: 'peg' });
                break;
            case 'spinner': {
                for (let i = 0; i < 3; i++) {
                    this._playSafeToneLayer({
                        type: 'square',
                        freq: 620 + i * 130,
                        endFreq: 900 + i * 150,
                        volume: 0.042 - i * 0.008,
                        duration: 0.055,
                        delay: i * 0.032,
                        attack: 0.002,
                        filterType: 'bandpass',
                        filterFreq: 1600,
                        output: 'peg',
                        pan: (i - 1) * 0.18,
                    });
                }
                this._playNoiseLayer({ volume: 0.03, duration: 0.13, filterType: 'highpass', freq: 2600, output: 'peg' });
                break;
            }
            case 'drop_target':
                this._playNoiseLayer({ volume: 0.07, duration: 0.1, filterType: 'lowpass', freq: 900, endFreq: 240, q: 1.0, output: 'peg' });
                this._playSafeToneLayer({ type: 'sine', freq: 148, endFreq: 62, volume: 0.12, duration: 0.15, attack: 0.002, output: 'peg' });
                break;
            case 'jackpot':
                [5, 8, 10, 12].forEach((st, i) => {
                    this._playBellNote(this.scaleFreq(st), {
                        volume: 0.095 - i * 0.012,
                        duration: 0.62,
                        delay: i * 0.055,
                        output: 'hall',
                        shimmer: 0.6,
                        priority: 'high',
                    });
                });
                this._playSafeToneLayer({ type: 'sine', freq: 96, endFreq: 48, volume: 0.1, duration: 0.4, attack: 0.004, output: 'hall', priority: 'high' });
                break;
            case 'kickout':
                this._playSafeToneLayer({
                    type: 'sawtooth',
                    freq: 110,
                    endFreq: 420,
                    volume: 0.075,
                    duration: 0.22,
                    attack: 0.012,
                    filterType: 'lowpass',
                    filterFreq: 500,
                    filterEndFreq: 2200,
                    output: 'peg',
                });
                this._playBellNote(this.scaleFreq(7), { volume: 0.07, duration: 0.34, delay: 0.2, output: 'hall', shimmer: 0.5, priority: 'high' });
                break;
            case 'bumper':
            default:
                this._playSafeToneLayer({ type: 'triangle', freq: 236, endFreq: 104, volume: 0.115, duration: 0.11, attack: 0.002, output: 'peg' });
                this._playNoiseLayer({ volume: 0.05, duration: 0.06, filterType: 'bandpass', freq: 1400, endFreq: 620, q: 1.4, output: 'peg' });
                this._playBellNote(this.scaleFreq(3), { volume: 0.05, duration: 0.24, delay: 0.01, output: 'peg', shimmer: 0.3 });
                break;
        }
    }

    /** 晶弹预警（§B.5：200Hz 低频警示，预告 1 个敌方回合）。 */
    playCrystalTelegraph() {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('crystalTelegraph', 260)) return;
        // 200Hz 基频 + 极轻失谐拍频，两次脉冲
        this._playSafeToneLayer({
            type: 'sine', freq: 200, endFreq: 196, volume: 0.075, duration: 0.26,
            attack: 0.02, glide: 0.18, output: 'hall', priority: 'high',
        });
        this._playSafeToneLayer({
            type: 'sine', freq: 200, endFreq: 204, volume: 0.05, duration: 0.2,
            attack: 0.02, delay: 0.24, glide: 0.14, output: 'hall',
        });
        this._playNoiseLayer({
            volume: 0.028, duration: 0.3, filterType: 'bandpass', freq: 900, endFreq: 2600, q: 2.2,
            attack: 0.12, output: 'hall',
        });
    }

    /** 自动格挡成功（晶弹被反射：玻璃碎裂 + 黄铜钟鸣）。 */
    playCrystalParry() {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('crystalParry', 110)) return;
        const foley = this._playFoleySlot('crystal_parry', { priority: 'high' });
        if (foley === 'replaced') return;
        const synthScale = foley ? 0.5 : 1;
        this._playNoiseLayer({ volume: 0.075 * synthScale, duration: 0.14, filterType: 'highpass', freq: 3200, endFreq: 1500, output: 'hall', priority: 'high' });
        this._playSafeToneLayer({ type: 'triangle', freq: 880, endFreq: 300, volume: 0.075 * synthScale, duration: 0.16, attack: 0.002, glide: 0.05, output: 'hall', priority: 'high' });
        this._playBellNote(this.scaleFreq(8), { volume: 0.1 * synthScale, duration: 0.52, delay: 0.012, output: 'hall', shimmer: 0.68, priority: 'high' });
        this._playSafeToneLayer({ type: 'sine', freq: 120, endFreq: 58, volume: 0.09 * synthScale, duration: 0.22, attack: 0.003, output: 'hall' });
    }

    /** 技能超频（铂白菱形充能：T1–T3 档位按 charge 加高音）。 */
    playSkillOverclock(charge = 1) {
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown('skillOverclock', 180)) return;
        const n = Math.max(1, Math.min(3, Math.floor(Number(charge) || 1)));
        const notes = [7, 9, 12].slice(0, n);
        notes.forEach((st, i) => {
            this._playBellNote(this.scaleFreq(st), {
                volume: 0.085 - i * 0.01,
                duration: 0.46,
                delay: i * 0.05,
                output: 'hall',
                pan: (i - (notes.length - 1) / 2) * 0.16,
                shimmer: 0.72,
                priority: 'high',
            });
        });
        this._playSafeToneLayer({
            type: 'sine', freq: 520, endFreq: 1180, volume: 0.055, duration: 0.28,
            attack: 0.01, glide: 0.1, filterType: 'highpass', filterFreq: 420, output: 'hall', priority: 'high',
        });
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  [Ver 16.2 · Tier 3] 首领专属预警钟鸣 / 濒危心跳 / 炼金工坊低电平环境音
    //  全部严格走 safeSetTarget + _playSafeToneLayer（QA 铁律 11）
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Boss 回合行动预警专属钟鸣（替换平淡 200Hz sine，触发微观 BGM 闪避）
     */
    playBossTelegraphCue(bossType = '', actionKind = '', opts = {}) {
        this._musicController?.guard?.observe({type:'bossWarning',priority:100});
        this._ensureContextActive();
        if (this.muted || !this._checkCooldown(`bossTelegraph:${bossType}`, 260)) return;
        const pan = this._resolveSpatialPan(opts, 0);
        const kind = String(actionKind || '').toLowerCase();
        this.triggerMicroDuck('fx:bossTelegraph', { targetGain: 0.64, durationMs: 320 });
        if (this._playFoleySlot('boss_warning', { pan, priority: 'high' }) === 'replaced') return;
        // The bell's upper strike is masked by dense combat. Keep it short and
        // harmonic, without changing the gain of the shared effects channel.
        if (this._musicController?.guard?.level >= 2) {
            this._playSafeToneLayer({
                type:'sine', freq:2349.28, endFreq:2270, attack:.004, glide:.055,
                volume:.045, duration:.082, pan, priority:'high'
            });
        }

        // 1) 大教堂青铜丧钟基底（D2 + D3 + 2.76x 金属泛音）
        this._playSafeToneLayer({
            type: 'sine',
            freq: 146.83,
            endFreq: 73.42,
            volume: 0.145,
            duration: 0.56,
            attack: 0.008,
            glide: 0.14,
            output: 'hall',
            pan,
            priority: 'high',
        });
        this._playSafeToneLayer({
            type: 'triangle',
            freq: 146.83 * 2.76,
            endFreq: 146.83 * 2.72,
            volume: 0.055,
            duration: 0.44,
            attack: 0.004,
            glide: 0.18,
            filterType: 'lowpass',
            filterFreq: 1850,
            filterEndFreq: 680,
            output: 'hall',
            pan: pan * 0.7,
            priority: 'high',
        });

        // 2) 按动作语义细分音色气质（弹幕齐射 / 增益护盾 / 召唤与深渊牵引）
        if (/volley|barrage|spit|crossfire|decree/.test(kind)) {
            this._playSafeToneLayer({
                type: 'sawtooth',
                freq: 293.66,
                endFreq: 466.16,
                volume: 0.058,
                duration: 0.34,
                delay: 0.04,
                attack: 0.025,
                glide: 0.12,
                filterType: 'bandpass',
                filterFreq: 920,
                filterEndFreq: 2100,
                output: 'hall',
                pan,
                priority: 'high',
            });
        } else if (/buff|surge|rally|mend|heal/.test(kind)) {
            this._playSafeToneLayer({
                type: 'triangle',
                freq: 220.0,
                endFreq: 293.66,
                volume: 0.068,
                duration: 0.42,
                delay: 0.03,
                attack: 0.03,
                glide: 0.16,
                filterType: 'lowpass',
                filterFreq: 1400,
                output: 'hall',
                pan,
                priority: 'high',
            });
        } else {
            this._playSafeToneLayer({
                type: 'sawtooth',
                freq: 110.0,
                endFreq: 55.0,
                volume: 0.082,
                duration: 0.46,
                attack: 0.02,
                glide: 0.18,
                filterType: 'lowpass',
                filterFreq: 520,
                filterEndFreq: 180,
                output: 'hall',
                pan,
                priority: 'high',
            });
        }
    }

    /**
     * 低血线/防线濒危心跳低频脉冲（仅由 HybridMusicController 在 danger >= 0.65 时低调触发）
     */
    playDangerHeartbeat(dangerRatio = 0.7) {
        if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
        const r = clamp(Number(dangerRatio) || 0.7, 0.5, 1.0);
        const cdMs = Math.round(920 - r * 200);
        if (!this._checkCooldown('dangerHeartbeat', cdMs)) return false;
        const foley = this._playFoleySlot('danger_heartbeat', { priority: 'high' });
        if (foley === 'replaced') return true;
        const vol = (0.032 + r * 0.024) * (foley ? 0.75 : 1);
        this._playSafeToneLayer({
            type: 'sine',
            freq: 58,
            endFreq: 38,
            volume: vol,
            duration: 0.12,
            attack: 0.008,
            glide: 0.045,
            output: 'master',
            priority: 'high',
        });
        this._playSafeToneLayer({
            type: 'sine',
            freq: 64,
            endFreq: 40,
            volume: vol * 0.78,
            duration: 0.11,
            delay: 0.16,
            attack: 0.008,
            glide: 0.045,
            output: 'master',
            priority: 'high',
        });
        return true;
    }

    isWorkshopAmbienceEnabled() {
        return !!this.workshopAmbienceEnabled;
    }

    setWorkshopAmbienceEnabled(enabled, { persist = true } = {}) {
        const next = !!enabled;
        this.workshopAmbienceEnabled = next;
        if (persist) writeWorkshopAmbiencePref(next);
        if (!next) {
            this.stopWorkshopAmbience({ keepWanted: true });
        } else if (this._ambienceWanted && !this.muted) {
            this.startWorkshopAmbience(this._ambienceScene || 'workshop');
        }
        return this.workshopAmbienceEnabled;
    }

    toggleWorkshopAmbience() {
        return this.setWorkshopAmbienceEnabled(!this.workshopAmbienceEnabled, { persist: true });
    }

    _syncAmbienceLevel() {
        if (!this.ambienceGain?.gain || !this.ctx) return;
        const target = (this._ambienceActive && this.workshopAmbienceEnabled && !this.muted)
            ? clamp(0.062 * Math.max(0.15, Number(this.bgmVolume) || 0), 0.004, 0.085)
            : 0.0001;
        safeSetTarget(this.ambienceGain.gain, target, this.ctx.currentTime, 0.25);
    }

    _cleanupAmbienceNodes() {
        if (this._ambienceTimer) {
            clearTimeout(this._ambienceTimer);
            this._ambienceTimer = null;
        }
        if (this._ambienceBed) {
            const { source, bp, lp } = this._ambienceBed;
            this._ambienceBed = null;
            try { source?.stop?.(); } catch { /* ignore */ }
            try { source?.disconnect?.(); } catch { /* ignore */ }
            try { bp?.disconnect?.(); } catch { /* ignore */ }
            try { lp?.disconnect?.(); } catch { /* ignore */ }
        }
    }

    _triggerAmbienceGrain() {
        if (!this._ambienceActive || !this.workshopAmbienceEnabled || this.muted) return;
        if (!this.ctx || this.ctx.state !== 'running' || !this.ambienceGain) return;
        const now = this.ctx.currentTime;
        try {
            // 随机生成轻柔蒸馏玻璃气泡 或 暖炉炭火微爆裂（直入 ambienceGain 受 -24dB 控制）
            if (Math.random() < 0.6) {
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                const f0 = 320 + Math.random() * 240;
                osc.type = 'sine';
                osc.frequency.setValueAtTime(f0, now);
                safeSetTarget(osc.frequency, f0 * 1.75, now + 0.006, 0.025);
                g.gain.setValueAtTime(0.0005, now);
                safeSetTarget(g.gain, 0.16, now + 0.002, 0.012);
                safeSetTarget(g.gain, 0.0005, now + 0.032, 0.018);
                osc.connect(g);
                g.connect(this.ambienceGain);
                osc.onended = () => {
                    try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
                };
                osc.start(now);
                osc.stop(now + 0.09);
            } else if (this.noiseBuffer) {
                const src = this.ctx.createBufferSource();
                const bp = this.ctx.createBiquadFilter();
                const g = this.ctx.createGain();
                src.buffer = this.noiseBuffer;
                bp.type = 'bandpass';
                bp.frequency.setValueAtTime(2200 + Math.random() * 1400, now);
                bp.Q.setValueAtTime(2.8, now);
                g.gain.setValueAtTime(0.0005, now);
                safeSetTarget(g.gain, 0.12, now + 0.002, 0.008);
                safeSetTarget(g.gain, 0.0005, now + 0.014, 0.012);
                src.connect(bp);
                bp.connect(g);
                g.connect(this.ambienceGain);
                src.onended = () => {
                    try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* ignore */ }
                };
                const offset = Math.random() * Math.max(0.1, (this.noiseBuffer.duration || 2) - 0.1);
                src.start(now, offset, 0.045);
            }
        } catch { /* ignore */ }
    }

    _scheduleAmbienceGrains() {
        if (this._ambienceTimer) {
            clearTimeout(this._ambienceTimer);
            this._ambienceTimer = null;
        }
        if (!this._ambienceActive || !this.workshopAmbienceEnabled || this.muted) return;
        const delayMs = 950 + Math.floor(Math.random() * 1150);
        this._ambienceTimer = setTimeout(() => {
            this._ambienceTimer = null;
            if (!this._ambienceActive) return;
            this._triggerAmbienceGrain();
            this._scheduleAmbienceGrains();
        }, delayMs);
        if (this._ambienceTimer && typeof this._ambienceTimer.unref === 'function') {
            this._ambienceTimer.unref();
        }
    }

    /**
     * 启动工坊/非战斗阶段 -24dB 低电平炉火+蒸馏气泡环境音
     */
    startWorkshopAmbience(scene = 'workshop') {
        this._ambienceScene = String(scene || 'workshop');
        this._ambienceWanted = true;
        if (!this.workshopAmbienceEnabled || this.muted || !this.ctx || this.ctx.state === 'suspended') {
            return false;
        }
        if (this._ambienceStopTimer) {
            clearTimeout(this._ambienceStopTimer);
            this._ambienceStopTimer = null;
        }
        const now = this.ctx.currentTime;
        const targetGain = clamp(0.062 * Math.max(0.15, Number(this.bgmVolume) || 0), 0.004, 0.085);
        if (this._ambienceBed && this._ambienceBed.source) {
            this._ambienceActive = true;
            safeSetTarget(
                this._ambienceBed.bp?.frequency,
                scene === 'anvil' || scene === 'furnace' ? 210 : 250,
                now,
                0.25
            );
            safeSetTarget(this.ambienceGain.gain, targetGain, now, 0.35);
            this._scheduleAmbienceGrains();
            return true;
        }
        if (!this.noiseBuffer) return false;
        try {
            this._cleanupAmbienceNodes();
            const source = this.ctx.createBufferSource();
            source.buffer = this.noiseBuffer;
            source.loop = true;

            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(scene === 'anvil' || scene === 'furnace' ? 210 : 250, now);
            bp.Q.setValueAtTime(0.85, now);

            const lp = this.ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(620, now);

            source.connect(bp);
            bp.connect(lp);
            lp.connect(this.ambienceGain);
            source.start(now);

            this._ambienceBed = { source, bp, lp };
            this._ambienceActive = true;
            safeSetTarget(this.ambienceGain.gain, targetGain, now, 0.45);
            this._scheduleAmbienceGrains();
            return true;
        } catch {
            this._cleanupAmbienceNodes();
            this._ambienceActive = false;
            return false;
        }
    }

    /**
     * 平滑停止工坊环境音并释放全部节点与定时器（零泄漏）
     */
    stopWorkshopAmbience({ immediate = false, keepWanted = false } = {}) {
        if (!keepWanted) this._ambienceWanted = false;
        if (this._ambienceTimer) {
            clearTimeout(this._ambienceTimer);
            this._ambienceTimer = null;
        }
        if (this._ambienceStopTimer) {
            clearTimeout(this._ambienceStopTimer);
            this._ambienceStopTimer = null;
        }
        if (!this._ambienceActive && !this._ambienceBed) return false;
        this._ambienceActive = false;
        const now = this.ctx?.currentTime || 0;
        safeSetTarget(this.ambienceGain?.gain, 0.0001, now, immediate ? 0.02 : 0.14);
        if (immediate) {
            this._cleanupAmbienceNodes();
        } else {
            this._ambienceStopTimer = setTimeout(() => {
                this._ambienceStopTimer = null;
                if (!this._ambienceActive) this._cleanupAmbienceNodes();
            }, 340);
            if (this._ambienceStopTimer && typeof this._ambienceStopTimer.unref === 'function') {
                this._ambienceStopTimer.unref();
            }
        }
        return true;
    }
}

let _audioInstance = null;

function _setAudioInstance(instance) {
    _audioInstance = instance;
}

/**
 * 安全懒加载初始化统一音频实例（浏览器交互中首次调用自动就绪，无头 Node 静默返回 null）
 */
export function ensureAudioReady() {
    if (_audioInstance) {
        _audioInstance.resume?.();
        return _audioInstance;
    }
    if (typeof window === 'undefined' || (!window.AudioContext && !window.webkitAudioContext)) {
        return null;
    }
    try {
        _audioInstance = new SoundManager();
        _audioInstance.resume?.();
        return _audioInstance;
    } catch {
        return null;
    }
}

const audio = new Proxy({}, {
    get(_target, prop) {
        if (_audioInstance) {
            const val = _audioInstance[prop];
            if (typeof val === 'function') {
                if (typeof prop === 'string' && prop.startsWith('play')) {
                    return (...args) => {
                        _audioInstance._ensureContextActive?.();
                        return val.apply(_audioInstance, args);
                    };
                }
                return val.bind(_audioInstance);
            }
            return val;
        }
        if (prop === 'ctx') return null;
        if (prop === 'muted') return false;
        if (prop === 'sfxVolume') return 1.0;
        if (prop === 'bgmVolume') return 1.0;
        // 若尚未初始化且在浏览器环境中调用 play* 方法，自动懒创建统一 SoundManager（避免零散 AudioContext）
        if (typeof prop === 'string' && prop.startsWith('play')) {
            return (...args) => {
                const inst = ensureAudioReady();
                if (inst && typeof inst[prop] === 'function') {
                    return inst[prop](...args);
                }
                return undefined;
            };
        }
        return () => {};
    },
    set(_target, prop, value) {
        if (_audioInstance) {
            _audioInstance[prop] = value;
        }
        return true;
    },
});

export { SoundManager, audio, _setAudioInstance };
