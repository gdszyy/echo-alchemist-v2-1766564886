// Positions are sixteenths. Offsets never advance or rewind the transport.
const grooves = {
    sanctuary: { metal: [6,14], micro: [3,11], ghost: [3,11], chance: 0.15, limit: 1, cap: 42,
        swing: [3,4,7], patterns: [0,1,2,3], velocities: [76,54,40], min: 48 },
    combat: { metal: [4,12], micro: [2,6,10,14], ghost: [7,15,1,9], chance: 0.32, limit: 2, cap: 55,
        swing: [2,3,6], patterns: [0,1,2,4], velocities: [91,84,58], min: 62 },
    boss_calm: { metal: [6,12], micro: [15,7], ghost: [14,3,11], chance: 0.22, limit: 2, cap: 48,
        swing: [3,5,8], patterns: [3,0,2,1], velocities: [83,76,46], min: 54 },
    boss_rage: { metal: [3,6,10,12,15], micro: [1,5,9,13], ghost: [14,7,11], chance: 0.4, limit: 3, cap: 62,
        swing: [1.5,2,4], patterns: [2,4,4,2], velocities: [97,95,62], min: 67 },
};
const ostinati = [
    [[2,6,10,14], [0,1,2,3]],
    [[1,5,9,13], [2,1,0,1]],
    [[1,3,6,9,11,14], [0,2,1,3,2,1]],
    [[0,3,7,11], [0,1,2,3]],
    [[1,3,5,7,9,11,13,15], [0,2,1,2,3,1,2,1]],
];

export function resolvePerformanceOffset({ bpm, slot, role, articulation, random, scene, lead=false }) {
    if (slot === 0 || ['bass','pedal','warDrum','kick','transition'].includes(role) ||
        ['kick','theme'].includes(articulation)) return 0;
    const style = bpm <= 100 ? 'sanctuary' : bpm <= 120 ? 'combat' : bpm <= 135 ? 'boss_calm' : 'boss_rage';
    const [jitter, early, late] = (grooves[scene] ?? grooves[style]).swing;
    let ms = slot % 2 ? early + random() * (late - early) : (2 * random() - 1) * jitter;
    if (lead) ms += random() * (jitter===3 ? 2 : 1);
    const bound = Math.min(0.008, 60 / bpm / 64);
    return Math.max(-bound, Math.min(bound, ms / 1000));
}

