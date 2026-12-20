/**
 * src/audio/stem_bgm_player.js — Ver 13.7 / Ver 15.1 方案 C 暗黑炼金分轨 BGM 播放器 & 混合音乐总控
 *
 * 架构设计：
 * 1. StemBgmPlayer（Web Audio 预渲染循环分轨引擎）：
 *    - 接入 SoundManager.bgmGain，内置石室胶水链：28Hz Sub-HPF → 160Hz 暖胸腔 EQ → 动态威胁 LPF + 石室 IR 混响发送；
 *    - 支持 4 大场景循环分轨（sanctuary / combat / boss_calm / boss_rage）与单 Boss 专属主题覆盖；
 *    - [Ver 15.1] 切换场景与 stems↔synth 切换全部升级为真等功率正弦/余弦交叉淡化（Equal-Power Crossfade，≥1.2s），
 *      中点恒功率 sin²(π/4)+cos²(π/4)=1.000，零音量凹陷、零咔哒爆音；
 *    - [Ver 15.1] AudioContext suspended 安全空转与异步恢复自拉起，切换/淡出后通过 onended + 兜底回收彻底 disconnect 防泄漏；
 *    - 严格遵守「零 404」原则：仅预加载 manifest.json 中 url 非空的真实分轨。
 * 2. HybridMusicController（统一门面，100% 兼容 MusicEngine 接口）：
 *    - 包装底层暗黑炼金合成引擎 MusicEngine + StemBgmPlayer；
 *    - 支持单轨级无缝降级与实时 A/B 试听对比（hybrid ↔ synth 等功率交叉淡化 1.4s）；
 *    - 过渡特效（riser / downlifter / impact）始终走 MusicEngine 独立 fxBus，AI 分轨激活时仍可叠加转场。
 */

import {
    DARK_ALCHEMY_STEM_SLOTS,
    getAudioPackMode,
    setAudioPackModeStorage,
    normalizeAudioPackManifest,
} from './audio_pack_manifest.js';
import { sampleHeadroom } from './bgm_voice_budget.js';
import { MultiStemLayerEngine, MULTI_STEM_MANIFEST_URL } from './bgm_multi_stem.js';

export const MIN_CROSSFADE_SEC = 1.2;

const DEFAULT_CROSSFADE_BY_SCENE = {
    sanctuary: 1.5,
    combat: 1.35,
    boss_calm: 1.25,
    boss_rage: 1.2,
};

const EQUAL_POWER_CURVE_STEPS = 32;

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

/**
 * 构建等功率淡入/淡出曲线：
 * - 淡入（toVal >= fromVal）：sin(u * π/2)
 * - 淡出（toVal <  fromVal）：cos(u * π/2)
 * 任意时刻 u ∈ [0, 1]，成对淡入/淡出满足 sin²(θ) + cos²(θ) = 1.000（0 dB 恒功率过渡）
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

function scheduleEqualPowerGain(param, fromVal, toVal, startTime, durationSec) {
    const dur = Math.max(0.05, Number(durationSec) || MIN_CROSSFADE_SEC);
    const curve = buildEqualPowerCurve(fromVal, toVal, EQUAL_POWER_CURVE_STEPS);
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

function safeSetTarget(param, targetVal, startTime, timeConstant) {
    if (!param) return;
    try {
        if (typeof param.cancelAndHoldAtTime === 'function') {
            param.cancelAndHoldAtTime(startTime);
        } else if (typeof param.cancelScheduledValues === 'function') {
            const curVal = Number.isFinite(param.value) ? param.value : targetVal;
            param.cancelScheduledValues(startTime);
            if (typeof param.setValueAtTime === 'function') {
                param.setValueAtTime(curVal, startTime);
            }
        }
        param.setTargetAtTime(targetVal, startTime, timeConstant);
    } catch {
        try {
            param.value = targetVal;
        } catch { /* ignore */ }
    }
}

export class StemBgmPlayer {
    /**
     * @param {import('../audio.js').SoundManager} soundManager
     * @param {{ fetchImpl?: typeof fetch }} [options]
     */
    constructor(soundManager, options = {}) {
        this.sm = soundManager || null;
        this.ctx = soundManager?.ctx || null;
        this.out = options.destination ?? soundManager?.bgmGain;
        this.generation=0;
        this._fetch = options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

        // ── 石室声学胶水总线（让 AI 分轨与合成转场/拟音共处同一哥特穹顶声场）──
        if (this.ctx && typeof this.ctx.createGain === 'function' && this.out) {
            this.stemMasterGain = this.ctx.createGain();
            this.stemMasterGain.gain.value = 0.88;

            this.subHpf = this.ctx.createBiquadFilter();
            this.subHpf.type = 'highpass';
            this.subHpf.frequency.value = 28;
            this.subHpf.Q.value = 0.7;

            this.warmthEq = this.ctx.createBiquadFilter();
            this.warmthEq.type = 'peaking';
            this.warmthEq.frequency.value = 160;
            this.warmthEq.Q.value = 0.8;
            this.warmthEq.gain.value = 1.6;

            this.sceneFilter = this.ctx.createBiquadFilter();
            this.sceneFilter.type = 'lowpass';
            this.sceneFilter.frequency.value = 14800;
            this.sceneFilter.Q.value = 0.65;

            this.duckGain = this.ctx.createGain();
            this.duckGain.gain.value = 1.0;

            this.subHpf.connect(this.warmthEq);
            this.warmthEq.connect(this.sceneFilter);
            this.sceneFilter.connect(this.duckGain);
            this.duckGain.connect(this.stemMasterGain);
            this.stemMasterGain.connect(this.out);

            // 轻度石室穹顶湿声胶水（11% 发送量，仅作用于 BGM 分轨，不与 SFX 共享）
            this.reverbSend = this.ctx.createGain();
            this.reverbSend.gain.value = 0.11;
            this.reverbNode = typeof soundManager?._createCathedralReverbNode === 'function'
                ? soundManager._createCathedralReverbNode(1.85, 1.75)
                : (typeof soundManager?._createReverbNode === 'function'
                    ? soundManager._createReverbNode(0.85, 1.85)
                    : null);
            if (this.reverbNode) {
                this.sceneFilter.connect(this.reverbSend);
                this.reverbSend.connect(this.reverbNode);
                this.reverbNode.connect(this.stemMasterGain);
            }
        } else {
            this.stemMasterGain = null;
            this.subHpf = null;
            this.warmthEq = null;
            this.sceneFilter = null;
            this.duckGain = null;
            this.reverbSend = null;
            this.reverbNode = null;
        }

        // ── 分轨缓存与播放状态 ──
        this.manifest = normalizeAudioPackManifest(null, false);
        this.buffers = new Map();        // url -> AudioBuffer
        this.loadPromises = new Map();   // url -> Promise<AudioBuffer|null>
        this.failedUrls = new Set();     // url

        this.activeVoice = null;         // { sceneKey, url, source, gainNode, targetGain }
        this.fadingVoices = new Set();
        this._desiredScene = 'sanctuary';
        this._desiredBossId = null;
        this._threat = 0;
        this._danger = 0;
        this._ducked = false;
        this._onStemReadyCallback = null;
        this._lastCrossfadeSec = MIN_CROSSFADE_SEC;
        this._lastFadeInCurve = null;
        this._lastFadeOutCurve = null;
        this._disconnectedVoiceCount = 0;
        this._pendingResumeActivate = null;
        this.multiStem = new MultiStemLayerEngine(this, { fetchImpl: this._fetch, opening: options.opening });
    }

