import { INK, RAMPS } from './palette.js';
import { ATTRIBUTE_STYLE } from './icons.js';
import { ammoSprite } from './ammo_token.js';
import { drawCompositeAmmo, extractCompositeProfile, getScatterStackOffsets } from '../render/composite_ammo_visuals.js';

// Axial coordinates make the live round turn with the muzzle. The same metal profile
// in the side feed ends at the bearing, while only the chamber opens toward the board.
function metalAxis(ctx, start, end) {
    const dx = end.x-start.x, dy = end.y-start.y;
    const length = Math.hypot(dx,dy) || 1;
    const nx=-dy/length, ny=dx/length;
    const point = (u,v) => [Math.round(start.x+dx*u+nx*v), Math.round(start.y+dy*u+ny*v)];
    function face(points, color) {
        ctx.fillStyle=color;
        ctx.beginPath();
        points.forEach(([u,v],i)=>i ? ctx.lineTo(...point(u,v)) : ctx.moveTo(...point(u,v)));
        ctx.closePath();
        ctx.fill();
    }
    function band(a,b,lo,hi,color) { face([[a,lo],[b,lo],[b,hi],[a,hi]], color); }
    return {face,band,point,length};
}

const B=RAMPS.brass, S=RAMPS.slate;

function jacket(g, axis, shot, a, b, r) {
    const {face,band,point}=axis;
    const at=n=>a+(b-a)*n;
    const { kind, tier } = shot.appearance;
    const ramp=RAMPS[ATTRIBUTE_STYLE[kind]?.ramp || 'slate'];
    face([[a,-r*.8],[at(.13),-r],[at(.68),-r],[b,0],[at(.68),r],[at(.13),r],[a,r*.8]], INK);
    face([[at(.04),-r*.72],[at(.18),-r*.85],[at(.65),-r*.85],[at(.92),0],[at(.64),r*.78],[at(.05),r*.7]],ramp[3]);
    face([[at(.10),-r*.62],[at(.6),-r*.7],[at(.85),0],[at(.56),-r*.15],[at(.12),-r*.15]],ramp.at(-2));
    band(a,at(.115),-r*.9,r*.9,B[4]);
    band(at(.025),at(.07),-r*.9,r*.9,B[6]);
    for (let i=0; i<tier; i++) {
        const pos = .14 + i*.09;
        band(at(pos),at(pos+.036),-r*.78,-r*.22,ramp.at(-1));
    }
    // [v11.0-M3] 炮膛与供弹轨内绘制复合形态弹体；若含散射属性则以多枚弹体堆叠编队呈现散射层数（不覆盖本体色）
    const [cx, cy] = point(at(.50), 0);
    const [tipX, tipY] = point(at(.85), 0);
    const boreAngle = Math.atan2(tipY - cy, tipX - cx);
    const rawRecipe = shot.raw || shot.payloads?.[0] || {};
    const comp = extractCompositeProfile(rawRecipe);
    const orbR = Math.max(3.6, Math.min(8.5, r * 0.78));
    if (comp.scatter > 0) {
        // 暖古铜散射托箍
        band(at(.26), at(.72), -r * .86, r * .86, 'rgba(217, 119, 6, 0.28)');
        const offsets = getScatterStackOffsets(comp.scatter, orbR);
        const ux = Math.cos(boreAngle), uy = Math.sin(boreAngle);
        const vx = -uy, vy = ux;
        for (const off of offsets) {
            drawCompositeAmmo(g, rawRecipe, {
                x: cx + ux * off.u + vx * off.v,
                y: cy + uy * off.u + vy * off.v,
                radius: Math.max(2.6, orbR * off.scale),
                angle: boreAngle,
                animated: false,
            });
        }
    } else {
        drawCompositeAmmo(g, rawRecipe, {
            x: cx,
            y: cy,
            radius: orbR,
            angle: boreAngle,
            animated: false,
        });
    }
    if (shot.payloads.length) {
        const [ix,iy]=point(at(.65),0);
        g.fillStyle=B[6];g.fillRect(ix,iy,2,2);
    }
}

export function drawFeed(g, mouth, bearing, shot, scale, ram) {
    const ax=metalAxis(g,mouth,bearing);
    const {face,band}=ax;
    const r=Math.max(6,Math.round(9*scale));
    // Suspended open tray. Dark bed and interrupted side rails remain when empty.
    face([[-.03,-r-3],[.81,-r-3],[1,-3],[1,r+2],[.06,r+5],[-.03,r+2]],INK);
    band(0,.94,-r-1,r+1,S[2]);
    band(.04,.92,-r+1,-r+3,B[4]);
    band(.02,.94,r+1,r+4,S[4]);
    band(.02,.94,r+1,r+2,S[6]);
    for(const t of [.04,.12,.79,.86]) band(t,t+.022,-r-1,r+1,S[5]);
    band(-.025,.02,-r-4,r+5,S[4]);
    band(-.02,-.004,-r-4,r+3,S[7]);
    if(shot) jacket(g,ax,shot,.20,.76,r);
    const slide=.09+ram*.16;
    band(slide,slide+.035,-r+1,r+1,B[4]);
    // Feed pawl has a brass hinge and a clear mechanical handle at the intake.
    const handle=ax.point(.03,r+3);
    g.fillStyle=INK;g.fillRect(handle[0]-3,handle[1],6,8);
    g.fillStyle=B[3];g.fillRect(handle[0]-2,handle[1]+1,4,6);
    g.fillStyle=B[5];g.fillRect(handle[0]-4,handle[1]+4,8,3);
}

