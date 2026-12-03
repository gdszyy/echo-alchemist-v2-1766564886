import { RAMPS, INK, UI } from './palette.js';
import { rect, img, label } from './hud_kit.js';
import { getIcon, getAttributeIcon, ATTRIBUTE_STYLE } from './icons.js';
import { getPixelTextCanvas } from './pixel_font.js';
import { canCycleCombatAmmo } from '../combat/ammo_magazine.js';
import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';
import { drawFeed } from './emplacement_metal.js';
import { readChamberCycle } from './emplacement_reload.js';
import { mountingRim, drawMountingRim } from './emplacement_rim.js';
import { openLoadInspection } from '../ui/emplacement_inspection.js';

const B = RAMPS.brass, S = RAMPS.slate;
const frameByGame = new WeakMap();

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
    const minTouch=Math.ceil(44/(game.pixelLayout.cssPerArtPx || 1));
    const rim=mountingRim(bx,by,bearing,floor,Math.max(bearing,end-bx-minTouch-5));
    const gx=bx-rim.half, gy=rim.shoulder;
    const railX=bx+Math.round(bearing*.90), waist=Math.min(gy+4,by+bearing);
    const shoulderY=by-28;
    const load=readEmplacement(game);
    const hot=[];
    // Two separate cast feet support the loading trough and the large central bearing.
    // Their stepped profiles meet under the cradle; board stone remains visible between them.
    const feet=[[left,by+6],[left+6,by+1],[fx-4,by+1],[fx+4,by+5],[bx-bearing-6,by+5],
        [bx-bearing-4,by-9],[bx-bearing+4,by-bearing+3],[bx-bearing+11,by-bearing-2],
        [bx+9,by-bearing-2],[railX,shoulderY],[end-8,shoulderY],[end,shoulderY+8],
        [end,waist+8],[end-8,waist+14],[railX+1,waist+14],[railX-4,floor],
        [gx-3,floor],[gx-8,floor-7],[fx+8,floor-7],[fx+4,floor-1],[left+5,floor-1],[left,floor-7]];
    plate(g,feet,INK);
    plate(g,feet.map(([x,y])=>[x+(x<bx?2:-2),y-2]),S[3]);
    plate(g,[[left+3,by+9],[fx,by+4],[gx-4,by+12],[gx-7,floor-10],[left+4,floor-6]],S[1]);
    plate(g,[[railX,shoulderY+3],[end-9,shoulderY+3],[end-3,shoulderY+9],[end-3,waist+7],[end-8,waist+10],[railX,waist+9]],S[1]);
    rect(g,left+5,floor-6,Math.max(4,fx-left-4),2,B[2]);
    for(const x of [left+4,fx+5,railX+2,end-8]) rivet(g,x,x<gx?floor-9:shoulderY);
    // Recessed grooves make the lower cheek physically continuous with the bearing.
    for(let i=0;i<4;i++) rect(g,bx-bearing-8+i*4,by+8,2,Math.max(3,gy-by-3),S[0]);
    const cycle=readChamberCycle(game,performance.now());
    const mouth={x:fx,y:fy};
    const keepWaiting=cycle?.fromCore && cycle.waiting?.raw===load.next?.raw;
    drawFeed(g,mouth,feedEnd,cycle ? (keepWaiting ? cycle.waiting : null) : load.next,scale,cycle?.progress || 0);
    const nextX=left+4, rightX=railX+4;
    const nextY=Math.min(floor-25,by+13), currentY=Math.min(by-10,floor-27);
    const nextW=Math.max(35,gx-nextX-7), curW=Math.max(26,end-rightX-2);
    // Allow for the raised loading lip and the short rail overhang at its uphill end.
    const lipHeight = Math.max(6, Math.round(9 * scale)) + 4;
    const railTop = fy - lipHeight - Math.ceil(Math.abs(feedEnd.y - fy) * 0.03);
    const captionY = railTop - 17;
    rect(g, nextX - 2, captionY - 1, 40, 15, S[1]);
    label(g, '下一发', nextX, captionY, UI.textMain);
    const waiting=cycle && cycle.progress<.8 ? (cycle.fromCore ? cycle.waiting : cycle.progress<.36 ? cycle.incoming : null) : load.next;
    const chambered=cycle && cycle.progress<.86 ? (cycle.progress<.24 ? cycle.outgoing : null) : load.current;
    label(g,cycle?'换弹中':load.state,rightX,currentY-15,B[6]);
    shotGauge(g,nextX,nextY,nextW,waiting,cycle?'送弹':load.current?'无候弹':'空');
    shotGauge(g,rightX,currentY,curW,chambered,cycle?'开膛':'空膛');
    const canCycle=canCycleCombatAmmo(game);
    const handleX=gx-32;
    label(g,canCycle?'换弹':(!load.next&&load.current?'末发':''),handleX,nextY+2,canCycle?B[6]:UI.textSub);
    const hitY=Math.max(top,fy-6);
    const holes=load.sockets.holes || [];
    const text=holes.filter(h=>h.count).map(h=>
        `${h.def?.name || h.id}，装有${h.count}枚，${h.active?'参与已激活词条':'计入属性共鸣层数'}`).join('。');
    const rotateName=load.rotationTarget && load.current?.payloads[0]===load.rotationTarget
        ? '轮换后，原先的第一枚内芯入膛' : '轮换后，仓内第二枚入膛';
    const socketLeft=bx-rim.half-5, socketRight=bx+rim.half+5;
    const socketTop=Math.min(gy-5,H-minTouch);
    const glassTop=Math.min(hitY,socketTop-minTouch);
    const rightEdge=Math.min(end-minTouch,socketRight);
    hot.push({id:'cycleAmmo',x:left,y:hitY,w:socketLeft-left,h:H-hitY,disabled:!canCycle,
        label:`换弹，${canCycle?rotateName:'此刻无法轮换'}。候弹轨：${shotDescription(load.next)}。仓内 ${load.remaining} 枚`,
        action:()=>game.ui_cycleCombatAmmo()});
    hot.push({id:'chamber',x:rightEdge,y:glassTop,w:end-rightEdge,h:H-glassTop,
        label:`${load.state}，${shotDescription(load.current)}。查看炮膛`,action:()=>openLoadInspection(game)});
    if (!document.body.classList.contains('pc-mode')) {
        label(g, '符文', bx, H - 14, B[6], { align: 'center', outline: true });
    }
    hot.push({id:'runes',x:socketLeft,y:socketTop,w:socketRight-socketLeft,h:H-socketTop,
        label:'炼金台，配置符文。'+(text || '尚未镶嵌符文'),action:()=>game.ui_openRuneLauncher()});
    hot.push({id:'chamberGlass',x:socketLeft,y:glassTop,w:rightEdge-socketLeft,h:socketTop-glassTop,
        label:'查看炮膛，'+shotDescription(load.current),action:()=>openLoadInspection(game)});
    frameByGame.set(game,hot);
    return {load,rim,holes,cycle,mouth,feedEnd,scale};
}

export function paintMountedSockets(g,head) {
    drawMountingRim(g,head.rim,head.holes);
}

export function getEmplacementHotspots(game) { return frameByGame.get(game) || []; }
