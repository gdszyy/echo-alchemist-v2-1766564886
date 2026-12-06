import { RAMPS, INK, UI } from './palette.js';
import { brassButton, rect, img, label } from './hud_kit.js';
import { openCombatRunes } from './hud_hotspots.js';
import { ATTRIBUTE_STYLE, getAttributeIcon } from './icons.js';
import { canCycleCombatAmmo } from '../combat/ammo_magazine.js';
import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';
import { drawFeed } from './emplacement_metal.js';
import { readChamberCycle } from './emplacement_reload.js';
import { mountingRim, drawMountingRim } from './emplacement_rim.js';
import { openLoadInspection } from '../ui/emplacement_inspection.js';
import { openBulletAnatomyModal, getFusionTier } from '../ui/bullet_card.js';

const B = RAMPS.brass, S = RAMPS.slate;
const frameByGame = new WeakMap();

function plate(ctx, points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(Math.round(x), Math.round(y)) : ctx.moveTo(Math.round(x), Math.round(y)));
    ctx.closePath();
    ctx.fill();
}

function rivet(g, x, y) {
    rect(g, x, y, 3, 3, INK);
    rect(g, x, y, 2, 2, B[4]);
    rect(g, x, y, 1, 1, B[6]);
}

function fitText(g, text, maxW) {
    const str = String(text ?? '');
    if (!maxW || maxW <= 0 || g.measureText(str).width <= maxW) return str;
    const ell = '…';
    const ellW = g.measureText(ell).width;
    if (ellW >= maxW) return '';
    let out = str;
    while (out.length > 0 && g.measureText(out).width + ellW > maxW) {
        out = out.slice(0, -1);
    }
    return out + ell;
}

function gaugeLine(g, value, x, y, width, color, size) {
    // [v9 里程碑3] 改用 measureText 精确截断，严禁用 fillText 第 4 参横向压扁汉字成乱码
    g.save();
    g.font = `bold ${size}px sans-serif`;
    g.fillStyle = color;
    g.textBaseline = 'top';
    g.fillText(fitText(g, value, width), x, y);
    g.restore();
}

