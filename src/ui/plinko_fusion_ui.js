/**
 * src/ui/plinko_fusion_ui.js — [Ver 13.0] 纯 2D 刚体物理 12 槽炼金倍率熔炉 + 三段式合成进化演出 + 属性精炼专精入口
 *
 * 演出流程：
 *   1) 选弹仪式（picking）：顶部【主弹炉膛(金)】⟵+【副弹炉膛(紫)】，顶栏内置「⚗️ 属性精炼」快捷视图。
 *   2) 拆解演出（dissolving, ~0.48s）：副弹飞入顶部漏斗裂变为彩色属性弹珠。
 *   3) 纯 2D 刚体物理滚落（dropping）：真实重力 + 中段限时倾台 + 66 颗圆钉弹性碰撞 + 13 道底部隔板，
 *      12 槽偶对称零中段（[2,1,1, 0,0,0,0,0,0, 1,1,2]，严禁 ×4，外翼概率刷新 ×3）。
 *   4) 三段式进化融合演出（evolving）：
 *      - 零收益零动画：总增益 <= 0 直接跳过 evolving 进入干净的熔渣结算；
 *      - 动态节奏逐颗入场 + 精准播报（<=4 颗 0.26s/颗，5..10 颗 0.15s/颗，11+ 颗 0.095s/颗），
 *        每颗从舞台边缘飞入环绕原主弹并弹出「增伤！」「火！」「冰！」「弹射！」「穿透！」等播报与递升音阶；
 *      - 齐聚环绕后蓄力停顿 0.28s → 齐齐向心撞入主弹引爆进化光爆 → 大号新形态平滑上移至顶部展示区持续呼吸发光！
 *   5) 属性对比结算（settled）：上方保留大号进化成品持续发光，下方弹出左右对照板（左原主弹 · 右承接上方新形态 + 逐项增幅）。
 */
import {
    PLINKO_FEVER_CURSOR_TICK_SEC,
    PLINKO_FEVER_IGNITION_DELAY_SEC,
    PLINKO_FEVER_SLOT_CAP,
    PLINKO_FEVER_THRESHOLD,
    PLINKO_FEVER_TOTAL_BONUS_CAP,
    PLINKO_ZERO_BUCKET_START,
    PLINKO_ZERO_BUCKET_END,
    addPlinkoPaidPreHeat,
    applyPlinkoFeverToBoard,
    buildPlinkoBoardConfig,
    commitPlinkoFusion,
    createPlinkoFeverState,
    createPlinkoPhysicsLayout,
    decayPlinkoTemporaryFever,
    dissolveDonorToMarbles,
    dissolveDonorsToMarbles,
    ensurePlinkoFeverState,
    finalizePlinkoFusion,
    finishPlinkoForgeSession,
    getDonorsNonExtractableSummary,
    getNonExtractableSpecialAttrs,
    getPlinkoFusionContext,
    getPlinkoRefineLockReason,
    getRecipeStarEfficiencies,
    readPlinkoTalents,
    recordPlinkoFeverDrop,
    spawnPlinkoPhysicsBall,
    stepPlinkoPhysicsBall,
    summarizeMarbles,
    tickPlinkoFeverCursor,
} from '../plinko_fusion.js';
import * as BulletCard from './bullet_card.js';
import {
    getAmmoAppearance,
    getExtraMulticast,
    MULTICAST_RULE_EXPLAINER,
} from '../utils/ammo_readability.js';
import { ammoSprite, getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { drawMetallicMarble, getMetallicMarbleCanvas, resolveMarbleTier } from '../render/marble_craft_renderer.js';
import { getAttributeIcon, getIcon } from '../pixel/icons.js';
import { RAMPS } from '../pixel/palette.js';
import { showToast } from '../entities.js';
import { audio } from '../audio.js';
import {
    bindRefinementWorkspaceEvents,
    ensureAmmoVault,
    renderRefinementWorkspaceHtml,
} from '../combat/ammo_vault.js';
import {
    collectRefinementTargets,
    getEligibleRefinements,
    isRefinedThisRound,
    isRefinementFeatureUnlocked,
    getRefinementCatalystOffer,
    catalyzeCondensationWithFragments,
} from '../combat/ammo_refinement.js';
import { containsTranscendent } from '../data/stage_shop_catalog.js';
import { commitFragmentSpend, getPaidPreHeatPrice, getPaidFurnaceFloorPrice, SHOP_ALLOWED_ATTR_TYPES } from '../data/run_economy_config.js';

const { getAttrMeta, buildBulletCardModel } = BulletCard;

const activeSessions = new WeakMap();

const BUCKET_THEME = {
    0: { fill: '#141c2b', border: '#475569', text: '#94a3b8', glow: 'rgba(100,116,139,0.22)' },
    1: { fill: '#063b2b', border: '#34d399', text: '#6ee7b7', glow: 'rgba(52,211,153,0.48)' },
    2: { fill: '#572d08', border: '#fbbf24', text: '#fde047', glow: 'rgba(251,191,36,0.58)' },
    3: { fill: '#43146b', border: '#e879f9', text: '#f5d0fe', glow: 'rgba(232,121,249,0.72)' },
    4: { fill: '#5a1638', border: '#fde047', text: '#fef9c3', glow: 'rgba(253,224,71,0.92)' },
};

const MARBLE_VISUAL_MAP = {
    pyro:         { ramp: 'fire',   icon: 'flame',   rim: '#fb923c', core: '#fef08a' },
    cryo:         { ramp: 'ice',    icon: 'snow',    rim: '#67e8f9', core: '#ecfeff' },
    lightning:    { ramp: 'volt',   icon: 'bolt',    rim: '#facc15', core: '#fef9c3' },
    venom:        { ramp: 'venom',  icon: 'drop',    rim: '#4ade80', core: '#dcfce7' },
    bounce:       { ramp: 'rose',   icon: 'bounce',  rim: '#f472b6', core: '#fce7f3' },
    pierce:       { ramp: 'arcane', icon: 'arrow',   rim: '#a855f7', core: '#f3e8ff' },
    scatter:      { ramp: 'brass',  icon: 'trident', rim: '#f59e0b', core: '#fef3c7' },
    laser:        { ramp: 'cyan',   icon: 'beam',    rim: '#38bdf8', core: '#e0f2fe' },
    echo:         { ramp: 'slate',  icon: 'rings',   rim: '#cbd5e1', core: '#ffffff' },
    multicast:    { ramp: 'ice',    icon: 'star',    rim: '#60a5fa', core: '#dbeafe' },
    damage:       { ramp: 'blood',  icon: 'gem',     rim: '#ef4444', core: '#fee2e2' },
    wind:         { ramp: 'cyan',   icon: 'rings',   rim: '#5eead4', core: '#ccfbf1' },
    flying_sword: { ramp: 'ice',    icon: 'arrow',   rim: '#7dd3fc', core: '#e0f2fe' },
    overcharge:   { ramp: 'volt',   icon: 'bolt',    rim: '#f0abfc', core: '#fae8ff' },
};

export const EVO_ORB_CALLOUTS = Object.freeze({
    damage: '增伤！',
    pyro: '火！',
    cryo: '冰！',
    lightning: '雷！',
    venom: '毒！',
    bounce: '弹射！',
    pierce: '穿透！',
    scatter: '散射！',
    laser: '激光！',
    echo: '回响！',
    multicast: '连射！',
    wind: '疾风！',
    flying_sword: '飞剑！',
    overcharge: '超载！',
});

const EVO_PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

/**
 * [Ver 13.0] 纯函数计算三段式合成演化演出节拍计划（供运行时动画与无头自动化测试共用）：
 *  - 若增益总和 <= 0：skipEvolution = true（零收益零动画，直接跳过 evolving 进入熔渣结算）；
 *  - 动态节拍：<=4 颗 0.26s/颗；5..10 颗 0.15s/颗；11+ 颗 0.095s/颗；
 *  - 全员齐聚环绕后蓄力停顿 0.28s → 齐齐向心撞入主弹 → 光爆蜕变 → 大号新形态平滑上移保留展示。
 */
export function computePlinkoEvolutionPlan(simulation) {
    const gains = simulation?.gains || {};
    const entries = Object.entries(gains)
        .map(([key, val]) => [key, Math.max(0, Math.floor(Number(val) || 0))])
        .filter(([, val]) => val > 0);
    const totalGain = entries.reduce((sum, [, val]) => sum + val, 0);

    if (totalGain <= 0) {
        return {
            skipEvolution: true,
            totalGain: 0,
            orbCount: 0,
            perOrbInterval: 0,
            flyInSec: 0,
            gatherEndSec: 0,
            holdPauseSec: 0,
            chargeEndSec: 0,
            implosionSec: 0,
            impactSec: 0,
            burstRevealSec: 0,
            glideUpSec: 0,
            totalDuration: 0,
            orbs: [],
            showcaseEnabled: false,
            showcaseItems: [],
            showcaseSlowMoScale: 1,
            showcaseTotalDuration: 0,
        };
    }

    // 生成交错排列的收获属性珠列表（总层数 > 16 时按属性分组压缩，保证视觉清晰又不错漏）
    const MAX_EVO_ORBS = 16;
    const bucketsByKey = new Map();
    if (totalGain <= MAX_EVO_ORBS) {
        for (const [key, val] of entries) {
            const list = [];
            for (let i = 0; i < val; i++) list.push({ key, amount: 1 });
            bucketsByKey.set(key, list);
        }
    } else {
        const scale = MAX_EVO_ORBS / totalGain;
        for (const [key, val] of entries) {
            const orbNum = Math.max(1, Math.min(val, Math.round(val * scale)));
            const baseAmt = Math.floor(val / orbNum);
            let rem = val - baseAmt * orbNum;
            const list = [];
            for (let i = 0; i < orbNum; i++) {
                const amt = baseAmt + (rem > 0 ? 1 : 0);
                if (rem > 0) rem -= 1;
                list.push({ key, amount: amt });
            }
            bucketsByKey.set(key, list);
        }
    }

    const interleaved = [];
    let pushed = true;
    while (pushed) {
        pushed = false;
        for (const list of bucketsByKey.values()) {
            if (list.length > 0) {
                interleaved.push(list.shift());
                pushed = true;
            }
        }
    }

    const orbCount = interleaved.length;
    const perOrbInterval = orbCount <= 4 ? 0.26 : (orbCount <= 10 ? 0.15 : 0.095);
    const flyInSec = Math.min(0.24, Math.max(0.13, perOrbInterval * 0.90));
    const gatherEndSec = (orbCount - 1) * perOrbInterval + flyInSec;
    const holdPauseSec = 0.28;
    const chargeEndSec = gatherEndSec + holdPauseSec;
    const implosionSec = 0.32;
    const impactSec = chargeEndSec + implosionSec;
    const burstRevealSec = 0.26;
    const glideUpSec = 0.38;
    const totalDuration = impactSec + burstRevealSec + glideUpSec;

    // [Ver 13.4] 3D 镜头慢动作逐颗元素特写展示计划（按 distinct 属性聚合，确保每种元素都在镜头前停顿微晃清晰亮相）
    const SHOWCASE_PRIORITY = {
        prism: 0, overcharge: 1, laser: 2, explosive: 3, echo: 4,
        wind: 5, flying_sword: 6, scatter: 7, pierce: 8,
        pyro: 9, cryo: 10, lightning: 11, venom: 12,
        bounce: 13, multicast: 14, damage: 15,
    };
    const distinctEntries = entries
        .slice()
        .sort((a, b) => (SHOWCASE_PRIORITY[a[0]] ?? 20) - (SHOWCASE_PRIORITY[b[0]] ?? 20))
        .slice(0, 8);
    const showcaseCount = distinctEntries.length;
    const perOrbSlotSec = showcaseCount <= 3 ? 0.94 : (showcaseCount <= 5 ? 0.80 : 0.68);
    const emergeFrac = 0.26;
    const hoverFrac = 0.48;
    const retreatFrac = 0.26;
    const showcaseSlowMoScale = 0.24;

    const showcaseItems = distinctEntries.map(([key, amount], idx) => {
        const meta = getAttrMeta(key);
        const startSec = idx * perOrbSlotSec;
        const emergeEndSec = startSec + perOrbSlotSec * emergeFrac;
        const hoverEndSec = emergeEndSec + perOrbSlotSec * hoverFrac;
        const endSec = startSec + perOrbSlotSec;
        const orbitAngle = (Math.PI * 2 * idx) / Math.max(1, showcaseCount) - Math.PI / 2;
        return {
            idx,
            key,
            amount,
            name: meta.name || key,
            icon: meta.icon || '✦',
            color: meta.color || '#e8cf8e',
            callout: `${meta.name || key} +${amount}`,
            startSec,
            emergeEndSec,
            hoverEndSec,
            endSec,
            orbitAngle,
            announced: false,
            hoverPlayed: false,
        };
    });
    const showcaseEndSec = showcaseCount * perOrbSlotSec;
    const showcaseChargeEndSec = showcaseEndSec + 0.36;
    const showcaseImpactSec = showcaseChargeEndSec + 0.36;
    const showcaseBurstRevealSec = 0.30;
    const showcaseGlideUpSec = 0.42;
    const showcaseTotalDuration = showcaseImpactSec + showcaseBurstRevealSec + showcaseGlideUpSec;

    const orbs = interleaved.map((item, idx) => {
        const baseWord = EVO_ORB_CALLOUTS[item.key] || `${getAttrMeta(item.key).name}！`;
        const callout = item.amount > 1
            ? `「${baseWord.replace(/！$/, '')}+${item.amount}！」`
            : `「${baseWord}」`;
        const orbitAngle = (Math.PI * 2 * idx) / orbCount - Math.PI / 2;
        // 均匀从四周边缘切入（交错偏角让入场轨迹更有张力）
        const edgeAngle = orbitAngle + (idx % 2 === 0 ? -0.32 : 0.32);
        const enterAt = idx * perOrbInterval;
        return {
            idx,
            key: item.key,
            amount: item.amount,
            callout,
            orbitAngle,
            edgeAngle,
            enterAt,
            dockAt: enterAt + flyInSec,
            announced: false,
        };
    });

    return {
        skipEvolution: false,
        totalGain,
        orbCount,
        perOrbInterval,
        flyInSec,
        gatherEndSec,
        holdPauseSec,
        chargeEndSec,
        implosionSec,
        impactSec,
        burstRevealSec,
        glideUpSec,
        totalDuration,
        orbs,
        // Ver 13.4 3D 镜头慢动作逐颗展示字段
        showcaseEnabled: true,
        showcaseCount,
        perOrbSlotSec,
        emergeFrac,
        hoverFrac,
        retreatFrac,
        showcaseSlowMoScale,
        showcaseItems,
        showcaseEndSec,
        showcaseChargeEndSec,
        showcaseImpactSec,
        showcaseBurstRevealSec,
        showcaseGlideUpSec,
        showcaseTotalDuration,
    };
}

const _orbDataUrlCache = new Map();
const _marbleSpriteCache = new Map();
const _marbleCoreSpriteCache = new Map();

function getBucketTheme(mult) {
    return BUCKET_THEME[Math.min(4, Math.max(0, Math.floor(Number(mult) || 0)))] || BUCKET_THEME[0];
}

const _tokenCanvasUrlCache = new WeakMap();

/**
 * 生成 10 大属性复合分层弹药图标的 DataURL（直接复用 getAmmoTokenCanvas 完整属性缓存）
 */
function getRecipeSpriteDataUrl(recipe, size = 24) {
    if (!recipe) return '';
    try {
        const canvas = getAmmoTokenCanvas(recipe, size);
        if (!canvas || typeof canvas.toDataURL !== 'function') return '';
        if (_tokenCanvasUrlCache.has(canvas)) return _tokenCanvasUrlCache.get(canvas);
        const url = canvas.toDataURL();
        if (url) _tokenCanvasUrlCache.set(canvas, url);
        return url;
    } catch {
        return '';
    }
}

const TIER_PROMOTE_MAP = Object.freeze({
    common: 'rare',
    rare: 'epic',
    epic: 'legendary',
    legendary: 'transcendent',
    transcendent: 'transcendent',
});

function resolvePlinkoMarbleTier(attrKey, { isConcentrated = false, isFeverBall = false } = {}) {
    if (isFeverBall) return 'transcendent';
    const base = resolveMarbleTier(attrKey || 'damage');
    return isConcentrated ? (TIER_PROMOTE_MAP[base] || 'epic') : base;
}

/**
 * 构建单个属性弹珠的离屏 5 档金属立体球体 Canvas（严格对齐全站统一 5 档金属质感与世界固定左上高光，绝不画汉字）
 */
function getElementalMarbleCanvas(attrKey, isConcentrated = false) {
    const cacheKey = `metal5|${attrKey}|${isConcentrated ? 2 : 1}`;
    if (_marbleSpriteCache.has(cacheKey)) return _marbleSpriteCache.get(cacheKey);

    const tier = resolvePlinkoMarbleTier(attrKey, { isConcentrated });
    const dia = isConcentrated ? 26 : 22;
    const shared = getMetallicMarbleCanvas({ type: attrKey, rarity: tier, expressRail: isConcentrated }, dia);
    if (shared) {
        _marbleSpriteCache.set(cacheKey, shared);
        return shared;
    }

    const spec = MARBLE_VISUAL_MAP[attrKey] || MARBLE_VISUAL_MAP.damage;
    const ramp = RAMPS[spec.ramp] || RAMPS.slate;
    const size = dia;
    const cx = size / 2;
    const cy = size / 2;
    const r = isConcentrated ? 10 : 8.5;

    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (g) {
        drawMetallicMarble(g, {
            x: cx,
            y: cy,
            radius: r,
            type: attrKey,
            tier,
            rot: 0.35,
            ts: 0,
            shadow: true,
            showRarityRing: true,
        });
    }
    _marbleSpriteCache.set(cacheKey, c);
    return c;
}

/**
 * [Ver 14.0] 构建仅含内部旋转属性纹理与像素纹章的离屏弹珠核（剥离外高光与底部投影，供物理自转时与世界固定光影分层叠加）
 */
function getElementalMarbleCoreCanvas(attrKey, isConcentrated = false) {
    const cacheKey = `core|${attrKey}|${isConcentrated ? 2 : 1}`;
    if (_marbleCoreSpriteCache.has(cacheKey)) return _marbleCoreSpriteCache.get(cacheKey);

    const spec = MARBLE_VISUAL_MAP[attrKey] || MARBLE_VISUAL_MAP.damage;
    const ramp = RAMPS[spec.ramp] || RAMPS.slate;
    const size = isConcentrated ? 26 : 22;
    const cx = size / 2;
    const cy = size / 2;
    const r = isConcentrated ? 10 : 8.5;

    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // 居中径向属性核（无方向性外高光，旋转时仅内部纹样转动）
    const coreGrad = g.createRadialGradient(cx, cy, 1, cx, cy, r);
    coreGrad.addColorStop(0, spec.core);
    coreGrad.addColorStop(0.45, ramp[ramp.length - 1] || spec.rim);
    coreGrad.addColorStop(0.84, ramp[Math.max(1, Math.floor(ramp.length * 0.42))] || spec.rim);
    coreGrad.addColorStop(1, ramp[0] || '#0f172a');
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = coreGrad;
    g.fill();

    // 内部微弱斜切晶纹（让自转可见而不破坏外光影锁定）
    g.save();
    g.beginPath();
    g.arc(cx, cy, r - 0.8, 0, Math.PI * 2);
    g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx - r * 0.75, cy - r * 0.25);
    g.quadraticCurveTo(cx, cy - r * 0.55, cx + r * 0.75, cy + r * 0.15);
    g.stroke();
    g.strokeStyle = 'rgba(9,13,22,0.26)';
    g.beginPath();
    g.moveTo(cx - r * 0.7, cy + r * 0.45);
    g.quadraticCurveTo(cx, cy + r * 0.2, cx + r * 0.7, cy - r * 0.35);
    g.stroke();
    g.restore();

    // 居中叠加原生 7×7 像素属性纹章（随核心自然转动，无汉字）
    try {
        const iconCanvas = (attrKey === 'multicast' || attrKey === 'damage')
            ? getIcon(spec.icon, spec.ramp, { outline: true })
            : getAttributeIcon(attrKey, { outline: true });
        if (iconCanvas) {
            const iw = iconCanvas.width;
            const ih = iconCanvas.height;
            g.drawImage(iconCanvas, Math.round(cx - iw / 2), Math.round(cy - ih / 2));
        }
    } catch { /* ignore */ }

    _marbleCoreSpriteCache.set(cacheKey, c);
    return c;
}

function getElementalMarbleDataUrl(attrKey, isConcentrated = false) {
    const key = `m|${attrKey}|${isConcentrated ? 2 : 1}`;
    if (_orbDataUrlCache.has(key)) return _orbDataUrlCache.get(key);
    const url = getElementalMarbleCanvas(attrKey, isConcentrated).toDataURL();
    _orbDataUrlCache.set(key, url);
    return url;
}

function pulseHaptic(pattern) {
    try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(pattern);
        }
    } catch { /* ignore */ }
}

// [Ver 13.4] 彻底移除零散本地 AudioContext，统一经 src/audio.js 炼金音频引擎发声
function playPlinkoTone(freq, duration = 0.06, type = 'triangle', gainVal = 0.055) {
    try {
        audio.playTone(freq, type, gainVal * 2.2, duration);
    } catch { /* ignore */ }
}

// ── [Ver 15.1] 炼金倍率熔炉 · 暗黑炼金熔铸锻造间工坊背景装饰层（WeakMap 渐变缓存，零逐帧分配） ──
export const FORGE_BACKDROP_MAX_EMBERS = 12; // 严格 <= 14 颗火星微粒上限
const FORGE_BACKDROP_CACHE = new WeakMap();

function resolveForgePerfQuality(game) {
    const q = game?.perfQualityLevel
        || (typeof globalThis !== 'undefined' && globalThis.window?.game?.perfQualityLevel)
        || 'high';
    return (q === 'low' || q === 'medium' || q === 'high') ? q : 'high';
}

function getForgeBackdropCache(ctx, W, H, bucketTopY) {
    if (!ctx) return null;
    const key = `${Math.round(W)}x${Math.round(H)}x${Math.round(bucketTopY)}`;
    let entry = FORGE_BACKDROP_CACHE.get(ctx);
    if (entry && entry.key === key) return entry;

    const canLin = typeof ctx.createLinearGradient === 'function';
    const canRad = typeof ctx.createRadialGradient === 'function';
    const cx = W * 0.5;

    let wallNormal = null;
    let wallFever = null;
    let hoodGrad = null;
    let sideVignette = null;
    if (canLin) {
        wallNormal = ctx.createLinearGradient(0, 0, 0, H);
        wallNormal.addColorStop(0, '#090609');
        wallNormal.addColorStop(0.45, '#120a0d');
        wallNormal.addColorStop(0.84, '#1a0c0c');
        wallNormal.addColorStop(1, '#220e09');

        wallFever = ctx.createLinearGradient(0, 0, 0, H);
        wallFever.addColorStop(0, '#0c0714');
        wallFever.addColorStop(0.48, '#170c22');
        wallFever.addColorStop(0.84, '#24102c');
        wallFever.addColorStop(1, '#311333');

        hoodGrad = ctx.createLinearGradient(0, 0, 0, Math.max(24, H * 0.14));
        hoodGrad.addColorStop(0, '#1a1109');
        hoodGrad.addColorStop(0.55, '#3b2611');
        hoodGrad.addColorStop(1, '#583b1a');

        sideVignette = ctx.createLinearGradient(0, 0, W, 0);
        sideVignette.addColorStop(0, 'rgba(4, 2, 5, 0.44)');
        sideVignette.addColorStop(0.22, 'rgba(4, 2, 5, 0.04)');
        sideVignette.addColorStop(0.78, 'rgba(4, 2, 5, 0.04)');
        sideVignette.addColorStop(1, 'rgba(4, 2, 5, 0.44)');
    }

    let emberNormal = null;
    let emberFever = null;
    if (canRad) {
        const hearthR = Math.max(W * 0.56, H * 0.36);
        emberNormal = ctx.createRadialGradient(cx, H * 0.99, 8, cx, H * 0.96, hearthR);
        emberNormal.addColorStop(0, 'rgba(234, 88, 12, 0.34)');
        emberNormal.addColorStop(0.42, 'rgba(180, 52, 12, 0.17)');
        emberNormal.addColorStop(0.76, 'rgba(92, 22, 10, 0.06)');
        emberNormal.addColorStop(1, 'rgba(16, 8, 8, 0)');

        emberFever = ctx.createRadialGradient(cx, H * 0.99, 10, cx, H * 0.94, hearthR * 1.15);
        emberFever.addColorStop(0, 'rgba(253, 224, 71, 0.42)');
        emberFever.addColorStop(0.35, 'rgba(217, 70, 239, 0.28)');
        emberFever.addColorStop(0.70, 'rgba(126, 34, 206, 0.12)');
        emberFever.addColorStop(1, 'rgba(14, 7, 24, 0)');
    }

    entry = {
        key,
        wallNormal,
        wallFever,
        hoodGrad,
        sideVignette,
        emberNormal,
        emberFever,
    };
    FORGE_BACKDROP_CACHE.set(ctx, entry);
    return entry;
}

function drawForgeHangingChainAndHook(ctx, anchorX, anchorY, chainLen, swayRad, isLowPerf) {
    ctx.save();
    ctx.translate(anchorX, anchorY);
    ctx.rotate(swayRad);

    // 顶部锚环
    ctx.strokeStyle = '#3b4252';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
    ctx.stroke();

    // 重型锻铁链节
    const linkStep = 6.2;
    const count = Math.max(3, Math.min(8, Math.floor(chainLen / linkStep)));
    for (let i = 0; i < count; i++) {
        const ly = 3.5 + i * linkStep;
        if (i % 2 === 0) {
            ctx.strokeStyle = '#252a36';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            if (typeof ctx.ellipse === 'function') {
                ctx.ellipse(0, ly, 2.5, 3.7, 0, 0, Math.PI * 2);
            } else {
                ctx.arc(0, ly, 2.8, 0, Math.PI * 2);
            }
            ctx.stroke();
            if (!isLowPerf) {
                ctx.strokeStyle = 'rgba(186, 198, 218, 0.24)';
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(-1.8, ly - 2.2);
                ctx.lineTo(-1.8, ly + 1.4);
                ctx.stroke();
            }
        } else {
            ctx.strokeStyle = '#343b49';
            ctx.lineWidth = 2.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, ly - 3.0);
            ctx.lineTo(0, ly + 3.0);
            ctx.stroke();
        }
    }

    // 底部锻铁吊钩（J 形重钩）
    const hookTopY = 3.5 + count * linkStep;
    ctx.strokeStyle = '#2e3442';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, hookTopY - 1);
    ctx.lineTo(0, hookTopY + 3.5);
    ctx.arc(0.5, hookTopY + 7.2, 4.2, -Math.PI * 0.5, Math.PI * 0.88, false);
    ctx.stroke();
    if (!isLowPerf) {
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.22)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(0.1, hookTopY + 7.0, 3.6, Math.PI * 0.15, Math.PI * 0.72, false);
        ctx.stroke();
    }
    ctx.restore();
}

