import { EMITTER_PORT_OFFSET_Y } from '../bitmap_icons.js';
import { Vec2 } from './math_utils.js';
import {
    SAFE_AREA,
    MOBILE_BOTTOM_DOCK_H,
    DESKTOP_BOTTOM_DOCK_H,
} from '../ui/kit/tokens.js';

const FALLBACK_AIM_DIR = new Vec2(0, -1);

function toVec2(value) {
    if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
    return value instanceof Vec2 ? value : new Vec2(value.x, value.y);
}

function normalizeAimVector(value) {
    const vec = toVec2(value);
    if (!vec || vec.mag() <= 0.001) return FALLBACK_AIM_DIR;
    return vec.norm();
}

/**
 * 战斗战场四段式安全区唯一几何派生函数（SSOT：docs/ui_architecture/01_playfield_scenes_audit.md）。
 * 数学恒成立保证：cannonRect.bottom <= dockRect.top - 8，defeatLineY = cannonY - cannonBaseR - 10。
 *
 * @param {number} width  - 逻辑舞台宽度
 * @param {number} height - 逻辑舞台高度
 * @param {object} [opts]
 * @returns {object}
 */
export function getCombatPlayfieldMetrics(width, height, opts = {}) {
    const W = Math.max(1, Number(width) || 375);
    const H = Math.max(1, Number(height) || 667);
    const isCompact = opts.isCompact !== undefined
        ? Boolean(opts.isCompact)
        : H <= SAFE_AREA.COMPACT_HEIGHT_BREAKPOINT;

    const dockHeight = Number.isFinite(opts.dockHeight)
        ? Math.max(0, opts.dockHeight)
        : (isCompact ? MOBILE_BOTTOM_DOCK_H : DESKTOP_BOTTOM_DOCK_H);
    const bottomReserve = Number.isFinite(opts.bottomReserve)
        ? Math.max(0, opts.bottomReserve)
        : (H <= SAFE_AREA.COMPACT_HEIGHT_BREAKPOINT ? SAFE_AREA.MOBILE_RESERVE_H : SAFE_AREA.DESKTOP_RESERVE_H);
    const clearance = Number.isFinite(opts.clearance)
        ? Math.max(0, opts.clearance)
        : SAFE_AREA.DOCK_CLEARANCE_PX;
    const cannonBaseR = Number.isFinite(opts.cannonBaseR)
        ? Math.max(12, opts.cannonBaseR)
        : (isCompact ? SAFE_AREA.MOBILE_CANNON_BASE_R : SAFE_AREA.DESKTOP_CANNON_BASE_R);
    const defeatMargin = Number.isFinite(opts.defeatMargin)
        ? Math.max(4, opts.defeatMargin)
        : SAFE_AREA.CANNON_DEFEAT_MARGIN_PX;

    const cannonX = W / 2;
    const rawCannonY = H - bottomReserve - clearance - cannonBaseR;
    const cannonY = Math.max(cannonBaseR + 24, rawCannonY);
    const defeatLineY = Math.max(48, cannonY - cannonBaseR - defeatMargin);
    const dockTop = Math.max(0, H - dockHeight);
    const reserveTopY = Math.max(0, H - bottomReserve);
    const cannonRect = {
        left: cannonX - cannonBaseR,
        top: cannonY - cannonBaseR,
        right: cannonX + cannonBaseR,
        bottom: cannonY + cannonBaseR,
        width: cannonBaseR * 2,
        height: cannonBaseR * 2,
    };
    const feedRailHalfSpread = Math.max(20, Math.min(W * 0.24, cannonBaseR * 1.18));
    const feedRailBand = {
        top: cannonRect.bottom,
        bottom: dockTop,
        gapPx: Math.max(0, dockTop - cannonRect.bottom),
        leftRailX: cannonX - feedRailHalfSpread,
        rightRailX: cannonX + feedRailHalfSpread,
    };
    const breechWindow = {
        cx: cannonX,
        cy: cannonY,
        orbRadius: Math.max(10, Math.round(cannonBaseR * 0.44)),
        lcdTop: cannonY + Math.round(cannonBaseR * 0.50),
        lcdBottom: cannonRect.bottom - 2,
    };
    // [V15.4 §B.1] 自动格挡区高度 + 格挡按钮占位（唯一几何源；禁止在渲染/HUD 层手写坐标）
    // 390×844 → 120 / {83, 656, 64×64}；375×667 → 92
    const parryZonePx = Math.max(84, Math.min(120, Math.round(defeatLineY * 0.19)));
    const parryButtonRect = {
        x: cannonX - cannonBaseR - 16 - 64,
        y: cannonY - cannonBaseR,
        w: 64,
        h: 64,
    };

    return {
        width: W,
        height: H,
        isCompact,
        topSafeH: SAFE_AREA.TOP_BAR_H,
        dockHeight,
        bottomReserve,
        clearance,
        cannonBaseR,
        cannonX,
        cannonY,
        defeatLineY,
        parryZonePx,
        parryButtonRect,
        reserveTopY,
        barrelLength: EMITTER_PORT_OFFSET_Y,
        cannonRect,
        feedRailBand,
        breechWindow,
        dockRect: {
            left: 0,
            top: dockTop,
            right: W,
            bottom: H,
            width: W,
            height: dockHeight,
        },
    };
}