export function drawChamber(g, bx, by, mx, my, shot, recoil, charging, burstsLeft, cycle) {
    const length=Math.hypot(mx,my)||1;
    const a=metalAxis(g,{x:bx-Math.round(mx/length*recoil),y:by-Math.round(my/length*recoil)},
        {x:bx+mx-Math.round(mx/length*recoil),y:by+my-Math.round(my/length*recoil)});
    const {face,band}=a;
    const r=Math.max(5, Math.min(14,Math.round(length*.19)));
    face([[-.05,-r*.8],[.12,-r-2],[.57,-r-2],[.67,-r*.58],[.79,-r*.58],[.87,-r*.28],[.87,r*.28],
        [.78,r*.60],[.66,r*.60],[.55,r+2],[.12,r+2],[-.05,r*.8]],INK);
    band(.13,.58,-r,r,S[2]);
    band(.08,.6,-r-1,-r+2,S[6]);
    band(.08,.6,r-2,r+1,S[4]);
    band(.12,.48,-r*.7,r*.7,S[0]);
    if(shot && !cycle) jacket(g,a,shot,.15,.60,r*.78);
    // The two locking dogs slide apart perpendicular to the bore before a cartridge can pass.
    const p=cycle?.progress || 0;
    const open=Math.round(r*.9*Math.min(1,p/.13,(1-p)/.14));
    for(const side of [-1,1]) {
        const offset=side*open;
        const lo=(side<0?-r-1:0)+offset, hi=(side<0?0:r+1)+offset;
        band(.02,.11,lo,hi,B[3]);
        band(.04,.07,lo,hi,B[6]);
    }
    band(.58,.68,-r*.72,r*.72,B[3]);
    band(.59,.62,-r*.72,r*.72,B[5]);
    for(const t of [.74,.88,.95]) {
        band(t,t+.035,-r*.46,r*.46,S[6]);
        band(t+.035,t+.06,-r*.46,r*.46,B[2]);
    }
    const count=Math.min(6,burstsLeft || shot?.count || 0);
    for(let i=0;i<count;i++) {
        const t=.13+i*.065;
        band(t,t+.036,r-1,r+1,charging ? RAMPS.cyan[5] : B[5]);
    }
}

function blendPose(a,b,t) {
    t=Math.min(1,Math.max(0,t));
    t=t*t*(3-2*t);
    const mix=(x,y)=>x+(y-x)*t;
    const delta=Math.atan2(Math.sin(b.angle-a.angle),Math.cos(b.angle-a.angle));
    return {x:mix(a.x,b.x),y:mix(a.y,b.y),angle:a.angle+delta*t,l:mix(a.l,b.l),r:mix(a.r,b.r)};
}

function cartridge(g,pose,shot) {
    if(!shot || pose.l<2) return;
    const dx=Math.cos(pose.angle)*pose.l/2, dy=Math.sin(pose.angle)*pose.l/2;
    const a=metalAxis(g,{x:pose.x-dx,y:pose.y-dy},{x:pose.x+dx,y:pose.y+dy});
    if(pose.l>=9) jacket(g,a,shot,0,1,Math.max(2,pose.r));
    else a.band(0,1,-pose.r,pose.r,B[3]);
}

export function drawReloadTransfer(g,head,bx,by,mx,my) {
    const {rim,mouth,feedEnd,cycle,scale}=head;
    const pivot={x:bx+rim.half*.37,y:rim.heel-7};
    // This return box is cast into the front wall. Its black throat remains when loading stops.
    const socket=metalAxis(g,{x:pivot.x-6,y:pivot.y-4},{x:pivot.x+6,y:pivot.y+1});
    socket.band(0,1,-3,3,B[2]); socket.band(.09,.91,-2,2,INK);
    socket.band(.08,.91,2,3,S[5]);
    if(!cycle) return;
    const p=cycle.progress, len=Math.hypot(mx,my)||1;
    const chamber={x:bx+mx*.375,y:by+my*.375,angle:Math.atan2(my,mx),l:len*.45,r:Math.max(5,Math.min(14,Math.round(len*.19)))*.78};
    const dx=feedEnd.x-mouth.x,dy=feedEnd.y-mouth.y;
    const feed={x:mouth.x+dx*.48,y:mouth.y+dy*.48,angle:Math.atan2(dy,dx),l:Math.hypot(dx,dy)*.56,r:Math.max(6,Math.round(9*scale))};
    const breech={...chamber,x:bx-mx*.10,y:by-my*.10};
    const turn={...breech,x:bx+rim.half*.29,y:by+rim.bearing*.50,angle:Math.PI*.57};
    const chute={...turn,x:pivot.x,y:pivot.y,l:1,r:1};
    const departing = p<.14 ? chamber : p<.35 ? blendPose(chamber,breech,(p-.14)/.21)
        : p<.51 ? blendPose(breech,turn,(p-.35)/.16) : blendPose(turn,chute,(p-.51)/.16);
    cartridge(g,departing,cycle.outgoing);
    // If rotation opens a nested shell, its actual inner round starts inside that shell.
    // Otherwise the incoming jacket sits on the visible rail while the outgoing one clears the bore.
    let arriving;
    if(cycle.fromCore) {
        const core={...breech,l:breech.l*.64,r:breech.r*.64};
        if(p>=.31) arriving=blendPose(core,breech,(p-.31)/.26);
    } else {
        arriving=blendPose(feed,breech,(p-.31)/.34);
    }
    if(p>=.65) arriving=blendPose(breech,chamber,(p-.65)/.21);
    if(arriving) cartridge(g,arriving,cycle.incoming);
    // Only once it is safe does the following independent round enter the empty side cradle.
    if(p>.80 && head.load.next && (!cycle.fromCore || cycle.waiting?.raw!==head.load.next.raw)) {
        const magazine={...feed,x:mouth.x,y:mouth.y,l:1,r:1};
        cartridge(g,blendPose(magazine,feed,(p-.80)/.20),head.load.next);
    }
}