export function planGroove({ bar, section, profile, level, chord, random, guardLevel = 0, harmonicContext }) {
    if (!level) return [];
    if (harmonicContext) {
        const drums = [];
        const add = (slots,articulation,midi,velocity,gain) => {
            for (const slot of slots) drums.push({slot,role:'perc',midi,velocity,gain,articulation,
                textureId:midi===36?'warDrum':'metalSync',priority:slot===0?90:71,durationBeats:.26});
        };
        switch (profile.scene) {
            case 'sanctuary':
                if (level>=3 && !guardLevel) add([6,14],'rim',58,32,.08);
                break;
            case 'combat':
                add(level>=3?[0,6,8,14]:[0,8],'frameDrum',67,76,.28);
                if (level>=4) add([0,8],'timpani',36,84,.42);
                break;
            case 'boss_calm':
                add([0,8],'timpani',36,82,.44);
                if (level>=3) add([6],'gong',58,54,.2);
                break;
            case 'boss_rage':
                add(profile.kickHalf?[0,8]:[0,4,8,12],'bassDrum',36,93,.48);
                if (level>=2) add([6,14],'anvil',58,70,.18);
                if ([1,9,13].includes(bar)) add([0],'cymbal',72,62,.14);
        }
        const sig=profile.sig;
        if (sig?.tomRoll && bar%4===0) add([12,13,14,15],'timpani',36,73,.25);
        if ((sig?.impactOnEnter || sig?.burstImpact) && bar===1) add([0],'gong',58,84,.33);
        if (sig?.fxCycle && bar%sig.fxPeriod===0) add([10],'rim',58,64,.15);
        return drums;
    }
    const data = grooves[profile.scene];
    const notes = [];
    const index = ['A', "A'", 'B', 'Turn'].indexOf(section);
    const pattern = profile.scene === 'combat' && index === 0 && bar % 2 === 0 ? 3 : data.patterns[index];
    const [slots, shape] = ostinati[pattern];
    const tones = [...chord.tones.slice(0, 3), chord.tones[0] + 12];
    const descending = index === 2 && profile.scene.startsWith('boss');
    for (let i = 0; i < slots.length; i++) {
        let slot = slots[i];
        let degree = shape[descending ? slots.length - i - 1 : i];
        if (index === 1) {
            degree = (degree + 1) % 4;
            if (bar % 2 === 0 && i === slots.length - 1) slot--;
        }
        if (bar === 16 && slot >= 14) continue;
        let midi = tones[degree] + (index === 2 ? 24 : 0);
        if (index === 1 && i === 1 && bar % 2) midi += 12;
        while (midi > (index === 2 ? 86 : 81)) midi -= 12;
        const accent = [1,0.78,0.88,0.70][i % 4];
        const velocity = Math.max(data.min, Math.round(data.velocities[0] * accent - random() * 4));
        notes.push({ slot, role: 'pluck', textureId: 'ostinato', midi, velocity, durationBeats: 0.48,
            articulation: 'pluck', priority: i < 3 ? 80 : 52, panCenter: -0.18 });
    }
    if (profile.scene !== 'sanctuary') {
        const strong = level >= 4 && !profile.kickHalf && profile.scene !== 'boss_calm';
        const kicks = strong ? [0,4,8,12] : profile.scene === 'boss_calm' && bar % 3 === 0 ? [0] : [0,8];
        for (const slot of kicks) notes.push({ slot, role:'perc', textureId:'warDrum', part:'kick',
            midi:36, velocity:profile.velocity[2] + (slot === 0 ? 7 : 1), durationBeats:0.35,
            articulation:'kick', priority:96, depth:'front' });
    }
    if (level < 3 || guardLevel >= 3) return notes;
    for (const slot of data.metal) notes.push({ slot, role:'perc', textureId:'metalSync', part:'rim',
        midi:58, velocity:data.velocities[1] - Math.floor(6 * random()), durationBeats:0.16,
        articulation:'metal', priority:72, gain:guardLevel === 1 ? 0.36 : 0.4 });
    if (level === 5) {
        for (const slot of data.micro) notes.push({ slot, role:'perc', textureId:'microPulse', part:'rim',
            midi:72, velocity:data.velocities[2], durationBeats:0.1, articulation:'muted', priority:60, gain:0.34 });
    }
    let ghosts = 0;
    for (const slot of data.ghost) {
        if (guardLevel >= 2 || ghosts >= data.limit || (bar === 16 && slot >= 14)) break;
        if (random() >= data.chance * (guardLevel ? 0.5 : 1)) continue;
        const textureId = level === 5 ? 'microPulse' : 'metalSync';
        if (notes.some(n => n.textureId === textureId && n.slot === slot)) continue;
        notes.push({ slot, role:'perc', textureId, part:'rim', midi:67, velocity:data.cap,
            durationBeats:0.1, articulation:'ghost', priority:68, gain:0.4 });
        ghosts++;
    }
    return notes;
}

export function planPhraseFill({ barInPhrase, level, profile, transitionState, harmonicContext }) {
    if (harmonicContext) {
        if (barInPhrase%4 || level<3 || transitionState.occupied || transitionState.guardLevel) return [];
        return harmonicContext.at(15).pickup.map((midi,i)=>({role:'pluck',textureId:'ostinato',
            slot:14+i,midi,articulation:'pluck',velocity:60+i*6,gain:.23,durationBeats:.2,priority:65,fill:true}));
    }
    if (!level || barInPhrase % 4 || transitionState?.occupied || transitionState?.active) return [];
    const patterns = { 4: [12,13,14], 8: [12,13,14,15], 12: [13,14,15], 16: [8,9,10,11,12,13] };
    const slots = patterns[barInPhrase].slice(0, level === 1 ? 2 : level + 1);
    const descending = barInPhrase === 12;
    const [from,to] = { 4:[52,76], 8:[60,88], 12:[78,55], 16:[58,100] }[barInPhrase];
    const cello = level >= 2 && barInPhrase === 8;
    const root = Math.round(69 + 12 * Math.log2(profile.rootHz / 440));
    return slots.map((slot,i) => ({
        slot, role: cello ? 'cello' : 'pluck', textureId: cello ? 'celloBow' : 'ostinato',
        midi: root + (cello ? 12 : 24) + profile.scale[descending ? 4-i : i],
        durationBeats: 0.19, velocity: Math.round(from + (to-from)*i/(slots.length-1)),
        articulation: cello ? 'shortBow' : 'muted', fill:true, priority:74,
    }));
}
// Grid anchors remain exact even when a phrase is re-entered via a seek.
export function macroOffset(note, bpm, random) {
    const {slot,articulation:kind}=note;
    if (!slot || note.theme || note.sharedVoiceId || note.fill || note.build || note.landing || note.fixed ||
        note.role==='bass' || ['kick','bassDrum','taiko','timpani'].includes(kind)) return 0;
    const limit=Math.min(.008,60/bpm/64);
    const ms=kind==='snare' ? 1.5+1.5*random : kind==='shaker' ? 2+3*random :
        (2*random-1)*(kind==='spiccato' ? 2.5 : 2);
    return Math.max(-limit,Math.min(limit,ms/1000));
}
