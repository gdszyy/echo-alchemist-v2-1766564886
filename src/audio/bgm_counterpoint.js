// Each row is [recipe, range, slots, active bars, velocity range, rhythm in beats].
const answers = {
    sanctuary: [
        ['strings',[57,76],[2,7,11],[2,3,6,7,10,11,12,14],[54,73],[0.75,1,0.75]],
        ['bell',[74,84],[5,9,14],[4,6,8,11,15],[45,67],[0.5,1,0.5]],
    ],
    combat: [
        ['cello',[50,60],[3,6,10,14],[2,3,4,6,7,8,10,11,12,13,14,15],[65,88],[0.5,0.75]],
        ['pluck',[57,81],[1,4,7,11,13],[3,5,7,9,10,11,12,15],[57,82],[0.5,0.75]],
    ],
    boss_calm: [
        ['strings',[53,74],[0,5,10],[1,3,5,6,7,9,10,11,12,15],[60,84],[1.25,1,0.75]],
        ['brass',[62,72],[6,10,14],[4,8,10,12,14,16],[66,91],[0.75,1.25,0.5]],
    ],
    boss_rage: [
        ['cello',[48,60],[1,3,6,9,12,14],[1,2,3,5,6,7,9,10,11,12,13,14,15],[68,94],[0.5,0.4]],
        ['pluck',[69,86],[2,5,7,10,13,15],[3,4,6,7,8,10,11,12,14,15,16],[58,86],[0.5,0.375]],
    ],
};

const interval = (a,b) => Math.abs(a-b) % 12;

export function resolveVoiceLeading({ previousMidi, leadMidi, candidates, range, harmony }) {
    const { previousLeadMidi, lastDirection, chordTones, strong, occupied, resolution } = harmony;
    const leadDirection = Math.sign(leadMidi - previousLeadMidi);
    let result = null;
    let best = Infinity;
    for (const midi of candidates) {
        if (midi < range[0] || midi > range[1] || midi === leadMidi || occupied?.has(midi)) continue;
        const chordTone = chordTones.some(tone => interval(tone, midi) === 0);
        if (strong && !chordTone && midi !== resolution) continue;
        const step = midi - previousMidi;
        const direction = Math.sign(step);
        const distance = interval(midi, leadMidi);
        const parallel = direction !== 0 && direction === leadDirection;
        let cost = (chordTone ? 0 : 1) + 0.12 * Math.abs(step);
        if (direction && direction === -leadDirection) cost -= 2;
        if ([3,4,8,9].includes(distance)) cost -= 1.5;
        if (direction && direction === lastDirection && distance === interval(previousMidi, previousLeadMidi)) cost += 2;
        if (Math.abs(step) > 7) cost += 4;
        if (parallel && [0,7].includes(distance) && [0,7].includes(interval(previousMidi, previousLeadMidi))) cost += 8;
        if (midi === resolution) cost -= 4;
        if (cost < best) {
            best = cost;
            result = midi;
        }
    }
    return result;
}

export function planBowArticulation({ role, velocity, bowSpeed, durationBeats }) {
    const cello = role === 'cello' || role === 'celloBow';
    const b = Math.min(cello ? 0.9 : 0.85, Math.max(cello ? 0.2 : 0.15, bowSpeed ?? velocity / 127));
    return {
        attack: cello ? 0.12 - 0.08*b : 0.16 - 0.105*b,
        decay: cello ? 0.3 - 0.12*b : 0.36 - 0.11*b,
        sustain: cello ? 0.68 + 0.14*b : 0.62 + 0.17*b,
        release: cello ? 0.32 - 0.16*b : 0.42 - 0.18*b,
        pulse: (cello ? 0.8 : 1.2) + (1-b)*0.8,
        pressure: (cello ? 0.8 : 0.65) * (velocity >= 70 ? 1 : -1),
        noise: (cello ? 0.45 : 0.35) + 0.3*b, durationBeats,
    };
}

function sharedAnswers({scene}, level, lead, context) {
    const notes = [];
    const state = {...context.previousVoiceState};
    const movingCello = scene==='combat' || scene==='boss_rage';
    const lines = [
        ['cello','celloBow',movingCello ? [2,6,10,14] : [4,12],45,60],
        ['strings','violaInner',[0,8],55,72],
        ['strings','counterA',[3,9],57,74],
        ['pluck','counterB',[5,11],57,78],
    ];
    for (const [index,[role,textureId,slots,lo,hi]] of lines.entries()) {
        if (level<index+1 || (scene==='sanctuary' && !index)) continue;
        for (const slot of slots) {
            const chord = context.at(slot);
            const main = lead.findLast(n=>n.slot<=slot);
            const strong = slot%4===0;
            const pcs = strong ? chord.pitchClasses : chord.allowedPitchClasses;
            const range = [role==='cello'?Math.max(lo,chord.bass+11):lo,hi];
            const candidates = Array.from({length:hi-lo+1},(_,i)=>lo+i).filter(m=>pcs.includes(m%12));
            const prev = state[textureId] ?? {midi:lo+7,lead:main.midi};
            const midi = resolveVoiceLeading({previousMidi:prev.midi,leadMidi:main.midi,candidates,range,
                harmony:{previousLeadMidi:prev.lead,lastDirection:prev.direction,chordTones:chord.tones,strong,
                    occupied:new Set(notes.filter(n=>n.slot===slot).map(n=>n.midi))}});
            if (midi==null) continue;
            state[textureId] = {midi,lead:main.midi,direction:Math.sign(midi-prev.midi)};
            const short = movingCello && role==='cello';
            notes.push({role,textureId,slot,midi,priority:68-index,velocity:70+context.variantId,
                durationBeats:short ? .4 : role==='strings' ? 1.25 : .75,
                gain:short && main.slot===slot ? .212 : .30,articulation:short?'spiccato':role==='pluck'?'pluck':'legato'});
        }
    }
    notes.voiceState = state;
    return notes;
}