function drawForgeThermoGauge(ctx, cx, cy, r, feverActive, ts, phase, isLowPerf) {
    ctx.save();
    if (!isLowPerf) {
        ctx.fillStyle = 'rgba(2, 3, 8, 0.58)';
        ctx.beginPath();
        ctx.arc(cx + 1.2, cy + 1.6, r + 1.8, 0, Math.PI * 2);
        ctx.fill();
    }
    // 暗旧黄铜表壳
    ctx.fillStyle = '#533815';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = feverActive ? '#d9a441' : '#8a6227';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // 烟熏黑曜石表盘
    ctx.fillStyle = feverActive ? '#1c1026' : '#141016';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.1, 0, Math.PI * 2);
    ctx.fill();

    // 温度/气压刻度（高温段暗橙，Fever 段紫金）
    const ticks = isLowPerf ? 5 : 7;
    for (let i = 0; i < ticks; i++) {
        const u = i / (ticks - 1);
        const a = -Math.PI * 0.82 + u * Math.PI * 1.16;
        const rIn = r - 3.6;
        const rOut = r - 1.6;
        ctx.strokeStyle = u >= 0.7
            ? (feverActive ? 'rgba(232, 121, 249, 0.75)' : 'rgba(234, 88, 12, 0.65)')
            : 'rgba(196, 164, 114, 0.42)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.stroke();
    }

    // 指针（常态稳居中温区，Fever 狂热态飙升至高压红金区微微震颤）
    const baseRatio = feverActive ? 0.88 : 0.46;
    const jitter = isLowPerf
        ? 0
        : Math.sin(ts * (feverActive ? 0.018 : 0.0045) + phase) * (feverActive ? 0.14 : 0.045);
    const ang = -Math.PI * 0.80 + baseRatio * Math.PI * 1.10 + jitter;
    ctx.strokeStyle = feverActive ? '#fde047' : '#d97706';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 2.8), cy + Math.sin(ang) * (r - 2.8));
    ctx.stroke();

    ctx.fillStyle = '#b48334';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function drawForgeWallShelvesSilhouettes(ctx, W, H, feverActive, ts, isLowPerf) {
    ctx.save();
    const shelfY = H * 0.46;
    const leftEdge = Math.max(4, W * 0.02);
    const shelfW = Math.max(28, Math.min(54, W * 0.145));
    const rimTint = feverActive ? 'rgba(217, 70, 239, 0.24)' : 'rgba(217, 119, 6, 0.20)';

    // ── 左侧暗影壁架：炼金坩埚 + 悬挂铁钳剪影 ──
    ctx.fillStyle = '#181116';
    ctx.fillRect(leftEdge, shelfY, shelfW, 4.5);
    ctx.fillStyle = '#120d11';
    ctx.beginPath();
    ctx.moveTo(leftEdge + 4, shelfY + 4.5);
    ctx.lineTo(leftEdge + 12, shelfY + 4.5);
    ctx.lineTo(leftEdge + 4, shelfY + 13);
    ctx.closePath();
    ctx.fill();

    // 炼金坩埚剪影（矮胖圆腹炉埚 + 双耳 + 炉口微弱反光）
    const cruX = leftEdge + shelfW * 0.44;
    const cruBaseY = shelfY;
    ctx.fillStyle = '#1e161b';
    ctx.beginPath();
    ctx.moveTo(cruX - 9.5, cruBaseY - 14);
    ctx.lineTo(cruX + 9.5, cruBaseY - 14);
    ctx.quadraticCurveTo(cruX + 11.5, cruBaseY - 5, cruX + 6.5, cruBaseY);
    ctx.lineTo(cruX - 6.5, cruBaseY);
    ctx.quadraticCurveTo(cruX - 11.5, cruBaseY - 5, cruX - 9.5, cruBaseY - 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rimTint;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cruX - 8.5, cruBaseY - 13.5);
    ctx.lineTo(cruX + 8.5, cruBaseY - 13.5);
    ctx.stroke();

    // 左侧壁挂锻造铁钳剪影
    const tongX = leftEdge + shelfW * 0.36;
    const tongTopY = shelfY + 18;
    const tongH = Math.min(40, H * 0.13);
    ctx.strokeStyle = '#241c22';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tongX - 3.5, tongTopY);
    ctx.lineTo(tongX + 2.8, tongTopY + tongH);
    ctx.moveTo(tongX + 3.5, tongTopY);
    ctx.lineTo(tongX - 2.8, tongTopY + tongH);
    ctx.stroke();
    // 钳口弧爪
    ctx.beginPath();
    ctx.arc(tongX, tongTopY - 3, 4.2, Math.PI * 0.15, Math.PI * 0.85, true);
    ctx.stroke();

    // ── 右侧暗影壁架：鼓风箱轮廓 + 挂钩铁铲剪影 ──
    const rightX = W - leftEdge - shelfW;
    ctx.fillStyle = '#181116';
    ctx.fillRect(rightX, shelfY, shelfW, 4.5);
    ctx.fillStyle = '#120d11';
    ctx.beginPath();
    ctx.moveTo(rightX + shelfW - 4, shelfY + 4.5);
    ctx.lineTo(rightX + shelfW - 12, shelfY + 4.5);
    ctx.lineTo(rightX + shelfW - 4, shelfY + 13);
    ctx.closePath();
    ctx.fill();

    // 鼓风箱剪影（楔形皮革风囊 + 向内喷嘴 + 柔和呼吸起伏）
    const belX = rightX + shelfW * 0.52;
    const belY = shelfY - 1;
    const pump = isLowPerf ? 0 : Math.sin(ts * (feverActive ? 0.009 : 0.003)) * 1.4;
    ctx.fillStyle = '#1e151a';
    ctx.beginPath();
    ctx.moveTo(belX - 14, belY - 5);          // 风嘴尖端指向炉膛
    ctx.lineTo(belX + 7, belY - 14 - pump);   // 上风板
    ctx.quadraticCurveTo(belX + 13, belY - 7, belX + 8, belY);
    ctx.lineTo(belX - 14, belY - 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rimTint;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(belX - 13, belY - 5);
    ctx.lineTo(belX + 7, belY - 13.5 - pump);
    ctx.stroke();
    // 鼓风箱手柄
    ctx.strokeStyle = '#2a1f24';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(belX + 8, belY - 11 - pump);
    ctx.lineTo(belX + 15, belY - 13 - pump);
    ctx.moveTo(belX + 8, belY - 2);
    ctx.lineTo(belX + 15, belY - 1);
    ctx.stroke();

    // 右侧悬挂长柄坩埚勺/铁钳剪影
    const ladleX = rightX + shelfW * 0.62;
    const ladleTopY = shelfY + 18;
    ctx.strokeStyle = '#241c22';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ladleX, ladleTopY);
    ctx.lineTo(ladleX, ladleTopY + tongH - 6);
    ctx.stroke();
    ctx.fillStyle = '#22181e';
    ctx.beginPath();
    ctx.arc(ladleX, ladleTopY + tongH - 3, 4.6, 0, Math.PI, false);
    ctx.fill();

    ctx.restore();
}

/**
 * [Ver 15.1] 绘制炼金倍率熔炉内部的暗黑炼金熔铸锻造间工坊背景装饰层：
 * - 烟熏暗红石砌熔炉拱膛与铆钉青铜排烟罩；
 * - 上方漏斗两侧悬挂重型锻铁链条、吊钩与黄铜温度气压表；
 * - 左右暗影壁架剪影（炼金坩埚、鼓风箱轮廓、铁钳）；
 * - 底部 12 槽正下方的炽热炭火炉床辉光（常态暗橙呼吸余烬，Fever 狂热态自动燃亮为金紫烈焰脉冲）；
 * - 少量缓慢飘升的暗橙/金色火星微粒（上限 <= 14 颗，perfQualityLevel === 'low' 自动关闭）。
 */
