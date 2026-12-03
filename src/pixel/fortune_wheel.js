/** The dial and its pointer use the very angles used for settlement. */
import { Raster } from './raster.js';
import { INK, RAMPS } from './palette.js';
import { ATTRIBUTE_STYLE, getAttributeIcon, getIcon } from './icons.js';
import { getPixelTextCanvas } from './pixel_font.js';
import { toBuffer } from './blit.js';

const R = 48;
const TAU = Math.PI * 2;
const wheels = new WeakMap();
const MULTIPLIER_RAMP = {0:'slate',1:'ice',2:'mint',3:'arcane',5:'brass'};
let rim;
function mount() {
    if (rim) return rim;
    const r = new Raster(115,115), c = 57;
    const B = RAMPS.brass, S = RAMPS.slate;
    const polygon = radius => Array.from({length:12}, (_,i) => [
        Math.round(c + Math.cos((i+.5)*TAU/12)*radius),
        Math.round(c + Math.sin((i+.5)*TAU/12)*radius)
    ]);
    r.poly(polygon(58), INK); r.poly(polygon(56), B[2]);
    r.poly(polygon(55), B[4]); r.poly(polygon(53), S[2]);
    r.ring(c,c,49,B[5],2);
    for (let i=0;i<12;i++) {
        const a=i*TAU/12, x=Math.round(c+52*Math.cos(a)), y=Math.round(c+52*Math.sin(a));
        r.rect(x-2,y-2,5,5,INK); r.rect(x-1,y-1,3,3,B[3]); r.rect(x-1,y-1,2,1,B[6]);
    }
    rim=r.toCanvas(); return rim;
}

function buildDial(slices) {
    let canvas=wheels.get(slices);
    if (canvas) return canvas;
    const r=new Raster(2*R+1,2*R+1);
    const colors=slices.map(s=>RAMPS[ATTRIBUTE_STYLE[s.type]?.ramp || MULTIPLIER_RAMP[s.multiplier] || 'slate']);
    for(let y=-R;y<=R;y++) for(let x=-R;x<=R;x++) {
        const distance=x*x+y*y;
        if (distance>R*R) continue;
        const angle=(Math.atan2(y,x)+TAU)%TAU;
        const i=slices.findIndex(s=>angle>=s.startAngle && angle<s.endAngle);
        const tones=colors[i] || RAMPS.slate;
        const band=distance>(R-4)**2 ? 4 : distance<(R*.47)**2 ? 1 : 2;
        r.set(R+x,R+y,tones[band]);
    }
    if(slices.length>1) for(const s of slices) {
        r.line(R,R,R+Math.round(Math.cos(s.startAngle)*R),R+Math.round(Math.sin(s.startAngle)*R),INK);
    }
    canvas=r.toCanvas(); wheels.set(slices,canvas); return canvas;
}

// @perf-impact: the mount is shared and each spin bakes one 97×97 dial, independent of frame rate.
export function drawFortuneDial(ctx,wheel,compact=false) {
    const pos=compact ? wheel : wheel.pos;
    const center=toBuffer(ctx,pos.x,pos.y);
    const r=Math.max(12,Math.round(wheel.radius*center.s)), outside=Math.round(r*57/R);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.imageSmoothingEnabled=false;
    if (!compact) {
        ctx.fillStyle='rgba(5,8,16,.78)'; ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    } else if (wheel.cooldown>0 && !wheel.spinning && wheel.resultTimer<=0) ctx.globalAlpha*=.65;
    ctx.translate(Math.round(center.x),Math.round(center.y));
    ctx.drawImage(mount(),-outside,-outside,outside*2+1,outside*2+1);
    ctx.save(); ctx.rotate(wheel.angle);
    ctx.drawImage(buildDial(wheel.slices),-r,-r,2*r+1,2*r+1);
    ctx.restore();
    const active=wheel.getCurrentSlice();
    for(const slice of wheel.slices) {
        const angle=wheel.angle+(slice.startAngle+slice.endAngle)/2;
        const x=Math.round(Math.cos(angle)*r*.68), y=Math.round(Math.sin(angle)*r*.68);
        if (compact) {
            ctx.fillStyle=RAMPS.brass[6]; ctx.font='10px monospace'; ctx.textAlign='center'; ctx.textBaseline='middle';
            ctx.fillText(slice.label,x,y); continue;
        }
        const icon=getAttributeIcon(slice.type), k=r>=80?2:1;
        if(icon) ctx.drawImage(icon,x-Math.floor(icon.width*k/2),y-icon.height*k,icon.width*k,icon.height*k);
        if(slice.endAngle-slice.startAngle>.4) {
            const label=getPixelTextCanvas(slice.multiplierLabel || ('+'+slice.rewardCount),{font:'5x7',color:RAMPS.brass[6],outline:INK});
            ctx.drawImage(label,x-(label.width>>1),y+1);
        }
    }
    const size=Math.max(7,Math.round(r*.18));
    ctx.fillStyle=INK; ctx.fillRect(-size,-size,size*2+1,size*2+1);
    ctx.fillStyle=RAMPS.brass[2]; ctx.fillRect(-size+2,-size+2,size*2-3,size*2-3);
    const hub=(!compact && active && wheel.velocity<.1 ? getAttributeIcon(active.type) : getIcon('gear','brass'));
    if(hub) ctx.drawImage(hub,-(hub.width>>1),-(hub.height>>1));
    if (compact && wheel.resultTimer>0) {
        const label=wheel.resultMultiplier ? '×'+wheel.resultMultiplier : '空';
        ctx.fillStyle=INK; ctx.fillRect(-12,-r-22,24,13);
        ctx.fillStyle=RAMPS.brass[6]; ctx.font='12px monospace'; ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.fillText(label,0,-r-16);
    }
    ctx.fillStyle=RAMPS.blood[4];
    for(let i=0;i<7;i++) ctx.fillRect(i-6,-r-6+i,13-2*i,1);
    ctx.fillStyle=RAMPS.brass[6]; ctx.fillRect(-1,-r-5,3,2);
    ctx.restore();
}

const ghosts = new Map();
export function drawGhostPeg(ctx,peg) {
    const key=ATTRIBUTE_STYLE[peg.type]?.ramp || 'arcane';
    if (!ghosts.has(key)) {
        const body=new Raster(15,15);
        body.poly([[7,1],[12,7],[7,13],[2,7]],RAMPS.arcane[2]);
        body.line(7,1,2,7,RAMPS.arcane[4]); body.line(2,7,7,13,RAMPS.arcane[3]);
        body.line(5,7,7,4,RAMPS[key].at(-1)); body.set(8,7,RAMPS[key][4]);
        for (let y=2;y<13;y++) for(let x=2;x<13;x++) if ((x+y)%3===0) body.clear(x,y);
        ghosts.set(key,body.toCanvas());
    }
    const p=toBuffer(ctx,peg.pos.x,peg.pos.y), size=Math.max(6,Math.round(peg.radius*p.s*3));
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.imageSmoothingEnabled=false;
    ctx.globalAlpha*=Math.max(0,peg.life/peg.maxLife);
    ctx.drawImage(ghosts.get(key),Math.round(p.x-size/2),Math.round(p.y-size/2),size,size);
    ctx.restore();
}
