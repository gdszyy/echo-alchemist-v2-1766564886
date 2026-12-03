/**
 * Recess and restore material on the actual enemy plate. Coordinates name organs in
 * its native artwork (including empty bays), so the same HP does not stamp the same shape.
 * Each organ gives its centre, two radii, inclination, and order of failure.
 */
import { graftEnemySprite } from './enemy_grafts.js';

const ORGANS = {
    residue: [[.50,.44,.40,.39,-.15,0],[.28,.60,.22,.21,-.55,.35],[.72,.50,.21,.22,.5,.48]],
    eliteGolem: [[.48,.63,.27,.30,.05,0],[.36,.50,.20,.18,.65,.32],[.62,.49,.19,.20,-.55,.48]],
    bastion: [[.50,.48,.21,.43,0,0],[.27,.47,.23,.31,-.13,.30],[.74,.46,.24,.31,.13,.50]],
    maw: [[.5,.5,.26,.28,-.35,0],[.35,.29,.30,.15,-.6,.28],[.68,.63,.31,.18,-.65,.41],[.32,.67,.20,.20,.5,.65]],
    deflector: [[.50,.48,.36,.28,-.45,0],[.33,.55,.24,.17,-.46,.34],[.65,.48,.24,.18,-.48,.56]],
    echoSpire: [[.5,.23,.30,.25,0,0],[.5,.45,.15,.30,0,.28],[.48,.71,.21,.26,0,.52]],
    prism: [[.50,.46,.27,.32,-.11,0],[.54,.25,.23,.26,.14,.24],[.40,.65,.20,.31,-.12,.50]],
    hive: [[.45,.50,.25,.22,0,0],[.30,.22,.23,.23,.12,.20],[.70,.30,.21,.23,-.22,.36],[.28,.75,.20,.21,0,.52],[.70,.72,.22,.21,.33,.70]],
    carrier: [[.50,.20,.32,.20,0,0],[.19,.32,.16,.22,0,.25],[.80,.32,.16,.21,0,.32],[.16,.64,.14,.29,0,.55],[.84,.64,.14,.29,0,.64]],
    siege: [[.60,.41,.24,.28,.15,0],[.37,.35,.27,.16,-.1,.34],[.49,.65,.35,.16,0,.54]],
    gravityWell: [[.50,.48,.29,.30,0,0],[.35,.28,.27,.17,-.4,.34],[.67,.34,.23,.17,.6,.47],[.52,.75,.31,.17,-.1,.58]],
    ignis: [[.52,.58,.31,.32,-.08,0],[.37,.34,.19,.28,-.30,.25],[.67,.38,.18,.26,.31,.49]],
    glacies: [[.47,.39,.24,.27,.25,0],[.34,.55,.24,.19,-.52,.28],[.66,.56,.28,.20,.55,.51]],
    mikro: [[.49,.46,.27,.32,0,0],[.32,.36,.21,.21,0,.23],[.68,.35,.22,.20,0,.47],[.50,.70,.31,.17,0,.58]],
    devourer: [[.49,.48,.30,.27,0,0],[.31,.42,.20,.25,-.42,.32],[.66,.44,.20,.26,.42,.46],[.50,.66,.33,.16,.06,.61]],
    viridis: [[.49,.43,.22,.31,0,0],[.34,.49,.25,.17,-.68,.32],[.66,.49,.24,.19,.70,.44],[.48,.71,.25,.17,.1,.60]],
    tesla: [[.49,.42,.20,.35,.06,0],[.36,.50,.17,.29,-.38,.30],[.65,.50,.18,.28,.4,.46],[.5,.67,.27,.15,-.15,.62]],
    chimera: [[.36,.47,.25,.27,-.25,0],[.64,.45,.25,.28,.26,.09],[.39,.67,.21,.19,.18,.47],[.64,.67,.21,.19,-.24,.56]],
    larva: [[.45,.49,.32,.23,-.20,0],[.56,.34,.29,.14,-.30,.34],[.45,.65,.32,.15,-.22,.55]],
    drone: [[.51,.48,.27,.26,0,0],[.31,.54,.15,.29,0,.37],[.68,.52,.15,.28,0,.54]]
};

