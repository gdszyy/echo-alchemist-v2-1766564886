/**
 * src/audio/bgm_multi_stem.js — 4-Stem AI-Separated Studio Master Adaptive BGM Engine
 *
 * Drives 4 sample-locked studio stems (`drums`, `bass`, `vocals`, `other`) per scene
 * separated offline via Demucs v4 (`htdemucs`) with:
 *   1. Vertical Intensity Layering (L0–L5) + Unified Sanctuary↔Combat mode (ZERO song switch
 *      between Sanctuary and Combat; real studio drums & bass drop in cleanly on beat).
 *   2. Staggered Cinematic Reverb-Wash Horizontal Transitions across BPM changes (outgoing
 *      drums/bass duck out BEFORE incoming drums enter, preventing two-BPM trainwrecks).
 *   3. Pause Veil (smooth 680 Hz LPF + drum pull-back + cathedral wash while clock runs).
 *   4. Per-stem Solo / Mute / Gain override API for real-time audition workbench.
 *   5. Zero AudioNode leaks: every retired 4-stem group stops & disconnects cleanly.
 */

export const MULTI_STEM_MANIFEST_URL = 'assets/audio/multi_stems/manifest.json';
export const MULTI_STEM_NAMES = Object.freeze(['drums', 'bass', 'vocals', 'other']);

const DEFAULT_SCENE_GAIN = {
    sanctuary: 0.80,
    combat: 0.84,
    boss_calm: 0.86,
    boss_rage: 0.90,
};

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function safeTarget(param, value, when, tc) {
    if (!param) return;
    const t = Math.max(0, Number.isFinite(when) ? when : 0);
    const tau = Math.max(0.012, Number.isFinite(tc) ? tc : 0.08);
    try {
        if (typeof param.cancelAndHoldAtTime === 'function') {
            param.cancelAndHoldAtTime(t);
        } else if (typeof param.cancelScheduledValues === 'function') {
            const cur = Number.isFinite(param.value) ? param.value : value;
            param.cancelScheduledValues(t);
            if (typeof param.setValueAtTime === 'function') param.setValueAtTime(cur, t);
        }
        param.setTargetAtTime(value, t, tau);
    } catch {
        try { param.value = value; } catch { /* ignore */ }
    }
}

/**
 * Resolve vertical 4-stem target mix for (sceneKey, intensityLevel 0..5, layout).
 * In `unified` layout, `sanctuary` plays the stripped-back `combat` master (0% drums)
 * so Sanctuary ↔ Combat transitions have ZERO song change and 100% unified motif.
 */
export function resolveMultiStemMix(sceneKey, level = 3, layout = 'unified') {
    const lv = clamp(Math.round(Number.isFinite(level) ? level : 3), 0, 5);
    const unified = layout !== 'four_masters';

    if (sceneKey === 'sanctuary') {
        if (unified) {
            const bassScale = [0.12, 0.16, 0.22, 0.28, 0.34, 0.40][lv];
            const vocalsScale = [0.42, 0.50, 0.58, 0.65, 0.72, 0.78][lv];
            return {
                trackKey: 'combat',
                gains: { drums: 0.0, bass: bassScale, vocals: vocalsScale, other: 0.82 },
                lpfHz: [4200, 5000, 5800, 6600, 7600, 8800][lv],
                reverbSend: 0.24,
            };
        }
        return {
            trackKey: 'sanctuary',
            gains: {
                drums: [0.0, 0.0, 0.22, 0.42, 0.62, 0.80][lv],
                bass: [0.55, 0.70, 0.82, 0.92, 1.00, 1.05][lv],
                vocals: [0.60, 0.72, 0.84, 0.95, 1.02, 1.10][lv],
                other: [0.82, 0.88, 0.94, 1.00, 1.04, 1.08][lv],
            },
            lpfHz: [6500, 9000, 12000, 15500, 18000, 20000][lv],
            reverbSend: 0.20,
        };
    }

    if (sceneKey === 'boss_calm') {
        return {
            trackKey: 'boss_calm',
            gains: {
                drums: [0.15, 0.38, 0.65, 0.88, 1.00, 1.12][lv],
                bass: [0.45, 0.65, 0.82, 0.96, 1.04, 1.10][lv],
                vocals: [0.65, 0.78, 0.88, 0.98, 1.08, 1.16][lv],
                other: [0.85, 0.90, 0.96, 1.00, 1.04, 1.08][lv],
            },
            lpfHz: [7800, 10800, 14200, 17500, 20000, 20000][lv],
            reverbSend: 0.16,
        };
    }

    if (sceneKey === 'boss_rage') {
        return {
            trackKey: 'boss_rage',
            gains: {
                drums: [0.40, 0.62, 0.82, 0.98, 1.08, 1.16][lv],
                bass: [0.60, 0.78, 0.90, 1.00, 1.06, 1.12][lv],
                vocals: [0.70, 0.82, 0.94, 1.05, 1.12, 1.20][lv],
                other: [0.86, 0.92, 0.98, 1.02, 1.06, 1.10][lv],
            },
            lpfHz: [10000, 13000, 16500, 20000, 20000, 20000][lv],
            reverbSend: 0.13,
        };
    }

    // Default: combat (118 BPM)
    return {
        trackKey: 'combat',
        gains: {
            drums: [0.0, 0.32, 0.66, 1.00, 1.08, 1.16][lv],
            bass: [0.28, 0.62, 0.86, 1.00, 1.06, 1.10][lv],
            vocals: [0.48, 0.62, 0.78, 0.92, 1.05, 1.18][lv],
            other: [0.84, 0.90, 0.96, 1.00, 1.04, 1.08][lv],
        },
        lpfHz: [7200, 11000, 15500, 20000, 20000, 20000][lv],
        reverbSend: [0.20, 0.17, 0.14, 0.11, 0.11, 0.10][lv],
    };
}

