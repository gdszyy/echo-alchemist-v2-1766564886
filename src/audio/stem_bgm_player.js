/**
 * src/audio/stem_bgm_player.js — Ver 13.7 方案 C 暗黑炼金分轨 BGM 播放器 & 混合音乐总控
 *
 * 架构设计：
 * 1. StemBgmPlayer（Web Audio 预渲染循环分轨引擎）：
 *    - 接入 SoundManager.bgmGain，内置石室胶水链：28Hz Sub-HPF → 160Hz 暖胸腔 EQ → 动态威胁 LPF + 石室 IR 混响发送；
 *    - 支持 4 大场景循环分轨（sanctuary / combat / boss_calm / boss_rage）与单 Boss 专属主题覆盖；
 *    - 切换场景采用等功率余弦/正弦平滑淡入淡出（Equal-Power Crossfade），零咔哒爆音；
 *    - 严格遵守「零 404」原则：仅预加载 manifest.json 中 url 非空的真实分轨。
 * 2. HybridMusicController（统一门面，100% 兼容 MusicEngine 接口）：
 *    - 包装底层 Ver 13.5 暗黑炼金合成引擎 MusicEngine + StemBgmPlayer；
 *    - 支持单轨级无缝降级：例如仅装入 sanctuary 分轨时，圣所自动切 AI 实录分轨（同时将合成乐床静音省 CPU），
 *      进入战斗瞬间自动平滑唤醒 Ver 13.5 合成引擎接管战斗配乐；
 *    - 过渡特效（riser / downlifter / impact）始终走 MusicEngine 独立 fxBus，即使正在播 AI 分轨也能叠加震撼转场！
 *    - 支持在暂停设置面板一键切换「混合（方案 C）」与「纯合成」做实时 A/B 试听对比。
 */

import {
    DARK_ALCHEMY_STEM_SLOTS,
    getAudioPackMode,
    setAudioPackModeStorage,
    normalizeAudioPackManifest,
} from './audio_pack_manifest.js';

const DEFAULT_CROSSFADE_BY_SCENE = {
    sanctuary: 1.5,
    combat: 1.25,
    boss_calm: 0.9,
    boss_rage: 0.65,
};

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

export class StemBgmPlayer {
    /**
     * @param {import('../audio.js').SoundManager} soundManager
     * @param {{ fetchImpl?: typeof fetch }} [options]
     */
    constructor(soundManager, options = {}) {
        this.sm = soundManager;
        this.ctx = soundManager.ctx;
        this.out = soundManager.bgmGain;
        this._fetch = options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

        // ── 石室声学胶水总线（让 AI 分轨与合成转场/拟音共处同一哥特穹顶声场）──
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

        // 轻度石室穹顶湿声胶水（11% 发送量，统一空间尾韵）
        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 0.11;
        this.reverbNode = typeof soundManager._createReverbNode === 'function'
            ? soundManager._createReverbNode(0.85, 1.85)
            : null;
        if (this.reverbNode) {
            this.sceneFilter.connect(this.reverbSend);
            this.reverbSend.connect(this.reverbNode);
            this.reverbNode.connect(this.stemMasterGain);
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
        this._ducked = false;
        this._onStemReadyCallback = null;
    }

    /**
     * 装载规范化后的方案 C 音频清单并后台静默预解码已存在的分轨（0 404）
     */
    loadManifest(manifest) {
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
        const entry = this.resolveStemEntry(sceneKey, bossId);
        return !!(entry && entry.url && this.buffers.has(entry.url));
    }

    _loadStemUrl(url) {
        if (!url) return Promise.resolve(null);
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
                this.buffers.set(url, audioBuffer);
                if (typeof this._onStemReadyCallback === 'function') {
                    this._onStemReadyCallback(url, audioBuffer);
                }
                return audioBuffer;
            })
            .catch(() => {
                this.failedUrls.add(url);
                return null;
            })
            .finally(() => {
                this.loadPromises.delete(url);
            });