// Hand-traced fractures on the basalt shell and the three inlaid ribs of the small golem.
// Paths start at the heart; their observable lit length returns when the same HP returns.
const INLAYS = {
    residue: [
        [[.46,.47],[.33,.48],[.24,.55],[.12,.64]],
        [[.54,.41],[.64,.38],[.74,.26],[.84,.23]],
        [[.47,.54],[.44,.62],[.38,.67],[.37,.75]]
    ],
    eliteGolem: [
        [[.48,.65],[.39,.62],[.32,.52],[.25,.48]],
        [[.52,.64],[.59,.60],[.65,.52],[.71,.48]],
        [[.48,.69],[.47,.77],[.39,.82],[.37,.88]],
        [[.53,.69],[.56,.76],[.61,.81],[.62,.86]],
        [[.36,.50],[.27,.43],[.22,.37],[.16,.35]],
        [[.62,.50],[.70,.44],[.75,.37],[.80,.34]]
    ]
};
const LAST = 24;
const parts = new WeakMap();
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function organFor(enemy, arch) {
    if (enemy.bossType === 'ouroboros') return 'wheel';
    if (enemy._isHiveLarva) return 'larva';
    if (enemy._isCarrierDrone) return 'drone';
    if (enemy.bossOwnerId === 'ouroboros') return 'drone';
    return enemy.bossType || enemy.bossOwnerId || arch;
}

// Distances use stepped facets in the local frame of each plate, preserving square-pixel seams.
function woundAt(x, y, organs) {
    let strength = -1, flow = 0;
    for (let i = 0; i < organs.length; i++) {
        const [cx,cy,rx,ry,cs,sn,order] = organs[i];
        const dx = x-cx, dy = y-cy;
        const u = (dx*cs + dy*sn)/rx, v = (dy*cs - dx*sn)/ry;
        const ax = Math.abs(u), ay = Math.abs(v);
        const d = Math.max(ax,ay)*.72+(ax+ay)*.28;
        if (d >= 1 || 1-d <= strength) continue;
        strength=1-d;
        flow=order + d*.49 + Math.abs(v+.38*u)*.08;
    }
    return strength < 0 ? -1 : flow;
}

// The rotating ring has no central heart. Its annular coil loses power from its outer shoulder inward.
const WHEEL_CAPS = [[.50,.125],[.83,.30],[.82,.64],[.50,.795],[.18,.64],[.17,.30]];

function wheelWound(x,y,rotation,w,h) {
    // The six gold socket hubs belong to the independently rotating attachment mechanic.
    // Preserve the hub faces even when the conductor between them is almost empty.
    const side = Math.min(w,h);
    const sx=(x-.5)*w/side, sy=(y-.5)*h/side;
    const ux=.5+sx*rotation[0]+sy*rotation[1], uy=.5+sy*rotation[0]-sx*rotation[1];
    for(const [cx,cy] of WHEEL_CAPS) {
        if ((ux-cx)**2+(uy-cy)**2<.057**2) return -1;
    }
    const dx = (x-.5)*2, dy = (y-.5)*2;
    const r = Math.hypot(dx,dy);
    if (r < .41 || r > 1.00) return -1;
    const angle = Math.atan2(dy,dx);
    return (r-.41)*1.3 + .20*(1+Math.cos(angle*6+.28));
}

function traceInlays(paths,w,h,data,protectedData) {
    if (!paths) return null;
    const marks=new Uint8Array(w*h);
    for (const route of paths) {
        const points=route.map(([x,y])=>[Math.round(x*(w-1)),Math.round(y*(h-1))]);
        const lens=points.slice(1).map(([x,y],j)=>Math.max(1,Math.abs(x-points[j][0]),Math.abs(y-points[j][1])));
        const len=lens.reduce((a,b)=>a+b,0);
        let walked=0;
        for(let j=0;j<lens.length;j++){
            const [x0,y0]=points[j], [x1,y1]=points[j+1];
            for(let n=0;n<=lens[j];n++){
                const t=n/lens[j],x=Math.round(x0+(x1-x0)*t),y=Math.round(y0+(y1-y0)*t),p=y*w+x,i=p*4;
                if (data[i+3]<240) continue;
                if (protectedData && (data[i]!==protectedData[i] || data[i+1]!==protectedData[i+1] || data[i+2]!==protectedData[i+2])) continue;
                marks[p]=Math.max(1,Math.round((walked+n)/len*LAST));
            }
            walked+=lens[j];
        }
    }
    return marks;
}

