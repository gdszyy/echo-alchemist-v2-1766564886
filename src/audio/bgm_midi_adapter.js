export function randomStream(seed, id = '') {
    let state = seed >>> 0;
    for (const ch of String(id)) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
    return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function textureNoteId(profile, position, slot, textureId, index) {
    return [profile.id, position.phraseIndex, position.section, position.barInPhrase, slot, textureId, index].join(':');
}

export function normalizeMidiEvents(input, { bpm = 120, role = 'pluck', velocity = 85, seed = 12086 } = {}) {
    const events = input.map((value, i) => {
        const note = Array.isArray(value)
            ? {
                  startBeat: (value[0] * bpm) / 60,
                  midi: value[1],
                  durationBeats: (value[2] * bpm) / 60,
                  velocity: value[3],
              }
            : value;
        const result = { id: role + '-' + i, role, articulation: 'sustain', channel: 0, seed, velocity, ...note };
        if (
            ![result.midi, result.velocity, result.startBeat, result.durationBeats].every(Number.isFinite) ||
            result.midi < 0 ||
            result.midi > 127 ||
            result.velocity < 0 ||
            result.velocity > 127 ||
            result.startBeat < 0 ||
            result.durationBeats < 0
        )
            throw new RangeError('Invalid note ' + result.id);
        return { ...result, noteOff: result.velocity === 0 };
    });
    return events.sort((a, b) => a.startBeat - b.startBeat);
}

export function resolveClipNotes(clip, profile, { role = 'bass', rootMidi, seed } = {}) {
    const base = rootMidi ?? Math.round(69 + 12 * Math.log2(profile.rootHz / 440)) + (role === 'bass' ? 0 : 24);
    const velocity = profile.velocity[role === 'bass' ? 0 : role === 'perc' ? 2 : 1];
    return normalizeMidiEvents(
        (clip.events ?? clip.notes ?? clip).map((e) => ({
            midi: role === 'perc' ? e.p : base + e.p,
            velocity: e.v ?? velocity,
            startBeat: e.s / 4,
            durationBeats: (e.d ?? 1) / 4,
        })),
        { role, seed, velocity, bpm: profile.bpm }
    );
}
