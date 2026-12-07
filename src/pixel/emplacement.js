import { RAMPS, INK, UI } from './palette.js';
import { brassButton, rect, label } from './hud_kit.js';
import { openCombatRunes } from './hud_hotspots.js';
import { canCycleCombatAmmo } from '../combat/ammo_magazine.js';
import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';
import { drawFeed } from './emplacement_metal.js';
import { readChamberCycle, readMechSwapAnim } from './emplacement_reload.js';
import { mountingRim, drawMountingRim } from './emplacement_rim.js';
import { openLoadInspection } from '../ui/emplacement_inspection.js';
import { openBulletAnatomyModal, computeBulletStarProfile } from '../ui/bullet_card.js';
import { getExtraMulticast, isSingleShotLockedRecipe } from '../utils/ammo_readability.js';
import { getCombatPlayfieldMetrics } from '../utils/emitter_geometry.js';
import {
    drawCompositeAmmo,
    extractCompositeProfile,
    COMPOSITE_COLORS,
} from '../render/composite_ammo_visuals.js';
import { resolveMarbleTier } from '../render/marble_craft_renderer.js';

const B = RAMPS.brass, S = RAMPS.slate;
const frameByGame = new WeakMap();

// 标准 7 段液晶数字真值表：[a(顶), b(右上), c(右下), d(底), e(左下), f(左上), g(中)]
const SEVEN_SEG_MAP = Object.freeze({
    '0': [1, 1, 1, 1, 1, 1, 0],
    '1': [0, 1, 1, 0, 0, 0, 0],
    '2': [1, 1, 0, 1, 1, 0, 1],
    '3': [1, 1, 1, 1, 0, 0, 1],
    '4': [0, 1, 1, 0, 0, 1, 1],
    '5': [1, 0, 1, 1, 0, 1, 1],
    '6': [1, 0, 1, 1, 1, 1, 1],
    '7': [1, 1, 1, 0, 0, 0, 0],
    '8': [1, 1, 1, 1, 1, 1, 1],
    '9': [1, 1, 1, 1, 0, 1, 1],
    '-': [0, 0, 0, 0, 0, 0, 1],
});

/**
 * [Ver 15.1] 统一炮膛/弹匣 7 段 LCD 连射总发数口径：
 * - 空槽返回 0（显示 `--`）
 * - 强制单发（原生风弹/飞剑）返回 1
 * - 常规及超凡精炼弹药严格返回 `1 + extraMulticast`
 */
export function computeCannonLcdShotCount(recipe) {
    if (!recipe || typeof recipe !== 'object') return 0;
    if (isSingleShotLockedRecipe(recipe)) return 1;
    return 1 + getExtraMulticast(recipe, { respectSingleLock: true });
}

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

function _resolveBreechAuraColor(recipe) {
    if (!recipe) return '#64748b';
    const p = extractCompositeProfile(recipe);
    if (p.maxRefineRank > 0) return COMPOSITE_COLORS.refineGold || '#fbbf24';
    if (p.pyro > 0) return COMPOSITE_COLORS.pyro || '#fb923c';
    if (p.cryo > 0) return COMPOSITE_COLORS.cryo || '#67e8f9';
    if (p.lightning > 0) return COMPOSITE_COLORS.lightning || '#facc15';
    if (p.venom > 0) return COMPOSITE_COLORS.venom || '#4ade80';
    if (p.isLaser) return COMPOSITE_COLORS.laser || '#38bdf8';
    if (p.wind > 0) return COMPOSITE_COLORS.wind || '#2dd4bf';
    if (p.flyingSword > 0) return COMPOSITE_COLORS.flyingSwordAura || '#38bdf8';
    if (p.explosive > 0) return COMPOSITE_COLORS.explosive || '#f97316';
    if (p.pierce > 0) return COMPOSITE_COLORS.pierce || '#a855f7';
    if (p.scatter > 0) return COMPOSITE_COLORS.scatter || '#f59e0b';
    if (p.bounce > 0) return COMPOSITE_COLORS.bounce || '#f472b6';
    if (p.damageLevel > 0) return COMPOSITE_COLORS.damage || '#ef4444';
    return '#94a3b8';
}

