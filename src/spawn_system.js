import { 
    META_SHOP_CONFIG, ATTRIBUTES_FOR_SHOP, setDeepValue, CONFIG, RELIC_DB, SKILL_DB, ENEMY_CURVE_CONFIG, BETA_GOLEM_COMBAT
} from './config.js';
import { 
    Vec2, MarbleDefinition, SpecialSlot, FortuneWheel, Peg, DropBall, Enemy, SwordQi, BetaGolem,
    SlashAnim, SonSword, Projectile, CloneSpore, Particle, SlashEffect, CollectionBeam, 
    Shockwave, ImpactBlastWave, AssimilationPulseWave, LaserBeam, FloatingText, EnergyOrb, LightningBolt, FireWave, HealWave, GreedyWheelEffect, DoomsdayClockEffect, AffixSkillVFX, showToast,
    rotateTowards, adjustColorBrightness, lerpColor, lerp, hexToRgba 
} from './entities.js';
import { getThemeSegment } from './utils/math_utils.js';
import { v154_calcHpScale, v154_calcBossMult, v154_calcCompoundRoundEnemyHp } from './entities/enemy.js';
import { showCombatHint } from './ui/formation_hint.js';
import { mainProjectileRecipe, nextProjectileEntityId, scatterCopies, scatterCopyAngle } from './combat/projectile_recipe.js';
import { clampSingleLayerSpecials } from './combat/attribute_scaling.js';
// [Ver 17.2] 分阶强化 / 散射 20% 编队（契约 A–E，命名空间导入以兼容并行落地）
import * as AttrScalingV2 from './combat/attribute_scaling.js';
import { UIManager, TrainingGround, TruthBook, TRUTH_BOOK_DATA } from './systems.js';
import { audio } from './audio.js';
import * as HudCombat from './pixel/hud_combat.js';
import { eventBus, EVENT_TYPES } from './event_bus.js';
import { getAmmoIconSrcByKey } from './bitmap_icons.js';
import { isPixelArtMode } from './render/art_mode.js';
import { captureEnemyDeathBody } from './pixel/enemy_render.js';
import { beginEnemyTransformation, rememberBossCrushVictim } from './pixel/enemy_transitions.js';
import { pixiAcquireParticleSprite, pixiIsActive } from './render/pixi_bridge.js';
import { interpolateAffixWeights, weightedRandom, getEliteDualAffixChance } from './utils/math_utils.js';
import { getEnemyHealthRound, getBossScheduleRoundAtOrAfter, predictBossIdFromHistory } from './utils/boss_schedule_utils.js';
import { calcCampaignRoundBaseEnemyHp, calcShotSynergyDampener } from './combat/damage_calc.js';
import { createTerrainEntity, getTerrainGridMetrics, spawnCampaignTerrainForRound } from './combat/crystal_terrain_system.js';
import { ecaEmit } from './campaign/eca_companion.js';
import { isCampaign100fMode } from './campaign/campaign_meta_economy.js';
import { getCampaignModifier } from './campaign/campaign_meta_talents.js';
import {
    ENEMY_WAVE_PRESETS,
    ENEMY_WAVE_PRESET_ARCHETYPES,
    DIRECTOR_SCRIPTS,
    DIRECTOR_SCRIPT_CONFIG,
    DIRECTOR_ACTOR_INTRO_ROUNDS,
    filterRandomEnemyAffixWeights,
    isBaseExclusiveEnemyAffix,
    isEnemyAffixAllowedForArchetype,
    normalizeEnemyAffixesForArchetype,
} from './wave_presets.js';

