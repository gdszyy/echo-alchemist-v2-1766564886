/**
 * enemy.js - 敌人实体类
 *
 * 职责：
 * - Enemy 类定义（包含所有词缀逻辑、AI 行为、视觉渲染）
 * - 敌人的血量管理、词缀效果、温度系统
 * - 敌人的绘制（血条、词缀特效、冻结/过热视觉）
 *
 * 依赖：
 * - CONFIG（来自 config.js）
 * - Vec2（来自 utils/math_utils.js）
 * - Particle（来自 effects/particles.js）
 * - audio（来自 entities.js 的音频注入代理）
 *
 * 重构历史：
 * - Task 2.2: 从 entities.js 中提取
 */
import { CONFIG } from '../config.js';
import { readEnemyRelicCarrier } from '../loot_system.js';
import { DEFENSE_CONTACT_TIMING } from '../data/defense_contact_timing.js';
import { Vec2, lerp, lerpColor } from '../utils/math_utils.js';
import { Particle, BurnEffect, ElectrocuteEffect, VenomEffect, WindMarkEffect, BounceArcEffect, ScatterBurstEffect, EchoRippleEffect } from '../effects/particles.js';
import { getUiBitmap, DEFENSE_ICON_MAP, ENEMY_AFFIX_ICON_MAP } from '../bitmap_icons.js';
import { sb as _sb } from '../utils/perf.js';
import { eventBus } from '../event_bus.js';
import { createSpriteRenderer } from '../render/sprite_renderer.js'; // [Phase 5B Task 5.B3] Sprite 动画渲染器
import { resolveDynamicEnemyOverlayPaths, resolveEnemyVisualAsset } from '../data/enemy_visual_assets.js';
import { getBossVulnerabilityOverlayPath, resolveBossVulnerabilityStateId } from '../data/boss_vulnerability_assets.js';
import { isPixelArtMode } from '../render/art_mode.js';
import { pxDrawEnemy, getEnemyContactFrame } from '../pixel/enemy_render.js';
import { getBossNextActionPreview, executeBossSignatureTurnAction } from '../combat/boss_turn_actions.js';
// [Ver 17.2] 毒伤斐波那契折算（契约 D）。命名空间导入：缩放引擎并行落地期间也不会链接失败。
import * as AttrScalingV2 from '../combat/attribute_scaling.js';
import {
    getTerrainGlobalEnemyDamageMult,
    isEnemyLinkedToAlphaNet,
    createTerrainEntity,
    getTerrainGridMetrics,
} from '../combat/crystal_terrain_system.js';
import { ecaEmit } from '../campaign/eca_companion.js';
import { showEnemyTransfer } from '../pixel/enemy_links.js';
import { drawEnemyHealingFeedback } from '../render/enemy_healing_feedback.js';
import { recordEnemyHealing, rememberFrostSeamSource, frostSeamSource, tickEnemyHealing } from '../combat/enemy_healing.js';

const TELEGRAPH_ICON_AFFIX_BY_KEY = {
    devourer_maw: 'devour',
    chimera_thermal_devour: 'overloadReactor',
};

// audio 代理由 entities.js 注入，通过模块级变量共享
// 注意：Enemy 类使用的 audio 对象来自 entities.js 的依赖注入机制
// 为避免循环依赖，这里重新创建一个独立的 audio 代理
let _audioProvider = null;
export function setEnemyAudioProvider(provider) {
    _audioProvider = provider;
}
const audio = new Proxy({}, {
    get: (target, prop) => {
        if (_audioProvider) {
            const val = _audioProvider[prop];
            if (typeof val === 'function') {
                return val.bind(_audioProvider);
            }
            return val;
        }
        if (prop === 'ctx') return null;
        if (prop === 'muted') return false;
        return () => {};
    }
});

const _affixOverlayImageCache = new Map();
const _DEFENSE_HUD_ICON_SRC = {
    shield: 'assets/ui/icons/enemy_affixes/affix_shield.png',
    radiantAegis: 'assets/ui/icons/enemy_affixes/affix_radiantAegis.png',
    energyArmor: 'assets/ui/icons/enemy_affixes/affix_energyArmor.png',
    phaseShield: 'assets/ui/icons/enemy_affixes/affix_phaseShield.png',
    livingArmor: 'assets/ui/icons/enemy_affixes/affix_livingArmor.png',
};
const _DEFENSE_SHIELD_MEMBRANE_VERSION = '?v=20260625-radiant-png';
const _DEFENSE_FLOW_SHIELD_MEMBRANE_SRCS = [
    `assets/sprites/enemies/overlays/overlay_defense_flow_shield_membrane_wide.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_flow_shield_membrane.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_flow_shield_membrane_caustic.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_flow_shield_membrane_slim.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
];
const _DEFENSE_GLASS_SHIELD_MEMBRANE_SRCS = [
    `assets/sprites/enemies/overlays/overlay_defense_glass_shield_membrane_wide.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_glass_shield_membrane.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_glass_shield_membrane_caustic.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_glass_shield_membrane_slim.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
];
const _DEFENSE_TREE_SHIELD_MEMBRANE_SRCS = [
    `assets/sprites/enemies/overlays/overlay_defense_tree_shield_membrane_wide.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_tree_shield_membrane.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_tree_shield_membrane_caustic.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
    `assets/sprites/enemies/overlays/overlay_defense_tree_shield_membrane_slim.png${_DEFENSE_SHIELD_MEMBRANE_VERSION}`,
];
const _DEFENSE_FLOW_SHIELD_LAYER_PROFILES = [
    { scale: 0.96, alpha: 0.22, xBase: -0.12, yAmp: 0.010, slide: 0.035, pulse: 0.018, rotate: -0.010, blend: 'source-over' },
    { scale: 0.86, alpha: 0.66, xBase: -0.04, yAmp: 0.016, slide: -0.014, pulse: 0.026, rotate: 0.008, blend: 'screen' },
    { scale: 0.74, alpha: 0.26, xBase: 0.03, yAmp: 0.010, slide: 0.020, pulse: 0.020, rotate: 0.014, blend: 'source-over' },
];

function _getAffixOverlayImage(src) {
    if (!src || typeof Image === 'undefined') return null;
    // 像素模式下敌人由 enemy_render.js 程序化绘制，所有敌人位图（框体/词缀叠层/弱点/护盾膜/防御图标）都不下载
    if (isPixelArtMode()) return null;
    const cached = _affixOverlayImageCache.get(src);
    if (cached) return cached;

    const img = new Image();
    const record = { img, ready: false, failed: false, sourceRect: null };
    img.onload = () => {
        record.sourceRect = _measureImageAlphaBounds(img);
        record.ready = true;
    };
    img.onerror = () => { record.failed = true; };
    img.src = src;
    _affixOverlayImageCache.set(src, record);
    return record;
}

function _getEnemyFrameImage(src) {
    return _getAffixOverlayImage(src);
}

function _preloadDefenseShieldMembranes() {
    if (typeof Image === 'undefined') return;
    if (isPixelArtMode()) return; // 像素模式的护盾读数由 enemy_render.js 绘制，不用位图护盾膜
    [..._DEFENSE_FLOW_SHIELD_MEMBRANE_SRCS, ..._DEFENSE_GLASS_SHIELD_MEMBRANE_SRCS, ..._DEFENSE_TREE_SHIELD_MEMBRANE_SRCS]
        .forEach(src => _getAffixOverlayImage(src));
}

function _measureImageAlphaBounds(img) {
    const width = img.naturalWidth || img.width || 0;
    const height = img.naturalHeight || img.height || 0;
    if (!width || !height || typeof document === 'undefined') return null;

    try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const c = canvas.getContext('2d', { willReadFrequently: true });
        if (!c) return null;
        c.drawImage(img, 0, 0);
        const data = c.getImageData(0, 0, width, height).data;
        let minX = width, minY = height, maxX = -1, maxY = -1;
        for (let y = 0; y < height; y++) {
            const row = y * width * 4;
            for (let x = 0; x < width; x++) {
                if (data[row + x * 4 + 3] <= 8) continue;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
        if (maxX < minX || maxY < minY) return null;
        const pad = 1;
        minX = Math.max(0, minX - pad);
        minY = Math.max(0, minY - pad);
        maxX = Math.min(width - 1, maxX + pad);
        maxY = Math.min(height - 1, maxY + pad);
        return {
            x: minX,
            y: minY,
            w: maxX - minX + 1,
            h: maxY - minY + 1,
        };
    } catch (err) {
        return null;
    }
}

_preloadDefenseShieldMembranes();

function _createDefenseFlowShieldMembraneStack(kind = 'shield', randomize = true) {
    const isFlow = kind === 'phaseShield' || kind === 'radiantAegis';
    const isTree = kind === 'livingArmor';
    const membraneSrcs = isTree
        ? _DEFENSE_TREE_SHIELD_MEMBRANE_SRCS
        : (isFlow ? _DEFENSE_FLOW_SHIELD_MEMBRANE_SRCS : _DEFENSE_GLASS_SHIELD_MEMBRANE_SRCS);
    const count = Math.min(3, membraneSrcs.length, _DEFENSE_FLOW_SHIELD_LAYER_PROFILES.length);
    const order = membraneSrcs.map((_, index) => index);
    if (randomize) {
        for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
        }
    }
    const phaseBase = randomize ? Math.random() * Math.PI * 2 : 0;
    return Array.from({ length: count }, (_, index) => {
        const profile = _DEFENSE_FLOW_SHIELD_LAYER_PROFILES[index] || _DEFENSE_FLOW_SHIELD_LAYER_PROFILES[0];
        const phaseJitter = randomize ? (Math.random() - 0.5) * 0.38 : 0;
        return {
            src: membraneSrcs[order[index]],
            scale: profile.scale,
            alpha: profile.alpha * (isFlow ? 0.88 : isTree ? 0.92 : 0.96),
            xBase: profile.xBase,
            yAmp: profile.yAmp,
            slide: profile.slide,
            pulse: profile.pulse,
            rotate: profile.rotate,
            blend: isFlow ? profile.blend : 'source-over',
            phase: phaseBase + index * 1.73 + phaseJitter,
            wave: randomize ? 0.82 + Math.random() * 0.42 : 0.92 + index * 0.14,
            flow: isFlow,
            flipX: !isTree,
        };
    });
}

function _hexToRgba(hex, alpha) {
    if (typeof hex !== 'string' || !hex.startsWith('#')) return `rgba(148, 163, 184, ${alpha})`;
    const raw = hex.slice(1);
    const full = raw.length === 3
        ? raw.split('').map(ch => ch + ch).join('')
        : raw;
    if (full.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
    const num = Number.parseInt(full, 16);
    if (Number.isNaN(num)) return `rgba(148, 163, 184, ${alpha})`;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const BOSS_HP_THEME_PALETTE = {
    ignis: {
        fill: '#f97316',
        slotTop: 'rgba(154, 67, 20, 0.10)',
        slotBottom: 'rgba(67, 20, 7, 0.18)',
    },
    glacies: {
        fill: '#06b6d4',
        slotTop: 'rgba(14, 116, 144, 0.10)',
        slotBottom: 'rgba(8, 47, 73, 0.18)',
    },
    mikro: {
        fill: '#22c55e',
        slotTop: 'rgba(21, 128, 61, 0.10)',
        slotBottom: 'rgba(5, 46, 22, 0.18)',
    },
    devourer: {
        fill: '#8b5cf6',
        slotTop: 'rgba(109, 40, 217, 0.10)',
        slotBottom: 'rgba(46, 16, 101, 0.18)',
    },
    viridis: {
        fill: '#84cc16',
        slotTop: 'rgba(77, 124, 15, 0.10)',
        slotBottom: 'rgba(26, 46, 5, 0.18)',
    },
    tesla: {
        fill: '#60a5fa',
        slotTop: 'rgba(37, 99, 235, 0.10)',
        slotBottom: 'rgba(23, 37, 84, 0.18)',
    },
    chimera: {
        fill: '#d946ef',
        slotTop: 'rgba(190, 24, 93, 0.10)',
        slotBottom: 'rgba(76, 5, 25, 0.18)',
    },
    ouroboros: {
        fill: '#facc15',
        slotTop: 'rgba(202, 138, 4, 0.10)',
        slotBottom: 'rgba(66, 32, 6, 0.18)',
    },
};

function _getBossHpThemePalette(bossType) {
    return BOSS_HP_THEME_PALETTE[bossType] || {
        fill: '#dc2626',
        slotTop: 'rgba(96, 28, 44, 0.06)',
        slotBottom: 'rgba(40, 8, 16, 0.14)',
    };
}

const MINION_COLLISION_FRAME_ASSETS = {
    ignis: {
        key: 'minion:ignis:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_ignis_1x1.png',
        shape: 'polygon',
    },
    glacies: {
        key: 'minion:glacies:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_glacies_1x1.png',
        shape: 'polygon',
    },
    mikro: {
        key: 'minion:mikro:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_mikro_1x1.png',
        shape: 'polygon',
    },
    devourer: {
        key: 'minion:devourer:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_devourer_1x1.png',
        shape: 'polygon',
    },
    viridis: {
        key: 'minion:viridis:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_viridis_1x1.png',
        shape: 'polygon',
    },
    tesla: {
        key: 'minion:tesla:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_tesla_1x1.png',
        shape: 'polygon',
    },
    chimera: {
        key: 'minion:chimera:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_chimera_1x1.png',
        shape: 'polygon',
    },
    ouroboros: {
        key: 'minion:ouroboros:1x1',
        path: 'assets/sprites/enemies/frames/frame_minion_ouroboros_1x1.png',
        shape: 'polygon',
    },
};

const OUROBOROS_ATTACHMENT_SLOT_ASSETS = {
    aegis: 'assets/sprites/enemies/composites/enemy_ouroboros_orbit_echo_aegis_1x1_idle.png',
    graft: 'assets/sprites/enemies/composites/enemy_ouroboros_orbit_echo_graft_1x1_idle.png',
    brood: 'assets/sprites/enemies/composites/enemy_ouroboros_orbit_echo_brood_1x1_idle.png',
    stride: 'assets/sprites/enemies/composites/enemy_ouroboros_orbit_echo_stride_1x1_idle.png',
    maw: 'assets/sprites/enemies/composites/enemy_ouroboros_orbit_echo_maw_1x1_idle.png',
    surge: 'assets/sprites/enemies/composites/enemy_ouroboros_orbit_echo_surge_1x1_idle.png',
};

// ==================== 敌人底层纹理缓存 ====================
// @perf-impact: _initTexture 同步创建 OffscreenCanvas，批量刷怪时密集分配引发进场卡顿。
// 纹理为静态只读（仅 drawImage 读取，从不修改），故按「类型|尺寸|seed桶|gloss」共享同一画布。
// seed 量化到 _TEXTURE_SEED_BUCKETS 桶，使同类同尺寸敌人复用纹理（微观叠加层差异不可见）。
const _enemyTextureCache = new Map();
const _ENEMY_TEXTURE_CACHE_MAX = 160;
const _TEXTURE_SEED_BUCKETS = 16;

// ==================== Enemy 类 ====================
// ═══════════════════════════════════════════════════════════════════════════════
// [v15.4 · CBL 五层复利] 纯数学内核（05 §A.3 / 03 §B.2–B.7）
//
// 设计约束：
//  1. 唯一事实源是 `CONFIG.balance.v154Compound`（config.js 提供）。本块只做
//     「节点表插值 + 硬钳」，不含任何可调数字；数字改了只需改配置。
//  2. `damage_calc.js` 的 `calcCompound*` 与这里是同一套公式；enemy.js 不 import
//     damage_calc.js（后者 import entities.js → 会形成循环依赖），因此在此保留
//     最小实现，并由 `v154_calcHpScale` / `v154_calcCompoundRoundEnemyHp` 导出给
//     spawn_system.js 复用，保证「血量 / Boss 曲线 / 伤害」共用同一条数学。
//  3. 纯函数、无副作用、对 NaN / ±Inf / 越界输入一律回落到安全值，便于单测。
// ═══════════════════════════════════════════════════════════════════════════════
const V154_LAYER_KEYS = ['pin', 'cat', 'rxn', 'od'];
const V154_CAT_TIERS = [{ maxDepth: 9, upc: 1 }, { maxDepth: 19, upc: 2.5 }, { maxDepth: Infinity, upc: 3.6 }];
const V154_PIN_P95 = [[5, 1], [6, 1.11], [15, 1.45], [30, 1.95], [60, 3.05], [100, 3.75], [150, 4.0]];
/** 活体晶石原型缺省值（03 §A.3 表；`CONFIG.balance.livingEnemies.archetypes` 覆盖） */
const V154_LIVING_DEFAULTS = {
    'α_flea': {
        startRound: 8, hpMult: 0.6, moveInterval: 1, volley: 1, spreadDeg: 0,
        speed: 3.2, shotHp: 1, lineDamage: 1, charge: 1, shape: 'diamond',
        color: '#e879f9', shotsPerWave: 1, chargeTurns: 0, splitOnIntercept: 0, label: '针晶',
    },
    'α_swoop': {
        startRound: 11, hpMult: 0.8, moveInterval: 1, volley: 3, spreadDeg: 14,
        speed: 2.2, shotHp: 1, lineDamage: 1, charge: 1, shape: 'triangle',
        color: '#d946ef', shotsPerWave: 1, chargeTurns: 0, splitOnIntercept: 0, label: '晶翼',
    },
    'β_spire': {
        startRound: 16, hpMult: 2.5, moveInterval: 3, volley: 1, spreadDeg: 0,
        speed: 1.6, shotHp: 2, lineDamage: 2, charge: 2, shape: 'hexagon',
        color: '#f0abfc', shotsPerWave: 0.5, chargeTurns: 2, splitOnIntercept: 3, label: '晶迫',
    },
};

function v154ReadConfig() {
    const cfg = CONFIG && CONFIG.balance && CONFIG.balance.v154Compound;
    return cfg && typeof cfg === 'object' ? cfg : null;
}

/** v15.4 复利系统是否开启（回滚开关：`CONFIG.balance.v154Compound.enabled === false`） */
export function v154_isCompoundEnabled() {
    const cfg = v154ReadConfig();
    return !!(cfg && cfg.enabled !== false);
}

/** 构筑档 τ：0..3，非有限 → 0 */
export function v154_clampTier(tau) {
    const n = Number(tau);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(3, Math.floor(n)));
}

function v154Num(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

/** 与 damage_calc.softCapHyperbolic 同式（C¹ 双曲渐近软上限） */
function v154SoftCapHyperbolic(value, knee = 1.0, maxCap = 1.25) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    const k = Math.max(0, v154Num(knee, 1.0));
    const cap = Math.max(k + 0.0001, v154Num(maxCap, k + 1));
    if (v <= k) return v;
    const excess = v - k;
    const span = cap - k;
    return k + span * (excess / (excess + span));
}

/** 深度爬坡 s(d)：d ≤ gateStartDepth → 0（R1–R5 全层恒 1.00） */
export function v154_calcDepthRamp(depth) {
    const cfg = v154ReadConfig();
    if (!cfg) return 0;
    const gate = Math.max(0, v154Num(cfg.gateStartDepth, 5));
    const d = Math.max(1, v154Num(depth, 1));
    if (d <= gate) return 0;
    const rho = Math.max(0.0001, v154Num(cfg.rampRho, 20));
    const ref = Math.max(gate + 0.0001, v154Num(cfg.rampRefDepth, 100));
    const raw = Math.log1p((d - gate) / rho) / Math.log1p((ref - gate) / rho);
    const capped = v154SoftCapHyperbolic(raw, 1.0, v154Num(cfg.endlessSoftCap, 1.25));
    const ramp = Math.pow(capped, v154Num(cfg.rampPow, 1.5));
    return Number.isFinite(ramp) && ramp >= 0 ? ramp : 0;
}

/** 层上限 cap_k(d) = 1 + (capMax_k − 1)·s(d) */
export function v154_calcLayerCap(layer, depth) {
    const cfg = v154ReadConfig();
    const capMax = v154Num(cfg && cfg.layers && cfg.layers[layer] && cfg.layers[layer].capMax, 1);
    if (!(capMax > 1)) return 1;
    return 1 + (capMax - 1) * v154_calcDepthRamp(depth);
}

function v154LogInterp(knots, depth, col, fallback) {
    if (!Array.isArray(knots) || knots.length === 0) return fallback;
    const rows = knots.filter((row) => Array.isArray(row) && row.length > col && Number.isFinite(Number(row[0])));
    if (!rows.length) return fallback;
    const d = Math.max(1, v154Num(depth, 1));
    if (d <= Number(rows[0][0])) return v154Num(rows[0][col], fallback);
    for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1];
        const b = rows[i];
        if (d <= Number(b[0])) {
            const span = Number(b[0]) - Number(a[0]);
            const x = span > 0 ? (d - Number(a[0])) / span : 1;
            const av = Math.max(1e-9, v154Num(a[col], fallback));
            const bv = Math.max(1e-9, v154Num(b[col], fallback));
            return Math.exp(Math.log(av) * (1 - x) + Math.log(bv) * x);
        }
    }
    return v154Num(rows[rows.length - 1][col], fallback);
}

/** 上游硬上限 Upc_k(d)：只降不升，全部指回 01/02/03 的生产方表 */
export function v154_calcLayerUpc(layer, depth) {
    const cfg = v154ReadConfig();
    const d = Math.max(1, v154Num(depth, 1));
    const layers = (cfg && cfg.layers) || {};
    const layerCfg = layers[layer] || {};
    if (layer === 'pin') {
        // 01 §5.3 U_pin p95 曲线（config: layers.pin.upcKnots）
        const knots = Array.isArray(layerCfg.upcKnots) ? layerCfg.upcKnots : V154_PIN_P95;
        return Math.max(1, v154LogInterp(knots, d, 1, 1));
    }
    if (layer === 'cat') {
        // 02 §4.4：R1–9 ≡1.0 / R10–19 ≤2.5 / R20+ ≤3.6（config: layers.cat.upcSteps）
        const steps = Array.isArray(layerCfg.upcSteps) ? layerCfg.upcSteps : null;
        if (steps && steps.length) {
            for (const step of steps) {
                if (!Array.isArray(step)) continue;
                const maxDepth = step[0];
                if (maxDepth === null || maxDepth === undefined || d <= Number(maxDepth)) {
                    return Math.max(1, v154Num(step[1], 1));
                }
            }
            return Math.max(1, v154Num(steps[steps.length - 1][1], 1));
        }
        for (const tier of V154_CAT_TIERS) if (d <= tier.maxDepth) return tier.upc;
        return 3.6;
    }
    if (layer === 'rxn') {
        const steps = Math.max(0, v154Num(layerCfg.maxSteps, 8));
        return 1 + v154Num(layerCfg.perStep, 0.5) * steps;
    }
    if (layer === 'od') {
        const resCap = Math.max(0, v154Num(layerCfg.resonanceCap, 12));
        return 1 + v154Num(layerCfg.perResonance, 0.35) * resCap;
    }
    if (layer === 'vuln') {
        return v154Num(layerCfg.floor, 1.35) * (1 + v154Num(layerCfg.perMatchedAttr, 0.25) * 2);
    }
    return 1;
}

/** 唯一层算子：M_k = min(max(1,U_k), cap_k(d), Upc_k(d))；非有限/≤1 → 1 */
export function v154_calcLayerMult(layer, u, depth) {
    const value = v154Num(u, 1);
    if (!(value > 1)) return 1;
    const effCap = Math.min(v154_calcLayerCap(layer, depth), v154_calcLayerUpc(layer, depth));
    const mult = Math.min(value, effCap);
    return Number.isFinite(mult) && mult >= 1 ? mult : 1;
}

/** 破绽层：未暴露 = 1；暴露 = max(floor, min(cap_vuln(d), floor·(1+per·m))) */
export function v154_calcVulnMult(depth, exposed, matchedAttrs = 0) {
    if (!exposed) return 1;
    const cfg = v154ReadConfig();
    const l = (cfg && cfg.layers && cfg.layers.vuln) || {};
    const floor = Math.max(1, v154Num(l.floor, 1.35));
    const per = v154Num(l.perMatchedAttr, 0.25);
    const m = Math.max(0, Math.min(2, Math.floor(v154Num(matchedAttrs, 0))));
    const cap = v154_calcLayerCap('vuln', depth);
    const upc = floor * (1 + per * m);
    const out = Math.max(floor, Math.min(cap, upc));
    return Number.isFinite(out) && out >= 1 ? out : 1;
}

/** 与 damage_calc.calcRoundBaseEnemyHp 逐位一致的旧版基准血量（τ0 基准） */
function v154LegacyRoundBaseHp(round) {
    const b = (CONFIG && CONFIG.balance) || {};
    const r = Math.max(1, Math.floor(v154Num(round, 1)));
    const openingCap = b.openingEnemyHpCaps && b.openingEnemyHpCaps[r];
    if (Number.isFinite(openingCap) && openingCap > 0) return Math.floor(openingCap);
    const baseHp = v154Num(b.enemyBaseHp, 6);
    const perRound = v154Num(b.enemyHpPerRound, 4);
    const exp = v154Num(b.hpExponent, 1.055);
    return Math.max(1, Math.floor((baseHp + r * perRound) * Math.pow(exp, Math.max(0, r - 5))));
}

/** H(d,τ)：τ0 或 d ≤ 5 恒 1（τ0 ≡ V15.3 逐位一致） */
export function v154_calcHpScale(depth, tau = 0) {
    const cfg = v154ReadConfig();
    if (!cfg || cfg.enabled === false) return 1;
    const d = Math.max(1, v154Num(depth, 1));
    const t = v154_clampTier(tau);
    if (t === 0) return 1;
    if (d <= v154Num(cfg.gateStartDepth, 5)) return 1;
    const value = v154LogInterp(cfg.hpKnots, d, t + 1, 1);
    return Number.isFinite(value) && value > 0 ? value : 1;
}

/** BM(d,τ)：τ0 与 d ≤ 5 恒 `boss.mult`（= 8.5，与 V15.3 bossMult 一致） */
export function v154_calcBossMult(depth, tau = 0) {
    const cfg = v154ReadConfig();
    const base = v154Num(cfg && cfg.boss && cfg.boss.mult, 8.5);
    if (!cfg || cfg.enabled === false) return base;
    const d = Math.max(1, v154Num(depth, 1));
    const t = v154_clampTier(tau);
    if (t === 0) return base;
    if (d <= v154Num(cfg.gateStartDepth, 5)) return base;
    const value = v154LogInterp(cfg.boss && cfg.boss.multKnots, d, t + 1, base);
    return Number.isFinite(value) && value > 0 ? value : base;
}

/** HP_c(d,τ) = ⌊calcRoundBaseEnemyHp(d) · H(d,τ)⌋，硬上限 1e12 */
export function v154_calcCompoundRoundEnemyHp(depth, tau = 0) {
    const cfg = v154ReadConfig();
    const d = Math.max(1, Math.floor(v154Num(depth, 1)));
    const legacy = v154LegacyRoundBaseHp(d);
    const ceil = v154Num(cfg && cfg.hpCeilAbs, 1e12);
    const scaled = Math.floor(legacy * v154_calcHpScale(d, tau));
    if (!Number.isFinite(scaled) || scaled < 1) return Math.max(1, Math.min(ceil, legacy));
    return Math.max(1, Math.min(ceil, scaled));
}

/** clampHit = round(min(1e12, 40·HP_c(d,τ), max(0, finite(x)))) */
export function v154_calcClampHit(value, depth, tau = 0) {
    const cfg = v154ReadConfig();
    const raw = v154Num(value, 0);
    const ceil = v154Num(cfg && cfg.hitCeilAbs, 1e12);
    const mult = v154Num(cfg && cfg.hitCeilMult, 40);
    const capByHp = mult * v154_calcCompoundRoundEnemyHp(depth, tau);
    return Math.round(Math.min(ceil, capByHp, Math.max(0, raw)));
}

class Enemy {
    constructor(x, y, width, height, hp, maxHp = hp, type = 'normal', affixes = [], combatHost = null) {
        this.combatHost = combatHost;
        const random = combatHost?.combatRandom || Math.random;
        this.pos = new Vec2(x, y);
        this.width = width;
        this.height = height;
        this.collisionShape = 'aabb'; // 默认碰撞形状为 AABB
        this.collisionData = null; // 碰撞形状数据
        this.hp = hp;
        this.maxHp = maxHp;

        // [新增] 护盾充能层数 (默认为0，生成时在core.js中赋值)
        this.shieldCharges = 0;

        // --- [新增/修改] 血条动画相关 ---
        this.displayHp = this.hp;      // 真实血条的显示值 (平滑过渡)
        this.delayedHp = this.hp;      // 白色延迟血条的值
        this.greenHp = this.hp;        // [新增] 绿色回血血条的值
        this.whiteBarTimer = 0;        // 延迟缓冲计时器
        this.greenBarTimer = 0;        // [新增] 绿色回血计时器

        this.hpDropTimer = 0;
        this.active = true;
        this.type = type;
        this.gridCols = type === 'boss' ? 3 : 1;
        this.gridRows = type === 'boss' ? 2 : 1;
        this.affixes = affixes;
        this._runeBearerTempAffix = null;
        this._runeBearerBaseAffixes = null;
        this._runeBearerTempShieldCharges = 0;
        this._runeBearerRollTimer = 0;
        this.adaptiveRuneElement = null;
        this._adaptiveRuneShiftTimer = 0;
        this._adaptiveRuneLastReason = null;
        // [架构] elite/boss 由 spawn_system.js 通过 e.type 直接赋值，不再从 affixes 隐式转换
        this.hitTimer = 0;
        this._hitFlashTimer = 0;
        this.dropTargetY = y;
        this.justSpawned = true;
        this.temp = 0;
        this.bumpOffsetY = 0;
        this._blastOffsetX = 0;
        this._blastOffsetY = 0;
        // [Ver 13.1] 疾风网格安全聚怪 / 飞剑剑痕 / 磁暴引雷针状态字段
        this._vortexPullX = 0;
        this._vortexPullY = 0;
        this._snapTargetX = null;
        this._snapTargetY = null;
        this._snapLerpTimer = 0;
        this._snapVisualOffsetX = 0;
        this._snapVisualOffsetY = 0;
        this._windSlowTurns = 0;
        this._windSlowOffGrid = false;
        this._swordScars = 0;
        this._lightningRodTurns = 0;
        this.isFrozenCurrentTurn = false;
        this.frozenCount = 0; // [温度衰减] 该敌人累计被冰冻的次数，每次被冰冻后温度降低效果乘以 0.9^frozenCount

        // [新属性] 毒素（venom）：[Ver 17.2] 以「伤害数值」为权威计量——
        // venomDamage = 每回合结算的毒伤本金；venomStacks 仅作 round(venomDamage) 的兼容镜像（旧 UI/战报读取）。
        this.venomDamage = 0;
        this.venomStacks = 0;

        // 视觉种子
        this.visualSeed = random();

        // === E1: 静态倾斜角度（一次性预计算，不在 update/draw 中重算）===
        // 普通敌人：最大 ±2.5°（弧度约 ±0.044），elite ±1.5°，boss 不倾斜
        this._staticTilt = (this.visualSeed - 0.5) * CONFIG.enemyRender.staticTiltMax;
        if (this.type === 'boss') this._staticTilt = 0;
        else if (this.type === 'elite') this._staticTilt *= 0.6;

        this.hasActedThisTurn = false;
        this.actionPhase = 'idle'; // 'idle', 'telegraphing', 'acting'
        this.telegraphTimer = 0;   // 预警倒计时
        this.actionIcon = '';      // 即将触发的动作图标
        this.actionName = '';      // 动作名称
        this.telegraphIntent = null; // 本回合预告意图：图标、标签、颜色与强度

        // === [v15.4 · 03 §A.3/§A.9] 晶石寄生活体敌人 / CBL 逐敌人状态（全部可存档） ===
        this._livingArchetype = null;     // 'α_flea' | 'α_swoop' | 'β_spire' | null（普通敌人为 null）
        this._livingId = null;            // 晶弹归属稳定 id（存档以 ownerId 复连）
        this._livingCooldown = 0;         // 距离下一次晶弹齐射的回合数
        this._livingShotsFired = 0;       // 已发射次数（诊断/验收用）
        this._spireCharge = 0;            // β_spire 蓄力回合计数
        this._rxnEscalation = 0;          // 本回合已触发的「不同反应 id」数（敌方回合开始清零）
        this._rxnIds = [];                // 本回合反应 id 去重集合
        this._cblDotMult = 1;             // DoT 乘子 = sqrt(施加时的 M_normal)，回合末 ×0.5
        this._cblLedgerMult = 1;          // 最近一次复利命中的 M，供 derived 子伤害「只乘一次」
        this._cblLastBreakdown = null;    // 最近一次复利分解（HUD / 验收）
        this._cblSpillDone = false;       // 溢出连锁只传 1 跳
        this.crystalFractureTurns = 0;    // 晶片命中挂的破绽脆弱（非 Boss 吃地板 1.35）

        // Boss 专属属性（普通敌人为 undefined）
        this.bossType = undefined;      // Boss 类型 ID（如 'ignis', 'glacies' 等）
        this.bossName = undefined;      // Boss 显示名称
        this.berserked = false;         // 是否已进入狂暴阶段
        this.rotationTurnCount = 0;     // 奥罗波罗斯词缀轮转计数器
        this.rotationIndex = 0;         // 奥罗波罗斯当前词缀组索引
        this.ouroborosOrbitStates = []; // 奥罗波罗斯六附体槽状态：封印回合、打断次数
        this.ouroborosOrbitDisruptions = 0;
        this._ouroborosOrbitInitialized = false;
        this._ouroborosOrbitPulseTimer = 0;
        this._ouroborosOrbitDisruptTimer = 0;
        this._ouroborosLastAction = null;
        this._ouroborosDamageGateProgress = 0;
        this._ouroborosDamageGateSeq = 0;
        this._ouroborosLastDamageGateAction = null;

        this.swordMarks = 0; // 剑痕标记层数
        this.markTimer = 0;  // 标记持续时间
        this.swordMarks = 0;
        this.markTimer = 0;
        this.stuckSwords = []; // [新增] 存储插在身上的子剑对象
        this.swordCracks = [];
        this.fissures = [];
        const crackCount = 3; // 裂纹数量

        if (this.markTimer > 0) {
            this.markTimer -= timeScale;
            if (this.markTimer <= 0) this.swordMarks = 0;
        }

        for(let i=0; i<crackCount; i++) {
            const points = [];
            // 1. 随机起点 (在边界上)
            const angle = random() * Math.PI * 2;
            // 半径略小于宽的一半，保证在身体内部
            const startDist = (width/2) * 0.8;
            const start = new Vec2(Math.cos(angle) * startDist, Math.sin(angle) * startDist);
            points.push(start);

            // 2. 随机终点 (在对面)
            // 角度偏移 120~240度，保证裂纹是横穿的
            const endAngle = angle + Math.PI + (random() - 0.5);
            const endDist = (width/2) * 0.8;
            const end = new Vec2(Math.cos(endAngle) * endDist, Math.sin(endAngle) * endDist);

            // 3. 生成 2-3 个中间断点 (Jitter Nodes)
            // 模拟岩石/冰层不规则的受力断裂
            const steps = 3;
            for(let j=1; j<steps; j++) {
                const t = j / steps;
                // 线性插值位置
                const lerpX = start.x + (end.x - start.x) * t;
                const lerpY = start.y + (end.y - start.y) * t;

                // 垂直于路径方向的随机扰动
                const jitter = (random() - 0.5) * (width * 0.4);

                points.push(new Vec2(lerpX + jitter, lerpY + jitter));
            }
            points.push(end);
            this.fissures.push(points);
        }

        this.hasActedThisTurn = false;
        this.scanFeedbackTimer = 0;
        this.shieldHitTimer = 0; // 护盾受击反馈计时器
        this._shieldBreakTimer = 0; // 护盾破碎反馈计时器
        this._wardBlockTimer = 0; // 偏折屏障拦截反馈计时器
        this._wardBreakTimer = 0; // 偏折屏障破碎反馈计时器
        this._defenseImpactFx = {}; // 防御层受击方向快照（瞬时视觉态，不持久化）
        this.radiantAegis = 0; // 流彩护盾数值护盾
        this.radiantAegisMax = 0;
        this.radiantAegisBroken = false;
        this._radiantAegisPulseTimer = 0;
        this._radiantAegisBreakTimer = 0;
        this._shieldAssimilationTimer = 0; // 流彩扩盾转化为普通护盾的短反馈
        this._shieldAssimilationDuration = 0;
        this._shieldAssimilationFromX = 0;
        this._shieldAssimilationFromY = -1;
        this.energyArmorShield = 0; // 蓄能甲转换出的临时数值护盾
        this._energyArmorBlockTimer = 0;
        this.livingArmorHp = 0; // 活体护甲当前生命
        this.livingArmorMax = 0;
        this.livingArmorBaseMax = 0;
        this.livingArmorStacked = false;
        this.livingArmorBroken = false;
        this._livingArmorHitTimer = 0;
        this._livingArmorBreakTimer = 0;
        this._armorSporeTrailTimer = 0;
        this._armorSporeTrailDuration = 0;
        this._armorSporeTrailFromX = 0;
        this._armorSporeTrailFromY = 0;
        this._phaseShieldTurn = 0;
        this.phaseShieldDisabledThisTurn = false;
        this._phaseShieldInitialApplied = false;
        this._phaseShieldBlockTimer = 0;
        this._phaseShieldBreakTimer = 0;
        this._lowDamageImmuneBlockTimer = 0;
        this._overloadDamageThisTurn = 0;
        this._overloadBonusThisTurn = 0;
        this._carrierCooldown = 0;
        this._bossVulnerabilityProgress = 0;
        this._bossVulnerabilityThreshold = 0;
        this._bossVulnerabilityThresholdMult = 1; // 每次累积满破绽并恢复后 *=(1+growth)，破绽槽上限永久增长
        this._bossVulnerabilityPendingThresholdGrowth = false; // 破绽已触发、等待恢复时结算上限增长
        this._bossVulnerabilityMode = null;
        this._bossVulnerabilityVisualAttrs = [];
        this._bossVulnerabilityVisualRatio = 0;
        this._bossVulnerabilityExposedTurns = 0;
        this._bossVulnerabilityExposedHits = 0; // legacy compatibility; use exposed turns for new logic
        this._bossVulnerabilityExposedPart = null;
        this.bossOwnerId = undefined; // Boss 入场转化出的专属敌人归属
        this.bossMinionRole = undefined;
        this.bossMechanicTags = [];
        this.visualAssetKey = null;
        this.furnacePressure = 0; // Ignis 专属：100℃以上不烧伤，转为温压
        this.furnacePressureThreshold = 0;
        this._furnacePressurePulseTimer = 0;
        this.teslaFieldPower = 0;
        this.teslaFieldPowerMax = 0;
        this._teslaSummonCharge = 0;
        this._teslaGroundedTurns = 0;
        this._teslaChargedTurns = 0;
        this._teslaGrantedHaste = false;
        this._teslaShockTimer = 0;
        this.devourerFeedStacks = 0;
        this._devourerDigestCooldown = 0;
        this._devourerSummonCooldown = 0;
        this._devourerMawPulseTimer = 0;
        this._devourerPullTimer = 0;
        this.chimeraFeedStacks = 0;
        this.chimeraInheritedStatusCount = 0;
        this.chimeraHeatStacks = 0;
        this.chimeraFrostStacks = 0;
        this.chimeraRadiantConversions = 0;
        this._chimeraDigestCooldown = 0;
        this._chimeraSummonCooldown = 0;
        this._chimeraMawPulseTimer = 0;
        this._chimeraPullTimer = 0;
        this.frostSeamTurns = 0;
        this._glaciesFrostSeamReduction = 0;
        this._glaciesFrostSeamPulseTimer = 0;
        this._glaciesSeamPulseTimer = 0;
        this._glaciesSeamSkipTurns = 0;
        this.viridisSporeBloom = 0;
        this._viridisSporePulseTimer = 0;
        this._viridisSporeCorrodedTurns = 0;
        this._bossVulnerabilitySuppressedEnrage = false;
        this._bossVulnerabilityBreakTimer = 0;
        this._bossVulnerabilityRecoverTimer = 0;
        this._jumpFxTimer = 0; // 跳越伪 3D 反馈计时器
        this._jumpFxDuration = 28;
        this._jumpFxRows = 1;
        this._jumpFxStartY = 0;
        this._jumpFxTargetY = 0;
        // === Boss 入场动画 ===
        // entranceTimer: 入场动画帧计数器，>0 时播放入场动画
        // 阶段 1 (90→60): Boss 从屏幕外高速坠入
        // 阶段 2 (60→30): 落地冲击波 + 红色光圈扩散
        // 阶段 3 (30→0):  Boss 名称文字放大淡出
        this.entranceTimer = 0;

        // === A3: 受击 Squash & Stretch 形变 ===
        // _hitImpact: 受击形变强度（单次伤害 / maxHp，clamp 到 0~hitImpactMax）
        this._hitImpact = 0;

        // === D4: 激光照射抖动反馈 ===
        // 照射抖动计时器（帧数）
        this._laserHitTimer = 0;
        // 照射抖动当前强度（0-1）
        this._laserHitIntensity = 0;

        // === Layer 1.5: 预计算底层纹理 (OffscreenCanvas) ===
        // 基于 visualSeed 一次性生成静态纹理，每帧仅执行一次 drawImage
        this._textureCanvas = null;
        if (!combatHost?.suppressCombatEffects) this._initTexture(width, height);

        // === [Phase 5B Task 5.B3] SpriteRenderer 初始化 ===
        // bossType 在构造时可能尚未赋值，由 spawn_system.js 调用 initSprite() 完成
        this._spriteRenderer = null;
        this._spriteLastMs = 0; // 上次 update 的时间戳（ms）
        this._spriteVisualKey = '';
        this._visualAssetKey = '';
        this._visualOverlayKey = '';
        this._visualFrameKey = '';
        this._visualFramePath = '';
        this._usesEliteGolemAffixComboSprite = false;
        this._collisionFrameImage = null;
        this._affixOverlayImages = [];
        if ((this.affixes || []).includes('runeBearer')) {
            this._tickRuneBearerForTurn(null);
        }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // [v15.4 · 03 §A.3–§A.5] 晶石寄生活体敌人
    //   原型数值全部来自 `CONFIG.balance.livingEnemies.archetypes`，缺省回落到
    //   03 §A.3 表；本类只实现「意图 → 预警 → 齐射 → 机动」的行为骨架。
    // ══════════════════════════════════════════════════════════════════════════
    _v154Game() {
        return this.combatHost
            ?? (typeof globalThis !== 'undefined' ? globalThis.game : null)
            ?? null;
    }

    _v154LivingConfig() {
        const key = this._livingArchetype;
        if (!key) return null;
        if (this._livingCfgCache && this._livingCfgCacheKey === key) return this._livingCfgCache;
        const le = (CONFIG.balance && CONFIG.balance.livingEnemies) || null;
        const table = (le && le.archetypes) || {};
        const ascii = { 'α_flea': 'alpha_flea', 'α_swoop': 'alpha_swoop', 'β_spire': 'beta_spire' };
        const raw = table[ascii[key]] || table[key] || null;
        const defaults = V154_LIVING_DEFAULTS[key] || null;
        if (!raw && !defaults) return null;
        const base = defaults || {};
        const crystal = (raw && raw.crystal) || {};
        const spread = (raw && raw.spread) || {};
        const cfg = {
            ...base,
            key,
            startRound: v154Num(raw && raw.minRound, v154Num(base.startRound, 8)),
            hpMult: v154Num(raw && raw.hpMult, v154Num(base.hpMult, 1)),
            move: (raw && typeof raw.move === 'string') ? raw.move : (base.move || 'static'),
            moveInterval: v154Num(raw && raw.moveInterval, v154Num(base.moveInterval, 1)),
            shotsPerWave: v154Num(raw && raw.shotsPerWave, v154Num(base.shotsPerWave, 1)),
            chargeTurns: v154Num(raw && raw.chargeTurns, v154Num(base.chargeTurns, 0)),
            shape: (raw && raw.shape) || base.shape || 'diamond',
            label: (raw && raw.name) || base.label || '晶弹',
            color: (raw && raw.color) || base.color || '#e879f9',
            volley: Math.max(1, Math.floor(v154Num(spread.count, v154Num(base.volley, 1)))),
            spreadDeg: v154Num(spread.deg, v154Num(base.spreadDeg, 0)),
            speed: v154Num(crystal.speed, v154Num(base.speed, 2.2)),
            shotHp: v154Num(crystal.hp, v154Num(base.shotHp, 1)),
            lineDamage: v154Num(crystal.wallDamage, v154Num(base.lineDamage, 1)),
            charge: v154Num(crystal.charge, v154Num(base.charge, 1)),
            splitOnIntercept: v154Num(raw && raw.splitOnIntercept, v154Num(base.splitOnIntercept, 0)),
        };
        this._livingCfgCache = cfg;
        this._livingCfgCacheKey = key;
        return cfg;
    }

    /** 是否为 v15.4 活体晶石敌人 */
    isLivingCrystalEnemy() {
        return !!this._livingArchetype;
    }

    /** 本回合是否应该预告 `crystal_volley` */
    _v154LivingIntent() {
        const cfg = this._v154LivingConfig();
        if (!cfg) return null;
        if (this.isFrozenCurrentTurn) return null;
        if ((this._livingCooldown || 0) > 0) return null;
        return {
            key: 'crystal_volley',
            icon: '◆',
            name: '晶弹',
            label: cfg.label || '晶弹',
            color: cfg.color || '#e879f9',
            tone: 200,
            severity: 2,
        };
    }

    /**
     * 齐射晶弹：写入 `game.enemyProjectiles`（telegraph 态），由 combat_system 推进
     * telegraph → flight → 结算。β_spire 先蓄力 `chargeTurns` 个敌方回合再发。
     * @returns {number} 本次实际生成的晶弹数量
     */
    _v154FireCrystalVolley(game) {
        const g = game || this._v154Game();
        if (!g) return 0;
        const cfg = this._v154LivingConfig();
        if (!cfg) return 0;

        const shotsCfg = (CONFIG.balance && CONFIG.balance.livingEnemies && CONFIG.balance.livingEnemies.shots) || {};
        const maxInFlight = Math.max(0, Math.floor(v154Num(shotsCfg.maxInFlight, 6)));
        if (!Array.isArray(g.enemyProjectiles)) g.enemyProjectiles = [];
        const list = g.enemyProjectiles;
        const inFlight = list.filter((s) => s && s.state !== 'settled' && s.state !== 'dead').length;
        if (inFlight >= maxInFlight) {
            this._livingCooldown = Math.max(1, this._livingCooldown || 1);
            return 0;
        }

        // β_spire：蓄力 N 个敌方回合（N = chargeTurns）后再发；最后一个蓄力回合就开火，
        // 所以实数节奏 = 1/2 波（与 §A.3「0.5 发/波」一致），预警仍持续 2 个回合。
        const chargeTurns = Math.max(0, Math.floor(v154Num(cfg.chargeTurns, 0)));
        if (chargeTurns > 0 && ((this._spireCharge || 0) + 1) < chargeTurns) {
            this._spireCharge = (this._spireCharge || 0) + 1;
            if (!g.suppressCombatEffects && typeof g.spawn_createFloatingText === 'function') {
                g.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 16, `蓄力 ${this._spireCharge}/${chargeTurns}`, cfg.color || '#f0abfc', 12);
            }
            return 0;
        }
        this._spireCharge = 0;

        const volley = Math.max(1, Math.floor(v154Num(cfg.volley, 1)));
        const spread = (v154Num(cfg.spreadDeg, 0) * Math.PI) / 180;
        const speed = Math.max(0.2, v154Num(cfg.speed, 2.2));
        const radius = Math.max(4, v154Num(cfg.shotRadius, v154Num(shotsCfg.crystalRadiusPx, 9)));
        const lifeFrames = Math.max(60, Math.floor(v154Num(shotsCfg.lifeFrames, 600)));
        const telegraphFrames = Math.max(0, Math.floor(v154Num(
            shotsCfg.telegraphFrames ?? (CONFIG.enemyRender && CONFIG.enemyRender.telegraphDuration),
            48,
        )));

        const metrics = (typeof g.getCombatPlayfieldMetrics === 'function') ? g.getCombatPlayfieldMetrics() : null;
        const cannonX = v154Num(metrics && metrics.cannonX, v154Num(g.width, 390) / 2);
        const defeatLineY = v154Num(metrics && metrics.defeatLineY, v154Num(g.height, 844) * 0.8);
        const startX = this.pos.x;
        const startY = this.pos.y + (this.height || 40) * 0.4;
        const baseAngle = Math.atan2(defeatLineY - startY, cannonX - startX);

        if (!this._livingId) {
            this._livingId = `living_${Math.floor(Math.random() * 1e9).toString(36)}_${Math.floor(startX)}`;
        }

        let created = 0;
        for (let i = 0; i < volley; i++) {
            if (inFlight + created >= maxInFlight) break;
            const offset = volley <= 1 ? 0 : (i - (volley - 1) / 2) * spread;
            const angle = baseAngle + offset;
            list.push({
                // 存档字段（§A.9：只存 telegraph 态）
                archetype: this._livingArchetype,
                ownerId: this._livingId,
                lane: Number.isFinite(this._spawnColIndex) ? this._spawnColIndex : null,
                hp: Math.max(1, Math.floor(v154Num(cfg.shotHp, 1))),
                damage: Math.max(1, Math.floor(v154Num(cfg.lineDamage, 1))),
                crystalCharge: Math.max(1, Math.floor(v154Num(cfg.charge, 1))),
                // 运动态（combat_system 推进）
                state: 'telegraph',
                telegraphFrames,
                x: startX,
                y: startY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                speed,
                radius,
                lifeFrames,
                age: 0,
                slowmoUsed: false,
                shape: cfg.shape || 'diamond',
                color: cfg.color || '#e879f9',
                splitOnIntercept: Math.max(0, Math.floor(v154Num(cfg.splitOnIntercept, 0))),
                splitOnParry: Math.max(0, Math.floor(v154Num(cfg.splitOnParry, 0))),
                filled: 0,
            });
            created++;
        }

        if (created > 0) {
            this._livingShotsFired = (this._livingShotsFired || 0) + 1;
            // 蓄力型：蓄力回合本身就充当节奏，不再叠加额外冷却 → 1/(chargeTurns) 波
            const perWave = Math.max(0.05, v154Num(cfg.shotsPerWave, 1));
            this._livingCooldown = chargeTurns > 0 ? 0 : Math.max(1, Math.round(1 / perWave));
            if (!g.suppressCombatEffects && typeof g.spawn_createFloatingText === 'function') {
                g.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 20, volley > 1 ? `晶弹 ×${volley}` : (cfg.label || '晶弹'), cfg.color || '#e879f9', 12);
            }
        }
        return created;
    }

    /** α_flea：同行 ±1–2 列相位跃迁，只落在空格 */
    _livingMove_phaseHop(game) {
        const g = game || this._v154Game();
        if (!g) return false;
        const cellW = Math.max(1, v154Num(g.enemyWidth, this.width || 40));
        const bounds = (typeof g.sys_getCombatBounds === 'function')
            ? g.sys_getCombatBounds()
            : { left: 0, right: v154Num(g.width, 390) };
        const dirs = Math.random() < 0.5 ? [1, -1] : [-1, 1];
        for (const dir of dirs) {
            for (let step = 2; step >= 1; step--) {
                const nx = this.pos.x + dir * step * cellW;
                if (nx - this.width / 2 < bounds.left + 1) continue;
                if (nx + this.width / 2 > bounds.right - 1) continue;
                const occupied = typeof g.calc_isAreaOccupied === 'function'
                    && g.calc_isAreaOccupied(nx, this.dropTargetY, this.width * 0.8, this.height * 0.8, this);
                if (occupied) continue;
                this.pos.x = nx;
                this._jumpFxTimer = Math.max(this._jumpFxTimer || 0, 18);
                this._jumpFxDuration = 28;
                this._jumpFxRows = 0;
                this._jumpFxStartY = this.pos.y;
                this._jumpFxTargetY = this.pos.y;
                if (!g.suppressCombatEffects) {
                    if (typeof g.spawn_createParticle === 'function') {
                        for (let k = 0; k < 3; k++) g.spawn_createParticle(nx, this.pos.y, this._v154LivingConfig()?.color || '#e879f9', 'mist');
                    }
                }
                return true;
            }
        }
        // 无处可跳：原地不动（不越过防线）
        this.bumpOffsetY = -6;
        return false;
    }

    /** α_swoop：俯冲「前进 2 行 → 后撤 1 行」（净 +1 行） */
    _livingMove_swoop(game) {
        const g = game || this._v154Game();
        if (!g) return false;
        const rowH = Math.max(1, v154Num(g.enemyHeight, this.height || 40));
        const startY = this.dropTargetY;
        const blockedAhead = typeof g.calc_isAreaOccupied === 'function'
            && g.calc_isAreaOccupied(this.pos.x, startY + rowH * 2, this.width * 0.8, this.height * 0.8, this);
        if (blockedAhead) return this.advance(rowH, g);
        this._jumpFxTimer = Math.max(this._jumpFxTimer || 0, 16);
        this._jumpFxDuration = 30;
        this._jumpFxRows = 2;
        this._jumpFxStartY = startY;
        this._jumpFxTargetY = startY + rowH;
        this.advance(rowH * 2, g);
        this.advance(-rowH, g);
        return true;
    }

    /** 活体敌人机动分发（在 `_doMove` 中优先于普通下移） */
    _livingMove(game) {
        const cfg = this._v154LivingConfig();
        const move = (cfg && cfg.move) || 'static';
        if (move === 'phaseHop') return this._livingMove_phaseHop(game);
        if (move === 'swoop') return this._livingMove_swoop(game);
        return false;
    }

    /** 是否需要活体机动（phaseHop / swoop，static 走普通下移） */
    _v154HasLivingMove() {
        const cfg = this._v154LivingConfig();
        return !!(cfg && (cfg.move === 'phaseHop' || cfg.move === 'swoop'));
    }

    // ══════════════════════════════════════════════════════════════════════════
    // [v15.4 · 05 §A.5] damageMeta 唯一契约 + CBL 单点复利
    // ══════════════════════════════════════════════════════════════════════════
    _v154Depth(game) {
        const g = game || this._v154Game();
        const raw = g && (g.round ?? g.currentRound ?? g.stageRound);
        return Math.max(1, Math.floor(v154Num(raw, 1)));
    }

    _v154Tau(game) {
        const g = game || this._v154Game();
        return v154_clampTier(g && g.cblBuildTier);
    }

    _v154ResolveDamageMeta(source, explicitMeta) {
        const meta = explicitMeta || (source && source.damageMeta) || null;
        if (meta && typeof meta === 'object') return meta;
        // 未迁移的旧调用：只有带了出膛快照的弹体也走 bullet 语义，其余一律豁免（逐位兼容 V15.3）
        if (source && source.cbl && typeof source.cbl === 'object') {
            return { origin: 'bullet', compounded: false, exemptX: false, shotId: source.shotId ?? null, sourceId: null, spentOnIntercept: !!source._spentOnIntercept, cbl: source.cbl };
        }
        return null;
    }

    _v154IsExposed() {
        if ((this._bossVulnerabilityExposedTurns || 0) > 0) return true;
        if ((this.crystalFractureTurns || 0) > 0) return true;
        return false;
    }

    _v154MatchedAttrCount(source) {
        const cfg = (source && source.config) || {};
        const attrs = Array.isArray(this._bossVulnerabilityVisualAttrs) ? this._bossVulnerabilityVisualAttrs : [];
        if (!attrs.length) return 0;
        const attrKeys = ['pyro', 'cryo', 'lightning', 'venom', 'pierce', 'bounce', 'scatter', 'laser'];
        let matched = 0;
        for (const key of attrKeys) {
            if (!(Number(cfg[key]) > 0)) continue;
            if (!attrs.includes(key)) continue;
            matched++;
            if (matched >= 2) break;
        }
        return matched;
    }

    /** 反应 id 记录入口（combat_system / damage_calc 在触发反应时调用） */
    recordCblReaction(id) {
        if (!id) return this._rxnEscalation || 0;
        const key = String(id);
        if (!Array.isArray(this._rxnIds)) this._rxnIds = [];
        if (!this._rxnIds.includes(key)) {
            const cfg = v154ReadConfig();
            const maxSteps = Math.max(0, Math.floor(v154Num(cfg && cfg.layers && cfg.layers.rxn && cfg.layers.rxn.maxSteps, 8)));
            if (this._rxnIds.length < maxSteps) this._rxnIds.push(key);
        }
        this._rxnEscalation = this._rxnIds.length;
        return this._rxnEscalation;
    }

    /** 由弹药元素推导本发弹体物理上可触发的反应 id（id 池 = 7 基础 + infusion_<el> 整体 1） */
    _v154ReactionIdsFromSource(source) {
        const cfg = (source && source.config) || {};
        const has = (k) => Number(cfg[k]) > 0;
        const elemental = ['pyro', 'cryo', 'lightning', 'venom'].filter(has);
        const ids = [];
        if (has('pyro') && has('cryo')) ids.push('thermal_shock');
        if (has('cryo') && has('lightning')) ids.push('superconduct');
        if (has('pyro') && has('venom')) ids.push('combustion');
        if (has('lightning') && has('venom')) ids.push('electro_corrosion');
        if (has('pyro') && has('lightning')) ids.push('overload_arc');
        if (has('cryo') && has('venom')) ids.push('frost_blight');
        if (elemental.length >= 3) ids.push('elemental_fusion');
        const infusion = (source && source.infusion) || (cfg && cfg.infusion) || null;
        if (infusion && (infusion.element || infusion.type)) ids.push('infusion');
        return ids;
    }

    /** 敌方回合开始：`_rxn*` 清零 + DoT 乘子 ×0.5（§A.9） */
    _cblResetForTurnStart() {
        this._rxnEscalation = 0;
        this._rxnIds = [];
        const dot = v154Num(this._cblDotMult, 1);
        this._cblDotMult = Math.max(0, dot * 0.5);
        if (this.crystalFractureTurns > 0) this.crystalFractureTurns = Math.max(0, this.crystalFractureTurns - 1);
        // 活体晶石：齐射间隔按回合递减
        if (this._livingArchetype) this._livingCooldown = Math.max(0, Math.floor(v154Num(this._livingCooldown, 0)) - 1);
    }

    /**
     * CBL 唯一复利点（在 takeDamage 处理任何防御/扣血之前调用）。
     * 只在 `CONFIG.balance.v154Compound.enabled` 且存在 damageMeta 时生效；
     * 没有任何元数据 → 原值返回（V15.3 逐位兼容）。
     * @returns {{amount:number, multiplier:number, applied:boolean, breakdown:object|null}}
     */
    _v154ApplyCompound(amount, source, explicitMeta) {
        const raw = v154Num(amount, 0);
        const unchanged = { amount, multiplier: 1, applied: false, breakdown: null };
        const cfg = v154ReadConfig();
        if (!cfg || cfg.enabled === false) return unchanged;
        const meta = this._v154ResolveDamageMeta(source, explicitMeta);
        if (!meta) return unchanged;
        const origin = typeof meta.origin === 'string' ? meta.origin : 'bullet';
        if (origin === 'percentHp' || origin === 'enemyShot' || origin === 'enemy') return unchanged;
        if (origin === 'bullet' && (meta.spentOnIntercept === true || (source && source._spentOnIntercept === true))) {
            return { amount: 0, multiplier: 1, applied: false, breakdown: { origin, spentOnIntercept: true } };
        }
        if (!(raw > 0)) return unchanged;

        const game = this._v154Game();
        let depth = meta.cbl && Number.isFinite(Number(meta.cbl.depth)) ? Math.max(1, Math.floor(Number(meta.cbl.depth))) : this._v154Depth(game);
        const tau = this._v154Tau(game);

        // 晶淤（§A.6）：下回合子弹伤害 ×(1−0.12·层数)，在 CBL 之前乘入
        let silt = 1;
        if (origin === 'bullet' || origin === 'shard') {
            const siltCfg = (cfg.silt || (CONFIG.balance && CONFIG.balance.livingEnemies && CONFIG.balance.livingEnemies.silt) || {});
            const stacks = Math.max(0, Math.min(
                Math.floor(v154Num(siltCfg.max, 3)),
                Math.floor(v154Num(game && game.crystalSilt, 0)),
            ));
            silt = Math.max(0, 1 - v154Num(siltCfg.perStack, 0.12) * stacks);
        }

        let mult = 1;
        let breakdown = null;
        if (origin === 'dot') {
            const dotMult = v154Num(this._cblDotMult, 1);
            mult = dotMult > 0 ? dotMult : 1;
        } else if (origin === 'derived') {
            if (meta.compounded === true) {
                mult = 1; // 上游已复利，不再乘
            } else {
                mult = Math.max(1, Math.min(1e6, v154Num(meta.ledgerMult, this._cblLedgerMult || 1)));
            }
        } else {
            const cbl = (meta.cbl && typeof meta.cbl === 'object') ? meta.cbl : (source && source.cbl) || null;
            if (!cbl) return unchanged;
            if (Number.isFinite(Number(cbl.depth))) depth = Math.max(1, Math.floor(Number(cbl.depth)));
            const pin = v154_calcLayerMult('pin', cbl.pin, depth);
            const cat = origin === 'skill' ? 1 : v154_calcLayerMult('cat', cbl.cat, depth);
            const od = v154_calcLayerMult('od', cbl.od, depth);
            const rxnCfg = (cfg.layers && cfg.layers.rxn) || {};
            const perStep = v154Num(rxnCfg.perStep, 0.5);
            const rxSteps = Math.max(0, Math.min(
                Math.floor(v154Num(rxnCfg.maxSteps, 8)),
                Math.max(
                    Math.floor(v154Num(this._rxnEscalation, 0)),
                    Array.isArray(this._rxnIds) ? this._rxnIds.length : 0,
                ),
            ));
            const rxn = v154_calcLayerMult('rxn', 1 + perStep * rxSteps, depth);
            const vuln = v154_calcVulnMult(depth, this._v154IsExposed(), this._v154MatchedAttrCount(source));
            mult = pin * cat * rxn * od * vuln;
            breakdown = { origin, depth, pin, cat, rxn, od, vuln, silt };
        }

        mult = Number.isFinite(mult) && mult >= 1 ? mult : 1;
        const scaled = raw * mult * silt;
        const ceilAbs = v154Num(cfg.hitCeilAbs, 1e12);
        const capByHp = v154Num(cfg.hitCeilMult, 40) * v154_calcCompoundRoundEnemyHp(depth, tau);
        const ceiling = Math.min(ceilAbs, capByHp);
        if (!Number.isFinite(scaled)) return unchanged;

        // 乘子恰为 1 且未触顶：原值返回，保证 R1–R5 与 V15.3 逐位一致
        const untouched = mult === 1 && silt === 1 && raw <= ceiling;
        const finalAmount = untouched ? amount : Math.round(Math.min(ceiling, Math.max(0, scaled)));

        if (mult > 1) {
            this._cblLedgerMult = mult;
            // DoT 账本：施加时 M_normal 的平方根，回合末 ×0.5
            this._cblDotMult = Math.max(this._cblDotMult || 1, Math.sqrt(mult));
        }
        this._cblLastBreakdown = breakdown ? { ...breakdown, mult, finalAmount } : this._cblLastBreakdown;
        return { amount: finalAmount, multiplier: mult, applied: !untouched, breakdown: this._cblLastBreakdown };
    }

    /** 击杀溢出连锁（§B.5）：30%·ok，2 格内最近存活敌人，只传 1 跳 */
    _v154SpillOverkill(hpBefore, dealt, meta) {
        const cfg = v154ReadConfig();
        if (!cfg || cfg.enabled === false) return 0;
        if (meta && meta.origin === 'derived' && meta.compounded === true) return 0;
        const overkill = v154Num(dealt, 0) - Math.max(0, v154Num(hpBefore, 0));
        if (!Number.isFinite(overkill) || overkill <= 0) return 0;
        const o = cfg.overkill || {};
        const ratio = v154Num(o.spillRatio, 0.3);
        const maxFrac = v154Num(o.maxFracOfTargetMaxHp, 1);
        const rangeCells = v154Num(o.rangeCells, 2);
        if (!(ratio > 0)) return 0;

        const game = this._v154Game();
        const list = (game && Array.isArray(game.enemies)) ? game.enemies : [];
        const cell = Math.max(1, v154Num(game && (game.enemyWidth || game.enemyHeight), this.width || 48));
        const range = cell * rangeCells;
        let best = null;
        let bestDist = Infinity;
        for (const other of list) {
            if (!other || other === this || !other.active || !(other.hp > 0)) continue;
            const dx = v154Num(other.pos && other.pos.x, 0) - this.pos.x;
            const dy = v154Num(other.pos && other.pos.y, 0) - this.pos.y;
            const dist = Math.hypot(dx, dy);
            if (!Number.isFinite(dist) || dist > range || dist >= bestDist) continue;
            best = other;
            bestDist = dist;
        }
        if (!best) return 0;
        const amount = Math.floor(Math.min(ratio * overkill, maxFrac * Math.max(1, best.maxHp)));
        if (!(amount > 0)) return 0;
        const derivedMeta = {
            origin: 'derived', compounded: true, exemptX: false,
            shotId: meta ? meta.shotId ?? null : null, sourceId: 'overkill-spill',
            spentOnIntercept: false, cbl: null,
        };
        if (typeof best.takeDamage === 'function') {
            const result = best.takeDamage(amount, null, false, { damageMeta: derivedMeta });
            const dealtHp = v154Num(result && (result.hpDamage ?? result.actualDamage), 0);
            if (game && !game.suppressCombatEffects && typeof game.spawn_createFloatingText === 'function' && dealtHp > 0) {
                game.spawn_createFloatingText(best.pos.x, best.pos.y - best.height / 2 - 12, `溢出 ${Math.ceil(dealtHp)}`, '#c084fc', 12);
            }
            return dealtHp;
        }
        return 0;
    }

    /**
     * [Phase 5B Task 5.B3] 初始化 SpriteRenderer（在 bossType 赋值后调用）
     * spawn_system.js 在设置 e.bossType 后应调用 e.initSprite()
     */
    initSprite() {
        this._syncAffixOverlayImages();
        this._syncCollisionFrameImage();
        const resolved = resolveEnemyVisualAsset({
            type: this.type,
            bossType: this.bossType,
            baseArchetype: this.baseArchetype,
            gridCols: this.gridCols || 1,
            gridRows: this.gridRows || 1,
            affixes: this.affixes || [],
            visualAssetKey: this.visualAssetKey,
            bossOwnerId: this.bossOwnerId,
            bossMinionRole: this.bossMinionRole,
            bossMechanicTags: this.bossMechanicTags,
        });
        this._usesEliteGolemAffixComboSprite = !!(
            resolved?.assetKey && String(resolved.assetKey).startsWith('eliteGolemAffixCombo:')
        );
        if (isPixelArtMode()) return; // 像素模式不创建位图 SpriteRenderer（不加载敌人/首领精灵表）
        const spriteKey = `${this.type || 'normal'}|${this.bossType || ''}|${resolved?.assetKey || ''}`;
        if (this._spriteRenderer && this._spriteVisualKey === spriteKey) return;

        this._spriteVisualKey = spriteKey;
        this._spriteRenderer = createSpriteRenderer({
            type: this.type,
            bossType: this.bossType,
            baseArchetype: this.baseArchetype,
            gridCols: this.gridCols || 1,
            gridRows: this.gridRows || 1,
            affixes: this.affixes || [],
            visualAssetKey: this.visualAssetKey,
            bossOwnerId: this.bossOwnerId,
            bossMinionRole: this.bossMinionRole,
            bossMechanicTags: this.bossMechanicTags,
        });
        if (this._spriteRenderer) {
            this._spriteRenderer.play('idle');
            this._spriteLastMs = (typeof performance !== 'undefined' && performance.now)
                ? performance.now()
                : Date.now();
        }
    }

    /**
     * Layer 1.5: 初始化底层纹理 (OffscreenCanvas 预计算)
     * 基于 visualSeed 决定纹理类型：
     *   seed < 0.3  → 金属拉丝纹理
     *   0.3-0.6    → 矿石斑点纹理
     *   >= 0.6     → 能量流线纹理
     */
    _initTexture(width, height) {
        const w = width - 4;
        const h = height - 4;

        // [自适应性能] enemyGloss 开关纳入纹理缓存键（构造时 game 可能未就绪，默认开启光泽）
        const _glossEnabled = (typeof window !== 'undefined' && window.game && window.game.perfQualityLevel)
            ? CONFIG.performance[window.game.perfQualityLevel].enemyGloss
            : true;

        // @perf-impact: OffscreenCanvas 纹理缓存 - 按「类型|尺寸|seed桶|gloss」共享只读静态纹理，
        // 避免批量刷怪时同步密集分配 OffscreenCanvas 造成进场卡顿。seed 量化到固定桶以提升命中率。
        const _seedBucket = Math.floor(this.visualSeed * _TEXTURE_SEED_BUCKETS);
        const _texKey = `${this.type}|${w}x${h}|${_seedBucket}|${_glossEnabled ? 1 : 0}`;
        const _cached = _enemyTextureCache.get(_texKey);
        if (_cached) {
            this._textureCanvas = _cached;
            return;
        }

        // 尝试使用 OffscreenCanvas，不支持时回退到普通 Canvas
        let offscreen;
        try {
            offscreen = new OffscreenCanvas(w, h);
        } catch (e) {
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            offscreen = c;
        }
        const oc = offscreen.getContext('2d');
        // 使用桶中心 seed 生成，保证同桶敌人纹理完全一致（可缓存共享）
        const seed = (_seedBucket + 0.5) / _TEXTURE_SEED_BUCKETS;

        if (seed < 0.3) {
            // 金属拉丝纹理：垂直线条
            const lineCount = Math.floor(w / 3);
            for (let i = 0; i < lineCount; i++) {
                const x = (i / lineCount) * w;
                const alpha = 0.04 + (Math.sin(seed * 100 + i) * 0.5 + 0.5) * 0.08;
                oc.strokeStyle = `rgba(200, 200, 220, ${alpha})`;
                oc.lineWidth = 1;
                oc.beginPath();
                oc.moveTo(x, 0);
                oc.lineTo(x + (Math.sin(seed * 50 + i) * 3), h);
                oc.stroke();
            }
        } else if (seed < 0.6) {
            // 矿石斑点纹理：随机圆形斑点
            const spotCount = 8 + Math.floor(seed * 20);
            for (let i = 0; i < spotCount; i++) {
                const sx = (Math.sin(seed * 100 + i * 7.3) * 0.5 + 0.5) * w;
                const sy = (Math.cos(seed * 80 + i * 5.1) * 0.5 + 0.5) * h;
                const sr = 2 + Math.sin(seed * 30 + i) * 3;
                const alpha = 0.05 + Math.abs(Math.sin(seed * 60 + i)) * 0.08;
                oc.fillStyle = `rgba(100, 80, 60, ${alpha})`;
                oc.beginPath();
                oc.arc(sx, sy, Math.abs(sr), 0, Math.PI * 2);
                oc.fill();
            }
        } else {
            // 能量流线纹理：斜向流动线
            const lineCount = 5 + Math.floor(seed * 8);
            for (let i = 0; i < lineCount; i++) {
                const y = (i / lineCount) * h;
                const alpha = 0.04 + Math.abs(Math.sin(seed * 40 + i)) * 0.08;
                oc.strokeStyle = `rgba(80, 100, 160, ${alpha})`;
                oc.lineWidth = 1.5;
                oc.beginPath();
                oc.moveTo(0, y);
                // 波浪形流线
                for (let x = 0; x <= w; x += 4) {
                    oc.lineTo(x, y + Math.sin(seed * 10 + x * 0.1) * 3);
                }
                oc.stroke();
            }
        }
        // === A1: 材质光泽叠加（Layer 1.5 增强）===
        // 在基础纹理之上叠加顶→底 LinearGradient，模拟 3D 凸起物理厚度感
        // [自适应性能] enemyGloss 开关：低端模式跳过此段（_glossEnabled 已在函数开头计算并纳入缓存键）
        if (_glossEnabled) {
            const glossGrad = oc.createLinearGradient(0, 0, 0, h);
            glossGrad.addColorStop(0, `rgba(255,255,255,${CONFIG.enemyRender.glossTopAlpha})`);
            glossGrad.addColorStop(1, `rgba(0,0,0,${CONFIG.enemyRender.glossBottomAlpha})`);
            oc.fillStyle = glossGrad;
            oc.fillRect(0, 0, w, h);
        }

        // === E2: 纹理色调随机偏移（Hue Shift Overlay）===
        // 基于 visualSeed 叠加一层极淡的彩色覆盖，使每个敌人颜色略有不同
        {
            const hueAlpha = CONFIG.enemyRender.hueShiftAlphaMin + seed * CONFIG.enemyRender.hueShiftAlphaRange;
            const hue = Math.floor(seed * 60) - 15; // -15° ~ +45° 色相偏移
            if (hue >= 0) {
                oc.fillStyle = `rgba(255, 180, 50, ${hueAlpha})`;
            } else {
                oc.fillStyle = `rgba(100, 150, 255, ${hueAlpha})`;
            }
            oc.globalCompositeOperation = 'overlay';
            oc.fillRect(0, 0, w, h);
            oc.globalCompositeOperation = 'source-over'; // 重置混合模式
        }

        // === E3: 边角随机磨损点（Corner Wear Dots）===
        // 在四个角落附近放置 2~4 个极小的深色磨损点，模拟金属/石材的边角磨损
        {
            // seeded 伪随机函数，保证每次重建纹理结果一致
            const seededRand = (s) => { let x = Math.sin(s * 9301 + 49297) * 233280; return x - Math.floor(x); };
            const dotCount = CONFIG.enemyRender.wearDotCountMin + Math.floor(seed * (CONFIG.enemyRender.wearDotCountMax - CONFIG.enemyRender.wearDotCountMin + 1));
            // 四个角落的基准坐标
            const corners = [
                [w * 0.15, h * 0.15],
                [w * 0.85, h * 0.15],
                [w * 0.15, h * 0.85],
                [w * 0.85, h * 0.85]
            ];
            for (let i = 0; i < dotCount; i++) {
                const cornerIdx = i % 4;
                const [cx, cy] = corners[cornerIdx];
                // 在角落附近随机偶动
                const dx = (seededRand(seed * 10 + i * 3.7) - 0.5) * w * 0.15;
                const dy = (seededRand(seed * 20 + i * 5.3) - 0.5) * h * 0.15;
                const radius = 1.5 + seededRand(seed * 30 + i * 7.1) * 1.5; // 1.5 ~ 3px
                const alpha = CONFIG.enemyRender.wearDotAlphaMin + seededRand(seed * 40 + i * 11.3) * (CONFIG.enemyRender.wearDotAlphaMax - CONFIG.enemyRender.wearDotAlphaMin);
                oc.fillStyle = `rgba(0, 0, 0, ${alpha})`;
                oc.beginPath();
                oc.arc(cx + dx, cy + dy, radius, 0, Math.PI * 2);
                oc.fill();
            }
        }

        this._textureCanvas = offscreen;
        // 写入缓存（带容量上限，超限时按 FIFO 淘汰最早条目）
        if (_enemyTextureCache.size >= _ENEMY_TEXTURE_CACHE_MAX) {
            const _oldest = _enemyTextureCache.keys().next().value;
            _enemyTextureCache.delete(_oldest);
        }
        _enemyTextureCache.set(_texKey, offscreen);
    }

    // @perf-impact: Explosion knockback is a visual-only transform offset; no particles, gradients, collision, or grid movement are added.
    applyExplosionKnockback(cx, cy, radius = 100, maxOffset = 12) {
        if (!this.active) return false;
        if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(radius) || !Number.isFinite(maxOffset)) return false;
        if (radius <= 0 || maxOffset <= 0) return false;

        const dx = this.pos.x - cx;
        const dy = this.pos.y - cy;
        const radiusSq = radius * radius;
        const distSq = dx * dx + dy * dy;
        if (distSq > radiusSq) return false;

        const dist = Math.sqrt(distSq);
        const falloff = Math.max(0, 1 - dist / radius);
        const eased = falloff * falloff * (3 - 2 * falloff);
        if (eased <= 0.001) return false;

        const sizeDamp = this.type === 'boss' ? 0.35 : (this.type === 'elite' ? 0.72 : 1);
        const amount = Math.min(maxOffset, maxOffset * eased * sizeDamp);
        if (amount <= 0.05) return false;

        const fallbackAngle = ((this.visualSeed || 0.5) * Math.PI * 2) || 0;
        const nx = dist > 0.01 ? dx / dist : Math.cos(fallbackAngle);
        const ny = dist > 0.01 ? dy / dist : Math.sin(fallbackAngle);
        const capX = Math.max(10, maxOffset * 1.25);
        const capY = Math.max(8, maxOffset);

        this._blastOffsetX = Math.max(-capX, Math.min(capX, (this._blastOffsetX || 0) + nx * amount));
        this._blastOffsetY = Math.max(-capY, Math.min(capY, (this._blastOffsetY || 0) + ny * amount));
        return true;
    }

    _tickExplosionKnockback(timeScale) {
        if (!this._blastOffsetX && !this._blastOffsetY) return;
        const decay = Math.pow(0.88, Math.max(0, timeScale || 1));
        this._blastOffsetX *= decay;
        this._blastOffsetY *= decay;
        if (Math.abs(this._blastOffsetX) < 0.05) this._blastOffsetX = 0;
        if (Math.abs(this._blastOffsetY) < 0.05) this._blastOffsetY = 0;
    }

    /**
     * @getter isFrozen
     * @description 冰冻判定，与冻结视觉（冰晶覆盖，temp <= -34）保持一致。
     * 冻结期间停止待机浮动与精灵动画。
     */
    get isFrozen() {
        return this.isFrozenCurrentTurn === true
            || this.temp <= -34
            || (this.frozenTurns && this.frozenTurns > 0);
    }

    update(timeScale, game) {
        if (!this.active) return;
        if (this.bossType === 'devourer') this._ensureDevourerBodyCollisionShape();
        tickEnemyHealing(this, game, timeScale);
        this._tickExplosionKnockback(timeScale);

        // === [Phase 5B Task 5.B3] SpriteRenderer 动画状态更新 ===
        if (this._spriteRenderer) {
            const nowMs = performance.now();
            const dt = Math.min((nowMs - this._spriteLastMs) / 1000, 0.1); // 限制最大帧时间差
            this._spriteLastMs = nowMs;

            // 冰冻时：定格精灵动画，不再推进帧（_spriteLastMs 已更新，解冻后不会跳帧）
            if (!this.isFrozen) {
                // 根据 actionPhase 和 hitTimer 映射到动画名称
                let targetAnim = 'idle';
                if (this.hitTimer > 0 && this._spriteRenderer.hasAnim('hit')) {
                    targetAnim = 'hit';
                } else if (this.actionPhase === 'telegraphing' && this._spriteRenderer.hasAnim('cast')) {
                    targetAnim = 'cast';
                } else if (this.actionPhase === 'telegraphing' && this._spriteRenderer.hasAnim('move')) {
                    targetAnim = 'move';
                }
                this._spriteRenderer.play(targetAnim);
                this._spriteRenderer.update(dt * timeScale);
            }
        }

        // --- [新增] 预警状态更新 ----
        if (this.actionPhase === 'telegraphing') {
            this.telegraphTimer -= timeScale;
            // 预警阶段剧烈震动
            this.bumpOffsetY = (Math.random() - 0.5) * 6;

            if (this.telegraphTimer <= 0) {
                this.executeTurnAction(game);
                this.actionPhase = 'idle';
                this.bumpOffsetY = 0;
            }
            this._tickVisualFxTimers(timeScale);
            this._tickRuneRewardVisualTimers(timeScale);
            return; // 预警期间不处理其他移动逻辑
        }

        // [演出时机修复] Boss 待机状态：_pendingEntrance 为 true 时，保持在屏幕外不移动，
        // 等待 phase_startCombatPhase() 进入战斗阶段后激活入场动画。
        if (this._pendingEntrance) {
            // 保持在入场起始位置（屏幕外），不执行任何移动逻辑
            this.pos.y = this._entranceStartY;
            if (this.hitTimer > 0) this.hitTimer -= timeScale;
            if (this._hitFlashTimer > 0) this._hitFlashTimer -= timeScale;
            this._tickVisualFxTimers(timeScale);
            this._tickRuneRewardVisualTimers(timeScale);
            if (this._hitImpact > 0) this._hitImpact *= Math.pow(CONFIG.enemyRender.hitImpactDecay, timeScale);
            return;
        }

        // Boss 入场动画期间：控制坐标，阶段 1 (90→60) 高速坠入
        if (this.entranceTimer > 0) {
            this.entranceTimer -= timeScale;
            if (this.entranceTimer > 60) {
                // 阶段 1：从屏幕外坠入 —— 利用 easeOutQuart 让落地有冲击感
                const t = (90 - this.entranceTimer) / 30; // 0→1
                const eased = 1 - Math.pow(1 - t, 4);   // easeOutQuart
                this.pos.y = this._entranceStartY + (this.dropTargetY - this._entranceStartY) * eased;
            } else if (this.entranceTimer > 30) {
                // 阶段 2：落地，保持在目标位置
                this.pos.y = this.dropTargetY;
                // 落地的第一帧：触发冲击波效果（一次性标志防止重复触发）
                if (!this._entranceShockwaveFired && game && typeof game.spawn_triggerBossEntranceShockwave === 'function') {
                    this._entranceShockwaveFired = true;
                    game.spawn_triggerBossEntranceShockwave(this);
                }
            } else {
                // 阶段 3：名称文字淡出，保持位置
                this.pos.y = this.dropTargetY;
            }
            if (this.entranceTimer <= 0) this.entranceTimer = 0;
            // 入场动画期间不进行其他移动逻辑
            if (this.hitTimer > 0) this.hitTimer -= timeScale;
            if (this._hitFlashTimer > 0) this._hitFlashTimer -= timeScale;
            this._tickVisualFxTimers(timeScale);
            this._tickRuneRewardVisualTimers(timeScale);
            if (this._hitImpact > 0) this._hitImpact *= Math.pow(CONFIG.enemyRender.hitImpactDecay, timeScale);
            return;
        }

        // 移动逻辑：吸附目标位置
        if (this.pos.y < this.dropTargetY) {
            this.pos.y += 3 * timeScale;
            if (this.pos.y > this.dropTargetY) this.pos.y = this.dropTargetY;
        }
        // [Ver 13.1] 疾风网格归位平滑插值（逻辑坐标已安全落格，视觉残余偏移平滑衰减归零）
        if (this._snapLerpTimer > 0) {
            const stepScale = Math.max(0, timeScale || 1);
            this._snapLerpTimer = Math.max(0, this._snapLerpTimer - stepScale);
            const decay = Math.pow(0.72, stepScale);
            this._snapVisualOffsetX = (this._snapVisualOffsetX || 0) * decay;
            this._snapVisualOffsetY = (this._snapVisualOffsetY || 0) * decay;
            if (Number.isFinite(this._snapTargetX) && Math.abs(this.pos.x - this._snapTargetX) > 0.25) {
                this.pos.x = lerp(this.pos.x, this._snapTargetX, Math.min(1, 0.35 * stepScale));
            }
            if (Number.isFinite(this._snapTargetY) && Math.abs(this.pos.y - this._snapTargetY) > 0.25 && this.dropTargetY === this._snapTargetY) {
                this.pos.y = lerp(this.pos.y, this._snapTargetY, Math.min(1, 0.35 * stepScale));
            }
            if (this._snapLerpTimer <= 0) {
                this._snapVisualOffsetX = 0;
                this._snapVisualOffsetY = 0;
                if (Number.isFinite(this._snapTargetX)) this.pos.x = this._snapTargetX;
                if (Number.isFinite(this._snapTargetY) && this.dropTargetY === this._snapTargetY) {
                    this.pos.y = this._snapTargetY;
                }
                this._snapTargetX = null;
                this._snapTargetY = null;
            }
        }

        if (this.hitTimer > 0) this.hitTimer -= timeScale;
        if (this._hitFlashTimer > 0) this._hitFlashTimer -= timeScale;
        this._tickVisualFxTimers(timeScale);
        this._tickRuneRewardVisualTimers(timeScale);
        // === A3: 受击形变弹性衰减 ===
        if (this._hitImpact > 0) this._hitImpact *= Math.pow(CONFIG.enemyRender.hitImpactDecay, timeScale);
        // === D4: 激光照射抖动衰减 ===
        if (this._laserHitTimer > 0) {
            this._laserHitTimer -= timeScale;
            this._laserHitIntensity = Math.max(0, this._laserHitTimer / CONFIG.enemyRender.laserHitShakeDuration);
        } else {
            this._laserHitIntensity = 0;
        }
        if (this.justSpawned) { this.justSpawned = false; }

        // 弹跳恢复
        if (this.bumpOffsetY < 0) {
            this.bumpOffsetY += 1 * timeScale;
            if (this.bumpOffsetY > 0) this.bumpOffsetY = 0;
        } else if (this.bumpOffsetY > 0) { // 增加向下回弹的逻辑(冰冻时)
            this.bumpOffsetY -= 1 * timeScale;
            if (this.bumpOffsetY < 0) this.bumpOffsetY = 0;
        }
        // 1. 真实血条更新逻辑 (Damage Scrolling vs Healing Animation)
        // [优化]：将伤害滚动与回血动画分离，防止回血时被强制 Snap 导致动画丢失

        if (this.displayHp > this.hp) {
            // Case A: 受到伤害 (Damage) -> 向下滚动
            // [修复同步] 旧逻辑对小额掉血用「每 N 帧扣 1」的整数步进，
            // 导致数字逐格慢跳；而血条是 displayHp/maxHp 的比例，小额掉血时
            // 移动幅度极小看起来「瞬间结束」，于是出现血条已停、数字还在跳的脱节。
            // 改为统一的 lerp + 最小步长（步长随 maxHp 缩放），保证无论掉血多少
            // 都在 ~12-18 帧内收敛，数字与血条同时停下。
            const diff = this.displayHp - this.hp;
            const step = Math.max(diff * 0.22, this.maxHp * 0.012, 1) * timeScale;
            this.displayHp -= step;
            this.hpDropTimer = 0;
            // 防止过冲
            if (this.displayHp < this.hp) this.displayHp = this.hp;

        } else if (this.displayHp < this.hp) {
            // Case B: 正在回血 (Healing) -> 向上增长
            // [关键]：此处不做任何操作，也不重置 displayHp！
            // 具体的增长逻辑 (Lerp) 交给下方的 "绿色回血血条逻辑" 统一处理
            this.hpDropTimer = 0;

        } else {
            // Case C: 稳定状态 (Stable)
            this.displayHp = this.hp;
            this.hpDropTimer = 0;
        }

        // 2. 白色延迟血条逻辑 (White Bar)
        if (this.whiteBarTimer > 0) {
            this.whiteBarTimer--;
        } else {
            this.delayedHp = lerp(this.delayedHp, this.displayHp, 0.25);
            if (Math.abs(this.delayedHp - this.displayHp) < 0.1) {
                this.delayedHp = this.displayHp;
            }
        }
        // 治疗时，白条跟随真实血条上涨，不应滞后
        if (this.delayedHp < this.displayHp) {
            this.delayedHp = this.displayHp;
        }

        // 3. 绿色回血血条逻辑 (Green Bar & Healing Animation)

        // [新增]：如果受到伤害 (当前血量 < 预期绿条)，立即中断回血预览，防止绿条悬空
        if (this.hp < this.greenHp) {
            this.greenHp = this.hp;
            this.greenBarTimer = 0;
        }

        // 检测回血触发
        if (this.hp > this.greenHp) {
            this.greenHp = this.hp;
            this.greenBarTimer = 45; // 缓冲时间，展示绿条
        }

        if (this.greenBarTimer > 0) {
            this.greenBarTimer -= timeScale;
            // 缓冲期：displayHp 暂停增长，让玩家看清绿色的 "预期回血量"
        } else {
            // 缓冲结束：displayHp 追赶真实 hp
            if (this.displayHp < this.hp) {
                this.displayHp = lerp(this.displayHp, this.hp, 0.1 * timeScale);
                // 吸附
                if (Math.abs(this.hp - this.displayHp) < 0.5) {
                    this.displayHp = this.hp;
                    this.greenHp = this.hp;
                }
            } else {
                // 稳定后同步
                this.greenHp = this.hp;
            }
        }
        this.updateTempParticles(timeScale, game);

        // [BurnEffect] 持续燃烧视觉特效生命周期管理
        if (this.temp >= 34 && !this._burnEffect) {
            this._burnEffect = new BurnEffect(this);
        }
        if (this._burnEffect) {
            this._burnEffect.update(this.pos, this.temp, timeScale);
        }
        if (this.temp < 20 && this._burnEffect) {
            this._burnEffect.destroy();
            this._burnEffect = null;
        }

        // [ElectrocuteEffect] 持续电弧视觉特效生命周期
        if (this._electrocuteEffect) {
            this._electrocuteEffect.update(this.pos, timeScale);
            if (!this._electrocuteEffect.active) {
                this._electrocuteEffect.destroy();
                this._electrocuteEffect = null;
            }
        }

        // [VenomEffect] 持续毒液视觉特效生命周期
        if (this._venomEffect) {
            this._venomEffect.update(this.pos, timeScale);
            if (!this._venomEffect.active) {
                this._venomEffect.destroy();
                this._venomEffect = null;
            }
        }

        // [WindMarkEffect] 持续风场视觉特效生命周期
        if (this._windMarkEffect) {
            this._windMarkEffect.update(this.pos, timeScale);
            if (!this._windMarkEffect.active) {
                this._windMarkEffect.destroy();
                this._windMarkEffect = null;
            }
        }

        // [BounceArcEffect] 弹跳动能弧线瞬态特效生命周期（Phase 2.7）
        if (this._bounceArcEffect) {
            this._bounceArcEffect.update(this.pos, timeScale);
            if (!this._bounceArcEffect.active) {
                this._bounceArcEffect.destroy();
                this._bounceArcEffect = null;
            }
        }

        // [ScatterBurstEffect] 散射星爆瞬态特效生命周期（Phase 2.9）
        if (this._scatterBurstEffect) {
            this._scatterBurstEffect.update(this.pos, timeScale);
            if (!this._scatterBurstEffect.active) {
                this._scatterBurstEffect.destroy();
                this._scatterBurstEffect = null;
            }
        }

        // [EchoRippleEffect] 回响波纹瞬态特效生命周期（Phase 2.11）
        if (this._echoRippleEffect) {
            this._echoRippleEffect.update(this.pos, timeScale);
            if (!this._echoRippleEffect.active) {
                this._echoRippleEffect.destroy();
                this._echoRippleEffect = null;
            }
        }
    }

    /**
     * [持续特效清理] 销毁附着在本敌人身上的所有持续元素视觉特效，
     * 释放其 PixiJS 显示对象，防止敌人离场（被吞噬 / Boss 落点清除 /
     * 阶段切换 / 关卡重置等非 HP 死亡路径）后火焰等特效 Sprite 残留在屏幕上。
     *
     * 幂等：各 destroy() 内部以 _pixi 是否存在为守卫，可安全重复调用。
     */
    releasePersistentEffects() {
        if (this._burnEffect) { this._burnEffect.destroy(); this._burnEffect = null; }
        if (this._electrocuteEffect) { this._electrocuteEffect.destroy(); this._electrocuteEffect = null; }
        if (this._venomEffect) { this._venomEffect.destroy(); this._venomEffect = null; }
        if (this._windMarkEffect) { this._windMarkEffect.destroy(); this._windMarkEffect = null; }
        if (this._bounceArcEffect) { this._bounceArcEffect.destroy(); this._bounceArcEffect = null; }
        if (this._scatterBurstEffect) { this._scatterBurstEffect.destroy(); this._scatterBurstEffect = null; }
        if (this._echoRippleEffect) { this._echoRippleEffect.destroy(); this._echoRippleEffect = null; }
    }

    addSwordCrack(relPos, angle) {
        // 限制裂纹数量，防止过多导致性能问题
        if (this.swordCracks.length > 5) this.swordCracks.shift();

        this.swordCracks.push({
            x: relPos.x,
            y: relPos.y,
            angle: angle,
            scale: 0.8 + Math.random() * 0.4
        });
    }
    /**
     * @method updateTempParticles
     * @description 处理随温度产生的持续粒子 (Mist巨型化版)
     */
    updateTempParticles(timeScale, gameArg = null) {
        const g = gameArg || this.combatHost || (typeof globalThis !== 'undefined' ? globalThis.game : null);
        if (!g || g.suppressCombatEffects) return;
        const absTemp = Math.abs(this.temp);
        if (!this.active || this.pos.y > (g.height || Infinity)) return;

        // === 🔥 高温特效 (Heat) ===
        if (this.temp >= 55 && Math.random() < 0.04 * timeScale) {
            const spawnX = this.pos.x + (Math.random() - 0.5) * this.width * 0.72;
            const spawnY = this.pos.y + (Math.random() - 0.5) * this.height * 0.45;
            g.spawn_createParticle?.(spawnX, spawnY, '#fb923c', 'ember');
        }
        if (this.temp >= 100) {
            const count = Math.ceil((this.temp - 90) / 20);
            for (let i = 0; i < count; i++) {
                if (Math.random() < 0.4 * timeScale) {
                    const px = this.pos.x + (Math.random() - 0.5) * this.width;
                    const py = this.pos.y + (Math.random() - 0.5) * this.height;
                    g.spawn_createParticle?.(px, py, '#fbbf24', 'spark');
                    if (Math.random() < 0.3) {
                        g.spawn_createParticle?.(px, py, '#f97316', 'ember');
                    }
                }
            }
        }

        // === ❄️ 低温特效 (Cold) - (保持之前的 Mist 优化逻辑) ===
        if (this.temp <= -34) {
            const freezeIntensity = (absTemp - 34) / 66;
            const sizeFactor = this.width / 100;
            const baseChance = 0.1 * sizeFactor;
            const mistChance = (baseChance + freezeIntensity * 0.12);

            let chancePool = mistChance * timeScale;
            while(chancePool > 0) {
                if (Math.random() < chancePool) {
                    const spawnX = this.pos.x + (Math.random() - 0.5) * this.width * 0.9;
                    const spawnY = this.pos.y + (Math.random() - 0.2) * this.height;

                    // 这里的 mist 是白色的冷气
                    const mist = new Particle(spawnX, spawnY, null, 'mist');
                    mist.size = this.width * (0.1 + Math.random() * 0.06);
                    mist.vel = new Vec2((Math.random() - 0.5) * 0.3, 0.8 + Math.random() * 0.5); // 下沉
                    mist.decay *= 1.5;
                    // [限制] 冰雾受风属性压制
                    g.spawn_pushParticleWithLimit?.(mist);
                }
                chancePool -= 1.0;
            }

            if (this.temp <= -80 && Math.random() < 0.08 * timeScale) {
                const shard = new Particle(this.pos.x + (Math.random() - 0.5) * this.width, this.pos.y, '#a5f3fc', 'shard');
                shard.size = 2.5;
                // [限制] 冰渣受风属性压制
                g.spawn_pushParticleWithLimit?.(shard);
            }
        }

        // === [B3] 濒死状态持续粒子增强 ===
        // 血量低于 20% 时，从敌人身体随机位置持续迸射极小能量粒子，模拟濒死时的能量泄漏状态
        if (this.hp > 0 && this.maxHp > 0 && (this.hp / this.maxHp) < 0.2) {
            // 血量越低，触发概率越高（20%血量时约3%/帧，接近0时约8%/帧）
            const hpRatio = this.hp / (this.maxHp * 0.2);
            const leakChance = (0.03 + 0.05 * (1 - hpRatio)) * timeScale;
            if (Math.random() < leakChance) {
                // 能量泄漏粒子颜色：青白/电弧蓝/淡紫，与火属性橙红色系形成明显色相对比
                const LEAK_COLORS = ['#e0f2fe', '#7dd3fc', '#38bdf8', '#c4b5fd'];
                const leakColor = LEAK_COLORS[Math.floor(Math.random() * LEAK_COLORS.length)];
                const leakParticle = new Particle(
                    this.pos.x + (Math.random() - 0.5) * this.width * 0.9,
                    this.pos.y + (Math.random() - 0.5) * this.height * 0.6,
                    leakColor, 'spark'
                );
                // 向四周随机散射，轻微向上偏移，模拟能量从裂缝中迸出
                const leakAngle = Math.random() * Math.PI * 2;
                const leakSpeed = 0.8 + Math.random() * 1.2;
                leakParticle.vel.x = Math.cos(leakAngle) * leakSpeed;
                leakParticle.vel.y = Math.sin(leakAngle) * leakSpeed - 0.3;
                leakParticle.size = 1.0 + Math.random() * 1.5; // 极小尺寸
                leakParticle.decay = 0.04 + Math.random() * 0.03; // 快速消散
                g.spawn_pushParticleWithLimit?.(leakParticle);
            }
        }
        // === [B3 END] ===
    }

    _findBlockingIcePillars(game, amount) {
        if (!game || !Array.isArray(game.icePillars) || game.icePillars.length === 0 || !(amount > 0)) {
            return [];
        }
        const m = _getCombatGridMetrics(game);
        const ex = this.pos.x;
        const curY = Number.isFinite(this.dropTargetY) ? this.dropTargetY : this.pos.y;
        const ew = Math.max(this.width || m.w, (this.gridCols || 1) * m.w);
        const eh = Math.max(this.height || m.h, (this.gridRows || 1) * m.h);
        const targetY = curY + amount;
        const enemyLeft = ex - ew * 0.5;
        const enemyRight = ex + ew * 0.5;
        const enemyCurBottom = curY + eh * 0.5;
        const enemyTargetBottom = targetY + eh * 0.5;
        const gridTopEdge = m.topY - m.h * 0.5;
        const curBottomRow = Math.max(0, Math.round((enemyCurBottom - gridTopEdge) / m.h) - 1);
        const stepRows = Math.max(1, Math.round(amount / m.h));

        let startCol = m.cols;
        let endCol = -1;
        for (let c = 0; c < m.cols; c++) {
            const cx = _getGridColCenterX(game, c, m);
            if (cx + m.w * 0.5 > enemyLeft + 2 && cx - m.w * 0.5 < enemyRight - 2) {
                if (c < startCol) startCol = c;
                if (c > endCol) endCol = c;
            }
        }
        if (endCol < startCol) {
            const fallbackCol = _getGridColFromX(game, ex, m);
            startCol = fallbackCol;
            endCol = fallbackCol;
        }

        const blocking = [];
        for (const p of game.icePillars) {
            if (!p || !(Number(p.turnsLeft) > 0) || p.active === false) continue;
            const pw = (Number.isFinite(p.width) && p.width > 0) ? p.width : m.w;
            const ph = (Number.isFinite(p.height) && p.height > 0) ? p.height : m.h;
            const pCol = Number.isFinite(p.col)
                ? Math.round(p.col)
                : (Number.isFinite(p.x) ? _getGridColFromX(game, p.x, m) : -1);
            const pRow = Number.isFinite(p.row)
                ? Math.round(p.row)
                : (Number.isFinite(p.y) ? _getGridRowFromY(p.y, m) : -1);
            const px = Number.isFinite(p.x)
                ? p.x
                : (pCol >= 0 ? _getGridColCenterX(game, pCol, m) : NaN);
            const py = Number.isFinite(p.y)
                ? p.y
                : (pRow >= 0 ? (m.topY + pRow * m.h) : NaN);

            const sameColByIndex = pCol >= 0 && pCol >= startCol && pCol <= endCol;
            const sameColByCoord = Number.isFinite(px) && Math.abs(px - ex) < (ew + pw) * 0.5 - 2;
            if (!sameColByIndex && !sameColByCoord) continue;

            const belowByRow = pRow >= 0 && pRow > curBottomRow && pRow <= curBottomRow + stepRows;
            const belowByCoord = Number.isFinite(py)
                && py > curY + 1
                && (py - ph * 0.5) < (enemyTargetBottom - 2)
                && (py + ph * 0.5) > (enemyCurBottom - 4);
            if (belowByRow || belowByCoord) {
                blocking.push(p);
            }
        }
        return blocking;
    }

    advance(amount, game = null) {
        if (!Number.isFinite(amount) || amount === 0) return false;
        const g = game || this.combatHost || (typeof globalThis !== 'undefined' ? globalThis.game : null);

        // [Ver 13.1] 冰棺路障检测（同列正下方存活 icePillar 阻挡普通/精英下移 1 次，Boss 免疫并直接碾碎）
        if (amount > 0 && g && Array.isArray(g.icePillars) && g.icePillars.length > 0) {
            const blockingPillars = this._findBlockingIcePillars(g, amount);
            if (blockingPillars.length > 0) {
                if (this.type === 'boss') {
                    for (const p of blockingPillars) {
                        p.turnsLeft = 0;
                        p.active = false;
                        if (!g.suppressCombatEffects) {
                            const px = Number.isFinite(p.x) ? p.x : this.pos.x;
                            const py = Number.isFinite(p.y) ? p.y : (this.pos.y + this.height * 0.5);
                            if (typeof g.spawn_createParticle === 'function') {
                                for (let i = 0; i < 6; i++) g.spawn_createParticle(px, py, '#67e8f9', 'shard');
                            }
                            if (typeof g.spawn_createFloatingText === 'function') {
                                g.spawn_createFloatingText(px, py - 14, '💥碾碎冰柱', '#67e8f9', 13);
                            }
                        }
                    }
                } else {
                    this.bumpOffsetY = Math.min(this.bumpOffsetY || 0, -8);
                    if (!g.suppressCombatEffects) {
                        const hitY = this.pos.y + this.height * 0.45;
                        if (typeof g.spawn_createParticle === 'function') {
                            for (let i = 0; i < 3; i++) g.spawn_createParticle(this.pos.x, hitY, '#a5f3fc', 'shard');
                        }
                        if (typeof g.spawn_createFloatingText === 'function') {
                            g.spawn_createFloatingText(this.pos.x, this.pos.y - 20, '🧊冰柱阻挡', '#67e8f9', 12);
                        }
                    }
                    return false;
                }
            }
        }

        // [Ver 13.1] 疾风减速 30%（受网格对齐保护，防止永久悬空）
        let effectiveAmount = amount;
        if (amount > 0 && (this._windSlowTurns || 0) > 0) {
            this._windSlowTurns = Math.max(0, this._windSlowTurns - 1);
            effectiveAmount = Math.max(1, Math.round(amount * 0.7));
            this._windSlowOffGrid = true;
        } else if (amount > 0 && this._windSlowOffGrid && g) {
            const m = _getCombatGridMetrics(g);
            const spanRows = Math.max(1, Math.round((this.height || m.h) / m.h));
            const baseOffsetY = m.topY + (spanRows - 1) * m.h * 0.5;
            const rawTarget = this.dropTargetY + amount;
            const snappedRow = Math.floor((rawTarget - baseOffsetY + 1e-4) / m.h);
            let snappedY = baseOffsetY + snappedRow * m.h;
            if (snappedY <= this.dropTargetY + 0.5) {
                snappedY = baseOffsetY + (snappedRow + 1) * m.h;
            }
            const occupied = typeof g.calc_isAreaOccupied === 'function'
                && g.calc_isAreaOccupied(this.pos.x, snappedY, this.width * 0.8, this.height * 0.8, this);
            if (!occupied) {
                this.dropTargetY = snappedY;
                this._windSlowOffGrid = false;
                return true;
            }
            const rawOccupied = typeof g.calc_isAreaOccupied === 'function'
                && g.calc_isAreaOccupied(this.pos.x, rawTarget, this.width * 0.8, this.height * 0.8, this);
            if (rawOccupied) {
                return false;
            }
        }

        this.dropTargetY += effectiveAmount;
        return true;
    }

    _getDevourTargets(game, afx) {
        const bossDevourCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.devourer;
        const rangeBonus = this.type === 'boss' && this.bossType === 'devourer' && bossDevourCfg
            ? (bossDevourCfg.devourRangeBonus || 0)
            : 0;
        const devourRange = this._berserkedDevourRange || ((afx && afx.devourRange) || 2) + rangeBonus;
        const range = this.width * devourRange;
        return game.enemies.filter(e =>
            e !== this && e.active && e.type !== 'boss' && this.pos.dist(e.pos) < range
        );
    }

    _isMoveBlocked(game, rows = 1) {
        const moveAmount = game.enemyHeight;
        const targetY = this.dropTargetY + moveAmount * rows;
        return game.calc_isAreaOccupied(this.pos.x, targetY, this.width * 0.8, this.height * 0.8, this);
    }

    _getFootprintCells(game) {
        if (Number.isFinite(this.footprintCells) && this.footprintCells > 0) {
            return Math.max(1, Math.round(this.footprintCells));
        }
        const cellW = Math.max(1, game?.enemyWidth || this.width || 1);
        const cellH = Math.max(1, game?.enemyHeight || this.height || 1);
        const cols = Math.max(1, Math.round((this.gridCols || (this.width / cellW)) || 1));
        const rows = Math.max(1, Math.round((this.gridRows || (this.height / cellH)) || 1));
        return cols * rows;
    }

    _getDefenseBarrierDamage(game) {
        const afx = CONFIG.balance.affixes || {};
        const baseDamage = this._getFootprintCells(game);
        const mult = (this.affixes || []).includes('siegeBreaker') ? (afx.siegeBreakerDamageMult || 2) : 1;
        return Math.max(1, Math.ceil(baseDamage * mult));
    }

    _areShieldsDisabledThisTurn() {
        return !!(this.phaseShieldDisabledThisTurn && (this.affixes || []).includes('phaseShield'));
    }

    _getAdaptiveRuneAllowedElements() {
        return new Set(
            (CONFIG.balance.affixes && CONFIG.balance.affixes.adaptiveRuneElements)
                || ['pyro', 'cryo', 'lightning', 'bounce', 'pierce', 'scatter', 'laser', 'venom', 'overcharge', 'echo']
        );
    }

    _clearRuneBearerTempAffix() {
        const current = this._runeBearerTempAffix;
        if (!current) return;
        const baseSet = new Set(this._runeBearerBaseAffixes || []);
        if (current === 'shield' && this._runeBearerTempShieldCharges > 0) {
            this.shieldCharges = Math.max(0, (this.shieldCharges || 0) - this._runeBearerTempShieldCharges);
        }
        if (!baseSet.has(current)) {
            this.affixes = (this.affixes || []).filter(a => a !== current);
        }
        if (current === 'shield' && (this.shieldCharges || 0) <= 0 && !baseSet.has('shield')) {
            this.affixes = (this.affixes || []).filter(a => a !== 'shield');
        }
        this._runeBearerTempAffix = null;
        this._runeBearerTempShieldCharges = 0;
        this._runeBearerRollTimer = 0;
        this._runeBearerBaseAffixes = null;
        if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
    }

    _tickRuneBearerForTurn(gameRef = null) {
        if (!(this.affixes || []).includes('runeBearer')) {
            this._clearRuneBearerTempAffix();
            return;
        }
        this._clearRuneBearerTempAffix();
        const afx = CONFIG.balance.affixes || {};
        const pool = Array.isArray(afx.runeBearerTempAffixPool)
            ? afx.runeBearerTempAffixPool
            : ['shield', 'regen', 'healer', 'haste', 'jump', 'clone', 'berserk'];
        const forbidden = new Set([
            'runeBearer', 'adaptiveRune', 'radiantAegis', 'energyArmor', 'phaseShield',
            'livingArmor', 'armorSpore', 'overloadReactor', 'lowDamageImmune',
            'deflectShell', 'deflectionWard', 'echoRelay', 'prism', 'hive',
            'siege', 'carrier', 'gravityWell', 'heavyArmor', 'siegeBreaker',
        ]);
        const existing = new Set(this.affixes || []);
        const candidates = pool.filter(a => a && !forbidden.has(a) && !existing.has(a));
        if (candidates.length === 0) return;
        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        this._runeBearerBaseAffixes = (this.affixes || []).slice();
        this._runeBearerTempAffix = chosen;
        this._runeBearerRollTimer = 32;
        if (!this.affixes.includes(chosen)) this.affixes.push(chosen);
        if (chosen === 'shield') {
            this.shieldCharges = (this.shieldCharges || 0) + 1;
            this._runeBearerTempShieldCharges = 1;
        }
        if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
        if (gameRef && typeof gameRef.spawn_createFloatingText === 'function') {
            gameRef.spawn_createFloatingText(this.pos.x, this.pos.y - 36, `符文：${(CONFIG.ui.attributeDisplay[chosen] || {}).name || chosen}`, '#c084fc', 12);
        }
    }

    _resolveAdaptiveRuneElementFromSource(source) {
        const cfg = source && source.config ? source.config : {};
        const allowed = this._getAdaptiveRuneAllowedElements();
        const normalize = (value) => {
            if (!value) return null;
            const id = String(value);
            return allowed.has(id) ? id : null;
        };

        const explicit = normalize(source?.adaptiveRuneElement)
            || normalize(source?.runeElement)
            || normalize(cfg.adaptiveRuneElement)
            || normalize(cfg._adaptiveRuneElement)
            || normalize(cfg.runeElement)
            || normalize(cfg.element);
        if (explicit) return explicit;

        if (cfg.isLaser || cfg.laser > 0 || source?.isLaser) return allowed.has('laser') ? 'laser' : null;
        if (cfg.overcharge > 0) return allowed.has('overcharge') ? 'overcharge' : null;
        if (cfg.echo > 0) return allowed.has('echo') ? 'echo' : null;
        if (cfg.venom > 0) return allowed.has('venom') ? 'venom' : null;
        if (cfg.scatter > 0 || cfg.isScatterChild || source?.isScatterChild) return allowed.has('scatter') ? 'scatter' : null;
        if (cfg.bounce > 0) return allowed.has('bounce') ? 'bounce' : null;
        if (cfg.pierce > 0) return allowed.has('pierce') ? 'pierce' : null;
        if (cfg.pyro > 0) return allowed.has('pyro') ? 'pyro' : null;
        if (cfg.cryo > 0) return allowed.has('cryo') ? 'cryo' : null;
        if (cfg.lightning > 0) return allowed.has('lightning') ? 'lightning' : null;
        return null;
    }

    _recordAdaptiveRuneElement(element, gameRef = null, reason = 'damage') {
        if (!(this.affixes || []).includes('adaptiveRune')) return false;
        const allowed = this._getAdaptiveRuneAllowedElements();
        if (!element || !allowed.has(element)) return false;
        if (this.adaptiveRuneElement === element) {
            this._adaptiveRuneShiftTimer = Math.max(this._adaptiveRuneShiftTimer || 0, 16);
            return false;
        }
        this.adaptiveRuneElement = element;
        this._adaptiveRuneShiftTimer = 32;
        this._adaptiveRuneLastReason = reason;
        if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
        if (gameRef && typeof gameRef.spawn_createFloatingText === 'function') {
            gameRef.spawn_createFloatingText(this.pos.x, this.pos.y - 48, `符文：${(CONFIG.ui.attributeDisplay[element] || {}).name || element}`, '#a78bfa', 12);
        }
        return true;
    }

    _recordAdaptiveRuneElementFromSource(source, gameRef = null, reason = 'damage') {
        return this._recordAdaptiveRuneElement(this._resolveAdaptiveRuneElementFromSource(source), gameRef, reason);
    }

    _getAdaptiveRuneDropElement() {
        const allowed = this._getAdaptiveRuneAllowedElements();
        return allowed.has(this.adaptiveRuneElement) ? this.adaptiveRuneElement : null;
    }

    _tickRuneRewardVisualTimers(timeScale = 1) {
        if (this._runeBearerRollTimer > 0) {
            this._runeBearerRollTimer = Math.max(0, this._runeBearerRollTimer - timeScale);
        }
        if (this._adaptiveRuneShiftTimer > 0) {
            this._adaptiveRuneShiftTimer = Math.max(0, this._adaptiveRuneShiftTimer - timeScale);
        }
    }

    _applyPhaseShieldInitialBonus() {
        if (!(this.affixes || []).includes('phaseShield') || this._phaseShieldInitialApplied) return;
        const mult = (CONFIG.balance.affixes && CONFIG.balance.affixes.phaseShieldMult) || 2;
        if ((this.shieldCharges || 0) > 0) {
            this.shieldCharges = Math.max(1, Math.ceil(this.shieldCharges * mult));
        } else if ((this.affixes || []).includes('shield')) {
            this.shieldCharges = Math.max(1, Math.ceil(mult));
        } else {
            this.shieldCharges = Math.max(1, Math.ceil(mult));
            this.affixes.push('shield');
        }
        this._phaseShieldInitialApplied = true;
    }

    _grantShieldCharges(amount) {
        const mult = (this.affixes || []).includes('phaseShield')
            ? ((CONFIG.balance.affixes && CONFIG.balance.affixes.phaseShieldMult) || 2)
            : 1;
        this.shieldCharges = (this.shieldCharges || 0) + Math.max(1, Math.ceil(amount * mult));
        if (!this.affixes.includes('shield')) this.affixes.push('shield');
    }

    _ensureLivingArmor(sourceMaxHp = null) {
        if (this.livingArmorBroken) return;
        const afx = CONFIG.balance.affixes || {};
        const baseMax = Math.max(1, sourceMaxHp || this.maxHp || 1);
        const armorPct = afx.livingArmorPct ?? 0.03;
        let armorMax = Math.max(1, Math.ceil(baseMax * armorPct));
        if (this.type === 'boss') {
            armorMax = Math.min(armorMax, Math.max(8, Math.ceil(baseMax * 0.04)));
        }
        if ((this.livingArmorMax || 0) <= 0) {
            this.livingArmorMax = armorMax;
            this.livingArmorHp = armorMax;
            this.livingArmorBaseMax = armorMax;
            this.livingArmorStacked = false;
        }
    }

    _grantLivingArmor(sourceMaxHp, stackMult = 1) {
        const afx = CONFIG.balance.affixes || {};
        const amount = Math.max(1, Math.ceil(Math.max(1, sourceMaxHp || this.maxHp || 1) * (afx.livingArmorPct || 0.10) * stackMult));
        if ((this.livingArmorHp || 0) > 0 && !this.livingArmorBroken) {
            const stackPct = afx.armorSporeStackPct || 0.50;
            const add = Math.max(1, Math.ceil(amount * stackPct));
            if ((this.livingArmorBaseMax || 0) <= 0) this.livingArmorBaseMax = this.livingArmorMax || amount;
            this.livingArmorStacked = true;
            this.livingArmorMax += add;
            this.livingArmorHp = Math.min(this.livingArmorMax, this.livingArmorHp + add);
        } else {
            this.livingArmorMax = amount;
            this.livingArmorHp = amount;
            this.livingArmorBaseMax = amount;
            this.livingArmorStacked = false;
            this.livingArmorBroken = false;
        }
    }

    _restoreLivingArmorForTurn() {
        if ((this.affixes || []).includes('livingArmor')) this._ensureLivingArmor(this.maxHp);
        if (!this.livingArmorBroken && (this.livingArmorMax || 0) > 0) {
            this.livingArmorHp = this.livingArmorMax;
        }
    }

    _tickPhaseShieldForTurn(game) {
        if (!(this.affixes || []).includes('phaseShield')) {
            this.phaseShieldDisabledThisTurn = false;
            return;
        }
        this._applyPhaseShieldInitialBonus();
        const cycle = Math.max(2, (CONFIG.balance.affixes && CONFIG.balance.affixes.phaseShieldCycle) || 3);
        this._phaseShieldTurn = (this._phaseShieldTurn || 0) + 1;
        this.phaseShieldDisabledThisTurn = (this._phaseShieldTurn % cycle) === 0;
        if (this.phaseShieldDisabledThisTurn && game && typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - 38, '护盾失效', '#facc15', 12);
        }
    }

    _tickArmorSporeForTurn(game) {
        if (!(this.affixes || []).includes('armorSpore') || !game || !Array.isArray(game.enemies)) return;
        const candidates = game.enemies.filter(e => e && e.active && e !== this && e.hp > 0);
        if (candidates.length === 0) return;
        const target = candidates[Math.floor(Math.random() * candidates.length)];
        target._grantLivingArmor(this.maxHp);
        target._armorSporeTrailFromX = this.pos.x;
        target._armorSporeTrailFromY = this.pos.y;
        target._armorSporeTrailDuration = 26;
        target._armorSporeTrailTimer = target._armorSporeTrailDuration;
        if (typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(target.pos.x, target.pos.y - 34, '活甲孢子', '#bef264', 12);
        }
        if (typeof game.spawn_createParticle === 'function') {
            game.spawn_createParticle(target.pos.x, target.pos.y, '#bef264', 'spark');
        }
    }

    _tickCarrierForTurn(game) {
        if (!(this.affixes || []).includes('carrier') || !game || !Array.isArray(game.enemies)) return;
        const afx = CONFIG.balance.affixes || {};
        if (this._carrierCooldown === undefined || this._carrierCooldown <= 0) {
            this._carrierCooldown = afx.carrierSpawnInterval || 1;
        }
        this._carrierCooldown--;
        if (this._carrierCooldown > 0) return;
        this._carrierCooldown = afx.carrierSpawnInterval || 1;
        Enemy._carrierSpawnDrone(this, game, afx);
    }

    // @perf-impact: 防线屏障受击仅在敌人移动撞击时生成少量 spark，复用 spawn_createParticle 预算。
    _tryResolveDefenseBarrierMove(game, moveAmount) {
        if (!game || (game.playerShield || 0) <= 0 || !Number.isFinite(game.defeatLineY)) return false;
        const barrierY = game.defeatLineY - this.height / 2;
        const targetY = this.dropTargetY + moveAmount;
        if (targetY < barrierY) return false;

        if (this.dropTargetY < barrierY - 1) {
            this.dropTargetY = barrierY;
            this.bumpOffsetY = -8;
            this._defenseBarrierArrivedThisTurn = true;
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(this.pos.x, barrierY - this.height / 2, '屏障拦截', '#93c5fd', 13);
            }
            return true;
        }

        if (!this._defenseBarrierArrivedThisTurn && !this._defenseBarrierHitThisTurn) {
            const barrierDamage = this._getDefenseBarrierDamage(game);
            game.playerShield = Math.max(0, (game.playerShield || 0) - barrierDamage);
            this._defenseBarrierHitThisTurn = true;
            this.bumpOffsetY = -14;
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(this.pos.x, barrierY - this.height / 2, `屏障 -${barrierDamage} (${game.playerShield})`, '#93c5fd', 14);
            }
            if (typeof game.spawn_createParticle === 'function') {
                for (let i = 0; i < 6; i++) {
                    game.spawn_createParticle(this.pos.x + (Math.random() - 0.5) * this.width, barrierY, '#93c5fd', 'spark');
                }
            }
            if (game.playerShield <= 0 && typeof showToast === 'function') {
                showToast('防线能量屏障破碎！');
            }
            if (typeof game.sys_saveRunState === 'function') game.sys_saveRunState();
        } else {
            this.bumpOffsetY = -8;
        }
        return true;
    }

    _selectTurnIntent(game, afx) {
        // [v15.4 · 03 §A.3] 活体晶石敌人：冷却结束时优先预告晶弹齐射
        if (this._livingArchetype) {
            const livingIntent = this._v154LivingIntent();
            if (livingIntent) return livingIntent;
        }

        if (!this._isChimeraBoss?.() && this.temp > 0 && this.affixes.includes('berserk')) {
            const chance = (this.temp / 100) * afx.berserkChanceMult;
            if (Math.random() < chance) {
                return { key: 'berserk', icon: '😡', name: '狂暴', label: '狂暴', color: '#ef4444', tone: 180, severity: 3 };
            }
        }

        if (this.affixes.includes('healer')) {
            let effectiveHealerRange = afx.healerRange;
            if (this.type === 'boss' && this.bossType === 'viridis' && this.berserked) {
                effectiveHealerRange = this._berserkedHealerRange !== undefined ? this._berserkedHealerRange : 0;
            }
            const range = this.width * effectiveHealerRange;
            const targets = game.enemies.filter(other =>
                other !== this && other.active && other.hp < other.maxHp && this.pos.dist(other.pos) < range
            );
            if (targets.length > 0) {
                return { key: 'healer', icon: '💖', name: '治愈', label: `治疗x${targets.length}`, color: '#f472b6', tone: 240, severity: 2 };
            }
        }

        if (this._isDevourerBoss?.()) {
            const targets = this._getDevourerMawPrey(game);
            if (targets.length > 0 && (this._devourerDigestCooldown || 0) <= 0) {
                return { key: 'devourer_maw', icon: '◑', name: '深渊吞噬', label: `胃域x${targets.length}`, color: '#ef4444', tone: 150, severity: 4 };
            }
        }

        if (this._isChimeraBoss && this._isChimeraBoss()) {
            const targets = this._getChimeraPrey(game);
            if (targets.length > 0 && (this._chimeraDigestCooldown || 0) <= 0) {
                return { key: 'chimera_thermal_devour', icon: '◈', name: '热核吞噬', label: '热核吞噬', color: '#f0abfc', tone: 150, severity: 4 };
            }
        }

        if (!this._isChimeraBoss?.() && !this._isDevourerBoss?.() && this.affixes.includes('devour') && Math.random() < afx.devourChance) {
            const targets = this._getDevourTargets(game, afx);
            if (targets.length > 0) {
                return { key: 'devour', icon: '👅', name: '吞噬', label: `吞噬x${targets.length}`, color: '#dc2626', tone: 160, severity: 3 };
            }
        }

        if (this.affixes.includes('jump') && this._isMoveBlocked(game)) {
            let effectiveJumpRows = afx.jumpRows;
            if (this.type === 'boss' && this.bossType === 'glacies') {
                effectiveJumpRows = this._berserkedJumpRows || effectiveJumpRows;
            }
            if (!this._isMoveBlocked(game, effectiveJumpRows)) {
                return { key: 'jump', icon: '🦘', name: '跳跃', label: `跳跃${effectiveJumpRows}`, color: '#38bdf8', tone: 260, severity: 2 };
            }
        }

        if (this.affixes.includes('clone') && Math.random() < afx.cloneChanceTurn) {
            return { key: 'clone', icon: '🦠', name: '增殖', label: '增殖', color: '#c084fc', tone: 220, severity: 2 };
        }

        if (this.affixes.includes('regen') && this.hp < this.maxHp) {
            return { key: 'regen', icon: '✚', name: '再生', label: '再生', color: '#4ade80', tone: 230, severity: 1 };
        }

        if (this.type === 'boss' && this.bossType) {
            return getBossNextActionPreview(this, game);
        }

        if (this.affixes.includes('haste')) {
            return { key: 'haste', icon: '⚡', name: '疾行', label: '冲刺', color: '#facc15', tone: 280, severity: 1 };
        }

        return null;
    }

    _getRadiantAegisConfig() {
        const afx = (CONFIG.balance && CONFIG.balance.affixes) || {};
        // [教学闸门·方案2] 首战教学档：ignis 首个 boss 的流彩护盾按精英(elite)强度结算，
        // 避免玩家初见即面对满档自愈护盾；aegisTutorialMode 由 spawn_spawnBoss 设置、随存档持久化。
        const useBossStrength = this.type === 'boss' && !this.aegisTutorialMode;
        const regenPct = useBossStrength
            ? (afx.radiantAegisBossRegenPct || 0.02)
            : (afx.radiantAegisEliteRegenPct || 0.01);
        const capPct = useBossStrength
            ? (afx.radiantAegisBossCapPct || 0.10)
            : (afx.radiantAegisEliteCapPct || 0.05);
        return { regenPct, capPct, spreadCells: afx.radiantAegisSpreadRangeCells || 1 };
    }

    _initRadiantAegis() {
        if (!this.affixes || !this.affixes.includes('radiantAegis')) return;
        const cfg = this._getRadiantAegisConfig();
        this.radiantAegisMax = Math.max(1, Math.ceil(this.maxHp * cfg.capPct));
        if (!this.radiantAegisBroken && (this.radiantAegis || 0) <= 0) {
            this.radiantAegis = this.radiantAegisMax;
        }
    }

    _grantShieldLayer(amount = 1, options = {}) {
        if (!this.affixes.includes('shield')) this.affixes.push('shield');
        const gain = Math.max(1, Math.ceil(amount || 1));
        this.shieldCharges = (this.shieldCharges || 0) + gain;
        if (this.affixes.includes('phaseShield')) {
            this._phaseShieldBlockTimer = Math.max(this._phaseShieldBlockTimer || 0, 12);
            this._triggerDefenseImpactFx('phaseShield', null, 12);
        } else {
            this.shieldHitTimer = Math.max(this.shieldHitTimer || 0, 12);
            this._triggerDefenseImpactFx('shield', null, 12);
        }
        if (options.cause === 'radiantAegis') {
            this._triggerShieldAssimilationFx(options.source || null, options.duration || 22);
        }
        if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
    }

    _grantRadiantAegisPulse(game, amount = null, options = {}) {
        if (!this.affixes.includes('radiantAegis')) this.affixes.push('radiantAegis');
        const cfg = this._getRadiantAegisConfig();
        this.radiantAegisMax = Math.max(1, Math.ceil(this.maxHp * cfg.capPct));

        if (this.radiantAegisBroken && options.rearmBroken) {
            this.radiantAegisBroken = false;
            this._radiantAegisBreakTimer = 0;
            this.radiantAegis = 0;
        }
        if (this.radiantAegisBroken) return false;

        const label = options.label || '流彩';
        if ((this.radiantAegis || 0) >= this.radiantAegisMax) {
            const targets = this._getRadiantAegisTargets(game);
            for (const target of targets) {
                if (typeof target._grantShieldLayer === 'function') {
                    target._grantShieldLayer(1, { cause: 'radiantAegis', source: this, duration: 24 });
                }
            }
            this._radiantAegisPulseTimer = 24;
            this._triggerDefenseImpactFx('radiantAegis', null, 24);
            if (game && targets.length > 0) {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 18, `${label}扩盾 x${targets.length}`, '#a5f3fc');
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#67e8f9');
            }
            if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
            return true;
        }

        const gain = Math.max(1, Math.ceil(amount != null ? amount : this.maxHp * cfg.regenPct));
        const before = this.radiantAegis || 0;
        this.radiantAegis = Math.min(this.radiantAegisMax, before + gain);
        this._radiantAegisPulseTimer = 20;
        this._triggerDefenseImpactFx('radiantAegis', null, 20);
        if (game && this.radiantAegis > before) {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 18, `${label}+${Math.ceil(this.radiantAegis - before)}`, '#a5f3fc');
            game.spawn_createShockwave(this.pos.x, this.pos.y, '#67e8f9');
        }
        if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
        return this.radiantAegis > before;
    }

    _consumeBossVulnerabilityExposedTurn(game) {
        if (this.type !== 'boss' || (this._bossVulnerabilityExposedTurns || 0) <= 0) return false;

        this._bossVulnerabilityExposedTurns = Math.max(0, (this._bossVulnerabilityExposedTurns || 0) - 1);
        this._bossVulnerabilityExposedHits = 0;
        this._bossVulnerabilityRecoverTimer = Math.max(this._bossVulnerabilityRecoverTimer || 0, 32);
        this._bossVulnerabilityVisualRatio = 0;
        // 完全恢复（暴露回合耗尽）且本轮确实累积满过破绽时，破绽槽上限永久 +25%。
        if (this._bossVulnerabilityExposedTurns <= 0 && this._bossVulnerabilityPendingThresholdGrowth) {
            this._growBossVulnerabilityThreshold(game);
            this._bossVulnerabilityPendingThresholdGrowth = false;
        }
        this.actionPhase = 'idle';
        this.telegraphTimer = 0;
        this.telegraphIntent = null;
        this.actionIcon = '';
        this.actionName = '';
        this._willMoveThisTurn = false;
        this.bumpOffsetY = 0;
        this.hasActedThisTurn = true;
        this._overloadDamageThisTurn = 0;
        this._overloadBonusThisTurn = 0;
        if (game && typeof game.spawn_createShockwave === 'function') {
            game.spawn_createShockwave(this.pos.x, this.pos.y, '#facc15');
        }
        return true;
    }

    // Boss 每次累积满破绽并从暴露中恢复后，破绽槽上限按配置比例（默认 +25%）永久增长。
    _growBossVulnerabilityThreshold(game = null) {
        if (this.type !== 'boss') return;
        const mech = CONFIG.balance.bossVulnerability || {};
        const growth = Math.max(0, mech.breakThresholdGrowthOnRecover || 0);
        if (growth <= 0) return;
        const cap = mech.maxThresholdGrowthMult || 0;
        let mult = (this._bossVulnerabilityThresholdMult || 1) * (1 + growth);
        if (cap > 1) mult = Math.min(cap, mult);
        if (mult <= (this._bossVulnerabilityThresholdMult || 1)) return; // 已到上限，无需再涨
        this._bossVulnerabilityThresholdMult = mult;
        // 同步刷新展示用阈值，HUD 立即反映新的破绽槽上限（下一次命中会按 profile 精确重算）。
        if (this._bossVulnerabilityThreshold > 0) {
            this._bossVulnerabilityThreshold = Math.max(1, Math.ceil(this._bossVulnerabilityThreshold * (1 + growth)));
        }
        if (game && typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - 60, '破绽槽强化', '#fbbf24', 13);
        }
    }

    _getRadiantAegisTargets(game) {
        if (!game || !Array.isArray(game.enemies)) return [];
        const afxCfg = this._getRadiantAegisConfig();
        const padX = (game.enemyWidth || this.width) * afxCfg.spreadCells;
        const padY = (game.enemyHeight || this.height) * afxCfg.spreadCells;
        return game.enemies.filter(other => {
            if (!other || !other.active || other === this) return false;
            const limitX = this.width / 2 + other.width / 2 + padX + 1;
            const limitY = this.height / 2 + other.height / 2 + padY + 1;
            return Math.abs(other.pos.x - this.pos.x) <= limitX
                && Math.abs(other.pos.y - this.pos.y) <= limitY;
        });
    }

    _tickRadiantAegis(game) {
        if (!this.affixes || !this.affixes.includes('radiantAegis')) return;
        this._initRadiantAegis();
        if (this.radiantAegisBroken || (this.radiantAegis || 0) <= 0) return;

        const cfg = this._getRadiantAegisConfig();
        const gain = Math.max(1, Math.ceil(this.maxHp * cfg.regenPct));
        if ((this.radiantAegis || 0) >= (this.radiantAegisMax || 1)) {
            const targets = this._getRadiantAegisTargets(game);
            for (const target of targets) {
                if (typeof target._grantShieldLayer === 'function') {
                    target._grantShieldLayer(1, { cause: 'radiantAegis', source: this, duration: 24 });
                }
            }
            this._radiantAegisPulseTimer = 24;
            this._triggerDefenseImpactFx('radiantAegis', null, 24);
            if (game && targets.length > 0) {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 18, `流彩扩盾 x${targets.length}`, '#a5f3fc');
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#67e8f9');
            }
            return;
        }

        this.radiantAegis = Math.min(this.radiantAegisMax, (this.radiantAegis || 0) + gain);
        this._radiantAegisPulseTimer = 18;
        this._triggerDefenseImpactFx('radiantAegis', null, 18);
        if (game) {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 18, `流彩+${gain}`, '#a5f3fc');
        }
    }

    _getTeslaConfig() {
        return (CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.tesla) || {};
    }

    _isTeslaBoss() {
        return this.type === 'boss' && this.bossType === 'tesla';
    }

    _isTeslaConductor() {
        return this.bossOwnerId === 'tesla'
            || (Array.isArray(this.bossMechanicTags) && this.bossMechanicTags.includes('teslaConductor'));
    }

    _ensureTeslaConductorMetadata() {
        if (!Array.isArray(this.bossMechanicTags)) this.bossMechanicTags = [];
        if (!this.bossMechanicTags.includes('teslaConductor')) this.bossMechanicTags.push('teslaConductor');
        if (!this.bossOwnerId) this.bossOwnerId = 'tesla';
        if (!this.bossMinionRole) this.bossMinionRole = 'conductor';
    }

    _findTeslaBoss(game) {
        if (this._isTeslaBoss()) return this;
        if (!game || !Array.isArray(game.enemies)) return null;
        return game.enemies.find(enemy =>
            enemy && enemy.active && enemy.type === 'boss' && enemy.bossType === 'tesla'
        ) || null;
    }

    _addTeslaFieldPower(amount, game = null, label = null) {
        if (!this._isTeslaBoss()) return 0;
        const cfg = this._getTeslaConfig();
        const maxPower = Math.max(1, Math.floor(cfg.teslaFieldPowerMax || 36));
        const before = Math.max(0, this.teslaFieldPower || 0);
        this.teslaFieldPowerMax = maxPower;
        this.teslaFieldPower = Math.max(0, Math.min(maxPower, before + amount));
        const delta = this.teslaFieldPower - before;
        if (game && label && Math.abs(delta) >= 1 && typeof game.spawn_createFloatingText === 'function') {
            const sign = delta > 0 ? '+' : '';
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 28, `${label}${sign}${Math.ceil(delta)}`, delta > 0 ? '#c084fc' : '#67e8f9', 12);
        }
        return delta;
    }

    _applyTeslaConductorCharge(game, turns = null, fieldGain = null) {
        if (!this.active) return false;
        const cfg = this._getTeslaConfig();
        this._ensureTeslaConductorMetadata();

        const duration = Math.max(1, Math.floor(turns ?? cfg.teslaLightningHasteTurns ?? 2));
        if (!this.affixes.includes('haste')) {
            this.affixes.push('haste');
            this._teslaGrantedHaste = true;
            if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
        }
        this._teslaChargedTurns = Math.max(this._teslaChargedTurns || 0, duration);
        this._teslaShockTimer = Math.max(this._teslaShockTimer || 0, 18);

        const boss = this._findTeslaBoss(game);
        if (boss) {
            const gain = Math.max(0, Math.ceil(fieldGain ?? cfg.teslaLightningFieldGain ?? 5));
            boss._addTeslaFieldPower(gain, game, 'FIELD');
        }
        if (game && typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 18, '蓄能', '#c084fc', 12);
        }
        return true;
    }

    _tickTeslaConductorForTurn() {
        if (!this._isTeslaConductor()) return;
        if ((this._teslaChargedTurns || 0) <= 0) return;
        this._teslaChargedTurns = Math.max(0, (this._teslaChargedTurns || 0) - 1);
        if (this._teslaChargedTurns === 0 && this._teslaGrantedHaste) {
            this.affixes = this.affixes.filter(affix => affix !== 'haste');
            this._teslaGrantedHaste = false;
            if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
        }
    }

    _getTeslaConductors(game) {
        if (!game || !Array.isArray(game.enemies)) return [];
        return game.enemies.filter(enemy =>
            enemy && enemy.active && enemy !== this && enemy.type !== 'boss'
            && (enemy.bossOwnerId === 'tesla'
                || (Array.isArray(enemy.bossMechanicTags) && enemy.bossMechanicTags.includes('teslaConductor')))
        );
    }

    _findTeslaConductorSpawnPositions(game, count) {
        if (!game) return [];
        const cols = CONFIG.gameplay.enemyCols || 6;
        const w = game.enemyWidth || this.width || 60;
        const h = game.enemyHeight || Math.max(40, this.height * 0.5);
        const topY = game.combatGridTopY || 100;
        const maxRows = Math.max(3, Math.min(5, Math.floor(((game.defeatLineY || (topY + h * 5)) - topY) / h)));
        const candidates = [];

        for (let r = 0; r < maxRows; r++) {
            for (let c = 0; c < cols; c++) {
                const x = typeof game.sys_getCombatColumnCenterX === 'function'
                    ? game.sys_getCombatColumnCenterX(c)
                    : c * w + w / 2;
                const y = topY + r * h;
                if (typeof game.calc_isAreaOccupied === 'function' && game.calc_isAreaOccupied(x, y, w * 0.9, h * 0.9)) {
                    continue;
                }
                const dx = x - this.pos.x;
                const dy = y - this.pos.y;
                candidates.push({ x, y, dist: dx * dx + dy * dy });
            }
        }

        candidates.sort((a, b) => a.dist - b.dist);
        return candidates.slice(0, count);
    }

    // @perf-impact: Tesla network uses existing shockwave/spark/floating text budgets only on turn shock or summon.
    _teslaSpawnConductors(game, count = 1) {
        if (!this._isTeslaBoss() || !game || !Array.isArray(game.enemies)) return 0;
        const cfg = this._getTeslaConfig();
        const existing = this._getTeslaConductors(game).length;
        const cap = Math.max(1, Math.floor(cfg.teslaMaxConductors || 8));
        const spawnCount = Math.min(Math.max(0, Math.floor(count)), Math.max(0, cap - existing));
        if (spawnCount <= 0) return 0;

        const positions = this._findTeslaConductorSpawnPositions(game, spawnCount);
        const profile = (typeof game.spawn_getBossMinionProfile === 'function' && game.spawn_getBossMinionProfile('tesla'))
            || (CONFIG.balance.bossEntranceShockwave?.bossMinionProfiles?.tesla)
            || { role: 'conductor', affixes: cfg.teslaConductorAffixes || ['clone'], tags: ['teslaConductor'] };
        const w = game.enemyWidth || 60;
        const h = game.enemyHeight || 50;
        const hp = Math.max(1, Math.ceil(this.maxHp * (cfg.teslaSummonHpPct || 0.18)));
        let spawned = 0;

        for (const pos of positions) {
            const affixes = Array.isArray(profile.affixes) ? [...profile.affixes] : [...(cfg.teslaConductorAffixes || ['clone'])];
            const conductor = new Enemy(pos.x, pos.y, w, h, hp, hp, 'elite', affixes);
            conductor.dropTargetY = pos.y;
            conductor.hasActedThisTurn = true;
            conductor._teslaChargedTurns = 0;
            conductor._teslaGrantedHaste = false;
            if (typeof game.spawn_applyBossMinionMetadata === 'function') {
                game.spawn_applyBossMinionMetadata(conductor, 'tesla', profile);
            } else {
                conductor.bossOwnerId = 'tesla';
                conductor.bossMinionRole = profile.role || 'conductor';
                conductor.bossMechanicTags = Array.isArray(profile.tags) ? [...profile.tags] : ['teslaConductor'];
            }
            if (typeof conductor.initSprite === 'function') conductor.initSprite();
            if (typeof game.sys_determineEnemyReward === 'function') game.sys_determineEnemyReward(conductor);
            game.enemies.push(conductor);
            spawned++;

            if (typeof game.spawn_createShockwave === 'function') game.spawn_createShockwave(pos.x, pos.y, '#c084fc');
            if (typeof game.spawn_createFloatingText === 'function') game.spawn_createFloatingText(pos.x, pos.y - h / 2 - 14, '导体', '#c084fc', 12);
            if (typeof game.spawn_createParticle === 'function') {
                for (let i = 0; i < 4; i++) game.spawn_createParticle(pos.x, pos.y, '#c084fc', 'spark');
            }
        }

        return spawned;
    }

    _teslaShockRandomEnemies(game) {
        if (!this._isTeslaBoss() || !game || !Array.isArray(game.enemies)) return 0;
        const cfg = this._getTeslaConfig();
        const targets = game.enemies.filter(enemy => enemy && enemy.active && enemy !== this && enemy.type !== 'boss');
        const targetCount = Math.max(1, Math.floor(cfg.teslaShockTargets || 1));
        let shocked = 0;

        while (targets.length > 0 && shocked < targetCount) {
            const index = Math.floor(Math.random() * targets.length);
            const target = targets.splice(index, 1)[0];
            showEnemyTransfer(game, this, target, 'shock');
            const damage = Math.max(1, Math.floor(cfg.teslaShockDamage || 1));
            if (typeof target.takeDamage === 'function') {
                const result = target.takeDamage(damage, { config: { lightning: 1, _teslaShock: true }, pos: this.pos }, true, { enemyAttack: true });
                if (game && typeof game.combat_recordDamage === 'function') {
                    game.combat_recordDamage(result?.hpDamage ?? result?.actualDamage ?? damage, 'lightning', 'boss');
                }
            }
            if (target.active && typeof target._applyTeslaConductorCharge === 'function') {
                target._applyTeslaConductorCharge(game, cfg.teslaShockHasteTurns || 2, cfg.teslaShockFieldGain || 4);
            }
            if (typeof game.spawn_createParticle === 'function') {
                for (let i = 0; i < 3; i++) game.spawn_createParticle(target.pos.x, target.pos.y, '#e9d5ff', 'spark');
            }
            shocked++;
        }

        return shocked;
    }

    _tickTeslaNetwork(game) {
        if (!this._isTeslaBoss()) return;
        const cfg = this._getTeslaConfig();
        this.teslaFieldPowerMax = Math.max(1, Math.floor(cfg.teslaFieldPowerMax || 36));

        const wasGrounded = (this._teslaGroundedTurns || 0) > 0;
        this._teslaShockRandomEnemies(game);

        const conductors = this._getTeslaConductors(game);
        const charged = conductors.filter(enemy =>
            (enemy._teslaChargedTurns || 0) > 0 || (enemy.affixes || []).includes('haste')
        ).length;
        const conductorGain = Math.max(0, Math.floor(cfg.teslaConductorFieldGain || 3));
        const chargedBonus = Math.max(0, Math.floor(cfg.teslaChargedConductorBonus || 2));
        const rawGain = conductors.length * conductorGain + charged * chargedBonus;
        const gainMult = wasGrounded ? Math.max(0, cfg.teslaGroundedGainMult ?? 0.35) : 1;
        const decay = Math.max(0, Math.floor(cfg.teslaFieldDecay || 2));
        this._addTeslaFieldPower(Math.ceil(rawGain * gainMult) - decay, game);
        if (wasGrounded) this._teslaGroundedTurns = Math.max(0, (this._teslaGroundedTurns || 0) - 1);

        this._teslaSummonCharge = Math.max(0, this._teslaSummonCharge || 0) + Math.max(0, this.teslaFieldPower || 0);
        const threshold = Math.max(1, Math.floor(cfg.teslaSummonThreshold || 18));
        const maxPerTurn = Math.max(1, Math.floor(cfg.teslaSummonMaxPerTurn || 2));
        let summons = 0;
        while (this._teslaSummonCharge >= threshold && summons < maxPerTurn) {
            this._teslaSummonCharge -= threshold;
            summons++;
        }
        if (summons > 0) {
            const spawned = this._teslaSpawnConductors(game, summons);
            if (spawned > 0 && typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 44, `NETWORK x${conductors.length + spawned}`, '#c084fc', 13);
            }
        }
    }

    _getGlaciesConfig() {
        return (CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.glacies) || {};
    }

    _isGlaciesBoss() {
        return this.type === 'boss' && this.bossType === 'glacies';
    }

    _isGlaciesFrostStitch() {
        return this.bossOwnerId === 'glacies'
            || (Array.isArray(this.bossMechanicTags) && this.bossMechanicTags.includes('frostStitch'));
    }

    _findGlaciesBoss(game) {
        if (this._isGlaciesBoss()) return this;
        if (!game || !Array.isArray(game.enemies)) return null;
        return game.enemies.find(enemy =>
            enemy && enemy.active && enemy.type === 'boss' && enemy.bossType === 'glacies'
        ) || null;
    }

    _getGlaciesGridMetrics(game) {
        const w = game?.enemyWidth || this.width || 60;
        const h = game?.enemyHeight || Math.max(40, this.height * 0.5);
        const cols = CONFIG.gameplay.enemyCols || 6;
        const topY = game?.combatGridTopY || 100;
        const defeatLineY = game?.defeatLineY || (topY + h * 6);
        const maxRows = Math.max(1, Math.floor((defeatLineY - topY) / h));
        return { w, h, cols, topY, maxRows };
    }

    _getGlaciesGridCol(game, x, metrics = null) {
        const m = metrics || this._getGlaciesGridMetrics(game);
        let bestCol = 0;
        let bestDist = Infinity;
        for (let col = 0; col < m.cols; col++) {
            const cx = typeof game?.sys_getCombatColumnCenterX === 'function'
                ? game.sys_getCombatColumnCenterX(col)
                : col * m.w + m.w / 2;
            const dist = Math.abs(cx - x);
            if (dist < bestDist) {
                bestDist = dist;
                bestCol = col;
            }
        }
        return bestCol;
    }

    _getGlaciesGridRow(y, metrics) {
        const row = Math.round(((y || metrics.topY) - metrics.topY) / metrics.h);
        return Math.max(0, Math.min(metrics.maxRows - 1, row));
    }

    _getGlaciesFrostSeamTargets(game, bonusTargets = 0) {
        if (!this._isGlaciesBoss() || !game || !Array.isArray(game.enemies)) return [];
        const cfg = this._getGlaciesConfig();
        const m = this._getGlaciesGridMetrics(game);
        const rangeCells = Math.max(1, Math.floor(cfg.frostSeamRangeCells || 2));
        const baseTargets = this.berserked
            ? (cfg.frostSeamBerserkMaxTargets || cfg.frostSeamMaxTargets || 3)
            : (cfg.frostSeamMaxTargets || 3);
        const maxTargets = Math.max(1, Math.floor(baseTargets + Math.max(0, bonusTargets || 0)));
        const bossCol = this._getGlaciesGridCol(game, this.pos.x, m);
        const bossRow = this._getGlaciesGridRow(this.dropTargetY ?? this.pos.y, m);

        return game.enemies
            .filter(enemy => enemy && enemy.active && enemy !== this && enemy.type !== 'boss')
            .map(enemy => {
                const targetCol = this._getGlaciesGridCol(game, enemy.pos.x, m);
                const targetRow = this._getGlaciesGridRow(enemy.dropTargetY ?? enemy.pos.y, m);
                const gridDist = Math.max(Math.abs(targetCol - bossCol), Math.abs(targetRow - bossRow));
                const isStitch = typeof enemy._isGlaciesFrostStitch === 'function' && enemy._isGlaciesFrostStitch();
                if (!isStitch && gridDist > rangeCells) return null;
                const alreadySeamedPenalty = (enemy.frostSeamTurns || 0) > 0 ? 1.2 : 0;
                const stitchBonus = isStitch ? -2 : 0;
                const frontPenalty = ((enemy.dropTargetY ?? enemy.pos.y) < (this.dropTargetY ?? this.pos.y)) ? 0.4 : 0;
                return { enemy, score: gridDist + alreadySeamedPenalty + frontPenalty + stitchBonus };
            })
            .filter(Boolean)
            .sort((a, b) => a.score - b.score)
            .slice(0, maxTargets)
            .map(entry => entry.enemy);
    }

    _markGlaciesFrostSeamTarget(target) {
        if (!target) return;
        if (!Array.isArray(target.bossMechanicTags)) target.bossMechanicTags = [];
        if (!target.bossMechanicTags.includes('frostSeam')) target.bossMechanicTags.push('frostSeam');
    }

    _clearGlaciesFrostSeamTarget(target) {
        if (!target || !Array.isArray(target.bossMechanicTags)) return;
        target.bossMechanicTags = target.bossMechanicTags.filter(tag => tag !== 'frostSeam');
    }

    _applyGlaciesFrostSeam(game, target, options = {}) {
        if (!this._isGlaciesBoss() || !target || !target.active || target.type === 'boss') return false;
        const cfg = this._getGlaciesConfig();
        const wasSeamed = (target.frostSeamTurns || 0) > 0;
        const duration = Math.max(1,
            Math.floor(cfg.frostSeamDuration || 2)
            + (this.berserked ? Math.max(0, Math.floor(cfg.frostSeamBerserkDurationBonus || 0)) : 0)
            + (options.landing ? 1 : 0)
        );
        showEnemyTransfer(game, this, target, 'frost');
        target.frostSeamTurns = Math.max(target.frostSeamTurns || 0, duration);
        target._glaciesFrostSeamReduction = Math.max(0, Math.min(0.85, cfg.frostSeamDamageReduction ?? 0.35));
        target._glaciesFrostSeamPulseTimer = Math.max(target._glaciesFrostSeamPulseTimer || 0, 24);
        target._glaciesFrostSeamOwnerId = 'glacies';
        rememberFrostSeamSource(target, this);
        this._markGlaciesFrostSeamTarget(target);

        const shieldCharges = Math.max(0, Math.floor(cfg.frostSeamShieldCharges || 0));
        if (!wasSeamed && shieldCharges > 0) {
            if (!Array.isArray(target.affixes)) target.affixes = [];
            if (!target.affixes.includes('shield')) target.affixes.push('shield');
            target.shieldCharges = Math.max(target.shieldCharges || 0, shieldCharges);
            if (typeof target._syncAffixOverlayImages === 'function') target._syncAffixOverlayImages();
        }

        if (game && typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(target.pos.x, target.pos.y - target.height / 2 - 12, '霜缝', '#a5f3fc', 12);
        }
        if (game && typeof game.spawn_createParticle === 'function') {
            game.spawn_createParticle(target.pos.x, target.pos.y, '#a5f3fc', 'shard');
        }
        return true;
    }

    // @perf-impact: Glacies 霜缝只在敌人行动/跳跃落地时复用浮字、shard 与 shockwave 预算，不新增持续粒子池。
    _tickGlaciesFrostSeams(game, options = {}) {
        if (!this._isGlaciesBoss()) return { linked: 0, skipped: false };
        const cfg = this._getGlaciesConfig();
        if ((this._glaciesSeamSkipTurns || 0) > 0) {
            this._glaciesSeamSkipTurns = Math.max(0, (this._glaciesSeamSkipTurns || 0) - 1);
            this._glaciesSeamPulseTimer = Math.max(this._glaciesSeamPulseTimer || 0, 18);
            if (game && typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 34, '霜缝冻结', '#67e8f9', 12);
            }
            return { linked: 0, skipped: true };
        }

        const bonusTargets = options.landing ? Math.max(0, Math.floor(cfg.frostSeamLandingBonusTargets || 0)) : 0;
        const targets = this._getGlaciesFrostSeamTargets(game, bonusTargets);
        let linked = 0;
        for (const target of targets) {
            if (this._applyGlaciesFrostSeam(game, target, options)) linked++;
        }

        if (linked > 0) {
            this._glaciesSeamPulseTimer = Math.max(this._glaciesSeamPulseTimer || 0, options.landing ? 34 : 24);
            if (game && typeof game.spawn_createShockwave === 'function') game.spawn_createShockwave(this.pos.x, this.pos.y, '#67e8f9');
            if (game && typeof game.spawn_createFloatingText === 'function') {
                const label = options.landing ? `落针 x${linked}` : `霜缝 x${linked}`;
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 42, label, '#a5f3fc', 13);
            }
        }
        return { linked, skipped: false };
    }

    _tickGlaciesFrostSeamForTurn(game) {
        if ((this.frostSeamTurns || 0) <= 0) return;
        const cfg = this._getGlaciesConfig();
        const heal = Math.max(1, Math.ceil(this.maxHp * Math.max(0, cfg.frostSeamRegenPct || 0)));
        this._glaciesFrostSeamPulseTimer = Math.max(this._glaciesFrostSeamPulseTimer || 0, 16);
        if (heal > 0 && this.hp < this.maxHp) {
            if (this.hp > this.greenHp) this.greenHp = this.hp;
            const hpBefore = this.hp;
            this.hp = Math.min(this.maxHp, this.hp + heal);
            recordEnemyHealing(game, frostSeamSource(this), this, hpBefore, heal, 'frostSeam');
        }
        this.frostSeamTurns = Math.max(0, (this.frostSeamTurns || 0) - 1);
        if (this.frostSeamTurns <= 0) {
            this._glaciesFrostSeamReduction = 0;
            this._glaciesFrostSeamOwnerId = null;
            this._clearGlaciesFrostSeamTarget(this);
        }
    }

    _breakGlaciesFrostSeam(source = null, gameRef = null) {
        if ((this.frostSeamTurns || 0) <= 0) return { broken: false, damageMultiplier: 1 };
        const cfg = this._getGlaciesConfig();
        const sourceCfg = source && source.config ? source.config : {};
        const isCryo = !!(sourceCfg.cryo > 0);
        const isPierce = !!(sourceCfg.pierce > 0);
        if (!isCryo && !isPierce) return { broken: false, damageMultiplier: 1 };

        this.frostSeamTurns = 0;
        this._glaciesFrostSeamReduction = 0;
        this._glaciesFrostSeamPulseTimer = Math.max(this._glaciesFrostSeamPulseTimer || 0, 28);
        this._clearGlaciesFrostSeamTarget(this);

        const boss = this._findGlaciesBoss(gameRef);
        if (boss && isCryo) {
            const skipTurns = Math.max(1, Math.floor(cfg.frostSeamCryoSkipTurns || 1));
            boss._glaciesSeamSkipTurns = Math.max(boss._glaciesSeamSkipTurns || 0, skipTurns);
            boss._glaciesSeamPulseTimer = Math.max(boss._glaciesSeamPulseTimer || 0, 24);
        }

        if (gameRef && typeof gameRef.spawn_createFloatingText === 'function') {
            gameRef.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 24, isPierce ? '霜缝切断' : '霜缝冻结', '#67e8f9', 12);
        }
        if (gameRef && typeof gameRef.spawn_createParticle === 'function') {
            for (let i = 0; i < 2; i++) gameRef.spawn_createParticle(this.pos.x, this.pos.y, '#67e8f9', 'shard');
        }

        const damageMultiplier = isPierce ? 1 + Math.max(0, cfg.frostSeamPierceBonusDamage || 0) : 1;
        return { broken: true, damageMultiplier };
    }

    _getViridisConfig() {
        return (CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.viridis) || {};
    }

    _isViridisBoss() {
        return this.type === 'boss' && this.bossType === 'viridis';
    }

    _isViridisSporeVassal() {
        return this.bossOwnerId === 'viridis'
            || (Array.isArray(this.bossMechanicTags) && this.bossMechanicTags.includes('sporeArmor'));
    }

    _findViridisBoss(game) {
        if (this._isViridisBoss()) return this;
        if (!game || !Array.isArray(game.enemies)) return null;
        return game.enemies.find(enemy =>
            enemy && enemy.active && enemy.type === 'boss' && enemy.bossType === 'viridis'
        ) || null;
    }

    _markViridisSporeTarget(target) {
        if (!target) return;
        if (!Array.isArray(target.bossMechanicTags)) target.bossMechanicTags = [];
        if (!target.bossMechanicTags.includes('sporeArmor')) target.bossMechanicTags.push('sporeArmor');
    }

    _getViridisArmorTargets(game, maxTargets = 2) {
        if (!this._isViridisBoss() || !game || !Array.isArray(game.enemies)) return [];
        const limit = Math.max(1, Math.floor(maxTargets || 1));
        return game.enemies
            .filter(enemy => {
                if (!enemy || !enemy.active || enemy.hp <= 0) return false;
                if (enemy === this) return true;
                return enemy.type !== 'boss';
            })
            .map(enemy => {
                const armorMax = Math.max(1, enemy.livingArmorMax || Math.ceil((enemy.maxHp || 1) * 0.1));
                const armorRatio = (enemy.livingArmorHp || 0) / armorMax;
                const isSelf = enemy === this;
                const isVassal = typeof enemy._isViridisSporeVassal === 'function' && enemy._isViridisSporeVassal();
                const needsArmor = enemy.livingArmorBroken || (enemy.livingArmorHp || 0) <= 0 || armorRatio < 0.65;
                if (isSelf && !needsArmor) return null;
                const selfBias = isSelf ? -0.4 : 0;
                const vassalBias = isVassal ? -0.8 : 0.5;
                const corrodedPenalty = (enemy._viridisSporeCorrodedTurns || 0) > 0 ? 1.5 : 0;
                return { enemy, score: armorRatio + selfBias + vassalBias + corrodedPenalty };
            })
            .filter(Boolean)
            .sort((a, b) => a.score - b.score)
            .slice(0, limit)
            .map(entry => entry.enemy);
    }

    _addViridisSporeBloom(amount, game = null, label = null) {
        if (!this._isViridisBoss()) return 0;
        const cfg = this._getViridisConfig();
        const maxBloom = Math.max(1, Math.floor(cfg.sporeBloomMax || 18));
        const deltaAmount = amount < 0 ? -Math.ceil(Math.abs(amount)) : Math.ceil(amount || 0);
        if (deltaAmount === 0) return 0;
        const before = Math.max(0, this.viridisSporeBloom || 0);
        this.viridisSporeBloom = Math.max(0, Math.min(maxBloom, before + deltaAmount));
        const delta = this.viridisSporeBloom - before;
        if (delta !== 0) this._viridisSporePulseTimer = Math.max(this._viridisSporePulseTimer || 0, 18);
        if (game && label && Math.abs(delta) >= 1 && typeof game.spawn_createFloatingText === 'function') {
            const sign = delta > 0 ? '+' : '';
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 32, `${label}${sign}${Math.ceil(delta)}`, delta > 0 ? '#bef264' : '#86efac', 12);
        }
        return delta;
    }

    _viridisRecordHeal(game, healedCount = 1) {
        const boss = this._findViridisBoss(game);
        if (!boss || healedCount <= 0) return 0;
        const cfg = boss._getViridisConfig();
        const gain = Math.max(0, Math.floor(cfg.sporeBloomPerHeal || 2)) * healedCount;
        return boss._addViridisSporeBloom(gain, game, 'SPORE');
    }

    // @perf-impact: Viridis spore armor only reuses floating text, shockwave and spark budgets on turn ticks or armor breaks; persistent draw is a tiny badge/ring.
    _tickViridisSporeArmor(game) {
        if (!this._isViridisBoss() || !game || !Array.isArray(game.enemies)) return { granted: 0, bursts: 0 };
        const cfg = this._getViridisConfig();
        const vassals = game.enemies.filter(enemy =>
            enemy && enemy.active && enemy !== this && enemy.type !== 'boss'
            && typeof enemy._isViridisSporeVassal === 'function' && enemy._isViridisSporeVassal()
        );
        const baseGain = Math.max(0, Math.floor(cfg.sporeBloomBaseGain || 1));
        const perVassal = Math.max(0, Math.floor(cfg.sporeBloomPerVassal || 1));
        const corroded = (this._viridisSporeCorrodedTurns || 0) > 0;
        const rawGain = baseGain + vassals.length * perVassal + (this.berserked ? 1 : 0);
        const gain = corroded ? Math.floor(rawGain * 0.4) : rawGain;
        if (gain > 0) this._addViridisSporeBloom(gain, game, 'SPORE');
        if (corroded) this._viridisSporeCorrodedTurns = Math.max(0, (this._viridisSporeCorrodedTurns || 0) - 1);

        const threshold = Math.max(1, Math.floor(cfg.sporeArmorThreshold || 4));
        const maxBursts = Math.max(1, Math.floor(cfg.sporeArmorMaxBursts || 2));
        const targetCount = this.berserked
            ? (cfg.sporeArmorBerserkTargets || cfg.sporeArmorTargets || 2)
            : (cfg.sporeArmorTargets || 2);
        let bursts = 0;
        let granted = 0;
        while ((this.viridisSporeBloom || 0) >= threshold && bursts < maxBursts) {
            const targets = this._getViridisArmorTargets(game, targetCount);
            if (targets.length === 0) break;
            this.viridisSporeBloom = Math.max(0, (this.viridisSporeBloom || 0) - threshold);
            bursts++;
            for (const target of targets) {
                this._markViridisSporeTarget(target);
                showEnemyTransfer(game, this, target, 'spore');
                target._grantLivingArmor(this.maxHp, cfg.sporeArmorStackMult || 1.1);
                target._viridisSporePulseTimer = Math.max(target._viridisSporePulseTimer || 0, 22);
                granted++;
                if (typeof game.spawn_createFloatingText === 'function') {
                    game.spawn_createFloatingText(target.pos.x, target.pos.y - target.height / 2 - 14, '孢子护甲', '#bef264', 11);
                }
                if (typeof game.spawn_createParticle === 'function') {
                    game.spawn_createParticle(target.pos.x, target.pos.y, '#bef264', 'spark');
                }
            }
        }
        if (granted > 0 && typeof game.spawn_createShockwave === 'function') {
            game.spawn_createShockwave(this.pos.x, this.pos.y, '#84cc16');
        }
        return { granted, bursts };
    }

    _viridisApplyCounterHit(source, gameRef = null) {
        const cfgSource = source && source.config ? source.config : {};
        const isPyro = !!(cfgSource.pyro > 0);
        const isVenom = !!(cfgSource.venom > 0);
        if (!isPyro && !isVenom) return false;
        if (!this._isViridisBoss() && !this._isViridisSporeVassal()) return false;

        const boss = this._findViridisBoss(gameRef);
        const cfg = boss ? boss._getViridisConfig() : this._getViridisConfig();
        const drain = Math.max(1, Math.floor(cfg.sporeArmorCounterDrain || 4)) * (isPyro && isVenom ? 2 : 1);
        if (boss) boss._addViridisSporeBloom(-drain, gameRef, 'CLEANSE');
        const corrodeTurns = Math.max(1, Math.floor(cfg.sporeArmorCorrodeTurns || 2));
        this._viridisSporeCorrodedTurns = Math.max(this._viridisSporeCorrodedTurns || 0, corrodeTurns);

        if ((this.livingArmorHp || 0) > 0 && !this.livingArmorBroken) {
            const armorMax = Math.max(1, this.livingArmorMax || Math.ceil((this.maxHp || 1) * 0.1));
            const pyroPct = isPyro ? Math.max(0, cfg.sporeArmorPyroDamagePct ?? 0.6) : 0;
            const venomPct = isVenom ? Math.max(0, cfg.sporeArmorVenomDamagePct ?? 0.45) : 0;
            const armorDamage = Math.min(this.livingArmorHp, Math.max(1, Math.ceil(armorMax * Math.max(pyroPct, venomPct))));
            this.livingArmorHp -= armorDamage;
            this._livingArmorHitTimer = Math.max(
                this._livingArmorHitTimer || 0,
                DEFENSE_CONTACT_TIMING.livingArmor.block
            );
            this._triggerDefenseImpactFx('livingArmor', source, DEFENSE_CONTACT_TIMING.livingArmor.block, { absorbed: armorDamage });
            if (gameRef && typeof gameRef.spawn_createFloatingText === 'function') {
                gameRef.spawn_createFloatingText(this.pos.x, this.pos.y - 34, `孢子-${Math.ceil(armorDamage)}`, isVenom ? '#86efac' : '#fdba74', 12);
            }
            if (this.livingArmorHp <= 0) {
                this.livingArmorHp = 0;
                this.livingArmorMax = 0;
                this.livingArmorBroken = true;
                this._onLivingArmorBroken(gameRef, source, { countered: true, drained: true });
            }
        }

        if (isVenom && typeof this.applyVenom === 'function') {
            this.applyVenom(Math.max(1, Math.floor(cfg.sporeArmorCounterVenomStacks || 2)));
        }
        return true;
    }

    _onLivingArmorBroken(gameRef = null, source = null, options = {}) {
        if (!this._isViridisBoss() && !this._isViridisSporeVassal()) return;
        const sourceCfg = source && source.config ? source.config : {};
        const countered = !!options.countered || !!(sourceCfg.pyro > 0) || !!(sourceCfg.venom > 0);
        const boss = this._findViridisBoss(gameRef);
        const cfg = boss ? boss._getViridisConfig() : this._getViridisConfig();

        if (countered) {
            if (boss && !options.drained) {
                boss._addViridisSporeBloom(-Math.max(1, Math.floor(cfg.sporeArmorCounterDrain || 4)), gameRef, 'CLEANSE');
            }
            this._viridisSporeCorrodedTurns = Math.max(this._viridisSporeCorrodedTurns || 0, Math.max(1, Math.floor(cfg.sporeArmorCorrodeTurns || 2)));
            if (gameRef && typeof gameRef.spawn_createFloatingText === 'function') {
                gameRef.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 26, '孢子净化', '#86efac', 12);
            }
            return;
        }

        if (!boss) return;
        boss._addViridisSporeBloom(Math.max(1, Math.floor(cfg.sporeArmorBreakBloomGain || 2)), gameRef, 'SPORE');
        const targets = boss._getViridisArmorTargets(gameRef, 1).filter(target => target !== this);
        for (const target of targets) {
            boss._markViridisSporeTarget(target);
            target._grantLivingArmor(boss.maxHp, Math.max(0.5, (cfg.sporeArmorStackMult || 1.1) * 0.5));
            target._viridisSporePulseTimer = Math.max(target._viridisSporePulseTimer || 0, 18);
            if (gameRef && typeof gameRef.spawn_createFloatingText === 'function') {
                gameRef.spawn_createFloatingText(target.pos.x, target.pos.y - target.height / 2 - 12, '孢子爆发', '#bef264', 11);
            }
        }
        if (gameRef && typeof gameRef.spawn_createParticle === 'function') {
            gameRef.spawn_createParticle(this.pos.x, this.pos.y, '#bef264', 'spark');
        }
    }

    _getDevourerConfig() {
        return (CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.devourer) || {};
    }

    _isDevourerBoss() {
        return this.type === 'boss' && this.bossType === 'devourer';
    }

    _isDevourerFeed() {
        return this.bossOwnerId === 'devourer'
            || (Array.isArray(this.bossMechanicTags) && this.bossMechanicTags.includes('mawFeed'));
    }

    _getDevourerMawPrey(game) {
        if (!this._isDevourerBoss() || !game || !Array.isArray(game.enemies)) return [];
        const cfg = this._getDevourerConfig();
        const m = this._getChimeraGridMetrics(game);
        const rangeCells = Math.max(1, Math.floor(
            (this.berserked || (this._berserkedDevourRange || 0) >= 99)
                ? (cfg.berserkedDevourRange || 99)
                : (cfg.devourerMawRangeCells || cfg.devourRangeBonus || 2)
        ));
        const bossY = this.dropTargetY ?? this.pos.y;

        return game.enemies.filter(enemy => {
            if (!enemy || !enemy.active || enemy === this || enemy.type === 'boss') return false;
            if (rangeCells >= 20) return true;
            const targetY = enemy.dropTargetY ?? enemy.pos.y;
            const limitX = this.width / 2 + enemy.width / 2 + m.w * rangeCells + 1;
            const limitY = this.height / 2 + enemy.height / 2 + m.h * rangeCells + 1;
            return Math.abs(enemy.pos.x - this.pos.x) <= limitX
                && Math.abs(targetY - bossY) <= limitY;
        });
    }

    _devourerAttractPrey(game) {
        const prey = this._getDevourerMawPrey(game);
        if (prey.length === 0) return 0;
        prey.sort((a, b) => {
            const score = (enemy) => {
                const y = enemy.dropTargetY ?? enemy.pos.y;
                const dx = enemy.pos.x - this.pos.x;
                const dy = y - (this.dropTargetY ?? this.pos.y);
                const feedBonus = (enemy._isDevourerFeed?.() || enemy.bossOwnerId === 'devourer') ? 100000 : 0;
                return feedBonus + dx * dx + dy * dy;
            };
            return score(b) - score(a);
        });

        let pulled = 0;
        for (const target of prey) {
            const cell = this._findChimeraPullCell(game, target);
            if (!cell) continue;
            showEnemyTransfer(game, target, this, 'pull');
            target.pos.x = cell.x;
            target.dropTargetY = cell.y;
            target._chimeraPulledTimer = Math.max(target._chimeraPulledTimer || 0, 18);
            pulled++;
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(cell.x, cell.y - target.height / 2 - 12, '牵引', '#ef4444', 11);
            }
        }

        if (pulled > 0) {
            this._devourerPullTimer = Math.max(this._devourerPullTimer || 0, 20);
            this._devourerMawPulseTimer = Math.max(this._devourerMawPulseTimer || 0, 24);
            if (typeof game.spawn_createShockwave === 'function') {
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#ef4444');
            }
        }
        return pulled;
    }

    _devourerDevourTargets(game, options = {}) {
        if (!this._isDevourerBoss()) return 0;
        if (!options.force && (this._devourerDigestCooldown || 0) > 0) return 0;
        const targets = this._getDevourerMawPrey(game);
        if (targets.length === 0) return 0;

        const cfg = this._getDevourerConfig();
        // [改动] 第四 Boss 不再「吞噬获取盾」，改用常规吞噬逻辑（与 devour 词缀一致）：
        //   - 获取血量上限：maxHp += 猎物 maxHp，并同步吃下其当前 hp。
        //   - 获取词条：吸收猎物 affixes（含 shield；护盾按数值叠加猎物现有充能）。
        //   - 额外通用继承：负面状态（NEGATIVE_STATUS_FIELDS，当前为 venom；未来新增数值层 debuff
        //     只需加进此列表即可自动继承）与温度（temp）。继承的 venom/temp 会经回合结算真实作用
        //     于 Boss（中毒掉血、阈值燃烧/冰冻），作为玩家的反制弱点。
        const NEGATIVE_STATUS_FIELDS = ['venomDamage'];
        const sorted = [...targets].sort((a, b) => {
            const aFeed = (a._isDevourerFeed?.() || a.bossOwnerId === 'devourer') ? 1 : 0;
            const bFeed = (b._isDevourerFeed?.() || b.bossOwnerId === 'devourer') ? 1 : 0;
            return bFeed - aFeed;
        });

        let devoured = 0;
        let maxHpGainTotal = 0;
        let shieldTotal = 0;
        let venomTotal = 0;
        let tempTotal = 0;
        let absorbedAffix = false;
        for (const victim of sorted) {
            if (!victim || !victim.active || victim.type === 'boss') continue;

            // --- 常规吞噬：获取血量上限 + 当前血量 ---
            const gainMax = Math.max(0, Math.floor(victim.maxHp || victim.hp || 0));
            const gainHp = Math.max(0, Math.floor(victim.hp || 0));
            this.maxHp += gainMax;
            this.hp = Math.min(this.maxHp, (this.hp || 0) + gainHp);
            maxHpGainTotal += gainMax;

            // --- 获取词条：吸收猎物 affixes（含 shield 词条）---
            if (Array.isArray(victim.affixes)) {
                victim.affixes.forEach(af => {
                    if (af && !this.affixes.includes(af)) { this.affixes.push(af); absorbedAffix = true; }
                });
            }
            // 护盾：相同的护盾，叠加数值（吃下猎物现有护盾充能）
            const gainedShield = Math.max(0, Math.floor(victim.shieldCharges || 0));
            if (gainedShield > 0) {
                if (!this.affixes.includes('shield')) { this.affixes.push('shield'); absorbedAffix = true; }
                this.shieldCharges = (this.shieldCharges || 0) + gainedShield;
                shieldTotal += gainedShield;
            }

            // --- 额外通用继承：负面状态（venom 等）---
            for (const field of NEGATIVE_STATUS_FIELDS) {
                const v = Math.max(0, Math.floor(victim[field] || 0));
                if (v <= 0) continue;
                // [Ver 17.2] 毒以伤害数值继承，旧 99 层上限会把 715 毒伤砍到 99，故单独放宽上限
                this[field] = field === 'venomDamage'
                    ? Math.min(1e6, (this[field] || 0) + v)
                    : Math.min(99, (this[field] || 0) + v);
                if (field === 'venomDamage') {
                    venomTotal += v;
                    this.venomStacks = Math.round(this.venomDamage || 0);
                }
            }
            // --- 额外继承：温度（热/冷一并吃下，回合结算时真实触发燃烧/冰冻）---
            const vt = victim.temp || 0;
            if (vt !== 0) { this.temp += vt; tempTotal += vt; }

            victim.active = false;
            victim.hp = 0;
            devoured++;
            showEnemyTransfer(game, victim, this, 'devour');
            this.devourerFeedStacks = Math.min(99, (this.devourerFeedStacks || 0) + 1);
            if (typeof game?.spawn_addScore === 'function') game.spawn_addScore(victim.maxHp || 0);
            if (typeof game?.spawn_createParticle === 'function') {
                game.spawn_createParticle(victim.pos.x, victim.pos.y, '#ef4444', 'mist');
            }
        }

        if (devoured > 0) {
            if (absorbedAffix && typeof this._syncAffixOverlayImages === 'function') {
                this._syncAffixOverlayImages();
            }
            const interval = this.berserked
                ? (cfg.devourerBerserkDigestInterval || 1)
                : (cfg.devourerDigestInterval || 2);
            this._devourerDigestCooldown = Math.max(1, Math.floor(interval));
            this._devourerMawPulseTimer = Math.max(this._devourerMawPulseTimer || 0, 32);
            if (typeof game?.spawn_createFloatingText === 'function') {
                let label = `ABYSS x${devoured} 噬+${maxHpGainTotal}`;
                if (shieldTotal > 0) label += ` 盾+${shieldTotal}`;
                if (venomTotal > 0) label += ` 毒+${venomTotal}`;
                if (tempTotal !== 0) label += ` ${tempTotal > 0 ? '热' : '冻'}${Math.round(Math.abs(tempTotal))}`;
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 38, label, '#fca5a5', 13);
            }
            if (typeof game?.spawn_createShockwave === 'function') {
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#ef4444');
            }
            audio.playEffect('split');
        }
        return devoured;
    }

    _getDevourerFeeders(game) {
        if (!game || !Array.isArray(game.enemies)) return [];
        return game.enemies.filter(enemy =>
            enemy && enemy.active && enemy !== this && enemy.type !== 'boss'
            && (enemy.bossOwnerId === 'devourer'
                || (Array.isArray(enemy.bossMechanicTags) && enemy.bossMechanicTags.includes('mawFeed')))
        );
    }

    _findDevourerFeederSpawnPositions(game, count) {
        if (!game) return [];
        const cfg = this._getDevourerConfig();
        const m = this._getChimeraGridMetrics(game);
        const rangeCells = Math.max(1, Math.floor(cfg.devourerMawRangeCells || 2));
        const bossCol = this._getChimeraGridCol(game, this.pos.x, m);
        const bossRow = this._getChimeraGridRow(this.dropTargetY ?? this.pos.y, m);
        const candidates = [];

        for (let row = Math.max(0, bossRow - rangeCells); row <= Math.min(m.maxRows - 1, bossRow + rangeCells); row++) {
            for (let col = Math.max(0, bossCol - rangeCells); col <= Math.min(m.cols - 1, bossCol + rangeCells); col++) {
                if (row === bossRow && col === bossCol) continue;
                const x = typeof game.sys_getCombatColumnCenterX === 'function'
                    ? game.sys_getCombatColumnCenterX(col)
                    : col * m.w + m.w / 2;
                const y = m.topY + row * m.h;
                if (typeof game.calc_isAreaOccupied === 'function' && game.calc_isAreaOccupied(x, y, m.w * 0.86, m.h * 0.86)) {
                    continue;
                }
                const dx = col - bossCol;
                const dy = row - bossRow;
                const side = col < bossCol ? 'left' : col > bossCol ? 'right' : (x < this.pos.x ? 'left' : 'right');
                candidates.push({ x, y, dist: dx * dx + dy * dy, side });
            }
        }

        candidates.sort((a, b) => b.dist - a.dist);
        const left = candidates.filter(candidate => candidate.side === 'left');
        const right = candidates.filter(candidate => candidate.side === 'right');
        const selected = [];
        while (selected.length < count && (left.length > 0 || right.length > 0)) {
            if (left.length > 0 && selected.length < count) selected.push(left.shift());
            if (right.length > 0 && selected.length < count) selected.push(right.shift());
        }
        for (const candidate of candidates) {
            if (selected.length >= count) break;
            if (!selected.includes(candidate)) selected.push(candidate);
        }
        return selected.slice(0, count);
    }

    // @perf-impact: Devourer maw-field spawns reuse existing enemy creation, floating text, shockwave and 1-2 particle calls; no persistent particle pool is added.
    _devourerSpawnThralls(game, count = 1) {
        if (!this._isDevourerBoss() || !game || !Array.isArray(game.enemies)) return 0;
        const cfg = this._getDevourerConfig();
        const existing = this._getDevourerFeeders(game).length;
        const cap = Math.max(1, Math.floor(cfg.devourerMaxThralls || 5));
        const spawnCount = Math.min(Math.max(0, Math.floor(count)), Math.max(0, cap - existing));
        if (spawnCount <= 0) return 0;

        const positions = this._findDevourerFeederSpawnPositions(game, spawnCount);
        const profile = (typeof game.spawn_getBossMinionProfile === 'function' && game.spawn_getBossMinionProfile('devourer'))
            || (CONFIG.balance.bossEntranceShockwave?.bossMinionProfiles?.devourer)
            || { role: 'maw_thrall', affixes: cfg.devourerFeedAffixes || ['devour', 'shield'], tags: ['mawFeed'] };
        const w = game.enemyWidth || 60;
        const h = game.enemyHeight || 50;
        const hp = Math.max(1, Math.ceil(this.maxHp * (cfg.devourerSummonHpPct || 0.12)));
        let spawned = 0;

        for (const pos of positions) {
            const affixes = Array.isArray(profile.affixes) ? [...profile.affixes] : [...(cfg.devourerFeedAffixes || ['devour', 'shield'])];
            const feeder = new Enemy(pos.x, pos.y, w, h, hp, hp, 'elite', affixes);
            feeder.dropTargetY = pos.y;
            feeder.hasActedThisTurn = true;
            if (typeof game.spawn_applyBossMinionMetadata === 'function') {
                game.spawn_applyBossMinionMetadata(feeder, 'devourer', profile);
            } else {
                feeder.bossOwnerId = 'devourer';
                feeder.bossMinionRole = profile.role || 'maw_thrall';
                feeder.bossMechanicTags = Array.isArray(profile.tags) ? [...profile.tags] : ['mawFeed'];
            }
            if (typeof feeder.initSprite === 'function') feeder.initSprite();
            if (typeof game.sys_determineEnemyReward === 'function') game.sys_determineEnemyReward(feeder);
            game.enemies.push(feeder);
            spawned++;

            if (typeof game.spawn_createShockwave === 'function') game.spawn_createShockwave(pos.x, pos.y, '#ef4444');
            if (typeof game.spawn_createFloatingText === 'function') game.spawn_createFloatingText(pos.x, pos.y - h / 2 - 14, '吞食', '#fca5a5', 12);
            if (typeof game.spawn_createParticle === 'function') {
                game.spawn_createParticle(pos.x, pos.y, '#ef4444', 'mist');
                game.spawn_createParticle(pos.x, pos.y, '#f87171', 'spark');
            }
        }

        return spawned;
    }

    _tickDevourerMawField(game) {
        if (!this._isDevourerBoss()) return { pulled: 0, spawned: 0 };
        const cfg = this._getDevourerConfig();
        this._devourerMawPulseTimer = Math.max(this._devourerMawPulseTimer || 0, 12);
        if ((this._devourerDigestCooldown || 0) > 0) {
            this._devourerDigestCooldown = Math.max(0, (this._devourerDigestCooldown || 0) - 1);
        }
        if ((this._devourerSummonCooldown || 0) > 0) {
            this._devourerSummonCooldown = Math.max(0, (this._devourerSummonCooldown || 0) - 1);
        }

        const pulled = this._devourerAttractPrey(game);
        let spawned = 0;
        if ((this._devourerSummonCooldown || 0) <= 0) {
            const maxPerTurn = Math.max(1, Math.floor(cfg.devourerSummonMaxPerTurn || 1));
            spawned = this._devourerSpawnThralls(game, maxPerTurn);
            if (spawned > 0) {
                this._devourerSummonCooldown = Math.max(1, Math.floor(cfg.devourerSummonInterval || 2));
            }
        }

        if ((pulled > 0 || spawned > 0) && typeof game?.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 24, `深渊 ${pulled}/${spawned}`, '#fca5a5', 12);
        }
        return { pulled, spawned };
    }

    _getChimeraConfig() {
        return (CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.chimera) || {};
    }

    _isChimeraBoss() {
        return this.type === 'boss' && this.bossType === 'chimera';
    }

    _isChimeraFeed() {
        return this.bossOwnerId === 'chimera'
            || (Array.isArray(this.bossMechanicTags) && this.bossMechanicTags.includes('chaosFeed'));
    }

    _getChimeraGridMetrics(game) {
        const w = game?.enemyWidth || this.width || 60;
        const h = game?.enemyHeight || Math.max(40, this.height * 0.5);
        const cols = CONFIG.gameplay.enemyCols || 6;
        const topY = game?.combatGridTopY || 100;
        const defeatLineY = game?.defeatLineY || (topY + h * 6);
        const maxRows = Math.max(1, Math.floor((defeatLineY - topY) / h));
        return { w, h, cols, topY, maxRows };
    }

    _getChimeraGridCol(game, x, metrics = null) {
        const m = metrics || this._getChimeraGridMetrics(game);
        let bestCol = 0;
        let bestDist = Infinity;
        for (let col = 0; col < m.cols; col++) {
            const cx = typeof game?.sys_getCombatColumnCenterX === 'function'
                ? game.sys_getCombatColumnCenterX(col)
                : col * m.w + m.w / 2;
            const dist = Math.abs(cx - x);
            if (dist < bestDist) {
                bestDist = dist;
                bestCol = col;
            }
        }
        return bestCol;
    }

    _getChimeraGridRow(y, metrics) {
        const row = Math.round(((y || metrics.topY) - metrics.topY) / metrics.h);
        return Math.max(0, Math.min(metrics.maxRows - 1, row));
    }

    _getChimeraPrey(game) {
        if (!this._isChimeraBoss() || !game || !Array.isArray(game.enemies)) return [];
        return game.enemies.filter(enemy =>
            enemy && enemy.active && enemy !== this && enemy.type !== 'boss'
        );
    }

    _isChimeraThermalPrey(enemy) {
        if (!enemy || !enemy.active || enemy.type === 'boss') return false;
        const tags = Array.isArray(enemy.bossMechanicTags) ? enemy.bossMechanicTags : [];
        if (enemy.bossOwnerId === 'chimera' || tags.includes('thermalFeed') || tags.includes('chaosFeed')) return true;
        const cfg = this._getChimeraConfig();
        const minTemp = Math.max(1, Math.floor(cfg.chimeraThermalAbsorbMinTemp || 24));
        return Number.isFinite(enemy.temp) && Math.abs(enemy.temp) >= minTemp;
    }

    _getChimeraPreySide(enemy) {
        if (!enemy || !enemy.pos) return 'center';
        const dx = enemy.pos.x - this.pos.x;
        if (dx < -1) return 'left';
        if (dx > 1) return 'right';
        return 'center';
    }

    _scoreChimeraSidePrey(enemy, side) {
        const temp = Number.isFinite(enemy?.temp) ? enemy.temp : 0;
        const tags = Array.isArray(enemy?.bossMechanicTags) ? enemy.bossMechanicTags : [];
        let score = 0;
        if (this._isChimeraThermalPrey(enemy)) score += 10;
        if (enemy?.bossOwnerId === 'chimera' || tags.includes('thermalFeed') || tags.includes('chaosFeed')) score += 6;
        if (side === 'left') {
            if (temp < 0) score += 20 + Math.min(10, Math.abs(temp) / 20);
            if (temp > 0) score -= 6;
        } else if (side === 'right') {
            if (temp > 0) score += 20 + Math.min(10, Math.abs(temp) / 20);
            if (temp < 0) score -= 6;
        }
        score -= Math.abs((enemy?.pos?.x || this.pos.x) - this.pos.x) / 1000;
        return score;
    }

    _chimeraPickSidePrey(game, side, excluded = []) {
        const excludedSet = new Set(excluded);
        const sideTargets = this._getChimeraPrey(game).filter(target =>
            target && !excludedSet.has(target) && this._getChimeraPreySide(target) === side
        );
        if (sideTargets.length === 0) return null;
        sideTargets.sort((a, b) => this._scoreChimeraSidePrey(b, side) - this._scoreChimeraSidePrey(a, side));
        return sideTargets[0] || null;
    }

    _findChimeraPullCell(game, target) {
        if (!game || !target) return null;
        const m = this._getChimeraGridMetrics(game);
        const clampCol = (col) => Math.max(0, Math.min(m.cols - 1, col));
        const clampRow = (row) => Math.max(0, Math.min(m.maxRows - 1, row));
        const targetCol = this._getChimeraGridCol(game, target.pos.x, m);
        const targetRow = this._getChimeraGridRow(target.dropTargetY ?? target.pos.y, m);
        const bossCol = this._getChimeraGridCol(game, this.pos.x, m);
        const bossRow = this._getChimeraGridRow(this.dropTargetY ?? this.pos.y, m);
        const dx = bossCol - targetCol;
        const dy = bossRow - targetRow;
        if (dx === 0 && dy === 0) return null;

        const axes = Math.abs(dx) >= Math.abs(dy) ? ['x', 'y'] : ['y', 'x'];
        const candidates = [];
        for (const axis of axes) {
            if (axis === 'x' && dx !== 0) {
                candidates.push({ col: clampCol(targetCol + Math.sign(dx)), row: targetRow });
            } else if (axis === 'y' && dy !== 0) {
                candidates.push({ col: targetCol, row: clampRow(targetRow + Math.sign(dy)) });
            }
        }

        for (const cell of candidates) {
            const x = typeof game.sys_getCombatColumnCenterX === 'function'
                ? game.sys_getCombatColumnCenterX(cell.col)
                : cell.col * m.w + m.w / 2;
            const y = m.topY + cell.row * m.h;
            if (Math.abs(x - target.pos.x) < 0.5 && Math.abs(y - (target.dropTargetY ?? target.pos.y)) < 0.5) {
                continue;
            }
            if (typeof game.calc_isAreaOccupied === 'function'
                && game.calc_isAreaOccupied(x, y, target.width * 0.86, target.height * 0.86, target)) {
                continue;
            }
            return { x, y };
        }
        return null;
    }

    _chimeraAttractPrey(game) {
        return 0;
    }

    _chimeraPickRandomPrey(game, excluded = []) {
        const excludedSet = new Set(excluded);
        const targets = this._getChimeraPrey(game).filter(target => !excludedSet.has(target));
        if (targets.length === 0) return null;
        const priorityTargets = targets.filter(target => this._isChimeraThermalPrey(target));
        const pool = priorityTargets.length > 0 ? priorityTargets : targets;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    _grantChimeraRadiantShield(game, amount = 0) {
        const gain = Math.max(0, Math.ceil(amount || 0));
        if (gain <= 0) return 0;
        if (!this.affixes.includes('radiantAegis')) this.affixes.push('radiantAegis');
        const cfg = typeof this._getRadiantAegisConfig === 'function'
            ? this._getRadiantAegisConfig()
            : { capPct: 0.10 };
        const baseMax = Math.max(1, Math.ceil((this.maxHp || 1) * (cfg.capPct || 0.10)));
        if (this.radiantAegisBroken) {
            this.radiantAegisBroken = false;
            this._radiantAegisBreakTimer = 0;
            this.radiantAegis = 0;
        }
        const before = Math.max(0, this.radiantAegis || 0);
        this.radiantAegisMax = Math.max(this.radiantAegisMax || 0, baseMax, before + gain);
        this.radiantAegis = before + gain;
        this._radiantAegisPulseTimer = Math.max(this._radiantAegisPulseTimer || 0, 22);
        this._triggerDefenseImpactFx('radiantAegis', null, 22);
        if (game && typeof game.spawn_createShockwave === 'function') {
            game.spawn_createShockwave(this.pos.x, this.pos.y, '#f0abfc');
        }
        if (typeof this._syncAffixOverlayImages === 'function') this._syncAffixOverlayImages();
        return gain;
    }

    _chimeraNormalizeThermalStacks(game) {
        const paired = Math.min(this.chimeraHeatStacks || 0, this.chimeraFrostStacks || 0);
        if (paired <= 0) return { paired: 0, shieldAmount: 0 };
        this.chimeraHeatStacks = Math.max(0, (this.chimeraHeatStacks || 0) - paired);
        this.chimeraFrostStacks = Math.max(0, (this.chimeraFrostStacks || 0) - paired);
        const cfg = this._getChimeraConfig();
        const shieldMult = this.berserked ? Math.max(1, cfg.chimeraBerserkShieldMult || 2) : 1;
        const shieldAmount = paired * shieldMult;
        this.chimeraRadiantConversions = Math.min(999999, (this.chimeraRadiantConversions || 0) + shieldAmount);
        this._grantChimeraRadiantShield(game, shieldAmount);
        return { paired, shieldAmount };
    }

    _chimeraAbsorbThermalStacks(victim, game = null) {
        const cfg = this._getChimeraConfig();
        const temp = Number.isFinite(victim?.temp) ? victim.temp : 0;
        const minTemp = Math.max(1, Math.floor(cfg.chimeraThermalAbsorbMinTemp || 24));
        if (Math.abs(temp) < minTemp) return { statusCount: 0, tempGain: 0, heatGain: 0, frostGain: 0, paired: 0 };

        const unit = Math.max(1, Math.floor(cfg.chimeraThermalStackUnit || 1));
        const rawStacks = Math.max(1, Math.floor(Math.abs(temp) / unit));
        const cap = Math.max(1, Math.floor(cfg.chimeraThermalStackCap || 9999));
        const stacks = rawStacks;
        let heatGain = 0;
        let frostGain = 0;
        if (temp > 0) {
            this.chimeraHeatStacks = Math.min(cap, (this.chimeraHeatStacks || 0) + stacks);
            heatGain = stacks;
        } else {
            this.chimeraFrostStacks = Math.min(cap, (this.chimeraFrostStacks || 0) + stacks);
            frostGain = stacks;
        }

        const normalized = this._chimeraNormalizeThermalStacks(game);
        this.chimeraInheritedStatusCount = Math.min(cap, (this.chimeraInheritedStatusCount || 0) + stacks);
        if (game && typeof game.spawn_createFloatingText === 'function') {
            const label = temp > 0 ? `HEAT+${stacks}` : `FROST+${stacks}`;
            const color = temp > 0 ? '#fdba74' : '#67e8f9';
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 54, label, color, 12);
            if (normalized.paired > 0) {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 70, `流彩+${normalized.shieldAmount}`, '#f0abfc', 12);
            }
        }
        return { statusCount: stacks, tempGain: temp, heatGain, frostGain, paired: normalized.paired, shieldAmount: normalized.shieldAmount };
    }

    _chimeraAbsorbNegativeStates(victim, game = null) {
        return this._chimeraAbsorbThermalStacks(victim, game);
    }

    _chimeraDevourTargets(game, options = {}) {
        if (!this._isChimeraBoss()) return 0;
        if (!options.force && (this._chimeraDigestCooldown || 0) > 0) return 0;
        const cfg = this._getChimeraConfig();
        const maxCount = Math.max(1, Math.floor(options.count || cfg.chimeraDevourTargetsPerTurn || 2));
        const targets = [];
        if (maxCount >= 2) {
            for (const side of ['left', 'right']) {
                const sideTarget = this._chimeraPickSidePrey(game, side, targets);
                if (sideTarget && !targets.includes(sideTarget)) targets.push(sideTarget);
            }
        }
        for (let i = targets.length; i < maxCount; i++) {
            const target = this._chimeraPickRandomPrey(game, targets);
            if (!target || targets.includes(target)) break;
            targets.push(target);
        }
        if (targets.length === 0) return 0;

        const healPct = Math.max(0, cfg.chimeraDigestHealPct ?? 0.06);
        const shieldGain = Math.max(0, Math.floor(cfg.chimeraDigestShieldPerFeed ?? 0));
        let devoured = 0;
        let heatGain = 0;
        let frostGain = 0;
        let pairedGain = 0;
        for (const victim of targets) {
            if (!victim || !victim.active || victim.type === 'boss') continue;
            const absorbed = this._chimeraAbsorbThermalStacks(victim, game);
            heatGain += absorbed.heatGain || 0;
            frostGain += absorbed.frostGain || 0;
            pairedGain += absorbed.shieldAmount || 0;
            const heal = Math.max(1, Math.ceil((victim.maxHp || victim.hp || 1) * healPct));
            const hpBefore = this.hp;
            this.hp = Math.min(this.maxHp, (this.hp || 0) + heal);
            recordEnemyHealing(game, this, this, hpBefore, heal, 'digest');
            if (shieldGain > 0 && typeof this._grantShieldLayer === 'function') {
                this._grantShieldLayer(shieldGain);
            }
            victim.active = false;
            victim.hp = 0;
            devoured++;
            showEnemyTransfer(game, victim, this, (victim.temp || 0) < 0 ? 'coldFeed' : 'hotFeed');
            this.chimeraFeedStacks = Math.min(99, (this.chimeraFeedStacks || 0) + 1);
            if (typeof game?.spawn_addScore === 'function') game.spawn_addScore(victim.maxHp || 0);
            if (typeof game?.spawn_createParticle === 'function') {
                const color = (victim.temp || 0) >= 0 ? '#fdba74' : '#67e8f9';
                game.spawn_createParticle(victim.pos.x, victim.pos.y, color, 'mist');
            }
        }

        if (devoured > 0) {
            const interval = cfg.chimeraDigestInterval || 1;
            this._chimeraDigestCooldown = Math.max(1, Math.floor(interval));
            this._chimeraMawPulseTimer = Math.max(this._chimeraMawPulseTimer || 0, 32);
            if (typeof game?.spawn_createFloatingText === 'function') {
                const stackText = `HEAT ${heatGain}/FROST ${frostGain}`;
                const shieldText = pairedGain > 0 ? ` RADIANT +${pairedGain}` : '';
                game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 38, `THERMAL x${devoured} ${stackText}${shieldText}`, '#f0abfc', 13);
            }
            if (typeof game?.spawn_createShockwave === 'function') {
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#f0abfc');
            }
            audio.playEffect('split');
        }
        return devoured;
    }

    _getChimeraFeeders(game) {
        if (!game || !Array.isArray(game.enemies)) return [];
        return game.enemies.filter(enemy =>
            enemy && enemy.active && enemy !== this && enemy.type !== 'boss'
            && (enemy.bossOwnerId === 'chimera'
                || (Array.isArray(enemy.bossMechanicTags) && enemy.bossMechanicTags.includes('chaosFeed')))
        );
    }

    _findChimeraFeederSpawnPositions(game, count) {
        if (!game) return [];
        const cfg = this._getChimeraConfig();
        const m = this._getChimeraGridMetrics(game);
        const rangeCells = Math.max(1, Math.floor(cfg.chimeraThermalSpawnRangeCells || 2));
        const bossCol = this._getChimeraGridCol(game, this.pos.x, m);
        const bossRow = this._getChimeraGridRow(this.dropTargetY ?? this.pos.y, m);
        const candidates = [];

        for (let row = Math.max(0, bossRow - rangeCells); row <= Math.min(m.maxRows - 1, bossRow + rangeCells); row++) {
            for (let col = Math.max(0, bossCol - rangeCells); col <= Math.min(m.cols - 1, bossCol + rangeCells); col++) {
                if (row === bossRow && col === bossCol) continue;
                const x = typeof game.sys_getCombatColumnCenterX === 'function'
                    ? game.sys_getCombatColumnCenterX(col)
                    : col * m.w + m.w / 2;
                const y = m.topY + row * m.h;
                if (typeof game.calc_isAreaOccupied === 'function' && game.calc_isAreaOccupied(x, y, m.w * 0.86, m.h * 0.86)) {
                    continue;
                }
                const dx = col - bossCol;
                const dy = row - bossRow;
                const side = col < bossCol ? 'left' : col > bossCol ? 'right' : (x < this.pos.x ? 'left' : 'right');
                candidates.push({ x, y, dist: dx * dx + dy * dy, side });
            }
        }

        candidates.sort((a, b) => b.dist - a.dist);
        const left = candidates.filter(candidate => candidate.side === 'left');
        const right = candidates.filter(candidate => candidate.side === 'right');
        const selected = [];
        while (selected.length < count && (left.length > 0 || right.length > 0)) {
            if (left.length > 0 && selected.length < count) selected.push(left.shift());
            if (right.length > 0 && selected.length < count) selected.push(right.shift());
        }
        for (const candidate of candidates) {
            if (selected.length >= count) break;
            if (!selected.includes(candidate)) selected.push(candidate);
        }
        return selected.slice(0, count);
    }

    // @perf-impact: Chimera feeder summon can create up to 3 thermal feeds per Chimera turn, reusing existing enemy, shockwave and particle budget paths.
    _chimeraSpawnFeeders(game, count = 1) {
        if (!this._isChimeraBoss() || !game || !Array.isArray(game.enemies)) return 0;
        const cfg = this._getChimeraConfig();
        const existing = this._getChimeraFeeders(game).length;
        const cap = Math.max(1, Math.floor(cfg.chimeraMaxFeeders || 5));
        const spawnCount = Math.min(Math.max(0, Math.floor(count)), Math.max(0, cap - existing));
        if (spawnCount <= 0) return 0;

        const positions = this._findChimeraFeederSpawnPositions(game, spawnCount);
        const profile = (typeof game.spawn_getBossMinionProfile === 'function' && game.spawn_getBossMinionProfile('chimera'))
            || (CONFIG.balance.bossEntranceShockwave?.bossMinionProfiles?.chimera)
            || { role: 'chaos_feed', affixes: cfg.chimeraFeedAffixes || [], tags: ['chaosFeed'] };
        const w = game.enemyWidth || 60;
        const h = game.enemyHeight || 50;
        const hp = Math.max(1, Math.ceil(this.maxHp * (cfg.chimeraSummonHpPct || 0.12)));
        let spawned = 0;

        for (const pos of positions) {
            const affixes = Array.isArray(profile.affixes) ? [...profile.affixes] : [...(cfg.chimeraFeedAffixes || [])];
            const feeder = new Enemy(pos.x, pos.y, w, h, hp, hp, 'elite', affixes);
            const tempChoices = Array.isArray(cfg.chimeraThermalFeedTemps) && cfg.chimeraThermalFeedTemps.length > 0
                ? cfg.chimeraThermalFeedTemps
                : [100, -100];
            const sideTemp = pos.side === 'left'
                ? (Number.isFinite(cfg.chimeraLeftFeedTemp) ? cfg.chimeraLeftFeedTemp : -100)
                : pos.side === 'right'
                    ? (Number.isFinite(cfg.chimeraRightFeedTemp) ? cfg.chimeraRightFeedTemp : 100)
                    : null;
            const feedTemp = Number.isFinite(sideTemp)
                ? sideTemp
                : (tempChoices[Math.floor(Math.random() * tempChoices.length)] || 100);
            feeder.temp = feedTemp;
            feeder.dropTargetY = pos.y;
            feeder.hasActedThisTurn = true;
            if (typeof game.spawn_applyBossMinionMetadata === 'function') {
                game.spawn_applyBossMinionMetadata(feeder, 'chimera', profile);
            } else {
                feeder.bossOwnerId = 'chimera';
                feeder.bossMinionRole = profile.role || 'chaos_feed';
                feeder.bossMechanicTags = Array.isArray(profile.tags) ? [...profile.tags] : ['chaosFeed'];
            }
            if (!Array.isArray(feeder.bossMechanicTags)) feeder.bossMechanicTags = [];
            if (!feeder.bossMechanicTags.includes('thermalFeed')) feeder.bossMechanicTags.push('thermalFeed');
            if (typeof feeder.initSprite === 'function') feeder.initSprite();
            if (typeof game.sys_determineEnemyReward === 'function') game.sys_determineEnemyReward(feeder);
            game.enemies.push(feeder);
            spawned++;

            const feedColor = feedTemp > 0 ? '#fdba74' : '#67e8f9';
            if (typeof game.spawn_createShockwave === 'function') game.spawn_createShockwave(pos.x, pos.y, feedColor);
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(pos.x, pos.y - h / 2 - 14, `${feedTemp > 0 ? '+' : ''}${feedTemp}C`, feedColor, 12);
            }
            if (typeof game.spawn_createParticle === 'function') {
                game.spawn_createParticle(pos.x, pos.y, feedColor, 'mist');
                game.spawn_createParticle(pos.x, pos.y, '#f0abfc', 'spark');
            }
        }

        return spawned;
    }

    _chimeraSummonFeedersForTurn(game) {
        if (!this._isChimeraBoss()) return { pulled: 0, spawned: 0 };
        const cfg = this._getChimeraConfig();
        const minSummons = Math.max(0, Math.floor(cfg.chimeraSummonMinPerTurn ?? 2));
        const maxSummons = Math.max(minSummons, Math.floor(cfg.chimeraSummonMaxPerTurn ?? 3));
        const summonRolls = maxSummons - minSummons + 1;
        const targetSummons = summonRolls > 1
            ? minSummons + Math.floor(Math.random() * summonRolls)
            : minSummons;
        const spawned = targetSummons > 0 ? this._chimeraSpawnFeeders(game, targetSummons) : 0;
        if (spawned > 0 && typeof game?.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - this.height / 2 - 22, `热核养料x${spawned}`, '#f0abfc', 12);
        }
        return { pulled: 0, spawned };
    }

    _tickChimeraMawField(game, options = {}) {
        if (!this._isChimeraBoss()) return { pulled: 0, spawned: 0 };
        this._chimeraMawPulseTimer = Math.max(this._chimeraMawPulseTimer || 0, 12);
        const cfg = this._getChimeraConfig();
        if ((this._chimeraDigestCooldown || 0) > 0) {
            this._chimeraDigestCooldown = Math.max(0, (this._chimeraDigestCooldown || 0) - 1);
            if (Math.max(1, Math.floor(cfg.chimeraDigestInterval || 1)) <= 1) {
                this._chimeraDigestCooldown = 0;
            }
        }
        if ((this._chimeraSummonCooldown || 0) > 0) {
            this._chimeraSummonCooldown = Math.max(0, (this._chimeraSummonCooldown || 0) - 1);
        }
        if (options.summon === false) return { pulled: 0, spawned: 0 };
        return this._chimeraSummonFeedersForTurn(game);
    }

    _ensureDevourerBodyCollisionShape() {
        if (this.bossType !== 'devourer') return;
        const verts = this.collisionData && this.collisionData.vertices;
        if (this.collisionShape === 'polygon' && Array.isArray(verts) && verts.length >= 6) return;

        const w = this.width || 120;
        const h = this.height || 80;
        this.collisionShape = 'polygon';
        this.collisionData = {
            vertices: [
                new Vec2(-w * 0.42, -h * 0.34),
                new Vec2(-w * 0.10, -h * 0.46),
                new Vec2( w * 0.34, -h * 0.38),
                new Vec2( w * 0.46, -h * 0.02),
                new Vec2( w * 0.32,  h * 0.40),
                new Vec2( 0,         h * 0.50),
                new Vec2(-w * 0.38,  h * 0.34),
                new Vec2(-w * 0.48, -h * 0.02)
            ]
        };
    }

    _tickBossPhysicsForTurn() {
        if (this.type === 'boss') {
            if (this.bossType === 'devourer') {
                this._ensureDevourerBodyCollisionShape();
                const isBerserk = (this.hp / this.maxHp) < (CONFIG.balance.bossEnrageHpRatio ?? 0.2);
                const cooldownTime = isBerserk ? 2 : 4;

                if (this.devourState === 'IDLE') {
                    this.devourTimer++;
                    if (this.devourTimer > 3) {
                        this.devourState = 'OPENING';
                        this.devourTimer = 0;
                    }
                } else if (this.devourState === 'OPENING') {
                    this.devourState = 'DEVOURING';
                } else if (this.devourState === 'DEVOURING') {
                    this.devourState = 'COOLDOWN';
                    this.devourTimer = 0;
                } else if (this.devourState === 'COOLDOWN') {
                    this.devourTimer++;
                    if (this.devourTimer >= cooldownTime) {
                        this.devourState = 'IDLE';
                        this.devourTimer = 0;
                    }
                }
            } else if (this.bossType === 'ouroboros' && this.collisionShape === 'arc') {
                const isBerserk = (this.hp / this.maxHp) < (CONFIG.balance.bossEnrageHpRatio ?? 0.2);
                const rotationSpeed = isBerserk ? Math.PI * 0.5 : Math.PI * 0.25;

                this.gapAngle += rotationSpeed;
                if (this.gapAngle > Math.PI * 2) this.gapAngle -= Math.PI * 2;

                this.collisionData.startAngle = 0;
                this.collisionData.endAngle = Math.PI * 2;
            }
        }
    }

    _tickBossMechanicsForTurn(game) {
        if (this._isTeslaBoss()) {
            this._tickTeslaNetwork(game);
        }
        if (this._isGlaciesBoss()) {
            this._tickGlaciesFrostSeams(game);
        }
        if (this._isViridisBoss()) {
            this._tickViridisSporeArmor(game);
        }
        if (this._isDevourerBoss?.()) {
            this._tickDevourerMawField(game);
        }
        if (this._isChimeraBoss()) {
            this._tickChimeraMawField(game, { summon: false });
        }
        if (this._isOuroborosBoss()) {
            this._tickOuroborosOrbit(game);
        }
        this._tickCampaignTurnEffects(game);
    }

    _tickCampaignTurnEffects(game) {
        if (!this.active || this.hp <= 0) return;
        if (this.affixes && this.affixes.includes('crystalSiphon')) {
            if (isEnemyLinkedToAlphaNet(game, this)) {
                this.shieldCharges = (this.shieldCharges || 0) + 1;
                this._wasLinkedToAlphaNet = true;
            } else if (this._wasLinkedToAlphaNet) {
                this._wasLinkedToAlphaNet = false;
                this._siphonExposedTurns = 1;
            }
        }
        if (this.type === 'boss' && this.bossType === 'custos') {
            const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
            const lockedPylons = terrains.filter(t => t && t.active && t.typeId === 'eternity_auth_pylon' && (t.allyTurnsLeft || 0) <= 0);
            if (lockedPylons.length > 0) {
                const gain = lockedPylons.length * (this.bossConfig?.repairIntegrityPerPylon || 15);
                this.repairIntegrity = Math.min(this.repairIntegrityMax || 100, (this.repairIntegrity || 0) + gain);
                this.shieldCharges = (this.shieldCharges || 0) + lockedPylons.length * 2;
                if (this.repairIntegrity >= (this.repairIntegrityMax || 100)) {
                    this.repairIntegrity = 0;
                    const metrics = getTerrainGridMetrics(game);
                    for (const enemy of (game?.enemies || [])) {
                        if (enemy && enemy.active && !enemy.isBoss && enemy.type !== 'boss' && enemy.pos) {
                            enemy.pos.y += metrics.cellH;
                        }
                    }
                    this.shieldCharges = (this.shieldCharges || 0) + 3;
                }
            }
            if (this.hp <= this.maxHp * 0.5) {
                this._custosSealTimer = (this._custosSealTimer || 0) + 1;
                if (this._custosSealTimer >= (this.bossConfig?.pylonSealRotateIntervalP2 || 2)) {
                    this._custosSealTimer = 0;
                    const pool = ['bounce', 'pierce', 'pyro', 'cryo', 'lightning', 'venom'];
                    lockedPylons.forEach((p, idx) => {
                        p.authSeal = pool[(pool.indexOf(p.authSeal) + 1 + idx) % pool.length];
                    });
                }
            }
        }
        if (this.type === 'boss' && this.bossType === 'arche' && (this.archePhase || 1) === 2) {
            const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
            const activeLinks = terrains.filter(t =>
                t && t.active && t.typeId === 'alpha_collector_conduit_net' && !t.mineralized && (t.severedTurnsLeft || 0) <= 0
            );
            if (activeLinks.length > 0) {
                this.echoSync = Math.min(100, (this.echoSync || 0) + 25);
                this.shieldCharges = (this.shieldCharges || 0) + 2;
            } else if (!this._archeP2LinksBrokenOnce) {
                this._archeP2LinksBrokenOnce = true;
                this._bossVulnerabilityExposedTurns = Math.max(this._bossVulnerabilityExposedTurns || 0, 1);
                this._archeExposedMult = 1.45;
            }
        }
    }

    // --- [核心修改] 第一步：启动预警 (Trigger Telegraph) ---
    startTurnAction(game) {
        this._cblResetForTurnStart();
        if (game && typeof game.combat_refine_onEnemyTurnAction === 'function') {
            game.combat_refine_onEnemyTurnAction(this);
            if (!this.active) { this.hasActedThisTurn = true; return; }
        }
        if (this._consumeBossVulnerabilityExposedTurn(game)) return;

        this._tickBossPhysicsForTurn();

        // 如果被冻结，直接跳过
        if (this.isFrozenCurrentTurn) {
            this.playFreezeBlockEffect(game);

            // ============================================================
            // [新增] 冰属性脆化机制 (Cryo Brittleness)
            // 机制：被冰冻时，根据温度强度永久削减血量上限
            // 公式：削减百分比 = 温度绝对值 / 10 (例如 -100度 -> 削减 10%)
            // ============================================================
            const freezePercent = Math.abs(this.temp) / 10;

            // 设置一个最小触发阈值 (例如 1% 即 -10度) 避免无意义的浮点数计算
            if (freezePercent >= 1.0) {
                const ratio = 1 - (freezePercent / 100);

                // 1. 削减最大血量 (Max HP Wither)
                const oldMax = this.maxHp;
                this.maxHp = Math.max(1, Math.floor(this.maxHp * ratio));

                // 2. 当前血量按同比例削减 (Proportional Reduction)
                // 这保证了敌人不会因为上限降低而导致当前血量看起来"变多"了
                this.hp = Math.max(1, Math.floor(this.hp * ratio));

                // 3. 同步缩放视觉血条 (Visual Bars Sync)
                // 确保动画平滑，不会出现血条突然跳满的情况
                this.displayHp *= ratio;
                this.delayedHp *= ratio; // 白条也同步
                this.greenHp *= ratio;   // 绿条也同步

                // 4. 视觉反馈 (Floating Text)
                const loss = oldMax - this.maxHp;
                if (loss > 0) {
                    // 显示 "脆弱 -10%" 这种提示
                    game.spawn_createFloatingText(
                        this.pos.x,
                        this.pos.y - 50,
                        `❄️脆弱 -${freezePercent.toFixed(1)}% HP`,
                        "#a5f3fc" // 亮青色
                    );

                    // 额外生成一点冰渣特效
                    for(let i=0; i<3; i++) {
                        const p = new Particle(this.pos.x, this.pos.y, '#a5f3fc', 'shard');
                        p.vel.y = -2; // 向上崩裂
                        // [限制] 冰渣受风属性压制
                        if (typeof game.particles !== 'undefined') game.spawn_pushParticleWithLimit(p);
                    }
                }
            }
            // ============================================================

            this.hasActedThisTurn = true;
            return;
        }

        this._tickBossMechanicsForTurn(game);

        // 确定本回合要触发的主要动作 (用于显示图标)
        // 优先级：狂暴 > 治疗 > 吞噬 > 跳跃 > 增殖 > 再生 > 疾行
        this.actionIcon = '';
        this.actionName = '';
        this.telegraphIntent = null;
        const afx = CONFIG.balance.affixes;
        const intent = this._selectTurnIntent(game, afx);
        if (intent) {
            this.telegraphIntent = intent;
            this.actionIcon = intent.icon;
            this.actionName = intent.name;
        }

        // 如果没有任何特殊动作，就是普通移动，不需要强调预警，或者给一个箭头
        if (!this.actionIcon) {
            // 普通移动不需要太长的延迟，直接行动
            this.executeTurnAction(game);
        } else {
            // 特殊动作：进入预警状态
            this.actionPhase = 'telegraphing';
            this.telegraphTimer = CONFIG.enemyRender.telegraphDuration || 48;
            // 播放音效
            // @section:enemy_telegraph_audio - Boss 专属暗黑钟鸣 vs 普通敌人 200Hz 警示
            if (this.type === 'boss' && typeof audio.playBossTelegraphCue === 'function') {
                audio.playBossTelegraphCue(this.bossType, intent?.key || '', { x: this.pos?.x, width: game?.width });
            } else {
                audio.playTone(intent.tone || 200, 'sine', 0.1, 0.1);
            }
        }
    }

    // --- [核心修改] 第二步：执行动作 (Execute Action) ---
    // options.skipMove=true 时只结算词条行动，不进行移动/跳跃（用于狂暴即时反击等场景）
    executeTurnAction(game, options = {}) {
        const skipMove = !!options.skipMove;
        if (this._consumeBossVulnerabilityExposedTurn(game)) return;

        // @section:enemy_action_audio - 敌人行动音效分发：regen/split/freeze 按词缀类型路由
        const afx = CONFIG.balance.affixes;
        let actionCount = 1;

        // [改动] 狂暴词条：触发时行动两次（仅非移动行动）；haste 不再影响行动次数
        if (this.actionName === '狂暴') {
            actionCount = 2;
            game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'berserk', {
                intensity: Math.min(1, (this.temp || 0) / 100),
                isBoss: this.type === 'boss', isElite: this.isElite
            });
        }

        // Boss 行为差异化：根据 bossType 修改行动次数
        if (this.type === 'boss' && this.bossType) {
            actionCount = this._getBossActionCount(actionCount);
        }
        const overloadBonus = this.affixes.includes('overloadReactor')
            ? Math.max(0, Math.floor(this._overloadBonusThisTurn || 0))
            : 0;
        if (overloadBonus > 0) {
            actionCount += overloadBonus;
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 58, `过量行动 x${actionCount}`, '#fb923c', 12);
            }
        }

        const antiHealActive = (this._bossAntiHealTurns || 0) > 0;
        let antiHealNotified = false;
        if (antiHealActive) {
            this._bossAntiHealTurns = Math.max(0, this._bossAntiHealTurns - 1);
        }

        for (let i = 0; i < actionCount; i++) {
            const isSecondAction = (i === 1);

            // --- 0. [v15.4 · 03 §A.3] 活体晶石敌人：晶弹齐射 ---
            if (this._livingArchetype && this.telegraphIntent?.key === 'crystal_volley') {
                this._v154FireCrystalVolley(game);
                continue;
            }

            // --- 1. 再生 ---
            if (this.affixes.includes('regen') && antiHealActive) {
                if (!antiHealNotified && typeof game.spawn_createFloatingText === 'function') {
                    antiHealNotified = true;
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 44, '禁疗', '#f87171', 12);
                }
            } else if(this.affixes.includes('regen')) {
                // Boss 维里迪斯狂暴后自身回血速度加速（_berserkedSelfRegenMult 倍率）
                const selfRegenMult = (this.type === 'boss' && this.bossType === 'viridis' && this.berserked && this._berserkedSelfRegenMult)
                    ? this._berserkedSelfRegenMult
                    : 1;
                const bossRegenCfg = this.type === 'boss' && this.bossType && CONFIG.balance.bossConfigs
                    ? CONFIG.balance.bossConfigs[this.bossType]
                    : null;
                const regenPercent = Number.isFinite(bossRegenCfg?.regenPercentOverride)
                    ? Math.min(bossRegenCfg.regenPercentOverride, 0.04)
                    : (afx.regenPercent ?? 0.03);
                let heal = Math.floor(this.maxHp * regenPercent * selfRegenMult) || 1;
                if (this.type === 'boss') {
                    // [v9] 首领单回合回血硬上限：不超过玩家近期回合输出的 20%（最低保底 4 点），防止越打越满血
                    const recentDps = typeof game?.calc_getRecentAverageDamage === 'function'
                        ? (game.calc_getRecentAverageDamage(3) || 0) : 0;
                    const expectedSingle = typeof game?.combat_calculatePlayerExpectedDamage === 'function'
                        ? (game.combat_calculatePlayerExpectedDamage() || 0) * (CONFIG.gameplay?.selectionReq || 3) : 0;
                    const playerRoundEst = Math.max(recentDps, expectedSingle);
                    if (playerRoundEst > 0) {
                        heal = Math.min(heal, Math.max(4, Math.floor(playerRoundEst * 0.20)));
                    }
                }
                if(this.hp < this.maxHp) {
                    const hpBefore = this.hp;
                    this.hp = Math.min(this.maxHp, this.hp + heal);
                    recordEnemyHealing(game, this, this, hpBefore, heal, 'regen');

                    game.spawn_createParticle(this.pos.x, this.pos.y, '#4ade80', 'spark');
                    game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'regen', {
                        isBoss: this.type === 'boss', isElite: this.isElite
                    });
                    if (typeof this._viridisRecordHeal === 'function') this._viridisRecordHeal(game, 1);
                    audio.playEffect('regen');
                }
            }

            // --- 2. 治疗 ---
            if (this.affixes.includes('healer') && antiHealActive) {
                if (!antiHealNotified && typeof game.spawn_createFloatingText === 'function') {
                    antiHealNotified = true;
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 44, '禁疗', '#f87171', 12);
                }
            } else if (this.affixes.includes('healer')) {
                // Boss 维里迪斯特殊：狂暴后 _berserkedHealerRange = 0，停止治疗其他敌人
                let effectiveHealerRange = afx.healerRange;
                if (this.type === 'boss' && this.bossType === 'viridis' && this.berserked) {
                    effectiveHealerRange = this._berserkedHealerRange !== undefined ? this._berserkedHealerRange : 0;
                }
                const range = this.width * effectiveHealerRange;
                let healedCount = 0;
                game.enemies.forEach(other => {
                    if (other !== this && other.active && other.hp < other.maxHp && this.pos.dist(other.pos) < range) {
                        const healAmt = Math.ceil(other.maxHp * afx.healerPercent);
                        // [修复] 回血前同步 greenHp，确保动画正常触发
                        if (other.hp > other.greenHp) other.greenHp = other.hp;
                        const hpBefore = other.hp;
                        other.hp = Math.min(other.maxHp, other.hp + healAmt);
                        const actualHeal = recordEnemyHealing(game, this, other, hpBefore, healAmt, 'healer');
                        if (actualHeal <= 0) return;
                        showEnemyTransfer(game, this, other, 'heal');
                        healedCount++;
                    }
                });
                if (healedCount > 0) {
                    if (typeof this._viridisRecordHeal === 'function') this._viridisRecordHeal(game, healedCount);
                    audio.playEffect('regen');
                    // Effective healing is shown at each entity rim; no full-area wash.
                    game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'regen', {
                        isBoss: this.type === 'boss', isElite: this.isElite
                    });
                }
            }

            // --- 3. 吞噬 ---
            if (this.telegraphIntent?.key === 'chimera_thermal_devour') {
                this._chimeraDevourTargets(game, { force: true });
                continue;
            }
            if (this.telegraphIntent?.key === 'devourer_maw') {
                this._devourerDevourTargets(game, { force: true });
                continue;
            }
            if (this.actionName === '吞噬') {
                 if (this._isDevourerBoss?.()) {
                     this._devourerDevourTargets(game, { force: true });
                     continue;
                 }
                 if (this._isChimeraBoss?.()) {
                     this._chimeraDevourTargets(game, { force: true });
                     continue;
                 }
                 // 普通吞噬行为
                 const range = this.width * afx.devourRange;
                 const neighbors = game.enemies.filter(e =>
                     e !== this && e.active && e.type !== 'boss' && this.pos.dist(e.pos) < range
                 );
                 if (neighbors.length > 0) {
                     const victim = neighbors[Math.floor(Math.random() * neighbors.length)];
                     const absorbHp = victim.hp;
                     const absorbMax = victim.maxHp;
                     this.maxHp += absorbMax;
                     this.hp += absorbHp;
                     victim.affixes.forEach(af => { if (!this.affixes.includes(af)) this.affixes.push(af); });
                     showEnemyTransfer(game, victim, this, 'devour');
                     const damageResult = victim.takeDamage(99999, null, false, { enemyAttack: true });
                     if (damageResult.killed) game.spawn_addScore(absorbMax);
                     game.spawn_createFloatingText(this.pos.x, this.pos.y - 40, '吞噬', '#ef4444');
                     game.spawn_createParticle(victim.pos.x, victim.pos.y, '#ef4444', 'mist');
                     game.spawn_createShockwave(this.pos.x, this.pos.y, '#ef4444');
                     game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'devour', {
                         isBoss: this.type === 'boss', isElite: this.isElite
                     });
                     audio.playEffect('split');
                 }
            }

            // --- 4. 增殖 ---
            if(this.actionName === '增殖') {
                game.spawn_triggerCloneSpawn(this);
                game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'clone', {
                    isBoss: this.type === 'boss', isElite: this.isElite
                });
            }

            // --- 5. [V2 hive] 孵化巢：周期性孵化弱小幼体 ---
            if (this.affixes.includes('hive')) {
                if (this._hiveCooldown === undefined) this._hiveCooldown = afx.hiveSpawnInterval || 2;
                this._hiveCooldown--;
                if (this._hiveCooldown <= 0) {
                    this._hiveCooldown = afx.hiveSpawnInterval || 2;
                    Enemy._hiveSpawnLarva(this, game, afx);
                }
            }

            // --- 6. [V2 carrier] 铸巢母架：第 5 格空舱投放急速跳跃小型敌人 ---
            if (this.affixes.includes('carrier')) {
                this._tickCarrierForTurn(game);
            }

            // --- 7. [V2 echoRelay] 共振尖塔：额外触发周围敌人的词条效果 ---
            if (this.affixes.includes('echoRelay')) {
                Enemy._echoRelayRetrigger(this, game, afx);
            }

            if (isSecondAction) {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 50, "😡狂暴", "#ef4444");
            }
        }

        if (!skipMove && this.type === 'boss' && this.bossType) {
            executeBossSignatureTurnAction(this, game, this.telegraphIntent);
        }

        if (!skipMove && this._isChimeraBoss?.()) {
            this._chimeraSummonFeedersForTurn(game);
        }

        // [skipMove] 仅结算词条行动、跳过所有移动/跳跃与移动冷却逻辑
        // 用于 Boss 进入狂暴时的「立刻行动但不移动」即时反击
        if (skipMove) {
            this.hasActedThisTurn = true;
            this._overloadDamageThisTurn = 0;
            this._overloadBonusThisTurn = 0;
            return;
        }

        // --- [改动] 移动与跳跃：移出循环，始终只执行一次 ---
        // [Boss 移动冷却逻辑]
        // 所有 Boss（包含狂暴阶段）都遵循低频移动冷却；狂暴只改变专属机制，不强制每回合位移。
        let _shouldMove = true;
        if (this.type === 'boss' && this.bossType) {
            if (this._moveCooldown > 0) {
                _shouldMove = false;
                this._moveCooldown--;
            } else {
                const interval = Math.max(2, this._moveInterval || 3);
                this._moveInterval = interval;
                this._moveCooldown = interval - 1; // 下次移动需要等待的回合数
            }
        } else if (this._livingArchetype) {
            // [v15.4 · 03 §A.3] 活体晶石敌人的移动间隔（β_spire moveInterval 3 → 每 3 回合一行）
            const livingInterval = Math.max(1, Math.floor(v154Num(this._moveInterval, 1)));
            if (this._moveCooldown > 0) {
                _shouldMove = false;
                this._moveCooldown--;
            } else {
                this._moveCooldown = livingInterval - 1;
            }
        }
        // haste 词条：普通敌人额外触发一次移动；Boss 只保留机制强化，不追加位移。
        const _doMove = () => {
            // [v15.4 · 03 §A.3] 活体晶石机动优先（phaseHop 相位跃迁 / swoop 俯冲）
            if (this._livingArchetype && this._v154HasLivingMove()) {
                this._livingMove(game);
                return;
            }
            const moveAmount = game.enemyHeight;
            const targetY = this.dropTargetY + moveAmount;
            const isBlocked = game.calc_isAreaOccupied(this.pos.x, targetY, this.width * 0.8, this.height * 0.8, this);
            if (this._tryResolveDefenseBarrierMove(game, moveAmount)) {
                return;
            }
            if (!isBlocked) {
                this.advance(moveAmount, game);
            } else {
                if (this.affixes.includes('jump')) {
                    // Boss 格拉西斯特殊：狂暴后跳跃行数增加
                    let effectiveJumpRows = afx.jumpRows;
                    if (this.type === 'boss' && this.bossType === 'glacies') {
                        effectiveJumpRows = this._berserkedJumpRows || effectiveJumpRows;
                    }
                    const jumpStartY = this.dropTargetY;
                    const jumpTargetY = jumpStartY + (moveAmount * effectiveJumpRows);
                    const isJumpBlocked = game.calc_isAreaOccupied(this.pos.x, jumpTargetY, this.width * 0.8, this.height * 0.8, this)
                        || (this.type !== 'boss' && this._findBlockingIcePillars(game, moveAmount * effectiveJumpRows).length > 0);
                    if (!isJumpBlocked) {
                        this._startJumpFx(effectiveJumpRows, jumpStartY, jumpTargetY);
                        this.advance(moveAmount * effectiveJumpRows, game);
                        this.bumpOffsetY = -30;
                        game.spawn_createFloatingText(this.pos.x, this.pos.y, '跳跃', '#38bdf8');
                        game.spawn_createParticle(this.pos.x, this.pos.y, '#38bdf8', 'mist');
                        game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'jump', {
                            isBoss: this.type === 'boss', isElite: this.isElite
                        });
                        audio.playEffect('split');
                        // [Glacies] 落地后在战斗场内追加霜缝，不再影响钉盘 Peg
                        if (this._isGlaciesBoss && this._isGlaciesBoss()) {
                            this._glaciesPulseFrostSeamsOnLanding(game);
                        }
                    } else {
                        this.bumpOffsetY = -10;
                        if (Math.random() < 0.3) game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, '受阻', '#ef4444');
                    }
                } else {
                    this.bumpOffsetY = -10;
                    if (Math.random() < 0.3) game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, '受阻', '#ef4444');
                }
            }
        };
        if (_shouldMove) {
            for (let moveIndex = 0; moveIndex < 1 + overloadBonus; moveIndex++) {
                _doMove();
            }
            // [改动] haste 词条：仅额外触发一次移动，不重复结算其他词条
            if (this.affixes.includes('haste') && this.type !== 'boss') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 50, "⚡冲刺", "#facc15");
                game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'haste', {
                    isBoss: this.type === 'boss', isElite: this.isElite
                });
                _doMove();
            }
        }

        // [Boss 移动提示] 执行完毕后重置预计算标志
        // 玩家回合期间显示的是下一次移动的倒计时，而不是当前回合的状态
        if (this.type === 'boss' && this.bossType) {
            this._willMoveThisTurn = false;
        }

        this.hasActedThisTurn = true;
        this._overloadDamageThisTurn = 0;
        this._overloadBonusThisTurn = 0;
    }

    /**
     * @method triggerImmediateAction
     * @description 立刻触发一次自身行动（仅本敌人，不移动、不影响其他敌人）。
     *   用于 Boss 进入狂暴时的即时反击：只结算自身词条行动一次，
     *   不进行移动/跳跃。冻结状态下不触发。
     *   注意：此方法在玩家战斗阶段调用，所设置的 hasActedThisTurn 会在
     *   phase_enemy_startLogic 中被重置，因此不影响 Boss 后续敌人回合的正常行动。
     * @param {Object} game - 游戏主对象
     */
    triggerImmediateAction(game) {
        if (!this.active) return;
        if (this.isFrozenCurrentTurn) return;
        // 清除可能残留的「狂暴」动作标记，确保本次只行动一次（不被 actionName==='狂暴' 翻倍）
        const prevActionName = this.actionName;
        const prevActionIcon = this.actionIcon;
        this.actionName = '';
        this.actionIcon = '';
        this.executeTurnAction(game, { skipMove: true });
        this.actionName = prevActionName;
        this.actionIcon = prevActionIcon;
    }

    performTurnActionAndMove(game) {
        if (game && typeof game.combat_refine_onEnemyTurnAction === 'function') {
            game.combat_refine_onEnemyTurnAction(this);
            if (!this.active) {
                this.hasActedThisTurn = true;
                return;
            }
        }
        if (this._consumeBossVulnerabilityExposedTurn(game)) return;

        // @section:enemy_move_audio - 敌人移动时的状态音效（regen/split/devour 词缀）
        const afx=CONFIG.balance.affixes
        // [改动] haste 不再增加行动次数，狂暴词条也不在此处判定（由 startTurnAction 处理）
        let actionCount = 1;
        const overloadBonus = this.affixes.includes('overloadReactor')
            ? Math.max(0, Math.floor(this._overloadBonusThisTurn || 0))
            : 0;
        actionCount += overloadBonus;

        if (this.isFrozenCurrentTurn) {
            actionCount = 0;
            this.playFreezeBlockEffect(game);
        }

        for (let i = 0; i < actionCount; i++) {
            const isSecondAction = (i === 1);

            // --- 1. 再生 (Regen) ---
            if(this.affixes.includes('regen')) {
                const selfRegenMult = (this.type === 'boss' && this.bossType === 'viridis' && this.berserked && this._berserkedSelfRegenMult)
                    ? this._berserkedSelfRegenMult
                    : 1;
                const bossRegenCfg = this.type === 'boss' && this.bossType && CONFIG.balance.bossConfigs
                    ? CONFIG.balance.bossConfigs[this.bossType]
                    : null;
                const regenPercent = Number.isFinite(bossRegenCfg?.regenPercentOverride)
                    ? Math.min(bossRegenCfg.regenPercentOverride, 0.04)
                    : (afx.regenPercent ?? 0.03);
                let heal = Math.floor(this.maxHp * regenPercent * selfRegenMult) || 1;
                if (this.type === 'boss') {
                    // [v9] 首领单回合回血硬上限：不超过玩家近期回合输出的 20%（最低保底 4 点），防止越打越满血
                    const recentDps = typeof game?.calc_getRecentAverageDamage === 'function'
                        ? (game.calc_getRecentAverageDamage(3) || 0) : 0;
                    const expectedSingle = typeof game?.combat_calculatePlayerExpectedDamage === 'function'
                        ? (game.combat_calculatePlayerExpectedDamage() || 0) * (CONFIG.gameplay?.selectionReq || 3) : 0;
                    const playerRoundEst = Math.max(recentDps, expectedSingle);
                    if (playerRoundEst > 0) {
                        heal = Math.min(heal, Math.max(4, Math.floor(playerRoundEst * 0.20)));
                    }
                }
                if(this.hp < this.maxHp) {
                    const hpBefore = this.hp;
                    this.hp = Math.min(this.maxHp, this.hp + heal);
                    recordEnemyHealing(game, this, this, hpBefore, heal, 'regen');

                    game.spawn_createParticle(this.pos.x, this.pos.y, '#4ade80', 'spark');
                    if (typeof this._viridisRecordHeal === 'function') this._viridisRecordHeal(game, 1);
                    audio.playEffect('regen');
                }
            }

            // --- 2. 范围治疗 (Healer) ---
            if (this.affixes.includes('healer')) {
                let effectiveHealerRange = afx.healerRange;
                if (this.type === 'boss' && this.bossType === 'viridis' && this.berserked) {
                    effectiveHealerRange = this._berserkedHealerRange !== undefined ? this._berserkedHealerRange : 0;
                }
                const range = this.width * effectiveHealerRange;
                let healedCount = 0;

                game.enemies.forEach(other => {
                    if (other !== this && other.active && other.hp < other.maxHp && this.pos.dist(other.pos) < range) {
                        const healAmt = Math.ceil(other.maxHp * afx.healerPercent);
                        // [修复] 回血前同步 greenHp，确保动画正常触发
                        if (other.hp > other.greenHp) other.greenHp = other.hp;
                        const hpBefore = other.hp;
                        other.hp = Math.min(other.maxHp, other.hp + healAmt);
                        const actualHeal = recordEnemyHealing(game, this, other, hpBefore, healAmt, 'healer');
                        if (actualHeal <= 0) return;
                        showEnemyTransfer(game, this, other, 'heal');
                        healedCount++;
                    }
                });

                if (healedCount > 0) {
                    if (typeof this._viridisRecordHeal === 'function') this._viridisRecordHeal(game, healedCount);
                    audio.playEffect('regen');
                    // Effective healing is shown at each entity rim; no full-area wash.
                    game.spawn_createAffixSkillVFX(this.pos.x, this.pos.y, 'regen', {
                        isBoss: this.type === 'boss', isElite: this.isElite
                    });
                }
            }

            // --- 3. 吞噬 (Devour) ---
            if (!this._isChimeraBoss?.() && this.affixes.includes('devour') && Math.random() < afx.devourChance) {
                const range = this.width * afx.devourRange;
                const neighbors = game.enemies.filter(e =>
                    e !== this && e.active && e.type !== 'boss' && this.pos.dist(e.pos) < range
                );
                if (neighbors.length > 0) {
                    const victim = neighbors[Math.floor(Math.random() * neighbors.length)];
                    const absorbHp = victim.hp;
                    const absorbMax = victim.maxHp;
                    this.maxHp += absorbMax;
                    this.hp += absorbHp;
                    victim.affixes.forEach(af => {
                        if (!this.affixes.includes(af)) this.affixes.push(af);
                    });
                    showEnemyTransfer(game, victim, this, 'devour');
                    const damageResult = victim.takeDamage(99999, null, false, { enemyAttack: true });
                    if (damageResult.killed) game.spawn_addScore(absorbMax);
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 40, "DEVOUR!", "#ef4444");
                    game.spawn_createParticle(victim.pos.x, victim.pos.y, '#ef4444', 'mist');
                    game.spawn_createShockwave(this.pos.x, this.pos.y, '#ef4444');
                    audio.playEffect('split');
                }
            }

            // --- 4. 增殖 (Clone) ---
            if(this.affixes.includes('clone') && Math.random() < afx.cloneChanceTurn) {
                game.spawn_triggerCloneSpawn(this);
            }

            // --- 5. [V2 hive] 孵化巢：周期性孵化弱小幼体 ---
            if (this.affixes.includes('hive')) {
                if (this._hiveCooldown === undefined) this._hiveCooldown = afx.hiveSpawnInterval || 2;
                this._hiveCooldown--;
                if (this._hiveCooldown <= 0) {
                    this._hiveCooldown = afx.hiveSpawnInterval || 2;
                    Enemy._hiveSpawnLarva(this, game, afx);
                }
            }

            // --- 6. [V2 carrier] 铸巢母架：第 5 格空舱投放急速跳跃小型敌人 ---
            if (this.affixes.includes('carrier')) {
                this._tickCarrierForTurn(game);
            }

            // --- 7. [V2 siege] 攻城履带：免疫冰冻；普通移动被前方敌人阻挡时改为推挤链条 ---
            // 具体推挤行为在下方 _doMoveP() 中处理，避免额外行动与普通移动节奏叠加。
            // --- 8. [V2 echoRelay] 共振尖塔：额外触发周围敌人的词条效果 ---
            if (this.affixes.includes('echoRelay')) {
                Enemy._echoRelayRetrigger(this, game, afx);
            }
        }

        // --- [改动] 移动与跳跃：移出循环，始终只执行一次 ---
        // haste 词条：额外触发一次移动
        const _doMoveP = () => {
            const moveAmount = game.enemyHeight;
            const targetY = this.dropTargetY + moveAmount;
            const isBlocked = game.calc_isAreaOccupied(this.pos.x, targetY, this.width * 0.8, this.height * 0.8, this);
            const _overlapsProjected = (ax, ay, aw, ah, other, otherY = null) => {
                const bx = other.pos.x;
                const by = otherY !== null ? otherY : other.dropTargetY;
                const bw = other.width * 0.8;
                const bh = other.height * 0.8;
                return Math.abs(ax - bx) < (aw + bw) * 0.5 && Math.abs(ay - by) < (ah + bh) * 0.5;
            };
            const _findProjectedBlockers = (mover, moverTargetY, pushedSet) => {
                const aw = mover.width * 0.8;
                const ah = mover.height * 0.8;
                return game.enemies.filter(other => {
                    if (!other || !other.active || other === mover || pushedSet.has(other)) return false;
                    return _overlapsProjected(mover.pos.x, moverTargetY, aw, ah, other);
                });
            };
            const _trySiegePushChain = () => {
                if (!this.affixes.includes('siege')) return false;
                const pushedSet = new Set([this]);
                const pushOrder = [];
                const canPush = (mover) => {
                    const nextY = mover.dropTargetY + moveAmount;
                    if (nextY + mover.height * 0.5 > game.height) return false;
                    if (mover.type !== 'boss' && typeof mover._findBlockingIcePillars === 'function'
                        && mover._findBlockingIcePillars(game, moveAmount).length > 0) {
                        return false;
                    }
                    const blockers = _findProjectedBlockers(mover, nextY, pushedSet);
                    for (const blocker of blockers) {
                        pushedSet.add(blocker);
                        if (!canPush(blocker)) return false;
                        pushOrder.push(blocker);
                    }
                    return true;
                };
                if (!canPush(this) || pushOrder.length === 0) return false;
                for (const pushed of pushOrder) {
                    pushed.advance(moveAmount, game);
                    pushed.bumpOffsetY = -6;
                    game.spawn_createParticle(pushed.pos.x, pushed.pos.y, '#facc15', 'spark');
                }
                this.advance(moveAmount, game);
                this.bumpOffsetY = -12;
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 45, `PUSH x${pushOrder.length}`, '#facc15');
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#facc15');
                return true;
            };
            if (this._tryResolveDefenseBarrierMove(game, moveAmount)) {
                return;
            }
            if (!isBlocked) {
                this.advance(moveAmount, game);
            } else if (_trySiegePushChain()) {
                // siege 推挤成功后不再执行 jump / blocked 分支。
            } else {
                if (this.affixes.includes('jump')) {
                    let effectiveJumpRows = afx.jumpRows;
                    if (this.type === 'boss' && this.bossType === 'glacies') {
                        effectiveJumpRows = this._berserkedJumpRows || effectiveJumpRows;
                    }
                    const jumpStartY = this.dropTargetY;
                    const jumpTargetY = jumpStartY + (moveAmount * effectiveJumpRows);
                    const isJumpBlocked = game.calc_isAreaOccupied(this.pos.x, jumpTargetY, this.width * 0.8, this.height * 0.8, this)
                        || (this.type !== 'boss' && this._findBlockingIcePillars(game, moveAmount * effectiveJumpRows).length > 0);
                    if (!isJumpBlocked) {
                        this._startJumpFx(effectiveJumpRows, jumpStartY, jumpTargetY);
                        this.advance(moveAmount * effectiveJumpRows, game);
                        this.bumpOffsetY = -30;
                        game.spawn_createFloatingText(this.pos.x, this.pos.y, '跳跃', '#38bdf8');
                        game.spawn_createParticle(this.pos.x, this.pos.y, '#38bdf8', 'mist');
                        // [Glacies] 落地后在战斗场内追加霜缝，不再影响钉盘 Peg
                        if (this._isGlaciesBoss && this._isGlaciesBoss()) {
                            this._glaciesPulseFrostSeamsOnLanding(game);
                        }
                    } else {
                        this.bumpOffsetY = -10;
                        if (Math.random() < 0.3) game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, '受阻', '#ef4444');
                    }
                } else {
                    this.bumpOffsetY = -10;
                    if (Math.random() < 0.3) game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, '受阻', '#ef4444');
                }
            }
        };
        // [重装词条] 移动冷却：每 N 回合才移动一次，但其他行动照常执行
        let _heavyArmorCanMove = true;
        if (this.affixes.includes('heavyArmor') && this.type !== 'boss') {
            if (this._moveInterval === undefined) {
                this._moveInterval = (CONFIG.balance.affixes && CONFIG.balance.affixes.heavyArmorMoveInterval) || 2;
                this._moveCooldown = 0;
            }
            if (this._moveCooldown > 0) {
                _heavyArmorCanMove = false;
                this._moveCooldown--;
            } else {
                this._moveCooldown = this._moveInterval - 1;
            }
        }

        if (!this.isFrozenCurrentTurn && _heavyArmorCanMove) {
            for (let moveIndex = 0; moveIndex < 1 + overloadBonus; moveIndex++) {
                _doMoveP();
            }
            if (this.affixes.includes('haste') && this.type !== 'boss') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 50, "⚡冲刺", "#facc15");
                _doMoveP();
            }
        } else if (!this.isFrozenCurrentTurn && !_heavyArmorCanMove) {
            // 重装等待动画（短暂上下抖动）
            this.bumpOffsetY = Math.sin(Date.now() / 200) * 2;
        }
        this._overloadDamageThisTurn = 0;
        this._overloadBonusThisTurn = 0;
    }

    /**
     * @method _getBossActionCount
     * @description 根据 Boss 类型返回实际行动次数。
     * @param {number} baseCount - 基础行动次数
     * @returns {number} 最终行动次数
     */
    _getBossActionCount(baseCount) {
        if (!this.bossType) return baseCount;
        const bossConfigs = CONFIG.balance.bossConfigs;
        const bossCfg = bossConfigs ? bossConfigs[this.bossType] : null;

        switch (this.bossType) {
            case 'tesla': {
                // 特斯拉：行动次数 +1（狂暴后再+1）
                const baseBonus = bossCfg ? (bossCfg.hasteActionsBonus || 1) : 1;
                const berserkBonus = this.berserked ? (this._berserkedActionsBonus || 0) : 0;
                const fieldStep = Math.max(1, bossCfg ? (bossCfg.teslaFieldActionStep || 12) : 12);
                const fieldBonusMax = Math.max(0, bossCfg ? (bossCfg.teslaFieldActionBonusMax || 2) : 2);
                const fieldBonus = Math.min(fieldBonusMax, Math.floor((this.teslaFieldPower || 0) / fieldStep));
                return baseCount + baseBonus + berserkBonus + fieldBonus;
            }
            case 'glacies': {
                // 格拉西斯：狂暴后行动次数 +1
                const bonus = (this.berserked && this._berserkedJumpRows) ? 1 : 0;
                return baseCount + bonus;
            }
            default:
                return baseCount;
        }
    }

    _getOuroborosConfig() {
        return CONFIG.balance.bossConfigs?.ouroboros || {};
    }

    _isOuroborosBoss() {
        return this.type === 'boss' && this.bossType === 'ouroboros';
    }

    _getOuroborosAttachments() {
        const cfg = this._getOuroborosConfig();
        const fallback = [
            { id: 'aegis', name: '鳞盾附体', icon: '盾', affixes: ['shield', 'haste'], attrs: ['pierce', 'cryo'], action: 'shield', color: '#93c5fd' },
            { id: 'graft', name: '愈合附体', icon: '愈', affixes: ['regen', 'healer'], attrs: ['laser', 'pyro'], action: 'heal', color: '#86efac' },
            { id: 'brood', name: '裂群附体', icon: '裂', affixes: ['clone', 'shield'], attrs: ['lightning', 'scatter'], action: 'summon', color: '#c084fc' },
            { id: 'stride', name: '疾步附体', icon: '疾', affixes: ['jump', 'haste'], attrs: ['cryo', 'bounce'], action: 'haste', color: '#facc15' },
            { id: 'maw', name: '吞尾附体', icon: '噬', affixes: ['devour', 'regen'], attrs: ['pierce', 'laser'], action: 'devour', color: '#ef4444' },
            { id: 'surge', name: '雷回附体', icon: '雷', affixes: ['haste', 'berserk'], attrs: ['lightning', 'bounce'], action: 'charge', color: '#a78bfa' }
        ];
        return Array.isArray(cfg.orbitAttachments) && cfg.orbitAttachments.length > 0 ? cfg.orbitAttachments : fallback;
    }

    _ensureOuroborosOrbitState() {
        const attachments = this._getOuroborosAttachments();
        if (!Array.isArray(this.ouroborosOrbitStates)) this.ouroborosOrbitStates = [];
        if (this.ouroborosOrbitStates.length !== attachments.length) {
            const oldStates = Array.isArray(this.ouroborosOrbitStates) ? this.ouroborosOrbitStates : [];
            this.ouroborosOrbitStates = attachments.map((slot, index) => {
                const old = oldStates.find(s => s && s.id === slot.id) || oldStates[index] || {};
                return {
                    id: slot.id,
                    disabledTurns: Math.max(0, old.disabledTurns || 0),
                    breakCount: Math.max(0, old.breakCount || 0),
                    damageGateCount: Math.max(0, old.damageGateCount || 0)
                };
            });
        }
        if (attachments.length > 0) {
            this.rotationIndex = Math.max(0, this.rotationIndex || 0) % attachments.length;
        }
        return attachments;
    }

    _getOuroborosCurrentAttachment() {
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return null;
        return attachments[Math.max(0, this.rotationIndex || 0) % attachments.length] || null;
    }

    _getOuroborosNextActiveIndex(startIndex = (this.rotationIndex || 0) + 1) {
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return 0;
        for (let offset = 0; offset < attachments.length; offset++) {
            const idx = (startIndex + offset + attachments.length) % attachments.length;
            const state = this.ouroborosOrbitStates[idx] || {};
            if ((state.disabledTurns || 0) <= 0) return idx;
        }
        return ((startIndex % attachments.length) + attachments.length) % attachments.length;
    }

    _applyOuroborosAttachment(index, game = null, options = {}) {
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return null;
        const idx = ((index % attachments.length) + attachments.length) % attachments.length;
        const slot = attachments[idx];
        const wasIndex = this.rotationIndex || 0;
        const changed = wasIndex !== idx || this._ouroborosAppliedIndex !== idx;
        this.rotationIndex = idx;
        this._ouroborosAppliedIndex = idx;
        this.affixes = Array.isArray(slot.affixes) ? [...slot.affixes] : [];

        if (changed) {
            const keepExposed = options.preserveExposure ? Math.max(0, this._bossVulnerabilityExposedTurns || 0) : 0;
            const keepBreakTimer = options.preserveExposure ? Math.max(0, this._bossVulnerabilityBreakTimer || 0) : 0;
            this._bossVulnerabilityProgress = 0;
            this._bossVulnerabilityThreshold = 0;
            this._bossVulnerabilityVisualRatio = options.preserveExposure ? Math.max(this._bossVulnerabilityVisualRatio || 0, 1) : 0;
            this._bossVulnerabilityVisualAttrs = [];
            this._bossVulnerabilityExposedPart = null;
            this._bossVulnerabilityBreakTimer = keepBreakTimer;
            this._bossVulnerabilityRecoverTimer = 0;
            this._bossVulnerabilityExposedTurns = keepExposed;

            if (this.affixes.includes('shield')) {
                this.shieldCharges = Math.max(this.shieldCharges || 0, 1 + Math.floor((game?.round || 0) / 6));
            }
            this._ouroborosOrbitPulseTimer = Math.max(this._ouroborosOrbitPulseTimer || 0, 24);
            if (options.feedback && game) {
                game.spawn_createFloatingText?.(this.pos.x, this.pos.y - 54, `${slot.icon || '附'} ${slot.name || '附环'}`, slot.color || '#a855f7', 13);
                game.spawn_createShockwave?.(this.pos.x, this.pos.y, slot.color || '#a855f7');
            }
            eventBus.emit('boss:rotation', {
                boss: this,
                newAffixes: this.affixes,
                rotationIndex: this.rotationIndex,
                attachment: slot
            });
        }
        return slot;
    }

    _getOuroborosEchoes(game) {
        if (!game || !Array.isArray(game.enemies)) return [];
        return game.enemies.filter(enemy =>
            enemy && enemy.active && enemy !== this && enemy.type !== 'boss'
            && (enemy.bossOwnerId === 'ouroboros'
                || (Array.isArray(enemy.bossMechanicTags) && enemy.bossMechanicTags.includes('orbitAttachment')))
        );
    }

    _findOuroborosEchoSpawnPositions(game, count) {
        if (!game) return [];
        const cols = CONFIG.gameplay.enemyCols || 6;
        const w = game.enemyWidth || 60;
        const h = game.enemyHeight || 50;
        const topY = game.combatGridTopY || 100;
        const maxRows = Math.max(3, Math.min(5, Math.floor(((game.defeatLineY || (topY + h * 5)) - topY) / h)));
        const candidates = [];
        for (let r = 0; r < maxRows; r++) {
            for (let c = 0; c < cols; c++) {
                const x = typeof game.sys_getCombatColumnCenterX === 'function'
                    ? game.sys_getCombatColumnCenterX(c)
                    : c * w + w / 2;
                const y = topY + r * h;
                if (typeof game.calc_isAreaOccupied === 'function' && game.calc_isAreaOccupied(x, y, w * 0.86, h * 0.86)) continue;
                const dx = x - this.pos.x;
                const dy = y - this.pos.y;
                candidates.push({ x, y, dist: dx * dx + dy * dy });
            }
        }
        candidates.sort((a, b) => a.dist - b.dist);
        return candidates.slice(0, count);
    }

    // @perf-impact: Ouroboros orbit echo summon reuses normal enemy spawn plus one shockwave/floating text; no persistent particle pool.
    _ouroborosSpawnEchoes(game, count = 1, slot = null) {
        if (!this._isOuroborosBoss() || !game || !Array.isArray(game.enemies)) return 0;
        const cfg = this._getOuroborosConfig();
        const existing = this._getOuroborosEchoes(game).length;
        const cap = Math.max(1, Math.floor(cfg.orbitEchoMax || 4));
        const spawnCount = Math.min(Math.max(0, Math.floor(count)), Math.max(0, cap - existing));
        if (spawnCount <= 0) return 0;

        const positions = this._findOuroborosEchoSpawnPositions(game, spawnCount);
        const profile = (typeof game.spawn_getBossMinionProfile === 'function' && game.spawn_getBossMinionProfile('ouroboros'))
            || (CONFIG.balance.bossEntranceShockwave?.bossMinionProfiles?.ouroboros)
            || { role: 'orbit_echo', affixes: ['shield', 'haste', 'regen'], tags: ['orbitAttachment'] };
        const w = game.enemyWidth || 60;
        const h = game.enemyHeight || 50;
        const hp = Math.max(1, Math.ceil(this.maxHp * (cfg.orbitEchoHpPct || 0.10)));
        let spawned = 0;

        for (const pos of positions) {
            const affixes = Array.isArray(profile.affixes) ? [...profile.affixes] : ['shield', 'haste', 'regen'];
            const echo = new Enemy(pos.x, pos.y, w, h, hp, hp, 'elite', affixes);
            echo.dropTargetY = pos.y;
            echo.hasActedThisTurn = true;
            if (typeof game.spawn_applyBossMinionMetadata === 'function') {
                game.spawn_applyBossMinionMetadata(echo, 'ouroboros', profile);
            } else {
                echo.bossOwnerId = 'ouroboros';
                echo.bossMinionRole = profile.role || 'orbit_echo';
                echo.bossMechanicTags = Array.isArray(profile.tags) ? [...profile.tags] : ['orbitAttachment'];
            }
            const slotId = slot?.id || 'brood';
            echo.bossMechanicTags = Array.from(new Set([...(echo.bossMechanicTags || []), `orbit:${slotId}`, 'orbitAttachment']));
            echo.visualAssetKey = `orbitEcho:${slotId}`;
            echo.collisionShape = 'polygon';
            echo.collisionData = {
                vertices: [
                    new Vec2(-w * 0.2, -h * 0.5),
                    new Vec2( w * 0.2, -h * 0.5),
                    new Vec2( w * 0.5, -h * 0.2),
                    new Vec2( w * 0.5,  h * 0.2),
                    new Vec2( w * 0.2,  h * 0.5),
                    new Vec2(-w * 0.2,  h * 0.5),
                    new Vec2(-w * 0.5,  h * 0.2),
                    new Vec2(-w * 0.5, -h * 0.2)
                ]
            };
            if (typeof echo.initSprite === 'function') echo.initSprite();
            if (typeof game.sys_determineEnemyReward === 'function') game.sys_determineEnemyReward(echo);
            game.enemies.push(echo);
            spawned++;
        }

        if (spawned > 0) {
            this._ouroborosLastAction = 'summon';
            game.spawn_createFloatingText?.(this.pos.x, this.pos.y - 62, `ECHO x${spawned}`, slot?.color || '#c084fc', 13);
            game.spawn_createShockwave?.(this.pos.x, this.pos.y, slot?.color || '#c084fc');
        }
        return spawned;
    }

    _performOuroborosAttachmentAction(game, slot) {
        if (!this._isOuroborosBoss() || !slot || !game) return null;
        const cfg = this._getOuroborosConfig();
        const color = slot.color || '#a855f7';
        const action = slot.action || 'shield';
        this._ouroborosLastAction = action;

        switch (action) {
            case 'shield': {
                const gain = Math.max(1, Math.floor(cfg.orbitShieldGain || 2));
                this._grantShieldLayer(gain);
                game.spawn_createFloatingText?.(this.pos.x, this.pos.y - 42, `附环盾+${gain}`, color, 12);
                return { action, shield: gain };
            }
            case 'heal': {
                const heal = Math.max(1, Math.ceil(this.maxHp * (cfg.orbitHealPct || 0.05)));
                const hpBefore = this.hp;
                this.hp = Math.min(this.maxHp, this.hp + heal);
                recordEnemyHealing(game, this, this, hpBefore, heal, 'orbit');
                const wounded = this._getOuroborosEchoes(game).filter(e => e.hp < e.maxHp).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
                if (wounded) {
                    const beforeEcho = wounded.hp;
                    const echoHeal = Math.ceil(wounded.maxHp * 0.18);
                    wounded.hp = Math.min(wounded.maxHp, wounded.hp + echoHeal);
                    recordEnemyHealing(game, this, wounded, beforeEcho, echoHeal, 'orbit');
                }

                return { action, heal, healedEcho: !!wounded };
            }
            case 'summon': {
                const spawned = this._ouroborosSpawnEchoes(game, cfg.orbitEchoSpawnPerPulse || 1, slot);
                return { action, spawned };
            }
            case 'haste': {
                const echoes = this._getOuroborosEchoes(game);
                const target = echoes[Math.floor(Math.random() * Math.max(1, echoes.length))];
                if (target && !target.affixes.includes('haste')) target.affixes.push('haste');
                this._moveCooldown = 0;
                game.spawn_createFloatingText?.(this.pos.x, this.pos.y - 42, '附环疾行', color, 12);
                return { action, hasted: !!target };
            }
            case 'devour': {
                const victims = this._getOuroborosEchoes(game).filter(e => e.active);
                const victim = victims.sort((a, b) => a.hp - b.hp)[0];
                if (victim) {
                    const shieldGain = Math.max(1, (victim.shieldCharges || 0) + 1);
                    const heal = Math.max(1, Math.ceil(victim.maxHp * 0.5));
                    victim.takeDamage(99999, null, false, { enemyAttack: true });
                    const hpBefore = this.hp;
                    this.hp = Math.min(this.maxHp, this.hp + heal);
                    recordEnemyHealing(game, this, this, hpBefore, heal, 'digest');
                    this._grantShieldLayer(shieldGain);
                    game.spawn_createFloatingText?.(this.pos.x, this.pos.y - 42, `附环噬+${shieldGain}`, color, 12);
                    game.spawn_createShockwave?.(this.pos.x, this.pos.y, color);
                    return { action, devoured: true, shieldGain };
                }
                this._grantShieldLayer(1);
                return { action, devoured: false, shieldGain: 1 };
            }
            case 'charge': {
                const echoes = this._getOuroborosEchoes(game);
                echoes.forEach(e => {
                    if (!e.affixes.includes('haste')) e.affixes.push('haste');
                    e.shieldCharges = Math.max(e.shieldCharges || 0, 1);
                });
                this._grantShieldLayer(1);
                game.spawn_createFloatingText?.(this.pos.x, this.pos.y - 42, `附环雷${echoes.length}`, color, 12);
                return { action, charged: echoes.length };
            }
            default:
                return { action };
        }
    }

    _getOuroborosDamageGateThreshold() {
        const cfg = this._getOuroborosConfig();
        const rawPct = Number.isFinite(cfg.orbitDamageGatePct) ? cfg.orbitDamageGatePct : 0.12;
        const pct = Math.max(0.01, Math.min(1, rawPct));
        return Math.max(1, Math.ceil((this.maxHp || 1) * pct));
    }

    _recordOuroborosDamageGate(actualDamage = 0, gameRef = null) {
        if (!this._isOuroborosBoss() || !gameRef || !this.active || this.hp <= 0) return null;
        const damage = Math.max(0, actualDamage || 0);
        if (damage <= 0) return null;

        const threshold = this._getOuroborosDamageGateThreshold();
        this._ouroborosDamageGateProgress = Math.max(0, this._ouroborosDamageGateProgress || 0) + damage;
        if (this._ouroborosDamageGateProgress < threshold) {
            return {
                triggered: false,
                progress: this._ouroborosDamageGateProgress,
                threshold
            };
        }

        this._ouroborosDamageGateProgress = 0;
        return this._triggerOuroborosDamageGate(gameRef);
    }

    // @perf-impact: Damage-gated Ouroboros slot trigger reuses existing slot action feedback and one rotation feedback; no persistent particles or new per-frame effects.
    _triggerOuroborosDamageGate(gameRef = null) {
        if (!this._isOuroborosBoss()) return null;
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return null;

        const idx = Math.max(0, this.rotationIndex || 0) % attachments.length;
        const slot = attachments[idx];
        const cfg = this._getOuroborosConfig();
        const result = this._performOuroborosAttachmentAction(gameRef, slot);
        const state = this.ouroborosOrbitStates[idx] || { id: slot.id, disabledTurns: 0, breakCount: 0, damageGateCount: 0 };
        const disableTurns = Math.max(1, Math.floor(cfg.orbitDamageGateDisruptTurns || cfg.orbitAttachmentDisruptTurns || 2));
        state.disabledTurns = Math.max(state.disabledTurns || 0, disableTurns);
        state.damageGateCount = (state.damageGateCount || 0) + 1;
        this.ouroborosOrbitStates[idx] = state;
        this.ouroborosOrbitDisruptions = (this.ouroborosOrbitDisruptions || 0) + 1;
        this._ouroborosDamageGateSeq = (this._ouroborosDamageGateSeq || 0) + 1;
        this._ouroborosOrbitDisruptTimer = Math.max(this._ouroborosOrbitDisruptTimer || 0, 30);
        this._rotationFlashTimer = Math.max(this._rotationFlashTimer || 0, 8);
        this.rotationTurnCount = 0;
        this._ouroborosLastDamageGateAction = {
            slotId: slot.id,
            action: slot.action || 'shield',
            disabledTurns: disableTurns
        };

        gameRef?.spawn_createFloatingText?.(this.pos.x, this.pos.y - 72, `附环${slot.icon || ''} 停 ${disableTurns} 回合`, slot.color || '#facc15', 13);
        gameRef?.spawn_createShockwave?.(this.pos.x, this.pos.y, slot.color || '#facc15');
        const nextIdx = this._getOuroborosNextActiveIndex(idx + 1);
        this._applyOuroborosAttachment(nextIdx, gameRef, { feedback: true, preserveExposure: true });
        return { triggered: true, slot, result, nextIndex: nextIdx, disabledTurns: disableTurns };
    }

    _tickOuroborosOrbit(game) {
        if (!this._isOuroborosBoss()) return null;
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return null;

        this.ouroborosOrbitStates.forEach(state => {
            if ((state.disabledTurns || 0) > 0) state.disabledTurns = Math.max(0, state.disabledTurns - 1);
        });

        const cfg = this._getOuroborosConfig();
        const interval = this.berserked
            ? (cfg.berserkedRotationInterval || 1)
            : (cfg.rotationInterval || 1);

        if (!this._ouroborosOrbitInitialized) {
            this._ouroborosOrbitInitialized = true;
            this._applyOuroborosAttachment(this.rotationIndex || 0, game, { feedback: false });
        } else {
            this.rotationTurnCount = (this.rotationTurnCount || 0) + 1;
            if (this.rotationTurnCount >= interval) {
                this._performOuroborosRotation(game);
            } else {
                this._applyOuroborosAttachment(this.rotationIndex || 0, game, { feedback: false });
            }
        }

        const slot = this._getOuroborosCurrentAttachment();
        const result = this._performOuroborosAttachmentAction(game, slot);
        return { slot, result };
    }

    _interruptOuroborosAttachment(gameRef = null, matchedAttr = null) {
        if (!this._isOuroborosBoss()) return false;
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return false;
        const idx = Math.max(0, this.rotationIndex || 0) % attachments.length;
        const slot = attachments[idx];
        const state = this.ouroborosOrbitStates[idx] || { id: slot.id, disabledTurns: 0, breakCount: 0 };
        const cfg = this._getOuroborosConfig();
        state.disabledTurns = Math.max(state.disabledTurns || 0, Math.floor(cfg.orbitAttachmentDisruptTurns || 2));
        state.breakCount = (state.breakCount || 0) + 1;
        this.ouroborosOrbitStates[idx] = state;
        this.ouroborosOrbitDisruptions = (this.ouroborosOrbitDisruptions || 0) + 1;
        this._ouroborosOrbitDisruptTimer = Math.max(this._ouroborosOrbitDisruptTimer || 0, 30);
        this._rotationFlashTimer = Math.max(this._rotationFlashTimer || 0, 8);
        this.shieldCharges = Math.max(0, (this.shieldCharges || 0) - 1);
        this.rotationTurnCount = 0;
        const nextIdx = this._getOuroborosNextActiveIndex(idx + 1);
        this._applyOuroborosAttachment(nextIdx, gameRef, { feedback: true, preserveExposure: true });
        gameRef?.spawn_createFloatingText?.(this.pos.x, this.pos.y - 72, `封印${slot.icon || '附'} ${matchedAttr || ''}`, '#facc15', 13);
        gameRef?.spawn_createShockwave?.(this.pos.x, this.pos.y, '#facc15');
        return true;
    }

    /**
     * @method _performOuroborosRotation
     * @description 奥罗波罗斯词缀轮转逻辑。
     * 每 N 回合切换一次词缀组。
     * @param {object} game - 游戏实例
     */
    _performOuroborosRotation(game) {
        if (!this._isOuroborosBoss()) return null;
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return null;
        this.rotationTurnCount = 0;
        const nextIdx = this._getOuroborosNextActiveIndex((this.rotationIndex || 0) + 1);
        return this._applyOuroborosAttachment(nextIdx, game, { feedback: true });
    }

    /**
     * @method _glaciesPulseFrostSeamsOnLanding
     * @description [Glacies] 跳跃落地时，只在战斗场内追加霜缝目标，不再读取或修改 Peg。
     * @param {object} game - 游戏实例
     */
    _glaciesPulseFrostSeamsOnLanding(game) {
        const result = this._tickGlaciesFrostSeams(game, { landing: true });
        if (result.linked > 0) {
            audio.playEffect('freeze');
        }
    }

    playFreezeBlockEffect(game) {
        this.bumpOffsetY = 6;
        game.spawn_createFloatingText(this.pos.x, this.pos.y, "❄️冻结", "#06b6d4");

        const mistCount = 4 + Math.floor(this.width / 15);
        for(let i=0; i<mistCount; i++) {
            const spawnX = this.pos.x + (Math.random() - 0.5) * this.width * 0.8;
            const spawnY = this.pos.y + this.height * 0.4;
            const mist = new Particle(spawnX, spawnY, null, 'mist');
            const dirX = (spawnX - this.pos.x) / (this.width/2);
            mist.vel = new Vec2(dirX * 1.5, 1.0);
            mist.size = this.width * 0.5;
            mist.life = 1.5;
            // [限制] 冰冻雾气受风属性压制
            game.spawn_pushParticleWithLimit(mist);
        }
        for(let i=0; i<8; i++) {
            const p = new Particle(this.pos.x + (Math.random()-0.5) * this.width, this.pos.y, '#a5f3fc', 'shard');
            // 给予一个向下的初速度，增强撞击感
            p.vel = new Vec2((Math.random()-0.5) * 4, 2 + Math.random() * 3);
            // [限制] 冰冻冰渣受风属性压制
            game.spawn_pushParticleWithLimit(p);
        }
    }

    /**
     * @method triggerLaserHitShake
     * @description 激活激光照射抖动反馈
     */
    triggerLaserHitShake() {
        this._laserHitTimer = CONFIG.enemyRender.laserHitShakeDuration;
        this._laserHitIntensity = 1.0;
    }

    _resolveDefenseImpactVector(source = null) {
        const sourcePos = source && source.pos;
        const sourceVel = source && (source.vel || source.velocity);
        let sideAngle = null;
        let travelAngle = null;

        if (sourcePos && Number.isFinite(sourcePos.x) && Number.isFinite(sourcePos.y)) {
            const dx = sourcePos.x - this.pos.x;
            const dy = sourcePos.y - this.pos.y;
            if ((dx * dx + dy * dy) > 4) sideAngle = Math.atan2(dy, dx);
        }

        if (sourceVel && Number.isFinite(sourceVel.x) && Number.isFinite(sourceVel.y)) {
            const speedSq = sourceVel.x * sourceVel.x + sourceVel.y * sourceVel.y;
            if (speedSq > 0.0001) travelAngle = Math.atan2(sourceVel.y, sourceVel.x);
        }

        if (sideAngle == null && travelAngle != null) sideAngle = travelAngle + Math.PI;
        if (travelAngle == null && sideAngle != null) travelAngle = sideAngle + Math.PI;

        if (sideAngle != null || travelAngle != null) {
            return {
                mode: 'directional',
                sideAngle: sideAngle != null ? sideAngle : travelAngle + Math.PI,
                travelAngle: travelAngle != null ? travelAngle : sideAngle + Math.PI
            };
        }

        return { mode: 'front', sideAngle: -Math.PI / 2, travelAngle: -Math.PI / 2 };
    }

    _triggerDefenseImpactFx(kind, source = null, duration = 16, options = {}) {
        if (!this._defenseImpactFx) this._defenseImpactFx = {};
        const vector = this._resolveDefenseImpactVector(source);
        this._defenseImpactFx[kind] = {
            ...vector,
            kind,
            duration,
            break: !!options.break,
            absorbed: Math.max(0, options.absorbed || 0),
            membraneStack: (!isPixelArtMode()
                && (kind === 'shield' || kind === 'phaseShield' || kind === 'radiantAegis' || kind === 'livingArmor'))
                ? _createDefenseFlowShieldMembraneStack(kind)
                : null
        };
    }

    _triggerShieldAssimilationFx(source = null, duration = 22) {
        const sourceX = Number.isFinite(source?.pos?.x) ? source.pos.x : this.pos.x;
        const sourceY = Number.isFinite(source?.pos?.y) ? source.pos.y : this.pos.y - Math.max(1, this.height);
        const dx = sourceX - this.pos.x;
        const dy = sourceY - this.pos.y;
        const dist = Math.hypot(dx, dy);
        this._shieldAssimilationFromX = dist > 0.001 ? dx / dist : 0;
        this._shieldAssimilationFromY = dist > 0.001 ? dy / dist : -1;
        const life = Math.max(1, Math.ceil(duration));
        const currentTimer = this._shieldAssimilationTimer || 0;
        this._shieldAssimilationTimer = Math.max(currentTimer, life);
        this._shieldAssimilationDuration = life >= currentTimer
            ? life
            : Math.max(this._shieldAssimilationDuration || life, currentTimer);
    }

    _getDefenseImpactFx(kind, duration = 16) {
        const fx = this._defenseImpactFx && this._defenseImpactFx[kind];
        if (fx) return fx;
        return { kind, mode: 'front', sideAngle: -Math.PI / 2, travelAngle: -Math.PI / 2, duration };
    }

    _drawDefenseImpactFeedback(ctx, w, h, r) {
        const hasDefenseFx = this.shieldHitTimer > 0 || this._shieldBreakTimer > 0
            || this._wardBlockTimer > 0 || this._wardBreakTimer > 0
            || this._radiantAegisPulseTimer > 0 || this._radiantAegisBreakTimer > 0
            || this._energyArmorBlockTimer > 0 || this._livingArmorHitTimer > 0 || this._livingArmorBreakTimer > 0
            || this._phaseShieldBlockTimer > 0 || this._phaseShieldBreakTimer > 0
            || this._lowDamageImmuneBlockTimer > 0 || this._shieldAssimilationTimer > 0;
        if (!hasDefenseFx) return;

        const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
        const shadow = (value) => perfLevel === 'low' ? 0 : value;
        const clamp01 = (value) => Math.max(0, Math.min(1, value));
        const edgeSpan = Math.max(24, Math.min(h * 0.96, w * 1.12));
        const edgeDepth = Math.max(15, Math.min(w, h) * 0.32);

        // @section:defense_fx_helpers - 防御反馈绘制工具函数
        const drawDirectionalPlate = (fx, alpha, palette, options = {}) => {
            const sideAngle = Number.isFinite(fx.sideAngle) ? fx.sideAngle : -Math.PI / 2;
            const style = options.style || 'shield';
            const usesMembraneAsset = style === 'shield' || style === 'phase' || style === 'radiant' || style === 'living';
            const absorbed = Math.max(0, fx.absorbed || 0);
            const absorbBoost = options.absorbBoost === false
                ? 0
                : Math.min(options.maxAbsorbBoost ?? 0.32, absorbed / (options.absorbDivisor || 180));
            const impactPower = 1 + absorbBoost * 0.82;
            const lineBoost = 1 + absorbBoost * 0.54;
            const curtainBoost = 1 + absorbBoost * 0.48;
            const outward = Math.max(w, h) * (usesMembraneAsset ? 0.028 : 0.06)
                + (options.extraOut || 0)
                + absorbBoost * edgeDepth * (usesMembraneAsset ? 0.08 : 0.18);
            const depth = edgeDepth * (options.depthMult || 1) * impactPower;
            const span = edgeSpan * (options.spanMult || 1) * (1 + absorbBoost * 0.34);
            const alphaBase = clamp01(alpha * (1 + absorbBoost * 0.12));
            const breakProgress = fx.break ? clamp01(options.progress || 0) : 0;
            const shieldMembraneLayers = usesMembraneAsset
                ? (Array.isArray(fx.membraneStack) && fx.membraneStack.length > 0
                    ? fx.membraneStack
                    : _createDefenseFlowShieldMembraneStack(
                        style === 'shield' ? 'shield' : style === 'living' ? 'livingArmor' : 'radiantAegis',
                        false
                    ))
                : [];
            const maxMembraneLayers = perfLevel === 'low' ? 2 : 3;
            const shieldMembraneRecords = shieldMembraneLayers
                .slice(0, maxMembraneLayers)
                .map(layer => ({ layer, record: _getAffixOverlayImage(layer.src) }))
                .filter(item => item.record && !item.record.failed && item.record.ready && item.record.img);
            const hasShieldMembraneAsset = shieldMembraneRecords.length > 0;

            ctx.save();
            ctx.rotate(sideAngle);
            ctx.translate(w / 2 + outward, 0);
            ctx.shadowBlur = shadow(options.shadow || 10);
            ctx.shadowColor = palette.glow || palette.stroke;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            const traceEnergyCurtain = (xOffset = 0, spanScale = 1, depthScale = 1) => {
                ctx.beginPath();
                ctx.moveTo(xOffset - depth * 0.42 * depthScale, -span * 0.50 * spanScale);
                ctx.quadraticCurveTo(xOffset + depth * 0.46 * depthScale, -span * 0.42 * spanScale, xOffset + depth * 0.66 * depthScale, 0);
                ctx.quadraticCurveTo(xOffset + depth * 0.46 * depthScale, span * 0.42 * spanScale, xOffset - depth * 0.42 * depthScale, span * 0.50 * spanScale);
                ctx.quadraticCurveTo(xOffset - depth * 0.12 * depthScale, span * 0.22 * spanScale, xOffset - depth * 0.12 * depthScale, 0);
                ctx.quadraticCurveTo(xOffset - depth * 0.12 * depthScale, -span * 0.22 * spanScale, xOffset - depth * 0.42 * depthScale, -span * 0.50 * spanScale);
            };

            // @perf-impact: Directional gradient overlay is gated off on low quality; no particles or persistent objects.
            const drawEnergyCurtain = (fillAlpha = 0.42) => {
                ctx.save();
                ctx.globalAlpha = clamp01(alphaBase * fillAlpha * curtainBoost);
                ctx.fillStyle = palette.fill;
                traceEnergyCurtain();
                ctx.fill();

                if (perfLevel !== 'low') {
                    const impactGradient = ctx.createLinearGradient(-depth * 0.58, 0, depth * 1.12, 0);
                    impactGradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
                    impactGradient.addColorStop(0.34, palette.gradientHit || palette.ray || palette.stroke);
                    impactGradient.addColorStop(0.58, palette.gradientCore || palette.stroke);
                    impactGradient.addColorStop(0.86, palette.gradientTail || palette.fill);
                    impactGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.globalAlpha = clamp01(alphaBase * (options.gradientAlpha || 0.44) * (1 + absorbBoost * 0.44));
                    ctx.fillStyle = impactGradient;
                    traceEnergyCurtain(depth * 0.10, 0.92, 1.16);
                    ctx.fill();
                }
                ctx.restore();
            };

            const drawWavefront = (offset, spanScale, alphaMult, color, lineMult = 1) => {
                ctx.save();
                ctx.globalAlpha = clamp01(alphaBase * alphaMult);
                ctx.strokeStyle = color;
                ctx.lineWidth = Math.max(1.2, (options.lineWidth || 2.4) * lineMult * lineBoost);
                ctx.beginPath();
                ctx.moveTo(-depth * 0.34 + offset, -span * 0.49 * spanScale);
                ctx.quadraticCurveTo(depth * (0.24 + offset / Math.max(1, depth)), -span * 0.34 * spanScale, depth * 0.58 + offset, 0);
                ctx.quadraticCurveTo(depth * (0.24 + offset / Math.max(1, depth)), span * 0.34 * spanScale, -depth * 0.34 + offset, span * 0.49 * spanScale);
                ctx.stroke();
                ctx.restore();
            };

            const drawImpactRidge = () => {
                ctx.save();
                ctx.globalAlpha = clamp01(alphaBase * (0.46 + absorbBoost * 0.26));
                ctx.strokeStyle = palette.gradientHit || palette.ray || palette.stroke;
                ctx.lineWidth = Math.max(1.4, (options.lineWidth || 2.4) * 0.36 * lineBoost);
                ctx.beginPath();
                ctx.moveTo(-depth * 0.30, -span * 0.36);
                ctx.bezierCurveTo(depth * 0.34, -span * 0.26, depth * 0.76, -span * 0.08, depth * 0.86, 0);
                ctx.bezierCurveTo(depth * 0.76, span * 0.08, depth * 0.34, span * 0.26, -depth * 0.30, span * 0.36);
                ctx.stroke();
                ctx.restore();
            };

            const drawImpactCore = () => {
                if (style !== 'shield' && style !== 'phase') return;
                ctx.save();
                ctx.globalAlpha = clamp01(alphaBase * (perfLevel === 'low' ? 0.46 : 0.58));
                ctx.strokeStyle = palette.gradientHit || palette.ray || palette.stroke;
                ctx.lineWidth = Math.max(1.5, (options.lineWidth || 2.4) * 0.40 * lineBoost);
                ctx.shadowBlur = shadow((options.shadow || 10) * 0.28);
                ctx.shadowColor = palette.glow || palette.stroke;
                ctx.beginPath();
                ctx.moveTo(-depth * 0.20, -span * 0.26);
                ctx.quadraticCurveTo(depth * 0.48, -span * 0.18, depth * 1.02, 0);
                ctx.quadraticCurveTo(depth * 0.48, span * 0.18, -depth * 0.20, span * 0.26);
                ctx.stroke();
                if (perfLevel !== 'low') {
                    ctx.globalAlpha = clamp01(alphaBase * 0.28);
                    ctx.strokeStyle = palette.gradientCore || palette.stroke;
                    ctx.lineWidth = Math.max(1.0, (options.lineWidth || 2.4) * 0.20 * lineBoost);
                    ctx.beginPath();
                    ctx.moveTo(-depth * 0.08, -span * 0.15);
                    ctx.quadraticCurveTo(depth * 0.42, -span * 0.08, depth * 0.74, 0);
                    ctx.quadraticCurveTo(depth * 0.42, span * 0.08, -depth * 0.08, span * 0.15);
                    ctx.stroke();
                }
                ctx.restore();
            };

            // @perf-impact: Defense shield membranes use 2 cached transparent PNG drawImage calls on low and 3 on medium/high; no particles or persistent objects.
            const drawShieldMembraneAsset = () => {
                if (!hasShieldMembraneAsset) return false;
                const progress = clamp01(options.progress || 0);
                const lifeEase = Math.sin(progress * Math.PI);
                let drew = false;

                for (let i = 0; i < shieldMembraneRecords.length; i++) {
                    const { layer, record } = shieldMembraneRecords[i];
                    const source = record.sourceRect || {
                        x: 0,
                        y: 0,
                        w: record.img.naturalWidth || record.img.width || 1,
                        h: record.img.naturalHeight || record.img.height || 1,
                    };
                    if (!source.w || !source.h) continue;

                    const wave = Math.sin(progress * Math.PI * 2 * layer.wave + layer.phase);
                    const slide = (progress - 0.5) * layer.slide + wave * 0.010;
                    const membraneHeightMult = style === 'phase' ? 1.12 : style === 'radiant' ? 1.18 : 1.16;
                    const membraneHeight = span
                        * membraneHeightMult
                        * (1 + absorbBoost * 0.04)
                        * layer.scale
                        * (1 + breakProgress * (0.055 + i * 0.018))
                        * (1 + layer.pulse * lifeEase * wave);
                    const membraneWidth = Math.max(
                        depth * 1.06,
                        Math.min(span * 0.86, membraneHeight * (source.w / source.h))
                    );
                    const drawX = -membraneWidth * 0.48 - depth * 0.08 + depth * (layer.xBase + slide + breakProgress * (0.035 + i * 0.014));
                    const drawY = -membraneHeight * 0.50
                        + span * layer.yAmp * Math.sin(progress * Math.PI * 2.4 + layer.phase)
                        + span * breakProgress * (i - 1) * 0.014;
                    const centerX = drawX + membraneWidth * 0.50;
                    const centerY = drawY + membraneHeight * 0.50;

                    ctx.save();
                    ctx.translate(centerX, centerY);
                    ctx.rotate(layer.rotate * 0.55 * lifeEase * Math.sin(progress * Math.PI * 2 + layer.phase));
                    ctx.scale(layer.flipX === false ? 1 : -1, 1);
                    ctx.globalAlpha = clamp01(alphaBase * layer.alpha * (perfLevel === 'low' ? 0.86 : 1) * (0.94 + lifeEase * 0.06) * (fx.break ? 0.92 : 1));
                    ctx.globalCompositeOperation = perfLevel !== 'low' && layer.blend === 'screen' ? 'screen' : 'source-over';
                    ctx.shadowBlur = shadow((options.shadow || 10) * (0.16 + i * 0.06));
                    ctx.shadowColor = palette.glow || palette.stroke;
                    try {
                        ctx.drawImage(
                            record.img,
                            source.x,
                            source.y,
                            source.w,
                            source.h,
                            -membraneWidth / 2,
                            -membraneHeight / 2,
                            membraneWidth,
                            membraneHeight
                        );
                        drew = true;
                    } catch (err) {
                        ctx.restore();
                        return drew;
                    }
                    ctx.restore();
                }
                return drew;
            };

            const drawOvershieldEcho = () => {
                if (style !== 'shield' && style !== 'phase') return;
                const echoScale = style === 'phase' ? 1.17 : 1.22;
                const echoAlpha = perfLevel === 'low'
                    ? 0.52
                    : (style === 'phase' ? 0.60 : 0.66) + absorbBoost * 0.10;
                const diffractionColors = palette.diffraction || [
                    'rgba(125, 211, 252, 0.56)',
                    'rgba(216, 180, 254, 0.42)',
                    'rgba(253, 224, 71, 0.34)'
                ];
                ctx.save();
                ctx.globalAlpha = clamp01(alphaBase * echoAlpha);
                ctx.strokeStyle = palette.bubbleRim || palette.ray || palette.stroke;
                ctx.lineWidth = Math.max(1.8, (options.lineWidth || 2.4) * 0.34 * lineBoost);
                ctx.shadowBlur = shadow((options.shadow || 10) * 0.30);
                ctx.shadowColor = palette.glow || palette.stroke;
                traceEnergyCurtain(-depth * 0.04, echoScale, echoScale);
                ctx.stroke();

                if (perfLevel !== 'low') {
                    const filmGradient = ctx.createLinearGradient(-depth * 0.64, -span * 0.48, depth * 0.94, span * 0.40);
                    filmGradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
                    filmGradient.addColorStop(0.22, palette.bubbleFilmA || 'rgba(186, 230, 253, 0.16)');
                    filmGradient.addColorStop(0.48, palette.bubbleFilmB || 'rgba(221, 214, 254, 0.12)');
                    filmGradient.addColorStop(0.70, palette.bubbleFilmC || 'rgba(254, 240, 138, 0.10)');
                    filmGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.globalAlpha = clamp01(alphaBase * (0.48 + absorbBoost * 0.12));
                    ctx.fillStyle = filmGradient;
                    traceEnergyCurtain(-depth * 0.08, echoScale * 1.08, echoScale * 1.10);
                    ctx.fill();

                    ctx.globalCompositeOperation = 'screen';
                    for (let i = 0; i < diffractionColors.length; i++) {
                        const t = diffractionColors.length === 1 ? 0.5 : i / (diffractionColors.length - 1);
                        const yOffset = (t - 0.5) * span * 0.050;
                        const xOffset = -depth * (0.10 + i * 0.010);
                        ctx.globalAlpha = clamp01(alphaBase * (0.25 - i * 0.025 + absorbBoost * 0.06));
                        ctx.strokeStyle = diffractionColors[i];
                        ctx.lineWidth = Math.max(0.8, (options.lineWidth || 2.4) * (0.15 - i * 0.014) * lineBoost);
                        ctx.shadowColor = diffractionColors[i];
                        ctx.shadowBlur = shadow((options.shadow || 10) * (0.18 - i * 0.025));
                        ctx.beginPath();
                        ctx.moveTo(xOffset - depth * 0.34, yOffset - span * 0.48 * echoScale);
                        ctx.quadraticCurveTo(depth * 0.40, yOffset - span * (0.35 + i * 0.012) * echoScale, depth * (0.78 + i * 0.025), yOffset);
                        ctx.quadraticCurveTo(depth * 0.40, yOffset + span * (0.35 + i * 0.012) * echoScale, xOffset - depth * 0.34, yOffset + span * 0.48 * echoScale);
                        ctx.stroke();
                    }

                    ctx.globalCompositeOperation = 'source-over';
                    ctx.globalAlpha = clamp01(alphaBase * (0.40 + absorbBoost * 0.10));
                    ctx.strokeStyle = palette.bubbleHighlight || 'rgba(248, 250, 252, 0.72)';
                    ctx.lineWidth = Math.max(1.0, (options.lineWidth || 2.4) * 0.16 * lineBoost);
                    const causticCount = 2;
                    for (let i = 0; i < causticCount; i++) {
                        const y = (i === 0 ? -0.22 : 0.23) * span * echoScale;
                        const lift = (i === 0 ? -1 : 1) * span * 0.08;
                        ctx.beginPath();
                        ctx.moveTo(-depth * 0.22, y);
                        ctx.quadraticCurveTo(depth * 0.20, y + lift, depth * 0.56, y * 0.50);
                        ctx.stroke();
                    }
                }
                ctx.restore();
            };

            drawShieldMembraneAsset();
            if (usesMembraneAsset) {
                ctx.restore();
                return;
            }

            drawEnergyCurtain(style === 'energy' ? 0.50 : style === 'shell' ? 0.32 : style === 'phase' ? 0.44 : style === 'living' ? 0.36 : 0.40);
            drawImpactRidge();
            drawImpactCore();
            drawOvershieldEcho();

            if (style === 'radiant') {
                const colors = palette.colors || [palette.stroke];
                const waveCount = perfLevel === 'low' ? 3 : 4;
                for (let i = 0; i < waveCount; i++) {
                    drawWavefront(i * depth * 0.16, 1 - i * 0.08, 0.98 - i * 0.15, colors[i % colors.length], 0.94 - i * 0.07);
                }
            } else if (style === 'phase') {
                drawWavefront(-depth * 0.12, 1.08, 0.90, palette.stroke, 1.05);
                drawWavefront(depth * 0.12, 0.90, 0.72, palette.phase || palette.ray || palette.stroke, 0.82);
                drawWavefront(depth * 0.30, 0.72, 0.50, palette.ray || palette.stroke, 0.56);
                if (perfLevel !== 'low') {
                    drawWavefront(depth * 0.46, 0.56, 0.32, palette.pressure || palette.stroke, 0.40);
                }
            } else if (style === 'shell') {
                drawWavefront(-depth * 0.05, 0.96, 0.90, palette.stroke, 1.30);
                drawWavefront(depth * 0.10, 0.74, 0.58, palette.pressure || palette.stroke, 0.78);
                if (perfLevel !== 'low') {
                    drawWavefront(depth * 0.28, 0.58, 0.36, palette.ray || palette.stroke, 0.44);
                }
            } else if (style === 'living') {
                drawWavefront(-depth * 0.04, 1.03, 0.92, palette.stroke, 1.10);
                drawWavefront(depth * 0.12, 0.86, 0.70, palette.pressure || palette.stroke, 0.72);
                drawWavefront(depth * 0.26, 0.68, 0.48, palette.ray || palette.stroke, 0.54);
                if (perfLevel !== 'low') {
                    drawWavefront(depth * 0.40, 0.50, 0.28, palette.membrane || palette.gradientCore || palette.stroke, 0.34);
                }
            } else {
                drawWavefront(0, 1, 0.98, palette.stroke, style === 'energy' ? 1.28 : 1.08);
                drawWavefront(depth * 0.18, 0.84, 0.64, palette.ray || palette.stroke, 0.68);
                if (perfLevel !== 'low') {
                    drawWavefront(depth * 0.34, 0.66, 0.40, palette.pressure || palette.stroke, 0.46);
                }
            }

            if (style === 'ward') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.78;
                ctx.strokeStyle = palette.ray || palette.stroke;
                ctx.lineWidth = Math.max(1.1, (options.lineWidth || 2.4) * 0.38 * lineBoost);
                for (let i = -1; i <= 1; i++) {
                    const y = i * span * 0.18;
                    ctx.beginPath();
                    ctx.moveTo(-depth * 0.40, y - span * 0.10);
                    ctx.quadraticCurveTo(depth * 0.20, y, depth * 0.76, y + span * 0.12);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'energy') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.72;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1.3, (options.lineWidth || 2.4) * 0.46 * lineBoost);
                for (let i = -1; i <= 1; i++) {
                    const y = i * span * 0.16;
                    ctx.beginPath();
                    ctx.moveTo(-depth * 0.18, y);
                    ctx.quadraticCurveTo(depth * 0.20, y * 0.86, depth * 0.52, y * 0.70);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'living') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.76;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1.1, (options.lineWidth || 2.4) * 0.38 * lineBoost);
                const veinCount = perfLevel === 'low' ? 4 : 7;
                for (let i = 0; i < veinCount; i++) {
                    const t = veinCount === 1 ? 0.5 : i / (veinCount - 1);
                    const y = -span * 0.36 + span * 0.72 * t;
                    const weave = Math.sin((t * Math.PI * 2) + alphaBase * Math.PI) * span * 0.045;
                    ctx.beginPath();
                    ctx.moveTo(-depth * 0.34, y + weave * 0.45);
                    ctx.bezierCurveTo(-depth * 0.02, y - span * 0.10 + weave, depth * 0.12, y + span * 0.09 - weave, depth * 0.46, y * 0.72);
                    ctx.stroke();
                }
                ctx.globalAlpha = alphaBase * (perfLevel === 'low' ? 0.38 : 0.56);
                ctx.fillStyle = palette.membrane || palette.pressure || palette.stroke;
                const nodeCount = perfLevel === 'low' ? 2 : 4;
                for (let i = 0; i < nodeCount; i++) {
                    const t = (i + 0.5) / nodeCount;
                    const x = -depth * 0.12 + depth * 0.38 * (i % 2);
                    const y = -span * 0.30 + span * 0.60 * t;
                    ctx.beginPath();
                    ctx.ellipse(x, y, Math.max(1.6, depth * 0.055), Math.max(1.1, span * 0.025), 0.25, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            } else if (style === 'phase') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.62;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1, (options.lineWidth || 2.4) * 0.30 * lineBoost);
                ctx.setLineDash([Math.max(3, depth * 0.16), Math.max(4, depth * 0.18)]);
                for (let i = -1; i <= 1; i++) {
                    const y = i * span * 0.19;
                    ctx.beginPath();
                    ctx.moveTo(-depth * 0.42, y - span * 0.06);
                    ctx.quadraticCurveTo(depth * 0.18, y, depth * 0.70, y + span * 0.06);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'shell') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.70;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1.2, (options.lineWidth || 2.4) * 0.36 * lineBoost);
                for (let i = -1; i <= 1; i++) {
                    const y = i * span * 0.16;
                    ctx.beginPath();
                    ctx.moveTo(-depth * 0.20, y - span * 0.045);
                    ctx.lineTo(depth * 0.10, y);
                    ctx.lineTo(-depth * 0.14, y + span * 0.045);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'shield') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.68;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1, (options.lineWidth || 2.4) * 0.30 * lineBoost);
                for (let i = -2; i <= 2; i++) {
                    const y = i * span * 0.12;
                    ctx.beginPath();
                    ctx.moveTo(depth * 0.02, y - span * 0.035);
                    ctx.quadraticCurveTo(depth * 0.22, y, depth * 0.02, y + span * 0.035);
                    ctx.stroke();
                }
                ctx.restore();
            }

            const rayCount = options.rayCount || (perfLevel === 'low' ? 3 : 6);
            const raySpread = span * 0.78;
            ctx.save();
            ctx.globalAlpha = alphaBase * (options.rayAlpha || 0.82);
            ctx.strokeStyle = palette.ray || palette.stroke;
            ctx.lineWidth = Math.max(1.25, (options.lineWidth || 2.4) * 0.45 * lineBoost);
            ctx.shadowBlur = shadow((options.shadow || 10) * 0.65);
            for (let i = 0; i < rayCount; i++) {
                const t = rayCount === 1 ? 0.5 : i / (rayCount - 1);
                const y = -raySpread * 0.5 + raySpread * t;
                const bend = (t - 0.5) * span * 0.10;
                ctx.beginPath();
                ctx.moveTo(depth * 0.58, y * 0.78);
                ctx.quadraticCurveTo(depth * 1.02, y + bend * 0.55, depth * 1.42, y + bend * 1.20);
                ctx.stroke();
            }
            ctx.restore();

            ctx.save();
            ctx.globalAlpha = alphaBase * 0.52;
            ctx.strokeStyle = palette.pressure || palette.stroke;
            ctx.lineWidth = Math.max(1.1, (options.lineWidth || 2.4) * 0.34 * lineBoost);
            ctx.setLineDash([Math.max(4, depth * 0.20), Math.max(3, depth * 0.12)]);
            for (let i = -1; i <= 1; i++) {
                const y = i * span * 0.19;
                ctx.beginPath();
                ctx.moveTo(-depth * 0.66, y);
                ctx.quadraticCurveTo(-depth * 0.34, y * 0.90, -depth * 0.08, y * 0.64);
                ctx.stroke();
            }
            ctx.restore();
            ctx.restore();
        };

        const drawFrontPlate = (alpha, palette, options = {}) => {
            const style = options.style || 'shield';
            const alphaBase = clamp01(alpha);
            ctx.save();
            ctx.shadowBlur = shadow(options.shadow || 10);
            ctx.shadowColor = palette.glow || palette.stroke;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            const rx = w * (style === 'energy' ? 0.64 : style === 'shell' ? 0.56 : 0.60);
            const ry = h * (style === 'energy' ? 0.58 : style === 'shell' ? 0.56 : 0.62);
            ctx.globalAlpha = alphaBase * 0.34;
            ctx.fillStyle = palette.fill;
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();

            const colors = style === 'radiant' ? (palette.colors || [palette.stroke]) : [palette.stroke, palette.ray || palette.stroke, palette.phase || palette.stroke];
            const ringCount = style === 'radiant' || style === 'phase' ? 3 : 2;
            for (let i = 0; i < ringCount; i++) {
                ctx.globalAlpha = alphaBase * (0.92 - i * 0.18);
                ctx.strokeStyle = colors[i % colors.length];
                ctx.lineWidth = Math.max(1.3, (options.lineWidth || 2.2) * (0.84 - i * 0.12));
                ctx.beginPath();
                ctx.ellipse(0, 0, rx + i * 5, ry + i * 4, i % 2 ? 0.10 : -0.08, 0, Math.PI * 2);
                ctx.stroke();
            }

            ctx.save();
            ctx.globalAlpha = alphaBase * 0.62;
            ctx.strokeStyle = palette.ray || palette.stroke;
            ctx.lineWidth = Math.max(1, (options.lineWidth || 2.2) * 0.34);
            const frontWaveCount = perfLevel === 'low' ? 2 : 3;
            for (let i = 0; i < frontWaveCount; i++) {
                const y = (i - (frontWaveCount - 1) / 2) * ry * 0.34;
                ctx.beginPath();
                ctx.moveTo(-rx * 0.68, y);
                ctx.quadraticCurveTo(0, y - ry * 0.16 * (i % 2 ? -1 : 1), rx * 0.68, y);
                ctx.stroke();
            }
            ctx.restore();

            if (style === 'ward') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.64;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1, (options.lineWidth || 2.2) * 0.32);
                for (let i = -1; i <= 1; i++) {
                    ctx.beginPath();
                    ctx.moveTo(-rx * 0.46, i * ry * 0.23 - ry * 0.12);
                    ctx.quadraticCurveTo(0, i * ry * 0.23, rx * 0.46, i * ry * 0.23 + ry * 0.12);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'energy') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.74;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1.2, (options.lineWidth || 2.2) * 0.42);
                for (let i = -1; i <= 1; i++) {
                    const y = i * ry * 0.20;
                    ctx.beginPath();
                    ctx.moveTo(-rx * 0.42, y);
                    ctx.quadraticCurveTo(0, y * 0.72, rx * 0.42, y);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'living') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.64;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1.1, (options.lineWidth || 2.2) * 0.34);
                const ribCount = perfLevel === 'low' ? 4 : 6;
                for (let i = 0; i < ribCount; i++) {
                    const angle = -Math.PI * 0.76 + i * (Math.PI * 1.52 / Math.max(1, ribCount - 1));
                    const curl = (i % 2 ? 1 : -1) * 0.13;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(angle) * rx * 0.24, Math.sin(angle) * ry * 0.24);
                    ctx.quadraticCurveTo(
                        Math.cos(angle + curl) * rx * 0.50,
                        Math.sin(angle + curl) * ry * 0.46,
                        Math.cos(angle) * rx * 0.82,
                        Math.sin(angle) * ry * 0.78
                    );
                    ctx.stroke();
                }
                ctx.globalAlpha = alphaBase * (perfLevel === 'low' ? 0.30 : 0.46);
                ctx.fillStyle = palette.membrane || palette.pressure || palette.stroke;
                const budCount = perfLevel === 'low' ? 3 : 5;
                for (let i = 0; i < budCount; i++) {
                    const angle = -Math.PI * 0.62 + i * (Math.PI * 1.24 / Math.max(1, budCount - 1));
                    ctx.beginPath();
                    ctx.ellipse(
                        Math.cos(angle) * rx * 0.52,
                        Math.sin(angle) * ry * 0.52,
                        Math.max(1.5, rx * 0.035),
                        Math.max(1.0, ry * 0.022),
                        angle,
                        0,
                        Math.PI * 2
                    );
                    ctx.fill();
                }
                ctx.restore();
            } else if (style === 'phase') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.58;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1, (options.lineWidth || 2.2) * 0.30);
                ctx.setLineDash([Math.max(4, rx * 0.10), Math.max(4, rx * 0.08)]);
                for (let i = -1; i <= 1; i++) {
                    const y = i * ry * 0.24;
                    ctx.beginPath();
                    ctx.moveTo(-rx * 0.60, y - ry * 0.06);
                    ctx.quadraticCurveTo(0, y, rx * 0.60, y + ry * 0.06);
                    ctx.stroke();
                }
                ctx.restore();
            } else if (style === 'shell') {
                ctx.save();
                ctx.globalAlpha = alphaBase * 0.68;
                ctx.strokeStyle = palette.pressure || palette.stroke;
                ctx.lineWidth = Math.max(1.2, (options.lineWidth || 2.2) * 0.34);
                for (let i = 0; i < 5; i++) {
                    const angle = -Math.PI * 0.74 + i * Math.PI * 0.37;
                    const x = Math.cos(angle) * rx * 0.70;
                    const y = Math.sin(angle) * ry * 0.70;
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x * 0.82, y * 0.82);
                    ctx.lineTo(x * 0.96, y * 0.58);
                    ctx.stroke();
                }
                ctx.restore();
            }
            ctx.restore();
        };

        const drawDefensePlate = (kind, timer, duration, palette, options = {}) => {
            if (timer <= 0) return;
            const timerRatio = clamp01(timer / duration);
            const alpha = timerRatio * (options.alpha || 1);
            const fx = this._getDefenseImpactFx(kind, duration);
            const plateOptions = { ...options, progress: 1 - timerRatio };
            ctx.save();
            ctx.globalAlpha = alpha;
            if (fx.mode === 'directional') {
                drawDirectionalPlate(fx, alpha, palette, plateOptions);
            } else {
                drawFrontPlate(alpha, palette, plateOptions);
            }
            ctx.restore();
        };

        const drawBreakCuts = (kind, timer, duration, color, count = 5) => {
            if (timer <= 0) return;
            const alpha = clamp01(timer / duration);
            const fx = this._getDefenseImpactFx(kind, duration);
            const sideAngle = fx.mode === 'directional' && Number.isFinite(fx.sideAngle) ? fx.sideAngle : 0;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.8;
            ctx.shadowBlur = shadow(8);
            ctx.shadowColor = color;
            if (fx.mode === 'directional') {
                ctx.rotate(sideAngle);
                ctx.translate(w / 2 + Math.max(w, h) * 0.08, 0);
                for (let i = 0; i < count; i++) {
                    const y = -edgeSpan * 0.38 + i * (edgeSpan * 0.76 / Math.max(1, count - 1));
                    ctx.beginPath();
                    if (kind === 'livingArmor') {
                        const split = (i % 2 ? 1 : -1) * edgeSpan * 0.035;
                        ctx.moveTo(-edgeDepth * 0.34, y);
                        ctx.quadraticCurveTo(-edgeDepth * 0.02, y + split, edgeDepth * 0.22, y + edgeSpan * 0.055);
                        ctx.quadraticCurveTo(edgeDepth * 0.05, y + edgeSpan * 0.10 + split, edgeDepth * 0.34, y + edgeSpan * 0.18);
                    } else {
                        ctx.moveTo(-edgeDepth * 0.24, y);
                        ctx.lineTo(edgeDepth * 0.22, y + edgeSpan * 0.055);
                        ctx.lineTo(edgeDepth * 0.02, y + edgeSpan * 0.14);
                    }
                    ctx.stroke();
                }
            } else {
                for (let i = 0; i < count; i++) {
                    const x = -w * 0.38 + i * (w * 0.76 / Math.max(1, count - 1));
                    const y = -h * 0.48 + (i % 2) * h * 0.18;
                    ctx.beginPath();
                    if (kind === 'livingArmor') {
                        ctx.moveTo(x, y);
                        ctx.quadraticCurveTo(x + w * 0.10, y + h * 0.08, x + w * 0.04, y + h * 0.18);
                        ctx.quadraticCurveTo(x + w * 0.16, y + h * 0.24, x + w * 0.08, y + h * 0.33);
                    } else {
                        ctx.moveTo(x, y);
                        ctx.lineTo(x + w * 0.08, y + h * 0.12);
                        ctx.lineTo(x + w * 0.02, y + h * 0.25);
                    }
                    ctx.stroke();
                }
            }
            ctx.restore();
        };

        // @section:defense_fx_type_dispatch - 各防御层样式分发
        // @perf-impact: Shield/phase/radiant/living armor impacts use cached PNG membrane draws; other defense cuts remain short-lived Canvas strokes. No particles or persistent objects.
        drawDefensePlate('shield', Math.max(this.shieldHitTimer, this._shieldBreakTimer), this._shieldBreakTimer > 0 ? DEFENSE_CONTACT_TIMING.shield.break : DEFENSE_CONTACT_TIMING.shield.block, {
            stroke: 'rgba(147, 197, 253, 0.98)',
            fill: 'rgba(186, 230, 253, 0.18)',
            glow: '#7dd3fc',
            ray: 'rgba(226, 246, 255, 0.88)',
            pressure: 'rgba(125, 211, 252, 0.70)',
            gradientHit: 'rgba(255, 255, 255, 0.88)',
            gradientCore: 'rgba(186, 230, 253, 0.62)',
            gradientTail: 'rgba(96, 165, 250, 0.08)',
            bubbleRim: 'rgba(226, 246, 255, 0.82)',
            bubbleHighlight: 'rgba(255, 255, 255, 0.66)',
            bubbleFilmA: 'rgba(125, 211, 252, 0.18)',
            bubbleFilmB: 'rgba(216, 180, 254, 0.13)',
            bubbleFilmC: 'rgba(254, 240, 138, 0.10)',
            diffraction: ['rgba(125, 211, 252, 0.52)', 'rgba(216, 180, 254, 0.40)', 'rgba(253, 224, 71, 0.30)']
        }, { style: 'shield', shadow: this._shieldBreakTimer > 0 ? 15 : 13, lineWidth: 4.4, alpha: 1.0, rayAlpha: 0.72, gradientAlpha: 0.42, depthMult: this._shieldBreakTimer > 0 ? 1.18 : 1.14, spanMult: this._shieldBreakTimer > 0 ? 1.12 : 1.10, rayCount: perfLevel === 'low' ? 3 : 5, maxAbsorbBoost: 0.34, absorbDivisor: 120 });

        drawDefensePlate('phaseShield', Math.max(this._phaseShieldBlockTimer, this._phaseShieldBreakTimer), this._phaseShieldBreakTimer > 0 ? DEFENSE_CONTACT_TIMING.phaseShield.break : DEFENSE_CONTACT_TIMING.phaseShield.block, {
            stroke: 'rgba(165, 180, 252, 0.96)',
            fill: 'rgba(99, 102, 241, 0.16)',
            glow: '#818cf8',
            ray: 'rgba(224, 231, 255, 0.92)',
            phase: 'rgba(196, 181, 253, 0.90)',
            pressure: 'rgba(129, 140, 248, 0.88)',
            gradientHit: 'rgba(238, 242, 255, 0.86)',
            gradientCore: 'rgba(165, 180, 252, 0.76)',
            gradientTail: 'rgba(109, 40, 217, 0.12)'
        }, { style: 'phase', shadow: this._phaseShieldBreakTimer > 0 ? 15 : 13, lineWidth: this._phaseShieldBreakTimer > 0 ? 4.0 : 3.6, alpha: 1.0, rayAlpha: 0.74, gradientAlpha: 0.44, depthMult: this._phaseShieldBreakTimer > 0 ? 1.17 : 1.13, spanMult: this._phaseShieldBreakTimer > 0 ? 1.10 : 1.08, rayCount: perfLevel === 'low' ? 3 : 5, maxAbsorbBoost: 0.30, absorbDivisor: 125 });

        drawDefensePlate('ward', Math.max(this._wardBlockTimer, this._wardBreakTimer), this._wardBreakTimer > 0 ? DEFENSE_CONTACT_TIMING.ward.break : DEFENSE_CONTACT_TIMING.ward.block, {
            stroke: 'rgba(103, 232, 249, 0.98)',
            fill: 'rgba(14, 165, 233, 0.18)',
            glow: '#22d3ee',
            ray: 'rgba(207, 250, 254, 0.96)',
            pressure: 'rgba(34, 211, 238, 0.88)',
            gradientHit: 'rgba(236, 254, 255, 0.88)',
            gradientCore: 'rgba(103, 232, 249, 0.80)',
            gradientTail: 'rgba(8, 145, 178, 0.12)'
        }, { style: 'ward', shadow: this._wardBreakTimer > 0 ? 18 : 14, lineWidth: this._wardBreakTimer > 0 ? 4.1 : 3.4, alpha: 1.0, rayAlpha: 0.96, gradientAlpha: 0.50, depthMult: 1.10, spanMult: 1.10 });
        drawBreakCuts('ward', this._wardBreakTimer, DEFENSE_CONTACT_TIMING.ward.break, 'rgba(103, 232, 249, 0.9)', 4);

        drawDefensePlate('radiantAegis', Math.max(this._radiantAegisPulseTimer, this._radiantAegisBreakTimer), this._radiantAegisBreakTimer > 0 ? DEFENSE_CONTACT_TIMING.radiantAegis.break : DEFENSE_CONTACT_TIMING.radiantAegis.block, {
            stroke: 'rgba(165, 243, 252, 0.95)',
            fill: 'rgba(167, 139, 250, 0.15)',
            glow: this._radiantAegisBreakTimer > 0 ? '#f0abfc' : '#67e8f9',
            colors: ['#67e8f9', '#a78bfa', '#f0abfc', '#fef08a'],
            ray: 'rgba(240, 249, 255, 0.92)',
            pressure: 'rgba(192, 132, 252, 0.86)',
            gradientHit: 'rgba(240, 249, 255, 0.88)',
            gradientCore: this._radiantAegisBreakTimer > 0 ? 'rgba(240, 171, 252, 0.78)' : 'rgba(103, 232, 249, 0.78)',
            gradientTail: 'rgba(167, 139, 250, 0.14)'
        }, { style: 'radiant', shadow: this._radiantAegisBreakTimer > 0 ? 17 : 15, lineWidth: this._radiantAegisBreakTimer > 0 ? 4.2 : 3.5, alpha: 1.0, rayAlpha: 0.96, gradientAlpha: 0.52, depthMult: this._radiantAegisBreakTimer > 0 ? 1.20 : 1.16, spanMult: this._radiantAegisBreakTimer > 0 ? 1.13 : 1.10 });

        drawDefensePlate('energyArmor', this._energyArmorBlockTimer, DEFENSE_CONTACT_TIMING.energyArmor.block, {
            stroke: 'rgba(251, 191, 36, 0.94)',
            fill: 'rgba(251, 191, 36, 0.18)',
            glow: '#facc15',
            ray: 'rgba(254, 240, 138, 0.94)',
            pressure: 'rgba(245, 158, 11, 0.88)',
            gradientHit: 'rgba(255, 251, 235, 0.88)',
            gradientCore: 'rgba(251, 191, 36, 0.78)',
            gradientTail: 'rgba(217, 119, 6, 0.14)'
        }, { style: 'energy', shadow: 16, lineWidth: 3.9, alpha: 1.0, rayAlpha: 0.94, gradientAlpha: 0.50, depthMult: 1.22, spanMult: 1.12 });

        drawDefensePlate('livingArmor', Math.max(this._livingArmorHitTimer, this._livingArmorBreakTimer), this._livingArmorBreakTimer > 0 ? DEFENSE_CONTACT_TIMING.livingArmor.break : DEFENSE_CONTACT_TIMING.livingArmor.block, {
            stroke: 'rgba(190, 242, 100, 0.92)',
            fill: 'rgba(132, 204, 22, 0.16)',
            glow: '#bef264',
            ray: 'rgba(236, 252, 203, 0.90)',
            pressure: 'rgba(163, 230, 53, 0.84)',
            gradientHit: 'rgba(247, 254, 231, 0.84)',
            gradientCore: 'rgba(190, 242, 100, 0.72)',
            gradientTail: 'rgba(101, 163, 13, 0.12)'
        }, { style: 'living', shadow: this._livingArmorBreakTimer > 0 ? 15 : 13, lineWidth: this._livingArmorBreakTimer > 0 ? 3.8 : 3.4, alpha: 0.98, rayAlpha: 0.88, gradientAlpha: 0.46, depthMult: this._livingArmorBreakTimer > 0 ? 1.12 : 1.04, spanMult: 1.08 });

        drawDefensePlate('lowDamageImmune', this._lowDamageImmuneBlockTimer, DEFENSE_CONTACT_TIMING.lowDamageImmune.block, {
            stroke: 'rgba(203, 213, 225, 0.94)',
            fill: 'rgba(71, 85, 105, 0.18)',
            glow: '#cbd5e1',
            ray: 'rgba(241, 245, 249, 0.82)',
            pressure: 'rgba(148, 163, 184, 0.88)',
            gradientHit: 'rgba(248, 250, 252, 0.74)',
            gradientCore: 'rgba(203, 213, 225, 0.62)',
            gradientTail: 'rgba(71, 85, 105, 0.12)'
        }, { style: 'shell', shadow: 11, lineWidth: 3.9, alpha: 0.94, rayAlpha: 0.66, gradientAlpha: 0.36, depthMult: 0.94, spanMult: 0.94, rayCount: perfLevel === 'low' ? 2 : 4 });

        this._drawShieldAssimilationFeedback(ctx, w, h, r, perfLevel);
    }

    // @perf-impact: 流彩扩盾目标侧短反馈；high/medium 使用一次线性渐变和 _sb 门控发光，low 降级为平面线条，不新增粒子或持久对象。
    _drawShieldAssimilationFeedback(ctx, w, h, r, perfLevel = 'high') {
        const timer = this._shieldAssimilationTimer || 0;
        const duration = Math.max(1, this._shieldAssimilationDuration || 24);
        if (timer <= 0) return;

        const clamp01 = (value) => Math.max(0, Math.min(1, value));
        const progress = clamp01(1 - timer / duration);
        const life = Math.sin(progress * Math.PI);
        const alpha = clamp01(0.18 + life * 0.76);
        const dirX = Number.isFinite(this._shieldAssimilationFromX) ? this._shieldAssimilationFromX : 0;
        const dirY = Number.isFinite(this._shieldAssimilationFromY) ? this._shieldAssimilationFromY : -1;
        const angle = Math.atan2(dirY, dirX);
        const edge = Math.max(w, h) * (0.62 + progress * 0.10);
        const core = Math.max(8, Math.min(w, h) * 0.19);
        const stitchSpan = Math.max(14, Math.min(w, h) * 0.34);
        const shadow = perfLevel === 'low' ? 0 : 12;
        const ribbonCount = perfLevel === 'low' ? 2 : 3;

        ctx.save();
        ctx.rotate(angle);
        ctx.globalAlpha = alpha;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowBlur = _sb(shadow);
        ctx.shadowColor = '#67e8f9';
        if (perfLevel !== 'low') ctx.globalCompositeOperation = 'screen';

        const ribbonStroke = perfLevel === 'low'
            ? 'rgba(165, 243, 252, 0.82)'
            : (() => {
                const g = ctx.createLinearGradient(edge, 0, core * 0.28, 0);
                g.addColorStop(0, 'rgba(240, 171, 252, 0)');
                g.addColorStop(0.22, 'rgba(240, 171, 252, 0.74)');
                g.addColorStop(0.52, 'rgba(103, 232, 249, 0.88)');
                g.addColorStop(0.82, 'rgba(254, 240, 138, 0.62)');
                g.addColorStop(1, 'rgba(147, 197, 253, 0.08)');
                return g;
            })();

        for (let i = 0; i < ribbonCount; i++) {
            const lane = i - (ribbonCount - 1) / 2;
            const y = lane * stitchSpan * 0.24;
            const weave = Math.sin(progress * Math.PI * 2 + i * 1.7 + this.visualSeed * 4) * stitchSpan * 0.08;
            ctx.globalAlpha = alpha * (0.68 - i * 0.10);
            ctx.strokeStyle = ribbonStroke;
            ctx.lineWidth = Math.max(1.1, (perfLevel === 'low' ? 1.4 : 2.2) - i * 0.18);
            ctx.beginPath();
            ctx.moveTo(edge, y + weave);
            ctx.quadraticCurveTo(edge * 0.58, y * 0.45 - weave * 0.55, core * 1.15, y * 0.18);
            ctx.quadraticCurveTo(core * 0.62, y * 0.06, core * 0.16, 0);
            ctx.stroke();
        }

        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : 8);
        ctx.shadowColor = '#93c5fd';
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = 'rgba(191, 219, 254, 0.90)';
        ctx.lineWidth = Math.max(1.2, perfLevel === 'low' ? 1.4 : 2.0);
        ctx.beginPath();
        ctx.moveTo(0, -stitchSpan * 0.56);
        ctx.lineTo(core * 0.88, 0);
        ctx.lineTo(0, stitchSpan * 0.56);
        ctx.lineTo(-core * 0.62, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.globalAlpha = alpha * (perfLevel === 'low' ? 0.42 : 0.58);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
        ctx.lineWidth = Math.max(1.0, perfLevel === 'low' ? 1.0 : 1.35);
        const ribCount = perfLevel === 'low' ? 3 : 5;
        for (let i = 0; i < ribCount; i++) {
            const t = ribCount === 1 ? 0.5 : i / (ribCount - 1);
            const y = -stitchSpan * 0.36 + stitchSpan * 0.72 * t;
            ctx.beginPath();
            ctx.moveTo(-core * 0.42, y);
            ctx.quadraticCurveTo(0, y * 0.72, core * 0.48, y * 0.38);
            ctx.stroke();
        }
        ctx.restore();
    }

    // @perf-impact: 仅递减若干特效计时器，不分配对象；为护盾/偏折/跳越反馈提供统一生命周期。
    _tickVisualFxTimers(timeScale) {
        if (this.shieldHitTimer > 0) this.shieldHitTimer = Math.max(0, this.shieldHitTimer - timeScale);
        if (this._shieldBreakTimer > 0) this._shieldBreakTimer = Math.max(0, this._shieldBreakTimer - timeScale);
        if (this._wardBlockTimer > 0) this._wardBlockTimer = Math.max(0, this._wardBlockTimer - timeScale);
        if (this._wardBreakTimer > 0) this._wardBreakTimer = Math.max(0, this._wardBreakTimer - timeScale);
        if (this._radiantAegisPulseTimer > 0) this._radiantAegisPulseTimer = Math.max(0, this._radiantAegisPulseTimer - timeScale);
        if (this._radiantAegisBreakTimer > 0) this._radiantAegisBreakTimer = Math.max(0, this._radiantAegisBreakTimer - timeScale);
        if (this._shieldAssimilationTimer > 0) this._shieldAssimilationTimer = Math.max(0, this._shieldAssimilationTimer - timeScale);
        if (this._energyArmorBlockTimer > 0) this._energyArmorBlockTimer = Math.max(0, this._energyArmorBlockTimer - timeScale);
        if (this._phaseShieldBlockTimer > 0) this._phaseShieldBlockTimer = Math.max(0, this._phaseShieldBlockTimer - timeScale);
        if (this._phaseShieldBreakTimer > 0) this._phaseShieldBreakTimer = Math.max(0, this._phaseShieldBreakTimer - timeScale);
        if (this._lowDamageImmuneBlockTimer > 0) this._lowDamageImmuneBlockTimer = Math.max(0, this._lowDamageImmuneBlockTimer - timeScale);
        if (this._furnacePressurePulseTimer > 0) this._furnacePressurePulseTimer = Math.max(0, this._furnacePressurePulseTimer - timeScale);
        if (this._teslaShockTimer > 0) this._teslaShockTimer = Math.max(0, this._teslaShockTimer - timeScale);
        if (this._glaciesFrostSeamPulseTimer > 0) this._glaciesFrostSeamPulseTimer = Math.max(0, this._glaciesFrostSeamPulseTimer - timeScale);
        if (this._glaciesSeamPulseTimer > 0) this._glaciesSeamPulseTimer = Math.max(0, this._glaciesSeamPulseTimer - timeScale);
        if (this._viridisSporePulseTimer > 0) this._viridisSporePulseTimer = Math.max(0, this._viridisSporePulseTimer - timeScale);
        if (this._ouroborosOrbitPulseTimer > 0) this._ouroborosOrbitPulseTimer = Math.max(0, this._ouroborosOrbitPulseTimer - timeScale);
        if (this._ouroborosOrbitDisruptTimer > 0) this._ouroborosOrbitDisruptTimer = Math.max(0, this._ouroborosOrbitDisruptTimer - timeScale);
        if (this._armorSporeTrailTimer > 0) this._armorSporeTrailTimer = Math.max(0, this._armorSporeTrailTimer - timeScale);
        if (this._chimeraMawPulseTimer > 0) this._chimeraMawPulseTimer = Math.max(0, this._chimeraMawPulseTimer - timeScale);
        if (this._chimeraPullTimer > 0) this._chimeraPullTimer = Math.max(0, this._chimeraPullTimer - timeScale);
        if (this._chimeraPulledTimer > 0) this._chimeraPulledTimer = Math.max(0, this._chimeraPulledTimer - timeScale);
        if (this._jumpFxTimer > 0) this._jumpFxTimer = Math.max(0, this._jumpFxTimer - timeScale);
        if (this._livingArmorHitTimer > 0) this._livingArmorHitTimer = Math.max(0, this._livingArmorHitTimer - timeScale);
        if (this._livingArmorBreakTimer > 0) this._livingArmorBreakTimer = Math.max(0, this._livingArmorBreakTimer - timeScale);
        if (this._deflectShellTextTimer > 0) this._deflectShellTextTimer = Math.max(0, this._deflectShellTextTimer - timeScale);
        if (this._bossVulnerabilityBreakTimer > 0) this._bossVulnerabilityBreakTimer = Math.max(0, this._bossVulnerabilityBreakTimer - timeScale);
        if (this._bossVulnerabilityRecoverTimer > 0) this._bossVulnerabilityRecoverTimer = Math.max(0, this._bossVulnerabilityRecoverTimer - timeScale);
    }

    _startJumpFx(rows = 1, startY = this.dropTargetY, targetY = this.dropTargetY) {
        this._jumpFxDuration = 28;
        this._jumpFxTimer = this._jumpFxDuration;
        this._jumpFxRows = rows;
        this._jumpFxStartY = startY;
        this._jumpFxTargetY = targetY;
    }

    // @perf-impact: 遗物奖励金属框每帧绘制固定描边、角标和铆钉；high/medium 仅增加少量 shadowBlur 与 LinearGradient，low 关闭模糊但保留材质轮廓。
    _drawRelicMaterialFrame(ctx, w, h, r, options = {}) {
        const detail = options.detail !== false;
        const intensity = Math.max(0, Math.min(1, options.intensity ?? 0.45));
        const inset = Math.max(0, Math.min(Math.min(w, h) * 0.16, options.inset ?? 2));
        const fw = Math.max(12, w - inset * 2);
        const fh = Math.max(12, h - inset * 2);
        const outerR = Math.max(3, r - 4);
        const innerR = Math.max(2, outerR - 3);
        const frameLineWidth = Math.max(2.6, Math.min(4, Math.min(fw, fh) * 0.055));
        const trimLineWidth = Math.max(1.4, frameLineWidth * 0.58);
        const capLen = Math.min(18, Math.max(10, Math.min(fw, fh) * 0.28));
        const capThick = Math.max(3, Math.min(4, Math.min(fw, fh) * 0.08));

        const strokeFrame = (dx, dy, width, height, radius) => {
            ctx.beginPath();
            ctx.roundRect(-width / 2 + dx, -height / 2 + dy, width, height, radius);
            ctx.stroke();
        };

        const metalGrad = ctx.createLinearGradient(-fw / 2, -fh / 2, fw / 2, fh / 2);
        metalGrad.addColorStop(0, '#5b3707');
        metalGrad.addColorStop(0.18, '#d89b24');
        metalGrad.addColorStop(0.38, '#fff0a8');
        metalGrad.addColorStop(0.58, '#b87514');
        metalGrad.addColorStop(0.82, '#f6c453');
        metalGrad.addColorStop(1, '#4b2b05');

        const darkGold = '#513006';
        const lineGold = '#f7c948';
        const paleGold = '#fff3b0';
        const amber = '#b66b10';

        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        if (detail) {
            ctx.shadowColor = `rgba(250, 204, 21, ${0.18 + intensity * 0.16})`;
            ctx.shadowBlur = _sb(3 + intensity * 5);
        } else {
            ctx.shadowBlur = 0;
        }

        ctx.strokeStyle = 'rgba(36, 21, 3, 0.82)';
        ctx.lineWidth = frameLineWidth;
        strokeFrame(0, 0, fw, fh, outerR);

        ctx.shadowBlur = detail ? _sb(1 + intensity * 2) : 0;
        ctx.strokeStyle = metalGrad;
        ctx.lineWidth = trimLineWidth;
        strokeFrame(0, 0, fw, fh, outerR);

        ctx.shadowBlur = 0;
        ctx.strokeStyle = paleGold;
        ctx.lineWidth = 0.75;
        strokeFrame(0, 0, Math.max(6, fw - frameLineWidth * 1.6), Math.max(6, fh - frameLineWidth * 1.6), innerR);

        ctx.strokeStyle = 'rgba(78, 40, 4, 0.72)';
        ctx.lineWidth = 0.75;
        strokeFrame(0, 0, Math.max(6, fw + 2), Math.max(6, fh + 2), outerR + 1);

        const drawPlate = (x, y, width, height, radius = 2) => {
            const plateGrad = ctx.createLinearGradient(x, y, x + width, y + height);
            plateGrad.addColorStop(0, '#7b4709');
            plateGrad.addColorStop(0.33, '#f7c948');
            plateGrad.addColorStop(0.62, '#fff0a8');
            plateGrad.addColorStop(1, '#9a5a0a');

            ctx.fillStyle = plateGrad;
            ctx.strokeStyle = darkGold;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(x, y, width, height, radius);
            ctx.fill();
            ctx.stroke();

            if (detail) {
                ctx.strokeStyle = 'rgba(255, 246, 196, 0.72)';
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(x + 2, y + 1.4);
                ctx.lineTo(x + width - 2, y + 1.4);
                ctx.stroke();
            }
        };

        const drawRivet = (x, y, size = 2.1) => {
            const rivetGrad = ctx.createRadialGradient(x - size * 0.35, y - size * 0.45, 0, x, y, size * 1.45);
            rivetGrad.addColorStop(0, '#fff7c2');
            rivetGrad.addColorStop(0.45, lineGold);
            rivetGrad.addColorStop(1, amber);
            ctx.fillStyle = rivetGrad;
            ctx.strokeStyle = '#4a2a05';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.arc(x, y, size, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        };

        const drawCorner = (sx, sy) => {
            ctx.save();
            ctx.scale(sx, sy);
            const x = -fw / 2 + 1.5;
            const y = -fh / 2 + 1.5;
            drawPlate(x, y, capLen, capThick);
            drawPlate(x, y, capThick, capLen);
            drawRivet(x + capThick + 2.6, y + capThick + 2.6, 1.45);
            ctx.restore();
        };

        drawCorner(1, 1);
        drawCorner(-1, 1);
        drawCorner(1, -1);
        drawCorner(-1, -1);

        // Keep the top-center lane clear for the HP number; relic identity lives in corners and side rails.
        drawPlate(-fw / 2 + 2, -6, 4, 12, 2);
        drawPlate(fw / 2 - 6, -6, 4, 12, 2);
        drawRivet(-fw / 2 + 4, 0, 1.25);
        drawRivet(fw / 2 - 4, 0, 1.25);

        if (detail) {
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = 0.38 + intensity * 0.28;
            ctx.strokeStyle = 'rgba(255, 249, 196, 0.92)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-fw / 2 + 12, -fh / 2 + 2);
            ctx.lineTo(fw / 2 - 12, -fh / 2 + 2);
            ctx.moveTo(-fw / 2 + 2, -fh / 2 + 12);
            ctx.lineTo(-fw / 2 + 2, fh / 2 - 12);
            ctx.stroke();
        }

        ctx.restore();
    }

    playBurnTickEffect(game, dmg) {
        this.hitTimer = 15;
        this._hitFlashTimer = Math.max(0, CONFIG.enemyRender.hitFlashDuration || 0);
        for(let i=0; i<8; i++) game.spawn_createParticle(this.pos.x, this.pos.y, '#f97316', 'spark');
        for(let i=0; i<3; i++) game.spawn_createParticle(this.pos.x, this.pos.y, '#fb923c', 'ember');
        game.spawn_createFloatingText(this.pos.x, this.pos.y, `🔥-${dmg}`, '#fbbf24');
        audio.playEffect('burn_tick');
    }

    playScanFeedback() {
        this.scanFeedbackTimer = 1.0;
    }

    // [核心修改] 绘制方法：修复冰冻视觉过大和边缘粗糙问题
    // @section:draw_entry_and_perf_check - 绘制入口与性能等级检查
    draw(ctx) {
        if (!this.active) return;
        // [Ver 13.1] 疾风法阵视觉拉扯与归位平滑偏移
        const pullOffX = (this._vortexPullX || 0) + (this._snapVisualOffsetX || 0);
        const pullOffY = (this._vortexPullY || 0) + (this._snapVisualOffsetY || 0);
        // [像素风] 程序化磨石精灵 + 固定四角读数（src/pixel/enemy_render.js）
        if (isPixelArtMode()) {
            const hasPullOff = !!(pullOffX || pullOffY);
            if (hasPullOff) {
                ctx.save();
                ctx.translate(pullOffX, pullOffY);
            }
            pxDrawEnemy(ctx, this);
            drawEnemyHealingFeedback(ctx, this, globalThis.window?.game);
            if (hasPullOff) ctx.restore();
            return;
        }
        ctx.save();
        ctx.translate(
            this.pos.x + (this._blastOffsetX || 0) + pullOffX,
            this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0) + pullOffY
        );

        // === D1 & D2: 待机生动感（呼吸缩放 + 微浮动）===
        // 仅在 idle 状态且无受击/预警时生效，使用 visualSeed 作为相位偏移
        // 冰冻时：静止，不再呼吸/飘动
        if (this.actionPhase === 'idle' && this._hitImpact <= 0.001 && this.hitTimer <= 0 && !this.isFrozen) {
            const now = Date.now();
            // D1: 呼吸缩放 — 使用 visualSeed * 2π 作为相位偏移，确保多敌人节奏各异
            // 升级：使用 Math.pow 非线性缓动曲线，增强极值停留感（breatheEasingPower 越大停留感越强）
            const breathePhase = (now / CONFIG.enemyRender.breathePeriod + this.visualSeed) * Math.PI * 2;
            const breatheIntensity = Math.pow((Math.sin(breathePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower);
            const breatheScale = 1 + (breatheIntensity * 2 - 1) * CONFIG.enemyRender.breatheAmplitude;
            ctx.scale(breatheScale, breatheScale);
            // D2: 待机微浮动 — 周期与呼吸错开，叠加额外相位偏移避免同步
            const floatPhase = (now / CONFIG.enemyRender.idleFloatPeriod + this.visualSeed * 1.3) * Math.PI * 2;
            const floatY = Math.sin(floatPhase) * CONFIG.enemyRender.idleFloatAmplitude;
            ctx.translate(0, floatY);
        }

        // === A3: 受击 Squash & Stretch 形变 ===
        // 受击瞬间变扁变宽，随后弹性恢复
        if (this._hitImpact > 0.001) {
            const sx = CONFIG.enemyRender.hitImpactScaleX;
            const sy = CONFIG.enemyRender.hitImpactScaleY;
            ctx.scale(1 + this._hitImpact * sx, 1 - this._hitImpact * sy);
        }

        // === D4: 激光照射抖动反馈 ===
        // 照射抖动：振幅随时间衰减
        if (this._laserHitIntensity > 0.001) {
            const amplitude = CONFIG.enemyRender.laserHitShakeAmplitude;
            const shakeX = (Math.random() - 0.5) * amplitude * this._laserHitIntensity * 2;
            const shakeY = (Math.random() - 0.5) * amplitude * this._laserHitIntensity * 2;
            ctx.translate(shakeX, shakeY);
        }

        // 预警震动
        if (this.actionPhase === 'telegraphing') {
             const shake = CONFIG.enemyRender.telegraphShake || 2.5;
             ctx.translate((Math.random()-0.5)*shake, (Math.random()-0.5)*shake);
        }

        // 震动
        if (this.hitTimer > 0) {
            const shake = this.hitTimer * 0.5;
            ctx.translate((Math.random()-0.5)*shake, (Math.random()-0.5)*shake);
        }

        // === E1: 静态倾斜（一次性预计算的 _staticTilt）===
        if (this._staticTilt !== 0) ctx.rotate(this._staticTilt);

        const w = this.width - 4;
        const h = this.height - 4;
        // @section:draw_shadow_and_base - 软阴影与敌人基础形体绘制
        const r = 6;
        // @perf-impact: 跳越伪 3D 反馈每帧最多一次阴影椭圆与一次 transform，不创建粒子；受 _jumpFxTimer 生命周期限制。
        if (this._jumpFxTimer > 0 && this._jumpFxDuration > 0) {
            const jumpProgress = 1 - (this._jumpFxTimer / this._jumpFxDuration);
            const jumpArc = Math.sin(Math.max(0, Math.min(1, jumpProgress)) * Math.PI);
            const jumpRows = Math.max(1, this._jumpFxRows || 1);
            const lift = -Math.min(h * 0.42, 18 + jumpRows * 5) * jumpArc;
            const landingSquash = Math.max(
                0,
                Math.sin(Math.max(0, Math.min(1, jumpProgress * 2)) * Math.PI) * (1 - jumpProgress)
            ) * 0.08;

            ctx.save();
            ctx.globalAlpha = 0.14 + jumpArc * 0.26;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.beginPath();
            ctx.ellipse(0, h / 2 + 7, w * (0.38 + jumpArc * 0.08), 5 + jumpArc * 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.translate(0, lift);
            ctx.scale(1 + landingSquash, 1 - landingSquash * 0.55);
        }
        this.initSprite();
        const collisionFrameCandidate = this.type !== 'boss'
            && this._collisionFrameImage
            && this._collisionFrameImage.path;

        // === Layer 1: 容器裁剪 ===
        // 根据 collisionShape 选择裁剪路径：polygon 用多边形，arc 用环形，其余用 roundRect
        ctx.beginPath();
        if (this.collisionShape === 'polygon' &&
            this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
            // 多边形路径（顶点为相对中心的本地坐标）—— Boss 和随从均适用
            const verts = this.collisionData.vertices;
            ctx.moveTo(verts[0].x, verts[0].y);
            for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
            ctx.closePath();
        } else if (this.type === 'boss' && this.collisionShape === 'arc' && this.collisionData) {
            // 圆弧路径：绘制环形（外圆 + 内圆）
            const cd = this.collisionData;
            const outerR = cd.radius + cd.thickness * 0.5;
            const innerR = Math.max(0, cd.radius - cd.thickness * 0.5);
            if (cd.endAngle - cd.startAngle >= Math.PI * 1.99) {
                // 完整圆环：外圆顺时针 + 内圆逆时针（形成环形区域）
                ctx.arc(0, 0, outerR, 0, Math.PI * 2, false);
                if (innerR > 0) {
                    ctx.moveTo(innerR, 0);
                    ctx.arc(0, 0, innerR, 0, Math.PI * 2, true);
                }
            } else {
                // 非闭合圆弧：用扇形近似（从圆心到弧线两端）
                const sa = cd.startAngle;
                const ea = cd.endAngle;
                ctx.moveTo(Math.cos(sa) * outerR, Math.sin(sa) * outerR);
                ctx.arc(0, 0, outerR, sa, ea, false);
                ctx.lineTo(Math.cos(ea) * innerR, Math.sin(ea) * innerR);
                ctx.arc(0, 0, innerR, ea, sa, true);
                ctx.closePath();
            }
        } else if (collisionFrameCandidate && this.collisionShape === 'aabb') {
            ctx.rect(-w/2, -h/2, w, h);
        } else {
            ctx.roundRect(-w/2, -h/2, w, h, r);
        }
        // @perf-impact: 容器背景由实色改为线性渐变（每帧 1 个 LinearGradient/敌人）
        // [玻璃质感] 容器底色采用顶亮底深的微弱玻璃渐变，模拟环境光自上而下
        // 衰减；总体 alpha 降低，避免大面积纯色显得廉价，让 game-container 的
        // 径向背景充分透出，强化"半透明面板嵌在战场上"的高级质感。
        // @perf-impact: 容器背景渐变按实例缓存（色标静态，仅依赖 h）- 消除每帧每敌 1 个 LinearGradient 分配
        if (!this._usesEliteGolemAffixComboSprite) {
            if (!this._cachedBgGrad || this._cachedBgGradH !== h) {
                const _bg = ctx.createLinearGradient(0, -h/2, 0, h/2);
                _bg.addColorStop(0, 'rgba(30, 41, 59, 0.04)');
                _bg.addColorStop(1, 'rgba(8, 14, 26, 0.12)');
                this._cachedBgGrad = _bg;
                this._cachedBgGradH = h;
            }
            ctx.fillStyle = this._cachedBgGrad;
            ctx.fill();
        }
        // [增强对比 #4] 在裁剪之前先给容器外缘绘制一圈柔光描边，
        // 让敌人在与背景同色的「液态」战场上仍能识别轮廓（精英/Boss 尤其关键）。
        // 由于 ctx.clip() 之后描边会被裁剪一半，这里预先绘制可保留完整外缘。
        // [柔化] 外缘轮廓改为更柔的辉光：降低描边 alpha，让轮廓融入背景而不是
        // 像贴上去的环。shadowBlur 略增以补偿亮度损失，整体感觉更"渗出"而非"切边"。
        if (!collisionFrameCandidate && !this._usesEliteGolemAffixComboSprite) {
            ctx.save();
            ctx.shadowColor = (this.type === 'boss') ? 'rgba(239, 68, 68, 0.55)'
                             : (this.type === 'elite') ? 'rgba(168, 85, 247, 0.50)'
                             : 'rgba(148, 163, 184, 0.32)';
            ctx.shadowBlur = _sb((this.type === 'boss') ? 22 : (this.type === 'elite') ? 16 : 9);
            ctx.strokeStyle = (this.type === 'boss') ? 'rgba(239, 68, 68, 0.55)'
                             : (this.type === 'elite') ? 'rgba(196, 152, 255, 0.50)'
                             : 'rgba(203, 213, 225, 0.42)';
            ctx.lineWidth = (this.type === 'boss') ? 2.5 : 1.6;
            ctx.stroke();
            ctx.restore();
        }
        // [HUD-fix] 将身体裁剪包裹进一个独立的 save 作用域（S_clip），
        // 这样血量数字 + 护盾标记能在裁剪结束后、仍处于 S1 呼吸/倾斜变换内
        // 绘制，从而"贴在敌人身上却不被身体轮廓裁掉"。
        ctx.save(); // [S_clip] 身体裁剪作用域开始
        ctx.clip();

        if (!this._usesEliteGolemAffixComboSprite) {

         // === Layer 1.5: 底层纹理 (预计算 OffscreenCanvas) ===
        if (this._textureCanvas) {
            ctx.drawImage(this._textureCanvas, -w/2, -h/2);
        }

        // === Layer 1.6: 词缀组合身份色调叠加 ===
        // 每种词缀组合有唯一的微弱色调，让玩家能通过视觉氛围感知词缀类型
        if (this.affixes && this.affixes.length > 0 && this.type !== 'boss') {
            const _tintColor = this._getAffixTintColor();
            if (_tintColor) {
                ctx.save();
                ctx.globalAlpha = 0.16;
                const _tintGrad = ctx.createLinearGradient(0, -h/2, 0, h/2);
                _tintGrad.addColorStop(0, _tintColor);
                _tintGrad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = _tintGrad;
                ctx.fillRect(-w/2, -h/2, w, h);
                ctx.restore();
            }
        }

        // === Layer 2: 液体血条 (含延迟白条) ===
        // [修改] 血量从上往下扣除：满血时占满整个容器，血量减少时从顶部开始消失，
        // 残余血量沉在底部，类似液面下降的视觉。

        // A. 计算高度比例
        const hpRatio = Math.max(0, Math.min(1, this.displayHp / this.maxHp));
        const whiteRatio = Math.max(0, Math.min(1, this.delayedHp / this.maxHp)); // 白色条比例
        const greenRatio = Math.max(0, Math.min(1, this.greenHp / this.maxHp));   // 绿色条比例

        const _hpBarBottom = h/2; // 血条底部 Y（贴住容器底部）

        const fillHeight = h * hpRatio;
        const whiteHeight = h * whiteRatio; // 白色条高度
        const greenHeight = h * greenRatio; // 绿色条高度

        // 锚定底部：fillY = bottom - height，血量减少时顶部下沉
        const fillY = _hpBarBottom - fillHeight;
        const whiteY = _hpBarBottom - whiteHeight;
        const greenY = _hpBarBottom - greenHeight;

        // @perf-impact: 空槽改为线性渐变（每帧 1 个 LinearGradient/敌人）
        // [玻璃质感] 空槽保留类型色调（普通/精英/Boss）但改为顶浅底深的微弱渐变，
        // 进一步打散纯色面，提升透明感与体积感。alpha 进一步降低，让背景透出更多。
        const _bossHpTheme = this.type === 'boss' ? _getBossHpThemePalette(this.bossType) : null;
        let _slotTop, _slotBottom;
        let _slotCacheKey = this.type;
        if (this.type === 'elite') {
            _slotTop = 'rgba(76, 48, 122, 0.05)';
            _slotBottom = 'rgba(28, 14, 52, 0.12)';
        } else if (this.type === 'boss') {
            _slotTop = _bossHpTheme.slotTop;
            _slotBottom = _bossHpTheme.slotBottom;
            _slotCacheKey = `boss:${this.bossType || 'default'}`;
        } else {
            _slotTop = 'rgba(40, 52, 74, 0.04)';
            _slotBottom = 'rgba(12, 18, 30, 0.10)';
        }
        // @perf-impact: 空槽渐变按实例缓存；Boss 额外按 bossType 缓存主题色，不新增 draw call 或渐变数量。
        if (!this._cachedSlotGrad || this._cachedSlotGradH !== h || this._cachedSlotGradType !== _slotCacheKey) {
            const _sg = ctx.createLinearGradient(0, -h/2, 0, h/2);
            _sg.addColorStop(0, _slotTop);
            _sg.addColorStop(1, _slotBottom);
            this._cachedSlotGrad = _sg;
            this._cachedSlotGradH = h;
            this._cachedSlotGradType = _slotCacheKey;
        }
        ctx.fillStyle = this._cachedSlotGrad;
        ctx.fillRect(-w/2, -h/2, w, h);

        // B. 绘制白色延迟条 (在彩色条底下)
        if (whiteRatio > hpRatio) {
            const damageTrailHeight = Math.max(0, fillY - whiteY);
            ctx.fillStyle = CONFIG.enemyRender.delayedDamageTrailColor || '#fca5a5';
            ctx.globalAlpha = Math.max(CONFIG.enemyRender.delayedDamageTrailAlpha ?? 0.18, 0.34);
            ctx.fillRect(-w/2, whiteY, w, damageTrailHeight);
            ctx.globalAlpha = 1.0;
        }

        // [新增] B2. 绘制绿色回血条 (在彩色条底下)
        if (greenRatio > hpRatio) {
            ctx.fillStyle = '#4ade80'; // 亮绿色
            ctx.globalAlpha = 0.6;
            ctx.fillRect(-w/2, greenY, w, greenHeight);
            ctx.globalAlpha = 1.0;
        }

        // C. 绘制真实彩色条 (盖在白条上面)
        // [增强对比] 加深基础血色，并与外部背景拉开差异。
        let baseColor = '#64748b';                  // 普通：石板蓝（更亮）
        if (this.type === 'elite') baseColor = '#7c3aed'; // 精英：饱和紫
        if (this.type === 'boss') baseColor = (_bossHpTheme && _bossHpTheme.fill) || '#dc2626';

        // 温度变色逻辑
        if (this.temp > 0) {
            const t = Math.min(1, this.temp / 34);
            baseColor = lerpColor(baseColor, '#ea580c', t);
        } else if (this.temp < 0) {
            const t = Math.min(1, Math.abs(this.temp) / 34);
            baseColor = lerpColor(baseColor, '#0891b2', t);
        }

        // @perf-impact: HP 填充由实色改为线性渐变（每帧 1-2 个 LinearGradient/敌人）
        // [液体质感] 整体降饱和让本体色不再像塑料贴片，再叠加：
        //  - 垂直渐变（顶部高光 → 中段本体 → 底部深处）
        //  - 横向侧边内阴影（左右两侧暗化，模拟容器曲率，避免 HP 像一张平面贴片）
        if (fillHeight > 0.5) {
            // 整体降饱和：与中性灰混合 ~18%，把饱和原色推回"染了色的液体"质感
            const _hpBody = lerpColor(baseColor, '#3a4658', 0.18);
            const _hpHighlight = lerpColor(_hpBody, '#ffffff', 0.16);
            const _hpShadow = lerpColor(_hpBody, '#000000', 0.42);
            const _hpGrad = ctx.createLinearGradient(0, fillY, 0, fillY + fillHeight);
            _hpGrad.addColorStop(0, _hpHighlight);
            _hpGrad.addColorStop(0.18, _hpBody);
            _hpGrad.addColorStop(1, _hpShadow);
            ctx.globalAlpha = 0.68;
            ctx.fillStyle = _hpGrad;
            ctx.fillRect(-w/2, fillY, w, fillHeight);

            // 横向侧边内阴影：让 HP 条像嵌在容器中的液体，而不是平面贴片
            const _sideGrad = ctx.createLinearGradient(-w/2, 0, w/2, 0);
            _sideGrad.addColorStop(0, 'rgba(0,0,0,0.32)');
            _sideGrad.addColorStop(0.18, 'rgba(0,0,0,0)');
            _sideGrad.addColorStop(0.82, 'rgba(0,0,0,0)');
            _sideGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
            ctx.globalAlpha = 0.55;
            ctx.fillStyle = _sideGrad;
            ctx.fillRect(-w/2, fillY, w, fillHeight);

            ctx.globalAlpha = 1.0;
        }

        // D. 液面顶部高光（柔化：减弱亮线 alpha + 收窄渐隐范围，避免视觉刺眼）
        if (hpRatio > 0 && hpRatio < 1) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
            ctx.fillRect(-w/2, fillY, w, 1);
            const _surfaceGrad = ctx.createLinearGradient(0, fillY, 0, fillY + 6);
            _surfaceGrad.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
            _surfaceGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = _surfaceGrad;
            ctx.fillRect(-w/2, fillY, w, 6);
        }

        // === Layer 3: 内部覆盖层 (Glow & Mist) - [修改：降低浓度] ===

        // **过热 Stage 3: 内部炙热发光**
        if (this.temp >= 67) {
            const glowAlpha = Math.min(0.35, (this.temp - 60) / 120);
            const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.6);
            grad.addColorStop(0, `rgba(251, 146, 60, ${glowAlpha})`);
            grad.addColorStop(1, `rgba(251, 146, 60, 0)`);
            ctx.fillStyle = grad;
            ctx.fillRect(-w/2, -h/2, w, h);
        }

        // **过冷 Stage 2~4: 动态雾化蒙层 (Mist Overlay) - [大幅优化]**
        if (this.temp <= -34) {
            ctx.save();
            ctx.globalCompositeOperation = 'screen';

            // --- 修改点：大幅降低不透明度 ---
            let mistOpacity = 0;
            // 即使完全冻结，透明度最高也只有 0.25
            // @section:draw_status_effects - 状态效果视觉（冻结/灼烧/眩晕等）
            if (this.isFrozenCurrentTurn || this.temp <= -100) mistOpacity = 0.25;
            else mistOpacity = Math.min(0.2, (Math.abs(this.temp) - 30) / 100);

            const time = Date.now() / 2500;

            // 绘制浮动雾团 (保持逻辑，但颜色更淡)
            const patchCount = 2; // 减少层数
            for(let i=0; i<patchCount; i++) {
                const seed = this.visualSeed * 100 + i;
                const offsetX = Math.sin(seed + time) * (w * 0.25);
                const offsetY = Math.cos(seed + time * 1.2) * (h * 0.25);
                // 稍微减小雾团尺寸
                const size = w * (0.5 + Math.sin(time * 2 + i) * 0.1);

                const grad = ctx.createRadialGradient(offsetX, offsetY, 0, offsetX, offsetY, size);
                // 颜色变得极淡
                grad.addColorStop(0, `rgba(207, 250, 254, ${mistOpacity * 0.2})`);
                grad.addColorStop(1, `rgba(207, 250, 254, 0)`);

                ctx.fillStyle = grad;
                ctx.beginPath(); ctx.arc(offsetX, offsetY, size, 0, Math.PI*2); ctx.fill();
            }

            // 全身薄霜 (降低浓度)
            ctx.fillStyle = `rgba(165, 243, 252, ${mistOpacity * 0.08})`;
            ctx.fillRect(-w/2, -h/2, w, h);
            ctx.restore();
        }

        // === Layer 3.4: 毒素状态视觉（venomStacks > 0 时显示）===
        // @perf-impact: 新增毒素叠加层 - high/medium 档用 screen 混合+渐变，low 档仅简单色块
        if ((this.venomStacks || 0) > 0) {
            const _vPerfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
            const _vStacks = this.venomStacks;
            // [Ver 17.2] 毒已是伤害数值（斐波那契折算后可达数百），强度改对数映射保持层次
            const _vIntensity = Math.min(1, Math.log1p(Math.max(0, _vStacks)) / Math.log1p(120));
            const _vTime = Date.now() / 1000;
            // 毒素层数越多，脉冲越快
            const _vPulse = (Math.sin(_vTime * (1.0 + _vIntensity * 1.5) + this.visualSeed * 4) + 1) * 0.5;
            const _vBaseAlpha = 0.15 + _vIntensity * 0.3;
            const _vPulseAlpha = _vBaseAlpha * (0.7 + _vPulse * 0.3);

            ctx.save();
            if (_vPerfLevel !== 'low') {
                // high / medium: screen 混合 + 径向渐变，模拟内部毒液发光
                ctx.globalCompositeOperation = 'screen';
                const _vGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) * 0.7);
                _vGrad.addColorStop(0, `rgba(134, 239, 172, ${_vPulseAlpha * 0.8})`);
                _vGrad.addColorStop(0.5, `rgba(74, 222, 128, ${_vPulseAlpha * 0.5})`);
                _vGrad.addColorStop(1, `rgba(22, 101, 52, 0)`);
                ctx.fillStyle = _vGrad;
                ctx.beginPath(); ctx.arc(0, 0, Math.max(w, h) * 0.7, 0, Math.PI * 2); ctx.fill();

                // 毒液滴动画：沿边缘流淌的绿色液滴点（高性能档额外绘制）
                if (_vPerfLevel === 'high') {
                    const _dropCount = Math.min(5, 2 + Math.floor(_vStacks / 3));
                    ctx.globalCompositeOperation = 'screen';
                    for (let _di = 0; _di < _dropCount; _di++) {
                        const _dSeed = this.visualSeed * 7 + _di * 1.618;
                        // 液滴沿敌人下边缘滴落
                        const _dX = (Math.sin(_dSeed) * 0.4) * w;
                        const _dRise = ((_vTime * 0.4 + _dSeed) % 1);
                        const _dY = h * 0.5 - _dRise * h * 1.2;
                        if (_dY < -h * 0.5 - 6) continue;
                        const _dAlpha = Math.sin(_dRise * Math.PI) * 0.7 * _vIntensity;
                        if (_dAlpha <= 0) continue;
                        ctx.globalAlpha = _dAlpha;
                        ctx.fillStyle = '#4ade80';
                        ctx.beginPath();
                        ctx.ellipse(_dX, _dY, 2.5, 3.5, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            } else {
                // low: 简单半透明色块，无渐变
                ctx.globalAlpha = _vPulseAlpha * 0.4;
                ctx.fillStyle = '#4ade80';
                ctx.fillRect(-w/2, -h/2, w, h);
            }
            ctx.restore();

            // 粒子发射：低概率从敌人顶部漂出毒液粒子（省电模式 venomLimit=0 会自然截止）
            if (typeof game !== 'undefined' && typeof game.spawn_createParticle === 'function') {
                const _emitProb = _vPerfLevel === 'high' ? 0.08 : (_vPerfLevel === 'medium' ? 0.04 : 0);
                if (Math.random() < _emitProb * _vIntensity) {
                    const _px = this.pos.x + (Math.random() - 0.5) * w;
                    const _py = this.pos.y + this.bumpOffsetY - h * 0.3;
                    game.spawn_createParticle(_px, _py, '#4ade80', 'venom');
                }
            }
        }

        // === Layer 3.5: 内部词缀特效（严格裁剪在方块内，所有词缀统一处理）===
        if (this.affixes.length > 0) {
            const t35 = Date.now() / 1000;
            // 多词缀时各效果透明度衰减，防止视觉过曝
            const affixAlpha35 = this.affixes.length > 3 ? 0.65 : (this.affixes.length > 1 ? 0.8 : 1.0);

            // --- shield: 内壁蜂巢格纹（护盾=防御格栅）浅蓝色六边形网格 ---
            if (this.affixes.includes('shield') && this.shieldCharges > 0) {
                ctx.save();
                // @perf-impact: 护盾格纹透明度 - [降低护盾亮度] 基础值 0.35 → 0.22，防止格纹过亮遮盖敌人主体细节
                const shieldPulse = Math.sin(t35 * 1.2 + (this._spawnColIndex || 0) * 0.4) * 0.15 + 0.22;
                ctx.globalAlpha = shieldPulse * affixAlpha35;
                ctx.strokeStyle = '#93c5fd';
                ctx.lineWidth = 1;
                const hexR = 8;
                const hexW = hexR * Math.sqrt(3);
                const hexH = hexR * 2;
                for (let row = -2; row <= 3; row++) {
                    for (let col = -3; col <= 3; col++) {
                        const hx = col * hexW + (row % 2 === 0 ? 0 : hexW / 2);
                        const hy = row * hexH * 0.75;
                        if (Math.abs(hx) > w / 2 + hexR || Math.abs(hy) > h / 2 + hexR) continue;
                        ctx.beginPath();
                        for (let k = 0; k < 6; k++) {
                            const angle = Math.PI / 180 * (60 * k - 30);
                            const px = hx + hexR * Math.cos(angle);
                            const py = hy + hexR * Math.sin(angle);
                            k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
                        }
                        ctx.closePath();
                        ctx.stroke();
                    }
                }
                ctx.restore();
                // --- shield 词缀核心过曝叠加（相位与格纹脉冲错开 π/2）---
                {
                    const coreX = 0, coreY = 0;
                    const coreR = Math.min(w, h) * 0.2;
                    const shieldOverglowPhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2 + 0.25) * Math.PI * 2;
                    const shieldOverglowIntensity = Math.pow((Math.sin(shieldOverglowPhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const shieldCoreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    shieldCoreGrad.addColorStop(0, `rgba(255, 255, 255, ${shieldOverglowIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    shieldCoreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = shieldCoreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
                // --- [ELITE+] shield 精英增强：六边形交点节点高光 + 网格颜色偏紫蓝融合 ---
                if (this.type === 'elite' || this.type === 'boss') {
                    const eliteSCfg = CONFIG.enemyRender;
                    const nodeR = eliteSCfg.eliteShieldNodeRadius;
                    const nodeAlpha = eliteSCfg.eliteShieldNodeAlpha * shieldPulse * affixAlpha35;
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    // 重绘六边形网格，在每个交点绘制高光节点
                    const hexR2 = 8;
                    const hexW2 = hexR2 * Math.sqrt(3);
                    const hexH2 = hexR2 * 2;
                    for (let row = -2; row <= 3; row++) {
                        for (let col = -3; col <= 3; col++) {
                            const hx = col * hexW2 + (row % 2 === 0 ? 0 : hexW2 / 2);
                            const hy = row * hexH2 * 0.75;
                            if (Math.abs(hx) > w / 2 + hexR2 || Math.abs(hy) > h / 2 + hexR2) continue;
                            // 在六边形的 6 个顶点绘制高光节点
                            for (let k = 0; k < 6; k++) {
                                const angle = Math.PI / 180 * (60 * k - 30);
                                const nx = hx + hexR2 * Math.cos(angle);
                                const ny = hy + hexR2 * Math.sin(angle);
                                if (Math.abs(nx) > w / 2 || Math.abs(ny) > h / 2) continue;
                                // 精英用紫蓝节点，Boss 用红色节点
                                const nodeColor = this.type === 'boss' ? '239, 68, 68' : '147, 197, 253';
                                const nodeGrad = ctx.createRadialGradient(nx, ny, 0, nx, ny, nodeR * 2);
                                nodeGrad.addColorStop(0, `rgba(255, 255, 255, ${nodeAlpha})`);
                                nodeGrad.addColorStop(0.5, `rgba(${nodeColor}, ${nodeAlpha * 0.6})`);
                                nodeGrad.addColorStop(1, `rgba(${nodeColor}, 0)`);
                                ctx.fillStyle = nodeGrad;
                                ctx.beginPath();
                                ctx.arc(nx, ny, nodeR * 2, 0, Math.PI * 2);
                                ctx.fill();
                            }
                        }
                    }
                    ctx.restore();
                }
                // --- [BOSS+] shield Boss 增强：实体化能量装甲片（带透明度的多边形填充）---
                if (this.type === 'boss') {
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    const armorAlpha = shieldPulse * 0.18 * affixAlpha35;
                    // 绘制 4 个不规则装甲片，使用 visualSeed 确定位置
                    for (let ai = 0; ai < 4; ai++) {
                        const aSeed = this.visualSeed * 4 + ai * 1.5;
                        const ax1 = (Math.sin(aSeed) * 0.45) * w;
                        const ay1 = (Math.cos(aSeed * 1.2) * 0.45) * h;
                        const ax2 = (Math.sin(aSeed + 1.0) * 0.45) * w;
                        const ay2 = (Math.cos(aSeed * 0.8 + 0.7) * 0.45) * h;
                        const ax3 = (Math.sin(aSeed + 2.0) * 0.45) * w;
                        const ay3 = (Math.cos(aSeed * 1.1 + 1.4) * 0.45) * h;
                        ctx.beginPath();
                        ctx.moveTo(ax1, ay1);
                        ctx.lineTo(ax2, ay2);
                        ctx.lineTo(ax3, ay3);
                        ctx.closePath();
                        ctx.fillStyle = `rgba(147, 197, 253, ${armorAlpha})`;
                        ctx.fill();
                        ctx.strokeStyle = `rgba(255, 255, 255, ${armorAlpha * 1.5})`;
                        ctx.lineWidth = 0.8;
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // --- tesla conductor: purple-white phase arcs for the conductor network ---
            // @perf-impact: Tesla conductor arcs are 2-4 short strokes with shadowBlur gated by _sb; no particles or gradients are created in draw().
            if (this._isTeslaBoss() || this._isTeslaConductor()) {
                const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
                const maxPower = Math.max(1, this.teslaFieldPowerMax || (CONFIG.balance.bossConfigs?.tesla?.teslaFieldPowerMax || 36));
                const fieldRatio = this._isTeslaBoss()
                    ? Math.max(0, Math.min(1, (this.teslaFieldPower || 0) / maxPower))
                    : Math.max(0.25, Math.min(1, (this._teslaChargedTurns || 0) / Math.max(1, CONFIG.balance.bossConfigs?.tesla?.teslaLightningHasteTurns || 2)));
                const arcAlpha = (0.16 + fieldRatio * 0.42) * affixAlpha35;
                const arcCount = perfLevel === 'high' ? 4 : 2;
                const phase = Date.now() / 1000 + this.visualSeed * 8;
                ctx.save();
                ctx.globalAlpha = arcAlpha;
                ctx.lineWidth = this.type === 'boss' ? 2.2 : 1.5;
                ctx.strokeStyle = '#e9d5ff';
                ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : (this.type === 'boss' ? 14 : 8));
                ctx.shadowColor = '#c084fc';
                if (perfLevel !== 'low') ctx.globalCompositeOperation = 'screen';
                for (let ai = 0; ai < arcCount; ai++) {
                    const y = -h / 2 + ((phase * (0.34 + ai * 0.03) + ai / arcCount) % 1) * h;
                    const left = -w / 2 + w * 0.12;
                    const right = w / 2 - w * 0.12;
                    ctx.beginPath();
                    ctx.moveTo(left, y);
                    const segments = 4;
                    for (let si = 1; si <= segments; si++) {
                        const tx = left + (right - left) * (si / segments);
                        const jitter = Math.sin(phase * 7 + ai * 2.1 + si * 1.7) * h * 0.08;
                        ctx.lineTo(tx, y + jitter);
                    }
                    ctx.stroke();
                }
                ctx.restore();
            }

            // --- glacies frost seam: battlefield stitches between Glacies and seamed enemies ---
            // @perf-impact: Glacies 霜缝绘制最多 5 条连接线 + 3-4 条缝线，shadowBlur 由 _sb 门控；不创建渐变、粒子或对象池成员。
            if ((this._isGlaciesBoss && this._isGlaciesBoss()) || (this.frostSeamTurns || 0) > 0) {
                const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
                const tSeam = Date.now() / 1000 + this.visualSeed * 6;
                const pulse = (Math.sin(tSeam * 4.2) + 1) * 0.5;
                ctx.save();
                if (perfLevel !== 'low') ctx.globalCompositeOperation = 'screen';
                ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : 10 + pulse * 8);
                ctx.shadowColor = '#67e8f9';
                ctx.strokeStyle = '#a5f3fc';
                ctx.lineWidth = this.type === 'boss' ? 2 : 1.3;
                ctx.globalAlpha = (0.28 + pulse * 0.24) * affixAlpha35;
                if (this._isGlaciesBoss && this._isGlaciesBoss()) {
                    const seamTargets = (typeof game !== 'undefined' && Array.isArray(game.enemies))
                        ? game.enemies.filter(enemy => enemy && enemy.active && enemy !== this && (enemy.frostSeamTurns || 0) > 0).slice(0, 5)
                        : [];
                    for (const target of seamTargets) {
                        const dx = target.pos.x - this.pos.x;
                        const dy = target.pos.y - this.pos.y;
                        ctx.beginPath();
                        ctx.moveTo(0, -h * 0.08);
                        ctx.lineTo(dx * 0.48 + Math.sin(tSeam * 5 + dx) * 6, dy * 0.48);
                        ctx.lineTo(dx, dy);
                        ctx.stroke();
                    }
                    if ((this._glaciesSeamPulseTimer || 0) > 0 || seamTargets.length > 0) {
                        ctx.setLineDash([8, 6]);
                        ctx.lineDashOffset = -tSeam * 22;
                        ctx.beginPath();
                        ctx.ellipse(0, 0, w * 0.62, h * 0.56, 0, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.setLineDash([]);
                    }
                }
                if ((this.frostSeamTurns || 0) > 0) {
                    const stitchCount = perfLevel === 'high' ? 4 : 3;
                    ctx.lineWidth = 1.6;
                    ctx.globalAlpha = (0.45 + pulse * 0.2) * affixAlpha35;
                    for (let si = 0; si < stitchCount; si++) {
                        const y = -h * 0.32 + (si / Math.max(1, stitchCount - 1)) * h * 0.64;
                        const lean = Math.sin(tSeam * 2 + si) * w * 0.04;
                        ctx.beginPath();
                        ctx.moveTo(-w * 0.32 + lean, y - h * 0.06);
                        ctx.lineTo(w * 0.32 + lean, y + h * 0.06);
                        ctx.stroke();
                    }
                    const reductionPct = Math.round(Math.max(0, this._glaciesFrostSeamReduction || 0) * 100);
                    ctx.globalAlpha = (0.58 + pulse * 0.18) * affixAlpha35;
                    ctx.lineWidth = 1.8;
                    ctx.setLineDash([5, 4]);
                    ctx.lineDashOffset = -tSeam * 14;
                    ctx.beginPath();
                    ctx.roundRect(-w * 0.42, -h * 0.38, w * 0.84, h * 0.76, Math.max(4, Math.min(w, h) * 0.08));
                    ctx.stroke();
                    ctx.setLineDash([]);
                    if (reductionPct > 0) {
                        ctx.font = `bold ${Math.max(10, Math.min(14, h * 0.16))}px sans-serif`;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.lineWidth = 3;
                        ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
                        ctx.fillStyle = '#a5f3fc';
                        ctx.strokeText(`减伤${reductionPct}%`, 0, h * 0.26);
                        ctx.fillText(`减伤${reductionPct}%`, 0, h * 0.26);
                    }
                }
                ctx.restore();
            }

            // --- viridis: spore living-armor bloom rings for boss and spore vassals ---
            // @perf-impact: Viridis spore armor draws 2-3 outline rings and up to 6 static dots; low disables glow/composite and no particles are created in draw().
            if ((this._isViridisBoss && this._isViridisBoss()) || (this._isViridisSporeVassal && this._isViridisSporeVassal())) {
                const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
                const cfgViridis = CONFIG.balance.bossConfigs?.viridis || {};
                const maxBloom = Math.max(1, cfgViridis.sporeBloomMax || 18);
                const armorMax = Math.max(1, this.livingArmorMax || Math.ceil((this.maxHp || 1) * 0.1));
                const sporeRatio = this._isViridisBoss()
                    ? Math.max(0.16, Math.min(1, (this.viridisSporeBloom || 0) / maxBloom))
                    : Math.max(0.18, Math.min(1, (this.livingArmorHp || 0) / armorMax));
                const tSpore = Date.now() / 1000 + this.visualSeed * 5;
                const pulse = (Math.sin(tSpore * 2.8) + 1) * 0.5;
                const corroded = (this._viridisSporeCorrodedTurns || 0) > 0;
                const baseColor = corroded ? '#86efac' : '#bef264';
                const altColor = corroded ? '#fdba74' : '#84cc16';
                ctx.save();
                if (perfLevel !== 'low') ctx.globalCompositeOperation = 'screen';
                ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : 8 + pulse * 8);
                ctx.shadowColor = baseColor;
                ctx.lineWidth = this.type === 'boss' ? 2.2 : 1.4;
                ctx.globalAlpha = (0.16 + sporeRatio * 0.34 + pulse * 0.08) * affixAlpha35;
                const ringCount = perfLevel === 'high' ? 3 : 2;
                for (let ri = 0; ri < ringCount; ri++) {
                    const pad = 6 + ri * 5 + pulse * 2;
                    ctx.strokeStyle = ri % 2 === 0 ? baseColor : altColor;
                    ctx.setLineDash(ri === 0 ? [] : [5, 6]);
                    ctx.lineDashOffset = -tSpore * (10 + ri * 5);
                    ctx.beginPath();
                    if (this.collisionShape === 'arc' && this.collisionData) {
                        const cd = this.collisionData;
                        ctx.arc(0, 0, (cd.radius + cd.thickness * 0.5) + pad, 0, Math.PI * 2);
                    } else {
                        ctx.roundRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, r + pad * 0.45);
                    }
                    ctx.stroke();
                }
                ctx.setLineDash([]);
                if (perfLevel === 'high') {
                    const nodeCount = this.type === 'boss' ? 6 : 4;
                    ctx.globalAlpha = (0.34 + pulse * 0.22) * affixAlpha35;
                    ctx.fillStyle = baseColor;
                    for (let ni = 0; ni < nodeCount; ni++) {
                        const a = tSpore * 0.7 + ni * Math.PI * 2 / nodeCount;
                        const nx = Math.cos(a) * (w * 0.43);
                        const ny = Math.sin(a) * (h * 0.43);
                        ctx.beginPath();
                        ctx.arc(nx, ny, this.type === 'boss' ? 2.3 : 1.8, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
                ctx.restore();
            }

            // --- chimera: 热核反应环（Boss 专属机制装饰） ---
            // @perf-impact: Chimera 热核环只绘制 2-3 个椭圆描边和少量短线，使用 _sb 门控 shadowBlur；low 档关闭混合与发光。
            if (this._isChimeraBoss && this._isChimeraBoss()) {
                const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
                const tCore = Date.now() / 1000 + this.visualSeed * 5;
                const pulse = (Math.sin(tCore * 2.6) + 1) * 0.5;
                const rx = w * 0.62 + pulse * 4;
                const ry = h * 0.54 + pulse * 3;
                const ringCount = perfLevel === 'high' ? 3 : 2;
                const heat = Math.max(0, Math.floor(this.chimeraHeatStacks || 0));
                const frost = Math.max(0, Math.floor(this.chimeraFrostStacks || 0));
                const radiant = Math.max(0, Math.floor(this.chimeraRadiantConversions || 0));
                const palette = heat >= frost
                    ? ['#fdba74', '#f0abfc', '#67e8f9']
                    : ['#67e8f9', '#f0abfc', '#fdba74'];
                ctx.save();
                if (perfLevel !== 'low') ctx.globalCompositeOperation = 'screen';
                ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : 14 + pulse * 8);
                ctx.shadowColor = radiant > 0 ? '#f0abfc' : palette[0];
                for (let ri = 0; ri < ringCount; ri++) {
                    const scale = 1 - ri * 0.12 + pulse * 0.035;
                    ctx.globalAlpha = (0.11 + ri * 0.045 + pulse * 0.05) * affixAlpha35;
                    ctx.lineWidth = ri === 0 ? 2.2 : 1.2;
                    ctx.strokeStyle = palette[ri % palette.length];
                    ctx.setLineDash(ri === 0 ? [10, 7] : [4, 8]);
                    ctx.lineDashOffset = -tCore * (18 + ri * 7);
                    ctx.beginPath();
                    ctx.ellipse(0, 0, rx * scale, ry * scale, 0, 0, Math.PI * 2);
                    ctx.stroke();
                }
                ctx.setLineDash([]);
                const arrowCount = perfLevel === 'high' ? 8 : 4;
                ctx.globalAlpha = (0.35 + pulse * 0.22) * affixAlpha35;
                ctx.lineWidth = 1.6;
                for (let ai = 0; ai < arrowCount; ai++) {
                    const a = tCore * 0.72 + (ai / arrowCount) * Math.PI * 2;
                    const sx = Math.cos(a) * rx * 0.46;
                    const sy = Math.sin(a) * ry * 0.46;
                    const ex = Math.cos(a) * rx * 0.72;
                    const ey = Math.sin(a) * ry * 0.72;
                    ctx.strokeStyle = palette[ai % palette.length];
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(ex, ey);
                    ctx.stroke();
                }
                if (heat > 0 || frost > 0 || radiant > 0) {
                    ctx.globalAlpha = 0.75 * affixAlpha35;
                    ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : 8);
                    ctx.font = 'bold 10px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle = '#f5d0fe';
                    ctx.fillText(`热${heat} 寒${frost} 流${radiant}`, 0, -h * 0.5 - 18);
                }
                ctx.restore();
            }

            // --- radiantAegis: 流彩护盾核心纹路（超级精英/Boss 标志性防御词条） ---
            // @perf-impact: 流彩护盾仅绘制 2-4 条描边/短线，使用 _sb 门控 shadowBlur；low 档退化为平面描边，不创建粒子。
            if (this.affixes.includes('radiantAegis') && !this.radiantAegisBroken && (this.radiantAegis || 0) > 0) {
                const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) || 'high';
                const aegisPct = Math.max(0, Math.min(1, (this.radiantAegis || 0) / Math.max(1, this.radiantAegisMax || 1)));
                const tAegis = Date.now() / 1000;
                const pulse = (Math.sin(tAegis * 2.2 + this.visualSeed * 6) + 1) * 0.5;
                const rainbow = ['#67e8f9', '#a78bfa', '#f0abfc', '#fef08a'];
                ctx.save();
                ctx.globalAlpha = (0.28 + aegisPct * 0.32 + pulse * 0.12) * affixAlpha35;
                ctx.lineWidth = this.type === 'boss' ? 2.4 : 1.8;
                ctx.shadowBlur = _sb(perfLevel === 'low' ? 0 : (this.type === 'boss' ? 16 : 10));
                ctx.shadowColor = rainbow[Math.floor((tAegis * 3) % rainbow.length)];
                if (perfLevel !== 'low') ctx.globalCompositeOperation = 'screen';
                const ringCount = perfLevel === 'high' ? 3 : 2;
                for (let ri = 0; ri < ringCount; ri++) {
                    const phase = (tAegis * (0.32 + ri * 0.11) + this.visualSeed + ri / ringCount) % 1;
                    const color = rainbow[(ri + Math.floor(tAegis * 2)) % rainbow.length];
                    ctx.strokeStyle = color;
                    ctx.beginPath();
                    if (this.collisionShape === 'arc' && this.collisionData) {
                        const cd = this.collisionData;
                        const radius = (cd.radius + cd.thickness * 0.55) * (1.02 + ri * 0.06);
                        ctx.arc(0, 0, radius, phase * Math.PI * 2, phase * Math.PI * 2 + Math.PI * 1.35);
                    } else {
                        const pad = 8 + ri * 5;
                        ctx.roundRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, r + pad * 0.5);
                    }
                    ctx.stroke();
                }
                if (perfLevel === 'high') {
                    ctx.globalAlpha *= 0.72;
                    ctx.lineWidth = 1;
                    const nodeCount = this.type === 'boss' ? 8 : 5;
                    for (let ni = 0; ni < nodeCount; ni++) {
                        const a = tAegis * 0.9 + this.visualSeed * 4 + (ni / nodeCount) * Math.PI * 2;
                        const nx = Math.cos(a) * (w * 0.38);
                        const ny = Math.sin(a) * (h * 0.38);
                        ctx.strokeStyle = rainbow[ni % rainbow.length];
                        ctx.beginPath();
                        ctx.moveTo(nx - 4, ny);
                        ctx.lineTo(nx + 4, ny);
                        ctx.moveTo(nx, ny - 4);
                        ctx.lineTo(nx, ny + 4);
                        ctx.stroke();
                    }
                }
                ctx.restore();
            }

            // --- regen: 从底部向上涌动的绿色液体波纹（回血=液体涌动）---
            if (this.affixes.includes('regen')) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const regenPhase = (t35 * 0.6) % 1;
                for (let wave = 0; wave < 3; wave++) {
                    const wavePhase = (regenPhase + wave / 3) % 1;
                    const waveY = h / 2 - wavePhase * h * 1.2;
                    const waveAlpha = (1 - Math.abs(wavePhase - 0.5) * 2) * 0.35 * affixAlpha35;
                    if (waveAlpha <= 0) continue;
                    const grad = ctx.createLinearGradient(0, waveY - 8, 0, waveY + 8);
                    grad.addColorStop(0, `rgba(74, 222, 128, 0)`);
                    grad.addColorStop(0.5, `rgba(74, 222, 128, ${waveAlpha})`);
                    grad.addColorStop(1, `rgba(74, 222, 128, 0)`);
                    ctx.fillStyle = grad;
                    ctx.fillRect(-w / 2, waveY - 8, w, 16);
                }
                ctx.restore();
                // --- regen 词缀核心过曝叠加 ---
                {
                    const coreX = 0, coreY = h * 0.3;
                    const coreR = w * 0.15;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${affixPulseIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
                // --- [ELITE+] regen 精英增强：波纹中夹杂上升气泡 + 波纹边缘高光描边 ---
                if (this.type === 'elite' || this.type === 'boss') {
                    const regenEliteCfg = CONFIG.enemyRender;
                    const bubbleCount = regenEliteCfg.eliteRegenBubbleCount;
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    for (let bi = 0; bi < bubbleCount; bi++) {
                        const bSeed = this.visualSeed * 3 + bi * 1.4;
                        // 气泡水平位置基于 seed，垂直位置基于时间循环
                        const bubbleX = (Math.sin(bSeed) * 0.4) * w;
                        const bubbleRise = ((t35 * (0.3 + bi * 0.07) + bSeed) % 1);
                        const bubbleY = h / 2 - bubbleRise * h * 1.1;
                        if (bubbleY < -h / 2 - 5) continue;
                        const bubbleR = 2 + Math.sin(bSeed * 2) * 1.5;
                        const bubbleAlpha = (1 - Math.abs(bubbleRise - 0.5) * 1.8) * 0.6 * affixAlpha35;
                        if (bubbleAlpha <= 0) continue;
                        ctx.strokeStyle = `rgba(74, 222, 128, ${bubbleAlpha})`;
                        ctx.lineWidth = 1;
                        ctx.shadowColor = '#4ade80';
                        ctx.shadowBlur = _sb(3);
                        ctx.beginPath();
                        ctx.arc(bubbleX, bubbleY, Math.max(1, bubbleR), 0, Math.PI * 2);
                        ctx.stroke();
                    // @section:draw_boss_aura - Boss 专属光环与粒子特效
                    }
                    ctx.restore();
                }
                // --- [BOSS+] regen Boss 增强：生物脉络缠绕（脉络有节奏地搞动）---
                if (this.type === 'boss') {
                    const regenBossCfg = CONFIG.enemyRender;
                    const veinCount = regenBossCfg.bossRegenVeinCount;
                    const veinPulse = (Math.sin(t35 * 1.2 + this.visualSeed * 4) + 1) * 0.5;
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    for (let vi = 0; vi < veinCount; vi++) {
                        const vSeed = this.visualSeed * 6 + vi * 1.05;
                        const vAngle = (vi / veinCount) * Math.PI * 2 + t35 * 0.15;
                        const vR = Math.min(w, h) * (0.3 + Math.sin(vSeed) * 0.15);
                        const vx = Math.cos(vAngle) * vR;
                        const vy = Math.sin(vAngle) * vR;
                        const veinAlpha = (0.15 + veinPulse * 0.2) * affixAlpha35;
                        ctx.strokeStyle = `rgba(74, 222, 128, ${veinAlpha})`;
                        ctx.lineWidth = 1 + veinPulse * 0.8;
                        ctx.shadowColor = '#4ade80';
                        ctx.shadowBlur = _sb(3 + veinPulse * 3);
                        ctx.beginPath();
                        ctx.moveTo(0, 0);
                        const midX = vx * 0.5 + Math.sin(vSeed * 2) * w * 0.12;
                        const midY = vy * 0.5 + Math.cos(vSeed * 1.5) * h * 0.12;
                        ctx.quadraticCurveTo(midX, midY, vx, vy);
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // --- haste: 横向扫过的速度残影线（极速=运动模糊）金黄色 ---
            if (this.affixes.includes('haste')) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const hastePhase = (t35 * 2.5 + this.visualSeed * 3) % 1;
                const lineAlpha = Math.sin(hastePhase * Math.PI) * 0.5 * affixAlpha35;
                ctx.globalAlpha = lineAlpha;
                const lineY = -h / 2 + hastePhase * h;
                const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
                grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
                grad.addColorStop(0.3, 'rgba(250, 204, 21, 0.9)');
                grad.addColorStop(0.7, 'rgba(250, 204, 21, 0.9)');
                grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
                ctx.fillStyle = grad;
                ctx.fillRect(-w / 2, lineY - 1.5, w, 3);
                const phase2 = (hastePhase + 0.4) % 1;
                const lineY2 = -h / 2 + phase2 * h;
                ctx.globalAlpha = Math.sin(phase2 * Math.PI) * 0.3 * affixAlpha35;
                ctx.fillRect(-w / 2, lineY2 - 1, w, 2);
                ctx.restore();
                // --- haste 词缀核心过曝叠加 ---
                {
                    const coreX = w * 0.1, coreY = 0;
                    const coreR = w * 0.15;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${affixPulseIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
                // --- [ELITE+] haste 精英增强：残影线带电弧（折线），颜色变为金紫色交织 ---
                if (this.type === 'elite' || this.type === 'boss') {
                    const hasteCfg = CONFIG.enemyRender;
                    const arcSegs = hasteCfg.eliteHasteArcSegments;
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    // 绘制 2 条电弧折线，跟随残影线的相位
                    for (let ai = 0; ai < 2; ai++) {
                        const arcPhase = (hastePhase + ai * 0.5) % 1;
                        const arcY = -h / 2 + arcPhase * h;
                        const arcAlpha = Math.sin(arcPhase * Math.PI) * 0.55 * affixAlpha35;
                        if (arcAlpha <= 0.01) continue;
                        // 电弧颜色：精英金紫交织，Boss 红金交织
                        const arcColor = this.type === 'boss' ? '239, 68, 68' : '192, 132, 252';
                        ctx.strokeStyle = `rgba(${arcColor}, ${arcAlpha})`;
                        ctx.lineWidth = 1.5;
                        ctx.shadowColor = this.type === 'boss' ? '#ef4444' : '#c084fc';
                        ctx.shadowBlur = _sb(4);
                        // 绘制折线电弧
                        ctx.beginPath();
                        ctx.moveTo(-w / 2, arcY);
                        for (let si = 0; si <= arcSegs; si++) {
                            const sx = -w / 2 + (si / arcSegs) * w;
                            const jitter = (Math.sin(this.visualSeed * 10 + si * 3.7 + arcPhase * 5) * 0.5) * (h * 0.08);
                            ctx.lineTo(sx, arcY + jitter);
                        }
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // --- devour: 从四周向中心收缩的暗红色漩涡（吞噬=向心力）---
            if (this.affixes.includes('devour')) {
                ctx.save();
                ctx.globalCompositeOperation = 'multiply';
                const devourAngle = t35 * 1.8 + this.visualSeed * Math.PI;
                ctx.globalAlpha = 0.55 * affixAlpha35;
                for (let arm = 0; arm < 4; arm++) {
                    const armAngle = devourAngle + arm * Math.PI / 2;
                    const startR = Math.max(w, h) * 0.6;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(armAngle) * startR, Math.sin(armAngle) * startR);
                    ctx.quadraticCurveTo(
                        Math.cos(armAngle + 0.8) * startR * 0.4,
                        Math.sin(armAngle + 0.8) * startR * 0.4,
                        0, 0
                    );
                    const armGrad = ctx.createLinearGradient(
                        Math.cos(armAngle) * startR, Math.sin(armAngle) * startR, 0, 0
                    );
                    armGrad.addColorStop(0, 'rgba(153, 27, 27, 0)');
                    armGrad.addColorStop(1, 'rgba(220, 38, 38, 0.8)');
                    ctx.strokeStyle = armGrad;
                    ctx.lineWidth = 2.5;
                    ctx.stroke();
                }
                ctx.restore();
                // --- devour 词缀核心过曝叠加 ---
                {
                    const coreX = 0, coreY = 0;
                    const coreR = Math.min(w, h) * 0.18;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${affixPulseIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
            }

            // --- healer: 十字形脉冲扩散波（治疗=医疗脉冲）粉色，从中心向外 ---
            if (this.affixes.includes('healer')) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const healPhase = (t35 * 0.8 + this.visualSeed) % 1;
                const healAlpha = (1 - healPhase) * 0.5 * affixAlpha35;
                ctx.globalAlpha = healAlpha;
                const crossW = 6 * (1 - healPhase * 0.5);
                const crossGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) * 0.6 * healPhase + 1);
                crossGrad.addColorStop(0, 'rgba(244, 114, 182, 0.9)');
                crossGrad.addColorStop(1, 'rgba(244, 114, 182, 0)');
                ctx.fillStyle = crossGrad;
                ctx.fillRect(-crossW / 2, -h / 2, crossW, h);
                ctx.fillRect(-w / 2, -crossW / 2, w, crossW);
                ctx.restore();
                // --- healer 词缀核心过曝叠加 ---
                {
                    const coreX = 0, coreY = 0;
                    const coreR = Math.min(w, h) * 0.15;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${affixPulseIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
            }

            // --- jump: 底部弹力压缩线（跳跃=弹簧压缩）青色，底部区域 ---
            if (this.affixes.includes('jump')) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const jumpBounce = Math.abs(Math.sin(t35 * 1.5 + this.visualSeed * 2));
                const lineCount = 4;
                for (let li = 0; li < lineCount; li++) {
                    const lineProgress = li / lineCount;
                    const lineY = h / 2 - lineProgress * h * 0.28 * (1 - jumpBounce * 0.4);
                    const lineW = w * (1 - lineProgress * 0.4);
                    const lineAlpha2 = (1 - lineProgress) * 0.7 * (jumpBounce * 0.4 + 0.15) * affixAlpha35;
                    ctx.globalAlpha = lineAlpha2;
                    ctx.strokeStyle = '#2dd4bf';
                    ctx.lineWidth = 1.5 - lineProgress * 0.5;
                    ctx.beginPath();
                    ctx.moveTo(-lineW / 2, lineY);
                    ctx.lineTo(lineW / 2, lineY);
                    ctx.stroke();
                }
                ctx.restore();
                // --- jump 词缀核心过曝叠加 ---
                {
                    const coreX = 0, coreY = h * 0.35;
                    const coreR = w * 0.12;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${affixPulseIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
            }

            // --- clone: 细胞斑点（分身=细胞分裂），增强质感 ---
            if (this.affixes.includes('clone')) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const spotPositions = [
                    { x: -w * 0.28, y: -h * 0.18 },
                    { x:  w * 0.22, y:  h * 0.12 },
                    { x: -w * 0.08, y:  h * 0.28 },
                    { x:  w * 0.32, y: -h * 0.28 },
                    { x:  w * 0.05, y: -h * 0.05 }
                ];
                spotPositions.forEach((sp, i) => {
                    const pulse = Math.sin(t35 * 0.9 + i * 1.3 + this.visualSeed * 6) * 0.3 + 0.7;
                    const baseR = (4 + this.visualSeed * 4 + i * 1.8) * pulse;
                    const driftX = Math.sin(t35 * 0.7 + i * 2.1) * 2;
                    const driftY = Math.cos(t35 * 0.5 + i * 1.7) * 2;
                    const glowGrad = ctx.createRadialGradient(sp.x + driftX, sp.y + driftY, 0, sp.x + driftX, sp.y + driftY, baseR * 2);
                    glowGrad.addColorStop(0, `rgba(192, 132, 252, ${0.35 * affixAlpha35})`);
                    glowGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
                    ctx.fillStyle = glowGrad;
                    ctx.beginPath();
                    ctx.arc(sp.x + driftX, sp.y + driftY, baseR * 2, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sp.x + driftX, sp.y + driftY, Math.max(1.5, baseR), 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(216, 180, 254, ${0.5 * affixAlpha35})`;
                    ctx.fill();
                });
                ctx.restore();
                // --- clone 词缀核心过曝叠加（淡紫色，与细胞颜色语言一致）---
                {
                    const coreX = 0, coreY = 0;
                    const coreR = Math.min(w, h) * 0.2;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(192, 132, 252, ${affixPulseIntensity * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    ctx.restore();
                }
                // --- [ELITE+] clone 精英增强：身体内部出现重影（小型偶尔偶尔的山山山山）---
                if (this.type === 'elite' || this.type === 'boss') {
                    const cloneEliteCfg = CONFIG.enemyRender;
                    const ghostOffset = cloneEliteCfg.eliteCloneGhostOffset;
                    const ghostAlpha = 0.22 * affixAlpha35;
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    // 在小小偏移处绘制一个缩小版本的本体轮廓（重影）
                    const ghostColor = this.type === 'boss' ? '239, 68, 68' : '192, 132, 252';
                    const ghostDriftX = Math.sin(t35 * 0.4 + this.visualSeed * 3) * ghostOffset;
                    const ghostDriftY = Math.cos(t35 * 0.3 + this.visualSeed * 2) * ghostOffset * 0.6;
                    ctx.strokeStyle = `rgba(${ghostColor}, ${ghostAlpha})`;
                    ctx.lineWidth = 1.5;
                    ctx.shadowColor = `rgba(${ghostColor}, 0.5)`;
                    ctx.shadowBlur = _sb(5);
                    // 重影轮廓：缩小到 0.85 倍
                    ctx.save();
                    ctx.translate(ghostDriftX, ghostDriftY);
                    ctx.scale(0.85, 0.85);
                    if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                        const verts = this.collisionData.vertices;
                        ctx.beginPath();
                        ctx.moveTo(verts[0].x, verts[0].y);
                        for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
                        ctx.closePath();
                        ctx.stroke();
                    } else {
                        ctx.strokeRect(-w/2, -h/2, w, h);
                    }
                    ctx.restore();
                    ctx.restore();
                }
                // --- [BOSS+] clone Boss 增强：周围环绕轨道卫星（小圆点按轨道旋转）---
                if (this.type === 'boss') {
                    const cloneBossCfg = CONFIG.enemyRender;
                    const satCount = cloneBossCfg.bossCloneSatelliteCount;
                    const satOrbitR = Math.max(w, h) * 0.55;
                    const satR = 3.5;
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    for (let si = 0; si < satCount; si++) {
                        const satAngle = (si / satCount) * Math.PI * 2 + t35 * 0.7 + this.visualSeed * Math.PI;
                        const sx = Math.cos(satAngle) * satOrbitR;
                        const sy = Math.sin(satAngle) * satOrbitR;
                        const satAlpha = 0.6 * affixAlpha35;
                        // @section:draw_health_bar - 血条与护盾条绘制
                        const satGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, satR * 2.5);
                        satGrad.addColorStop(0, `rgba(255, 255, 255, ${satAlpha})`);
                        satGrad.addColorStop(0.5, `rgba(192, 132, 252, ${satAlpha * 0.7})`);
                        satGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
                        ctx.fillStyle = satGrad;
                        ctx.beginPath();
                        ctx.arc(sx, sy, satR * 2.5, 0, Math.PI * 2);
                        ctx.fill();
                        // 小圆点本体
                        ctx.fillStyle = `rgba(216, 180, 254, ${satAlpha})`;
                        ctx.beginPath();
                        ctx.arc(sx, sy, satR, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.restore();
                }
            }

            // --- berserk: 橙红色燃烧纹路（狂暴=火焰），从底部蔓延 ---
            if (this.affixes.includes('berserk') && this.temp > 0) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const berserkIntensity = Math.min(1, this.temp / 100);
                const berserkPhase = (t35 * 1.5 + this.visualSeed * 2) % 1;
                const flameH = h * (0.3 + berserkIntensity * 0.5);
                const grad = ctx.createLinearGradient(0, h / 2, 0, h / 2 - flameH);
                grad.addColorStop(0, `rgba(239, 68, 68, ${0.6 * berserkIntensity * affixAlpha35})`);
                grad.addColorStop(0.5, `rgba(249, 115, 22, ${0.3 * berserkIntensity * affixAlpha35})`);
                grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(-w / 2, h / 2);
                const steps = 12;
                for (let si = 0; si <= steps; si++) {
                    const sx = -w / 2 + (si / steps) * w;
                    const flameTop = h / 2 - flameH * (0.6 + Math.sin(berserkPhase * Math.PI * 2 + si * 0.8) * 0.4);
                    ctx.lineTo(sx, flameTop);
                }
                ctx.lineTo(w / 2, h / 2);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                // --- berserk 词缀核心过曝叠加 + 橙色火花点 ---
                if (this.temp > 0) {
                    const berserkIntensityOvg = Math.min(1, this.temp / 100);
                    const coreX = 0, coreY = h * 0.4;
                    const coreR = w * 0.2;
                    const affixPulsePhase = (Date.now() / CONFIG.enemyRender.breathePeriod + this.visualSeed * 2) * Math.PI * 2;
                    const affixPulseIntensity = Math.pow((Math.sin(affixPulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower || 1.5);
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
                    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${affixPulseIntensity * berserkIntensityOvg * CONFIG.enemyRender.affixCoreOverglowAlpha})`);
                    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = coreGrad;
                    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();
                    // 额外绘制 3-4 个橙色火花点，模拟火焰跳动
                    const sparkCount = 3 + Math.floor(this.visualSeed * 2) % 2;
                    for (let si = 0; si < sparkCount; si++) {
                        const sparkSeed = this.visualSeed * 7 + si * 3.7;
                        const sparkX = (Math.sin(sparkSeed + Date.now() / 400) * 0.4) * w;
                        const sparkY = h * 0.2 + Math.abs(Math.sin(sparkSeed * 1.3 + Date.now() / 300)) * h * 0.3;
                        const sparkR = 2 + Math.abs(Math.sin(sparkSeed * 2.1 + Date.now() / 250)) * 2;
                        const sparkAlpha = (0.5 + Math.abs(Math.sin(sparkSeed + Date.now() / 350)) * 0.5) * berserkIntensityOvg;
                        const sparkGrad = ctx.createRadialGradient(sparkX, sparkY, 0, sparkX, sparkY, sparkR);
                        sparkGrad.addColorStop(0, `rgba(255, 200, 50, ${sparkAlpha})`);
                        sparkGrad.addColorStop(1, 'rgba(255, 100, 0, 0)');
                        ctx.fillStyle = sparkGrad;
                        ctx.beginPath(); ctx.arc(sparkX, sparkY, sparkR, 0, Math.PI * 2); ctx.fill();
                    }
                    ctx.restore();
                }
            }

            // --- heavyArmor: 重装钢板纹路 + 铆钉（体积感厚重装甲）---
            if (this.affixes.includes('heavyArmor')) {
                ctx.save();
                const _haBreath = (Math.sin(t35 * 0.6 + this.visualSeed * Math.PI) + 1) * 0.5;
                const _haAlpha = (0.20 + _haBreath * 0.08) * affixAlpha35;
                // 水平装甲板分割线
                ctx.strokeStyle = `rgba(148, 163, 184, ${_haAlpha * 1.4})`;
                ctx.lineWidth = 2;
                const _haPlates = Math.max(2, Math.floor(h / 18));
                for (let pi = 1; pi < _haPlates; pi++) {
                    const _py = -h / 2 + pi * (h / _haPlates);
                    ctx.beginPath();
                    ctx.moveTo(-w / 2 + 3, _py);
                    ctx.lineTo(w / 2 - 3, _py);
                    ctx.stroke();
                }
                // 铆钉（四角 + 板中央）
                const _rivetColor = `rgba(203, 213, 225, ${_haAlpha * 1.8})`;
                ctx.fillStyle = _rivetColor;
                const _rivetR = Math.max(2, w * 0.045);
                const _rx = w / 2 - _rivetR - 3, _ry = h / 2 - _rivetR - 3;
                for (const [rx, ry] of [[-_rx, -_ry], [_rx, -_ry], [-_rx, _ry], [_rx, _ry]]) {
                    ctx.beginPath(); ctx.arc(rx, ry, _rivetR, 0, Math.PI * 2); ctx.fill();
                }
                // 中央钢印纹路（X形加强筋）
                ctx.strokeStyle = `rgba(100, 116, 139, ${_haAlpha * 0.9})`;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(-w * 0.3, -h * 0.25); ctx.lineTo(w * 0.3, h * 0.25);
                ctx.moveTo(w * 0.3, -h * 0.25); ctx.lineTo(-w * 0.3, h * 0.25);
                ctx.stroke();
                // 重装词条：若有_moveCooldown则显示等待回合数
                if (this._moveCooldown > 0 && this.type !== 'boss') {
                    ctx.font = `bold ${Math.floor(Math.min(w, h) * 0.28)}px monospace`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle = `rgba(148, 163, 184, ${0.55 + _haBreath * 0.35})`;
                    ctx.shadowColor = '#475569';
                    ctx.shadowBlur = _sb(4);
                    ctx.fillText(`⏳${this._moveCooldown}`, 0, h * 0.15);
                }
                ctx.restore();
            }
        }

        }

        // === Layer 3.55: V2 基底敌人轮廓美术（尺寸 × 基底 × 词条）===
        // 在通用词缀特效之后、词缀印章之前绘制，让大型敌人的基底身份先于小图标被识别。
        if (this.baseArchetype && this.type !== 'boss') {
            this._drawArchetypeBody(ctx, w, h);
        }
        // === Layer 3.6: 词缀组合标识章（印章图标）===
        // 顶部绘制每个词缀对应的几何印章，让玩家能直观识别词缀组合
        if (this.affixes && this.affixes.length > 0 && this.type !== 'boss' && !this._usesEliteGolemAffixComboSprite) {
            this._drawAffixSigil(ctx, w, h);
        }

        // Boss 本体与叠加装饰在身体裁剪恢复后统一绘制，避免 Sprite 被物理轮廓切断。
        // === Layer 3.9: 精英专属装饰（晶化变异）===
        if (this.type === 'elite') {
            this._drawEliteDecoration(ctx, w, h);
        }

        // === [Phase 5B Task 5.B3] Layer 3.95: Sprite Sheet 覆盖层（在血条和内部特效之后）===
        // Boss 的 sprite 在身体裁剪恢复后完整绘制；这里仅处理非 Boss 敌人。
        if (this._spriteRenderer && this._spriteRenderer.ready && this.type !== 'boss') {
            // [V2 资源协议] 大型基底（cols 或 rows >= 2）需用整个占格作为绘制区，
            // 避免 min(w,h) 把 3×1 装甲横梁压成中央小方块；小型敌人保留原行为。
            const isLargeV2 = !!this.baseArchetype && ((this.gridCols || 1) > 1 || (this.gridRows || 1) > 1);
            ctx.save();
            if (isLargeV2) {
                const padX = 6, padY = 6;
                this._spriteRenderer.draw(ctx, -w/2 + padX, -h/2 + padY, w - padX*2, h - padY*2, 0.92);
            } else if (this._usesEliteGolemAffixComboSprite) {
                const sprSize1 = Math.min(w, h) * 1.10;
                this._spriteRenderer.draw(ctx, -sprSize1/2, h/2 - sprSize1 + h * 0.10, sprSize1, sprSize1, 1);
            } else {
                const sprSize1 = Math.min(w, h);
                this._spriteRenderer.draw(ctx, -sprSize1/2, h/2 - sprSize1, sprSize1, sprSize1, 0.85);
            }
            ctx.restore();
        }
        if (!this._usesEliteGolemAffixComboSprite) {
            this._drawAffixBitmapOverlays(ctx, w, h);
            this._drawEnemyTargetingFallback(ctx, w, h);
        }
        this._drawRuneRewardFallback(ctx, w, h);
        // === Layer 4: 裂纹绘制 (Fissures) - [保持不变] ===

        // **过热 Stage 3**
        if (this.temp >= 67) {
            const crackAlpha = Math.min(1, (this.temp - 60) / 40);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = `rgba(255, 255, 255, ${crackAlpha * 0.9})`;
            ctx.shadowColor = '#f97316'; ctx.shadowBlur = _sb(10); ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            this.fissures.forEach(path => {
                if (path.length < 2) return;
                ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y);
                for(let i=1; i<path.length; i++) ctx.lineTo(path[i].x, path[i].y);
                ctx.stroke();
            });
            ctx.restore();
        }

        // **过冷 Stage 4**
        if (this.temp <= -67 || this.isFrozenCurrentTurn) {
            const crackAlpha = this.isFrozenCurrentTurn ? 0.8 : Math.min(0.6, (Math.abs(this.temp) - 60) / 40);
            ctx.save();
            ctx.globalCompositeOperation = 'overlay';
            ctx.strokeStyle = `rgba(255, 255, 255, ${crackAlpha})`;
            ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'bevel';
            this.fissures.forEach(path => {
                if (path.length < 2) return;
                ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y);
                for(let i=1; i<path.length; i++) ctx.lineTo(path[i].x, path[i].y);
                ctx.stroke();
            });
            ctx.restore();
        }
        // === A2: 战损裂纹（血量联动，Layer 4 新增）===
        // 血量低于 battleDamageFissureThreshold(30%) 时显示深灰色战损裂纹
        // 强度随血量比例线性变化（血量越低，裂纹越明显）
        {
            const hpRatio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
            const threshold = CONFIG.enemyRender.battleDamageFissureThreshold;
            if (hpRatio < threshold && this.fissures.length > 0) {
                // 线性插值：hp 从 threshold 降至 0，alpha 从 0 升至 battleDamageFissureMaxAlpha
                const intensity = (threshold - hpRatio) / threshold;
                const alpha = intensity * CONFIG.enemyRender.battleDamageFissureMaxAlpha;
                ctx.save();
                ctx.strokeStyle = `rgba(15, 23, 42, ${alpha})`;
                ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                this.fissures.forEach(path => {
                    if (path.length < 2) return;
                    ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y);
                    for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
                    ctx.stroke();
                });
                ctx.restore();
            }
        }

        // 检查是否有任何子剑将该敌人作为当前目标 或 在队列中
        const isMarked = typeof game !== 'undefined' && game.sonSwords.some(s =>
            s.active && (s.currentTarget === this || s.targetQueue.includes(this))
        );
        if (isMarked) {
            ctx.save();
            const time = Date.now() / 1000;
            const pulse = Math.sin(time * 10) * 0.2 + 1; // 呼吸脉冲

            // 1. 顶部剑标
            ctx.save();
            ctx.translate(0, -this.height/2 - 30 - Math.sin(time * 5) * 5);
            ctx.fillStyle = '#0ea5e9';
            ctx.shadowBlur = _sb(10);
            ctx.shadowColor = '#0ea5e9';
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('▼', 0, 0);
            ctx.restore();

            // 2. 身体准星光圈
            ctx.strokeStyle = '#0ea5e9';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]); // 虚线
            ctx.beginPath();
            ctx.arc(0, 0, (Math.max(this.width, this.height) / 2 + 10) * pulse, 0, Math.PI * 2);
            ctx.stroke();

            // 3. 四角准星
            ctx.setLineDash([]); // 实线
            const size = Math.max(this.width, this.height) / 2 + 15;
            const len = 10;
            [[-1,-1], [1,-1], [-1,1], [1,1]].forEach(([sx, sy]) => {
                ctx.beginPath();
                ctx.moveTo(sx * size, sy * (size - len));
                ctx.lineTo(sx * size, sy * size);
                ctx.lineTo(sx * (size - len), sy * size);
                ctx.stroke();
            });

            ctx.restore();
        }
        // === Layer 4.9: 内壁微阴影（Inner Vignette）===
        // [立体感] 在内边框之前叠加一层从顶部高光 → 中段透明 → 底部阴影的纵向渐变，
        // 让边框不再贴在一张平面上，而是嵌在带有体积的容器内壁。clip 仍然有效，
        // 渐变会被自动裁剪到本体形状。每帧 1 个 LinearGradient/敌人，开销极低。
        {
            const _innerShadeGrad = ctx.createLinearGradient(0, -h/2, 0, h/2);
            _innerShadeGrad.addColorStop(0, 'rgba(255,255,255,0.05)');
            _innerShadeGrad.addColorStop(0.45, 'rgba(0,0,0,0)');
            _innerShadeGrad.addColorStop(1, 'rgba(0,0,0,0.22)');
            ctx.fillStyle = _innerShadeGrad;
            ctx.fillRect(-w/2, -h/2, w, h);
        }
        const boundaryFrameDrawn = this._drawCollisionFrameBitmap(ctx, w, h);

        // === Layer 5: 内部边框 ===
        // === 边框分级样式（Border Tier）：根据词条数量 + Boss 类型决定边框颜色/线宽 ===
        // @perf-impact: 仅替换 strokeStyle/lineWidth，无额外 Canvas 操作，性能影响极低
        if (!boundaryFrameDrawn && !collisionFrameCandidate) {
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 1; // 默认：0 词条（无特殊边框）
        if (this.type === 'boss') { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2; } // Boss 保持红色基础边框
        if (this.type === 'elite' || this.type === 'boss') {
            const affixCount = this.affixes ? this.affixes.length : 0;
            const tierCfg = CONFIG.enemyRender;
            // 大BOSS（6+ 词条）或 boss 类型：炫彩流光边框（颜色在 D3/E4 流光中动态计算，此处用金色占位）
            const isLargeBoss = this.type === 'boss' && affixCount >= 6;
            // 小BOSS（boss 类型但词条 < 6）或 4-5 词条精英：金边框
            const isGoldTier = (this.type === 'boss' && affixCount < 6) || (this.type === 'elite' && affixCount >= 4);
            if (isLargeBoss) {
                // 炫彩流光：基础边框用金色，流光动态色彩由 E4 节渲染
                ctx.strokeStyle = tierCfg.borderTierGoldColor;
                ctx.lineWidth = tierCfg.borderTierRainbowWidth;
            } else if (isGoldTier) {
                ctx.strokeStyle = tierCfg.borderTierGoldColor;
                ctx.lineWidth = tierCfg.borderTierGoldWidth;
            } else if (affixCount === 3) {
                ctx.strokeStyle = tierCfg.borderTierSilverColor;
                ctx.lineWidth = tierCfg.borderTierSilverWidth;
            } else if (affixCount === 2) {
                ctx.strokeStyle = tierCfg.borderTierBronzeColor;
                ctx.lineWidth = tierCfg.borderTierBronzeWidth;
            } else if (affixCount === 1) {
                ctx.strokeStyle = tierCfg.borderTierIronColor;
                ctx.lineWidth = tierCfg.borderTierIronWidth;
            } else {
                // 0 词条精英：无特殊边框（保持默认灰色）
                ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
            }
        }

        // [新增] 预警时边框闪烁白色
        if (this.actionPhase === 'telegraphing') {
            ctx.strokeStyle = '#ffffff';
            ctx.shadowColor = '#fff';
            ctx.shadowBlur = _sb(15);
        } else if (typeof ctx.strokeStyle === 'string' && ctx.strokeStyle.charAt(0) === '#') {
            // [边缘斜面] 把纯色 strokeStyle 转换为纵向渐变：顶部偏亮 → 中段本色 → 底部偏暗。
            // 单次创建一个 LinearGradient，避免额外 stroke pass，让边框获得方向光感受
            // 而不是平面切边。后续 D3 脉冲光晕仍会读取一次 strokeStyle 做光圈，
            // 此时使用基础色重置避免重复渐变开销。
            const _flat = ctx.strokeStyle;
            const _bevelGrad = ctx.createLinearGradient(0, -h/2, 0, h/2);
            _bevelGrad.addColorStop(0, lerpColor(_flat, '#ffffff', 0.30));
            _bevelGrad.addColorStop(0.45, _flat);
            _bevelGrad.addColorStop(1, lerpColor(_flat, '#000000', 0.40));
            ctx.strokeStyle = _bevelGrad;
        }

        // 根据形状类型选择边框绘制方式：polygon 用多边形，arc 用圆弧，其余用 strokeRect
        if (this.collisionShape === 'polygon' &&
            this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
            // 多边形边框—— Boss 和随从均适用
            ctx.beginPath();
            const verts = this.collisionData.vertices;
            // @section:draw_affix_icons - 词缀图标与状态标记
            ctx.moveTo(verts[0].x, verts[0].y);
            for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
            ctx.closePath();
            ctx.stroke();
        } else if (this.type === 'boss' && this.collisionShape === 'arc' && this.collisionData) {
            const cd = this.collisionData;
            const outerR = cd.radius + cd.thickness * 0.5;
            const innerR = Math.max(0, cd.radius - cd.thickness * 0.5);
            ctx.beginPath();
            if (cd.endAngle - cd.startAngle >= Math.PI * 1.99) {
                ctx.arc(0, 0, outerR, 0, Math.PI * 2, false);
                ctx.stroke();
                if (innerR > 0) {
                    ctx.beginPath();
                    ctx.arc(0, 0, innerR, 0, Math.PI * 2, false);
                    ctx.stroke();
                }
            } else {
                const sa = cd.startAngle;
                const ea = cd.endAngle;
                ctx.moveTo(Math.cos(sa) * outerR, Math.sin(sa) * outerR);
                ctx.arc(0, 0, outerR, sa, ea, false);
                ctx.lineTo(Math.cos(ea) * innerR, Math.sin(ea) * innerR);
                ctx.arc(0, 0, innerR, ea, sa, true);
                ctx.closePath();
                ctx.stroke();
            }
        } else {
            ctx.strokeRect(-w/2, -h/2, w, h);
        }

        this._drawFootprintCue(ctx, w, h, r);

        // === D3: 边框脉冲光晕（Border Pulse Glow）===
        // 仅在 idle 状态下生效，为边框叠加一层缓慢脉冲的 shadowBlur 光晕
        // 升级：使用非线性缓动曲线 + elite/boss 差异化强度 + 峰值过曝高光叠加
        if (this.actionPhase === 'idle') {
            const now = Date.now();
            // boss 脉冲周期缩短（乘以 borderPulseBossPeriodMult），体现威压感
            const pulsePeriod = this.type === 'boss'
                ? CONFIG.enemyRender.borderPulsePeriod * CONFIG.enemyRender.borderPulseBossPeriodMult
                : CONFIG.enemyRender.borderPulsePeriod;
            const pulsePhase = (now / pulsePeriod + this.visualSeed * 0.7) * Math.PI * 2;
            // 升级：使用 Math.pow 非线性缓动曲线，增强极大值停留感
            const pulseIntensity = Math.pow((Math.sin(pulsePhase) + 1) * 0.5, CONFIG.enemyRender.breatheEasingPower);
            // 根据词条数分级应用差异化光晕强度倍率
            let blurMultiplier = 1.0;
            if (this.type === 'boss') blurMultiplier = CONFIG.enemyRender.borderPulseBossMultiplier;
            else if (this.type === 'elite') {
                const _ac = this.affixes ? this.affixes.length : 0;
                // 光晕强度随词条数阶梯升高：铁(0.5) 铜(0.8) 银(1.1) 金(1.8) 炫彩(2.2)
                if (_ac >= 6) blurMultiplier = 2.2;
                else if (_ac >= 4) blurMultiplier = CONFIG.enemyRender.borderPulseEliteMultiplier; // 1.8
                else if (_ac === 3) blurMultiplier = 1.1;
                else if (_ac === 2) blurMultiplier = 0.8;
                else if (_ac === 1) blurMultiplier = 0.5;
                else blurMultiplier = 0.3; // 0 词条几乎无光晕
            }
            const pulseBlur = pulseIntensity * CONFIG.enemyRender.borderPulseBlurMax * blurMultiplier;
            // 边框分级光晕颜色：根据词条数和 Boss 类型匹配对应级别
            let pulseColor = CONFIG.enemyRender.borderPulseColorNormal;
            if (this.type === 'elite' || this.type === 'boss') {
                const _affixCount = this.affixes ? this.affixes.length : 0;
                const _isLargeBoss = this.type === 'boss' && _affixCount >= 6;
                const _isGoldTier = (this.type === 'boss' && _affixCount < 6) || (this.type === 'elite' && _affixCount >= 4);
                if (_isLargeBoss) {
                    // 炫彩流光：光晕颜色随时间循环彩虹渐变
                    const _hue = (Date.now() / 30) % 360;
                    pulseColor = `hsl(${_hue}, 100%, 65%)`;
                } else if (_isGoldTier) {
                    pulseColor = CONFIG.enemyRender.borderTierGoldGlow;
                } else if (_affixCount === 3) {
                    pulseColor = CONFIG.enemyRender.borderTierSilverGlow;
                } else if (_affixCount === 2) {
                    pulseColor = CONFIG.enemyRender.borderTierBronzeGlow;
                } else if (_affixCount === 1) {
                    pulseColor = CONFIG.enemyRender.borderTierIronGlow;
                } else {
                    // 0 词条：使用默认灰色
                    pulseColor = CONFIG.enemyRender.borderPulseColorNormal;
                }
            }
            ctx.shadowColor = pulseColor;
            ctx.shadowBlur = _sb(pulseBlur);
            // 重绘一次边框以应用光晕（不改变已有边框颜色）
            if (this.collisionShape === 'polygon' &&
                this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                ctx.beginPath();
                const verts = this.collisionData.vertices;
                ctx.moveTo(verts[0].x, verts[0].y);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
                ctx.closePath();
                ctx.stroke();
            } else if (this.type === 'boss' && this.collisionShape === 'arc' && this.collisionData) {
                const cd = this.collisionData;
                const outerR = cd.radius + cd.thickness * 0.5;
                ctx.beginPath();
                ctx.arc(0, 0, outerR, 0, Math.PI * 2, false);
                ctx.stroke();
            } else {
                ctx.strokeRect(-w/2, -h/2, w, h);
            }
            // 在 pulseBlur 达到峰值时额外叠加一层 lighter 模式的高光描边，模拟 brightness 过曝效果
            const overglowAlpha = pulseIntensity * CONFIG.enemyRender.borderPulseOverglowAlpha;
            if (overglowAlpha > 0.01) {
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.shadowBlur = 0; // 过曝层不需要额外 shadowBlur
                ctx.strokeStyle = pulseColor.replace('#', 'rgba(').replace(/([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i,
                    (m, r, g, b) => `${parseInt(r,16)}, ${parseInt(g,16)}, ${parseInt(b,16)}, ${overglowAlpha.toFixed(3)})`);
                if (ctx.strokeStyle === pulseColor) {
                    // 如果替换失败，直接使用固定色并设置透明度
                    ctx.globalAlpha = overglowAlpha;
                    ctx.strokeStyle = pulseColor;
                }
                if (this.collisionShape === 'polygon' &&
                    this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                    ctx.beginPath();
                    const verts = this.collisionData.vertices;
                    ctx.moveTo(verts[0].x, verts[0].y);
                    for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
                    ctx.closePath();
                    ctx.stroke();
                } else if (this.type === 'boss' && this.collisionShape === 'arc' && this.collisionData) {
                    const cd = this.collisionData;
                    const outerR = cd.radius + cd.thickness * 0.5;
                    ctx.beginPath();
                    ctx.arc(0, 0, outerR, 0, Math.PI * 2, false);
                    ctx.stroke();
                } else {
                    ctx.strokeRect(-w/2, -h/2, w, h);
                }
                ctx.restore();
            }
        }
        }
        ctx.shadowBlur = 0; // 重置
        this._drawThreatTierBadge(ctx, w, h);

        if (this.swordCracks.length > 0) {
            ctx.save();
            ctx.strokeStyle = '#0ea5e9'; // 飞剑的青色
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.shadowBlur = _sb(5);
            ctx.shadowColor = '#0ea5e9';

            this.swordCracks.forEach(crack => {
                ctx.save();
                ctx.translate(crack.x, crack.y);
                ctx.rotate(crack.angle);
                ctx.scale(crack.scale, crack.scale);

                // 画一个 "X" 或 简单的 "一" 字裂痕
                ctx.beginPath();
                ctx.moveTo(-8, 0);
                ctx.lineTo(8, 0);
                // 稍微加一点分叉
                ctx.moveTo(2, 0); ctx.lineTo(6, -3);
                ctx.moveTo(-2, 0); ctx.lineTo(-5, 3);

                ctx.stroke();
                ctx.restore();
            });
            ctx.restore();
        }

        // [HUD-fix] 血量数字 + 护盾标记 + 状态标签已移至身体裁剪结束之后绘制
        // （见下方 [S_clip] 作用域恢复之后的 _drawDefenseHudBadges 调用），
        // 以免被身体轮廓裁掉、并去除原本难看的黑色底板。

        // 受击闪白 - 使用独立的短时计时器，确保只闪一下而非持续白色
        if (this._hitFlashTimer > 0) {
            const flashDuration = Math.max(1, CONFIG.enemyRender.hitFlashDuration || 1);
            const flashMaxAlpha = CONFIG.enemyRender.hitFlashMaxAlpha ?? 0.16;
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, this._hitFlashTimer / flashDuration) * flashMaxAlpha})`;
            ctx.fillRect(-w/2, -h/2, w, h);
        }

        // === Layer 5.5: 插在身上的子剑 (Stuck Swords) ===
        if (this.stuckSwords && this.stuckSwords.length > 0) {
            this.stuckSwords.forEach(sword => {
                if (!sword.active) return;
                ctx.save();
                // 使用子剑记录的偏移量
                ctx.translate(sword.stuckOffset.x, sword.stuckOffset.y);
                ctx.rotate(sword.angle + Math.PI/2);

                const color = sword.level >= 3 ? '#f43f5e' : (sword.level >= 2 ? '#6366f1' : '#0ea5e9');

                // 深度模拟：只绘制剑柄和护手部分，隐藏剑刃（看上去插进去了）
                // 1. 护手 (Guard)
                ctx.fillStyle = color;
                ctx.fillRect(-6, 2, 12, 3);

                // 2. 剑柄 (Hilt)
                ctx.fillStyle = '#334155';
                ctx.fillRect(-2, 5, 4, 6);

                // 3. 剑首 (Pommel)
                ctx.beginPath();
                ctx.arc(0, 12, 3, 0, Math.PI * 2);
                ctx.fillStyle = color;
                ctx.fill();

                // 4. 剑刃根部 (露出一点点)
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(-3, 0, 6, 2);

                // 5. [新增] 母剑剑穗 (红色下垂)
                if (sword.isMotherBlade) {
                    ctx.restore(); // 暂时退出旋转坐标系，以实现垂直下垂
                    ctx.save();
                    // 重新计算剑首在全局坐标系中的位置
                    // 剑首在局部坐标系是 (0, 12)，旋转后需要变换
                    const pommelLocalY = 12;
                    const angle = sword.angle + Math.PI/2;
                    const pommelX = sword.stuckOffset.x + Math.cos(angle) * 0 - Math.sin(angle) * pommelLocalY;
                    const pommelY = sword.stuckOffset.y + Math.sin(angle) * 0 + Math.cos(angle) * pommelLocalY;

                    ctx.translate(pommelX, pommelY);

                    // 绘制红色剑穗
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    const time = Date.now() / 1000;
                    const swing = Math.sin(time * 3) * 2;
                    ctx.bezierCurveTo(swing, 5, swing * 2, 10, swing, 18);
                    ctx.strokeStyle = '#ef4444'; // 红色
                    ctx.lineWidth = 2;
                    ctx.stroke();

                    // 穗末端
                    ctx.fillStyle = '#ef4444';
                    ctx.beginPath();
                    ctx.arc(swing, 18, 2.5, 0, Math.PI * 2);
                    ctx.fill();
                }

                ctx.restore();
            });
        }

        ctx.restore(); // [S_clip] 身体裁剪作用域结束（仍处于 S1 呼吸/倾斜变换内）

        // === Layer 3.8: Boss 完整本体与上层装饰 ===
        // 裁剪恢复后直接绘制完整透明 Boss Sprite，让美术主体自然戳出物理轮廓；
        // 程序化装饰与破绽 Overlay 保持在本体之上，HUD 继续压在最上层。
        if (this.type === 'boss' && this.bossType) {
            this._drawBossSpriteOutsideCollisionClip(ctx, w, h);
            this._drawBossDecoration(ctx, w, h);
            this._drawBossVulnerabilityOverlay(ctx, w, h);
            this._drawBossRainbowBorder(ctx, w, h);
        }

        // --- 词条特效层：护盾/偏折屏障受击视觉反馈 ---
        // 放在 [S_clip] 裁剪恢复之后，保证外扩帷幕和流光衍射不被物理边界裁掉。
        this._drawDefenseImpactFeedback(ctx, w, h, r);

        // [HUD-fix] 裁剪结束、S1 变换仍生效时绘制 HUD：血量数字 + 护盾标记融合显示，
        // 以及状态标签。这样既贴在敌人身上、又不会被身体轮廓裁掉，也无黑色底板。
        this._drawDefenseHudBadges(ctx, w, h);
        this._drawStatusBadges(ctx, w, h);

        ctx.restore(); // [S1] 敌人本地变换结束

        // === Layer 6: 外部特效 (光环/冰壳) ===

        // **Boss 深渊黑晕（Abyssal Aura）——吸光压迫感**
        if (this.type === 'boss') {
            const abyssalCfg = CONFIG.enemyRender;
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            ctx.shadowColor = abyssalCfg.bossAbyssalAuraColor;
            ctx.shadowBlur = _sb(abyssalCfg.bossAbyssalAuraBlur);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0)'; // 透明描边，仅依靠 shadowBlur 投射阴影
            ctx.lineWidth = 6;
            if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                const verts = this.collisionData.vertices;
                ctx.beginPath();
                ctx.moveTo(verts[0].x, verts[0].y);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
                ctx.closePath();
                ctx.stroke();
            } else if (this.collisionShape === 'arc' && this.collisionData) {
                const cd = this.collisionData;
                ctx.beginPath();
                ctx.arc(0, 0, cd.radius + cd.thickness * 0.5, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                ctx.strokeRect(-w/2 - 3, -h/2 - 3, w + 6, h + 6);
            }
            ctx.restore();
        }

        // **Boss 熔岩脉络（Magma Veins）——动态熔岩纹路呼吸**
        if (this.type === 'boss' && this.actionPhase === 'idle') {
            const magmaCfg = CONFIG.enemyRender;
            const magmaT = Date.now() / 1000;
            const magmaPhase = (magmaT / (magmaCfg.bossMagmaVeinPeriod / 1000) + this.visualSeed * 2) * Math.PI * 2;
            const magmaIntensity = Math.pow((Math.sin(magmaPhase) + 1) * 0.5, 1.5);
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            ctx.globalCompositeOperation = 'screen';
            // 绘制 3 条熔岩纹路，使用 visualSeed 确定起点和方向
            const veinCount = 3;
            for (let vi = 0; vi < veinCount; vi++) {
                const vSeed = this.visualSeed * 5 + vi * 1.7;
                const startX = (Math.sin(vSeed) * 0.45) * w;
                const startY = (Math.cos(vSeed * 1.3) * 0.45) * h;
                const endX = (Math.sin(vSeed + Math.PI * 0.7) * 0.45) * w;
                const endY = (Math.cos(vSeed * 0.8 + 1.2) * 0.45) * h;
                const veinAlpha = magmaCfg.bossMagmaVeinAlpha * magmaIntensity * (0.5 + vi * 0.25);
                const veinGrad = ctx.createLinearGradient(startX, startY, endX, endY);
                veinGrad.addColorStop(0, `rgba(239, 68, 68, 0)`);
                veinGrad.addColorStop(0.3, `rgba(249, 115, 22, ${veinAlpha})`);
                veinGrad.addColorStop(0.7, `rgba(239, 68, 68, ${veinAlpha * 0.8})`);
                veinGrad.addColorStop(1, `rgba(239, 68, 68, 0)`);
                ctx.strokeStyle = veinGrad;
                ctx.lineWidth = 1.5 + magmaIntensity;
                ctx.shadowColor = '#ef4444';
                ctx.shadowBlur = _sb(4 + magmaIntensity * 4);
                ctx.beginPath();
                ctx.moveTo(startX, startY);
                // 中间加一个微小弯曲点
                const midX = (startX + endX) / 2 + (Math.sin(vSeed * 3) * 0.2) * w;
                const midY = (startY + endY) / 2 + (Math.cos(vSeed * 2.5) * 0.2) * h;
                ctx.quadraticCurveTo(midX, midY, endX, endY);
                // @section:draw_boss_name_plate - Boss 名牌与阶段指示器
                ctx.stroke();
            }
            ctx.restore();
        }

        // **Boss 狂暴闪烁（Berserk Flicker）——狂暴后外壳层层剥落暴露白核**
        if (this.type === 'boss' && this.berserked) {
            const flickerCfg = CONFIG.enemyRender;
            const flickerT = Date.now() / 1000;
            // 高频闪烁：使用 sin 高频振荡模拟闪烁
            const flickerRaw = Math.sin(flickerT * flickerCfg.bossBerserkFlickerHz * Math.PI * 2 + this.visualSeed * 10);
            const flickerIntensity = Math.pow(Math.max(0, flickerRaw), 3); // 仅保留峰值阶段
            if (flickerIntensity > 0.05) {
                ctx.save();
                ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
                ctx.globalCompositeOperation = 'lighter';
                const flickerGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) * 0.6);
                flickerGrad.addColorStop(0, `rgba(255, 255, 255, ${flickerCfg.bossBerserkCoreAlpha * flickerIntensity})`);
                flickerGrad.addColorStop(0.4, `rgba(239, 68, 68, ${flickerCfg.bossBerserkCoreAlpha * flickerIntensity * 0.5})`);
                flickerGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
                ctx.fillStyle = flickerGrad;
                ctx.beginPath();
                ctx.arc(0, 0, Math.max(w, h) * 0.6, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        // **Viridis 狂暴状态: 绿色脉冲光晕**
        if (this.type === 'boss' && this.bossType === 'viridis' && this.berserked) {
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            const viridisTime = Date.now() / 1000;
            // 双层脉冲光晕：外层慢脉冲 + 内层快脉冲
            const outerPulse = (Math.sin(viridisTime * 1.8) + 1) * 0.5;  // 慢脉冲
            const innerPulse = (Math.sin(viridisTime * 3.5 + 1.2) + 1) * 0.5; // 快脉冲
            // 外层光晕（大圆，半透明）
            ctx.shadowColor = '#22c55e';
            ctx.shadowBlur = _sb(20 + outerPulse * 15);
            ctx.strokeStyle = `rgba(34, 197, 94, ${0.4 + outerPulse * 0.35})`;
            ctx.lineWidth = 3;
            // 外层光晕：跟随 Boss 形状
            if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                const verts = this.collisionData.vertices;
                ctx.beginPath();
                ctx.moveTo(verts[0].x * 1.08, verts[0].y * 1.08);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x * 1.08, verts[i].y * 1.08);
                ctx.closePath();
                ctx.stroke();
            } else {
                ctx.beginPath(); ctx.roundRect(-w/2 - 5, -h/2 - 5, w + 10, h + 10, r + 3); ctx.stroke();
            }
            // 内层光晕（小圆，较亮）
            ctx.shadowBlur = _sb(10 + innerPulse * 8);
            ctx.strokeStyle = `rgba(74, 222, 128, ${0.3 + innerPulse * 0.4})`;
            ctx.lineWidth = 1.5;
            if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                const verts = this.collisionData.vertices;
                ctx.beginPath();
                ctx.moveTo(verts[0].x * 1.03, verts[0].y * 1.03);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x * 1.03, verts[i].y * 1.03);
                ctx.closePath();
                ctx.stroke();
            } else {
                ctx.beginPath(); ctx.roundRect(-w/2 - 2, -h/2 - 2, w + 4, h + 4, r + 1); ctx.stroke();
            }
            ctx.restore();
        }

        // **过热 Stage 4: 炙热发光边框**
        if (this.temp >= 100) {
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            const pulse = (Math.sin(Date.now() / 200) + 1) * 0.5;
            ctx.shadowColor = '#f97316';
            ctx.shadowBlur = _sb(15 + pulse * 10);
            ctx.strokeStyle = `rgba(251, 146, 60, ${0.6 + pulse * 0.4})`;
            ctx.lineWidth = 3;
            if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                // 多边形敌人（Boss 或异形随从）：沿多边形轮廓绘制，略微放大
                const verts = this.collisionData.vertices;
                ctx.beginPath();
                ctx.moveTo(verts[0].x * 1.04, verts[0].y * 1.04);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x * 1.04, verts[i].y * 1.04);
                ctx.closePath();
                ctx.stroke();
            } else if (this.collisionShape === 'arc' && this.collisionData) {
                // 圆弧形 Boss：沿外圆弧绘制
                const cd = this.collisionData;
                const outerR = (cd.radius + cd.thickness * 0.5) * 1.05;
                ctx.beginPath();
                ctx.arc(0, 0, outerR, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                // 默认 AABB 矩形敌人
                ctx.beginPath(); ctx.roundRect(-w/2 - 2, -h/2 - 2, w + 4, h + 4, r); ctx.stroke();
            }
            ctx.restore();
        }

        // **过冷 Stage 4: 冰封外壳 - [修复：贴合敌人形状绘制]**
        if (this.temp <= -100 || this.isFrozenCurrentTurn) {
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));

            // 冰的颜色：边框亮白/青，内部半透明
            ctx.strokeStyle = 'rgba(207, 250, 254, 0.9)'; // 亮青白
            ctx.fillStyle = 'rgba(165, 243, 252, 0.25)';  // 内部淡淡的冻结感
            ctx.shadowColor = '#06b6d4';
            ctx.shadowBlur = _sb(10);
            ctx.lineJoin = 'bevel';
            ctx.lineWidth = 2;

            if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                // --- 多边形敌人（Boss 或异形随从）：沿多边形轮廓绘制冰壳，略微放大 ---
                const verts = this.collisionData.vertices;
                const scale = 1.06; // 冰壳略大于本体
                ctx.beginPath();
                ctx.moveTo(verts[0].x * scale, verts[0].y * scale);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x * scale, verts[i].y * scale);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                // 冰面反光：沿多边形第一条边方向绘制斜光
                ctx.shadowBlur = 0;
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(verts[0].x * 0.5, verts[0].y * 0.5);
                ctx.lineTo(verts[1].x * 0.5, verts[1].y * 0.5);
                ctx.stroke();
            } else if (this.collisionShape === 'arc' && this.collisionData) {
                // --- 圆弧形 Boss：沿外圆绘制冰壳 ---
                const cd = this.collisionData;
                const outerR = (cd.radius + cd.thickness * 0.5) * 1.06;
                const innerR = Math.max(0, cd.radius - cd.thickness * 0.5) * 0.94;
                ctx.beginPath();
                ctx.arc(0, 0, outerR, 0, Math.PI * 2, false);
                if (innerR > 0) {
                    ctx.moveTo(innerR, 0);
                    ctx.arc(0, 0, innerR, 0, Math.PI * 2, true);
                }
                ctx.fill();
                ctx.stroke();

                // 冰面反光
                ctx.shadowBlur = 0;
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(0, 0, outerR * 0.85, Math.PI * 1.1, Math.PI * 1.4);
                ctx.stroke();
            } else {
                // --- 默认 AABB 矩形敌人：切角冰块多边形 ---
                const borderW = w + 8;
                const borderH = h + 8;
                ctx.beginPath();
                // 左上角 (切角)
                ctx.moveTo(-borderW/2 + 5, -borderH/2);
                // 右上角
                ctx.lineTo(borderW/2 - 2, -borderH/2);
                ctx.lineTo(borderW/2, -borderH/2 + 5);
                // 右下角
                ctx.lineTo(borderW/2, borderH/2 - 3);
                ctx.lineTo(borderW/2 - 5, borderH/2);
                // 左下角
                ctx.lineTo(-borderW/2 + 2, borderH/2);
                ctx.lineTo(-borderW/2, borderH/2 - 5);
                // 回到左上
                ctx.lineTo(-borderW/2, -borderH/2 + 5);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                // 冰面反光
                ctx.shadowBlur = 0;
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(-w/4, -h/2);
                ctx.lineTo(-w/2, -h/4);
                ctx.moveTo(w/4, h/2);
                ctx.lineTo(w/2, h/4);
                ctx.stroke();
            }

            ctx.restore();
        }

        // [BurnEffect] 持续燃烧视觉特效（世界坐标空间，PixiJS 优先 / Canvas 2D 回退）
        if (this._burnEffect) {
            this._burnEffect.draw(ctx);
        }

        // [ElectrocuteEffect] 持续电弧视觉特效（世界坐标空间）
        if (this._electrocuteEffect) {
            this._electrocuteEffect.draw(ctx);
        }

        // [VenomEffect] 持续毒液视觉特效（世界坐标空间）
        if (this._venomEffect) {
            this._venomEffect.draw(ctx);
        }

        // [WindMarkEffect] 持续风场视觉特效（世界坐标空间）
        if (this._windMarkEffect) {
            this._windMarkEffect.draw(ctx);
        }

        // [BounceArcEffect] 弹跳动能弧线（世界坐标空间，Phase 2.7）
        if (this._bounceArcEffect) {
            this._bounceArcEffect.draw(ctx);
        }

        // [ScatterBurstEffect] 散射星爆（世界坐标空间，Phase 2.9）
        if (this._scatterBurstEffect) {
            this._scatterBurstEffect.draw(ctx);
        }

        // [EchoRippleEffect] 回响波纹（世界坐标空间，Phase 2.11）
        if (this._echoRippleEffect) {
            this._echoRippleEffect.draw(ctx);
        }

        // === Layer 6.8: 遗物标记敌人专属金边 (Relic Reward Border) ===
        // @perf-impact: 遗物金边使用 shadowBlur + createRadialGradient + 流光描边，已通过 rewardHaloEnabled/rewardRuneCount/rewardCrystalCount 三档门控。
        // [V3] 奖励敌人当前只承载 relic；旧 chaos/pure 字段不再进入视觉标记入口。
        const _effectiveRewardType = readEnemyRelicCarrier(this) ? 'relic' : null;
        if (_effectiveRewardType === 'relic' && this.actionPhase === 'idle') {
            const _relicFrameW = this.width || w;
            const _relicFrameH = this.height || h;
            const _relicFrameR = Math.max(r + 2, Math.min(_relicFrameW, _relicFrameH) * 0.08);
            const _perfBudget = (typeof game !== 'undefined' && game.perfQualityLevel)
                ? CONFIG.performance[game.perfQualityLevel]
                : CONFIG.performance.high;
            if (_perfBudget.rewardHaloEnabled) {
                const _rc = CONFIG.enemyRender;
                const _now = Date.now();

                if (_effectiveRewardType === 'relic') {
                    // --- 遗物（relic）：「实体金属边框」风格 ---
                    // 不再用悬浮皇冠/中心晶核，而是在敌人轮廓内侧嵌入一层真实金材质装饰框。
                    const _relicPhase = (_now / _rc.relicHaloPeriod + this.visualSeed * 0.5) * Math.PI * 2;
                    const _relicIntensity = (Math.sin(_relicPhase) + 1) * 0.5;
                    ctx.save();
                    ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
                    this._drawRelicMaterialFrame(ctx, _relicFrameW, _relicFrameH, _relicFrameR, {
                        detail: true,
                        intensity: _relicIntensity,
                        inset: 2
                    });
                    ctx.restore();

                } else if (_effectiveRewardType === 'chaos_essence') {
                    // --- 混沌精华（chaos_essence）：「混沌侵蚀」风格 ---
                    // 借用精英 E1 晶化切面（紫/红混沌版）+ 快速旋转混沌晶核 + 六芒星符文
                    const _chaosPhase = (_now / _rc.chaosHaloPeriod + this.visualSeed * 0.8) * Math.PI * 2;
                    const _chaosIntensity = (Math.sin(_chaosPhase) + 1) * 0.5;
                    const _chaosT = _now / 1000;
                    ctx.save();
                    ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));

                    // --- C1: 混沌晶化切面（借用精英 E1，紫/红混沌色系）---
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    const _chaosFacetAlpha = _rc.chaosCrystalFacetAlpha * (0.7 + _chaosIntensity * 0.3);
                    const _chaosFacetColors = ['rgba(168, 85, 247, ', 'rgba(239, 68, 68, ', 'rgba(196, 80, 220, '];
                    for (let _fi = 0; _fi < 3; _fi++) {
                        const _fSeed = this.visualSeed * 7 + _fi * 2.3;
                        // 切面随时间缓慢变形（体现混沌不稳定性）
                        const _fDrift = _chaosT * 0.3 + _fi * 1.1;
                        const _fx1 = (Math.sin(_fSeed + _fDrift * 0.1) * 0.5) * w;
                        const _fy1 = (Math.cos(_fSeed * 1.3 + _fDrift * 0.08) * 0.5) * h;
                        const _fx2 = (Math.sin(_fSeed + 1.2 + _fDrift * 0.07) * 0.5) * w;
                        const _fy2 = (Math.cos(_fSeed * 0.9 + 0.8 + _fDrift * 0.09) * 0.5) * h;
                        const _fx3 = (Math.sin(_fSeed + 2.4 + _fDrift * 0.06) * 0.5) * w;
                        const _fy3 = (Math.cos(_fSeed * 1.1 + 1.6 + _fDrift * 0.11) * 0.5) * h;
                        ctx.beginPath();
                        ctx.moveTo(_fx1, _fy1);
                        ctx.lineTo(_fx2, _fy2);
                        ctx.lineTo(_fx3, _fy3);
                        ctx.closePath();
                        ctx.fillStyle = `${_chaosFacetColors[_fi % _chaosFacetColors.length]}${(_chaosFacetAlpha * (0.6 + _fi * 0.2)).toFixed(3)})`;
                        ctx.fill();
                    }
                    ctx.restore();

                    // --- C2: 混沌晶核（快速旋转，体现混沌不稳定）---
                    const _chaosCoreR = Math.min(w, h) * _rc.chaosCoreRadiusRatio;
                    const _chaosCoreAngle = _chaosT * _rc.chaosCoreRotateSpeed + this.visualSeed * Math.PI;
                    ctx.save();
                    ctx.rotate(_chaosCoreAngle);
                    const _chaosCoreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, _chaosCoreR);
                    _chaosCoreGrad.addColorStop(0, `rgba(255, 200, 255, ${0.9 * (0.5 + _chaosIntensity * 0.5)})`);
                    _chaosCoreGrad.addColorStop(0.4, `rgba(168, 85, 247, ${0.7 * (0.4 + _chaosIntensity * 0.6)})`);
                    _chaosCoreGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
                    ctx.fillStyle = _chaosCoreGrad;
                    ctx.shadowColor = '#a855f7';
                    ctx.shadowBlur = _sb(8 + _chaosIntensity * 7);
                    // 不规则多边形晶核（5顶点，体现混沌不规则）
                    ctx.beginPath();
                    for (let _pi = 0; _pi < 5; _pi++) {
                        const _pAngle = (_pi / 5) * Math.PI * 2 - Math.PI / 2;
                        const _pR = _chaosCoreR * (0.7 + (_pi % 2) * 0.3);
                        const _px = Math.cos(_pAngle) * _pR;
                        const _py = Math.sin(_pAngle) * _pR;
                        if (_pi === 0) ctx.moveTo(_px, _py); else ctx.lineTo(_px, _py);
                    }
                    ctx.closePath();
                    ctx.fill();
                    // 晶核描边（紫红交替）
                    ctx.strokeStyle = `rgba(239, 68, 68, ${0.5 + _chaosIntensity * 0.4})`;
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                    ctx.restore();

                    // --- C3: 双圈混沌光晕描边 ---
                    ctx.shadowColor = _rc.chaosHaloColorInner;
                    ctx.shadowBlur = _sb(_chaosIntensity * _rc.chaosHaloBlurMax);
                    const _chaosAlpha = _chaosIntensity * _rc.chaosHaloStrokeAlpha;
                    ctx.strokeStyle = `rgba(168, 85, 247, ${_chaosAlpha})`;
                    ctx.lineWidth = 2;
                    if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                        const _verts = this.collisionData.vertices;
                        ctx.beginPath();
                        ctx.moveTo(_verts[0].x * 1.10, _verts[0].y * 1.10);
                        for (let _i = 1; _i < _verts.length; _i++) ctx.lineTo(_verts[_i].x * 1.10, _verts[_i].y * 1.10);
                        ctx.closePath();
                        ctx.stroke();
                    } else {
                        ctx.beginPath();
                        ctx.roundRect(-w/2 - 6, -h/2 - 6, w + 12, h + 12, r + 3);
                        ctx.stroke();
                    }
                    ctx.shadowColor = _rc.chaosHaloColorOuter;
                    ctx.strokeStyle = `rgba(239, 68, 68, ${_chaosAlpha * 0.65})`;
                    ctx.lineWidth = 1.5;
                    if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                        const _verts = this.collisionData.vertices;
                        ctx.beginPath();
                        ctx.moveTo(_verts[0].x * 1.19, _verts[0].y * 1.19);
                        for (let _i = 1; _i < _verts.length; _i++) ctx.lineTo(_verts[_i].x * 1.19, _verts[_i].y * 1.19);
                        ctx.closePath();
                        ctx.stroke();
                    } else {
                        ctx.beginPath();
                        ctx.roundRect(-w/2 - 13, -h/2 - 13, w + 26, h + 26, r + 7);
                        ctx.stroke();
                    }

                    // --- C4: 旋转六芒星符文粒子（替换原有符文，更具魔法感）---
                    const _chaosRuneCount = _perfBudget.rewardRuneCount;
                    if (_chaosRuneCount > 0) {
                        // 六芒星 ✡ 和混沌符文交替，颜色紫/红交替
                        const _chaosRunes = ['✡', '✦', '✡', '✦'];
                        const _orbitR = Math.max(w, h) * _rc.chaosRuneOrbitRadius;
                        const _baseAngle = _now * _rc.chaosRuneRotateSpeed;
                        ctx.font = `bold ${_rc.chaosRuneFontSize}px sans-serif`;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        for (let _ri = 0; _ri < _chaosRuneCount; _ri++) {
                            const _angle = _baseAngle + (_ri / _chaosRuneCount) * Math.PI * 2;
                            const _rx = Math.cos(_angle) * _orbitR;
                            const _ry = Math.sin(_angle) * _orbitR;
                            const _runeAlpha = 0.55 + _chaosIntensity * 0.45;
                            ctx.shadowColor = _ri % 2 === 0 ? _rc.chaosHaloColorInner : _rc.chaosHaloColorOuter;
                            ctx.shadowBlur = _sb(8);
                            ctx.fillStyle = _ri % 2 === 0
                                ? `rgba(168, 85, 247, ${_runeAlpha})`
                                : `rgba(239, 68, 68, ${_runeAlpha})`;
                            ctx.fillText(_chaosRunes[_ri % _chaosRunes.length], _rx, _ry);
                        }
                    }
                    ctx.restore();

                // @section:draw_attack_indicators - 攻击预警指示器绘制
                } else if (_effectiveRewardType === 'pure_essence') {
                    // --- 纯净精华（pure_essence）：「晶化净化」风格 ---
                    // 借用精英 E2 虚空晶核（冰晶版）+ E3 过曝叠加 + 六角雪花旋转
                    const _purePhase = (_now / _rc.pureHaloPeriod + this.visualSeed * 0.6) * Math.PI * 2;
                    const _pureIntensity = Math.pow((Math.sin(_purePhase) + 1) * 0.5, 1.5); // 非线性缓动
                    const _pureT = _now / 1000;
                    ctx.save();
                    ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));

                    // --- P1: 冰晶切面（借用精英 E1，白/蓝冰晶色系）---
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    const _pureFacetAlpha = _rc.pureCrystalFacetAlpha * (0.6 + _pureIntensity * 0.4);
                    const _pureFacetColors = ['rgba(219, 234, 254, ', 'rgba(147, 197, 253, ', 'rgba(255, 255, 255, '];
                    for (let _fi = 0; _fi < 3; _fi++) {
                        const _fSeed = this.visualSeed * 7 + _fi * 2.3;
                        const _fx1 = (Math.sin(_fSeed) * 0.5) * w;
                        const _fy1 = (Math.cos(_fSeed * 1.3) * 0.5) * h;
                        const _fx2 = (Math.sin(_fSeed + 1.2) * 0.5) * w;
                        const _fy2 = (Math.cos(_fSeed * 0.9 + 0.8) * 0.5) * h;
                        const _fx3 = (Math.sin(_fSeed + 2.4) * 0.5) * w;
                        const _fy3 = (Math.cos(_fSeed * 1.1 + 1.6) * 0.5) * h;
                        ctx.beginPath();
                        ctx.moveTo(_fx1, _fy1);
                        ctx.lineTo(_fx2, _fy2);
                        ctx.lineTo(_fx3, _fy3);
                        ctx.closePath();
                        ctx.fillStyle = `${_pureFacetColors[_fi % _pureFacetColors.length]}${(_pureFacetAlpha * (0.5 + _fi * 0.25)).toFixed(3)})`;
                        ctx.fill();
                    }
                    ctx.restore();

                    // --- P2: 冰晶核心（借用精英 E2，白/蓝渐变，缓慢旋转）---
                    const _pureCoreR = Math.min(w, h) * _rc.pureCoreRadiusRatio;
                    const _pureCoreAngle = _pureT * _rc.pureCoreRotateSpeed + this.visualSeed * Math.PI;
                    ctx.save();
                    ctx.rotate(_pureCoreAngle);
                    const _pureCoreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, _pureCoreR);
                    _pureCoreGrad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * (0.6 + _pureIntensity * 0.4)})`);
                    _pureCoreGrad.addColorStop(0.5, `rgba(191, 219, 254, ${0.7 * (0.5 + _pureIntensity * 0.5)})`);
                    _pureCoreGrad.addColorStop(1, 'rgba(96, 165, 250, 0)');
                    ctx.fillStyle = _pureCoreGrad;
                    ctx.shadowColor = '#bfdbfe';
                    ctx.shadowBlur = _sb(8 + _pureIntensity * 6);
                    // 六边形晶核（体现冰晶结构）
                    ctx.beginPath();
                    for (let _pi = 0; _pi < 6; _pi++) {
                        const _pAngle = (_pi / 6) * Math.PI * 2 - Math.PI / 6;
                        const _px = Math.cos(_pAngle) * _pureCoreR;
                        const _py = Math.sin(_pAngle) * _pureCoreR;
                        if (_pi === 0) ctx.moveTo(_px, _py); else ctx.lineTo(_px, _py);
                    }
                    ctx.closePath();
                    ctx.fill();
                    // 晶核描边（冰蓝色）
                    ctx.strokeStyle = `rgba(147, 197, 253, ${0.5 + _pureIntensity * 0.4})`;
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                    ctx.restore();

                    // --- P3: 晶核过曝叠加（借用精英 E3，lighter 模式白色能量溢出）---
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const _pureOverglowR = _pureCoreR * 1.8;
                    const _pureOverglowGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, _pureOverglowR);
                    _pureOverglowGrad.addColorStop(0, `rgba(191, 219, 254, ${_rc.pureCoreOverglowAlpha * _pureIntensity})`);
                    _pureOverglowGrad.addColorStop(1, 'rgba(191, 219, 254, 0)');
                    ctx.fillStyle = _pureOverglowGrad;
                    ctx.beginPath();
                    ctx.arc(0, 0, _pureOverglowR, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();

                    // --- P4: 外圈蓝白光晕描边（双层）---
                    ctx.shadowColor = _rc.pureHaloColorOuter;
                    ctx.shadowBlur = _sb(_pureIntensity * _rc.pureHaloBlurMax);
                    const _pureAlpha = _pureIntensity * _rc.pureHaloStrokeAlpha;
                    ctx.strokeStyle = `rgba(191, 219, 254, ${_pureAlpha})`;
                    ctx.lineWidth = 2;
                    if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                        const _verts = this.collisionData.vertices;
                        ctx.beginPath();
                        ctx.moveTo(_verts[0].x * 1.12, _verts[0].y * 1.12);
                        for (let _i = 1; _i < _verts.length; _i++) ctx.lineTo(_verts[_i].x * 1.12, _verts[_i].y * 1.12);
                        ctx.closePath();
                        ctx.stroke();
                    } else {
                        ctx.beginPath();
                        ctx.roundRect(-w/2 - 8, -h/2 - 8, w + 16, h + 16, r + 4);
                        ctx.stroke();
                    }
                    // 内圈纯白光晕（lighter 模式叠加）
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.shadowColor = _rc.pureHaloColorInner;
                    ctx.shadowBlur = _sb(_pureIntensity * _rc.pureHaloBlurMax * 0.5);
                    ctx.strokeStyle = `rgba(255, 255, 255, ${_pureAlpha * 0.45})`;
                    ctx.lineWidth = 1.5;
                    if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                        const _verts = this.collisionData.vertices;
                        ctx.beginPath();
                        ctx.moveTo(_verts[0].x * 1.06, _verts[0].y * 1.06);
                        for (let _i = 1; _i < _verts.length; _i++) ctx.lineTo(_verts[_i].x * 1.06, _verts[_i].y * 1.06);
                        ctx.closePath();
                        ctx.stroke();
                    } else {
                        ctx.beginPath();
                        ctx.roundRect(-w/2 - 3, -h/2 - 3, w + 6, h + 6, r + 2);
                        ctx.stroke();
                    }
                    ctx.restore();

                    // --- P5: 六角雪花形旋转晶体（替换原有菱形，更符合"纯净"语义）---
                    const _pureCrystalCount = _perfBudget.rewardCrystalCount;
                    if (_pureCrystalCount > 0) {
                        const _orbitR = Math.max(w, h) * _rc.pureCrystalOrbitRadius;
                        const _baseAngle = _now * _rc.pureCrystalRotateSpeed;
                        for (let _ci = 0; _ci < _pureCrystalCount; _ci++) {
                            const _angle = _baseAngle + (_ci / _pureCrystalCount) * Math.PI * 2;
                            const _cx = Math.cos(_angle) * _orbitR;
                            const _cy = Math.sin(_angle) * _orbitR;
                            const _cSize = _rc.pureCrystalSize;
                            const _crystalAlpha = 0.45 + _pureIntensity * 0.55;
                            ctx.shadowColor = _rc.pureHaloColorOuter;
                            ctx.shadowBlur = _sb(8);
                            // 绘制六角雪花形（6个顶点的星形）
                            ctx.beginPath();
                            for (let _si = 0; _si < 6; _si++) {
                                const _sAngle = (_si / 6) * Math.PI * 2 - Math.PI / 6;
                                // 外顶点
                                const _ox = _cx + Math.cos(_sAngle) * _cSize;
                                const _oy = _cy + Math.sin(_sAngle) * _cSize;
                                // 内顶点（星形凹入）
                                const _iAngle = _sAngle + Math.PI / 6;
                                const _ix = _cx + Math.cos(_iAngle) * _cSize * 0.4;
                                const _iy = _cy + Math.sin(_iAngle) * _cSize * 0.4;
                                if (_si === 0) ctx.moveTo(_ox, _oy);
                                else ctx.lineTo(_ox, _oy);
                                ctx.lineTo(_ix, _iy);
                            }
                            ctx.closePath();
                            ctx.fillStyle = `rgba(219, 234, 254, ${_crystalAlpha})`;
                            ctx.fill();
                            // 雪花描边（纯白）
                            ctx.strokeStyle = `rgba(255, 255, 255, ${_crystalAlpha * 0.7})`;
                            ctx.lineWidth = 0.8;
                            ctx.stroke();
                        }
                    }
                    ctx.restore();
                }

            } else {
                // @perf-impact: low 档遗物标记保留同一套金属材质框，关闭 shadowBlur 与动态发光，只保留固定描边/角标/铆钉。
                ctx.save();
                ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
                this._drawRelicMaterialFrame(ctx, _relicFrameW, _relicFrameH, _relicFrameR, {
                    detail: false,
                    intensity: 0.25,
                    inset: 2
                });
                ctx.restore();
            }
        }

        // --- Enemy intent telegraph: bitmap icon + countdown instrument ---
        // @perf-impact: enemy intent telegraph adds one cached bitmap draw, ring strokes, and a static panel; high/medium use shadowBlur glow, low keeps the same semantic panel without glow or extra particles.
        if (this.actionPhase === 'telegraphing' && this.actionIcon) {
            ctx.save();
            const _intent = this.telegraphIntent || {
                icon: this.actionIcon,
                label: this.actionName || '',
                color: '#ffffff',
                severity: 1
            };
            const _teleCfg = CONFIG.enemyRender;
            const _duration = Math.max(1, _teleCfg.telegraphDuration || 48);
            const _progress = Math.max(0, Math.min(1, this.telegraphTimer / _duration));
            const _pulse = 0.5 + Math.sin((1 - _progress) * Math.PI * 8) * 0.5;
            const _severity = Math.max(1, Math.min(4, _intent.severity || 1));
            const _label = String(_intent.label || this.actionName || '');
            const _perfBudget = (typeof game !== 'undefined' && game.perfQualityLevel)
                ? CONFIG.performance[game.perfQualityLevel]
                : CONFIG.performance.high;
            const _glowEnabled = _perfBudget.enemyTelegraphGlow !== false;
            const _iconKey = TELEGRAPH_ICON_AFFIX_BY_KEY[_intent.key] || _intent.key;
            const _intentIcon = getUiBitmap(_intent.iconSrc || ENEMY_AFFIX_ICON_MAP[_iconKey]);
            let _labelSize = _teleCfg.telegraphLabelSize || 12;
            ctx.font = `bold ${_labelSize}px sans-serif`;
            const _targetPanelW = Math.max(this.width + 30, ctx.measureText(_label).width + 74);
            const _panelW = Math.max(108, Math.min(156, _targetPanelW));
            const _panelH = 48;
            const _maxLabelW = Math.max(42, _panelW - 66);
            while (_labelSize > 9 && ctx.measureText(_label).width > _maxLabelW) {
                _labelSize -= 1;
                ctx.font = `bold ${_labelSize}px sans-serif`;
            }
            const _iconY = this.pos.y - this.height / 2 - (_teleCfg.telegraphYOffset || 42);
            const _scale = 1 + _pulse * 0.045 + _severity * 0.012;
            const _edgeColor = _intent.color || '#ffffff';
            const _iconX = -_panelW / 2 + 25;

            ctx.translate(this.pos.x, _iconY);
            ctx.scale(_scale, _scale);

            ctx.fillStyle = _glowEnabled
                ? `rgba(8, 13, 24, ${0.86 + _pulse * 0.06})`
                : 'rgba(8, 13, 24, 0.94)';
            ctx.strokeStyle = _edgeColor;
            ctx.lineWidth = 1.5 + _severity * 0.3;
            ctx.shadowColor = _edgeColor;
            ctx.shadowBlur = _glowEnabled ? _sb(7 + _severity * 4 + _pulse * 5) : 0;
            ctx.beginPath();
            ctx.roundRect(-_panelW / 2, -_panelH / 2, _panelW, _panelH, _teleCfg.telegraphPanelRadius || 11);
            ctx.fill();
            ctx.stroke();

            ctx.shadowBlur = 0;
            ctx.globalAlpha = 0.7;
            ctx.strokeStyle = 'rgba(248, 250, 252, 0.18)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-_panelW / 2 + 44, -_panelH / 2 + 9);
            ctx.lineTo(_panelW / 2 - 10, -_panelH / 2 + 9);
            ctx.stroke();
            ctx.globalAlpha = 1;

            ctx.fillStyle = 'rgba(2, 6, 23, 0.76)';
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(_iconX, 0, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(_iconX, 0, 18.5, -Math.PI / 2, Math.PI * 1.5);
            ctx.stroke();
            ctx.strokeStyle = _edgeColor;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(_iconX, 0, 18.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - _progress));
            ctx.stroke();

            if (_intentIcon) {
                const _drawSize = _teleCfg.telegraphIconSize || 28;
                ctx.drawImage(_intentIcon, _iconX - _drawSize / 2, -_drawSize / 2, _drawSize, _drawSize);
            } else {
                ctx.font = `bold ${_teleCfg.telegraphIconSize || 23}px sans-serif`;
                ctx.fillStyle = '#f8fafc';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(_intent.icon || this.actionIcon, _iconX, 0);
            }

            ctx.font = `bold ${_labelSize}px sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(_label, -_panelW / 2 + 52, -5);

            const _tickCount = 4;
            const _tickW = Math.max(8, (_maxLabelW - 8) / _tickCount);
            const _tickStartX = -_panelW / 2 + 52;
            for (let i = 0; i < _tickCount; i++) {
                ctx.fillStyle = i < _severity ? _edgeColor : 'rgba(100, 116, 139, 0.45)';
                ctx.globalAlpha = i < _severity ? 0.92 : 0.55;
                ctx.beginPath();
                ctx.roundRect(_tickStartX + i * _tickW, 8, Math.max(5, _tickW - 4), 4, 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            ctx.fillStyle = _glowEnabled ? `rgba(8, 13, 24, ${0.82 + _pulse * 0.06})` : 'rgba(8, 13, 24, 0.94)';
            ctx.strokeStyle = _edgeColor;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(-7, _panelH / 2 - 1);
            ctx.lineTo(0, _panelH / 2 + 8);
            ctx.lineTo(7, _panelH / 2 - 1);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = _edgeColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.globalAlpha = 0.74;
            ctx.fillText('!', _panelW / 2 - 12, -5);
            ctx.globalAlpha = 1;

            ctx.restore();
        }

        // === Layer 7: 扫描反馈 (保持不变) ===
        if (this.scanFeedbackTimer > 0) {
            this.scanFeedbackTimer -= 0.05;
            const alpha = Math.max(0, this.scanFeedbackTimer);
            const expand = (1.0 - alpha) * 10;
            const bracketSize = 10;
            const hw = this.width / 2 + 4 + expand;
            const hh = this.height / 2 + 4 + expand;
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            ctx.shadowColor = '#fff'; ctx.shadowBlur = _sb(10);
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`; ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-hw, -hh + bracketSize); ctx.lineTo(-hw, -hh); ctx.lineTo(-hw + bracketSize, -hh);
            ctx.moveTo(hw - bracketSize, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, -hh + bracketSize);
            ctx.moveTo(hw, hh - bracketSize); ctx.lineTo(hw, hh); ctx.lineTo(hw - bracketSize, hh);
            ctx.moveTo(-hw + bracketSize, hh); ctx.lineTo(-hw, hh); ctx.lineTo(-hw, hh - bracketSize);
            ctx.stroke();
            ctx.restore();
        }

        // @perf-impact: Devourer/Ouroboros still use existing gated gradients, blend modes, and spark budget; collision outline changes add no new persistent render objects.
        // === Layer 6.5: Boss 专属视觉特效 (Devourer & Ouroboros) ===

        // **Devourer 噬神者: 胃囊实体上的吞噬状态动画**
        if (this.type === 'boss' && this.bossType === 'devourer') {
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            const devTime = Date.now() / 1000;
            const hasArcMetrics = this.collisionData
                && Number.isFinite(this.collisionData.radius)
                && Number.isFinite(this.collisionData.thickness);
            const devRadius = hasArcMetrics ? this.collisionData.radius : Math.min(this.width, this.height) * 0.48;
            const devThickness = hasArcMetrics ? this.collisionData.thickness : Math.max(8, this.height * 0.12);
            const devState = this.devourState || 'IDLE';
            const devTimer = this.devourTimer || 0;

            if (devState === 'IDLE') {
                // IDLE: 胃囊口器闭合，绘制深色凹陷区域
                ctx.save();
                ctx.globalAlpha = 0.32;
                const idleGrad = ctx.createRadialGradient(0, 0, devRadius * 0.3, 0, 0, devRadius * 0.8);
                idleGrad.addColorStop(0, 'rgba(15, 5, 30, 0.44)');
                idleGrad.addColorStop(0.6, 'rgba(40, 10, 60, 0.24)');
                idleGrad.addColorStop(1, 'rgba(60, 20, 80, 0)');
                ctx.fillStyle = idleGrad;
                ctx.beginPath();
                ctx.arc(0, 0, devRadius * 0.75, 0, Math.PI * 2);
                ctx.fill();
                // 绘制闭合口器的深色封印线
                ctx.strokeStyle = 'rgba(80, 20, 120, 0.36)';
                ctx.lineWidth = 3;
                ctx.shadowColor = '#4b0082';
                ctx.shadowBlur = _sb(4);
                ctx.beginPath();
                ctx.moveTo(-devRadius * 0.3, -devRadius * 0.1);
                ctx.lineTo(0, devRadius * 0.15);
                ctx.lineTo(devRadius * 0.3, -devRadius * 0.1);
                ctx.stroke();
                ctx.restore();

            } else if (devState === 'OPENING') {
                // OPENING: 口器逐渐扩张，周围出现引力粒子
                // devourTimer 在 OPENING 状态下为 0（立即转 DEVOURING），用时间做动画
                const openPulse = (Math.sin(devTime * 8) + 1) * 0.5;
                const openAngle = Math.PI * 0.25 + openPulse * Math.PI * 0.15; // 口器视觉张角

                ctx.save();
                // 绘制扩张中的口器弧形
                ctx.strokeStyle = `rgba(138, 43, 226, ${0.34 + openPulse * 0.22})`;
                ctx.lineWidth = devThickness * 0.6;
                ctx.shadowColor = '#8b00ff';
                ctx.shadowBlur = _sb(8 + openPulse * 6);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.arc(0, 0, devRadius, openAngle, Math.PI * 2 - openAngle);
                ctx.stroke();
                // 口腔中心的扭曲光晕
                const gapGrad = ctx.createRadialGradient(0, devRadius * 0.1, 0, 0, devRadius * 0.1, devRadius * 0.5);
                gapGrad.addColorStop(0, `rgba(75, 0, 130, ${0.28 + openPulse * 0.18})`);
                gapGrad.addColorStop(1, 'rgba(75, 0, 130, 0)');
                ctx.fillStyle = gapGrad;
                ctx.beginPath();
                ctx.arc(0, devRadius * 0.1, devRadius * 0.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();

                // 引力粒子（每帧随机生成）
                if (typeof game !== 'undefined' && Math.random() < 0.4) {
                    const angle = Math.random() * Math.PI * 2;
                    const dist = devRadius * (1.2 + Math.random() * 0.8);
                    const px = this.pos.x + Math.cos(angle) * dist;
                    const py = this.pos.y + this.bumpOffsetY + Math.sin(angle) * dist;
                    const gravP = new Particle(px, py, '#9333ea', 'spark');
                    gravP.vel.x = (this.pos.x - px) * 0.08;
                    gravP.vel.y = (this.pos.y + this.bumpOffsetY - py) * 0.08;
                    gravP.drag = 0.95;
                    gravP.gravity = 0;
                    gravP.decay = 0.04;
                    gravP.size = Math.random() * 2 + 1;
                    game.spawn_pushParticleWithLimit(gravP);
                }

            } else if (devState === 'DEVOURING') {
                // DEVOURING: 全口张开，绘制紫黑色光芒 + 吸入粒子特效
                const devourPulse = (Math.sin(devTime * 12) + 1) * 0.5;

                ctx.save();
                // 外层紫黑色 radialGradient 光芒
                const devourGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, devRadius * 1.4);
                devourGrad.addColorStop(0, `rgba(20, 0, 40, ${0.48 + devourPulse * 0.08})`);
                devourGrad.addColorStop(0.3, `rgba(75, 0, 130, ${0.38 + devourPulse * 0.12})`);
                devourGrad.addColorStop(0.7, `rgba(139, 0, 139, ${0.18 + devourPulse * 0.14})`);
                devourGrad.addColorStop(1, 'rgba(75, 0, 130, 0)');
                ctx.fillStyle = devourGrad;
                ctx.beginPath();
                ctx.arc(0, 0, devRadius * 1.4, 0, Math.PI * 2);
                ctx.fill();

                // 内层深渊核心（高频微震颤）
                const shakeAmp = CONFIG.enemyRender.devourerCoreShakeAmplitude || 2;
                const shakePhase = devTime * 15;
                const shakeX = Math.sin(shakePhase * 1.7 + 0.3) * shakeAmp * (Math.random() * 0.5 + 0.5);
                const shakeY = Math.cos(shakePhase * 2.1 + 1.1) * shakeAmp * (Math.random() * 0.5 + 0.5);
                const voidGrad = ctx.createRadialGradient(shakeX, shakeY, 0, shakeX, shakeY, devRadius * 0.5);
                voidGrad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
                voidGrad.addColorStop(0.5, 'rgba(20, 0, 40, 0.42)');
                voidGrad.addColorStop(1, 'rgba(75, 0, 130, 0)');
                ctx.fillStyle = voidGrad;
                ctx.beginPath();
                ctx.arc(shakeX, shakeY, devRadius * 0.5, 0, Math.PI * 2);
                ctx.fill();
                // 震颤时内圈向纯白过渡（lighter 模式叠加，模拟能量满溢白化）
                // 性能门控：low 档关闭（省去 createRadialGradient + lighter 叠加）
                const _arcPerfA = (typeof game !== 'undefined' && game.perfQualityLevel)
                    ? CONFIG.performance[game.perfQualityLevel] : CONFIG.performance.high;
                const _whiteGradEnabled = _arcPerfA.arcBossVfxWhiteGrad !== false;
                const whiteIntensity = devourPulse * 0.35;
                if (_whiteGradEnabled && whiteIntensity > 0.05) {
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const whiteGrad = ctx.createRadialGradient(shakeX, shakeY, 0, shakeX, shakeY, devRadius * 0.35);
                    whiteGrad.addColorStop(0, `rgba(255, 255, 255, ${whiteIntensity})`);
                    whiteGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = whiteGrad;
                    ctx.beginPath();
                    ctx.arc(shakeX, shakeY, devRadius * 0.35, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }

                // 脉冲光环
                ctx.strokeStyle = `rgba(180, 0, 255, ${0.6 + devourPulse * 0.4})`;
                ctx.lineWidth = 3 + devourPulse * 3;
                ctx.shadowColor = '#9400d3';
                ctx.shadowBlur = _sb(25 + devourPulse * 20);
                ctx.beginPath();
                ctx.arc(0, 0, devRadius * (0.9 + devourPulse * 0.1), 0, Math.PI * 2);
                ctx.stroke();

                // 旋转能量线（靠近中心时过曝白化）
                // 性能门控：_arcPerfB 在此块内复用（吸入粒子块已定义 _arcPerf，此处单独定义以防上下文不共享）
                const _arcPerfB = (typeof game !== 'undefined' && game.perfQualityLevel)
                    ? CONFIG.performance[game.perfQualityLevel] : CONFIG.performance.high;
                const lineCount = _arcPerfB.arcBossVfxLineCount !== undefined ? _arcPerfB.arcBossVfxLineCount : 6;
                for (let li = 0; li < lineCount; li++) {
                    const lineAngle = devTime * 3 + (li / lineCount) * Math.PI * 2;
                    const outerX = Math.cos(lineAngle) * devRadius * 1.2;
                    const outerY = Math.sin(lineAngle) * devRadius * 1.2;
                    const lineGrad = ctx.createLinearGradient(outerX, outerY, 0, 0);
                    lineGrad.addColorStop(0, 'rgba(139, 0, 139, 0)');
                    // linePhase > 0.7 区尔强制向白色过渡（模拟极端能量密度下的过曝）
                    lineGrad.addColorStop(0.7, `rgba(200, 0, 255, ${0.5 + devourPulse * 0.3})`);
                    const overExposeAlpha = devourPulse * 0.8;
                    lineGrad.addColorStop(1, `rgba(255, 255, 255, ${overExposeAlpha})`);
                    ctx.strokeStyle = lineGrad;
                    ctx.lineWidth = 1.5 + devourPulse * 0.5;
                    ctx.shadowBlur = _sb(8 + devourPulse * 6);
                    ctx.beginPath();
                    ctx.moveTo(outerX, outerY);
                    ctx.lineTo(0, 0);
                    ctx.stroke();
                }
                ctx.restore();

                // 吸入粒子特效（高密度，靠近中心加速 + 尺寸抖动）
                // 性能门控：根据 performanceLevel 动态读取概率（high:0.7 / medium:0.5 / low:0.3）
                const _arcPerf = (typeof game !== 'undefined' && game.perfQualityLevel)
                    ? CONFIG.performance[game.perfQualityLevel] : CONFIG.performance.high;
                const _suckProb = _arcPerf.arcBossVfxSuckProb !== undefined ? _arcPerf.arcBossVfxSuckProb : 0.7;
                if (typeof game !== 'undefined' && Math.random() < _suckProb) {
                    const angle = Math.random() * Math.PI * 2;
                    const dist = devRadius * (1.5 + Math.random() * 1.0);
                    const px = this.pos.x + Math.cos(angle) * dist;
                    const py = this.pos.y + this.bumpOffsetY + Math.sin(angle) * dist;
                    const suckP = new Particle(px, py, Math.random() < 0.5 ? '#9333ea' : '#c084fc', 'spark');
                    // 向心加速：将初始速度提升 1.1 倍，模拟吸入引力加速
                    suckP.vel.x = (this.pos.x - px) * 0.12 * 1.1;
                    suckP.vel.y = (this.pos.y + this.bumpOffsetY - py) * 0.12 * 1.1;
                    suckP.drag = 0.93;
                    suckP.gravity = 0;
                    suckP.decay = 0.035;
                    // 尺寸随机抖动：在基础尺寸上叠加随机分量
                    suckP.size = Math.random() * 3 + 1 + Math.random() * 1.5;
                    game.spawn_pushParticleWithLimit(suckP);
                }
                // 额外的暗色烟雾粒子
                if (typeof game !== 'undefined' && Math.random() < 0.3) {
                    const angle = Math.random() * Math.PI * 2;
                    // @section:draw_special_projectiles - 特殊投射物与技能特效绘制
                    const dist = devRadius * (0.6 + Math.random() * 0.4);
                    const px = this.pos.x + Math.cos(angle) * dist;
                    const py = this.pos.y + this.bumpOffsetY + Math.sin(angle) * dist;
                    const smokeP = new Particle(px, py, '#4b0082', 'mist');
                    smokeP.vel.x = (this.pos.x - px) * 0.05;
                    smokeP.vel.y = (this.pos.y + this.bumpOffsetY - py) * 0.05;
                    smokeP.drag = 0.97;
                    smokeP.gravity = -0.01;
                    smokeP.decay = 0.02;
                    smokeP.size = Math.random() * 10 + 6;
                    game.spawn_pushParticleWithLimit(smokeP);
                }

            } else if (devState === 'COOLDOWN') {
                // COOLDOWN: 口器闭合，绘制红色警示光晕
                const coolPulse = (Math.sin(devTime * 6) + 1) * 0.5;

                ctx.save();
                // 红色警示光晕（外层）
                const coolGrad = ctx.createRadialGradient(0, 0, devRadius * 0.4, 0, 0, devRadius * 1.2);
                coolGrad.addColorStop(0, 'rgba(220, 20, 60, 0)');
                coolGrad.addColorStop(0.5, `rgba(220, 20, 60, ${0.2 + coolPulse * 0.3})`);
                coolGrad.addColorStop(1, 'rgba(220, 20, 60, 0)');
                ctx.fillStyle = coolGrad;
                ctx.beginPath();
                ctx.arc(0, 0, devRadius * 1.2, 0, Math.PI * 2);
                ctx.fill();

                // 警示脉冲环
                ctx.strokeStyle = `rgba(255, 50, 50, ${0.5 + coolPulse * 0.5})`;
                ctx.lineWidth = 2 + coolPulse * 2;
                ctx.shadowColor = '#ff1a1a';
                ctx.shadowBlur = _sb(12 + coolPulse * 15);
                ctx.beginPath();
                ctx.arc(0, 0, devRadius * (0.85 + coolPulse * 0.1), 0, Math.PI * 2);
                ctx.stroke();

                // 闭合弧形（表示口器正在收缩）
                ctx.strokeStyle = `rgba(255, 100, 100, ${0.4 + coolPulse * 0.3})`;
                ctx.lineWidth = devThickness * 0.5;
                ctx.lineCap = 'round';
                ctx.shadowBlur = _sb(8);
                ctx.beginPath();
                ctx.arc(0, 0, devRadius, Math.PI * 0.15, Math.PI * 1.85);
                ctx.stroke();
                ctx.restore();
            }

            ctx.restore();
        }

        // **Ouroboros 永恒回声: 完整环 + 六附体轮转锚点**
        if (this.type === 'boss' && this.bossType === 'ouroboros' && this.collisionShape === 'arc') {
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            const ouroTime = Date.now() / 1000;
            const ouroRadius = this.collisionData ? this.collisionData.radius : (this.width * 0.4);
            const ouroThickness = this.collisionData ? this.collisionData.thickness : (this.height * 0.2);
            const markerAngle = this.gapAngle || 0;
            const arcStart = 0;
            const arcEnd = Math.PI * 2;
            const isBerserk = (this.hp / this.maxHp) < (CONFIG.balance.bossEnrageHpRatio ?? 0.2);
            const ringPulse = (Math.sin(ouroTime * (isBerserk ? 4 : 2)) + 1) * 0.5;
            const bossSpriteReady = !!(this._spriteRenderer && this._spriteRenderer.ready && !this._spriteRenderer.failed);

            // --- 1. 绘制旋转残影（狂暴时多层半透明历史弧）---
            if (isBerserk && !bossSpriteReady) {
                const trailCount = 5;
                for (let ti = 0; ti < trailCount; ti++) {
                    const trailOffset = (ti + 1) * (Math.PI * 0.12); // 每层残影偏移角度
                    const trailAlpha = (1 - (ti + 1) / (trailCount + 1)) * 0.35;
                    const trailStart = arcStart - trailOffset;
                    const trailEnd = arcEnd - trailOffset;

                    ctx.save();
                    ctx.globalAlpha = trailAlpha;
                    ctx.strokeStyle = '#a855f7'; // 紫色残影
                    ctx.lineWidth = ouroThickness * 0.7;
                    ctx.lineCap = 'butt';
                    ctx.shadowColor = '#7c3aed';
                    ctx.shadowBlur = _sb(8);
                    ctx.beginPath();
                    ctx.arc(0, 0, ouroRadius, trailStart, trailEnd);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // --- 2. 绘制主环形实体（完整闭合环）---
            ctx.save();
            const ringColor = isBerserk ? '#c084fc' : '#818cf8';
            const ringGlowColor = isBerserk ? '#9333ea' : '#6366f1';
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = bossSpriteReady ? Math.max(1.5, ouroThickness * 0.08) : ouroThickness;
            ctx.lineCap = bossSpriteReady ? 'round' : 'butt';
            ctx.shadowColor = ringGlowColor;
            ctx.shadowBlur = bossSpriteReady ? _sb(2 + ringPulse * 2) : _sb(12 + ringPulse * 10);
            ctx.globalAlpha = bossSpriteReady ? (0.12 + ringPulse * 0.04) : (0.85 + ringPulse * 0.15);
            ctx.beginPath();
            ctx.arc(0, 0, ouroRadius, arcStart, arcEnd);
            ctx.stroke();

            // 内层高光
            if (!bossSpriteReady) {
                ctx.strokeStyle = isBerserk ? 'rgba(233, 213, 255, 0.5)' : 'rgba(199, 210, 254, 0.35)';
                ctx.lineWidth = ouroThickness * 0.3;
                ctx.shadowBlur = _sb(5);
                ctx.beginPath();
                ctx.arc(0, 0, ouroRadius - ouroThickness * 0.15, arcStart, arcEnd);
                ctx.stroke();
            }
            ctx.restore();

            // --- 3. 当前轮转锚点（不再表示物理缺口）---
            const coreX = Math.cos(markerAngle) * ouroRadius;
            const coreY = Math.sin(markerAngle) * ouroRadius;
            const corePulse = (Math.sin(ouroTime * (isBerserk ? 8 : 4)) + 1) * 0.5;
            const coreRadius = ouroThickness * (0.5 + corePulse * 0.3);

            if (!bossSpriteReady) {
                ctx.save();
                const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreRadius * 2);
                coreGrad.addColorStop(0, isBerserk ? 'rgba(255, 200, 255, 1)' : 'rgba(200, 220, 255, 1)');
                coreGrad.addColorStop(0.3, isBerserk ? 'rgba(200, 50, 255, 0.9)' : 'rgba(100, 130, 255, 0.8)');
                coreGrad.addColorStop(1, 'rgba(100, 50, 200, 0)');
                ctx.fillStyle = coreGrad;
                ctx.shadowColor = isBerserk ? '#ff00ff' : '#818cf8';
                ctx.shadowBlur = _sb(15 + corePulse * 15);
                ctx.beginPath();
                ctx.arc(coreX, coreY, coreRadius * 2, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
                ctx.shadowBlur = _sb(8);
                ctx.beginPath();
                ctx.arc(coreX, coreY, coreRadius * 0.4, 0, Math.PI * 2);
                ctx.fill();

                if (isBerserk) {
                    ctx.strokeStyle = `rgba(255, 100, 255, ${0.4 + corePulse * 0.5})`;
                    ctx.lineWidth = 1.5;
                    ctx.shadowColor = '#ff00ff';
                    ctx.shadowBlur = _sb(10);
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.arc(coreX, coreY, coreRadius * 2.5, ouroTime * 3, ouroTime * 3 + Math.PI * 1.5);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }
                ctx.restore();
            }

            // --- 4. 轮转锚点背后的短弧辉光 ---
            ctx.save();
            ctx.strokeStyle = isBerserk ? 'rgba(255, 150, 255, 0.76)' : 'rgba(150, 180, 255, 0.62)';
            ctx.lineWidth = bossSpriteReady ? Math.max(2, ouroThickness * 0.12) : ouroThickness * 0.55;
            ctx.lineCap = 'round';
            ctx.shadowColor = isBerserk ? '#cc00cc' : '#6366f1';
            ctx.shadowBlur = bossSpriteReady ? _sb(3 + ringPulse * 3) : _sb(10 + ringPulse * 8);
            ctx.globalAlpha = bossSpriteReady ? 0.22 : 1;
            ctx.beginPath();
            ctx.arc(0, 0, ouroRadius, markerAngle - Math.PI * 0.10, markerAngle + Math.PI * 0.10);
            ctx.stroke();
            ctx.restore();

            this._drawOuroborosOrbitAttachments(ctx, w, h, ouroRadius, ouroThickness, isBerserk);

            // --- 5. 狂暴共鸣法阵（狂暴触发后）---
            if (this.berserked) {
                // 性能门控：读取 performanceLevel 对应的 arcBossVfxTriCount
                // high:6 / medium:3 / low:0（0=完全跳过三角形循环）
                const _ouroPerf = (typeof game !== 'undefined' && game.perfQualityLevel)
                    ? CONFIG.performance[game.perfQualityLevel] : CONFIG.performance.high;
                const resonanceCount = _ouroPerf.arcBossVfxTriCount !== undefined
                    ? _ouroPerf.arcBossVfxTriCount
                    : (CONFIG.enemyRender.ouroborosBerserkResonanceCount || 6);
                const resonanceRadius = ouroRadius + ouroThickness * 1.2;

                // 5a. 外圈旋转三角形符文标记（low 档 resonanceCount=0 时跳过）
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                for (let ri = 0; ri < resonanceCount; ri++) {
                    const triAngle = ouroTime * 1.5 + (ri / resonanceCount) * Math.PI * 2;
                    const tx = Math.cos(triAngle) * resonanceRadius;
                    const ty = Math.sin(triAngle) * resonanceRadius;
                    const triSize = ouroThickness * 0.5;
                    const triPulse = (Math.sin(ouroTime * 3 + ri * 1.1) + 1) * 0.5;
                    // 交替金色/紫色发光
                    const triColor = ri % 2 === 0 ? `rgba(250, 204, 21, ${0.5 + triPulse * 0.5})` : `rgba(168, 85, 247, ${0.5 + triPulse * 0.5})`;
                    const triGlow = ri % 2 === 0 ? '#facc15' : '#a855f7';
                    ctx.save();
                    ctx.translate(tx, ty);
                    ctx.rotate(triAngle + Math.PI / 2);
                    ctx.fillStyle = triColor;
                    ctx.shadowColor = triGlow;
                    ctx.shadowBlur = _sb(8 + triPulse * 12);
                    ctx.beginPath();
                    // @section:draw_death_animation - 死亡动画与消散特效
                    ctx.moveTo(0, -triSize);
                    ctx.lineTo(triSize * 0.866, triSize * 0.5);
                    ctx.lineTo(-triSize * 0.866, triSize * 0.5);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                }
                ctx.restore();

                // 5b. 核心爆发脉冲（呈现能量满溢）
                ctx.save();
                const burstPulse = Math.pow((Math.sin(ouroTime * 2.5) + 1) * 0.5, 1.5);
                const burstRadius = ouroRadius * (0.3 + burstPulse * 0.25);
                const burstGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, burstRadius);
                burstGrad.addColorStop(0, `rgba(255, 255, 255, ${burstPulse * 0.6})`);
                burstGrad.addColorStop(0.4, `rgba(200, 100, 255, ${burstPulse * 0.4})`);
                burstGrad.addColorStop(0.7, `rgba(80, 0, 160, ${burstPulse * 0.2})`);
                burstGrad.addColorStop(1, 'rgba(40, 0, 80, 0)');
                ctx.globalCompositeOperation = 'lighter';
                ctx.fillStyle = burstGrad;
                ctx.beginPath();
                ctx.arc(0, 0, burstRadius, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();

                // 5c. 词缀轮转闪光（_berserkedRotation 且 _rotationFlashTimer > 0 时）
                if (this._rotationFlashTimer > 0) {
                    const flashAlpha = (this._rotationFlashTimer / 8) * 0.3; // 从 0.3 快速衰减
                    ctx.save();
                    // 在本地坐标系中绘制全屏盖盖（使用 ctx.canvas 尺寸）
                    // 后备缓冲尺寸换算回当前用户坐标（像素模式下缓冲是低分辨率的）
                    const _ft = ctx.getTransform();
                    const _fs = Math.hypot(_ft.a, _ft.b) || 1;
                    const cw = (ctx.canvas ? ctx.canvas.width : 400) / _fs;
                    const ch = (ctx.canvas ? ctx.canvas.height : 700) / _fs;
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
                    ctx.fillRect(-this.pos.x, -(this.pos.y + this.bumpOffsetY), cw, ch);
                    ctx.restore();
                    this._rotationFlashTimer--;
                }
            }

            ctx.restore();
        }

        // === Layer 8: Boss 入场动画特效 ===
        if (this.type === 'boss' && this.entranceTimer > 0) {
            const t = this.entranceTimer;

            // —— 阶段 2 (60→30): 落地冲击波 + 红色光圈扩散 ——
            if (t <= 60 && t > 30) {
                const progress = (60 - t) / 30; // 0→1
                ctx.save();
                ctx.translate(this.pos.x, this.pos.y);

                // 1. 冲击波圈：从 Boss 中心向外扩散
                const maxRadius = this.width * 2.5;
                const waveRadius = maxRadius * progress;
                const waveAlpha = (1 - progress) * 0.8;
                ctx.beginPath();
                ctx.arc(0, 0, waveRadius, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(239, 68, 68, ${waveAlpha})`;
                ctx.lineWidth = 4 * (1 - progress);
                ctx.shadowColor = '#ef4444';
                ctx.shadowBlur = _sb(20);
                ctx.stroke();

                // 2. 第二圈（延迟半圈）
                if (progress > 0.2) {
                    const wave2Progress = (progress - 0.2) / 0.8;
                    const wave2Radius = maxRadius * 0.6 * wave2Progress;
                    const wave2Alpha = (1 - wave2Progress) * 0.6;
                    ctx.beginPath();
                    ctx.arc(0, 0, wave2Radius, 0, Math.PI * 2);
                    ctx.strokeStyle = `rgba(251, 191, 36, ${wave2Alpha})`;
                    ctx.lineWidth = 3 * (1 - wave2Progress);
                    ctx.shadowColor = '#fbbf24';
                    ctx.shadowBlur = _sb(15);
                    ctx.stroke();
                }

                // 3. 地面裂纹辐射线（从中心向外放射）
                const crackCount = 8;
                ctx.save();
                ctx.globalAlpha = (1 - progress) * 0.7;
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 2;
                ctx.shadowColor = '#ef4444';
                ctx.shadowBlur = _sb(8);
                for (let i = 0; i < crackCount; i++) {
                    const angle = (i / crackCount) * Math.PI * 2 + this.visualSeed * Math.PI;
                    const crackLen = (this.width * 0.8 + waveRadius * 0.4) * (0.6 + this.visualSeed * 0.4);
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    // 折线裂纹
                    const midX = Math.cos(angle + 0.15) * crackLen * 0.5;
                    const midY = Math.sin(angle + 0.15) * crackLen * 0.5;
                    ctx.lineTo(midX, midY);
                    ctx.lineTo(Math.cos(angle) * crackLen, Math.sin(angle) * crackLen);
                    ctx.stroke();
                }
                ctx.restore();

                ctx.restore();
            }

            // —— 阶段 3 (30→0): Boss 名称文字放大淡出 ——
            if (t <= 30 && t > 0 && this.bossName) {
                const progress = (30 - t) / 30; // 0→1
                const textAlpha = 1 - progress;
                const textScale = 1.0 + progress * 0.8; // 从 1.0 放大到 1.8

                ctx.save();
                ctx.translate(this.pos.x, this.pos.y);
                ctx.scale(textScale, textScale);
                ctx.globalAlpha = textAlpha;

                // 文字外发光
                ctx.shadowColor = '#ef4444';
                ctx.shadowBlur = _sb(20 * textAlpha);

                // 大字标题
                ctx.font = `bold ${Math.floor(this.width * 0.22)}px 'Cinzel', serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = `rgba(255, 255, 255, ${textAlpha})`;
                ctx.fillText(this.bossName, 0, 0);

                // 底部小字
                ctx.font = `bold ${Math.floor(this.width * 0.12)}px monospace`;
                ctx.fillStyle = `rgba(239, 68, 68, ${textAlpha})`;
                ctx.fillText(this.isBigBoss ? '\u2620 终极首领' : '\u2620 精英首领', 0, this.height * 0.22);

                ctx.restore();
            }

            // —— 全程光晕边框脉冲（入场期间 Boss 边框强化闪烁） ——
            const pulseAlpha = t > 60
                ? (90 - t) / 30 * 0.9          // 阶段 1：淡入
                : t > 30
                ? 0.9                            // 阶段 2：持续强亮
                : (t / 30) * 0.9;               // 阶段 3：淡出
            ctx.save();
            ctx.translate(this.pos.x + (this._blastOffsetX || 0), this.pos.y + this.bumpOffsetY + (this._blastOffsetY || 0));
            const flashPulse = Math.sin(Date.now() / 60) * 0.3 + 0.7;
            ctx.shadowColor = '#ef4444';
            ctx.shadowBlur = _sb(30 * pulseAlpha * flashPulse);
            ctx.strokeStyle = `rgba(239, 68, 68, ${pulseAlpha * flashPulse})`;
            ctx.lineWidth = 5;
            // 入场动画边框跟随 Boss 形状
            if (this.collisionShape === 'polygon' && this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
                const verts = this.collisionData.vertices;
                ctx.beginPath();
                ctx.moveTo(verts[0].x * 1.06, verts[0].y * 1.06);
                for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x * 1.06, verts[i].y * 1.06);
                ctx.closePath();
                ctx.stroke();
            } else if (this.collisionShape === 'arc' && this.collisionData) {
                const cd = this.collisionData;
                const outerR = (cd.radius + cd.thickness * 0.5) * 1.08;
                const innerR = Math.max(0, cd.radius - cd.thickness * 0.5) * 0.92;
                ctx.beginPath();
                ctx.arc(0, 0, outerR, 0, Math.PI * 2);
                ctx.stroke();
                if (innerR > 0) {
                    ctx.beginPath();
                    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
                    ctx.stroke();
                }
            } else {
                ctx.beginPath();
                ctx.roundRect(-w/2 - 3, -h/2 - 3, w + 6, h + 6, r + 2);
                ctx.stroke();
            }
            ctx.restore();
        }

        // === Layer 9: Boss 移动提示标签 ===
        // 仅对 Boss 类型敌人且入场动画完成后显示
        if (this.type === 'boss' && this.bossType && this.entranceTimer <= 0 &&
            typeof this._moveCooldown !== 'undefined') {

            const now = Date.now();
            const pulse = (Math.sin(now / 400) + 1) * 0.5; // 0~1 脉冲动画

            // 标签显示在 Boss 底部下方
            const labelX = this.pos.x;
            const labelY = this.pos.y + this.bumpOffsetY + this.height / 2 + 22;

            ctx.save();

            if (this.berserked && this._willMoveThisTurn === true) {
                // 狂暴阶段仍遵循移动冷却；本回合移动时用橙红警告。
                const alpha = 0.75 + pulse * 0.25;
                const bgColor = `rgba(239, 68, 68, ${0.25 + pulse * 0.15})`;
                const textColor = `rgba(255, 200, 100, ${alpha})`;
                const glowColor = '#ef4444';

                // 背景圆角矩形
                const labelW = 110;
                const labelH = 18;
                ctx.fillStyle = bgColor;
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = _sb(8 + pulse * 6);
                ctx.beginPath();
                ctx.roundRect(labelX - labelW / 2, labelY - labelH / 2, labelW, labelH, 4);
                ctx.fill();

                // 文字
                ctx.shadowBlur = _sb(6 + pulse * 4);
                ctx.shadowColor = glowColor;
                ctx.font = 'bold 11px monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = textColor;
                ctx.fillText('⚡ 狂暴移动', labelX, labelY);

            } else if (this._willMoveThisTurn === true) {
                // 本回合移动（回合开始时预计算）：红色警告
                const alpha = 0.85 + pulse * 0.15;
                const bgColor = `rgba(220, 38, 38, ${0.3 + pulse * 0.2})`;
                const textColor = `rgba(255, 220, 220, ${alpha})`;
                const glowColor = '#dc2626';

                const labelW = 100;
                const labelH = 18;
                ctx.fillStyle = bgColor;
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = _sb(10 + pulse * 8);
                ctx.beginPath();
                ctx.roundRect(labelX - labelW / 2, labelY - labelH / 2, labelW, labelH, 4);
                ctx.fill();

                ctx.shadowBlur = _sb(8 + pulse * 6);
                ctx.shadowColor = glowColor;
                ctx.font = 'bold 11px monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = textColor;
                ctx.fillText('➡ 本回合移动', labelX, labelY);

            } else {
                // 还需 N 回合才移动：蓝色提示
                // 使用 _moveCooldown 显示剩余回合数
                const alpha = 0.6 + pulse * 0.15;
                const bgColor = `rgba(30, 64, 175, ${0.2 + pulse * 0.1})`;
                const textColor = `rgba(147, 197, 253, ${alpha})`;
                const glowColor = '#3b82f6';

                // 回合开始前：_moveCooldown 还未被消耗，直接显示其值
                // 回合结束后：_moveCooldown 已被重置，显示新的剩余回合数
                const turnsLeft = this._moveCooldown;
                const labelText = turnsLeft === 1 ? '⏳ 下回合移动' : `⏳ ${turnsLeft}回合后移动`;
                const labelW = turnsLeft === 1 ? 100 : 110;
                const labelH = 18;

                ctx.fillStyle = bgColor;
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = _sb(5 + pulse * 3);
                ctx.beginPath();
                ctx.roundRect(labelX - labelW / 2, labelY - labelH / 2, labelW, labelH, 4);
                ctx.fill();

                ctx.shadowBlur = _sb(4 + pulse * 2);
                ctx.shadowColor = glowColor;
                ctx.font = '11px monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = textColor;
                ctx.fillText(labelText, labelX, labelY);
            }

            ctx.restore();
        }

        drawEnemyHealingFeedback(ctx, this, globalThis.window?.game);
    }

    addSwordMark(amount = 1) {
        this.swordMarks += amount;
    }

    /**  * 受到伤害
     * @param {number} amount - 伤害数值
     * @param {object|null} source - 伤害来源 (通常是 projectile 或带有 pos 的对象)
     */
    // @section:damage_shield_check - 护盾吸收与穿透判断
    takeDamage(amount, source = null, bypassShield = false, { enemyAttack = false, damageMeta = null } = {}) {
        const wasAlive = this.active && this.hp > 0;
        let actualDamage = amount;
        this._blockedPierceThisHit = false;
        this._applyPhaseShieldInitialBonus();
        let blockedDamage = 0;
        let blockedBy = null;
        const recordDefenseBlock = (kind, blocked = 0) => {
            const value = Math.max(0, Number(blocked) || 0);
            if (value <= 0) return;
            blockedDamage += value;
            if (!blockedBy) blockedBy = kind;
        };
        const makeDamageResult = (hpDamage, extra = {}) => {
            const safeHpDamage = Math.max(0, Number(hpDamage) || 0);
            const safeBlockedDamage = Math.max(0, Number(blockedDamage) || 0);
            const resultBlockedBy = extra.blockedBy || blockedBy || null;
            return {
                ...extra,
                killed: !!extra.killed,
                actualDamage: safeHpDamage,
                hpDamage: safeHpDamage,
                blockedDamage: safeBlockedDamage,
                blockedAmount: safeBlockedDamage,
                blockedBy: resultBlockedBy,
                defenseBlocked: !!(extra.defenseBlocked || resultBlockedBy || safeBlockedDamage > 0),
                blockedPierce: !!(extra.blockedPierce || this._blockedPierceThisHit)
            };
        };

        const game = this.combatHost ?? globalThis.game;
        const gameRef = typeof game !== 'undefined' ? game : null;

        // ══════════════════════════════════════════════════════════════════════
        // [v15.4 · 05 §A.3] 唯一伤害管线：CBL 复利只在这里发生一次（防御层看到的是
        // D_final，因此「蓄能甲 ≤0.2·maxHp」「%HP 豁免」等口径天然成立）。
        // 无 damageMeta / 开关关闭 → 原值通过，V15.3 逐位不变。
        // ══════════════════════════════════════════════════════════════════════
        const _cblMeta = this._v154ResolveDamageMeta(source, damageMeta);
        const _cblResult = this._v154ApplyCompound(actualDamage, source, _cblMeta);
        if (_cblResult && _cblResult.amount !== actualDamage) {
            amount = _cblResult.amount;
            actualDamage = _cblResult.amount;
        }
        if (_cblMeta && _cblMeta.origin === 'bullet' && typeof this.recordCblReaction === 'function') {
            // 本发弹药物理上可触发的反应 id（去重计入 U_rxn）；combat_system 实际触发时也会调用同一入口
            for (const rxnId of this._v154ReactionIdsFromSource(source)) this.recordCblReaction(rxnId);
        }

        // [Ver 16.0] 晶石地形减伤（权限锁柱）& 战役词缀（permissionLock / mirrorArchive / crystalSiphon）
        if (Array.isArray(gameRef?.crystalTerrains) && gameRef.crystalTerrains.length > 0 && !bypassShield) {
            actualDamage *= getTerrainGlobalEnemyDamageMult(gameRef);
        }
        if ((this._siphonExposedTurns || 0) > 0) {
            actualDamage *= 1.3;
        }
        if ((this._archeExposedMult || 1) > 1 && (this._bossVulnerabilityExposedTurns || 0) > 0) {
            actualDamage *= this._archeExposedMult;
        }
        if (this.affixes && this.affixes.includes('permissionLock') && !this._permissionUnlocked && !bypassShield) {
            const cfg = source && source.config;
            const seal = this._permissionSeal || 'pierce';
            const matched = Boolean(
                cfg?.refinedForm === 'prism'
                || (seal === 'pierce' && (cfg?.pierce > 0 || source?.pierce))
                || (cfg && (Number(cfg[seal]) || 0) > 0)
            );
            if (matched) {
                this._permissionUnlocked = true;
                this.isFrozenCurrentTurn = true;
            } else {
                actualDamage *= 0.65;
            }
        }
        if (this.affixes && this.affixes.includes('mirrorArchive') && !bypassShield) {
            const cfg = source && source.config;
            if (cfg && cfg.refinedForm !== 'prism') {
                let dominant = null;
                let maxVal = 0;
                for (const key of ['pyro', 'cryo', 'lightning', 'venom']) {
                    const val = Number(cfg[key]) || 0;
                    if (val > maxVal) { maxVal = val; dominant = key; }
                }
                if (dominant) {
                    if (!this._mirroredElement) {
                        this._mirroredElement = dominant;
                    } else if (this._mirroredElement === dominant) {
                        actualDamage *= 0.72;
                    }
                }
            }
        }

        if (!bypassShield && actualDamage > 0 && typeof this._viridisApplyCounterHit === 'function') {
            this._viridisApplyCounterHit(source, gameRef);
        }

        // 0. [V2 deflectionWard] 偏折屏障：仅吸收"反弹"和"穿透"类伤害
        //    - 直击伤害（无 pierce/bounce）、火焰持续伤害（bypassShield=true）、毒素 DoT 不受屏障影响
        //    - 屏障值 = maxHp × deflectionWardBarrierPct，每回合开始若未破则回满
        if (this.affixes && this.affixes.includes('deflectionWard') && (this.wardBarrier || 0) > 0 && !bypassShield) {
            const cfg = source && source.config;
            const isPierce = !!(cfg && cfg.pierce > 0);
            const isBounceHit = !!(cfg && cfg.bounce > 0
                && source.bouncesLeft !== undefined && source.bouncesLeft < cfg.bounce);
            // 即使是首次命中（未弹跳），bounce 配置仍代表"反弹流派"，按规范也应被屏障吸收
            const isBounceConfig = !!(cfg && cfg.bounce > 0);
            if (isPierce || isBounceHit || isBounceConfig) {
                const before = this.wardBarrier;
                const absorbed = Math.min(this.wardBarrier, actualDamage);
                this.wardBarrier -= absorbed;
                actualDamage -= absorbed;
                recordDefenseBlock('ward', absorbed);
                this._wardBlockTimer = DEFENSE_CONTACT_TIMING.ward.block;
                this._triggerDefenseImpactFx('ward', source, DEFENSE_CONTACT_TIMING.ward.block, { absorbed });
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 18, `🔷-${Math.ceil(absorbed)}`, '#67e8f9');
                }
                if (this.wardBarrier <= 0) {
                    this.wardBrokenThisTurn = true;
                    this._wardBreakTimer = DEFENSE_CONTACT_TIMING.ward.break;
                    this._triggerDefenseImpactFx('ward', source, DEFENSE_CONTACT_TIMING.ward.break, { break: true, absorbed });
                    if (typeof game !== 'undefined') {
                        game.spawn_createParticle(this.pos.x, this.pos.y, '#67e8f9', 'spark');
                        game.spawn_createFloatingText(this.pos.x, this.pos.y - 36, '🔷破盾', '#22d3ee');
                    }
                }
                if (isPierce) this._blockedPierceThisHit = true;
                if (actualDamage <= 0) return makeDamageResult(0, { deflected: true, blockedPierce: isPierce, blockedBy: 'ward' });
            }
        }

        // 0a. [livingArmor] 活体护甲：代承反弹伤害；穿透会同时伤害护甲和本体；属性/DoT 伤害绕过。
        if ((this.livingArmorHp || 0) > 0 && !this.livingArmorBroken && !bypassShield) {
            const cfg = source && source.config;
            const isPierce = !!(cfg && cfg.pierce > 0);
            const isBounceHit = !!(cfg && cfg.bounce > 0
                && source.bouncesLeft !== undefined && source.bouncesLeft < cfg.bounce);
            const isElementalHit = !!(cfg && (
                (cfg.cryo || 0) > 0
                || (cfg.pyro || 0) > 0
                || (cfg.lightning || 0) > 0
                || (cfg.venom || 0) > 0
                || (cfg.wind || 0) > 0
            ));
            const armorShouldCatchHit = !!cfg && actualDamage > 0 && (isPierce || isBounceHit || !isElementalHit);
            if (armorShouldCatchHit) {
                const armorDamage = Math.min(this.livingArmorHp, actualDamage);
                this.livingArmorHp -= armorDamage;
                recordDefenseBlock('livingArmor', armorDamage);
                this._livingArmorHitTimer = DEFENSE_CONTACT_TIMING.livingArmor.block;
                this._triggerDefenseImpactFx('livingArmor', source, DEFENSE_CONTACT_TIMING.livingArmor.block, { absorbed: armorDamage });
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 26, `活甲-${Math.ceil(armorDamage)}`, '#bef264', 12);
                }
                if (this.livingArmorHp <= 0) {
                    this.livingArmorHp = 0;
                    this.livingArmorMax = 0;
                    this.livingArmorBroken = true;
                    this._livingArmorBreakTimer = DEFENSE_CONTACT_TIMING.livingArmor.break;
                    this._triggerDefenseImpactFx('livingArmor', source, DEFENSE_CONTACT_TIMING.livingArmor.break, { break: true, absorbed: armorDamage });
                    if (typeof this._onLivingArmorBroken === 'function') {
                        this._onLivingArmorBroken(gameRef, source);
                    }
                    if (typeof game !== 'undefined') {
                        game.spawn_createFloatingText(this.pos.x, this.pos.y - 44, '活甲破裂', '#84cc16', 12);
                        game.spawn_createParticle(this.pos.x, this.pos.y, '#bef264', 'spark');
                    }
                }
                if (!isPierce) {
                    actualDamage -= armorDamage;
                    if (actualDamage <= 0) {
                        return makeDamageResult(0, { livingArmorBlocked: true, blockedBy: 'livingArmor' });
                    }
                }
            }
        }

        // 0b. [energyArmor] 蓄能甲产生的临时数值护盾；相位护盾失效回合不生效。
        if ((this.energyArmorShield || 0) > 0 && !bypassShield && !this._areShieldsDisabledThisTurn()) {
            const absorbed = Math.min(this.energyArmorShield, actualDamage);
            this.energyArmorShield -= absorbed;
            actualDamage -= absorbed;
            recordDefenseBlock('energyArmor', absorbed);
            this._energyArmorBlockTimer = Math.max(
                this._energyArmorBlockTimer || 0,
                DEFENSE_CONTACT_TIMING.energyArmor.block
            );
            this._triggerDefenseImpactFx('energyArmor', source, DEFENSE_CONTACT_TIMING.energyArmor.block, { absorbed });
            if (typeof game !== 'undefined') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 30, `蓄盾-${Math.ceil(absorbed)}`, '#fbbf24', 12);
            }
            if (actualDamage <= 0) {
                return makeDamageResult(0, { energyArmorBlocked: true, blockedBy: 'energyArmor' });
            }
        }

        // 0b. [radiantAegis] 流彩护盾：数值护盾先吸收伤害，破裂后停止每回合自增与扩盾。
        if (this.affixes && this.affixes.includes('radiantAegis') && !bypassShield && !this.radiantAegisBroken && !this._areShieldsDisabledThisTurn()) {
            this._initRadiantAegis();
            if ((this.radiantAegis || 0) > 0) {
                const absorbed = Math.min(this.radiantAegis, actualDamage);
                this.radiantAegis -= absorbed;
                actualDamage -= absorbed;
                recordDefenseBlock('radiantAegis', absorbed);
                this._radiantAegisPulseTimer = DEFENSE_CONTACT_TIMING.radiantAegis.block;
                this._triggerDefenseImpactFx('radiantAegis', source, DEFENSE_CONTACT_TIMING.radiantAegis.block, { absorbed });
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 28, `✦-${Math.ceil(absorbed)}`, '#a5f3fc');
                }
                if (this.radiantAegis <= 0) {
                    this.radiantAegis = 0;
                    this.radiantAegisBroken = true;
                    this._radiantAegisBreakTimer = DEFENSE_CONTACT_TIMING.radiantAegis.break;
                    this._triggerDefenseImpactFx('radiantAegis', source, DEFENSE_CONTACT_TIMING.radiantAegis.break, { break: true, absorbed });
                    if (typeof game !== 'undefined') {
                        game.spawn_createFloatingText(this.pos.x, this.pos.y - 48, '✦破碎', '#f0abfc');
                        game.spawn_createParticle(this.pos.x, this.pos.y, '#f0abfc', 'spark');
                    }
                }
                if (actualDamage <= 0) {
                    return makeDamageResult(0, { radiantBlocked: true, blockedBy: 'radiantAegis' });
                }
            }
        }

        // 1. 计算护盾逻辑 (优化版)
        if (this.affixes.includes('shield') && !bypassShield && !this._areShieldsDisabledThisTurn()) {
            // A. 方向判定：检查是否从后方 (上方) 攻击
            // 敌人坐标是中心点，如果子弹在敌人上方 (y < pos.y)，则视为绕后
            let isBackAttack = false;
            if (source && source.pos && source.pos.y < this.pos.y) {
                isBackAttack = true;
            }

            // B. 护盾生效判定：非绕后且有剩余次数
            if (!isBackAttack && this.shieldCharges > 0) {
                const reduction = CONFIG.balance.affixes.shieldReduction || 0.8;
                const isPhaseShieldBlock = this.affixes.includes('phaseShield');
                const shieldKind = isPhaseShieldBlock ? 'phaseShield' : 'shield';
                const beforeShieldDamage = actualDamage;
                actualDamage *= reduction; // 护盾减少伤害 (只受20%伤害)
                const shieldBlocked = Math.max(0, beforeShieldDamage - actualDamage);
                recordDefenseBlock(shieldKind, shieldBlocked);
                this.shieldCharges--; // 消耗一层护盾

                // 触发护盾视觉反馈 (限制频率)
                const shouldShowShieldText = isPhaseShieldBlock
                    ? (this._phaseShieldBlockTimer || 0) <= 0
                    : this.shieldHitTimer <= 0;
                if (isPhaseShieldBlock) {
                    this._phaseShieldBlockTimer = Math.max(
                        this._phaseShieldBlockTimer || 0,
                        DEFENSE_CONTACT_TIMING.phaseShield.block
                    );
                    this._triggerDefenseImpactFx('phaseShield', source, DEFENSE_CONTACT_TIMING.phaseShield.block, { absorbed: shieldBlocked });
                } else {
                    this.shieldHitTimer = Math.max(this.shieldHitTimer, DEFENSE_CONTACT_TIMING.shield.block);
                    this._triggerDefenseImpactFx('shield', source, DEFENSE_CONTACT_TIMING.shield.block, { absorbed: shieldBlocked });
                }
                if (shouldShowShieldText) {
                    if (typeof game !== 'undefined') {
                        // 显示剩余层数（使用位图护盾图标代替 emoji）
                        const shieldIcon = getUiBitmap(DEFENSE_ICON_MAP[isPhaseShieldBlock ? 'phaseShield' : 'shield']);
                        game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, `${this.shieldCharges}`, isPhaseShieldBlock ? '#a5b4fc' : '#93c5fd', 14, shieldIcon);
                    }
                }

                // C. 护盾破碎判定
                if (this.shieldCharges <= 0) {
                    // 移除护盾词条
                    this.affixes = this.affixes.filter(a => a !== 'shield');
                    if (isPhaseShieldBlock) {
                        this._phaseShieldBreakTimer = DEFENSE_CONTACT_TIMING.phaseShield.break;
                        this._triggerDefenseImpactFx('phaseShield', source, DEFENSE_CONTACT_TIMING.phaseShield.break, { break: true });
                    } else {
                        this._shieldBreakTimer = DEFENSE_CONTACT_TIMING.shield.break;
                        this._triggerDefenseImpactFx('shield', source, DEFENSE_CONTACT_TIMING.shield.break, { break: true });
                    }
                    if (typeof game !== 'undefined') {
                        const breakIcon = getUiBitmap(DEFENSE_ICON_MAP[isPhaseShieldBlock ? 'phaseShield' : 'shield']);
                        game.spawn_createFloatingText(this.pos.x, this.pos.y - 40, "击破", "#ef4444", 14, breakIcon);
                        game.spawn_createParticle(this.pos.x, this.pos.y, '#93c5fd', 'spark');
                        // 播放破碎音效 (如果支持)
                        // audio.playEffect('shatter');
                    }
                }
            } else if (isBackAttack) {
                // 绕后攻击反馈
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, "🗡️背刺", "#facc15");
                }
            }
        }

        // 2. [Mikro联动] 分身减伤：Mikro 母体受击时，根据场上存活分身数量减少伤害
        if (this.type === 'boss' && this.bossType === 'mikro' && typeof game !== 'undefined') {
            const mikroCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.mikro;
            const reductionPerClone = mikroCfg ? mikroCfg.cloneDamageReductionPerClone : 0.10;
            const reductionMax = mikroCfg ? mikroCfg.cloneDamageReductionMax : 0.50;
            const linkedClones = game.enemies.filter(e => e.active && (
                e.isClone
                || e.bossOwnerId === 'mikro'
                || (Array.isArray(e.bossMechanicTags) && e.bossMechanicTags.includes('fissionLink'))
            ));
            const cloneCount = linkedClones.length;
            if (cloneCount > 0) {
                const damageReduction = Math.min(cloneCount * reductionPerClone, reductionMax);
                actualDamage *= (1 - damageReduction);
                // 显示减伤视觉反馈（限制频率）
                if (!this._cloneReductionTimer || this._cloneReductionTimer <= 0) {
                    for (const clone of linkedClones.slice(0, 3)) showEnemyTransfer(game, clone, this, 'fission');
                    this._cloneReductionTimer = 8; // 8帧内不重复显示
                    const pct = Math.round(damageReduction * 100);
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 35, `🧬-${pct}%`, '#c084fc');
                } else {
                    this._cloneReductionTimer--;
                }
            }
        }

        // 3. 计算冰冻易伤
        if (this.temp < 0) {
            // 冰冻增加伤害 (根据温度线性增加)
            actualDamage *= (1 + Math.abs(this.temp) * 0.005);

            // 记录冰冻额外伤害视觉反馈（统一负号 -N，绝不使用 +N 误导为敌人回血）
            if (typeof game !== 'undefined' && actualDamage > amount) {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 30, `-${Math.ceil(actualDamage - amount)}`, '#67e8f9');
            }
        }

// @section:damage_element_reaction - 属性反应触发（克制/共鸣/温度系统）

        // 3b. [技能系统迭代] 冰牢封印技能的冻结期伤害加成
        if (this._frostPrisonAmp && this._frostPrisonAmp > 0 && (this.temp <= -100 || (this.frozenTurns && this.frozenTurns > 0))) {
            const beforeAmp = actualDamage;
            actualDamage *= (1 + this._frostPrisonAmp);
            if (typeof game !== 'undefined') {
                game.spawn_createFloatingText(this.pos.x, this.pos.y - 45, `❄️+${Math.round(this._frostPrisonAmp * 100)}%`, '#67e8f9');
            }
        }

        // 3c. [Glacies frostSeam] 霜缝改写敌人的承伤关系；cryo / pierce 可切断。
        if ((this.frostSeamTurns || 0) > 0 && !bypassShield && actualDamage > 0) {
            const sourceCfg = source && source.config ? source.config : {};
            const hasCounter = !!(sourceCfg.cryo > 0 || sourceCfg.pierce > 0);
            if (hasCounter) {
                const breakResult = this._breakGlaciesFrostSeam(source, (typeof game !== 'undefined') ? game : null);
                if (breakResult.broken && breakResult.damageMultiplier > 1) {
                    actualDamage *= breakResult.damageMultiplier;
                }
            } else {
                const cfg = this._getGlaciesConfig();
                const reduction = Math.max(0, Math.min(0.85, this._glaciesFrostSeamReduction || cfg.frostSeamDamageReduction || 0.35));
                actualDamage *= (1 - reduction);
                this._glaciesFrostSeamPulseTimer = Math.max(this._glaciesFrostSeamPulseTimer || 0, 18);
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 42, `霜缝-${Math.round(reduction * 100)}%`, '#a5f3fc', 12);
                }
            }
        }

        // 3d. [energyArmor] 蓄能甲：单次高伤只吃阈值，溢出转化为临时数值护盾。
        if (this.affixes.includes('energyArmor') && !bypassShield && actualDamage > 0) {
            const afx = CONFIG.balance.affixes || {};
            const threshold = Math.max(1, this.maxHp * (afx.energyArmorThresholdPct || 0.20));
            if (actualDamage > threshold) {
                const overflow = actualDamage - threshold;
                actualDamage = threshold;
                recordDefenseBlock('energyArmor', overflow);
                this._energyArmorBlockTimer = Math.max(
                    this._energyArmorBlockTimer || 0,
                    DEFENSE_CONTACT_TIMING.energyArmor.block
                );
                this._triggerDefenseImpactFx('energyArmor', source, DEFENSE_CONTACT_TIMING.energyArmor.block, { absorbed: overflow });
                const cap = Math.max(1, this.maxHp * (afx.energyArmorShieldCapPct || 1.0));
                this.energyArmorShield = Math.min(cap, (this.energyArmorShield || 0) + overflow);
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 42, `蓄能+${Math.ceil(overflow)}`, '#fbbf24', 12);
                }
            }
        }

        // 3e. [lowDamageImmune] 低伤免疫：小于最大生命 5% 的最终单次伤害无效。
        if (this.affixes.includes('lowDamageImmune') && !bypassShield && actualDamage > 0) {
            const threshold = Math.max(1, this.maxHp * ((CONFIG.balance.affixes && CONFIG.balance.affixes.lowDamageImmunePct) || 0.05));
            if (actualDamage < threshold) {
                recordDefenseBlock('lowDamageImmune', actualDamage);
                this._lowDamageImmuneBlockTimer = Math.max(
                    this._lowDamageImmuneBlockTimer || 0,
                    DEFENSE_CONTACT_TIMING.lowDamageImmune.block
                );
                this._triggerDefenseImpactFx('lowDamageImmune', source, DEFENSE_CONTACT_TIMING.lowDamageImmune.block, { absorbed: actualDamage });
                if (typeof game !== 'undefined') {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 24, '过低', '#94a3b8', 12);
                }
                return makeDamageResult(0, { lowDamageImmune: true, blockedBy: 'lowDamageImmune' });
            }
        }


        if (actualDamage > 0) {
            this._recordAdaptiveRuneElementFromSource(source, gameRef, 'damage');
        }

        // 4. 执行扣血
        const _v154HpBefore = this.hp;
        this.hp -= actualDamage;
        if (this.type === 'boss' && this.bossType === 'arche' && this.hp > 0 && this.maxHp > 0) {
            const ratio = this.hp / this.maxHp;
            const curPhase = this.archePhase || 1;
            if (curPhase < 2 && ratio <= 0.65) {
                this.archePhase = 2;
                if (gameRef) {
                    const metrics = getTerrainGridMetrics(gameRef);
                    const c1 = createTerrainEntity('alpha_collector_conduit_net', 0, 2, { metrics, round: gameRef.round || 100, netRole: 'collector', pairId: 'arche_p2_l' });
                    const r1 = createTerrainEntity('alpha_collector_conduit_net', 1, 4, { metrics, round: gameRef.round || 100, netRole: 'reservoir', pairId: 'arche_p2_l' });
                    const c2 = createTerrainEntity('alpha_collector_conduit_net', metrics.cols - 1, 2, { metrics, round: gameRef.round || 100, netRole: 'collector', pairId: 'arche_p2_r' });
                    const r2 = createTerrainEntity('alpha_collector_conduit_net', metrics.cols - 2, 4, { metrics, round: gameRef.round || 100, netRole: 'reservoir', pairId: 'arche_p2_r' });
                    gameRef.crystalTerrains = [c1, r1, c2, r2].filter(Boolean);
                    ecaEmit(gameRef, 'r100_phase_shift', { phase: 2, round: gameRef.round || 100 });
                }
            } else if (curPhase < 3 && ratio <= 0.30) {
                this.archePhase = 3;
                if (gameRef) {
                    const metrics = getTerrainGridMetrics(gameRef);
                    const m1 = createTerrainEntity('beta_vein_cluster', 1, 4, { metrics, round: gameRef.round || 100, roundBaseHp: 24, isMemoryPillar: true });
                    const m2 = createTerrainEntity('beta_vein_cluster', metrics.cols - 2, 4, { metrics, round: gameRef.round || 100, roundBaseHp: 24, isMemoryPillar: true });
                    gameRef.crystalTerrains = [m1, m2].filter(Boolean);
                    ecaEmit(gameRef, 'r100_phase_shift', { phase: 3, round: gameRef.round || 100 });
                }
            }
        }
        this.hitTimer = 10;
        this._hitFlashTimer = Math.max(0, CONFIG.enemyRender.hitFlashDuration || 0);
        this.whiteBarTimer = Math.max(0, CONFIG.enemyRender.delayedDamageTrailHold || 0);
        // === A3: 记录受击形变强度 ===
        if (this.maxHp > 0) {
            const impact = actualDamage / this.maxHp;
            this._hitImpact = Math.min(CONFIG.enemyRender.hitImpactMax,
                (this._hitImpact || 0) + impact);
        }
        if (typeof game !== 'undefined') {
            game.combat_reportDamage(actualDamage);

            if (actualDamage > 0 && this._isOuroborosBoss?.() && this.hp > 0) {
                this._recordOuroborosDamageGate(actualDamage, game);
            }

            if (this.affixes.includes('overloadReactor') && actualDamage > 0 && this.maxHp > 0) {
                const afx = CONFIG.balance.affixes || {};
                const step = Math.max(1, this.maxHp * (afx.overloadStepPct || 0.20));
                const cap = Math.max(1, afx.overloadMaxBonus || 3);
                this._overloadDamageThisTurn = (this._overloadDamageThisTurn || 0) + actualDamage;
                const bonus = Math.min(cap, Math.floor(this._overloadDamageThisTurn / step));
                if (bonus > (this._overloadBonusThisTurn || 0)) {
                    this._overloadBonusThisTurn = bonus;
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 52, `反应炉+${bonus}`, '#fb923c', 12);
                }
            }

            // --- [B1] 词缀差异化受击粒子 ---
            // 根据主导词缀（affixes[0] 或优先级最高）选择不同粒子组合，增强打击感
            if (!this.combatHost?.suppressCombatEffects && this.affixes?.length > 0) {
                // 优先级：高反制词条 > shield/haste > regen/clone/devour > jump
                const dominantAffix = (() => {
                    const priority = ['carrier', 'overloadReactor', 'siegeBreaker', 'energyArmor', 'phaseShield', 'livingArmor', 'armorSpore', 'lowDamageImmune', 'deflectShell', 'berserk', 'radiantAegis', 'shield', 'haste', 'regen', 'clone', 'devour', 'jump'];
                    for (const a of priority) {
                        if (this.affixes.includes(a)) return a;
                    }
                    return this.affixes[0];
                })();

                if (dominantAffix === 'shield' || dominantAffix === 'haste' || dominantAffix === 'radiantAegis'
                    || dominantAffix === 'energyArmor' || dominantAffix === 'phaseShield' || dominantAffix === 'deflectShell'
                    || dominantAffix === 'lowDamageImmune' || dominantAffix === 'carrier') {
                    // 机械类：冷蓝/电弧色火星，模拟机械装甲受击时的能量放电感
                    // 颜色范围：冷蓝(#38bdf8) / 电弧白(#bae6fd) / 电弧蓝紫(#818cf8)
                    // 与火属性橙红(#fdba74/#f97316)在色相上形成对比，不易混淡
                    const MECH_SPARK_COLORS = ['#38bdf8', '#bae6fd', '#818cf8', '#67e8f9'];
                    const sparkCount = 4 + Math.floor(Math.random() * 3); // 4~6
                    for (let i = 0; i < sparkCount; i++) {
                        const mechColor = MECH_SPARK_COLORS[Math.floor(Math.random() * MECH_SPARK_COLORS.length)];
                        const ms = new Particle(
                            this.pos.x + (Math.random() - 0.5) * this.width * 0.8,
                            this.pos.y + (Math.random() - 0.5) * this.height * 0.5,
                            mechColor, 'spark'
                        );
                        // 向四周爆发，轻微向上偏移，模拟放电火花散射
                        const angle = Math.random() * Math.PI * 2;
                        const speed = 2.0 + Math.random() * 2.5;
                        ms.vel.x = Math.cos(angle) * speed;
                        ms.vel.y = Math.sin(angle) * speed - 0.5;
                        ms.size = 1.5 + Math.random() * 2.0; // 小型火星
                        ms.decay = 0.05 + Math.random() * 0.04;
                        game.spawn_pushParticleWithLimit(ms);
                    }
                } else if (dominantAffix === 'regen' || dominantAffix === 'clone' || dominantAffix === 'devour'
                    || dominantAffix === 'livingArmor' || dominantAffix === 'armorSpore') {
                    // 生物类：利落小火花飞沫，避免大片烟雾遮挡 Boss/敌人贴图
                    const sparkCount = 2 + Math.floor(Math.random() * 2); // 2~3
                    const bioColors = { regen: '#4ade80', clone: '#c084fc', devour: '#f87171', livingArmor: '#84cc16', armorSpore: '#bef264' };
                    // @section:damage_apply_and_feedback - 伤害应用、浮动文字与击退效果
                    const sparkColor = bioColors[dominantAffix] || '#f87171';
                    for (let i = 0; i < sparkCount; i++) {
                        const bm = new Particle(
                            this.pos.x + (Math.random() - 0.5) * this.width * 0.65,
                            this.pos.y + (Math.random() - 0.5) * this.height * 0.4,
                            sparkColor, 'spark'
                        );
                        bm.vel.y = 0.8 + Math.random() * 0.8;
                        bm.vel.x = (Math.random() - 0.5) * 1.2;
                        bm.size = 2.2 + Math.random() * 1.6;
                        bm.decay = 0.055;
                        game.spawn_pushParticleWithLimit(bm);
                    }
                } else if (this.bossType === 'glacies') {
                    // 冰系 Boss：保留碎冰语义，避免普通 jump 敌人被误读成冰属性命中。
                    const shardCount = 4 + Math.floor(Math.random() * 3); // 4~6
                    for (let i = 0; i < shardCount; i++) {
                        const angle = (i / shardCount) * Math.PI * 2 + Math.random() * 0.5;
                        const speed = 2.5 + Math.random() * 2.5;
                        const sh = new Particle(
                            this.pos.x + (Math.random() - 0.5) * this.width * 0.5,
                            this.pos.y + (Math.random() - 0.5) * this.height * 0.4,
                            '#a5f3fc', 'shard'
                        );
                        sh.vel.x = Math.cos(angle) * speed;
                        sh.vel.y = Math.sin(angle) * speed;
                        game.spawn_pushParticleWithLimit(sh);
                    }
                } else if (dominantAffix === 'jump') {
                    // @perf-impact: jump 受击反馈复用 spark 粒子预算，替代冰蓝 shard，避免普通子弹命中时产生碎冰误读。
                    const sparkCount = 3 + Math.floor(Math.random() * 3); // 3~5
                    for (let i = 0; i < sparkCount; i++) {
                        const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
                        const speed = 2.0 + Math.random() * 2.0;
                        const js = new Particle(
                            this.pos.x + (Math.random() - 0.5) * this.width * 0.45,
                            this.pos.y + (Math.random() - 0.5) * this.height * 0.35,
                            Math.random() > 0.45 ? '#facc15' : '#7dd3fc',
                            'spark'
                        );
                        js.vel.x = Math.cos(angle) * speed;
                        js.vel.y = Math.sin(angle) * speed - 0.4;
                        js.size = 1.5 + Math.random() * 1.6;
                        game.spawn_pushParticleWithLimit(js);
                    }
                } else if (dominantAffix === 'berserk' || dominantAffix === 'overloadReactor' || dominantAffix === 'siegeBreaker') {
                    // 狂暴：橙红 ember（移除受击黑烟）
                    const emberCount = 3 + Math.floor(Math.random() * 2); // 3~4
                    for (let i = 0; i < emberCount; i++) {
                        game.spawn_createParticle(
                            this.pos.x + (Math.random() - 0.5) * this.width * 0.7,
                            this.pos.y + (Math.random() - 0.5) * this.height * 0.5,
                            '#f97316', 'ember'
                        );
                    }
                }
            }
            // --- [B1 END] ---
        }
        // 5. 返回详细结果
        const killed = wasAlive && this.hp <= 0;
        if (killed) {
            this.active = false;
            // [ElementEffects] 死亡时销毁所有持续元素特效（燃烧/电弧/毒液/风场），释放 PixiJS 资源
            this.releasePersistentEffects();

            // --- [B2] Boss 专属死亡爆炸粒子 ---
            // @perf-impact: pixel deaths already draw their material-specific shell breakup.
            // The legacy mist is nearly a body-width per particle and would cover those fragments.
            if (this.type === 'boss' && this.bossType && typeof game !== 'undefined' && !isPixelArtMode()) {
                // Boss 颜色映射（与 spawn_system.js 保持一致）
                const BOSS_DEATH_COLORS = {
                    ignis:    '#f97316',
                    glacies:  '#06b6d4',
                    // @section:damage_death_trigger - 死亡判断与掉落物触发
                    mikro:    '#c084fc',
                    devourer: '#22c55e',
                    viridis:  '#34d399',
                    tesla:    '#60a5fa',
                    chimera:  '#ef4444',
                    ouroboros:'#facc15',
                };
                const deathColor = BOSS_DEATH_COLORS[this.bossType] || '#ffffff';

                // 15~20 个随机方向 spark
                const sparkCount = 15 + Math.floor(Math.random() * 6);
                for (let i = 0; i < sparkCount; i++) {
                    game.spawn_createParticle(
                        this.pos.x + (Math.random() - 0.5) * this.width,
                        this.pos.y + (Math.random() - 0.5) * this.height,
                        deathColor, 'spark'
                    );
                }

                // 3~5 个大型 mist（size = width * 0.8）
                const mistCount = 3 + Math.floor(Math.random() * 3);
                for (let i = 0; i < mistCount; i++) {
                    const dm = new Particle(
                        this.pos.x + (Math.random() - 0.5) * this.width * 0.6,
                        this.pos.y + (Math.random() - 0.5) * this.height * 0.5,
                        deathColor, 'mist'
                    );
                    dm.size = this.width * 0.8;
                    dm.vel.x = (Math.random() - 0.5) * 1.5;
                    dm.vel.y = (Math.random() - 0.5) * 1.5;
                    game.spawn_pushParticleWithLimit(dm);
                }

                // 第一次冲击波（立即）
                game.spawn_createShockwave(this.pos.x, this.pos.y, deathColor);

                // 第二次冲击波（延迟约 8 帧 ≈ 133ms）
                const _bossX = this.pos.x;
                const _bossY = this.pos.y;
                const _deathColor = deathColor;
                setTimeout(() => {
                    if (typeof game !== 'undefined' && typeof game.spawn_createShockwave === 'function') {
                        game.spawn_createShockwave(_bossX, _bossY, _deathColor);
                    }
                }, 133);
            }
            // --- [B2 END] ---
            if (enemyAttack && this.type !== 'boss') {
                this._roundStartRewardQueued = true;
            } else {
                gameRef?.sys_dispatchEnemyDeathLoot?.(this);
            }
        }

        // [v15.4 · 03 §B.5] 击杀溢出连锁：30%·ok → 2 格内最近存活敌人，只传 1 跳
        if (killed) this._v154SpillOverkill(_v154HpBefore, actualDamage, _cblMeta);

        return makeDamageResult(actualDamage, { killed });
    }
    /**
     * [新属性] 毒素折算：毒层 → 单次命中叠加的毒伤本金（契约 D 斐波那契）。
     * [Ver 17.2] 引擎未就位时退化为恒等，绝不让 NaN 进入 DoT。
     */
    static venomLayersToDamage(layers) {
        const n = Math.max(0, Number(layers) || 0);
        if (n <= 0) return 0;
        if (typeof AttrScalingV2.calcVenomFibonacciDamage === 'function') {
            try {
                const v = Number(AttrScalingV2.calcVenomFibonacciDamage(n));
                if (Number.isFinite(v) && v > 0) return v;
            } catch (_) { /* 退化到恒等 */ }
        }
        return Math.floor(n);
    }

    /**
     * [Ver 17.2] 累加毒素伤害本金（权威入口）。
     * @param {number} dmg - 本次叠加的毒伤数值
     * @returns {number} 实际叠加量
     */
    applyVenomDamage(dmg) {
        const amount = Math.max(0, Number(dmg) || 0);
        if (amount <= 0) return 0;
        this._recordAdaptiveRuneElement('venom', null, 'venom');
        this.venomDamage = Math.max(0, (this.venomDamage || 0) + amount);
        this.venomStacks = Math.round(this.venomDamage);
        return amount;
    }

    /**
     * [新属性] 累加毒素（兼容旧层数语义）。
     * @param {number} stacks - 要累加的毒层数（向下取整，按斐波那契折算为毒伤本金）
     */
    applyVenom(stacks) {
        const s = Math.max(0, Math.floor(stacks || 0));
        if (s <= 0) return 0;
        const dmg = Enemy.venomLayersToDamage(s);
        if (dmg > 0) return this.applyVenomDamage(dmg);
        // 毒伤折算异常时仍保留旧行为，绝不静默吞掉玩家收益
        this._recordAdaptiveRuneElement('venom', null, 'venom');
        this.venomDamage = Math.max(0, (this.venomDamage || 0) + s);
        this.venomStacks = Math.round(this.venomDamage);
        return s;
    }

    applyTemp(amount) {
        if (this.affixes && this.affixes.includes('thermalNull')) {
            amount *= 0.5;
        }
        if (amount !== 0) {
            this._recordAdaptiveRuneElement(amount < 0 ? 'cryo' : 'pyro', null, 'temp');
        }
        if (amount < 0) {
            // [温度衰减机制] 每被冰冻一次，降温效果额外乘以 0.9，叠加计算（冰冻 n 次后系数为 0.9^n）
            const decayFactor = Math.pow(0.9, this.frozenCount);
            this.temp += amount * decayFactor;
        } else {
            this.temp += amount;
        }
    }
    getBounds() { return { left: this.pos.x - this.width/2, right: this.pos.x + this.width/2, top: this.pos.y - this.height/2, bottom: this.pos.y + this.height/2 }; }

    _drawFootprintCue(ctx, w, h, r) {
        // @section:targeting_fallback_setup - 计算绘制参数
        const gameRef = (typeof game !== 'undefined') ? game : null;
        const cellW = Math.max(1, gameRef?.enemyWidth || this.width || w);
        const cellH = Math.max(1, gameRef?.enemyHeight || this.height || h);
        const gridCols = Math.max(1, Math.round(this.width / cellW));
        const gridRows = Math.max(1, Math.round(this.height / cellH));
        const isLargeFootprint = gridCols > 1 || gridRows > 1 || this.isWideEnemy || this.baseArchetype;
        const isSpecialShape = this.collisionShape === 'polygon' || (this.type === 'boss' && this.collisionShape === 'arc');
        if (!isLargeFootprint && !isSpecialShape && this.type !== 'boss') return;

        // @perf-impact: 语义足迹提示仅使用 1-3 次 stroke/敌人，无渐变、shadowBlur、混合模式或粒子。
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = this.type === 'boss' ? 0.95 : 0.78;
        ctx.strokeStyle = this.type === 'boss' ? 'rgba(252, 165, 165, 0.95)'
            : this.type === 'elite' ? 'rgba(216, 180, 254, 0.88)'
            : 'rgba(125, 211, 252, 0.82)';
        ctx.lineWidth = this.type === 'boss' ? 2 : 1.35;
        ctx.setLineDash(isLargeFootprint ? [5, 4] : [3, 4]);

        const pad = this.type === 'boss' ? 7 : 5;
        ctx.beginPath();
        if (this.collisionShape === 'polygon' &&
            this.collisionData && this.collisionData.vertices && this.collisionData.vertices.length >= 3) {
            const verts = this.collisionData.vertices;
            ctx.moveTo(verts[0].x, verts[0].y);
            for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
            ctx.closePath();
        } else if (this.type === 'boss' && this.collisionShape === 'arc' && this.collisionData) {
            const cd = this.collisionData;
            const outerR = cd.radius + cd.thickness * 0.5 + pad;
            const innerR = Math.max(0, cd.radius - cd.thickness * 0.5 - pad);
            ctx.arc(0, 0, outerR, 0, Math.PI * 2, false);
            if (innerR > 0) {
                ctx.moveTo(innerR, 0);
                ctx.arc(0, 0, innerR, 0, Math.PI * 2, true);
            }
        } else {
            ctx.roundRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, r + 4);
        }
        ctx.stroke();

        if (isLargeFootprint) {
            ctx.setLineDash([2, 5]);
            ctx.globalAlpha *= 0.55;
            for (let col = 1; col < gridCols; col++) {
                const x = -w / 2 + (w * col / gridCols);
                ctx.beginPath();
                ctx.moveTo(x, -h / 2 - 2);
                ctx.lineTo(x, h / 2 + 2);
                ctx.stroke();
            }
            for (let row = 1; row < gridRows; row++) {
                const y = -h / 2 + (h * row / gridRows);
                ctx.beginPath();
                ctx.moveTo(-w / 2 - 2, y);
                ctx.lineTo(w / 2 + 2, y);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    _drawThreatTierBadge(ctx, w, h) {
        const gameRef = (typeof game !== 'undefined') ? game : null;
        const cellW = Math.max(1, gameRef?.enemyWidth || this.width || w);
        const cellH = Math.max(1, gameRef?.enemyHeight || this.height || h);
        const gridCols = Math.max(1, Math.round(this.width / cellW));
        const gridRows = Math.max(1, Math.round(this.height / cellH));
        const archetypeLabels = {
            bastion: '装甲',
            maw: '吞噬',
            deflector: '棱盾',
            echoSpire: '尖塔',
            prism: '棱柱',
            hive: '孵巢',
            siege: '攻城',
            carrier: '巢架',
            gravityWell: '引力'
        };

        let text = '';
        let color = '#94a3b8';
        if (this.type === 'boss') {
            text = '首领';
            color = '#fca5a5';
        } else if (this.type === 'elite') {
            text = '精英';
            color = '#d8b4fe';
        }
        if (this.baseArchetype && archetypeLabels[this.baseArchetype]) {
            text = archetypeLabels[this.baseArchetype];
            color = this.type === 'boss' ? color : '#7dd3fc';
        } else if (!text && (gridCols > 1 || gridRows > 1)) {
            text = `${gridCols}×${gridRows}`;
            color = '#7dd3fc';
        }
        if (!text) return;

        // @perf-impact: 威胁等级角标仅 1 个小矩形 + fillText/敌人，无渐变、shadowBlur、混合模式或粒子。
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textW = Math.min(46, Math.max(24, ctx.measureText(text).width + 12));
        const x = -w / 2 + 2;
        const y = -h / 2 - 19;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
        ctx.strokeStyle = color;
        ctx.lineWidth = this.type === 'boss' ? 1.4 : 1;
        ctx.beginPath();
        ctx.roundRect(x, y, textW, 15, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillText(text, x + textW / 2, y + 8);
        ctx.restore();
    }

    // @perf-impact: Boss 破绽 PNG 层每个 Boss 每帧最多绘制 1 张已缓存透明图；缺失或加载中时继续走 Canvas fallback，不新增粒子或渐变。
    _drawBossVulnerabilityAssetOverlay(ctx, w, h, stateId, ratio) {
        const path = getBossVulnerabilityOverlayPath(this.bossType, stateId);
        if (!path) return false;

        const record = _getAffixOverlayImage(path);
        if (!record || record.failed || !record.ready || !record.img) return false;

        const alpha = stateId && stateId.startsWith('vuln_')
            ? Math.min(1, 0.42 + ratio * 0.58)
            : 0.96;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        try {
            ctx.drawImage(record.img, -w / 2, -h / 2, w, h);
        } catch (err) {
            ctx.restore();
            return false;
        }
        ctx.restore();
        return true;
    }

    // @perf-impact: Boss 破绽层首版仅绘制少量线段、圆弧与局部填充；命中 PNG 资产时改为 1 张缓存透明图；high/medium 使用既有 _sb 门控的轻量 shadowBlur，low 档关闭发光与混合。
    _drawBossVulnerabilityOverlay(ctx, w, h) {
        if (this.type !== 'boss' || !this.bossType) return;

        // @section:boss_vuln_state_resolve - 解析破绽状态与资产
        const exposed = (this._bossVulnerabilityExposedTurns || 0) > 0;
        const breakAlpha = Math.min(1, (this._bossVulnerabilityBreakTimer || 0) / 34);
        const recoverAlpha = Math.min(1, (this._bossVulnerabilityRecoverTimer || 0) / 32);
        const threshold = Math.max(1, this._bossVulnerabilityThreshold || 1);
        const progressRatio = Math.max(
            this._bossVulnerabilityVisualRatio || 0,
            (this._bossVulnerabilityProgress || 0) / threshold
        );
        const ratio = exposed ? 1 : Math.max(progressRatio, recoverAlpha * 0.62);
        if (ratio <= 0.02 && breakAlpha <= 0.02 && recoverAlpha <= 0.02) return;

        const assetStateId = resolveBossVulnerabilityStateId({ exposed, breakAlpha, recoverAlpha, ratio });
        if (this._drawBossVulnerabilityAssetOverlay(ctx, w, h, assetStateId, ratio)) return;

        const perf = (typeof window !== 'undefined' && window.game && window.game.perfQualityLevel)
            ? window.game.perfQualityLevel
            : 'high';
        const low = perf === 'low';
        const attrs = Array.isArray(this._bossVulnerabilityVisualAttrs)
            ? this._bossVulnerabilityVisualAttrs.filter(Boolean)
            : [];
        const attrColors = {
            pyro: '#f97316',
            cryo: '#67e8f9',
            lightning: '#c084fc',
            pierce: '#fca5a5',
            bounce: '#facc15',
            scatter: '#fde68a',
            laser: '#fef3c7'
        };
        const defaults = {
            ignis: ['pyro', 'pierce'],
            glacies: ['cryo', 'pierce'],
            mikro: ['lightning', 'scatter'],
            devourer: ['bounce', 'laser'],
            viridis: ['pyro', 'venom'],
            tesla: ['cryo', 'bounce'],
            chimera: ['venom', 'laser'],
            ouroboros: (CONFIG.balance.bossConfigs?.ouroboros?.vulnerability?.rotationAttrs || [
                ['pierce', 'cryo'],
                ['laser', 'pyro'],
                ['lightning', 'scatter'],
                ['cryo', 'bounce'],
                ['pierce', 'laser'],
                ['lightning', 'bounce']
            ])[Math.max(0, this.rotationIndex || 0) % Math.max(1, (CONFIG.balance.bossConfigs?.ouroboros?.vulnerability?.rotationAttrs || []).length || 6)]
        };
        const fallbackAttrs = defaults[this.bossType] || ['pierce'];
        const primaryAttr = attrs[0] || fallbackAttrs[0];
        const secondaryAttr = attrs[1] || fallbackAttrs[1] || primaryAttr;
        const primary = attrColors[primaryAttr] || '#fde68a';
        const secondary = attrColors[secondaryAttr] || '#facc15';
        const alpha = Math.min(1, 0.22 + ratio * 0.58 + breakAlpha * 0.28);
        const jitter = breakAlpha > 0 ? (Math.sin(Date.now() / 34) * breakAlpha * 2) : 0;

        // @section:boss_vuln_draw_helpers - 低成本弱点绘制工具
        const strokePath = (points, color, widthScale = 1, localAlpha = alpha) => {
            if (!points || points.length < 2) return;
            ctx.save();
            ctx.globalAlpha = localAlpha;
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1, (1.2 + ratio * 2.4) * widthScale);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            if (!low) {
                ctx.shadowColor = color;
                ctx.shadowBlur = _sb(4 + ratio * 8 + breakAlpha * 8);
            }
            ctx.beginPath();
            ctx.moveTo(points[0][0] + jitter, points[0][1]);
            for (let i = 1; i < points.length; i++) {
                const offset = i % 2 === 0 ? jitter : -jitter;
                ctx.lineTo(points[i][0] + offset, points[i][1]);
            }
            ctx.stroke();
            ctx.restore();
        };

        const weakCore = (x, y, rw, rh, color = primary) => {
            ctx.save();
            ctx.globalAlpha = exposed ? 0.24 : (0.07 + ratio * 0.13);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = Math.min(1, alpha + (exposed ? 0.18 : 0));
            ctx.strokeStyle = color;
            ctx.lineWidth = exposed ? 3 : 1.4 + ratio * 1.6;
            if (!low) {
                ctx.shadowColor = color;
                ctx.shadowBlur = _sb(exposed ? 16 : 7 + ratio * 8);
            }
            ctx.stroke();
            ctx.restore();
        };

        const exposeRing = (x, y, rw, rh) => {
            if (!exposed && breakAlpha <= 0.02) return;
            ctx.save();
            ctx.globalAlpha = exposed ? 0.86 : breakAlpha;
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = exposed ? 3 : 2;
            ctx.setLineDash(exposed ? [8, 4] : [4, 4]);
            if (!low) {
                ctx.shadowColor = '#facc15';
                ctx.shadowBlur = _sb(exposed ? 16 : 10);
            }
            ctx.beginPath();
            ctx.ellipse(x, y, rw + 6, rh + 6, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        };

        // @section:boss_vuln_boss_shapes - 各 Boss 弱点形态
        ctx.save();
        ctx.globalCompositeOperation = low ? 'source-over' : 'screen';
        if (recoverAlpha > 0 && !exposed) {
            ctx.globalAlpha = recoverAlpha * 0.18;
            ctx.fillStyle = '#facc15';
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.globalAlpha = 1;
        }

        switch (this.bossType) {
            case 'ignis': {
                weakCore(0, 0, w * 0.16, h * 0.20, primary);
                strokePath([[-w * 0.24, -h * 0.16], [-w * 0.15, -h * 0.04], [-w * 0.25, h * 0.18]], secondary, 1.05);
                strokePath([[w * 0.24, -h * 0.16], [w * 0.15, -h * 0.04], [w * 0.25, h * 0.18]], secondary, 1.05);
                if (ratio >= 0.5 || exposed) {
                    strokePath([[-w * 0.08, -h * 0.24], [0, -h * 0.08], [w * 0.08, -h * 0.24]], primary, 0.85, alpha * 0.9);
                }
                exposeRing(0, 0, w * 0.18, h * 0.23);
                break;
            }
            case 'glacies': {
                weakCore(0, h * 0.18, w * 0.18, h * 0.13, primary);
                strokePath([[0, -h * 0.38], [-w * 0.04, -h * 0.16], [w * 0.05, h * 0.08], [0, h * 0.32]], secondary, 0.95);
                strokePath([[-w * 0.22, h * 0.05], [-w * 0.10, h * 0.18], [-w * 0.22, h * 0.35]], primary, 0.8);
                strokePath([[w * 0.22, h * 0.05], [w * 0.10, h * 0.18], [w * 0.22, h * 0.35]], primary, 0.8);
                exposeRing(0, h * 0.18, w * 0.20, h * 0.16);
                break;
            }
            case 'mikro': {
                weakCore(0, 0, w * 0.18, h * 0.18, primary);
                const nodes = [[-0.26, -0.18], [0.24, -0.16], [-0.20, 0.20], [0.26, 0.18]];
                nodes.forEach(([nx, ny], idx) => {
                    weakCore(w * nx, h * ny, w * 0.045, h * 0.045, idx % 2 ? secondary : primary);
                    if (ratio >= 0.45) strokePath([[0, 0], [w * nx, h * ny]], idx % 2 ? secondary : primary, 0.55, alpha * 0.65);
                });
                exposeRing(0, 0, w * 0.20, h * 0.20);
                break;
            }
            case 'devourer': {
                weakCore(0, 0, w * 0.20, h * 0.16, primary);
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = secondary;
                ctx.lineWidth = 1.5 + ratio * 2.2;
                if (!low) {
                    ctx.shadowColor = secondary;
                    ctx.shadowBlur = _sb(7 + ratio * 8);
                }
                ctx.beginPath();
                ctx.arc(0, 0, Math.min(w, h) * 0.28, Math.PI * 0.1, Math.PI * 0.9);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(0, 0, Math.min(w, h) * 0.28, Math.PI * 1.1, Math.PI * 1.9);
                ctx.stroke();
                ctx.restore();
                strokePath([[-w * 0.28, -h * 0.10], [-w * 0.10, 0], [-w * 0.28, h * 0.14]], secondary, 0.8);
                strokePath([[w * 0.28, -h * 0.10], [w * 0.10, 0], [w * 0.28, h * 0.14]], secondary, 0.8);
                exposeRing(0, 0, w * 0.23, h * 0.19);
                break;
            }
            case 'viridis': {
                weakCore(0, -h * 0.02, w * 0.17, h * 0.20, primary);
                strokePath([[-w * 0.26, h * 0.30], [-w * 0.12, h * 0.12], [0, -h * 0.02]], secondary, 0.75);
                strokePath([[w * 0.26, h * 0.30], [w * 0.12, h * 0.12], [0, -h * 0.02]], secondary, 0.75);
                strokePath([[-w * 0.24, -h * 0.24], [-w * 0.08, -h * 0.08], [w * 0.14, h * 0.18]], primary, 0.85);
                exposeRing(0, -h * 0.02, w * 0.19, h * 0.23);
                break;
            }
            case 'tesla': {
                weakCore(0, 0, w * 0.16, h * 0.16, primary);
                for (let i = -1; i <= 1; i++) {
                    const y = i * h * 0.16;
                    strokePath([[-w * 0.34, y], [-w * 0.10, y - h * 0.05], [w * 0.10, y + h * 0.05], [w * 0.34, y]], i === 0 ? secondary : primary, 0.7);
                }
                exposeRing(0, 0, w * 0.18, h * 0.18);
                break;
            }
            case 'chimera': {
                weakCore(0, 0, w * 0.20, h * 0.20, primary);
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = secondary;
                ctx.lineWidth = 2 + ratio * 1.6;
                ctx.setLineDash([10, 5]);
                if (!low) {
                    ctx.shadowColor = secondary;
                    ctx.shadowBlur = _sb(8 + ratio * 8);
                }
                ctx.beginPath();
                ctx.ellipse(0, 0, w * 0.28, h * 0.24, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
                strokePath([[-w * 0.32, -h * 0.25], [-w * 0.12, -h * 0.06], [w * 0.08, h * 0.20]], primary, 0.8);
                strokePath([[w * 0.34, -h * 0.22], [w * 0.12, -h * 0.02], [-w * 0.06, h * 0.26]], secondary, 0.8);
                exposeRing(0, 0, w * 0.30, h * 0.26);
                break;
            }
            case 'ouroboros': {
                const slotCount = Math.max(1, this._getOuroborosAttachments?.().length || 6);
                const idx = Math.max(0, this.rotationIndex || 0) % slotCount;
                const angle = -Math.PI * 0.5 + idx * (Math.PI * 2 / slotCount) + Date.now() / 2400;
                const rx = Math.cos(angle) * w * 0.25;
                const ry = Math.sin(angle) * h * 0.20;
                weakCore(rx, ry, w * 0.12, h * 0.12, primary);
                strokePath([[rx, ry], [rx * 0.55, ry * 0.55], [0, 0]], secondary, 0.85);
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = primary;
                ctx.lineWidth = 1.4 + ratio * 2;
                if (!low) {
                    ctx.shadowColor = primary;
                    ctx.shadowBlur = _sb(8 + ratio * 8);
                }
                ctx.beginPath();
                ctx.ellipse(0, 0, w * 0.34, h * 0.28, 0, angle - 0.55, angle + 0.55);
                ctx.stroke();
                ctx.restore();
                exposeRing(rx, ry, w * 0.14, h * 0.14);
                break;
            }
            default: {
                weakCore(0, 0, w * 0.18, h * 0.18, primary);
                exposeRing(0, 0, w * 0.20, h * 0.20);
            }
        }

        // @section:boss_vuln_break_burst - 爆开残光绘制
        if (breakAlpha > 0) {
            ctx.save();
            ctx.globalAlpha = breakAlpha * 0.8;
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 2.2 + breakAlpha * 2;
            if (!low) {
                ctx.shadowColor = '#facc15';
                ctx.shadowBlur = _sb(12);
            }
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + this.visualSeed;
                const r0 = Math.min(w, h) * 0.10;
                const r1 = Math.min(w, h) * (0.24 + breakAlpha * 0.12);
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
                ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
                ctx.stroke();
            }
            ctx.restore();
        }

        ctx.restore();
    }

    // @perf-impact: Ouroboros orbit attachments draw six cached PNG slot sprites; low disables glow/ring extras but keeps the same drawImage slot art.
    _drawOuroborosOrbitAttachments(ctx, w, h, radius, thickness, isBerserk = false) {
        if (!this._isOuroborosBoss?.()) return;
        const attachments = this._ensureOuroborosOrbitState();
        if (attachments.length === 0) return;
        const perf = (typeof window !== 'undefined' && window.game && window.game.perfQualityLevel)
            ? window.game.perfQualityLevel
            : 'high';
        const low = perf === 'low';
        const now = Date.now() / 1000;
        const orbitR = radius;
        const activeIdx = Math.max(0, this.rotationIndex || 0) % attachments.length;
        const nextIdx = this._getOuroborosNextActiveIndex(activeIdx + 1);
        const pulse = (Math.sin(now * (isBerserk ? 5 : 2.5)) + 1) * 0.5;
        const anchorAngle = this.gapAngle || 0;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < attachments.length; i++) {
            const slot = attachments[i];
            const state = this.ouroborosOrbitStates[i] || {};
            const disabled = (state.disabledTurns || 0) > 0;
            const active = i === activeIdx;
            const next = i === nextIdx && !active;
            const angle = anchorAngle + ((i - activeIdx) / attachments.length) * Math.PI * 2;
            const x = Math.cos(angle) * orbitR;
            const y = Math.sin(angle) * orbitR;
            const color = disabled ? '#64748b' : (slot.color || '#a855f7');
            const slotAssetPath = OUROBOROS_ATTACHMENT_SLOT_ASSETS[slot.id];
            const slotImage = slotAssetPath ? _getAffixOverlayImage(slotAssetPath) : null;
            const slotSize = Math.max(
                22,
                thickness * (active ? 2.42 + pulse * 0.18 : next ? 2.12 : 1.84)
            );

            ctx.save();
            ctx.globalAlpha = disabled ? 0.42 : active ? 0.96 : next ? 0.72 : 0.56;
            if (!low && !disabled) {
                ctx.shadowColor = color;
                ctx.shadowBlur = _sb(active ? 14 : 7);
                ctx.globalCompositeOperation = 'screen';
                ctx.fillStyle = `${color}33`;
                ctx.beginPath();
                ctx.arc(x, y, slotSize * (active ? 0.56 : 0.48), 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.strokeStyle = color;
            ctx.lineWidth = active ? 2.2 : 1.2;
            ctx.beginPath();
            ctx.arc(x, y, slotSize * 0.45, 0, Math.PI * 2);
            ctx.stroke();

            ctx.globalCompositeOperation = 'source-over';
            ctx.shadowBlur = 0;
            if (slotImage?.ready && !slotImage.failed) {
                ctx.drawImage(
                    slotImage.img,
                    x - slotSize / 2,
                    y - slotSize / 2,
                    slotSize,
                    slotSize
                );
            } else {
                const fallbackR = slotSize * 0.42;
                ctx.fillStyle = disabled ? 'rgba(30, 41, 59, 0.78)' : `${color}55`;
                ctx.strokeStyle = disabled ? '#94a3b8' : color;
                ctx.lineWidth = active ? 2 : 1.2;
                ctx.beginPath();
                for (let p = 0; p < 8; p++) {
                    const px = x + Math.cos(-Math.PI / 8 + p * Math.PI / 4) * fallbackR;
                    const py = y + Math.sin(-Math.PI / 8 + p * Math.PI / 4) * fallbackR;
                    if (p === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            }

            if (active || next) {
                ctx.strokeStyle = active ? '#fff7ed' : color;
                ctx.globalAlpha *= active ? 0.95 : 0.72;
                ctx.lineWidth = active ? 2.1 : 1.25;
                ctx.beginPath();
                ctx.arc(x, y, slotSize * (active ? 0.64 : 0.57), angle - 0.9, angle + 0.9);
                ctx.stroke();
            }
            if (disabled) {
                ctx.strokeStyle = '#94a3b8';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(x - slotSize * 0.30, y + slotSize * 0.30);
                ctx.lineTo(x + slotSize * 0.30, y - slotSize * 0.30);
                ctx.stroke();
            }
            ctx.restore();
        }

        if ((this._ouroborosOrbitDisruptTimer || 0) > 0) {
            const alpha = Math.min(0.65, (this._ouroborosOrbitDisruptTimer || 0) / 30);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 2;
            if (!low) {
                ctx.shadowColor = '#facc15';
                ctx.shadowBlur = _sb(14);
            }
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(0, 0, orbitR + thickness * 0.35, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }

    // @perf-impact: Rune reward fallback draws only strokes, flat fills, and optional tiny text; no particles, gradients, shadowBlur, or blend modes.
    _drawRuneRewardFallback(ctx, w, h) {
        const affixes = this.affixes || [];
        const isRuneBearer = affixes.includes('runeBearer');
        const isAdaptiveRune = affixes.includes('adaptiveRune');
        if (!isRuneBearer && !isAdaptiveRune) return;

        const elementColors = {
            pyro: '#fb923c',
            cryo: '#67e8f9',
            lightning: '#c084fc',
            bounce: '#fde047',
            pierce: '#e5e7eb',
            scatter: '#f9a8d4',
            laser: '#22d3ee',
            venom: '#86efac',
            overcharge: '#f97316',
            echo: '#a78bfa',
        };
        const element = isAdaptiveRune ? this._getAdaptiveRuneDropElement?.() : null;
        const baseColor = isAdaptiveRune ? (elementColors[element] || '#a78bfa') : '#c084fc';
        const minSide = Math.max(1, Math.min(w, h));
        const pulse = (this._runeBearerRollTimer || this._adaptiveRuneShiftTimer || 0) > 0 ? 1 : 0.72;
        const pad = Math.max(4, minSide * 0.070);
        const left = -w / 2 + pad;
        const right = w / 2 - pad;
        const top = -h / 2 + pad;
        const bottom = h / 2 - pad;
        const setDash = (dash) => {
            if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash);
        };

        ctx.save();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.58 + pulse * 0.22;
        ctx.strokeStyle = _hexToRgba(baseColor, 0.88);
        ctx.fillStyle = _hexToRgba(baseColor, 0.70);
        ctx.lineWidth = Math.max(1.5, minSide * 0.028);
        setDash(isAdaptiveRune ? [] : [Math.max(4, minSide * 0.07), Math.max(3, minSide * 0.05)]);
        ctx.beginPath();
        ctx.roundRect(left, top, right - left, bottom - top, Math.max(4, minSide * 0.09));
        ctx.stroke();
        setDash([]);

        const gemY = top + Math.max(6, minSide * 0.13);
        const gemR = Math.max(4, minSide * 0.075);
        ctx.beginPath();
        ctx.moveTo(0, gemY - gemR);
        ctx.lineTo(gemR * 0.75, gemY);
        ctx.lineTo(0, gemY + gemR);
        ctx.lineTo(-gemR * 0.75, gemY);
        ctx.closePath();
        ctx.fill();

        if (isRuneBearer && this._runeBearerTempAffix) {
            const dotR = Math.max(2.5, minSide * 0.042);
            for (const [x, y] of [[left, top], [right, top], [left, bottom], [right, bottom]]) {
                ctx.beginPath();
                ctx.arc(x, y, dotR, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        if (isAdaptiveRune) {
            const code = element ? element.slice(0, 2).toUpperCase() : '??';
            ctx.font = `bold ${Math.max(9, Math.min(13, minSide * 0.16))}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = _hexToRgba(baseColor, 0.92);
            ctx.fillText(code, 0, bottom - Math.max(8, minSide * 0.13));
        }
        ctx.restore();
    }

    // [HUD-fix 方案B] 血量数字 + 防御资源标记融合显示。
    // 护盾 / 活甲 / 蓄能甲的图标紧贴其剩余值，整组（图标×数值 … 血量）在敌人正上方居中。
    // 去掉了原来难看的黑色底板，改用深色描边提升对比度——既"明显"、又不挡美术、
    // 又与血量数字放在一起。本方法在身体裁剪结束后调用（不会被身体轮廓裁掉）。
    _drawDefenseHudBadges(ctx, w, h) {
        if (this.displayHp <= 0) return;

        const defenseHudDefs = [
            { id: 'shield', color: '#93c5fd' },
            { id: 'radiantAegis', color: '#f0abfc' },
            { id: 'energyArmor', color: '#fbbf24' },
            { id: 'phaseShield', color: '#a5b4fc' },
            { id: 'livingArmor', color: '#bef264' },
        ];

        // --- 1) 收集防御项（护盾 / 数值护甲）---
        const items = [];
        const affixes = this.affixes || [];
        const formatDefenseValue = (value) => {
            const n = Math.max(0, Math.ceil(value || 0));
            if (n >= 1000) return `${Number((n / 1000).toFixed(n >= 9950 ? 0 : 1))}k`;
            return String(n);
        };
        const pushDefenseItem = (id, value, colorOverride = null) => {
            const n = Math.max(0, Math.ceil(value || 0));
            if (n <= 0) return;
            const def = defenseHudDefs.find(item => item.id === id) || { id, color: '#e5e7eb' };
            items.push({ ...def, color: colorOverride || def.color, label: formatDefenseValue(n) });
        };
        const shieldLayers = Math.max(0, Math.floor(this.shieldCharges || 0));
        const shieldHudId = affixes.includes('phaseShield') ? 'phaseShield' : 'shield';
        const shieldHudColor = this.phaseShieldDisabledThisTurn ? '#facc15' : null;
        const aegisActive = (this.radiantAegis || 0) > 0 && !this.radiantAegisBroken;
        pushDefenseItem(shieldHudId, shieldLayers, shieldHudColor);
        if (aegisActive) pushDefenseItem('radiantAegis', this.radiantAegis);
        pushDefenseItem('energyArmor', this.energyArmorShield);
        if ((this.livingArmorHp || 0) > 0 && !this.livingArmorBroken) {
            pushDefenseItem('livingArmor', this.livingArmorHp);
        }

        const isBoss = this.type === 'boss';
        const defItems = items.slice(0, isBoss ? 4 : 3);
        const iconSize = isBoss ? 18 : (defItems.length >= 3 ? 14 : 16);
        const iconCountGap = 1; // 图标与其数值之间的间隙
        const unitGap = 4;      // 防御单元之间 / 防御单元与血量之间的间隙
        // [v10.2] 血量最多 1 位小数，且小数部分半透明 + 字号缩小一倍
        const rawHp = Math.max(0, Number(this.displayHp) || 0);
        const rounded1 = Math.round(rawHp * 10) / 10;
        const dispVal = rawHp > 0 && rounded1 <= 0 ? 0.1 : rounded1;
        const tenths = Math.round(dispVal * 10);
        const hpIntStr = String(Math.floor(tenths / 10));
        const hpDecStr = (tenths % 10) > 0 ? `.${tenths % 10}` : '';
        const hpStr = `${hpIntStr}${hpDecStr}`;
        const countFont = isBoss ? 'bold 12px sans-serif' : (defItems.length >= 3 ? 'bold 10px sans-serif' : 'bold 11px sans-serif');
        const hpFont = 'bold 14px sans-serif';
        const hpDecFont = 'bold 8px sans-serif';
        const midY = -h / 2 + 10;

        // @perf-impact: 常驻 HUD —— 仅 drawImage + strokeText/fillText（最多 4 图标 + 文本），
        // 无渐变、阴影模糊或混合模式；measureText 与绘制在同一 save 作用域内完成。
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';

        // --- 2) 量测每个防御单元与血量的宽度，算出整组宽度以便居中 ---
        const unitW = [];
        let unitsW = 0;
        for (const it of defItems) {
            ctx.font = countFont;
            const countW = Math.ceil(ctx.measureText(it.label).width);
            const uW = iconSize + iconCountGap + countW;
            unitW.push(uW);
            unitsW += uW + unitGap; // 每个单元后留一个间隙（与下一单元或血量分隔）
        }
        ctx.font = hpFont;
        const hpW = Math.ceil(ctx.measureText(hpStr).width);
        const clusterW = unitsW + hpW;
        let cx = -clusterW / 2;

        // --- 3) 绘制各防御单元：图标 + 数值（白字 + 深描边，无底板）---
        for (let i = 0; i < defItems.length; i++) {
            const item = defItems[i];
            const icon = _getAffixOverlayImage(_DEFENSE_HUD_ICON_SRC[item.id]);
            const iconX = cx;
            const iconY = midY - iconSize / 2;
            if (icon && icon.ready && !icon.failed && icon.img) {
                const rect = icon.sourceRect;
                if (rect) {
                    ctx.drawImage(icon.img, rect.x, rect.y, rect.w, rect.h, iconX, iconY, iconSize, iconSize);
                } else {
                    ctx.drawImage(icon.img, iconX, iconY, iconSize, iconSize);
                }
            } else {
                // 图标尚未就绪时退化为彩色圆角块，避免空缺
                ctx.fillStyle = item.color;
                ctx.beginPath();
                ctx.roundRect(iconX + 2, iconY + 2, iconSize - 4, iconSize - 4, 4);
                ctx.fill();
                ctx.strokeStyle = 'rgba(248, 250, 252, 0.76)';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
            ctx.font = countFont;
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
            ctx.fillStyle = item.color || '#f8fafc';
            const countX = iconX + iconSize + iconCountGap;
            ctx.strokeText(item.label, countX, midY + 0.5);
            ctx.fillText(item.label, countX, midY + 0.5);
            cx += unitW[i] + unitGap;
        }

        // --- 4) 绘制血量数字（白字 / 受击瞬间变红，深描边保证在液态身体上可读）---
        ctx.font = hpFont;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.fillStyle = (this.displayHp > this.hp + 1) ? '#fca5a5' : '#ffffff';
        ctx.strokeText(hpIntStr, cx, midY + 0.5);
        ctx.fillText(hpIntStr, cx, midY + 0.5);
        if (hpDecStr) {
            const intW = ctx.measureText(hpIntStr).width;
            ctx.save();
            ctx.globalAlpha *= 0.48;
            ctx.font = hpDecFont;
            ctx.lineWidth = 2;
            ctx.strokeText(hpDecStr, cx + intW, midY + 2.5);
            ctx.fillText(hpDecStr, cx + intW, midY + 2.5);
            ctx.restore();
        }

        ctx.restore();
    }

    _drawStatusBadges(ctx, w, h) {
        if (this._usesEliteGolemAffixComboSprite) return;

        const badges = [];
        const affixes = this.affixes || [];
        if (affixes.includes('runeBearer')) {
            badges.push({ text: this._runeBearerTempAffix ? `R:${this._runeBearerTempAffix.slice(0, 2)}` : '符文', color: '#c084fc' });
        }
        if (affixes.includes('adaptiveRune')) {
            const element = this._getAdaptiveRuneDropElement?.();
            const colorMap = { pyro: '#fb923c', cryo: '#67e8f9', lightning: '#c084fc', bounce: '#fde047', pierce: '#e5e7eb', scatter: '#f9a8d4', laser: '#22d3ee', venom: '#86efac', overcharge: '#f97316', echo: '#a78bfa' };
            badges.push({ text: element ? `A:${element.slice(0, 2)}` : 'A:??', color: colorMap[element] || '#a78bfa' });
        }
        if ((this.wardBarrier || 0) > 0) {
            const pct = Math.max(1, Math.round((this.wardBarrier / Math.max(1, this.wardBarrierMax || this.maxHp * 0.1)) * 100));
            badges.push({ text: `屏${pct}%`, color: '#67e8f9' });
        }
        if ((this.furnacePressure || 0) > 0) {
            const threshold = Math.max(1, this.furnacePressureThreshold || (CONFIG.balance.bossConfigs?.ignis?.furnacePressureThreshold || 45));
            const pct = Math.min(99, Math.ceil((this.furnacePressure / threshold) * 100));
            badges.push({ text: `压${pct}%`, color: '#fb923c' });
        }
        if (this._isTeslaBoss() && (this.teslaFieldPower || 0) > 0) {
            const maxPower = Math.max(1, this.teslaFieldPowerMax || (CONFIG.balance.bossConfigs?.tesla?.teslaFieldPowerMax || 36));
            const pct = Math.min(99, Math.ceil(((this.teslaFieldPower || 0) / maxPower) * 100));
            badges.push({ text: `电${pct}%`, color: '#c084fc' });
        } else if (this._isTeslaConductor() && (this._teslaChargedTurns || 0) > 0) {
            badges.push({ text: `导${this._teslaChargedTurns}`, color: '#c084fc' });
        }
        if (this.phaseShieldDisabledThisTurn) badges.push({ text: '相断', color: '#facc15' });
        if ((this._overloadBonusThisTurn || 0) > 0) badges.push({ text: `炉+${this._overloadBonusThisTurn}`, color: '#fb923c' });
        if (this.berserked || (this.affixes || []).includes('berserk')) badges.push({ text: '狂', color: '#f87171' });
        if (this._isDevourerBoss?.() && (this.devourerFeedStacks || 0) > 0) {
            badges.push({ text: `噬${this.devourerFeedStacks || 0}`, color: '#fca5a5' });
        }
        if (this._isChimeraBoss?.()) {
            const heat = Math.max(0, Math.floor(this.chimeraHeatStacks || 0));
            const frost = Math.max(0, Math.floor(this.chimeraFrostStacks || 0));
            const radiant = Math.max(0, Math.floor(this.chimeraRadiantConversions || 0));
            if (heat > 0) badges.push({ text: `热核${heat}`, color: '#fdba74' });
            if (frost > 0) badges.push({ text: `寒核${frost}`, color: '#67e8f9' });
            if (radiant > 0) badges.push({ text: `流彩${radiant}`, color: '#f0abfc' });
        }
        if ((this.frostSeamTurns || 0) > 0) {
            const reduction = Math.round(Math.max(0, this._glaciesFrostSeamReduction || 0) * 100);
            badges.push({ text: reduction > 0 ? `霜缝${this.frostSeamTurns}-${reduction}%` : `霜缝${this.frostSeamTurns}`, color: '#a5f3fc' });
        }
        if (this._isViridisBoss?.() && (this.viridisSporeBloom || 0) > 0) {
            badges.push({ text: `孢${Math.ceil(this.viridisSporeBloom || 0)}`, color: '#bef264' });
        } else if ((this._viridisSporeCorrodedTurns || 0) > 0) {
            badges.push({ text: `腐${this._viridisSporeCorrodedTurns}`, color: '#86efac' });
        }
        if (this._isOuroborosBoss?.()) {
            const slot = this._getOuroborosCurrentAttachment?.();
            if (slot) badges.push({ text: `附${slot.icon || ((this.rotationIndex || 0) + 1)}`, color: slot.color || '#a78bfa' });
            if ((this.ouroborosOrbitDisruptions || 0) > 0) badges.push({ text: `断${this.ouroborosOrbitDisruptions}`, color: '#facc15' });
        }
        if (this.type === 'boss') {
            if ((this._bossVulnerabilityExposedTurns || 0) > 0) {
                badges.push({ text: `破${this._bossVulnerabilityExposedTurns}`, color: '#facc15' });
            } else if ((this._bossVulnerabilityProgress || 0) > 0) {
                const progressRatio = Math.max(
                    this._bossVulnerabilityVisualRatio || 0,
                    (this._bossVulnerabilityProgress || 0) / Math.max(1, this._bossVulnerabilityThreshold || 1)
                );
                const progressText = `隙${Math.min(99, Math.ceil(progressRatio * 100))}%`;
                badges.push({ text: progressText, color: '#fde68a' });
            }
        }
        if ((this.venomStacks || 0) > 0) badges.push({ text: `毒${this.venomStacks}`, color: '#86efac' });
        if (this.temp >= 24) badges.push({ text: '热', color: '#fdba74' });
        else if (this.temp <= -24) badges.push({ text: '冻', color: '#67e8f9' });
        if (badges.length === 0) return;

        // @perf-impact: 状态短标签最多 3 个小矩形 + fillText/敌人，无渐变、shadowBlur、混合模式或粒子。
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let x = w / 2 - 2;
        const y = -h / 2 - 12;
        badges.slice(0, 3).forEach((badge) => {
            const textW = Math.max(18, ctx.measureText(badge.text).width + 9);
            x -= textW;
            ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
            ctx.strokeStyle = badge.color;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(x, y - 7, textW - 3, 14, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = badge.color;
            ctx.fillText(badge.text, x + (textW - 3) / 2, y + 0.5);
            x -= 3;
        });
        ctx.restore();
    }

    /**
     * 绘制精英专属装饰（Layer 3.9）——晶化变异设计
     * 通过虚空晶核、晶化切面和流光金边强化精英辨识度
     * @param {CanvasRenderingContext2D} ctx - 画布上下文（已 translate 到精英中心）
     * @param {number} w - 精英宽度（已减去边距）
     * @param {number} h - 精英高度（已减去边距）
     */
    _drawEliteDecoration(ctx, w, h) {
        const t = Date.now() / 1000;
        const cfg = CONFIG.enemyRender;
        const breathePhase = (t / (cfg.breathePeriod / 1000) + this.visualSeed * 2) * Math.PI * 2;
        const breatheIntensity = Math.pow((Math.sin(breathePhase) + 1) * 0.5, cfg.breatheEasingPower);

        // --- E1: 晶化切面（不规则多边形几何切面，模拟紫水晶折射）---
        // 使用 visualSeed 预计算 3 个切面多边形，叠加半透明紫色层
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const facetAlpha = cfg.eliteCrystalFacetAlpha * (0.7 + breatheIntensity * 0.3);
        const facetColors = ['rgba(124, 58, 237, ', 'rgba(167, 139, 250, ', 'rgba(196, 132, 252, '];
        for (let fi = 0; fi < 3; fi++) {
            const fSeed = this.visualSeed * 7 + fi * 2.3;
            const fx1 = (Math.sin(fSeed) * 0.5) * w;
            const fy1 = (Math.cos(fSeed * 1.3) * 0.5) * h;
            const fx2 = (Math.sin(fSeed + 1.2) * 0.5) * w;
            const fy2 = (Math.cos(fSeed * 0.9 + 0.8) * 0.5) * h;
            const fx3 = (Math.sin(fSeed + 2.4) * 0.5) * w;
            const fy3 = (Math.cos(fSeed * 1.1 + 1.6) * 0.5) * h;
            ctx.beginPath();
            ctx.moveTo(fx1, fy1);
            ctx.lineTo(fx2, fy2);
            ctx.lineTo(fx3, fy3);
            ctx.closePath();
            ctx.fillStyle = `${facetColors[fi % facetColors.length]}${(facetAlpha * (0.6 + fi * 0.2)).toFixed(3)})`;
            ctx.fill();
        }
        ctx.restore();

        // --- E2: 虚空晶核（缓慢旋转的菱形晶体，代表精英能量源泉）---
        const coreR = Math.min(w, h) * cfg.eliteCoreRadiusRatio;
        const coreAngle = t * cfg.eliteCoreRotateSpeed + this.visualSeed * Math.PI;
        ctx.save();
        ctx.rotate(coreAngle);
        // 菱形晶体：4 个顶点的菱形（上下左右各一个）
        const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR);
        coreGrad.addColorStop(0, `rgba(216, 180, 254, ${0.9 * (0.6 + breatheIntensity * 0.4)})`);
        coreGrad.addColorStop(0.5, `rgba(167, 139, 250, ${0.6 * (0.5 + breatheIntensity * 0.5)})`);
        coreGrad.addColorStop(1, 'rgba(124, 58, 237, 0)');
        ctx.fillStyle = coreGrad;
        ctx.shadowColor = '#a855f7';
        ctx.shadowBlur = _sb(8 + breatheIntensity * 6);
        // 菱形路径
        ctx.beginPath();
        ctx.moveTo(0, -coreR);
        ctx.lineTo(coreR * 0.55, 0);
        ctx.lineTo(0, coreR);
        ctx.lineTo(-coreR * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        // 菱形描边（金色）
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.5 + breatheIntensity * 0.4})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();

        // --- E3: 晶核过曝叠加（lighter 模式，展现能量溢出）---
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const overglowR = coreR * 1.8;
        const overglowGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, overglowR);
        overglowGrad.addColorStop(0, `rgba(192, 132, 252, ${cfg.eliteCoreOverglowAlpha * breatheIntensity})`);
        overglowGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
        ctx.fillStyle = overglowGrad;
        ctx.beginPath();
        ctx.arc(0, 0, overglowR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // --- E4: 流光边框（根据词条数分级：金色流光 / 炫彩流光）---
        // 仅在金边（4-5 词条）或炫彩流光（6+ 词条/大BOSS）时渲染
        // @perf-impact: 每帧 1-2 次 createLinearGradient，已通过条件判断限制调用次数
        {
            const e4AffixCount = this.affixes ? this.affixes.length : 0;
            const e4IsLargeBoss = this.type === 'boss' && e4AffixCount >= 6;
            const e4IsGoldTier = (this.type === 'boss' && e4AffixCount < 6) || (this.type === 'elite' && e4AffixCount >= 4);
            const e4IsRainbow = e4IsLargeBoss || (this.type === 'elite' && e4AffixCount >= 6);
            // 仅金边或炫彩流光级才绘制流光边框
            if (e4IsGoldTier || e4IsRainbow) {
                const flowSpeed = e4IsRainbow ? cfg.eliteBorderRainbowFlowSpeed : cfg.eliteBorderFlowSpeed;
                const flowWidthRatio = e4IsRainbow ? cfg.eliteBorderRainbowFlowWidth : cfg.eliteBorderFlowWidth;
                const perimeter = 2 * (w + h);
                const flowPos = ((t * flowSpeed) % 1) * perimeter;
                const flowHalfWidth = perimeter * flowWidthRatio * 0.5;
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                const segments = [
                    { x1: -w/2, y1: -h/2, x2: w/2, y2: -h/2 },  // 上边
                    { x1: w/2,  y1: -h/2, x2: w/2, y2: h/2  },  // 右边
                    { x1: w/2,  y1: h/2,  x2: -w/2, y2: h/2 },  // 下边
                    { x1: -w/2, y1: h/2,  x2: -w/2, y2: -h/2 }  // 左边
                ];
                const segLens = [w, h, w, h];
                let cumLen = 0;
                for (let si = 0; si < 4; si++) {
                    const seg = segments[si];
                    const segLen = segLens[si];
                    const segStart = cumLen;
                    const segEnd = cumLen + segLen;
                    const lo = flowPos - flowHalfWidth;
                    const hi = flowPos + flowHalfWidth;
                    if (hi > segStart && lo < segEnd) {
                        const localLo = Math.max(lo, segStart) - segStart;
                        const localHi = Math.min(hi, segEnd) - segStart;
                        const t0 = localLo / segLen;
                        const t1 = localHi / segLen;
                        const px0 = seg.x1 + (seg.x2 - seg.x1) * t0;
                        const py0 = seg.y1 + (seg.y2 - seg.y1) * t0;
                        const px1 = seg.x1 + (seg.x2 - seg.x1) * t1;
                        const py1 = seg.y1 + (seg.y2 - seg.y1) * t1;
                        const flowGrad = ctx.createLinearGradient(px0, py0, px1, py1);
                        if (e4IsRainbow) {
                            // 炫彩流光：彩虹渐变，中心点颜色随时间循环干色相
                            const hue0 = (Date.now() / 25 + si * 90) % 360;
                            const hue1 = (hue0 + 60) % 360;
                            flowGrad.addColorStop(0, `hsla(${hue0}, 100%, 70%, 0)`);
                            flowGrad.addColorStop(0.5, `hsla(${(hue0 + hue1) / 2}, 100%, 80%, 0.9)`);
                            flowGrad.addColorStop(1, `hsla(${hue1}, 100%, 70%, 0)`);
                            ctx.shadowColor = `hsl(${hue0}, 100%, 65%)`;
                            ctx.shadowBlur = _sb(cfg.borderTierRainbowGlowBlur);
                        } else {
                            // 金色流光
                            flowGrad.addColorStop(0, 'rgba(250, 204, 21, 0)');
                            flowGrad.addColorStop(0.5, 'rgba(255, 255, 200, 0.85)');
                            flowGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
                            ctx.shadowColor = cfg.borderTierGoldGlow;
                            ctx.shadowBlur = _sb(cfg.borderTierGoldGlowBlur);
                        }
                        ctx.strokeStyle = flowGrad;
                        ctx.lineWidth = e4IsRainbow ? cfg.borderTierRainbowWidth : 1.5;
                        ctx.beginPath();
                        ctx.moveTo(px0, py0);
                        ctx.lineTo(px1, py1);
                        ctx.stroke();
                    }
                    cumLen += segLen;
                }
                ctx.restore();
            }
        }
    }

    /**
     * 绘制 Boss 专属装饰（Layer 3.8）
     * 每个 Boss 根据其 bossType 绘制独特的内部装饰
     * @param {CanvasRenderingContext2D} ctx - 画布上下文（已经 translate 到 Boss 中心）
     * @param {number} w - Boss 宽度（已减去边距）
     * @param {number} h - Boss 高度（已减去边距）
     */
    // @perf-impact: Boss base sprites draw once on low quality, and up to two cached drawImage region calls on high/medium for body/base breathing; no particles, gradients, shadowBlur, blend modes, or budget fields are added.
    _drawBossSpriteOutsideCollisionClip(ctx, w, h) {
        if (this.type !== 'boss' || !this._spriteRenderer || !this._spriteRenderer.ready) {
            return false;
        }

        ctx.save();
        ctx.globalCompositeOperation = 'source-over';

        const bossSpriteAspect = typeof this._spriteRenderer.getCurrentFrameAspect === 'function'
            ? this._spriteRenderer.getCurrentFrameAspect()
            : 1;
        const bossSpriteScale = this.bossType === 'ouroboros' ? 1.72 : this.bossType === 'devourer' ? 1.22 : this.bossType === 'mikro' ? 1.18 : 1;
        let drawn = false;
        if (bossSpriteAspect > 1.18) {
            const bossSpriteW = w * bossSpriteScale;
            const bossSpriteH = Math.min(h * bossSpriteScale, bossSpriteW / bossSpriteAspect);
            const motionCfg = CONFIG.enemyRender?.bossSpriteMotion || {};
            const quality = (typeof window !== 'undefined' && window.game && window.game.perfQualityLevel)
                ? window.game.perfQualityLevel
                : 'high';
            const canSplitSprite = motionCfg.enabled !== false
                && quality !== 'low'
                && typeof this._spriteRenderer.drawRegion === 'function';

            if (canSplitSprite) {
                const profileMap = motionCfg.profiles || {};
                const profile = {
                    ...(profileMap.default || {}),
                    ...(profileMap[this.bossType] || {})
                };
                const splitY = Math.max(0.52, Math.min(0.84, profile.splitY ?? motionCfg.splitY ?? 0.72));
                const overlap = Math.max(0, Math.min(0.045, motionCfg.overlapRatio ?? 0.018));
                const easingPower = Math.max(0.25, motionCfg.easingPower || 1.35);
                const qualityScale = quality === 'medium' ? (motionCfg.mediumScale ?? 0.78) : 1;
                const idleScale = (this.actionPhase === 'idle' && this._hitImpact <= 0.001 && this.hitTimer <= 0 && !this.isFrozen)
                    ? 1
                    : (motionCfg.nonIdleScale ?? 0.32);
                const motionScale = this.isFrozen ? 0 : qualityScale * idleScale;
                const t = Date.now() / 1000;
                const seedPhase = (this.visualSeed || 0) * Math.PI * 2;
                const sampleWave = (hz, phase = 0) => {
                    const raw = (Math.sin(t * Math.PI * 2 * hz + seedPhase + phase) + 1) * 0.5;
                    const eased = Math.pow(raw, easingPower);
                    return { unit: eased, centered: eased * 2 - 1 };
                };
                const bodyWave = sampleWave(profile.bodyHz || 0.58, profile.phase || 0);
                const baseWave = sampleWave(profile.baseHz || 0.28, profile.basePhase || 1.5);
                const bodyAmp = motionScale * (profile.bodyAmp ?? 1);
                const baseAmp = motionScale * (profile.baseAmp ?? 0.6);

                const bodyEnd = Math.min(1, splitY + overlap);
                const baseStart = Math.max(0, splitY - overlap);
                const bodyRegionH = bodyEnd;
                const baseRegionH = 1 - baseStart;
                const spriteTop = -bossSpriteH / 2;
                const spriteBottom = bossSpriteH / 2;

                const baseSx = 1 + baseWave.centered * (motionCfg.baseScaleX ?? 0.007) * baseAmp;
                const baseSy = 1 + baseWave.centered * (motionCfg.baseScaleY ?? 0.006) * baseAmp;
                const baseW = bossSpriteW * baseSx;
                const baseH = bossSpriteH * baseRegionH * baseSy;
                const baseDrop = baseWave.unit * bossSpriteH * (motionCfg.baseDropRatio ?? 0.004) * baseAmp;
                const baseY = spriteBottom - baseH + baseDrop;
                const baseDrawn = this._spriteRenderer.drawRegion(
                    ctx,
                    0, baseStart, 1, baseRegionH,
                    -baseW / 2, baseY, baseW, baseH,
                    0.94
                );

                const bodySx = 1 + bodyWave.centered * (motionCfg.bodyScaleX ?? 0.006) * bodyAmp;
                const bodySy = 1 + bodyWave.centered * (motionCfg.bodyScaleY ?? 0.022) * bodyAmp;
                const bodyW = bossSpriteW * bodySx;
                const bodyH = bossSpriteH * bodyRegionH * bodySy;
                const bodyAnchorY = spriteTop + bossSpriteH * bodyEnd;
                const bodyLift = -bodyWave.unit * bossSpriteH * (motionCfg.bodyLiftRatio ?? 0.012) * bodyAmp;
                const bodyY = bodyAnchorY - bodyH + bodyLift;
                const bodyDrawn = this._spriteRenderer.drawRegion(
                    ctx,
                    0, 0, 1, bodyRegionH,
                    -bodyW / 2, bodyY, bodyW, bodyH,
                    0.94
                );
                drawn = baseDrawn || bodyDrawn;
            }

            if (!drawn) {
                drawn = this._spriteRenderer.draw(ctx, -bossSpriteW / 2, -bossSpriteH / 2, bossSpriteW, bossSpriteH, 0.94);
            }
        } else {
            const sprSize2 = Math.min(w, h) * bossSpriteScale;
            drawn = this._spriteRenderer.draw(ctx, -sprSize2 / 2, h / 2 - sprSize2, sprSize2, sprSize2, 0.90);
        }

        ctx.restore();
        return drawn;
    }

    // @perf-impact: Existing 6+ affix Boss rainbow border moved after the body clip; draw count and gradient/shadowBlur budget are unchanged.
    _drawBossRainbowBorder(ctx, w, h) {
        if (this.type !== 'boss' || !this.affixes || this.affixes.length < 6) return false;

        const _bossE4Cfg = CONFIG.enemyRender;
        const _bossE4T = Date.now() / 1000;
        const _bossPerimeter = 2 * (w + h);
        const _bossFlowPos = ((_bossE4T * _bossE4Cfg.eliteBorderRainbowFlowSpeed) % 1) * _bossPerimeter;
        const _bossFlowHW = _bossPerimeter * _bossE4Cfg.eliteBorderRainbowFlowWidth * 0.5;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const _bossSegs = [
            { x1: -w / 2, y1: -h / 2, x2: w / 2, y2: -h / 2 },
            { x1: w / 2,  y1: -h / 2, x2: w / 2, y2: h / 2 },
            { x1: w / 2,  y1: h / 2,  x2: -w / 2, y2: h / 2 },
            { x1: -w / 2, y1: h / 2,  x2: -w / 2, y2: -h / 2 }
        ];
        const _bossSegLens = [w, h, w, h];
        let _bossCumLen = 0;
        let drawn = false;
        for (let _bsi = 0; _bsi < 4; _bsi++) {
            const _bSeg = _bossSegs[_bsi];
            const _bSegLen = _bossSegLens[_bsi];
            const _bLo = _bossFlowPos - _bossFlowHW;
            const _bHi = _bossFlowPos + _bossFlowHW;
            if (_bHi > _bossCumLen && _bLo < _bossCumLen + _bSegLen) {
                const _bLocalLo = Math.max(_bLo, _bossCumLen) - _bossCumLen;
                const _bLocalHi = Math.min(_bHi, _bossCumLen + _bSegLen) - _bossCumLen;
                const _bt0 = _bLocalLo / _bSegLen;
                const _bt1 = _bLocalHi / _bSegLen;
                const _bpx0 = _bSeg.x1 + (_bSeg.x2 - _bSeg.x1) * _bt0;
                const _bpy0 = _bSeg.y1 + (_bSeg.y2 - _bSeg.y1) * _bt0;
                const _bpx1 = _bSeg.x1 + (_bSeg.x2 - _bSeg.x1) * _bt1;
                const _bpy1 = _bSeg.y1 + (_bSeg.y2 - _bSeg.y1) * _bt1;
                const _bGrad = ctx.createLinearGradient(_bpx0, _bpy0, _bpx1, _bpy1);
                const _bHue0 = (Date.now() / 20 + _bsi * 90) % 360;
                const _bHue1 = (_bHue0 + 60) % 360;
                _bGrad.addColorStop(0, `hsla(${_bHue0}, 100%, 70%, 0)`);
                _bGrad.addColorStop(0.5, `hsla(${(_bHue0 + _bHue1) / 2}, 100%, 85%, 0.95)`);
                _bGrad.addColorStop(1, `hsla(${_bHue1}, 100%, 70%, 0)`);
                ctx.strokeStyle = _bGrad;
                ctx.lineWidth = _bossE4Cfg.borderTierRainbowWidth + 0.5;
                ctx.shadowColor = `hsl(${_bHue0}, 100%, 65%)`;
                ctx.shadowBlur = _sb(_bossE4Cfg.borderTierRainbowGlowBlur + 4);
                ctx.beginPath();
                ctx.moveTo(_bpx0, _bpy0);
                ctx.lineTo(_bpx1, _bpy1);
                ctx.stroke();
                drawn = true;
            }
            _bossCumLen += _bossSegLen;
        }
        ctx.restore();
        return drawn;
    }

    // @perf-impact: Boss 本体 Sprite 仍每个 Boss 每帧最多 1 次 drawImage；本轮只调整目标矩形与既有效果层 alpha 呼吸，不新增粒子、渐变或预算字段。
    // @section:boss_deco_phase_check - Boss 阶段检查与装饰基础参数
     _drawBossDecoration(ctx, w, h) {
        const t = Date.now() / 1000;
        const isBerserk = this.berserked || (this.hp / this.maxHp) < (CONFIG.balance.bossEnrageHpRatio ?? 0.2);
        const bossEffectBreath = 0.74 + ((Math.sin(t * 1.35 + this.visualSeed * Math.PI * 2) + 1) * 0.5) * 0.20;
        const bossEffectAlphaScale = this.bossType === 'ignis'
            ? 0.58
            : this.bossType === 'devourer'
                ? 0.50
                : 1;
        const bossEffectAlpha = (isBerserk ? 0.32 : 0.24) * bossEffectBreath * bossEffectAlphaScale;
        ctx.save();
        ctx.globalAlpha *= bossEffectAlpha;
        switch (this.bossType) {
            case 'ignis': {
                // === Ignis: 燕火之心 + 火星喷射 ===
                const heartPulse = Math.sin(t * (isBerserk ? 5 : 2.5)) * 0.25 + 0.75;
                const heartR = Math.min(w, h) * 0.145 * heartPulse;
                // 外圈火焰光晕
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const ignisGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, heartR * 2.15);
                ignisGrad.addColorStop(0, `rgba(255, 200, 50, ${0.46 * heartPulse})`);
                ignisGrad.addColorStop(0.4, `rgba(255, 100, 20, ${0.30 * heartPulse})`);
                ignisGrad.addColorStop(1, 'rgba(255, 50, 0, 0)');
                ctx.fillStyle = ignisGrad;
                ctx.beginPath();
                ctx.arc(0, 0, heartR * 2.15, 0, Math.PI * 2);
                ctx.fill();
                // 心核实体
                ctx.globalCompositeOperation = 'source-over';
                ctx.beginPath();
                ctx.arc(0, 0, heartR, 0, Math.PI * 2);
                const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, heartR);
                coreGrad.addColorStop(0, '#fffde7');
                coreGrad.addColorStop(0.4, '#ffb300');
                coreGrad.addColorStop(1, '#e65100');
                ctx.fillStyle = coreGrad;
                ctx.shadowColor = '#ff6d00';
                ctx.shadowBlur = _sb(8);
                ctx.fill();
                ctx.restore();
                // [T2] 过曝白化叠加层（模拟 CSS brightness(1.4)）
                {
                    const pulseIntensity = (Math.sin(t * (isBerserk ? 5 : 2.5)) + 1) * 0.5;
                    const berserkMult = isBerserk ? CONFIG.enemyRender.bossOverglowBerserkMult : 1.0;
                    const overglowAlpha = pulseIntensity * CONFIG.enemyRender.bossOverglowAlpha * berserkMult * 0.42;
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const overGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, heartR * 1.2);
                    overGrad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(overglowAlpha, 1)})`);
                    overGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = overGrad;
                    ctx.beginPath(); ctx.arc(0, 0, heartR * 1.2, 0, Math.PI * 2); ctx.fill();
                    // 狂暴时额外增加向外扩散的脉冲波纹
                    if (isBerserk) {
                        const ripplePhase = (t * 1.5) % 1;
                        const rippleR = heartR * (1.2 + ripplePhase * 1.5);
                        const rippleAlpha = (1 - ripplePhase) * 0.25 * CONFIG.enemyRender.bossOverglowAlpha;
                        ctx.strokeStyle = `rgba(255, 200, 100, ${rippleAlpha})`;
                        ctx.lineWidth = 2;
                        ctx.beginPath(); ctx.arc(0, 0, rippleR, 0, Math.PI * 2); ctx.stroke();
                    }
                    ctx.restore();
                }
                // 火星喷射（狂暴时加强）
                if (isBerserk) {
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    const sparkCount = 6;
                    for (let i = 0; i < sparkCount; i++) {
                        const angle = (i / sparkCount) * Math.PI * 2 + t * 3;
                        const dist = heartR * (1.5 + Math.sin(t * 4 + i) * 0.5);
                        const sx = Math.cos(angle) * dist;
                        const sy = Math.sin(angle) * dist;
                        const sr = 2 + Math.random() * 2;
                        ctx.beginPath();
                        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
                        ctx.fillStyle = `rgba(255, ${150 + Math.floor(Math.random() * 100)}, 0, 0.46)`;
                        ctx.fill();
                    }
                    ctx.restore();
                }
                break;
            }

            case 'glacies': {
                // === Glacies: 冰尖突破 + 冰雾覆盖 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                // 内部冰晶反射光
                const glaciesGrad = ctx.createRadialGradient(w * 0.1, -h * 0.1, 0, 0, 0, Math.max(w, h) * 0.6);
                glaciesGrad.addColorStop(0, `rgba(200, 240, 255, ${0.3 + Math.sin(t * 1.5) * 0.1})`);
                glaciesGrad.addColorStop(0.5, `rgba(100, 180, 255, 0.15)`);
                glaciesGrad.addColorStop(1, 'rgba(50, 100, 200, 0)');
                ctx.fillStyle = glaciesGrad;
                ctx.fillRect(-w/2, -h/2, w, h);
                // @section:boss_deco_crown_and_wings - 皇冠/翅膀/触手等 Boss 专属装饰
                // 冰尖突出效果（在形状内部画尖刺）
                ctx.strokeStyle = `rgba(180, 230, 255, ${0.6 + Math.sin(t * 2) * 0.2})`;
                ctx.lineWidth = 1.5;
                ctx.shadowColor = '#a5f3fc';
                ctx.shadowBlur = _sb(8);
                const spikePositions = [
                    { x: 0, y: -h * 0.35, angle: -Math.PI / 2, len: h * 0.25 },
                    { x: w * 0.3, y: -h * 0.2, angle: -Math.PI / 4, len: h * 0.18 },
                    { x: -w * 0.3, y: -h * 0.2, angle: -Math.PI * 3/4, len: h * 0.18 },
                ];
                spikePositions.forEach(sp => {
                    ctx.beginPath();
                    ctx.moveTo(sp.x, sp.y);
                    ctx.lineTo(sp.x + Math.cos(sp.angle) * sp.len, sp.y + Math.sin(sp.angle) * sp.len);
                    ctx.stroke();
                });
                ctx.restore();
                break;
            }

            case 'mikro': {
                // === Mikro: 孢子囊 + 六边形细胞网格 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                // 六边形细胞网格（[T2] 能量液位效果：网格线 alpha 从底部向顶部线性增强）
                const hexR2 = Math.min(w, h) * 0.18;
                const hexW2 = hexR2 * Math.sqrt(3);
                const hexH2 = hexR2 * 2;
                ctx.lineWidth = 1;
                ctx.shadowColor = '#a855f7';
                ctx.shadowBlur = _sb(5);
                for (let row = -2; row <= 2; row++) {
                    for (let col = -2; col <= 2; col++) {
                        const hx = col * hexW2 + (row % 2 === 0 ? 0 : hexW2 / 2);
                        const hy = row * hexH2 * 0.75;
                        if (Math.abs(hx) > w * 0.45 || Math.abs(hy) > h * 0.45) continue;
                        // [T2] 能量液位：从底部(hy=h/2)到顶部(hy=-h/2)线性增强
                        const liquidLevel = 1.0 - (hy + h * 0.5) / h; // 0(底部) ~ 1(顶部)
                        const hexBaseAlpha = 0.25 + liquidLevel * 0.35 + Math.sin(t * 1.2) * 0.1;
                        ctx.strokeStyle = `rgba(192, 132, 252, ${hexBaseAlpha})`;
                        ctx.beginPath();
                        for (let k = 0; k < 6; k++) {
                            const ang = Math.PI / 180 * (60 * k - 30);
                            const px2 = hx + hexR2 * Math.cos(ang);
                            const py2 = hy + hexR2 * Math.sin(ang);
                            k === 0 ? ctx.moveTo(px2, py2) : ctx.lineTo(px2, py2);
                        }
                        ctx.closePath();
                        ctx.stroke();
                    }
                }
                // 孢子囊发光点
                const sporeCount = isBerserk ? 6 : 4;
                const sporePositions = [
                    { x: -w * 0.25, y: -h * 0.15 }, { x: w * 0.2, y: h * 0.1 },
                    { x: -w * 0.05, y: h * 0.25 }, { x: w * 0.28, y: -h * 0.25 },
                    { x: w * 0.05, y: -h * 0.05 }, { x: -w * 0.3, y: h * 0.2 }
                ];
                for (let i = 0; i < sporeCount; i++) {
                    const sp = sporePositions[i];
                    const pulse = Math.sin(t * 1.5 + i * 1.2) * 0.3 + 0.7;
                    const spR = (4 + this.visualSeed * 3) * pulse;
                    const spGrad = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, spR * 2);
                    spGrad.addColorStop(0, `rgba(216, 180, 254, ${0.8 * pulse})`);
                    spGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
                    ctx.fillStyle = spGrad;
                    ctx.beginPath();
                    ctx.arc(sp.x, sp.y, spR * 2, 0, Math.PI * 2);
                    ctx.fill();
                    // [T2] 孢子过曝白色高光点（lighter 模式）
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.fillStyle = `rgba(255, 255, 255, ${pulse * CONFIG.enemyRender.bossOverglowAlpha * 0.8})`;
                    ctx.beginPath(); ctx.arc(sp.x, sp.y, spR * 0.4, 0, Math.PI * 2); ctx.fill();
                    ctx.globalCompositeOperation = 'screen';
                }
                ctx.restore();
                break;
            }

            case 'devourer': {
                // === Devourer: V型引力线 + 漩涡吸入特效 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const devourerPhase = (t * 0.8) % 1;
                // 引力线（从外圈向内圈流入）
                const cd = this.collisionData;
                const hasDevourerArcMetrics = cd && Number.isFinite(cd.radius) && Number.isFinite(cd.thickness);
                const outerR2 = hasDevourerArcMetrics ? cd.radius + cd.thickness * 0.5 : Math.min(w, h) * 0.48;
                const lineCount = 8;
                for (let i = 0; i < lineCount; i++) {
                    const angle = (i / lineCount) * Math.PI * 2 + t * 0.5;
                    const linePhase = (devourerPhase + i / lineCount) % 1;
                    const startDist = outerR2 * (0.5 + linePhase * 0.5);
                    const endDist = outerR2 * 0.1;
                    const alpha = (1 - linePhase) * 0.24;
                    const grad = ctx.createLinearGradient(
                        Math.cos(angle) * startDist, Math.sin(angle) * startDist,
                        Math.cos(angle) * endDist, Math.sin(angle) * endDist
                    );
                    grad.addColorStop(0, `rgba(88, 28, 135, 0)`);
                    grad.addColorStop(1, `rgba(139, 92, 246, ${alpha})`);
                    ctx.strokeStyle = grad;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(angle) * startDist, Math.sin(angle) * startDist);
                    ctx.lineTo(Math.cos(angle) * endDist, Math.sin(angle) * endDist);
                    ctx.stroke();
                }
                // 中心吸入点
                const devGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, outerR2 * 0.3);
                devGrad.addColorStop(0, `rgba(0, 0, 0, ${0.42 + Math.sin(t * 2) * 0.05})`);
                devGrad.addColorStop(0.5, `rgba(88, 28, 135, 0.22)`);
                devGrad.addColorStop(1, 'rgba(88, 28, 135, 0)');
                ctx.fillStyle = devGrad;
                ctx.beginPath();
                ctx.arc(0, 0, outerR2 * 0.3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                break;
            }

            case 'viridis': {
                // === Viridis: 能量藤蔓 + 生命光晕 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                // 中心生命光晕（[T2] 呼吸峰值时内圈颜色向白色过渡）
                const viridisBreath = (Math.sin(t * 2) + 1) * 0.5; // 0~1 呼吸周期
                // 内圈颜色：呼吸峰值时向白色过渡
                const viridisInnerR = Math.floor(74 + viridisBreath * (255 - 74));
                const viridisInnerG = Math.floor(222 + viridisBreath * (255 - 222));
                const viridisInnerB = Math.floor(128 + viridisBreath * (255 - 128));
                const viridisInnerAlpha = 0.4 + viridisBreath * 0.2;
                const viridisGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.min(w, h) * 0.4);
                viridisGrad.addColorStop(0, `rgba(${viridisInnerR}, ${viridisInnerG}, ${viridisInnerB}, ${viridisInnerAlpha})`);
                viridisGrad.addColorStop(0.6, `rgba(34, 197, 94, 0.2)`);
                viridisGrad.addColorStop(1, 'rgba(21, 128, 61, 0)');
                ctx.fillStyle = viridisGrad;
                ctx.beginPath();
                ctx.arc(0, 0, Math.min(w, h) * 0.4, 0, Math.PI * 2);
                ctx.fill();
                // [T2] 中心过曝叠加层
                {
                    const berserkMult = isBerserk ? CONFIG.enemyRender.bossOverglowBerserkMult : 1.0;
                    const overglowAlpha = viridisBreath * CONFIG.enemyRender.bossOverglowAlpha * berserkMult;
                    ctx.globalCompositeOperation = 'lighter';
                    const overGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.min(w, h) * 0.25);
                    overGrad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(overglowAlpha, 1)})`);
                    overGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = overGrad;
                    ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) * 0.25, 0, Math.PI * 2); ctx.fill();
                    ctx.globalCompositeOperation = 'screen';
                // @section:boss_deco_aura_rings - 光环圆环动画绘制
                }
                // 能量藤蔓
                const vineCount = isBerserk ? 5 : 3;
                ctx.strokeStyle = `rgba(74, 222, 128, ${0.6 + Math.sin(t * 1.5) * 0.2})`;
                ctx.lineWidth = 1.5;
                ctx.shadowColor = '#22c55e';
                ctx.shadowBlur = _sb(6);
                for (let i = 0; i < vineCount; i++) {
                    const vineAngle = (i / vineCount) * Math.PI * 2 + t * 0.3;
                    const vineLen = Math.min(w, h) * (0.3 + Math.sin(t * 1.2 + i) * 0.1);
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    const cp1x = Math.cos(vineAngle + 0.5) * vineLen * 0.5;
                    const cp1y = Math.sin(vineAngle + 0.5) * vineLen * 0.5;
                    const endX = Math.cos(vineAngle) * vineLen;
                    const endY = Math.sin(vineAngle) * vineLen;
                    ctx.quadraticCurveTo(cp1x, cp1y, endX, endY);
                    ctx.stroke();
                    // [T2] 狂暴时藤蔓末端增加白色发光点（lighter 模式）
                    if (isBerserk) {
                        ctx.save();
                        ctx.globalCompositeOperation = 'lighter';
                        const glowAlpha = (Math.sin(t * 2 + i) * 0.3 + 0.5) * CONFIG.enemyRender.bossOverglowAlpha;
                        ctx.fillStyle = `rgba(255, 255, 255, ${glowAlpha})`;
                        ctx.beginPath(); ctx.arc(endX, endY, 3, 0, Math.PI * 2); ctx.fill();
                        ctx.restore();
                    }
                }
                ctx.restore();
                break;
            }

            case 'tesla': {
                // === Tesla: 电弧残影 + 等离子体闪烁 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                // 闪烁电光核心
                const teslaFlash = Math.random() < 0.3 ? 1 : (Math.sin(t * 8) * 0.5 + 0.5);
                const teslaGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.min(w, h) * 0.35);
                // [T2] teslaFlash 峰值时中心颜色叠加白色高光
                const teslaCenterR = Math.floor(250 + teslaFlash * (255 - 250));
                const teslaCenterG = Math.floor(204 + teslaFlash * (255 - 204));
                const teslaCenterB = Math.floor(21 + teslaFlash * (255 - 21));
                teslaGrad.addColorStop(0, `rgba(${teslaCenterR}, ${teslaCenterG}, ${teslaCenterB}, ${0.8 * teslaFlash})`);
                teslaGrad.addColorStop(0.3, `rgba(99, 102, 241, ${0.5 * teslaFlash})`);
                teslaGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
                ctx.fillStyle = teslaGrad;
                ctx.beginPath();
                ctx.arc(0, 0, Math.min(w, h) * 0.35, 0, Math.PI * 2);
                ctx.fill();
                // [T2] 电光核心过曝叠加层
                {
                    const berserkMult = isBerserk ? CONFIG.enemyRender.bossOverglowBerserkMult : 1.0;
                    const overglowAlpha = teslaFlash * CONFIG.enemyRender.bossOverglowAlpha * berserkMult;
                    ctx.globalCompositeOperation = 'lighter';
                    const tOverGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.min(w, h) * 0.2);
                    tOverGrad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(overglowAlpha, 1)})`);
                    tOverGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = tOverGrad;
                    ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) * 0.2, 0, Math.PI * 2); ctx.fill();
                    ctx.globalCompositeOperation = 'screen';
                }
                // 电弧达到顶点（[T2] 靠近中心时颜色强制向白色过渡）
                const verts = this.collisionData && this.collisionData.vertices;
                if (verts && verts.length > 0) {
                    ctx.shadowColor = '#fbbf24';
                    ctx.shadowBlur = _sb(8);
                    verts.forEach(v => {
                        if (Math.random() < 0.4) {
                            ctx.lineWidth = 1;
                            const midX = v.x * 0.5 + (Math.random() - 0.5) * w * 0.2;
                            const midY = v.y * 0.5 + (Math.random() - 0.5) * h * 0.2;
                            // 中心段（起点到中点）：白色过渡（模拟极端能量密度）
                            const arcGrad1 = ctx.createLinearGradient(0, 0, midX, midY);
                            arcGrad1.addColorStop(0, `rgba(255, 255, 255, ${0.9 * teslaFlash})`);
                            arcGrad1.addColorStop(1, `rgba(250, 204, 21, ${0.6 * teslaFlash})`);
                            ctx.strokeStyle = arcGrad1;
                            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(midX, midY); ctx.stroke();
                            // 外段（中点到顶点）：正常黄色
                            ctx.strokeStyle = `rgba(250, 204, 21, ${0.6 * teslaFlash})`;
                            ctx.beginPath(); ctx.moveTo(midX, midY); ctx.lineTo(v.x, v.y); ctx.stroke();
                        }
                    });
                }
                ctx.restore();
                break;
            }

            case 'chimera': {
                // === Chimera: 缝合线 + 双色能量渗出 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                // 缝合线（垂直分割线）（[T2] 中间段白色高光强度随呼吸周期动态变化）
                const chimeraShift = Math.sin(t * 0.8) * 3;
                const chimeraBreath = (Math.sin(t * 2) + 1) * 0.5; // 0~1 呼吸周期
                const berserkMult2 = isBerserk ? CONFIG.enemyRender.bossOverglowBerserkMult : 1.0;
                const chimeraWhiteAlpha = (0.5 + chimeraBreath * CONFIG.enemyRender.bossOverglowAlpha * berserkMult2);
                const lineGrad = ctx.createLinearGradient(chimeraShift, -h/2, chimeraShift, h/2);
                lineGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
                lineGrad.addColorStop(0.3, `rgba(239, 68, 68, ${0.5 + Math.sin(t * 2) * 0.2})`);
                lineGrad.addColorStop(0.5, `rgba(255, 255, 255, ${Math.min(chimeraWhiteAlpha, 1)})`);
                lineGrad.addColorStop(0.7, `rgba(99, 102, 241, ${0.5 + Math.sin(t * 2) * 0.2})`);
                lineGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
                ctx.strokeStyle = lineGrad;
                ctx.lineWidth = 2;
                ctx.shadowColor = '#a855f7';
                ctx.shadowBlur = _sb(10);
                ctx.beginPath();
                ctx.moveTo(chimeraShift, -h/2);
                ctx.lineTo(chimeraShift, h/2);
                ctx.stroke();
                // 左侧机械能量（蓝色）
                const leftGrad = ctx.createRadialGradient(-w * 0.2, 0, 0, -w * 0.2, 0, w * 0.3);
                leftGrad.addColorStop(0, `rgba(59, 130, 246, ${0.3 + Math.sin(t * 1.5) * 0.1})`);
                leftGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
                ctx.fillStyle = leftGrad;
                ctx.fillRect(-w/2, -h/2, w/2, h);
                // [T2] 左侧蓝色能量核心 lighter 过曝叠加
                ctx.globalCompositeOperation = 'lighter';
                const leftOverGrad = ctx.createRadialGradient(-w * 0.2, 0, 0, -w * 0.2, 0, w * 0.2);
                leftOverGrad.addColorStop(0, `rgba(255, 255, 255, ${chimeraBreath * CONFIG.enemyRender.bossOverglowAlpha * berserkMult2 * 0.8})`);
                leftOverGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                ctx.fillStyle = leftOverGrad;
                ctx.fillRect(-w/2, -h/2, w/2, h);
                ctx.globalCompositeOperation = 'screen';
                // 右侧生物能量（红色）
                const rightGrad = ctx.createRadialGradient(w * 0.2, 0, 0, w * 0.2, 0, w * 0.3);
                rightGrad.addColorStop(0, `rgba(239, 68, 68, ${0.3 + Math.sin(t * 1.8) * 0.1})`);
                rightGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
                ctx.fillStyle = rightGrad;
                ctx.fillRect(0, -h/2, w/2, h);
                // [T2] 右侧红色能量核心 lighter 过曝叠加
                ctx.globalCompositeOperation = 'lighter';
                const rightOverGrad = ctx.createRadialGradient(w * 0.2, 0, 0, w * 0.2, 0, w * 0.2);
                rightOverGrad.addColorStop(0, `rgba(255, 255, 255, ${chimeraBreath * CONFIG.enemyRender.bossOverglowAlpha * berserkMult2 * 0.8})`);
                rightOverGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                ctx.fillStyle = rightOverGrad;
                ctx.fillRect(0, -h/2, w/2, h);
                ctx.globalCompositeOperation = 'screen';
                ctx.restore();
                break;
            }

            case 'ouroboros': {
                // === Ouroboros: 符文光环 + 六附体轮转锚点 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const cd2 = this.collisionData;
                const ouroR = cd2 ? cd2.radius : Math.min(w, h) * 0.4;
                const gapAngle = this.gapAngle || 0;
                // @section:boss_deco_rune_symbols - 符文符号与能量纹路绘制
                // 符文光环：在环形上绘制旋转符文（呼吸发光）
                const runeCount = 8;
                const runePower = CONFIG.enemyRender.ouroborosRuneBreathePower || 1.5;
                ctx.font = `bold ${Math.floor(ouroR * 0.3)}px monospace`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const runeChars = ['\u16a0', '\u16b7', '\u16c9', '\u16da', '\u16e3', '\u16f1', '\u16a2', '\u16b9'];
                for (let i = 0; i < runeCount; i++) {
                    const angle = (i / runeCount) * Math.PI * 2 + gapAngle + t * 0.5;
                    const rx = Math.cos(angle) * ouroR;
                    const ry = Math.sin(angle) * ouroR;
                    // 呼吸发光：使用 Math.pow 引入缓动指数，增强停留感
                    const runeBreath = Math.pow((Math.sin(t * 2 + i) + 1) * 0.5, runePower);
                    ctx.save();
                    ctx.translate(rx, ry);
                    ctx.rotate(angle + Math.PI / 2);
                    ctx.globalAlpha = 0.5 + runeBreath * 0.45;
                    ctx.fillStyle = 'rgba(167, 139, 250, 1)';
                    ctx.shadowColor = '#7c3aed';
                    ctx.shadowBlur = _sb(8 + runeBreath * 15);
                    ctx.fillText(runeChars[i % runeChars.length], 0, 0);
                    ctx.restore();
                }
                // 轮转锚点箭头（动态颜色：非狂暴金色 / 狂暴后红色）
                const gapMidAngle = gapAngle + Math.PI * 0.75; // 六附体当前视觉锚点
                const arrowDist = ouroR * 1.15;
                const arrowAlpha = 0.6 + Math.sin(t * 4) * 0.3;
                ctx.save();
                ctx.translate(Math.cos(gapMidAngle) * arrowDist, Math.sin(gapMidAngle) * arrowDist);
                ctx.rotate(gapMidAngle);
                if (isBerserk) {
                    // 狂暴后：红色箭头 + 更强 shadowBlur
                    ctx.fillStyle = `rgba(239, 68, 68, ${arrowAlpha})`;
                    ctx.shadowColor = '#ef4444';
                    ctx.shadowBlur = _sb(35);
                } else {
                    // 非狂暴：金色箭头（保持现有）
                    ctx.fillStyle = `rgba(250, 204, 21, ${arrowAlpha})`;
                    ctx.shadowColor = '#fbbf24';
                    ctx.shadowBlur = _sb(20);
                }
                ctx.beginPath();
                ctx.moveTo(0, -5);
                ctx.lineTo(5, 5);
                ctx.lineTo(-5, 5);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                ctx.restore();
                break;
            }

            case 'prism': {
                // === Prism Monarch: 彩虹光谱流转 ===
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                const prismColors = [
                    '#ef4444', '#f97316', '#eab308', '#22c55e',
                    '#06b6d4', '#3b82f6', '#a855f7'
                ];
                const prismAngle = t * 0.5;
                for (let i = 0; i < 7; i++) {
                    const angle = prismAngle + (i / 7) * Math.PI * 2;
                    const r2 = Math.min(w, h) * 0.35;
                    const grad = ctx.createLinearGradient(
                        Math.cos(angle) * r2, Math.sin(angle) * r2,
                        Math.cos(angle + Math.PI) * r2, Math.sin(angle + Math.PI) * r2
                    );
                    grad.addColorStop(0, `${prismColors[i]}00`);
                    grad.addColorStop(0.5, `${prismColors[i]}66`);
                    grad.addColorStop(1, `${prismColors[i]}00`);
                    ctx.fillStyle = grad;
                    ctx.fillRect(-w/2, -h/2, w, h);
                }
                ctx.restore();
                break;
            }

            default:
                break;
        }
        ctx.restore();
    }

    /**
     * 绘制 V2 基底敌人的轮廓美术。
     * 这里不依赖外部 Sprite Sheet，而是使用低成本 Canvas 几何图元表达「尺寸 × 基底 × 词条」身份，
     * 以便在最终像素资产完成前先把 gameplay-readable 的敌人样式落地。
     */
    _drawArchetypeBody(ctx, w, h) {
        const archetype = this.baseArchetype;
        if (!archetype) return;
        const perfLevel = (typeof game !== 'undefined' && game.perfQualityLevel) ? game.perfQualityLevel : 'high';
        const useRichArchetypeFx = perfLevel !== 'low';
        const t = Date.now() / 1000;
        const pulse = (Math.sin(t * 2.1 + this.visualSeed * 6.283) + 1) * 0.5;
        const minSide = Math.min(w, h);
        // @perf-impact: V2 基底轮廓使用 Canvas 几何图元；low 档禁用 screen 混合和径向渐变，仅保留纯色线面提示。
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalCompositeOperation = useRichArchetypeFx ? 'screen' : 'source-over';

        switch (archetype) {
            case 'bastion': {
                const alpha = 0.34 + pulse * 0.08;
                ctx.strokeStyle = `rgba(203, 213, 225, ${alpha})`;
                ctx.fillStyle = `rgba(71, 85, 105, ${alpha * 0.35})`;
                ctx.lineWidth = Math.max(2, minSide * 0.035);
                for (let i = 0; i < 3; i++) {
                    const x = -w * 0.32 + i * w * 0.32;
                    ctx.beginPath();
                    ctx.roundRect(x - w * 0.11, -h * 0.28, w * 0.22, h * 0.56, 5);
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.strokeStyle = `rgba(148, 163, 184, ${alpha * 1.25})`;
                ctx.beginPath();
                ctx.moveTo(-w * 0.44, 0); ctx.lineTo(w * 0.44, 0);
                ctx.moveTo(-w * 0.18, -h * 0.24); ctx.lineTo(w * 0.18, h * 0.24);
                ctx.moveTo(w * 0.18, -h * 0.24); ctx.lineTo(-w * 0.18, h * 0.24);
                ctx.stroke();
                break;
            }
            case 'maw': {
                const glow = 0.28 + pulse * 0.18;
                if (useRichArchetypeFx) {
                    const mawGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, minSide * 0.48);
                    mawGrad.addColorStop(0, `rgba(15, 23, 42, ${0.65 + pulse * 0.12})`);
                    mawGrad.addColorStop(0.55, `rgba(88, 28, 135, ${glow})`);
                    mawGrad.addColorStop(1, 'rgba(124, 58, 237, 0)');
                    ctx.fillStyle = mawGrad;
                } else {
                    ctx.fillStyle = `rgba(88, 28, 135, ${glow * 0.55})`;
                }
                ctx.beginPath(); ctx.ellipse(0, 0, w * 0.23, h * 0.36, 0, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = `rgba(216, 180, 254, ${0.55 + pulse * 0.25})`;
                ctx.lineWidth = Math.max(1.5, minSide * 0.025);
                for (let i = 0; i < 10; i++) {
                    const a = (i / 10) * Math.PI * 2 + pulse * 0.15;
                    const x1 = Math.cos(a) * w * 0.18, y1 = Math.sin(a) * h * 0.31;
                    const x2 = Math.cos(a) * w * 0.24, y2 = Math.sin(a) * h * 0.40;
                    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
                }
                ctx.strokeStyle = `rgba(167, 139, 250, ${0.42 + pulse * 0.22})`;
                ctx.beginPath(); ctx.arc(0, 0, minSide * 0.22, t % (Math.PI * 2), t % (Math.PI * 2) + Math.PI * 1.45); ctx.stroke();
                break;
            }
            case 'deflector': {
                const wardPct = Math.max(0, Math.min(1, (this.wardBarrier || 0) / Math.max(1, this.maxHp * 0.1)));
                const alpha = 0.30 + wardPct * 0.28 + pulse * 0.06;
                ctx.strokeStyle = `rgba(125, 211, 252, ${alpha})`;
                ctx.fillStyle = `rgba(14, 165, 233, ${alpha * 0.28})`;
                ctx.lineWidth = Math.max(2, minSide * 0.04);
                ctx.beginPath();
                ctx.moveTo(-w * 0.42, h * 0.18);
                ctx.lineTo(-w * 0.22, -h * 0.26);
                ctx.lineTo(w * 0.36, -h * 0.14);
                ctx.lineTo(w * 0.44, h * 0.22);
                ctx.closePath();
                ctx.fill(); ctx.stroke();
                ctx.strokeStyle = `rgba(224, 242, 254, ${alpha * 0.9})`;
                ctx.beginPath();
                ctx.moveTo(-w * 0.14, -h * 0.22); ctx.lineTo(w * 0.10, h * 0.20);
                ctx.moveTo(w * 0.12, -h * 0.18); ctx.lineTo(w * 0.32, h * 0.18);
                ctx.stroke();
                ctx.globalAlpha = 0.45 + wardPct * 0.45;
                ctx.fillStyle = '#38bdf8';
                ctx.fillRect(-w * 0.38, h * 0.32, w * 0.76 * wardPct, Math.max(2, h * 0.045));
                break;
            }
            case 'echoSpire': {
                const alpha = 0.32 + pulse * 0.18;
                ctx.strokeStyle = `rgba(240, 171, 252, ${alpha})`;
                ctx.fillStyle = `rgba(168, 85, 247, ${alpha * 0.22})`;
                ctx.lineWidth = Math.max(1.5, minSide * 0.035);
                ctx.beginPath();
                ctx.moveTo(0, -h * 0.42);
                ctx.lineTo(w * 0.30, h * 0.25);
                ctx.lineTo(0, h * 0.42);
                ctx.lineTo(-w * 0.30, h * 0.25);
                ctx.closePath();
                ctx.fill(); ctx.stroke();
                ctx.strokeStyle = `rgba(250, 232, 255, ${alpha * 0.85})`;
                for (let i = 0; i < 3; i++) {
                    const rr = minSide * (0.20 + i * 0.14 + pulse * 0.03);
                    ctx.globalAlpha = (0.55 - i * 0.13) * alpha * 2;
                    ctx.beginPath(); ctx.ellipse(0, 0, rr * 0.65, rr, 0, 0, Math.PI * 2); ctx.stroke();
                }
                break;
            }
            case 'prism': {
                const colors = ['#ef4444', '#f59e0b', '#22c55e', '#06b6d4', '#8b5cf6'];
                ctx.lineWidth = Math.max(1.5, minSide * 0.025);
                for (let i = 0; i < colors.length; i++) {
                    ctx.strokeStyle = `${colors[i]}AA`;
                    const y = -h * 0.34 + i * h * 0.17;
                    ctx.beginPath(); ctx.moveTo(-w * 0.28, y); ctx.lineTo(w * 0.28, -y * 0.45); ctx.stroke();
                }
                ctx.strokeStyle = `rgba(224, 242, 254, ${0.55 + pulse * 0.25})`;
                ctx.beginPath();
                ctx.moveTo(0, -h * 0.44); ctx.lineTo(w * 0.30, -h * 0.12); ctx.lineTo(w * 0.18, h * 0.40);
                ctx.lineTo(-w * 0.18, h * 0.40); ctx.lineTo(-w * 0.30, -h * 0.12); ctx.closePath();
                ctx.stroke();
                break;
            }
            case 'hive': {
                const alpha = 0.30 + pulse * 0.14;
                ctx.strokeStyle = `rgba(190, 242, 100, ${alpha})`;
                ctx.fillStyle = `rgba(132, 204, 22, ${alpha * 0.25})`;
                ctx.lineWidth = Math.max(1.2, minSide * 0.022);
                const cols = 2, rows = 4;
                for (let iy = 0; iy < rows; iy++) {
                    for (let ix = 0; ix < cols; ix++) {
                        const cx = (ix - 0.5) * w * 0.26 + (iy % 2 ? w * 0.07 : -w * 0.07);
                        const cy = (iy - 1.5) * h * 0.18;
                        const rr = minSide * 0.095;
                        ctx.beginPath();
                        for (let k = 0; k < 6; k++) {
                            const a = Math.PI / 6 + k * Math.PI / 3;
                            const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
                            k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
                        }
                        ctx.closePath(); ctx.fill(); ctx.stroke();
                    }
                }
                ctx.fillStyle = `rgba(217, 249, 157, ${0.42 + pulse * 0.35})`;
                ctx.beginPath(); ctx.arc(w * 0.18, h * 0.28, minSide * 0.055, 0, Math.PI * 2); ctx.fill();
                break;
            }
            case 'carrier': {
                const alpha = 0.32 + pulse * 0.14;
                const cellW = w / 3;
                const cellH = h / 2;
                const pad = Math.max(3, minSide * 0.045);
                const drawCell = (col, row, tint = 1) => {
                    const x = -w / 2 + col * cellW + pad * 0.55;
                    const y = -h / 2 + row * cellH + pad * 0.55;
                    ctx.fillStyle = `rgba(14, 165, 233, ${alpha * 0.16 * tint})`;
                    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha * tint})`;
                    ctx.lineWidth = Math.max(1.2, minSide * 0.020);
                    ctx.beginPath();
                    ctx.roundRect(x, y, cellW - pad * 1.1, cellH - pad * 1.1, 5);
                    ctx.fill();
                    ctx.stroke();
                };
                drawCell(0, 0, 0.78);
                drawCell(1, 0, 1.00);
                drawCell(2, 0, 0.78);
                drawCell(0, 1, 0.86);
                drawCell(2, 1, 0.86);

                ctx.save();
                ctx.globalCompositeOperation = 'source-over';
                ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
                ctx.fillRect(-cellW / 2 + pad, pad * 0.55, cellW - pad * 2, cellH - pad * 1.3);
                ctx.strokeStyle = `rgba(56, 189, 248, ${0.55 + pulse * 0.18})`;
                ctx.lineWidth = Math.max(1.4, minSide * 0.024);
                ctx.beginPath();
                ctx.moveTo(-cellW / 2 + pad, pad * 0.55);
                ctx.lineTo(-cellW / 2 + pad, cellH - pad);
                ctx.moveTo(cellW / 2 - pad, pad * 0.55);
                ctx.lineTo(cellW / 2 - pad, cellH - pad);
                ctx.moveTo(-cellW / 2 + pad, pad * 0.55);
                ctx.lineTo(cellW / 2 - pad, pad * 0.55);
                ctx.stroke();
                ctx.fillStyle = `rgba(103, 232, 249, ${0.42 + pulse * 0.24})`;
                ctx.beginPath();
                ctx.moveTo(0, cellH * 0.28);
                ctx.lineTo(-minSide * 0.07, cellH * 0.10);
                ctx.lineTo(minSide * 0.07, cellH * 0.10);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                break;
            }
            case 'gravityWell': {
                const alpha = 0.36 + pulse * 0.18;
                const r0 = minSide * 0.18;
                if (useRichArchetypeFx) {
                    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, minSide * 0.45);
                    g.addColorStop(0, 'rgba(2, 6, 23, 0.85)');
                    g.addColorStop(0.45, `rgba(124, 58, 237, ${alpha})`);
                    g.addColorStop(1, 'rgba(59, 7, 100, 0)');
                    ctx.fillStyle = g;
                } else {
                    ctx.fillStyle = `rgba(76, 29, 149, ${alpha * 0.55})`;
                }
                ctx.beginPath(); ctx.arc(0, 0, minSide * 0.45, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = `rgba(196, 181, 253, ${alpha})`;
                ctx.lineWidth = Math.max(1.5, minSide * 0.025);
                for (let i = 0; i < 3; i++) {
                    const a = t * 0.55 + i * Math.PI * 2 / 3;
                    ctx.beginPath();
                    ctx.ellipse(Math.cos(a) * r0 * 0.35, Math.sin(a) * r0 * 0.35, minSide * 0.34, minSide * 0.11, a, 0, Math.PI * 2);
                    ctx.stroke();
                }
                ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
                ctx.beginPath(); ctx.arc(0, 0, r0, 0, Math.PI * 2); ctx.fill();
                break;
            }
            default:
                break;
        }
        ctx.restore();
    }

    /**
     * 根据词缀组合返回对应的身份色（用于 Layer 1.6 色调叠加）
     * 使得玩家能通过颜色氛围快速识别词缀组合。
     */
    _getAffixTintColor() {
        if (!this.affixes || this.affixes.length === 0) return null;
        const sorted = [...this.affixes].sort().join('+');
        const TINTS = {
            // 单词缀
            'shield':     '#3b82f6',
            'haste':      '#eab308',
            'regen':      '#22c55e',
            'clone':      '#a855f7',
            'healer':     '#ec4899',
            'devour':     '#7c3aed',
            'jump':       '#06b6d4',
            'berserk':    '#f97316',
            'heavyArmor': '#78716c',
            'deflectionWard': '#38bdf8',
            'echoRelay': '#f0abfc',
            'prism': '#67e8f9',
            'hive': '#a3e635',
            'siege': '#facc15',
            'carrier': '#38bdf8',
            'gravityWell': '#7c3aed',
            'livingArmor': '#84cc16',
            'armorSpore': '#65a30d',
            'siegeBreaker': '#f97316',
            'deflectShell': '#06b6d4',
            'energyArmor': '#f59e0b',
            'phaseShield': '#818cf8',
            'overloadReactor': '#ea580c',
            'lowDamageImmune': '#94a3b8',
            'runeBearer': '#a855f7',
            'adaptiveRune': '#38bdf8',
            // 双词缀组合
            'haste+shield':    '#60a5fa',  // 蓝黄 → 亮蓝
            'regen+shield':    '#34d399',  // 蓝绿 → 青绿
            'clone+shield':    '#818cf8',  // 蓝紫 → 靛蓝
            'healer+shield':   '#f472b6',  // 蓝粉 → 粉紫
            'devour+shield':   '#8b5cf6',  // 蓝靛 → 紫电
            'jump+shield':     '#22d3ee',  // 蓝青 → 天蓝
            'haste+regen':     '#a3e635',  // 黄绿 → 黄绿
            'clone+haste':     '#c084fc',  // 黄紫 → 浅紫
            'haste+healer':    '#fb7185',  // 黄粉 → 橙粉
            'clone+regen':     '#4ade80',  // 绿紫 → 翠绿
            'healer+regen':    '#86efac',  // 绿粉 → 薄荷
            'jump+regen':      '#2dd4bf',  // 绿青 → 宝青
            'berserk+regen':   '#fb923c',  // 绿橙 → 暖橙
            'clone+healer':    '#e879f9',  // 粉紫 → 洋红
            'berserk+clone':   '#f43f5e',  // 紫红 → 玫红
            'berserk+devour':  '#dc2626',  // 紫橙 → 血红
            'devour+jump':     '#0891b2',  // 靛青 → 深青
            'berserk+jump':    '#ea580c',  // 青橙 → 烈橙
            'heavyArmor+shield': '#64748b',
            'heavyArmor+regen':  '#4b7a5c',
            'heavyArmor+haste':  '#a16207',
            'heavyArmor+berserk':'#b91c1c',
        };
        return TINTS[sorted] || TINTS[this.affixes[0]] || null;
    }

    _resolveMinionCollisionFrameAsset() {
        if (this.type === 'boss' || this.baseArchetype || this.collisionShape !== 'polygon') return null;
        const verts = this.collisionData && this.collisionData.vertices;
        if (!verts || verts.length < 3) return null;

        let id = null;
        if (verts.length === 3) {
            id = 'ignis';
        } else if (verts.length === 4) {
            const v0 = verts[0], v1 = verts[1];
            id = Math.abs((v0.y || 0) - (v1.y || 0)) < this.height * 0.08 ? 'tesla' : 'glacies';
        } else if (verts.length === 5) {
            const v2 = verts[2];
            id = (v2 && v2.y < -this.height * 0.08) ? 'devourer' : 'chimera';
        } else if (verts.length === 6) {
            id = 'mikro';
        } else if (verts.length === 7) {
            id = 'viridis';
        } else if (verts.length === 8) {
            id = 'ouroboros';
        }

        return id ? MINION_COLLISION_FRAME_ASSETS[id] : null;
    }

    _syncCollisionFrameImage() {
        const resolved = resolveEnemyVisualAsset({
            type: this.type,
            bossType: this.bossType,
            baseArchetype: this.baseArchetype,
            gridCols: this.gridCols || 1,
            gridRows: this.gridRows || 1,
            affixes: this.affixes || [],
            visualAssetKey: this.visualAssetKey,
            bossOwnerId: this.bossOwnerId,
            bossMinionRole: this.bossMinionRole,
            bossMechanicTags: this.bossMechanicTags,
        });
        const minionFrame = this._resolveMinionCollisionFrameAsset();
        const frameKey = minionFrame ? minionFrame.key : (resolved && resolved.frameKey);
        const framePath = minionFrame ? minionFrame.path : (resolved && resolved.framePath) || '';
        const frameShape = minionFrame ? minionFrame.shape : (resolved && resolved.frameShape);
        if (!resolved && !minionFrame) return;
        if (frameKey === this._visualFrameKey && framePath === this._visualFramePath) return;

        this._visualFrameKey = frameKey || null;
        this._visualFramePath = framePath;
        this._collisionFrameImage = framePath ? {
            key: frameKey,
            path: framePath,
            shape: frameShape,
            image: _getEnemyFrameImage(framePath),
        } : null;
    }

    _clipSpriteForHpWindows(ctx, w, h) {
        if (this.type === 'boss') return;
        const cols = this.gridCols || 1;
        const rows = this.gridRows || 1;
        const cells = cols * rows;
        const archetype = this.baseArchetype || (cols === 1 && rows === 1 ? 'residue' : '');
        const needsWindow = cells > 1 || archetype === 'residue' || this.type === 'elite';
        if (!needsWindow || w < 24 || h < 24) return;

        // @perf-impact: Sprite 镂空只增加少量 clip 路径，不新增粒子、渐变、shadowBlur 或混合模式。
        // 镂空区域让底层运行时 HP 液体透出，避免大面积主体位图遮住掉血反馈。
        ctx.beginPath();
        ctx.rect(-w / 2, -h / 2, w, h);
        const rr = Math.max(2, Math.min(7, Math.min(w, h) * 0.08));
        if (w > h * 1.45) {
            const slotH = Math.max(5, h * 0.20);
            ctx.roundRect(-w * 0.34, h * 0.12, w * 0.68, slotH, rr);
            if (w > 90) {
                ctx.roundRect(-w * 0.48, -h * 0.02, w * 0.14, slotH * 0.86, rr);
                ctx.roundRect(w * 0.34, -h * 0.02, w * 0.14, slotH * 0.86, rr);
            }
        } else if (h > w * 1.45) {
            const slotW = Math.max(7, w * 0.22);
            const slotH = Math.max(10, h * 0.22);
            ctx.roundRect(-slotW / 2, h * 0.18, slotW, slotH, rr);
            ctx.roundRect(-w * 0.30, -h * 0.04, w * 0.18, slotH * 0.86, rr);
            ctx.roundRect(w * 0.12, -h * 0.04, w * 0.18, slotH * 0.86, rr);
        } else if (archetype === 'maw') {
            const slotW = Math.max(8, w * 0.18);
            const slotH = Math.max(8, h * 0.22);
            ctx.roundRect(-w * 0.38, h * 0.14, slotW, slotH, rr);
            ctx.roundRect(w * 0.20, h * 0.14, slotW, slotH, rr);
        } else {
            const slotW = Math.max(8, w * 0.24);
            const slotH = Math.max(7, h * 0.18);
            ctx.roundRect(-w * 0.36, h * 0.16, slotW, slotH, rr);
            ctx.roundRect(w * 0.12, h * 0.16, slotW, slotH, rr);
        }

        try {
            ctx.clip('evenodd');
        } catch (err) {
            ctx.clip();
        }
    }

    _drawHpReadabilityOverlay(ctx, w, h, hpRatio, whiteRatio, greenRatio, baseColor) {
        if (!(this.maxHp > 0) || h < 18 || w < 18) return;
        const hp = Math.max(0, Math.min(1, hpRatio));
        const delayed = Math.max(0, Math.min(1, whiteRatio));
        const healing = Math.max(0, Math.min(1, greenRatio));
        const fillHeight = h * hp;
        const fillY = h / 2 - fillHeight;
        const cols = this.gridCols || 1;
        const rows = this.gridRows || 1;
        const isLargeOrSprite = cols * rows > 1 || !!this.baseArchetype || this.type === 'elite';

        // @perf-impact: 前景 HP 视窗只使用 fillRect/strokeRect/短线，low 档完整保留语义可读性。
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';

        if (fillHeight > 0.5) {
            const bodyAlpha = hp < 0.995
                ? (isLargeOrSprite ? 0.26 : 0.20)
                : (isLargeOrSprite ? 0.13 : 0.09);
            ctx.fillStyle = _hexToRgba(baseColor, bodyAlpha);
            ctx.fillRect(-w / 2, fillY, w, fillHeight);
        }

        if (hp > 0 && hp < 0.995) {
            const y = Math.max(-h / 2 + 1, Math.min(h / 2 - 1, fillY));
            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.fillRect(-w / 2 + 2, y, w - 4, 1.5);
            ctx.fillStyle = _hexToRgba(baseColor, 0.88);
            ctx.fillRect(-w / 2 + 2, y + 2, w - 4, 1);
        }

        const gaugeW = Math.max(3, Math.min(8, Math.min(w, h) * 0.075));
        const gx = -w / 2 + Math.max(3, gaugeW * 0.65);
        const gy = -h / 2 + 4;
        const gh = Math.max(1, h - 8);
        const drawGaugeFill = (ratio, color) => {
            const clamped = Math.max(0, Math.min(1, ratio));
            if (clamped <= 0) return;
            const fh = gh * clamped;
            ctx.fillStyle = color;
            ctx.fillRect(gx, gy + gh - fh, gaugeW, fh);
        };

        ctx.fillStyle = 'rgba(2, 6, 23, 0.54)';
        ctx.fillRect(gx, gy, gaugeW, gh);
        if (delayed > hp) {
            drawGaugeFill(delayed, 'rgba(252, 165, 165, 0.72)');
        }
        if (healing > hp) {
            drawGaugeFill(healing, 'rgba(74, 222, 128, 0.72)');
        }
        drawGaugeFill(hp, _hexToRgba(baseColor, 0.92));
        const gaugeSurfaceY = gy + gh - gh * hp;
        if (hp > 0 && hp < 1) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
            ctx.fillRect(gx - 1, gaugeSurfaceY, gaugeW + 2, 1);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = 1;
        ctx.strokeRect(gx - 0.5, gy - 0.5, gaugeW + 1, gh + 1);
        ctx.restore();
    }

    _drawCollisionFrameBitmap(ctx, w, h) {
        if (this.type === 'boss') return false;

        this._syncCollisionFrameImage();
        const frame = this._collisionFrameImage;
        if (!frame || !frame.image || !frame.image.ready || frame.image.failed) return false;

        const gameRef = (typeof game !== 'undefined') ? game : null;
        const quality = gameRef?.perfQualityLevel || 'high';

        // @perf-impact: 敌人碰撞框材质边框每个非 Boss 敌人最多增加 1 次 drawImage，
        // 复用图片缓存与现有碰撞 clip，不新增粒子、shadowBlur、渐变或混合模式预算。
        // frame PNG 作为顶层中空物理边界；绘制成功后 Layer 5 矢量边框会让位。
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha *= quality === 'low' ? 0.84 : 0.96;
        const src = frame.image.sourceRect;
        if (src) {
            ctx.drawImage(
                frame.image.img,
                src.x, src.y, src.w, src.h,
                -w / 2, -h / 2, w, h
            );
        } else {
            ctx.drawImage(frame.image.img, -w / 2, -h / 2, w, h);
        }
        ctx.restore();
        return true;
    }

    _syncAffixOverlayImages() {
        const resolved = resolveEnemyVisualAsset({
            type: this.type,
            bossType: this.bossType,
            baseArchetype: this.baseArchetype,
            gridCols: this.gridCols || 1,
            gridRows: this.gridRows || 1,
            affixes: this.affixes || [],
            visualAssetKey: this.visualAssetKey,
            bossOwnerId: this.bossOwnerId,
            bossMinionRole: this.bossMinionRole,
            bossMechanicTags: this.bossMechanicTags,
        });
        const dynamicOverlayPaths = resolveDynamicEnemyOverlayPaths(this);
        const overlayKey = [
            resolved?.assetKey || '',
            ...(resolved?.overlayPaths || []).map(item => `${item.affix}:${item.path}`),
            ...dynamicOverlayPaths.map(item => `${item.affix}:${item.path}`),
        ].join('|');
        if (!resolved || overlayKey === this._visualOverlayKey) return;

        this._visualAssetKey = resolved.assetKey;
        this._visualOverlayKey = overlayKey;
        this._affixOverlayImages = [...(resolved.overlayPaths || []), ...dynamicOverlayPaths]
            .map((item) => ({
                affix: item.affix,
                path: item.path,
                image: _getAffixOverlayImage(item.path),
            }))
            .filter((item) => item.image);
    }

    // @perf-impact: 敌人针对词缀的资产前兜底层使用高对比矢量图标、厚线和块面；
    // 不新增粒子、渐变、shadowBlur 或混合模式，low 档仍完整保留语义读法。
    // @perf-impact: Enemy-targeting fallback is now border-only frame art;
    // no particles, gradients, shadowBlur, blend modes, or center-body blocking shapes.
    _drawEnemyTargetingFallback(ctx, w, h) {
        const affixes = this.affixes || [];
        const hasAffix = (id) => affixes.includes(id);
        const targetAffixes = [
            'energyArmor',
            'phaseShield',
            'overloadReactor',
            'lowDamageImmune',
            'livingArmor',
            'armorSpore',
            'siegeBreaker',
            'carrier',
            'deflectShell',
        ];
        const hasTargetingAffix = targetAffixes.some(hasAffix)
            || ((this.livingArmorHp || 0) > 0 && !this.livingArmorBroken)
            || (this._armorSporeTrailTimer || 0) > 0;
        if (!hasTargetingAffix) return;
        this._syncAffixOverlayImages();
        const hasReadyOverlay = (id) => !!(this._affixOverlayImages || [])
            .some(item => item.affix === id && item.image && item.image.ready && !item.image.failed);

        // @section:targeting_fallback_border_frame - border-only fallback art
        {
            const gameRef = (typeof game !== 'undefined') ? game : null;
            const quality = gameRef?.perfQualityLevel || 'high';
            const low = quality === 'low';
            const minSide = Math.max(1, Math.min(w, h));
            const t = low ? 0 : (Date.now() / 1000 + this.visualSeed * 6.283);
            const pulse = low ? 0 : (Math.sin(t * 2.1) + 1) * 0.5;
            const inset = Math.max(3, minSide * 0.050);
            const left = -w / 2 + inset;
            const right = w / 2 - inset;
            const top = -h / 2 + inset;
            const bottom = h / 2 - inset;
            const line = Math.max(1.6, minSide * 0.030);
            const heavyLine = Math.max(2.2, minSide * 0.044);
            const setDash = (dash) => {
                if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash);
            };
            const colorAlpha = (color, alpha) => _hexToRgba(color, alpha);
            const drawEdgeSegment = (edge, a, b, color, width = line, alpha = 0.78, dash = []) => {
                const x0 = left + (right - left) * a;
                const x1 = left + (right - left) * b;
                const y0 = top + (bottom - top) * a;
                const y1 = top + (bottom - top) * b;
                ctx.save();
                ctx.strokeStyle = colorAlpha(color, alpha);
                ctx.lineWidth = width;
                setDash(dash);
                ctx.beginPath();
                if (edge === 'top') { ctx.moveTo(x0, top); ctx.lineTo(x1, top); }
                else if (edge === 'bottom') { ctx.moveTo(x0, bottom); ctx.lineTo(x1, bottom); }
                else if (edge === 'left') { ctx.moveTo(left, y0); ctx.lineTo(left, y1); }
                else { ctx.moveTo(right, y0); ctx.lineTo(right, y1); }
                ctx.stroke();
                setDash([]);
                ctx.restore();
            };
            const drawCornerBracket = (corner, color, scale = 1, alpha = 0.80) => {
                const len = Math.max(9, minSide * 0.18) * scale;
                const x = corner.includes('r') ? right : left;
                const y = corner.includes('b') ? bottom : top;
                const sx = corner.includes('r') ? -1 : 1;
                const sy = corner.includes('b') ? -1 : 1;
                ctx.save();
                ctx.strokeStyle = colorAlpha(color, alpha);
                ctx.lineWidth = heavyLine;
                ctx.beginPath();
                ctx.moveTo(x, y + sy * len); ctx.lineTo(x, y); ctx.lineTo(x + sx * len, y);
                ctx.stroke();
                ctx.restore();
            };
            const drawArrowHead = (x, y, angle, size, color, alpha = 0.86) => {
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(angle);
                ctx.fillStyle = colorAlpha(color, alpha);
                ctx.beginPath();
                ctx.moveTo(size, 0);
                ctx.lineTo(-size * 0.55, -size * 0.42);
                ctx.lineTo(-size * 0.25, 0);
                ctx.lineTo(-size * 0.55, size * 0.42);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            };
            const drawRivet = (x, y, size, color, alpha = 0.78) => {
                ctx.save();
                ctx.fillStyle = colorAlpha(color, alpha);
                ctx.beginPath();
                ctx.arc(x, y, size, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            };
            const drawVentTicks = (edge, count, color, alpha = 0.70) => {
                ctx.save();
                ctx.strokeStyle = colorAlpha(color, alpha);
                ctx.lineWidth = Math.max(1.1, minSide * 0.018);
                for (let i = 0; i < count; i++) {
                    const p = (i + 1) / (count + 1);
                    const tick = Math.max(5, minSide * 0.070);
                    ctx.beginPath();
                    if (edge === 'bottom') {
                        const x = left + (right - left) * p;
                        ctx.moveTo(x - tick * 0.35, bottom - tick * 0.25);
                        ctx.lineTo(x + tick * 0.35, bottom - tick * 0.75);
                    } else {
                        const y = top + (bottom - top) * p;
                        ctx.moveTo(right - tick * 0.25, y - tick * 0.35);
                        ctx.lineTo(right - tick * 0.75, y + tick * 0.35);
                    }
                    ctx.stroke();
                }
                ctx.restore();
            };
            const drawArmorPlates = (edge, count, color, alpha = 0.66, stacked = false) => {
                const plateW = Math.max(8, minSide * (stacked ? 0.145 : 0.115));
                const plateH = Math.max(4, minSide * (stacked ? 0.055 : 0.042));
                ctx.save();
                ctx.fillStyle = colorAlpha(color, alpha);
                ctx.strokeStyle = colorAlpha('#ecfccb', stacked ? 0.72 : 0.46);
                ctx.lineWidth = Math.max(1, minSide * 0.014);
                for (let i = 0; i < count; i++) {
                    const p = (i + 1) / (count + 1);
                    ctx.beginPath();
                    if (edge === 'top' || edge === 'bottom') {
                        const x = left + (right - left) * p;
                        const y = edge === 'top' ? top : bottom - plateH;
                        ctx.roundRect(x - plateW / 2, y, plateW, plateH, Math.max(2, plateH * 0.45));
                    } else {
                        const x = edge === 'left' ? left : right - plateH;
                        const y = top + (bottom - top) * p;
                        ctx.roundRect(x, y - plateW / 2, plateH, plateW, Math.max(2, plateH * 0.45));
                    }
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.restore();
            };
            const edgePointToward = (sx, sy) => {
                if (Math.abs(sx) < 0.001 && Math.abs(sy) < 0.001) return { x: right, y: 0 };
                const scaleX = Math.abs(sx) > 0.001 ? (w * 0.5 - inset) / Math.abs(sx) : Infinity;
                const scaleY = Math.abs(sy) > 0.001 ? (h * 0.5 - inset) / Math.abs(sy) : Infinity;
                const scale = Math.min(scaleX, scaleY, 1);
                return {
                    x: Math.max(left, Math.min(right, sx * scale)),
                    y: Math.max(top, Math.min(bottom, sy * scale)),
                };
            };

            ctx.save();
            ctx.globalCompositeOperation = 'source-over';
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.shadowBlur = 0;

            if ((this._armorSporeTrailTimer || 0) > 0 && (this._armorSporeTrailDuration || 0) > 0) {
                const ratio = Math.max(0, Math.min(1, this._armorSporeTrailTimer / this._armorSporeTrailDuration));
                const sx = (Number.isFinite(this._armorSporeTrailFromX) ? this._armorSporeTrailFromX : this.pos.x) - this.pos.x;
                const sy = (Number.isFinite(this._armorSporeTrailFromY) ? this._armorSporeTrailFromY : this.pos.y) - (this.pos.y + this.bumpOffsetY);
                const end = edgePointToward(sx, sy);
                const cx = sx * 0.45 + end.x * 0.35;
                const cy = sy * 0.45 + end.y * 0.35 - Math.max(8, minSide * 0.10);
                ctx.globalAlpha = 0.42 + ratio * 0.18;
                ctx.strokeStyle = 'rgba(190, 242, 100, 0.72)';
                ctx.lineWidth = Math.max(1.8, minSide * 0.030);
                setDash(low ? [] : [Math.max(3, minSide * 0.060), Math.max(4, minSide * 0.070)]);
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.quadraticCurveTo(cx, cy, end.x, end.y);
                ctx.stroke();
                setDash([]);
                drawArrowHead(end.x, end.y, Math.atan2(end.y - cy, end.x - cx), Math.max(4, minSide * 0.070), '#bef264', 0.78);
                ctx.globalAlpha = 1;
            }

            if ((this.livingArmorHp || 0) > 0 && !this.livingArmorBroken && !hasReadyOverlay('livingArmor')) {
                const ratio = Math.max(0, Math.min(1, this.livingArmorHp / Math.max(1, this.livingArmorMax || this.maxHp * 0.1)));
                const color = ratio > 0.5 ? '#bef264' : ratio > 0.2 ? '#a3e635' : '#facc15';
                const stacked = !!this.livingArmorStacked;
                const width = heavyLine + (stacked ? Math.max(0.8, minSide * 0.014) : 0);
                if (ratio > 0.5) {
                    drawEdgeSegment('top', 0.08, 0.92, color, width, 0.70 + pulse * 0.10);
                    drawEdgeSegment('bottom', 0.08, 0.92, color, width, 0.64 + pulse * 0.10);
                    drawEdgeSegment('left', 0.18, 0.82, color, width, 0.58 + pulse * 0.08);
                    drawEdgeSegment('right', 0.18, 0.82, color, width, 0.58 + pulse * 0.08);
                } else if (ratio > 0.2) {
                    drawEdgeSegment('top', 0.10, 0.48, color, width, 0.72);
                    drawEdgeSegment('bottom', 0.52, 0.90, color, width, 0.68);
                    drawEdgeSegment('left', 0.22, 0.58, color, width, 0.58);
                    drawEdgeSegment('right', 0.42, 0.78, color, width, 0.58);
                } else {
                    drawCornerBracket('lt', color, 0.80, 0.82);
                    drawCornerBracket('rt', color, 0.72, 0.72);
                    drawCornerBracket('lb', color, 0.72, 0.72);
                    drawCornerBracket('rb', color, 0.80, 0.82);
                }
                drawArmorPlates('top', stacked ? 5 : 4, color, ratio > 0.2 ? 0.46 : 0.30, stacked);
                drawArmorPlates('bottom', stacked ? 5 : 4, color, ratio > 0.2 ? 0.42 : 0.28, stacked);
                if (ratio > 0.2) {
                    drawArmorPlates('left', stacked ? 3 : 2, color, 0.34, stacked);
                    drawArmorPlates('right', stacked ? 3 : 2, color, 0.34, stacked);
                }
                if (stacked) {
                    const dash = [Math.max(4, minSide * 0.08), Math.max(3, minSide * 0.05)];
                    drawEdgeSegment('top', 0.02, 0.98, '#ecfccb', line, 0.58, dash);
                    drawEdgeSegment('bottom', 0.02, 0.98, '#ecfccb', line, 0.52, dash);
                }
            }

            if (hasAffix('armorSpore') && !hasReadyOverlay('armorSpore')) {
                const podColor = '#84cc16';
                ctx.fillStyle = colorAlpha(podColor, 0.48 + pulse * 0.10);
                ctx.strokeStyle = colorAlpha('#d9f99d', 0.76);
                ctx.lineWidth = Math.max(1.1, minSide * 0.020);
                const pods = [
                    [right - minSide * 0.030, top + (bottom - top) * 0.28, minSide * 0.045],
                    [right - minSide * 0.018, top + (bottom - top) * 0.47, minSide * 0.038],
                    [right - minSide * 0.040, top + (bottom - top) * 0.64, minSide * 0.034],
                ];
                pods.forEach(([x, y, r]) => {
                    ctx.beginPath();
                    ctx.ellipse(x, y, r * 0.78, r, -0.35, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(x - r * 0.35, y);
                    ctx.lineTo(x + r * 0.35, y);
                    ctx.stroke();
                });
                drawVentTicks('right', 4, '#bef264', 0.42);
            }

            if (hasAffix('lowDamageImmune') && !hasReadyOverlay('lowDamageImmune')) {
                ['lt', 'rt', 'lb', 'rb'].forEach(corner => drawCornerBracket(corner, '#cbd5e1', 0.90, 0.74));
                drawEdgeSegment('left', 0.34, 0.66, '#94a3b8', heavyLine, 0.62);
                drawEdgeSegment('right', 0.34, 0.66, '#94a3b8', heavyLine, 0.62);
                const rivetSize = Math.max(1.8, minSide * 0.028);
                [[left, top], [right, top], [left, bottom], [right, bottom]].forEach(([x, y]) => {
                    drawRivet(x, y, rivetSize, '#e2e8f0', 0.70);
                });
                drawVentTicks('bottom', 5, '#cbd5e1', 0.50);
            }

            if (hasAffix('energyArmor') && !hasReadyOverlay('energyArmor')) {
                const charged = (this.energyArmorShield || 0) > 0;
                const alpha = charged ? 0.74 + pulse * 0.12 : 0.46;
                const capW = Math.max(4, minSide * 0.060);
                const capH = Math.max(12, h * 0.45);
                ctx.fillStyle = colorAlpha('#fbbf24', charged ? 0.22 : 0.12);
                ctx.strokeStyle = colorAlpha('#fbbf24', alpha);
                ctx.lineWidth = line;
                [-1, 1].forEach((side) => {
                    const x = side < 0 ? left : right - capW;
                    ctx.beginPath();
                    ctx.roundRect(x, -capH / 2, capW, capH, Math.max(2, capW * 0.35));
                    ctx.fill();
                    ctx.stroke();
                });
                drawEdgeSegment('top', 0.42, 0.58, '#fbbf24', heavyLine, alpha);
                drawEdgeSegment('top', 0.18, 0.30, '#fde68a', line, charged ? 0.64 : 0.34);
                drawEdgeSegment('top', 0.70, 0.82, '#fde68a', line, charged ? 0.64 : 0.34);
                drawVentTicks('bottom', 4, '#fbbf24', charged ? 0.56 : 0.30);
            }

            if (hasAffix('phaseShield') && !hasReadyOverlay('phaseShield')) {
                const disabled = !!this.phaseShieldDisabledThisTurn;
                const color = disabled ? '#facc15' : '#a5b4fc';
                ctx.strokeStyle = colorAlpha(color, disabled ? 0.82 : 0.62 + pulse * 0.10);
                ctx.lineWidth = heavyLine;
                if (disabled) setDash([Math.max(5, minSide * 0.10), Math.max(4, minSide * 0.07)]);
                ctx.beginPath();
                ctx.roundRect(left, top, right - left, bottom - top, Math.max(5, minSide * 0.12));
                ctx.stroke();
                setDash([]);
                ctx.strokeStyle = colorAlpha(color, disabled ? 0.38 : 0.42 + pulse * 0.08);
                ctx.lineWidth = line;
                ctx.beginPath();
                ctx.roundRect(left + minSide * 0.055, top - minSide * 0.035, right - left, bottom - top, Math.max(5, minSide * 0.12));
                ctx.stroke();
                if (disabled) {
                    ctx.strokeStyle = colorAlpha(color, 0.84);
                    ctx.lineWidth = Math.max(1.8, minSide * 0.030);
                    const cx = right - minSide * 0.16;
                    const cy = top + minSide * 0.16;
                    const s = Math.max(5, minSide * 0.085);
                    ctx.beginPath();
                    ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s);
                    ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s);
                    ctx.stroke();
                }
            }

            if (hasAffix('overloadReactor') && !hasReadyOverlay('overloadReactor')) {
                const level = Math.max(0, Math.min(3, Math.floor(this._overloadBonusThisTurn || 0)));
                for (let i = 0; i < 3; i++) {
                    const x = left + (right - left) * (0.40 + i * 0.10);
                    const barW = Math.max(3, minSide * 0.045);
                    const barH = Math.max(5, minSide * (0.075 + i * 0.015));
                    ctx.fillStyle = i < level ? 'rgba(253, 186, 116, 0.82)' : 'rgba(124, 45, 18, 0.32)';
                    ctx.fillRect(x - barW / 2, bottom - barH, barW, barH);
                }
                drawEdgeSegment('bottom', 0.34, 0.66, '#fb923c', line, level > 0 ? 0.74 : 0.42);
                drawEdgeSegment('bottom', 0.16, 0.28, '#fed7aa', line, level > 0 ? 0.52 : 0.28);
                drawEdgeSegment('bottom', 0.72, 0.84, '#fed7aa', line, level > 0 ? 0.52 : 0.28);
                drawVentTicks('bottom', 6, '#fb923c', level > 0 ? 0.66 : 0.36);
            }

            if (hasAffix('siegeBreaker') && !hasReadyOverlay('siegeBreaker')) {
                ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
                ctx.strokeStyle = 'rgba(251, 146, 60, 0.76)';
                ctx.lineWidth = line;
                for (let i = 0; i < 3; i++) {
                    const x = left + (right - left) * (0.33 + i * 0.17);
                    const y = bottom - minSide * 0.030;
                    const s = Math.max(5, minSide * 0.070);
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x - s, y - s * 0.85);
                    ctx.lineTo(x + s, y - s * 0.85);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                }
                drawEdgeSegment('bottom', 0.22, 0.78, '#fb923c', heavyLine, 0.56);
            }

            if (hasAffix('carrier') && !hasReadyOverlay('carrier')) {
                const bayW = w / 3;
                const bayH = h / 2;
                const bayLeft = -bayW * 0.36;
                const bayRight = bayW * 0.36;
                const bayTop = h * 0.02;
                const bayBottom = Math.min(bottom, bayTop + bayH * 0.82);
                ctx.strokeStyle = 'rgba(103, 232, 249, 0.78)';
                ctx.lineWidth = heavyLine;
                ctx.beginPath();
                ctx.moveTo(bayLeft, bayTop);
                ctx.lineTo(bayLeft, bayBottom);
                ctx.lineTo(bayRight, bayBottom);
                ctx.lineTo(bayRight, bayTop);
                ctx.stroke();
                ctx.strokeStyle = 'rgba(165, 243, 252, 0.46)';
                ctx.lineWidth = line;
                for (let i = 0; i < 3; i++) {
                    const y = bayTop + (bayBottom - bayTop) * (0.24 + i * 0.22);
                    ctx.beginPath();
                    ctx.moveTo(bayLeft - minSide * 0.060, y);
                    ctx.lineTo(bayLeft, y - minSide * 0.035);
                    ctx.moveTo(bayRight + minSide * 0.060, y);
                    ctx.lineTo(bayRight, y - minSide * 0.035);
                    ctx.stroke();
                }
                drawArrowHead(0, bayBottom - minSide * 0.060, -Math.PI / 2, Math.max(4, minSide * 0.060), '#67e8f9', 0.72);
            }

            if (hasAffix('deflectShell') && !hasReadyOverlay('deflectShell') && (this.gridCols || 1) <= 1 && (this.gridRows || 1) <= 1) {
                const r = minSide * 0.485;
                const spin = t * 1.8;
                ctx.strokeStyle = colorAlpha('#67e8f9', 0.72 + pulse * 0.10);
                ctx.lineWidth = heavyLine;
                for (let i = 0; i < 3; i++) {
                    const a0 = spin + i * Math.PI * 2 / 3;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, a0, a0 + Math.PI * 0.48);
                    ctx.stroke();
                    drawArrowHead(Math.cos(a0 + Math.PI * 0.48) * r, Math.sin(a0 + Math.PI * 0.48) * r, a0 + Math.PI * 0.48 + Math.PI / 2, Math.max(4, minSide * 0.070), '#67e8f9', 0.82);
                }
                drawEdgeSegment('top', 0.28, 0.40, '#a5f3fc', line, 0.54);
                drawEdgeSegment('bottom', 0.60, 0.72, '#a5f3fc', line, 0.54);
            }

            ctx.restore();
            return;
        }

    }

    _drawAffixBitmapOverlays(ctx, w, h) {
        if (!this.affixes || this.affixes.length === 0) return;
        this._syncAffixOverlayImages();
        if (!this._affixOverlayImages || this._affixOverlayImages.length === 0) return;

        const gameRef = (typeof game !== 'undefined') ? game : null;
        const quality = gameRef?.perfQualityLevel || 'high';
        const maxOverlays = quality === 'high' ? 2 : 1;
        const targetingOverlayAffixes = new Set([
            'shield',
            'radiantAegis',
            'energyArmor',
            'phaseShield',
            'overloadReactor',
            'lowDamageImmune',
            'livingArmor',
            'armorSpore',
            'siegeBreaker',
            'carrier',
            'deflectShell',
            'runeBearer',
            'adaptiveRune',
        ]);
        const readyOverlays = this._affixOverlayImages
            .filter((item) => item.image && item.image.ready && !item.image.failed)
            .filter((item) => this.type !== 'boss' || targetingOverlayAffixes.has(item.affix))
            .sort((a, b) => Number(targetingOverlayAffixes.has(b.affix)) - Number(targetingOverlayAffixes.has(a.affix)))
            .slice(0, maxOverlays);
        if (readyOverlays.length === 0) return;

        // @perf-impact: 词条位图覆盖层每敌最多 2 次 drawImage；medium/low 降为 1 次，
        // 不新增粒子、渐变、shadowBlur 或混合预算字段，语义仍由短标签和 Canvas 词条层兜底。
        ctx.save();
        ctx.globalCompositeOperation = quality === 'low' ? 'source-over' : 'screen';
        const baseAlpha = quality === 'low' ? 0.30 : 0.44;
        const t = Date.now() / 1000;

        readyOverlays.forEach((item, index) => {
            const pulse = quality === 'low' ? 0 : Math.sin(t * 1.4 + index * 1.7 + this.visualSeed * 3) * 0.04;
            const isTargetingOverlay = targetingOverlayAffixes.has(item.affix);
            const scale = isTargetingOverlay ? 1 : item.affix === 'shield' ? 1.10 : item.affix === 'haste' ? 1.02 : 0.94;
            const drawW = isTargetingOverlay ? w : Math.max(w, h) * (scale + pulse);
            const drawH = isTargetingOverlay ? h : drawW;
            const alpha = (isTargetingOverlay ? Math.min(0.82, baseAlpha * 1.65) : baseAlpha) * (index === 0 ? 1 : 0.72);
            const prevAlpha = ctx.globalAlpha;
            ctx.globalAlpha = prevAlpha * alpha;
            ctx.drawImage(item.image.img, -drawW / 2, -drawH / 2, drawW, drawH);
            ctx.globalAlpha = prevAlpha;
        });
        ctx.restore();
    }

    /**
     * 绘制词缀组合标识章（Layer 1.6）
     * 在敌人体内顶部偏左绘制一个小型几何印章，每种词缀都有独特图形。
     */
    _drawAffixSigil(ctx, w, h) {
        if (!this.affixes || this.affixes.length === 0) return;
        const r = Math.min(w, h) * 0.12; // 印章半径
        const spacing = r * 2.6;
        const count = Math.min(this.affixes.length, 3);
        const startX = -((count - 1) * spacing) / 2;
        const sigilY = -h / 2 + r + 4;

        const SIGIL_COLORS = {
            shield:     '#93c5fd',
            haste:      '#fde047',
            regen:      '#86efac',
            clone:      '#d8b4fe',
            healer:     '#f9a8d4',
            devour:     '#a78bfa',
            jump:       '#67e8f9',
            berserk:    '#fb923c',
            heavyArmor: '#94a3b8',
            deflectionWard: '#7dd3fc',
            echoRelay: '#f0abfc',
            prism: '#67e8f9',
            hive: '#bef264',
            siege: '#fde047',
            carrier: '#38bdf8',
            gravityWell: '#c4b5fd',
            radiantAegis: '#f0abfc',
            livingArmor: '#bef264',
            armorSpore: '#84cc16',
            siegeBreaker: '#f97316',
            deflectShell: '#67e8f9',
            energyArmor: '#fbbf24',
            phaseShield: '#a5b4fc',
            overloadReactor: '#fb923c',
            lowDamageImmune: '#cbd5e1',
            runeBearer: '#c084fc',
            adaptiveRune: '#38bdf8',
        };

        ctx.save();
        for (let i = 0; i < count; i++) {
            const affix = this.affixes[i];
            const cx = startX + i * spacing;
            const cy = sigilY;
            const color = SIGIL_COLORS[affix] || '#ffffff';
            const pulse = (Math.sin(Date.now() / 900 + i * 1.3 + this.visualSeed * 4) + 1) * 0.5;
            ctx.globalAlpha = 0.7 + pulse * 0.25;
            ctx.shadowColor = color;
            ctx.shadowBlur = _sb(4 + pulse * 4);
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();

            switch (affix) {
                case 'shield': {
                    // 六边形
                    for (let k = 0; k < 6; k++) {
                        const a = (k / 6) * Math.PI * 2 - Math.PI / 6;
                        const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a);
                        k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
                    }
                    ctx.closePath();
                    ctx.stroke();
                    break;
                }
                case 'radiantAegis': {
                    // 流彩菱环
                    ctx.moveTo(cx, cy - r);
                    ctx.lineTo(cx + r * 0.85, cy);
                    ctx.lineTo(cx, cy + r);
                    ctx.lineTo(cx - r * 0.85, cy);
                    ctx.closePath();
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
                    ctx.stroke();
                    break;
                }
                case 'haste': {
                    // 闪电折线
                    ctx.moveTo(cx - r * 0.3, cy - r);
                    ctx.lineTo(cx + r * 0.1, cy - r * 0.1);
                    ctx.lineTo(cx - r * 0.1, cy + r * 0.1);
                    ctx.lineTo(cx + r * 0.3, cy + r);
                    ctx.stroke();
                    break;
                }
                case 'regen': {
                    // 向上箭头（生长）
                    ctx.moveTo(cx, cy - r);
                    ctx.lineTo(cx + r * 0.5, cy - r * 0.2);
                    ctx.moveTo(cx, cy - r);
                    ctx.lineTo(cx - r * 0.5, cy - r * 0.2);
                    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r * 0.6);
                    ctx.stroke();
                    // 底部小圆点
                    ctx.beginPath(); ctx.arc(cx, cy + r * 0.6, r * 0.22, 0, Math.PI * 2);
                    ctx.fill();
                    break;
                }
                case 'clone': {
                    // 两个重叠小圆
                    ctx.arc(cx - r * 0.3, cy, r * 0.55, 0, Math.PI * 2);
                    ctx.moveTo(cx + r * 0.3 + r * 0.55, cy);
                    ctx.arc(cx + r * 0.3, cy, r * 0.55, 0, Math.PI * 2);
                    ctx.stroke();
                    break;
                }
                case 'healer': {
                    // 十字
                    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
                    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
                    ctx.stroke();
                    break;
                }
                case 'devour': {
                    // 螺旋（用圆弧近似）
                    ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 1.6);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(cx, cy, r * 0.35, 0, Math.PI);
                    ctx.stroke();
                    break;
                }
                case 'jump': {
                    // 向上双箭头
                    const dy = r * 0.4;
                    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.5, cy - r + dy);
                    ctx.moveTo(cx, cy - r); ctx.lineTo(cx - r * 0.5, cy - r + dy);
                    ctx.moveTo(cx, cy - r * 0.2); ctx.lineTo(cx + r * 0.5, cy - r * 0.2 + dy);
                    ctx.moveTo(cx, cy - r * 0.2); ctx.lineTo(cx - r * 0.5, cy - r * 0.2 + dy);
                    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r * 0.5);
                    ctx.stroke();
                    break;
                }
                case 'berserk': {
                    // 火焰（三角形锯齿）
                    ctx.moveTo(cx, cy - r);
                    ctx.lineTo(cx + r * 0.45, cy + r * 0.5);
                    ctx.lineTo(cx, cy + r * 0.1);
                    ctx.lineTo(cx - r * 0.45, cy + r * 0.5);
                    ctx.closePath();
                    ctx.stroke();
                    break;
                }
                case 'heavyArmor': {
                    // 装甲盾牌（宽矩形 + 底部弧）
                    ctx.rect(cx - r, cy - r * 0.7, r * 2, r * 1.1);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(cx, cy + r * 0.4, r * 0.5, 0, Math.PI);
                    ctx.stroke();
                    break;
                }
                case 'runeBearer': {
                    ctx.moveTo(cx, cy - r);
                    ctx.lineTo(cx + r * 0.75, cy);
                    ctx.lineTo(cx, cy + r);
                    ctx.lineTo(cx - r * 0.75, cy);
                    ctx.closePath();
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
                    ctx.fill();
                    break;
                }
                case 'adaptiveRune': {
                    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(cx, cy - r * 0.65);
                    ctx.lineTo(cx + r * 0.55, cy + r * 0.38);
                    ctx.lineTo(cx - r * 0.55, cy + r * 0.38);
                    ctx.closePath();
                    ctx.stroke();
                    break;
                }
                default: {
                    // 默认：小菱形
                    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.7, cy);
                    ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * 0.7, cy);
                    ctx.closePath(); ctx.stroke();
                }
            }
        }
        ctx.restore();
    }

    getProjectileContactFrame() {
        return isPixelArtMode() ? getEnemyContactFrame(this) : null;
    }

    /**
     * 获取多边形碰撞形状的绝对坐标顶点
     * 如果 collisionData.vertices 存储的是相对坐标，则加上当前位置
     */
    getAbsoluteVertices() {
        if (!this.collisionData || !this.collisionData.vertices) return [];
        // 如果顶点已经是绝对坐标（旧逻辑兼容），或者需要转换为绝对坐标
        return this.collisionData.vertices.map(v => {
            // 如果 vertices 存储的是相对于 (0,0) 的偏移量，则加上 this.pos
            // 我们约定新逻辑下 vertices 存储的是相对中心点的偏移
            return new Vec2(this.pos.x + v.x, this.pos.y + v.y);
        });
    }

    // ==================== [V2 基底专属词条] 静态辅助 ====================

    /**
     * @static
     * @method _hiveSpawnLarva
     * @description [hive] 在孵化巢下方/侧方寻找空位生成一个低血量幼体（无词条）。
     *              幼体血量为 baseHP（按巢血量近似）的 hiveSpawnHpPct 比例。
     */
    static _hiveSpawnLarva(host, game, afx) {
        if (!game || !host || !host.active) return;
        const w = game.enemyWidth, h = game.enemyHeight;
        const candidatePositions = [
            new Vec2(host.pos.x,           host.pos.y + host.height / 2 + h / 2),
            new Vec2(host.pos.x - w,       host.pos.y + host.height / 2 + h / 2),
            new Vec2(host.pos.x + w,       host.pos.y + host.height / 2 + h / 2),
            new Vec2(host.pos.x - host.width / 2 - w / 2, host.pos.y),
            new Vec2(host.pos.x + host.width / 2 + w / 2, host.pos.y),
        ];
        for (const p of candidatePositions) {
            if (p.x < w / 2 || p.x > game.width - w / 2) continue;
            if (game.calc_isAreaOccupied(p.x, p.y, w * 0.8, h * 0.8)) continue;
            const pct = (afx && afx.hiveSpawnHpPct) || 0.15;
            const larvaHp = Math.max(1, Math.floor(host.maxHp * pct));
            const larva = new Enemy(p.x, p.y, w, h, larvaHp);
            larva.affixes = [];
            larva.type = 'normal';
            larva._isHiveLarva = true;
            larva.dropTargetY = p.y;
            larva.hasActedThisTurn = true;
            if (typeof game.sys_determineEnemyReward === 'function') {
                game.sys_determineEnemyReward(larva, false);
            }
            if (typeof larva.initSprite === 'function') larva.initSprite();
            showEnemyTransfer(game, host, larva, 'hatch');
            game.enemies.push(larva);
            game.spawn_createParticle(p.x, p.y, '#a3e635', 'mist');
            game.spawn_createFloatingText(host.pos.x, host.pos.y - 50, '🥚孵化', '#a3e635');
            return;
        }
    }

    /**
     * @static
     * @method _getCarrierBayPosition
     * @description [carrier] 返回 3x2 冂形铸巢母架第 5 格（下排中格空舱）的中心点。
     */
    static _getCarrierBayPosition(host, game) {
        if (!host || !game) return null;
        const w = game.enemyWidth || (host.width / 3);
        const h = game.enemyHeight || (host.height / 2);
        const bayX = host.pos.x - host.width / 2 + w * 1.5;
        const bayY = host.pos.y - host.height / 2 + h * 1.5;
        return new Vec2(bayX, bayY);
    }

    static _getFootprintRectsForOccupancy(enemy) {
        const centerY = enemy.dropTargetY ?? enemy.pos.y;
        if (Array.isArray(enemy.footprintMask) && enemy.footprintMask.length > 0) {
            const rows = enemy.footprintMask.length;
            const cols = Math.max(1, ...enemy.footprintMask.map(row => Array.isArray(row) ? row.length : 0));
            const cellW = enemy.width / Math.max(1, cols);
            const cellH = enemy.height / Math.max(1, rows);
            const originX = enemy.pos.x - enemy.width / 2;
            const originY = centerY - enemy.height / 2;
            const rects = [];
            for (let row = 0; row < rows; row++) {
                const maskRow = enemy.footprintMask[row] || [];
                for (let col = 0; col < cols; col++) {
                    if (!maskRow[col]) continue;
                    rects.push({
                        left: originX + col * cellW,
                        right: originX + (col + 1) * cellW,
                        top: originY + row * cellH,
                        bottom: originY + (row + 1) * cellH,
                    });
                }
            }
            return rects;
        }
        return [{
            left: enemy.pos.x - enemy.width / 2,
            right: enemy.pos.x + enemy.width / 2,
            top: centerY - enemy.height / 2,
            bottom: centerY + enemy.height / 2,
        }];
    }

    static _rectsOverlap(a, b) {
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }

    static _findCarrierBayOccupant(host, game, bay) {
        if (!host || !game || !bay || !Array.isArray(game.enemies)) return null;
        const w = game.enemyWidth || (host.width / 3);
        const h = game.enemyHeight || (host.height / 2);
        const query = {
            left: bay.x - w * 0.4,
            right: bay.x + w * 0.4,
            top: bay.y - h * 0.4,
            bottom: bay.y + h * 0.4,
        };
        return game.enemies.find(enemy => {
            if (!enemy || !enemy.active || enemy === host) return false;
            return Enemy._getFootprintRectsForOccupancy(enemy).some(rect => Enemy._rectsOverlap(query, rect));
        }) || null;
    }

    static _pushCarrierBayOccupant(host, game, occupant, afx) {
        if (!host || !game || !occupant || !occupant.active) return true;
        const moveAmount = game.enemyHeight || (host.height / 2);
        const jumpRows = Math.max(1, Math.round((afx && afx.jumpRows) || CONFIG.balance.affixes.jumpRows || 2));
        const rowsToTry = [1];
        if ((occupant.affixes || []).includes('jump') && !rowsToTry.includes(jumpRows)) rowsToTry.push(jumpRows);
        for (const rows of rowsToTry) {
            const targetY = occupant.dropTargetY + moveAmount * rows;
            if (targetY + occupant.height / 2 > game.height) continue;
            if (typeof game.calc_isAreaOccupied === 'function'
                && game.calc_isAreaOccupied(occupant.pos.x, targetY, occupant.width * 0.8, occupant.height * 0.8, occupant)) {
                continue;
            }
            if (rows > 1 && typeof occupant._startJumpFx === 'function') {
                occupant._startJumpFx(rows, occupant.dropTargetY, targetY);
            }
            occupant.advance(moveAmount * rows);
            occupant.bumpOffsetY = Math.min(occupant.bumpOffsetY || 0, -14);
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(occupant.pos.x, occupant.pos.y - 32, '推出', '#38bdf8', 12);
            }
            return true;
        }
        return false;
    }

    static _carrierLaunchDroneMovement(drone, game, afx) {
        if (!drone || !game || !drone.active) return;
        const moveAmount = game.enemyHeight || drone.height;
        const doMove = () => {
            if (typeof drone._tryResolveDefenseBarrierMove === 'function'
                && drone._tryResolveDefenseBarrierMove(game, moveAmount)) {
                return true;
            }
            const targetY = drone.dropTargetY + moveAmount;
            const isBlocked = typeof game.calc_isAreaOccupied === 'function'
                && game.calc_isAreaOccupied(drone.pos.x, targetY, drone.width * 0.8, drone.height * 0.8, drone);
            if (!isBlocked) {
                drone.advance(moveAmount, game);
                return true;
            }
            if ((drone.affixes || []).includes('jump')) {
                const jumpRows = Math.max(1, Math.round((afx && afx.jumpRows) || CONFIG.balance.affixes.jumpRows || 2));
                const jumpStartY = drone.dropTargetY;
                const jumpTargetY = jumpStartY + moveAmount * jumpRows;
                const jumpBlocked = typeof game.calc_isAreaOccupied === 'function'
                    && game.calc_isAreaOccupied(drone.pos.x, jumpTargetY, drone.width * 0.8, drone.height * 0.8, drone);
                if (!jumpBlocked && jumpTargetY + drone.height / 2 <= game.height
                    && (drone.type === 'boss' || drone._findBlockingIcePillars(game, moveAmount * jumpRows).length === 0)) {
                    if (typeof drone._startJumpFx === 'function') drone._startJumpFx(jumpRows, jumpStartY, jumpTargetY);
                    drone.advance(moveAmount * jumpRows, game);
                    drone.bumpOffsetY = -30;
                    if (typeof game.spawn_createFloatingText === 'function') {
                        game.spawn_createFloatingText(drone.pos.x, drone.pos.y, '跳跃', '#38bdf8');
                    }
                    if (typeof game.spawn_createParticle === 'function') {
                        game.spawn_createParticle(drone.pos.x, drone.pos.y, '#38bdf8', 'mist');
                    }
                    audio.playEffect('split');
                    return true;
                }
            }
            drone.bumpOffsetY = -10;
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(drone.pos.x, drone.pos.y - 20, '受阻', '#ef4444');
            }
            return false;
        };

        doMove();
        if ((drone.affixes || []).includes('haste')) {
            if (typeof game.spawn_createFloatingText === 'function') {
                game.spawn_createFloatingText(drone.pos.x, drone.pos.y - 50, '突进', '#facc15', 12);
            }
            doMove();
        }
        drone.hasActedThisTurn = true;
    }

    /**
     * @static
     * @method _carrierSpawnDrone
     * @description [carrier] 在铸巢母架第 5 格空舱生成一只 1x1 小型敌人，固定 haste+jump，并继承母体一个额外词条。
     */
    static _carrierSpawnDrone(host, game, afx) {
        if (!game || !host || !host.active) return;
        const w = game.enemyWidth, h = game.enemyHeight;
        const bay = Enemy._getCarrierBayPosition(host, game);
        const candidatePositions = bay ? [bay] : [];
        for (const p of candidatePositions) {
            if (p.x < w / 2 || p.x > game.width - w / 2) continue;
            if (p.y + h / 2 > game.height) continue;
            const occupant = Enemy._findCarrierBayOccupant(host, game, p);
            if (occupant && !Enemy._pushCarrierBayOccupant(host, game, occupant, afx)) continue;
            if (game.calc_isAreaOccupied(p.x, p.y, w * 0.8, h * 0.8, host)) continue;
            const pct = (afx && afx.carrierSpawnHpPct) || 0.10;
            const droneHp = Math.max(1, Math.floor(host.maxHp * pct));
            const inheritedPool = (host.affixes || []).filter(af =>
                af !== 'carrier' && af !== 'haste' && af !== 'jump'
            );
            const inherited = inheritedPool.length > 0
                ? inheritedPool[Math.floor(Math.random() * inheritedPool.length)]
                : null;
            const affixes = ['haste', 'jump'];
            if (inherited && !affixes.includes(inherited)) affixes.push(inherited);
            const drone = new Enemy(p.x, p.y, w, h, droneHp, droneHp, 'normal', affixes);
            drone._isCarrierDrone = true;
            drone.dropTargetY = p.y;
            drone.hasActedThisTurn = false;
            drone._spawnedThisTurn = true;
            if (typeof game.sys_determineEnemyReward === 'function') {
                game.sys_determineEnemyReward(drone, false);
            }
            if (typeof drone.initSprite === 'function') drone.initSprite();
            showEnemyTransfer(game, host, drone, 'launch');
            game.enemies.push(drone);
            game.spawn_createParticle(p.x, p.y, '#38bdf8', 'spark');
            game.spawn_createFloatingText(host.pos.x, host.pos.y - 50, '投放', '#38bdf8', 12);
            Enemy._carrierLaunchDroneMovement(drone, game, afx);
            return;
        }
    }

    /**
     * @static
     * @method _echoRelayRetrigger
     * @description [echoRelay] 额外触发一次周围敌人的词条效果。
     *              "周围"按尖塔占格外缘一圈计算（用 1.5 倍尖塔宽度作为半径）。
     *              触发的词条限制为 regen / healer / clone / devour / haste（位置相关词条不重复触发）。
     *              每个被触发的目标本回合最多被 echo 一次（_echoedThisTurn 标记），避免多塔叠加失控。
     */
    static _echoRelayRetrigger(spire, game, afx) {
        if (!game || !spire || !spire.active) return;
        const range = spire.width * (afx && afx.echoRelayRange ? afx.echoRelayRange : 1.5)
            + (spire.height * 0.5);
        let triggered = 0;
        for (const other of game.enemies) {
            if (!other || !other.active || other === spire) continue;
            if (other._echoedThisTurn) continue;
            if (spire.pos.dist(other.pos) > range) continue;
            const list = other.affixes || [];
            let didEcho = false;

            // regen：再生一次
            if (list.includes('regen') && other.hp < other.maxHp) {
                const heal = Math.floor(other.maxHp * (afx.regenPercent || 0.2)) || 1;
                const hpBefore = other.hp;
                other.hp = Math.min(other.maxHp, other.hp + heal);
                recordEnemyHealing(game, other, other, hpBefore, heal, 'echoRegen');

                didEcho = true;
            }
            // healer：对邻居再治疗一次（治疗本人不结算，仅周围）
            if (list.includes('healer')) {
                const range2 = other.width * (afx.healerRange || 2);
                game.enemies.forEach(t => {
                    if (t !== other && t.active && t.hp < t.maxHp && other.pos.dist(t.pos) < range2) {
                        const healAmt = Math.ceil(t.maxHp * (afx.healerPercent || 0.12));
                        if (t.hp > t.greenHp) t.greenHp = t.hp;
                        const hpBefore = t.hp;
                        t.hp = Math.min(t.maxHp, t.hp + healAmt);
                        recordEnemyHealing(game, other, t, hpBefore, healAmt, 'echoHealer');
                        didEcho = true;
                    }
                });
            }
            // clone：额外触发一次分身（按 cloneChanceTurn 概率）
            if (list.includes('clone') && Math.random() < (afx.cloneChanceTurn || 0.5)) {
                if (typeof game.spawn_triggerCloneSpawn === 'function') {
                    game.spawn_triggerCloneSpawn(other);
                    didEcho = true;
                }
            }
            // haste：额外触发一次冲刺移动
            if (list.includes('haste')) {
                const moveAmount = game.enemyHeight;
                const targetY = other.dropTargetY + moveAmount;
                const isBlocked = game.calc_isAreaOccupied(other.pos.x, targetY, other.width * 0.8, other.height * 0.8, other);
                if (!isBlocked && other.advance(moveAmount, game)) {
                    game.spawn_createFloatingText(other.pos.x, other.pos.y - 50, '⚡回响', '#f0abfc');
                    didEcho = true;
                }
            }

            if (didEcho) {
                showEnemyTransfer(game, spire, other, 'relay');
                other._echoedThisTurn = true;
                triggered++;
            }
        }

        if (triggered > 0) {
            game.spawn_createShockwave(spire.pos.x, spire.pos.y, '#f0abfc');
            game.spawn_createFloatingText(spire.pos.x, spire.pos.y - 30, `🔮回响 ×${triggered}`, '#f0abfc');
        }
    }
}

// ==================== [Ver 13.1] 疾风网格安全聚怪工具（Grid-Safe Pull & Snap-to-Slot） ====================

function _getCombatGridMetrics(game) {
    const cols = Math.max(1, Math.floor(
        (Number.isFinite(game?.enemyCols) && game.enemyCols > 0)
            ? game.enemyCols
            : (CONFIG.gameplay.enemyCols || 6)
    ));
    const bounds = (typeof game?.sys_getCombatBounds === 'function')
        ? game.sys_getCombatBounds()
        : {
            left: Number.isFinite(game?.combatGridLeftX) ? game.combatGridLeftX : 0,
            right: Number.isFinite(game?.combatGridRightX)
                ? game.combatGridRightX
                : (Number.isFinite(game?.width) ? game.width : cols * (game?.enemyWidth || 60)),
        };
    const left = Number.isFinite(bounds.left) ? bounds.left : 0;
    const right = Number.isFinite(bounds.right) ? bounds.right : (left + cols * (game?.enemyWidth || 60));
    const spanWidth = Math.max(1, right - left);
    const w = (Number.isFinite(game?.enemyWidth) && game.enemyWidth > 0)
        ? game.enemyWidth
        : (spanWidth / cols);
    const h = (Number.isFinite(game?.enemyHeight) && game.enemyHeight > 0)
        ? game.enemyHeight
        : w;
    const topY = Number.isFinite(game?.combatGridTopY) ? game.combatGridTopY : 90;
    const defeatLineY = Number.isFinite(game?.defeatLineY) ? game.defeatLineY : (topY + h * 8);
    const maxRows = Math.max(1, Math.floor((defeatLineY - topY) / h) + 1);
    return { cols, left, right, w, h, topY, defeatLineY, maxRows };
}

function _getGridColCenterX(game, col, metrics) {
    if (typeof game?.sys_getCombatColumnCenterX === 'function') {
        return game.sys_getCombatColumnCenterX(col);
    }
    return metrics.left + col * metrics.w + metrics.w * 0.5;
}

function _getGridColFromX(game, x, metrics) {
    let bestCol = 0;
    let bestDist = Infinity;
    const targetX = Number.isFinite(x) ? x : _getGridColCenterX(game, 0, metrics);
    for (let col = 0; col < metrics.cols; col++) {
        const cx = _getGridColCenterX(game, col, metrics);
        const dist = Math.abs(cx - targetX);
        if (dist < bestDist) {
            bestDist = dist;
            bestCol = col;
        }
    }
    return bestCol;
}

function _getGridRowFromY(y, metrics) {
    const raw = Math.round(((Number.isFinite(y) ? y : metrics.topY) - metrics.topY) / metrics.h);
    return Math.max(0, raw);
}

/**
 * 判断敌军是否允许参与疾风网格安全位移：
 * 仅 1×1 存活非 Boss 非大型敌军返回 true；Boss / 多格怪 / 大型怪严格免疫位移。
 */
export function isGridPullEligibleEnemy(enemy) {
    if (!enemy || !enemy.active) return false;
    if (enemy.type === 'boss') return false;
    if (enemy.isLarge || enemy.isWideEnemy) return false;
    if ((enemy.gridCols || 1) !== 1) return false;
    if ((enemy.gridRows || 1) !== 1) return false;
    if (Number.isFinite(enemy.footprintCells) && enemy.footprintCells > 1) return false;
    if (Array.isArray(enemy.footprintMask) && enemy.footprintMask.length > 0) {
        let cells = 0;
        for (const r of enemy.footprintMask) {
            if (!Array.isArray(r)) continue;
            for (const v of r) if (v) cells++;
        }
        if (cells > 1) return false;
    }
    return true;
}

function _isSingleCellGridPullEligible(enemy, metrics) {
    if (!isGridPullEligibleEnemy(enemy)) return false;
    if (metrics && metrics.w > 0 && Number.isFinite(enemy.width) && enemy.width > metrics.w * 1.45) return false;
    if (metrics && metrics.h > 0 && Number.isFinite(enemy.height) && enemy.height > metrics.h * 1.45) return false;
    return true;
}

/**
 * 为待聚怪的 1×1 敌军分配唯一合法空网格：
 *  - 硬约束 1：所有未移动敌军（含 Boss / 多格怪）及存活冰柱占格严格锁定；
 *  - 硬约束 2：新列 col ∈ [0 .. cols-1]，绝不越界；
 *  - 硬约束 3：新行 row ∈ [0 .. originalRow]，只允许同行平移或上拉，绝不拉向防线下方；
 *  - 硬约束 4：新格严格互斥，0 叠格；若附近无更近空位则原格保底。
 * @returns {Map<Enemy, {col:number,row:number,x:number,y:number,origCol:number,origRow:number,origX:number,origY:number,moved:boolean}>}
 */
export function allocateVortexGridSlots(game, enemiesToPull, centerX, centerY) {
    const result = new Map();
    if (!game) return result;

    const m = _getCombatGridMetrics(game);
    const inputList = Array.isArray(enemiesToPull) ? enemiesToPull : [];
    const eligibleSet = new Set();
    const eligibleEntries = [];

    for (const enemy of inputList) {
        if (!enemy || eligibleSet.has(enemy)) continue;
        if (!_isSingleCellGridPullEligible(enemy, m)) continue;
        eligibleSet.add(enemy);
        const origY = Number.isFinite(enemy.dropTargetY) ? enemy.dropTargetY : (enemy.pos?.y ?? m.topY);
        const origCol = _getGridColFromX(game, enemy.pos?.x ?? m.left, m);
        const origRow = _getGridRowFromY(origY, m);
        const origX = _getGridColCenterX(game, origCol, m);
        const origCellY = m.topY + origRow * m.h;
        const cxRef = Number.isFinite(centerX) ? centerX : origX;
        const cyRef = Number.isFinite(centerY) ? centerY : origCellY;
        const distCenterSq = (origX - cxRef) * (origX - cxRef) + (origCellY - cyRef) * (origCellY - cyRef);
        eligibleEntries.push({
            enemy,
            origCol,
            origRow,
            origX,
            origCellY,
            distCenterSq,
        });
    }

    if (eligibleEntries.length === 0) return result;

    // 1. 统计搜索行上界与所有不可移动实体（未移动敌军 + Boss + 多格大怪）
    let maxRowNeeded = m.maxRows;
    for (const entry of eligibleEntries) {
        if (entry.origRow > maxRowNeeded) maxRowNeeded = entry.origRow;
    }

    const immovablePool = new Set();
    if (Array.isArray(game.enemies)) {
        for (const e of game.enemies) {
            if (e && e.active && !eligibleSet.has(e)) immovablePool.add(e);
        }
    }
    for (const e of inputList) {
        if (e && e.active && !eligibleSet.has(e)) immovablePool.add(e);
    }

    const occupied = new Set();
    for (const im of immovablePool) {
        const ex = im.pos?.x ?? m.left;
        const ey = Number.isFinite(im.dropTargetY) ? im.dropTargetY : (im.pos?.y ?? m.topY);
        const ew = Math.max(im.width || m.w, (im.gridCols || 1) * m.w);
        const eh = Math.max(im.height || m.h, (im.gridRows || 1) * m.h);
        const imBottomRow = _getGridRowFromY(ey + eh * 0.5, m);
        const scanMaxRow = Math.max(maxRowNeeded, imBottomRow + 1);
        for (let r = 0; r <= scanMaxRow; r++) {
            const cy = m.topY + r * m.h;
            if (Math.abs(cy - ey) >= (eh + m.h) * 0.5 - 2) continue;
            for (let c = 0; c < m.cols; c++) {
                const cx = _getGridColCenterX(game, c, m);
                if (Math.abs(cx - ex) < (ew + m.w) * 0.5 - 2) {
                    occupied.add(`${c},${r}`);
                }
            }
        }
    }

    // 存活冰柱格同样不可落入
    if (Array.isArray(game.icePillars)) {
        for (const p of game.icePillars) {
            if (!p || !(Number(p.turnsLeft) > 0) || p.active === false) continue;
            const pCol = Number.isFinite(p.col)
                ? Math.round(p.col)
                : (Number.isFinite(p.x) ? _getGridColFromX(game, p.x, m) : -1);
            const pRow = Number.isFinite(p.row)
                ? Math.round(p.row)
                : (Number.isFinite(p.y) ? _getGridRowFromY(p.y, m) : -1);
            if (pCol >= 0 && pCol < m.cols && pRow >= 0) {
                occupied.add(`${pCol},${pRow}`);
            }
        }
    }

    // 2. 按离法阵中心从近到远排序，贪心分配唯一合法空位
    eligibleEntries.sort((a, b) =>
        (a.distCenterSq - b.distCenterSq)
        || (a.origRow - b.origRow)
        || (a.origCol - b.origCol)
    );

    const cxTarget = Number.isFinite(centerX) ? centerX : (m.left + (m.right - m.left) * 0.5);
    const cyTarget = Number.isFinite(centerY) ? centerY : m.topY;

    for (const entry of eligibleEntries) {
        const { enemy, origCol, origRow, origX, origCellY } = entry;
        let best = null;
        for (let r = 0; r <= origRow; r++) {
            const cy = m.topY + r * m.h;
            const dyC = cy - cyTarget;
            const dyO = cy - origCellY;
            for (let c = 0; c < m.cols; c++) {
                const key = `${c},${r}`;
                if (occupied.has(key)) continue;
                const cx = _getGridColCenterX(game, c, m);
                const dxC = cx - cxTarget;
                const dxO = cx - origX;
                const distCenterSq = dxC * dxC + dyC * dyC;
                const distOrigSq = dxO * dxO + dyO * dyO;
                if (!best
                    || distCenterSq < best.distCenterSq - 1e-6
                    || (Math.abs(distCenterSq - best.distCenterSq) <= 1e-6 && distOrigSq < best.distOrigSq - 1e-6)
                    || (Math.abs(distCenterSq - best.distCenterSq) <= 1e-6 && Math.abs(distOrigSq - best.distOrigSq) <= 1e-6 && (r < best.row || (r === best.row && c < best.col)))) {
                    best = { col: c, row: r, x: cx, y: cy, distCenterSq, distOrigSq };
                }
            }
        }

        const chosen = best || {
            col: origCol,
            row: origRow,
            x: origX,
            y: origCellY,
        };
        occupied.add(`${chosen.col},${chosen.row}`);
        result.set(enemy, {
            col: chosen.col,
            row: chosen.row,
            x: chosen.x,
            y: chosen.y,
            origCol,
            origRow,
            origX,
            origY: origCellY,
            moved: chosen.col !== origCol || chosen.row !== origRow,
        });
    }

    return result;
}

/**
 * 疾风法阵持续期间的纯视觉向心拉扯（仅改 _vortexPullX/_vortexPullY，绝不越格破坏碰撞）。
 */
export function applyVortexPullVisual(enemy, cx, cy, pullRatio = 0.45) {
    if (!enemy) return false;
    if (!isGridPullEligibleEnemy(enemy)) {
        enemy._vortexPullX = 0;
        enemy._vortexPullY = 0;
        return false;
    }
    const ratio = Math.max(0, Math.min(0.85, Number(pullRatio) || 0));
    const ex = enemy.pos?.x ?? 0;
    const ey = enemy.pos?.y ?? 0;
    const maxPull = Math.max(enemy.width || 48, 48) * 1.5;
    let dx = (Number.isFinite(cx) ? (cx - ex) : 0) * ratio;
    // 视觉拉扯同样不向防线下方拉扯
    let dy = Math.min(0, (Number.isFinite(cy) ? (cy - ey) : 0) * ratio);
    const len = Math.hypot(dx, dy);
    if (len > maxPull && len > 0) {
        const s = maxPull / len;
        dx *= s;
        dy *= s;
    }
    enemy._vortexPullX = dx;
    enemy._vortexPullY = dy;
    return true;
}

/**
 * 疾风法阵结束瞬间提交安全归位：
 *  - 立刻清零 _vortexPullX/_vortexPullY；
 *  - 同步将 enemy.pos.x / enemy.pos.y / enemy.dropTargetY 精准落到合法格中心；
 *  - 设置平滑 lerp 视觉归位计时器，保证视觉连贯且下一帧逻辑 100% 稳落合法格。
 */
export function commitVortexGridSnap(enemy, slot) {
    if (!enemy) return false;
    if (!isGridPullEligibleEnemy(enemy) || !slot || !Number.isFinite(slot.x) || !Number.isFinite(slot.y)) {
        enemy._vortexPullX = 0;
        enemy._vortexPullY = 0;
        return false;
    }
    const prevVisualX = (enemy.pos?.x ?? slot.x) + (enemy._vortexPullX || 0);
    const prevVisualY = (enemy.pos?.y ?? slot.y) + (enemy._vortexPullY || 0);

    enemy._vortexPullX = 0;
    enemy._vortexPullY = 0;

    if (!enemy.pos) {
        enemy.pos = new Vec2(slot.x, slot.y);
    } else {
        enemy.pos.x = slot.x;
        enemy.pos.y = slot.y;
    }
    enemy.dropTargetY = slot.y;
    if (Number.isFinite(slot.col)) enemy._spawnColIndex = slot.col;

    enemy._snapTargetX = slot.x;
    enemy._snapTargetY = slot.y;
    enemy._snapLerpTimer = 10;
    enemy._snapVisualOffsetX = Math.max(-180, Math.min(180, prevVisualX - slot.x));
    enemy._snapVisualOffsetY = Math.max(-180, Math.min(180, prevVisualY - slot.y));
    return true;
}

// 挂载到 Enemy 静态属性，便于兼容访问
Enemy.isGridPullEligibleEnemy = isGridPullEligibleEnemy;
Enemy.allocateVortexGridSlots = allocateVortexGridSlots;
Enemy.applyVortexPullVisual = applyVortexPullVisual;
Enemy.commitVortexGridSnap = commitVortexGridSnap;

// ==================== 导出 ====================
export { Enemy };