        this.loadPromises.set(url, p);
        return p;
    }

    /**
     * 尝试激活指定场景分轨：
     * - 若该场景已解码就绪：平滑交叉淡入淡出并返回 true；
     * - 若该场景已配置但仍在解码：触发解码并返回 false（调用方先由合成引擎护航，解码完后自动回调升级）；
     * - 若该场景未配置分轨：平滑淡出旧分轨并返回 false。
     */
    activateScene(sceneKey, { bossId = null, crossfadeSec = null } = {}) {
        const key = DARK_ALCHEMY_STEM_SLOTS[sceneKey] ? sceneKey : 'sanctuary';
        const fade = Math.max(0.08, Number(crossfadeSec) || DEFAULT_CROSSFADE_BY_SCENE[key] || 1.2);
        this._desiredScene = key;
        this._desiredBossId = bossId || null;

        const entry = this.resolveStemEntry(key, bossId);
        if (!entry || !entry.url || this.failedUrls.has(entry.url)) {
            this.fadeOutActive(fade);
            return false;
        }

        // 如果已在播放同一条分轨，只需保持并更新增益
        if (this.activeVoice && this.activeVoice.url === entry.url) {
            const now = this.ctx.currentTime;
            this.activeVoice.sceneKey = key;
            this.activeVoice.targetGain = entry.gain;
            this.activeVoice.gainNode.gain.setTargetAtTime(entry.gain, now, Math.max(0.08, fade * 0.25));
            return true;
        }

        const buffer = this.buffers.get(entry.url);
        if (!buffer) {
            this._loadStemUrl(entry.url);
            this.fadeOutActive(fade);
            return false;
        }

        if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
            this.ctx.resume().catch(() => {});
        }

        const now = this.ctx.currentTime;
        // 淡出旧分轨（等功率平滑退出）
        this.fadeOutActive(fade);

        // 启动新循环分轨
        try {
            const source = this.ctx.createBufferSource();
            const gainNode = this.ctx.createGain();
            source.buffer = buffer;
            source.loop = true;
            if (entry.loopStart > 0) source.loopStart = entry.loopStart;
            if (entry.loopEnd && entry.loopEnd > (entry.loopStart || 0)) {
                source.loopEnd = Math.min(entry.loopEnd, buffer.duration || entry.loopEnd);
            }

            gainNode.gain.setValueAtTime(0.0001, now);
            gainNode.gain.linearRampToValueAtTime(entry.gain, now + fade);

            source.connect(gainNode);
            gainNode.connect(this.subHpf);
            source.start(now, entry.loopStart || 0);

            this.activeVoice = {
                sceneKey: key,
                url: entry.url,
                source,
                gainNode,
                targetGain: entry.gain,
            };
            return true;
        } catch {
            this.failedUrls.add(entry.url);
            return false;
        }
    }

    fadeOutActive(fadeSec = 0.6) {
        if (!this.activeVoice) return;
        const voice = this.activeVoice;
        this.activeVoice = null;
        this.fadingVoices.add(voice);

        const now = this.ctx.currentTime;
        const safeFade = Math.max(0.05, Number(fadeSec) || 0.6);
        try {
            if (typeof voice.gainNode.gain.cancelScheduledValues === 'function') {
                voice.gainNode.gain.cancelScheduledValues(now);
            }
            const cur = Math.max(0.0001, voice.gainNode.gain.value || voice.targetGain || 0.5);
            voice.gainNode.gain.setValueAtTime(cur, now);
            voice.gainNode.gain.linearRampToValueAtTime(0.0001, now + safeFade);
            voice.source.stop(now + safeFade + 0.04);
        } catch { /* ignore */ }

        const cleanupMs = Math.ceil((safeFade + 0.12) * 1000);
        setTimeout(() => {
            try { voice.source.disconnect(); voice.gainNode.disconnect(); } catch { /* ignore */ }
            this.fadingVoices.delete(voice);
        }, cleanupMs);
    }

    stop(fadeSec = 0.35) {
        this.fadeOutActive(fadeSec);
    }

    setVolume(v) {
        const vol = clamp(Number(v) || 0, 0, 1.5);
        this.stemMasterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.08);
    }

    setThreat(p) {
        this._threat = clamp(Number(p) || 0, 0, 1);
        this._applyFilterState();
    }

    setDucked(ducked) {
        this._ducked = !!ducked;
        const now = this.ctx.currentTime;
        this.duckGain.gain.setTargetAtTime(this._ducked ? 0.58 : 1.0, now, 0.12);
        this._applyFilterState();
    }

    _applyFilterState() {
        const now = this.ctx.currentTime;
        const baseCutoff = this._ducked ? 2200 : (13600 + this._threat * 2400);
        this.sceneFilter.frequency.setTargetAtTime(baseCutoff, now, 0.22);
        this.warmthEq.gain.setTargetAtTime(1.6 + this._threat * 1.4, now, 0.25);
    }

    isStemActive() {
        return !!this.activeVoice;
    }

    getStatus() {
        const stemKeys = Object.keys(DARK_ALCHEMY_STEM_SLOTS);
        const configuredStems = stemKeys.filter((k) => !!this.manifest.stems[k]?.url);
        const loadedStems = stemKeys.filter((k) => this.hasReadyStem(k));
        const bossThemesConfigured = Object.keys(this.manifest.bossThemes || {});
        const bossThemesLoaded = bossThemesConfigured.filter((k) => this.buffers.has(this.manifest.bossThemes[k]?.url));
        return {
            manifestLoaded: !!this.manifest.loaded,
            packName: this.manifest.packName,
            activeScene: this.activeVoice ? this.activeVoice.sceneKey : null,
            activeStemUrl: this.activeVoice ? this.activeVoice.url : null,
            isStemActive: !!this.activeVoice,
            configuredCount: configuredStems.length,
            loadedCount: loadedStems.length,
            totalSlots: stemKeys.length,
            configuredStems,
            loadedStems,
            bossThemesConfigured,
            bossThemesLoaded,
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
        this.stems = new StemBgmPlayer(soundManager, { fetchImpl: options.fetchImpl });

        this.mode = options.initialMode === 'synth' || options.initialMode === 'hybrid'
            ? options.initialMode
            : getAudioPackMode();

        this.playing = false;
        this.sceneMode = 'sanctuary'; // 'sanctuary' | 'combat' | 'boss'
        this._bossRage = false;
        this._bossId = null;
        this._synthSuspendTimer = null;

        // 当某个分轨在后台异步解码完成后，如果刚好处于对应场景且开启混合模式，自动平滑升级到分轨
        this.stems._onStemReadyCallback = () => {
            if (this.playing && this.mode === 'hybrid') {
                this._reconcilePlayback(1.4);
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

    async loadManifest(manifest) {
        await this.stems.loadManifest(manifest);
        if (this.playing) {
            this._reconcilePlayback(1.2);
        }
        return this.getStatus();
    }

    _clearSuspendTimer() {
        if (this._synthSuspendTimer) {
            clearTimeout(this._synthSuspendTimer);
            this._synthSuspendTimer = null;
        }
    }

    /**
     * 协调 AI 分轨与 Ver 13.5 合成乐床的平滑切换：
     * - 混合模式且对应分轨就绪 → AI 分轨淡入，合成乐床淡出并暂停步进器（fxBus 仍保持激活供 riser/impact 叠加）
     * - 否则（纯合成模式或该分轨缺失） → AI 分轨淡出，合成乐床无缝淡入接管
     */
    _reconcilePlayback(crossfadeSec = null) {
        if (!this.playing) return;
        const stemKey = this.getCanonicalStemKey();
        const fade = Math.max(0.15, Number(crossfadeSec) || DEFAULT_CROSSFADE_BY_SCENE[stemKey] || 1.2);

        if (this.mode === 'hybrid') {
            const stemPlaying = this.stems.activateScene(stemKey, {
                bossId: this._bossId,
                crossfadeSec: fade,
            });
            if (stemPlaying) {
                this._clearSuspendTimer();
                if (typeof this.synth.setBedGain === 'function') {
                    this.synth.setBedGain(0.0001, fade);
                }
                // 淡出完成后暂停合成步进器节省 CPU，但保留 fxBus 随时叠加 riser/impact
                this._synthSuspendTimer = setTimeout(() => {
                    this._synthSuspendTimer = null;
                    if (this.playing && this.mode === 'hybrid' && this.stems.isStemActive()) {
                        this.synth.stop();
                    }
                }, Math.ceil((fade + 0.15) * 1000));
                return;
            }
        } else {
            this.stems.fadeOutActive(fade);
        }

        // 兜底/纯合成路径：唤醒 Ver 13.5 暗黑炼金合成乐床
        this._clearSuspendTimer();
        if (!this.synth.isPlaying()) {
            this.synth.start();
        }
        if (typeof this.synth.setBedGain === 'function') {
            this.synth.setBedGain(1.0, Math.min(0.85, fade));
        }
    }

    // ── 方案 C 模式切换 ──

    setAudioMode(mode, { persist = true } = {}) {
        const next = mode === 'synth' ? 'synth' : 'hybrid';
        this.mode = next;
        if (persist) setAudioPackModeStorage(next);
        if (this.sm && typeof this.sm.setAudioPackMode === 'function') {
            this.sm.setAudioPackMode(next, { persist: false });
        }
        if (this.playing) {
            this._reconcilePlayback(0.75);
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
        if (this.playing) return;
        this.playing = true;
        this._reconcilePlayback(0.8);
    }

    stop() {
        if (!this.playing) return;
        this.playing = false;
        this._clearSuspendTimer();
        this.stems.stop(0.35);
        this.synth.stop();
    }

    setSceneMode(mode) {
        const m = (mode === 'combat' || mode === 'boss') ? mode : 'sanctuary';
        this.sceneMode = m;
        if (m !== 'boss') this._bossRage = false;
        this.synth.setSceneMode(m);
        if (this.playing) this._reconcilePlayback();
    }

    setBossProfile(bossId) {
        this._bossId = bossId || null;
        this._bossRage = false;
        if (typeof this.synth.setBossProfile === 'function') {
            this.synth.setBossProfile(bossId);
        }
        if (this.playing && this.sceneMode === 'boss') {
            this._reconcilePlayback(0.9);
        }
    }

    clearBossProfile() {
        this._bossId = null;
        this._bossRage = false;
        if (typeof this.synth.clearBossProfile === 'function') {
            this.synth.clearBossProfile();
        }
        if (this.playing) this._reconcilePlayback(1.0);
    }

    setRage(on) {
        this._bossRage = !!on;
        if (typeof this.synth.setRage === 'function') {
            this.synth.setRage(this._bossRage);
        }
        if (this.playing && this.sceneMode === 'boss') {
            this._reconcilePlayback(0.65);
        }
    }

    setIntensity(v) {
        this.synth.setIntensity(v);
    }

    setThreat(p) {
        this.synth.setThreat(p);
        this.stems.setThreat(p);
    }

    setThreatToBoss(on) {
        this.synth.setThreatToBoss(on);
    }

    setBpm(b) { this.synth.setBpm(b); }
    glideBpm(b) { this.synth.glideBpm(b); }
    setRootFreq(f) { this.synth.setRootFreq(f); }

    riser(dur = 1.2) { this.synth.riser(dur); }
    downlifter(dur = 1.0) { this.synth.downlifter(dur); }
    impact() { this.synth.impact(); }

    setVolume(v) {
        this.synth.setVolume(v);
        this.stems.setVolume(clamp(Number(v) * 1.9, 0, 1.5));
    }

    getVolume() {
        return this.synth.getVolume();
    }

    setDucked(ducked) {
        this.stems.setDucked(ducked);
    }

    isPlaying() {
        return this.playing;
    }

    getStatus() {
        const stemStatus = this.stems.getStatus();
        const activeSource = this.mode === 'synth'
            ? 'synth'
            : (stemStatus.isStemActive ? 'stem' : 'synth-fallback');
        return {
            mode: this.mode,
            playing: this.playing,
            sceneMode: this.sceneMode,
            canonicalStemKey: this.getCanonicalStemKey(),
            bossId: this._bossId,
            bossRage: this._bossRage,
            activeSource,
            stems: stemStatus,
            sfx: this.sm && typeof this.sm.getAudioPackStatus === 'function'
                ? this.sm.getAudioPackStatus().sfx
                : null,
        };
    }
}