export class MultiStemLayerEngine {
    constructor(stemPlayer, options = {}) {
        this.player = stemPlayer;
        this.ctx = stemPlayer?.ctx || null;
        this._fetch = options.fetchImpl || stemPlayer?._fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

        this.manifest = null;
        this.loaded = false;
        this.disposed = false;
        this.generation = 0;

        this.layout = 'unified'; // 'unified' | 'four_masters'
        this.intensityLevel = 3;
        this.sceneKey = 'sanctuary';
        this.pauseVeil = false;

        this.trackBuffers = new Map();  // trackKey -> { drums, bass, vocals, other }
        this.trackPromises = new Map(); // trackKey -> Promise<object|null>
        this.failedTracks = new Set();

        this.activeGroup = null;
        this.fadingGroups = new Set();
        this._disconnectedGroupCount = 0;

        this._overrides = {
            solo: null, // null or stemName
            muted: { drums: false, bass: false, vocals: false, other: false },
            gains: { drums: null, bass: null, vocals: null, other: null },
        };
        this._lastMix = resolveMultiStemMix('sanctuary', 3, 'unified');
        this._washTimer = null;
    }

    async loadManifest(manifestOrUrl = MULTI_STEM_MANIFEST_URL) {
        if (this.disposed) return null;
        const gen = ++this.generation;
        this.trackPromises.clear();
        this.failedTracks.clear();

        let data = null;
        this._rootPrefix = typeof manifestOrUrl === 'string' && manifestOrUrl.startsWith('/') ? '/' : '';
        if (manifestOrUrl && typeof manifestOrUrl === 'object' && manifestOrUrl.tracks) {
            data = manifestOrUrl;
        } else if (typeof manifestOrUrl === 'string' && this._fetch) {
            try {
                const res = await this._fetch(manifestOrUrl);
                if (!res || !res.ok) return null;
                data = await res.json();
            } catch {
                return null;
            }
        }
        if (this.disposed || gen !== this.generation || !data?.tracks) return null;

        this.manifest = data;
        this.loaded = true;
        if (data.defaultLayout === 'four_masters' || data.defaultLayout === 'unified') {
            this.layout = data.defaultLayout;
        }

        // Priority preload: combat first (serves both Sanctuary & Combat in unified layout)
        const priorityOrder = ['combat', 'boss_calm', 'boss_rage', 'sanctuary'];
        const firstReady = await this._loadTrack('combat');
        // Background preload remaining tracks sequentially to avoid bandwidth spike
        Promise.resolve().then(async () => {
            for (const key of priorityOrder.slice(1)) {
                if (this.disposed || gen !== this.generation) break;
                if (this.manifest?.tracks?.[key]) {
                    await this._loadTrack(key);
                }
            }
        }).catch(() => {});

        return firstReady ? this.manifest : null;
    }

