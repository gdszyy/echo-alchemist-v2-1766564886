import { getDrumKit, selectDrumVariant } from './bgm_drum_kit.js';

const kit = getDrumKit(2);
const instruments = {
    K:'kick', S:'snare', G:'snareGhost', X:'hatClosed', O:'hatOpen', Z:'shaker',
    H:'tomHigh', M:'tomMid', L:'tomLow', T:'taiko', P:'timpani', B:'bassDrum',
    A:'anvil', F:'frameDrum', C:'crash', D:'gong',
};
const levels = {K:.48,S:.36,G:.19,X:.15,O:.16,Z:.12,H:.32,M:.34,L:.36,T:.41,
    P:.31,B:.29,A:.15,F:.22,C:.23,D:.22};

function hit(slot, code, velocity, extra={}) {
    const articulation=instruments[code];
    const anchor='KST'.includes(code) && slot%4===0;
    return {slot,articulation,role:'perc',midi:kit[articulation].midi,
        textureId:'warDrum',lane:articulation,depth:'mid',velocity,
        durationBeats:.24,gain:levels[code],priority:anchor ? 92 : 'GXZO'.includes(code) ? 52 : 76,
        downbeat:slot===0,accent:anchor,...extra};
}

const FILLS = {
    F4:[[12,'S',86],[14,'H',96],[15,'L',108]],
    F8:[[10,'S',78],[11,'S',86],[12,'H',94],[13,'M',100],[14,'L',108],[15,'K',114]],
    F12:[[12,'H',91],[13,'M',99],[14,'S',107],[15,'L',114]],
    F16:[[8,'S',76],[9,'S',84],[10,'H',91],[11,'H',97],[12,'M',104],[13,'L',110],[14,'T',119]],
    F60:[...'SSSHSSHMSSHMMLT'].map((code,i)=>[i,code,106+i]),
    F64:[[8,'S',88],[9,'H',95],[10,'H',99],[11,'M',104],[12,'M',108],[13,'L',114],[14,'T',120],[14,'K',112]],
};
export const DRUM_FILL_IDS=Object.freeze(Object.keys(FILLS));

export function planDrumFill({barInForm:b,barInCycle,scene,level,preview}) {
    if (!preview && (level<1 || (b>=49 && b<60))) return [];
    const id=preview ?? 'F'+(b>=60 ? b : barInCycle);
    const rows=FILLS[id];
    if (!rows) return [];
    if (scene==='sanctuary' && !preview) {
        return [hit(12,'Z',44),hit(14,'F',60)].map(n=>({...n,fill:true,fillId:id}));
    }
    if (level===1 && !preview) return [];
    const pattern=level===2 && !preview ? rows.slice(-2) : rows;
    return pattern.map(([slot,code,v])=>{
        if (scene==='boss_calm' && !preview && code==='S' && slot%2===0) code='P';
        const stroke=hit(slot,code,v,{fill:true,fillId:id,priority:87,rollStroke:'SHML'.includes(code),
            durationBeats:.19,releaseSec:.045,preview:!!preview});
        if (code==='T' && id==='F64') stroke.gain*=10**(-2.5/20);
        return stroke;
    });
}

export function planBuildRoll(context) {
    const {barInForm:b,level,scene}=context;
    if (level<2 || scene==='sanctuary' || b<57 || b>60) return [];
    if (b===60) return planDrumFill(context);
    const even=[0,2,4,6,8,10,12,14];
    const slots=[even,[...even,13,15].sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i)][b-57];
    const [first,last]=[[55,72],[73,88],[89,105]][b-57];
    return slots.map((slot,i)=>hit(slot,b===59 && slot%4===2 ? 'H' :
        scene==='boss_calm' && b===57 ? 'P' : 'S',
        Math.round(first+(last-first)*i/(slots.length-1)),
        {rollStroke:true,build:true,priority:86,durationBeats:.18,releaseSec:.038}));
}

