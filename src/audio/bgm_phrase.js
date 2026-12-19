import { randomStream, textureNoteId } from './bgm_midi_adapter.js';
import { planCounterpoint } from './bgm_counterpoint.js';
import { planGroove, planPhraseFill, resolvePerformanceOffset } from './bgm_groove.js';
import { BGM_PROFILES, LAYERS } from './bgm_profiles.js';
import { planPerformanceBar } from './bgm_macro_form.js';
import { planLeitmotifBar } from './bgm_leitmotif.js';

const sections = ['A',"A'",'B','Turn'];
const scores = {
    sanctuary: {
        bars: 'i9 VI7 iv Vsus i6 VII IV6 V7 III7 iv9 i6 VI iv i64 V7sus i9',
        density: [6,12,18,25,32,39], bell: [58,77,0.24,0.30,0.57,3,54],
        passing: [14,0.65], contour: [0,3,2,1],
    },
    combat: {
        bars: 'I II iv I I9 VI iv6 I II7 I VII iv VI II Isus I',
        density: [6,14,22,32,42,52], bell: [61,80,0.16,0.15,0.52,2,42],
        passing: [14,0.75], contour: [0,2,1,3],
    },
    boss_calm: {
        bars: 'I II7 I64 iv VI iv II I iv9 VII II6 I II I64 Isus I',
        density: [6,14,22,30,40,48], bell: [63,88,0.32,0.35,0.60,4,62],
        passing: [12,0.68], contour: [0,1,3,2],
    },
    boss_rage: {
        bars: 'i VI iv V7 i6 II6 iv V7 VI dim i64 V7 iv VI V9 i',
        density: [6,14,22,32,42,50], bell: [65,86,0.20,0.22,0.50,3,34],
        passing: [11,0.8], contour: [0,2,3,1],
    },
};
// Root-relative semitones. Inversions change the bass, not the scale.
const chords = {
    i:[0,3,7], i9:[0,3,7,14], i6:[0,3,7], i64:[0,3,7],
    I:[0,4,7], I9:[0,4,7,13], I64:[0,4,7], Isus:[0,5,7],
    II:[1,5,8], II6:[1,5,8], II7:[1,5,8,12], III7:[3,7,10,14],
    iv:[5,8,12], iv6:[5,8,12], iv9:[5,8,12,19], IV6:[5,9,12],
    V7:[7,11,14,17], Vsus:[7,12,14], V7sus:[7,12,14,17], V9:[7,11,14,17,20],
    VI:[8,12,15], VI7:[8,12,15,19], VII:[10,14,17], dim:[11,14,17,20],
};
const inversions = { i6:1, i64:2, I64:2, II6:1, iv6:1, IV6:1 };
const offsets = [[-2,-1,-2,-1],[-1,0,-1,0],[1,2,1,2],[0,1,0,1]];
const layerFor = {
    pedal:'drone', bassPulse:'pulse', stringBed:'strings', choirBed:'choir', bellAnchor:'bell',
    ostinato:'pluck', warDrum:'perc', celloBow:'bass', violaInner:'strings', counterA:'strings',
    counterB:'pluck', brassCall:'brass', leadAccent:'lead', metalSync:'perc', microPulse:'perc',
};
const fold = (midi, low, high) => {
    while (midi > high) midi -= 12;
    while (midi < low) midi += 12;
    return midi;
};

function harmony(profile, score, index, safe, progression) {
    const tonic = Math.round(69 + 12 * Math.log2(profile.rootHz / 440)) + (profile.sig?.keyShiftSemis ?? 0);
    const name = score.bars.split(' ')[index];
    let intervals = chords[name];
    if (safe) {
        const known = progression?.[index % progression.length]?.chord ?? [];
        intervals = [0,7,12,...known.filter(x => x > 0 && x < 7)];
    }
    const inversion = safe ? 0 : (inversions[name] ?? 0);
    const bass = fold(tonic + intervals[inversion], 32, 46);
    return { name, tonic, bass, rootSemis:intervals[0], tones:intervals.map(x => tonic + 12 + x) };
}

