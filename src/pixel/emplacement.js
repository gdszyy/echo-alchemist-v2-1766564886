import { RAMPS, INK, UI } from './palette.js';
import { rect, img, label } from './hud_kit.js';
import { getIcon, getAttributeIcon, ATTRIBUTE_STYLE } from './icons.js';
import { getPixelTextCanvas } from './pixel_font.js';
import { canCycleCombatAmmo } from '../combat/ammo_magazine.js';
import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';
import { drawFeed } from './emplacement_metal.js';
import { openLoadInspection } from '../ui/emplacement_inspection.js';

const B = RAMPS.brass, S = RAMPS.slate;
const frameByGame = new WeakMap();
const feedByGame = new WeakMap();

function plate(ctx, points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(Math.round(x), Math.round(y)) : ctx.moveTo(Math.round(x), Math.round(y)));
    ctx.closePath();
    ctx.fill();
}

function digits(g, value, x, y, color = UI.textMain) {
    const canvas = getPixelTextCanvas(String(value), { font: '5x7', color, outline: null });
    img(g, canvas, x, y);
    return canvas.width;
}

function rivet(g, x, y) {
    rect(g, x, y, 3, 3, INK);
    rect(g, x, y, 2, 2, B[4]);
    rect(g, x, y, 1, 1, B[6]);
}

function shotGauge(g, x, y, w, shot, idle) {
    if (!shot) { label(g,idle,x,y+2,UI.textSub); return; }
    const big = w>=53;
    img(g,getIcon('sword','slate'),x,y+1);
    const val=getPixelTextCanvas(String(shot.base ?? shot.power),{font:'5x7',color:UI.textMain,outline:null});
    const zoom=big?2:1;
    g.drawImage(val,x+10,y,val.width*zoom,val.height*zoom);
    const start=x+12+val.width*zoom;
    digits(g,`×${shot.count}`,start,y+(big?4:1),B[6]);
    y+=big?5:0;
    let at=x;
    const attrs=shot.entries;
    if (attrs.length<=1) {
        const entry=attrs[0];
        const title=entry?.name || (shot.fired.isMatryoshka?'套娃':'直击');
        const width=label(g,title,x,y+9,entry ? RAMPS[ATTRIBUTE_STYLE[entry.key]?.ramp || 'slate'].at(-2) : UI.textSub,{size:9});
        if(entry) digits(g,entry.value,x+width+1,y+11,UI.textMain);
        return;
    }
    for (let i=0;i<attrs.length;i++) {
        if (at + 15 > x + w - (i<attrs.length-1?6:0)) {
            digits(g,'+',at,y+12,B[5]);
            break;
        }
        img(g,getAttributeIcon(attrs[i].key),at,y+10);
        at+=10+digits(g,attrs[i].value,at+9,y+11,UI.textMain)+2;
    }
}

function socketBlock(g, x, y, cell, sockets) {
    const side=cell*3;
    rect(g,x-2,y-2,side+4,side+4,B[2]);
    rect(g,x-1,y-1,side+2,side+2,S[4]);
    sockets.slots.forEach((slot,i)=>{
        const sx=x+(i%3)*cell, sy=y+Math.floor(i/3)*cell;
        rect(g,sx,sy,cell,cell,slot?.active?B[5]:S[2]);
        rect(g,sx+1,sy+1,cell-2,cell-2,S[0]);
        if (!slot) {
            rect(g,sx+(cell>>1)-1,sy+(cell>>1),3,1,S[3]);
            return;
        }
        const style=ATTRIBUTE_STYLE[slot.def?.element];
        const icon=getIcon(style?.icon || 'question',style?.ramp || 'slate',{outline:false});
        const size=Math.min(9,cell-2);
        g.drawImage(icon,sx+((cell-size)>>1),sy+((cell-size)>>1),size,size);
        // Higher-rarity engravings distinguish two stones with the same element.
        const rarity={rare:1,epic:2,legendary:3}[slot.def?.rarity] || 0;
        if(rarity) rect(g,sx+cell-rarity-2,sy+1,rarity,1,B[5]);
        const levelTicks=Math.min(4,slot.level-1);
        if(levelTicks>0) rect(g,sx+1,sy+cell-2,levelTicks,1,RAMPS.cyan[5]);
    });
}