const DAMAGE_FLOATING_TEXT_RE = /(^|[\s(])[-−]\s*\d|^[^\d\n]{0,8}[-−]\s*\d|^(BOOM!|Burn|电弧|照射)\s*\+?\d/i;

const DAMAGE_PREFIX_COLOR_RULES = [
    [/火焰|灼烧|燃烧|过热|火伤|🔥/i, '#fb923c'],
    [/冰霜|冰冻|寒霜|冰伤|❄️/i, '#67e8f9'],
    [/闪电|雷电|电弧|雷伤|⚡/i, '#facc15'],
    [/剧毒|毒素|中毒|毒伤|毒爆|解冻|☠️/i, '#4ade80'],
    [/穿透/i, '#a855f7'],
    [/反弹|弹射/i, '#f472b6'],
    [/激光|照射/i, '#38bdf8'],
    [/物理|伤害|暴击|重击|塔/i, '#ef4444'],
];

/**
 * [v11.1] 伤害飘字纯色数字标准化：去除「XX伤害-1」「🔥-2」「⚡☠️3」「解冻☠️4」「照射+4」「塔-2」等冗余文字/emoji前缀，
 * 仅保留干净的 `-N` 并以对应元素纯色标识。
 */
export function normalizeDamageFloatDisplay(rawText, rawColor) {
    const str = String(rawText ?? '').trim();
    const m = str.match(/^(?:(?:火焰|冰霜|闪电|雷电|剧毒|毒素|中毒|灼烧|燃烧|物理|穿透|反弹|弹射|激光|回响|散射|爆破|风暴|风|过载|飞剑|照射|毒伤|火伤|冰伤|雷伤|解冻|毒爆|过热|塔|Burn|BOOM!|电弧)[\u4e00-\u9fa5⚡☠️🔥❄️💥☢️]{0,4}|[⚡☠️🔥❄️💥☢️]+)\s*(?:伤害|伤)?\s*[-−+]?\s*(\d+(?:\.\d+)?)$/i)
        || str.match(/^.+伤害\s*[-−+]?\s*(\d+(?:\.\d+)?)$/);
    if (!m) return { text: rawText, color: rawColor };
    let resolvedColor = rawColor;
    for (const [re, col] of DAMAGE_PREFIX_COLOR_RULES) {
        if (re.test(str)) { resolvedColor = col; break; }
    }
    return { text: `-${m[1]}`, color: resolvedColor };
}

function isDamageFloatingText(text) {
    return DAMAGE_FLOATING_TEXT_RE.test(String(text || '').trim());
}

function looksLikeFloatingTextOptions(value) {
    return value &&
        typeof value === 'object' &&
        !('complete' in value) &&
        !('naturalWidth' in value) &&
        !('nodeType' in value);
}

let betaGolemSerial = 0;

function resolveEnemySpawnRound(game, options = {}) {
    const explicitRound = Math.floor(Number(options.spawnRound));
    if (Number.isFinite(explicitRound) && explicitRound > 0) return explicitRound;

    const currentRound = Math.max(1, Math.floor(Number(game?.round) || 1));
    // phase_finalizeRound prepares the next wave before incrementing round.
    // Its idempotency key is the durable signal that new enemies belong to the
    // upcoming round, including the in-wall first row generated on a clear.
    const finalizeKey = String(game?._roundFinalizeKey || '');
    const finalizeRound = Number(finalizeKey.slice(finalizeKey.lastIndexOf(':') + 1));
    if (Number.isFinite(finalizeRound) && finalizeRound === currentRound) {
        return currentRound + 1;
    }
    return currentRound;
}

function findFloatingTextOwner(enemies, x, y) {
    if (!Array.isArray(enemies) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    let best = null;
    let bestDistSq = Infinity;
    for (const enemy of enemies) {
        if (!enemy || !enemy.active || !enemy.pos) continue;
        const dx = x - enemy.pos.x;
        const dy = y - enemy.pos.y;
        const radius = Math.max(52, Math.min(180, Math.max(enemy.width || 0, enemy.height || 0) * 0.75 + 56));
        const distSq = dx * dx + dy * dy;
        if (distSq <= radius * radius && distSq < bestDistSq) {
            best = enemy;
            bestDistSq = distSq;
        }
    }
    return best;
}

/**
 * [导演系统] 方阵突击（Phalanx）阵型模板
 * 教学目标：引导玩家学会穿透前排 shield 高血量敌人，优先击杀后排 healer 治愈者。
 * 阵型结构：
 *   - frontCount: 前排 shield 敌人数量（2-3 个），高血量（hpMult 1.5-1.8）
 *   - backCount:  后排 healer 敌人数量（1-2 个），低血量（hpMult 0.6-0.8）
 *   - minRound:   最早出现回合（Round 6，shield 从 Round 3 起可用，healer 从 Round 6 起可用）
 *   - triggerProb: 在导演候选池中的基础触发概率（15%，Task B.3 接入权重调度后替换）
 */
export const DIRECTOR_TEMPLATE_PHALANX = {
    id: 'phalanx',
    minRound: 6,
    triggerProb: 0.15,
    front: {
        affixes: ['shield'],
        hpMultMin: 1.5,
        hpMultMax: 1.8,
        countMin: 2,
        countMax: 3,
    },
    back: {
        affixes: ['healer'],
        hpMultMin: 0.6,
        hpMultMax: 0.8,
        countMin: 1,
        countMax: 2,
    },
};

/**
 * [导演系统] 闪电战（Blitz）阵型模板
 * 教学目标：训练玩家应对边路突袭，快速识别并击杀两侧 haste+jump 双词缀威胁单位。
 * 阵型结构：
 *   - flanks: 两侧边缘列各 1 个 haste+jump 双词缀敌人，低血量（hpMult 0.7）
 *   - center: 中间列 1-2 个普通敌人，标准血量（hpMult 1.0），无强制词缀
 *   - minRound: 最早出现回合（Round 10，jump 从 Round 9 起可用，haste 从 Round 8 起可用）
 *   - triggerProb: 在导演候选池中的基础触发概率（15%，Task B.3 接入权重调度后替换）
 */
export const DIRECTOR_TEMPLATE_BLITZ = {
    id: 'blitz',
    minRound: 10,
    triggerProb: 0.15,
    flanks: {
        affixes: ['haste', 'jump'],
        hpMult: 0.7,
    },
    center: {
        affixes: [],
        hpMult: 1.0,
        countMin: 1,
        countMax: 2,
    },
};

const SHARD_DROP_LIMIT_BY_QUALITY = Object.freeze({
    high: 24,
    medium: 14,
    low: 8,
});

const SHARD_TIER_VISUALS = Object.freeze({
    normal: {
        w: 8, h: 10,
        body: '#a768dc',
        facetLight: '#f1d4ff',
        facetDark: '#5b2c86',
        outline: '#07060c',
        trail: '#cf9cf2',
        trailAlt: '#a768dc',
    },
    elite: {
        w: 10, h: 12,
        body: '#cf9cf2',
        facetLight: '#efc75a',
        facetDark: '#6b369e',
        outline: '#07060c',
        trail: '#efc75a',
        trailAlt: '#cf9cf2',
    },
    boss: {
        w: 12, h: 14,
        body: '#efc75a',
        facetLight: '#fff3c8',
        facetDark: '#9a6814',
        outline: '#07060c',
        trail: '#efc75a',
        trailAlt: '#cf9cf2',
    },
    resource_pack: {
        w: 12, h: 14,
        body: '#efc75a',
        facetLight: '#fff3c8',
        facetDark: '#9a6814',
        outline: '#07060c',
        trail: '#efc75a',
        trailAlt: '#cf9cf2',
    },
    clear_bonus: {
        w: 12, h: 14,
        body: '#efc75a',
        facetLight: '#fff3c8',
        facetDark: '#9a6814',
        outline: '#07060c',
        trail: '#efc75a',
        trailAlt: '#cf9cf2',
    },
});

/**
 * [Ver 14.0] 按敌人档位拆分击杀碎晶数量（普通 1 晶 / 精英 3 晶 / Boss 6 晶 / 补给包最多 6 晶）
 * 严格守恒：返回值数组之和恒等于 Math.floor(count)
 */
export function splitShardCluster(count, tier = 'normal') {
    const total = Math.max(0, Math.floor(Number(count) || 0));
    if (total <= 0) return [];
    let desired = 1;
    if (tier === 'boss') desired = 6;
    else if (tier === 'elite') desired = 3;
    else if (tier === 'resource_pack' || tier === 'clear_bonus') {
        desired = Math.min(6, Math.max(1, Math.ceil(total / 4)));
    }
    const pieceCount = Math.max(1, Math.min(desired, total));
    const base = Math.floor(total / pieceCount);
    let rem = total - base * pieceCount;
    const chunks = [];
    for (let i = 0; i < pieceCount; i++) {
        chunks.push(base + (rem > 0 ? 1 : 0));
        if (rem > 0) rem -= 1;
    }
    return chunks;
}

/**
 * [Ver 14.0] 解析顶栏局内碎片囊在战斗画布坐标系下的中心锚点
 * 优先调用 getRunFragmentPouchRect?.()，缺失时优雅降级至顶栏右上坐标
 */
export function resolveFragmentPouchAnchor(game) {
    const canvasW = Math.max(240, Number(game?.width) || 375);
    const canvasH = Math.max(320, Number(game?.height) || 667);

    const rectToCanvasCenter = (rect) => {
        if (!rect || typeof rect !== 'object') return null;
        const rx = Number.isFinite(rect.x) ? rect.x : Number(rect.left);
        const ry = Number.isFinite(rect.y) ? rect.y : Number(rect.top);
        const rw = Number.isFinite(rect.w) ? rect.w : Number(rect.width);
        const rh = Number.isFinite(rect.h) ? rect.h : Number(rect.height);
        if (!Number.isFinite(rx) || !Number.isFinite(ry)) return null;
        const w = Number.isFinite(rw) ? rw : 0;
        const h = Number.isFinite(rh) ? rh : 0;
        if (rect.space === 'viewport' && game?.canvas && typeof game.canvas.getBoundingClientRect === 'function') {
            const cRect = game.canvas.getBoundingClientRect();
            if (cRect.width > 0 && cRect.height > 0) {
                const scaleX = canvasW / cRect.width;
                const scaleY = canvasH / cRect.height;
                return {
                    x: Math.max(16, Math.min(canvasW - 16, (rx + w * 0.5 - cRect.left) * scaleX)),
                    y: Math.max(10, Math.min(canvasH - 16, (ry + h * 0.5 - cRect.top) * scaleY)),
                };
            }
        }
        return {
            x: Math.max(16, Math.min(canvasW - 16, rx + w * 0.5)),
            y: Math.max(10, Math.min(canvasH - 16, ry + h * 0.5)),
        };
    };

    try {
        const fromGame = typeof game?.getRunFragmentPouchRect === 'function'
            ? game.getRunFragmentPouchRect()
            : null;
        const p1 = rectToCanvasCenter(fromGame);
        if (p1) return p1;

        const fromHud = typeof HudCombat?.getRunFragmentPouchRect === 'function'
            ? HudCombat.getRunFragmentPouchRect(game)
            : null;
        const p2 = rectToCanvasCenter(fromHud);
        if (p2) return p2;

        const fromGlobal = typeof globalThis?.getRunFragmentPouchRect === 'function'
            ? globalThis.getRunFragmentPouchRect(game)
            : null;
        const p3 = rectToCanvasCenter(fromGlobal);
        if (p3) return p3;

        if (typeof document !== 'undefined' && game?.canvas && typeof game.canvas.getBoundingClientRect === 'function') {
            const domPouch = document.querySelector('#unified-top-bar [data-fragment-pouch], #hud-run-fragments, [data-run-fragment-pouch]');
            if (domPouch && typeof domPouch.getBoundingClientRect === 'function') {
                const r = domPouch.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) {
                    const pDom = rectToCanvasCenter({ left: r.left, top: r.top, width: r.width, height: r.height, space: 'viewport' });
                    if (pDom) return pDom;
                }
            }
        }
    } catch { /* fallback below */ }

    // 优雅降级：375×667 顶栏右上碎片囊安全坐标 (≈244, 18)
    return {
        x: Math.max(120, Math.min(canvasW - 58, Math.round(canvasW * 0.65))),
        y: 18,
    };
}

function triggerFragmentPouchPulse(game, delta) {
    try {
        if (typeof HudCombat?.pulseRunFragmentPouch === 'function') {
            HudCombat.pulseRunFragmentPouch(delta, game);
        }
    } catch { /* ignore */ }
    try {
        if (typeof game?.pulseRunFragmentPouch === 'function') {
            game.pulseRunFragmentPouch(delta);
        }
    } catch { /* ignore */ }
    try {
        if (typeof globalThis?.pulseRunFragmentPouch === 'function') {
            globalThis.pulseRunFragmentPouch(delta);
        }
    } catch { /* ignore */ }
}

/**
 * [Ver 14.0] 碎片入囊后的 350ms 累加飞字 + 弹簧闪光环（挂入 floatingTexts 自动随主画布渲染）
 */
class RuneShardPouchBurst {
    constructor(game, x, y, delta, tier = 'normal') {
        this.game = game;
        this.x = x;
        this.y = y;
        this.totalDelta = Math.max(1, Math.floor(Number(delta) || 1));
        this.tier = tier;
        this.age = 0;
        this.mergeWindow = 0.35;
        this.maxAge = 0.88;
        this.pulseAge = 0;
        this.life = 1;
        this.text = '';
        this.sparks = this._makeSparks();
    }

    _makeSparks() {
        const list = [];
        for (let i = 0; i < 4; i++) {
            const ang = (Math.PI * 0.5) * i + Math.PI * 0.25 + (Math.random() - 0.5) * 0.35;
            list.push({
                vx: Math.cos(ang) * (28 + Math.random() * 24),
                vy: Math.sin(ang) * (24 + Math.random() * 20),
                color: i % 2 === 0 ? '#fff3c8' : '#cf9cf2',
            });
        }
        return list;
    }

    addDelta(delta, x, y, tier) {
        this.totalDelta += Math.max(1, Math.floor(Number(delta) || 1));
        if (Number.isFinite(x)) this.x = x;
        if (Number.isFinite(y)) this.y = y;
        if (tier === 'boss' || tier === 'resource_pack') this.tier = tier;
        this.age = 0;
        this.pulseAge = 0;
        this.life = 1;
        this.sparks = this._makeSparks();
    }

    update(timeScale = 1) {
        const dt = Math.min(0.05, Math.max(0.004, (Number(timeScale) || 1) / 60));
        this.age += dt;
        this.pulseAge += dt;
        if (this.age >= this.maxAge) {
            this.life = 0;
            if (this.game && this.game._activeShardPouchBurst === this) {
                this.game._activeShardPouchBurst = null;
            }
        }
    }

    draw(ctx) {
        if (!ctx || this.life <= 0) return;
        const quality = this.game?.perfQualityLevel || 'high';
        ctx.save();
        ctx.shadowBlur = 0;

        // 1) 碎片囊边沿 160ms 弹簧金紫闪环 + 4 颗 2px 像素星花
        if (this.pulseAge < 0.22) {
            const p = this.pulseAge / 0.22;
            const ringR = 8 + p * 14;
            ctx.globalAlpha = Math.max(0, 1 - p);
            ctx.strokeStyle = this.tier === 'boss' ? '#fff3c8' : '#efc75a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(this.x, this.y, ringR, 0, Math.PI * 2);
            ctx.stroke();

            if (quality !== 'low') {
                for (let i = 0; i < this.sparks.length; i++) {
                    const sp = this.sparks[i];
                    const sx = Math.round(this.x + sp.vx * this.pulseAge);
                    const sy = Math.round(this.y + sp.vy * this.pulseAge);
                    ctx.fillStyle = sp.color;
                    ctx.fillRect(sx - 1, sy - 1, 2, 2);
                }
            }
        }

        // 2) 囊袋正下方 (y = 38px → 54px) 醒目累加「+N」飞字（350ms 内不叠字持续累加）
        const fade = this.age > this.maxAge - 0.24
            ? Math.max(0, (this.maxAge - this.age) / 0.24)
            : 1;
        const popScale = this.pulseAge < 0.08
            ? 1 + (this.pulseAge / 0.08) * 0.28
            : (this.pulseAge < 0.16 ? 1.28 - ((this.pulseAge - 0.08) / 0.08) * 0.28 : 1);
        const floatY = Math.max(38, this.y + 20) + Math.min(16, this.age * 18);
        const label = `+${this.totalDelta}`;

        ctx.globalAlpha = fade;
        ctx.translate(this.x, floatY);
        ctx.scale(popScale, popScale);
        ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#07060c';
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = this.tier === 'boss' || this.tier === 'resource_pack' ? '#fff3c8' : '#fde9a6';
        ctx.fillText(label, 0, 0);
        ctx.restore();
    }
}

/**
 * [Ver 14.0] 击杀掉落实体符文碎晶（四阶段物理弹跳 → 微光停顿 + 偏轴 +N → 三次贝塞尔弧飞入顶栏碎片囊 → 脉冲入账音）
 * 直接兼容 render_floatingTexts(timeScale) 自动挂载在战斗主画布渲染，无需修改 render_system.js。
 */
export class RuneShardDrop {
    constructor(game, x, y, payloadValue = 1, tier = 'normal', clusterIdx = 0, clusterTotal = 1) {
        this.game = game;
        this.tier = tier || 'normal';
        this.payloadValue = Math.max(1, Math.floor(Number(payloadValue) || 1));
        this.clusterIdx = clusterIdx;
        this.clusterTotal = Math.max(1, clusterTotal);
        this.visual = SHARD_TIER_VISUALS[this.tier] || SHARD_TIER_VISUALS.normal;

        this.x = Number(x) || ((game?.width || 375) * 0.5);
        this.y = Number(y) || 160;
        this.pos = { x: this.x, y: this.y };

        // 阶段一初速：Boss 扇形均匀散布，普通/精英自然弹射
        const spreadT = this.clusterTotal > 1
            ? (this.clusterIdx / (this.clusterTotal - 1)) * 2 - 1
            : (Math.random() * 2 - 1);
        this.vx = this.clusterTotal > 1
            ? spreadT * 68 + (Math.random() - 0.5) * 20
            : (Math.random() * 2 - 1) * 78;
        this.vy = -95 - Math.random() * 60;
        this.gravity = 620;

        const defeatLineY = Number(game?.defeatLineY) || ((Number(game?.height) || 667) - 135);
        this.groundY = Math.max(60, Math.min(defeatLineY - 24, this.y + (-6 + Math.random() * 16)));
        this.bounced = false;
        this.squashTimer = 0;
        this.scaleX = 1;
        this.scaleY = 1;
        this.mergeScale = 1;

        this.stage = 'bounce'; // 'bounce' | 'hover' | 'fly' | 'arrived'
        this.stageTime = 0;
        this.bounceDur = 0.28;
        this.hoverDur = 0.18;
        this.flyDur = 0.40;
        this.hoverBaseY = this.y;

        // 贝塞尔控制点
        this.p0 = { x: this.x, y: this.y };
        this.p1 = { x: this.x, y: this.y };
        this.p2 = { x: this.x, y: this.y };
        this.p3 = { x: this.x, y: 18 };
        this.arcSign = (this.clusterIdx % 2 === 0 ? 1 : -1) * (this.x > ((game?.width || 375) * 0.5) ? -1 : 1);
        if (!this.arcSign) this.arcSign = 1;
        this.arcOutOffset = 38 + Math.random() * 30;
        this.trail = [];

        this.active = true;
        this.life = 1;
        this.text = ''; // 兼容 floatingTexts 文本过滤守卫
        this._arrived = false;
    }

    absorbPayload(extraPayload) {
        const inc = Math.max(1, Math.floor(Number(extraPayload) || 1));
        this.payloadValue += inc;
        this.mergeScale = Math.min(1.35, this.mergeScale + 0.08);
        if (this.stage === 'hover') {
            this.stageTime = Math.min(this.stageTime, 0.06);
        }
    }

    _enterHover() {
        this.stage = 'hover';
        this.stageTime = 0;
        this.vx = 0;
        this.vy = 0;
        this.hoverBaseY = this.y;
    }

    _enterFly() {
        this.stage = 'fly';
        this.stageTime = 0;
        this.p0 = { x: this.x, y: this.y };
        this.p3 = resolveFragmentPouchAnchor(this.game);
        this.p1 = {
            x: this.p0.x + this.arcSign * this.arcOutOffset,
            y: this.p0.y + 42,
        };
        this.p2 = {
            x: this.p0.x + (this.p3.x - this.p0.x) * 0.62 + this.arcSign * 28,
            y: this.p0.y + (this.p3.y - this.p0.y) * 0.62 - 28,
        };
        this.trail = [{ x: this.x, y: this.y }];
    }

    _completeArrival({ silent = false } = {}) {
        if (this._arrived) return;
        this._arrived = true;
        this.stage = 'arrived';
        this.active = false;
        this.life = 0;

        const game = this.game;
        if (!game) return;

        // 1) 从活跃碎晶数组移除
        if (Array.isArray(game.runeShardDrops)) {
            const idx = game.runeShardDrops.indexOf(this);
            if (idx >= 0) game.runeShardDrops.splice(idx, 1);
        }

        // 2) 表现读数精确递增 payloadValue（防止 pulseRunFragmentPouch 重复叠加）
        const ledger = Math.max(0, Math.floor(Number(game.runFragments) || 0));
        const prevDisplay = typeof game._displayedRunFragments === 'number'
            ? game._displayedRunFragments
            : Math.max(0, ledger - this.payloadValue);
        const targetDisplay = Math.min(ledger, prevDisplay + this.payloadValue);
        game._displayedRunFragments = targetDisplay;

        if (silent) return;

        // 3) 递增晶石入囊音效 + 碎片囊脉冲 + 350ms 合并 +N 飞字
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (!game._lastShardPickupAt || nowMs - game._lastShardPickupAt > 900) {
            game._runeShardPickupCombo = 0;
        } else {
            game._runeShardPickupCombo = (game._runeShardPickupCombo || 0) + 1;
        }
        game._lastShardPickupAt = nowMs;

        try {
            if (typeof audio?.playRuneShardPickup === 'function') {
                audio.playRuneShardPickup(game._runeShardPickupCombo, this.tier);
            }
        } catch { /* ignore */ }

        const anchor = resolveFragmentPouchAnchor(game);

        if (Array.isArray(game.floatingTexts)) {
            const curBurst = game._activeShardPouchBurst;
            if (curBurst && curBurst.life > 0 && curBurst.age <= curBurst.mergeWindow) {
                curBurst.addDelta(this.payloadValue, anchor.x, anchor.y, this.tier);
            } else {
                const burst = new RuneShardPouchBurst(game, anchor.x, anchor.y, this.payloadValue, this.tier);
                game._activeShardPouchBurst = burst;
                game.floatingTexts.push(burst);
            }
        }

        if (typeof game.ui_updateRunFragments === 'function') {
            game.ui_updateRunFragments({ pulse: true, delta: this.payloadValue });
        } else {
            triggerFragmentPouchPulse(game, this.payloadValue);
        }
        // 确保表现读数精确落于本次载荷增量（不因外部 pulse 钩子重复累加而超前）
        game._displayedRunFragments = targetDisplay;
    }

    update(timeScale = 1) {
        if (!this.active || this._arrived) return;
        const dt = Math.min(0.05, Math.max(0.004, (Number(timeScale) || 1) / 60));
        this.stageTime += dt;

        if (this.stage === 'bounce') {
            this.vy += this.gravity * dt;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            const canvasW = Number(this.game?.width) || 375;
            this.x = Math.max(12, Math.min(canvasW - 12, this.x));

            if (this.y >= this.groundY) {
                this.y = this.groundY;
                if (!this.bounced) {
                    this.bounced = true;
                    this.vy = -Math.abs(this.vy) * 0.42;
                    this.vx *= 0.62;
                    this.squashTimer = 0.08;
                    this.scaleX = 1.20;
                    this.scaleY = 0.80;
                    try { audio?.playShardBounce?.(this.tier); } catch { /* ignore */ }
                    const quality = this.game?.perfQualityLevel || 'high';
                    if (quality !== 'low' && Array.isArray(this.game?.particles) && typeof this.game?.spawn_createParticle === 'function') {
                        for (let i = 0; i < 2; i++) {
                            this.game.spawn_createParticle(
                                this.x + (i === 0 ? -4 : 4),
                                this.y,
                                this.visual.facetLight,
                                'spark'
                            );
                        }
                    }
                } else {
                    this.vy = 0;
                    this.vx *= 0.7;
                }
            }
            if (this.squashTimer > 0) {
                this.squashTimer = Math.max(0, this.squashTimer - dt);
                const k = this.squashTimer / 0.08;
                this.scaleX = 1 + 0.20 * k;
                this.scaleY = 1 - 0.20 * k;
            } else {
                this.scaleX = 1;
                this.scaleY = 1;
            }
            if (this.stageTime >= this.bounceDur) {
                this._enterHover();
            }
        } else if (this.stage === 'hover') {
            const p = Math.min(1, this.stageTime / this.hoverDur);
            this.y = this.hoverBaseY - Math.sin(p * Math.PI) * 2.5;
            this.scaleX = 1 + Math.sin(p * Math.PI) * 0.08;
            this.scaleY = 1 + Math.sin(p * Math.PI) * 0.08;
            if (this.stageTime >= this.hoverDur) {
                this._enterFly();
            }
        } else if (this.stage === 'fly') {
            const t = Math.min(1, this.stageTime / this.flyDur);
            // 动态刷新目标锚点（适配窗口缩放）
            this.p3 = resolveFragmentPouchAnchor(this.game);
            const u = Math.pow(t, 2.35);
            const inv = 1 - u;
            const inv2 = inv * inv;
            const inv3 = inv2 * inv;
            const u2 = u * u;
            const u3 = u2 * u;

            this.x = inv3 * this.p0.x + 3 * inv2 * u * this.p1.x + 3 * inv * u2 * this.p2.x + u3 * this.p3.x;
            this.y = inv3 * this.p0.y + 3 * inv2 * u * this.p1.y + 3 * inv * u2 * this.p2.y + u3 * this.p3.y;

            const quality = this.game?.perfQualityLevel || 'high';
            const maxTrail = quality === 'high' ? 5 : (quality === 'medium' ? 3 : 0);
            if (maxTrail > 0) {
                this.trail.push({ x: this.x, y: this.y });
                while (this.trail.length > maxTrail) this.trail.shift();
            }

            if (t >= 1) {
                this._completeArrival({ silent: false });
            }
        }
        this.pos.x = this.x;
        this.pos.y = this.y;
    }

    draw(ctx) {
        if (!ctx || !this.active || this.life <= 0) return;
        const v = this.visual;
        const quality = this.game?.perfQualityLevel || 'high';

        ctx.save();
        ctx.shadowBlur = 0;

        // 1) 阶段三彗尾（无 shadowBlur，纯折线渐细描边）
        if (this.stage === 'fly' && this.trail.length > 1) {
            for (let i = 1; i < this.trail.length; i++) {
                const a = this.trail[i - 1];
                const b = this.trail[i];
                const frac = i / this.trail.length;
                ctx.strokeStyle = i % 2 === 0 ? v.trail : v.trailAlt;
                ctx.globalAlpha = frac * 0.78;
                ctx.lineWidth = Math.max(1.2, frac * (this.tier === 'boss' ? 4.2 : 3.0));
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }

        // 2) 多面棱晶本体（严格 L0 暗黑炼金 1px 硬描边，零 shadowBlur）
        const sx = this.scaleX * this.mergeScale;
        const sy = this.scaleY * this.mergeScale;
        const hw = (v.w * 0.5) * sx;
        const hh = (v.h * 0.5) * sy;

        ctx.save();
        ctx.translate(this.x, this.y);
        // 棱晶主体菱形
        ctx.beginPath();
        ctx.moveTo(0, -hh);
        ctx.lineTo(hw, -hh * 0.12);
        ctx.lineTo(hw * 0.65, hh * 0.58);
        ctx.lineTo(0, hh);
        ctx.lineTo(-hw * 0.65, hh * 0.58);
        ctx.lineTo(-hw, -hh * 0.12);
        ctx.closePath();
        ctx.fillStyle = v.body;
        ctx.fill();

        // 右下暗面切面
        ctx.beginPath();
        ctx.moveTo(0, -hh * 0.08);
        ctx.lineTo(hw, -hh * 0.12);
        ctx.lineTo(hw * 0.65, hh * 0.58);
        ctx.lineTo(0, hh);
        ctx.closePath();
        ctx.fillStyle = v.facetDark;
        ctx.fill();

        // 左上受光亮面（固定世界左上 135° 光照）
        ctx.beginPath();
        ctx.moveTo(0, -hh);
        ctx.lineTo(-hw * 0.88, -hh * 0.14);
        ctx.lineTo(0, -hh * 0.08);
        ctx.lineTo(hw * 0.25, -hh * 0.48);
        ctx.closePath();
        ctx.fillStyle = v.facetLight;
        ctx.fill();

        // 1px 黑曜石硬描边
        ctx.beginPath();
        ctx.moveTo(0, -hh);
        ctx.lineTo(hw, -hh * 0.12);
        ctx.lineTo(hw * 0.65, hh * 0.58);
        ctx.lineTo(0, hh);
        ctx.lineTo(-hw * 0.65, hh * 0.58);
        ctx.lineTo(-hw, -hh * 0.12);
        ctx.closePath();
        ctx.strokeStyle = v.outline;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // 阶段二微光星芒（✦，低画质自动省略）
        if (this.stage === 'hover' && quality !== 'low') {
            const p = Math.min(1, this.stageTime / this.hoverDur);
            const starR = (4 + Math.sin(p * Math.PI) * 5) * this.mergeScale;
            ctx.strokeStyle = p < 0.5 ? '#fff3c8' : '#cf9cf2';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(-starR, 0);
            ctx.lineTo(starR, 0);
            ctx.moveTo(0, -starR);
            ctx.lineTo(0, starR);
            ctx.stroke();
        }
        ctx.restore();

        // 3) 阶段二偏轴「+N」短标（横向偏移 +16px，彻底避开伤害数字中轴）
        if (this.stage === 'hover') {
            const p = Math.min(1, this.stageTime / this.hoverDur);
            const tagY = this.y - 8 - p * 5;
            const tagX = this.x + 16;
            const label = `+${this.payloadValue}`;
            ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = '#07060c';
            ctx.strokeText(label, tagX, tagY);
            ctx.fillStyle = '#fde9a6';
            ctx.fillText(label, tagX, tagY);
        }

        ctx.restore();
    }
}

export const spawn_system = {
/**
     * [SPAWN] 持续生成风属性技能粒子
     * @param {string} type - 法阵类型
     * @param {object} rect - 法阵区域
     * @param {number} progress - 激活进度 (0-1)
     */
    spawn_windSkillParticles(type, rect, progress) {
        // 生成频率随进度增加
        if (Math.random() > 0.3 + progress * 0.6) return;

        const isHorizontal = rect.w > rect.h;
        
        // 位置：随机分布在法阵内
        const px = rect.x + Math.random() * rect.w;
        const py = rect.y + Math.random() * rect.h;
        
        // 强制使用全屏延伸位置（如果是风道）
        const finalPx = type === 'tunnel' && isHorizontal ? (Math.random() * this.width) : px;
        const finalPy = type === 'tunnel' && !isHorizontal ? (Math.random() * this.height) : py;
        
        const p = this.spawn_createParticle(finalPx, finalPy, '#f0fdf4', 'line');
        if (!p) return;
        
        if (type === 'tunnel') {
            // === 风道粒子：像针一样的气流 ===
            const speed = 25 + Math.random() * 15; // 极快速度
            
            if (isHorizontal) {
                p.vel = new Vec2(speed, 0); 
                p.scale = { x: 40 + Math.random() * 40, y: 0.5 }; // 拉得很长且细
            } else {
                p.vel = new Vec2(0, speed);
                p.scale = { x: 0.5, y: 40 + Math.random() * 40 };
            }
            
        } else if (type === 'cyclone') {
            // === 旋风粒子：被离心力甩出的碎片 ===
            const cx = rect.x + rect.w / 2;
            const cy = rect.y + rect.h / 2;
            
            // 从中心向外发射
            const angle = Math.random() * Math.PI * 2;
            const dist = Math.random() * (Math.min(rect.w, rect.h) * 0.3);
            
            p.pos.x = cx + Math.cos(angle) * dist;
            p.pos.y = cy + Math.sin(angle) * dist;
            
            // 切线方向极速旋转
            const tanX = -Math.sin(angle);
            const tanY = Math.cos(angle);
            
            const speed = 15 + Math.random() * 10;
            p.vel = new Vec2(tanX * speed, tanY * speed);
            
            p.scale = { x: 2, y: 2 }; // 短而锐利的风刃
            p.color = '#a7f3d0';
        }
        
        p.life = 0.4; // 寿命极短，强调瞬时速度
        p.opacity = 0.8;
    },

/**
     * @method createFloatingText
     * @description 创建通用浮动文字 (修复报错的关键)
     * @param {number} x - 位置 X
     * @param {number} y - 位置 Y
     * @param {string} text - 文字内容
     * @param {string} [color] - 文字颜色 (可选)
     * @param {number} [fontSize] - 字号 (可选)
     * @param {HTMLImageElement|null} [iconImg] - 可选图标图片
     */
    spawn_createFloatingText(x, y, text, color, fontSize, iconImg, options = {}) {
        if (looksLikeFloatingTextOptions(iconImg) && arguments.length < 7) {
            options = iconImg;
            iconImg = null;
        }
        const opts = options || {};
        // [v11.1] 伤害飘字标准化：剥离「XX伤害-1」「🔥-2」「☠️3」等文字前缀，统一纯色 -N
        const normalized = normalizeDamageFloatDisplay(text, color);
        text = normalized.text;
        color = normalized.color;
        const isDamageNumber = opts.kind === 'damage' || opts.isDamageNumber || isDamageFloatingText(text);
        const resolvedFontSize = Number.isFinite(fontSize) ? fontSize : (isDamageNumber ? 13 : undefined);
        const owner = opts.floatingDamageOwner || opts.owner || opts.enemy ||
            (isDamageNumber ? findFloatingTextOwner(this.enemies, x, y) : null);
        const floatingText = new FloatingText(x, y, text, color, resolvedFontSize, iconImg, {
            ...opts,
            isDamageNumber,
            floatingDamageOwner: owner,
        });

        if (isDamageNumber && owner) {
            if (!this._floatingDamageTextsByEnemy) this._floatingDamageTextsByEnemy = new Map();
            const previous = this._floatingDamageTextsByEnemy.get(owner);
            if (previous && previous !== floatingText && previous.life > 0 && typeof previous.accelerateExit === 'function') {
                previous.accelerateExit();
            }
            this._floatingDamageTextsByEnemy.set(owner, floatingText);
        }

        this.floatingTexts.push(floatingText);
        return floatingText;
    },

// --- 敌人生成与词缀系统 ---
    /**
     */
    spawn_generateAffixes() {
        const affixes = [];
        const r = this.round || 0;

        // 1. 决定生成多少个词条 (数量限制)
        // 使用 getEliteDualAffixChance 基于 ENEMY_CURVE_CONFIG 动态计算双词缀概率
        let count = 0;
        const chance1 = Math.min(0.6, 0.05 + r * 0.025); // 单词缀概率
        // [曲线接入][Task C.1] 双词缀概率改由 ENEMY_CURVE_CONFIG 驱动，包含 Boss 战后高压加成
        const effectiveChance2 = getEliteDualAffixChance(r, this.postBossRoundsLeft || 0, ENEMY_CURVE_CONFIG);

        const roll = Math.random();
        if (roll < effectiveChance2) count = 2;
        else if (roll < chance1 + effectiveChance2) count = 1;
        
        if (count === 0) return [];

        // 2. [曲线接入][Task C.1] 使用 interpolateAffixWeights 计算当前回合各词缀权重
        // 替代原有硬编码的 poolDefinitions，权重由 ENEMY_CURVE_CONFIG.AFFIX_WEIGHT_CURVES 统一管理
        const affixWeights = filterRandomEnemyAffixWeights(interpolateAffixWeights(r, ENEMY_CURVE_CONFIG));

        if (Object.keys(affixWeights).length === 0) return [];

        // 2.5 [教学闸门·boss 预教学] 临近 boss 时，用本行"新词条"预算优先教一个该 boss 的随从词条
        const preTeach = this.spawn_getNextBossPreTeach(r);
        const preTeachAffix = (preTeach || []).find(affix => !isBaseExclusiveEnemyAffix(affix));
        if (preTeachAffix && (this._rowBrandNewBudget || 0) > 0) {
            affixes.push(preTeachAffix);
            this.spawn_markAffixSeenIfNew(preTeachAffix);
        }

        // 3. 抽取词条（使用 weightedRandom 加权随机，避免重复）
        //    每次迭代都重新过闸门：硬回合门 + "一次只放一个未见词条"（预算随放置递减）
        for (let i = affixes.length; i < count; i++) {
            const gated = this.spawn_applyTeachingGate(affixWeights, r);
            // 构建排除已选词缀的权重字典
            const remainingWeights = {};
            for (const [id, w] of Object.entries(gated)) {
                if (!affixes.includes(id)) {
                    remainingWeights[id] = w;
                }
            }
            const chosen = weightedRandom(remainingWeights);
            if (chosen) {
                affixes.push(chosen);
                this.spawn_markAffixSeenIfNew(chosen);
            }
        }

        return affixes;
    },

    spawn_getBossMinionProfile(bossId) {
        const cfg = CONFIG.balance.bossEntranceShockwave || {};
        const profiles = cfg.bossMinionProfiles || {};
        return profiles[bossId] || null;
    },

    spawn_applyBossMinionMetadata(e, bossId, profile = null, roleOverride = null) {
        if (!e || !bossId) return;
        const minionProfile = profile || this.spawn_getBossMinionProfile(bossId) || {};
        e.bossOwnerId = bossId;
        // Summoned enemies get no relic reservation. Empowerment of a visible
        // enemy preserves its earlier reservation, including old checkpoints.
        if (e.rewardType === undefined && e._pendingRewardType === undefined) e.rewardType = null;
        e.bossMinionRole = roleOverride || minionProfile.role || 'boss_minion';
        e.bossMechanicTags = Array.isArray(minionProfile.tags) ? [...minionProfile.tags] : [];
        if (bossId === 'ignis') {
            e.furnacePressureThreshold = CONFIG.balance.bossConfigs?.ignis?.furnacePressureThreshold || 45;
        }
    },

    // =========================================
    // [教学闸门] 方案2：按 boss 关卡 + 回合数错峰教学词条
    //   - spawn_applyTeachingGate: 硬回合门 + "一次只放一个未见词条"预算过滤
    //   - spawn_markAffixSeenIfNew: 记录已教学词条并扣减本行预算
    //   - spawn_getNextBossPreTeach: 临近 boss 时优先返回该 boss 随从的未教学词条
    // =========================================

    /**
     * @method spawn_applyTeachingGate
     * @description 过滤词条权重池：① 回合未到 introRound 的词条剔除；
     *   ② 当本行"新词条预算"已用尽时，剔除所有"玩家没见过"的进阶词条（intro!=null 且未在 seen 集合）。
     *   基础词条（DIRECTOR_ACTOR_INTRO_ROUNDS 无记录，intro==null）不受预算约束，始终保留。
     * @param {Object} weights - {affixId: weight}
     * @param {number} round
     * @returns {Object} 过滤后的权重字典
     */
    spawn_applyTeachingGate(weights, round) {
        if (!weights) return {};
        if (!this.directorSeenAffixes) this.directorSeenAffixes = new Set();
        const budget = (typeof this._rowBrandNewBudget === 'number')
            ? this._rowBrandNewBudget
            : (DIRECTOR_SCRIPT_CONFIG.maxBrandNewAffixPerRound || 1);
        const out = {};
        for (const [affix, w] of Object.entries(weights)) {
            if (!(w > 0)) continue;
            const intro = DIRECTOR_ACTOR_INTRO_ROUNDS[affix];
            // ① 硬回合门
            if (Number.isFinite(intro) && round < intro) continue;
            // ② 预算用尽时禁止再引入"未见过"的进阶词条
            if (intro != null && budget <= 0 && !this.directorSeenAffixes.has(affix)) continue;
            out[affix] = w;
        }
        return out;
    },

    /**
     * @method spawn_markAffixSeenIfNew
     * @description 记录一个被选中的进阶词条；若它是本局首次出现，扣减本行"新词条预算"。
     *   基础词条（intro==null）不计入预算、不记录。
     */
    spawn_markAffixSeenIfNew(affix) {
        if (!affix) return;
        if (!this.directorSeenAffixes) this.directorSeenAffixes = new Set();
        const intro = DIRECTOR_ACTOR_INTRO_ROUNDS[affix];
        if (intro == null) return;
        if (!this.directorSeenAffixes.has(affix)) {
            this.directorSeenAffixes.add(affix);
            if (typeof this._rowBrandNewBudget === 'number') {
                this._rowBrandNewBudget = Math.max(0, this._rowBrandNewBudget - 1);
            }
        }
    },

    /**
     * @method spawn_getNextBossPreTeach
     * @description 若当前回合处于"下一个 boss 出现前 preTeachWindow 回合"窗口内，
     *   返回该 boss 随从档（bossMinionProfiles）中"回合已到且尚未教学"的词条数组。
     *   命名桥接：THEME_SEGMENTS 用 boss_xxx，bossMinionProfiles 用短名，去前缀 + alias 修正。
     * @param {number} round
     * @returns {string[]}
     */
    spawn_getNextBossPreTeach(round) {
        const nextRound = this._nextBossRound;
        if (!Number.isFinite(nextRound)) return [];
        const window = DIRECTOR_SCRIPT_CONFIG.preTeachWindow || 0;
        if (nextRound < round || nextRound - round > window) return [];
        const segments = (ENEMY_CURVE_CONFIG && ENEMY_CURVE_CONFIG.THEME_SEGMENTS) || [];
        const seg = segments.find(s => round >= s.startRound && round <= s.endRound)
            || segments[Math.min(this._bossSpawnCount || 0, Math.max(0, segments.length - 1))];
        if (!seg || !seg.bossId) return [];
        const aliasMap = DIRECTOR_SCRIPT_CONFIG.bossIdAlias || {};
        const bossKey = aliasMap[seg.bossId] || seg.bossId.replace(/^boss_/, '');
        const profile = this.spawn_getBossMinionProfile(bossKey);
        if (!profile || !Array.isArray(profile.affixes)) return [];
        if (!this.directorSeenAffixes) this.directorSeenAffixes = new Set();
        return profile.affixes.filter(a => {
            if (isBaseExclusiveEnemyAffix(a)) return false;
            const intro = DIRECTOR_ACTOR_INTRO_ROUNDS[a];
            if (Number.isFinite(intro) && round < intro) return false;
            return !this.directorSeenAffixes.has(a);
        });
    },

    /**
     * @method spawn_estimateFieldStrength
     * @description [方案3] 估算"在场敌人强度"相对玩家战力的压制档位，决定是否"插入"更多导演内容。
     *   口径统一到"每回合总伤"：
     *     · 近战力 recentRound = calc_getRecentAverageDamage(3)（真实近3回合每回合总伤）
     *     · 手牌战力 ammoPerEnemy = combat_calculatePlayerExpectedDamage()（单发期望，与单怪血量同口径），
     *       乘 fullRowsCapacity 投影成"每回合总伤"口径（与 spawnEnemyRowAt 的 idealHP=peakAvg/12 互逆）
     *     · 有历史：capacity = 0.6×近战力 + 0.4×手牌投影；无历史：退化为手牌投影
     *   demand = 在场存活敌人的总有效血量（含再生护盾/活体护甲/蓄能甲/护盾层粗折算）
     *   headroom = capacity × horizon / demand（horizon 回合内能否清场）
     *   档位 tier：0 压制 / 1 吃紧 / 2 均衡 / 3 碾压 → intensityFactor 0.3 / 0.7 / 1.0 / 1.25
     * @returns {{tier:number,intensityFactor:number,headroom:number,capacity:number,demand:number}}
     */
    spawn_estimateFieldStrength() {
        const NEUTRAL = { tier: 2, intensityFactor: 1.0, headroom: 1.2, capacity: 0, demand: 0 };
        // 预热：前 3 回合无可靠数据，保持中性（与 calc_evaluateAndAdjustDifficulty 的 round<3 一致）
        if ((this.round || 0) < 3) return NEUTRAL;

        const shotsPerRound = Math.max(1, CONFIG.gameplay.selectionReq || 3);
        const recentRound = (typeof this.calc_getRecentAverageDamage === 'function')
            ? (this.calc_getRecentAverageDamage(3) || 0) : 0;
        const ammoPerEnemy = (typeof this.combat_calculatePlayerExpectedDamage === 'function')
            ? (this.combat_calculatePlayerExpectedDamage() || 0) : 0;
        // [v9] 口径对齐：按实际每回合弹匣发数（3 发）估算，不再误乘 fullRowsCapacity(12) 高估 4 倍
        const ammoProjectedRound = ammoPerEnemy * shotsPerRound;

        const capacity = recentRound > 0
            ? (0.6 * recentRound + 0.4 * ammoProjectedRound)
            : ammoProjectedRound;
        if (!(capacity > 0)) return NEUTRAL; // 无任何战力信号 → 中性，不乱插/乱松

        // demand：在场存活敌人的总有效血量
        let demand = 0;
        for (const e of this.enemies || []) {
            if (!e || e.isDead || (e.hp || 0) <= 0) continue;
            demand += e.hp;
            demand += e.radiantAegis || 0;       // 流彩护盾（真实数值护盾）
            demand += e.livingArmorHp || 0;       // 活体护甲
            demand += e.energyArmorShield || 0;   // 蓄能甲
            // 护盾层：每层粗略折算为该怪 10% 最大血量的"额外消耗"
            if ((e.shieldCharges || 0) > 0) demand += (e.maxHp || 0) * 0.1 * e.shieldCharges;
        }
        // 空场（已清完）→ 充裕，可建压
        if (demand <= 0) return { tier: 3, intensityFactor: 1.25, headroom: 999, capacity, demand: 0 };

        const horizon = 2; // 期望 2 回合内清场视为"均衡"
        let headroom = (capacity * horizon) / demand;
        if (!Number.isFinite(headroom)) headroom = 1.2;

        let tier, intensityFactor;
        if (headroom < 0.6)      { tier = 0; intensityFactor = 0.3; }
        else if (headroom < 1.0) { tier = 1; intensityFactor = 0.7; }
        else if (headroom < 1.6) { tier = 2; intensityFactor = 1.0; }
        else                     { tier = 3; intensityFactor = 1.25; }

        return { tier, intensityFactor, headroom, capacity, demand };
    },

/**
     * @method spawnEnemyRowAt
     * @description [重构V3] 导演系统 + 机会生成器
     * 1. 导演系统：概率生成强力小队（增加难度/教学）。
     * 2. 机会生成器：概率生成缺口/棋盘布局（降低难度/提供爽感）。
     * 3. 混合填充：智能填充剩余空位。
     */
    // @section:spawn_row_config - 行配置读取：波次参数与难度缩放
    // [issue-2] options.offScreenEntrance: 新敌人在画面外（dropTargetY 上方一行）出现，
    // 通过 pos.y 与 dropTargetY 之差驱动 Enemy.update() 的下落动画，并设置 hasActedThisTurn=true
    // 让本回合扫描波跳过它们，由后续回合的扫描波正常触发。
    spawn_spawnEnemyRowAt(yPos, options = {}) {
        const b = CONFIG.balance;
        const spawnStartIndex = this.enemies.length;
        const spawnRound = resolveEnemySpawnRound(this, options);
        const activeCount = this.enemies.filter(e => e?.active && !e.isDead && (e.hp ?? 1) > 0).length;
        const bossOnly = options.bossOnly || this._pendingBossSpawn || this._nextBossRound === spawnRound;
        const replenish = spawnRound >= 2 && !bossOnly && activeCount <= 3;
        
        // --- [优化] 动态血量修正逻辑 (V2: 指数膨胀) ---
        // [v9] 废除教程局锁死 effectiveRound=10 的特判，统一按真实回合曲线生成
        const effectiveRound = getEnemyHealthRound(spawnRound);
        const mode = this.campaignMode || 'standard_20f';
        let linearHP;
        if (mode === 'campaign_100f' || mode === 'endless_101+') {
            linearHP = calcCampaignRoundBaseEnemyHp(effectiveRound, mode) * this.difficultyGrowthFactor;
        } else {
            const hpExponent = b.hpExponent || 1.12;
            const exponentialFactor = Math.pow(hpExponent, Math.max(0, effectiveRound - 5));
            linearHP = (b.enemyBaseHp + (effectiveRound * b.enemyHpPerRound)) * exponentialFactor * this.difficultyGrowthFactor;
        }
        
        // 3. 计算基于近3回合滑动平均伤害的理想血量
        const peakAvg = this.calc_getRecentAverageDamage(3);
        const fullRowsCapacity = 2 * CONFIG.gameplay.enemyCols; // 以 2 行满员为对标
        
        let finalBaseHP = linearHP;
        let idealHP = 0;
        if (peakAvg > 0) {
            idealHP = peakAvg / fullRowsCapacity;
            // 混合：40% 指数线性增长 + 60% 动态调整，增加每回合伤害占比
            finalBaseHP = (linearHP * 0.4) + (idealHP * 0.6);
        }
        
        // [难度平衡] 战后高压因子（Post-Boss Surge）
        // Boss 击杀后 2-3 回合内，普通敌人血量 ×1.3，每回合递减 0.1
        if (this.postBossMultiplier && this.postBossMultiplier > 1.0) {
            finalBaseHP *= this.postBossMultiplier;
        }

        // 3. 应用最终倍率
        // [v15.4 · 03 §B.7.1] 叠加 H(d,τ)：τ0 与 d ≤ 5 恒 1（乘 1 为逐位恒等，R1–R5 与旧版一致）
        const baseHP = Math.floor(finalBaseHP * this.nextRoundHpMultiplier * this.spawn_compoundHpScale(effectiveRound));
        
        // [日志] 记录血量计算过程
        // ----------------------------

        const w = this.enemyWidth;
        const directorProfile = typeof this.spawn_getDirectorPressureProfile === 'function'
            ? this.spawn_getDirectorPressureProfile()
            : null;
        
        // 标记占用状态：true 表示该列已被"处理"（可能是生成了怪，也可能是强制留空）
        const occupiedCols = Array(CONFIG.gameplay.enemyCols).fill(false);
        const pendingSpawns = []; // 暂存导演生成的怪，最后统一实例化

        // [教学闸门 + 方案3] 本行只估算一次：在场强度档位 → 决定"新词条预算"与导演插入强度
        //   tier<=0（玩家被压制）：预算归零，本行不引入任何"未见过"的进阶词条，给玩家喘息
        //   否则：恢复为每行最多放 1 个新词条（maxBrandNewAffixPerRound）
        this._fieldStrength = (typeof this.spawn_estimateFieldStrength === 'function')
            ? this.spawn_estimateFieldStrength()
            : null;
        const _fsTier = this._fieldStrength ? this._fieldStrength.tier : 2;
        this._rowBrandNewBudget = (_fsTier <= 0) ? 0 : (DIRECTOR_SCRIPT_CONFIG.maxBrandNewAffixPerRound || 1);

        // =========================================
        // 1. 导演系统 (The Director) - 生成精英小队
        // =========================================
        const directorPressureBonus = directorProfile
            ? Math.min(0.18, directorProfile.dominanceLevel * 0.06 + (directorProfile.topPinned ? 0.04 : 0))
            : 0;
        // [方案3] 在场强度档位调制 Layer1(模板导演) 插入强度：被压制(tier0)收敛、碾压(tier3)加码
        const _fsFactor1 = (this._fieldStrength && Number.isFinite(this._fieldStrength.intensityFactor))
            ? this._fieldStrength.intensityFactor : 1.0;
        const directorChanceBase = Math.min(0.52, 0.15 + (this.round * 0.01) + directorPressureBonus);
        const directorChance = Math.max(0, Math.min(0.6, directorChanceBase * _fsFactor1));
        if (Math.random() < directorChance) {
            let playerHasCryo = false;
            let playerHasPyro = false;
            for(let i=0; i<Math.min(3, this.marbleQueue.length); i++) {
                const m = this.marbleQueue[i];
                if (m.collected.includes('cryo') || m.type === 'cryo') playerHasCryo = true;
                if (m.collected.includes('pyro') || m.type === 'pyro') playerHasPyro = true;
            }

            let squadType = null;


            // @section:spawn_enemy_type_select - 敌人类型选择与词缀分配
            // [B.3] 权重调度：根据 ENEMY_CURVE_CONFIG.TEMPLATE_WEIGHTS 中当前段落的权重动态选择模板
            const segIdx = getThemeSegment(this.round, ENEMY_CURVE_CONFIG);
            const tplWeights = (ENEMY_CURVE_CONFIG.TEMPLATE_WEIGHTS && ENEMY_CURVE_CONFIG.TEMPLATE_WEIGHTS[segIdx])
                ? ENEMY_CURVE_CONFIG.TEMPLATE_WEIGHTS[segIdx]
                : { phalanx: 25, blitz: 25, berserk_pack: 25, jumper_pack: 25, thermal_bomb: 0 };

            // 构建权重池：排除权重为 0 的模板，以及回合数不足的模板
            const weightPool = [];
            let totalTplWeight = 0;
            if (tplWeights.phalanx > 0 && this.round >= 1)
                weightPool.push({ id: 'phalanx', w: tplWeights.phalanx });
            if (tplWeights.blitz > 0 && this.round >= 6)
                weightPool.push({ id: 'blitz', w: tplWeights.blitz });
            if (tplWeights.berserk_pack > 0 && this.round >= 12)
                weightPool.push({ id: 'berserk_pack', w: tplWeights.berserk_pack });
            if (tplWeights.jumper_pack > 0 && this.round >= 8)
                weightPool.push({ id: 'jumper_pack', w: tplWeights.jumper_pack });
            if ((tplWeights.swarm_core || 0) > 0 && this.round >= 12)
                weightPool.push({ id: 'swarm_core', w: tplWeights.swarm_core });
            if ((tplWeights.food_chain || 0) > 0 && this.round >= 12)
                weightPool.push({ id: 'food_chain', w: tplWeights.food_chain });
            if (tplWeights.thermal_bomb > 0 && this.round >= 14)
                weightPool.push({ id: 'thermal_bomb', w: tplWeights.thermal_bomb });
            weightPool.forEach(e => totalTplWeight += e.w);

            if (weightPool.length > 0 && totalTplWeight > 0) {
                let roll = Math.random() * totalTplWeight;
                for (const entry of weightPool) {
                    if (roll < entry.w) { squadType = entry.id; break; }
                    roll -= entry.w;
                }
            }

            const addPreset = (col, hpMult, forceAffixes, extraInit) => {
                if (col >= 0 && col < CONFIG.gameplay.enemyCols && !occupiedCols[col]) {
                    pendingSpawns.push({ col, hp: Math.floor(baseHP * hpMult), affixes: forceAffixes, extraInit });
                    occupiedCols[col] = true; // 导演占座
                }
            };

            if (squadType === 'phalanx') {
                // [Phalanx] 方阵突击：前排 2-3 个 shield 高血量 + 后排 1-2 个 healer 低血量
                // 教学目标：引导玩家使用穿透属性绕过前排盾牌，优先击杀后排治愈者
                const tmpl = DIRECTOR_TEMPLATE_PHALANX;
                const frontCount = tmpl.front.countMin + Math.floor(Math.random() * (tmpl.front.countMax - tmpl.front.countMin + 1));
                const backCount  = tmpl.back.countMin  + Math.floor(Math.random() * (tmpl.back.countMax  - tmpl.back.countMin  + 1));
                const cols = CONFIG.gameplay.enemyCols;
                // 前排：左对齐，从列 0 开始据占 frontCount 列
                for (let i = 0; i < frontCount; i++) {
                    const hpMult = tmpl.front.hpMultMin + Math.random() * (tmpl.front.hpMultMax - tmpl.front.hpMultMin);
                    addPreset(i, hpMult, [...tmpl.front.affixes]);
                }
                // 后排：右对齐，占据最后 backCount 列
                for (let i = 0; i < backCount; i++) {
                    const hpMult = tmpl.back.hpMultMin + Math.random() * (tmpl.back.hpMultMax - tmpl.back.hpMultMin);
                    addPreset(cols - 1 - i, hpMult, [...tmpl.back.affixes]);
                }
            } 
            else if (squadType === 'blitz') {
                // [Blitz] 闪电战：两侧各 1 个 haste+jump 双词缀 + 中间普通敌人
                // 教学目标：训练玩家应对边路突袭，快速识别并击杀双词缀边路威胁
                const tmpl = DIRECTOR_TEMPLATE_BLITZ;
                const cols = CONFIG.gameplay.enemyCols;
                // 两侧边缘：列 0 和列 (cols-1)，haste+jump 双词缀
                addPreset(0,        tmpl.flanks.hpMult, [...tmpl.flanks.affixes]);
                addPreset(cols - 1, tmpl.flanks.hpMult, [...tmpl.flanks.affixes]);
                // 中间普通敌人：在列 1 和列 (cols-2) 之间随机选择 1-2 列
                const centerCount = tmpl.center.countMin + Math.floor(Math.random() * (tmpl.center.countMax - tmpl.center.countMin + 1));
                const centerCols = [];
                for (let c = 1; c < cols - 1; c++) centerCols.push(c);
                // 洗牌中间列
                for (let i = centerCols.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [centerCols[i], centerCols[j]] = [centerCols[j], centerCols[i]];
                }
                for (let i = 0; i < Math.min(centerCount, centerCols.length); i++) {
                    addPreset(centerCols[i], tmpl.center.hpMult, [...tmpl.center.affixes]);
                }
            }
            else if (squadType === 'berserk_pack') {
                // 狂暴包：单个高血量狂暴魔像，教学冰霜降温控制
                const c = Math.floor(Math.random() * CONFIG.gameplay.enemyCols);
                addPreset(c, 1.2, ['berserk']);
            }
            else if (squadType === 'jumper_pack') {
                // 跳跃包：单个跳跃魔像，教学冰霜冻结和穿透应对
                const c = Math.floor(Math.random() * CONFIG.gameplay.enemyCols);
                addPreset(c, 0.8, ['jump']);
            }
            // [B.2] Swarm Core（增殖核心）：中心 1 个 clone 高血量 + 周围 3-4 个普通低血量
            // 教学目标：引导玩家优先 AOE 清场，再集火核心
            else if (squadType === 'swarm_core') {
                const cols = CONFIG.gameplay.enemyCols;
                const coreCol = Math.floor(Math.random() * cols);
                // 核心：clone 词缀，高血量（1.8x）
                addPreset(coreCol, 1.8, ['clone']);
                // 周围 3 个低血量普通兵（无词缀），分布在核心两侧
                const offsets = [-2, -1, 1, 2];
                let surroundCount = 0;
                for (const offset of offsets) {
                    const col = coreCol + offset;
                    if (col >= 0 && col < cols && !occupiedCols[col]) {
                        addPreset(col, 0.4, []);
                        surroundCount++;
                        if (surroundCount >= 3) break;
                    }
                }
            }
            // [B.2] Food Chain（吞噬链）：前排 2 个 shield/regen 低血量 + 后排 1 个 devour 高血量
            // 教学目标：倒计时压力——在 devour 吞噬前排之前打破阵型
            else if (squadType === 'food_chain') {
                const cols = CONFIG.gameplay.enemyCols;
                // 后排 devour：高血量（2.0x），随机选一列
                const devourCol = Math.floor(Math.random() * cols);
                addPreset(devourCol, 2.0, ['devour']);
                // 前排护盾兵：低血量（0.5x），在 devour 两侧各放一个
                const shieldAffixes = [['shield'], ['regen']];
                let frontCount = 0;
                const frontOffsets = [-1, 1, -2, 2];
                for (const offset of frontOffsets) {
                    const col = devourCol + offset;
                    if (col >= 0 && col < cols && !occupiedCols[col]) {
                        addPreset(col, 0.5, shieldAffixes[frontCount % 2]);
                        frontCount++;
                        if (frontCount >= 2) break;
                    }
                }
            }
            else if (squadType === 'thermal_bomb') {
                // [B.3] 过热炸弹：1-2 个初始温度极高（接近狂暴阈值）的 berserk 词缀敌人
                // 教学目标：训练玩家使用冰霜符文紧急降温控制
                // berserk 狂暴触发条件： temp / 100 * berserkChanceMult（默认 0.5）
                // 即 temp=80 时每回合狂暴概率 40%，具有明显威胁
                // 初始温度设为 56-72（狂暴阈值区 70%-90%），第一个回合升温 +20 后就进入高概率狂暴区
                const initTemp = Math.floor(56 + Math.random() * 16); // 56-72
                const bombCount = this.round >= 20 ? (Math.random() < 0.5 ? 2 : 1) : 1;
                const usedCols = [];
                for (let b = 0; b < bombCount; b++) {
                    let col;
                    let attempts = 0;
                    do {
                        col = Math.floor(Math.random() * CONFIG.gameplay.enemyCols);
                        attempts++;
                    } while (usedCols.includes(col) && attempts < 10);
                    usedCols.push(col);
                    // extraInit.temp: 在实例化后设置初始温度（字段名为 e.temp）
                    addPreset(col, 1.3, ['berserk'], { temp: initTemp });
                }
            }
        }

        // =========================================
        // 2. 机会生成器 (Opportunity Generator) - 设计关卡布局
        // =========================================
        // 仅在非 Boss 覆盖的区域生效（Boss战通常不生成普通行，这里作为防御性判断）
        // 概率：初期(前15关)极高，给玩家爽感
        let layoutType = 'random'; 
        const helpPressureCut = directorProfile
            ? Math.min(0.34, directorProfile.dominanceLevel * 0.12 + (directorProfile.topPinned ? 0.08 : 0))
            : 0;
        const helpChance = Math.max(0.24, Math.max(0.42, 0.99 - (this.round * 0.02)) - helpPressureCut);

        if (Math.random() < helpChance) {
            const types = ['gap', 'checkerboard'];
            layoutType = types[Math.floor(Math.random() * types.length)];
        }

        // 策略 A: [缺口] 强制留空一列
        if (layoutType === 'gap') {
            const gapCol = Math.floor(Math.random() * CONFIG.gameplay.enemyCols);
            // 只有当这一列没有被导演占用时，才将其标记为"留空"
            if (!occupiedCols[gapCol]) {
                occupiedCols[gapCol] = true; 
            }
        }
        
        // 策略 B: [棋盘] 强制隔一个生成一个
        if (layoutType === 'checkerboard') {
            const parity = Math.random() > 0.5 ? 0 : 1;
            for (let c = 0; c < CONFIG.gameplay.enemyCols; c++) {
                if (c % 2 === parity) {
                    // 同样，只有当这一列没被导演占用时，才强制留空
                    if (!occupiedCols[c]) {
                        // @section:spawn_position_calc - 生成位置计算与间距分布
                        occupiedCols[c] = true; 
                    }
                }
            }
        }

        // =========================================
        // 2.5 V2 基底敌人（尺寸+专属词条）预生成
        // =========================================
        // 详见 design_spec_bitmap.md / "敌人视觉设计 V2" 文档：
        // 不同尺寸（1x1、2x1、1x2、2x2、3x1、1x3、2x3、3x2、3x3）对应不同基底，
        // 每个基底绑定一个专属词条；专属词条不进入随机词条池。
        const wavePresetSpawned = this.spawn_trySpawnWavePreset(yPos, baseHP, occupiedCols, w, {
            ...options,
            directorProfile,
        });
        if (!wavePresetSpawned) {
            this.spawn_trySpawnArchetypes(yPos, baseHP, occupiedCols, w, options);
        }

        // [v15.4 · 03 §A.3] 晶石寄生活体敌人（R8+）：独立供给，只占 1 列
        this.spawn_trySpawnLiving(effectiveRound, yPos, occupiedCols, options);

        // =========================================
        // 3. 填充剩余空位 (Fill Loop)
        // =========================================
        const pressureMinBonus = directorProfile && directorProfile.dominanceLevel >= 2 ? 1 : 0;
        const baseMinimum = Math.min(
            CONFIG.gameplay.enemyCols,
            CONFIG.gameplay.spawnMin + Math.floor(this.round / 4) + pressureMinBonus
        );

        // 计算当前已确定的敌人数量 (导演生成的)
        let currentCount = pendingSpawns.length;

        // 获取所有未占用的列
        let freeCols = [];
        for(let c=0; c<CONFIG.gameplay.enemyCols; c++) {
            if(!occupiedCols[c]) freeCols.push(c);
        }
        
        // 洗牌
        for (let i = freeCols.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [freeCols[i], freeCols[j]] = [freeCols[j], freeCols[i]];
        }

        const minEnemies = replenish
            ? Math.min(currentCount + freeCols.length, baseMinimum + 2)
            : baseMinimum;

        // 开始填充
        for (let c of freeCols) {
            const centerX = this.sys_getCombatColumnCenterX
                ? this.sys_getCombatColumnCenterX(c)
                : c * w + w / 2;
            
            // 基础生成判定
            let shouldSpawn = false;
            
            if (currentCount < minEnemies || Math.random() < b.spawnProb) shouldSpawn = true;

            if (shouldSpawn && !this.calc_isAreaOccupied(centerX, yPos, w * 0.8, this.enemyHeight * 0.8)) {
                
                // 决定血量
                let hp = Math.floor(baseHP * (0.8 + Math.random() * 0.4));
                const e = new Enemy(centerX, yPos, w, this.enemyHeight, hp);
                // [issue-2] 画面外入场：将 pos.y 抬升到 dropTargetY 之上两行（确保第一行也完全在画面顶部上方），
                // 由 Enemy.update() 自动驱动下落动画。配合 hasActedThisTurn=true，确保新敌人在出生回合
                // 不被扫描波误触；下一回合 phase_enemy_startLogic 重置 hasActedThisTurn 后扫描波正常作用。
                if (options.offScreenEntrance) {
                    e.pos.y = yPos - 2 * this.enemyHeight;
                    e.hasActedThisTurn = true;
                    e._spawnedThisTurn = true;
                }
                // [新增 C2] 记录列索引，供 shield 词缀蜂巢脉冲相位偏移使用
                e._spawnColIndex = c;
                const beforeForm = isPixelArtMode() ? captureEnemyDeathBody(e) : null;
                e.affixes = this.spawn_generateAffixes();

                // @section:spawn_entity_init - 敌人实体初始化与注入游戏状态
                // [新增] 初始化护盾层数 (1 + 回合数)
                if (e.affixes.includes('shield')) {
                    e.shieldCharges = 1 + this.round;
                }
                if (e.affixes.includes('radiantAegis') && typeof e._initRadiantAegis === 'function') {
                    e._initRadiantAegis();
                }

                // [新增] 根据 Boss 历史分配随从异型几何形状
                this.spawn_applyMinionShape(e);

                if (e.affixes.length > 0) {
                    e.type = 'elite';
                    if (beforeForm) beginEnemyTransformation(this, e, beforeForm, '#facc15');
                    // [C3] 精英敌人出场强调：金色冲击波 + spark 粒子
                    this.spawn_createShockwave(e.pos.x, e.pos.y, '#facc15');
                    const sparkCount = 4 + Math.floor(Math.random() * 3); // 4~6 个
                    for (let s = 0; s < sparkCount; s++) {
                        this.spawn_createParticle(e.pos.x, e.pos.y, '#facc15', 'spark');
                    }
                }

                // [V2 奖励判定] 生成时就判定掉落类型。
                // 每行的第一个生成的敌人为行代表，负责保底计数器累加和紧急救援判定。
                const isRowRep = (currentCount === 0 && pendingSpawns.length === 0);
                if (typeof this.sys_determineEnemyReward === 'function') {
                    this.sys_determineEnemyReward(e, isRowRep);
                } else if (typeof this.sys_preCalcEnemyRewardType === 'function') {
                    this.sys_preCalcEnemyRewardType(e);
                }
                // [Phase 5B Task 5.B3] 初始化 SpriteRenderer
                if (typeof e.initSprite === 'function') e.initSprite();
                this.enemies.push(e);
                currentCount++;
			}
        }
              // =========================================
        // 4. 最后实例化导演生成的精英 (Pending Spawns)
        // =========================================
        for (let cfg of pendingSpawns) {
            const centerX = this.sys_getCombatColumnCenterX
                ? this.sys_getCombatColumnCenterX(cfg.col)
                : cfg.col * w + w / 2;
            // 二次检查碰撞，虽然 occupiedCols 应该保证了位置
            if (!this.calc_isAreaOccupied(centerX, yPos, w * 0.8, this.enemyHeight * 0.8)) {
                const e = new Enemy(centerX, yPos, w, this.enemyHeight, cfg.hp);
                // [issue-2] 画面外入场：将 pos.y 抬升到 dropTargetY 之上两行（确保第一行也完全在画面顶部上方），
                // 由 Enemy.update() 自动驱动下落动画。配合 hasActedThisTurn=true，确保新敌人在出生回合
                // 不被扫描波误触；下一回合 phase_enemy_startLogic 重置 hasActedThisTurn 后扫描波正常作用。
                if (options.offScreenEntrance) {
                    e.pos.y = yPos - 2 * this.enemyHeight;
                    e.hasActedThisTurn = true;
                    e._spawnedThisTurn = true;
                }
                // [新增 C2] 记录列索引，供 shield 词缀蜂巢脉冲相位偏移使用
                e._spawnColIndex = cfg.col;
                const beforeForm = isPixelArtMode() ? captureEnemyDeathBody(e) : null;
                e.affixes = cfg.affixes || [];
                
                // [新增] 初始化护盾层数
                if (e.affixes.includes('shield')) {
                    e.shieldCharges = 1 + this.round;
                }
                if (e.affixes.includes('radiantAegis') && typeof e._initRadiantAegis === 'function') {
                    e._initRadiantAegis();
                }

                // [B.3] 应用 extraInit 额外初始化参数（如 thermal_bomb 的初始温度）
                if (cfg.extraInit) {
                    if (cfg.extraInit.temp !== undefined) {
                        e.temp = cfg.extraInit.temp;
                    }
                }

                // [新增] 根据 Boss 历史分配随从异型几何形状
                this.spawn_applyMinionShape(e);

                if (e.affixes.length > 0) {
                    e.type = 'elite';
                    if (beforeForm) beginEnemyTransformation(this, e, beforeForm, '#facc15');
                    // [C3] 精英敌人出场强调：金色冲击波 + spark 粒子
                    this.spawn_createShockwave(e.pos.x, e.pos.y, '#facc15');
                    const sparkCount = 4 + Math.floor(Math.random() * 3); // 4~6 个
                    for (let s = 0; s < sparkCount; s++) {
                        this.spawn_createParticle(e.pos.x, e.pos.y, '#facc15', 'spark');
                    }
                    // [B.3] thermal_bomb 特殊出场效果：红色冲击波表示过热警告
                    if (cfg.extraInit && cfg.extraInit.temp !== undefined) {
                        this.spawn_createShockwave(e.pos.x, e.pos.y, '#ef4444');
                    }
                }
                // [V2 奖励判定] 导演生成的敌人不是行代表，不累加保底计数器
                if (typeof this.sys_determineEnemyReward === 'function') {
                    this.sys_determineEnemyReward(e, false);
                } else if (typeof this.sys_preCalcEnemyRewardType === 'function') {
                    this.sys_preCalcEnemyRewardType(e);
                }
                // [Phase 5B Task 5.B3] 初始化 SpriteRenderer
                if (typeof e.initSprite === 'function') e.initSprite();
                this.enemies.push(e);
            }
        }

        // Include director presets and archetypes, but never modify surviving enemies.
        if (replenish) {
            for (let i = spawnStartIndex; i < this.enemies.length; i++) {
                const enemy = this.enemies[i];
                if (!enemy || enemy.isBoss || enemy.type === 'boss') continue;
                const affixes = enemy.affixes || [];
                enemy.affixes = spawnRound <= 3 ? affixes.filter(a => a !== 'shield') : [...affixes];
                if (spawnRound <= 3) enemy.shieldCharges = 0;
                if (!enemy.affixes.includes('haste')) enemy.affixes.push('haste');
            }
        }

        // 前四轮的起手血量在地图、导演、精英和基底全部生成后统一收口。
        // Boss 与试炼场显式模板不经过本方法，因此保留各自原有生命值。
        const openingHpCap = CONFIG.balance?.openingEnemyHpCaps?.[spawnRound];
        if (Number.isFinite(openingHpCap) && openingHpCap > 0) {
            const cap = Math.max(1, Math.floor(openingHpCap));
            for (let i = spawnStartIndex; i < this.enemies.length; i++) {
                const enemy = this.enemies[i];
                if (!enemy || enemy.type === 'boss') continue;
                const cappedMaxHp = Math.min(
                    cap,
                    Math.max(1, Number(enemy.maxHp) || Number(enemy.hp) || cap)
                );
                const cappedHp = Math.min(
                    cappedMaxHp,
                    Math.max(1, Number(enemy.hp) || cappedMaxHp)
                );
                enemy.maxHp = cappedMaxHp;
                enemy.hp = cappedHp;
                enemy.displayHp = cappedHp;
                enemy.delayedHp = cappedHp;
                enemy.greenHp = cappedHp;
                enemy._openingHpCapped = true;
            }
        }
    },

/**
     * @param {any} amount - TODO: Describe this parameter.
     */
    spawn_addSkillPoint(amount = 1) {
        const configuredMaxSkillPoints = Number(CONFIG.gameplay?.maxSkillPoints ?? 3);
        const maxSkillPoints = isCampaign100fMode(this)
            ? 3 + getCampaignModifier(this, 'sp_capacity')
            : Math.max(0, Number.isFinite(configuredMaxSkillPoints) ? configuredMaxSkillPoints : 3);
        const before = Math.max(0, Number(this.skillPoints) || 0);
        const gain = Math.max(0, Number(amount) || 0);
        this.skillPoints = Math.min(maxSkillPoints, before + gain);
        this.ui.updateSkillPoints(this.skillPoints);
        this.ui.updateSkillBar(this.skillPoints, this.activeSkills); // 更新技能杠状态
        return this.skillPoints > before;
    },

/**
     * @method spawnEnemyRow
     * @description 生成指定数量的敌人行。
     * @param {number} [count=1] - **重要参数** 要生成的敌人行数。
     */
    spawn_spawnEnemyRow(count = 1, options = {}) {
        for (let i = 0; i < count; i++) {
            this.spawn_spawnEnemyRowAt(
                this.combatGridTopY - (i * this.enemyHeight),
                options
            );
        }
    },

/**
     * @method spawn_spawnEnemyRowOffScreen
     * @description [issue-2] 行为与 spawn_spawnEnemyRow 一致（dropTargetY 落在网格顶部及栈式向上），
     * 但每个新敌人 pos.y 从 dropTargetY 上方两格（确保第一行也完全在画面顶部上方）开始，
     * 由 Enemy.update() 驱动下落动画，替代旧实现中"凭空出现在画面顶部"的瞬间生成观感。
     * 配合 hasActedThisTurn=true，避免新敌人还在画面外/未到位时被本回合扫描波误触。
     * @param {number} [count=1] - 要生成的行数。
     */
    spawn_spawnEnemyRowOffScreen(count = 1, options = {}) {
        const spawnRound = Number.isFinite(Number(options.spawnRound))
            ? Math.max(1, Math.floor(Number(options.spawnRound)))
            : Math.max(1, (Number(this.round) || 1) + 1);
        for (let i = 0; i < count; i++) {
            // 与 spawn_spawnEnemyRow 相同的 dropTargetY 序列：第 0 行落在网格顶部，多行依次向上栈式排列
            const yPos = this.combatGridTopY - i * this.enemyHeight;
            this.spawn_spawnEnemyRowAt(yPos, {
                ...options,
                spawnRound,
                offScreenEntrance: true,
            });
        }
    },

/**
     * @method spawn_spawnEliteJumperRows
     * @description [in-wall-clear-lottery] 围墙清空抽奖结算后的强援增援：在画面外栈式生成
     * 多排敌人，每个新敌人强制带上 ['jump', 'haste'] 双词缀并标记为精英。
     * 用于「围墙内敌人全灭 → 抽奖 → 敌人回合开局立刻刷新精英援军」的流程。
     * @param {number} [count=3] - 要生成的精英行数（至少 3）。
     */
    spawn_spawnEliteJumperRows(count = 3) {
        const safeCount = Math.max(3, count | 0);
        // 生成前记录现有敌人，便于事后筛选新生成的实例并赋予强制词条
        const before = new Set(this.enemies);
        for (let i = 0; i < safeCount; i++) {
            const yPos = this.combatGridTopY - i * this.enemyHeight;
            this.spawn_spawnEnemyRowAt(yPos, { offScreenEntrance: true });
        }
        const newcomers = this.enemies.filter(e => e.active && !before.has(e));
        newcomers.forEach(e => {
            // 强制覆盖词条为 jump+haste，并标记精英（含视觉强调）
            const beforeForm = isPixelArtMode() ? captureEnemyDeathBody(e) : null;
            e.affixes = ['jump', 'haste'];
            e.type = 'elite';
            if (beforeForm) beginEnemyTransformation(this, e, beforeForm, '#facc15');
            // 取消护盾层数残留（spawn_spawnEnemyRowAt 不会给 jump+haste 配护盾，这里只是兜底）
            if (typeof e.shieldCharges === 'number') e.shieldCharges = 0;
            this.spawn_createShockwave(e.pos.x, e.pos.y, '#facc15');
            for (let s = 0; s < 5; s++) {
                this.spawn_createParticle(e.pos.x, e.pos.y, '#facc15', 'spark');
            }
        });
        return newcomers.length;
    },

/**
     * @method triggerCloneSpawn
     * @description 触发分身生成的通用逻辑
     */
    spawn_triggerCloneSpawn(sourceEnemy) {
        const w = this.enemyWidth;
        const cloneHp = Math.max(1, Math.floor(sourceEnemy.maxHp * 0.2));
        
        // 寻找落点
        const validCols = [];
        for(let r = 0; r < 3; r++) {
             for(let c = 0; c < CONFIG.gameplay.enemyCols; c++) {
                 const tx = this.sys_getCombatColumnCenterX
                     ? this.sys_getCombatColumnCenterX(c)
                     : c * w + w/2;
                 const ty = this.combatGridTopY + r * this.enemyHeight;
                 if (!this.calc_isAreaOccupied(tx, ty, w * 0.9, this.enemyHeight * 0.9)) {
                     validCols.push({x: tx, y: ty});
                 }
             }
        }

        if (validCols.length > 0) {
            const pos = validCols[Math.floor(Math.random() * validCols.length)];
            // 发射孢子
            audio.playEffect('split');
            this.spores.push(new CloneSpore(sourceEnemy.pos.x, sourceEnemy.pos.y, pos.x, pos.y, () => {
                const clone = new Enemy(pos.x, pos.y, w, this.enemyHeight, cloneHp, cloneHp);
                clone.affixes = []; // 分身没有词缀
                clone.rewardType = null;
                clone.isClone = true; // [Mikro联动] 标记为分身，用于母体减伤计算
                this.enemies.push(clone);
                this.spawn_createFloatingText(pos.x, pos.y, "生成", "#a855f7");
            }));
        }
    },

/**
     * [EFFECT] 生成小旋风特效 (消失时的反馈)
     */
    spawn_smallWhirlwind(x, y) {
        // 播放风声
        if (this.soundManager) this.soundManager.playEffect('split'); 

        const particleCount = 12;
        for (let i = 0; i < particleCount; i++) {
            // 创建青色粒子
            const p = this.spawn_createParticle(x, y, '#34d399', 'spark');
            if (!p) continue;
            
            // [数学魔法]：计算螺旋速度
            const angle = (i / particleCount) * Math.PI * 2;
            const speed = 4;
            
            // 基础向外速度
            const velocity = new Vec2(Math.cos(angle), Math.sin(angle));
            
            // 旋转 90 度得到切线方向，混合一点向外的分量
            // 这样粒子会以螺旋线飞出
            p.vel = velocity.rotate(Math.PI / 2).mult(speed); 
            p.vel.x += velocity.x * 1.5; // 稍微加一点离心力
            p.vel.y += velocity.y * 1.5;
            
            p.life = 0.6; // 短促
            p.size = Math.random() * 3 + 2;
        }
        
        // 中心加一个瞬间的淡出光圈
        this.spawn_createShockwave(x, y, '#34d399');
    },

// === 🌀 风暴核心系统 ===
    /**
     * 生成风暴核心区域
     */
    spawn_stormCore(x, y, radius, bulletDamage, bulletConfig) {
        const cfg = CONFIG.wind_system.storm_core;
        // 计算能量需求（基于半径）
        const energyRequired = Math.max(1, Math.floor(radius / 10)); 
        
        const stormCore = {
            pos: new Vec2(x, y),
            radius: Math.min(cfg.radiusMax, radius),
            bulletDamage: bulletDamage,
            bulletConfig: bulletConfig || { wind: true },
            energy: 0,
            energyRequired: energyRequired,
            chargeTimer: 0,
            active: true,
            alpha: 0.8,
            pulsePhase: Math.random() * Math.PI * 2
        };
        
        if (!this.stormCores) this.stormCores = [];
        this.stormCores.push(stormCore);
        
        this.spawn_createFloatingText(x, y, "🌀风暴核心", "#34d399");
        this.spawn_createShockwave(x, y, '#34d399');
    },

/**
     * @method addScore
     * @description 增加分数并提高分数乘数。
     * @param {number} amount - **重要参数** 基础分数。
     */
    spawn_addScore(amount, enemy) {
        const finalScore = Math.floor(amount * this.scoreMultiplier);
        this.score += finalScore;
        // [v2 局内符文碎片] 击杀按敌人类型分级掉落：
        //   normal: 概率掉落 1 (+按 maxHp 微调)
        //   elite:  ~85% 掉落 eliteFragmentDrop
        //   boss:   100% 掉落 bossFragmentDrop
        // 局结束时按 runShopEndOfRunFragmentSettle 比例转换到 saveData.runeFragments。
        const cfg = (typeof CONFIG !== 'undefined' && CONFIG.gameplay) ? CONFIG.gameplay : {};
        const tier = (enemy && enemy.type) || 'normal';
        let dropCount = 0;
        if (tier === 'boss') {
            dropCount = cfg.bossFragmentDrop || 8;
        } else if (tier === 'elite') {
            const eliteChance = cfg.eliteFragmentDropChance != null ? cfg.eliteFragmentDropChance : 0.80;
            if (Math.random() < eliteChance) {
                dropCount = cfg.eliteFragmentDrop || 3;
            }
        } else {
            const baseChance = cfg.enemyDropFragmentChance != null ? cfg.enemyDropFragmentChance : 0.30;
            const roundBonus = (cfg.enemyDropFragmentRoundBonus || 0) * (this.round || 1);
            const cap = cfg.enemyDropFragmentChanceCap != null ? cfg.enemyDropFragmentChanceCap : 0.55;
            const fragChance = Math.min(cap, baseChance + roundBonus);
            if (Math.random() < fragChance) {
                dropCount = cfg.enemyDropFragmentBaseAmount || 1;
            }
        }
        if (dropCount > 0) {
            const dropX = (enemy && enemy.pos) ? enemy.pos.x : ((this.width || 400) / 2);
            const dropY = (enemy && enemy.pos) ? enemy.pos.y : 60;
            this.spawn_dropRuneFragments(dropX, dropY, dropCount, tier);
        }
        this.scoreMultiplier = parseFloat((this.scoreMultiplier + 0.2).toFixed(1));
        this.ui_updateMultiplierUI();

        // [v9 里程碑3] 接入分级打击顿帧（带 180ms 节流，防止多连射卡顿）与递进连击音高
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (!this._lastKillHitStopAt || nowMs - this._lastKillHitStopAt >= 180) {
            this._lastKillHitStopAt = nowMs;
            const hitCfg = CONFIG.gameplay || {};
            const frames = tier === 'boss' ? 5 : (tier === 'elite' ? 3 : 2);
            this.slowMotionTimer = Math.max(this.slowMotionTimer || 0, frames);
            this.timeScale = Math.min(this.timeScale || 1, hitCfg.hitStopScale || 0.08);
            if (typeof this.triggerScreenShake === 'function') {
                this.triggerScreenShake(tier === 'boss' ? 12 : (tier === 'elite' ? 7 : 4));
            }
        }
        if (audio && typeof audio.playTone === 'function' && this.scoreMultiplier > 1.0) {
            const comboStep = Math.min(8, Math.round((this.scoreMultiplier - 1) * 5));
            audio.playTone(520 + comboStep * 55, 'triangle', 0.045, 0.055);
        }
    },

    /**
     * @method spawn_dropRuneFragments
     * @description [Ver 14.0] 击杀显性符文碎晶掉落飞囊反馈（双账本原子防丢单 + 四阶段实体碎晶演出）：
     *   - 权威账本 this.runFragments / this.runRuneFragmentsGained 即时入账（永不丢单）
     *   - 实体碎晶 RuneShardDrop（普通 1 晶 / 精英 3 晶 / Boss 6 晶）经 弹跳 → 微光停顿+偏轴+N → 三次贝塞尔弧飞入顶栏碎片囊 → 囊袋脉冲 + 递升晶石音
     *   - 自动挂载至 this.floatingTexts 随战斗主画布渲染，并受三档性能上限自动价值合并
     */
    spawn_dropRuneFragments(x, y, count, tier = 'normal') {
        const amount = Math.floor(Number(count) || 0);
        if (amount <= 0) return;

        // 1) 权威账本立即入账（防切阶段/存档丢单）
        const prevLedger = Math.max(0, Math.floor(Number(this.runFragments) || 0));
        if (typeof this._displayedRunFragments !== 'number') {
            this._displayedRunFragments = prevLedger;
        }
        this.runFragments = prevLedger + amount;
        this.runRuneFragmentsGained = Math.max(0, Math.floor(Number(this.runRuneFragmentsGained) || 0)) + amount;

        // 2) 分簇生成实体 RuneShardDrop 并受三档性能上限防雪崩合并
        if (!Array.isArray(this.runeShardDrops)) this.runeShardDrops = [];
        const quality = this.perfQualityLevel || 'high';
        const limit = SHARD_DROP_LIMIT_BY_QUALITY[quality] || SHARD_DROP_LIMIT_BY_QUALITY.high;
        const chunks = splitShardCluster(amount, tier);
        const dropX = Number.isFinite(Number(x)) ? Number(x) : ((this.width || 375) * 0.5);
        const dropY = Number.isFinite(Number(y)) ? Number(y) : 160;

        for (let i = 0; i < chunks.length; i++) {
            const payload = chunks[i];
            if (this.runeShardDrops.length >= limit) {
                // 超出性能上限：将载荷合并至场内最新 1 枚同档位未飞抵晶块（0 丢单）
                let target = null;
                for (let j = this.runeShardDrops.length - 1; j >= 0; j--) {
                    const cand = this.runeShardDrops[j];
                    if (cand && cand.active && cand.stage !== 'arrived' && cand.tier === tier) {
                        target = cand;
                        break;
                    }
                }
                if (!target) {
                    for (let j = this.runeShardDrops.length - 1; j >= 0; j--) {
                        const cand = this.runeShardDrops[j];
                        if (cand && cand.active && cand.stage !== 'arrived') {
                            target = cand;
                            break;
                        }
                    }
                }
                if (target) {
                    target.absorbPayload(payload);
                    continue;
                }
            }
            const shard = new RuneShardDrop(this, dropX, dropY, payload, tier, i, chunks.length);
            this.runeShardDrops.push(shard);
            if (Array.isArray(this.floatingTexts)) {
                this.floatingTexts.push(shard);
            }
        }

        // 3) 击杀爆发点缀微粒与精英/Boss 冲击波（不再刷看不清的居中旧飘字）
        const isBoss = tier === 'boss';
        const isElite = tier === 'elite';
        const isResourcePack = tier === 'resource_pack';
        const sparkColor = (isBoss || isResourcePack) ? '#efc75a' : (isElite ? '#cf9cf2' : '#a768dc');
        const sparkleCount = quality === 'low'
            ? 0
            : (isResourcePack ? 10 : (isBoss ? 10 : (isElite ? 6 : 3)));

        if (sparkleCount > 0 && Array.isArray(this.particles) && typeof this.spawn_createParticle === 'function') {
            for (let i = 0; i < sparkleCount; i++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = 4 + Math.random() * 14;
                this.spawn_createParticle(
                    dropX + Math.cos(angle) * dist,
                    dropY + Math.sin(angle) * dist,
                    sparkColor,
                    'spark'
                );
            }
        }
        if (Array.isArray(this.shockwaves) && typeof this.spawn_createShockwave === 'function' && (isBoss || isElite || isResourcePack)) {
            this.spawn_createShockwave(dropX, dropY, sparkColor);
        }
    },

    /**
     * [Ver 14.0] 立即结算所有在途碎晶并强制追平双账本（切换阶段 / 打开铁砧 / 商店 / 结算前调用，确保 0 误差）
     */
    flushPendingShardDrops() {
        if (Array.isArray(this.runeShardDrops) && this.runeShardDrops.length > 0) {
            const pending = this.runeShardDrops.slice();
            for (const shard of pending) {
                if (shard && typeof shard._completeArrival === 'function') {
                    shard._completeArrival({ silent: true });
                }
            }
            this.runeShardDrops.length = 0;
        }
        const ledger = Math.max(0, Math.floor(Number(this.runFragments) || 0));
        this._displayedRunFragments = ledger;
        this.ui_updateRunFragments({ pulse: false, delta: 0 });
        return ledger;
    },

    /**
     * [Ver 14.0] 驱动活跃 RuneShardDrop 状态更新（主画布已由 floatingTexts 自动驱动，亦支持无头单测显式步进）
     */
    spawn_updateRuneShardDrops(timeScale = 1) {
        if (!Array.isArray(this.runeShardDrops)) return;
        for (let i = this.runeShardDrops.length - 1; i >= 0; i--) {
            const shard = this.runeShardDrops[i];
            if (!shard || !shard.active) {
                this.runeShardDrops.splice(i, 1);
                continue;
            }
            shard.update(timeScale);
        }
    },

    /**
     * [Ver 14.0] 绘制活跃 RuneShardDrop 实体（供显式绘制调用）
     */
    spawn_drawRuneShardDrops(ctx) {
        if (!ctx || !Array.isArray(this.runeShardDrops)) return;
        for (let i = 0; i < this.runeShardDrops.length; i++) {
            const shard = this.runeShardDrops[i];
            if (shard && shard.active) shard.draw(ctx);
        }
    },

    /**
     * [Ver 14.0] 正式补齐全局缺失的 ui_updateRunFragments() 钩子：
     * 统一同步像素顶栏、DOM 顶栏、炼金台与符文锻铁台的局内碎片读数与脉冲反馈。
     */
    ui_updateRunFragments({ pulse = false, delta = 0 } = {}) {
        const ledger = Math.max(0, Math.floor(Number(this.runFragments) || 0));
        const hasInFlight = Array.isArray(this.runeShardDrops) && this.runeShardDrops.some(s => s && s.active);
        if (!hasInFlight) {
            this._displayedRunFragments = ledger;
        }
        const displayVal = typeof this._displayedRunFragments === 'number'
            ? Math.min(ledger, Math.max(0, Math.floor(this._displayedRunFragments)))
            : ledger;

        if (pulse && delta > 0) {
            triggerFragmentPouchPulse(this, delta);
        }

        if (typeof document !== 'undefined') {
            const domCount = document.getElementById('hud-run-fragments-count')
                || document.querySelector('#unified-top-bar [data-fragment-count]');
            if (domCount) domCount.textContent = String(displayVal);

            const anvilBal = document.getElementById('rune-anvil-frag-balance');
            if (anvilBal) anvilBal.textContent = String(ledger);

            if (typeof this._ui_updateLauncherShardCount === 'function') {
                this._ui_updateLauncherShardCount();
            }
        }
        return displayVal;
    },

/**
     * [SPAWN] 生成弹珠选择界面的候选弹珠卡片，并初始化预览面板。
     */
    spawn_generateMarbleOptions() { 
        const container = document.getElementById('marble-selection-grid'); 
        console.log('[DEBUG][spawn_generateMarbleOptions] 进入', {
            containerExists: !!container,
            selectionMode: this.selectionMode,
            selectionRequiredCount: this.selectionRequiredCount,
            generateCount: (this.selectionMode === 'pure_essence') ? 1 : (typeof CONFIG !== 'undefined' ? CONFIG.gameplay.selectionCount : '?'),
            unlockedWeights: JSON.stringify(this.unlockedWeights || {}),
            guaranteedNextRound: JSON.stringify(this.guaranteedNextRound || []),
            _isTutorialRun: this._isTutorialRun,
            phase: this.phase,
        });
        container.innerHTML = ''; 
        this.marblesPool = []; 

        // 构建真理之书属性说明的快速查找表
        const truthBookMap = {};
        if (TRUTH_BOOK_DATA && TRUTH_BOOK_DATA.attributes) {
            TRUTH_BOOK_DATA.attributes.forEach(entry => {
                truthBookMap[entry.id] = entry;
            });
        }

        // 各弹珠类型的补充说明（真理之书中未收录的类型）
        const supplementDesc = {
            'white':     { icon: '⚪', tags: ['基础', '通用'], desc: '纯净弹珠，不带任何属性。本身不具备同化能力，无法将钩钉转化为属性钩钉。其价值在于展开弹珠选择机会，适合在属性弹珠稀缺时作为备用。' },
            'damage':    { icon: '⚔️', tags: ['增幅', '强化'], desc: '增幅弹珠，直接提升子弹的基础伤害数值。每层增幅属性为战斗阶段的子弹增加固定伤害加成。' },
            'rainbow':   { icon: '🌈', tags: ['特殊', '分裂'], desc: '七彩弹珠，碰到钩钉时立即消失并分裂为三颗子弹（弹性、穿透、散射），同时将三种属性全部加入收集列表。分裂出的子弹不会再次触发分裂。' },
            'resonance': { icon: '🔔', tags: ['特殊', '共鸣'], desc: '共鸣弹珠，每次碰撞普通钩钉时有概率额外触发能量球，加速连击充能。飞剑命中时触发共鸣追加伤害。' },
            'matryoshka':{ icon: '🧆', tags: ['特殊', '连锁'], desc: '套娃弹珠，在战斗阶段发射时，将弹药队列中的下一发嵌套为内层载荷。外层子弹消失时，内层子弹从原位置继续发射，形成连锁效果。' },
            'explosive': { icon: '🧨', tags: ['特殊', '范围'], desc: '爆破弹珠，子弹接触敌人时引发剧烈爆炸，对周围所有敌人造成大范围伤害。' },
        };

        // 定义属性到弹珠定义的映射
        const typeMapping = {
            laser: () => new MarbleDefinition('laser'),
            white: () => new MarbleDefinition('white'),
            explosive: () => new MarbleDefinition('explosive'),
            rainbow: () => new MarbleDefinition('rainbow'),
            matryoshka: () => new MarbleDefinition('matryoshka'),
            resonance: () => new MarbleDefinition('resonance'),
            bounce: () => new MarbleDefinition('bounce'),
            pierce: () => new MarbleDefinition('pierce'),
            scatter: () => new MarbleDefinition('scatter'),
            damage: () => new MarbleDefinition('damage'),
            cryo: () => new MarbleDefinition('cryo'),
            pyro: () => new MarbleDefinition('pyro'),
            echo: () => new MarbleDefinition('echo'),
            venom: () => new MarbleDefinition('venom'),
        };

        // [爽游模式] 新手教程局：爆炸/激光已移入底部奖励分栏，不再作为候选弹珠出现。
        const rewardOnlyMarbleTypes = new Set(CONFIG.gameplay.bottomRewardOnlyTypes || []);
        const tutorialOnlyTypes = ['rainbow', 'resonance', 'echo', 'venom'];
        const tutorialWeights = {};
        if (this._isTutorialRun) {
            tutorialOnlyTypes.forEach(type => { tutorialWeights[type] = 25; });
        }

        // [pure_essence 修复] 纯净精华模式下只生成 1 个弹珠（不是从 6 个中选 1 个）
        const generateCount = (this.selectionMode === 'pure_essence') ? 1 : CONFIG.gameplay.selectionCount;
        for(let i=0; i < generateCount; i++) {
            let m;
            
            // 1. 保底机制
            if (this.guaranteedNextRound.length > 0) {
                const rawKey = this.guaranteedNextRound.shift();
                const key = (typeof rawKey === 'string') ? rawKey : (rawKey && rawKey.type);
                // [爽游模式] 教程局中保底弹珠也限制在允许的类型内
                if (
                    typeMapping[key] &&
                    !rewardOnlyMarbleTypes.has(key) &&
                    (!this._isTutorialRun || tutorialOnlyTypes.includes(key))
                ) {
                    m = typeMapping[key]();
                }
            } 
            
            // 2. 加权随机机制
            if (!m) {
                // [爽游模式] 教程局使用限定权重表
                const sourceWeights = this._isTutorialRun ? tutorialWeights : (this.unlockedWeights || {});
                const activeWeights = Object.fromEntries(
                    Object.entries(sourceWeights).filter(([key, weight]) => {
                        return !rewardOnlyMarbleTypes.has(key) && (weight || 0) > 0;
                    })
                );
                let total = 0;
                const keys = Object.keys(activeWeights);
                keys.forEach(k => total += activeWeights[k]);
                let r = Math.random() * total;
                for (const key of keys) {
                    r -= activeWeights[key];
                    if (r <= 0) {
                        if (typeMapping[key]) m = typeMapping[key]();
                        break;
                    }
                }
            }
            
            // 兜底防止出错
            if (!m) m = new MarbleDefinition('white');
            
            this.marblesPool.push(m); 

            // 获取该弹珠的说明数据（优先真理之书，其次补充说明）
            const tbEntry = truthBookMap[m.type] || supplementDesc[m.type] || null;
            const attrDisplay = CONFIG.ui.attributeDisplay[m.type] || {};
            const marbleIcon = attrDisplay.icon || (tbEntry && tbEntry.icon) || '🔮';

            // --- 创建升级版弹珠卡片 ---
            const card = document.createElement('div');
            card.className = 'select-card';
            card.dataset.marbleIndex = i;
            card.dataset.attr = m.type || 'normal';
            const cardTierMap = {
                rainbow: 'S',
                resonance: 'S',
                laser: 'A',
                flying_sword: 'A',
                overcharge: 'A',
                echo: 'A',
                venom: 'A',
                pyro: 'B',
                cryo: 'B',
                lightning: 'B',
                wind: 'B',
                explosive: 'B',
                matryoshka: 'B',
            };
            card.dataset.tier = cardTierMap[m.type] || 'C';

            // 弹珠球体（带光泽效果）
            const iconWrap = document.createElement('div');
            iconWrap.className = 'select-icon-wrap';
            const iconEl = document.createElement('div');
            iconEl.className = `select-icon marble-fx-${m.type || 'white'}`;
            const marbleColor = m.getColor();
            const isGradientColor = marbleColor && marbleColor.includes('gradient');
            const marbleGlowColor = isGradientColor ? '#facc15' : (marbleColor || '#f8fafc');
            const marbleFill = isGradientColor
                ? marbleColor
                : `radial-gradient(circle at 35% 28%, #ffffff 0%, ${marbleGlowColor} 34%, #475569 100%)`;
            iconEl.style.background = marbleFill;
            iconEl.style.border = `1px solid ${marbleGlowColor}`;
            iconEl.style.boxShadow = `inset -4px -4px 8px rgba(0,0,0,0.55), inset 3px 3px 6px rgba(255,255,255,0.24), 0 0 12px ${marbleGlowColor}`;
            // 光泽高光层
            const shine = document.createElement('div');
            shine.className = 'select-icon-shine';
            iconEl.appendChild(shine);
            // 属性图标（优先位图，未命中再 fallback 到 emoji）
            // [icon-fix] 命运选择卡片使用与 RUNE_ICON_MAP / AMMO_ICON_MAP 一致的位图素材，
            // assets/icons/ammo/ammo_<type>.png 命中即可替换 emoji。
            const emojiEl = document.createElement('div');
            emojiEl.className = 'select-icon-emoji';
            const marbleBitmapSrc = getAmmoIconSrcByKey(m.type);
            if (marbleBitmapSrc) {
                const img = document.createElement('img');
                img.src = marbleBitmapSrc;
                img.alt = marbleIcon;
                img.style.cssText = 'width:18px;height:18px;object-fit:contain;display:block;filter:drop-shadow(0 0 4px rgba(255,255,255,0.28));opacity:0.98;';
                img.loading = 'lazy';
                img.onerror = function() {
                    this.replaceWith(document.createTextNode(marbleIcon));
                };
                emojiEl.appendChild(img);
            } else {
                emojiEl.textContent = marbleIcon;
            }
            iconWrap.append(iconEl, emojiEl);

            // 弹珠名称
            const nameEl = document.createElement('div');
            nameEl.className = 'select-card-name';
            nameEl.textContent = m.getName();

            // 属性标签（取前2个 tag）
            const tagsEl = document.createElement('div');
            tagsEl.className = 'select-card-tags';
            if (tbEntry && tbEntry.tags) {
                tbEntry.tags.slice(0, 2).forEach(tag => {
                    const t = document.createElement('span');
                    t.className = 'select-card-tag';
                    t.textContent = tag;
                    tagsEl.appendChild(t);
                });
            }

            card.append(iconWrap, nameEl, tagsEl);

            // 点击：切换选中 + 锁定预览
            card.onclick = () => {
                this.sys_toggleMarbleSelection(i, card);
                this.spawn_showMarblePreview(m, tbEntry, supplementDesc);
            };

            // hover：预览（不锁定）
            card.addEventListener('mouseenter', () => {
                this.spawn_showMarblePreview(m, tbEntry, supplementDesc);
            });
            card.addEventListener('touchstart', () => {
                this.spawn_showMarblePreview(m, tbEntry, supplementDesc);
            }, { passive: true });

            container.appendChild(card);
        }

        console.log('[DEBUG][spawn_generateMarbleOptions] 卡片生成完成', {
            marblesPoolLen: this.marblesPool.length,
            types: this.marblesPool.map(m => m.type),
            containerChildCount: container.children.length,
        });
        // 初始化时显示第一个弹珠的预览
        if (this.marblesPool.length > 0) {
            const firstM = this.marblesPool[0];
            const firstTbEntry = truthBookMap[firstM.type] || supplementDesc[firstM.type] || null;
            this.spawn_showMarblePreview(firstM, firstTbEntry, supplementDesc);
        }

        // [pure_essence 修复] 纯净精华模式下只有 1 枚弹珠，自动将其选中，
        // 使 ui_renderPureEssencePanel 的 isSelected 判断为 true，
        // 从而直接展示可选符文列表，无需玩家额外点击一次卡片。
        if (this.selectionMode === 'pure_essence' && this.marblesPool.length === 1) {
            const firstCard = document.querySelector('#marble-selection-grid .select-card');
            if (typeof this.sys_toggleMarbleSelection === 'function') {
                this.sys_toggleMarbleSelection(0, firstCard);
            }
        }
    },

    /**
     * [SPAWN] 在选择阶段下方的预览面板中展示弹珠的详细说明。
     * @param {MarbleDefinition} m - 弹珠定义对象
     * @param {object|null} tbEntry - 真理之书中的对应条目
     * @param {object} supplementDesc - 补充说明字典
     */
    spawn_showMarblePreview(m, tbEntry, supplementDesc) {
        const panel = document.getElementById('marble-preview-panel');
        if (!panel) return;

        const attrDisplay = CONFIG.ui.attributeDisplay[m.type] || {};
        const marbleColor = m.getColor();
        const marbleName = m.getName();
        const marbleIcon = attrDisplay.icon || (tbEntry && tbEntry.icon) || '🔮';

        // 获取说明文字（优先真理之书）
        const desc = (tbEntry && tbEntry.desc) || (supplementDesc && supplementDesc[m.type] && supplementDesc[m.type].desc) || '暂无说明。';
        const tags = (tbEntry && tbEntry.tags) || (supplementDesc && supplementDesc[m.type] && supplementDesc[m.type].tags) || [];

        // 同步钉子/子弹效果说明
        const pegEffects = {
            'bounce':    '同化钩钉：使普通钩钉转化为【弹性钩钉】。两颗弹性球相撞弹性钩钉可突变为【风属性】。',
            'pierce':    '同化钩钉：使普通钩钉转化为【穿透钩钉】。两颗穿透球相撞穿透钩钉可突变为【飞剑钩钉】。',
            'scatter':   '同化钩钉：使普通钩钉转化为【散射钩钉】。子弹命中后向两侧分裂出小型散射弹。',
            'cryo':      '同化钩钉：使普通钩钉转化为【冰霜钩钉】。子弹命中时降低敌人温度，触发易伤或冻结状态。',
            'pyro':      '同化钩钉：使普通钩钉转化为【火焰钩钉】。子弹命中时升高敌人温度，触发燃烧或过热爆炸。',
            'lightning': '特殊属性：由【冰】与【火】属性抵消产生（合成）。子弹命中时触发连锁闪电。',
            'laser':     '激光属性由弹珠本身提供，不能同化钩钉。子弹命中时发射激光束，可被护盾反射。',
            'wind':      '同化钩钉：使普通钩钉转化为【风属性钩钉】（弹性突变）。命中后生成风暴法阵持续攻击。',
            'explosive': '同化钩钉：使普通钩钉转化为【爆破钩钉】。子弹命中时引发大范围爆炸伤害。',
            'damage':    '同化钩钉：使普通钩钉转化为【增幅钩钉】。子弹命中后增加基础伤害加成。',
            'matryoshka':'同化钩钉：使普通钩钉转化为【套娃钩钉】。子弹消失时分裂出下一颗子弹。',
            'white':     '纯净弹珠可同化任意普通钩钉，使其转化为对应属性钩钉。同化概率受局外升级影响。',
            'rainbow':   '七彩弹珠不同化钩钉，而是在碰到钩钉时直接分裂为三颗属性子弹（弹性/穿透/散射）。',
            'resonance': '共鸣弹珠碰撞普通钩钉时有概率额外触发能量球，加速连击充能阈值达成。',
        };
        const pegEffect = pegEffects[m.type] || '可同化普通钩钉，使其转化为对应属性。';

        // 更新预览面板内容
        const previewIcon = panel.querySelector('#preview-marble-icon');
        const previewName = panel.querySelector('#preview-marble-name');
        const previewTags = panel.querySelector('#preview-marble-tags');
        const previewDesc = panel.querySelector('#preview-marble-desc');
        const previewPeg = panel.querySelector('#preview-marble-peg');
        const previewBall = panel.querySelector('#preview-marble-ball');

        if (previewBall) {
            const isGradientColor = marbleColor && marbleColor.includes('gradient');
            const marbleGlowColor = isGradientColor ? '#facc15' : (marbleColor || '#f8fafc');
            const previewFill = isGradientColor
                ? marbleColor
                : `radial-gradient(circle at 35% 28%, #ffffff 0%, ${marbleGlowColor} 36%, #475569 100%)`;
            previewBall.className = `marble-fx-${m.type || 'white'}`;
            if (isPixelArtMode()) {
                // 像素模式：与卡片、钉盘同一颗程序化像素弹珠（不用 CSS 渐变球）
                const src = getAmmoIconSrcByKey(m.type);
                previewBall.className = 'px-marble-ball';
                previewBall.style.background = src ? `url("${src}") center / contain no-repeat` : 'none';
                previewBall.style.border = 'none';
                previewBall.style.boxShadow = 'none';
            } else {
                previewBall.style.background = previewFill;
                previewBall.style.border = `1px solid ${marbleGlowColor}`;
                previewBall.style.boxShadow = `inset -3px -3px 6px rgba(0,0,0,0.5), inset 2px 2px 5px rgba(255,255,255,0.2), 0 0 14px ${marbleGlowColor}`;
            }
        }
        if (previewIcon) previewIcon.textContent = marbleIcon;
        if (previewName) previewName.textContent = marbleName;
        if (previewTags) {
            previewTags.innerHTML = '';
            tags.forEach(tag => {
                const t = document.createElement('span');
                t.className = 'preview-tag';
                t.textContent = tag;
                previewTags.appendChild(t);
            });
        }
        if (previewDesc) previewDesc.textContent = desc;
        if (previewPeg) previewPeg.textContent = pegEffect;

        const selectionIndex = this.marblesPool ? this.marblesPool.indexOf(m) : -1;
        this.selectionPreviewState = { marble: m, selectionIndex };
        if (typeof this.ui_renderPureEssencePanel === 'function') {
            this.ui_renderPureEssencePanel(m, selectionIndex);
        }

        // 显示面板（如果之前是隐藏的）
        panel.classList.remove('marble-preview-hidden');
        panel.classList.add('marble-preview-visible');
    },

/**
     * @param {any} x - TODO: Describe this parameter.
     * @param {any} y - TODO: Describe this parameter.
     * @param {any} color - TODO: Describe this parameter.
     * @param {any} mode - TODO: Describe this parameter.
     */
    /**
     * [SPAWN] 创建一个粒子效果。
     * @param {number} x - 粒子的 x 坐标。
     * @param {number} y - 粒子的 y 坐标。
     * @param {string} color - 粒子的颜色。
     * @param {string} [mode='normal'] - 粒子的行为模式 (e.g., 'normal', 'confetti')。
     */
    spawn_createParticle(x, y, color, mode = 'normal', opts = null) {
        // ============================================================
        // [粒子数量限制系统] v4 - O(1) 计数 + 对象池
        // - 各 mode 数量从 this.particleCounts 读取，避免每次创建做全量 filter
        // - 复用 this._particlePool 内的实例，避免 new Particle() 触发 GC
        // ============================================================
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        const counts = this.particleCounts;
        const allowBypass = Boolean(opts?.bypassBudget)
            && (this._bypassParticlesThisFrame || 0) < 30
            && this.particles.length < (_budget.maxParticles + 30);

        if (!allowBypass && this.particles.length >= _budget.maxParticles) return null;

        const windActiveCount = counts.wind_slash + counts.line;
        if (mode === 'wind_slash' || mode === 'line') {
            if (windActiveCount >= _budget.windLimit) return null;
        }
        const windIsActive = windActiveCount > 0;

        if (mode === 'ember') {
            const limit = windIsActive ? _budget.emberLimitWind : _budget.emberLimit;
            if (counts.ember >= limit) return null;
        }
        if (mode === 'mist') {
            const limit = windIsActive ? _budget.mistLimitWind : _budget.mistLimit;
            if (counts.mist >= limit) return null;
        }
        if (mode === 'shard') {
            const limit = windIsActive ? _budget.shardLimitWind : _budget.shardLimit;
            if (counts.shard >= limit) return null;
        }
        if (!allowBypass && mode === 'spark' && counts.spark >= (_budget.sparkLimit ?? 100)) return null;
        if (mode === 'smoke' && counts.smoke >= (_budget.smokeLimit ?? 60)) return null;
        if (mode === 'venom' && counts.venom >= (_budget.venomLimit ?? 30)) return null;

        if (allowBypass) {
            this._bypassParticlesThisFrame = (this._bypassParticlesThisFrame || 0) + 1;
        }

        const pool = this._particlePool;
        let p;
        if (pool.length > 0) {
            p = pool.pop();
            p.reset(x, y, color, mode);
        } else {
            p = new Particle(x, y, color, mode);
        }
        this.particles.push(p);
        if (counts[mode] !== undefined) counts[mode]++;

        // [PixiJS 迁移 · 阶段二] 为高开销粒子模式获取 WebGL Sprite
        // mist/ember/venom 每帧 createRadialGradient + shadowBlur → 替换为预烘焙纹理 Sprite
        // [T2.7] wind_slash/line 同样使用预烘焙纹理替代每帧渐变
        if ((mode === 'mist' || mode === 'ember' || mode === 'venom' || mode === 'wind_slash' || mode === 'line') && pixiIsActive()) {
            p._pixiSprite = pixiAcquireParticleSprite(mode);
        }

        return p;
    },

    /**
     * [SPAWN] 受限粒子推送 - 供 entities.js 中直接 push 的场景使用。
     * 对 ember / mist / shard 执行与 spawn_createParticle 相同的风属性压制检查，
     * 返回 true 表示允许推送，返回 false 表示被限制。
     * @param {Particle} p - 已构造好的粒子实例
     */
    spawn_pushParticleWithLimit(p) {
        // [粒子数量限制系统] v4 - 复用 particleCounts，与 spawn_createParticle 同步
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        const counts = this.particleCounts;
        if (this.particles.length >= _budget.maxParticles) return false;

        const mode = p.mode;
        const windIsActive = (counts.wind_slash + counts.line) > 0;

        if (mode === 'ember') {
            const limit = windIsActive ? _budget.emberLimitWind : _budget.emberLimit;
            if (counts.ember >= limit) return false;
        }
        if (mode === 'mist') {
            const limit = windIsActive ? _budget.mistLimitWind : _budget.mistLimit;
            if (counts.mist >= limit) return false;
        }
        if (mode === 'shard') {
            const limit = windIsActive ? _budget.shardLimitWind : _budget.shardLimit;
            if (counts.shard >= limit) return false;
        }
        if (mode === 'spark' && counts.spark >= (_budget.sparkLimit ?? 100)) return false;
        if (mode === 'smoke' && counts.smoke >= (_budget.smokeLimit ?? 60)) return false;
        if (mode === 'venom' && counts.venom >= (_budget.venomLimit ?? 30)) return false;

        this.particles.push(p);
        if (counts[mode] !== undefined) counts[mode]++;

        // [PixiJS 迁移 · 阶段二] 同 spawn_createParticle，为高开销模式注入 WebGL Sprite
        // [T2.7] wind_slash/line 同样使用预烘焙纹理
        if ((mode === 'mist' || mode === 'ember' || mode === 'venom' || mode === 'wind_slash' || mode === 'line') && pixiIsActive()) {
            p._pixiSprite = pixiAcquireParticleSprite(mode);
        }

        return true;
    },

    spawn_spawnBetaGolem(sourceId) {
        const grid = getTerrainGridMetrics(this);
        const terrain = (this.crystalTerrains || []).filter(t => t?.active);
        const occupants = [...(this.enemies || []), ...(this._potionTowers || []), ...(this.icePillars || [])]
            .filter(e => e?.active && e.hp !== 0);
        const columns = Array.from({ length: grid.cols }, (_, col) => col);
        columns.sort((a, b) => Math.abs(a + 0.5 - grid.cols / 2) - Math.abs(b + 0.5 - grid.cols / 2));

        for (const row of BETA_GOLEM_COMBAT.rows) {
            const y = grid.topY + row * grid.cellH;
            if (y + grid.cellH / 2 > grid.defeatLineY) continue;
            for (const col of columns) {
                const x = grid.left + (col + 0.5) * grid.cellW;
                if (terrain.some(t => col >= t.col && col < t.col + (t.colsSpan || 1)
                    && row >= t.row && row < t.row + (t.rowsSpan || 1))) continue;
                const occupied = occupants.some(e => {
                    const centerX = e.pos?.x ?? e.x;
                    const centerY = e.pos?.y ?? e.y;
                    const verticalReach = ((e.height || grid.cellH) + grid.cellH) / 2 - 1;
                    return Math.abs(x - centerX) < ((e.width || grid.cellW) + grid.cellW) / 2 - 1
                        && (Math.abs(y - centerY) < verticalReach || Math.abs(y - e.dropTargetY) < verticalReach);
                });
                if (occupied) continue;
                const hp = Math.max(BETA_GOLEM_COMBAT.minBodyHp, Math.round(
                    calcCampaignRoundBaseEnemyHp(this.round, this.campaignMode) * BETA_GOLEM_COMBAT.roundHpShare
                ));
                return new BetaGolem({
                    id: `beta-golem-${++betaGolemSerial}`, sourceId, col, row, x, y,
                    width: grid.cellW, height: grid.cellH, hp, shieldHp: Math.ceil(hp * BETA_GOLEM_COMBAT.shieldHpShare),
                });
            }
        }
        return null;
    },

    /**
     * @method spawnBullet
     * @description 生成弹丸 (处理散射)。
     * @param {number} x - **重要参数** 初始位置 X。
     * @param {number} y - **重要参数** 初始位置 Y。
     * @param {Vec2} vel - **重要参数** 初始速度向量。
     * @param {object} recipe - **重要参数** 弹药配方。
     * @param {number} shotId - 发射ID，用于统计伤害
     */
    // @section:bullet_recipe_parse - 弹药配方解析与属性提取
    spawn_spawnBullet(x, y, vel, recipe, shotId = null, isLast = false) {
        const combatHost = this.suppressCombatEffects ? this : null;
        const random = this.combatRandom || Math.random;
        if (shotId == null) shotId = Date.now() + random();

        // 初始化伤害统计结构 (支持二维统计: 伤害类型 -> 来源类型)
        if (!this.shotDamageMap.has(shotId)) {
            this.shotDamageMap.set(shotId, {
                total: 0,
                projectileCount: 0,
                destroyedCount: 0,
                // 修改：byAttr 存储为二维对象 { 'pyro': { 'main': 0, 'scatter': 0 }, ... }
                byAttr: {}
            });

            // 绑定到当前 Game 实例的临时变量，供 UI 实时显示
            this.currentShotDamage = 0;
            this.currentShotDamageByAttr = {};
        }

        const shotStats = this.shotDamageMap.get(shotId);

        // [词条 Hook] 化弹为剑（bullet_to_sword）
        // 将首轮发射的子弹替换为一把子飞剑，自动索敌；连射层数→子飞剑攻击次数（maxAttacks=multicast+1）
        if (recipe._replaceWithSonSword) {
            const swordLevel = Math.max(1, Math.min(3, Math.floor(recipe._sonSwordLevel || 1)));
            const swordConfig = {
                ...recipe,
                type: 'flying_sword',
                wind: 0,
                scatter: 0,
                level: swordLevel
            };
            if (typeof this.combat_flyingSword_addSon === 'function') {
                const beforeCount = this.sonSwords.length;
                this.combat_flyingSword_addSon(x, y, null, swordLevel, swordConfig, 0);
                // 让新生成的子飞剑自动猎杀（仅作用于刚刚追加的剑）
                if (this.sonSwords.length > beforeCount) {
                    const newSword = this.sonSwords[this.sonSwords.length - 1];
                    if (newSword) {
                        newSword.isAutoHunting = true;
                        if (typeof newSword.searchForTarget === 'function' && this.enemies && this.enemies.length > 0) {
                            newSword.searchForTarget(this.enemies);
                        }
                    }
                }
                if (typeof this.spawn_createFloatingText === 'function') {
                    this.spawn_createFloatingText(x, y - 30, '⚔️化弹为剑!', '#a78bfa');
                }
            }
            return;
        }

        // [关键] 属性优先级：飞剑 > 激光
        // 如果是飞剑，优先处理飞剑逻辑
        if (recipe.type === 'flying_sword') {
            // 1. 生成【唯一的母剑】 (Mother Sword)
            // 母剑强制只有一把，不受 scatter/multicast 影响而分裂
            const motherSword = new Projectile(x, y, vel, recipe, false, shotId, isLast, combatHost);
            this.projectiles.push(motherSword);

            // 2. 处理散射 -> 生成【初始护卫子剑】
            // 规则：散射数 = 初始携带的子剑数
            const initialSonCount = recipe.scatter || 0;
            const pegLevel = recipe.level || 1;

            for (let i = 0; i < initialSonCount; i++) {
                this.sonSwordQueue.push({
                    mother: motherSword,
                    level: pegLevel,
                    config: recipe,
                    // 初始位置稍微随机一点，避免重叠
                    x: x + (random() - 0.5) * 20,
                    y: y + (random() - 0.5) * 20
                });
            }

            // 3. 处理光球效果 -> 剑气
            if (recipe.lightOrb || recipe.laser > 0) {
                // 假设 laser 属性代表光球/剑气等级
                // 这里可以复用你的 SwordQi 逻辑
                if (typeof SwordQi !== 'undefined') {
                    this.swordQis = this.swordQis || [];
                    this.swordQis.push(new SwordQi(x, y, vel, 30));
                    if (!combatHost) audio.playEffect('split');
                }
            }

            return; // <--- 飞剑逻辑结束，直接返回
        }

        // 如果是激光且不是风属性，发射光束后直接 return，不生成 Projectile
        // [修改] 优先级：风属性 > 激光。如果同时拥有，则发射风属性实体子弹。
        if (recipe.isLaser && !recipe.wind) {
            this.combat_laser_fire(x, y, vel, {
                ...recipe,
                _laserEmitterId: nextProjectileEntityId('beam'),
            }, shotId);
            
            // 处理散射激光 (如果激光带有散射属性，比如吃了黄色钉子)
            if (recipe.scatter > 0) {
                // [Ver 17.2] 激光散射同样受 20%/层编队约束（≤10 副），偏角均匀分布，绝不倒射
                const copyPlan = scatterCopies(this, recipe);
                const { full, partialShare, physicalCopies, symmetricPair, condensedDamageMult } = copyPlan;
                const mainDamageScale = symmetricPair
                    ? calcShotSynergyDampener({ ...recipe, multicast: 0 }).shotDamageScale
                    : null;
                // [符文词条 Hook] 散射矩阵 (scatter_matrix) - 激光散射夹角缩小
                const laserScatterAngleMult = recipe._scatterAngleMultiplier !== undefined ? recipe._scatterAngleMultiplier : 1.0;
                const baseFan = Math.max(0.05, Math.min(Math.PI * 0.5, Number(copyPlan.fanHalfAngleRad) || 0.9075));
                const maxFan = baseFan * Math.max(0, Math.min(1.5, Number(laserScatterAngleMult) || 1));
                for (let k = 0; k < physicalCopies; k++) {
                    // @section:bullet_velocity_calc - 子弹速度与方向计算
                    const angleOffset = scatterCopyAngle(k, physicalCopies, maxFan);
                    const newVel = vel.rotate(angleOffset);
                    const isFull = k < full;
                    const factor = isFull ? 1.0 : partialShare;
                    const copyRecipe = {
                        ...recipe,
                        scatter: 0,
                        damage: symmetricPair
                            ? recipe.damage * factor
                            : Math.max(1, Math.round(recipe.damage * factor * condensedDamageMult)),
                        _scatterRole: isFull ? 'full' : 'partial',
                        _scatterAngle: angleOffset,
                        _scatterInheritRatio: factor,
                        _scatterPartialShare: factor,
                        _scatterPairMainDamageScale: mainDamageScale,
                        _laserEmitterId: nextProjectileEntityId('beam'),
                    };
                    clampSingleLayerSpecials(copyRecipe);
                    this.combat_laser_fire(x, y, newVel, copyRecipe, shotId);
                }
            }
            return; // [激光分支] 激光发射完毕，直接返回，不生成实体 Projectile
        }
        // [Ver 17.1] 超额散射层数的浓缩伤害倍率（供主弹复用）
        let scatterCondensedMult = 1;
            // === [修改重点] 散射 (Scatter) 实体子弹优化 ===
        // 风属性子弹强制单发，不受 scatter 影响
        if (recipe.scatter > 0 && !recipe.wind) { 
            // --- [Ver 17.2] 散射分阶强化 + 【星簇合击】词条（不再读符文属性共鸣）---
            // 伤害/角度均从子弹自身配置解析：scatterMultiplier 1.0/1.2/1.5、词条角度收窄
            const scatterPerks = (typeof AttrScalingV2.resolveBulletAttrPerks === 'function')
                ? (() => { try { return AttrScalingV2.resolveBulletAttrPerks(recipe) || {}; } catch (_) { return {}; } })()
                : {};
            // 分阶散射伤害倍率：1.0/1.0/1.2/1.5（优先读引擎写入的 _scatterDmgMultiplier）
            const scatterMultiplier = Math.max(1, Number(recipe._scatterDmgMultiplier) || Number(scatterPerks.scatter?.scatterMultiplier) || 1);
            // 角度收窄由 projectile_recipe.scatterCopies 统一烘焙
            // （fanHalfAngleRad = 0.9075 × (1 - scatterAngleReduction)），[Ver 17.2] 此处绝不二次收窄
            // 将分阶伤害倍率应用到配方中（影响所有散射子弹伤害）
            const scatterRecipe = scatterMultiplier !== 1.0
                ? { ...recipe, damage: Math.max(1, Math.floor(recipe.damage * scatterMultiplier)) }
                : recipe;
            // [Ver 17.2] 散射 20%/层（契约 E）：最多 10 枚 full + 1 枚 partial（总 11 弹）
            const copyPlan = scatterCopies(this, scatterRecipe);
            const { full: fullInheritCount, partialCount, partialShare, physicalCopies, symmetricPair, condensedDamageMult } = copyPlan;
            scatterCondensedMult = condensedDamageMult;
            const mainDamageScale = symmetricPair ? calcShotSynergyDampener(recipe).shotDamageScale : null;

            // 定义需要缩放的属性列表
            const scalableAttrs = ['damage', 'cryo', 'pyro', 'lightning', 'laser', 'wind', 'pierce', 'bounce', 'venom', 'overcharge', 'echo'];

            // 辅助函数：创建散射副本配方
            const createScatterRecipe = (base, factor, damageMult = 1) => {
                const r = { ...base }; // 浅拷贝，保留 nestedPayload (套娃)
                r.scatter = 0;         // 清除散射，防止无限递归
                r.chainPayload = null; // 清除普通连锁，防止无限循环 (套娃逻辑由 nestedPayload 负责)
                r.isScatterChild = true; // 标记为散射子弹
                // [新属性] 散射副弹继承比例（供 venom/overcharge/echo 等按比例缩放）
                r._scatterInheritRatio = factor;
                r._scatterPairMainDamageScale = mainDamageScale;

                // @section:bullet_entity_create - 子弹实体创建与属性注入
                // [词条 Hook] 穿甲流星（armor_piercing_meteor）：散射子弹继承 100% 穿透层数
                const armorPiercingEffect = this.activeRunewordEffects && this.activeRunewordEffects['armor_piercing_meteor'];

                // 批量缩放属性
                scalableAttrs.forEach(attr => {
                    if (typeof r[attr] === 'number') {
                        if (attr === 'damage') {
                            // 伤害至少为 1；超额散射层数浓缩进每一发
                            let scaledDamage = symmetricPair
                                ? r[attr] * factor
                                : Math.max(1, Math.floor(r[attr] * factor * damageMult));
                            // [词条 Hook] 穿甲流星：散射子弹额外伤害加成（damageBonus）
                            if (armorPiercingEffect) {
                                const damageBonus = armorPiercingEffect.params.damageBonus || 0;
                                if (damageBonus > 0) {
                                    scaledDamage = symmetricPair
                                        ? scaledDamage * (1 + damageBonus)
                                        : Math.max(1, Math.floor(scaledDamage * (1 + damageBonus)));
                                }
                            }
                            r[attr] = scaledDamage;
                        } else if (attr === 'pierce' && armorPiercingEffect) {
                            // [词条 Hook] 穿甲流星：穿透层数完全继承（不缩放）
                            r[attr] = base[attr]; // 保持原始穿透层数
                        } else {
                            // 其他层数向下取整
                            r[attr] = Math.floor(r[attr] * factor);
                        }
                    }
                });
                // [Ver 17.1] 单层特殊属性钳制：laser / overcharge / echo 严格 ≤ 1
                clampSingleLayerSpecials(r);
                return r;
            };

            // [Ver 17.1] 副弹偏角：严格均匀分布在 ±fanHalfRad（±52° × scatterAngleMult）内，绝不倒射
            const shotSpeed = Math.hypot(vel.x, vel.y) || 1;
            const shotDirX = vel.x / shotSpeed;
            const shotDirY = vel.y / shotSpeed;
            const normalX = -shotDirY;
            const normalY = shotDirX;
            const scatterAngleMult = scatterRecipe._scatterAngleMultiplier !== undefined ? scatterRecipe._scatterAngleMultiplier : 1.0;
            const baseFan = Math.max(0.05, Math.min(Math.PI * 0.5, Number(copyPlan.fanHalfAngleRad) || 0.9075));
            const maxFan = baseFan * Math.max(0, Math.min(1.5, Number(scatterAngleMult) || 1));
            // 满继承与 partial 半继承交错排列，保证扇面左右对称、大小弹层次自然
            const copySpecs = [];
            let fullUsed = 0, partialUsed = 0;
            for (let k = 0; k < physicalCopies; k++) {
                if (fullUsed < fullInheritCount && partialUsed < partialCount) {
                    if (fullUsed <= partialUsed) { copySpecs.push({ role: 'full', factor: 1.0 }); fullUsed++; }
                    else { copySpecs.push({ role: 'partial', factor: partialShare }); partialUsed++; }
                } else if (fullUsed < fullInheritCount) {
                    copySpecs.push({ role: 'full', factor: 1.0 }); fullUsed++;
                } else if (partialUsed < partialCount) {
                    copySpecs.push({ role: 'partial', factor: partialShare }); partialUsed++;
                }
            }
            // [Ver 17.2] 【星簇合击】Lv.2：±10° 磁吸——扇面整体向最近敌人方向偏移
            let magnetBias = 0;
            {
                const affixMastery = scatterRecipe && scatterRecipe._refinementMastery;
                const scatterAffixLv = Math.max(0, Math.min(4, Math.floor(Number(affixMastery?.scatter?.level) || 0)));
                if (!symmetricPair && scatterAffixLv >= 2) {
                    const pool = Array.isArray(this.enemies) ? this.enemies : [];
                    let nearest = null;
                    let bestDistSq = Infinity;
                    for (const en of pool) {
                        if (!en || !en.active || !en.pos) continue;
                        const dx = en.pos.x - x;
                        const dy = en.pos.y - y;
                        const dSq = dx * dx + dy * dy;
                        if (dSq < bestDistSq) { bestDistSq = dSq; nearest = en; }
                    }
                    if (nearest) {
                        const shotAngle = Math.atan2(vel.y, vel.x);
                        const aimAngle = Math.atan2(nearest.pos.y - y, nearest.pos.x - x);
                        let delta = aimAngle - shotAngle;
                        while (delta > Math.PI) delta -= Math.PI * 2;
                        while (delta < -Math.PI) delta += Math.PI * 2;
                        // 磁吸强度：每级 +5°，最多 ±10°，且不超过扇角本身
                        const maxBias = Math.min(maxFan * 0.5, (Math.PI / 18) * (scatterAffixLv - 1));
                        magnetBias = Math.max(-maxBias, Math.min(maxBias, delta));
                    }
                }
            }
            for (let k = 0; k < copySpecs.length; k++) {
                const spec = copySpecs[k];
                const angleOffset = scatterCopyAngle(k, copySpecs.length, maxFan, magnetBias);
                const sign = angleOffset >= 0 ? 1 : -1;
                const newVel = vel.rotate(angleOffset);
                const copyRecipe = createScatterRecipe(scatterRecipe, spec.factor, condensedDamageMult);
                copyRecipe._scatterRole = spec.role;
                copyRecipe._scatterAngle = angleOffset;
                // partial 副弹尺寸：0.56 + 0.34 × share（契约 A）
                copyRecipe._scatterPartialShare = spec.role === 'partial' ? partialShare : 1;
                const muzzleR = Projectile.calculateVisualParams(copyRecipe, true).radius;
                this.projectiles.push(new Projectile(
                    x + normalX * 0.36 * muzzleR * sign,
                    y + normalY * 0.36 * muzzleR * sign,
                    newVel, copyRecipe, true, shotId, false, combatHost
                ));
                shotStats.projectileCount++;
            }
        }

        // 生成主子弹
        shotStats.projectileCount++;
        const mainRecipe = mainProjectileRecipe(this, recipe);
        // [Ver 17.0 B1] tag main round so projectile visuals keep it biggest / topmost / ringed
        if ((recipe.scatter || 0) > 0) mainRecipe._scatterRole = 'main';
        // [Ver 17.1] 超额散射层数浓缩进主弹，全扇伤害同步提升
        if (scatterCondensedMult > 1) {
            mainRecipe.damage = Math.max(1, Math.round((Number(mainRecipe.damage) || 0) * scatterCondensedMult));
        }
        clampSingleLayerSpecials(mainRecipe);
        this.projectiles.push(new Projectile(x, y, vel, mainRecipe, false, shotId, isLast, combatHost));
    },

    /**
     * @method spawn_createProjectileExplosion
     * @description 子弹/爆破钩钉专用爆炸：全圆伤害范围溅射 + 轻量方向余波，区别于死亡、治疗、同化。
     * @param {number} x - 位置 X。
     * @param {number} y - 位置 Y。
     * @param {object|string} theme - { waveColor, particleColor, particleMode } 或颜色字符串。
     * @param {object} opts - { impactDirection, radius, intensity, isOvercharge }。
     */
    spawn_createProjectileExplosion(x, y, theme = {}, opts = {}) {
        const themeBag = typeof theme === 'string' ? { waveColor: theme, particleColor: theme } : (theme || {});
        const waveColor = themeBag.waveColor || themeBag.color || '#ef4444';
        const particleColor = themeBag.particleColor || waveColor;
        const radius = Number.isFinite(opts.radius) ? opts.radius : 100;
        // @perf-impact: projectile explosion coverage - reuses shockwaveLimit plus particle budgets; full-circle splash reaches the true damage radius.
        this.spawn_createImpactWave(x, y, waveColor, {
            impactDirection: opts.impactDirection,
            radius,
            maxRadius: Math.max(72, Math.min(220, radius)),
            damageRadius: radius,
            coverageRing: true,
            intensity: opts.intensity || (opts.isOvercharge ? 1.25 : 1),
        });
        this.spawn_createImpactBlast(x, y, particleColor, {
            ...opts,
            particleMode: themeBag.particleMode || opts.particleMode || 'spark',
            withShockwave: false,
        });
    },

    /**
     * @method spawn_createExplosionHitGust
     * @description 爆炸伤害命中敌人时的红色吹拂粒子，沿爆心到目标方向掠过目标身体。
     */
    spawn_createExplosionHitGust(target, originX, originY, opts = {}) {
        if (!target || !target.pos || typeof this.spawn_createParticle !== 'function') return;
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        const tx = target.pos.x;
        const ty = target.pos.y;
        const dx = tx - originX;
        const dy = ty - originY;
        const len = Math.hypot(dx, dy);
        const fallbackAngle = Math.random() * Math.PI * 2;
        const nx = len > 0.001 ? dx / len : Math.cos(fallbackAngle);
        const ny = len > 0.001 ? dy / len : Math.sin(fallbackAngle);
        const px = -ny;
        const py = nx;
        const size = Math.max(target.width || target.radius || 18, target.height || target.radius || 18);
        const intensity = Math.max(0.65, Math.min(1.8, opts.intensity || 1));
        const sparkCount = Math.round((isLow ? 2 : (isMid ? 3 : 5)) * intensity);
        const emberCount = isLow ? 0 : Math.round((isMid ? 1 : 2) * intensity);
        const color = opts.color || '#ef4444';

        // @perf-impact: explosion hit gust - short spark/ember burst per damaged enemy; gated by quality and existing particle limits.
        for (let i = 0; i < sparkCount; i++) {
            const side = (Math.random() - 0.5) * size * 0.46;
            const along = (Math.random() - 0.4) * size * 0.18;
            const p = this.spawn_createParticle(tx + px * side - nx * size * 0.18 + nx * along, ty + py * side - ny * size * 0.18, color, 'spark');
            if (!p || !p.vel) continue;
            const speed = (2.8 + Math.random() * 3.2) * intensity;
            const scatter = (Math.random() - 0.5) * 1.5;
            p.vel.x = nx * speed + px * scatter;
            p.vel.y = ny * speed + py * scatter - 0.25;
            p.gravity = 0.02;
            p.drag = 0.9;
            p.size *= 0.85 + Math.random() * 0.75;
        }
        for (let i = 0; i < emberCount; i++) {
            const side = (Math.random() - 0.5) * size * 0.35;
            const e = this.spawn_createParticle(tx + px * side, ty + py * side, opts.emberColor || '#fb7185', 'ember');
            if (!e || !e.vel) continue;
            const speed = (1.2 + Math.random() * 1.5) * intensity;
            e.vel.x = nx * speed + (Math.random() - 0.5) * 0.45;
            e.vel.y = ny * speed - 0.8 - Math.random() * 0.45;
            e.size *= 1.0 + Math.random() * 0.7;
        }
    },

    /**
     * @method createExplosion
     * @description 旧兼容入口。新代码应使用 spawn_createProjectileExplosion / spawn_createAssimilationPulse / spawn_createHealWave。
     */
    spawn_createExplosion(x, y, color) {
        this.spawn_createProjectileExplosion(x, y, color || '#f87171');
    },

    /**
     * @method spawn_createAssimilationPulse
     * @description 弹珠同化/变异专用脉冲特效 — "能量汇聚→释放" 两阶段动画。
     * @param {number} x - 位置 X。
     * @param {number} y - 位置 Y。
     * @param {string} color - 属性颜色。
     * @param {object} opts - { isMutation: boolean, isMirror: boolean }
     */
    spawn_createAssimilationPulse(x, y, color, opts = {}) {
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        // @perf-impact: assimilation pulse - mist+spark+ember 粒子组合，受既有预算限制
        const mirrorMult = opts.isMirror ? 0.5 : 1;
        const mutationMult = opts.isMutation ? 2 : 1;

        // Phase 1: 汇聚 — mist 粒子从外围向中心飞入
        if (!isLow) {
            const mistCount = Math.round((isMid ? 2 : 4) * mirrorMult);
            const gatherRadius = 25;
            for (let i = 0; i < mistCount; i++) {
                const angle = (i / mistCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
                const spawnX = x + Math.cos(angle) * gatherRadius;
                const spawnY = y + Math.sin(angle) * gatherRadius;
                const m = this.spawn_createParticle(spawnX, spawnY, color, 'mist');
                if (m && m.vel) {
                    // 速度指向中心
                    m.vel.x = -Math.cos(angle) * 2.5;
                    m.vel.y = -Math.sin(angle) * 2.5;
                    m.size *= 0.7;
                }
            }
        }

        // Phase 2: 释放 — spark 紧密径向扩散
        const sparkCount = Math.round((isLow ? 4 : (isMid ? 6 : 8)) * mutationMult * mirrorMult);
        for (let i = 0; i < sparkCount; i++) {
            const angle = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
            const speed = 1.5 + Math.random() * 2.0;
            const p = this.spawn_createParticle(x, y, color, 'spark');
            if (p && p.vel) {
                p.vel.x = Math.cos(angle) * speed;
                p.vel.y = Math.sin(angle) * speed;
                p.size *= 0.6 + Math.random() * 0.5;
            }
        }

        // 高质量时附加 ember 温暖光点
        if (!isLow && !isMid && !opts.isMirror) {
            const e = this.spawn_createParticle(x, y, color, 'ember');
            if (e && e.vel) {
                e.vel.x = (Math.random() - 0.5) * 0.8;
                e.vel.y = -0.6 - Math.random() * 0.4;
            }
        }

        // 同化/突变附加铭刻脉冲：收束/烙印，而不是爆炸冲击波
        this.spawn_createAssimilationWave(x, y, color, {
            isMutation: !!opts.isMutation,
            isMirror: !!opts.isMirror,
            intensity: opts.isMutation ? 1.25 : (opts.isMirror ? 0.55 : 0.9),
        });
    },

    /**
     * @method spawn_createSlotBurst
     * @description 槽位奖励触发专用爆发 — 上扬式庆祝喷射，干净明亮。
     * @param {number} x - 位置 X。
     * @param {number} y - 位置 Y。
     * @param {string} color - 槽位类型颜色。
     * @param {object} opts - { intensity: number } 倍率(默认1.0, 高价值槽位用1.3)
     */
    spawn_createSlotBurst(x, y, color, opts = {}) {
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        const intensity = opts.intensity || 1.0;
        // @perf-impact: slot burst - spark+ember 上扬粒子，无 smoke，受既有预算限制
        const sparkCount = Math.round((isLow ? 5 : (isMid ? 7 : 10)) * intensity);

        // spark 向上锥形喷射（126度锥体）
        for (let i = 0; i < sparkCount; i++) {
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.7;
            const speed = (3.0 + Math.random() * 3.5) * intensity;
            const p = this.spawn_createParticle(x, y, color, 'spark');
            if (p && p.vel) {
                p.vel.x = Math.cos(angle) * speed;
                p.vel.y = Math.sin(angle) * speed;
                p.gravity = -0.12; // 反重力：向上飘而非下落
                p.size *= 0.7 + Math.random() * 0.6;
            }
        }

        // ember 金色闪光上飘
        if (!isLow) {
            const emberCount = isMid ? 1 : Math.round(3 * intensity);
            for (let i = 0; i < emberCount; i++) {
                const e = this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 12,
                    y + (Math.random() - 0.5) * 8,
                    color, 'ember'
                );
                if (e && e.vel) {
                    e.vel.x = (Math.random() - 0.5) * 1.5;
                    e.vel.y = -2.0 - Math.random() * 1.5;
                }
            }
        }
    },

    /**
     * @method spawn_createImpactBlast
     * @description 子弹/爆炸物冲击专用爆破 — 高速、有方向、带碎片弹片。
     * @param {number} x - 位置 X。
     * @param {number} y - 位置 Y。
     * @param {string} color - 爆炸颜色。
     * @param {object} opts - { impactDirection: Vec2, withShockwave: boolean, isOvercharge: boolean }
     */
    spawn_createImpactBlast(x, y, color, opts = {}) {
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        const overchargeBonus = opts.isOvercharge ? 4 : 0;
        const primaryMode = opts.particleMode || 'spark';
        // @perf-impact: impact blast - spark+shard+smoke 高速爆破，受既有预算限制
        const sparkCount = (isLow ? 5 : (isMid ? 8 : 12)) + overchargeBonus;

        // 方向偏置角度（若有 impactDirection）
        let biasAngle = 0;
        if (opts.impactDirection) {
            biasAngle = Math.atan2(opts.impactDirection.y, opts.impactDirection.x);
        }

        // spark 高速扩散
        for (let i = 0; i < sparkCount; i++) {
            const baseAngle = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
            // 有方向时偏向前方
            const angle = opts.impactDirection
                ? biasAngle + (baseAngle - Math.PI) * 0.6
                : baseAngle;
            const speed = 4.0 + Math.random() * 4.5;
            const p = this.spawn_createParticle(x, y, color, primaryMode);
            if (p && p.vel) {
                p.vel.x = Math.cos(angle) * speed;
                p.vel.y = Math.sin(angle) * speed;
                p.size *= 1.0 + Math.random() * 0.8;
            }
        }

        // shard 碎片弹片（中高质量）
        if (!isLow) {
            const shardCount = isMid ? 2 : 4;
            for (let i = 0; i < shardCount; i++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = 2.0 + Math.random() * 3.0;
                const s = this.spawn_createParticle(x, y, 'rgba(180,170,160,0.8)', 'shard');
                if (s && s.vel) {
                    s.vel.x = Math.cos(angle) * speed;
                    s.vel.y = Math.sin(angle) * speed - 1.5;
                }
            }
        }

        if (opts.withShockwave) {
            this.spawn_createImpactWave(x, y, color, opts);
        }
    },

    /**
     * @method spawn_createSkillIgnition
     * @description 技能激活/buff 施加专用特效 — 能量聚集→点燃爆发 + 冲击波环。
     * @param {number} x - 位置 X。
     * @param {number} y - 位置 Y。
     * @param {string} color - 技能颜色。
     * @param {object} opts - { skillType: string }
     */
    spawn_createSkillIgnition(x, y, color, opts = {}) {
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        const intensity = Math.max(0.2, Math.min(1.8, Number(opts.intensity) || 1));
        const gatherRadius = Math.max(12, Number(opts.radius) || 35);
        const withShockwave = opts.withShockwave !== false;
        // @perf-impact: skill ignition - mist+spark+ember+shockwave 组合，受既有预算限制

        // Phase 1: 聚集 — mist 从较大半径向中心汇入
        if (!isLow) {
            const mistCount = Math.max(1, Math.round((isMid ? 3 : 6) * intensity));
            for (let i = 0; i < mistCount; i++) {
                const angle = (i / mistCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
                const spawnX = x + Math.cos(angle) * gatherRadius;
                const spawnY = y + Math.sin(angle) * gatherRadius;
                const m = this.spawn_createParticle(spawnX, spawnY, color, 'mist');
                if (m && m.vel) {
                    m.vel.x = -Math.cos(angle) * 2.5;
                    m.vel.y = -Math.sin(angle) * 2.5;
                    m.size *= 0.85;
                }
            }
        }

        // Phase 2: 点燃 — spark 中速径向扩散
        const sparkCount = Math.max(1, Math.round((isLow ? 4 : (isMid ? 6 : 8)) * intensity));
        for (let i = 0; i < sparkCount; i++) {
            const angle = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const speed = (2.5 + Math.random() * 2.5) * (0.8 + intensity * 0.2);
            const p = this.spawn_createParticle(x, y, color, 'spark');
            if (p && p.vel) {
                p.vel.x = Math.cos(angle) * speed;
                p.vel.y = Math.sin(angle) * speed;
                p.size *= 0.7 + Math.random() * 0.5;
            }
        }

        // ember 上飘点燃感（中高质量）
        if (!isLow && intensity >= 0.45) {
            const emberCount = Math.max(1, Math.round((isMid ? 1 : 2) * intensity));
            for (let i = 0; i < emberCount; i++) {
                const e = this.spawn_createParticle(x, y, color, 'ember');
                if (e && e.vel) {
                    e.vel.x = (Math.random() - 0.5) * 1.2;
                    e.vel.y = -1.0 - Math.random() * 0.8;
                }
            }
        }

        // 固定附加冲击波（高质量/中质量）
        if (!isLow && withShockwave) {
            this.spawn_createShockwave(x, y, color);
        }
    },

    /**
     * @method spawn_createImpactWave
     * @description 子弹爆炸/撞击专用范围波，覆盖真实伤害圆并保留轻量方向余波。
     */
    spawn_createImpactWave(x, y, color = null, opts = {}) {
        if (!this.shockwaves) this.shockwaves = [];
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        if (this.shockwaves.length >= _budget.shockwaveLimit) return;
        this.shockwaves.push(new ImpactBlastWave(x, y, color || '#f87171', {
            direction: opts.impactDirection || opts.direction,
            directionAngle: opts.directionAngle,
            maxRadius: opts.maxRadius,
            damageRadius: opts.damageRadius,
            coverageRing: opts.coverageRing,
            intensity: opts.intensity,
        }));
    },

    /**
     * @method spawn_createAssimilationWave
     * @description 弹珠同化/突变专用铭刻脉冲，表现为能量收束和属性烙印。
     */
    spawn_createAssimilationWave(x, y, color = null, opts = {}) {
        if (!this.shockwaves) this.shockwaves = [];
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        if (this.shockwaves.length >= _budget.shockwaveLimit) return;
        const isMutation = !!opts.isMutation;
        this.shockwaves.push(new AssimilationPulseWave(x, y, color || '#ffffff', {
            maxRadius: opts.maxRadius || (isMutation ? 72 : 58),
            intensity: opts.intensity || (isMutation ? 1.2 : 0.9),
            growthSpeed: opts.isMirror ? 2.4 : (isMutation ? 3.6 : 3.0),
            fadeSpeed: opts.isMirror ? 0.06 : 0.045,
            canvasWidth: this.width || 400,
            canvasHeight: this.height || 844,
            isPinboardAssimilation: !!opts.isPinboardAssimilation,
        }));
    },

/**
     * @method createShockwave
     * @description 创建冲击波特效。
     * @param {number} x - **重要参数** 位置 X。
     * @param {number} y - **重要参数** 位置 Y。
     */
    spawn_createShockwave(x, y, color = null) {
        // [自适应性能] 冲击波数量上限
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        if (this.shockwaves.length >= _budget.shockwaveLimit) return;
        this.shockwaves.push(new Shockwave(x, y, color)); 
    },

    /**
     * @method spawn_createHealWave
     * @description 创建扩散治疗波特效（专用于 healer 词缀的范围治疗动画）。
     * @param {number} x - 施法者中心 X 坐标
     * @param {number} y - 施法者中心 Y 坐标
     * @param {number} range - 治疗范围（像素），决定波的最大扩散半径
     */
    spawn_createHealWave(x, y, range = 120) {
        if (!this.healWaves) this.healWaves = [];
        // [自适应性能] 治疗波数量上限
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        if (this.healWaves.length >= _budget.waveLimit) return;
        this.healWaves.push(new HealWave(x, y, range));
    },

    spawn_createGreedyWheelEffect(x, y, mode = 'prelude') {
        if (!this.greedyWheelEffects) this.greedyWheelEffects = [];
        const quality = this.perfQualityLevel || 'high';
        const _budget = CONFIG.performance[quality] || CONFIG.performance.high;
        // @perf-impact: Greedy wheel battle VFX - capped by greedyWheelEffectLimit and drawn flat in low quality
        if (this.greedyWheelEffects.length >= (_budget.greedyWheelEffectLimit ?? 6)) return;
        this.greedyWheelEffects.push(new GreedyWheelEffect(x, y, mode, quality));
    },

    /**
     * @method spawn_createDoomsdayClock
     * @description 末日计时器遗物的终末钟面演出（归零 T-00 + 钟盘龟裂 + 三重钟声）。
     * @param {number} x 钟面中心 X
     * @param {number} y 钟面中心 Y
     * @param {number} chainIndex 0=主触发，>0=末日回响（暗橙主题）
     */
    spawn_createDoomsdayClock(x, y, chainIndex = 0) {
        if (!this.doomsdayClockEffects) this.doomsdayClockEffects = [];
        const quality = this.perfQualityLevel || 'high';
        const _budget = CONFIG.performance[quality] || CONFIG.performance.high;
        // @perf-impact: Doomsday clock cinematic - capped by doomsdayClockLimit
        if (this.doomsdayClockEffects.length >= (_budget.doomsdayClockLimit ?? 4)) return;
        this.doomsdayClockEffects.push(new DoomsdayClockEffect(x, y, chainIndex, quality));
    },

    /**
     * @method spawn_createAffixSkillVFX
     * @description 创建词条技能释放特效（三幕式：预兆→爆发→余韵）
     * @param {number} x - 特效中心 X 坐标
     * @param {number} y - 特效中心 Y 坐标
     * @param {string} skillType - 技能类型（berserk/shield/regen/haste/jump/clone/devour）
     * @param {object} opts - 可选参数 { intensity, isBoss, isElite, perfTier }
     */
    spawn_createAffixSkillVFX(x, y, skillType, opts = {}) {
        if (!this.affixSkillVFXList) this.affixSkillVFXList = [];
        const _budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        if (this.affixSkillVFXList.length >= (_budget.affixSkillVFXLimit ?? 12)) return;
        opts.perfTier = opts.perfTier || this.perfQualityLevel || 'high';
        this.affixSkillVFXList.push(new AffixSkillVFX(x, y, skillType, opts));
    },

// ---  createHitFeedback ---
    /**
     * @param {any} x - TODO: Describe this parameter.
     * @param {any} y - TODO: Describe this parameter.
     * @param {any} velocity - TODO: Describe this parameter.
     * @param {any} type - TODO: Describe this parameter.
     */
    spawn_createHitFeedback(x, y, velocity, type = 'normal', options = {}) {
        const chargeSession = options.session || this.currentSession;
        const visualOptions = { ...options };
        delete visualOptions.session;
        // 1. 获取目标坐标
        if (!this.uiCache) this.ui_updateUICache();

        let targetPanel = null;
        if (chargeSession && Number.isInteger(chargeSession.marbleIndex)) {
            targetPanel = document.querySelector(`.gathering-ammo-panel[data-marble-index="${chargeSession.marbleIndex}"]`);
            if (!targetPanel && typeof this._hud_renderSessionChargeStack === 'function') {
                this._hud_renderSessionChargeStack();
                targetPanel = document.querySelector(`.gathering-ammo-panel[data-marble-index="${chargeSession.marbleIndex}"]`);
            }
        }
        
        const panelTarget = targetPanel && typeof this.ui_getCanvasPointForElement === 'function'
            ? this.ui_getCanvasPointForElement(targetPanel)
            : null;
        let targetX = panelTarget ? panelTarget.x : this.uiCache.x;
        let targetY = panelTarget ? panelTarget.y : this.uiCache.y;

        // [核心修复]：兜底检测
        // 如果缓存坐标是 0 (说明上次获取时 UI 可能被隐藏了)，强制重算
        if (targetX === 0 && targetY === 0) {
            this.ui_updateUICache();
            targetX = panelTarget ? panelTarget.x : this.uiCache.x;
            targetY = panelTarget ? panelTarget.y : this.uiCache.y;
            
            // 如果还是 0 (极罕见)，就手动指定一个大概位置 (屏幕中下方)
            if (targetX === 0) {
                targetX = this.width / 2;
                targetY = this.height - 100;
            }
        }

        // --- 以下保持之前的优化逻辑不变 ---
        
        let color = '#fbbf24'; 
        if (type === 'cryo') {
            color = CONFIG.colors.matCryo;
        } else if (type == 'pyro') {
            color = CONFIG.colors.matPyro;
        } else if (type == 'lightning') {
            color = CONFIG.colors.matLightning;
        } else if (type == 'bounce') {
            color = CONFIG.colors.matBounce;
        } else if (type == 'resonance') {
            color = CONFIG.colors.resonanceRipple;

        } else if (type == 'damage') {
            color = CONFIG.colors.matDamage;
        } else if (type === 'pierce') {
            color = CONFIG.colors.matPierce;
        } else if (type === 'scatter') {
            color = CONFIG.colors.matScatter;
        } else if (type === 'pink') {
            color = CONFIG.colors.pegPink;
        } 
        const physics = chargeSession?.physics;
        if (physics) {
            // Use a stable charge destination independent of the HUD's layout and cache.
            targetX = physics.width / 2;
            targetY = physics.height - 100;
        }
        const random = physics ? chargeSession.random : Math.random;
        const initVel = velocity ? velocity : new Vec2((random() - 0.5) * 5, -5);
        const secondaryScale = options.secondary ? 0.72 : 1;
        const isHighSignal = type !== 'normal' && type !== 'pink';
        // @perf-impact: Peg-hit energy feedback remains an EnergyOrb but uses smaller source-over visuals.
        // It preserves arrival callbacks and charge math while reducing collision-screen dominance.
        const orbOptions = {
            baseSize: (isHighSignal ? 1.55 : 1.28) * secondaryScale,
            maxTrailLen: options.secondary ? 2 : (isHighSignal ? 4 : 3),
            trailAlpha: options.secondary ? 0.07 : (isHighSignal ? 0.14 : 0.1),
            haloAlpha: options.secondary ? 0.1 : (isHighSignal ? 0.18 : 0.13),
            coreAlpha: options.secondary ? 0.68 : 0.78,
            burstXMult: options.secondary ? 1.25 : 1.55,
            burstYMult: options.secondary ? 0.28 : 0.36,
            minSpeed: options.secondary ? 1.2 : 1.6,
            hoverTime: options.secondary ? 9 : 12,
            physicsRandom: random,
            ...visualOptions,
        };
        delete orbOptions.secondary;

        this.energyOrbs.push(new EnergyOrb(x, y, targetX, targetY, color, initVel, () => {
            if(chargeSession) { 
                chargeSession.currentHits++;
                chargeSession.totalHits++; 
                
                // [已移除] runCurrency 累积：符文碎片改为合成时直接获取，不再通过局内货币结算
                
                // 音效
                const progress = Math.min(1, chargeSession.currentHits / chargeSession.nextTriggerThreshold);
                if (chargeSession.currentHits < chargeSession.nextTriggerThreshold) {
                    // @section:energy_orb_collect_audio - 能量球收集进度音效（500~750Hz 随进度升调，营造蓄力感）
                if (Math.random() < 0.5) audio.playTone(500 * (1.0 + progress * 0.5), 'triangle', 0.05, 0.2); 
                }

                // 更新 UI
                this.combat_updateHitProgress(chargeSession.currentHits, chargeSession.nextTriggerThreshold); 
                
                const pulseLayer = this.uiCache.pulseLayer; // 使用缓存 DOM
                if (pulseLayer) {
                    pulseLayer.style.setProperty('--pulse-color', color);
                    if (!pulseLayer.classList.contains('pulse-active')) {
                        pulseLayer.classList.add('pulse-active');
                        setTimeout(() => pulseLayer.classList.remove('pulse-active'), 700);
                    }
                }

                // 震动节流
                const now = Date.now();
                if (this.uiCache.el && (!this.lastUiShakeTime || now - this.lastUiShakeTime > 100)) {
                    this.lastUiShakeTime = now;
                    const panel = Number.isInteger(chargeSession.marbleIndex)
                        ? document.querySelector(`.gathering-ammo-panel[data-marble-index="${chargeSession.marbleIndex}"]`)
                        : null;
                    const el = panel || this.uiCache.el;
                    const pulseClass = panel ? 'is-charge-pulse' : 'gauge-shake';
                    el.classList.remove(pulseClass);
                    void el.offsetWidth;
                    el.classList.add(pulseClass);
                    clearTimeout(el._chargePulseTimer);
                    el._chargePulseTimer = setTimeout(() => el.classList.remove(pulseClass), panel ? 260 : 240);
                }
                
                // 粒子
                for(let i=0; i<3; i++) {
                    const p = new Particle(targetX, targetY, color, 'spark');
                    p.vel = new Vec2((Math.random()-0.5)*3, (Math.random()-0.5)*3);
                    // [限制] 收集粒子受全局粒子上限约束
                    this.spawn_pushParticleWithLimit(p);
                }

                if (chargeSession.currentHits >= chargeSession.nextTriggerThreshold) {
                    this.spawn_triggerLevelUpEvent(targetX, targetY, chargeSession); 
                } 
            }
            this.phase_gathering_attemptComplete();
        }, orbOptions));
    },

/**
     * @param {any} uiX - TODO: Describe this parameter.
     * @param {any} uiY - TODO: Describe this parameter.
     */
    spawn_triggerLevelUpEvent(uiX, uiY, session = this.currentSession) {
        if (!session) return;
        session.currentHits = 0;
        session.multicast++; 
        session.nextTriggerThreshold += CONFIG.gameplay.nextTriggerThresholdIncrease;
        this.persistentThreshold = Math.max(this.persistentThreshold || 0, session.nextTriggerThreshold);
        this.combat_updateMulticastDisplay(1);
    
    // @section:levelup_audio - 能量槽满触发多播升级爆发音（pitch = multicast 等级，越高越尖锐）
    // 1. 音效爆发
        audio.playPowerup(session.multicast); 
    
    // 2. UI 容器进入“满能量”状态动画
        const gaugeShell = this.uiCache ? this.uiCache.gaugeShell : document.getElementById('gauge-shell');
        if (gaugeShell) {
        // 添加针对圆角优化的发光类
            gaugeShell.classList.add('gauge-full');
        
        // 0.8秒后移除
            setTimeout(() => gaugeShell.classList.remove('gauge-full'), 800);
        }
    // 3. 强力冲击波
        this.spawn_createShockwave(uiX, uiY, '#facc15');
    
    // 4. 生成大量粒子
        for(let i=0; i<20; i++) {
            const px = uiX + (Math.random()-0.5) * 80;
            const py = uiY + (Math.random()-0.5) * 30;
            this.spawn_createParticle(px, py, '#fcd34d', 'spark');
        }

        this.spawn_createFloatingText(uiX, uiY - 50, "升级", "#fff");
        this.combat_updateHitProgress(0, session.nextTriggerThreshold);
    },

    // =========================================
    // Boss 生成系统
    // =========================================

    /**
     * @method spawn_scheduleNextBoss
     * @description 预计算下一个 Boss 应在哪个回合出现，并将结果存入 this._nextBossRound。
     *   - 正式局固定为 R5 后每隔 14 回合：R5/R19/R33/R47/R61/R75/R89/R103
     *   - Boss 日程与 ENEMY_CURVE_CONFIG.THEME_SEGMENTS 的难度/词缀分段解耦
     * @param {number} [extraDelay=0] - 旧调用兼容参数；固定回合模式下忽略
     */
    spawn_scheduleNextBoss(extraDelay = 0) {
        // [v9] 废除教程局第 2 回合强刷大 Boss 特判；统一复用标准首领日程（R5 首领为小首领伊格尼斯）
        const spawnCount = Math.max(0, Math.floor(Number(this._bossSpawnCount) || 0));
        const currentRound = Math.max(1, Math.floor(Number(this.round) || 1));
        this._nextBossRound = getBossScheduleRoundAtOrAfter(
            spawnCount,
            currentRound + 1,
            ENEMY_CURVE_CONFIG,
            this.campaignMode === 'campaign_100f' || this.campaignMode === 'endless_101+' ? undefined : CONFIG.balance?.bossRounds,
            this.campaignMode || 'standard_20f'
        );
        console.log(`[BossSchedule] 首领 #${spawnCount + 1} 预定在 Round ${this._nextBossRound}`);
    },

    /**
     * @method spawn_checkBossRoundFor
     * @description 检测指定回合数是否应触发 Boss（供 game_phase.js 使用）。
     *   采用预计算的 _nextBossRound 进行匹配。
     * @param {number} round - 要检测的回合数
     * @returns {{ shouldSpawn: boolean, isBigBoss: boolean }}
     */
    spawn_checkBossRoundFor(round) {
        const occupied = this._pendingBossSpawn || (this.enemies || []).some(enemy =>
            enemy?.type === 'boss' && enemy.active && !enemy.isDead && enemy.hp > 0);
        if (occupied || round === this._lastBossSpawnRound) {
            return { shouldSpawn: false, isBigBoss: false };
        }
        // 如果 _nextBossRound 尚未初始化（游戏开始第一次），先调度
        if (this._nextBossRound === undefined || this._nextBossRound === null) {
            this.spawn_scheduleNextBoss(0);
        }
        if (!this._isTutorialRun && this._nextBossRound < round) {
            this._nextBossRound = getBossScheduleRoundAtOrAfter(
                this._bossSpawnCount,
                round,
                ENEMY_CURVE_CONFIG,
                this.campaignMode === 'campaign_100f' || this.campaignMode === 'endless_101+' ? undefined : CONFIG.balance?.bossRounds,
                this.campaignMode || 'standard_20f'
            );
        }
        if (round === this._nextBossRound) {
            // [v9] 前 2 位首领（R5/R10）为 Mini-Boss，第 3 位起（R15/R20）为大 Boss；教程局不再强刷大 Boss
            const isBigBoss = (this._bossSpawnCount || 0) >= 2;
            return { shouldSpawn: true, isBigBoss };
        }
        return { shouldSpawn: false, isBigBoss: false };
    },

    /**
     * @method spawn_checkBossRound
     * @description 检测当前回合是否应触发 Boss（直接使用 this.round）。
     * @returns {{ shouldSpawn: boolean, isBigBoss: boolean }}
     */
    spawn_checkBossRound() {
        return this.spawn_checkBossRoundFor(this.round);
    },

    /**
     * @method spawn_calculateBossHP
     * @description 计算 Boss 血量。
     *
     * 后期公式: BossHP = (templateHP * 0.5) + (recentDPS * expectedKillRounds * 0.5)
     * 前期公式: BossHP = (templateHP * 0.15) + (recentDPS * expectedKillRounds * 0.85)
     * 保底: Math.max(BossHP, templateHP * floorMultiplier)
     *
     * 前期保护机制（Early-Game Protection）:
     * - 在 [earlyRound, lateRound] 区间内，动态权重和保底倍率均进行线性插展
     * - 前期高动态权重：血量更贴近玩家实时战力，避免模板血量过高卡死新手
     * - 前期低保底倍率：降低保底下限，使血量更自由地跟随玩家战力浮动
     *
     * Boss 倍率梯度调整（Mult Gradient）:
     * - 在 [earlyRound, lateRound] 前期区间，根据玩家实时战力与模板预期的比值动态缩放 bossMult
     * - 当玩家战力偏弱时，前期模板血量自动降低，避免前几个 Boss 血量就已远超玩家战力
     * - 缩放上限为 1.0（不超过原倍率），下限为 bossMultGradientMin（默认 0.5）
     *
     * @param {boolean} isBigBoss - 是否为大 Boss
     * @returns {number} 最终 Boss 血量
     */
    spawn_calculateBossHP(isBigBoss) {
        const b = CONFIG.balance;
        const f = b.bossHpFormula;
        // [v9] 统一按真实回合计算 Boss 血量（不再锁死 r=10）
        const r = getEnemyHealthRound(this.round);

        // 1. 计算基础模板血量（使用原始 bossMult，后续梯度调整）
        const hpExponent = b.hpExponent || 1.12;
        const exponentialFactor = Math.pow(hpExponent, Math.max(0, r - 5));
        const rawBossMult = isBigBoss ? f.bigBossMult : f.miniBossMult;
        const templateHP = (b.enemyBaseHp + r * b.enemyHpPerRound) * exponentialFactor * rawBossMult;

        // 2. 获取玩家战力：使用近3回合滑动平均，无历史时回落到实时期望伤害
        const recentDPS = this.calc_getRecentAverageDamage(3);
        const currentDPS = this.combat_calculatePlayerExpectedDamage();
        const effectiveDPS = recentDPS > 0 ? recentDPS : currentDPS;

        // 3. 计算动态血量
        const expectedTurns = isBigBoss ? f.bigBossKillRounds : f.miniBossKillRounds;
        const dynamicHP = effectiveDPS * expectedTurns;

        // 4. 前期保护：根据回合数对动态权重和保底倍率进行线性插展
        const earlyRound = f.earlyRound || 5;
        const lateRound  = f.lateRound  || 20;
        // t = 0 表示完全前期，t = 1 表示完全后期
        const t = Math.max(0, Math.min(1, (r - earlyRound) / (lateRound - earlyRound)));

        const earlyDynW  = f.earlyDynamicWeight  || 0.85;
        const lateDynW   = f.dynamicWeight        || 0.5;
        const earlyFloor = f.earlyFloorMultiplier || 0.45;
        const lateFloor  = f.floorMultiplier       || 0.7;

        // 线性插展得到当前回合的实际权重
        const effectiveDynW   = earlyDynW  + (lateDynW  - earlyDynW)  * t;
        const effectiveTplW   = 1 - effectiveDynW;
        const effectiveFloor  = earlyFloor + (lateFloor - earlyFloor)  * t;

        // 5. Boss 倍率梯度调整（Mult Gradient）
        //    前期区间（t < 1）根据玩家实时战力与模板预期的比值，动态缩放 bossMult
        //    比值 ratio = effectiveDPS / (templateHP / rawBossMult)
        //      ratio 越小表示玩家远弱于模板预期，应降低 bossMult
        //      ratio 越大表示玩家超过预期，不超过原始倍率
        //    后期（t = 1）完全使用原始 rawBossMult，不做梯度调整
        let effectiveBossMult = rawBossMult;
        if (t < 1 && effectiveDPS > 0) {
            // 模板单位血量：去掉 bossMult 后的每单位血量（即普通指数线性血量）
            const unitHP = (b.enemyBaseHp + r * b.enemyHpPerRound) * exponentialFactor;
            // 玩家战力对应的「应当能打多少倍率的 Boss」
            const playerImpliedMult = (effectiveDPS * expectedTurns) / unitHP;
            // 将比值限制在 [gradientMin, 1.0] 区间，再与 rawBossMult 相乘
            const gradientMin = f.bossMultGradientMin || 0.5;
            const multRatio = Math.max(gradientMin, Math.min(1.0, playerImpliedMult / rawBossMult));
            // 前期梯度与后期原始倍率线性插展
            effectiveBossMult = rawBossMult * (multRatio + (1.0 - multRatio) * t);
        }

        // 用梯度调整后的 effectiveBossMult 重新计算模板血量
        const adjustedTemplateHP = (b.enemyBaseHp + r * b.enemyHpPerRound) * exponentialFactor * effectiveBossMult;

        // 6. [v9] 温和双向动态难度：保底不得超过「玩家单回合输出 × 目标回合 × 1.25」，避免低战力被地板钉死
        const mixedHP = (adjustedTemplateHP * effectiveTplW) + (dynamicHP * effectiveDynW);
        const shotsPerRound = Math.max(1, CONFIG.gameplay.selectionReq || 3);
        const roundOutput = Math.max(recentDPS || 0, (currentDPS || 0) * shotsPerRound);
        const playerBoundCap = roundOutput > 0 ? Math.max(60, roundOutput * expectedTurns * 1.25) : Infinity;
        const floorHP = Math.min(adjustedTemplateHP * effectiveFloor, playerBoundCap);
        const finalHP = Math.min(Math.max(floorHP, mixedHP), Math.max(adjustedTemplateHP * 1.2, playerBoundCap));

        return Math.max(40, Math.floor(finalHP));
    },

    /**
     * @method spawn_spawnBoss
     * @description 在战场中心列生成一个 Boss。
     * Boss 占据全宽，生成在最顶部行。
     * @param {string} bossId - Boss 配置 ID（如 'ignis', 'glacies' 等）
     * @param {boolean} isBigBoss - 是否为大 Boss
     */
    spawn_spawnBoss(bossId, isBigBoss) {
        const bossConfigs = CONFIG.balance.bossConfigs;
        const bossCfg = bossConfigs[bossId];
        if (!bossCfg) {
            console.warn(`[BossSystem] Unknown bossId: ${bossId}`);
            return;
        }

        // 体型放大系数（视觉 + 碰撞 + 血条等比放大，全部 Boss 通用）：1.0=原始，1.5=放大50%
        const BOSS_BODY_SCALE = 1.5;
        // 放大后【取整到整数格】并【居中】，避免半格错位 / 溢出画布：
        //   行数：round(2×系数)，决定多数 Boss 实际体型（精灵按 min(宽,高) 适配，故高度是主导维度）
        //   列数：round(3×系数) 再夹到 enemyCols-2，保证偶数列在 6 列竞技场左右各留 1 格居中，
        //         且最宽体 Boss（ouroboros 精灵 1.72×）不会溢出画布。系数=1 时退化为原始 3 列 × 2 行。
        const enemyCols = CONFIG.gameplay.enemyCols ?? 6;
        const bossRows = Math.max(1, Math.round(2 * BOSS_BODY_SCALE));                                   // 2 → 3 行
        const bossCols = Math.max(1, Math.min(Math.round(3 * BOSS_BODY_SCALE), enemyCols - 2));          // 3 → 4 列（偶数→居中，且不溢出）
        const bossW = Math.round(this.enemyWidth * bossCols);                       // 整数像素宽（整数格对齐）
        const bossH = Math.round(this.enemyHeight * bossRows);                      // 整数像素高（整数格对齐）
        const bossBounds = this.sys_getCombatBounds ? this.sys_getCombatBounds() : { left: 0, right: this.width };
        const centerX = Math.round((bossBounds.left + bossBounds.right) / 2);  // 竞技场水平中心（取整，确保左右对称居中）
        // spawnY 数学推导（顶边对齐）：Boss 顶边与第一行上边界对齐，同时预留 24px 魂系 Boss 大血条净空，
        // 避免 #boss-souls-bar (25..52px) 遮挡 Boss 头顶像素立绘与每回合行动预警图标。
        const bossBarClearance = 24;
        const spawnY = this.combatGridTopY - this.enemyHeight / 2 + bossH / 2 + bossBarClearance;

        const legacyBossHP = Math.floor(this.spawn_calculateBossHP(isBigBoss) * (bossCfg.hpMult || 1));
        // [v15.4 · DECISION-1] BM(d,τ) 只加 Boss 血量；τ0 / d ≤ 5 恒旧值（乘 1 逐位一致）
        const bossHP = this.spawn_applyCompoundBossHp(legacyBossHP);

        // ===== 问题 1 修复：Boss 入场动画初始化 =====
        // Boss 从屏幕顶部外坠入，_entranceStartY 为屏幕外上方
        const entranceStartY = this.combatGridTopY - bossH * 2; // 屏幕外上方（Boss 高度的 2 倍）
        const boss = new Enemy(centerX, entranceStartY, bossW, bossH, bossHP);
        boss.type = 'boss';
        boss.gridCols = 3;
        boss.gridRows = 2;
        boss.bossType = bossId;
        boss.bossName = bossCfg.name;
        boss.bossConfig = bossCfg;
        boss.isBigBoss = isBigBoss;
        boss.berserked = false; // 狂暴阶段标志
        boss._bossVulnerabilityProgress = 0;
        boss._bossVulnerabilityVisualRatio = 0;
        boss._bossVulnerabilityVisualAttrs = [];
        boss._bossVulnerabilityExposedTurns = 0;
        boss._bossVulnerabilityExposedHits = 0;
        boss._bossVulnerabilityExposedPart = null;
        boss._bossVulnerabilitySuppressedEnrage = false;
        boss._bossVulnerabilityBreakTimer = 0;
        boss._bossVulnerabilityRecoverTimer = 0;
        
        // 分配异型碰撞形状
        const buildEllipseVertices = (rx, ry, count = 12, phase = -Math.PI / 2) => {
            const vertices = [];
            for (let i = 0; i < count; i++) {
                const a = phase + (i / count) * Math.PI * 2;
                vertices.push(new Vec2(Math.cos(a) * rx, Math.sin(a) * ry));
            }
            return vertices;
        };

        switch(bossId) {
            case 'ignis':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: [
                        new Vec2(-bossW * 0.4,  bossH * 0.5), // 左下
                        new Vec2(-bossW * 0.2, -bossH * 0.5), // 左上
                        new Vec2( bossW * 0.2, -bossH * 0.5), // 右上
                        new Vec2( bossW * 0.4,  bossH * 0.5)  // 右下
                    ]
                };
                break;
            case 'glacies':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: [
                        new Vec2( 0,          -bossH * 0.5), // 顶
                        new Vec2( bossW * 0.4, -bossH * 0.1), // 右上
                        new Vec2( bossW * 0.3,  bossH * 0.5), // 右下
                        new Vec2(-bossW * 0.3,  bossH * 0.5), // 左下
                        new Vec2(-bossW * 0.4, -bossH * 0.1)  // 左上
                    ]
                };
                break;
            case 'mikro':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: buildEllipseVertices(bossW * 0.32, bossH * 0.46, 12)
                };
                break;
            case 'devourer':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: [
                        new Vec2(-bossW * 0.42, -bossH * 0.34), // 左上胃壁
                        new Vec2(-bossW * 0.10, -bossH * 0.46), // 上颚
                        new Vec2( bossW * 0.34, -bossH * 0.38), // 右上颚
                        new Vec2( bossW * 0.46, -bossH * 0.02), // 右侧胃囊
                        new Vec2( bossW * 0.32,  bossH * 0.40), // 右下齿槽
                        new Vec2( 0,             bossH * 0.50), // 下颚
                        new Vec2(-bossW * 0.38,  bossH * 0.34), // 左下齿槽
                        new Vec2(-bossW * 0.48, -bossH * 0.02)  // 左侧胃囊
                    ]
                };
                boss.devourState = 'IDLE';
                boss.devourTimer = 0;
                break;
            case 'viridis':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: [
                        new Vec2(-bossW * 0.4,  bossH * 0.5), // 左底
                        new Vec2(-bossW * 0.3,  0),           // 左中
                        new Vec2( 0,          -bossH * 0.4), // 顶
                        new Vec2( bossW * 0.3,  0),           // 右中
                        new Vec2( bossW * 0.4,  bossH * 0.5)  // 右底
                    ]
                };
                break;
            case 'tesla':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: [
                        new Vec2( 0,          -bossH * 0.5), // 顶
                        new Vec2( bossW * 0.2,  0),           // 右
                        new Vec2( 0,           bossH * 0.5), // 底
                        new Vec2(-bossW * 0.2,  0)            // 左
                    ]
                };
                break;
            case 'chimera':
                boss.collisionShape = 'polygon';
                boss.collisionData = {
                    vertices: [
                        new Vec2(-bossW * 0.3, -bossH * 0.3),
                        new Vec2( bossW * 0.3, -bossH * 0.3),
                        new Vec2( bossW * 0.4,  bossH * 0.3),
                        new Vec2( 0,           bossH * 0.5),
                        new Vec2(-bossW * 0.4,  bossH * 0.3)
                    ]
                };
                break;
            case 'ouroboros':
                boss.collisionShape = 'arc';
                boss.collisionData = {
                    radius: bossW * 0.4,
                    startAngle: 0,
                    endAngle: Math.PI * 2, // 完整环，六附体挂载在外圈
                    thickness: bossH * 0.2
                };
                boss.gapAngle = 0; // 轮转锚点角度（不再表示物理缺口）
                break;
            default:
                boss.collisionShape = 'aabb';
                break;
        }

        // 赋予词缀
        boss.affixes = [...bossCfg.affixes];

        // [教学闸门·方案2] 首个 boss（ignis @ R5，_bossSpawnCount 在 spawn 后才自增，此刻为 0）
        // 的流彩护盾降为精英/教学档强度（regen 0.01 / cap 0.05），让玩家初见该机制时不被满档自愈劝退；
        // 满档强度（0.02 / 0.10）由后续 ignis 与 R20+ 随机精英恢复。aegisTutorialMode 会随存档持久化。
        if (bossId === 'ignis' && (this._bossSpawnCount || 0) === 0) {
            boss.aegisTutorialMode = true;
        }

        // 初始化护盾层数
        if (boss.affixes.includes('shield')) {
            const baseShield = 1 + this.round;
            const bonus = bossCfg.shieldChargesBonus || 0;
            boss.shieldCharges = baseShield + bonus;
        }
        if (boss.affixes.includes('radiantAegis') && typeof boss._initRadiantAegis === 'function') {
            boss._initRadiantAegis();
        }

        // 奇美拉特殊：初始温度
        if (bossId === 'chimera' && bossCfg.initTemp) {
            boss.temp = bossCfg.initTemp;
        }

        // 奥罗波罗斯特殊：词缀轮转状态
        if (bossId === 'ouroboros') {
            boss.rotationIndex = 0;
            boss.rotationTurnCount = 0;
        }
        if (bossId === 'custos') {
            boss.repairIntegrity = 0;
            boss.repairIntegrityMax = bossCfg.repairIntegrityMax || 100;
            boss._custosSealTimer = 0;
            const metrics = getTerrainGridMetrics(this);
            const pLeft = createTerrainEntity('eternity_auth_pylon', 0, 3, { metrics, round: this.round || 80, authSeal: 'bounce' });
            const pRight = createTerrainEntity('eternity_auth_pylon', metrics.cols - 1, 3, { metrics, round: this.round || 80, authSeal: 'pierce' });
            this.crystalTerrains = [pLeft, pRight].filter(Boolean);
        }
        if (bossId === 'arche') {
            boss.archePhase = 1;
            boss.echoSync = 0;
            boss._archeCloneTimer = 0;
            const metrics = getTerrainGridMetrics(this);
            const pLeft = createTerrainEntity('eternity_auth_pylon', 0, 3, { metrics, round: this.round || 100, authSeal: 'pierce' });
            const pRight = createTerrainEntity('eternity_auth_pylon', metrics.cols - 1, 3, { metrics, round: this.round || 100, authSeal: 'pyro' });
            this.crystalTerrains = [pLeft, pRight].filter(Boolean);
        }

        // Boss 移动冷却计数器初始化
        // _moveCooldown: 当前剩余冷却回合数（0 = 本回合可以移动）
        // _moveInterval: 当前生效的移动间隔（从 bossCfg.moveInterval 读取，最低 2，默认 3）
        const defaultMoveInterval = Math.max(2, bossCfg.moveInterval || 3);
        boss._moveInterval = defaultMoveInterval;
        boss._moveCooldown = 0; // 首回合直接可以移动

        // [重装词条 Boss 支持] 若 bossCfg.heavyArmor === true，则为 Boss 添加重装词条
        // 效果：血量翻倍 + 移动间隔不低于 2（所有 Boss 可选接入此机制）
        if (bossCfg.heavyArmor === true) {
            if (!boss.affixes.includes('heavyArmor')) boss.affixes.push('heavyArmor');
            const _haMult = (CONFIG.balance.affixes && CONFIG.balance.affixes.heavyArmorHpMult) || 2.0;
            boss.hp = Math.round(boss.hp * _haMult);
            boss.maxHp = boss.hp;
            boss.displayHp = boss.hp;
            boss.delayedHp = boss.hp;
            boss.greenHp = boss.hp;
            boss._moveInterval = Math.max(2, boss._moveInterval, (CONFIG.balance.affixes && CONFIG.balance.affixes.heavyArmorMoveInterval) || 2);
        }

        // 设置入场动画状态
        boss.dropTargetY = spawnY;       // 目标位置：网格对齐的顶部
        boss._entranceStartY = entranceStartY; // 入场起始 Y

        // ===== Boss 出场：仅清除与 Boss 最终落点区域重叠的敌人 =====
        // 直接使用 boss 对象自身的真实尺寸（boss.width/height）和最终落点（boss.dropTargetY）进行 AABB 相交检测
        // 敌人则使用 e.getBounds()（基于 e.pos 和 e.width/height）获取当前实际占据范围
        if (this.enemies.length > 0) {
            const bL = boss.pos.x     - boss.width  / 2;
            const bR = boss.pos.x     + boss.width  / 2;
            const bT = boss.dropTargetY - boss.height / 2;
            const bB = boss.dropTargetY + boss.height / 2;
            this.enemies = this.enemies.filter(e => {
                const eb = e.getBounds();
                const overlaps = eb.right > bL && eb.left < bR &&
                                 eb.bottom > bT && eb.top  < bB;
                if (overlaps) {
                    if (isPixelArtMode()) rememberBossCrushVictim(this, boss, e, captureEnemyDeathBody(e));
                    e.active = false;
                    if (e._pixiSprite) e._pixiSprite.visible = false;
                }
                return !overlaps;
            });
        }
        // [演出时机修复] entranceTimer 初始为 0，不在生成时立即开始动画。
        // 动画将在 phase_startCombatPhase() 进入战斗阶段时才激活，确保演出完整可见。
        boss.entranceTimer = 0;
        // 标记此 Boss 有待播放的入场演出（事件、音效、动画），等待战斗阶段开始时触发
        boss._pendingEntrance = true;
        // [Phase 5B Task 5.B3] 初始化 SpriteRenderer（bossType 已赋值）
        if (typeof boss.initSprite === "function") boss.initSprite();

        this.enemies.push(boss);

        // [演出时机修复] 不在此处发射 boss:spawned 事件和 showToast。
        // 这些演出将在 phase_startCombatPhase() 中检测到 _pendingEntrance 后统一触发。
        // 原代码（已移至 game_phase.js）：
        //   eventBus.emit('boss:spawned', { boss, bossId, bossName, isBigBoss, round })
        //   showToast(`☠️ ${bossCfg.name} 出现！`)

        return boss;
    },

    /**
     * @method spawn_selectBossForRound
     * @description 根据回合数和是否大 Boss 选择对应的 Boss ID。
     * Mini-Boss 顺序: ignis -> glacies -> mikro -> devourer
     * 大 Boss 顺序: viridis -> tesla -> chimera -> ouroboros
     * @param {boolean} isBigBoss
     * @returns {string} Boss ID
     */
    spawn_selectBossForRound(isBigBoss) {
        // 记录已出现的 Boss
        if (!this.bossHistory) this.bossHistory = [];
        const selectedId = predictBossIdFromHistory(this.bossHistory, isBigBoss, ENEMY_CURVE_CONFIG, this.campaignMode || 'standard_20f');
        this.bossHistory.push(selectedId);
        return selectedId;
    },

    /**
     * @method spawn_applyMinionShape
     * @description 根据 bossHistory 最后一个 Boss 类型，为普通随从分配对应的异型几何形状。
     * 形状均基于敌人中心点 (0,0) 的相对坐标，由 getAbsoluteVertices() 转换为绝对坐标。
     * @param {Enemy} e - 要分配形状的随从实体
     */
    spawn_applyMinionShape(e) {
        // 获取最后一个 Boss 类型
        const lastBoss = (this.bossHistory && this.bossHistory.length > 0)
            ? this.bossHistory[this.bossHistory.length - 1]
            : null;

        // [减少异型敌人] 概率控制：只有 50% 的概率应用异型形状，其余保持默认 AABB
        if (!lastBoss || Math.random() > 0.5) {
            e.collisionShape = 'aabb';
            e.collisionData = null;
            return;
        }

        const w = e.width;
        const h = e.height;

        switch (lastBoss) {
            case 'ignis':
                // 三角形随从：等腰三角形（顶点居中，底边对称）
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(0,       -h * 0.5), // 顶
                        new Vec2( w * 0.5, h * 0.5), // 右下
                        new Vec2(-w * 0.5, h * 0.5)  // 左下
                    ]
                };
                break;

            case 'glacies':
                // 菱形随从：4顶点菱形冰晶
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(0,       -h * 0.5), // 顶
                        new Vec2( w * 0.5, 0),       // 右
                        new Vec2(0,        h * 0.5), // 底
                        new Vec2(-w * 0.5, 0)        // 左
                    ]
                };
                break;

            case 'mikro':
                // 正六边形随从：6顶点小六边形
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(0,        -h * 0.5),                                    // 顶
                        new Vec2( w * 0.5, -h * 0.25),                                   // 右上
                        new Vec2( w * 0.5,  h * 0.25),                                   // 右下
                        new Vec2(0,         h * 0.5),                                    // 底
                        new Vec2(-w * 0.5,  h * 0.25),                                   // 左下
                        new Vec2(-w * 0.5, -h * 0.25)                                    // 左上
                    ]
                };
                break;

            case 'devourer':
                // 残缺矩形随从：5顶点，一角被切掉
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(-w * 0.5, -h * 0.5), // 左上
                        new Vec2( w * 0.2, -h * 0.5), // 右上（切角左侧）
                        new Vec2( w * 0.5, -h * 0.2), // 右上（切角下侧）
                        new Vec2( w * 0.5,  h * 0.5), // 右下
                        new Vec2(-w * 0.5,  h * 0.5)  // 左下
                    ]
                };
                break;

            case 'viridis':
                // 水滴形随从：用 arc 近似水滴（圆形 + 尖顶）
                // 用多边形近似水滴：上半圆形，下半尖顶
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(0,        -h * 0.5),  // 顶尖
                        new Vec2( w * 0.4, -h * 0.1),  // 右上
                        new Vec2( w * 0.5,  h * 0.2),  // 右中
                        new Vec2( w * 0.3,  h * 0.5),  // 右下
                        new Vec2(-w * 0.3,  h * 0.5),  // 左下
                        new Vec2(-w * 0.5,  h * 0.2),  // 左中
                        new Vec2(-w * 0.4, -h * 0.1)   // 左上
                    ]
                };
                break;

            case 'tesla':
                // 平行四边形随从：4顶点倒斜平行四边形（刀片形）
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2( w * 0.2, -h * 0.5), // 右上
                        new Vec2( w * 0.5, -h * 0.5), // 右上角
                        new Vec2(-w * 0.2,  h * 0.5), // 左下
                        new Vec2(-w * 0.5,  h * 0.5)  // 左下角
                    ]
                };
                break;

            case 'chimera':
                // 不规则五边形随从：不对称锟齿状碎片
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(-w * 0.5, -h * 0.5), // 左上
                        new Vec2( w * 0.3, -h * 0.5), // 右上
                        new Vec2( w * 0.5,  0),        // 右中
                        new Vec2( w * 0.2,  h * 0.5), // 右下
                        new Vec2(-w * 0.5,  h * 0.5)  // 左下
                    ]
                };
                break;

            case 'ouroboros':
                // 小八角形随从：8顶点八角形
                e.collisionShape = 'polygon';
                e.collisionData = {
                    vertices: [
                        new Vec2(-w * 0.2, -h * 0.5), // 上左
                        new Vec2( w * 0.2, -h * 0.5), // 上右
                        new Vec2( w * 0.5, -h * 0.2), // 右上
                        new Vec2( w * 0.5,  h * 0.2), // 右下
                        new Vec2( w * 0.2,  h * 0.5), // 下右
                        new Vec2(-w * 0.2,  h * 0.5), // 下左
                        new Vec2(-w * 0.5,  h * 0.2), // 左下
                        new Vec2(-w * 0.5, -h * 0.2)  // 左上
                    ]
                };
                break;

            default:
                // 无 Boss 历史或未知 Boss：默认 AABB
                e.collisionShape = 'aabb';
                e.collisionData = null;
                break;
        }
    },

    spawn_getDirectorPressureProfile() {
        const activeEnemies = (this.enemies || []).filter(e => e && e.active);
        const clearableEnemies = typeof this.phase_isEnemyClearable === 'function'
            ? activeEnemies.filter(e => this.phase_isEnemyClearable(e))
            : activeEnemies;
        const rowKeys = new Set(activeEnemies.map(e => {
            const y = e.dropTargetY ?? e.pos?.y ?? 0;
            return Math.round(y / Math.max(1, this.enemyHeight || 1));
        }));
        const topLimit = (this.combatGridTopY || 0) + (this.enemyHeight || 0) * 1.35;
        const topPinnedCount = activeEnemies.filter(e => {
            const y = e.dropTargetY ?? e.pos?.y ?? 0;
            return y <= topLimit;
        }).length;
        const activeHpBudget = activeEnemies.reduce((sum, e) => sum + Math.max(0, e.maxHp || e.hp || 0), 0);
        const recentDamage = Math.max(
            this.roundDamage || 0,
            this.prevRoundDamage || 0,
            typeof this.calc_getRecentAverageDamage === 'function' ? this.calc_getRecentAverageDamage(2) || 0 : 0
        );

        const emptyBoard = clearableEnemies.length === 0;
        const sparseBoard = activeEnemies.length > 0 && activeEnemies.length <= 5;
        const topPinned = activeEnemies.length > 0
            && rowKeys.size <= 2
            && topPinnedCount >= Math.ceil(activeEnemies.length * 0.67);
        const overkill = recentDamage > 0 && (activeHpBudget <= 0 || recentDamage >= activeHpBudget * 0.9);

        let dominanceLevel = 0;
        if (emptyBoard || sparseBoard) dominanceLevel++;
        if (topPinned) dominanceLevel++;
        if (overkill) dominanceLevel++;
        if (this._prevRoundCleared) dominanceLevel++;

        return {
            activeCount: activeEnemies.length,
            clearableCount: clearableEnemies.length,
            rowCount: rowKeys.size,
            topPinnedCount,
            activeHpBudget,
            recentDamage,
            emptyBoard,
            sparseBoard,
            topPinned,
            overkill,
            dominanceLevel: Math.min(3, dominanceLevel),
        };
    },

    spawn_scoreWavePresetForDirector(preset, profile) {
        if (!profile || !preset) return 0;
        const tags = new Set(preset.directorTags || []);
        let bonus = 0;

        if (profile.emptyBoard || profile.clearableCount <= 2) {
            if (tags.has('earlyPressure')) bonus += 12;
            if (tags.has('antiCompression')) bonus += 8;
            if (tags.has('backlinePriority')) bonus += 4;
        }
        if (profile.topPinned) {
            if (tags.has('antiCompression')) bonus += 10;
            if (tags.has('linePush')) bonus += 8;
            if (tags.has('trajectoryDisrupt')) bonus += 4;
            if (tags.has('fieldControl')) bonus += 4;
        }
        if (profile.overkill) {
            if (tags.has('supportPunish')) bonus += 5;
            if (tags.has('tempoPunish')) bonus += 6;
            if (tags.has('snowball')) bonus += 3;
        }
        if (profile.dominanceLevel >= 2) {
            if (tags.has('antiControl')) bonus += 3;
            if (tags.has('attrition')) bonus += 3;
            if (tags.has('damageFilter')) bonus += 4;
        }

        return bonus;
    },

    spawn_getDirectorScriptMeta(scriptId) {
        if (!scriptId) return null;
        return (DIRECTOR_SCRIPTS || []).find(script => script.id === scriptId) || null;
    },

    spawn_collectPresetActorAffixes(preset) {
        const affixes = new Set();
        for (const slot of preset?.slots || []) {
            const archetypeMeta = ENEMY_WAVE_PRESET_ARCHETYPES[slot.archetype] || {};
            if (archetypeMeta.affix) affixes.add(archetypeMeta.affix);
            for (const affix of slot.affixes || []) {
                if (affix) affixes.add(affix);
            }
        }
        return [...affixes];
    },

    spawn_getPresetActorProfile(preset, round = this.round || 1) {
        const script = this.spawn_getDirectorScriptMeta(preset?.scriptId);
        const affixes = this.spawn_collectPresetActorAffixes(preset);
        const window = DIRECTOR_SCRIPT_CONFIG.unfamiliarRoundWindow || 0;
        const unfamiliarAffixes = affixes.filter(affix => {
            const introRound = DIRECTOR_ACTOR_INTRO_ROUNDS[affix];
            return Number.isFinite(introRound) && round >= introRound && round - introRound <= window;
        });
        const maxUnfamiliarActors = Number.isFinite(preset?.maxUnfamiliarActors)
            ? preset.maxUnfamiliarActors
            : (Number.isFinite(script?.maxUnfamiliarActors)
                ? script.maxUnfamiliarActors
                : DIRECTOR_SCRIPT_CONFIG.maxUnfamiliarActorsPerPreset);

        return {
            script,
            scriptId: preset?.scriptId || null,
            beatId: preset?.beatId || null,
            affixes,
            unfamiliarAffixes,
            unfamiliarCount: unfamiliarAffixes.length,
            maxUnfamiliarActors,
        };
    },

    spawn_canUseDirectorScript(preset, actorProfile, round = this.round || 1) {
        if (!preset) return false;
        if (actorProfile.unfamiliarCount > actorProfile.maxUnfamiliarActors) return false;
        if (!preset.scriptId) return true;

        const script = actorProfile.script;
        if (!script) return false;

        const beat = (script.beats || []).find(item => item.presetId === preset.id);
        if (!beat) return false;
        const [beatMinRound, beatMaxRound] = beat.roundRange || preset.roundRange || [1, 999];
        if (round < beatMinRound || round > beatMaxRound) return false;

        const scriptUsage = this._directorScriptUsage || (this._directorScriptUsage = {});
        const state = scriptUsage[preset.scriptId] || { lastRound: -999, lastPresetId: null };
        const cooldown = Number.isFinite(preset.scriptCooldownRounds)
            ? preset.scriptCooldownRounds
            : (Number.isFinite(script.repeatCooldownRounds)
                ? script.repeatCooldownRounds
                : DIRECTOR_SCRIPT_CONFIG.defaultRepeatCooldownRounds);
        if (round - state.lastRound < cooldown) return false;

        if (state.lastPresetId === preset.id && round - state.lastRound < cooldown * 2) return false;
        return true;
    },

    spawn_scoreDirectorScriptForRound(preset, actorProfile, round = this.round || 1) {
        if (!preset || !actorProfile) return 0;
        let bonus = 0;
        if (actorProfile.beatId === 'intro' && actorProfile.unfamiliarCount > 0) bonus += 3;
        if (actorProfile.beatId === 'combo' && round >= (preset.roundRange?.[0] || 1) + 2) bonus += 2;
        if (this._directorLastScriptId && this._directorLastScriptId !== actorProfile.scriptId) bonus += 1;
        return bonus;
    },

    spawn_pickWavePreset(options = {}) {
        const round = this.round || 1;
        if (this._wavePresetRoundUsed === round) return null;

        const usage = this._wavePresetUsage || (this._wavePresetUsage = {});
        const activeLargeCounts = this.spawn_countActiveArchetypes();
        const directorProfile = options.directorProfile || this.spawn_getDirectorPressureProfile();
        const candidates = [];
        let totalWeight = 0;

        for (const preset of ENEMY_WAVE_PRESETS) {
            const [minRound, maxRound] = preset.roundRange || [1, 999];
            if (round < minRound || round > maxRound) continue;

            const state = usage[preset.id] || { count: 0, lastRound: -999 };
            if (preset.maxUses != null && state.count >= preset.maxUses) continue;
            if (round - state.lastRound < (preset.cooldownRounds || 0)) continue;
            if (!this.spawn_canUseWavePreset(preset, activeLargeCounts)) continue;

            const actorProfile = this.spawn_getPresetActorProfile(preset, round);
            if (!this.spawn_canUseDirectorScript(preset, actorProfile, round)) continue;

            const weight = Math.max(
                1,
                (preset.weight || 1)
                + this.spawn_scoreWavePresetForDirector(preset, directorProfile)
                + this.spawn_scoreDirectorScriptForRound(preset, actorProfile, round)
            );
            candidates.push({ preset, weight });
            totalWeight += weight;
        }

        if (!candidates.length || totalWeight <= 0) return null;

        let chance = Math.min(0.30, 0.12 + round * 0.006);
        if (directorProfile) {
            chance += Math.min(0.24, directorProfile.dominanceLevel * 0.07);
            if (directorProfile.topPinned) chance += 0.06;
            if (directorProfile.emptyBoard) chance += 0.04;
        }
        chance = Math.min(0.58, chance);
        // [方案3] 在场强度档位调制 Layer2(波次预设导演) 插入强度
        const _fsFactor2 = (this._fieldStrength && Number.isFinite(this._fieldStrength.intensityFactor))
            ? this._fieldStrength.intensityFactor : 1.0;
        chance = Math.max(0, Math.min(0.66, chance * _fsFactor2));
        if (Math.random() >= chance) return null;

        let roll = Math.random() * totalWeight;
        for (const entry of candidates) {
            if (roll < entry.weight) return entry.preset;
            roll -= entry.weight;
        }
        return candidates[candidates.length - 1].preset;
    },

    spawn_countActiveArchetypes() {
        const counts = {};
        for (const e of this.enemies || []) {
            if (!e || !e.active || !e.baseArchetype) continue;
            counts[e.baseArchetype] = (counts[e.baseArchetype] || 0) + 1;
        }
        return counts;
    },

    spawn_canUseWavePreset(preset, counts) {
        const hasGravityWell = (counts.gravityWell || 0) > 0;
        const hasOtherLarge = Object.entries(counts).some(([archetype, count]) => archetype !== 'gravityWell' && count > 0);
        for (const slot of preset.slots || []) {
            const archetype = slot.archetype;
            if (!archetype || archetype === 'normal') continue;
            if (hasGravityWell && archetype !== 'gravityWell') return false;
            if (archetype === 'gravityWell' && hasOtherLarge) return false;
            if (archetype === 'gravityWell' && hasGravityWell) return false;
            if (archetype === 'maw' && (counts.maw || 0) >= 2) return false;
            if (archetype === 'hive' && (counts.hive || 0) >= 1) return false;
            if (archetype === 'siege' && (counts.siege || 0) >= 1) return false;
            if (archetype === 'carrier' && (counts.carrier || 0) >= 1) return false;
        }
        return true;
    },

    spawn_trySpawnWavePreset(yPos, baseHP, occupiedCols, w, options = {}) {
        const preset = this.spawn_pickWavePreset(options);
        if (!preset) return false;

        const placements = [];
        const localOccupied = occupiedCols.slice();
        for (const slot of preset.slots || []) {
            const placement = this.spawn_findWavePresetPlacement(slot, yPos, localOccupied, w);
            if (!placement) return false;
            placements.push({ slot, ...placement });
            for (let dc = 0; dc < placement.cols; dc++) localOccupied[placement.startCol + dc] = true;
        }

        for (const placement of placements) {
            this.spawn_spawnWavePresetSlot(placement, baseHP, w, options);
            for (let dc = 0; dc < placement.cols; dc++) occupiedCols[placement.startCol + dc] = true;
        }

        const usage = this._wavePresetUsage || (this._wavePresetUsage = {});
        const state = usage[preset.id] || { count: 0, lastRound: -999 };
        usage[preset.id] = { count: state.count + 1, lastRound: this.round || 1 };
        this._wavePresetRoundUsed = this.round || 1;

        if (preset.scriptId) {
            const scriptUsage = this._directorScriptUsage || (this._directorScriptUsage = {});
            const scriptState = scriptUsage[preset.scriptId] || { count: 0, lastRound: -999, lastPresetId: null };
            scriptUsage[preset.scriptId] = {
                count: scriptState.count + 1,
                lastRound: this.round || 1,
                lastPresetId: preset.id,
                lastBeatId: preset.beatId || null,
            };
            this._directorLastScriptId = preset.scriptId;
        }

        if (preset.introText && !this._wavePresetIntroShown?.[preset.id]) {
            this._wavePresetIntroShown = this._wavePresetIntroShown || {};
            this._wavePresetIntroShown[preset.id] = true;
            showCombatHint(this, preset.introText);
        }
        return true;
    },

    spawn_findWavePresetPlacement(slot, yPos, occupiedCols, w) {
        const totalCols = CONFIG.gameplay.enemyCols;
        const archetypeMeta = ENEMY_WAVE_PRESET_ARCHETYPES[slot.archetype] || {};
        const cols = slot.cols || archetypeMeta.cols || 1;
        const rows = slot.rows || archetypeMeta.rows || 1;
        if (cols > totalCols) return null;

        const centerStart = Math.floor((totalCols - cols) / 2);
        const lane = slot.lane || 'center';
        let starts = [];
        if (lane === 'left') {
            starts = Array.from({ length: totalCols - cols + 1 }, (_, i) => i);
        } else if (lane === 'right') {
            starts = Array.from({ length: totalCols - cols + 1 }, (_, i) => totalCols - cols - i);
        } else if (lane === 'side') {
            starts = [0, totalCols - cols];
            for (let i = 1; i <= totalCols - cols - 1; i++) starts.push(i);
        } else {
            starts = [centerStart];
            for (let offset = 1; offset <= totalCols; offset++) {
                if (centerStart - offset >= 0) starts.push(centerStart - offset);
                if (centerStart + offset <= totalCols - cols) starts.push(centerStart + offset);
            }
        }
        starts = [...new Set(starts.filter(sc => sc >= 0 && sc <= totalCols - cols))];

        for (const startCol of starts) {
            let free = true;
            for (let dc = 0; dc < cols; dc++) {
                if (occupiedCols[startCol + dc]) { free = false; break; }
            }
            if (!free) continue;

            const widthPx = w * cols;
            const heightPx = this.enemyHeight * rows;
            const centerX = this.sys_getCombatColumnCenterX
                ? this.sys_getCombatColumnCenterX(startCol, cols)
                : (startCol + (cols - 1) / 2) * w + w / 2;
            const centerY = yPos + (rows - 1) * this.enemyHeight / 2;
            if (this.calc_isAreaOccupied(centerX, centerY, widthPx * 0.85, heightPx * 0.85)) continue;
            return { startCol, cols, rows, centerX, centerY, widthPx, heightPx };
        }
        return null;
    },

    spawn_spawnWavePresetSlot(placement, baseHP, w, options = {}) {
        const { slot, startCol, cols, rows, centerX, centerY, widthPx, heightPx } = placement;
        const archetypeMeta = ENEMY_WAVE_PRESET_ARCHETYPES[slot.archetype] || {};
        const afx = CONFIG.balance.affixes || {};
        const cellsCount = cols * rows;
        const hpMult = slot.hpMult || 1;
        const mode = this.campaignMode || 'standard_20f';
        const hpScale = slot.archetype === 'normal'
            ? 1
            : ((mode === 'campaign_100f' || mode === 'endless_101+')
                ? Math.min(20, Math.pow(cellsCount, 0.72))
                : Math.max(1, cellsCount));
        const hp = Math.max(1, Math.floor(baseHP * hpMult * hpScale));
        const e = new Enemy(centerX, centerY, widthPx, heightPx, hp);
        e.affixes = Array.isArray(slot.affixes) ? slot.affixes.slice() : [];

        if (slot.archetype && slot.archetype !== 'normal') {
            e.type = 'elite';
            e.baseArchetype = slot.archetype;
            e.gridCols = cols;
            e.gridRows = rows;
            if (cols >= 2) e.isWideEnemy = true;
            e.affixes = normalizeEnemyAffixesForArchetype(slot.archetype, e.affixes);
            this.spawn_applyArchetypeShape(e, slot.archetype);
        } else if (e.affixes.length > 0) {
            e.type = 'elite';
            this.spawn_applyMinionShape(e);
        }

        if (e.affixes.includes('shield')) {
            e.shieldCharges = 1 + this.round;
        }
        if (e.affixes.includes('radiantAegis') && typeof e._initRadiantAegis === 'function') {
            e._initRadiantAegis();
        }
        if (e.affixes.includes('deflectionWard')) {
            const pct = afx.deflectionWardBarrierPct || 0.10;
            e.wardBarrierMax = Math.max(1, Math.floor(hp * pct));
            e.wardBarrier = e.wardBarrierMax;
            e.wardBrokenThisTurn = false;
        }
        if (e.affixes.includes('hive')) e._hiveCooldown = afx.hiveSpawnInterval || 2;
        if (e.affixes.includes('carrier')) e._carrierCooldown = afx.carrierSpawnInterval || 1;

        if (e.affixes.includes('heavyArmor')) e._moveInterval = afx.heavyArmorMoveInterval || 2;
        else if (e.affixes.includes('siege')) e._moveInterval = afx.siegeMoveInterval || 2;
        else if (e.affixes.includes('carrier')) e._moveInterval = afx.carrierMoveInterval || 2;
        else if (e.affixes.includes('gravityWell')) e._moveInterval = afx.gravityWellMoveInterval || 3;
        else if (rows >= 2 || cols >= 3) e._moveInterval = 2;
        e._moveCooldown = 0;

        if (options.offScreenEntrance) {
            e.pos.y = centerY - 2 * this.enemyHeight;
            e.dropTargetY = centerY;
            e.hasActedThisTurn = true;
            e._spawnedThisTurn = true;
        }
        e._spawnColIndex = startCol + Math.floor(cols / 2);

        if (typeof this.sys_determineEnemyReward === 'function') {
            this.sys_determineEnemyReward(e, false);
        } else if (typeof this.sys_preCalcEnemyRewardType === 'function') {
            this.sys_preCalcEnemyRewardType(e);
        }
        if (typeof e.initSprite === 'function') e.initSprite();
        this.enemies.push(e);

        // @perf-impact: preset 入场复用既有 shockwave 预算，每个成功 slot 最多 1 个低频冲击波
        if (e.type === 'elite') {
            this.spawn_createShockwave(e.pos.x, e.pos.y, archetypeMeta.color || '#facc15');
        }
    },

    /**
     * @method spawn_trySpawnArchetypes
     * @description [V2 敌人视觉] 尝试在指定行生成大型基底敌人（尺寸 + 专属词条）。
     *
     * 基底列表（cols × rows，专属词条）：
     *   - 2x1 棱盾兽    deflectionWard  (R9+)
     *   - 1x2 共振尖塔  echoRelay       (R10+)
     *   - 2x2 深渊胃囊  devour          (R12+)
     *   - 3x1 装甲横梁  heavyArmor      (R5+)
     *   - 1x3 折光棱柱  prism           (R16+)
     *   - 2x3 孵化巢    hive            (R18+)
     *   - 3x2 攻城履带  siege           (R22+)  冰冻免疫 / 阻挡推挤
     *   - 5格冂形铸巢母架 carrier        (R28+)  第 5 格空舱投放小型敌人
     *   - 3x3 引力炉心  gravityWell     (R30+)
     *
     * 同屏限流（避免大型机制单位扎堆）：
     *   - 2x2 同屏 ≤ 2，2x3/3x2 ≤ 1，3x3 ≤ 1，3x3 出现时跳过其他大型基底
     *   - 1x1 标准敌人在主填充循环中生成，不在此处理
     */
    /**
     * [v15.4 · 05 §A.3] 晶石寄生活体敌人的刷出（R8+）。
     * 独立于导演/大型基底系统：只占 1 列 1 行，概率与同屏上限来自
     * `CONFIG.balance.livingEnemies.spawn`（缺省回落 03 §A.3）。
     * @returns {Enemy|null} 生成的活体敌人
     */
    spawn_trySpawnLiving(spawnRound, yPos, occupiedCols, options = {}) {
        const le = (CONFIG.balance && CONFIG.balance.livingEnemies) || null;
        if (!le || le.enabled === false) return null;
        const d = Math.max(1, Math.floor(Number(spawnRound) || Number(this.round) || 1));
        const spawnCfg = le.spawn || {};
        const startRound = Math.max(1, Math.floor(Number(spawnCfg.startRound) || 8));
        if (d < startRound) return null;

        // 同屏晶石敌上限：min(max, base + ⌊(d − startRound) / per10⌋)
        const liveCapCfg = spawnCfg.liveCap || {};
        const per10 = Math.max(1, Math.floor(Number(liveCapCfg.per10) || 10));
        const maxLive = Math.max(1, Math.floor(Number(liveCapCfg.max) || 4));
        const liveCapBase = Math.max(1, Math.floor(Number(liveCapCfg.base) || 1));
        const liveCap = Math.min(maxLive, liveCapBase + Math.floor((d - startRound) / per10));
        const liveCount = (this.enemies || []).filter((e) => e && e.active && e._livingArchetype).length;
        if (liveCount >= liveCap) return null;

        const chanceCfg = spawnCfg.chance || {};
        const baseChance = Number.isFinite(Number(chanceCfg.base)) ? Number(chanceCfg.base) : 0.06;
        const perDepth = Number.isFinite(Number(chanceCfg.perDepth)) ? Number(chanceCfg.perDepth) : 0.012;
        const maxChance = Number.isFinite(Number(chanceCfg.max)) ? Number(chanceCfg.max) : 0.30;
        const chance = Math.min(maxChance, baseChance + perDepth * (d - startRound));
        if (!(chance > 0) || Math.random() >= chance) return null;

        // 原型候选：按 minRound 筛，越新权重越高
        const table = le.archetypes || {};
        const defaults = {
            'α_flea': { startRound: 8, hpMult: 0.6, moveInterval: 1, move: 'phaseHop' },
            'α_swoop': { startRound: 11, hpMult: 0.8, moveInterval: 1, move: 'swoop' },
            'β_spire': { startRound: 16, hpMult: 2.5, moveInterval: 3, move: 'static' },
        };
        const pool = [];
        let totalW = 0;
        for (const key of Object.keys(defaults)) {
            const raw = table[key] || {};
            const first = Math.max(1, Math.floor(Number(raw.minRound) || defaults[key].startRound));
            if (d < first) continue;
            const weight = 1 + Math.min(4, (d - first) * 0.15);
            pool.push({ key, id: raw.id || key, raw, first, weight });
            totalW += weight;
        }
        if (!pool.length || totalW <= 0) return null;
        let roll = Math.random() * totalW;
        let chosen = pool[pool.length - 1];
        for (const entry of pool) {
            if (roll < entry.weight) { chosen = entry; break; }
            roll -= entry.weight;
        }
        const def = defaults[chosen.key];
        const archetypeCfg = { ...def, ...chosen.raw };
        const crystalCfg = archetypeCfg.crystal || {};

        // 空列（1×1 只占 1 列）
        const totalCols = CONFIG.gameplay.enemyCols;
        const freeCols = [];
        for (let c = 0; c < totalCols; c++) if (!occupiedCols[c]) freeCols.push(c);
        if (!freeCols.length) return null;
        const col = freeCols[Math.floor(Math.random() * freeCols.length)];

        const w = this.enemyWidth;
        const h = this.enemyHeight;
        const centerX = this.sys_getCombatColumnCenterX
            ? this.sys_getCombatColumnCenterX(col)
            : col * w + w / 2;
        const centerY = yPos;
        if (this.calc_isAreaOccupied(centerX, centerY, w * 0.85, h * 0.85)) return null;

        const hpMultRaw = Number(archetypeCfg.hpMult);
        const hpMult = Number.isFinite(hpMultRaw) && hpMultRaw > 0 ? hpMultRaw : 1;
        const baseHp = calcCompoundRoundEnemyHp(d, this.spawn_compoundTier());
        const hp = Math.max(1, Math.floor(baseHp * hpMult));

        const e = new Enemy(centerX, centerY, w, h, hp, hp);
        e._livingArchetype = chosen.id;   // 'α_flea' | 'α_swoop' | 'β_spire'
        e._livingCooldown = Math.max(0, Math.floor(Number(archetypeCfg.firstVolleyDelay) || 0));
        e._livingShotsFired = 0;
        e._spireCharge = 0;
        e._rxnEscalation = 0;
        e._rxnIds = [];
        e._cblDotMult = 1;
        e.crystalFractureTurns = 0;
        e.baseArchetype = null;
        e.visualAssetKey = null;
        e.affixes = [];                    // 活体敌人不获得 clone / devour / jump 词条
        e.type = 'normal';
        e.gridCols = 1;
        e.gridRows = 1;
        e._moveInterval = Math.max(1, Math.floor(Number(archetypeCfg.moveInterval) || 1));
        e._moveCooldown = 0;
        e._spawnColIndex = col;
        if (options.offScreenEntrance) {
            e.pos.y = centerY - 2 * this.enemyHeight;
            e.dropTargetY = centerY;
            e.hasActedThisTurn = true;
            e._spawnedThisTurn = true;
        }
        if (typeof e.initSprite === 'function') e.initSprite();

        occupiedCols[col] = true;
        this.enemies.push(e);
        if (!options.suppressLivingFx && typeof this.spawn_createShockwave === 'function') {
            this.spawn_createShockwave(centerX, centerY, archetypeCfg.color || '#e879f9');
        }
        if (typeof this.spawn_createFloatingText === 'function' && !this.suppressCombatEffects) {
            this.spawn_createFloatingText(centerX, centerY - h / 2 - 12, archetypeCfg.name || '晶石', archetypeCfg.color || '#e879f9', 12);
        }
        return e;
    },

    /** 当前构筑档 τ（0..3），由 game_system 维护，缺省 0（≡ V15.3 血量） */
    spawn_compoundTier() {
        const raw = Number(this.cblBuildTier);
        return Number.isFinite(raw) ? Math.max(0, Math.min(3, Math.floor(raw))) : 0;
    },

    /** H(d,τ)：τ0 与 d ≤ 5 恒 1（回滚开关关闭时同样恒 1） */
    spawn_compoundHpScale(round) {
        const cfg = (CONFIG.balance && CONFIG.balance.v154Compound) || null;
        if (!cfg || cfg.enabled === false) return 1;
        const scale = v154_calcHpScale(round, this.spawn_compoundTier());
        return Number.isFinite(scale) && scale > 0 ? scale : 1;
    },

    /**
     * [v15.4 · DECISION-1] Boss 血量按 BM(d,τ) 曲线放大。
     * 以旧版动态 Boss 血量为基准、按 `BM(d,τ)/BM(d,0)` 等比放大：
     *  - τ0 → 比值恰为 1 → 逐位等于旧值（旧档不受影响）
     *  - d ≤ 5 → 直接返回旧值（R1–R5 逐位一致，含 R5 首个 Boss 的早期保护）
     */
    spawn_applyCompoundBossHp(legacyHp) {
        const legacy = Number(legacyHp);
        const cfg = (CONFIG.balance && CONFIG.balance.v154Compound) || null;
        if (!cfg || cfg.enabled === false) return legacyHp;
        const d = getEnemyHealthRound(this.round);
        const tau = this.spawn_compoundTier();
        if (tau <= 0 || d <= 5) return legacyHp;
        const baseMult = Number.isFinite(Number(cfg.boss && cfg.boss.mult)) ? Number(cfg.boss.mult) : 8.5;
        const bm = v154_calcBossMult(d, tau);
        const ratio = (Number.isFinite(bm) && bm > 0 && baseMult > 0) ? bm / baseMult : 1;
        const ceil = Number.isFinite(Number(cfg.hpCeilAbs)) ? Number(cfg.hpCeilAbs) : 1e12;
        const scaled = Math.floor(Math.min(ceil, Math.max(1, legacy * ratio)));
        return Number.isFinite(scaled) && scaled >= 1 ? scaled : legacyHp;
    },

    spawn_trySpawnArchetypes(yPos, baseHP, occupiedCols, w, options) {
        const r = this.round || 0;
        const totalCols = CONFIG.gameplay.enemyCols;
        const afx = CONFIG.balance.affixes;

        // 当前同屏大型基底统计（用于限流）
        let countMaw = 0, countHive = 0, countSiege = 0, countWell = 0, countCarrier = 0, countOtherLarge = 0;
        for (const e of this.enemies) {
            if (!e || !e.active) continue;
            const a = e.baseArchetype;
            if (a === 'maw') countMaw++;
            else if (a === 'hive') countHive++;
            else if (a === 'siege') countSiege++;
            else if (a === 'gravityWell') countWell++;
            else if (a === 'carrier') countCarrier++;
            else if (a) countOtherLarge++;
        }

        // 候选基底列表（按从大到小尝试，3x3 出现时跳过其他大型）
        const candidates = [
            { id: 'gravityWell',   cols: 3, rows: 3, affix: 'gravityWell',   minRound: 30, weight: 0.025, hpMult: afx.gravityWellHpMult || 6.0,  color: '#7c3aed', skip: countWell >= 1 || countOtherLarge > 0 || countMaw > 0 || countHive > 0 || countSiege > 0 || countCarrier > 0 },
            { id: 'carrier',       cols: 3, rows: 2, affix: 'carrier',       minRound: 28, weight: 0.035, hpMult: afx.carrierHpMult || 3.2,      color: '#38bdf8', skip: countCarrier >= 1 || countWell >= 1 },
            { id: 'siege',         cols: 3, rows: 2, affix: 'siege',         minRound: 22, weight: 0.05,  hpMult: afx.siegeHpMult || 3.5,        color: '#facc15', skip: countSiege >= 1 || countWell >= 1 },
            { id: 'hive',          cols: 2, rows: 3, affix: 'hive',          minRound: 18, weight: 0.06,  hpMult: afx.hiveHpMult || 2.5,         color: '#a3e635', skip: countHive >= 1 || countWell >= 1 },
            { id: 'prism',         cols: 1, rows: 3, affix: 'prism',         minRound: 16, weight: 0.08,  hpMult: afx.prismHpMult || 1.4,        color: '#67e8f9', skip: countWell >= 1 },
            { id: 'maw',           cols: 2, rows: 2, affix: 'devour',        minRound: 12, weight: 0.10,  hpMult: 2.0,                            color: '#7f1d1d', skip: countMaw >= 2 || countWell >= 1 },
            { id: 'echoSpire',     cols: 1, rows: 2, affix: 'echoRelay',     minRound: 10, weight: 0.10,  hpMult: afx.echoRelayHpMult || 0.5,    color: '#f0abfc', skip: countWell >= 1 },
            { id: 'deflector',     cols: 2, rows: 1, affix: 'deflectionWard',minRound: 9,  weight: 0.12,  hpMult: afx.deflectionWardHpMult || 1.0,color: '#38bdf8', skip: countWell >= 1 },
            { id: 'bastion',       cols: 3, rows: 1, affix: 'heavyArmor',    minRound: 5,  weight: 0.18,  hpMult: afx.heavyArmorHpMult || 2.0,   color: '#94a3b8', skip: countWell >= 1 },
        ];

        // 构建权重池
        const pool = [];
        let totalW = 0;
        for (const c of candidates) {
            if (r < c.minRound || c.skip) continue;
            // 大型基底的总体出现概率随回合数缓慢增加，但单种概率仍由 weight 决定
            pool.push(c);
            totalW += c.weight;
        }
        if (pool.length === 0) return;

        // 总体生成概率：保留与原 heavyArmor 相近的曲线（最高 40%）
        // [方案3] 在场强度档位调制 Layer3(后备基底) 插入强度
        const _fsFactor3 = (this._fieldStrength && Number.isFinite(this._fieldStrength.intensityFactor))
            ? this._fieldStrength.intensityFactor : 1.0;
        const overallChance = Math.max(0, Math.min(0.5, Math.min(0.40, 0.10 + r * 0.012) * _fsFactor3));
        if (Math.random() >= overallChance) return;

        // 加权抽签
        let roll = Math.random() * totalW;
        let chosen = pool[0];
        for (const c of pool) {
            if (roll < c.weight) { chosen = c; break; }
            roll -= c.weight;
        }

        // 寻找连续 chosen.cols 列的空闲位置
        const startCols = [];
        for (let sc = 0; sc <= totalCols - chosen.cols; sc++) startCols.push(sc);
        // 洗牌起始列，避免总出现在最左
        for (let i = startCols.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [startCols[i], startCols[j]] = [startCols[j], startCols[i]];
        }

        for (const sc of startCols) {
            let free = true;
            for (let dc = 0; dc < chosen.cols; dc++) {
                if (occupiedCols[sc + dc]) { free = false; break; }
            }
            if (!free) continue;

            const wPx = w * chosen.cols;
            const hPx = this.enemyHeight * chosen.rows;
            // 中心 X
            const centerX = this.sys_getCombatColumnCenterX
                ? this.sys_getCombatColumnCenterX(sc, chosen.cols)
                : (sc + (chosen.cols - 1) / 2) * w + w / 2;
            // 中心 Y：多行基底向下扩展，中心 = yPos + (rows-1)*enemyHeight/2
            const centerY = yPos + (chosen.rows - 1) * this.enemyHeight / 2;

            // 区域占用检查（适当缩小以避免边角误判）
            if (this.calc_isAreaOccupied(centerX, centerY, wPx * 0.85, hPx * 0.85)) continue;

            // 血量计算
            // [非 1x1 敌人血量按占位数量缩放] 占据 N 格的大型敌人 HP = baseHP × N（含波动）
            const cellsCount = chosen.cols * chosen.rows;
            const mode = this.campaignMode || 'standard_20f';
            const hpMultByCells = (mode === 'campaign_100f' || mode === 'endless_101+')
                ? Math.min(20, Math.pow(cellsCount, 0.72))
                : Math.max(1, cellsCount);
            const hp = Math.floor(baseHP * hpMultByCells * (0.9 + Math.random() * 0.2));

            const e = new Enemy(centerX, centerY, wPx, hPx, hp);
            e.affixes = normalizeEnemyAffixesForArchetype(chosen.id, [chosen.affix]);
            e.type = 'elite';
            e.baseArchetype = chosen.id;
            e.gridCols = chosen.cols;
            e.gridRows = chosen.rows;
            if (chosen.cols >= 2) e.isWideEnemy = true;

            // 移动间隔：依据基底类型分配，体现"越大越慢"
            if (chosen.affix === 'heavyArmor') {
                e._moveInterval = afx.heavyArmorMoveInterval || 2;
            } else if (chosen.affix === 'siege') {
                e._moveInterval = afx.siegeMoveInterval || 2;
            } else if (chosen.affix === 'carrier') {
                e._moveInterval = afx.carrierMoveInterval || 2;
            } else if (chosen.affix === 'gravityWell') {
                e._moveInterval = afx.gravityWellMoveInterval || 3;
            } else if (chosen.rows >= 2 || chosen.cols >= 3) {
                e._moveInterval = 2;
            } else {
                e._moveInterval = 1;
            }
            e._moveCooldown = 0;

            // [deflectionWard] 屏障初始化：满屏障值
            if (chosen.affix === 'deflectionWard') {
                const pct = afx.deflectionWardBarrierPct || 0.10;
                e.wardBarrierMax = Math.max(1, Math.floor(hp * pct));
                e.wardBarrier = e.wardBarrierMax;
                e.wardBrokenThisTurn = false;
            }
            if (chosen.affix === 'radiantAegis' && typeof e._initRadiantAegis === 'function') {
                e._initRadiantAegis();
            }
            // [echoRelay] 自身血量减半（覆盖 hp 计算的 echoRelayHpMult，再保险）
            // 这里不再二次乘以 0.5，保持 hpMult 已经设为 0.5
            // [hive] 孵化倒计时
            if (chosen.affix === 'hive') {
                e._hiveCooldown = afx.hiveSpawnInterval || 2;
            }
            if (chosen.affix === 'carrier') {
                e._carrierCooldown = afx.carrierSpawnInterval || 1;
            }
            // 入场动画与状态
            if (options.offScreenEntrance) {
                e.pos.y = centerY - 2 * this.enemyHeight;
                e.dropTargetY = centerY;
                e.hasActedThisTurn = true;
                e._spawnedThisTurn = true;
            }
            e._spawnColIndex = sc + Math.floor(chosen.cols / 2);

            // 标记占用列
            for (let dc = 0; dc < chosen.cols; dc++) occupiedCols[sc + dc] = true;

            // 异型形状（部分基底有专属轮廓）
            this.spawn_applyArchetypeShape(e, chosen.id);

            // 掉落判定与 sprite 初始化
            if (typeof this.sys_determineEnemyReward === 'function') {
                this.sys_determineEnemyReward(e, false);
            }
            if (typeof e.initSprite === 'function') e.initSprite();
            this.enemies.push(e);

            // 入场冲击波（按基底主色）
            this.spawn_createShockwave(e.pos.x, e.pos.y, chosen.color);
            return; // 每行只生成一个大型基底
        }
    },

    /**
     * @method spawn_applyArchetypeShape
     * @description [V2] 为基底敌人分配轮廓形状。覆盖 spawn_applyMinionShape 的 Boss 形状映射，
     *              因为基底敌人有自己的语义形体（胃囊、棱柱、卵囊等）。
     */
    spawn_applyArchetypeShape(e, archetypeId) {
        const w = e.width, h = e.height;
        switch (archetypeId) {
            case 'maw': // 2x2 缺口圆角矩形（深渊胃囊）
                e.collisionShape = 'polygon';
                e.collisionData = { vertices: [
                    new Vec2(-w * 0.45, -h * 0.45),
                    new Vec2( w * 0.45, -h * 0.45),
                    new Vec2( w * 0.50,  h * 0.10),
                    new Vec2( w * 0.20,  h * 0.50),
                    new Vec2(-w * 0.20,  h * 0.50),
                    new Vec2(-w * 0.50,  h * 0.10),
                ]};
                break;
            case 'deflector': // 2x1 倾斜棱面盾壳
                e.collisionShape = 'polygon';
                e.collisionData = { vertices: [
                    new Vec2(-w * 0.50,  h * 0.30),
                    new Vec2(-w * 0.30, -h * 0.45),
                    new Vec2( w * 0.30, -h * 0.45),
                    new Vec2( w * 0.50,  h * 0.30),
                    new Vec2( w * 0.30,  h * 0.50),
                    new Vec2(-w * 0.30,  h * 0.50),
                ]};
                break;
            case 'echoSpire': // 1x2 细长尖塔
                e.collisionShape = 'polygon';
                e.collisionData = { vertices: [
                    new Vec2(0,         -h * 0.50),
                    new Vec2( w * 0.30, -h * 0.30),
                    new Vec2( w * 0.40,  h * 0.45),
                    new Vec2(-w * 0.40,  h * 0.45),
                    new Vec2(-w * 0.30, -h * 0.30),
                ]};
                break;
            case 'prism': // 1x3 棱镜（菱形拉长）
                e.collisionShape = 'polygon';
                e.collisionData = { vertices: [
                    new Vec2(0,         -h * 0.50),
                    new Vec2( w * 0.45,  0),
                    new Vec2(0,          h * 0.50),
                    new Vec2(-w * 0.45,  0),
                ]};
                break;
            case 'hive': // 2x3 孵化巢（圆角胶囊）
                e.collisionShape = 'aabb';
                e.collisionData = null;
                break;
            case 'siege': // 3x2 履带（六边形横向）
                e.collisionShape = 'polygon';
                e.collisionData = { vertices: [
                    new Vec2(-w * 0.50, -h * 0.20),
                    new Vec2(-w * 0.30, -h * 0.50),
                    new Vec2( w * 0.30, -h * 0.50),
                    new Vec2( w * 0.50, -h * 0.20),
                    new Vec2( w * 0.50,  h * 0.20),
                    new Vec2( w * 0.30,  h * 0.50),
                    new Vec2(-w * 0.30,  h * 0.50),
                    new Vec2(-w * 0.50,  h * 0.20),
                ]};
                break;
            case 'carrier': // 五格冂形铸巢母架：冂形外框的近似碰撞轮廓
                e.footprintCells = 5;
                e.footprintMask = [
                    [1, 1, 1],
                    [1, 0, 1],
                ];
                e.collisionShape = 'polygon';
                e.collisionData = { vertices: [
                    new Vec2(-w * 0.50, -h * 0.50),
                    new Vec2( w * 0.50, -h * 0.50),
                    new Vec2( w * 0.50,  h * 0.50),
                    new Vec2( w * 0.18,  h * 0.50),
                    new Vec2( w * 0.18,  h * 0.08),
                    new Vec2(-w * 0.18,  h * 0.08),
                    new Vec2(-w * 0.18,  h * 0.50),
                    new Vec2(-w * 0.50,  h * 0.50),
                ]};
                break;
            case 'gravityWell': // 3x3 引力炉心：圆形
                e.collisionShape = 'arc';
                e.collisionData = { radius: Math.min(w, h) * 0.45 };
                break;
            case 'bastion': // 3x1 重装：保持矩形
            default:
                e.collisionShape = 'aabb';
                e.collisionData = null;
                break;
        }
    },

    /**
     * @method spawn_triggerBossEntranceShockwave
     * @description Boss 进场落地时触发冲击波效果。
     *   1. 生成多圈属性色冲击波，视觉上覆盖整个战场
     *   2. 通过 EventBus 触发屏幕震动
     *   3. 遇到冲击波的普通敌人：
     *      - 有概率获得与 Boss 属性匹配的特殊词条
     *      - 有概率直接转化为该 Boss 的随从（形状、词条均匹配）
     * @param {Enemy} boss - 进场的 Boss 实体
     */
    spawn_triggerBossEntranceShockwave(boss) {
        if (!boss || boss.type !== 'boss') return;

        // Delayed work belongs to this exact entrance, never the next run's board.
        const entranceEpoch = this._runLifecycleEpoch;
        const scheduleEntrance = (callback, delay) => {
            const guarded = () => {
                if (this._runLifecycleEpoch !== entranceEpoch || !boss.active || !this.enemies.includes(boss)) return;
                callback();
            };
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') this.sys_scheduleLifecycleTimeout(guarded, delay);
            else setTimeout(guarded, delay);
        };

        const cfg = CONFIG.balance.bossEntranceShockwave;
        const bossId = boss.bossType;
        const isBigBoss = boss.isBigBoss;

        // === Boss 属性颜色映射 ===
        const BOSS_ELEMENT_COLORS = {
            ignis:    '#f97316', // 火焰橙
            glacies:  '#06b6d4', // 冰霜青
            mikro:    '#c084fc', // 闪电紫
            devourer: '#22c55e', // 弹射绿
            viridis:  '#34d399', // 激光绿
            tesla:    '#60a5fa', // 冰霜蓝
            chimera:  '#ef4444', // 穿透红
            ouroboros:'#facc15', // 散射金
        };
        const bossColor = BOSS_ELEMENT_COLORS[bossId] || '#ffffff';

        // === Boss 词条池（符合 Boss 主题的特殊词条）===
        const BOSS_AFFIX_POOLS = {
            ignis:    ['shield', 'berserk', 'radiantAegis'],
            glacies:  ['regen', 'jump'],
            mikro:    ['clone', 'healer'],
            devourer: ['devour', 'shield'],
            viridis:  ['regen', 'healer'],
            tesla:    ['haste', 'clone'],
            chimera:  ['devour'],
            ouroboros:['shield', 'haste', 'regen'],
        };
        const minionProfile = this.spawn_getBossMinionProfile ? this.spawn_getBossMinionProfile(bossId) : null;
        const profileAffixes = minionProfile && Array.isArray(minionProfile.affixes) ? minionProfile.affixes : null;
        const affixPool = profileAffixes !== null ? profileAffixes : (BOSS_AFFIX_POOLS[bossId] || ['shield']);

        // === 概率加成 ===
        const bonus = isBigBoss ? cfg.bigBossBonus : 0;
        const affixChance = Math.min(0.9, cfg.affixChance + bonus);
        const minionChance = Math.min(0.5, cfg.minionChance + bonus);

        // === 生成多圈冲击波 ===
        const bossX = boss.pos.x;
        const bossY = boss.pos.y;
        for (let i = 0; i < cfg.waveCount; i++) {
            scheduleEntrance(() => {
                // 创建冲击波对象，并覆盖其 maxRadius
                const sw = new Shockwave(bossX, bossY, bossColor);
                sw.maxRadius = cfg.shockwaveMaxRadius;
                // 每圈冲击波稍微小一些，形成层次感
                sw.alpha = 1.0 - i * 0.2;
                this.shockwaves.push(sw);
            }, i * cfg.waveDelay);
        }

        // === 触发屏幕震动事件 ===
        eventBus.emit(EVENT_TYPES.BOSS_ENTRANCE_SHOCKWAVE, {
            bossId,
            isBigBoss,
            bossColor,
            shakeDuration: cfg.shakeDuration
        });

        // === 处理被冲击波命中的普通敌人 ===
        // 延迟一圈冲击波扩散时间后再判断（让冲击波视觉先打到）
        scheduleEntrance(() => {
            const affixNames = {
                shield: '护盾', haste: '极速', regen: '再生',
                healer: '治疗', jump: '跳跃', clone: '分身',
                devour: '吞噬', berserk: '狂暴', radiantAegis: '流彩护盾'
            };

            this.enemies.forEach(e => {
                // 跳过 Boss 自身、已死亡、已处于屏幕外的敌人
                if (!e.active || e.type === 'boss' || e.pos.y <= 0) return;

                // 判断是否在冲击波覆盖范围内（冲击波从 Boss 中心出发，全场全覆盖）
                const dx = e.pos.x - bossX;
                const dy = e.pos.y - bossY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > cfg.shockwaveMaxRadius) return;

                const roll = Math.random();

                if (roll < minionChance) {
                    const before = isPixelArtMode() ? captureEnemyDeathBody(e) : null;
                    // === 转化为 Boss 随从 ===
                    // 保留位置和尺寸，重置词条为 Boss 属性词条
                    e.affixes = e.baseArchetype
                        ? normalizeEnemyAffixesForArchetype(e.baseArchetype, affixPool)
                        : [...affixPool];
                    e.type = 'elite';
                    if (typeof this.spawn_applyBossMinionMetadata === 'function') {
                        this.spawn_applyBossMinionMetadata(e, bossId, minionProfile);
                    }
                    // 应用 Boss 对应的随从形状（修改 bossHistory 临时指向当前 Boss）
                    const savedHistory = this.bossHistory ? [...this.bossHistory] : [];
                    if (!this.bossHistory) this.bossHistory = [];
                    // 确保 bossHistory 最后一个是当前 Boss
                    const tempHistory = [...savedHistory.filter(id => id !== bossId), bossId];
                    this.bossHistory = tempHistory;
                    this.spawn_applyMinionShape(e);
                    this.bossHistory = savedHistory; // 恢复原始 bossHistory
                    if (before) beginEnemyTransformation(this, e, before, bossColor);
                    // 初始化护盾层数
                    if (e.affixes.includes('shield')) {
                        e.shieldCharges = Math.max(1, Math.floor((1 + this.round) * 0.5));
                    }
                    if (e.affixes.includes('radiantAegis') && typeof e._initRadiantAegis === 'function') {
                        e._initRadiantAegis();
                    }
                    // 浮动文字提示
                    this.spawn_createFloatingText(
                        e.pos.x, e.pos.y - e.height / 2 - 10,
                        '随从!', bossColor
                    );
                } else if (affixPool.length > 0 && roll < minionChance + affixChance) {
                    // === 赋予 Boss 特殊词条 ===
                    const legalAffixPool = e.baseArchetype
                        ? affixPool.filter(affix => isEnemyAffixAllowedForArchetype(e.baseArchetype, affix, e.affixes))
                        : affixPool;
                    if (legalAffixPool.length === 0) return;
                    const newAffix = legalAffixPool[Math.floor(Math.random() * legalAffixPool.length)];
                    if (!e.affixes.includes(newAffix)) {
                        const before = isPixelArtMode() ? captureEnemyDeathBody(e) : null;
                        e.affixes.push(newAffix);
                        if (e.baseArchetype) {
                            e.affixes = normalizeEnemyAffixesForArchetype(e.baseArchetype, e.affixes);
                        }
                        if (e.affixes.length > 0) e.type = 'elite';
                        if (typeof this.spawn_applyBossMinionMetadata === 'function') {
                            this.spawn_applyBossMinionMetadata(e, bossId, minionProfile, 'boss_empowered');
                        }
                        if (before) beginEnemyTransformation(this, e, before, bossColor);
                        // 初始化护盾层数
                        if (newAffix === 'shield') {
                            e.shieldCharges = Math.max(1, 1 + Math.floor(this.round * 0.5));
                        }
                        if (newAffix === 'radiantAegis' && typeof e._initRadiantAegis === 'function') {
                            e._initRadiantAegis();
                        }
                        // 浮动文字提示
                        const affixLabel = affixNames[newAffix] || newAffix;
                        this.spawn_createFloatingText(
                            e.pos.x, e.pos.y - e.height / 2 - 10,
                            `「${affixLabel}」`, bossColor
                        );
                    }
                }
            });
        }, cfg.waveDelay * 1.5); // 在第一圈冲击波扩散到中场后处理

        // === [C1] Boss 入场气浪推力：周围小怪被震开 ===
        // 延迟与冲击波第一圈同步，让视觉与物理反馈对齐
        scheduleEntrance(() => {
            const MAX_BUMP = 20;        // 最大垂直推力（像素）
            const BUMP_RADIUS = cfg.shockwaveMaxRadius; // 推力有效半径（与冲击波一致）
            this.enemies.forEach(e => {
                if (!e.active || e.type === 'boss') return;
                const dx = e.pos.x - bossX;
                const dy = e.pos.y - bossY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist >= BUMP_RADIUS) return;
                // 距离越近推力越大，线性衰减
                const ratio = 1 - dist / BUMP_RADIUS;
                e.bumpOffsetY = -(MAX_BUMP * ratio);
            });
        }, cfg.waveDelay * 0.5); // 冲击波刚开始扩散时同步触发推力
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// [v15.4 · 05 §A.3] 对外导出的 CBL 血量/Boss 曲线（spawn 侧唯一入口）
// 公式与 `src/combat/damage_calc.js` 的 `calcCompoundRoundEnemyHp` / `calcCompoundBossMult`
// 一致；实数由 `CONFIG.balance.v154Compound` 提供，避免多处各写一份。
// ─────────────────────────────────────────────────────────────────────────────
export function calcCompoundRoundEnemyHp(depth, tau = 0) {
    return v154_calcCompoundRoundEnemyHp(depth, tau);
}

export function calcCompoundBossMult(depth, tau = 0) {
    return v154_calcBossMult(depth, tau);
}

