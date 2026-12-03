/**
 * src/pixel/peg_contact.js — 研磨弹珠命中钉子的离散像素接触反馈
 *
 * Peg.hit() 是命中权威事件：它标记 lightSource 并启动 litTimer。
 * 本模块只读取本次点亮原因与已有倒计时，不参与碰撞、计分或时钟。反馈按 4 个离散帧播放，
 * 精灵按“半径 × 属性色 × 档位 × 帧”缓存；不创建全局粒子或持续渲染对象。
 * @module pixel/peg_contact
 */
import { Raster } from './raster.js';
import { INK, RAMPS } from './palette.js';
import { blit } from './blit.js';

export const PEG_CONTACT_FRAME_COUNT = 4;

export const PEG_CONTACT_PROFILES = Object.freeze({
    high: Object.freeze({ directions: 8, openingRays: 8, reach: 3, echoChips: 4 }),
    medium: Object.freeze({ directions: 4, openingRays: 4, reach: 2, echoChips: 2 }),
    low: Object.freeze({ directions: 4, openingRays: 4, reach: 1, echoChips: 0 }),
});

const AXES = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1]]);
const DIAGONALS = Object.freeze([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
const QUALITY_ORDER = Object.freeze(['low', 'medium', 'high']);
const _spriteCache = new Map();

function normalizeQuality(value) {
    return QUALITY_ORDER.includes(value) ? value : 'high';
}

/** 读取全局性能系统当前档位；该模块保持不依赖 Game 实例。 */
export function currentPegContactQuality() {
    const quality = typeof window !== 'undefined' && window.game
        ? window.game.perfQualityLevel
        : null;
    return normalizeQuality(quality);
}

function directionsFor(profile) {
    return profile.directions === 8 ? AXES.concat(DIAGONALS) : AXES;
}

/**
 * 生成一帧纯像素计划。坐标已经换算到精灵缓冲；测试和绘制共用这一份形状真源。
 * phase 超出 0..3 时返回 null，确保事件终态没有可继续绘制的帧。
 */
export function pegContactPixelPlan(quality, radius, phase) {
    if (!Number.isInteger(phase) || phase < 0 || phase >= PEG_CONTACT_FRAME_COUNT) return null;
    const level = normalizeQuality(quality);
    const profile = PEG_CONTACT_PROFILES[level];
    const rad = Math.max(2, Math.min(20, Math.round(Number(radius) || 2)));
    const size = rad * 2 + 15;
    const c = size >> 1;
    const pixels = new Map();
    const add = (x, y, tone) => {
        const px = c + Math.round(x);
        const py = c + Math.round(y);
        if (px < 0 || py < 0 || px >= size || py >= size) return;
        pixels.set(py * size + px, [px, py, tone]);
    };
    const dirs = directionsFor(profile);
    const reach = Math.max(2, rad + profile.reach);

    // 暗色三像素托底把白色接触核心从属性钉上分离出来；低档也保留中心白点。
    add(-1, 0, 'ink');
    add(1, 0, 'ink');
    add(0, -1, 'ink');
    add(0, 1, 'ink');
    add(0, 0, 'impact');

    if (phase === 0) {
        for (let i = 0; i < profile.openingRays; i++) {
            const [dx, dy] = dirs[i];
            add(dx * (rad + 1), dy * (rad + 1), 'energy');
        }
    } else if (phase === 1) {
        const stepMin = level === 'low' ? reach - 1 : rad + 1;
        for (let i = 0; i < dirs.length; i++) {
            const [dx, dy] = dirs[i];
            for (let step = stepMin; step <= reach; step++) {
                add(dx * step, dy * step, step === reach ? 'impact' : 'energy');
            }
        }
        if (level !== 'low') add(-1, 0, 'spark');
        if (level !== 'low') add(1, 0, 'spark');
    } else if (phase === 2) {
        const ringDirs = dirs;
        for (let i = 0; i < ringDirs.length; i++) {
            const [dx, dy] = ringDirs[i];
            add(dx * reach, dy * reach, 'energy');
        }
        if (level === 'high') {
            for (const [dx, dy] of DIAGONALS) add(dx * (reach - 1), dy * (reach - 1), 'spark');
        } else if (level === 'medium') {
            add(-2, 0, 'spark');
            add(2, 0, 'spark');
        }
    } else {
        const chipDirs = level === 'high' ? DIAGONALS : AXES;
        const chipCount = level === 'high' ? 4 : level === 'medium' ? 4 : 0;
        for (let i = 0; i < chipCount; i++) {
            const [dx, dy] = chipDirs[i];
            add(dx * (reach + 1), dy * (reach + 1), level === 'high' ? 'spark' : 'energy');
        }
        if (profile.echoChips > 0) {
            for (let i = 0; i < profile.echoChips; i++) {
                const [dx, dy] = AXES[i];
                add(dx * reach, dy * reach, 'energy');
            }
        }
    }

    return {
        quality: level,
        radius: rad,
        phase,
        size,
        center: c,
        pixels: Array.from(pixels.values()).sort((a, b) => (a[1] - b[1]) || (a[0] - b[0])),
    };
}

function contactSprite(rampName, quality, radius, phase) {
    const key = `${rampName}|${quality}|${radius}|${phase}`;
    let sprite = _spriteCache.get(key);
    if (sprite) return sprite;

    const plan = pegContactPixelPlan(quality, radius, phase);
    if (!plan) return null;
    const energy = (RAMPS[rampName] || RAMPS.slate);
    const raster = new Raster(plan.size, plan.size);
    for (const [x, y, tone] of plan.pixels) {
        const color = tone === 'impact'
            ? '#ffffff'
            : tone === 'ink'
                ? INK
                : tone === 'spark'
                    ? RAMPS.brass[5]
                    : energy[energy.length - 1];
        raster.set(x, y, color);
    }
    sprite = raster.toCanvas();
    _spriteCache.set(key, sprite);
    if (_spriteCache.size > 96) {
        _spriteCache.delete(_spriteCache.keys().next().value);
    }
    return sprite;
}

// Peg.hit owns the eight-tick light pulse. Sampling it again (pause, redraw or resize)
// always yields the same artwork. Upgrades share the timer but have their own lightSource.
export function observePegContact(peg, quality = currentPegContactQuality()) {
    if (!peg?.lit || peg.lightSource !== 'contact') return null;
    const phase = 8 - peg.litTimer;
    if (!Number.isInteger(phase) || phase < 0 || phase >= PEG_CONTACT_FRAME_COUNT) return null;
    return { phase, quality: normalizeQuality(quality) };
}

// @perf-impact: Active contact adds one cached blit. No particle or additional clock.
/** 在钉子精灵之后绘制接触帧。 */
export function drawPegContact(ctx, peg, radius, quality, rampName) {
    const event = observePegContact(peg, quality);
    if (!event) return false;
    const sprite = contactSprite(rampName || 'slate', event.quality, radius, event.phase);
    if (!sprite) return false;
    blit(ctx, sprite, peg.pos.x, peg.pos.y, { anchor: 'center' });
    return true;
}
