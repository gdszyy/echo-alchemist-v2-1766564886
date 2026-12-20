// Native, sample-aligned pre-mix buses. Only the requested scene is decoded.
export const MULTI_STEM_MANIFEST_URL = 'assets/audio/astra_ost/manifest.json';
export const MULTI_STEM_NAMES = Object.freeze(['drums', 'bass', 'vocals', 'other']);

const DEFAULT_SCENE_GAIN = {
    sanctuary: 0.80,
    combat: 0.84,
    boss_calm: 0.86,
    boss_rage: 0.90,
};

const RHYTHM_HANDOFF_SEC = .096;

// Reserve headroom for the *sum* of the two arrangements, including the
// interval where the new drums are at full strength under both melodies.
// The trim precedes the dry/wet split. No dynamics processor on a steady stem.
function reserveOverlap(node, start, fade, level, interrupted = false) {
    const gain = node.gain;
    if (!interrupted) gain.setValueAtTime(1, start);
    else if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(start);
    else {
        gain.cancelScheduledValues(start);
        gain.setValueAtTime(gain.value, start);
    }
    const trim = .78 - .05 * Math.max(0, level - 3);
    gain.linearRampToValueAtTime(trim, start + RHYTHM_HANDOFF_SEC);
    gain.setValueAtTime(trim, start + fade * .62);
    gain.linearRampToValueAtTime(1, start + fade);
}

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
                lpfHz: 18000,
                reverbSend: 0,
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
            lpfHz: 18000,
            reverbSend: 0,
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
            lpfHz: 18000,
            reverbSend: 0,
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
            lpfHz: 18000,
            reverbSend: 0,
        };
    }

    // Default: combat
    return {
        trackKey: 'combat',
        gains: {
            drums: [0.0, 0.32, 0.66, 1.00, 1.08, 1.16][lv],
            bass: [0.28, 0.62, 0.86, 1.00, 1.06, 1.10][lv],
            vocals: [0.48, 0.62, 0.78, 0.92, 1.05, 1.18][lv],
            other: [0.84, 0.90, 0.96, 1.00, 1.04, 1.08][lv],
        },
        lpfHz: 18000,
        reverbSend: 0,
    };
}

async function decodeGroup(entry, prefix, request, decoder) {
    const pairs = await Promise.all(MULTI_STEM_NAMES.map(async name => {
        const raw = entry.stems?.[name]?.url;
        if (!raw) throw new Error(`Missing stem ${name}`);
        const url = prefix && !raw.startsWith('/') && !/^https?:/i.test(raw) ? prefix + raw : raw;
        const response = await request(url, { priority: 'high' });
        if (!response?.ok) throw new Error(`Cannot load ${url}`);
        return [name, await decoder.decodeAudioData(await response.arrayBuffer())];
    }));
    const map = Object.fromEntries(pairs);
    if (pairs.some(([, buf]) => !buf?.duration || buf.length !== map.other.length ||
        buf.sampleRate !== map.other.sampleRate || buf.duration !== map.other.duration)) {
        throw new Error('Unaligned stem buffers');
    }
    return map;
}

// Fetch and decode only the opening quartet. No live context, sound, or
// scheduling until the user's gesture. The controller takes ownership once.
export async function prepareOpeningMusic() {
    if (typeof OfflineAudioContext !== 'function') return null;
    try {
        const response = await fetch(MULTI_STEM_MANIFEST_URL, { priority: 'high' });
        if (!response.ok) return null;
        const manifest = await response.json();
        const decoder = new OfflineAudioContext(2, 1, 44100);
        const buffers = decodeGroup(manifest.tracks.sanctuary, '', fetch, decoder).catch(() => null);
        return { manifest, buffers };
    } catch {
        return null;
    }
}

export class MultiStemLayerEngine {
    constructor(stemPlayer, options = {}) {
        this.player = stemPlayer;
        this.ctx = stemPlayer?.ctx || null;
        this._fetch = options.fetchImpl || stemPlayer?._fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

        this._opening = options.opening;
        this.manifest = null;
        this.loaded = false;
        this.disposed = false;
        this.generation = 0;

        this.layout = 'four_masters'; // 'unified' | 'four_masters'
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
        this._lastMix = resolveMultiStemMix('sanctuary', 3, this.layout);
    }

