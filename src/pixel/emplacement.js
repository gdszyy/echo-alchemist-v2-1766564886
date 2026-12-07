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
import { openBulletAnatomyModal, getFusionTier, computeBulletStarProfile } from '../ui/bullet_card.js';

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

/**
 * [Ver 13.2] 在战斗底部画布上绘制单条「灰描边 · 连续水平分色 5 星进度条」（与 UI 卡片 100% 同源）
 */
function traceMiniStarPath(g, cx, cy, outerR, innerR) {
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
    }
    g.closePath();
}

function drawCanvasStarBar(g, x, y, barW, barH, dim) {
    const slotW = barW / 5;
    const outerR = Math.max(2.6, Math.min(slotW * 0.46, barH * 0.48));
    const innerR = outerR * 0.44;
    const cy = y + barH * 0.5;
    const fillW = Math.max(0, Math.min(barW, (barW * (Number(dim?.fillPercent) || 0)) / 100));
    const segs = Array.isArray(dim?.segments) ? dim.segments : [];

    g.save();
    g.imageSmoothingEnabled = true;
    // 1. 构建 5 颗星组合裁切路径
    g.save();
    g.beginPath();
    for (let i = 0; i < 5; i++) {
        traceMiniStarPath(g, x + slotW * (i + 0.5), cy, outerR, innerR);
    }
    g.clip();
    // 暗底槽
    g.fillStyle = '#0a1020';
    g.fillRect(x, y, barW, barH);
    // 按属性权重占比左→右连续填充
    if (fillW > 0.2 && segs.length > 0) {
        let cur = 0;
        segs.forEach((seg, idx) => {
            const isLast = idx === segs.length - 1;
            const sw = isLast ? Math.max(0, fillW - cur) : Math.max(0, fillW * seg.ratio);
            if (sw > 0.15) {
                g.fillStyle = seg.color || '#e2e8f0';
                g.fillRect(x + cur, y, sw + (isLast ? 0 : 0.4), barH);
            }
            cur += sw;
        });
    }
    g.restore();

    // 2. 顶层统一中性冷灰细描边（绝不压盖内部鲜明属性色）
    g.strokeStyle = '#8091a8';
    g.lineWidth = 0.85;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < 5; i++) {
        traceMiniStarPath(g, x + slotW * (i + 0.5), cy, outerR, innerR);
    }
    g.stroke();
    g.restore();
}

/**
 * [Ver 13.2] 战斗底部统一四维星条属性面板（替代旧版杂乱「增幅5层+ / ●×6」缩写）：
 * - 清晰内嵌暗石底板 + 灰边 + 顶部伤害/连射/特殊形态短标 + 3 行灰描边水平 5 星进度条（火/道/元）
 * - 点击面板即可直接弹出完整属性解剖弹窗（openBulletAnatomyModal）
 */