function themeNotes(profile, bar, tonic) {
    const theme = profile.theme;
    if (!theme) return [];
    const notes = [];
    const lanes = { brass:'brassCall', cello:'celloBow', pluck:'ostinato',
        choir:'choirBed', strings:'stringBed', bell:'bellAnchor' };
    const octaves = { brass:12, cello:12, pluck:24, choir:12, strings:24, bell:24 };
    for (const [i,position] of theme.slots.entries()) {
        const slot = position - ((bar-1)%2)*16;
        if (slot < 0 || slot >= 16) continue;
        for (const role of theme.instruments) {
            const midi = tonic + octaves[role] + theme.motif[i];
            notes.push({ role, slot, midi, textureId:lanes[role], theme:true, motifIndex:i,
                velocity:profile.scene === 'boss_rage' ? 102 : 92, durationBeats:role === 'pluck' ? 0.36 : 0.74,
                gain:0.55, releaseSec:theme.release, depth:theme.depth, priority:99,
                articulation:'theme', fixed:false });
        }
    }
    if (bar % 2 === 0 && profile.scene === 'boss_rage') {
        const role = theme.instruments[0];
        for (const slot of role === 'pluck' ? [12,14] : [14]) {
            notes.push({ slot, role, textureId:lanes[role], midi:tonic + octaves[role] +
                (role === 'choir' ? 3 : slot === 12 ? 1 : 7), articulation:'muted',
                velocity:83, durationBeats:0.25, gain:0.38, priority:78 });
        }
    }
    return notes;
}

function anchorNotes(profile, score, pos, chord, random, grace) {
    const [low,high,,octave,ratio,,ms] = score.bell;
    const index = (pos.barInPhrase-1)%4;
    const degree = score.contour[index] + (pos.sectionIndex === 1 ? 2 : 0);
    // Rage descends from the upper fifth through the fourth to the leading tone.
    const cadence = profile.scene === 'boss_rage' ? [19,17,11,12] : [7,5,11,12];
    const interval = pos.section === 'Turn' ? cadence[index] :
        profile.scale[degree] + (pos.section === 'B' ? 12 : 0);
    const midi = fold(chord.tonic + 36 + interval, 60, 96);
    const slot = [6,9,4,8][pos.sectionIndex] + [-2,1,0,-1][pos.variantId];
    const velocity = Math.round(low + (high-low)*random());
    const tone = { slot, role:'bell', textureId:'bellAnchor', midi, velocity, durationBeats:1.05,
        depth:'rear', panCenter:0.22, priority:94, melody:true };
    if (!grace) return [tone];
    const above = random() < octave;
    return [tone, { ...tone, slot:slot-1, melody:false, velocity:Math.round(velocity*ratio),
        midi:fold(midi + (above ? 14 : -1), 60, 96), articulation:'grace',
        durationBeats:ms/1000 * profile.bpm/60, priority:76 }];
}

// A rotating string figure and lower broken chords fill the spaces left
// by rests in the answering lines. Keep their attacks off the main accents.
function accompaniment(level, pos, chord, profile) {
    const notes = [];
    const section = pos.sectionIndex;
    const degrees = [[0,1,2,1],[1,2,1,0],[2,0,1,2],[2,1,0,1]][section];
    const rhythm = [[3,7,11,15],[1,6,9,14],[2,5,10,13],[0,3,8,11]][section];
    for (let pass = 0; pass < 9; pass++) {
        const lane = [
            ['strings','stringBed'], ['pluck','ostinato'], ['bass','bassPulse'],
            ['cello','celloBow'], ['strings','violaInner'], ['strings','stringBed'],
            ['pluck','ostinato'], ['choir','choirBed'], ['strings','stringBed'],
        ][pass];
        if (!level && pass !== 0) continue;
        if (level < 2 && (pass === 3 || pass === 4)) continue;
        const [role,textureId] = lane;
        for (let i=0; i<4; i++) {
            const slot = (rhythm[i] + pass + pos.variantId) % 16;
            if (pos.barInPhrase === 16 && slot >= 14) continue;
            const degree = degrees[(i + pass + pos.variantId)%4];
            const bass = role === 'bass', cello = role === 'cello';
            const floor = bass ? 32 : cello ? 48 : [56,62,70,49][section];
            const midi = fold(chord.tones[degree], floor, floor + (bass ? 14 : 12));
            notes.push({ role, textureId, slot, midi, durationBeats:bass ? 0.36 : 0.46,
                velocity:profile.velocity[1] - 7 - 3*i, gain:0.24, priority:40-pass,
                articulation:cello ? 'shortBow' : 'muted', fixed:false, panCenter:i%2 ? 0.25 : -0.22 });
        }
    }
    return notes;
}

export class BgmPhrasePlanner {
    constructor({ scoreSeed = 12086, progression, profiles = BGM_PROFILES, scoreMode='legacy' } = {}) {
        this.setScoreMode(scoreMode);
        this.profiles = profiles;
        this.progression = progression;
        this.reset({ scoreSeed });
    }
    getPosition(absoluteBar) {
        const phraseIndex = Math.floor(absoluteBar/16);
        const sectionIndex = Math.floor((absoluteBar%16)/4);
        return { absoluteBar, phraseIndex, sectionIndex, section:sections[sectionIndex],
            barInPhrase:absoluteBar%16+1, variantId:(phraseIndex + (this.scoreSeed % 4)) % 4 };
    }