export function planCounterpoint({ bar, chord, nextChord, lead, profile, level, random, occupancy, harmonicContext }) {
    if (harmonicContext) return sharedAnswers(profile,level,lead,harmonicContext);
    if (level < 2) return [];
    const notes = [];
    const odd = bar % 2;
    for (const cello of [true,false]) {
        const role = cello ? 'cello' : 'strings';
        const textureId = cello ? 'celloBow' : 'violaInner';
        const slot = cello ? (odd ? 0 : 8) : (odd ? 10 : 0);
        const velocity = (cello ? 64 : 57) + Math.floor(random()*20);
        const durationBeats = cello ? (odd ? 2.75 : 1.75) : (odd ? 1.5 : 2.5);
        const tones = cello ? chord.tones : [...chord.tones, ...nextChord.tones];
        let midi = tones[(bar + (cello ? 0 : 1)) % 3];
        if (cello) {
            while (midi > 60) midi -= 12;
            while (midi < 48 || midi - chord.bass < 11) midi += 12;
            if (midi > 60) midi = chord.bass + 12;
        } else {
            while (midi < 58) midi += 12;
        }
        notes.push({ slot, role, textureId, midi, velocity, durationBeats, priority:83,
            panCenter:cello ? -0.28 : 0.30, depth:'mid', articulation:'longBow',
            bow:planBowArticulation({ role, velocity, bowSpeed:0.2+random()*0.65, durationBeats }) });
    }
    const lanes = answers[profile.scene];
    for (let i = 0; i < lanes.length; i++) {
        const [role, range, slots, bars, velocities, rhythm] = lanes[i];
        if (level < 3+i || !bars.includes(bar)) continue;
        const textureId = i ? 'counterB' : 'counterA';
        const state = occupancy[textureId] ??= { previousMidi: Math.round((range[0]+range[1])/2),
            previousLeadMidi: lead[0].midi, lastDirection:0, pendingResolution:null };
        const candidates = [];
        for (let midi = range[0]; midi <= range[1]; midi++) {
            if (profile.scale.some(d => interval(chord.tonic+d,midi) === 0) ||
                chord.tones.some(t => interval(t,midi) === 0)) candidates.push(midi);
        }
        if (random() < 0.5) candidates.reverse();
        for (const [j,slot] of slots.entries()) {
            if ((bar === 8 && !i && slot >= 14) || (bar === 16 && slot >= 14)) continue;
            const leadMidi = (lead.findLast(n => n.slot <= slot) ?? lead[0]).midi;
            const occupied = new Set([...notes,...occupancy.notes].filter(n => n.slot === slot).map(n => n.midi));
            const suspension = profile.scene === 'boss_calm' && !i && slot === 0;
            const resolution = suspension ? chord.tones[0] + 5 : state.pendingResolution;
            const midi = resolveVoiceLeading({ previousMidi:state.previousMidi, leadMidi, candidates, range,
                harmony:{ ...state, occupied, chordTones:chord.tones, strong:slot%4 === 0, resolution } });
            if (midi == null) continue;
            const velocity = velocities[0] + Math.floor(random() * (velocities[1]-velocities[0]+1));
            notes.push({ slot, role, textureId, midi, velocity, durationBeats:rhythm[j%rhythm.length],
                articulation:profile.scene === 'boss_rage' && !i ? 'shortBow' : 'legato',
                panCenter:i ? 0.38 : -0.36, depth:i ? 'rear' : 'mid', priority:j < 2 ? 81 : 67 });
            state.lastDirection = Math.sign(midi - state.previousMidi);
            state.previousMidi = midi;
            state.previousLeadMidi = leadMidi;
            state.pendingResolution = suspension ? chord.tones[1] : null;
        }
    }
    return notes;
}
// Replace only the inner motion. The lead, countertheme and the moving
// fourth in A7sus4 retain their score identities.
export function keepMacroPart(note,form) {
    if (note.motifLead || note.theme) return true;
    if (note.role==='perc' || note.fill) return false;
    if (note.role==='bass') return !form.pulses;
    if (note.fixed) {
        if (note.role==='strings' && form.strikes)
            return note.priority>=85 || note.slot===8 || (form.suspension && note.midi===62);
        return true;
    }
    if (form.section==='Breakdown') return note.role==='pluck' && note.slot%4===0;
    if (form.strikes && ['strings','cello'].includes(note.role)) return false;
    if (form.scene==='combat' && note.role==='brass') return false;
    return form.level>0;
}