    // Native manifest loading is separate from single-track pack preloading.
    loadMultiStemManifest(manifestOrUrl = MULTI_STEM_MANIFEST_URL) {
        if (this.disposed || !this.multiStem) return Promise.resolve(null);
        return this.multiStem.loadManifest(manifestOrUrl);
    }

    /**
     * 装载规范化后的方案 C 音频清单并后台静默预解码已存在的分轨（0 404）
     */
    loadManifest(manifest) {
        if (this.disposed) return Promise.resolve([]);
        this.generation++;
        this.loadPromises.clear();
        this.failedUrls.clear();
        this.manifest = normalizeAudioPackManifest(manifest, !!manifest?.loaded);
        const urlsToPreload = new Set();
        for (const entry of Object.values(this.manifest.stems)) {
            if (entry?.url) urlsToPreload.add(entry.url);
        }
        for (const entry of Object.values(this.manifest.bossThemes || {})) {
            if (entry?.url) urlsToPreload.add(entry.url);
        }
        const tasks = [];
        for (const url of urlsToPreload) {
            tasks.push(this._loadStemUrl(url));
        }
        return Promise.all(tasks);
    }

    /**
     * 解析指定场景（含可选 Boss 专属覆写）对应的分轨配置
     */
    resolveStemEntry(sceneKey, bossId = null) {
        const key = DARK_ALCHEMY_STEM_SLOTS[sceneKey] ? sceneKey : 'sanctuary';
        const bossThemes = this.manifest.bossThemes || {};
        if (bossId && (key === 'boss_calm' || key === 'boss_rage')) {
            const safeBoss = String(bossId).toLowerCase();
            if (key === 'boss_rage' && bossThemes[`${safeBoss}_rage`]?.url) {
                return { ...bossThemes[`${safeBoss}_rage`], key: `${safeBoss}_rage` };
            }
            if (bossThemes[safeBoss]?.url) {
                return { ...bossThemes[safeBoss], key: safeBoss };
            }
        }
        const base = this.manifest.stems[key];
        return base && base.url ? base : null;
    }

    hasConfiguredStem(sceneKey, bossId = null) {
        const entry = this.resolveStemEntry(sceneKey, bossId);
        return !!(entry && entry.url && !this.failedUrls.has(entry.url));
    }

    hasReadyStem(sceneKey, bossId = null) {
        if (!bossId && this.multiStem?.hasReadyScene(sceneKey)) return true;
        const entry = this.resolveStemEntry(sceneKey, bossId);
        return !!(entry && entry.url && this.buffers.has(entry.url));
    }