export function planDrumGroove(context) {
    const {barInForm:b,scene,level,section,scoreSeed=12086}=context;
    const out=[];
    function add(code,slots,velocities) {
        slots.forEach((slot,i)=>out.push(hit(slot,code,velocities[i])));
    }
    if (level<1) return out;
    if (scene==='sanctuary' && section!=='Breakdown') {
        add('F',section==='Climax'?[0,8]:section==='Drive'?[4,12]:[6], [60,52]);
        if (section!=='Exposition') add('Z',section==='Climax'?[1,5,9,13]:[3,11],[48,52,45,56]);
        return out;
    }
    if (level===1 || section==='Breakdown') {
        if (b%2 || b>=53) add('F',[6],[56]);
        if (section!=='Breakdown' || b>=53) add('Z',[3,11],[44,52]);
        return out;
    }
    if (section==='Build') {
        if (b!==60) out.push(...planBuildRoll(context));
        return out;
    }
    const rage=scene==='boss_rage', calm=scene==='boss_calm';
    const sparse=b<=4 || (b>=9 && b<=12);
    if (calm) {
        add('T',[0,8],[116,109]);
        if (section==='Exposition') add('P',[4,12],[91,96]);
        else add('P',[4,6,12,14],[91,80,96,84]);
        if (section==='Climax') add('L',[3,11],[89,94]);
        if (b%4===2) add('B',[12],[95]);
        if (!(b%2) && level>=3) add('L',[10],[89]);
        if (b%8===1) add('D',[0],[b%16===1?108:87]);
    } else if (level===2) {
        add('K',[0,8],[110,107]);
        add('P',[12],[87]);
    } else {
        if (rage) {
            if (context.profile?.kickHalf) add('K',[0,9],[120,91]);
            else add('K',[0,1,6,9,14],[120,86,106,91,102]);
            add('T',[8],[116]);
            if (level>=4) add('A',[b%2?6:14],[87]);
            if (context.profile?.id==='boss.abyssRite' && b%8===1) add('D',[0],[92]);
        } else if (section==='Climax') {
            add('K',[0,1,6,8,11,14],[120,83,98,116,86,99]);
            if (level>=3) add('G',[3,10],[43,47]);
        } else if (sparse) {
            if (b<=4) add('K',[0,8],[116,111]);
            else add('K',[0],[113]);
        } else add('K',[0,3,6,8,14],[116,82,100,111,91]);
        if (rage || !sparse) add('S',[4,12],rage?[115,121]:[109,116]);
        if (level>=4 && (b%2 || (Math.imul(b+scoreSeed,2654435761)>>>0)/4294967296<.55))
            add('G',rage?[7,15]:[7],[45,48]);
        const open=level>=4 && (b%4===2 || rage);
        const hats=rage?[95,67,84,61,90,69,86,64]:[89,61,77,56,84,63,75,58];
        for (let i=0;i<8;i++) {
            if (!rage && (sparse || (b<=8 && i%2))) continue;
            if (rage && section==='Exposition' && i%2) continue;
            out.push(i===7 && open ? hit(14,'O',82) : hit(i*2,'X',hats[i]));
        }
        if (level>=4 && !sparse && b>8) {
            if (section==='Climax') add('Z',[1,3,5,7,9,11,13,15],[60,52,70,47,55,59,66,54]);
            else add('Z',[1,5,9,13],rage?[60,70,55,66]:[51,63,47,60]);
        }
        if (level>=5 && !sparse) {
            add('F',[b%2?6:14],[67]);
            if (!rage && b%2) add('P',[8],[94]);
            if (section==='Climax' || section==='Drop') add('T',[2],[97]);
        }
    }
    if (b===61 || (!calm && b%8===1)) out.push(hit(0,'C',111,{landing:true,priority:94}));
    return out;
}

// Replacement, not overdubbing. A bridge can also arrive after this bar was
// planned: its live slot filter has the last word.
export function mergeDrumEvents(groove,fill,context) {
    const start=fill[0]?.slot ?? 16;
    const strokes=groove.filter(n=>n.slot<start);
    if (!context.bridgeOccupied) strokes.push(...fill);
    if (context.previewLanding && !strokes.some(n=>n.articulation==='crash'))
        strokes.push(hit(0,'C',112,{landing:true,priority:94,previewLanding:true}));
    return strokes.sort((a,b)=>a.slot-b.slot);
}

// Number the retained score in slot order, after thinning and live guards,
// before any buffer lookup. The kit still decides single-RR residency.
export function assignDrumStroke(note,context,streams) {
    const key=note.articulation;
    const previous=streams.get(key);
    note.strokeIndex=previous?.next ?? 0;
    let variant=selectDrumVariant(note,context);
    // A cycle reseed, downbeat kick or dynamic gong can repeat a take.
    if (previous?.variant===variant && (previous.repeated || key==='shaker'))
        variant=selectDrumVariant({...note,variant:3-variant},context);
    note.variant=variant;
    streams.set(key,{next:note.strokeIndex+1,variant,repeated:previous?.variant===variant});
}