    setScoreMode(mode) {
        if (!['legacy','leitmotif'].includes(mode)) throw new RangeError('Unknown score mode');
        this.scoreMode = mode;
    }
    getScoreMode() { return this.scoreMode; }
    setProfile(profile, {preserveContinuity=true}={}) {
        if (!preserveContinuity) this.reset({profile});
        this.profile = profile;
    }
    planBar({ absoluteBar, profile = this.profile, level, arrangement, transitionState = {},
        scoreMode=this.scoreMode,previousVoiceState,macro } = {}) {
        if (this.disposed) throw new Error('Disposed BGM phrase planner');
        if (typeof profile === 'string') profile = this.profiles[profile];
        if (scoreMode==='leitmotif' && !profile.hybridSafe && arrangement!=='hybridSafe') {
            const plan = planLeitmotifBar({absoluteBar:macro?.absoluteBar ?? absoluteBar,profile,scene:profile.scene,level,
                scoreSeed:this.scoreSeed,transitionState,
                previousVoiceState:previousVoiceState ?? (this.lastBar===absoluteBar-1 ? this.lines : {})});
            this.lastBar = absoluteBar;
            this.lines = plan.voiceState;
            return macro ? planPerformanceBar(plan,macro) : plan;
        }
        const pos = this.getPosition(absoluteBar);
        const { barInPhrase:bar, phraseIndex, section, sectionIndex, variantId } = pos;
        const score = scores[profile.scene];
        const safe = arrangement === 'hybridSafe' || profile.hybridSafe;
        const chordAt = i => harmony(profile,score,i%16,safe,this.progression);
        const chord = chordAt(bar-1), nextChord = chordAt(bar);
        const { tonic, bass, tones } = chord;
        const guard = transitionState.guardLevel ?? 0;
        const stream = lane => randomStream(this.scoreSeed, [profile.id,phraseIndex,section,lane,bar,variantId].join('/'));
        const target = score.density[level] + offsets[sectionIndex][(bar-1)%4];
        const phraseKey = [profile.id,profile.scene,phraseIndex,level,safe].join('/');
        if (this.lastKey !== phraseKey || absoluteBar !== this.lastBar+1) this.lines = {};
        this.lastKey = phraseKey;
        this.lastBar = absoluteBar;
        const sanctuary = profile.scene === 'sanctuary';
        const notes = level >= 4 ? themeNotes(profile,bar,tonic) : [];
        const tiedPedal = !profile.theme && (sanctuary || profile.scene === 'boss_calm');
        const pedalBeats = profile.theme ? 4*profile.theme.pedal : tiedPedal ? 7.95 : 3.95;
        if (!tiedPedal || bar%2) notes.push({ slot:0, role:'bass', textureId:'pedal', midi:tonic, durationBeats:pedalBeats,
            velocity:profile.velocity[0], priority:100, fixed:true, articulation:'legato' });
        const bed = [tones[0],tones[1]+12,tones[2]+12];
        if (tones.length > 3) bed[2] = tones.at(-1);
        if (sectionIndex === 1 && bar === 5) bed[1] = tonic + 26; // sus2 resolving into the next figure
        for (let i=0; i<bed.length; i++) {
            notes.push({ slot:0, role:'strings', textureId:'stringBed', midi:fold(bed[i],48,84),
                velocity:profile.velocity[1], durationBeats:3.75, fixed:true, articulation:'legato',
                priority:[95,78,77][i], panCenter:[-0.22,0,0.25][i], depth:'rear' });
        }
        notes.push({ slot:0, role:'choir', textureId:'choirBed', midi:tones[1]+12, velocity:profile.velocity[1],
            durationBeats:3.5, fixed:true, depth:'rear', priority:93 });
        const graceBars = Array.from({ length:16 }, (_, i) => i+1).filter(b =>
            randomStream(this.scoreSeed,[profile.id,phraseIndex,'grace',b].join('/'))() < score.bell[2]
        ).slice(0,score.bell[5]);
        const anchor = anchorNotes(profile,score,pos,chord,stream('bell'),level && guard < 2 && graceBars.includes(bar));
        if (!notes.some(n => n.theme && n.role === 'bell')) notes.push(...anchor);
        if (level) {
            const pulse = (slot,midi,durationBeats,velocity,priority) => notes.push({ slot,role:'bass',
                textureId:'bassPulse', midi, durationBeats, velocity, priority, articulation:'pulse' });
            for (const slot of level >= 2 ? [0,4,8,12] : [0,8]) {
                pulse(slot,bass,level >= 2 ? 0.68 : 1.45,profile.velocity[0]+4,slot===0 ? 91 : 70);
            }
            if (Math.abs(nextChord.bass-bass)>5 && !guard) {
                pulse(score.passing[0],nextChord.bass+Math.sign(bass-nextChord.bass),profile.scene==='boss_calm'?0.5:0.25,
                    Math.round(score.passing[1]*profile.velocity[0]),65);
            }
        }
        if (level >= 4 && !sanctuary) {
            const fanfare = section === 'B' && profile.scene === 'boss_rage';
            for (const slot of [0,8]) notes.push({ slot, role:'brass', textureId:'brassCall',
                midi:fanfare ? fold(tones[slot ? 1 : 2],60,72) : tones[slot ? 2 : 0],
                durationBeats:1.25, velocity:profile.velocity[1]+9,
                priority:87, depth:'front' });
        }
        if (level === 5) {
            for (const [i,slot] of [3,7,11,15].entries()) {
                if (bar === 16 && slot >= 14) continue;
                const pitch = tones[(i + sectionIndex + variantId) % 3];
                const floor = [60,64,74,48][sectionIndex];
                notes.push({ slot, role:'pluck', textureId:'leadAccent', part:'lead', articulation:'accent',
                    midi:fold(pitch,floor,floor+12), durationBeats:0.35, velocity:profile.velocity[1]+12,
                    priority:94, depth:'front', melody:true });
            }
        }
        const lead = notes.filter(n => n.melody || n.theme).sort((a,b) => a.slot-b.slot);
        const groove = planGroove({ bar,section,profile,level,chord,random:stream('groove'),guardLevel:guard });
        const fills = planPhraseFill({ barInPhrase:bar,level,profile,transitionState });
        this.lines.notes = [...notes,...groove];
        const responses = planCounterpoint({ bar,chord,nextChord,lead,profile,level,
            random:stream('counterpoint'),occupancy:this.lines });
        notes.push(...responses,...fills,...groove);
        if (profile.sig?.vocalChop || profile.sig?.fullChoir) {
            for (let slot=2; slot<16; slot+=profile.sig.chopStep || 4)
                notes.push({ slot,role:'choir',textureId:'choirBed',midi:tonic+31,velocity:80,
                    durationBeats:0.26,priority:75,articulation:'chop' });
        }
        const notesBySlot = Array.from({length:16}, () => []);
        const candidates = [...notes,...accompaniment(level,pos,chord,profile)].sort((a,b) => b.priority-a.priority);
        let count = 0;
        for (const n of candidates) {
            if (count === target) break;
            const lane = notesBySlot[n.slot];
            if (lane.some(other => other.textureId === n.textureId && (!n.fixed || other.midi === n.midi))) continue;
            if (n.role === 'pluck' && !n.melody && lane.some(other => other.role === 'bell')) n.gain = (n.gain ?? 0.4)*0.708;
            if (n.textureId === 'violaInner' && level >= 4 && !sanctuary) n.gain = LAYERS.strings[level]*0.84;
            const id = textureNoteId(profile,pos,n.slot,n.textureId,lane.length);
            const startBeat = absoluteBar*4 + n.slot/4;
            const performanceOffsetSec = resolvePerformanceOffset({ bpm:profile.bpm, slot:n.slot,
                role:n.role, articulation:n.articulation, random:stream(id) });
            let gain = n.gain ?? LAYERS[layerFor[n.textureId]][level];
            if (sanctuary) gain *= ({ strings:1.6, choir:1.9, pluck:2.6, bass:0.72 }[n.role] ?? 1);
            if (n.role === 'choir' && level >= 4) gain *= 0.794;
            if (n.role === 'bass' && lane.some(other => other.part === 'kick')) gain *= 0.794;
            lane.push({ fixed:false, part:null, panCenter:0, depth:'mid', articulation:'sustain', ...n,
                id, level, section, phraseIndex, startBeat, plannedBeat:startBeat, performanceOffsetSec, gain });
            count++;
        }
        return { ...pos, chord, nextChord, notesBySlot };
    }
    reset({ scoreSeed = this.scoreSeed, profile = this.profile } = {}) {
        this.scoreSeed = scoreSeed >>> 0;
        this.profile = profile;
        this.lines = {};
        this.lastBar = -1;
        this.lastKey = null;
    }
    dispose() {
        this.reset({ profile:null });
        this.disposed = true;
    }
}