    hasManifestTrack(trackKey) {
        return !!(this.loaded && this.manifest?.tracks?.[trackKey] && !this.failedTracks.has(trackKey));
    }

    hasReadyTrack(trackKey) {
        return this.trackBuffers.has(trackKey);
    }

    resolveTrackKeyForScene(sceneKey) {
        const mix = resolveMultiStemMix(sceneKey, this.intensityLevel, this.layout);
        if (this.hasManifestTrack(mix.trackKey)) return mix.trackKey;
        if (this.hasManifestTrack(sceneKey)) return sceneKey;
        return null;
    }

    hasReadyScene(sceneKey) {
        const tk = this.resolveTrackKeyForScene(sceneKey);
        return !!(tk && this.trackBuffers.has(tk));
    }

    async _loadTrack(trackKey) {
        if (this.disposed || !this.manifest?.tracks?.[trackKey]) return null;
        if (this.trackBuffers.has(trackKey)) return this.trackBuffers.get(trackKey);
        if (this.trackPromises.has(trackKey)) return this.trackPromises.get(trackKey);
        if (this.failedTracks.has(trackKey)) return null;
        if (!this._fetch || !this.ctx || typeof this.ctx.decodeAudioData !== 'function') return null;

        const gen = this.generation;
        const entry = this.manifest.tracks[trackKey];
        const p = Promise.all(
            MULTI_STEM_NAMES.map(async (name) => {
                const rawUrl = entry.stems?.[name]?.url;
                if (!rawUrl) throw new Error(`Missing stem url ${trackKey}/${name}`);
                const url = (this._rootPrefix && !rawUrl.startsWith('/') && !/^https?:\/\//i.test(rawUrl))
                    ? (this._rootPrefix + rawUrl)
                    : rawUrl;
                const res = await this._fetch(url);
                if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 'ERR'} ${url}`);
                const ab = await res.arrayBuffer();
                const buf = await this.ctx.decodeAudioData(ab);
                return [name, buf];
            })
        ).then((pairs) => {
            if (this.disposed || gen !== this.generation) return null;
            const map = Object.fromEntries(pairs);
            this.trackBuffers.set(trackKey, map);
            if (typeof this.player?._onStemReadyCallback === 'function') {
                this.player._onStemReadyCallback(`multi_stem:${trackKey}`, map);
            }
            return map;
        }).catch(() => {
            if (gen === this.generation) this.failedTracks.add(trackKey);
            return null;
        }).finally(() => {
            if (gen === this.generation) this.trackPromises.delete(trackKey);
        });

        this.trackPromises.set(trackKey, p);
        return p;
    }

    _nextBeatTime(group, minLeadSec = 0.04) {
        if (!this.ctx) return 0;
        const now = this.ctx.currentTime;
        if (!group || !group.bpm) return now + minLeadSec;
        const beatSec = 60 / group.bpm;
        const elapsed = Math.max(0, now - group.startedAt);
        const nextBeatIdx = Math.ceil((elapsed + minLeadSec) / beatSec);
        const target = group.startedAt + nextBeatIdx * beatSec;
        // Never delay more than 1 beat (snappy game feel)
        return Math.min(now + beatSec + 0.02, Math.max(now + minLeadSec, target));
    }

    _computeEffectiveGains(mix) {
        const out = {};
        const solo = this._overrides.solo;
        for (const name of MULTI_STEM_NAMES) {
            let g = this._overrides.gains[name] != null ? this._overrides.gains[name] : (mix.gains[name] ?? 1);
            if (this.pauseVeil && name === 'drums') g *= 0.22;
            if (this._overrides.muted[name]) g = 0;
            if (solo && solo !== name) g = 0;
            out[name] = clamp(g, 0, 1.4);
        }
        return out;
    }

    _applyMixToGroup(group, mix, { atTime, rampSec = 0.45 } = {}) {
        if (!group || !this.ctx) return;
        const when = atTime ?? this.ctx.currentTime;
        const eff = this._computeEffectiveGains(mix);
        const tau = Math.max(0.02, rampSec / 3);
        for (const name of MULTI_STEM_NAMES) {
            const stem = group.stems[name];
            if (!stem) continue;
            safeTarget(stem.gainNode.gain, eff[name], when, tau);
            stem.targetGain = eff[name];
        }
        this._lastMix = mix;
        this._applyBusTone(mix, when, rampSec);
    }

    _applyBusTone(mix, when, rampSec = 0.45) {
        if (!this.ctx || !this.player) return;
        const t = when ?? this.ctx.currentTime;
        const tau = Math.max(0.03, rampSec / 3);
        const targetLpf = this.pauseVeil ? 680 : (mix.lpfHz ?? 18000);
        const targetRev = this.pauseVeil ? 0.32 : (mix.reverbSend ?? 0.12);
        if (this.player.sceneFilter && !this.player._ducked && !(this.player._danger > 0.30)) {
            safeTarget(this.player.sceneFilter.frequency, targetLpf, t, tau);
        }
        if (this.player.reverbSend) {
            safeTarget(this.player.reverbSend.gain, targetRev, t, tau);
        }
    }

    activateScene(sceneKey, { crossfadeSec = 1.35, atTime, beatAligned = true } = {}) {
        if (this.disposed || !this.loaded || !this.ctx || !this.player?.subHpf) return false;
        const key = ['sanctuary', 'combat', 'boss_calm', 'boss_rage'].includes(sceneKey) ? sceneKey : 'sanctuary';
        this.sceneKey = key;
        const mix = resolveMultiStemMix(key, this.intensityLevel, this.layout);
        const trackKey = this.hasManifestTrack(mix.trackKey) ? mix.trackKey : (this.hasManifestTrack(key) ? key : null);
        if (!trackKey) return false;

        // Same underlying 4-stem master already running → pure vertical layer morph (ZERO song switch!)
        if (this.activeGroup && this.activeGroup.trackKey === trackKey) {
            this.activeGroup.sceneKey = key;
            const when = atTime ?? (beatAligned ? this._nextBeatTime(this.activeGroup, 0.04) : this.ctx.currentTime);
            const ramp = key === 'sanctuary' ? 0.95 : 0.48;
            this._applyMixToGroup(this.activeGroup, mix, { atTime: when, rampSec: ramp });
            return true;
        }

        const bufs = this.trackBuffers.get(trackKey);
        if (!bufs) {
            this._loadTrack(trackKey);
            return false;
        }

        if (this.ctx.state === 'suspended') {
            if (typeof this.ctx.resume === 'function') {
                this.ctx.resume().catch(() => {});
            }
            if (this.ctx.state === 'suspended') return false;
        }

        const now = this.ctx.currentTime;
        const startAt = atTime != null ? Math.max(now, atTime) : (this.activeGroup && beatAligned ? this._nextBeatTime(this.activeGroup, 0.04) : now + 0.05);
        const fade = Math.max(0.8, Number.isFinite(crossfadeSec) ? crossfadeSec : 1.35);

        // Staggered Cinematic Reverb-Wash Horizontal Transition:
        // Outgoing drums/bass exit early (0.36s) so two BPMs NEVER clash;
        // outgoing melody blooms briefly into Cathedral Reverb wash while incoming melody enters.
        const hadPrev = !!this.activeGroup;
        if (hadPrev) {
            this.fadeOutActive(fade, { atTime: startAt, staggered: true });
            if (this.player.reverbSend) {
                safeTarget(this.player.reverbSend.gain, 0.36, startAt, 0.14);
                if (this._washTimer) clearTimeout(this._washTimer);
                this._washTimer = setTimeout(() => {
                    this._washTimer = null;
                    if (!this.disposed && this.activeGroup) {
                        this._applyBusTone(this._lastMix, this.ctx.currentTime, 0.7);
                    }
                }, Math.round((fade * 0.65 + Math.max(0, startAt - now)) * 1000));
                if (typeof this._washTimer.unref === 'function') this._washTimer.unref();
            }
        }

        const trackMeta = this.manifest.tracks[trackKey];
        const trackGain = trackMeta?.gain ?? DEFAULT_SCENE_GAIN[trackKey] ?? 0.85;
        const groupGain = this.ctx.createGain();
        const eff = this._computeEffectiveGains(mix);

        try {
            groupGain.gain.setValueAtTime(0.0001, startAt);
            groupGain.gain.linearRampToValueAtTime(trackGain, startAt + (hadPrev ? fade * 0.75 : 0.25));
            groupGain.connect(this.player.subHpf);

            const stems = {};
            for (const name of MULTI_STEM_NAMES) {
                const source = this.ctx.createBufferSource();
                const gainNode = this.ctx.createGain();
                source.buffer = bufs[name];
                source.loop = true;
                if (trackMeta?.loopStart > 0) source.loopStart = trackMeta.loopStart;
                if (trackMeta?.loopEnd > 0) {
                    source.loopEnd = Math.min(trackMeta.loopEnd, bufs[name].duration || trackMeta.loopEnd);
                }

                // Staggered entrance on cross-BPM transition: melody enters first, drums/bass 0.30s later
                const isRhythm = name === 'drums' || name === 'bass';
                if (hadPrev && isRhythm && eff[name] > 0.001) {
                    gainNode.gain.setValueAtTime(0.0001, startAt);
                    safeTarget(gainNode.gain, eff[name], startAt + 0.30, 0.18);
                } else {
                    gainNode.gain.setValueAtTime(eff[name], startAt);
                }

                source.connect(gainNode);
                gainNode.connect(groupGain);
                source.start(startAt, 0);
                stems[name] = { source, gainNode, targetGain: eff[name] };
            }

            this.activeGroup = {
                trackKey,
                sceneKey: key,
                startedAt: startAt,
                bpm: trackMeta?.bpm || 118,
                duration: bufs.other?.duration || trackMeta?.durationSec || 60,
                groupGain,
                targetGain: trackGain,
                stems,
            };
            this._lastMix = mix;
            if (!hadPrev) this._applyBusTone(mix, startAt, 0.3);
            return true;
        } catch {
            try { groupGain.disconnect(); } catch { /* ignore */ }
            return false;
        }
    }

    fadeOutActive(fadeSec = 1.2, { atTime, staggered = false, allowShortStop = false } = {}) {
        if (!this.activeGroup || !this.ctx) return null;
        const group = this.activeGroup;
        this.activeGroup = null;
        this.fadingGroups.add(group);

        const now = atTime ?? this.ctx.currentTime;
        const minFade = allowShortStop ? 0.05 : 0.45;
        const safeFade = Math.max(minFade, Number.isFinite(fadeSec) ? fadeSec : 1.2);

        let cleaned = false;
        let timer = null;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            if (timer) { clearTimeout(timer); timer = null; }
            for (const name of MULTI_STEM_NAMES) {
                const st = group.stems[name];
                if (!st) continue;
                try { st.source.onended = null; } catch { /* ignore */ }
                try { st.source.disconnect(); } catch { /* ignore */ }
                try { st.gainNode.disconnect(); } catch { /* ignore */ }
            }
            try { group.groupGain.disconnect(); } catch { /* ignore */ }
            this._disconnectedGroupCount++;
            this.fadingGroups.delete(group);
        };
        group.cleanup = cleanup;

        try {
            if (staggered) {
                // Pull outgoing drums & bass out first (0.36s) to prevent BPM clash!
                safeTarget(group.stems.drums?.gainNode?.gain, 0.0001, now, 0.11);
                safeTarget(group.stems.bass?.gainNode?.gain, 0.0001, now, 0.13);
            }
            safeTarget(group.groupGain.gain, 0.0001, now, safeFade * 0.30);
            const stopAt = now + safeFade + 0.08;
            let attachedOnEnded = false;
            for (const name of MULTI_STEM_NAMES) {
                const st = group.stems[name];
                if (!st) continue;
                if (!attachedOnEnded) {
                    st.source.onended = cleanup;
                    attachedOnEnded = true;
                }
                st.source.stop(stopAt);
            }
        } catch {
            cleanup();
            return now;
        }

        const waitMs = Math.ceil((safeFade + 0.18 + Math.max(0, now - this.ctx.currentTime)) * 1000);
        timer = setTimeout(cleanup, waitMs);
        if (typeof timer.unref === 'function') timer.unref();
        return now;
    }

    setIntensityLevel(level) {
        const next = clamp(Math.round(Number.isFinite(level) ? level : 3), 0, 5);
        this.intensityLevel = next;
        if (this.activeGroup) {
            const mix = resolveMultiStemMix(this.sceneKey, this.intensityLevel, this.layout);
            const when = this._nextBeatTime(this.activeGroup, 0.03);
            this._applyMixToGroup(this.activeGroup, mix, { atTime: when, rampSec: 0.42 });
        }
        return this.intensityLevel;
    }

    setIntensity(v) {
        const n = clamp(Number(v) || 0, 0, 1);
        return this.setIntensityLevel(Math.round(n * 5));
    }

    setPauseVeil(on) {
        this.pauseVeil = !!on;
        if (this.activeGroup) {
            const mix = resolveMultiStemMix(this.sceneKey, this.intensityLevel, this.layout);
            this._applyMixToGroup(this.activeGroup, mix, { atTime: this.ctx.currentTime, rampSec: 0.28 });
        }
        return this.pauseVeil;
    }

    setLayout(layout) {
        const next = layout === 'four_masters' ? 'four_masters' : 'unified';
        if (this.layout === next) return this.layout;
        this.layout = next;
        if (this.activeGroup) {
            this.activateScene(this.sceneKey, { crossfadeSec: 1.25 });
        }
        return this.layout;
    }

    setStemSolo(name) {
        this._overrides.solo = MULTI_STEM_NAMES.includes(name) ? name : null;
        if (this.activeGroup) {
            this._applyMixToGroup(this.activeGroup, this._lastMix, { atTime: this.ctx.currentTime, rampSec: 0.08 });
        }
        return this._overrides.solo;
    }

    setStemMute(name, muted) {
        if (!MULTI_STEM_NAMES.includes(name)) return false;
        this._overrides.muted[name] = !!muted;
        if (this.activeGroup) {
            this._applyMixToGroup(this.activeGroup, this._lastMix, { atTime: this.ctx.currentTime, rampSec: 0.08 });
        }
        return this._overrides.muted[name];
    }

    setStemGainOverride(name, value) {
        if (!MULTI_STEM_NAMES.includes(name)) return null;
        this._overrides.gains[name] = value == null ? null : clamp(Number(value), 0, 1.4);
        if (this.activeGroup) {
            this._applyMixToGroup(this.activeGroup, this._lastMix, { atTime: this.ctx.currentTime, rampSec: 0.08 });
        }
        return this._overrides.gains[name];
    }

    resetStemOverrides() {
        this._overrides.solo = null;
        for (const name of MULTI_STEM_NAMES) {
            this._overrides.muted[name] = false;
            this._overrides.gains[name] = null;
        }
        if (this.activeGroup) {
            const mix = resolveMultiStemMix(this.sceneKey, this.intensityLevel, this.layout);
            this._applyMixToGroup(this.activeGroup, mix, { atTime: this.ctx.currentTime, rampSec: 0.15 });
        }
    }

    isActive() {
        return !!this.activeGroup;
    }

    getStatus() {
        const g = this.activeGroup;
        const pos = g && this.ctx && g.duration > 0
            ? Math.max(0, this.ctx.currentTime - g.startedAt) % g.duration
            : 0;
        const beatSec = g?.bpm ? 60 / g.bpm : 0.5;
        const totalBeats = Math.floor(pos / beatSec);
        return {
            loaded: this.loaded,
            active: !!g,
            layout: this.layout,
            sceneKey: this.sceneKey,
            trackKey: g?.trackKey || null,
            bpm: g?.bpm || null,
            intensityLevel: this.intensityLevel,
            pauseVeil: this.pauseVeil,
            positionSec: pos,
            durationSec: g?.duration || 0,
            bar: Math.floor(totalBeats / 4) + 1,
            beat: (totalBeats % 4) + 1,
            readyTracks: Array.from(this.trackBuffers.keys()),
            fadingCount: this.fadingGroups.size,
            disconnectedGroups: this._disconnectedGroupCount,
            stems: Object.fromEntries(
                MULTI_STEM_NAMES.map((n) => [n, {
                    gain: g?.stems?.[n]?.targetGain ?? this._lastMix?.gains?.[n] ?? 0,
                    muted: !!this._overrides.muted[n],
                    solo: this._overrides.solo === n,
                }])
            ),
        };
    }

    stop(fadeSec = 0.35) {
        if (this._washTimer) { clearTimeout(this._washTimer); this._washTimer = null; }
        this.fadeOutActive(fadeSec, { allowShortStop: true });
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.generation++;
        if (this._washTimer) { clearTimeout(this._washTimer); this._washTimer = null; }
        this.stop(0.05);
        for (const group of Array.from(this.fadingGroups)) {
            for (const name of MULTI_STEM_NAMES) {
                try { group.stems[name]?.source?.stop(); } catch { /* ignore */ }
            }
            group.cleanup?.();
        }
        this.trackPromises.clear();
        this.trackBuffers.clear();
        this.failedTracks.clear();
    }
}