function shotGauge(g, x, y, w, h, shot, idle, { showDetailChip = true } = {}) {
    const px = Math.round(x);
    const py = Math.round(y);
    const pw = Math.max(28, Math.round(w));
    const ph = Math.max(26, Math.round(h));

    // 精致内嵌暗石面板底座 + 微高光边框
    rect(g, px, py, pw, ph, '#0a101d');
    g.save();
    g.strokeStyle = shot ? '#475569' : '#263142';
    g.lineWidth = 1;
    g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    g.restore();

    if (!shot) {
        label(g, idle, px + Math.round(pw * 0.5), py + Math.round(ph * 0.5), UI.textSub, { align: 'center', baseline: 'middle', maxWidth: pw - 4, size: 9 });
        return;
    }

    const rawRecipe = shot.projectile || shot.fired || shot.raw || {};
    const sp = computeBulletStarProfile(rawRecipe);
    const innerX = px + 3;
    const innerW = Math.max(20, pw - 6);

    // 顶部一行：清晰伤害/连发/特殊微标 + 宽槽右侧「详」可点提示
    // 窄槽（pw < 52）空间有限，优先无截断展示彩色「伤害×连发」（赤红伤害 + 蔚蓝×连发，杜绝 3… 省略号）
    const spec = sp.specials[0];
    const chipW = (showDetailChip && pw >= 52) ? 14 : 0;
    const statsMaxW = Math.max(20, innerW - chipW - (chipW > 0 ? 2 : 0));
    const fullHeaderStats = shot.beam
        ? `${shot.power}伤·光`
        : (pw >= 64
            ? `${shot.power}伤${shot.count > 1 ? `×${shot.count}` : ''}${spec ? `·${spec.short}` : ''}`
            : `${shot.power}伤${shot.count > 1 ? `×${shot.count}` : ''}`);

    g.save();
    g.font = `bold ${pw >= 58 ? 9 : 8}px sans-serif`;
    const fitsFull = g.measureText(fullHeaderStats).width <= statsMaxW;
    g.restore();

    if (fitsFull) {
        gaugeLine(g, fullHeaderStats, innerX, py + 2, statsMaxW, spec ? (spec.color || UI.textMain) : UI.textMain, pw >= 58 ? 9 : 8);
    } else {
        // 窄右槽紧凑双色直出：赤红伤害数字 + 蔚蓝连发倍率（或青色光束标），零 CJK 挤压、零省略号
        g.save();
        g.textBaseline = 'top';
        g.font = 'bold 8.5px sans-serif';
        const pwrText = shot.count > 1 || shot.beam ? `${shot.power}` : `伤${shot.power}`;
        const pwrColor = spec ? (spec.color || '#fca5a5') : '#fca5a5';
        const suffixText = shot.beam ? '光' : (shot.count > 1 ? `×${shot.count}` : '');
        const suffixColor = shot.beam ? '#67e8f9' : '#60a5fa';
        const totalW = g.measureText(pwrText + suffixText).width;
        const scaleX = totalW > statsMaxW ? Math.max(0.74, statsMaxW / totalW) : 1;
        g.translate(innerX, py + 2);
        if (scaleX < 1) g.scale(scaleX, scaleX);
        g.fillStyle = pwrColor;
        g.fillText(pwrText, 0, 0);
        if (suffixText) {
            const pwMeasured = g.measureText(pwrText).width;
            g.fillStyle = suffixColor;
            g.fillText(suffixText, pwMeasured + 0.5, 0);
        }
        g.restore();
    }

    if (chipW > 0) {
        const cx = px + pw - chipW - 2;
        const cy = py + 2;
        rect(g, cx, cy, chipW, 9, '#1e293b');
        g.save();
        g.strokeStyle = '#94a3b8';
        g.lineWidth = 0.8;
        g.strokeRect(cx + 0.5, cy + 0.5, chipW - 1, 8);
        g.restore();
        label(g, '详', cx + Math.round(chipW * 0.5), cy + 4.5, '#f8fafc', { align: 'center', baseline: 'middle', size: 7 });
    }

    // 下方 3 行：统一灰描边水平分色 5 星进度条（宽槽带清晰缩小火/道/元标签，禁止 fitText 截成省略号；窄槽全宽排布 3 行星条）
    const shortLabels = ['火', '道', '元'];
    const rowTop = py + 13;
    const availH = Math.max(15, ph - 15);
    const rowStep = Math.max(6, Math.floor(availH / 3));
    const barH = Math.max(5.5, Math.min(8.5, rowStep - 0.5));
    const showRowLbl = pw >= 52;
    const lblW = showRowLbl ? 11 : 0;
    const barX = innerX + lblW;
    const barW = Math.max(20, innerW - lblW);

    for (let i = 0; i < 3; i++) {
        const dim = sp.dimensions[i];
        const ry = rowTop + i * rowStep;
        if (showRowLbl) {
            g.save();
            g.translate(innerX, ry + 0.5);
            g.scale(0.82, 0.82);
            g.font = 'bold 8.5px sans-serif';
            g.textBaseline = 'top';
            g.fillStyle = dim && dim.exactStars > 0 ? '#cbd5e1' : '#64748b';
            g.fillText(shortLabels[i], 0, 0);
            g.restore();
        }
        drawCanvasStarBar(g, barX, ry, barW, barH, dim);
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
    const nextX=left+3, rightX=railX+1;
    const panelH = Math.max(33, Math.min(40, floor - (by + 6)));
    const nextY = Math.max(by + 6, floor - panelH - 1);
    const curPanelH = Math.max(33, Math.min(40, floor - (by - 14)));
    const currentY = Math.max(shoulderY + 12, Math.min(by - 12, floor - curPanelH - 2));
    const nextW = Math.max(46, gx - nextX - 6);
    const curW = Math.max(40, end - rightX + 1);
    // Allow for the raised loading lip and the short rail overhang at its uphill end.
    const lipHeight = Math.max(6, Math.round(9 * scale)) + 4;
    const railTop = fy - lipHeight - Math.ceil(Math.abs(feedEnd.y - fy) * 0.03);
    const captionY = railTop - 16;
    rect(g, nextX - 1, captionY - 1, Math.min(nextW + 4, 82), 14, S[1]);
    const nextExtra = Math.max(0, (onRail?.count || 1) - 1);
    const nextLabel = nextExtra > 0 ? `下一发 · ×${onRail.count}` : '下一发';
    gaugeLine(g, nextLabel, nextX + 1, captionY + 1, nextW, UI.textMain, 9.5);
    const waiting=cycle && cycle.progress<.8 ? (cycle.fromCore ? cycle.waiting : cycle.progress<.36 ? cycle.incoming : null) : load.next;
    const chambered=cycle && cycle.progress<.86 ? (cycle.progress<.24 ? cycle.outgoing : null) : load.current;
    const shown = load.live || chambered;
    const stateLabel = cycle ? '换弹' : load.live ? '飞行' : load.state;
    const fusionTier = shown?.raw ? getFusionTier(shown.raw) : 0;
    const shownExtra = Math.max(0, (shown?.count || 1) - 1);
    const burst = curW >= 54
        ? (shownExtra > 0 ? `·×${shown.count}` : (fusionTier > 0 ? `·熔${fusionTier}` : ''))
        : '';
    if (curW < 52 && shown) {
        // 窄右槽：左侧等比缩字绘制「本发」+ 右侧独立「详」微标（保持呼吸间距，绝不贴字或截断）
        g.save();
        g.translate(rightX, currentY - 10.5);
        g.scale(0.84, 0.84);
        g.font = 'bold 9.5px sans-serif';
        g.textBaseline = 'top';
        g.fillStyle = B[6];
        g.fillText(stateLabel, 0, 0);
        g.restore();

        const cx = rightX + curW - 11;
        const cy = currentY - 11;
        rect(g, cx, cy, 11, 9, '#1e293b');
        g.save();
        g.strokeStyle = '#94a3b8';
        g.lineWidth = 0.75;
        g.strokeRect(cx + 0.5, cy + 0.5, 10, 8);
        g.restore();
        label(g, '详', cx + 5.5, cy + 4.5, '#f8fafc', { align: 'center', baseline: 'middle', size: 7 });
    } else {
        gaugeLine(g, stateLabel + burst, rightX, currentY - 11, curW, B[6], 9);
    }

    const canCycle=canCycleCombatAmmo(game);
    const reloadPillW = canCycle ? 22 : 0;
    const nextGaugeW = Math.max(36, nextW - reloadPillW - (canCycle ? 3 : 0));
    shotGauge(g, nextX, nextY, nextGaugeW, panelH, load.live ? load.current : waiting, cycle?'送弹':load.current?'无候弹':'空', { showDetailChip: true });
    shotGauge(g, rightX, currentY, curW, curPanelH, shown, cycle?'开膛':'空膛', { showDetailChip: true });

    if (canCycle) {
        const btnX = nextX + nextGaugeW + 2;
        brassButton(g, btnX, nextY, reloadPillW, panelH, 'normal');
        label(g, '换', btnX + Math.round(reloadPillW * 0.5), nextY + Math.round(panelH * 0.34), B[6], { align: 'center', baseline: 'middle', size: 8.5 });
        label(g, '弹', btnX + Math.round(reloadPillW * 0.5), nextY + Math.round(panelH * 0.68), B[6], { align: 'center', baseline: 'middle', size: 8.5 });
    } else if (!load.next && load.current && !load.live) {
        label(g, '末发', nextX + nextW - 14, captionY + 2, UI.textSub, { size: 8.5 });
    }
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

    // [Ver 13.2b] 左侧互不重叠热区：上方供弹轨+右侧黄铜「换弹」柄 -> cycleAmmo；左下角星条属性面板 -> nextBulletDetail
    const nextDetailIdx = load.live ? 0 : (game.ammoQueue?.length > 1 ? 1 : 0);
    const hasNextDetail = !!(load.live ? load.current : waiting);
    const reloadHitX = hasNextDetail ? (nextX + nextGaugeW + 1) : left;
    const reloadHitW = Math.max(18, runeLeft - gapX - reloadHitX);
    hot.push({
        id: 'cycleAmmo',
        x: reloadHitX,
        y: hasNextDetail ? nextY : hitY,
        w: reloadHitW,
        h: hasNextDetail ? Math.max(panelH, H - nextY) : (H - hitY),
        disabled: !canCycle,
        label: `换弹，${canCycle ? rotateName : '此刻无法轮换'}。候弹轨：${shotDescription(onRail)}。仓内 ${load.remaining} 枚`,
        action: () => game.ui_cycleCombatAmmo(),
    });
    if (hasNextDetail) {
        hot.push({
            id: 'nextBulletDetail',
            x: nextX,
            y: nextY,
            w: nextGaugeW,
            h: panelH,
            label: `查看下一发详细属性，${shotDescription(load.live ? load.current : waiting)}`,
            action: () => openBulletAnatomyModal(game, nextDetailIdx) || openLoadInspection(game),
        });
    }
    hot.push({id:'chamber',x:rightEdge,y:glassTop,w:Math.max(0,end-rightEdge),h:H-glassTop,
        label:`${stateLabel}，${shotDescription(shown)}。查看本发详细属性`,action:()=>openBulletAnatomyModal(game, 0) || openLoadInspection(game)});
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
        label:'查看本发详细属性，'+shotDescription(load.current),action:()=>openBulletAnatomyModal(game, 0) || openLoadInspection(game)});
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