    _loadStemUrl(url) {
        if (!url || this.disposed) return Promise.resolve(null);
        const generation=this.generation;
        if (this.buffers.has(url)) return Promise.resolve(this.buffers.get(url));
        if (this.loadPromises.has(url)) return this.loadPromises.get(url);
        if (this.failedUrls.has(url)) return Promise.resolve(null);
        if (!this._fetch || typeof this.ctx.decodeAudioData !== 'function') {
            return Promise.resolve(null);
        }

        const p = Promise.resolve()
            .then(() => this._fetch(url))
            .then((res) => {
                if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 'ERR'}`);
                return res.arrayBuffer();
            })
            .then((ab) => this.ctx.decodeAudioData(ab))
            .then((audioBuffer) => {
                if (this.disposed || generation!==this.generation) return null;
                this.buffers.set(url, audioBuffer);
                if (typeof this._onStemReadyCallback === 'function') {
                    this._onStemReadyCallback(url, audioBuffer);
                }
                return audioBuffer;
            })
            .catch(() => {
                if (generation===this.generation) this.failedUrls.add(url);
                return null;
            })
            .finally(() => {
                if (generation===this.generation) this.loadPromises.delete(url);
            });

        this.loadPromises.set(url, p);
        return p;
    }

    /**
     * 尝试激活指定场景分轨：
     * - 采用真等功率正弦/余弦交叉淡化（≥1.2s），彻底消除中点 -3dB 断崖；
     * - 若 AudioContext 处于 suspended，尝试 resume 并安全空转（不创建泄漏节点），解锁后自动续播。
     */
    activateScene(sceneKey, { bossId = null, crossfadeSec = null, atTime } = {}) {
        if (this.disposed) return false;
        const key = DARK_ALCHEMY_STEM_SLOTS[sceneKey] ? sceneKey : 'sanctuary';
        const requested = Number(crossfadeSec);
        const fade = Math.max(
            MIN_CROSSFADE_SEC,
            Number.isFinite(requested) && requested > 0 ? requested : (DEFAULT_CROSSFADE_BY_SCENE[key] || 1.35)
        );
        this._desiredScene = key;
        this._desiredBossId = bossId || null;

        // 优先走 4 轨原生母带引擎（样本级同步垂直分层 + 交错混响过渡）
        if (!bossId && this.multiStem?.loaded && this.multiStem.hasReadyScene(key)) {
            if (this.activeVoice) this._fadeOutSingleActive(fade, { atTime });
            const ok = this.multiStem.activateScene(key, { crossfadeSec: fade, atTime });
            if (ok) {
                this.onStemStarted?.(atTime ?? this.ctx.currentTime);
                return true;
            }
        }

        const entry = this.resolveStemEntry(key, bossId);
        if (!entry || !entry.url || this.failedUrls.has(entry.url)) {
            this.fadeOutActive(fade,{atTime});
            return false;
        }
        if (this.multiStem?.isActive()) {
            this.multiStem.fadeOutActive(fade, { atTime });
        }

        // 如果已在播放同一条分轨，只需保持并平滑更新增益
        if (this.activeVoice && this.activeVoice.url === entry.url) {
            const now = this.ctx.currentTime;
            this.activeVoice.sceneKey = key;
            if (Math.abs((this.activeVoice.targetGain ?? -1) - entry.gain) < 0.001) {
                return true;
            }
            this.activeVoice.targetGain = entry.gain;
            safeSetTarget(this.activeVoice.gainNode.gain, entry.gain, now, Math.max(0.25, fade * 0.35));
            return true;
        }

        const buffer = this.buffers.get(entry.url);
        if (!buffer) {
            this._loadStemUrl(entry.url);
            this.fadeOutActive(fade,{atTime});
            return false;
        }

        if (this.ctx.state === 'suspended') {
            this._pendingResumeActivate = { sceneKey: key, bossId, crossfadeSec: fade };
            if (typeof this.ctx.resume === 'function') {
                try {
                    const p = this.ctx.resume();
                    if (p && typeof p.then === 'function') {
                        p.then(() => {
                            const pending = this._pendingResumeActivate;
                            this._pendingResumeActivate = null;
                            if (pending && this.ctx.state === 'running' && typeof this._onStemReadyCallback === 'function') {
                                this._onStemReadyCallback(entry.url, buffer);
                            }
                        }).catch(() => {});
                    }
                } catch { /* ignore */ }
            }
            if (this.ctx.state === 'suspended') {
                return false;
            }
        }

        const now = atTime ?? this.ctx.currentTime;
        this.fadeOutActive(fade,{atTime:now});
        if (this.canStartStem && !this.canStartStem(now)) return false;

        // 启动新循环分轨（真等功率正弦曲线淡入）
        try {
            const source = this.ctx.createBufferSource();
            const gainNode = this.ctx.createGain();
            source.buffer = buffer;
            source.loop = true;
            if (entry.loopStart > 0) source.loopStart = entry.loopStart;
            if (entry.loopEnd && entry.loopEnd > (entry.loopStart || 0)) {
                source.loopEnd = Math.min(entry.loopEnd, buffer.duration || entry.loopEnd);
            }

            this._lastCrossfadeSec = fade;
            this._lastFadeInCurve = scheduleEqualPowerGain(gainNode.gain, 0.0001, entry.gain, now, fade);

            source.connect(gainNode);
            gainNode.connect(this.subHpf);
            source.start(now, entry.firstBeat ?? entry.loopStart ?? 0);

            this.activeVoice = {
                startedAt: now,
                sceneKey: key,
                url: entry.url,
                source,
                gainNode,
                targetGain: entry.gain,
            };
            this.onStemStarted?.(now);
            return true;
        } catch {
            this.failedUrls.add(entry.url);
            return false;
        }
    }

    fadeOutActive(fadeSec = MIN_CROSSFADE_SEC, { allowShortStop = false, atTime } = {}) {
        const multiAt = this.multiStem?.isActive()
            ? this.multiStem.fadeOutActive(fadeSec, { allowShortStop, atTime })
            : null;
        const singleAt = this._fadeOutSingleActive(fadeSec, { allowShortStop, atTime });
        return singleAt ?? multiAt;
    }

    _fadeOutSingleActive(fadeSec = MIN_CROSSFADE_SEC, { allowShortStop = false, atTime } = {}) {
        if (!this.activeVoice) return;
        const voice = this.activeVoice;
        this.activeVoice = null;
        this.fadingVoices.add(voice);

        const now = atTime ?? this.ctx.currentTime;
        const rawFade = Number(fadeSec);
        const minFade = allowShortStop ? 0.05 : MIN_CROSSFADE_SEC;
        const safeFade = Math.max(minFade, Number.isFinite(rawFade) && rawFade > 0 ? rawFade : MIN_CROSSFADE_SEC);

        let cleaned = false;
        let cleanupTimer = null;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            if (cleanupTimer) {
                clearTimeout(cleanupTimer);
                cleanupTimer = null;
            }
            try { voice.source.disconnect(); } catch { /* ignore */ }
            try { voice.gainNode.disconnect(); } catch { /* ignore */ }
            voice.source.onended=null;
            this._disconnectedVoiceCount++;
            this.fadingVoices.delete(voice);
            this.onStemEnded?.();
        };

        voice.cleanup=cleanup;
        voice.source.onended = cleanup;
        if (atTime != null && voice.startedAt >= now && voice.startedAt > this.ctx.currentTime) {
            // A cancelled downbeat is still a physical source until ended.
            voice.source.stop();
            return;
        }
        try {
            const cur = Math.max(0.0001, Number(voice.gainNode.gain.value) || voice.targetGain || 0.5);
            this._lastCrossfadeSec = safeFade;
            this._lastFadeOutCurve = scheduleEqualPowerGain(voice.gainNode.gain, cur, 0.0001, now, safeFade);
            voice.source.stop(now + safeFade + 0.04);
        } catch {
            cleanup();
            return;
        }

        const cleanupMs = Math.ceil((safeFade + .12 + now - this.ctx.currentTime) * 1000);
        const watchdog = () => {
            if (this.ctx.state === 'closed' || this.ctx.currentTime >= now + safeFade + .04) cleanup();
            else cleanupTimer=setTimeout(watchdog,250);
        };
        cleanupTimer = setTimeout(watchdog, cleanupMs);
        if (cleanupTimer && typeof cleanupTimer.unref === 'function') cleanupTimer.unref();
        return now;
    }

    stop(fadeSec = 0.35) {
        this._pendingResumeActivate = null;
        this.multiStem?.stop(fadeSec);
        this._fadeOutSingleActive(fadeSec, { allowShortStop: true });
    }

    setVolume(v) {
        const vol = clamp(Number(v) || 0, 0, 1.5);
        safeSetTarget(this.stemMasterGain.gain, vol, this.ctx.currentTime, 0.08);
    }

    setThreat(p) {
        this._threat = clamp(Number(p) || 0, 0, 1);
        this._applyFilterState();
    }

    setPlayerDanger(ratio) {
        this._danger = clamp(Number(ratio) || 0, 0, 1);
        this._applyFilterState();
    }

    setDucked(ducked) {
        this._ducked = !!ducked;
        if (!this.ctx || !this.duckGain) return;
        const now = this.ctx.currentTime;
        safeSetTarget(this.duckGain.gain, this._ducked ? 0.58 : 1.0, now, 0.12);
        this._applyFilterState();
    }

    _applyFilterState() {
        if (!this.ctx || !this.sceneFilter || !this.warmthEq) return;
        if (this.multiStem?.isActive()) {
            this.multiStem.refreshTone();
            return;
        }
        const now = this.ctx.currentTime;
        const dangerCutoff = this._danger > 0.30
            ? Math.max(2600, 13600 - Math.pow((this._danger - 0.30) / 0.70, 1.15) * 10800)
            : (13600 + this._threat * 2400);
        const baseCutoff = this._ducked ? 2200 : dangerCutoff;
        safeSetTarget(this.sceneFilter.frequency, baseCutoff, now, 0.22);
        safeSetTarget(this.warmthEq.gain, 1.6 + this._threat * 1.4 + this._danger * 1.8, now, 0.25);
    }

    setIntensityLevel(level) {
        return this.multiStem?.setIntensityLevel(level);
    }

    setIntensity(v) {
        return this.multiStem?.setIntensity(v);
    }

    setPauseVeil(on) {
        return this.multiStem?.setPauseVeil(on);
    }

    setMultiStemLayout(layout) {
        return this.multiStem?.setLayout(layout);
    }

    dispose() {
        if (this.disposed) return;
        this.disposed=true;
        this.generation++;
        this._onStemReadyCallback=this._pendingResumeActivate=null;
        this.multiStem?.dispose();
        this.stop(.05);
        for (const voice of this.fadingVoices) {
            voice.source.stop();
            voice.cleanup();
        }
        for (const node of [this.stemMasterGain,this.subHpf,this.warmthEq,this.sceneFilter,
            this.duckGain,this.reverbSend,this.reverbNode]) node?.disconnect();
        this.loadPromises.clear();
        this.buffers.clear();
        this.failedUrls.clear();
    }

    isStemActive() {
        return !!(this.activeVoice || this.multiStem?.isActive());
    }

    getStatus() {
        const stemKeys = Object.keys(DARK_ALCHEMY_STEM_SLOTS);
        const configuredStems = stemKeys.filter((k) => !!this.manifest.stems[k]?.url);
        const loadedStems = stemKeys.filter((k) => this.hasReadyStem(k));
        const bossThemesConfigured = Object.keys(this.manifest.bossThemes || {});
        const bossThemesLoaded = bossThemesConfigured.filter((k) => this.buffers.has(this.manifest.bossThemes[k]?.url));
        const ms = this.multiStem?.getStatus?.() || null;
        return {
            manifestLoaded: !!this.manifest.loaded,
            packName: this.manifest.packName,
            activeScene: ms?.active ? ms.sceneKey : (this.activeVoice ? this.activeVoice.sceneKey : null),
            activeStemUrl: ms?.active ? `multi_stem:${ms.trackKey}` : (this.activeVoice ? this.activeVoice.url : null),
            isStemActive: !!(this.activeVoice || ms?.active),
            multiStem: ms,
            configuredCount: configuredStems.length,
            loadedCount: loadedStems.length,
            totalSlots: stemKeys.length,
            configuredStems,
            loadedStems,
            bossThemesConfigured,
            bossThemesLoaded,
            lastCrossfadeSec: this._lastCrossfadeSec,
            disconnectedVoiceCount: this._disconnectedVoiceCount,
        };
    }
}

/**
 * HybridMusicController — 方案 C 统一音乐总控（完全兼容 MusicEngine 全部 API）
 */
export class HybridMusicController {
    /**
     * @param {import('../audio.js').SoundManager} soundManager
     * @param {import('../music_engine.js').MusicEngine} synthEngine
     * @param {{ fetchImpl?: typeof fetch, initialMode?: 'hybrid'|'synth' }} [options]
     */
    constructor(soundManager, synthEngine, options = {}) {
        this.sm = soundManager;
        this.synth = synthEngine;
        this.transport=synthEngine.transport;
        this.director=synthEngine.director;
        this.guard=this.director.guard;
        this.ready=Promise.all([synthEngine.ready,soundManager.masterReady]);
        const params=new URLSearchParams(globalThis.location?.search);
        this.arrangement=(options.arrangement ?? params.get('bgmArrangement'))==='layered'?'layered':'auto';
        this.director.arrangement=this.arrangement;
        const scoreMode=options.scoreMode ?? params.get('bgmScore');
        if (options.mixProfile) this.setMixProfile(options.mixProfile);
        if (scoreMode) this.setScoreMode(scoreMode,{transitionMode:options.transitionMode});
        synthEngine.onScoreCommit=profile=>{
            this.sceneMode=synthEngine.sceneMode;
            this._bossId=synthEngine.bossId;
            this._bossRage=synthEngine.section==='rage';
            this.effectiveProfile=profile.id;
            this._reconcileHeartbeat();
        };
        this.stems = new StemBgmPlayer(soundManager, { fetchImpl: options.fetchImpl, destination: synthEngine.mix.input, opening: options.opening });
        synthEngine.controlled=true;
        synthEngine.stemSources=()=>{
            const single = this.stems.fadingVoices.size + Number(!!this.stems.activeVoice);
            const multiGroups = (this.stems.multiStem?.fadingGroups?.size || 0) + Number(!!this.stems.multiStem?.isActive());
            return single + multiGroups * 4;
        };
        synthEngine.stemNodes=()=>{
            if (this.stems.disposed) return 0;
            const single = this.stems.fadingVoices.size + Number(!!this.stems.activeVoice);
            const multiGroups = (this.stems.multiStem?.fadingGroups?.size || 0) + Number(!!this.stems.multiStem?.isActive());
            return 7 + 2 * single + 9 * multiGroups;
        };
        this.stems.onStemStarted = when => {
            synthEngine.voices?.observeGraph(when);
            synthEngine.mix.syncLimiterPhase(when);
        };
        this.stems.onStemEnded = () => {
            if (this.disposed || synthEngine.stemSources()) return;
            synthEngine.mix.refreshMixProfile();
            synthEngine.mix.syncLimiterPhase();
        };
        this.stems.canStartStem = when => {
            const factory = synthEngine.voices;
            if (!factory?.allocator) return true;
            const limits = factory.allocator.limits;
            const usage = factory._usage(when);
            // Reserve the two nodes needed by a simultaneous room change.
            const tickets = [...factory.allocator.tickets];
            if (factory.mix.sampleBalance || tickets.some(ticket => ticket.sample)) {
                const fx = tickets.filter(ticket => ticket.bucket === 'transition').length;
                const free = sampleHeadroom(factory.quality,usage,fx);
                return free.nodes>=2 && free.buffers>=1;
            }
            return usage.nodes + 4 <= (limits.nodes ?? limits.levels.at(-1)) && usage.buffers + 1 <= limits.buffers;
        };
        this.director.onBoss=(id,landing)=>this.setBossProfile(id,{landing});

        this.mode = options.initialMode === 'synth' || options.initialMode === 'hybrid'
            ? options.initialMode
            : getAudioPackMode();

        this._nativeState = 'off'; // off | loading | ready | failed
        this._nativeRequest = 0;
        this.playing = false;
        this.sceneMode = 'sanctuary'; // 'sanctuary' | 'combat' | 'boss'
        this._bossRage = false;
        this._bossId = null;
        this.effectiveProfile='sanctuary';
        this._lastCrossfadeSec = MIN_CROSSFADE_SEC;
        this._lastCrossfadeCurveType = 'equal-power';
        this._ceremonyDucks = new Map();
        this._microDuckTimers = new Map();
        this._playerDanger = 0;
        this._heartbeatTimer = null;
        this._synthUserVolume = typeof this.synth?.getVolume === 'function' ? this.synth.getVolume() : 0.45;
        if (this.sm) {
            this.sm._musicController = this;
            this.sm.music=this;
        }

        this.stems._onStemReadyCallback = url => {
            if (!this.playing || this.mode !== 'hybrid' || this.arrangement !== 'auto' || this._nativeState !== 'off') return;
            const canonical = this.getCanonicalStemKey();
            const desired=this.stems.resolveStemEntry(canonical,this._bossId);
            if (desired?.url===url) {
                this._reconcilePlayback(1.45);
            }
        };
    }

    /** 当前逻辑场景映射到方案 C 4 档分轨槽位 */
    getCanonicalStemKey() {
        if (this.sceneMode === 'boss') {
            return this._bossRage ? 'boss_rage' : 'boss_calm';
        }
        return this.sceneMode === 'combat' ? 'combat' : 'sanctuary';
    }

    // Loading stems alone is a supported operation. The shared production pack
    // is bound by SoundManager; isolated arrangers may opt in separately.
    async loadManifest(manifest, {samples = manifest === this.sm.audioPackManifest ||
        ('_appliedPackSource' in this.sm && manifest === this.sm._appliedPackSource), multiStems = false} = {}) {
        if (this.disposed) return this.getStatus();
        if (multiStems) {
            await this.loadMultiStemManifest(multiStems === true ? MULTI_STEM_MANIFEST_URL : multiStems);
        } else if (this._nativeState === 'off') {
            if (samples) this.samplesReady = this.loadSamples(manifest);
            await this.stems.loadManifest(manifest);
            if (this.playing && !this.disposed) this._reconcilePlayback(1.35);
        }
        return this.getStatus();
    }

    async loadMultiStemManifest(manifestOrUrl = MULTI_STEM_MANIFEST_URL) {
        if (this.disposed) return null;
        this._nativeState = 'loading';
        const request = ++this._nativeRequest;
        const data = await this.stems.loadMultiStemManifest(manifestOrUrl);
        if (request !== this._nativeRequest || this.disposed) return null;
        this._nativeState = data ? 'ready' : 'failed';
        if (data && this.mode === 'hybrid') {
            await this._prepareNative(this.getCanonicalStemKey());
        } else if (this.playing) {
            this._reconcilePlayback();
        }
        return data;
    }

    async _prepareNative(key) {
        const request = ++this._nativeRequest;
        const engine = this.stems.multiStem;
        const track = await engine.prepareScene(key);
        if (this.disposed || request !== this._nativeRequest || key !== this.getCanonicalStemKey()) return;
        if (!track && !engine.isActive()) this._nativeState = 'failed';
        if (!this.playing || this.mode !== 'hybrid') return;
        if (track) this._playNative(track === engine.resolveTrackKeyForScene(key) ? key : track);
        else if (!engine.isActive()) this._reconcilePlayback();
    }

    _playNative(key) {
        const engine = this.stems.multiStem;
        if (!engine.activateScene(key)) {
            // A partial Web Audio group must never take ownership. Treat it as
            // an unavailable scene and exhaust the remaining native choices.
            const track = engine.resolveTrackKeyForScene(key);
            if (track) engine.failedTracks.add(track);
            if (!engine.isActive()) this._prepareNative(this.getCanonicalStemKey());
            return;
        }
        if (this.stems.activeVoice) this.stems._fadeOutSingleActive(.35);
        if (this.synth.isPlaying()) this.synth.stop();
        this.effectiveProfile = key;
        this.stems.onStemStarted?.(this.sm.ctx.currentTime);
    }

    applyBedMix(stemKey, stem, fade, fadeAt) {
        this.synth.setBedGain(stem ? .0001 : 1,fade,fadeAt);
        const multiActive = !!(stem && this.stems.multiStem?.isActive());
        const overlay = {sanctuary:0.055,combat:0.035,boss_calm:0.045,boss_rage:0.025};
        safeSetTarget(this.synth.mix.overlay.gain, (stem && !multiActive) ? overlay[stemKey] : 0, fadeAt, fade/4);
    }

    _reconcilePlayback(crossfadeSec = null, landing = null) {
        if (!this.playing) return;
        if (this.rageBuild && !landing) {
            this.transport.cancel('rageBuild');
            const pending=this.director.transitions.pending;
            if (pending.get(this.rageBuild.beat)===this.rageBuild) pending.delete(this.rageBuild.beat);
            this.rageBuild=null;
        }
        const stemKey = this.getCanonicalStemKey();
        // The native transport is the four AudioBufferSources themselves.
        // Never start a silent synth sequencer or schedule a fallback while decoding.
        if (this.mode === 'hybrid' && this._nativeState === 'loading') return;
        if (this.mode === 'hybrid' && this._nativeState === 'ready') {
            if (this.stems.multiStem.hasReadyScene(stemKey)) {
                this._nativeRequest++;
                this._playNative(stemKey);
            } else {
                this._prepareNative(stemKey);
            }
            return;
        }
        const requested = Number(crossfadeSec);
        const fade = Math.max(
            MIN_CROSSFADE_SEC,
            Number.isFinite(requested) && requested > 0 ? requested : (DEFAULT_CROSSFADE_BY_SCENE[stemKey] || 1.35)
        );
        this._lastCrossfadeSec = fade;
        this._lastCrossfadeCurveType = 'equal-power';

        const start=!this.synth.isPlaying();
        // A scheduled pickup does not own the clock yet. Cancel its automation
        // at the same instant as the source, not at the replacement downbeat.
        const now=this.sm.ctx.currentTime;
        const seamless=this.director.transitionMode==='seamless' && this._nativeState === 'off';
        const pendingPickup=seamless && !landing && this.stems.activeVoice?.startedAt>now &&
            this.stems.activeVoice.scorePickup;
        if (pendingPickup) {
            this.stems.fadeOutActive(fade,{atTime:now});
            this.synth.bedGain.gain.cancelScheduledValues(now);
            this.synth.mix.overlay.gain.cancelScheduledValues(now);
        }
        let boundary=landing ?? (start ? {beat:0,when:this.sm.ctx.currentTime+.08} : this.transport.quantize('1bar'));
        const wantsPickup=!start && !landing && (pendingPickup || this._engineScore()) &&
            this.mode==='hybrid' && this.arrangement==='auto';
        const pickup=wantsPickup && this.stems.hasReadyStem(stemKey,this._bossId);
        // A cancelled pickup also owns a future profile callback. If the
        // replacement isn't decoded, fall through and replace that callback.
        if (wantsPickup && !pickup && !pendingPickup) return;
        if (pickup) {
            const target=this.stems.resolveStemEntry(stemKey,this._bossId);
            this.cancelMusicalTransition('stemLocked');
            const startBeat=this.transport.quantize('1/16',this.sm.ctx.currentTime+.128).beat;
            const map=this.transport.retargetTempo(target.bpm,{startBeat});
            this.synth.mix.prepareTempoMorph(map,this.transport);
            const beat=4*Math.ceil(map.endBeat/4);
            boundary={beat,when:this.transport.timeAtBeat(beat)};
        }
        // activateScene also schedules the outgoing voice when its replacement is unavailable.
        const hadActiveStem = this.stems.isStemActive();
        let stem=false;
        let fadeAt;
        if (this.mode==='hybrid' && this.arrangement==='auto' && this._nativeState === 'off') {
            stem=this.stems.activateScene(stemKey,{bossId:this._bossId,crossfadeSec:fade,atTime:boundary.when});
            if (stem && pickup && this.stems.activeVoice) this.stems.activeVoice.scorePickup=true;
            fadeAt = stem || hadActiveStem || start ? boundary.when : this.sm.ctx.currentTime;
        } else {
            // A manual source toggle is immediate. Reuse the exact timestamp
            // accepted by the outgoing voice, even across a render quantum.
            fadeAt = this.stems.fadeOutActive(fade) ?? (start ? boundary.when : this.sm.ctx.currentTime);
        }
        this.applyBedMix(stemKey,stem,fade,fadeAt);
        // The director and mixer share the current profile. Lift only the
        // stem mask at an immediate exit; tempo and score still land on the bar.
        if (!stem && fadeAt <= this.sm.ctx.currentTime && this.director.profile.hybridSafe) {
            this.director.profile.hybridSafe = false;
            this.director.sceneOptions.stem = false;
        }
        this.transport.cancel('profile');
        const commit=when=>{
            const profile=this.synth.syncProfile({stem,manifest:this.stems.manifest},when);
            this.effectiveProfile=profile.id;
            this.synth.bpm=this.synth._bpmTarget=profile.bpm;
            if (seamless && !start && !landing && !stem) {
                const map=this.transport.retargetTempo(profile.bpm,{startBeat:boundary.beat});
                this.synth.mix.prepareTempoMorph(map,this.transport);
            } else {
                this.transport.setTempoAtBeat(profile.bpm,boundary.beat);
                this.synth._syncDelay();
            }
        };
        if (start) {
            commit(this.sm.ctx.currentTime);
            this.synth.start();
        } else if (landing) {
            commit(boundary.when);
        } else {
            this.transport.schedule({id:'profile',kind:'commit',callback:commit},boundary);
        }
    }

    // ── 方案 C 模式切换（等功率交叉淡化 1.4s，丝滑无断崖）──

    setAudioMode(mode, { persist = true } = {}) {
        const next = mode === 'synth' ? 'synth' : 'hybrid';
        this.mode = next;
        if (persist) setAudioPackModeStorage(next);
        if (this.sm && typeof this.sm.setAudioPackMode === 'function') {
            this.sm.setAudioPackMode(next, { persist: false });
        }
        if (this.playing) {
            this._reconcilePlayback(1.4);
        }
        return this.mode;
    }

    getAudioMode() {
        return this.mode;
    }

    toggleAudioMode() {
        return this.setAudioMode(this.mode === 'hybrid' ? 'synth' : 'hybrid');
    }

    // ── 完全兼容 MusicEngine 全部公共控制 API ──

    start() {
        if (this.playing || this.disposed) return;
        this.playing = true;
        this._reconcilePlayback(1.25);
    }

    stop() {
        if (!this.playing) return;
        this.playing = false;
        this.resetCeremonyDuck();
        if (this._heartbeatTimer) {
            clearInterval(this._heartbeatTimer);
            this._heartbeatTimer = null;
        }
        this.stems.stop(0.35);
        this.synth.stop();
    }

    _engineScore() {
        if (this.mode === 'hybrid' && this._nativeState !== 'off') return false;
        return (this.getScoreMode()==='leitmotif' || this.director.transitionMode==='seamless') &&
            !this.stems.isStemActive() && !this.director.profile.hybridSafe;
    }
    setScoreMode(mode,options={}) { return this.synth.setScoreMode(mode,options); }
    setMixProfile(profile,options={}) { return this.synth.setMixProfile(profile,options); }
    getMixProfile() { return this.synth.getMixProfile(); }
    getMixDiagnostics() { return this.synth.getMixDiagnostics(); }
    setLeadFx(values) { return this.synth.setLeadFx(values); }
    getLeadFx() { return this.synth.getLeadFx(); }
    setFormMode(mode) { return this.synth.setFormMode(mode); }
    getFormMode() { return this.synth.getFormMode(); }
    getMacroFormState() { return this.synth.getMacroFormState(); }
    getMacroDiagnostics() { return this.synth.getMacroDiagnostics(); }
    seekMacroBar(bar,options) { return this.synth.seekMacroBar(bar,options); }
    jumpToMacroSection(section) { return this.seekMacroBar(section); }
    setDrumMonitorMode(mode) { return this.synth.setDrumMonitorMode(mode); }
    getDrumMonitorMode() { return this.synth.getDrumMonitorMode(); }
    setDrumMonitor(mode) { return this.setDrumMonitorMode(mode==='full'?'normal':mode); }
    getDrumMonitor() { return this.getDrumMonitorMode()==='normal'?'full':this.getDrumMonitorMode(); }
    triggerDrumFillPreview(id,options) { return this.synth.triggerDrumFillPreview(id,options); }
    previewDrumFill(id,options) { return this.triggerDrumFillPreview(id,options); }
    cancelDrumPreview() { return this.synth.cancelDrumPreview(); }
    setLeadTimbre(preset) { return this.synth.setLeadTimbre(preset); }
    getLeadTimbre() { return this.synth.getLeadTimbre(); }
    getScoreMode() { return this.synth.getScoreMode(); }
    getTransitionState() { return this.synth.getTransitionState(); }
    getTransitionDiagnostics() {
        return {...this.synth.getTransitionDiagnostics(),arrangement:this.arrangement,audioPackMode:this.mode};
    }
    subscribeTransition(fn) { return this.synth.subscribeTransition(fn); }
    cancelMusicalTransition(reason) { return this.synth.cancelMusicalTransition(reason); }
    requestMusicalScene(target,options={}) {
        if (typeof target==='string') target={scene:target};
        if (this.disposed || !['sanctuary','combat','boss_calm','boss_rage'].includes(target?.scene) ||
            (target.modulationSemis ?? 0)!==0) {
            return {accepted:false,cancel:()=>false,finished:Promise.resolve({status:this.disposed?'disposed':'blocked'})};
        }
        if (this._engineScore()) {
            this.transport.cancel('profile');
            return this.synth.requestMusicalScene(target,options);
        }
        // A running master stays on its encoded grid. No tempo map is
        // applied to a file source, even if a score switch is requested.
        const boss=target.scene.startsWith('boss');
        this.sceneMode=boss?'boss':target.scene;
        this._bossId=boss ? target.bossId ?? null : null;
        this._bossRage=target.scene==='boss_rage';
        if (this._bossId) this.synth.applyBossProfile(this._bossId,{section:this._bossRage?'rage':'calm'});
        else {
            this.synth.clearBossProfile();
            this.synth.setSceneMode(this.sceneMode);
            this.synth.setSection(this._bossRage?'rage':'calm');
        }
        if (Number.isFinite(target.level)) this.setIntensityLevel(target.level);
        this._reconcilePlayback();
        return {accepted:true,mode:'stemLocked',finished:Promise.resolve({status:'scheduled'})};
    }
    setSceneMode(mode) {
        const m = (mode === 'combat' || mode === 'boss') ? mode : 'sanctuary';
        if (this.playing && this._engineScore()) {
            if (m==='boss' && (this.director.bridge.intent?.target.scene ?? this.sceneMode).startsWith('boss')) return;
            return this.requestMusicalScene({scene:m==='boss'?'boss_calm':m});
        }
        // Re-selecting an established boss is not a new arrival. A redundant
        // profile reservation would bypass (or cancel) the Calm → Rage build.
        if (m === 'boss' && this.sceneMode === m) return;
        if (m!=='boss' && this._bossId) {
            this._bossId=null;
            this.synth.clearBossProfile();
        }
        this.sceneMode = m;
        if (m!=='boss') this.synth.setSection('calm');
        if (m !== 'boss') this._bossRage = false;
        this.synth.setSceneMode(m);
        if (this.playing) this._reconcilePlayback();
        this._reconcileHeartbeat();
    }

    setBossProfile(bossId,options={}) {
        if (this.disposed) return false;
        if (this.playing && this._engineScore() && !options.landing) {
            const rage=options.section ? options.section==='rage' : this._bossRage;
            return this.requestMusicalScene({scene:rage?'boss_rage':'boss_calm',bossId}).accepted;
        }
        if (bossId && this._bossId === bossId && this.synth.bossId === bossId) {
            if (options.section) this.setRage(options.section === 'rage');
            return true;
        }
        const section = options.section ?? (this._bossRage ? 'rage' : 'calm');
        const ok = this.synth.applyBossProfile(bossId, { ...options, section });
        this._bossId=ok?bossId:null;
        this._bossRage = ok && section === 'rage';
        if (ok) this.sceneMode='boss';
        if (this.playing) this._reconcilePlayback(1.25,options.landing);
        return ok;
    }

    clearBossProfile() {
        if (this.playing && this._engineScore()) return this.requestMusicalScene({scene:this.sceneMode==='boss'?'boss_calm':this.sceneMode});
        this._bossId = null;
        this._bossRage = false;
        if (typeof this.synth.clearBossProfile === 'function') {
            this.synth.clearBossProfile();
        }
        if (this.playing) this._reconcilePlayback(1.35);
    }

    setRage(on) {
        if (this.playing && this._engineScore()) {
            const pending=this.director.bridge.intent?.target;
            if (!(pending?.scene ?? this.sceneMode).startsWith('boss')) return;
            return this.requestMusicalScene({scene:on?'boss_rage':'boss_calm',bossId:pending?.bossId ?? this._bossId});
        }
        if (this._bossRage===!!on) return;
        this._bossRage = !!on;
        this.synth.setSection(on ? 'rage' : 'calm');
        if (this.playing && this.sceneMode === 'boss') {
            // A direct scene selection already has its own downbeat. During an
            // established calm section, give the rise four full bars instead (synth/single-stem).
            // Multi-stem studio masters use immediate beat-aligned staggered handoff.
            if (on && this._nativeState === 'off' && !this.stems.multiStem?.isActive() && this.director.profile.scene==='boss_calm' && !this.transport.queue.has('profile')) {
                const build=this.director.transitions.request('fx.4barRiser',{landDrop:true});
                if (build) {
                    this.rageBuild=build;
                    this.transport.schedule({id:'rageBuild',kind:'commit',callback:(when,beat)=>{
                        this.rageBuild=null;
                        this._reconcilePlayback(1.2,{when,beat});
                    }},build);
                    return;
                }
            }
            this._reconcilePlayback(1.2);
        }
    }

    setArrangement(strategy) {
        const next=strategy==='layered'?'layered':'auto';
        if (this.arrangement===next) return;
        this.arrangement=next;
        this.director.arrangement=next;
        this._reconcilePlayback();
    }
    setIntensityLevel(level,options) {
        this.synth.setIntensityLevel(level,options);
        this.stems.setIntensityLevel(level);
    }
    loadSamples(manifest,options) { return this.synth.loadSamples(manifest,options); }
    setVoiceEngine(engine) { return this.synth.setVoiceEngine(engine); }
    getVoiceEngine() { return this.synth.getVoiceEngine(); }
    setTextureVersion(version) { return this.synth.setTextureVersion(version); }
    setScoreSeed(seed) { return this.synth.setScoreSeed(seed); }
    getTextureDiagnostics() { return this.synth.getTextureDiagnostics(); }
    setTextureSolo(ids) { this.synth.setTextureSolo(ids); }
    setTextureMuted(ids) { this.synth.setTextureMuted(ids); }
    subscribeTexture(listener) { return this.synth.subscribeTexture(listener); }
    pauseVeil(on) {
        this.synth.pauseVeil(on);
        this.stems.setPauseVeil(on);
    }
    setMultiStemLayout(layout) { return this.stems.setMultiStemLayout(layout); }
    getMultiStemStatus() { return this.stems.multiStem?.getStatus?.() || null; }
    setMultiStemSolo(name) { return this.stems.multiStem?.setStemSolo(name); }
    setMultiStemMute(name, muted) { return this.stems.multiStem?.setStemMute(name, muted); }
    setMultiStemGain(name, value) { return this.stems.multiStem?.setStemGainOverride(name, value); }
    resetMultiStemOverrides() { return this.stems.multiStem?.resetStemOverrides(); }
    emitMusicEvent(type,payload) { return this.synth.emitMusicEvent(type,payload); }
    setCampaignActTheme(act) { return this.synth.setCampaignActTheme(act); }

    setIntensity(v) {
        this.synth.setIntensity(v);
        this.stems.setIntensity(v);
    }

    setThreat(p) {
        this.synth.setThreat(p);
        this.stems.setThreat(p);
    }

    setPlayerDanger(ratio) {
        const r = clamp(Number(ratio) || 0, 0, 1);
        this._playerDanger = r;
        this.stems?.setPlayerDanger?.(r);
        this.synth?.setPlayerDanger?.(r);
        this._reconcileHeartbeat();
    }

    _reconcileHeartbeat() {
        const shouldBeat = this.playing
            && this._playerDanger >= 0.65
            && (this.sceneMode === 'combat' || this.sceneMode === 'boss');
        if (!shouldBeat) {
            if (this._heartbeatTimer) {
                clearInterval(this._heartbeatTimer);
                this._heartbeatTimer = null;
            }
            return;
        }
        if (this._heartbeatTimer) return;
        this._heartbeatTimer = setInterval(() => {
            if (!this.playing || this._playerDanger < 0.65 || (this.sceneMode !== 'combat' && this.sceneMode !== 'boss')) {
                clearInterval(this._heartbeatTimer);
                this._heartbeatTimer = null;
                return;
            }
            this.sm?.playDangerHeartbeat?.(this._playerDanger);
        }, 860);
        if (this._heartbeatTimer && typeof this._heartbeatTimer.unref === 'function') {
            this._heartbeatTimer.unref();
        }
    }

    setThreatToBoss(on) {
        this.synth.setThreatToBoss(on);
    }

    setBpm(b) { if (!this.stems.isStemActive()) this.synth.setBpm(b); }
    glideBpm(b) { if (!this.stems.isStemActive()) this.synth.glideBpm(b); }
    setRootFreq(f) {
        this.synth.setRootFreq(f);
        if (!this.stems.isStemActive()) this.director.profile.rootHz=this.synth.rootFreq;
    }

    riser(dur = 1.2) { this.synth.riser(dur); }
    downlifter(dur = 1.0) { this.synth.downlifter(dur); }
    impact() { this.synth.impact(); }

    setVolume(v) {
        this._synthUserVolume = clamp(Number(v) || 0, 0, 1);
        this.synth.setVolume(this._synthUserVolume);
        this.stems.setVolume(this._synthUserVolume * 1.25);
    }

    getVolume() {
        return this._synthUserVolume;
    }

    setDucked(ducked) {
        this.stems.setDucked(ducked);
    }

    /**
     * 引用计数式演出 BGM 闪避（带 2400ms 看门狗），同时驱动 stems 与 synth 增益，
     * 全部通过 safeSetTarget 调度（防 Chrome NotSupportedError）。
     */
    acquireCeremonyDuck(token = 'default', opts = {}) {
        const key = String(token || 'default');
        const prev = this._ceremonyDucks.get(key);
        if (prev?.watchdogTimer) {
            clearTimeout(prev.watchdogTimer);
        }
        const targetGain = clamp(Number(opts.targetGain) || 0.35, 0.05, 1.0);
        const cutoffHz = clamp(Number(opts.cutoffHz) || 1800, 400, 14800);
        const watchdogMs = Math.max(200, Number(opts.watchdogMs) || 2400);
        const watchdogTimer = setTimeout(() => {
            this.releaseCeremonyDuck(key, { releaseSec: 0.25 });
        }, watchdogMs);
        if (watchdogTimer && typeof watchdogTimer.unref === 'function') {
            watchdogTimer.unref();
        }
        this._ceremonyDucks.set(key, { targetGain, cutoffHz, watchdogTimer });
        this._applyCeremonyDuck(opts.attackSec ?? 0.08);
        return this._ceremonyDucks.size;
    }

    releaseCeremonyDuck(token = 'default', opts = {}) {
        const key = String(token || 'default');
        const entry = this._ceremonyDucks.get(key);
        if (!entry) return false;
        if (entry.watchdogTimer) {
            clearTimeout(entry.watchdogTimer);
        }
        this._ceremonyDucks.delete(key);
        this._applyCeremonyDuck(opts.releaseSec ?? 0.26);
        return true;
    }

    resetCeremonyDuck() {
        for (const entry of this._ceremonyDucks.values()) {
            if (entry?.watchdogTimer) clearTimeout(entry.watchdogTimer);
        }
        this._ceremonyDucks.clear();
        for (const tid of this._microDuckTimers.values()) {
            if (tid) clearTimeout(tid);
        }
        this._microDuckTimers.clear();
        this._applyCeremonyDuck(0.18);
    }

    /**
     * 事件级瞬时 Micro-Duck（默认 -3.6dB / ~250ms），全部走 safeSetTarget，
     * 防止重击/技能释放/Boss 动作与 BGM 高潮互糊。
     */
    triggerMicroDuck(token = 'event', opts = {}) {
        const key = String(token || 'event');
        const targetGain = clamp(Number(opts.targetGain) || 0.66, 0.25, 0.96);
        const durationMs = clamp(Number(opts.durationMs) || 250, 80, 900);
        const attackSec = clamp(Number(opts.attackSec) || 0.025, 0.008, 0.15);
        const releaseSec = clamp(Number(opts.releaseSec) || 0.16, 0.04, 0.4);
        const cutoffHz = clamp(Number(opts.cutoffHz) || 6800, 1200, 14800);

        this.acquireCeremonyDuck(key, {
            targetGain,
            cutoffHz,
            attackSec,
            watchdogMs: durationMs + 160,
        });
        const prev = this._microDuckTimers.get(key);
        if (prev) clearTimeout(prev);
        const tid = setTimeout(() => {
            this._microDuckTimers.delete(key);
            this.releaseCeremonyDuck(key, { releaseSec });
        }, durationMs);
        if (tid && typeof tid.unref === 'function') tid.unref();
        this._microDuckTimers.set(key, tid);
        return true;
    }

    _applyCeremonyDuck(timeConstant = 0.12) {
        const ctx = this.sm?.ctx || this.stems?.ctx || this.synth?.ctx;
        const now = ctx?.currentTime || 0;
        const tc = Math.max(0.02, Number(timeConstant) || 0.12);

        let effectiveGain = 1.0;
        let effectiveCutoff = null;
        for (const entry of this._ceremonyDucks.values()) {
            if (entry.targetGain < effectiveGain) effectiveGain = entry.targetGain;
            if (effectiveCutoff == null || entry.cutoffHz < effectiveCutoff) {
                effectiveCutoff = entry.cutoffHz;
            }
        }
        this.synth.mix.setDuck('ceremony',{gain:effectiveGain,cutoffHz:effectiveCutoff,when:now,tau:tc});
    }

    getMusicDiagnostics() {
        const voices=this.getMixDiagnostics();
        const trans=this.director.transitions;
        return {...this.getTextureDiagnostics(),...this.director.getState(),...voices,disposed:!!this.disposed,position:this.transport.getPosition(),
            requestedProfile:this._bossId ?? this.getCanonicalStemKey(),effectiveProfile:this.effectiveProfile,
            pendingLoads:this.stems.loadPromises.size,
            scheduledEvents:this.transport.queue.size+trans.pending.size+this.director.pendingVoices.length,
            scoreMode:this.getScoreMode(),transitionMode:this.director.transitionMode,
            activeTransitions:Number(!!trans.active)+Number(!!this.director.bridge.intent),
            lateSlots:this.transport.lateSlots,duplicateSlots:this.transport.duplicateSlots,
            truePeakProtection:!!this.synth.mix.truePeakProtection && !!this.sm.masterLimiter,
            pendingTimers:Number(!!this.transport.timer)+Number(!!this._heartbeatTimer)+this._microDuckTimers.size+
                this._ceremonyDucks.size+this.synth._cleanupTimers.size+this.stems.fadingVoices.size};
    }

    async dispose() {
        if (this.disposed) return;
        this.disposed=true;
        this.cancelMusicalTransition('disposed');
        this.stop();
        this.resetCeremonyDuck();
        this.stems.dispose();
        this.synth.dispose();
        if (this.sm._musicController===this) this.sm._musicController=null;
        if (this.sm.music===this) this.sm.music=null;
    }

    isPlaying() {
        return this.playing;
    }

    getStatus() {
        const stemStatus = this.stems.getStatus();
        const activeSource = this.mode === 'synth'
            ? 'synth'
            : stemStatus.isStemActive ? 'stem'
            : this.playing && !this.synth.isPlaying() ? 'loading' : 'synth-fallback';
        return {
            mode: this.mode,
            playing: this.playing,
            sceneMode: this.sceneMode,
            canonicalStemKey: this.getCanonicalStemKey(),
            bossId: this._bossId,
            bossRage: this._bossRage,
            activeSource,
            crossfadeSec: this._lastCrossfadeSec,
            crossfadeCurve: this._lastCrossfadeCurveType,
            stems: stemStatus,
            sfx: this.sm && typeof this.sm.getAudioPackStatus === 'function'
                ? this.sm.getAudioPackStatus().sfx
                : null,
        };
    }
}
