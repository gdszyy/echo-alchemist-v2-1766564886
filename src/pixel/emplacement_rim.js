import { RAMPS, INK } from './palette.js';
import { ATTRIBUTE_STYLE } from './icons.js';

const S = RAMPS.slate, B = RAMPS.brass;
const rimSprites = new WeakMap();

function polygon(g, pts, color) {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x,y],i)=>i ? g.lineTo(Math.round(x),Math.round(y)) : g.moveTo(Math.round(x),Math.round(y)));
    g.closePath();
    g.fill();
}

export function mountingRim(bx, by, bearing, floor, maxHalf) {
    const half = Math.round(Math.min(maxHalf, bearing*1.75));
    const heel = Math.round(Math.min(floor-6, by+bearing*1.58));
    const shoulder = by+Math.round(bearing*.54);
    // The open top leaves the magazine feed and rotating chamber clear. Both ends bolt into the side wings.
    const path = [[bx-half,shoulder], [bx-half,heel-9], [bx-half+9,heel],
        [bx+half-9,heel], [bx+half,heel-9], [bx+half,shoulder]];
    const lengths = path.slice(1).map(([x,y],i)=>Math.hypot(x-path[i][0],y-path[i][1]));
    const length = lengths.reduce((sum,v)=>sum+v,0);
    return {bx,by,bearing,half,heel,shoulder,path,lengths,length};
}

function pointOnRim(rim, distance) {
    let i=0;
    while (i<rim.lengths.length-1 && distance>rim.lengths[i]) distance-=rim.lengths[i++];
    const [ax,ay]=rim.path[i], [bx,by]=rim.path[i+1];
    const t=distance/(rim.lengths[i]||1);
    return [Math.round(ax+(bx-ax)*t),Math.round(ay+(by-ay)*t)];
}

function seam(g, path, thickness, color) {
    g.strokeStyle=color; g.lineWidth=thickness;
    g.lineJoin='bevel'; g.lineCap='butt';
    g.beginPath(); path.forEach(([x,y],i)=>i ? g.lineTo(x,y) : g.moveTo(x,y)); g.stroke();
}

function paintRim(g, rim, holes) {
    const {bx,by,bearing,half,heel,shoulder,path,length}=rim;
    const throat=by+Math.round(bearing*.33);
    // A cast apron joins the two side feet under the pivot, visibly continuous even with every socket dark.
    polygon(g,[[bx-half-4,shoulder-4],[bx-half+8,shoulder-4],[bx-8,throat+8],
        [bx+8,throat+8],[bx+half-8,shoulder-4],[bx+half+4,shoulder-4],
        [bx+half+4,heel-8],[bx+half-8,heel+4],[bx-half+8,heel+4],[bx-half-4,heel-8]],INK);
    polygon(g,[[bx-half,shoulder],[bx-half+7,shoulder-1],[bx-7,throat+11],
        [bx+7,throat+11],[bx+half-7,shoulder-1],[bx+half,shoulder],
        [bx+half,heel-9],[bx+half-9,heel],[bx-half+9,heel],[bx-half,heel-9]],S[2]);
    // These low ribs cross the apron between the bolt bosses; the sockets pierce the outer wall.
    for (const side of [-1,1]) {
        const x=bx+side*half;
        polygon(g,[[x,shoulder],[x-side*5,shoulder],[bx+side*11,heel-5],[bx+side*18,heel-5]],S[3]);
        polygon(g,[[x,shoulder],[x-side*2,shoulder],[bx+side*13,heel-5],[bx+side*16,heel-5]],S[4]);
    }
    const pitch=holes.length?length/(holes.length-1):8;
    const r=Math.max(2, Math.min(5, Math.floor((pitch-1)/2)));
    g.save();
    seam(g,path,2*r+5,INK);
    seam(g,path,2*r+3,S[4]);
    seam(g,path,2*r+1,B[2]);
    seam(g,path,2*r-1,S[2]);
    g.restore();
    holes.forEach((hole,i)=>{
        const [x,y]=pointOnRim(rim,i*pitch);
        const cut=(d,fill)=>polygon(g,[[x-d+1,y-d],[x+d-1,y-d],[x+d,y-d+1],[x+d,y+d-1],
            [x+d-1,y+d],[x-d+1,y+d],[x-d,y+d-1],[x-d,y-d+1]],fill);
        cut(r,S[3]); cut(Math.max(1,r-1),INK);
        if (!hole.active) {
            g.fillStyle=hole.count ? S[2] : S[0];
            g.fillRect(x-1,y-1,2,2);
            return;
        }
        const ramp=RAMPS[ATTRIBUTE_STYLE[hole.def?.element]?.ramp || 'cyan'];
        cut(r+1,S[3]);
        cut(r,ramp[3]);
        cut(Math.max(1,r-1),ramp.at(-2));
        g.fillStyle=ramp.at(-1); g.fillRect(x-1,y-1,2,2);
    });
}

export function drawMountingRim(g,rim,holes) {
    // The weapon can shake in screen space while the bolted frame and its rune layout stay identical.
    const x=rim.bx-rim.half-8, y=rim.shoulder-8;
    const width=rim.half*2+17,height=rim.heel-rim.shoulder+17;
    let sprite=rimSprites.get(holes);
    if(!sprite || sprite.width!==width || sprite.height!==height || sprite.bearing!==rim.bearing) {
        const cv=document.createElement('canvas');
        cv.width=width;cv.height=height;
        const ink=cv.getContext('2d');
        ink.translate(-x,-y);
        paintRim(ink,rim,holes);
        sprite={width,height,bearing:rim.bearing,canvas:cv};
        rimSprites.set(holes,sprite);
    }
    g.drawImage(sprite.canvas,x,y);
}
