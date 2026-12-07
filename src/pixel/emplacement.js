import { RAMPS, INK, UI } from './palette.js';
import { brassButton, rect, label } from './hud_kit.js';
import { openCombatRunes } from './hud_hotspots.js';
import { canCycleCombatAmmo } from '../combat/ammo_magazine.js';
import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';
import { drawFeed } from './emplacement_metal.js';
import { readChamberCycle } from './emplacement_reload.js';
import { mountingRim, drawMountingRim } from './emplacement_rim.js';
import { openLoadInspection } from '../ui/emplacement_inspection.js';
import { openBulletAnatomyModal, computeBulletStarProfile } from '../ui/bullet_card.js';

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

/**
 * [Ver 14.1] 无灰边净光 5 星水平条（彻底清除旧版灰描边，仅保留内凹暗槽 + 纯属性分色填充）。
 * 供兼容回退或离线工具按需调用；现代战斗模式已由底部 #combat-marble-dock 全面接管。
 */
export function drawCanvasStarBar(g, x, y, barW, barH, dim) {
    const slotW = barW / 5;
    const outerR = Math.max(2.6, Math.min(slotW * 0.46, barH * 0.48));
    const innerR = outerR * 0.44;
    const cy = y + barH * 0.5;
    const fillW = Math.max(0, Math.min(barW, (barW * (Number(dim?.fillPercent) || 0)) / 100));
    const segs = Array.isArray(dim?.segments) ? dim.segments : [];

    g.save();
    g.imageSmoothingEnabled = true;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
        traceMiniStarPath(g, x + slotW * (i + 0.5), cy, outerR, innerR);
    }
    g.clip();
    // 内凹深暗槽（零灰边）
    g.fillStyle = '#0a0f1c';
    g.fillRect(x, y, barW, barH);
    if (fillW > 0.2 && segs.length > 0) {
        let cur = 0;
        segs.forEach((seg, idx) => {
            const isLast = idx === segs.length - 1;
            const sw = isLast ? Math.max(0, fillW - cur) : Math.max(0, fillW * seg.ratio);
            if (sw > 0.15) {
                g.fillStyle = seg.color || '#f0e8d4';
                g.fillRect(x + cur, y, sw + (isLast ? 0 : 0.4), barH);
            }
            cur += sw;
        });
    }
    g.restore();
}

/**
 * 仅用于显式开启旧画布底盘回退时的热区构造（默认现代战斗模式绝不生成被 #combat-marble-dock 压住的幽灵热区）。
 */
function _appendLegacyEmplacementHotspots(hot, game, load, opts) {
    const { nextX, nextY, nextGaugeW, panelH, hitY, left, runeLeft, gapX, H, canCycle, rotateName, onRail, waiting } = opts;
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
            label: `查看候补弹详细属性，${shotDescription(load.live ? load.current : waiting)}`,
            action: () => openBulletAnatomyModal(game, nextDetailIdx) || openLoadInspection(game),
        });
    }
    // 保留对 computeBulletStarProfile 的一致引用（仅当回退绘制启用时调用）
    if (opts.drawStarBar && load.current?.raw) {
        const sp = computeBulletStarProfile(load.current.raw);
        if (sp?.dimensions?.[0] && opts.g) {
            drawCanvasStarBar(opts.g, nextX, nextY, Math.max(24, nextGaugeW), 7, sp.dimensions[0]);
        }
    }
}

export function skillDockStart(width) { return Math.round(width * 0.735); }

/**
 * [Ver 14.1] 纯净暗黑炼金黄铜炮台基座绘制：
 * - 彻底清除旧版与 #combat-marble-dock 冲突的候弹画布文字、旧双星条表盘、宽幅拖尾底座与底部符文按钮；
 * - 炮台本体严格约束在安全区 Band 3（cannonRect.bottom <= dockRect.top - 8）之上，干净利落。
 */