export function calcCombatLauncherBase(width, height, opts = {}) {
    const metrics = getCombatPlayfieldMetrics(width, height, opts);
    return new Vec2(metrics.cannonX, metrics.cannonY);
}

export function calcCombatLauncherGeometry(width, height, aimVector = null, opts = {}) {
    const metrics = getCombatPlayfieldMetrics(width, height, opts);
    const base = new Vec2(metrics.cannonX, metrics.cannonY);
    const aimDir = normalizeAimVector(aimVector);
    const muzzle = base.add(aimDir.mult(EMITTER_PORT_OFFSET_Y));
    return {
        base,
        port: new Vec2(base.x, base.y),
        muzzle,
        aimDir,
        barrelLength: EMITTER_PORT_OFFSET_Y,
        aimRotation: Math.atan2(aimDir.y, aimDir.x),
        metrics,
    };
}

export function calcCombatLauncherGeometryToTarget(width, height, target, opts = {}) {
    const base = calcCombatLauncherBase(width, height, opts);
    const targetVec = toVec2(target);
    const aimVector = targetVec ? targetVec.sub(base) : FALLBACK_AIM_DIR;
    return calcCombatLauncherGeometry(width, height, aimVector, opts);
}

/**
 * 只读空间几何探针（供 game.debug_getSpatialBounds() 与自动化防遮挡门禁断言使用）
 */
export function computeGameSpatialBounds(game, extra = {}) {
    const W = Math.max(1, Number(game?.width) || 375);
    const H = Math.max(1, Number(game?.height) || 667);
    const metrics = getCombatPlayfieldMetrics(W, H);
    const stageEl = typeof document !== 'undefined' ? document.getElementById('game-container') : null;
    const dockEl = typeof document !== 'undefined' ? document.getElementById('combat-marble-dock') : null;

    const stageRaw = stageEl?.getBoundingClientRect?.();
    const stageRect = (stageRaw && stageRaw.width > 0 && stageRaw.height > 0)
        ? {
            left: stageRaw.left,
            top: stageRaw.top,
            right: stageRaw.right,
            bottom: stageRaw.bottom,
            width: stageRaw.width,
            height: stageRaw.height,
        }
        : { left: 0, top: 0, right: W, bottom: H, width: W, height: H };

    const scaleX = stageRect.width / W;
    const scaleY = stageRect.height / H;

    const cannonRectCss = {
        left: stageRect.left + metrics.cannonRect.left * scaleX,
        top: stageRect.top + metrics.cannonRect.top * scaleY,
        right: stageRect.left + metrics.cannonRect.right * scaleX,
        bottom: stageRect.top + metrics.cannonRect.bottom * scaleY,
        width: metrics.cannonRect.width * scaleX,
        height: metrics.cannonRect.height * scaleY,
    };

    const dockRaw = dockEl && dockEl.classList?.contains('is-active') ? dockEl.getBoundingClientRect?.() : null;
    const dockRectCss = (dockRaw && dockRaw.width > 0 && dockRaw.height > 0)
        ? {
            left: dockRaw.left,
            top: dockRaw.top,
            right: dockRaw.right,
            bottom: dockRaw.bottom,
            width: dockRaw.width,
            height: dockRaw.height,
        }
        : {
            left: stageRect.left,
            top: stageRect.top + metrics.dockRect.top * scaleY,
            right: stageRect.left + stageRect.width * 0.735,
            bottom: stageRect.bottom,
            width: stageRect.width * 0.735,
            height: metrics.dockRect.height * scaleY,
        };

    const defeatLineY = Number.isFinite(game?.defeatLineY) ? game.defeatLineY : metrics.defeatLineY;
    const clearanceCss = dockRectCss.top - cannonRectCss.bottom;
    const clearanceLogical = metrics.dockRect.top - metrics.cannonRect.bottom;

    return {
        phase: game?.phase || 'unknown',
        logical: { width: W, height: H },
        stageRect,
        metrics,
        cannonY: metrics.cannonY,
        cannonBaseR: metrics.cannonBaseR,
        defeatLineY,
        defeatLineCssY: stageRect.top + defeatLineY * scaleY,
        parryZonePx: metrics.parryZonePx,
        parryButtonRectLogical: metrics.parryButtonRect,
        cannonRect: cannonRectCss,
        cannonRectLogical: metrics.cannonRect,
        feedRailBand: metrics.feedRailBand,
        breechWindow: metrics.breechWindow,
        dockRect: dockRectCss,
        dockRectLogical: metrics.dockRect,
        fragmentPouchRect: extra.fragmentPouchRect || null,
        assertions: {
            cannonAboveDockCss: clearanceCss >= SAFE_AREA.DOCK_CLEARANCE_PX - 0.5,
            cannonAboveDockLogical: clearanceLogical >= SAFE_AREA.DOCK_CLEARANCE_PX,
            clearanceCssPx: Math.round(clearanceCss * 100) / 100,
            clearanceLogicalPx: Math.round(clearanceLogical * 100) / 100,
            defeatLineAboveCannon: defeatLineY <= metrics.cannonRect.top - SAFE_AREA.CANNON_DEFEAT_MARGIN_PX + 0.5,
            breechLcdInsideCannon: metrics.breechWindow.lcdBottom <= metrics.cannonRect.bottom,
        },
    };
}