function _quadBezierPoint(p0, p1, p2, t) {
    const u = 1 - t;
    return {
        x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
        y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    };
}

/**
 * [Ver 15.1] 绘制复古暗黑炼金黄铜啮合齿轮（带齿廓、铜环倒角与中心铆轴）
 */
export function drawBrassGear(g, cx, cy, radius, teeth = 8, angleRad = 0, opts = {}) {
    const r = Math.max(3, Number(radius) || 6);
    const toothCount = Math.max(5, Math.floor(Number(teeth) || 8));
    const innerR = r * 0.72;
    const outerR = r * 1.06;
    const activeGlow = Math.max(0, Math.min(1, Number(opts.activeGlow) || 0));

    g.save();
    g.translate(cx, cy);
    g.rotate(angleRad);
    g.imageSmoothingEnabled = true;

    // 齿廓剪影（INK 描边 + 黄铜填充）
    g.beginPath();
    const step = (Math.PI * 2) / toothCount;
    for (let i = 0; i < toothCount; i++) {
        const a0 = i * step;
        const a1 = a0 + step * 0.22;
        const a2 = a0 + step * 0.44;
        const a3 = a0 + step * 0.70;
        const pts = [
            [Math.cos(a0) * innerR, Math.sin(a0) * innerR],
            [Math.cos(a1) * outerR, Math.sin(a1) * outerR],
            [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
            [Math.cos(a3) * innerR, Math.sin(a3) * innerR],
        ];
        pts.forEach(([px, py], idx) => {
            if (i === 0 && idx === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        });
    }
    g.closePath();
    g.fillStyle = activeGlow > 0.25 ? B[5] : B[3];
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = INK;
    g.stroke();

    // 内环高光与暗腔
    g.beginPath();
    g.arc(0, 0, innerR * 0.72, 0, Math.PI * 2);
    g.fillStyle = B[1];
    g.fill();
    g.strokeStyle = activeGlow > 0.25 ? B[6] : B[4];
    g.lineWidth = 1;
    g.stroke();

    // 中心轴钉
    g.beginPath();
    g.arc(0, 0, Math.max(1.2, r * 0.24), 0, Math.PI * 2);
    g.fillStyle = S[1];
    g.fill();
    g.fillStyle = B[6];
    g.fillRect(-0.8, -0.8, 1.3, 1.3);
    g.restore();
}

/**
 * [Ver 15.1] 绘制暗黑炼金复古 7 段液晶数字管（LCD Counter）
 * 支持 `×1` / `×3` / `×12` / `03` / `--`，内凹玻璃底 + 暗鬼影未亮段 + 琥珀/翡翠发光段 + 换弹刷新微光。
 */
export function drawSevenSegLcd(g, x, y, w, h, text, opts = {}) {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rw = Math.max(18, Math.round(w));
    const rh = Math.max(9, Math.round(h));
    const isMulti = Boolean(opts.isMulti);
    const isEmpty = Boolean(opts.isEmpty);
    const flash = Math.max(0, Math.min(1, Number(opts.flash) || 0));

    const litColor = flash > 0.25
        ? '#fef9c3'
        : isEmpty
            ? '#475569'
            : (opts.litColor || (isMulti ? '#fde047' : '#5eead4'));
    const glowColor = isEmpty
        ? 'rgba(71,85,105,0.18)'
        : (opts.glowColor || (isMulti ? 'rgba(251,191,36,0.42)' : 'rgba(45,212,191,0.34)'));
    const ghostColor = isMulti ? 'rgba(251,191,36,0.11)' : 'rgba(94,234,212,0.10)';

    g.save();
    g.imageSmoothingEnabled = false;

    // 1. 黄铜嵌框 + 墨黑倒角
    rect(g, rx - 1, ry - 1, rw + 2, rh + 2, INK);
    rect(g, rx, ry, rw, rh, B[2]);
    rect(g, rx, ry, rw, 1, B[5]);
    rect(g, rx, ry + rh - 1, rw, 1, B[0]);
    // 2. 深暗翡翠黑曜石液晶玻璃底
    const gx = rx + 1;
    const gy = ry + 1;
    const gw = Math.max(10, rw - 2);
    const gh = Math.max(6, rh - 2);
    rect(g, gx, gy, gw, gh, flash > 0.35 ? '#1b261c' : '#051011');
    // 轻微玻璃顶部反光与扫描纹理
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(gx, gy, gw, 1);

    // 3. 解析字符序列（允许前置 '×' 乘号 + 1..2 位 7 段数字）
    const chars = String(text || '--').split('');
    const digitH = Math.max(5, gh - 2);
    const segT = Math.max(1, Math.min(2, Math.round(digitH * 0.16)));
    const digitW = Math.max(3.6, Math.min(6.4, digitH * 0.56));
    const mulW = Math.max(3.2, digitW * 0.72);
    const gap = Math.max(1.2, Math.round(digitW * 0.28));

    let totalW = 0;
    const tokens = chars.map((ch) => {
        const wCh = (ch === '×' || ch === 'x' || ch === 'X') ? mulW : digitW;
        totalW += wCh;
        return { ch, w: wCh };
    });
    if (tokens.length > 1) totalW += gap * (tokens.length - 1);

    let cursorX = gx + (gw - totalW) * 0.5;
    const topY = gy + (gh - digitH) * 0.5;

    const drawSegRect = (sx, sy, sw, sh, lit) => {
        if (!lit) {
            g.fillStyle = ghostColor;
            g.fillRect(sx, sy, sw, sh);
            return;
        }
        if (glowColor) {
            g.fillStyle = glowColor;
            g.fillRect(sx - 0.5, sy - 0.5, sw + 1, sh + 1);
        }
        g.fillStyle = litColor;
        g.fillRect(sx, sy, sw, sh);
    };

    g.imageSmoothingEnabled = true;
    for (const tok of tokens) {
        if (tok.ch === '×' || tok.ch === 'x' || tok.ch === 'X') {
            // 乘号 × 位于下半居中，避免压过主数字视觉重心
            const cx = cursorX + tok.w * 0.5;
            const cy = topY + digitH * 0.56;
            const arm = Math.max(1.4, Math.min(tok.w * 0.40, digitH * 0.24));
            g.strokeStyle = litColor;
            g.lineWidth = Math.max(1, segT * 0.85);
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(cx - arm, cy - arm);
            g.lineTo(cx + arm, cy + arm);
            g.moveTo(cx + arm, cy - arm);
            g.lineTo(cx - arm, cy + arm);
            g.stroke();
            cursorX += tok.w + gap;
            continue;
        }
        const mask = SEVEN_SEG_MAP[tok.ch] || SEVEN_SEG_MAP['-'];
        const x0 = cursorX;
        const y0 = topY;
        const dw = tok.w;
        const dh = digitH;
        const halfH = (dh - segT) * 0.5;
        const hLen = Math.max(1.6, dw - segT * 1.4);
        const vLen = Math.max(1.4, halfH - segT * 0.5);
        // a (top), b (top-right), c (bottom-right), d (bottom), e (bottom-left), f (top-left), g (middle)
        drawSegRect(x0 + segT * 0.7, y0, hLen, segT, !!mask[0]);
        drawSegRect(x0 + dw - segT, y0 + segT * 0.6, segT, vLen, !!mask[1]);
        drawSegRect(x0 + dw - segT, y0 + halfH + segT * 0.5, segT, vLen, !!mask[2]);
        drawSegRect(x0 + segT * 0.7, y0 + dh - segT, hLen, segT, !!mask[3]);
        drawSegRect(x0, y0 + halfH + segT * 0.5, segT, vLen, !!mask[4]);
        drawSegRect(x0, y0 + segT * 0.6, segT, vLen, !!mask[5]);
        drawSegRect(x0 + segT * 0.7, y0 + halfH, hLen, segT, !!mask[6]);
        cursorX += dw + gap;
    }

    // 换弹瞬间 LCD 顶部暖金高光脉冲线
    if (flash > 0.05) {
        g.fillStyle = `rgba(254, 249, 195, ${(flash * 0.32).toFixed(3)})`;
        g.fillRect(gx, gy, gw, gh);
    }

    g.restore();
}

/**
 * [Ver 15.1] 绘制炮台承台下方的双股黄铜机械供弹导轨、微型啮合齿轮与活塞卡扣，
 * 自然向下衔接至底部 2 槽机械换弹座，视觉浑然一体且零侵占逻辑安全区。
 */
export function drawTwinBrassFeedRails(g, geom, mechSwap, nowSec = 0) {
    const {
        bx, by, bearing, scale, dockTopPx,
        leftRailFootX, rightRailFootX,
        hasReserve1, hasReserve2,
    } = geom;
    const activeSlot = mechSwap?.active ? mechSwap.fromSlot : 0;
    const gearRot = mechSwap?.active ? (mechSwap.gearAngleRad || 0) : Math.sin(nowSec * 0.9) * 0.06;
    const pawlShift = mechSwap?.active ? (mechSwap.pawlOpen || 0) * Math.max(1.5, 2.6 * scale) : 0;
    const railEndY = dockTopPx + Math.round(3 * scale);

    g.save();
    g.imageSmoothingEnabled = true;

    const drawSingleConduit = (side, footX, hasAmmo) => {
        const isSwapRail = activeSlot === (side < 0 ? 1 : 2);
        const startPt = { x: bx + side * Math.round(bearing * 0.44), y: by + Math.round(bearing * 0.46) };
        const ctrlPt = { x: bx + side * Math.round(bearing * 0.98), y: by + Math.round(bearing * 0.72) };
        const endPt = { x: footX, y: railEndY };

        const railW = Math.max(5.5, 7.6 * scale);
        // 1. 墨黑护套外廓
        g.lineCap = 'butt';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(startPt.x, startPt.y);
        g.quadraticCurveTo(ctrlPt.x, ctrlPt.y, endPt.x, endPt.y);
        g.strokeStyle = INK;
        g.lineWidth = railW + 2.8;
        g.stroke();

        // 2. 黄铜双边护轨
        g.strokeStyle = isSwapRail ? B[5] : B[3];
        g.lineWidth = railW + 0.8;
        g.stroke();

        // 3. 中央深暗导槽通道
        g.strokeStyle = S[0];
        g.lineWidth = Math.max(2.6, railW * 0.48);
        g.stroke();

        // 4. 导管内微弱流动铜纹 / 箭头（提示弹珠向上供入炮膛）
        const midPt = _quadBezierPoint(startPt, ctrlPt, endPt, 0.56);
        const pulse = hasAmmo ? (0.45 + 0.45 * Math.sin(nowSec * 3.4 + (side < 0 ? 0 : 1.5))) : 0.16;
        g.fillStyle = isSwapRail
            ? '#fde047'
            : hasAmmo
                ? `rgba(239, 199, 90, ${pulse.toFixed(3)})`
                : 'rgba(100, 116, 139, 0.25)';
        const chevR = Math.max(2, 2.6 * scale);
        g.beginPath();
        g.moveTo(midPt.x, midPt.y - chevR);
        g.lineTo(midPt.x + chevR, midPt.y + chevR * 0.7);
        g.lineTo(midPt.x - chevR, midPt.y + chevR * 0.7);
        g.closePath();
        g.fill();

        // 5. 导轨活塞卡扣（piston latch collar）
        const latchPt = _quadBezierPoint(startPt, ctrlPt, endPt, 0.34);
        const shift = isSwapRail ? pawlShift : 0;
        const lw = Math.max(3.5, 4.4 * scale);
        const lh = Math.max(2.6, 3.2 * scale);
        rect(g, latchPt.x - lw * 0.5 + side * shift - 1, latchPt.y - lh * 0.5 - 1, lw + 2, lh + 2, INK);
        rect(g, latchPt.x - lw * 0.5 + side * shift, latchPt.y - lh * 0.5, lw, lh, isSwapRail ? B[6] : B[4]);
    };

    drawSingleConduit(-1, leftRailFootX, hasReserve1);
    drawSingleConduit(1, rightRailFootX, hasReserve2);

    // 微型啮合双齿轮组：左右肩部主齿轮 + 下方啮合小副轮（严格齿比反转）
    const mainGearR = Math.max(4.4, Math.min(8.5, bearing * 0.25));
    const subGearR = Math.max(3.2, mainGearR * 0.68);
    const leftGlow = activeSlot === 1 ? 1 : 0;
    const rightGlow = activeSlot === 2 ? 1 : 0;

    drawBrassGear(g, bx - bearing * 0.76, by + bearing * 0.58, mainGearR, 8, gearRot, { activeGlow: leftGlow });
    drawBrassGear(g, bx + bearing * 0.76, by + bearing * 0.58, mainGearR, 8, -gearRot + 0.22, { activeGlow: rightGlow });
    drawBrassGear(g, bx - bearing * 0.48, by + bearing * 0.86, subGearR, 6, -gearRot * (8 / 6) + 0.35, { activeGlow: leftGlow });
    drawBrassGear(g, bx + bearing * 0.48, by + bearing * 0.86, subGearR, 6, gearRot * (8 / 6) + 0.12, { activeGlow: rightGlow });

    g.restore();
}

/**
 * [Ver 15.1] 在炮台正中绘制放大琉璃炮膛视窗（统一单引擎 drawCompositeAmmo 渲染 Slot 0）、
 * 260ms 机械供弹导轨换弹弧线动画 + 暖金锁扣闪光，以及正下方嵌入式 7 段复古液晶连射计数屏。
 */
export function drawBreechWindowAndLcd(g, game, head, bx, by, ang, recoil, nowMs) {
    const { bearing, scale, mechSwap, dockTopPx, leftRailFootX, rightRailFootX, pedestalBot } = head;
    const nowSec = (Number.isFinite(nowMs) ? nowMs : (typeof performance !== 'undefined' ? performance.now() : Date.now())) / 1000;
    const dx = Math.round(-Math.cos(ang) * recoil * 0.42);
    const dy = Math.round(-Math.sin(ang) * recoil * 0.42);
    const cx = bx + dx;
    const cy = by + dy;

    const bezelR = Math.max(9.5, Math.min(18, Math.round(bearing * 0.54)));
    const wellR = Math.max(7, bezelR - Math.max(2, Math.round(scale * 2.1)));
    const orbR = Math.max(6.2, Math.min(13.5, wellR * 0.82));

    const queue = Array.isArray(game?.ammoQueue) ? game.ammoQueue : [];
    const slot0Recipe = !head.load?.live
        ? (queue[0] || head.load?.current?.raw || null)
        : null;
    const shotCount = computeCannonLcdShotCount(slot0Recipe);
    const auraHex = _resolveBreechAuraColor(slot0Recipe);

    g.save();
    g.imageSmoothingEnabled = true;

    // 1. 琉璃炮膛外铜框 + 内凹黑曜石弹井
    g.beginPath();
    g.arc(cx, cy, bezelR + 1.4, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();

    const bezelGrad = g.createLinearGradient(cx - bezelR, cy - bezelR, cx + bezelR, cy + bezelR);
    bezelGrad.addColorStop(0, B[6]);
    bezelGrad.addColorStop(0.45, B[4]);
    bezelGrad.addColorStop(1, B[1]);
    g.beginPath();
    g.arc(cx, cy, bezelR, 0, Math.PI * 2);
    g.fillStyle = bezelGrad;
    g.fill();

    g.beginPath();
    g.arc(cx, cy, wellR, 0, Math.PI * 2);
    g.fillStyle = '#070b14';
    g.fill();

    // 2. 炮膛内部元素/超凡呼吸底光
    if (slot0Recipe) {
        const pulse = 0.78 + 0.22 * Math.sin(nowSec * 3.1);
        const aura = g.createRadialGradient(cx, cy, wellR * 0.1, cx, cy, wellR);
        aura.addColorStop(0, auraHex);
        aura.addColorStop(1, 'rgba(7,11,20,0)');
        g.save();
        g.globalAlpha = 0.34 * pulse;
        g.fillStyle = aura;
        g.beginPath();
        g.arc(cx, cy, wellR, 0, Math.PI * 2);
        g.fill();
        g.restore();
    }

    // 3. 260ms 机械换弹动画 OR 常态主膛实效弹珠（统一单引擎 drawCompositeAmmo）
    if (mechSwap?.active) {
        const isLeft = mechSwap.fromSlot === 1;
        const railFoot = { x: isLeft ? leftRailFootX : rightRailFootX, y: dockTopPx };
        const railCtrl = { x: bx + (isLeft ? -1 : 1) * bearing * 0.96, y: by + bearing * 0.68 };
        const centerPt = { x: cx, y: cy };

        // 旧弹沿导轨退回下槽
        if (mechSwap.fromRecipe && mechSwap.outProgress < 0.95) {
            const op = _quadBezierPoint(centerPt, railCtrl, railFoot, mechSwap.outProgress);
            const oScale = 1 - mechSwap.outProgress * 0.32;
            const oAlpha = Math.max(0, 1 - Math.max(0, (mechSwap.outProgress - 0.55) / 0.40));
            g.save();
            g.globalAlpha = oAlpha;
            drawCompositeAmmo(g, mechSwap.fromRecipe, {
                x: op.x,
                y: op.y,
                radius: Math.max(4.2, orbR * oScale),
                angle: ang,
                time: nowSec,
                rot: nowSec * 0.6,
                tier: resolveMarbleTier(mechSwap.fromRecipe),
                animated: true,
                shadow: false,
                showRarityRing: false,
                expandScatter: true,
            });
            g.restore();
        }

        // 新弹沿黄铜供弹导轨从底部弧线滑入炮膛中心
        if (mechSwap.toRecipe) {
            const ip = _quadBezierPoint(railFoot, railCtrl, centerPt, mechSwap.inProgress);
            const settle = mechSwap.inProgress > 0.85
                ? 1 + Math.sin(((mechSwap.inProgress - 0.85) / 0.15) * Math.PI) * 0.09
                : 0.72 + mechSwap.inProgress * 0.28;
            // 沿轨金辉拖尾
            g.save();
            g.strokeStyle = 'rgba(253, 224, 71, 0.55)';
            g.lineWidth = Math.max(2, 2.8 * scale);
            g.lineCap = 'round';
            const trailPt = _quadBezierPoint(railFoot, railCtrl, centerPt, Math.max(0, mechSwap.inProgress - 0.18));
            g.beginPath();
            g.moveTo(trailPt.x, trailPt.y);
            g.lineTo(ip.x, ip.y);
            g.stroke();
            g.restore();

            drawCompositeAmmo(g, mechSwap.toRecipe, {
                x: ip.x,
                y: ip.y,
                radius: Math.max(4.6, orbR * settle),
                angle: ang,
                time: nowSec,
                rot: nowSec * 0.85 + mechSwap.inProgress * 2.4,
                tier: resolveMarbleTier(mechSwap.toRecipe),
                animated: true,
                shadow: false,
                showRarityRing: true,
                expandScatter: true,
            });
        }
    } else if (slot0Recipe) {
        const breatheY = Math.sin(nowSec * 2.6) * 0.65;
        drawCompositeAmmo(g, slot0Recipe, {
            x: cx,
            y: cy + breatheY,
            radius: orbR,
            angle: ang,
            time: nowSec,
            rot: nowSec * 0.55,
            tier: resolveMarbleTier(slot0Recipe),
            animated: true,
            shadow: false,
            showRarityRing: true,
            expandScatter: true,
        });
    } else {
        // 空膛微暗十字刻度
        g.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(cx - wellR * 0.45, cy);
        g.lineTo(cx + wellR * 0.45, cy);
        g.moveTo(cx, cy - wellR * 0.45);
        g.lineTo(cx, cy + wellR * 0.45);
        g.stroke();
    }

    // 4. 固定世界方向琉璃罩高光（左上弧形反光 + 右下极细边光，永不随球体旋转）
    g.save();
    g.beginPath();
    g.arc(cx, cy, wellR - 0.5, -Math.PI * 0.88, -Math.PI * 0.28);
    g.strokeStyle = 'rgba(255, 250, 232, 0.34)';
    g.lineWidth = Math.max(1.2, 1.8 * scale);
    g.lineCap = 'round';
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, wellR - 1, Math.PI * 0.14, Math.PI * 0.42);
    g.strokeStyle = 'rgba(186, 230, 253, 0.18)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();

    // 5. 四角黄铜活塞卡扣 + 暖金锁定光（换弹结束瞬间 0.72..1.0 爆发暖金环光）
    const pawlOut = mechSwap?.active ? (mechSwap.pawlOpen || 0) * Math.max(1.4, 2.4 * scale) : 0;
    const lockFlash = mechSwap?.active ? (mechSwap.lockFlash || 0) : 0;
    for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * (Math.PI / 2);
        const px = cx + Math.cos(a) * (bezelR - 0.6 + pawlOut);
        const py = cy + Math.sin(a) * (bezelR - 0.6 + pawlOut);
        rect(g, px - 2, py - 2, 4, 4, INK);
        rect(g, px - 1.2, py - 1.2, 2.4, 2.4, lockFlash > 0.2 ? '#fef08a' : B[5]);
    }
    if (lockFlash > 0.02) {
        g.save();
        g.strokeStyle = `rgba(253, 224, 71, ${(lockFlash * 0.92).toFixed(3)})`;
        g.lineWidth = Math.max(1.6, 2.4 * scale);
        g.beginPath();
        g.arc(cx, cy, bezelR + (1 - lockFlash) * 3.5 * scale, 0, Math.PI * 2);
        g.stroke();
        g.restore();
    }

    // 5.5 两侧液压制退杆（随真实后坐位移联动回退与复位）
    const rodSpan = bezelR + Math.max(2.4, 3.2 * scale);
    const rodLen = Math.max(5, Math.round(bearing * 0.34));
    const rodRetract = Math.min(rodLen * 0.55, recoil * 0.5);
    for (const side of [-1, 1]) {
        const anchorX = bx + side * rodSpan;
        const anchorY = by + Math.round(bearing * 0.18);
        const headX = Math.round(anchorX + dx * 0.65);
        const headY = Math.round(anchorY - rodLen + rodRetract + dy * 0.45);
        rect(g, anchorX - 2, anchorY - 2, 4, 4, INK);
        rect(g, anchorX - 1, anchorY - 1, 2, 2, B[3]);
        g.strokeStyle = INK;
        g.lineWidth = Math.max(2.4, 3 * scale);
        g.beginPath();
        g.moveTo(anchorX, anchorY);
        g.lineTo(headX, headY);
        g.stroke();
        g.strokeStyle = recoil > 2 ? B[6] : B[4];
        g.lineWidth = Math.max(1.2, 1.6 * scale);
        g.stroke();
    }

    // 6. 炮膛正下方嵌入式 7 段复古液晶连射屏（严格收纳于炮台安全区内，绝不下探遮挡底栏）
    const lcdW = Math.max(22, Math.round(bearing * 1.14));
    const lcdH = Math.max(9, Math.min(13, Math.round(bearing * 0.38)));
    const lcdX = Math.round(bx + dx * 0.35 - lcdW * 0.5);
    const maxLcdY = Math.max(by + bezelR - 2, Math.min(pedestalBot - lcdH, dockTopPx - lcdH - 2));
    const lcdY = Math.min(maxLcdY, Math.round(by + bezelR + 1 + dy * 0.35));
    const lcdText = shotCount > 0 ? `×${shotCount}` : '--';
    drawSevenSegLcd(g, lcdX, lcdY, lcdW, lcdH, lcdText, {
        isMulti: shotCount >= 2,
        isEmpty: shotCount <= 0,
        flash: mechSwap?.active ? mechSwap.lcdFlash : 0,
        litColor: shotCount >= 5 ? '#fef9c3' : (shotCount >= 2 ? '#fde047' : '#5eead4'),
    });

    g.restore();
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
        const sp = computeBulletStarProfile(load.current.raw, { round: game?.round });
        if (sp?.dimensions?.[0] && opts.g) {
            drawCanvasStarBar(opts.g, nextX, nextY, Math.max(24, nextGaugeW), 7, sp.dimensions[0]);
        }
    }
}

