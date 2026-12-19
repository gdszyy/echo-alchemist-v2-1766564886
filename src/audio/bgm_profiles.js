import { DARK_ALCHEMY_STEM_SLOTS } from './audio_pack_manifest.js';

const minor = [0, 2, 3, 5, 7, 8, 10],
    harmonic = [0, 2, 3, 5, 7, 8, 11],
    dominant = [0, 1, 4, 5, 7, 8, 10];

export const LAYERS = {
    drone: [0.36, 0.38, 0.4, 0.4, 0.38, 0.34],
    pulse: [0.22, 0.42, 0.5, 0.54, 0.58, 0.6],
    bass: [0, 0, 0.58, 0.65, 0.72, 0.78],
    strings: [0.16, 0.2, 0.35, 0.48, 0.68, 0.76],
    pluck: [0, 0.12, 0.24, 0.68, 0.6, 0.52],
    bell: [0.1, 0.14, 0.18, 0.22, 0.28, 0.32],
    brass: [0, 0, 0, 0, 0.5, 0.72],
    choir: [0.18, 0.22, 0.26, 0.36, 0.55, 0.65],
    perc: [0, 0.18, 0.26, 0.48, 0.7, 0.88],
    lead: [0, 0, 0, 0, 0.32, 0.72],
    wet: [0.3, 0.25, 0.2, 0.2, 0.15, 0.15],
    fadeBeats: [2, 1, 2, 1, 2, 0.5],
};

// Octave-band decay times at 125, 500, 1000, 2000, 4000 and 8000 Hz.
// EQ uses low shelf, body, mids, presence and high shelf, before output trim.
export const BGM_PROFILES = {
    sanctuary: {
        scale: minor,
        rt: [1.25, 1.95, 2.1, 1.85, 1.35, 0.85],
        pre: 32,
        seconds: 2.3,
        vowel: 0.1,
        detune: 6,
        velocity: [74, 82, 88],
        send: 0.25,
        feedback: 0.32,
        eq: [-4, 3.3, 0.7, -1, -3],
        width: 1.14,
        sideBody: 12.4,
        trim: 0.89,
        dynamics: 2.5,
    },
    combat: {
        scale: dominant,
        rt: [0.95, 1.55, 1.65, 1.45, 1.1, 0.7],
        pre: 24,
        seconds: 2.05,
        vowel: 0.3,
        detune: 7,
        velocity: [93, 82, 96],
        send: 0.2,
        feedback: 0.3,
        eq: [-5, 1, 2.9, -3.7, 11.6],
        width: 1.08,
        sideBody: 5,
        trim: 0.76,
        dynamics: 1.65,
    },
    boss_calm: {
        scale: dominant,
        rt: [1.2, 2, 2.05, 1.95, 1.55, 1.05],
        pre: 36,
        seconds: 2.4,
        vowel: 0.6,
        detune: 8,
        velocity: [87, 93, 99],
        send: 0.24,
        feedback: 0.28,
        eq: [-1, 1, -0.5, 1.5, 3.3],
        width: 1.02,
        trim: 0.63,
        dynamics: 1.6,
    },
    boss_rage: {
        scale: harmonic,
        rt: [0.85, 1.45, 1.65, 1.35, 1, 0.65],
        pre: 22,
        seconds: 1.95,
        vowel: 0.35,
        detune: 6.5,
        velocity: [89, 81, 97],
        send: 0.19,
        feedback: 0.22,
        eq: [2, 0, -1.5, -4, 10],
        width: 1.1,
        sideBody: 5,
        trim: 0.7,
        dynamics: 1.25,
    },
};
export const BIOMES = {
    'boss.crucible': {
        theme: {
            motif: [0,7,3,0,7,5,3,0], slots: [0,4,8,12,16,20,24,28],
            instruments: ['brass','cello'], formant: 760, cutoff: 5500, drive: 1.46,
            pedal: 0.375, release: 0.24, depth: 'front',
        },
        rootHz: 87.307,
        bpm: 128,
        scale: [0, 1, 3, 5, 7, 8, 10],
        calm: { sig: { chopStep: 2, vocalChop: true } },
    },
    'boss.venom': {
        rootHz: 110, bpm: 140, scale: dominant, kickHalf: true, calm: { sig: { glassBells: true } },
        theme: {
            motif: [0,1,0,4,5,4,1,0], slots: [1,3,6,10,15,18,23,29],
            instruments: ['pluck'], formant: 1650, cutoff: 7200, drive: 1.2,
            pedal: 0.125, release: 0.12, depth: 'mid',
        },
    },
    'boss.abyssRite': {
        theme: {
            motif: [0,3,2,0,-1,0,7,0], slots: [0,4,7,12,16,21,24,27],
            instruments: ['choir','strings','bell'], formant: 420, cutoff: 3900, drive: 1.11,
            pedal: 0.8, release: 0.56, depth: 'rear',
        },
        rootHz: 103.826,
        bpm: 150,
        scale: harmonic,
        calm: { sig: { fullChoir: true, churchBell: true } },
    },
};
for (const [key, profile] of Object.entries(BGM_PROFILES)) {
    Object.assign(profile, { id: key, scene: key, bpm: DARK_ALCHEMY_STEM_SLOTS[key].bpm, rootHz: 73.42 });
    Object.freeze(profile);
}

export function resolveScoreContext(profile, {scoreMode='legacy', scene=profile.scene, modulationSemis=0}={}) {
    if (modulationSemis !== 0) throw new RangeError('The shared score stays in D minor');
    if (scoreMode !== 'leitmotif' || profile.hybridSafe) return profile;
    const bpm = BGM_PROFILES[scene].bpm;
    return {...profile,scoreMode,scene,scoreBpm:bpm,bpm,scoreTonicMidi:38,modulationSemis,
        flavorRootHz:profile.flavorRootHz ?? profile.rootHz,flavorBpm:profile.flavorBpm ?? profile.bpm,
        rootHz:440 * 2 ** ((38-69)/12), scale:minor};
}

export function resolveBgmProfile(sceneKey, { bossId, rage, manifest, boss, stem = false } = {}) {
    const key = sceneKey === 'boss' ? (rage ? 'boss_rage' : 'boss_calm') : sceneKey;
    const base = BGM_PROFILES[key] ?? BGM_PROFILES.sanctuary;
    const flavor = base.scene.startsWith('boss') && (boss ?? BIOMES[bossId]);
    const section = flavor?.[rage ? 'rage' : 'calm'];
    const entry = manifest?.stems?.[base.scene];
    const tempo = entry?.bpm > 0 && entry.bpm <= 240 ? entry.bpm : base.bpm;
    return {
        ...base,
        id: flavor ? bossId : base.id,
        rootHz: (!stem && flavor?.rootHz) || base.rootHz,
        bpm: stem ? tempo : section?.bpm || flavor?.bpm || tempo,
        scale: flavor?.scale ?? base.scale,
        sig: section?.sig ?? flavor?.calm?.sig ?? {},
        theme: flavor?.theme,
        hybridSafe: stem,
        kickHalf: !!flavor?.kickHalf,
        pattern: flavor?.bassPatterns,
        leadNotes: section?.leadNotes ?? flavor?.leadNotes,
    };
}
// Relative dB shapes for the six macro sections. The local phrase and
// intensity remain independent of this large-scale envelope.
export const MACRO_LEVELS = {
    sanctuary:[-.5,0,.4,-1.4,-.8,.35],
    combat:[-.8,0,.7,-2.25,-1.2,.8],
    boss_calm:[-.4,.1,.5,-1.6,-.9,.65],
    boss_rage:[-.25,.15,.65,-1.9,-1,.75],
};