function prepare(enemy, sprite, base, arch) {
    const w=sprite.width, h=sprite.height;
    const source=sprite.getContext('2d').getImageData(0,0,w,h);
    let protectedData;
    if (sprite !== base && enemy.affixes?.length) {
        // Record grafted material separately so its shape and coloured metal remain recognisable at low HP.
        const naked = graftEnemySprite({...enemy,affixes:[]},base,arch);
        if (naked !== sprite) protectedData=naked.getContext('2d').getImageData(0,0,w,h).data;
    }
    const k=organFor(enemy,arch);
    const angle=((Math.round(((enemy.gapAngle || 0)*4)/Math.PI)+2)%8)*Math.PI/4;
    const wheelRotation=k==='wheel' ? [Math.cos(angle),Math.sin(angle)] : null;
    const organs=(ORGANS[k] || ORGANS.residue).map(([x,y,rx,ry,angle,order])=>
        [x,y,rx,ry,Math.cos(angle),Math.sin(angle),order]);
    const data=source.data, bins=new Uint32Array(256), ranks=new Uint8Array(w*h);
    const tone=new Uint8Array(w*h), crystal=new Uint8Array(w*h), glassBins=new Uint32Array(256);
    const graft=new Uint8Array(w*h), graftBins=new Uint32Array(256);
    let graftCount=0;
    const inlay=traceInlays(INLAYS[k],w,h,data,protectedData);
    let glassCount=0;
    let count=0;
    for (let p=0;p<w*h;p++) {
        const i=p*4,x=p%w,y=Math.floor(p/w);
        if (data[i+3]<200) continue;
        const isGraft=protectedData && (data[i]!==protectedData[i] || data[i+1]!==protectedData[i+1] || data[i+2]!==protectedData[i+2] || data[i+3]!==protectedData[i+3]);
        const l=(data[i]*.25+data[i+1]*.60+data[i+2]*.15);
        if (l < 21) continue; // Keep the engraved black lines and the transparent sockets.
        const u=(x+.5)/w,v=(y+.5)/h;
        if (isGraft) {
            // The piece stays attached. Its coloured metal keeps its hue and machining edges as the
            // power drains from its extremities towards the breastplate socket.
            if (Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])<25) continue;
            const step=clamp(Math.round((Math.abs(u-.48)*1.35+Math.abs(v-.64)*.85)*215),1,255);
            ranks[p]=step;graft[p]=1;graftBins[step]++;graftCount++;tone[p]=Math.round(l);
            continue;
        }
        const flow=wheelRotation ? wheelWound(u,v,wheelRotation,w,h) : woundAt(u,v,organs);
        if (flow < 0) continue;
        // Small nicks follow neighbouring source texels rather than a straight fill boundary.
        const joint = ((Math.floor((x+y*.45)/3)+Math.floor((y-x*.30)/4))%3)*.012;
        const bin=clamp(Math.round(4+flow*170+joint*170),1,255);
        ranks[p]=bin; bins[bin]++; count++; tone[p]=Math.round(l);
        // Crystal chips have their own exposed cross-section, so a 25%-alive hot core can never still look full.
        const sat=Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2]);
        if (sat>38 && l>39) { crystal[p]=1;glassBins[bin]++;glassCount++; }
    }
    let accum=0,glassAccum=0,graftAccum=0;
    const phase=new Uint8Array(256), glassPhase=new Uint8Array(256), graftPhase=new Uint8Array(256);
    for (let bin=1;bin<256;bin++) {
        // Quantile per actual shape: a triangular plate and a hollow housing both have four readable quarters.
        phase[bin]=clamp(Math.round(LAST*(accum+.5*bins[bin])/Math.max(1,count)),1,LAST);
        glassPhase[bin]=clamp(Math.round(LAST*(glassAccum+.5*glassBins[bin])/Math.max(1,glassCount)),1,LAST);
        graftPhase[bin]=clamp(Math.round(LAST*(graftAccum+.5*graftBins[bin])/Math.max(1,graftCount)),1,LAST);
        accum+=bins[bin];glassAccum+=glassBins[bin];graftAccum+=graftBins[bin];
    }
    for (let p=0;p<ranks.length;p++) ranks[p]=(graft[p]?graftPhase:crystal[p]?glassPhase:phase)[ranks[p]];
    return {w,h,source,ranks,tone,graft,inlay,bronze:k==='eliteGolem',images:new Map()};
}