export function paintEmplacement(g, game, bx, by) {
    const W = game.canvas.width;
    const H = game.canvas.height;
    const sx = game.pixelLayout?.sx || 1;
    const sy = game.pixelLayout?.sy || 1;
    const scale = Math.max(0.7, Math.min(1.35, W / 300));
    const bearing = Math.max(12, Math.round(30 * sx));
    const padHalfW = bearing + Math.round(9 * scale);
    const pedestalTop = by - bearing + Math.round(4 * scale);
    const pedestalBot = Math.min(H - 4, by + bearing + Math.round(2 * scale));

    const load = readEmplacement(game);
    const cycle = readChamberCycle(game, performance.now());
    const rim = mountingRim(bx, by, bearing, pedestalBot + 2, bearing + Math.round(6 * scale));
    const holes = load.sockets.holes || [];
    const hot = [];

    // 精简对称八角锻铁承台（严格局限在炮台安全区内，绝不下探侵占底部 #combat-marble-dock）
    const chamfer = Math.max(4, Math.round(6 * scale));
    const cradle = [
        [bx - padHalfW + chamfer, pedestalTop],
        [bx + padHalfW - chamfer, pedestalTop],
        [bx + padHalfW, pedestalTop + chamfer],
        [bx + padHalfW, pedestalBot - chamfer],
        [bx + padHalfW - chamfer, pedestalBot],
        [bx - padHalfW + chamfer, pedestalBot],
        [bx - padHalfW, pedestalBot - chamfer],
        [bx - padHalfW, pedestalTop + chamfer],
    ];
    plate(g, cradle, INK);
    plate(g, cradle.map(([x, y]) => [x + (x < bx ? 2 : -2), y + (y < by ? 2 : -2)]), S[2]);
    // 顶部古铜暗线与四角铆钉
    rect(g, bx - padHalfW + chamfer + 2, pedestalBot - 3, Math.max(6, (padHalfW - chamfer - 2) * 2), 2, B[2]);
    rivet(g, bx - padHalfW + 3, pedestalTop + 4);
    rivet(g, bx + padHalfW - 6, pedestalTop + 4);
    rivet(g, bx - padHalfW + 3, pedestalBot - 7);
    rivet(g, bx + padHalfW - 6, pedestalBot - 7);

    // 供弹转接动画锚点紧贴炮座左侧（不跨越底部交互坞）
    const mouth = { x: bx - bearing - Math.round(6 * scale), y: by + Math.round(2 * scale) };
    const feedEnd = { x: bx - 2, y: by + Math.round(bearing * 0.48) };
    if (cycle && cycle.progress < 0.92) {
        const keepWaiting = cycle.fromCore && cycle.waiting?.raw === load.next?.raw;
        drawFeed(g, mouth, feedEnd, keepWaiting ? cycle.waiting : null, scale, cycle.progress || 0);
    }

    const text = holes.filter(h => h.count).map(h =>
        `${h.def?.name || h.id}，装有${h.count}枚，${h.active?'参与已激活词条':'计入属性共鸣层数'}`).join('。');

    if (game?._legacyCanvasEmplacement === true) {
        const rotateName = load.rotationTarget && load.current?.payloads[0] === load.rotationTarget
            ? '轮换后，原先的第一枚内芯入膛' : '轮换后，仓内第二枚入膛';
        const onRail = load.live ? load.current : load.next;
        const waiting = cycle && cycle.progress < 0.8 ? (cycle.fromCore ? cycle.waiting : cycle.progress < 0.36 ? cycle.incoming : null) : load.next;
        _appendLegacyEmplacementHotspots(hot, game, load, {
            g,
            nextX: Math.max(4, bx - padHalfW - 44),
            nextY: pedestalTop,
            nextGaugeW: 40,
            panelH: Math.max(26, pedestalBot - pedestalTop),
            hitY: pedestalTop,
            left: 4,
            runeLeft: bx - bearing,
            gapX: 4,
            H,
            canCycle: canCycleCombatAmmo(game),
            rotateName,
            onRail,
            waiting,
            drawStarBar: false,
        });
    }

    // 仅注册炮台本体中心热区（点击查本发详情；拖拽 >=8px 由 hud_hotspots.js 自动分流给画布瞄准）
    const hitSize = Math.max(24, bearing * 2);
    hot.push({
        id: 'chamberGlass',
        x: Math.round(bx - hitSize / 2),
        y: Math.round(by - hitSize / 2),
        w: hitSize,
        h: hitSize,
        label: `查看本发详细属性，${shotDescription(load.current)}${text ? `。${text}` : ''}`,
        action: () => openBulletAnatomyModal(game, 0) || openLoadInspection(game),
    });

    // 现代战斗模式由 #combat-marble-dock 左侧内嵌「符文」入口接管，炮座下方不再重复绘制符文牌
    const runePlate = null;
    frameByGame.set(game, hot.filter(({ w, h }) => w > 0 && h > 0));
    return { load, rim, holes, cycle, mouth, feedEnd, scale, runePlate, openCombatRunes };
}

export function paintMountedSockets(g, head) {
    drawMountingRim(g, head.rim, head.holes);
}

export function paintRuneEntry(g, head) {
    if (!head || !head.runePlate) return;
    const { center, top, width, height } = head.runePlate;
    brassButton(g, center - Math.floor(width / 2), top, width, height, 'normal');
    label(g, '符文', center, top + Math.floor(height / 2), B[6],
        { align: 'center', baseline: 'middle' });
}

export function getEmplacementHotspots(game) { return frameByGame.get(game) || []; }
