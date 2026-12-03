import { INK, RAMPS } from './palette.js';
import { getIcon, getAttributeIcon, ATTRIBUTE_STYLE } from './icons.js';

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
    const key=shot.entries[0]?.key;
    const ramp=RAMPS[ATTRIBUTE_STYLE[key || 'damage']?.ramp || 'slate'];
    face([[a,-r*.8],[at(.13),-r],[at(.68),-r],[b,0],[at(.68),r],[at(.13),r],[a,r*.8]], INK);
    face([[at(.04),-r*.72],[at(.18),-r*.85],[at(.65),-r*.85],[at(.92),0],[at(.64),r*.78],[at(.05),r*.7]],ramp[3]);
    face([[at(.10),-r*.62],[at(.6),-r*.7],[at(.85),0],[at(.56),-r*.15],[at(.12),-r*.15]],ramp.at(-2));
    band(a,at(.115),-r*.9,r*.9,B[4]);
    band(at(.025),at(.07),-r*.9,r*.9,B[6]);
    const [cx,cy]=point(at(.44),0);
    const icon=shot.fired.isMatryoshka?getIcon('nested','arcane'):key?getAttributeIcon(key):getIcon('hex','slate');
    g.drawImage(icon,cx-4,cy-4);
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

export function drawChamber(g, bx, by, mx, my, shot, recoil, charging, burstsLeft) {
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
    if(shot) jacket(g,a,shot,.15,.60,r*.78);
    band(.02,.11,-r-1,r+1,B[3]);
    band(.04,.07,-r-1,r+1,B[6]);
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