export function drawForgeWorkshopBackdrop(ctx, opts = {}) {
    if (!ctx) return;
    const cfg = (opts && typeof opts === 'object') ? opts : {};
    const W = Number.isFinite(cfg.width) && cfg.width > 0 ? cfg.width : 360;
    const H = Number.isFinite(cfg.height) && cfg.height > 0 ? cfg.height : 340;
    const ts = Number.isFinite(cfg.ts) ? cfg.ts : 0;
    const feverActive = !!cfg.feverActive;
    const feverBoost = Number.isFinite(cfg.feverIntensity) ? Math.max(0, Math.min(1, cfg.feverIntensity)) : (feverActive ? 1 : 0);
    const tilt = Number.isFinite(cfg.tilt) ? Math.max(-1, Math.min(1, cfg.tilt)) : 0;
    const perfQuality = cfg.perfQualityLevel || (cfg.isLowPerf ? 'low' : 'high');
    const isLowPerf = cfg.isLowPerf === true || perfQuality === 'low';

    const layout = cfg.layout || {};
    const topY = Number.isFinite(layout.topY) ? layout.topY : H * 0.135;
    const bucketTopY = Number.isFinite(layout.bucketTopY) ? layout.bucketTopY : H * 0.815;
    const bucketH = Number.isFinite(layout.bucketH) ? layout.bucketH : Math.max(32, H * 0.155);
    const startX = Number.isFinite(layout.startX) ? layout.startX : W * 0.04;
    const totalW = Number.isFinite(layout.totalW) ? layout.totalW : W * 0.92;
    const cx = W * 0.5;
    const cache = getForgeBackdropCache(ctx, W, H, bucketTopY);

    ctx.save();

    // 1. 烟熏暗红石砌熔炉拱膛底墙（严格低于前景圆钉/弹珠/12槽明度）
    ctx.fillStyle = feverActive
        ? (cache?.wallFever || '#140b1f')
        : (cache?.wallNormal || '#110a0d');
    ctx.fillRect(0, 0, W, H);

    const brickH = 18;
    const brickW = 34;
    if (isLowPerf) {
        ctx.strokeStyle = 'rgba(4, 2, 6, 0.56)';
        ctx.lineWidth = 1;
        for (let y = brickH * 2; y < bucketTopY; y += brickH * 2) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();
        }
    } else {
        const brickTones = feverActive
            ? ['#170d22', '#130a1d', '#1c1028', '#150b1f']
            : ['#160d10', '#120a0d', '#1a0f12', '#140b0e'];
        const maxRows = Math.ceil(H / brickH);
        for (let r = 0; r < maxRows; r++) {
            const by = r * brickH;
            const off = (r % 2) * (brickW * 0.5);
            for (let bx = -off; bx < W; bx += brickW) {
                const idx = Math.abs((r * 11 + Math.round(bx) * 5) % brickTones.length);
                ctx.fillStyle = brickTones[idx];
                ctx.fillRect(bx + 1, by + 1, brickW - 2, brickH - 2);
                ctx.fillStyle = feverActive
                    ? 'rgba(217, 70, 239, 0.025)'
                    : 'rgba(234, 88, 12, 0.025)';
                ctx.fillRect(bx + 1, by + 1, brickW - 2, 1);
            }
        }
        ctx.strokeStyle = 'rgba(4, 2, 6, 0.72)';
        ctx.lineWidth = 1;
        for (let r = 1; r < maxRows; r++) {
            const by = r * brickH;
            ctx.beginPath();
            ctx.moveTo(0, by);
            ctx.lineTo(W, by);
            ctx.stroke();
        }
    }

    // 石砌熔炉拱膛拱圈（弧形暗砖券石环抱炉腔）
    const archR = Math.max(W * 0.54, 155);
    const archCy = topY + archR - 6;
    ctx.save();
    ctx.strokeStyle = 'rgba(5, 3, 7, 0.75)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, archCy, archR, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
    ctx.strokeStyle = feverActive ? '#2b163b' : '#261416';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = feverActive ? 'rgba(232, 121, 249, 0.14)' : 'rgba(217, 119, 6, 0.13)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, archCy, archR - 5, -Math.PI * 0.76, -Math.PI * 0.24);
    ctx.stroke();
    ctx.restore();

    // 2. 顶部铆钉青铜排烟罩（Flared Riveted Bronze Exhaust Hood）
    const hoodTopW = W * 0.38;
    const hoodBotW = W * 0.74;
    const hoodH = Math.max(18, Math.min(36, topY * 0.78));
    ctx.save();
    // 烟罩内暗烟道投影
    ctx.fillStyle = 'rgba(3, 2, 5, 0.65)';
    ctx.beginPath();
    ctx.moveTo(cx - hoodTopW * 0.5, 0);
    ctx.lineTo(cx + hoodTopW * 0.5, 0);
    ctx.lineTo(cx + hoodBotW * 0.5 + 3, hoodH + 4);
    ctx.lineTo(cx - hoodBotW * 0.5 - 3, hoodH + 4);
    ctx.closePath();
    ctx.fill();
    // 铆钉青铜烟罩本体
    ctx.fillStyle = cache?.hoodGrad || '#362310';
    ctx.beginPath();
    ctx.moveTo(cx - hoodTopW * 0.5, 0);
    ctx.lineTo(cx + hoodTopW * 0.5, 0);
    ctx.lineTo(cx + hoodBotW * 0.5, hoodH);
    ctx.lineTo(cx - hoodBotW * 0.5, hoodH);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#180f07';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // 青铜烟罩下沿折边与 7 颗古铜铆钉
    ctx.fillStyle = '#4e3416';
    ctx.fillRect(cx - hoodBotW * 0.5, hoodH - 4.5, hoodBotW, 4.5);
    ctx.fillStyle = 'rgba(232, 196, 126, 0.26)';
    ctx.fillRect(cx - hoodBotW * 0.5 + 2, hoodH - 4.5, hoodBotW - 4, 1.1);
    const hoodRivets = isLowPerf ? 5 : 7;
    ctx.fillStyle = '#a87b32';
    for (let i = 0; i < hoodRivets; i++) {
        const rx = (cx - hoodBotW * 0.44) + (i / (hoodRivets - 1)) * (hoodBotW * 0.88);
        ctx.beginPath();
        ctx.arc(rx, hoodH - 2.2, 1.35, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    // 3. 上方漏斗两侧悬挂重型锻铁链条、吊钩与黄铜温度气压表
    const chainOffset = Math.max(46, W * 0.25);
    const chainLen = Math.max(30, Math.min(62, H * 0.17));
    const swayBase = -tilt * 0.13;
    const swayL = swayBase + (isLowPerf ? 0 : Math.sin(ts * 0.0021) * 0.032);
    const swayR = swayBase + (isLowPerf ? 0 : Math.sin(ts * 0.0021 + 1.8) * 0.032);
    drawForgeHangingChainAndHook(ctx, cx - chainOffset, hoodH - 1, chainLen, swayL, isLowPerf);
    drawForgeHangingChainAndHook(ctx, cx + chainOffset, hoodH - 1, chainLen, swayR, isLowPerf);

    const gaugeR = Math.max(9.5, Math.min(12.5, W * 0.035));
    const gaugeY = Math.max(hoodH + gaugeR + 10, H * 0.19);
    drawForgeThermoGauge(ctx, Math.max(gaugeR + 8, W * 0.105), gaugeY, gaugeR, feverActive, ts, 0.5, isLowPerf);
    drawForgeThermoGauge(ctx, Math.min(W - gaugeR - 8, W * 0.895), gaugeY, gaugeR, feverActive, ts, 2.3, isLowPerf);

    // 4. 左右暗影壁架剪影（炼金坩埚、鼓风箱轮廓、铁钳）
    drawForgeWallShelvesSilhouettes(ctx, W, H, feverActive, ts, isLowPerf);

    // 5. 底部 12 槽正下方的炽热炭火炉床辉光（常态暗橙呼吸余烬，Fever 狂热态燃亮为金紫烈焰脉冲）
    const hearthPulse = isLowPerf
        ? 0.85
        : (feverActive
            ? 0.78 + 0.22 * Math.sin(ts * 0.0115)
            : 0.72 + 0.24 * Math.sin(ts * 0.0034));
    ctx.save();
    if (!isLowPerf) {
        const emberGrad = feverActive ? cache?.emberFever : cache?.emberNormal;
        if (emberGrad) {
            ctx.globalAlpha = Math.min(1, hearthPulse * (feverActive ? (0.85 + feverBoost * 0.25) : 0.92));
            ctx.fillStyle = emberGrad;
            ctx.fillRect(0, Math.max(0, bucketTopY - 46), W, H - Math.max(0, bucketTopY - 46));
            ctx.globalAlpha = 1;
        }
    } else {
        // 低配静态炉床暗辉底带
        ctx.fillStyle = feverActive ? 'rgba(168, 85, 247, 0.16)' : 'rgba(180, 62, 14, 0.14)';
        ctx.fillRect(startX - 4, bucketTopY - 12, totalW + 8, H - (bucketTopY - 12));
    }

    // 底部 12 槽正下方炭火余烬床（炭块剪影 + 发光火缝 + Fever 金紫烈焰脉冲舌）
    const bedTopY = Math.min(H - 6, bucketTopY + bucketH - 2);
    ctx.fillStyle = feverActive ? '#1c0c29' : '#160908';
    ctx.fillRect(startX - 6, bedTopY, totalW + 12, H - bedTopY);

    const coalCount = isLowPerf ? 8 : 14;
    for (let i = 0; i < coalCount; i++) {
        const u = (i + 0.5) / coalCount;
        const coalX = startX + u * totalW;
        const coalBreath = isLowPerf ? 0.65 : (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(ts * (feverActive ? 0.012 : 0.0042) + i * 1.3)));
        const coalW = (totalW / coalCount) * 0.76;
        // 炽热火缝辉光
        ctx.fillStyle = feverActive
            ? (i % 2 === 0
                ? `rgba(253, 224, 71, ${(0.34 + coalBreath * 0.42).toFixed(3)})`
                : `rgba(232, 121, 249, ${(0.30 + coalBreath * 0.42).toFixed(3)})`)
            : `rgba(234, 88, 12, ${(0.24 + coalBreath * 0.34).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(coalX, H - 2.5, Math.max(3.5, coalW * 0.42), Math.PI, 0, false);
        ctx.fill();

        // Fever 狂热态：金紫烈焰脉冲舌沿炉床律动升腾（低配跳过）
        if (feverActive && !isLowPerf && i % 2 === 0) {
            const flameH = 14 + coalBreath * 18;
            const sway = Math.sin(ts * 0.015 + i * 1.9) * 3.2;
            ctx.fillStyle = i % 4 === 0
                ? `rgba(253, 224, 71, ${(0.14 + coalBreath * 0.12).toFixed(3)})`
                : `rgba(217, 70, 239, ${(0.15 + coalBreath * 0.13).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(coalX - 6, bucketTopY + 4);
            ctx.quadraticCurveTo(coalX + sway, bucketTopY - flameH, coalX + 6, bucketTopY + 4);
            ctx.closePath();
            ctx.fill();
        }
    }
    ctx.restore();

    // 6. 少量缓慢飘升的暗橙/金色火星微粒（上限 <= 14 颗，low 画质自动关闭）
    if (!isLowPerf) {
        ctx.save();
        const spanY = Math.max(60, H - topY);
        for (let i = 0; i < FORGE_BACKDROP_MAX_EMBERS; i++) {
            const period = 3600 + (i % 5) * 740;
            const prog = ((ts + i * 517) % period) / period;
            const baseU = ((i * 0.6180339) % 1);
            const driftX = Math.sin(prog * Math.PI * 3.2 + i * 1.7) * 9 + tilt * prog * 18;
            const ex = startX + 10 + baseU * Math.max(20, totalW - 20) + driftX;
            const ey = H - 6 - prog * spanY;
            const alpha = Math.sin(prog * Math.PI) * (feverActive ? 0.56 : 0.42);
            if (alpha <= 0.02) continue;
            const er = 0.95 + (i % 3) * 0.42;
            ctx.fillStyle = feverActive
                ? (i % 3 === 0 ? '#fde047' : (i % 3 === 1 ? '#e879f9' : '#fb923c'))
                : (i % 2 === 0 ? '#ea580c' : '#f59e0b');
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(ex, ey, er, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // 两侧暗角压暗（确保前景钉子、弹珠与 12 倍率槽对比度一眼清晰）
    if (cache?.sideVignette) {
        ctx.fillStyle = cache.sideVignette;
        ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
}

function firstValidPair(context, vault = [], round = 1) {
    const validMag = (context.slots || [])
        .map((slot, idx) => ({
            source: 'mag',
            index: idx,
            ok: !slot.reason && !isRefinedThisRound(slot.recipe, round),
        }))
        .filter(x => x.ok);
    const validVault = (vault || [])
        .map((recipe, idx) => ({
            source: 'vault',
            index: idx,
            ok: !!recipe && !isRefinedThisRound(recipe, round),
        }))
        .filter(x => x.ok);
    const all = [...validMag, ...validVault];
    if (all.length < 2) return null;
    // [v11.0-M2] 主弹默认取现役弹匣 1 号槽；副弹优先从弹药库存抽取（不破坏现役 3 槽！）
    const primary = validMag[0] || validVault[0];
    const donor = validVault.find(v => !(v.source === primary.source && v.index === primary.index))
        || validMag.find(m => !(m.source === primary.source && m.index === primary.index));
    if (!primary || !donor) return null;
    return {
        primary: { source: primary.source, index: primary.index },
        donor: { source: donor.source, index: donor.index },
        defaultTab: validVault.length > 0 ? 'vault' : 'mag',
    };
}

function sameRef(a, b) {
    return !!a && !!b && a.source === b.source && a.index === b.index;
}

function catalystOffer(game, recipe) {
    if (!recipe || containsTranscendent(recipe)) return null;
    return SHOP_ALLOWED_ATTR_TYPES.map(key => getRefinementCatalystOffer(recipe, key, game))
        .filter(offer => offer.eligible)
        .sort((a, b) => a.cost - b.cost || b.available - a.available)[0] || null;
}

export function buyFurnaceUpgrade(game, kind, recipe, standaloneIndex = -1) {
    if (kind === 'heat') {
        if (game.plinkoFever?.active) return false;
        const n = game.runPaidPreHeats || 0;
        const draft = Object.create(game);
        const plinkoFever = addPlinkoPaidPreHeat(draft, 4);
        return commitFragmentSpend(game, getPaidPreHeatPrice(n), {
            runPaidPreHeats: n + 1, plinkoFever, plinkoMutationPity: draft.plinkoMutationPity,
        });
    }
    if (kind === 'floor') {
        if (game._runFurnaceFloorPaid || game.plinkoFever?.active) return false;
        const n = game.runPaidFurnaceFloors || 0;
        return commitFragmentSpend(game, getPaidFurnaceFloorPrice(n), {
            runPaidFurnaceFloors: n + 1, _runFurnaceFloorPaid: true,
        });
    }
    if (kind !== 'catalyst') return false;
    const offer = catalystOffer(game, recipe);
    if (!offer?.canBuy) return false;
    // The engine debits its argument. Stage its two mastery ledgers on a copy
    // so the actual balance and all aliases of this round's bullet commit once.
    const draft = Object.create(game);
    const product = { ...recipe };
    const result = catalyzeCondensationWithFragments(draft, product, offer.attrKey);
    if (!result.ok || containsTranscendent(product)) return false;
    const patch = { runRefineCount: draft.runRefineCount, runCondenseCount: draft.runCondenseCount };
    const targets = new Set([recipe]);
    if (game.ammoVault?.includes(recipe)) patch.ammoVault = game.ammoVault;
    if (game.ammoQueue?.includes(recipe)) patch.ammoQueue = game.ammoQueue;
    if (game.workshopState?.recipes?.includes(recipe)) {
        patch.workshopState = game.workshopState;
        const queued = game.ammoQueue?.[game.workshopState.recipes.indexOf(recipe)];
        if (queued) {
            targets.add(queued);
            patch.ammoQueue = game.ammoQueue;
        }
    }
    const compare = game.replaceAmmoContext;
    if (compare?.newRecipes?.includes(recipe) || compare?.chargedRecipes?.includes(recipe)) patch.replaceAmmoContext = compare;
    if (standaloneIndex >= 0) {
        const useBase = game.workshopRun?.baseMagazine?.length >= 2;
        const actual = (useBase ? game.workshopRun.baseMagazine : game.ammoQueue)?.[standaloneIndex];
        if (!actual || containsTranscendent(actual)) return false;
        targets.add(actual);
        if (useBase) patch.workshopRun = game.workshopRun;
        else patch.ammoQueue = game.ammoQueue;
    }
    if (Object.keys(patch).length === 2) return false;
    const before = [...targets].map(target => [target, target._condensed, target._refinementMastery]);
    for (const target of targets) {
        target._condensed = product._condensed;
        target._refinementMastery = product._refinementMastery;
    }
    if (commitFragmentSpend(game, result.cost, patch)) return true;
    for (const [target, condensed, mastery] of before) {
        if (condensed) target._condensed = condensed;
        else delete target._condensed;
        if (mastery) target._refinementMastery = mastery;
        else delete target._refinementMastery;
    }
    return false;
}


export function closePlinkoFusion(game) {
    const session = activeSessions.get(game);
    if (!session) return;
    activeSessions.delete(game);
    if (session.rafId) cancelAnimationFrame(session.rafId);
    if (typeof session.cleanupTilt === 'function') session.cleanupTilt();
    session.root.remove();
    if (session.pause != null) game.sys_releasePauseLease?.(session.pause);
}

/**
 * 打开全屏移动端「炼金倍率熔炉」
 */
export function openPlinkoFusion(game, invoker = null, options = {}) {
    if (activeSessions.has(game) || game.isPaused || game.workshop_trialActive?.()) return false;
    const context = getPlinkoFusionContext(game, options);
    if (!context || context.reason) return false;
    const vault = ensureAmmoVault(game);
    const pair = firstValidPair(context, vault, game.round || 1);
    if (!pair) return false;

    const talents = readPlinkoTalents(game);
    const seed = (game.round || 1) * 31 + (game._ammoFusionSeq || 0) * 17 + (game._runLifecycleEpoch || 0) * 7 + (Date.now() % 97);
    const board = buildPlinkoBoardConfig(talents, seed);
    const baseBuckets = [...board.buckets];
    const initialFever = ensurePlinkoFeverState(game, board.bucketCount);

    const refToId = (ref) => (ref ? `${ref.source}:${ref.index}` : '');
    const idToRef = (id) => {
        if (!id || typeof id !== 'string') return null;
        const [source, idxStr] = id.split(':');
        const index = Number(idxStr);
        if ((source !== 'vault' && source !== 'mag') || !Number.isInteger(index) || index < 0) return null;
        return { source, index };
    };

    const root = document.createElement('div');
    root.id = 'plinko-fusion-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '炼金倍率熔炉');
    audio.startWorkshopAmbience?.('furnace');

    const session = {
        game,
        context,
        vault,
        options,
        invoker,
        root,
        talents,
        seed,
        board,
        baseBuckets,
        fever: createPlinkoFeverState(initialFever),
        feverTriggerCount: 0,
        feverDropsCount: 0,
        feverPeakBonus: initialFever.totalBonusApplied || 0,
        feverCursorAccum: 0,
        feverIgnitionTimer: initialFever.active ? 1.15 : 0,
        feverWarmupTimer: 0,
        feverWarmupTotal: PLINKO_FEVER_IGNITION_DELAY_SEC,
        feverFeedPulses: [],
        feverTrailSlots: [],
        primary: pair.primary,
        donor: pair.donor,
        selectedDonorIds: new Set([refToId(pair.donor)]),
        committedDonorRefs: [],
        committedDonorRecipes: [],
        pickerTab: pair.defaultTab, // 'vault' | 'mag'（库存优先）
        pickingSlot: 'donor', // 点击哪个炉膛，下方点选即填哪个炉膛
        bias: 0,
        liveTilt: 0,          // 当前 3D 物理倾台平滑值 ∈ [-1, 1]
        targetTilt: 0,        // 目标倾台值（触控滑条 / 按住左右 / 陀螺仪 / 键盘）
        gyroEnabled: false,
        gyroTilt: 0,
        manualTilt: 0,
        isManualDragging: false,
        keyTilt: 0,
        state: 'picking',     // 'picking' | 'dissolving' | 'dropping' | 'evolving' | 'settled'
        viewMode: 'fusion',   // 'fusion' | 'refine'
        refineState: { targetIdx: -1, recipeId: '', lastOutcome: null },
        dissolveTimer: 0,
        dissolveDuration: 0.48,
        evoTimer: 0,
        evoDuration: 1.35,
        evoPlan: null,
        evoChargePlayed: false,
        evoBurstPlayed: false,
        evoShowcaseActive: false,
        evoZeroGain: false,
        evoOrbs: [],
        beforeRecipe: null,
        pendingMarbles: [],
        completedDrops: [],
        simulation: null,
        balls: [],
        infusionBeams: [],    // 从倍率槽飞向顶部主弹槽的能量流光
        particles: [],
        floatTexts: [],
        shockwaves: [],
        pegFlashes: new Map(),
        railFlashes: new Map(),
        bucketFlashes: new Map(),
        liveGains: {},
        landedCount: 0,
        rafId: null,
        lastTs: 0,
        dropElapsed: 0,
        nextSpawnIndex: 0,
        pause: null,
        cleanupTilt: null,
    };

    // [v11.0-M1] 挂载至 document.body 独占完整 100dvh 视口，彻底解决 375×667 下被 #game-container 裁切上下空间的问题
    const container = document.body;
    root.innerHTML = `
        <div class="pf-shell">
            <div class="pf-topbar">
                <div class="pf-title-group">
                    <div class="pf-title">
                        <span>🔥 炼金倍率熔炉</span>
                        <span class="pf-ev-badge" data-pf="ev"></span>
                        <span class="pf-ev-badge pf-fever-chip" data-pf="pity-chip"></span>
                    </div>
                    <div class="pf-subtitle" data-pf="sub">主 + 多副 ➜ 12槽 · ×0~×3</div>
                </div>
                <div class="pf-top-actions">
                    <button type="button" class="pf-mini-btn" data-pf="codex" aria-label="查看倍率熔炉图鉴说明" title="图鉴说明">📖</button>
                    <button type="button" class="pf-mini-btn pf-refine-toggle-btn" data-pf="refine-toggle" hidden style="display:none;">⚗️ 精炼</button>
                    <button type="button" class="pf-mini-btn" data-pf="cancel">返回</button>
                </div>
            </div>

            <!-- [Ver 15.1] 双通道 Fever 狂热进度条（实心持久 + 半透明临时叠加，0..10 刻度 + 巡游游标指示器） -->
            <div class="pf-fever-meter" data-pf="fever-meter" data-fever-active="0">
                <span class="pf-fever-label" data-pf="fever-label">🔥 狂热</span>
                <div class="pf-fever-track" data-pf="fever-track" role="progressbar" aria-label="炼金狂热值" aria-valuemin="0" aria-valuemax="${PLINKO_FEVER_THRESHOLD}" aria-valuenow="0">
                    <div class="pf-fever-fill-persistent" data-pf="fever-fill-persistent" style="width:0%"></div>
                    <div class="pf-fever-fill-temp" data-pf="fever-fill-temp" style="left:0%;width:0%"></div>
                    <div class="pf-fever-ticks" aria-hidden="true">
                        <span></span><span></span><span></span><span></span><span></span>
                        <span></span><span></span><span></span><span></span>
                    </div>
                    <div class="pf-fever-cursor-badge" data-pf="fever-cursor" data-slot="0" data-dir="1" data-bonus-total="0" data-slot-cap="${PLINKO_FEVER_SLOT_CAP}" hidden>
                        <span data-pf="fever-cursor-text">▶ +1</span>
                    </div>
                </div>
                <span class="pf-fever-readout" data-pf="fever-readout">0/${PLINKO_FEVER_THRESHOLD}</span>
            </div>

            <!-- 顶部双炼金炉膛：主弹（金框强化） ⟵+ 素材弹珠（紫框多选拆解） -->
            <div class="pf-altar-row" data-pf="altar"></div>

            <!-- 弹匣快速指派条（picking 阶段多选素材弹珠；演出阶段显示拆解出的彩色元素弹珠队列） -->
            <div class="pf-tray-bar" data-pf="tray"></div>

            <!-- 中部独立深曜石 11 行 12 槽物理倍率弹珠机 3D 倾台舞台 + 合成进化对比板 -->
            <div class="pf-stage-wrap pf-board-stage" data-pf="stage">
                <div class="pf-board-3d" data-pf="cabinet">
                    <canvas id="plinko-fusion-canvas"></canvas>
                    <div class="pf-glass-sheen" data-pf="sheen"></div>
                </div>
                <div class="pf-evo-panel" data-pf="evo-panel" hidden></div>
            </div>

            <!-- 内联「⚗️ 精炼专精 · 溢层化词条」快捷工作台（picking 阶段可从顶栏一键切换） -->
            <div class="pf-refine-view" data-pf="refine-view" hidden style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:6px;overflow:hidden;"></div>

            <!-- 3D 倾台操控栏：触控/滑条水平仪 + 陀螺仪体感开关 -->
            <div class="pf-tilt-dock" data-pf="tilt-dock">
                <button type="button" class="pf-tilt-btn" data-pf-tilt-btn="-1" aria-label="向左倾斜">◀</button>
                <div class="pf-tilt-track" data-pf="tilt-track" role="slider" aria-label="左右倾台操控" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
                    <div class="pf-tilt-center-mark"></div>
                    <div class="pf-tilt-fill" data-pf="tilt-fill"></div>
                    <div class="pf-tilt-bubble" data-pf="tilt-bubble"></div>
                    <span class="pf-tilt-readout" data-pf="tilt-readout">左右滑动/倾斜操控 · 0°</span>
                </div>
                <button type="button" class="pf-tilt-btn" data-pf-tilt-btn="1" aria-label="向右倾斜">▶</button>
                <button type="button" class="pf-gyro-btn" data-pf="gyro-btn" title="开启手机重力感应倾台">📱体感</button>
            </div>
            <div class="pf-tally-box" data-pf="tally"></div>

            <div class="pf-fragment-tools" data-pf="supplies">
                <button type="button" class="forge-spend" data-paid="heat"></button>
                <button type="button" class="forge-spend" data-paid="floor"></button>
                <button type="button" class="forge-spend" data-paid="catalyst"></button>
            </div>
            <div class="pf-footer-actions" data-pf="footer">
                <button type="button" class="pf-btn-primary" data-pf="action">🔥 投珠熔炼</button>
            </div>
        </div>
    `;

    const els = {
        ev: root.querySelector('[data-pf="ev"]'),
        pityChip: root.querySelector('[data-pf="pity-chip"]'),
        feverMeter: root.querySelector('[data-pf="fever-meter"]'),
        feverLabel: root.querySelector('[data-pf="fever-label"]'),
        feverTrack: root.querySelector('[data-pf="fever-track"]'),
        feverFillPersistent: root.querySelector('[data-pf="fever-fill-persistent"]'),
        feverFillTemp: root.querySelector('[data-pf="fever-fill-temp"]'),
        feverCursor: root.querySelector('[data-pf="fever-cursor"]'),
        feverCursorText: root.querySelector('[data-pf="fever-cursor-text"]'),
        feverReadout: root.querySelector('[data-pf="fever-readout"]'),
        sub: root.querySelector('[data-pf="sub"]'),
        codex: root.querySelector('[data-pf="codex"]'),
        refineToggle: root.querySelector('[data-pf="refine-toggle"]'),
        cancel: root.querySelector('[data-pf="cancel"]'),
        altar: root.querySelector('[data-pf="altar"]'),
        tray: root.querySelector('[data-pf="tray"]'),
        stage: root.querySelector('[data-pf="stage"]'),
        cabinet: root.querySelector('[data-pf="cabinet"]'),
        sheen: root.querySelector('[data-pf="sheen"]'),
        evoPanel: root.querySelector('[data-pf="evo-panel"]'),
        refineView: root.querySelector('[data-pf="refine-view"]'),
        canvas: root.querySelector('#plinko-fusion-canvas'),
        tiltDock: root.querySelector('[data-pf="tilt-dock"]'),
        tiltTrack: root.querySelector('[data-pf="tilt-track"]'),
        tiltFill: root.querySelector('[data-pf="tilt-fill"]'),
        tiltBubble: root.querySelector('[data-pf="tilt-bubble"]'),
        tiltReadout: root.querySelector('[data-pf="tilt-readout"]'),
        gyroBtn: root.querySelector('[data-pf="gyro-btn"]'),
        tally: root.querySelector('[data-pf="tally"]'),
        footer: root.querySelector('[data-pf="footer"]'),
        action: root.querySelector('[data-pf="action"]'),
    };
    session.els = els;

    // G3 门禁：阻断浮层内一切指针/鼠标/触控事件向底层画布或 window 冒泡
    const stopOverlayLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopOverlayLeak, { passive: true });
    });

    const syncTargetTilt = () => {
        if (session.isManualDragging || session.keyTilt !== 0) {
            session.targetTilt = Math.max(-1, Math.min(1, session.isManualDragging ? session.manualTilt : session.keyTilt));
        } else if (session.gyroEnabled) {
            session.targetTilt = Math.max(-1, Math.min(1, session.gyroTilt));
        } else {
            session.targetTilt = 0;
        }
    };

    const setTrackTiltFromClientX = (clientX) => {
        const rect = els.tiltTrack.getBoundingClientRect();
        if (!rect.width) return;
        const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
        session.manualTilt = Math.max(-1, Math.min(1, norm));
        session.isManualDragging = true;
        syncTargetTilt();
    };

    // 水平仪滑条拖动操控
    let trackPointerId = null;
    els.tiltTrack.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        trackPointerId = e.pointerId;
        els.tiltTrack.setPointerCapture?.(e.pointerId);
        setTrackTiltFromClientX(e.clientX);
    });
    els.tiltTrack.addEventListener('pointermove', (e) => {
        if (trackPointerId !== e.pointerId) return;
        setTrackTiltFromClientX(e.clientX);
    });
    const endTrackDrag = (e) => {
        if (trackPointerId !== null && e.pointerId !== undefined && e.pointerId !== trackPointerId) return;
        trackPointerId = null;
        session.isManualDragging = false;
        session.manualTilt = 0;
        syncTargetTilt();
    };
    els.tiltTrack.addEventListener('pointerup', endTrackDrag);
    els.tiltTrack.addEventListener('pointercancel', endTrackDrag);

    // 直接在倍率台画布上左右拖动也能倾斜台面
    let boardDragStartX = null;
    let boardPointerId = null;
    els.stage.addEventListener('pointerdown', (e) => {
        boardPointerId = e.pointerId;
        boardDragStartX = e.clientX;
        els.stage.setPointerCapture?.(e.pointerId);
    });
    els.stage.addEventListener('pointermove', (e) => {
        if (boardPointerId !== e.pointerId || boardDragStartX === null) return;
        const dx = e.clientX - boardDragStartX;
        if (Math.abs(dx) > 4) {
            session.manualTilt = Math.max(-1, Math.min(1, dx / 95));
            session.isManualDragging = true;
            syncTargetTilt();
        }
    });
    const endBoardDrag = (e) => {
        if (boardPointerId !== null && e.pointerId !== undefined && e.pointerId !== boardPointerId) return;
        boardPointerId = null;
        boardDragStartX = null;
        session.isManualDragging = false;
        session.manualTilt = 0;
        syncTargetTilt();
    };
    els.stage.addEventListener('pointerup', endBoardDrag);
    els.stage.addEventListener('pointercancel', endBoardDrag);

    // 左右按住倾台键
    root.querySelectorAll('[data-pf-tilt-btn]').forEach(btn => {
        const dir = Number(btn.dataset.pfTiltBtn) || 0;
        const holdStart = (e) => {
            e.preventDefault();
            session.manualTilt = dir;
            session.isManualDragging = true;
            btn.classList.add('is-held');
            syncTargetTilt();
        };
        const holdEnd = () => {
            session.isManualDragging = false;
            session.manualTilt = 0;
            btn.classList.remove('is-held');
            syncTargetTilt();
        };
        btn.addEventListener('pointerdown', holdStart);
        btn.addEventListener('pointerup', holdEnd);
        btn.addEventListener('pointerleave', holdEnd);
        btn.addEventListener('pointercancel', holdEnd);
    });

    // 真机陀螺仪重力感应监听（含 iOS 13+ 显式授权）
    const onDeviceOrientation = (e) => {
        if (!session.gyroEnabled) return;
        const gamma = Number(e?.gamma);
        if (!Number.isFinite(gamma)) return;
        const maxDeg = 28;
        const clamped = Math.max(-maxDeg, Math.min(maxDeg, gamma));
        session.gyroTilt = Math.abs(clamped) < 2.5 ? 0 : clamped / maxDeg;
        syncTargetTilt();
    };
    window.addEventListener('deviceorientation', onDeviceOrientation);

    // 如果全局陀螺仪已启用，默认自动联动体感
    if (game?.boardTilt?.enabled) {
        session.gyroEnabled = true;
        els.gyroBtn.classList.add('is-active');
    }
    els.gyroBtn.addEventListener('click', async () => {
        if (session.gyroEnabled) {
            session.gyroEnabled = false;
            session.gyroTilt = 0;
            els.gyroBtn.classList.remove('is-active');
            syncTargetTilt();
            showToast('已关闭重力感应（仍可拖动滑条倾台）');
            return;
        }
        try {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                const perm = await DeviceOrientationEvent.requestPermission();
                if (perm !== 'granted') {
                    showToast('未授予陀螺仪权限，请拖动滑条倾台');
                    return;
                }
            }
            session.gyroEnabled = true;
            if (game?.boardTilt) game.boardTilt.enabled = true;
            els.gyroBtn.classList.add('is-active');
            showToast('📱 重力感应倾台已开启：左右倾斜手机操控弹珠！');
        } catch {
            showToast('当前设备不支持陀螺仪，请拖动滑条倾台');
        }
    });

    // PC 键盘 A/D / ←→ 倾台操控
    const keysDown = new Set();
    const updateKeyTilt = () => {
        const left = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
        const right = keysDown.has('ArrowRight') || keysDown.has('KeyD');
        session.keyTilt = (right ? 1 : 0) - (left ? 1 : 0);
        syncTargetTilt();
    };
    const onKeyDown = (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
            keysDown.add(e.code);
            updateKeyTilt();
        }
    };
    const onKeyUp = (e) => {
        if (keysDown.delete(e.code)) updateKeyTilt();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    session.cleanupTilt = () => {
        window.removeEventListener('deviceorientation', onDeviceOrientation);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
    };

    const getRecipeByRef = (ref) => {
        if (!ref) return null;
        if (ref.source === 'vault') return session.vault[ref.index] || null;
        return context.slots[ref.index]?.recipe || null;
    };

    const isDonorRefEligible = (ref) => {
        if (!ref || sameRef(ref, session.primary)) return false;
        const roundNow = game.round || 1;
        if (ref.source === 'mag') {
            const slot = context.slots?.[ref.index];
            if (!slot || !slot.recipe || slot.reason) return false;
            return !isRefinedThisRound(slot.recipe, roundNow);
        }
        const rec = session.vault?.[ref.index];
        return !!rec && !isRefinedThisRound(rec, roundNow);
    };

    const getSelectedDonorRefs = () => {
        if (session.state !== 'picking' && session.committedDonorRefs.length > 0) {
            return session.committedDonorRefs;
        }
        const refs = [];
        for (const id of Array.from(session.selectedDonorIds)) {
            const ref = idToRef(id);
            if (!isDonorRefEligible(ref)) {
                session.selectedDonorIds.delete(id);
                continue;
            }
            refs.push(ref);
        }
        session.donor = refs[0] || null;
        return refs;
    };

    const getSelectedDonorRecipes = () => {
        if (session.state !== 'picking' && session.committedDonorRecipes.length > 0) {
            return session.committedDonorRecipes;
        }
        return getSelectedDonorRefs().map(getRecipeByRef).filter(Boolean);
    };

    const getAvailableDonorRefs = (tab = null) => {
        const list = [];
        if (tab === null || tab === 'vault') {
            session.vault.forEach((_rec, idx) => {
                const ref = { source: 'vault', index: idx };
                if (isDonorRefEligible(ref)) list.push(ref);
            });
        }
        if (tab === null || tab === 'mag') {
            (context.slots || []).forEach((_slot, idx) => {
                const ref = { source: 'mag', index: idx };
                if (isDonorRefEligible(ref)) list.push(ref);
            });
        }
        return list;
    };

    const formatFeverNum = (n) => {
        const v = Math.max(0, Number(n) || 0);
        if (Math.abs(v - Math.round(v)) < 0.05) return String(Math.round(v));
        return v.toFixed(1);
    };

    // [Ver 16.9] Fever 满条触发瞬间的 220ms 硬阶梯断帧高亮：只叠一次类，绝不叠加弥散模糊
    let feverBurstTimer = 0;
    const pulseFeverBurst = () => {
        if (!els.feverMeter) return;
        if (feverBurstTimer) {
            clearTimeout(feverBurstTimer);
            feverBurstTimer = 0;
        }
        els.feverMeter.classList.remove('is-fever-burst');
        // 强制回流让连续触发也能重放同一段断帧动画
        void els.feverMeter.offsetWidth;
        els.feverMeter.classList.add('is-fever-burst');
        feverBurstTimer = setTimeout(() => {
            feverBurstTimer = 0;
            els.feverMeter?.classList.remove('is-fever-burst');
        }, 220);
    };

    const renderFeverMeter = () => {
        const f = session.fever || createPlinkoFeverState({ bucketCount: board.bucketCount });
        const threshold = Math.max(1, Number(f.threshold) || PLINKO_FEVER_THRESHOLD);
        const persistPct = Math.min(100, (f.persistentFever / threshold) * 100);
        const tempPct = Math.min(100 - persistPct, (f.temporaryFever / threshold) * 100);
        const active = !!f.active;

        if (els.feverMeter) {
            els.feverMeter.dataset.feverActive = active ? '1' : '0';
            els.feverMeter.dataset.persistent = formatFeverNum(f.persistentFever);
            els.feverMeter.dataset.temporary = formatFeverNum(f.temporaryFever);
            els.feverMeter.dataset.total = formatFeverNum(f.totalFever);
            els.feverMeter.classList.toggle('is-fever-active', active);
            els.feverMeter.title = active
                ? `🔥 狂热激活 · 保底≥×1：全槽保底抬升，加成游标来回 +1（单槽封顶 ×${PLINKO_FEVER_SLOT_CAP}，累计 +${f.totalBonusApplied}/${PLINKO_FEVER_TOTAL_BONUS_CAP}）`
                : `狂热 FEVER ${formatFeverNum(f.totalFever)}/${threshold}：落空 持久+1（熔炉结束不清空）+ 临时+1（投珠时 0.5/秒 衰减），满 ${threshold} 触发`;
        }
        if (els.feverTrack) {
            els.feverTrack.setAttribute('aria-valuenow', String(Math.min(threshold, Math.round(f.totalFever * 10) / 10)));
        }
        if (els.feverFillPersistent) {
            els.feverFillPersistent.style.width = `${(active ? 100 : persistPct).toFixed(1)}%`;
        }
        if (els.feverFillTemp) {
            els.feverFillTemp.style.left = `${(active ? 100 : persistPct).toFixed(1)}%`;
            els.feverFillTemp.style.width = `${(active ? 0 : tempPct).toFixed(1)}%`;
        }
        if (els.feverLabel) {
            // 统一口径：未满一律「狂热 FEVER」，满条一律「狂热激活 · 保底≥×1」
            els.feverLabel.textContent = active ? '🔥 狂热激活 · 保底≥×1' : '🔥 狂热 FEVER';
        }
        if (els.feverReadout) {
            if (active) {
                els.feverReadout.textContent = `+${f.totalBonusApplied}/${PLINKO_FEVER_TOTAL_BONUS_CAP}`;
            } else if (f.temporaryFever > 0.05) {
                els.feverReadout.textContent = `${formatFeverNum(f.persistentFever)}+${formatFeverNum(f.temporaryFever)}/${threshold}`;
            } else {
                els.feverReadout.textContent = `${formatFeverNum(f.persistentFever)}/${threshold}`;
            }
        }
        if (els.feverCursor) {
            els.feverCursor.hidden = !active;
            els.feverCursor.dataset.slot = String(f.cursorIndex);
            els.feverCursor.dataset.dir = String(f.cursorDir);
            els.feverCursor.dataset.bonusTotal = String(f.totalBonusApplied);
            if (active) {
                const denom = Math.max(1, (board.bucketCount || 12) - 1);
                const norm = Math.max(0, Math.min(1, f.cursorIndex / denom));
                const pct = 8 + norm * 84;
                els.feverCursor.style.left = `${pct.toFixed(1)}%`;
                if (els.feverCursorText) {
                    const arrow = f.cursorDir >= 0 ? '▶' : '◀';
                    const slotMult = board.buckets[f.cursorIndex] ?? 1;
                    els.feverCursorText.textContent = `${arrow} #${f.cursorIndex + 1} ×${slotMult}`;
                }
            }
        }
        if (els.pityChip) {
            if (active) {
                els.pityChip.textContent = `🔥 狂热激活`;
                els.pityChip.classList.add('is-fever');
                els.pityChip.title = `🔥 狂热激活 · 保底≥×1：全槽抬升，加成游标来回 +1（单槽封顶 ×${PLINKO_FEVER_SLOT_CAP}）`;
            } else {
                els.pityChip.textContent = `🔥 狂热 ${formatFeverNum(f.totalFever)}/${threshold}`;
                els.pityChip.classList.remove('is-fever');
                els.pityChip.title = `狂热 FEVER ${formatFeverNum(f.persistentFever)}+${formatFeverNum(f.temporaryFever)}/${threshold}（落空各 +1，满 ${threshold} 触发）`;
            }
        }
    };

    const syncBoardFeverState = ({ triggerEffects = false, W = 0, H = 0 } = {}) => {
        const feverBoard = applyPlinkoFeverToBoard(session.baseBuckets, session.fever, game);
        board.buckets = feverBoard.buckets;
        board.feverActive = feverBoard.active;
        board.feverLiftedIndices = feverBoard.liftedIndices;
        board.feverBoostedIndices = feverBoard.boostedIndices;
        board.feverSlotBonuses = feverBoard.slotBonuses;
        board.feverCursorIndex = feverBoard.cursorIndex;
        board.feverCursorDir = feverBoard.cursorDir;
        board.feverTotalBonus = feverBoard.totalBonusApplied;
        // 兼容字段
        board.pityActive = feverBoard.active;
        board.pityIndices = feverBoard.liftedIndices;

        root.classList.toggle('is-fever', feverBoard.active);
        els.cabinet?.classList.toggle('is-fever', feverBoard.active);

        if (triggerEffects && feverBoard.active) {
            session.feverIgnitionTimer = 1.75;
            audio.playPlinkoFeverStart?.();
            pulseFeverBurst();
            pulseHaptic([16, 16, 26, 16, 32]);
            if (W > 0 && H > 0) {
                for (const idx of feverBoard.liftedIndices) {
                    const r = getBucketRect(idx, W, H);
                    session.bucketFlashes.set(idx, 1.0);
                    session.shockwaves.push({ x: r.cx, y: r.y + r.h * 0.4, r: 6, maxR: 34, color: '#fde047', life: 1.0 });
                    spawnParticles(r.cx, r.y + 4, '#e879f9', 7, 2.4);
                    spawnParticles(r.cx, r.y + 4, '#fde047', 5, 2.0);
                }
                session.shockwaves.push({ x: W * 0.5, y: H * 0.56, r: 12, maxR: Math.max(W, H) * 0.52, color: '#e879f9', life: 1.0 });
                session.shockwaves.push({ x: W * 0.5, y: H * 0.56, r: 6, maxR: Math.max(W, H) * 0.40, color: '#fde047', life: 1.0 });
                session.floatTexts.push({
                    x: W * 0.5,
                    y: H * 0.66,
                    text: '🔥 狂热激活 · 保底≥×1',
                    color: '#fef08a',
                    life: 1.55,
                    scale: 1.24,
                });
            }
        }
        renderFeverMeter();
        return feverBoard;
    };

    const advanceFeverCursorStep = (W = 0, H = 0, emitEffects = true) => {
        if (!session.fever?.active) return null;
        session.fever = tickPlinkoFeverCursor(session.fever, session.baseBuckets);
        if (session.fever.totalBonusApplied > session.feverPeakBonus) {
            session.feverPeakBonus = session.fever.totalBonusApplied;
        }
        syncBoardFeverState();
        const ev = session.fever.lastTickEvent;
        if (emitEffects && ev) {
            session.feverTrailSlots.push({ slot: ev.slotIndex, life: 1.0 });
            if (session.feverTrailSlots.length > 6) session.feverTrailSlots.shift();
            audio.playPlinkoFeverTick?.(ev.slotIndex, board.bucketCount);
            if (ev.applied) {
                audio.playPlinkoFeverBonus?.(ev.slotIndex, ev.nextMult, board.bucketCount);
                session.bucketFlashes.set(ev.slotIndex, 0.92);
                if (W > 0 && H > 0) {
                    const r = getBucketRect(ev.slotIndex, W, H);
                    const isMax = ev.nextMult >= PLINKO_FEVER_SLOT_CAP;
                    spawnParticles(r.cx, r.y + 4, isMax ? '#fde047' : '#e879f9', isMax ? 10 : 6, 2.3);
                    session.shockwaves.push({ x: r.cx, y: r.y + 6, r: 4, maxR: isMax ? 30 : 22, color: isMax ? '#fde047' : '#e879f9', life: 0.85 });
                    session.floatTexts.push({
                        x: r.cx,
                        y: r.y - 10,
                        text: isMax ? '+1 MAX!' : '+1',
                        color: '#fef08a',
                        life: 0.92,
                        scale: isMax ? 1.12 : 1.0,
                    });
                }
            }
        }
        return ev;
    };

    const getPegPos = (row, col, W, H) => {
        const layout = getPlinkoLayout(W, H);
        const y = layout.topY + row * layout.rowH;
        const rowWidth = row * layout.colSpacing;
        const x = W / 2 - rowWidth / 2 + col * layout.colSpacing;
        return { x, y, colSpacing: layout.colSpacing, rowH: layout.rowH, topY: layout.topY, botY: layout.botY };
    };

    const getBucketRect = (bucketIdx, W, H) => {
        const layout = getPlinkoLayout(W, H);
        return {
            x: layout.startX + bucketIdx * layout.colSpacing + 1.2,
            y: layout.bucketTopY,
            w: layout.colSpacing - 2.4,
            h: layout.bucketH,
            cx: layout.startX + (bucketIdx + 0.5) * layout.colSpacing,
        };
    };

    const syncCanvasSize = () => {
        // 使用 clientWidth/clientHeight 避免 3D rotateY 投影导致 getBoundingClientRect 宽度抖动
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(260, Math.round(els.canvas.clientWidth || 350));
        const h = Math.max(200, Math.round(els.canvas.clientHeight || 280));
        if (els.canvas.width !== Math.round(w * dpr) || els.canvas.height !== Math.round(h * dpr)) {
            els.canvas.width = Math.round(w * dpr);
            els.canvas.height = Math.round(h * dpr);
        }
        return { W: w, H: h, dpr };
    };

    const pulseMainSocket = () => {
        const mainEl = els.altar.querySelector('.pf-socket-main');
        if (!mainEl) return;
        mainEl.classList.remove('is-pulsing');
        void mainEl.offsetWidth;
        mainEl.classList.add('is-pulsing');
    };

    const renderAltarSockets = () => {
        const isPicking = session.state === 'picking';
        els.cancel.disabled = session.state === 'dissolving' || session.state === 'dropping' || session.state === 'evolving';

        const basePrimary = getRecipeByRef(session.primary);
        const donorRefs = getSelectedDonorRefs();
        const donorRecipes = getSelectedDonorRecipes();
        const firstDonorRef = donorRefs[0] || null;
        const firstDonorRecipe = donorRecipes[0] || null;

        // 实时合成中的主弹展示（累加已入槽的 liveGains；进化中/结算后展示最终 product）
        let displayPrimary = basePrimary;
        if ((session.state === 'settled' || (session.state === 'evolving' && session.evoBurstPlayed)) && session.simulation?.product) {
            displayPrimary = session.simulation.product;
        } else if ((session.state === 'dropping' || session.state === 'evolving') && basePrimary) {
            displayPrimary = { ...basePrimary };
            for (const [k, v] of Object.entries(session.liveGains)) {
                displayPrimary[k] = (Number(displayPrimary[k]) || 0) + v;
                if (k === 'laser') displayPrimary.isLaser = true;
            }
        }

        const marbles = session.state === 'picking'
            ? dissolveDonorsToMarbles(donorRecipes, talents)
            : (session.pendingMarbles || []);
        const donorSummary = summarizeMarbles(marbles);
        const donorSpent = session.state === 'dropping' || session.state === 'evolving' || session.state === 'settled';
        const pOriginTag = session.primary.source === 'vault' ? `库存#${session.primary.index + 1}` : `出战#${session.primary.index + 1}`;

        const primaryCardHtml = BulletCard.renderBulletCardHtml(displayPrimary, {
            index: session.primary.index,
            compact: true,
            round: game?.round,
            role: 'primary',
            selected: false,
            badgeText: session.state === 'settled' ? '锻成主弹' : `👑 主弹·${pOriginTag}`,
            showInfoBtn: true,
            infoBtnAttrs: 'data-pf-info="primary"',
            extraClass: `pf-socket-main ${session.state === 'settled' ? 'is-forged' : ''}`,
            tokenSize: 34,
        });

        let donorCardHtml = '';
        if (donorSpent) {
            const vaultUsed = donorRefs.filter(r => r.source === 'vault').length;
            const magUsed = donorRefs.filter(r => r.source === 'mag').length;
            const dImg = getRecipeSpriteDataUrl(firstDonorRecipe, 26);
            const spentTag = donorRefs.length > 1
                ? `已投入 ×${donorRefs.length} 弹`
                : (vaultUsed > 0 ? '库存已拆解 · 不占弹匣' : '已拆解 · 补纯净胚珠');
            const spentName = donorRefs.length > 1
                ? `批量拆解 ${marbles.length} 珠`
                : (vaultUsed > 0 ? '已出库消耗' : '纯净胚珠');
            const spentSub = donorRefs.length > 1
                ? `${vaultUsed > 0 ? `库存×${vaultUsed}` : ''}${vaultUsed > 0 && magUsed > 0 ? ' · ' : ''}${magUsed > 0 ? `出战×${magUsed}` : ''}`
                : (vaultUsed > 0 ? '现役 3 槽完好' : '维持 3 槽弹匣');
            donorCardHtml = `<div class="vbc-card is-compact is-donor pf-socket-donor is-consumed" tabindex="-1">
                    <div class="vbc-corner-bar">
                        <div class="vbc-corner-left"><span class="vbc-role-tag">${spentTag}</span></div>
                        <div class="vbc-corner-right"><span class="vbc-tier-pill">已入炉</span></div>
                    </div>
                    <div class="vbc-top-row">
                        <span class="vbc-token-frame"><img src="${dImg}" alt="" class="vbc-token-img" style="opacity:0.42;filter:grayscale(0.6);" /></span>
                        <div class="vbc-head-right">
                            <div class="vbc-name-line"><span class="vbc-name">${spentName}</span></div>
                            <div class="vbc-stats-inline"><span class="vbc-stat-sub">${spentSub}</span></div>
                        </div>
                    </div>
                </div>`;
        } else {
            const donorChipsHtml = donorRefs.map((ref, idx) => {
                const rec = donorRecipes[idx];
                const id = refToId(ref);
                const dImg = getRecipeSpriteDataUrl(rec, 18);
                const dTag = ref.source === 'vault' ? `库${ref.index + 1}` : `槽${ref.index + 1}`;
                return `<span class="pf-donor-chip">
                    <img src="${dImg}" alt="" class="pf-mag-sprite" style="width:14px;height:14px;" />
                    <span>${dTag}</span>
                    ${isPicking ? `<button type="button" class="pf-donor-chip-x" data-pf-remove-donor="${id}" title="移出副弹 ${dTag}" aria-label="移出副弹 ${dTag}">✕</button>` : ''}
                </span>`;
            }).join('');
            const mergedAttrIcons = donorSummary.groups.slice(0, 5).map(g => {
                const url = getElementalMarbleDataUrl(g.key, false);
                const am = getAttrMeta(g.key);
                return `<span class="pf-orb-count" style="color:${am.color};font-size:10px;"><img src="${url}" alt="" class="pf-micro-orb"/>×${g.weight}</span>`;
            }).join('');
            const donorLocked = getDonorsNonExtractableSummary(donorRecipes);
            const donorLockedNote = donorLocked.length > 0
                ? `<div class="pf-donor-locked-note">🔒 ${donorLocked.map(s => s.label).join('、')} 不可拆出（请设为主弹保留）</div>`
                : '';
            donorCardHtml = `<div class="vbc-card is-compact is-donor ${donorRefs.length === 0 ? 'vbc-empty' : ''} pf-socket-donor">
                    <div class="vbc-corner-bar">
                        <div class="vbc-corner-left"><span class="vbc-role-tag">⚗️ 副弹熔解区</span></div>
                        <div class="vbc-corner-right"><span class="vbc-ctx-pill is-locked">已选 ${donorRefs.length} · 拆${marbles.length}珠</span></div>
                    </div>
                    ${donorRefs.length > 0
                        ? `<div class="pf-donor-chip-list">${donorChipsHtml}</div>
                           ${mergedAttrIcons ? `<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding-top:2px;border-top:1px solid rgba(148,163,184,0.16);">${mergedAttrIcons}</div>` : ''}
                           ${donorLockedNote}`
                        : `<div class="pf-donor-empty-hint">已选 0 颗 · 点下方 [+副弹] 加入</div>`}
                </div>`;
        }

        const effMap = getRecipeStarEfficiencies(displayPrimary || {}, game?.round || 1);
        const effBadge = (label, eff) => {
            const pct = Math.round((eff || 0) * 100);
            const cls = pct >= 80 ? 'is-high' : (pct >= 40 ? 'is-mid' : 'is-low');
            return `<span class="pf-eff-pill ${cls}" title="当前星级转换效率 ${pct}%">${label}${pct}%</span>`;
        };
        const effStripHtml = `<div class="pf-eff-strip">${effBadge('火', effMap.firepower.efficiency)}${effBadge('弹', effMap.ballistics.efficiency)}${effBadge('元', effMap.elements.efficiency)}</div>`;

        els.altar.innerHTML = `
            <div style="min-width:0;display:flex;flex-direction:column;">
                ${primaryCardHtml}
                ${effStripHtml}
            </div>

            <div class="pf-altar-mid">
                <span class="pf-flow-arrow">⟵</span>
                <button type="button" class="pf-swap-circle" data-pf="swap" ${isPicking && donorRefs.length > 0 ? '' : 'disabled'} title="互换主弹与素材弹">⇄</button>
            </div>

            ${donorCardHtml}
        `;

        els.altar.querySelectorAll('[data-pf-info]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const r = btn.dataset.pfInfo === 'donor' ? firstDonorRecipe : displayPrimary;
                if (r && typeof BulletCard.openBulletAnatomyModal === 'function') {
                    BulletCard.openBulletAnatomyModal(game, r);
                }
            });
        });

        if (isPicking) {
            els.altar.querySelectorAll('[data-pf-remove-donor]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const id = btn.dataset.pfRemoveDonor;
                    if (id && session.selectedDonorIds.has(id)) {
                        session.selectedDonorIds.delete(id);
                        session.donor = getSelectedDonorRefs()[0] || null;
                        audio.playPlinkoDonorToggle?.(false, session.selectedDonorIds.size);
                        renderAllDom();
                    }
                });
            });
            els.altar.querySelector('[data-pf="swap"]')?.addEventListener('click', () => {
                const refs = getSelectedDonorRefs();
                if (refs.length === 0) return;
                const oldPrimary = session.primary;
                const newPrimary = refs[0];
                session.selectedDonorIds.delete(refToId(newPrimary));
                session.primary = newPrimary;
                if (isDonorRefEligible(oldPrimary)) {
                    session.selectedDonorIds.add(refToId(oldPrimary));
                }
                session.donor = getSelectedDonorRefs()[0] || null;
                audio.playGachaWheelSlot('open');
                renderAllDom();
            });
        }
    };

    const renderTrayBar = () => {
        const donorRefs = getSelectedDonorRefs();
        const donorRecipes = getSelectedDonorRecipes();
        const marbles = session.state === 'picking'
            ? dissolveDonorsToMarbles(donorRecipes, talents)
            : (session.pendingMarbles || []);
        const summary = summarizeMarbles(marbles);

        if (session.state === 'picking') {
            const tabVault = session.pickerTab === 'vault';
            const currentRound = game.round || 1;
            const listItems = tabVault
                ? session.vault.map((recipe, idx) => {
                    const lockReason = getPlinkoRefineLockReason(recipe, currentRound);
                    return { ref: { source: 'vault', index: idx }, recipe, disabled: !!lockReason, lockReason, label: `库${idx + 1}` };
                })
                : context.slots.map((slot, idx) => {
                    const lockReason = slot.reason || getPlinkoRefineLockReason(slot.recipe, currentRound);
                    return { ref: { source: 'mag', index: idx }, recipe: slot.recipe, disabled: !!lockReason, lockReason, label: `槽${idx + 1}` };
                });

            const slotBtns = listItems.length > 0
                ? listItems.map((item) => {
                    const id = refToId(item.ref);
                    const isMain = sameRef(item.ref, session.primary);
                    const isDonor = session.selectedDonorIds.has(id);
                    const m = buildBulletCardModel(item.recipe, item.ref.index);
                    const imgUrl = getRecipeSpriteDataUrl(item.recipe, 20);
                    const lockedSpecials = getNonExtractableSpecialAttrs(item.recipe);
                    const lockTagHtml = !isMain && lockedSpecials.length > 0
                        ? `<span class="pf-special-lock-tag" title="特殊属性不可拆解，若想保留请设为主弹">🔒${lockedSpecials.map(s => s.label).join('/')}不可拆</span>`
                        : '';
                    const titleAttr = item.lockReason ? ` title="${item.lockReason}"` : '';
                    const actionsHtml = item.disabled
                        ? `<span class="pf-pick-lock"${titleAttr}>🔒已炼</span>`
                        : isMain
                            ? `<span class="pf-pick-main-badge">👑 当前主弹</span>`
                            : `<button type="button" class="pf-pick-btn is-set-main" data-pf-set-main-src="${item.ref.source}" data-pf-set-main-idx="${item.ref.index}">设为主弹</button>`
                              + `<button type="button" class="pf-pick-btn ${isDonor ? 'is-remove-donor' : 'is-add-donor'}" data-pf-toggle-donor-src="${item.ref.source}" data-pf-toggle-donor-idx="${item.ref.index}" aria-pressed="${isDonor ? 'true' : 'false'}">${isDonor ? '✓移出' : '+副弹'}</button>`;
                    return `<div class="pf-pick-card ${isMain ? 'is-main' : ''} ${isDonor ? 'is-donor' : ''} ${item.disabled ? 'is-disabled' : ''}"${titleAttr}>
                        <div class="pf-pick-card-head">
                            <img src="${imgUrl}" alt="" class="pf-mag-sprite" />
                            <span class="pf-mag-meta"><b>${item.label}</b> ${m.statsBadge}</span>
                        </div>
                        ${lockTagHtml}
                        <div class="pf-pick-card-actions">${actionsHtml}</div>
                    </div>`;
                }).join('')
                : '<span style="font-size:10.5px;color:#94a3b8;padding:0 6px;">库存暂无弹药，可点「出战」勾选</span>';

            const orbPreview = summary.groups.map(g => {
                const url = getElementalMarbleDataUrl(g.key, false);
                const am = getAttrMeta(g.key);
                return `<span class="pf-orb-count" style="color:${am.color};"><img src="${url}" alt="" class="pf-micro-orb"/>×${g.weight}</span>`;
            }).join('');

            els.tray.innerHTML = `
                <div class="pf-picker-row">
                    <div class="pf-src-tabs">
                        <button type="button" class="pf-src-tab ${tabVault ? 'is-active' : ''}" data-pf-tab="vault">库存(${session.vault.length})</button>
                        <button type="button" class="pf-src-tab ${!tabVault ? 'is-active' : ''}" data-pf-tab="mag">出战(${context.slots.length})</button>
                    </div>
                    <div class="pf-mag-strip pf-mag-scroll" style="display:flex;flex-wrap:nowrap;overflow-x:auto;gap:4px;">${slotBtns}</div>
                </div>
                <div class="pf-orb-strip" style="justify-content:space-between;gap:5px;">
                    <div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">
                        <span style="color:#e9d5ff;font-weight:800;font-size:10px;white-space:nowrap;" data-pf="selected-count">已选 ${donorRefs.length} 颗</span>
                        <button type="button" class="pf-src-tab" data-pf-donor-all="1">全选</button>
                        <button type="button" class="pf-src-tab" data-pf-donor-clear="1">清空</button>
                    </div>
                    <div style="display:inline-flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;justify-content:flex-end;">
                        ${orbPreview || '<span style="color:#94a3b8;font-size:10px;">×0</span>'}
                    </div>
                </div>
            `;

            els.tray.querySelectorAll('[data-pf-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    session.pickerTab = btn.dataset.pfTab === 'vault' ? 'vault' : 'mag';
                    audio.playUiClick('tap');
                    renderTrayBar();
                });
            });
            els.tray.querySelector('[data-pf-donor-all]')?.addEventListener('click', () => {
                // 优先全选当前页签下所有可用素材珠（保护另一页签；若当前页签无可用则全选全部可用）
                const tabCandidates = getAvailableDonorRefs(session.pickerTab);
                const targets = tabCandidates.length > 0 ? tabCandidates : getAvailableDonorRefs(null);
                for (const ref of targets) {
                    session.selectedDonorIds.add(refToId(ref));
                }
                session.pickingSlot = 'donor';
                session.donor = getSelectedDonorRefs()[0] || null;
                audio.playPlinkoDonorToggle?.(true, session.selectedDonorIds.size);
                renderAllDom();
            });
            els.tray.querySelector('[data-pf-donor-clear]')?.addEventListener('click', () => {
                session.selectedDonorIds.clear();
                session.donor = null;
                session.pickingSlot = 'donor';
                audio.playPlinkoDonorToggle?.(false, 0);
                renderAllDom();
            });
            els.tray.querySelectorAll('[data-pf-set-main-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const ref = { source: btn.dataset.pfSetMainSrc, index: Number(btn.dataset.pfSetMainIdx) };
                    const id = refToId(ref);
                    const rec = getRecipeByRef(ref);
                    if (ref.source === 'mag' && context.slots[ref.index]?.reason) return;
                    if (isRefinedThisRound(rec, game.round || 1)) {
                        showToast('🔒 本回合刚精炼的子弹已锁定，下回合方可投入熔炉');
                        return;
                    }
                    session.primary = ref;
                    // 自动清理原主弹/副弹冲突：新主弹若原在副弹列表中则自动移出
                    session.selectedDonorIds.delete(id);
                    session.donor = getSelectedDonorRefs()[0] || null;
                    audio.playGachaWheelSlot('open');
                    renderAllDom();
                });
            });
            els.tray.querySelectorAll('[data-pf-toggle-donor-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const ref = { source: btn.dataset.pfToggleDonorSrc, index: Number(btn.dataset.pfToggleDonorIdx) };
                    const id = refToId(ref);
                    const rec = getRecipeByRef(ref);
                    if (ref.source === 'mag' && context.slots[ref.index]?.reason) return;
                    if (isRefinedThisRound(rec, game.round || 1)) {
                        showToast('🔒 本回合刚精炼的子弹已锁定，下回合方可投入熔炉');
                        return;
                    }
                    if (sameRef(ref, session.primary)) return;
                    let addedNow = true;
                    if (session.selectedDonorIds.has(id)) {
                        session.selectedDonorIds.delete(id);
                        addedNow = false;
                    } else {
                        session.selectedDonorIds.add(id);
                        addedNow = true;
                    }
                    session.donor = getSelectedDonorRefs()[0] || null;
                    audio.playPlinkoDonorToggle?.(addedNow, session.selectedDonorIds.size);
                    renderAllDom();
                });
            });
            return;
        }

        // 演出/结算阶段：直观展示所有拆出的彩色属性珠及状态
        const orbPreview = summary.groups.map(g => {
            const url = getElementalMarbleDataUrl(g.key, false);
            const am = getAttrMeta(g.key);
            return `<span class="pf-orb-count" style="color:${am.color};"><img src="${url}" alt="" class="pf-micro-orb"/>×${g.weight}</span>`;
        }).join('');
        els.tray.innerHTML = `
            <div class="pf-orb-strip" style="justify-content:center;">
                <span style="color:#6ee7b7;font-weight:800;font-size:11px;">${
                    session.state === 'dissolving' ? `⚡ 拆解 ${donorRefs.length} 颗素材…`
                    : session.state === 'dropping' ? `⚗️ 熔炉滚落 (${session.landedCount}/${summary.totalCount})`
                    : session.state === 'evolving' ? '✨ 属性球合入主弹进化中…'
                    : '✨ 进化锻成'
                }</span>
                ${orbPreview}
            </div>
        `;
    };

    const renderMagnetRow = () => {
        const mutCount = (board.mutatedIndices || []).length;
        const tier3Pct = Math.round((Number(board.tier3Chance) || 0.1) * 100);
        els.ev.textContent = mutCount > 0
            ? `EV×${board.expectedMultiplier.toFixed(2)} · +${mutCount}`
            : `EV×${board.expectedMultiplier.toFixed(2)}`;
        renderFeverMeter();
        if (session.viewMode === 'refine' && els.sub) {
            els.sub.textContent = '⚗️ 精炼专精 · 溢层化词条';
        } else if (session.state === 'picking' && els.sub) {
            els.sub.textContent = board.feverActive
                ? `🔥 狂热激活 · 保底≥×1 · 加成游标来回 +1（封顶 ×${PLINKO_FEVER_SLOT_CAP}）`
                : (mutCount > 0
                    ? `12槽 · ×0~×3 · ✨升格×${mutCount}`
                    : `12槽 · ×0~×3 · ✨×3率 ${tier3Pct}%`);
        }
    };

    const renderRefineToggleBtn = () => {
        if (!els.refineToggle) return;
        const locked = session.state !== 'picking';
        const refineUnlocked = isRefinementFeatureUnlocked(game, context);
        if (!refineUnlocked && session.viewMode === 'refine') {
            session.viewMode = 'fusion';
        }
        const targets = collectRefinementTargets(game, context);
        const readyCount = targets.filter(t => t.hasEligible).length;

        // [Ver 17.1] 按需解锁：未满足任意浓缩门槛且尚无浓缩态时，直接隐藏入口，杜绝无效功能占位
        if (!refineUnlocked && session.viewMode !== 'refine') {
            els.refineToggle.hidden = true;
            els.refineToggle.style.display = 'none';
        } else {
            els.refineToggle.hidden = false;
            els.refineToggle.style.display = '';
            els.refineToggle.disabled = locked;
            els.refineToggle.classList.remove('is-accent');
            els.refineToggle.removeAttribute('style');
            if (session.viewMode === 'refine') {
                // 静谧石板导航返回键，绝不用炸眼大黄块抢占底部主 CTA 注意力
                els.refineToggle.textContent = '← 熔炉';
            } else if (locked) {
                els.refineToggle.textContent = '精炼';
            } else if (readyCount > 0) {
                const ticketChip = game.firstRefineTicket ? '🎫' : '';
                els.refineToggle.classList.add('is-accent');
                els.refineToggle.innerHTML = `⚗️ 精炼 · ${ticketChip}${readyCount}`;
            } else {
                els.refineToggle.textContent = '⚗️ 精炼';
            }
        }

        if (els.cancel) {
            const cancelLocked = session.state === 'dissolving' || session.state === 'dropping' || session.state === 'evolving';
            els.cancel.disabled = cancelLocked;
            els.cancel.removeAttribute('style');
        }
    };

    const syncViewModeDom = () => {
        const isRefine = session.viewMode === 'refine';
        const hideTilt = isRefine || (session.state === 'settled' && session.evoShowcaseActive);
        const toggleHide = (el, shouldHide) => {
            if (!el) return;
            el.hidden = shouldHide;
            el.style.display = shouldHide ? 'none' : '';
        };
        toggleHide(els.feverMeter, isRefine);
        toggleHide(els.altar, isRefine);
        toggleHide(els.tray, isRefine);
        toggleHide(els.stage, isRefine);
        toggleHide(els.tiltDock, hideTilt);
        toggleHide(els.tally, isRefine);
        toggleHide(els.footer, isRefine);
        if (els.refineView) {
            els.refineView.hidden = !isRefine;
            els.refineView.style.display = isRefine ? 'flex' : 'none';
        }
        renderRefineToggleBtn();
    };

    const renderRefineWorkspace = () => {
        if (!els.refineView) return;
        session.vault = ensureAmmoVault(game);
        els.refineView.innerHTML = renderRefinementWorkspaceHtml(game, session.refineState, { context });
        bindRefinementWorkspaceEvents(els.refineView, game, session.refineState, {
            context,
            standalone: !!context.standalone,
            onRefined: (res) => {
                if (res?.succeeded) {
                    audio.playRefineOutcome(true, !!res.newlyDiscovered);
                    pulseHaptic([12, 18, 22]);
                    // 同回合成功精炼后同步在熔炉选弹槽打锁，若已选中该弹则自动切换下一对合法组合
                    const roundNow = game.round || 1;
                    if (res.source === 'mag' && context.slots?.[res.index]) {
                        context.slots[res.index].reason = '本回合已精炼锁定';
                    }
                    const pLocked = isRefinedThisRound(getRecipeByRef(session.primary), roundNow);
                    for (const id of Array.from(session.selectedDonorIds)) {
                        if (!isDonorRefEligible(idToRef(id))) session.selectedDonorIds.delete(id);
                    }
                    if (pLocked || session.selectedDonorIds.size === 0) {
                        const nextPair = firstValidPair(context, ensureAmmoVault(game), roundNow);
                        if (nextPair) {
                            if (pLocked) session.primary = nextPair.primary;
                            if (session.selectedDonorIds.size === 0) {
                                session.selectedDonorIds.add(refToId(nextPair.donor));
                            }
                            session.donor = getSelectedDonorRefs()[0] || null;
                        }
                    }
                } else {
                    audio.playRefineOutcome(false, false);
                    pulseHaptic([16, 12]);
                }
            },
            onRefresh: () => {
                renderRefineWorkspace();
                renderRefineToggleBtn();
                renderMagnetRow();
            },
        });
    };

    const renderTallyAndAction = () => {
        if (session.state === 'picking') {
            const donorRefs = getSelectedDonorRefs();
            const donorRecipes = getSelectedDonorRecipes();
            const marbles = dissolveDonorsToMarbles(donorRecipes, talents);
            const summary = summarizeMarbles(marbles);
            const orbChips = summary.groups.map(g => {
                const url = getElementalMarbleDataUrl(g.key, false);
                const am = getAttrMeta(g.key);
                return `<span class="pf-orb-count" style="color:${am.color};" title="${am.name} ×${g.weight}"><img src="${url}" alt="${am.name}" class="pf-micro-orb"/>×${g.weight}</span>`;
            }).join('');
            const activeTalents = [];
            if (talents.slotWiden > 0) activeTalents.push(`扩口${talents.slotWiden}`);
            if (talents.slagSalvage > 0) activeTalents.push(`回收${talents.slagSalvage}`);
            if (talents.magnetBias > 0) activeTalents.push(`倾+${Math.round(board.magnetMaxBias * 100)}%`);
            if (talents.essenceClone > 0) activeTalents.push(`增殖${talents.essenceClone}`);
            if (talents.critOverload > 0) activeTalents.push(`过载${talents.critOverload}`);
            const feverPill = board.feverActive
                ? `<span class="pf-talent-chip" style="color:#fef08a;border-color:#fde047;">🔥 FEVER全槽≥×1</span>`
                : '';
            els.tally.innerHTML = `<div class="pf-tally-gains">${orbChips || `<span>⚪×${marbles.length}</span>`}${feverPill}${activeTalents.length ? `<span class="pf-talent-chip">✨${activeTalents.join(' · ')}</span>` : ''}</div>`;
            if (donorRefs.length === 0 || marbles.length === 0) {
                els.action.textContent = '请先勾选素材弹珠';
                els.action.disabled = true;
            } else {
                const feverSuffix = board.feverActive ? ' · 🔥狂热' : '';
                els.action.textContent = donorRefs.length > 1
                    ? `🔥 投珠熔炼（${donorRefs.length}弹 · ×${marbles.length}珠${feverSuffix}）`
                    : `🔥 投珠熔炼（×${marbles.length}${feverSuffix}）`;
                els.action.disabled = false;
            }
            return;
        }
        if (session.state === 'dissolving' || session.state === 'dropping') {
            const total = session.pendingMarbles?.length || 0;
            const gainChips = Object.entries(session.liveGains).map(([key, val]) => {
                const m = getAttrMeta(key);
                const orbUrl = getElementalMarbleDataUrl(key, false);
                return `<span class="pf-orb-count" style="color:${m.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>+${val}</span>`;
            }).join('');
            els.tally.innerHTML = `
                <span>${session.state === 'dissolving' ? '⚡ 素材拆解中…' : `已落槽 ${session.landedCount}/${total}`}</span>
                <div class="pf-tally-gains">${gainChips || '<span style="color:#cbd5e1;">微倾台面导向高倍槽</span>'}</div>
            `;
            els.action.textContent = '⚡ 瞬间物理结算';
            els.action.disabled = false;
            return;
        }
        if (session.state === 'evolving') {
            els.tally.innerHTML = `<span style="color:#fde68a;font-weight:800;">✨ 收获属性珠正在逐颗汇入主弹，触发形态进化…</span>`;
            els.action.textContent = '⏩ 直接查看进化对比';
            els.action.disabled = false;
            return;
        }

        const sim = session.simulation;
        const gainChips = Object.entries(sim.gains || {}).map(([key, val]) => {
            const m = getAttrMeta(key);
            const orbUrl = getElementalMarbleDataUrl(key, false);
            return `<span class="pf-orb-count" style="color:${m.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>+${val}</span>`;
        }).join('');
        const extras = [];
        if (sim.feverTriggerCount > 0 || sim.feverDropsCount > 0) {
            extras.push(`🔥FEVER狂热${sim.feverPeakBonus > 0 ? `(游标+${sim.feverPeakBonus})` : ''}`);
        }
        if (sim.refundedFragments > 0) extras.push(`熔渣+${sim.refundedFragments}碎片`);
        if (sim.salvaged?.length > 0) extras.push(`挽救${sim.salvaged.length}颗`);
        if (sim.critBonusDamage > 0) extras.push(`过载伤+${sim.critBonusDamage}`);
        if (sim.critBonusSp > 0) extras.push(`+1 SP`);
        els.tally.innerHTML = `
            <div class="pf-tally-gains">
                <strong style="color:${session.evoZeroGain ? '#cbd5e1' : '#6ee7b7'};">${session.evoZeroGain ? '熔渣结算：' : '注入收益：'}</strong>
                ${gainChips || '<span style="color:#cbd5e1;">全部落入 ×0 熔渣区（主弹完好保留）</span>'}
                ${extras.length ? `<span style="color:#fcd34d;font-size:10.5px;">· ${extras.join(' ')}</span>` : ''}
            </div>
        `;
        els.action.textContent = session.evoZeroGain ? '✅ 确认并返回弹匣' : '✅ 装入弹匣并出战';
        els.action.disabled = false;
    };

    const supplies = root.querySelector('[data-pf="supplies"]');
    const renderSupplies = () => {
        supplies.hidden = session.state !== 'picking' || session.viewMode !== 'fusion';
        if (supplies.hidden) return;
        const offer = catalystOffer(game, getRecipeByRef(session.primary));
        const set = (kind, label, price, disabled) => {
            const button = supplies.querySelector(`[data-paid="${kind}"]`);
            button.textContent = price ? `${label} · ${price} 碎片` : label;
            button.disabled = disabled || !(game.runFragments >= price);
        };
        set('heat', '预热 +4 Fever', getPaidPreHeatPrice(game.runPaidPreHeats), session.fever.active);
        set('floor', game._runFurnaceFloorPaid ? '保底已启用' : '本炉保底 ≥×1',
            game._runFurnaceFloorPaid ? 0 : getPaidFurnaceFloorPrice(game.runPaidFurnaceFloors),
            session.fever.active || game._runFurnaceFloorPaid);
        set('catalyst', offer ? `碎片催化专精 · ${offer.affixName}` : '主弹暂无可催化专精', offer?.cost, !offer);
    };
    supplies.addEventListener('click', event => {
        const btn = event.target.closest('[data-paid]');
        if (!btn || btn.disabled || supplies.hidden || session.state !== 'picking' || event.detail > 1) return;
        const primary = session.primary;
        const index = context.standalone && primary.source === 'mag' ? primary.index : -1;
        if (!buyFurnaceUpgrade(game, btn.dataset.paid, getRecipeByRef(primary), index)) return;
        session.fever = createPlinkoFeverState(game.plinkoFever);
        syncBoardFeverState();
        game.ui_updateMetaCurrency?.();
        renderAllDom();
    });

    const renderAllDom = () => {
        session.vault = ensureAmmoVault(game);
        renderSupplies();
        renderAltarSockets();
        renderTrayBar();
        renderMagnetRow();
        renderTallyAndAction();
        syncViewModeDom();
        if (session.viewMode === 'refine') {
            renderRefineWorkspace();
        }
    };

    const spawnParticles = (x, y, color, count = 10, power = 2.6) => {
        for (let i = 0; i < count; i++) {
            const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
            const spd = (0.5 + Math.random() * 0.9) * power;
            session.particles.push({
                x, y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 1.1,
                life: 1,
                color,
                size: 2 + Math.random() * 2.5,
            });
        }
    };

    const EVO_COMPARE_KEYS = [
        { key: 'damage', label: '伤害', color: '#ef4444' },
        { key: 'pierce', label: '穿透', color: '#c084fc' },
        { key: 'bounce', label: '弹射', color: '#f472b6' },
        { key: 'pyro', label: '火焰', color: '#fb923c' },
        { key: 'cryo', label: '冰霜', color: '#67e8f9' },
        { key: 'lightning', label: '闪电', color: '#facc15' },
        { key: 'venom', label: '剧毒', color: '#4ade80' },
        { key: 'scatter', label: '散射', color: '#f59e0b' },
        { key: 'echo', label: '回响', color: '#818cf8' },
        { key: 'laser', label: '激光', color: '#38bdf8' },
        { key: 'multicast', label: '连射', color: '#60a5fa' },
        { key: 'wind', label: '疾风', color: '#5eead4' },
        { key: 'flying_sword', label: '飞剑', color: '#7dd3fc' },
        { key: 'overcharge', label: '超载', color: '#f0abfc' },
    ];

    const formatMiniStarTag = (recipe) => {
        if (typeof BulletCard.computeBulletStarProfile === 'function' && typeof BulletCard.renderOverallStarsHtml === 'function') {
            try {
                const prof = BulletCard.computeBulletStarProfile(recipe || {}, { round: game?.round });
                return BulletCard.renderOverallStarsHtml(prof.overallStars, { tierKey: prof.tierKey, exactScore: prof.overallExact });
            } catch { /* fallback */ }
        }
        return '';
    };

    const renderEvolutionComparisonPanel = ({ zeroGain = false } = {}) => {
        if (!els.evoPanel || !session.simulation) return;
        const before = session.beforeRecipe || getRecipeByRef(session.primary) || {};
        const after = session.simulation.product || before;
        const beforeImg = getRecipeSpriteDataUrl(before, 42);
        const afterImg = getRecipeSpriteDataUrl(after, 48);
        const beforeModel = buildBulletCardModel(before, session.primary.index);
        const afterModel = buildBulletCardModel(after, session.primary.index);

        // (a) 零收益零动画：干脆清爽的熔渣结算卡（占满舞台，不虚张声势播进化动画）
        if (zeroGain) {
            els.evoPanel.dataset.evoMode = 'zero-gain';
            els.evoPanel.style.cssText = 'position:absolute;inset:0;z-index:25;display:flex;align-items:center;justify-content:center;padding:8px;background:rgba(4,9,20,0.92);backdrop-filter:blur(4px);box-sizing:border-box;';
            const fragNote = session.simulation.refundedFragments > 0
                ? `<div class="pf-evo-bonus" style="background:rgba(16,185,129,0.18);color:#6ee7b7;border:1px solid rgba(52,211,153,0.45);">♻️ 熔渣回收已触发：获得 +${session.simulation.refundedFragments} 碎片</div>`
                : '';
            els.evoPanel.innerHTML = `
                <div class="pf-evo-card" style="border-color:rgba(148,163,184,0.48);box-shadow:0 12px 28px rgba(0,0,0,0.65);">
                    <div class="pf-evo-head" style="color:#cbd5e1;">⚙️ 未命中有效倍率 · 熔渣结算</div>
                    <div class="pf-evo-morph-row" style="justify-content:center;gap:12px;">
                        <div class="pf-evo-unit">
                            <div class="pf-evo-orb-box is-old" style="border-color:#94a3b8;"><img src="${beforeImg}" alt="" /></div>
                            <div class="pf-evo-unit-label" style="color:#e2e8f0;">主弹完好保留 · ${beforeModel.shapeLabel}</div>
                            <div style="font-size:10px;color:#94a3b8;font-weight:700;">${beforeModel.statsBadge} ${formatMiniStarTag(before)}</div>
                        </div>
                    </div>
                    <div style="text-align:center;font-size:11px;color:#cbd5e1;line-height:1.5;padding:4px 8px;">
                        本轮全部属性珠均落入 <strong style="color:#94a3b8;">×0 熔渣槽</strong>，主弹属性无变更。
                    </div>
                    ${fragNote}
                </div>
            `;
            els.evoPanel.hidden = false;
            return;
        }

        // (c) 进化大弹保留上移至画布顶部展示区（0..36%），下方（36%..100%）弹出左右同步对照板
        els.evoPanel.dataset.evoMode = 'elevated-compare';
        els.evoPanel.style.cssText = 'position:absolute;top:36%;left:0;right:0;bottom:0;z-index:25;display:flex;align-items:stretch;justify-content:center;padding:4px 6px 6px;background:linear-gradient(180deg, rgba(4,9,20,0.12) 0%, rgba(4,9,20,0.95) 14%, rgba(4,9,20,0.99) 100%);backdrop-filter:none;box-sizing:border-box;';

        const diffRows = [];
        for (const item of EVO_COMPARE_KEYS) {
            const oldVal = item.key === 'laser'
                ? (Number(before.laser) || (before.isLaser ? 1 : 0))
                : (item.key === 'multicast'
                    ? getExtraMulticast(before, { respectSingleLock: false })
                    : Math.round(Number(before[item.key]) || 0));
            const newVal = item.key === 'laser'
                ? (Number(after.laser) || (after.isLaser ? 1 : 0))
                : (item.key === 'multicast'
                    ? getExtraMulticast(after, { respectSingleLock: false })
                    : Math.round(Number(after[item.key]) || 0));
            const delta = newVal - oldVal;
            // 单发子弹（multicast === 0 -> 0）绝不进入进化对比表的连射行
            if (oldVal > 0 || newVal > 0 || item.key === 'damage') {
                diffRows.push({ ...item, oldVal, newVal, delta });
            }
        }
        // 新增或提升的属性排在前面，方便一眼阅读
        diffRows.sort((a, b) => {
            if (a.key === 'damage') return -1;
            if (b.key === 'damage') return 1;
            if ((b.delta > 0) !== (a.delta > 0)) return (b.delta > 0 ? 1 : 0) - (a.delta > 0 ? 1 : 0);
            return b.delta - a.delta || b.newVal - a.newVal;
        });

        const rowsHtml = diffRows.slice(0, 8).map((r) => {
            const up = r.delta > 0;
            const orbUrl = getElementalMarbleDataUrl(r.key, false);
            const isMc = r.key === 'multicast';
            const oldText = isMc ? (r.oldVal > 0 ? `+${r.oldVal}` : '单发') : String(r.oldVal);
            const newText = isMc ? `+${r.newVal}(${1 + r.newVal}发)` : String(r.newVal);
            const tipAttr = isMc ? ` title="${MULTICAST_RULE_EXPLAINER}"` : '';
            return `
                <div class="pf-evo-stat ${up ? 'is-up' : ''}"${tipAttr}>
                    <span class="pf-evo-stat-name" style="color:${r.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>${r.label}</span>
                    <span class="pf-evo-stat-vals">
                        <span class="pf-evo-old">${oldText}</span>
                        <span class="pf-evo-arrow">→</span>
                        <strong class="pf-evo-new" style="color:${up ? r.color : '#cbd5e1'};">${newText}</strong>
                        ${up ? `<span class="pf-evo-delta">+${r.delta}</span>` : ''}
                    </span>
                </div>
            `;
        }).join('');

        const bonuses = [];
        const afterMc = getExtraMulticast(after, { respectSingleLock: false });
        if (afterMc > 0) bonuses.push(`连射+${afterMc}（共 ${1 + afterMc} 连发）`);
        if (session.simulation.refundedFragments > 0) bonuses.push(`熔渣回收 +${session.simulation.refundedFragments} 碎片`);
        if (session.simulation.critBonusDamage > 0) bonuses.push(`过载暴击 伤+${session.simulation.critBonusDamage}`);
        if (session.simulation.critBonusSp > 0) bonuses.push(`过载充能 +1 SP`);

        const eligibleAfter = getEligibleRefinements(after, { game });
        const topElig = eligibleAfter[0];
        const refineHintHtml = topElig
            ? `<div style="text-align:center;font-size:10px;font-weight:900;color:#a7f3d0;background:rgba(16,185,129,0.2);border:1px solid rgba(52,211,153,0.55);border-radius:6px;padding:3px 6px;">⚗️ 已达「${topElig.icon || '⚗️'} ${topElig.name}」溢层门槛：100% 确定性转为精炼专精词条，装入后即可在精炼台溢层</div>`
            : '';

        els.evoPanel.innerHTML = `
            <div class="pf-evo-card" style="padding:7px 8px;gap:5px;">
                <div class="pf-evo-morph-row" style="padding:4px 6px;gap:8px;justify-content:space-between;">
                    <div class="pf-evo-unit" style="flex:1;align-items:center;">
                        <div style="display:flex;align-items:center;gap:6px;">
                            <div class="pf-evo-orb-box is-old" style="width:34px;height:34px;"><img src="${beforeImg}" alt="" style="width:24px;height:24px;" /></div>
                            <div style="text-align:left;min-width:0;">
                                <div class="pf-evo-unit-label" style="color:#cbd5e1;">原主弹 · ${beforeModel.shapeLabel}</div>
                                <div style="font-size:9.5px;color:#94a3b8;font-weight:700;">${beforeModel.statsBadge} ${formatMiniStarTag(before)}</div>
                            </div>
                        </div>
                    </div>
                    <div class="pf-evo-morph-arrow" style="font-size:12px;">━━▶</div>
                    <div class="pf-evo-unit" style="flex:1;align-items:center;">
                        <div style="display:flex;align-items:center;gap:6px;">
                            <div class="pf-evo-orb-box is-new" style="width:38px;height:38px;"><img src="${afterImg}" alt="" style="width:30px;height:30px;" /></div>
                            <div style="text-align:left;min-width:0;">
                                <div class="pf-evo-unit-label is-new">▲ 新形态 · ${afterModel.shapeLabel}${afterModel.tier > 0 ? ` ★${afterModel.tier}` : ''}</div>
                                <div style="font-size:9.5px;color:#fde68a;font-weight:800;">${afterModel.statsBadge} ${formatMiniStarTag(after)}</div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="pf-evo-grid">${rowsHtml}</div>
                ${bonuses.length ? `<div class="pf-evo-bonus">${bonuses.join(' · ')}</div>` : ''}
                ${refineHintHtml}
            </div>
        `;
        els.evoPanel.hidden = false;
    };

    const completeEvolutionToSettled = (W, H, { zeroGain = false } = {}) => {
        session.state = 'settled';
        session.evoZeroGain = !!zeroGain;
        session.evoShowcaseActive = !zeroGain;
        session.evoBurstPlayed = !zeroGain;
        if (!zeroGain) {
            const showcaseY = Math.max(44, H * 0.19);
            session.shockwaves.push({ x: W * 0.5, y: showcaseY, r: 10, maxR: 84, color: '#fbbf24', life: 1 });
            els.sub.textContent = session.simulation?.maxHitMultiplier >= 2
                ? `🎉 命中 ×${session.simulation.maxHitMultiplier} 高倍率！上方新形态已锻成，请对照下方属性变化`
                : '✨ 形态进化完成！上方展示新形态成品，下方对照原属性与增幅';
        } else {
            els.sub.textContent = session.simulation?.refundedFragments > 0
                ? `♻️ 本次落入 ×0 熔渣区，已回收 +${session.simulation.refundedFragments} 碎片（主弹完整保留）`
                : '⚙️ 本次未命中有效倍率，主弹完整保留';
        }
        renderEvolutionComparisonPanel({ zeroGain });
        renderAllDom();
        if (!zeroGain) pulseMainSocket();
    };

    const beginEvolutionCeremony = (W, H, instant = false) => {
        const primaryRecipe = getRecipeByRef(session.primary);
        const donorRecipes = getSelectedDonorRecipes();
        session.beforeRecipe = primaryRecipe ? { ...primaryRecipe } : {};
        const endFever = finishPlinkoForgeSession(session.fever);
        session.fever = endFever;
        game.plinkoFever = createPlinkoFeverState(endFever);
        game.plinkoMutationPity = Math.floor(endFever.persistentFever);
        syncBoardFeverState();

        session.simulation = finalizePlinkoFusion({
            primaryRecipe,
            donorRecipe: donorRecipes[0],
            donorRecipes,
            board,
            marbles: session.pendingMarbles,
            drops: session.completedDrops,
            bias: session.liveTilt,
            round: game.round || 1,
            feverTriggerCount: session.feverTriggerCount,
            feverDropsCount: session.feverDropsCount,
            feverPeakBonus: session.feverPeakBonus,
            feverFinalState: endFever,
        });

        const plan = computePlinkoEvolutionPlan(session.simulation);
        session.evoPlan = plan;
        session.evoOrbs = plan.orbs;
        session.evoDuration = plan.totalDuration;
        session.evoTimer = 0;
        session.evoChargePlayed = false;
        session.evoBurstPlayed = false;
        session.evoZeroGain = plan.skipEvolution;
        session.evoShowcaseActive = false;

        // (a) 零收益零动画：总增益 <= 0 直接跳过 evolving 演出，干脆进入熔渣结算！
        if (plan.skipEvolution) {
            audio.playFusionSlotLand(0, 0);
            completeEvolutionToSettled(W, H, { zeroGain: true });
            return;
        }

        if (instant) {
            completeEvolutionToSettled(W, H, { zeroGain: false });
            return;
        }
        session.state = 'evolving';
        session.evoBgTime = 0;
        els.sub.textContent = `收获 ${plan.totalGain} 层属性 · 逐颗 3D 慢动作特写注入主弹`;
        audio.playUiClick('confirm');
        renderAllDom();
    };

    // ==================== 纯 2D 刚体物理 Plinko 引擎（与 src/plinko_fusion.js 单测完全共用） ====================
    const getPlinkoLayout = (W, H) => createPlinkoPhysicsLayout(W, H, board);

    const spawnPhysicsBall = (marble, layout) => spawnPlinkoPhysicsBall(marble, layout);

    const stepPhysicsBall = (ball, dt, layout, tilt, emitEffects = true) => stepPlinkoPhysicsBall(ball, dt, layout, tilt, {
        board,
        onPegHit: emitEffects ? (peg, hitBall) => {
            session.pegFlashes.set(peg.key, 1.0);
            if (hitBall.hitCooldown <= 0) {
                hitBall.hitCooldown = 0.045;
                const pan = layout.W ? ((hitBall.x / layout.W) * 2 - 1) * 0.65 : 0;
                audio.playFusionPeg(peg.r || 0, peg.c || 0, pan);
            }
        } : null,
        onRailHit: emitEffects ? (railOrBumper, hitBall) => {
            const flashKey = railOrBumper.key || railOrBumper.side;
            session.railFlashes.set(flashKey, 1.0);
            if (railOrBumper.side) session.railFlashes.set(railOrBumper.side, 0.9);
            if (hitBall.hitCooldown <= 0) {
                hitBall.hitCooldown = 0.05;
                audio.playHit('normal', 4, railOrBumper.side === 'left' ? -0.55 : 0.55);
            }
        } : null,
    });

    const onBallLanded = (ball, W, H) => {
        const bucket = Math.max(0, Math.min(board.bucketCount - 1, ball.bucket));
        const multiplier = board.buckets[bucket] ?? 0;
        const gain = (ball.marble.weight || 1) * multiplier;
        const wasFever = !!session.fever?.active;
        if (wasFever) {
            session.feverDropsCount += 1;
        }
        // 实时 dropping 期间临时值已按 dt × (0.5/1s) 连续衰减，此处 decaySteps=0 避免重复扣减
        const nextFever = recordPlinkoFeverDrop(session.fever, multiplier, {
            decaySteps: 0,
            bucketCount: board.bucketCount,
        });
        const justTriggeredFever = !!nextFever.justTriggered;
        session.fever = nextFever;
        if (justTriggeredFever) {
            session.feverTriggerCount += 1;
            session.feverCursorAccum = 0;
        }
        game.plinkoFever = createPlinkoFeverState(session.fever);
        game.plinkoMutationPity = Math.floor(session.fever.persistentFever);

        const drop = {
            id: ball.marble.id,
            key: ball.marble.key,
            weight: ball.marble.weight || 1,
            cloned: !!ball.marble.cloned,
            donorIndex: ball.marble.donorIndex ?? 0,
            steps: [],
            bucket,
            multiplier,
            gain,
            feverActiveBefore: wasFever,
            feverTriggeredNow: justTriggeredFever,
            pityTriggered: wasFever,
        };
        ball.drop = drop;
        session.completedDrops.push(drop);
        session.landedCount += 1;
        session.bucketFlashes.set(drop.bucket, 1.0);
        const rect = getBucketRect(drop.bucket, W, H);
        const meta = getAttrMeta(drop.key);
        const theme = getBucketTheme(drop.multiplier);
        const pan = W > 0 ? ((rect.cx / W) * 2 - 1) * 0.65 : 0;

        if (drop.gain > 0) {
            session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + drop.gain;
            audio.playCatchSlotLatch?.(drop.bucket, pan);
            audio.playFusionSlotLand(drop.multiplier, pan);
            if (wasFever && drop.multiplier >= 3) {
                audio.playGachaGoldenReveal?.(drop.multiplier >= 4 ? 'miracle' : 'rare');
            }
            spawnParticles(rect.cx, rect.y + 4, wasFever ? '#fde047' : theme.border, drop.multiplier >= 2 ? 18 : 10, drop.multiplier >= 2 ? 3.8 : 2.2);
            if (drop.multiplier >= 2) {
                session.shockwaves.push({ x: rect.cx, y: rect.y + 6, r: 8, maxR: wasFever ? 58 : 46, color: wasFever ? '#fde047' : theme.border, life: 1 });
                pulseHaptic([12, 22, 16]);
            } else {
                pulseHaptic(6);
            }
            // 发射彩色能量流光弧线飞向画布左上方（主弹炉膛）
            session.infusionBeams.push({
                sx: rect.cx,
                sy: rect.y + 4,
                tx: W * 0.24,
                ty: 6,
                cx: rect.cx + (W * 0.24 - rect.cx) * 0.35 + (rect.cx > W / 2 ? 28 : -28),
                cy: H * 0.42,
                t: 0,
                dur: 0.36,
                color: meta.color,
            });
            session.floatTexts.push({
                x: rect.cx,
                y: rect.y - 6,
                text: wasFever ? `🔥×${drop.multiplier}! +${drop.gain}` : (drop.multiplier >= 2 ? `×${drop.multiplier}! +${drop.gain}` : `+${drop.gain}`),
                color: wasFever ? '#fef08a' : theme.text,
                life: wasFever ? 1.2 : 1.0,
                scale: drop.multiplier >= 2 ? 1.25 : 1.0,
            });
        } else {
            audio.playFusionSlotLand(0, pan);
            spawnParticles(rect.cx, rect.y + 6, '#e879f9', 6, 1.7);
            if (drop.bucket >= PLINKO_ZERO_BUCKET_START && drop.bucket <= PLINKO_ZERO_BUCKET_END) {
                session.feverFeedPulses.push({ bucket: drop.bucket, life: 1.0 });
            }
            session.floatTexts.push({
                x: rect.cx,
                y: rect.y - 4,
                text: '×0 · 🔥+1/+1',
                color: '#f0abfc',
                life: 0.88,
                scale: 0.94,
            });
        }

        // [Ver 16.0] Fever 触发时先进入启动缓冲延迟（能量倒灌 -> 0倍槽逐一翻升 -> 游标点火），不瞬间起跑
        if (justTriggeredFever) {
            session.feverWarmupTimer = PLINKO_FEVER_IGNITION_DELAY_SEC;
            session.feverWarmupTotal = PLINKO_FEVER_IGNITION_DELAY_SEC;
            board.feverActive = false;
            audio.playPlinkoFeverStart?.();
            pulseFeverBurst();
            els.sub.textContent = '🔥 狂热 FEVER 满条 · 0倍槽蓄势抬升中…';
            renderFeverMeter();
        } else {
            syncBoardFeverState({ triggerEffects: false, W, H });
        }

        renderAltarSockets();
        renderTrayBar();
        renderTallyAndAction();

        if (session.landedCount >= session.pendingMarbles.length) {
            beginEvolutionCeremony(W, H, false);
        }
    };

    const finishInstant = () => {
        if (session.state !== 'dropping' && session.state !== 'dissolving') return;
        session.feverWarmupTimer = 0;
        const { W, H } = syncCanvasSize();
        const layout = getPlinkoLayout(W, H);
        // 1) 未出膛的弹珠生成真实物理刚体
        while (session.nextSpawnIndex < session.pendingMarbles.length) {
            const marble = session.pendingMarbles[session.nextSpawnIndex++];
            session.balls.push(spawnPhysicsBall(marble, layout));
        }
        // 若开局即携带已就绪的 Fever 且尚未首跳，先执行开场首跳
        if (session.fever.active && session.fever.cursorTicks === 0) {
            advanceFeverCursorStep(W, H, false);
        }
        // 2) 对所有未落槽弹珠按序同步跑完同一套 2D 刚体物理引擎与 Fever 状态机
        for (const ball of session.balls) {
            if (ball.landed) continue;
            if (session.fever.active) {
                // 瞬间结算时每颗弹珠同步推进 2 次游标巡游（对应 ~0.44s / 0.22s）
                advanceFeverCursorStep(W, H, false);
                advanceFeverCursorStep(W, H, false);
                ball.isFeverBall = true;
            }
            syncBoardFeverState();
            let guard = 0;
            while (!ball.landed && guard < 450) {
                stepPhysicsBall(ball, 1 / 60, layout, session.liveTilt, false);
                guard++;
            }
            if (!ball.landed) {
                const rawIdx = Math.floor((ball.x - layout.startX) / layout.colSpacing);
                ball.bucket = Math.max(0, Math.min(board.bucketCount - 1, rawIdx));
                ball.landed = true;
            }
            const bucket = ball.bucket;
            const multiplier = board.buckets[bucket] ?? 0;
            const wasFever = !!session.fever.active;
            if (wasFever) session.feverDropsCount += 1;

            const nextFever = recordPlinkoFeverDrop(session.fever, multiplier, {
                decaySteps: 0.24,
                bucketCount: board.bucketCount,
            });
            const justTriggered = !!nextFever.justTriggered;
            session.fever = nextFever;
            if (justTriggered) {
                session.feverTriggerCount += 1;
                audio.playPlinkoFeverStart?.();
                pulseFeverBurst();
                advanceFeverCursorStep(W, H, false);
            }
            syncBoardFeverState();

            const gain = (ball.marble.weight || 1) * multiplier;
            const drop = {
                id: ball.marble.id,
                key: ball.marble.key,
                weight: ball.marble.weight || 1,
                cloned: !!ball.marble.cloned,
                donorIndex: ball.marble.donorIndex ?? 0,
                steps: [],
                bucket,
                multiplier,
                gain,
                feverActiveBefore: wasFever,
                feverTriggeredNow: justTriggered,
                pityTriggered: wasFever,
            };
            session.completedDrops.push(drop);
            session.bucketFlashes.set(bucket, 1.0);
            if (gain > 0) {
                session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + gain;
                const rect = getBucketRect(bucket, W, H);
                spawnParticles(rect.cx, rect.y + 4, wasFever ? '#fde047' : getBucketTheme(multiplier).border, 8, 2.4);
            }
            session.landedCount += 1;
        }
        session.balls = [];
        session.infusionBeams = [];
        // 进入合成进化演出（零收益时自动跳过 evolving，进入干脆的熔渣结算）
        beginEvolutionCeremony(W, H, false);
        if (!session.evoZeroGain) {
            audio.playCatchSlotLatch?.(0, 0);
            audio.playFusionSlotLand(session.simulation.maxHitMultiplier || 1, 0);
            if (session.feverTriggerCount > 0 || session.feverDropsCount > 0) {
                audio.playGachaGoldenReveal?.('rare');
            }
        }
    };

    const startCeremony = () => {
        if (session.state !== 'picking') return;
        const primaryRecipe = getRecipeByRef(session.primary);
        const donorRefs = getSelectedDonorRefs();
        const donorRecipes = getSelectedDonorRecipes();
        if (!primaryRecipe || donorRefs.length === 0 || donorRecipes.length === 0) {
            showToast('请至少勾选 1 颗素材弹珠');
            return;
        }
        const roundNow = game.round || 1;
        if (isRefinedThisRound(primaryRecipe, roundNow) || donorRecipes.some(d => isRefinedThisRound(d, roundNow))) {
            showToast('🔒 本回合刚精炼的子弹已锁定，下回合方可投入熔炉');
            return;
        }

        session.viewMode = 'fusion';
        if (els.evoPanel) {
            els.evoPanel.hidden = true;
            els.evoPanel.style.cssText = '';
        }
        session.committedDonorRefs = donorRefs.map(r => ({ ...r }));
        session.committedDonorRecipes = donorRecipes.map(r => ({ ...r }));
        session.workCommitted = true;
        if (els.cancel) {
            els.cancel.disabled = true;
            els.cancel.hidden = true;
        }
        session.pendingMarbles = dissolveDonorsToMarbles(donorRecipes, board.talents);
        session.completedDrops = [];
        session.simulation = null;
        session.beforeRecipe = { ...primaryRecipe };
        session.feverTriggerCount = 0;
        session.feverDropsCount = 0;
        session.feverPeakBonus = session.fever.totalBonusApplied || 0;
        session.feverCursorAccum = 0;
        session.feverWarmupTimer = 0;
        session.feverWarmupTotal = PLINKO_FEVER_IGNITION_DELAY_SEC;
        session.feverFeedPulses = [];
        session.feverTrailSlots = [];
        session.state = 'dissolving';
        session.dissolveTimer = 0;
        session.evoTimer = 0;
        session.evoPlan = null;
        session.evoChargePlayed = false;
        session.evoBurstPlayed = false;
        session.evoShowcaseActive = false;
        session.evoZeroGain = false;
        session.evoOrbs = [];
        session.balls = [];
        session.infusionBeams = [];
        session.railFlashes.clear();
        session.liveGains = {};
        session.landedCount = 0;
        session.dropElapsed = 0;
        session.nextSpawnIndex = 0;
        syncBoardFeverState();
        audio.playGachaGateOpen?.();
        audio.playAnvilIgnite?.(Math.min(5, donorRefs.length));
        els.sub.textContent = session.fever.active
            ? '🔥 狂热激活 · 保底≥×1，加成游标即将启动…'
            : (donorRefs.length > 1
                ? `⚡ 拆解 ${donorRefs.length} 颗素材（共 ${session.pendingMarbles.length} 珠）…`
                : '⚡ 素材拆解中… 准备用微倾台面引导物理滚落！');
        renderAllDom();
    };

    const confirmAndExit = () => {
        if (session.state !== 'settled' || !session.simulation) return;
        const donorPayload = session.committedDonorRefs.length > 0
            ? session.committedDonorRefs
            : getSelectedDonorRefs();
        const res = commitPlinkoFusion(game, context, session.primary, donorPayload, session.simulation);
        if (res === 'refined_locked') {
            showToast('🔒 本回合刚精炼的子弹已锁定，无法进行熔炉合成');
            return;
        }
        if (res !== 'ok') {
            showToast('合成提交失败，请重试');
            return;
        }
        closePlinkoFusion(game);
        if (typeof options.onDone === 'function') {
            options.onDone('ok', session.simulation);
            return;
        }
        if (context.comparing) game.ui_renderReplaceAmmoUI?.();
        else game.workshop_renderHud?.();
    };

    els.codex?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick('tap');
        game?.ui_openTruthBook?.({
            fromOverlay: true,
            entryId: session.viewMode === 'refine' ? 'truth_core_refinement' : 'truth_core_plinko_forge',
        });
    });
    els.refineToggle?.addEventListener('click', () => {
        if (session.state !== 'picking') return;
        if (session.viewMode !== 'refine' && !isRefinementFeatureUnlocked(game, context)) return;
        session.viewMode = session.viewMode === 'refine' ? 'fusion' : 'refine';
        renderAllDom();
    });
    els.cancel.addEventListener('click', () => {
        if (session.workCommitted) return;
        if (session.state === 'dissolving' || session.state === 'dropping' || session.state === 'evolving') return;
        closePlinkoFusion(game);
        if (typeof options.onCancel === 'function') options.onCancel();
    });
    els.action.addEventListener('click', () => {
        if (session.state === 'picking') startCeremony();
        else if (session.state === 'dissolving' || session.state === 'dropping') finishInstant();
        else if (session.state === 'evolving') {
            const { W, H } = syncCanvasSize();
            completeEvolutionToSettled(W, H, { zeroGain: !!session.evoZeroGain });
        }
        else if (session.state === 'settled') confirmAndExit();
    });

    const drawFrame = (ts) => {
        if (!activeSessions.has(game)) return;
        const dt = session.lastTs ? Math.min(0.05, (ts - session.lastTs) / 1000) : 0.016;
        session.lastTs = ts;

        if (session.viewMode === 'refine') {
            session.rafId = requestAnimationFrame(drawFrame);
            return;
        }

        const { W, H, dpr } = syncCanvasSize();

        // 0. 实时 3D 物理倾台平滑插值与 3D 机台视觉驱动
        const spring = Math.min(1, dt * 11);
        session.liveTilt += (session.targetTilt - session.liveTilt) * spring;
        if (Math.abs(session.liveTilt) < 0.002 && session.targetTilt === 0) session.liveTilt = 0;
        const tilt = session.liveTilt;
        if (els.cabinet) {
            const rotY = (tilt * 8.5).toFixed(2);
            const rotX = (Math.abs(tilt) * 2.4).toFixed(2);
            const rotZ = (tilt * 1.8).toFixed(2);
            els.cabinet.style.transform = `rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`;
            // 3D 机台侧框景深厚度阴影（克制倾角，保持稳重质感）
            const rimL = tilt > 0 ? Math.round(tilt * 4) : 0;
            const rimR = tilt < 0 ? Math.round(-tilt * 4) : 0;
            els.cabinet.style.boxShadow = `${(-tilt * 12).toFixed(1)}px 10px 24px rgba(0,0,0,0.6), inset ${rimL}px 0 0 rgba(16,185,129,0.24), inset ${-rimR}px 0 0 rgba(16,185,129,0.24), inset 0 0 22px rgba(16,185,129,${(0.06 + Math.abs(tilt) * 0.12).toFixed(2)})`;
        }
        if (els.sheen) {
            els.sheen.style.transform = `translateX(${(tilt * 34).toFixed(1)}%) skewX(-16deg)`;
            els.sheen.style.opacity = String((0.16 + Math.abs(tilt) * 0.34).toFixed(2));
        }
        // 统计当前处于中段倾台微调窗口（Row 2.0 ~ 7.5 且未超时）的活跃弹珠状态
        const liveBalls = session.balls.filter(b => !b.landed);
        let activeTiltBalls = 0;
        let topZoneBalls = 0;
        let maxTiltFactor = 0;
        for (let i = 0; i < liveBalls.length; i++) {
            const b = liveBalls[i];
            if ((b.tiltFactor || 0) > 0.05) {
                activeTiltBalls += 1;
                if (b.tiltFactor > maxTiltFactor) maxTiltFactor = b.tiltFactor;
            } else if (b.tiltPhase === 'top') {
                topZoneBalls += 1;
            }
        }
        let tiltWindowState = 'standby';
        if (session.state === 'dropping') {
            if (activeTiltBalls > 0) tiltWindowState = 'active';
            else if (topZoneBalls > 0 || session.nextSpawnIndex < session.pendingMarbles.length) tiltWindowState = 'waiting';
            else tiltWindowState = 'locked';
        } else if (session.state === 'evolving' || session.state === 'settled') {
            tiltWindowState = 'locked';
        }

        if (els.tiltBubble && els.tiltFill && els.tiltReadout) {
            const pct = 50 + tilt * 44;
            els.tiltBubble.style.left = `${pct.toFixed(1)}%`;
            els.tiltTrack.setAttribute('aria-valuenow', String(Math.round(tilt * 100)));
            if (els.tiltDock) els.tiltDock.dataset.tiltWindow = tiltWindowState;
            els.tiltTrack.dataset.tiltWindow = tiltWindowState;
            if (tilt >= 0) {
                els.tiltFill.style.left = '50%';
                els.tiltFill.style.width = `${(tilt * 44).toFixed(1)}%`;
            } else {
                els.tiltFill.style.left = `${(50 + tilt * 44).toFixed(1)}%`;
                els.tiltFill.style.width = `${(-tilt * 44).toFixed(1)}%`;
            }
            const deg = Math.round(Math.abs(tilt) * 9);
            const dirText = deg <= 0 ? '0°' : (tilt < 0 ? `◀左${deg}°` : `右${deg}°▶`);
            if (tiltWindowState === 'active') {
                els.tiltTrack.style.borderColor = '#34d399';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.75), 0 0 10px rgba(52,211,153,0.45)';
                els.tiltBubble.style.opacity = '1';
                els.tiltFill.style.opacity = '1';
                els.tiltReadout.style.color = '#6ee7b7';
                els.tiltReadout.textContent = deg > 0
                    ? `⚡中段微调生效 · ${dirText}`
                    : '⚡中段微调窗口开启 · 左右倾台!';
            } else if (tiltWindowState === 'waiting') {
                els.tiltTrack.style.borderColor = 'rgba(251, 191, 36, 0.55)';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.78)';
                els.tiltBubble.style.opacity = '0.72';
                els.tiltFill.style.opacity = '0.55';
                els.tiltReadout.style.color = '#fde68a';
                els.tiltReadout.textContent = `⏳ 顶部入阵(待生效) · ${dirText}`;
            } else if (tiltWindowState === 'locked') {
                els.tiltTrack.style.borderColor = 'rgba(100, 116, 139, 0.42)';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.82)';
                els.tiltBubble.style.opacity = '0.38';
                els.tiltFill.style.opacity = '0.28';
                els.tiltReadout.style.color = '#94a3b8';
                els.tiltReadout.textContent = session.state === 'dropping'
                    ? '🔒 底部落槽区 · 倾台力已归零'
                    : '🔒 落槽已定 · 倾台锁定';
            } else {
                els.tiltTrack.style.borderColor = 'rgba(148, 163, 184, 0.38)';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.78)';
                els.tiltBubble.style.opacity = '0.9';
                els.tiltFill.style.opacity = '0.85';
                els.tiltReadout.style.color = '#e2e8f0';
                els.tiltReadout.textContent = deg <= 0
                    ? (session.gyroEnabled ? '📱 体感水平 · 0° (中段生效)' : '微倾台面 · 0° (中段生效)')
                    : `${dirText} · 落入中段生效`;
            }
        }

        const ctx = els.canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        ctx.clearRect(0, 0, W, H);
        const layout = getPlinkoLayout(W, H);
        const apex = { x: W / 2, y: layout.topY, topY: layout.topY };
        const leftBase = getBucketRect(0, W, H);
        const rightBase = getBucketRect(board.bucketCount - 1, W, H);
        const tz = layout.tiltZone;

        // 0.2 [Ver 15.1] 暗黑炼金熔铸锻造间工坊背景装饰层（严格位于钉子/弹珠/12槽之下）
        const forgePerfQuality = resolveForgePerfQuality(game);
        drawForgeWorkshopBackdrop(ctx, {
            width: W,
            height: H,
            layout,
            ts,
            feverActive: !!board.feverActive,
            feverIntensity: board.feverActive ? 1 : Math.min(1, (session.feverIgnitionTimer || 0) / 1.4),
            tilt,
            perfQualityLevel: forgePerfQuality,
            isLowPerf: forgePerfQuality === 'low',
        });

        // 0.5 [Ver 15.1] Fever 实时临时值衰减（0.5/1 秒）与加成游标巡游推进 + 全盘暗黑炼金金紫脉冲
        if (session.feverIgnitionTimer > 0) {
            session.feverIgnitionTimer = Math.max(0, session.feverIgnitionTimer - dt);
        }
        for (let ti = session.feverTrailSlots.length - 1; ti >= 0; ti--) {
            session.feverTrailSlots[ti].life -= dt * 3.2;
            if (session.feverTrailSlots[ti].life <= 0) session.feverTrailSlots.splice(ti, 1);
        }
        for (let fi = session.feverFeedPulses.length - 1; fi >= 0; fi--) {
            session.feverFeedPulses[fi].life -= dt * 2.8;
            if (session.feverFeedPulses[fi].life <= 0) session.feverFeedPulses.splice(fi, 1);
        }
        const isFeverWarmingUp = session.state === 'dropping' && session.feverWarmupTimer > 0;
        if (isFeverWarmingUp) {
            session.feverWarmupTimer = Math.max(0, session.feverWarmupTimer - dt);
            if (session.feverWarmupTimer <= 0) {
                syncBoardFeverState({ triggerEffects: true, W, H });
                for (const b of session.balls) {
                    if (b && !b.landed) b.isFeverBall = true;
                }
                els.sub.textContent = `🔥 FEVER 狂热！全槽 ≥×1 · 加成槽往返 +1（封顶 ×${PLINKO_FEVER_SLOT_CAP}）`;
                advanceFeverCursorStep(W, H, true);
            }
        }
        if (session.state === 'dropping') {
            if (!session.fever.active && session.fever.temporaryFever > 0) {
                session.fever = decayPlinkoTemporaryFever(session.fever, dt);
                renderFeverMeter();
            } else if (session.fever.active && !isFeverWarmingUp && session.feverWarmupTimer <= 0) {
                session.feverCursorAccum += dt;
                while (session.feverCursorAccum >= PLINKO_FEVER_CURSOR_TICK_SEC) {
                    session.feverCursorAccum -= PLINKO_FEVER_CURSOR_TICK_SEC;
                    advanceFeverCursorStep(W, H, true);
                }
            }
        }
        if (board.feverActive || session.feverIgnitionTimer > 0) {
            const pulseWave = 0.5 + 0.5 * Math.sin(ts * 0.011);
            const igniteAlpha = Math.min(1, session.feverIgnitionTimer / 1.4);
            const ambAlpha = board.feverActive ? (0.09 + pulseWave * 0.07) : 0;
            ctx.save();
            const feverBg = ctx.createRadialGradient(W * 0.5, H * 0.62, 16, W * 0.5, H * 0.62, Math.max(W, H) * 0.72);
            feverBg.addColorStop(0, `rgba(253, 224, 71, ${(ambAlpha * 0.9 + igniteAlpha * 0.24).toFixed(3)})`);
            feverBg.addColorStop(0.5, `rgba(192, 38, 211, ${(ambAlpha + igniteAlpha * 0.22).toFixed(3)})`);
            feverBg.addColorStop(1, 'rgba(15, 10, 26, 0)');
            ctx.fillStyle = feverBg;
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = `rgba(253, 224, 71, ${(0.28 + pulseWave * 0.34 + igniteAlpha * 0.35).toFixed(3)})`;
            ctx.lineWidth = 2.2;
            ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
            ctx.restore();
        }
        if (Math.abs(tilt) > 0.04) {
            const zoneGlowScale = session.state === 'dropping'
                ? (tiltWindowState === 'active' ? Math.max(0.55, maxTiltFactor) : 0.14)
                : 0.35;
            const sideW = W * 0.30 * Math.abs(tilt);
            const gGrad = tilt < 0
                ? ctx.createLinearGradient(0, 0, sideW, 0)
                : ctx.createLinearGradient(W, 0, W - sideW, 0);
            gGrad.addColorStop(0, `rgba(52, 211, 153, ${(Math.abs(tilt) * 0.24 * zoneGlowScale).toFixed(2)})`);
            gGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
            ctx.fillStyle = gGrad;
            ctx.fillRect(tilt < 0 ? 0 : W - sideW, tz.yStart, sideW, Math.max(20, tz.yEnd - tz.yStart));

            if (Math.abs(tilt) > 0.18 && zoneGlowScale > 0.2) {
                const dirSign = tilt < 0 ? -1 : 1;
                const pulse = 0.28 + 0.22 * Math.sin(ts * 0.008);
                ctx.save();
                ctx.strokeStyle = `rgba(110, 231, 183, ${(pulse * Math.abs(tilt) * zoneGlowScale).toFixed(2)})`;
                ctx.lineWidth = 2.0;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                const cxChev = tilt < 0 ? 16 : W - 16;
                for (let k = 0; k < 3; k++) {
                    const cyChev = tz.yStart + ((tz.yEnd - tz.yStart) * (0.22 + k * 0.28));
                    for (let c = 0; c < 2; c++) {
                        const ox = cxChev + dirSign * (c * 5 - 2.5);
                        ctx.beginPath();
                        ctx.moveTo(ox - dirSign * 4, cyChev - 4.5);
                        ctx.lineTo(ox + dirSign * 1.5, cyChev);
                        ctx.lineTo(ox - dirSign * 4, cyChev + 4.5);
                        ctx.stroke();
                    }
                }
                ctx.restore();
            }
        }

        // 1. 中段倾台生效区间微光凹槽指示（无虚线细框、无挡板文字，纯材质刻度表达）
        if (tz) {
            const activeAlpha = tiltWindowState === 'active'
                ? (0.10 + 0.035 * Math.sin(ts * 0.009))
                : 0.032;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(tz.leftStartX, tz.yStart);
            ctx.lineTo(tz.rightStartX, tz.yStart);
            ctx.lineTo(tz.rightEndX, tz.yEnd);
            ctx.lineTo(tz.leftEndX, tz.yEnd);
            ctx.closePath();
            ctx.fillStyle = tiltWindowState === 'active'
                ? `rgba(16, 185, 129, ${activeAlpha.toFixed(3)})`
                : `rgba(196, 154, 69, ${activeAlpha.toFixed(3)})`;
            ctx.fill();

            // 两侧嵌铜刻度短榫（替代细虚线框与提示字）
            const tickColor = tiltWindowState === 'active'
                ? 'rgba(110, 231, 183, 0.72)'
                : 'rgba(196, 154, 69, 0.36)';
            ctx.fillStyle = tickColor;
            for (const [lx, rx, ty] of [
                [tz.leftStartX, tz.rightStartX, tz.yStart],
                [tz.leftEndX, tz.rightEndX, tz.yEnd],
            ]) {
                ctx.fillRect(lx + 2, ty - 1.2, 8, 2.4);
                ctx.fillRect(rx - 10, ty - 1.2, 8, 2.4);
            }
            ctx.restore();
        }

        // 1.5 [Ver 14.0] 两侧立体厚实古铜/锻铁斜挡板（带倒角高光、实体厚度、阴影与铆钉，彻底告别纯细线框）
        if (layout.rails) {
            const drawForgedBaffle = (rail) => {
                const flash = session.railFlashes.get(rail.side) || 0;
                if (flash > 0) session.railFlashes.set(rail.side, Math.max(0, flash - dt * 4.2));
                const isLeft = rail.side === 'left';
                const plateThick = 10;
                // 沿法线反方向（向机台外侧）挤出厚实锻铁挡板体积
                const outNx = -rail.nx;
                const outNy = -rail.ny;
                const botFootY = layout.bucketTopY + layout.bucketH + 4;
                const ox1 = rail.x1 + outNx * plateThick;
                const oy1 = rail.y1 + outNy * plateThick;
                const ox2 = rail.x2 + outNx * plateThick;
                const oy2 = rail.y2 + outNy * plateThick;
                const footOuterX = isLeft ? Math.max(2, rail.x2 - plateThick) : Math.min(W - 2, rail.x2 + plateThick);

                ctx.save();
                // 底层投射阴影（世界左上光 -> 右下投影）
                ctx.beginPath();
                ctx.moveTo(rail.x1 + 2.4, rail.y1 + 3.4);
                ctx.lineTo(rail.x2 + 2.4, rail.y2 + 3.4);
                ctx.lineTo(rail.x2 + 2.4, botFootY + 2);
                ctx.lineTo(footOuterX + 2.4, botFootY + 2);
                ctx.lineTo(ox2 + 2.4, oy2 + 3.4);
                ctx.lineTo(ox1 + 2.4, oy1 + 3.4);
                ctx.closePath();
                ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
                ctx.fill();

                // 锻铁/暗古铜厚板主体
                const bodyGrad = ctx.createLinearGradient(ox1, oy1, rail.x2, rail.y2);
                bodyGrad.addColorStop(0, '#3e3529');
                bodyGrad.addColorStop(0.45, '#25201b');
                bodyGrad.addColorStop(1, '#14161f');
                ctx.beginPath();
                ctx.moveTo(rail.x1, rail.y1);
                ctx.lineTo(rail.x2, rail.y2);
                ctx.lineTo(rail.x2, botFootY);
                ctx.lineTo(footOuterX, botFootY);
                ctx.lineTo(ox2, oy2);
                ctx.lineTo(ox1, oy1);
                ctx.closePath();
                ctx.fillStyle = bodyGrad;
                ctx.fill();

                // 外侧深暗倒角边
                ctx.strokeStyle = '#090b10';
                ctx.lineWidth = 1.4;
                ctx.stroke();

                // 内部与球体碰撞面的立体古铜倒角高光棱
                const bevelGrad = ctx.createLinearGradient(rail.x1, rail.y1, rail.x2, rail.y2);
                bevelGrad.addColorStop(0, '#a16207');
                bevelGrad.addColorStop(0.32, '#e8cf8e');
                bevelGrad.addColorStop(0.68, '#d4a644');
                bevelGrad.addColorStop(1, '#92400e');
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.strokeStyle = flash > 0.12 ? '#ecfdf5' : bevelGrad;
                ctx.lineWidth = 3.2;
                ctx.beginPath();
                ctx.moveTo(rail.x1, rail.y1);
                ctx.lineTo(rail.x2, rail.y2);
                ctx.lineTo(rail.x2, botFootY - 2);
                ctx.stroke();

                // 极细内棱受光亮线（固定世界左上光照高光）
                ctx.strokeStyle = flash > 0.12 ? 'rgba(255,255,255,0.92)' : 'rgba(254, 243, 199, 0.58)';
                ctx.lineWidth = 1.0;
                ctx.beginPath();
                ctx.moveTo(rail.x1 + outNx * 1.6, rail.y1 + outNy * 1.6);
                ctx.lineTo(rail.x2 + outNx * 1.6, rail.y2 + outNy * 1.6);
                ctx.stroke();

                // 挡板表面嵌入的 3D 古铜铆钉（沿斜面等距分布）
                const rivetSteps = 5;
                for (let rv = 0; rv <= rivetSteps; rv++) {
                    const f = rv / rivetSteps;
                    const rx = rail.x1 + (rail.x2 - rail.x1) * f + outNx * (plateThick * 0.52);
                    const ry = rail.y1 + (rail.y2 - rail.y1) * f + outNy * (plateThick * 0.52);
                    ctx.beginPath();
                    ctx.arc(rx + 0.7, ry + 1.0, 2.2, 0, Math.PI * 2);
                    ctx.fillStyle = 'rgba(2, 6, 16, 0.75)';
                    ctx.fill();

                    const rGrad = ctx.createRadialGradient(rx - 0.8, ry - 0.8, 0.3, rx, ry, 2.2);
                    rGrad.addColorStop(0, '#fef3c7');
                    rGrad.addColorStop(0.55, '#c49a45');
                    rGrad.addColorStop(1, '#451a03');
                    ctx.beginPath();
                    ctx.arc(rx, ry, 2.1, 0, Math.PI * 2);
                    ctx.fillStyle = rGrad;
                    ctx.fill();
                }
                ctx.restore();
            };
            drawForgedBaffle(layout.rails.left);
            drawForgedBaffle(layout.rails.right);

            // 护栏内壁 3D 车削黄铜导流凸铆（含阴影底座 + 固定左上高光）
            for (let bi = 0; bi < (layout.railBumpers || []).length; bi++) {
                const bmp = layout.railBumpers[bi];
                const bFlash = session.railFlashes.get(bmp.key) || 0;
                if (bFlash > 0) session.railFlashes.set(bmp.key, Math.max(0, bFlash - dt * 4.5));

                ctx.beginPath();
                ctx.arc(bmp.x + 1.0, bmp.y + 1.4, bmp.radius + 0.6, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
                ctx.fill();

                ctx.beginPath();
                ctx.arc(bmp.x, bmp.y, bmp.radius + 0.7, 0, Math.PI * 2);
                ctx.fillStyle = '#1c1917';
                ctx.fill();

                const bGrad = ctx.createRadialGradient(
                    bmp.x - bmp.radius * 0.36, bmp.y - bmp.radius * 0.36, 0.4,
                    bmp.x, bmp.y, bmp.radius
                );
                bGrad.addColorStop(0, bFlash > 0.1 ? '#ffffff' : '#fef3c7');
                bGrad.addColorStop(0.5, bFlash > 0.1 ? '#6ee7b7' : '#d97706');
                bGrad.addColorStop(1, '#451a03');
                ctx.beginPath();
                ctx.arc(bmp.x, bmp.y, bmp.radius, 0, Math.PI * 2);
                ctx.fillStyle = bGrad;
                ctx.fill();
            }
        }

        // 2. 顶部锻造古铜发射漏斗（立体倒角厚壁 + 内膛暗影 + 双铜钉）
        const funnelY = apex.topY - 22;
        const funnelX = W / 2;
        ctx.save();
        // 漏斗投影
        ctx.beginPath();
        ctx.moveTo(funnelX - 18, funnelY - 9);
        ctx.lineTo(funnelX + 22, funnelY - 9);
        ctx.lineTo(funnelX + 10, funnelY + 8);
        ctx.lineTo(funnelX - 6, funnelY + 8);
        ctx.closePath();
        ctx.fillStyle = 'rgba(2, 6, 16, 0.68)';
        ctx.fill();

        // 锻铁古铜厚漏斗外壳
        const fGrad = ctx.createLinearGradient(funnelX - 20, funnelY - 12, funnelX + 20, funnelY + 6);
        fGrad.addColorStop(0, '#785a2c');
        fGrad.addColorStop(0.32, '#c49a45');
        fGrad.addColorStop(0.55, '#3b3022');
        fGrad.addColorStop(1, '#18181f');
        ctx.beginPath();
        ctx.moveTo(funnelX - 20, funnelY - 12);
        ctx.lineTo(funnelX + 20, funnelY - 12);
        ctx.lineTo(funnelX + 8.5, funnelY + 6);
        ctx.lineTo(funnelX - 8.5, funnelY + 6);
        ctx.closePath();
        ctx.fillStyle = fGrad;
        ctx.fill();
        ctx.strokeStyle = session.state === 'dissolving'
            ? '#e879f9'
            : (board.feverActive ? '#fde047' : (tiltWindowState === 'active' ? '#34d399' : '#e8cf8e'));
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // 漏斗内部深暗喉口
        ctx.beginPath();
        ctx.moveTo(funnelX - 13, funnelY - 9);
        ctx.lineTo(funnelX + 13, funnelY - 9);
        ctx.lineTo(funnelX + 5, funnelY + 4.5);
        ctx.lineTo(funnelX - 5, funnelY + 4.5);
        ctx.closePath();
        ctx.fillStyle = '#090c14';
        ctx.fill();
        ctx.restore();

        // 3. 演出阶段 1：单/多素材弹珠汇入漏斗拆解裂变动画（0.48s）
        if (session.state === 'dissolving' && session.pendingMarbles.length > 0) {
            session.dissolveTimer += dt;
            const p = Math.min(1, session.dissolveTimer / session.dissolveDuration);
            const donorList = session.committedDonorRecipes.length > 0
                ? session.committedDonorRecipes
                : getSelectedDonorRecipes();
            if (p < 0.72 && donorList.length > 0) {
                const showList = donorList.slice(0, 5);
                const count = showList.length;
                for (let di = 0; di < count; di++) {
                    const rec = showList[di];
                    const spread = count > 1 ? ((di / (count - 1)) - 0.5) * 44 * (1 - p) : 0;
                    const shakeX = (Math.random() - 0.5) * 5 * p;
                    const shakeY = (Math.random() - 0.5) * 5 * p;
                    const orbX = funnelX + spread + shakeX;
                    const orbY = funnelY - 4 + (1 - p) * (-10 - Math.abs(spread) * 0.18) + shakeY;
                    const sprite = getAmmoTokenCanvas(rec, count > 1 ? 24 : 28);
                    const scale = (count > 1 ? 1.05 : 1.25) - p * 0.35;
                    ctx.save();
                    ctx.translate(orbX, orbY);
                    ctx.scale(scale, scale);
                    ctx.imageSmoothingEnabled = false;
                    ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
                    ctx.restore();
                }
                ctx.beginPath();
                ctx.arc(funnelX, funnelY - 4, 16 + p * 14, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(232, 121, 249, ${(0.82 - p * 0.5).toFixed(2)})`;
                ctx.lineWidth = 2;
                ctx.stroke();
            } else if (session.shockwaves.length === 0) {
                session.shockwaves.push({ x: funnelX, y: funnelY - 2, r: 6, maxR: 58, color: '#e879f9', life: 1 });
                spawnParticles(funnelX, funnelY - 2, '#f0abfc', 16, 3.2);
                audio.playGachaShakerClink?.(1.0);
                audio.playCatchSlotLatch?.(5, 0);
            }
            if (p >= 1) {
                session.state = 'dropping';
                if (session.fever.active) {
                    syncBoardFeverState({ triggerEffects: true, W, H });
                    if (session.fever.cursorTicks === 0) {
                        advanceFeverCursorStep(W, H, true);
                    }
                    els.sub.textContent = `🔥 狂热激活 · 保底≥×1 · 加成游标来回 +1`;
                } else {
                    els.sub.textContent = '微倾台面引导滚落 · 冲向高倍槽';
                }
                renderTrayBar();
                renderTallyAndAction();
            }
        }

        // 4. 演出阶段 2：按 ~240ms 间隔依次投放真实 2D 刚体属性弹珠（Fever 启动缓冲期间暂停新球出膛）
        if (session.state === 'dropping' && session.pendingMarbles.length > 0 && session.feverWarmupTimer <= 0) {
            session.dropElapsed += dt;
            const spawnInterval = 0.24;
            while (session.nextSpawnIndex < session.pendingMarbles.length
                && session.dropElapsed >= session.nextSpawnIndex * spawnInterval) {
                const marble = session.pendingMarbles[session.nextSpawnIndex++];
                const ball = spawnPhysicsBall(marble, layout);
                if (board.feverActive) {
                    ball.isFeverBall = true;
                }
                session.balls.push(ball);
                audio.playGachaShakerClink?.(ball.isFeverBall ? 1.0 : 0.72);
            }
        }

        // 5. 纯 2D 刚体物理步进（绝非预设路线插值）
        for (const ball of session.balls) {
            if (ball.landed) continue;
            const justLanded = stepPhysicsBall(ball, dt, layout, tilt, true);
            if (justLanded) {
                onBallLanded(ball, W, H);
            }
        }

        // 6. [Ver 14.0] 绘制 11 行 66 颗立体锻铁古铜圆钉（底座阴影 + 立体铜顶 + 固定左上高光）
        const shadowDx = 1.6 - tilt * 4.2;
        const shadowDy = 2.8;
        for (let i = 0; i < layout.pegs.length; i++) {
            const p = layout.pegs[i];
            const flash = session.pegFlashes.get(p.key) || 0;
            if (flash > 0) {
                session.pegFlashes.set(p.key, Math.max(0, flash - dt * 3.8));
                ctx.beginPath();
                ctx.arc(p.x, p.y, layout.pegR + 1.8 + flash * 5.2, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(110, 231, 183, ${(flash * 0.42).toFixed(2)})`;
                ctx.fill();
            }
            // 世界固定方向投影
            ctx.beginPath();
            ctx.arc(p.x + shadowDx * 0.55, p.y + shadowDy * 0.85, layout.pegR + 0.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(2, 6, 18, 0.72)';
            ctx.fill();

            // 锻铁嵌环底座
            ctx.beginPath();
            ctx.arc(p.x, p.y, layout.pegR + 0.85, 0, Math.PI * 2);
            ctx.fillStyle = '#1b1d26';
            ctx.fill();

            // 立体古铜/钢银凸顶
            const pegGrad = ctx.createRadialGradient(
                p.x - layout.pegR * 0.36, p.y - layout.pegR * 0.36, 0.35,
                p.x, p.y, layout.pegR
            );
            if (flash > 0.1) {
                pegGrad.addColorStop(0, '#ffffff');
                pegGrad.addColorStop(0.55, '#6ee7b7');
                pegGrad.addColorStop(1, '#065f46');
            } else {
                pegGrad.addColorStop(0, '#f3e7c9');
                pegGrad.addColorStop(0.45, '#b89657');
                pegGrad.addColorStop(0.85, '#5b4a2f');
                pegGrad.addColorStop(1, '#231d15');
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, layout.pegR, 0, Math.PI * 2);
            ctx.fillStyle = pegGrad;
            ctx.fill();

            // 固定世界左上高光点
            ctx.fillStyle = flash > 0.1 ? 'rgba(255,255,255,0.95)' : 'rgba(255, 251, 235, 0.82)';
            ctx.beginPath();
            ctx.arc(p.x - layout.pegR * 0.32, p.y - layout.pegR * 0.34, Math.max(0.7, layout.pegR * 0.28), 0, Math.PI * 2);
            ctx.fill();
        }

        // 7. [Ver 15.1] 绘制底部 12 个凹嵌炼金倍率槽（含 Fever 全槽抬升 + 金紫脉冲 + 加成游标来回 +1） + 13 道立体厚锻铁古铜分隔墙
        const upgradedSet = new Set(board.upgradedIndices || []);
        const mutatedSet = new Set(board.mutatedIndices || []);
        const feverActive = !!board.feverActive;
        const feverLiftedSet = new Set(feverActive ? (board.feverLiftedIndices || []) : []);
        const feverBonuses = Array.isArray(board.feverSlotBonuses) ? board.feverSlotBonuses : [];
        const feverCursorIdx = feverActive ? board.feverCursorIndex : -1;
        const feverCursorDir = board.feverCursorDir || 1;
        const feverPulse = 0.5 + 0.5 * Math.sin(ts * 0.0095);
        const trailMap = new Map();
        for (const tr of session.feverTrailSlots) {
            trailMap.set(tr.slot, Math.max(trailMap.get(tr.slot) || 0, tr.life));
        }

        // 底部锻铁托盘基座（微透底槽以便下方炽热炭火炉床辉光柔和映衬）
        ctx.save();
        ctx.fillStyle = feverActive ? 'rgba(20, 12, 33, 0.80)' : 'rgba(9, 11, 18, 0.84)';
        ctx.fillRect(layout.startX - 3, layout.bucketTopY + 1, layout.totalW + 6, layout.bucketH + 4);
        ctx.restore();

        for (let i = 0; i < board.bucketCount; i++) {
            const mult = board.buckets[i];
            const theme = getBucketTheme(mult);
            const r = getBucketRect(i, W, H);
            const flash = session.bucketFlashes.get(i) || 0;
            if (flash > 0) session.bucketFlashes.set(i, Math.max(0, flash - dt * 2.8));

            const popY = flash * 3;
            const slotBonus = feverActive ? (feverBonuses[i] || 0) : 0;
            const isFeverLifted = feverLiftedSet.has(i);
            const isFeverCursorHere = feverActive && i === feverCursorIdx;
            const trailLife = trailMap.get(i) || 0;
            const isMutated = mutatedSet.has(i) || slotBonus > 0;
            const wingBiasBoost = mult > 0 && ((tilt < -0.2 && i <= 3) || (tilt > 0.2 && i >= board.bucketCount - 4))
                ? Math.abs(tilt)
                : 0;

            ctx.save();
            if (flash > 0.05 || mult >= 2 || wingBiasBoost > 0 || isMutated || isFeverCursorHere || isFeverLifted) {
                ctx.shadowColor = isFeverCursorHere
                    ? '#fde047'
                    : (slotBonus > 0 || isFeverLifted ? '#e879f9' : (isMutated ? '#fde047' : theme.glow));
                ctx.shadowBlur = flash > 0.05
                    ? 14 * flash
                    : (isFeverCursorHere
                        ? 13 + feverPulse * 6
                        : (slotBonus > 0 || isFeverLifted ? 8 + feverPulse * 4 : (isMutated ? 8 : (mult >= 3 ? 8 + wingBiasBoost * 8 : 4 + wingBiasBoost * 7))));
            }
            // 凹嵌槽体内壁渐变（Fever 槽金紫辉光 / 普通暗曜石槽）
            const wellGrad = ctx.createLinearGradient(r.x, r.y + popY, r.x, r.y + popY + r.h);
            if (isFeverCursorHere) {
                wellGrad.addColorStop(0, '#701a75');
                wellGrad.addColorStop(0.5, '#581c87');
                wellGrad.addColorStop(1, '#2e1065');
            } else if (feverActive && (slotBonus > 0 || isFeverLifted)) {
                wellGrad.addColorStop(0, mult >= 4 ? '#7c2d12' : (mult >= 3 ? '#581c87' : '#3b1557'));
                wellGrad.addColorStop(0.55, theme.fill);
                wellGrad.addColorStop(1, '#1a0e29');
            } else {
                wellGrad.addColorStop(0, '#0a0e17');
                wellGrad.addColorStop(0.28, theme.fill);
                wellGrad.addColorStop(1, '#0c101a');
            }
            ctx.fillStyle = wellGrad;
            ctx.strokeStyle = flash > 0.1
                ? '#ffffff'
                : (isFeverCursorHere
                    ? '#fef08a'
                    : (slotBonus > 0
                        ? (feverPulse > 0.5 ? '#fde047' : '#f0abfc')
                        : (isFeverLifted
                            ? '#d946ef'
                            : (isMutated ? '#fde047' : (wingBiasBoost > 0.45 ? theme.text : theme.border)))));
            ctx.lineWidth = flash > 0.1 ? 2.2 : (isFeverCursorHere ? 2.3 : (slotBonus > 0 || isFeverLifted || isMutated || wingBiasBoost > 0.45 || upgradedSet.has(i) ? 1.6 : 1.1));
            ctx.beginPath();
            ctx.roundRect(r.x + 1.2, r.y + popY + 1, r.w - 2.4, r.h - 2, 4);
            ctx.fill();
            ctx.stroke();

            // Fever 游标拖尾残影 + 狂热内部金紫辉光
            if (isFeverCursorHere || trailLife > 0.05 || slotBonus > 0) {
                const auraGrad = ctx.createRadialGradient(r.cx, r.y + popY + r.h * 0.45, 2, r.cx, r.y + popY + r.h * 0.45, r.h * 0.65);
                const strength = isFeverCursorHere ? (0.34 + feverPulse * 0.24) : (trailLife * 0.28 + (slotBonus > 0 ? 0.16 : 0));
                auraGrad.addColorStop(0, `rgba(253, 224, 71, ${Math.min(0.62, strength).toFixed(2)})`);
                auraGrad.addColorStop(0.6, `rgba(232, 121, 249, ${Math.min(0.45, strength * 0.7).toFixed(2)})`);
                auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = auraGrad;
                ctx.fillRect(r.x + 1.5, r.y + popY + 1.5, r.w - 3, r.h - 3);
            }
            ctx.restore();

            // 槽位倍率标识 ×0..×4 与 Fever 加成角标（不遮挡倍率主字）
            ctx.fillStyle = isFeverCursorHere || mult >= 4 ? '#fef9c3' : (slotBonus > 0 ? '#fef08a' : theme.text);
            ctx.font = `900 ${r.w >= 30 ? 12 : 10.5}px "Microsoft YaHei", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`×${mult}`, r.cx, r.y + popY + r.h * (slotBonus > 0 || isMutated || upgradedSet.has(i) ? 0.62 : 0.52));

            if (slotBonus > 0) {
                ctx.fillStyle = mult >= PLINKO_FEVER_SLOT_CAP ? '#fde047' : '#f0abfc';
                ctx.font = '900 8px sans-serif';
                ctx.fillText(`+${slotBonus}`, r.cx, r.y + popY + 8);
            } else if (isMutated || upgradedSet.has(i) || isFeverLifted) {
                ctx.fillStyle = isFeverLifted ? '#f0abfc' : '#fde047';
                ctx.font = 'bold 8.5px sans-serif';
                ctx.fillText('✦', r.cx, r.y + popY + 8);
            }
        }

        // 7.5 [Ver 15.1] Fever 加成槽游标（Bonus Cursor）：贴合停靠槽顶沿的立体金紫倒三角指针（零遮挡倍率文字与圆钉）
        if (feverActive && feverCursorIdx >= 0 && feverCursorIdx < board.bucketCount) {
            const cr = getBucketRect(feverCursorIdx, W, H);
            const bob = Math.sin(ts * 0.018) * 1.4;
            const tipY = cr.y - 1.5 + bob;
            ctx.save();
            ctx.shadowColor = '#fde047';
            ctx.shadowBlur = 10;
            // 金紫光晕倒三角指针
            ctx.beginPath();
            ctx.moveTo(cr.cx, tipY);
            ctx.lineTo(cr.cx - 6.5, tipY - 7.5);
            ctx.lineTo(cr.cx + 6.5, tipY - 7.5);
            ctx.closePath();
            ctx.fillStyle = '#fde047';
            ctx.fill();
            ctx.strokeStyle = '#701a75';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            // 方向微翼（标明向左/向右巡游摆动）
            const dirX = feverCursorDir >= 0 ? cr.cx + 9.5 : cr.cx - 9.5;
            ctx.fillStyle = '#f0abfc';
            ctx.font = '900 8px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(feverCursorDir >= 0 ? '▶' : '◀', dirX, tipY - 4.2);
            ctx.restore();
        }

        // 13 道立体厚锻铁古铜分隔墙 + 车削古铜圆顶帽（带倒角高光与阴影）
        const divW = 4.2;
        for (let d = 0; d <= board.bucketCount; d++) {
            const divX = layout.startX + d * layout.colSpacing;
            const yTop = layout.bucketTopY;
            const wallH = layout.bucketH + 2;

            // 分隔墙右侧投射阴影
            ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
            ctx.fillRect(divX + divW * 0.35, yTop + 2, 2.2, wallH);

            // 锻铁古铜厚墙体（左亮倒角 -> 锻铁芯 -> 右暗边）
            const wallGrad = ctx.createLinearGradient(divX - divW / 2, yTop, divX + divW / 2, yTop);
            wallGrad.addColorStop(0, '#e8cf8e');
            wallGrad.addColorStop(0.28, '#9a7432');
            wallGrad.addColorStop(0.65, '#302820');
            wallGrad.addColorStop(1, '#12131a');
            ctx.fillStyle = wallGrad;
            ctx.fillRect(divX - divW / 2, yTop, divW, wallH);

            // 顶部 3D 古铜圆顶帽（带暗色底座圈 + 固定左上高光点）
            ctx.beginPath();
            ctx.arc(divX + 0.8, yTop + 1.2, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(2, 6, 16, 0.75)';
            ctx.fill();

            const capGrad = ctx.createRadialGradient(divX - 1.1, yTop - 1.1, 0.4, divX, yTop, 3.1);
            capGrad.addColorStop(0, '#fef9c3');
            capGrad.addColorStop(0.5, '#d4a644');
            capGrad.addColorStop(1, '#451a03');
            ctx.beginPath();
            ctx.arc(divX, yTop, 3.0, 0, Math.PI * 2);
            ctx.fillStyle = capGrad;
            ctx.fill();
        }
        // 底部整条锻铁古铜压脚横梁（收口立体质感）
        const baseBarY = layout.bucketTopY + layout.bucketH + 1;
        const baseBarGrad = ctx.createLinearGradient(0, baseBarY, 0, baseBarY + 5);
        baseBarGrad.addColorStop(0, '#c49a45');
        baseBarGrad.addColorStop(0.35, '#3b3022');
        baseBarGrad.addColorStop(1, '#0e1017');
        ctx.fillStyle = baseBarGrad;
        ctx.fillRect(layout.startX - divW / 2, baseBarY, layout.totalW + divW, 5);

        // 7.8 [Ver 16.0] 底部 Fever 能量条（精准对齐中间 6 个 ×0 槽 + 6 根黄铜导流管 + 启动缓冲倒灌动画）
        if (layout.feverBarRect) {
            const fb = layout.feverBarRect;
            const fState = session.fever || createPlinkoFeverState({ bucketCount: board.bucketCount });
            const fThreshold = Math.max(1, Number(fState.threshold) || PLINKO_FEVER_THRESHOLD);
            const fActive = !!board.feverActive;
            const warmupRatio = session.feverWarmupTimer > 0
                ? Math.max(0, Math.min(1, 1 - session.feverWarmupTimer / Math.max(0.01, session.feverWarmupTotal || PLINKO_FEVER_IGNITION_DELAY_SEC)))
                : 0;
            const barShakeY = (session.feverWarmupTimer > 0 && warmupRatio < 0.38)
                ? Math.sin(ts * 0.08) * 1.4
                : 0;
            const pulseMap = new Map();
            for (const fp of session.feverFeedPulses) {
                pulseMap.set(fp.bucket, Math.max(pulseMap.get(fp.bucket) || 0, fp.life));
            }

            // 6 根黄铜导流管：严格连接索引 3..8 的 ×0 槽底与下方能量条顶边
            for (let zi = PLINKO_ZERO_BUCKET_START; zi <= PLINKO_ZERO_BUCKET_END; zi++) {
                const zr = getBucketRect(zi, W, H);
                const pipeTop = baseBarY + 3;
                const pipeBot = fb.y + barShakeY;
                const pipeH = Math.max(2, pipeBot - pipeTop);
                const pipePulse = pulseMap.get(zi) || 0;
                ctx.fillStyle = '#2d2418';
                ctx.fillRect(zr.cx - 2.5, pipeTop, 5, pipeH);
                const seqFlipDone = warmupRatio >= 0.38 && ((zi - PLINKO_ZERO_BUCKET_START) / 6) <= ((warmupRatio - 0.38) / 0.42);
                if (pipePulse > 0.05 || fActive || session.feverWarmupTimer > 0) {
                    ctx.fillStyle = (fActive || seqFlipDone)
                        ? 'rgba(253, 224, 71, 0.85)'
                        : (session.feverWarmupTimer > 0 ? 'rgba(232, 121, 249, 0.85)' : `rgba(232, 121, 249, ${(0.35 + pipePulse * 0.65).toFixed(2)})`);
                    ctx.fillRect(zr.cx - 1.5, pipeTop, 3, pipeH);
                    if (pipePulse > 0.1) {
                        const orbY = pipeTop + (1 - pipePulse) * pipeH;
                        ctx.beginPath();
                        ctx.arc(zr.cx, orbY, 2.5, 0, Math.PI * 2);
                        ctx.fillStyle = '#fde047';
                        ctx.fill();
                    }
                }
                // Warm-up 第 2 阶段：0 倍槽按序向上翻升亮环
                if (session.feverWarmupTimer > 0 && warmupRatio >= 0.38) {
                    const slotStart = 0.38 + ((zi - PLINKO_ZERO_BUCKET_START) / 6) * 0.42;
                    if (warmupRatio >= slotStart && warmupRatio <= slotStart + 0.16) {
                        ctx.save();
                        ctx.strokeStyle = '#fde047';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(zr.x + 1, zr.y + 1, zr.w - 2, zr.h - 2);
                        ctx.restore();
                    }
                }
            }

            // 凹嵌 Fever 能量槽外框与进度
            const barY = fb.y + barShakeY;
            ctx.save();
            ctx.fillStyle = '#0a0d16';
            ctx.strokeStyle = (fActive || session.feverWarmupTimer > 0) ? '#fde047' : '#6b528c';
            ctx.lineWidth = (fActive || session.feverWarmupTimer > 0) ? 1.6 : 1.1;
            ctx.beginPath();
            ctx.roundRect(fb.x, barY, fb.w, fb.h, 4);
            ctx.fill();
            ctx.stroke();

            const innerX = fb.x + 2;
            const innerY = barY + 2;
            const innerW = Math.max(4, fb.w - 4);
            const innerH = Math.max(4, fb.h - 4);
            const persistFrac = fActive || session.feverWarmupTimer > 0
                ? 1
                : Math.min(1, (fState.persistentFever || 0) / fThreshold);
            const tempFrac = fActive || session.feverWarmupTimer > 0
                ? 0
                : Math.min(1 - persistFrac, (fState.temporaryFever || 0) / fThreshold);

            if (persistFrac > 0) {
                const pGrad = ctx.createLinearGradient(innerX, innerY, innerX + innerW * persistFrac, innerY);
                pGrad.addColorStop(0, '#c026d3');
                pGrad.addColorStop(0.55, '#f59e0b');
                pGrad.addColorStop(1, '#fde047');
                ctx.fillStyle = pGrad;
                ctx.fillRect(innerX, innerY, innerW * persistFrac, innerH);
            }
            if (tempFrac > 0) {
                ctx.fillStyle = 'rgba(232, 121, 249, 0.58)';
                ctx.fillRect(innerX + innerW * persistFrac, innerY, innerW * tempFrac, innerH);
            }

            // 10 格刻度线
            ctx.fillStyle = 'rgba(9, 11, 18, 0.55)';
            for (let t = 1; t < 10; t++) {
                const tx = innerX + (innerW * t) / 10;
                ctx.fillRect(tx - 0.5, innerY, 1, innerH);
            }

            // 极简居中读数
            ctx.font = '900 9px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fef9c3';
            const barText = fActive
                ? `🔥 狂热激活 +${fState.totalBonusApplied}`
                : (session.feverWarmupTimer > 0
                    ? '🔥 狂热 FEVER 满条 蓄势…'
                    : `狂热 FEVER ${formatFeverNum(fState.totalFever)}/${fThreshold}`);
            ctx.fillText(barText, fb.x + fb.w * 0.5, barY + fb.h * 0.5 + 0.5);
            ctx.restore();
        }

        // 8. [Ver 14.0] 绘制真实物理自转元素弹珠（仅内部纹样随 ball.rot 旋转；底部投影与左上外高光严格锁定世界方向）
        for (const ball of session.balls) {
            if (ball.landed) continue;
            const meta = getAttrMeta(ball.marble.key);
            const spec = MARBLE_VISUAL_MAP[ball.marble.key] || MARBLE_VISUAL_MAP.damage;
            const x = ball.x;
            const y = ball.y;
            const isConc = (ball.marble.weight || 1) > 1;
            const visualR = isConc ? layout.ballR * 1.16 : layout.ballR * 1.02;

            const isFever = !!(ball.isFeverBall || board.feverActive);
            ball.trail.push({ x, y });
            if (ball.trail.length > 8) ball.trail.shift();
            for (let k = 0; k < ball.trail.length; k++) {
                const pt = ball.trail[k];
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 2.6 + k * 0.4, 0, Math.PI * 2);
                ctx.fillStyle = isFever ? (k % 2 === 0 ? '#fde047' : '#e879f9') : meta.color;
                ctx.globalAlpha = ((k + 1) / ball.trail.length) * (isFever ? 0.52 : 0.36);
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            // (a) Fever 狂热珠：金紫炼金炙热光环
            if (isFever) {
                const fHalo = 0.55 + 0.35 * Math.sin(ts * 0.014);
                ctx.save();
                ctx.beginPath();
                ctx.arc(x, y, visualR + 3.8, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(253, 224, 71, ${fHalo.toFixed(2)})`;
                ctx.lineWidth = 1.8;
                ctx.stroke();
                ctx.restore();
            }

            // 处于中段倾台微调窗且玩家正在倾台时，为弹珠叠加清脆绿金微调光环
            if ((ball.tiltFactor || 0) > 0.1 && Math.abs(tilt) > 0.06) {
                ctx.beginPath();
                ctx.arc(x, y, layout.ballR + 3.4, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(52, 211, 153, ${(ball.tiltFactor * 0.72).toFixed(2)})`;
                ctx.lineWidth = 1.4;
                ctx.stroke();
            }

            // (b) 全站统一 5 档金属立体弹珠渲染器（世界固定左上高光 + 右下投影 + 仅内部核心随 ball.rot 自转）
            const ballTier = resolvePlinkoMarbleTier(ball.marble.key, {
                isConcentrated: isConc,
                isFeverBall: isFever,
            });
            drawMetallicMarble(ctx, {
                x,
                y,
                radius: visualR,
                type: ball.marble.key,
                tier: ballTier,
                rot: ball.rot || 0,
                ts,
                shadow: true,
                expressRail: isFever || isConc,
                showRarityRing: true,
            });
        }

        // 8.5 [Ver 13.4] 3D 透视镜头慢动作逐颗元素特写演出：
        // 每种收获属性依次从主弹深处飘出 → 推近至镜头前（慢动作 + 轻轻立体晃动展示）→ 退入 3D 倾斜环绕轨 → 全员共振融核爆发
        if (session.state === 'evolving' && session.evoPlan && !session.evoPlan.skipEvolution) {
            const plan = session.evoPlan;
            const items = Array.isArray(plan.showcaseItems) && plan.showcaseItems.length > 0
                ? plan.showcaseItems
                : plan.orbs;
            const showcaseEnd = plan.showcaseEndSec ?? plan.gatherEndSec;
            const chargeEnd = plan.showcaseChargeEndSec ?? plan.chargeEndSec;
            const impactAt = plan.showcaseImpactSec ?? plan.impactSec;
            const burstDur = plan.showcaseBurstRevealSec ?? plan.burstRevealSec;
            const glideDur = plan.showcaseGlideUpSec ?? plan.glideUpSec;
            const totalDur = plan.showcaseTotalDuration ?? plan.totalDuration;
            const slowScale = plan.showcaseSlowMoScale || 0.24;

            session.evoTimer += dt;
            const t = session.evoTimer;

            // 查找当前正在镜头前特写展示的元素珠
            let activeHero = null;
            let activeHeroHover = false;
            let activeHeroHoverP = 0;
            for (const item of items) {
                if (t >= item.startSec && t < item.endSec) {
                    activeHero = item;
                    if (t >= item.emergeEndSec && t < item.hoverEndSec) {
                        activeHeroHover = true;
                        activeHeroHoverP = (t - item.emergeEndSec) / Math.max(0.01, item.hoverEndSec - item.emergeEndSec);
                    }
                    break;
                }
            }

            // 慢动作时间膨胀：当元素珠停在屏幕前方特写微晃时，背景环阵与星尘降至 0.24× 梦幻慢速
            const bgTimeScale = activeHeroHover ? slowScale : 1.0;
            session.evoBgTime = (session.evoBgTime || 0) + dt * bgTimeScale;
            const bgT = session.evoBgTime;

            const cx = W * 0.5;
            const cy = H * 0.50;
            const showcaseY = Math.max(44, H * 0.19);
            const orbitRx = Math.min(72, Math.max(52, W * 0.24));
            const orbitRy = orbitRx * 0.44;
            const FOCAL = 270;

            // 轻微 3D 镜头呼吸偏移（随当前特写元素柔和跟拍）
            const camShiftX = activeHeroHover ? Math.sin(activeHeroHoverP * Math.PI * 2.1) * 5.5 : Math.sin(bgT * 1.1) * 2;
            const camShiftY = activeHeroHover ? Math.cos(activeHeroHoverP * Math.PI * 1.6) * 3.0 : Math.cos(bgT * 0.9) * 1.5;

            const project3D = (wx, wy, wz) => {
                const denom = Math.max(52, FOCAL + wz);
                const persp = FOCAL / denom;
                return {
                    sx: cx + (wx - camShiftX) * persp,
                    sy: cy + (wy - camShiftY) * persp,
                    scale: persp,
                    z: wz,
                };
            };

            // 深曜石暗金炼金背景蒙层（慢动作特写期加重暗角，把注意力精准聚焦到镜头前元素）
            ctx.save();
            const bgDim = Math.min(0.92, (t / 0.20) * (activeHeroHover ? 0.92 : 0.86));
            ctx.fillStyle = `rgba(6, 9, 16, ${bgDim.toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);

            // 慢动作特写时柔和放射光晕与暗角景深
            if (activeHeroHover && activeHero) {
                const heroGlow = ctx.createRadialGradient(cx, cy - 10, 12, cx, cy - 10, Math.max(W, H) * 0.56);
                heroGlow.addColorStop(0, `${activeHero.color}38`);
                heroGlow.addColorStop(0.45, 'rgba(196, 154, 69, 0.08)');
                heroGlow.addColorStop(1, 'rgba(4, 6, 12, 0.45)');
                ctx.fillStyle = heroGlow;
                ctx.fillRect(0, 0, W, H);
            }
            ctx.restore();

            if (t < impactAt) {
                const inHold = t >= showcaseEnd && t < chargeEnd;
                const inImplode = t >= chargeEnd;
                const implodeP = inImplode
                    ? Math.max(0, Math.min(1, (t - chargeEnd) / Math.max(0.01, impactAt - chargeEnd)))
                    : 0;

                // 3D 倾斜炼金双环（随 bgT 受慢动作调制）
                ctx.save();
                ctx.translate(cx - camShiftX * 0.45, cy - camShiftY * 0.45);
                ctx.scale(1, 0.46);
                ctx.rotate(bgT * (inImplode ? 2.6 : (inHold ? 1.7 : 0.75)));
                ctx.strokeStyle = inImplode
                    ? 'rgba(232, 207, 142, 0.85)'
                    : (inHold ? 'rgba(196, 154, 69, 0.72)' : 'rgba(148, 163, 184, 0.36)');
                ctx.lineWidth = inHold || inImplode ? 2.4 : 1.6;
                ctx.beginPath();
                ctx.arc(0, 0, orbitRx + 8, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([7, 6]);
                ctx.beginPath();
                ctx.arc(0, 0, Math.max(26, orbitRx - 18), 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();

                if (inHold && !session.evoChargePlayed) {
                    session.evoChargePlayed = true;
                    audio.playFusionCharge();
                    session.shockwaves.push({ x: cx, y: cy, r: orbitRx + 10, maxR: orbitRx - 10, color: '#e8cf8e', life: 0.9 });
                }

                // 计算所有已登场元素珠的 3D 空间坐标，按 Z 深度画家算法排序（后环在主弹后，前环与镜头特写在主弹前！）
                const renderQueue = [];
                for (const item of items) {
                    if (t < item.startSec) continue;

                    let wx = 0, wy = 0, wz = 0;
                    let isHero = false;
                    let isHover = false;
                    let wobbleRot = 0;
                    let trailPts = null;

                    if (t < item.emergeEndSec) {
                        // Beat A：从主弹核心螺旋飘向镜头前方（z: +45 → -158）
                        isHero = true;
                        const p = Math.max(0, Math.min(1, (t - item.startSec) / Math.max(0.01, item.emergeEndSec - item.startSec)));
                        const ease = 1 - Math.pow(1 - p, 3);
                        const arcAng = item.orbitAngle * 0.4 + (1 - ease) * 1.4;
                        wx = Math.cos(arcAng) * 32 * (1 - ease);
                        wy = 16 * (1 - ease) - 10 * ease - Math.sin(p * Math.PI) * 18;
                        wz = 45 + (-158 - 45) * ease;
                        if (!item.announced) {
                            item.announced = true;
                            spawnParticles(cx, cy, item.color, 8, 2.2);
                        }
                        const pPrev = Math.max(0, p - 0.18);
                        const ePrev = 1 - Math.pow(1 - pPrev, 3);
                        const aPrev = item.orbitAngle * 0.4 + (1 - ePrev) * 1.4;
                        trailPts = {
                            wx: Math.cos(aPrev) * 32 * (1 - ePrev),
                            wy: 16 * (1 - ePrev) - 10 * ePrev - Math.sin(pPrev * Math.PI) * 18,
                            wz: 45 + (-158 - 45) * ePrev,
                        };
                    } else if (t < item.hoverEndSec) {
                        // Beat B：慢动作镜头前特写悬停 + 立体微微晃动展示
                        isHero = true;
                        isHover = true;
                        const hp = Math.max(0, Math.min(1, (t - item.emergeEndSec) / Math.max(0.01, item.hoverEndSec - item.emergeEndSec)));
                        wx = Math.sin(hp * Math.PI * 2.3) * 8.5;
                        wy = -10 + Math.cos(hp * Math.PI * 1.8) * 4.8;
                        wz = -158 - Math.sin(hp * Math.PI) * 14;
                        wobbleRot = Math.sin(hp * Math.PI * 2.3) * 0.16;
                        if (!item.hoverPlayed) {
                            item.hoverPlayed = true;
                            audio.playFusionOrbShowcase(item.key, item.idx, item.amount);
                            pulseHaptic(8);
                            session.shockwaves.push({ x: cx, y: cy - 16, r: 16, maxR: 78, color: item.color, life: 0.85 });
                            spawnParticles(cx, cy - 14, item.color, 12, 2.6);
                        }
                    } else if (t < item.endSec) {
                        // Beat C：从镜头前优雅回撤落入 3D 倾斜环绕轨
                        const rp = Math.max(0, Math.min(1, (t - item.hoverEndSec) / Math.max(0.01, item.endSec - item.hoverEndSec)));
                        const ease = rp * rp * (3 - 2 * rp);
                        const orbAng = item.orbitAngle + bgT * 1.15;
                        const tx = Math.cos(orbAng) * orbitRx;
                        const ty = Math.sin(orbAng) * orbitRy;
                        const tz = Math.sin(orbAng) * 58;
                        wx = tx * ease;
                        wy = -10 * (1 - ease) + ty * ease - Math.sin(rp * Math.PI) * 14;
                        wz = -158 + (tz - (-158)) * ease;
                        trailPts = { wx: wx * 0.72, wy: wy * 0.72, wz: wz - 22 };
                    } else if (!inImplode) {
                        // 已入轨：沿 3D 椭圆公转（慢动作特写期间同样放慢）
                        const orbAng = item.orbitAngle + bgT * (inHold ? 2.1 : 1.15);
                        const shrink = inHold ? 1 - Math.sin(((t - showcaseEnd) / Math.max(0.01, chargeEnd - showcaseEnd)) * Math.PI) * 0.12 : 1;
                        wx = Math.cos(orbAng) * orbitRx * shrink;
                        wy = Math.sin(orbAng) * orbitRy * shrink;
                        wz = Math.sin(orbAng) * 58 * shrink;
                    } else {
                        // Beat D：齐心螺旋向心撞入主弹
                        const orbAng = item.orbitAngle + bgT * 1.6 + implodeP * Math.PI * 1.55;
                        const dist = 1 - Math.pow(implodeP, 2.1);
                        wx = Math.cos(orbAng) * orbitRx * dist;
                        wy = Math.sin(orbAng) * orbitRy * dist;
                        wz = Math.sin(orbAng) * 58 * dist;
                        trailPts = {
                            wx: Math.cos(orbAng - 0.35) * orbitRx * (dist + 0.25),
                            wy: Math.sin(orbAng - 0.35) * orbitRy * (dist + 0.25),
                            wz: Math.sin(orbAng - 0.35) * 58 * (dist + 0.25),
                        };
                    }

                    const proj = project3D(wx, wy, wz);
                    renderQueue.push({ kind: 'orb', z: wz, item, proj, isHero, isHover, wobbleRot, trailPts });
                }

                // 中心主弹入深度队列（z = 0）
                const shakeAmp = inImplode ? 5.5 * implodeP : (inHold ? 1.8 : 0);
                const coreProj = project3D(
                    shakeAmp > 0 ? (Math.random() - 0.5) * shakeAmp : 0,
                    shakeAmp > 0 ? (Math.random() - 0.5) * shakeAmp : 0,
                    0
                );
                renderQueue.push({ kind: 'core', z: 0, proj: coreProj });

                // 画家算法：由远及近绘制（z 大的先画，z 小/负的镜头前元素最后画）
                renderQueue.sort((a, b) => b.z - a.z);

                for (const node of renderQueue) {
                    if (node.kind === 'core') {
                        ctx.save();
                        if (activeHeroHover) ctx.globalAlpha = 0.52;
                        drawCompositeAmmo(ctx, session.beforeRecipe || {}, {
                            x: node.proj.sx,
                            y: node.proj.sy,
                            radius: (20 + implodeP * 4 + (inHold ? 1.6 : 0)) * node.proj.scale,
                            time: bgT * 2.2,
                            angle: -Math.PI / 2,
                            animated: true,
                        });
                        ctx.restore();
                        continue;
                    }

                    const { item, proj, isHero, isHover, wobbleRot, trailPts } = node;
                    if (inHold) {
                        ctx.save();
                        ctx.strokeStyle = item.color;
                        ctx.globalAlpha = 0.45;
                        ctx.lineWidth = 1.5;
                        ctx.beginPath();
                        ctx.moveTo(proj.sx, proj.sy);
                        ctx.lineTo(coreProj.sx, coreProj.sy);
                        ctx.stroke();
                        ctx.restore();
                    }

                    if (trailPts) {
                        const tp = project3D(trailPts.wx, trailPts.wy, trailPts.wz);
                        ctx.save();
                        ctx.strokeStyle = item.color;
                        ctx.globalAlpha = 0.58;
                        ctx.lineWidth = Math.max(1.8, 2.8 * proj.scale);
                        ctx.lineCap = 'round';
                        ctx.beginPath();
                        ctx.moveTo(proj.sx, proj.sy);
                        ctx.lineTo(tp.sx, tp.sy);
                        ctx.stroke();
                        ctx.restore();
                    }

                    const orbCanvas = getElementalMarbleCanvas(item.key, item.amount > 1);
                    const baseSz = isHero ? 26 : 19;
                    const drawSz = Math.max(13, Math.min(72, baseSz * proj.scale));

                    ctx.save();
                    // 远景弱化营造真实 3D 景深
                    if (!isHero && proj.z > 10) ctx.globalAlpha = activeHeroHover ? 0.34 : 0.70;
                    else if (!isHero && activeHeroHover) ctx.globalAlpha = 0.46;

                    ctx.translate(proj.sx, proj.sy);
                    if (wobbleRot) ctx.rotate(wobbleRot);

                    // 镜头前特写光环与倾斜星轨
                    if (isHero) {
                        const auraR = drawSz * 0.92;
                        const auraG = ctx.createRadialGradient(0, 0, drawSz * 0.16, 0, 0, auraR);
                        auraG.addColorStop(0, `${item.color}88`);
                        auraG.addColorStop(0.6, `${item.color}28`);
                        auraG.addColorStop(1, 'rgba(0,0,0,0)');
                        ctx.fillStyle = auraG;
                        ctx.beginPath();
                        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
                        ctx.fill();

                        ctx.save();
                        ctx.scale(1, 0.42);
                        ctx.rotate(t * 2.2);
                        ctx.strokeStyle = isHover ? '#f3dfaa' : item.color;
                        ctx.globalAlpha = 0.72;
                        ctx.lineWidth = 1.6;
                        ctx.beginPath();
                        ctx.arc(0, 0, drawSz * 0.68, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.restore();
                    }

                    ctx.drawImage(orbCanvas, Math.round(-drawSz / 2), Math.round(-drawSz / 2), Math.round(drawSz), Math.round(drawSz));

                    // 数量微标（层数 > 1）
                    if (item.amount > 1 && !isHero) {
                        ctx.fillStyle = '#0b0d12';
                        ctx.beginPath();
                        ctx.arc(drawSz * 0.34, drawSz * 0.34, 6.5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.fillStyle = '#f3dfaa';
                        ctx.font = '900 8.5px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(`+${item.amount}`, drawSz * 0.34, drawSz * 0.35);
                    }
                    ctx.restore();

                    // 慢动作特写期：在镜头前元素正下方清晰展示元素名牌（黑曜石底板 + 古铜边 + 属性高对比字）
                    if (isHover) {
                        const plaqueY = Math.min(H - 36, proj.sy + drawSz * 0.68 + 14);
                        const labelText = `${item.icon} ${item.callout}`;
                        ctx.save();
                        ctx.font = '900 13.5px "Microsoft YaHei", sans-serif';
                        const tw = Math.max(94, ctx.measureText(labelText).width + 26);
                        const th = 26;
                        ctx.fillStyle = 'rgba(15, 18, 24, 0.94)';
                        ctx.strokeStyle = item.color;
                        ctx.lineWidth = 1.5;
                        ctx.beginPath();
                        ctx.roundRect(proj.sx - tw / 2, plaqueY - th / 2, tw, th, 7);
                        ctx.fill();
                        ctx.stroke();
                        ctx.fillStyle = '#f8fafc';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(labelText, proj.sx, plaqueY + 0.5);
                        ctx.restore();
                    }
                }

                // 底部紧凑进度提示
                ctx.save();
                ctx.fillStyle = inHold || inImplode ? '#e8cf8e' : '#cbd3dc';
                ctx.font = '800 11px "Microsoft YaHei", sans-serif';
                ctx.textAlign = 'center';
                const shownCount = items.filter(o => t >= o.startSec).length;
                ctx.fillText(
                    inImplode ? '✦ 齐心融核 · 形态蜕变 ✦'
                    : (inHold ? '✦ 元素共鸣 · 蓄力注入 ✦'
                    : (activeHeroHover ? `✦ 慢动作特写 (${shownCount}/${items.length}) ✦` : `✦ 元素凝聚 (${shownCount}/${items.length}) ✦`)),
                    cx,
                    H - 12
                );
                ctx.restore();
            } else {
                // 阶段 3b：向心撞击爆发光爆 → 进化后的大号新形态平滑上移至顶部展示区！
                if (!session.evoBurstPlayed) {
                    session.evoBurstPlayed = true;
                    session.shockwaves.push({ x: cx, y: cy, r: 8, maxR: 124, color: '#e8cf8e', life: 1 });
                    session.shockwaves.push({ x: cx, y: cy, r: 4, maxR: 84, color: '#67e8f9', life: 1 });
                    spawnParticles(cx, cy, '#e8cf8e', 28, 4.4);
                    spawnParticles(cx, cy, '#f472b6', 14, 3.2);
                    audio.playFusionBurst(plan.totalGain);
                    pulseHaptic([16, 20, 26]);
                    renderAltarSockets();
                    pulseMainSocket();
                }

                const postT = t - impactAt;
                const revealP = Math.max(0, Math.min(1, postT / Math.max(0.01, burstDur)));
                const glideP = postT <= burstDur
                    ? 0
                    : Math.max(0, Math.min(1, (postT - burstDur) / Math.max(0.01, glideDur)));
                const glideEase = 1 - Math.pow(1 - glideP, 3);
                const curY = cy + (showcaseY - cy) * glideEase;
                const popScale = 1 + Math.sin(Math.min(1, revealP * 1.25) * Math.PI) * 0.30 * (1 - glideEase);

                const flashA = Math.max(0, 1 - revealP * 1.55);
                if (flashA > 0) {
                    const g = ctx.createRadialGradient(cx, curY, 4, cx, curY, 100);
                    g.addColorStop(0, `rgba(254, 249, 195, ${flashA * 0.94})`);
                    g.addColorStop(0.5, `rgba(212, 166, 68, ${flashA * 0.45})`);
                    g.addColorStop(1, 'rgba(212, 166, 68, 0)');
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(cx, curY, 100, 0, Math.PI * 2);
                    ctx.fill();
                }

                drawCompositeAmmo(ctx, session.simulation?.product || session.beforeRecipe || {}, {
                    x: cx,
                    y: curY,
                    radius: 25 * popScale,
                    time: ts * 0.006,
                    angle: -Math.PI / 2,
                    animated: true,
                });
                ctx.save();
                ctx.fillStyle = '#f3dfaa';
                ctx.font = '900 12.5px "Microsoft YaHei", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('✦ 形态进化升级 ✦', cx, curY + 42);
                ctx.restore();
            }

            if (t >= totalDur) {
                completeEvolutionToSettled(W, H, { zeroGain: false });
            }
        }

        // 8.6 [Ver 13.0] 结算后持续在舞台上方展示区保留进化后的大号新形态弹珠（不删除、持续呼吸发光、承接下方对照板）
        if (session.state === 'settled' && session.evoShowcaseActive && session.simulation?.product) {
            const cx = W * 0.5;
            const showcaseY = Math.max(44, H * 0.19);
            const breath = Math.sin(ts * 0.0045);

            ctx.save();
            ctx.fillStyle = 'rgba(3, 7, 18, 0.92)';
            ctx.fillRect(0, 0, W, H);

            // 顶部展示台放射金晕
            const glow = ctx.createRadialGradient(cx, showcaseY, 6, cx, showcaseY, 82);
            glow.addColorStop(0, `rgba(251, 191, 36, ${(0.34 + breath * 0.08).toFixed(3)})`);
            glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.14)');
            glow.addColorStop(1, 'rgba(2, 6, 23, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(cx, showcaseY, 82, 0, Math.PI * 2);
            ctx.fill();

            // 旋转炼金光环
            ctx.save();
            ctx.translate(cx, showcaseY);
            ctx.rotate(ts * 0.0012);
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.arc(0, 0, 34 + breath * 1.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            // 向下连接右侧新形态对照板的淡金流光线
            const beamGrad = ctx.createLinearGradient(cx, showcaseY + 26, W * 0.72, H * 0.38);
            beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
            beamGrad.addColorStop(1, 'rgba(253, 224, 71, 0.05)');
            ctx.strokeStyle = beamGrad;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(cx, showcaseY + 24);
            ctx.quadraticCurveTo(W * 0.62, showcaseY + 34, W * 0.72, H * 0.37);
            ctx.stroke();

            // 保留的进化大号新形态弹珠本体
            drawCompositeAmmo(ctx, session.simulation.product, {
                x: cx,
                y: showcaseY,
                radius: 25 + breath * 1.6,
                time: ts * 0.0055,
                angle: -Math.PI / 2,
                animated: true,
            });

            const prodModel = buildBulletCardModel(session.simulation.product, session.primary.index);
            ctx.fillStyle = '#fef08a';
            ctx.font = '900 11.5px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`✦ 新形态 · ${prodModel.shapeLabel}${prodModel.tier > 0 ? ` ★${prodModel.tier}` : ''} ✦`, cx, showcaseY + 38);
            ctx.restore();
        }

        // 9. 能量流光弧线：从倍率槽飞向主弹炉膛，抵达时触发主弹脉冲
        for (let i = session.infusionBeams.length - 1; i >= 0; i--) {
            const bm = session.infusionBeams[i];
            bm.t += dt / bm.dur;
            if (bm.t >= 1) {
                session.infusionBeams.splice(i, 1);
                pulseMainSocket();
                spawnParticles(bm.tx, bm.ty + 4, bm.color, 6, 2.0);
                continue;
            }
            const u = 1 - bm.t;
            const px = u * u * bm.sx + 2 * u * bm.t * bm.cx + bm.t * bm.t * bm.tx;
            const py = u * u * bm.sy + 2 * u * bm.t * bm.cy + bm.t * bm.t * bm.ty;
            ctx.save();
            ctx.shadowColor = bm.color;
            ctx.shadowBlur = 10;
            ctx.fillStyle = bm.color;
            ctx.beginPath();
            ctx.arc(px, py, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(px, py, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 10. 冲击波、粒子与倍率飘字
        for (let i = session.shockwaves.length - 1; i >= 0; i--) {
            const sw = session.shockwaves[i];
            sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 8);
            sw.life -= dt * 2.4;
            if (sw.life <= 0) { session.shockwaves.splice(i, 1); continue; }
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
            ctx.strokeStyle = sw.color;
            ctx.globalAlpha = Math.max(0, sw.life * 0.8);
            ctx.lineWidth = 2.2;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        for (let i = session.particles.length - 1; i >= 0; i--) {
            const p = session.particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.14;
            p.life -= dt * 2.1;
            if (p.life <= 0) { session.particles.splice(i, 1); continue; }
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        for (let i = session.floatTexts.length - 1; i >= 0; i--) {
            const ft = session.floatTexts[i];
            ft.y -= dt * 32;
            ft.life -= dt * 1.15;
            if (ft.life <= 0) { session.floatTexts.splice(i, 1); continue; }
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.4));
            ctx.font = `900 ${Math.round(12 * ft.scale)}px "Microsoft YaHei", sans-serif`;
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 3;
            ctx.strokeText(ft.text, ft.x, ft.y);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, ft.x, ft.y);
            ctx.restore();
        }

        ctx.restore();
        session.rafId = requestAnimationFrame(drawFrame);
    };

    activeSessions.set(game, session);
    session.pause = game.sys_acquirePauseLease?.('plinko_fusion');
    syncBoardFeverState();
    container.appendChild(root);
    renderAllDom();
    session.rafId = requestAnimationFrame(drawFrame);
    return true;
}