    async loadManifest(manifestOrUrl = MULTI_STEM_MANIFEST_URL) {
        if (this.disposed) return null;
        const gen = ++this.generation;
        this.loaded = false;
        this.manifest = null;
        this.trackBuffers.clear();
        this.trackPromises.clear();
        this.failedTracks.clear();

        const opening = this._opening;
        this._opening = null;
        const warm = opening && manifestOrUrl === MULTI_STEM_MANIFEST_URL ? await opening : null;
        if (this.disposed || gen !== this.generation) return null;
        this._openingBuffers = warm?.buffers;
        let data = null;
        this._rootPrefix = typeof manifestOrUrl === 'string' && manifestOrUrl.startsWith('/') ? '/' : '';
        if (warm) {
            data = warm.manifest;
        } else if (manifestOrUrl && typeof manifestOrUrl === 'object' && manifestOrUrl.tracks) {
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

        return data;
    }

    async prepareScene(sceneKey) {
        const gen = this.generation;
        const key = this.resolveTrackKeyForScene(sceneKey);
        if (key && await this._loadTrack(key)) return key;
        // Prefer the surviving group to a mid-game change of soundtrack.
        if (this.activeGroup || this.disposed || gen !== this.generation) return null;
        for (const other of ['sanctuary', 'combat', 'boss_calm', 'boss_rage']) {
            if (this.hasManifestTrack(other) && await this._loadTrack(other)) return other;
            if (this.disposed || gen !== this.generation) return null;
        }
        return null;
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
        const warm = trackKey === 'sanctuary' ? this._openingBuffers : null;
        if (warm) this._openingBuffers = null;
        const decode = () => decodeGroup(entry, this._rootPrefix, this._fetch, this.ctx);
        const pending = warm ? warm.then(buffers => {
            if (this.disposed || gen !== this.generation) return null;
            return buffers || decode();
        }) : decode();
        const p = pending.then(map => {
            if (this.disposed || gen !== this.generation) return null;
            this.trackBuffers.set(trackKey, map);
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
        const origin = group.startedAt + (this.manifest?.firstBeatSec || 0);
        const elapsed = Math.max(0, now - origin);
        const nextBeatIdx = Math.ceil((elapsed + minLeadSec) / beatSec);
        const target = origin + nextBeatIdx * beatSec;
        // Never delay more than 1 beat (snappy game feel)
        return Math.min(now + beatSec + 0.02, Math.max(now + minLeadSec, target));
    }

    _computeEffectiveGains(mix) {
        const out = {};
        const solo = this._overrides.solo;
        for (const name of MULTI_STEM_NAMES) {
            let g = this._overrides.gains[name] != null ? this._overrides.gains[name] : (mix.gains[name] ?? 1);
            // Let the audition desk inspect a part even at a silent L0.
            if (solo === name && this._overrides.gains[name] == null && g === 0) g = 1;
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
        const danger = this.player._danger;
        const cutoff = danger > .30 ? Math.max(4200, 13600 - ((danger-.30)/.70)**1.15*9400) : mix.lpfHz;
        safeTarget(this.player.sceneFilter.frequency, this.pauseVeil ? 680 : cutoff, t, tau);
    }

    refreshTone() {
        this._applyBusTone(this._lastMix, this.ctx.currentTime);
    }

    _bridge(startAt, crossTempo) {
        const send = this.player.reverbSend?.gain;
        if (!send || !this.ctx) return;
        if (!this.activeGroup) {
            send.cancelScheduledValues(this.ctx.currentTime);
            send.setValueAtTime(0, this.ctx.currentTime);
        }
        // Schedule both endpoints on the audio clock so a suspended tab cannot
        // leave a permanent send. Re-targeting cancels the previous bridge.
        safeTarget(send, 0, this.ctx.currentTime, .04);
        if (crossTempo) {
            send.setTargetAtTime(.23, startAt, .025);
            send.setTargetAtTime(0, startAt + .62, .10);
            send.setValueAtTime(0, startAt + 1.42);
        }
    }

    _downbeat(buffer, destination, startAt, offset) {
        // A short strike from the incoming recording, routed through drum
        // mute/solo and the scene filter. Never fetch a separate transition cue.
        const source = this.ctx.createBufferSource();
        const envelope = this.ctx.createGain();
        const release = () => {
            source.onended = null;
            source.disconnect();
            envelope.disconnect();
        };
        try {
            source.buffer = buffer;
            envelope.gain.setValueAtTime(0, startAt);
            envelope.gain.linearRampToValueAtTime(.38, startAt + .014);
            envelope.gain.exponentialRampToValueAtTime(.0001, startAt + .25);
            source.connect(envelope);
            envelope.connect(destination);
            source.onended = release;
            source.start(startAt, offset);
            source.stop(startAt + .26);
            return () => {
                if (!source.onended) return;
                try { source.stop(); } catch { /* already ended */ }
                release();
            };
        } catch {
            release();
            return null;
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
        if (this.activeGroup && this.activeGroup.trackKey === trackKey && this.activeGroup.generation === this.generation) {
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

        // BufferSource starts are valid on a suspended audio clock. A user
        // gesture can resume it later without allocating a second group.
        if (this.ctx.state === 'suspended') this.ctx.resume?.().catch(() => {});

        const now = this.ctx.currentTime;
        const startAt = atTime != null ? Math.max(now, atTime) : (this.activeGroup && beatAligned ? this._nextBeatTime(this.activeGroup, 0.04) : now + 0.018);
        const fade = Math.max(0.8, Number.isFinite(crossfadeSec) ? crossfadeSec : 1.35);

        const previous = this.activeGroup;
        const trackMeta = this.manifest.tracks[trackKey];
        const crossTempo = previous && previous.bpm !== trackMeta.bpm;
        const duration = bufs.other.duration;
        // In the shared grid transfer the exact sample phase. When changing
        // tempo retain the harmonic position, but avoid two competing kicks.
        const downbeat = this.manifest.firstBeatSec || 0;
        const position = previous ? Math.max(0, startAt - previous.startedAt) % previous.duration : 0;
        const offset = crossTempo
            ? ((position-downbeat) * previous.bpm/trackMeta.bpm + downbeat + duration) % duration
            : position;
        const trackGain = trackMeta?.gain ?? DEFAULT_SCENE_GAIN[trackKey] ?? 0.85;
        const groupGain = this.ctx.createGain();
        const rhythmGain = this.ctx.createGain();
        const overlapGain = this.ctx.createGain();
        const eff = this._computeEffectiveGains(mix);
        const stems = {};
        let cancelStrike;
        try {
            // Keep the beat independent of the much slower melodic crossfade.
            for (const node of [groupGain, rhythmGain]) {
                const duration = crossTempo && node === rhythmGain ? RHYTHM_HANDOFF_SEC : fade;
                node.gain.setValueAtTime(0, startAt);
                if (previous) {
                    node.gain.linearRampToValueAtTime(trackGain * .707, startAt + duration/2);
                }
                node.gain.linearRampToValueAtTime(trackGain, startAt + (previous ? duration : .20));
                node.connect(overlapGain);
            }
            overlapGain.connect(this.player.sceneFilter);

            for (const name of MULTI_STEM_NAMES) {
                const source = this.ctx.createBufferSource();
                const gainNode = this.ctx.createGain();
                stems[name] = { source, gainNode, targetGain: eff[name] };
                source.buffer = bufs[name];
                source.loop = true;
                if (trackMeta?.loopStart > 0) source.loopStart = trackMeta.loopStart;
                if (trackMeta?.loopEnd > 0) {
                    source.loopEnd = Math.min(trackMeta.loopEnd, bufs[name].duration || trackMeta.loopEnd);
                }

                const isRhythm = name === 'drums' || name === 'bass';
                gainNode.gain.setValueAtTime(eff[name], startAt);
                source.connect(gainNode);
                gainNode.connect(isRhythm ? rhythmGain : groupGain);
                source.start(startAt, offset);
            }

            if (crossTempo && eff.drums > 0 && !this.pauseVeil) {
                cancelStrike = this._downbeat(bufs.drums, stems.drums.gainNode, startAt, downbeat);
            }
            this._bridge(startAt, crossTempo);
            this._applyBusTone(mix, now, .08);
            if (previous) {
                reserveOverlap(overlapGain, startAt, fade, this.intensityLevel);
                reserveOverlap(previous.overlapGain, startAt, fade, this.intensityLevel,
                    previous.fadeEnd > startAt);
                this.fadeOutActive(fade, { atTime: startAt, staggered: crossTempo });
            }
            this.activeGroup = {
                trackKey,
                generation: this.generation,
                sceneKey: key,
                startedAt: startAt - offset,
                fadeEnd: startAt + (previous ? fade : .20),
                bpm: trackMeta?.bpm || 118,
                duration,
                groupGain,
                rhythmGain,
                overlapGain,
                cancelStrike,
                targetGain: trackGain,
                stems,
            };
            this._lastMix = mix;
            return true;
        } catch {
            cancelStrike?.();
            for (const {source, gainNode} of Object.values(stems)) {
                try { source.stop(); } catch { /* not started */ }
                source.disconnect();
                gainNode.disconnect();
            }
            try { groupGain.disconnect(); } catch { /* ignore */ }
            rhythmGain.disconnect();
            overlapGain.disconnect();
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
            group.cancelStrike?.();
            for (const name of MULTI_STEM_NAMES) {
                const st = group.stems[name];
                if (!st) continue;
                try { st.source.stop(); } catch { /* already ended */ }
                try { st.source.onended = null; } catch { /* ignore */ }
                try { st.source.disconnect(); } catch { /* ignore */ }
                try { st.gainNode.disconnect(); } catch { /* ignore */ }
            }
            try { group.groupGain.disconnect(); } catch { /* ignore */ }
            group.rhythmGain.disconnect();
            group.overlapGain.disconnect();
            this._disconnectedGroupCount++;
            this.fadingGroups.delete(group);
            if (!this.disposed) this.player.onStemEnded?.();
        };
        group.cleanup = cleanup;

        try {
            for (const node of [group.groupGain, group.rhythmGain]) {
                const duration = staggered && node === group.rhythmGain ? RHYTHM_HANDOFF_SEC : safeFade;
                const outgoing = node.gain;
                if (outgoing.cancelAndHoldAtTime) outgoing.cancelAndHoldAtTime(now);
                else {
                    outgoing.cancelScheduledValues(now);
                    outgoing.setValueAtTime(outgoing.value, now);
                }
                if (!allowShortStop && now >= group.fadeEnd) {
                    outgoing.linearRampToValueAtTime(group.targetGain * .707, now + duration/2);
                }
                outgoing.linearRampToValueAtTime(0, now + duration);
            }
            const stopAt = now + safeFade + 0.08;
            let attachedOnEnded = false;
            for (const name of MULTI_STEM_NAMES) {
                const st = group.stems[name];
                if (!st) continue;
                if (!attachedOnEnded) {
                    st.source.onended = cleanup;
                    attachedOnEnded = true;
                }
                try { st.source.stop(stopAt); } catch { /* already ended */ }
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
            const desired = this.sceneKey;
            if (this.hasReadyScene(desired)) this.activateScene(desired);
            else this.prepareScene(desired).then(key => {
                if (key && this.activeGroup && this.layout === next && this.sceneKey === desired) {
                    this.activateScene(desired);
                }
            });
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
        const totalBeats = Math.floor(Math.max(0, pos - (this.manifest?.firstBeatSec || 0)) / beatSec);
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
        if (this.activeGroup) this._bridge(this.ctx?.currentTime, false);
        this.fadeOutActive(fadeSec, { allowShortStop: true });
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this._opening = this._openingBuffers = null;
        this.generation++;
        this.stop(0.05);
        for (const group of Array.from(this.fadingGroups)) {
            for (const name of MULTI_STEM_NAMES) {
                try { group.stems[name]?.source?.stop(); } catch { /* ignore */ }
            }
            group.cleanup?.();
        }
        this.loaded = false;
        this.trackPromises.clear();
        this.trackBuffers.clear();
        this.failedTracks.clear();
    }
}