function makeState(part, level) {
    const {w,h,source,ranks,tone,graft,inlay,bronze}=part;
    const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
    const ctx=canvas.getContext('2d'), image=ctx.createImageData(w,h);
    const out=image.data, src=source.data;
    out.set(src);
    for (let p=0;p<ranks.length;p++) {
        if (ranks[p]<=level) continue;
        const i=p*4;
        const left=(p%w)>0 ? ranks[p-1] : 0, top=p>=w?ranks[p-w]:0;
        const rim=(left>0&&left<=level)||(top>0&&top<=level);
        const lower=(ranks[p+1]>0&&ranks[p+1]<=level)||(ranks[p+w]>0&&ranks[p+w]<=level);
        // Spent chambers have a raised, chipped lip facing the remaining live material and a recessed floor.
        // The floor retains a little original relief; no alpha or source silhouette is changed.
        const l=tone[p];
        if (graft[p]) {
            const metal=rim ? .66 : lower ? .35 : .43;
            out[i]=src[i]*metal+8;out[i+1]=src[i+1]*metal+6;out[i+2]=src[i+2]*metal+10;
        } else if (rim) {
            out[i]=src[i]*.53+55; out[i+1]=src[i+1]*.48+41; out[i+2]=src[i+2]*.43+35;
        } else if (lower) {
            out[i]=14; out[i+1]=14; out[i+2]=21;
        } else {
            out[i]=8+l*.14+src[i]*.14; out[i+1]=9+l*.15+src[i+1]*.12; out[i+2]=15+l*.16+src[i+2]*.13;
        }
    }
    if (inlay) {
        for(let p=0;p<inlay.length;p++) {
            if (!inlay[p]) continue;
            const i=p*4, t=inlay[p]/LAST;
            if (inlay[p]>level) {out[i]=29;out[i+1]=21;out[i+2]=29;continue;}
            out[i]=238-33*t;out[i+1]=(bronze?186:157)-54*t;out[i+2]=(bronze?94:55)-26*t;
        }
    }
    ctx.putImageData(image,0,0);
    return canvas;
}

// @perf-impact: a cached source plate replaces one existing drawImage at every tier. No extra frame draw, timer,
// gradient, glow or particle. Only a changed HP band builds a new raster; retain four recent bands per source plate.
export function livingPlate(enemy, sprite, base, arch) {
    if (!(enemy.maxHp>0) || !Number.isFinite(enemy.hp) ) return sprite;
    if (enemy.hp>=enemy.maxHp && !INLAYS[organFor(enemy,arch)]) return sprite;
    const band=enemy.hp>=enemy.maxHp?LAST:clamp(Math.ceil(LAST*enemy.hp/enemy.maxHp),0,LAST-1);
    let part=parts.get(sprite);
    if (!part) {part=prepare(enemy,sprite,base,arch); parts.set(sprite,part);}
    let canvas=part.images.get(band);
    if (!canvas) {
        canvas=makeState(part,band);part.images.set(band,canvas);
        if (part.images.size>4) part.images.delete(part.images.keys().next().value);
    }
    return canvas;
}