export function skillDockStart(width) { return Math.round(width*0.735); }

export function paintEmplacement(g, game, bx, by) {
    const W=game.canvas.width, H=game.canvas.height;
    const top=Math.round((game.defeatLineY+4)*game.pixelLayout.sy);
    const end=skillDockStart(W)-4, floor=H-3;
    const scale=Math.max(.7,Math.min(1.4,W/300));
    const left=Math.max(2,Math.round(W*.017));
    const bearing=Math.max(12,Math.round(32*game.pixelLayout.sx));
    const fx=Math.round(bx-W*.34), fy=top+Math.round(9*scale);
    const feedEnd={x:bx-2,y:by+Math.round(bearing*.62)};
    const cell=Math.max(5,Math.min(14,Math.floor((floor-by-5)/3)));
    const gx=bx-Math.floor(1.5*cell), gy=floor-3*cell-2;
    const railX=bx+Math.round(bearing*.90), waist=Math.min(gy+4,by+bearing);
    const load=readEmplacement(game);
    const hot=[];
    // Two separate cast feet support the loading trough and the large central bearing.
    // Their stepped profiles meet under the cradle; board stone remains visible between them.
    const feet=[[left,by+6],[left+6,by+1],[fx-4,by+1],[fx+4,by+5],[bx-bearing-6,by+5],
        [bx-bearing-4,by-9],[bx-bearing+4,by-bearing+3],[bx-bearing+11,by-bearing-2],
        [bx+9,by-bearing-2],[railX,by-11],[end-8,by-11],[end,by-3],
        [end,waist+8],[end-8,waist+14],[railX+1,waist+14],[railX-4,floor],
        [gx-3,floor],[gx-8,floor-7],[fx+8,floor-7],[fx+4,floor-1],[left+5,floor-1],[left,floor-7]];
    plate(g,feet,INK);
    plate(g,feet.map(([x,y])=>[x+(x<bx?2:-2),y-2]),S[3]);
    plate(g,[[left+3,by+9],[fx,by+4],[gx-4,by+12],[gx-7,floor-10],[left+4,floor-6]],S[1]);
    plate(g,[[railX,by-8],[end-9,by-8],[end-3,by-2],[end-3,waist+7],[end-8,waist+10],[railX,waist+9]],S[1]);
    rect(g,left+5,floor-6,Math.max(4,fx-left-4),2,B[2]);
    for(const x of [left+4,fx+5,railX+2,end-8]) rivet(g,x,x<gx?floor-9:by-8);
    // Recessed grooves make the lower cheek physically continuous with the bearing.
    for(let i=0;i<4;i++) rect(g,bx-bearing-8+i*4,by+8,2,Math.max(3,gy-by-3),S[0]);
    const now=performance.now(), old=feedByGame.get(game);
    const incoming=load.current?.raw;
    const changed=incoming && old?.current && incoming!==old.current;
    const since=changed ? now : old?.since ?? -Infinity;
    feedByGame.set(game,{current:incoming,since});
    const ram=now-since<190 ? Math.sin((now-since)/190*Math.PI) : 0;
    drawFeed(g,{x:fx,y:fy},feedEnd,load.next,scale,ram);
    const nextX=left+4, rightX=railX+4;
    const nextY=Math.min(floor-25,by+13), currentY=Math.max(top+13,Math.min(by+5,floor-27));
    const nextW=Math.max(35,gx-nextX-7), curW=Math.max(26,end-rightX-2);
    // Allow for the raised loading lip and the short rail overhang at its uphill end.
    const lipHeight = Math.max(6, Math.round(9 * scale)) + 4;
    const railTop = fy - lipHeight - Math.ceil(Math.abs(feedEnd.y - fy) * 0.03);
    const captionY = railTop - 17;
    rect(g, nextX - 2, captionY - 1, 40, 15, S[1]);
    label(g, '下一发', nextX, captionY, UI.textMain);
    label(g,load.state,rightX,by-10,B[6]);
    shotGauge(g,nextX,nextY,nextW,load.next,load.current?'无候弹':'空');
    shotGauge(g,rightX,currentY,curW,load.current,'空膛');
    const canCycle=canCycleCombatAmmo(game);
    const handleX=gx-34;
    label(g,canCycle?'换弹':(!load.next&&load.current?'末发':''),handleX,nextY+2,canCycle?B[6]:UI.textSub);
    const runeTabX=gx-12;
    img(g,getIcon('runestone','brass'),runeTabX,gy+cell*2);
    const hitY=Math.max(top,fy-6);
    const split=bx-Math.round(bearing*.8);
    const text=load.sockets.slots.map((s,i)=>s?`${Math.floor(i/3)+1}行${i%3+1}列 ${s.def?.name || s.id} ${s.level}级${s.active?' 已激活词条':''}`:'').filter(Boolean).join('，');
    const rotateName=load.current?.payloads.length?'解开这组并将第二枚移入弹膛':'轮换弹仓';
    const minTouch=Math.ceil(44/(game.pixelLayout.cssPerArtPx || 1));
    hot.push({id:'cycleAmmo',x:left,y:hitY,w:split-left-2,h:H-hitY,disabled:!canCycle,
        label:`换弹，${rotateName}。下一次独立发射：${shotDescription(load.next)}。仓内 ${load.remaining} 枚`,action:()=>game.ui_cycleCombatAmmo()});
    hot.push({id:'chamber',x:Math.max(split, gx+cell*3+4),y:hitY,w:Math.max(minTouch,end-gx-cell*3-3),h:H-hitY,
        label:`${load.state}，${shotDescription(load.current)}。查看炮膛`,action:()=>openLoadInspection(game)});
    // Fore and aft surfaces of one device are distinct physical controls.
    const socketWidth=Math.max(cell*3+4,minTouch);
    const socketLeft=bx-Math.floor(socketWidth/2);
    hot[0].w=Math.min(hot[0].w,socketLeft-hot[0].x);
    const socketTop = Math.min(gy - 2, H - minTouch);
    const glassTop = Math.min(hitY, socketTop - minTouch);
    hot.push({id:'runes',x:socketLeft,y:socketTop,w:socketWidth,h:H-socketTop,
        label:'设置基座符文，'+(text || '九格全空'),action:()=>game.ui_openRuneLauncher()});
    // Additional focus-equivalent body target directly on the glass is kept clear of the aimed board.
    hot.push({id:'chamberGlass',x:socketLeft,y:glassTop,w:socketWidth,h:socketTop-glassTop,
        label:'查看炮膛，'+shotDescription(load.current),action:()=>openLoadInspection(game)});
    frameByGame.set(game,hot);
    return {load,gx,gy,cell};
}

export function paintMountedSockets(g,head) {
    const {gx,gy,cell,load}=head;
    const w=3*cell, h=w;
    plate(g,[[gx-6,gy-1],[gx-1,gy-6],[gx+w,gy-6],[gx+w+5,gy-1],[gx+w+5,gy+h],[gx+w+1,gy+h+3],[gx-2,gy+h+3],[gx-6,gy+h-2]],INK);
    plate(g,[[gx-5,gy],[gx,gy-5],[gx+w,gy-5],[gx+w+4,gy],[gx+w+3,gy+h],[gx-4,gy+h]],S[4]);
    rect(g,gx+2,gy-4,w-4,2,B[4]);
    socketBlock(g,gx,gy,cell,load.sockets);
}

export function getEmplacementHotspots(game) { return frameByGame.get(game) || []; }