export function skillDockStart(width) { return Math.round(width * 0.735); }

/**
 * [Ver 15.1] 沉浸式暗黑炼金黄铜机械炮台承台 + 双股供弹导轨 + 微型啮合齿轮绘制：
 * - 炮台本体严格约束在安全区 Band 3（cannonRect.bottom <= dockRect.top - 8）之上；
 * - 承台下方自然延伸双股黄铜供弹导轨与齿轮组，视觉无缝衔接底部 2 槽机械换弹座；
 * - 保留炮膛中心热区（点击/长按 >=360ms 打开 Slot 0 详情，拖拽 >=8px 无缝瞄准发射）。
 */
export function paintEmplacement(g, game, bx, by, now = null) {
    const W = game.canvas.width;
    const H = game.canvas.height;
    const sx = game.pixelLayout?.sx || 1;
    const sy = game.pixelLayout?.sy || 1;
    const scale = Math.max(0.7, Math.min(1.35, W / 300));
    const bearing = Math.max(12, Math.round(30 * sx));
    const padHalfW = bearing + Math.round(9 * scale);
    const pedestalTop = by - bearing + Math.round(4 * scale);

    const metrics = getCombatPlayfieldMetrics(game.width || W, game.height || H);
    const dockTopPx = Math.round(metrics.dockRect.top * sy);
    const pedestalBot = Math.min(H - 4, Math.min(dockTopPx - 2, by + bearing + Math.round(2 * scale)));

    const nowMs = Number.isFinite(now)
        ? now
        : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const load = readEmplacement(game);
    const mechSwap = readMechSwapAnim(game, nowMs);
    const cycle = mechSwap ? null : readChamberCycle(game, nowMs);
    const rim = mountingRim(bx, by, bearing, pedestalBot + 2, bearing + Math.round(6 * scale));
    const holes = load.sockets.holes || [];
    const hot = [];

    const railSpan = Math.max(bearing * 1.65, Math.round(W * 0.165));
    const leftRailFootX = Math.round(bx - railSpan);
    const rightRailFootX = Math.round(bx + railSpan);
    const queue = Array.isArray(game?.ammoQueue) ? game.ammoQueue : [];

    // 先绘制底层双股黄铜供弹导轨 + 啮合齿轮（位于承台下方并自然衔接至 #combat-marble-dock）
    drawTwinBrassFeedRails(g, {
        bx,
        by,
        bearing,
        scale,
        dockTopPx,
        leftRailFootX,
        rightRailFootX,
        hasReserve1: Boolean(queue[1]),
        hasReserve2: Boolean(queue[2]),
    }, mechSwap, nowMs / 1000);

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

    // 供弹转接动画锚点仅在显式开启旧画布底盘回退时绘制，避免与现代双轨琉璃炮膛双球叠画
    const mouth = { x: bx - bearing - Math.round(6 * scale), y: by + Math.round(2 * scale) };
    const feedEnd = { x: bx - 2, y: by + Math.round(bearing * 0.48) };
    if (game?._legacyCanvasEmplacement === true && cycle && cycle.progress < 0.92) {
        const keepWaiting = cycle.fromCore && cycle.waiting?.raw === load.next?.raw;
        drawFeed(g, mouth, feedEnd, keepWaiting ? cycle.waiting : null, scale, cycle.progress || 0);
    }

    const text = holes.filter(h => h.count).map(h =>
        `${h.def?.name || h.id}，装有${h.count}枚，${h.active ? '参与已激活词条' : '计入属性共鸣层数'}`).join('。');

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

    // 仅注册炮台本体中心热区（点击/长按 >=360ms 查本发 Slot 0 详情；拖拽 >=8px 由 hud_hotspots.js 自动分流给画布瞄准）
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
    return {
        load,
        rim,
        holes,
        cycle,
        mechSwap,
        mouth,
        feedEnd,
        scale,
        bearing,
        dockTopPx,
        pedestalBot,
        leftRailFootX,
        rightRailFootX,
        runePlate,
        openCombatRunes,
    };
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