function shotGauge(g, x, y, w, shot, idle) {
    if (!shot) { label(g, idle, x, y + 2, UI.textSub, { maxWidth: w }); return; }
    const entry = shot.entries.find(e => e.key === shot.appearance.kind) || shot.entries[0];
    const tint = RAMPS[ATTRIBUTE_STYLE[shot.appearance.kind]?.ramp || 'slate'].at(-2);
    // 窄槽（如炮口右侧 curW≈34~48px）避免将「伤 · 1击」误转为「×1」（单发绝不显示 ×1），用原生像素纹章零乱码展示
    const compactStats = w < 52
        ? (shot.beam
            ? `${shot.power}伤·光`
            : (shot.hitsLeft > 1 ? `${shot.power}伤/${shot.hitsLeft}击` : `${shot.power}伤`))
        : shot.compact.stats;
    gaugeLine(g, compactStats, x, y, w, UI.textMain, w >= 50 ? 11 : 10);
    if (w < 54 && entry) {
        img(g, getAttributeIcon(entry.key), x, y + 12);
        const stackVal = Math.max(1, Math.floor(Number(entry.value) || 0));
        gaugeLine(g, `×${stackVal}`, x + 10, y + 13, Math.max(12, w - 10), tint, 9);
    } else {
        const glyph = w >= 57 && entry ? 10 : 0;
        if (glyph) img(g, getAttributeIcon(entry.key), x, y + 13);
        gaugeLine(g, shot.compact.trait, x + glyph, y + 13, Math.max(12, w - glyph), tint, 9);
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
    const onRail = load.live ? load.current : load.next;
    drawFeed(g,mouth,feedEnd,cycle ? (keepWaiting ? cycle.waiting : null) : onRail,scale,cycle?.progress || 0);
    const nextX=left+4, rightX=railX+4;
    const nextY=Math.min(floor-25,by+13), currentY=Math.min(by-10,floor-27);
    const nextW=Math.max(35,gx-nextX-7), curW=Math.max(26,end-rightX-2);
    // Allow for the raised loading lip and the short rail overhang at its uphill end.
    const lipHeight = Math.max(6, Math.round(9 * scale)) + 4;
    const railTop = fy - lipHeight - Math.ceil(Math.abs(feedEnd.y - fy) * 0.03);
    const captionY = railTop - 17;
    rect(g, nextX - 2, captionY - 1, Math.min(nextW,73), 15, S[1]);
    const nextExtra = Math.max(0, (onRail?.count || 1) - 1);
    const nextLabel = nextExtra > 0 ? `下一发 · ×${onRail.count}` : '下一发';
    gaugeLine(g,nextLabel,nextX,captionY,nextW,UI.textMain,10);
    const waiting=cycle && cycle.progress<.8 ? (cycle.fromCore ? cycle.waiting : cycle.progress<.36 ? cycle.incoming : null) : load.next;
    const chambered=cycle && cycle.progress<.86 ? (cycle.progress<.24 ? cycle.outgoing : null) : load.current;
    const shown = load.live || chambered;
    const stateLabel = cycle ? '换弹' : load.live ? '飞行' : load.state;
    const fusionTier = shown?.raw ? getFusionTier(shown.raw) : 0;
    const shownExtra = Math.max(0, (shown?.count || 1) - 1);
    const burst = shownExtra > 0 ? (curW >= 54 ? `·×${shown.count}连` : `×${shown.count}`) : (fusionTier > 0 ? `★${fusionTier}` : '');
    gaugeLine(g, stateLabel + burst, rightX, currentY - 14, curW, B[6], 10);
    shotGauge(g,nextX,nextY,nextW,load.live ? load.current : waiting,cycle?'送弹':load.current?'无候弹':'空');
    shotGauge(g,rightX,currentY,curW,shown,cycle?'开膛':'空膛');
    const canCycle=canCycleCombatAmmo(game);
    const handleX = gx - 25;
    label(g,canCycle?'换弹':(!load.next&&load.current&&!load.live?'末发':''),handleX,nextY+12,canCycle?B[6]:UI.textSub,{size:9});
    const hitY=Math.max(top,fy-6);
    const holes=load.sockets.holes || [];
    const text=holes.filter(h=>h.count).map(h=>
        `${h.def?.name || h.id}，装有${h.count}枚，${h.active?'参与已激活词条':'计入属性共鸣层数'}`).join('。');
    const rotateName=load.rotationTarget && load.current?.payloads[0]===load.rotationTarget
        ? '轮换后，原先的第一枚内芯入膛' : '轮换后，仓内第二枚入膛';
    const displayWidth = game._displayWidth || W;
    const artPerCssX = W / displayWidth;
    const artPerCssY = H / (game._displayHeight || H);
    const gapX = Math.ceil(4 * artPerCssX);
    const gapY = Math.ceil(4 * artPerCssY);
    const runeCenter = Math.round(W / 2);
    const widthForRightNeighbor = 2 * (end - runeCenter - Math.ceil(44 * artPerCssX) - gapX);
    // Resize stores displayWidth rounded to the nearest CSS pixel.
    const minRuneWidth = Math.ceil(56 * W / Math.max(1, displayWidth - 0.5));
    const runeWidth = Math.max(minRuneWidth,
        Math.round(Math.min(72 * artPerCssX, widthForRightNeighbor)));
    const runeHeight = Math.ceil(44 * artPerCssY);
    const runeLeft = runeCenter - Math.floor(runeWidth / 2);
    const runeRight = runeLeft + runeWidth;
    const runeTop = H - Math.ceil(8 * artPerCssY) - runeHeight;
    const glassBottom = runeTop - gapY;
    const glassTop = Math.max(0, Math.min(hitY, glassBottom - runeHeight));
    const rightEdge = runeRight + gapX;
    hot.push({id:'cycleAmmo',x:left,y:hitY,w:runeLeft-gapX-left,h:H-hitY,disabled:!canCycle,
        label:`换弹，${canCycle?rotateName:'此刻无法轮换'}。候弹轨：${shotDescription(onRail)}。仓内 ${load.remaining} 枚`,
        action:()=>game.ui_cycleCombatAmmo()});
    hot.push({id:'chamber',x:rightEdge,y:glassTop,w:Math.max(0,end-rightEdge),h:H-glassTop,
        label:`${stateLabel}，${shotDescription(shown)}。查看炮膛`,action:()=>openBulletAnatomyModal(game, 0) || openLoadInspection(game)});
    let runePlate = null;
    if (game.phase === 'combat') {
        const width = Math.min(runeWidth, Math.round(52 * artPerCssX));
        const height = Math.round(26 * artPerCssY);
        const top = runeTop + Math.floor((runeHeight - height) / 2);
        runePlate = { center: runeCenter, top, width, height };
    }
    hot.push({id:'runes',x:runeLeft,y:runeTop,w:runeWidth,h:runeHeight,
        label:'炼金台，配置符文。'+(text || '尚未镶嵌符文'), action: event => openCombatRunes(game, event)});
    hot.push({id:'chamberGlass',x:runeLeft,y:glassTop,w:runeWidth,h:glassBottom-glassTop,
        label:'查看炮膛，'+shotDescription(load.current),action:()=>openLoadInspection(game)});
    frameByGame.set(game,hot.filter(({ w, h }) => w > 0 && h > 0));
    return {load,rim,holes,cycle,mouth,feedEnd,scale,runePlate};
}

export function paintMountedSockets(g,head) {
    drawMountingRim(g,head.rim,head.holes);
}

export function paintRuneEntry(g, head) {
    if (!head.runePlate) return;
    // @perf-impact: fixed brass plate and text, with no particle or effect allocation.
    const { center, top, width, height } = head.runePlate;
    brassButton(g, center - Math.floor(width / 2), top, width, height, 'normal');
    label(g, '符文', center, top + Math.floor(height / 2), B[6],
        { align: 'center', baseline: 'middle' });
}

export function getEmplacementHotspots(game) { return frameByGame.get(game) || []; }
