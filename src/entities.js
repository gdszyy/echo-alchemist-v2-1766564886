/**
 * entities.js - 游戏实体层（聚合入口）
 * 
 * 职责：
 * - 作为实体系统的聚合入口，re-export 所有实体类
 * - 管理音频依赖注入（统一分发给各子模块）
 * 
 * 本文件包含的类（直接定义）：
 * - MarbleDefinition: 弹珠定义
 * - SpecialSlot: 特殊槽位
 * - FortuneWheel: 命运轮盘
 * - Peg: 钉子
 * - DropBall: 下落的弹珠
 * - SwordQi, SlashAnim, SonSword: 飞剑系统
 * - CloneSpore: 分身孢子
 * - Player: 玩家实体
 * - RuneLoot: 符文掉落
 * 
 * 已迁移到独立文件（通过 import 引入后 re-export）：
 * - Vec2 等工具函数 → src/utils/math_utils.js
 * - Particle 等特效类 → src/effects/particles.js
 * - Enemy → src/entities/enemy.js（Task 2.2）
 * - Projectile → src/entities/projectile.js（Task 2.2）
 * 
 * 重构历史：
 * - Task 2.1: 提取工具函数到 math_utils.js，提取视觉特效到 particles.js
 * - Task 2.2: 提取 Enemy 到 entities/enemy.js，提取 Projectile 到 entities/projectile.js
 */
import { CONFIG } from './config.js';
import { drawFieldRelic } from './pixel/enemy_relic.js';
import { 
    adjustColorBrightness, lerpColor, lerp, hexToRgba, 
    Vec2, showToast, rotateTowards 
} from './utils/math_utils.js';
import { 
    Particle, SlashEffect, PierceCutEffect, CollectionBeam, Shockwave, ImpactBlastWave, AssimilationPulseWave, LaserBeam,
    FloatingText, EnergyOrb, LightningBolt, FireWave,
    IceWave, DeathExplosion, HealWave,
    GreedyWheelEffect, DoomsdayClockEffect, BladeStormRing, BladeStormVortex, SwordScar, RewardDropEffect,
    MuzzleFlashV2, FiringBurst, AffixSkillVFX,
    BurnEffect, ElectrocuteEffect, VenomEffect, WindMarkEffect,
    BounceArcEffect, ScatterBurstEffect, EchoRippleEffect
} from './effects/particles.js';
import { getCampaignModifier } from './campaign/campaign_meta_talents.js';
import { hasRelic, relicSkillCap } from './relic_passives.js';
import { Enemy, setEnemyAudioProvider } from './entities/enemy.js';
import { Projectile, setProjectileAudioProvider } from './entities/projectile.js';
import { RUNE_DB } from './rune_config.js';
import {
    resolveEnhancedCollision,
    calcMagnusForce,
    decaySpin,
    getLayoutParams,
} from './plinko_physics.js';
import {
    getRuneIconSrc,
    getRelicIconSrc,
    getLootCapsuleSrc,
    getUiBitmap,
} from './bitmap_icons.js';
import { sb as _sb } from './utils/perf.js';
import { isPixelArtMode } from './render/art_mode.js';
import { drawFortuneDial, drawGhostPeg } from './pixel/fortune_wheel.js';
import { drawSonSword, drawSwordQi, drawSwordCut, drawCloneSpore } from './pixel/spell_entities.js';
import { pxDrawPeg, pxDrawBall, drawBallChargeAura } from './pixel/board_render.js';
import { runeArtById } from './pixel/art_registry.js';
import { ATTRIBUTE_STYLE } from './pixel/icons.js';
import { RAMPS } from './pixel/palette.js';
import {
    drawUnifiedOrb,
    drawMetallicMarble,
    resolveMarbleTier,
    resolveMarbleInnateStacks,
    getMarbleInnateCollected,
    normalizeMarbleTier,
} from './render/marble_craft_renderer.js';

// ==================== 音频依赖注入 (重构 v2) ====================
// 移除 Proxy 方案和 window.audio 依赖
// 改用依赖注入：由 core.js 在音频初始化后调用 setAudioProvider()
let _audioProvider = null;

/**
 * 设置音频提供者（由 core.js 调用）
 * @param {SoundManager} provider - SoundManager 实例
 */
function setAudioProvider(provider) {
    _audioProvider = provider;
    // [Task 2.2] 同步设置拆分出的子模块的音频提供者
    setEnemyAudioProvider(provider);
    setProjectileAudioProvider(provider);
}

/**
 * 安全的音频访问代理
 * 在 SoundManager 未初始化时，所有方法调用静默失败
 */
const audio = new Proxy({}, {
    get: (target, prop) => {
        if (_audioProvider) {
            const val = _audioProvider[prop];
            if (typeof val === 'function') {
                return val.bind(_audioProvider);
            }
            return val;
        }
        // 未初始化时返回空函数，静默失败
        if (prop === 'ctx') return null;
        if (prop === 'muted') return false;
        return () => {};
    }
});

// --- 游戏实体 ---
class MarbleDefinition {
    constructor(type, options = {}) {
        this.type = type || 'white';
        this.miracle = !!(options && typeof options === 'object' && options.miracle);
        const explicitRarity = typeof options === 'string'
            ? normalizeMarbleTier(options)
            : normalizeMarbleTier(options?.rarity || options?.tier);
        this.rarity = this.miracle
            ? 'transcendent'
            : (explicitRarity || resolveMarbleTier({ type: this.type, innateStacks: options?.innateStacks }));
        this.innateStacks = resolveMarbleInnateStacks(
            { type: this.type, rarity: this.rarity, miracle: this.miracle },
            options && typeof options === 'object' ? options.innateStacks : undefined
        );
        this.collected = []; 
        this.runeSlots = [];
        this.maxRuneSlots = 3;
        this.compiled = false; 
        this.recipe = null; 
        this.session = null; 
        this.innateApplied = false;

        // [Ver 14.1 Item 2] 全弹珠（含传奇/超凡弹珠）依品阶默认赋予 1–5 层对应属性（纯净白胚 white 保持基础 damage 不乱加元素）
        this._seedInnateCollected();
    }

    _seedInnateCollected() {
        this.collected = getMarbleInnateCollected(this.type, this.innateStacks);
        this.innateApplied = true;
        return this.collected;
    }

    applyRarityTier(rarity, innateStacks = null, extra = {}) {
        if (extra && extra.miracle !== undefined) this.miracle = !!extra.miracle;
        const nextRarity = this.miracle
            ? 'transcendent'
            : (normalizeMarbleTier(rarity) || this.rarity || resolveMarbleTier(this.type));
        this.rarity = nextRarity;
        this.innateStacks = resolveMarbleInnateStacks(
            { type: this.type, rarity: this.rarity, miracle: this.miracle },
            innateStacks
        );
        this._seedInnateCollected();
        return this;
    }

    normalizeRuneSlots() {
        const maxSlots = Math.max(0, this.maxRuneSlots || 3);
        this.runeSlots = (Array.isArray(this.runeSlots) ? this.runeSlots : [])
            .filter(slot => slot && slot.runeId && slot.element)
            .slice(0, maxSlots)
            .map(slot => ({
                runeId: slot.runeId,
                level: Math.max(1, Math.floor(slot.level || 1)),
                element: slot.element,
                statAmount: Math.max(1, Math.floor(slot.statAmount || slot.level || 1)),
                name: slot.name || slot.runeId,
                icon: slot.icon || '✦',
                rarity: slot.rarity || 'common',
            }));
        return this.runeSlots;
    }

    getRuneSlotCollected() {
        return this.normalizeRuneSlots().map(slot => ({
            type: slot.element,
            level: slot.statAmount,
            source: 'rune_slot',
            runeId: slot.runeId,
        }));
    }

    canFuseRune() {
        return this.normalizeRuneSlots().length < (this.maxRuneSlots || 3);
    }

    getName() {
        const display = CONFIG.ui.attributeDisplay[this.type];
        if (display) return `${display.name}弹珠`;

        return '未知弹珠';
    }

    getColor() {
        if (this.type === 'rainbow') return CONFIG.colors.marbleRainbow;
        const display = CONFIG.ui.attributeDisplay[this.type];
        if (display) return display.color;

        return CONFIG.colors.marbleWhite;
    }
}

/**
 * V15.4：可收集属性的钉型判定。机构钉（type='mech'）既不收集属性，
 * 也不参与同化 / 融合 / 回响 / 分裂。
 */
export function isCollectiblePegType(type) {
    return type !== 'normal' && type !== 'pink' && type !== 'mech';
}

class SpecialSlot {
    /**
     * 特殊槽位类（双钉子连线触发模式）
     * 弹珠穿越两个相邻钉子之间的连线区域时触发效果。
     * @param {number} x  - 第一个钉子的 x 坐标
     * @param {number} y  - 第一个钉子的 y 坐标
     * @param {number} x2 - 第二个钉子的 x 坐标
     * @param {number} y2 - 第二个钉子的 y 坐标
     * @param {string} type - 槽位类型 ('recall' | 'multicast' | 'split' | 'relic' | 'giant' | 'skill_point' | 'wheel' | 'launcher' | 'energy_wheel')
     */
    constructor(x, y, x2, y2, type, options = {}) {
        this.x = x;   this.y = y;
        this.x2 = x2; this.y2 = y2;
        // 保留 width 以便旧代码兼容（取两点距离）
        this.width = Math.hypot(x2 - x, y2 - y);
        this.height = 12; // 触发带宽（点到线段距离阈值）
        this.type = type;
        this.animTimer = 0;
        this.hit = false;
        this.persistent = !!options.persistent;
        this.activationCooldown = options.activationCooldown || 0;
        this.maxSessionCharges = options.maxSessionCharges || options.maxCharges || 1;
        this.launchSpeed = options.launchSpeed || 13;
        this.launchDirection = options.launchDirection ?? (-Math.PI / 2);
        this.rotationSpeed = options.rotationSpeed || 0;
        this.rodCount = options.rodCount || 5;
        this.spinRadius = options.spinRadius || 18;
        this.spinVisual = options.spinVisual !== false;
        this._cooldownTimer = 0;
        this._spinAngle = options.initialSpin || 0;
        this._globalActivations = 0;
        this._sessionHits = new WeakMap();
        // V15.4：'pinball' 时 draw() 不推进 update（冷却/自转由 phase_pinballTick 按 timeScale 推进）。
        this.tickOwner = options.tickOwner || null;
        this.moduleSlotIdx = Number.isInteger(options.moduleSlotIdx) ? options.moduleSlotIdx : null;
    }

    update(timeScale = 1) {
        this.animTimer += 0.05 * timeScale;
        if (this._cooldownTimer > 0) this._cooldownTimer = Math.max(0, this._cooldownTimer - timeScale);
        if (this.spinVisual) this._spinAngle += this.rotationSpeed * timeScale;
    }

    tryActivate(session) {
        if (!this.persistent && this.hit) return false;
        if (this.persistent && this._cooldownTimer > 0) return false;
        const limit = Math.max(0, this.maxSessionCharges || 0);
        const key = session && typeof session === 'object' ? session : null;
        const count = key ? (this._sessionHits.get(key) || 0) : this._globalActivations;
        if (limit > 0 && count >= limit) return false;
        if (key) this._sessionHits.set(key, count + 1);
        else this._globalActivations += 1;
        if (this.persistent) this._cooldownTimer = this.activationCooldown;
        else this.hit = true;
        return true;
    }

    getLaunchDirection() {
        if (this.launchDirection && typeof this.launchDirection === 'object') {
            const lx = Number.isFinite(this.launchDirection.x) ? this.launchDirection.x : 1;
            const ly = Number.isFinite(this.launchDirection.y) ? this.launchDirection.y : 0;
            const baseAngle = Math.atan2(ly, lx);
            const angle = baseAngle + (this.spinVisual ? this._spinAngle : 0);
            return { x: Math.cos(angle), y: Math.sin(angle) };
        }
        const base = Number.isFinite(this.launchDirection) ? this.launchDirection : (-Math.PI / 2);
        const angle = base + (this.spinVisual ? this._spinAngle : 0);
        return { x: Math.cos(angle), y: Math.sin(angle) };
    }

    /**
     * 绘制连线槽位：在两个钉子之间画发光连线，并在中点显示符号。
     * @param {CanvasRenderingContext2D} ctx
     */
    draw(ctx) {
        if (this.hit) return;
        // 大奖槽仅在点亮窗口内存在（未点亮不绘制，也不占用可读元素）。
        if (this.type === 'jackpot' && !this._pinballArmed && !(Number(this._pinballWindow) > 0)) return;
        if (this.tickOwner !== 'pinball') this.update(1);
        let color = '#fff'; let text = '';
        if (this.type === 'recall')        { color = CONFIG.colors.slotRecall;    text = '↺'; }
        else if (this.type === 'multicast')  { color = CONFIG.colors.slotMulticast; text = '+2'; }
        else if (this.type === 'split')      { color = CONFIG.colors.slotSplit;     text = '⑂'; }
        else if (this.type === 'relic')      { color = '#facc15';                   text = '🏆'; }
        else if (this.type === 'giant')      { color = CONFIG.colors.slotGiant;     text = '⬆️'; }
        else if (this.type === 'skill_point'){ color = CONFIG.colors.slotSkill;     text = '★'; }
        else if (this.type === 'wheel')      { color = CONFIG.colors.slotWheel;     text = '🎡'; }
        else if (this.type === 'launcher')   { color = CONFIG.colors.slotLauncher || '#22d3ee'; text = '↗'; }
        else if (this.type === 'energy_wheel') { color = CONFIG.colors.slotEnergyWheel || '#fde047'; text = '+3'; }
        else if (this.type === 'kickout')     { color = '#a855f7';                  text = '◉'; }
        else if (this.type === 'spinner')     { color = '#b8863b';                  text = '✳'; }
        else if (this.type === 'jackpot')     { color = '#fff7d6';                  text = '★'; }
        else if (this.type === 'ball_lock')   { color = '#b8863b';                  text = '⊂'; }

        const glow  = Math.sin(this.animTimer) * 5 + 12;          // 呼吸光晕 7~17
        const pulse = 0.65 + Math.sin(this.animTimer) * 0.2;      // 透明度脉冲 0.45~0.85
        const midX  = (this.x + this.x2) / 2;
        const midY  = (this.y + this.y2) / 2;

        ctx.save();

        // ===== 第一层：实线底层（保证连线始终可见） =====
        ctx.globalAlpha = pulse * 0.5;
        ctx.shadowBlur = _sb(glow * 0.8);
        ctx.shadowColor = color;
        ctx.strokeStyle = color;
        ctx.lineWidth   = 1.5;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x2, this.y2);
        ctx.stroke();

        // ===== 第二层：流动虚线叠层（魔法流动感） =====
        ctx.globalAlpha = pulse;
        ctx.shadowBlur = _sb(glow);
        ctx.lineWidth   = 2.5;
        ctx.setLineDash([5, 5]);
        // 流动速度：每帧向前移动，使用 animTimer 驱动而非 Date.now()
        ctx.lineDashOffset = -(this.animTimer * 3) % 10;
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x2, this.y2);
        ctx.stroke();

        ctx.setLineDash([]);

        // ===== 第三层：两端钉子锚点圆 =====
        ctx.globalAlpha = pulse;
        ctx.fillStyle   = color;
        ctx.shadowBlur = _sb(glow * 0.6);
        [[this.x, this.y], [this.x2, this.y2]].forEach(([ax, ay]) => {
            ctx.beginPath();
            ctx.arc(ax, ay, 5, 0, Math.PI * 2);
            ctx.fill();
        });

        // @perf-impact: New mechanism rods reuse fixed-path SpecialSlot drawing and _sb() shadow gating.
        if ((this.type === 'launcher' || this.type === 'energy_wheel') && this.spinVisual) {
            ctx.save();
            ctx.translate(midX, midY);
            ctx.rotate(this._spinAngle);
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.shadowBlur = _sb(glow);
            ctx.shadowColor = color;
            if (this.type === 'launcher') {
                ctx.beginPath();
                ctx.moveTo(-this.spinRadius * 0.3, 0);
                ctx.lineTo(this.spinRadius, 0);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(this.spinRadius, 0);
                ctx.lineTo(this.spinRadius - 5, -4);
                ctx.lineTo(this.spinRadius - 5, 4);
                ctx.closePath();
                ctx.fill();
            } else {
                const rods = Math.max(4, Math.min(6, this.rodCount || 5));
                for (let i = 0; i < rods; i++) {
                    const a = (Math.PI * 2 * i) / rods;
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.lineTo(Math.cos(a) * this.spinRadius, Math.sin(a) * this.spinRadius);
                    ctx.stroke();
                }
            }
            ctx.restore();
        }

        // ===== 第四层：中点符号文字（无背景圆）=====
        ctx.globalAlpha  = 1.0;
        ctx.shadowBlur = _sb(glow);
        ctx.shadowColor  = color;
        ctx.textAlign    = 'center';
        ctx.textBaseline = 'middle';
        ctx.font         = 'bold 13px sans-serif';
        ctx.fillStyle    = '#fff';
        ctx.fillText(text, midX, midY);

        ctx.restore();
    }
}

class FortuneWheel {
    constructor(game) {
        this.game = game;
        this.active = false;
        this.spinning = false;
        this.stopping = false;
        this._deactivateTimer = null; // [fix] 保存定时器引用以便清理
        
        this.pos = new Vec2(0, 0);
        this.radius = 120; // [修改] 加大半径，让它在屏幕中间更气派
        this.angle = 0;
        this.velocity = 0;
        this.friction = 0.977;
        
        this.slices = [];
        this.onFinish = null;
        
        // [修复] 动态构建 iconMap，确保同步 CONFIG.ui.attributeDisplay 中的所有属性
        this.iconMap = {};
        Object.keys(CONFIG.ui.attributeDisplay).forEach(key => {
            this.iconMap[key] = CONFIG.ui.attributeDisplay[key].icon;
        });
    }

    spin(x, y, collectedAttributes, callback, random = Math.random) {
        this.pos = new Vec2(x, y);
        this.active = true;
        this.spinning = true;
        this.stopping = false;
        this.onFinish = callback;
        this.velocity = 0.4 + random() * 0.2;
        this.angle = 0;

        // 构建扇区
        this.slices = [];
        
        // [修改] 1. 过滤不可叠加属性 (如 pierce, bounce, scatter, flying_sword 等通常不适合转盘直接翻倍)
        // 我们只允许元素属性和增幅属性进入转盘
        const stackableTypes = ["bounce","pierce","scatter",'damage', 'cryo', 'pyro', 'lightning', 'laser', 'wind', 'resonance', 'venom', 'overcharge', 'explosive'];
        
        // 统计当前弹珠拥有的可叠加属性
        const counts = {};
        collectedAttributes.forEach(item => {
            // [修复] 兼容字符串和对象格式
            const type = (typeof item === 'string') ? item : item.type;
            // 必须是可叠加类型，且在配置中有定义
            if (type && stackableTypes.includes(type) && CONFIG.ui.attributeDisplay[type]) {
                counts[type] = (counts[type] || 0) + 1;
            }
        });

        const validTypes = Object.keys(counts);
        
        // [修改] 2. 重构概率算法：扇区大小 = (当前拥有层数 * 基础权重)
        const weights = {};
        let totalWeight = 0;
        
        validTypes.forEach(type => {
            // 获取基础权重 (从 CONFIG.probabilities 获取，如果没有则默认为 1)
            const baseProb = CONFIG.probabilities[type] || 1;
            // 最终权重 = 基础权重 * (1 + counts[type] * 0.5)
            const weight = baseProb * (1 + counts[type] * 0.5);
            weights[type] = weight;
            totalWeight += weight;
        });

        // 如果没有有效属性，尝试加入一个保底的 'damage' 属性
        if (totalWeight === 0) {
            const fallbackType = 'damage';
            weights[fallbackType] = 1;
            totalWeight = 1;
            validTypes.push(fallbackType);
            counts[fallbackType] = 0;
        }

        let currentAngle = 0;
        const totalCollectedCount = Math.max(1, collectedAttributes.length || 0);
        Object.keys(weights).forEach(type => {
            const arc = (weights[type] / totalWeight) * Math.PI * 2;
            const display = CONFIG.ui.attributeDisplay[type];
            
            // Wheel rewards at least +50% of the current marble stack, so the lowest outcome is about x1.5.
            const minWheelBonus = Math.max(1, Math.ceil(totalCollectedCount * 0.5));
            const rewardCount = Math.max(minWheelBonus, Math.ceil((counts[type] || 0) * 0.5));
            const multiplierValue = 1 + rewardCount / totalCollectedCount;
            const multiplierLabel = `x${multiplierValue.toFixed(multiplierValue % 1 === 0 ? 0 : 1)}`;

            this.slices.push({
                type: type,
                startAngle: currentAngle,
                endAngle: currentAngle + arc,
                color: display ? display.color : '#ccc',
                icon: display ? display.icon : '❓',
                rewardCount: rewardCount, // 存储奖励层数
                count: rewardCount,       // [修复] 修复绘制时 s.count 为 undefined 的问题
                multiplierLabel
            });
            currentAngle += arc;
        });
    }

    update(timeScale) {
        if (!this.active) return;
        if (this.spinning) {
            this.angle += this.velocity * timeScale;
            this.angle %= (Math.PI * 2);

            if (this.stopping) {
                this.velocity *= Math.pow(this.friction, timeScale);
                if (this.velocity < 0.001) {
                    this.velocity = 0;
                    this.spinning = false;
                    this.finalizeResult();
                }
            } else {
                this.stopping = true;
            }
        }
    }

    getCurrentSlice() {
        let relAngle = (-Math.PI / 2) - this.angle;
        relAngle = relAngle % (Math.PI * 2);
        if (relAngle < 0) relAngle += Math.PI * 2;
        return this.slices.find(s => relAngle >= s.startAngle && relAngle < s.endAngle);
    }

    finalizeResult() {
        const winner = this.getCurrentSlice();
        if (winner && this.onFinish) {
            // [修改] 传递中奖类型和奖励层数
            this.onFinish(winner.type, winner.rewardCount);
        }
        if (this._deactivateTimer) clearTimeout(this._deactivateTimer); // [fix] 防止重复调用
        this._deactivateTimer = setTimeout(() => { 
            this.active = false;
            this._deactivateTimer = null;
        }, 1500); // 稍微延长展示时间
    }

    draw(ctx) {
        if (!this.active) return;
        if (isPixelArtMode()) { drawFortuneDial(ctx, this); return; }
        
        // 绘制半透明黑色背景遮罩，突出轮盘
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(0, 0, this.game.width, this.game.height);

        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        
        // --- 0. 绘制外发光 ---
        ctx.shadowBlur = _sb(30);
        ctx.shadowColor = '#fbbf24'; // 金色光晕

        // --- 1. 绘制豪华外框 (Rim) ---
        ctx.beginPath();
        ctx.arc(0, 0, this.radius + 12, 0, Math.PI * 2);
        const rimGrad = ctx.createLinearGradient(-this.radius, -this.radius, this.radius, this.radius);
        rimGrad.addColorStop(0, '#f59e0b'); // Amber-500
        rimGrad.addColorStop(0.5, '#fef3c7'); // Amber-100 (高光)
        rimGrad.addColorStop(1, '#b45309'); // Amber-700
        ctx.fillStyle = rimGrad;
        ctx.fill();
        ctx.shadowBlur = 0; // 关闭光晕绘制细节

        // 外框内圈描边
        ctx.beginPath();
        ctx.arc(0, 0, this.radius + 2, 0, Math.PI * 2);
        ctx.fillStyle = '#451a03'; // 深褐色底
        ctx.fill();

        // --- 2. 跑马灯灯泡 (Lights) ---
        const lightCount = 12;
        const time = Date.now();
        for(let i=0; i<lightCount; i++) {
            const la = (i / lightCount) * Math.PI * 2;
            const lx = Math.cos(la) * (this.radius + 7);
            const ly = Math.sin(la) * (this.radius + 7);
            
            // 灯泡闪烁逻辑 (跑马灯效果)
            const isOn = Math.floor(time / 100) % lightCount === i;
            
            ctx.beginPath();
            ctx.arc(lx, ly, 3, 0, Math.PI * 2);
            ctx.fillStyle = isOn ? '#ffffff' : '#78350f';
            if (isOn) {
                ctx.shadowBlur = _sb(5); ctx.shadowColor = '#fff';
            } else {
                ctx.shadowBlur = 0;
            }
            ctx.fill();
        }
        ctx.shadowBlur = 0;

        // --- 3. 绘制盘面 (旋转部分) ---
        ctx.save();
        ctx.rotate(this.angle);
        
        const activeSlice = this.stopping ? this.getCurrentSlice() : null;

        this.slices.forEach(s => {
            const isHighlighted = (activeSlice === s);

            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, this.radius, s.startAngle, s.endAngle);
            ctx.closePath();
            
            // 颜色处理
            ctx.fillStyle = s.color;
            ctx.fill();
            
            // 高亮叠加层
            if (isHighlighted && this.velocity < 0.1) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
                ctx.fill();
            }

            // 分割线
            ctx.strokeStyle = 'rgba(0,0,0,0.2)';
            ctx.lineWidth = 2;
            ctx.stroke();

            // 绘制 ICON 和 文字
            const midAngle = s.startAngle + (s.endAngle - s.startAngle) / 2;
            const iconDist = this.radius * 0.65;
            const ix = Math.cos(midAngle) * iconDist;
            const iy = Math.sin(midAngle) * iconDist;

            ctx.save();
            ctx.translate(ix, iy);
            ctx.rotate(midAngle + Math.PI / 2); 
            
            ctx.fillStyle = '#fff';
            ctx.shadowColor = 'rgba(0,0,0,0.8)';
            ctx.shadowBlur = _sb(4);
            
            ctx.font = '24px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(s.icon, 0, 5); // Icon
            
            // 如果该区域占比很小，就不显示文字
            if ((s.endAngle - s.startAngle) > 0.4) {
                 ctx.font = 'bold 12px sans-serif';
                 ctx.textBaseline = 'top';
                 ctx.fillText(s.multiplierLabel || `+${s.count}`, 0, 8); // 倍率/数量
            }
            
            ctx.restore();
        });

        ctx.restore(); // 结束盘面旋转

        // --- 4. 绘制中心装饰 (Center Hub) ---
        // 外圈
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fillStyle = rimGrad;
        ctx.fill();
        // 内圈
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        // 星星
        ctx.fillStyle = '#f59e0b';
        ctx.font = '16px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, 1);

        // --- 5. 绘制指针 (Pointer) ---
        ctx.restore(); // 回到无旋转状态
        
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y - this.radius - 5);
        
        // 指针阴影
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = _sb(5);
        
        ctx.beginPath();
        ctx.moveTo(-10, -5);
        ctx.lineTo(10, -5);
        ctx.lineTo(0, 15); // 向下指
        ctx.closePath();
        ctx.fillStyle = '#ef4444'; // 红色指针
        ctx.fill();
        
        // 指针铆钉
        ctx.beginPath();
        ctx.arc(0, -2, 4, 0, Math.PI*2);
        ctx.fillStyle = '#7f1d1d';
        ctx.fill();

        ctx.restore();
    }
}

// ==================== GhostPeg 菱形布局裂变回响虚影钉子 ====================
/**
 * 菱形钉盘专属：中段属性钉子被碰撞后有概率裂变出虚影钉子。
 * 虚影钉子半透明闪烁，存活 3 秒，弹珠碰撞后额外收集一次属性并消失。
 */
class GhostPeg {
    /**
     * @param {number} x - 虚影钉子 x
     * @param {number} y - 虚影钉子 y
     * @param {string} type - 属性类型（继承自来源钉子）
     * @param {number} level - 属性等级
     */
    constructor(x, y, type, level) {
        this.pos = new Vec2(x, y);
        this.radius = CONFIG.physics.pegRadius || 4;
        this.type = type;
        this.level = level || 1;
        this.life = 180;       // 存活 180 帧（约 3 秒）
        this.maxLife = 180;
        this.active = true;
        this.triggered = false; // 是否已被触发（触发后消失）
        this.angle = Math.random() * Math.PI * 2; // 旋转起始角
    }

    update(timeScale) {
        this.life -= timeScale;
        this.angle += 0.04 * timeScale;
        if (this.life <= 0 || this.triggered) this.active = false;
    }

    draw(ctx) {
        if (!this.active) return;
        if (isPixelArtMode()) { drawGhostPeg(ctx, this); return; }
        const x = this.pos.x, y = this.pos.y, r = this.radius;
        const lifeRatio = this.life / this.maxLife;
        const pulse = (Math.sin(Date.now() / 200) + 1) / 2;
        const alpha = lifeRatio * (0.5 + pulse * 0.35); // 生命越少越透明

        ctx.save();

        // 外圈旋转光晕（橙紫色）
        ctx.globalAlpha = alpha * 0.7;
        ctx.strokeStyle = '#c084fc'; // 紫色
        ctx.lineWidth = 1.5;
        ctx.shadowBlur = _sb(8 + pulse * 6);
        ctx.shadowColor = '#a855f7';
        ctx.setLineDash([3, 3]);
        ctx.lineDashOffset = -(this.angle * 10) % 6;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 内圈虚影主体
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0.9)');  // 内心橙色
        grad.addColorStop(0.6, 'rgba(168, 85, 247, 0.6)'); // 中间紫色
        grad.addColorStop(1, 'rgba(168, 85, 247, 0.1)');   // 边缘渐隐
        ctx.fillStyle = grad;
        ctx.shadowBlur = _sb(10 + pulse * 8);
        ctx.shadowColor = '#f97316';
        ctx.fill();

        // 中心小圆
        ctx.globalAlpha = alpha * 0.9;
        ctx.beginPath();
        ctx.arc(x, y, r * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.shadowBlur = _sb(4);
        ctx.fill();

        // 旋转小光点（两个对称小圆）
        const dotR = r * 0.18;
        const dotDist = r * 1.3;
        for (let i = 0; i < 2; i++) {
            const da = this.angle + i * Math.PI;
            const dx = Math.cos(da) * dotDist;
            const dy = Math.sin(da) * dotDist;
            ctx.globalAlpha = alpha * 0.8;
            ctx.beginPath();
            ctx.arc(x + dx, y + dy, dotR, 0, Math.PI * 2);
            ctx.fillStyle = '#fbbf24';
            ctx.shadowBlur = _sb(5);
            ctx.shadowColor = '#fbbf24';
            ctx.fill();
        }

        ctx.restore();
    }
}

// ==================== TriangleSideWheel 三角局布底部倍率转盘 ====================
/**
 * 三角钉盘专属：底部左右各一个小型倍率转盘。
 * 弹珠落入底部左右区域时自动触发，对当前已收集属性按倍率翻倍。
 * 转盘层次（从中心到边缘）：空（高概率）→ 1x → 2x → 3x → 5x（低概率）
 */
class TriangleSideWheel {
    /**
     * @param {number} x - 转盘中心 x
     * @param {number} y - 转盘中心 y
     * @param {'left'|'right'} side - 左侧还是右侧
     * @param {object} game - Game 实例
     */
    constructor(x, y, side, game) {
        this.x = x;
        this.y = y;
        this.side = side;
        this.game = game;
        this.radius = 48;          // 转盘展示半径（较小，不遇挡钉盘）
        this.triggerRadius = 55;   // 触发半径（稍大于展示半径）
        this.angle = 0;
        this.spinning = false;
        this.spinVelocity = 0;
        this.friction = 0.975;
        this.onFinish = null;
        this.active = true;        // 本转盘是否可被触发
        this.triggered = false;    // 当前帧是否已被触发（防重复）
        this.cooldown = 0;         // 触发后冷却帧数
        this.resultMultiplier = 0; // 最后一次结果倍率（用于展示）
        this.resultTimer = 0;      // 结果展示计时

        // 转盘层次配置：[{label, multiplier, weight, color}]
        // 设计原则：越边缘概率越低但倍率越高
        this.slices = [
            { label: '空',  multiplier: 0, weight: 30, color: '#475569' },  // 空（高概率，靠近中心）
            { label: '1x',  multiplier: 1, weight: 25, color: '#3b82f6' },  // 1倍
            { label: '2x',  multiplier: 2, weight: 20, color: '#10b981' },  // 2倍
            { label: '3x',  multiplier: 3, weight: 15, color: '#f59e0b' },  // 3倍
            { label: '5x',  multiplier: 5, weight: 10, color: '#ef4444' },  // 5倍（低概率，边缘）
        ];
        // 根据 weight 计算每个层的弧度
        const totalWeight = this.slices.reduce((s, sl) => s + sl.weight, 0);
        let ang = 0;
        this.slices.forEach(sl => {
            sl.startAngle = ang;
            sl.arc = (sl.weight / totalWeight) * Math.PI * 2;
            sl.endAngle = ang + sl.arc;
            ang += sl.arc;
        });
    }

    /**
     * 触发转盘旋转
     * @param {Function} callback - 结束回调，传入 multiplier
     */
    spin(callback, random = Math.random) {
        if (this.spinning) return;
        this.spinning = true;
        this.spinVelocity = 0.35 + random() * 0.15;
        this.angle = random() * Math.PI * 2;
        this.onFinish = callback;
        this.triggered = true;
        this.cooldown = 90; // 触发后 90 帧冷却
    }

    /**
     * 获取当前指针指向的层
     */
    getCurrentSlice() {
        // 指针在顶部（-PI/2），转盘顺时针旋转
        let relAngle = (-Math.PI / 2 - this.angle) % (Math.PI * 2);
        if (relAngle < 0) relAngle += Math.PI * 2;
        return this.slices.find(s => relAngle >= s.startAngle && relAngle < s.endAngle) || this.slices[0];
    }

    update(timeScale) {
        if (this.cooldown > 0) this.cooldown -= timeScale;
        if (this.resultTimer > 0) this.resultTimer -= timeScale;
        if (!this.spinning) return;

        this.angle += this.spinVelocity * timeScale;
        this.angle %= Math.PI * 2;
        this.spinVelocity *= Math.pow(this.friction, timeScale);

        if (this.spinVelocity < 0.005) {
            this.spinVelocity = 0;
            this.spinning = false;
            const winner = this.getCurrentSlice();
            this.resultMultiplier = winner.multiplier;
            this.resultTimer = 120; // 展示 120 帧
            if (this.onFinish) this.onFinish(winner.multiplier, winner.label, winner.color);
        }
    }

    draw(ctx) {
        if (isPixelArtMode()) { drawFortuneDial(ctx, this, true); return; }
        const x = this.x, y = this.y, r = this.radius;
        const pulse = (Math.sin(Date.now() / 500) + 1) / 2;

        ctx.save();

        // 外发光
        ctx.shadowBlur = _sb(10 + pulse * 8);
        ctx.shadowColor = this.spinning ? '#fbbf24' : 'rgba(100,150,255,0.5)';

        // 外框
        ctx.beginPath();
        ctx.arc(x, y, r + 6, 0, Math.PI * 2);
        const rimGrad = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
        rimGrad.addColorStop(0, '#f59e0b');
        rimGrad.addColorStop(0.5, '#fef3c7');
        rimGrad.addColorStop(1, '#b45309');
        ctx.fillStyle = rimGrad;
        ctx.fill();
        ctx.shadowBlur = 0;

        // 内圈底色
        ctx.beginPath();
        ctx.arc(x, y, r + 1, 0, Math.PI * 2);
        ctx.fillStyle = '#1e1b4b';
        ctx.fill();

        // 绘制层级山带（旋转部分）
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(this.angle);
        this.slices.forEach(sl => {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, r, sl.startAngle, sl.endAngle);
            ctx.closePath();
            ctx.fillStyle = sl.color;
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.25)';
            ctx.lineWidth = 1;
            ctx.stroke();

            // 文字标注
            const midAngle = sl.startAngle + sl.arc / 2;
            const tx = Math.cos(midAngle) * r * 0.62;
            const ty = Math.sin(midAngle) * r * 0.62;
            ctx.save();
            ctx.translate(tx, ty);
            ctx.rotate(midAngle + Math.PI / 2);
            ctx.fillStyle = '#fff';
            ctx.font = `bold ${sl.arc > 0.5 ? 11 : 9}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowBlur = _sb(3);
            ctx.shadowColor = 'rgba(0,0,0,0.8)';
            ctx.fillText(sl.label, 0, 0);
            ctx.restore();
        });
        ctx.restore();

        // 中心装饰
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#fef3c7';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();

        // 指针（小三角，指向顶部）
        ctx.save();
        ctx.translate(x, y - r - 3);
        ctx.beginPath();
        ctx.moveTo(-6, -4);
        ctx.lineTo(6, -4);
        ctx.lineTo(0, 8);
        ctx.closePath();
        ctx.fillStyle = '#ef4444';
        ctx.shadowBlur = _sb(4);
        ctx.shadowColor = '#ef4444';
        ctx.fill();
        ctx.restore();

        // 如果刚出结果，展示大字
        if (this.resultTimer > 0 && !this.spinning) {
            const alpha = Math.min(1, this.resultTimer / 30);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.font = 'bold 22px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fff';
            ctx.shadowBlur = _sb(12);
            ctx.shadowColor = '#fbbf24';
            const label = this.resultMultiplier === 0 ? '空' : `${this.resultMultiplier}x!`;
            ctx.fillText(label, x, y - r - 20);
            ctx.restore();
        }

        // 待触发时的呼吸光晕
        if (!this.spinning && this.cooldown <= 0 && this.resultTimer <= 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, r + 6 + pulse * 4, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 191, 36, ${0.3 + pulse * 0.4})`;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
        }

        ctx.restore();
    }
}

class Peg {
    constructor(x, y, type = 'normal') {
        this.pos = new Vec2(x, y); 
        this.radius = CONFIG.physics.pegRadius || 4;
        this.type = type; 
        this.lit = false; 
        this.litTimer = 0; 
        this.cooldownTimer = 0; // 当前剩余冷却帧数
        this.dynamicCooldown = CONFIG.gameplay.hitCooldowns || 12; // 当前触发间隔（会累加和衰减）
        
        //  缩放动画属性
        this.scale = 1.0; 
        this.lightIntensity = 0; // 光照强度 (0~1)
        this.lightAngle = 0;     // 光源方向 (弧度)
        this.level = 1;
        this.maxLevel = 3;
        this.row = -1;
        this.col = -1;
        this.mirrorIdx = -1; // 存储镜像钉子在 game.pegs 中的索引
        this.frozenTurns = 0;  // 遗留 Peg 冻结剩余回合数（> 0 时不可触发）；当前 Boss 机制不再写入
        this.shape = 'circle';
        this.segment = null;
        this.thickness = this.radius * 2;
        // --- [物理增强] 钉子被击中时的旋转角度（视觉反馈）---
        this.impactAngle = 0;    // 当前旋转角度（弧度）
        this.impactSpin = 0;     // 被击中时的角速度（逐帧衰减）
        // --- [布局位置标记] 特殊钉盘中功能性位置的视觉标识 ---
        // 由 game_phase.initPachinko 在钉子创建后写入，用于 draw 方法绘制专属样式
        this.layoutRole = null;  // 'diamond_mid'|'sparse_narrow'|'wide_edge'|'triangle_funnel'|'mirror_center'
        // --- [Ver 12.0] 钉子同化光环脉冲计时 ---
        this.assimilationPulseTimer = 0;
        this.assimilationPulseColor = null;
    }
    getColor() {
        let color = CONFIG.colors.peg;

        // V15.4 机构：黄铜体 + 暗铁描边（禁用元素色 / 洋红系）。
        if (this.type === 'mech') {
            if (this.mech?.kind === 'drop_target' && this.mech.down) return '#2a2233';
            return '#b8863b';
        }

        if (this.type === 'flying_sword') {
            if (this.level === 3) return CONFIG.colors.flying_sword_lv3;
            if (this.level === 2) return CONFIG.colors.flying_sword_lv2;
            return CONFIG.colors.flying_sword;
        }
        if (this.type === 'wind') {
            if (this.level === 3) return CONFIG.colors.matWind_lv3;
            if (this.level === 2) return CONFIG.colors.matWind_lv2;
            return CONFIG.colors.matWind;
        }

        switch(this.type) {
            case 'bounce': color = CONFIG.colors.matBounce; break;
            case 'pierce': color = CONFIG.colors.matPierce; break;
            case 'scatter': color = CONFIG.colors.matScatter; break;
            case 'damage': color = CONFIG.colors.matDamage; break;
            case 'cryo': color = CONFIG.colors.matCryo; break;
            case 'pyro': color = CONFIG.colors.matPyro; break;
            case 'lightning': color = CONFIG.colors.matLightning; break;
            case 'echo': color = CONFIG.colors.matEcho; break;
            case 'overcharge': color = CONFIG.colors.matOvercharge; break;

            case 'wind': color = CONFIG.colors.matWind; break;
            case 'pink': color = CONFIG.colors.pegPink; break;
            case 'laser': color = CONFIG.colors.laser; break;
            case 'resonance': color = CONFIG.colors.resonance; break;
            case 'venom': color = CONFIG.colors.matVenom; break;
        }
        return color
    }
    // [新增] 升级方法
    upgrade() {
        if (this.level < this.maxLevel) {
            this.level++;
            // 升级特效 (视觉缩放 + 播放强力音效)
            this.scale = 2.5; 
            this.lit = true;
            this.litTimer = 30;
            this.lightSource = 'upgrade';
            return true; // 升级成功
        }
        return false; // 已满级
    }
    // 在 Peg 类中新增此方法
    /**
     * @method drawShadow
     * @description 绘制高级动态阴影 (距离衰减 + 形状透视)
     */
    // --- 在 Peg 类中替换此方法 ---
    // --- 在 Peg 类中替换此方法 ---
    drawShadow(ctx, lightPos, lightRadius) {
        if (isPixelArtMode()) return; // 像素钉自带明暗，不叠软阴影
        const dx = this.pos.x - lightPos.x;
        const dy = this.pos.y - lightPos.y;
        const distSq = dx * dx + dy * dy;

        // 1. 基础剔除：超出光照范围不画
        if (distSq > lightRadius * lightRadius) return;

        const dist = Math.sqrt(distSq);

        // --- [核心修改]：透明度随距离衰减 ---
        
        let alpha = 0;
        const isGlobalLight = lightRadius > 2000; // 判断是否为全局环境光

        if (isGlobalLight) {
            // A. 全局光 (倾斜产生的)：
            // 保持淡淡的影子，随距离轻微衰减，模拟大气透视
            alpha = Math.max(0.05, 0.25 - (dist / 1500));
        } else {
            // B. 弹珠光 (Drop Ball)：
            // 这是一个点光源，光强衰减很快。
            // 计算归一化距离 t (0.0 = 光源中心, 1.0 = 光照边缘)
            const t = dist / lightRadius;
            
            // 使用非线性衰减 (1-t)^2，让阴影在边缘消失得更自然柔和
            // 基础浓度 0.5 -> 边缘 0
            alpha = 0.42 * Math.pow(1 - t, 2);
            
            // 如果太淡了就直接不画，节省性能
            if (alpha < 0.01) return;
        }

        // --- [参数]：阴影长度与形态 ---
        // 弹珠光的光源高度较低 (lightZ 小)，所以阴影会拉得比较长，但不应太离谱
        const lightZ = isGlobalLight ? 850 : 120; // 弹珠光 Z轴高度较低
        const pegZ = 5;     // 钉子高度
        
        // 透视公式
        let shadowLen = (dist * pegZ) / lightZ * 30; 
        
        // 长度限制
        shadowLen = Math.min(shadowLen, isGlobalLight ? 25 : 60); 

        // 扩散系数：离光源越远，阴影末端越散开
        const spreadFactor = 1.0 + (dist / 420); 

        // --- 以下绘制逻辑保持不变 ---
        const angle = Math.atan2(dy, dx);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const r = this.radius * 0.8; 
        const px = -sin * r; 
        const py = cos * r;
        const ax = this.pos.x + px;
        const ay = this.pos.y + py;
        const bx = this.pos.x - px;
        const by = this.pos.y - py;
        const tipX = this.pos.x + cos * shadowLen;
        const tipY = this.pos.y + sin * shadowLen;
        const endPx = px * spreadFactor;
        const endPy = py * spreadFactor;
        const cx = tipX - endPx; 
        const dx_end = tipX + endPx;
        const cy = tipY - endPy; 
        const dy_end = tipY + endPy;

        ctx.save();
        // 径向渐变：从钉子根部(深)到阴影末端(浅)
        const grad = ctx.createRadialGradient(
            this.pos.x, this.pos.y, r,
            this.pos.x, this.pos.y, shadowLen + r
        );
        // 颜色也随距离 alpha 变化
        grad.addColorStop(0, `rgba(15, 23, 42, ${alpha})`);
        grad.addColorStop(1, `rgba(15, 23, 42, 0)`);
        
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(dx_end, dy_end);
        ctx.quadraticCurveTo(tipX + cos * 3, tipY + sin * 3, cx, cy);
        ctx.lineTo(bx, by);
        ctx.closePath();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fill();
        ctx.restore();
    }
    resetLight() {
        this.lightIntensity = 0;
    }
    // [新增] 重置冷却
    resetCooldown() {
        this.cooldownTimer = 0;
        this.dynamicCooldown = CONFIG.gameplay.hitCooldowns || 12;
        this.decayTimer = 0;
    }
    //  计算来自某个光源的影响
    calculateLight(sourcePos, lightRadius) {
        const dx = sourcePos.x - this.pos.x;
        const dy = sourcePos.y - this.pos.y;
        const distSq = dx*dx + dy*dy;
        const radiusSq = lightRadius * lightRadius;

        // 如果在光照范围内
        if (distSq < radiusSq) {
            const dist = Math.sqrt(distSq);
            // 计算强度：距离越近越亮 (线性衰减)
            const intensity = 1.0 - (dist / lightRadius);
            
            // 简单的光照叠加逻辑：取最大值，或者累加
            // 这里我们取最大值，保证光照方向明确
            if (intensity > this.lightIntensity) {
                this.lightIntensity = intensity;
                this.lightAngle = Math.atan2(dy, dx); // 计算指向光源的角度
            }
        }
    }
    /**
     * 钉子被击中
     * @param {number} impactSpeed - 撞击速度
     */
    hit(impactSpeed = 5) { 
        this.lit = true; 
        this.litTimer = 8;
        this.lightSource = 'contact';
        
        // [修改] 动态冷却逻辑
        // 1. 设置当前冷却计时器为当前的动态冷却时间
        this.cooldownTimer = this.dynamicCooldown;
        
        // 2. 增加下次触发的冷却时间 (默认 +5 帧)
        const addAmount = CONFIG.gameplay.pegCooldownAdd || 5;
        this.dynamicCooldown += addAmount;
        
        // 速度越快，视觉缩放越大；保持克制，避免被误读成弹珠。
        this.scale = 1.18 + Math.min(impactSpeed / 38, 0.16); 

        // --- [物理增强] 被击中时产生旋转角速度（视觉反馈）---
        // 弹珠被切向摩擦力作用后，钉子会轻微旋转，这是真实物理现象
        // 旋转方向随机（模拟切向力方向不确定性），速度越大旋转越快
        const spinDir = Math.random() < 0.5 ? 1 : -1;
        this.impactSpin = spinDir * Math.min(impactSpeed * 0.025, 0.14);

        // 将速度传递给音效管理器
        audio.playHit(this.type, impactSpeed); 
    }
    // @perf-impact: Barrier pegs reuse Peg shadow gates and draw thick forged-iron/brass bevelled plates; no text or extra particles.
    drawBarrierPeg(ctx, color, isLit) {
        if (!this.segment) return;
        const _perfBudgetPeg = typeof game !== 'undefined' && game.perfQualityLevel
            ? CONFIG.performance[game.perfQualityLevel]
            : CONFIG.performance.high;
        const x1 = this.segment.x1;
        const y1 = this.segment.y1;
        const x2 = this.segment.x2;
        const y2 = this.segment.y2;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const segLen = Math.max(1, Math.hypot(dx, dy));
        const angle = Math.atan2(dy, dx);
        const rawW = (this.thickness || this.radius * 2) * this.scale;
        const plateH = Math.max(9.5, rawW * 1.15);
        const halfH = plateH / 2;

        ctx.save();
        ctx.translate(x1, y1);
        ctx.rotate(angle);

        // 1. 底部立体投影（固定偏右下）
        if (_perfBudgetPeg.pegSoftShadow) {
            ctx.save();
            ctx.fillStyle = 'rgba(4, 6, 14, 0.45)';
            ctx.beginPath();
            ctx.roundRect(-halfH + 2, -halfH + 3.5, segLen + plateH, plateH, halfH);
            ctx.fill();
            ctx.restore();
        }

        // 2. 深黑锻铁厚边框外壳
        ctx.fillStyle = '#090c14';
        ctx.beginPath();
        ctx.roundRect(-halfH - 1.2, -halfH - 1.2, segLen + plateH + 2.4, plateH + 2.4, halfH + 1.2);
        ctx.fill();

        // 3. 厚实古铜/锻铁斜切金属本体
        const bodyGrad = ctx.createLinearGradient(0, -halfH, 0, halfH);
        if (isLit) {
            bodyGrad.addColorStop(0, '#fff7cc');
            bodyGrad.addColorStop(0.35, '#efc75a');
            bodyGrad.addColorStop(0.75, '#a87418');
            bodyGrad.addColorStop(1, '#4f3212');
        } else {
            bodyGrad.addColorStop(0, '#c29242');
            bodyGrad.addColorStop(0.28, '#8a5d22');
            bodyGrad.addColorStop(0.68, '#3a333d');
            bodyGrad.addColorStop(1, '#181a24');
        }
        ctx.fillStyle = bodyGrad;
        if (isLit) {
            ctx.shadowBlur = _sb(12);
            ctx.shadowColor = color || '#fde68a';
        }
        ctx.beginPath();
        ctx.roundRect(-halfH, -halfH, segLen + plateH, plateH, halfH);
        ctx.fill();
        ctx.shadowBlur = 0;

        // 4. 金属倒角高光棱边（上沿）与暗槽边（下沿）
        ctx.strokeStyle = isLit ? 'rgba(255, 251, 235, 0.92)' : 'rgba(253, 233, 166, 0.56)';
        ctx.lineWidth = Math.max(1.2, plateH * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-halfH * 0.35, -halfH + 1.5);
        ctx.lineTo(segLen + halfH * 0.35, -halfH + 1.5);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(7, 6, 12, 0.68)';
        ctx.lineWidth = Math.max(1.1, plateH * 0.14);
        ctx.beginPath();
        ctx.moveTo(-halfH * 0.35, halfH - 1.3);
        ctx.lineTo(segLen + halfH * 0.35, halfH - 1.3);
        ctx.stroke();

        // 5. 内嵌古铜锻纹脊线
        ctx.strokeStyle = isLit ? 'rgba(255, 255, 255, 0.6)' : 'rgba(210, 156, 42, 0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(Math.max(4, segLen - 4), 0);
        ctx.stroke();

        // 6. 两端锻铁黄铜铆钉封头
        const rivetR = Math.max(2.2, halfH * 0.46);
        for (const rx of [0, segLen]) {
            ctx.fillStyle = '#1b171f';
            ctx.beginPath();
            ctx.arc(rx, 0, rivetR + 0.9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = isLit ? '#fef3c7' : '#d29c2a';
            ctx.beginPath();
            ctx.arc(rx, 0, rivetR, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
            ctx.beginPath();
            ctx.arc(rx - rivetR * 0.32, -rivetR * 0.32, Math.max(0.7, rivetR * 0.32), 0, Math.PI * 2);
            ctx.fill();
        }

        if (this.cooldownTimer > 0) {
            ctx.globalAlpha = 0.38;
            ctx.fillStyle = 'rgba(10, 14, 24, 0.82)';
            ctx.beginPath();
            ctx.roundRect(-halfH, -halfH, segLen + plateH, plateH, halfH);
            ctx.fill();
        }
        ctx.restore();
    }
    drawAssimilationHalo(ctx, baseRadius) {
        if (!this.assimilationPulseTimer || this.assimilationPulseTimer <= 0) return;
        const progress = 1 - Math.min(1, this.assimilationPulseTimer / 42);
        const alpha = Math.max(0, 1 - progress);
        const haloColor = this.assimilationPulseColor || this.getColor() || '#fbbf24';
        const ringR = (baseRadius || 4) + 3 + progress * 22;
        ctx.save();
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = Math.max(1.2, 2.8 * (1 - progress * 0.6));
        ctx.shadowBlur = _sb(12 * alpha);
        ctx.shadowColor = haloColor;
        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        if (progress < 0.72) {
            const innerR = (baseRadius || 4) + 1.5 + progress * 12;
            ctx.globalAlpha = (1 - progress / 0.72) * 0.75;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, innerR, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
    }
    // --- 替换 Peg 类的 draw 方法 ---
    // @section:peg_shadow_and_transform - 软阴影与碰撞旋转变换初始化
    draw(ctx, baseRadius, tilt = {x:0, y:0}) {
        // [像素风] 菱形石钉 + 属性核心（src/pixel/board_render.js）；线段障碍钉仍走原路径
        if (isPixelArtMode() && pxDrawPeg(ctx, this, baseRadius)) {
            this.drawAssimilationHalo(ctx, baseRadius);
            return;
        }
        const currentRadius = baseRadius * this.scale;
        const isSpecial = this.type !== 'normal';
        const isLit = this.lit;
        const color = this.getColor();
        if (this.shape === 'barrier') {
            this.drawBarrierPeg(ctx, color, isLit);
            return;
        }
        if (this.type === 'mech') {
            // 机构：黄铜实心帽 / 梯形靶牌，激活时紫环；禁用元素四色。
            const r = Math.max(2, currentRadius);
            ctx.save();
            ctx.translate(this.pos.x, this.pos.y);
            ctx.globalAlpha = 0.96;
            ctx.fillStyle = this.mech?.kind === 'drop_target' && this.mech.down ? '#2a2233' : '#b8863b';
            ctx.strokeStyle = isLit ? '#a855f7' : '#2a2233';
            ctx.lineWidth = 2;
            if (this.mech?.kind === 'drop_target') {
                const tw = r * 2.4;
                const th = r * 1.35;
                ctx.beginPath();
                ctx.rect(-tw / 2, -th / 2, tw, th);
                ctx.fill();
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
            if (isLit) {
                ctx.globalAlpha = 0.55;
                ctx.beginPath();
                ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();
            return;
        }

        // --- [T3] 软阴影：在钉子正下方绘制压扁的椭圆阴影，模拟物体「浮」在场地上的感觉 ---
        // [自适应性能] pegSoftShadow 开关：低端模式下跳过此段绘制
        const _perfBudgetPeg = typeof game !== 'undefined' && game.perfQualityLevel
            ? CONFIG.performance[game.perfQualityLevel]
            : CONFIG.performance.high;
        if (_perfBudgetPeg.pegSoftShadow) {
            ctx.save();
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.beginPath();
            ctx.ellipse(this.pos.x, this.pos.y + currentRadius + 3, currentRadius * 0.85, currentRadius * 0.22, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // --- [物理增强] 被击中旋转变换 ---
        // 弹珠碰击钉子时，钉子会轻微旋转（切向摩擦力的视觉表现）
        if (this.impactAngle !== 0) {
            ctx.save();
            ctx.translate(this.pos.x, this.pos.y);
            ctx.rotate(this.impactAngle);
            ctx.translate(-this.pos.x, -this.pos.y);
        }

        // 1. 绘制基础圆形钉子
        const pegCapRadius = currentRadius * 1.14;
        const pegInnerRadius = currentRadius * 0.58;
        const drawPegPlate = (radius) => {
            const radiusY = radius * 0.86;
            ctx.beginPath();
            ctx.moveTo(this.pos.x, this.pos.y - radiusY);
            ctx.lineTo(this.pos.x + radius, this.pos.y);
            ctx.lineTo(this.pos.x, this.pos.y + radiusY);
            ctx.lineTo(this.pos.x - radius, this.pos.y);
            ctx.closePath();
        };

        drawPegPlate(pegCapRadius);
        
// @section:peg_base_fill_and_glow - 基础圆形填充与发光效果
        
        if (this.type === 'laser') {
            ctx.shadowBlur = _sb(isLit ? 8 : 3);
            ctx.shadowColor = CONFIG.colors.laser;
            ctx.fillStyle = isLit ? '#ffffff' : color;
        } else if (this.type === 'wind') {
            // 风属性钉子使用特殊的脉冲发光
            const pulse = (Math.sin(Date.now() / 300) + 1) / 2;
            ctx.shadowBlur = _sb((isLit ? 8 : 4) + pulse * (isLit ? 5 : 2));
            ctx.shadowColor = CONFIG.colors.matWind;
            ctx.fillStyle = isLit ? '#ffffff' : color;
        } else if (this.type === 'resonance') {
            const pulse = (Math.sin(Date.now() / 400) + 1) / 2;
            ctx.shadowBlur = _sb((isLit ? 7 : 4) + pulse * (isLit ? 5 : 2));
            ctx.shadowColor = CONFIG.colors.resonance;
            ctx.fillStyle = isLit ? '#ffffff' : color;
        } else if (this.type === 'venom') {
            const pulse = (Math.sin(Date.now() / 500) + 1) / 2;
            ctx.shadowBlur = _sb((isLit ? 6 : 3) + pulse * (isLit ? 4 : 2));
            ctx.shadowColor = CONFIG.colors.matVenom;
            ctx.fillStyle = isLit ? '#ffffff' : color;
        } else if (isLit) {
            ctx.fillStyle = '#ffffff';
            ctx.shadowBlur = _sb(9);
            ctx.shadowColor = '#ffffff';
        } else {
            ctx.fillStyle = color;
            ctx.shadowBlur = 0; 
        }
        ctx.fill();

        // @perf-impact: Peg rivet plate - cheap polygon/stroke/fill only, no gradients or extra blur.
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'miter';

        ctx.lineWidth = Math.max(1.1, currentRadius * 0.26);
        ctx.strokeStyle = isLit ? 'rgba(15, 23, 42, 0.74)' : 'rgba(226, 232, 240, 0.58)';
        drawPegPlate(pegCapRadius + 0.15);
        ctx.stroke();

        ctx.lineWidth = Math.max(0.8, currentRadius * 0.14);
        ctx.strokeStyle = isLit ? 'rgba(255, 255, 255, 0.62)' : 'rgba(255, 255, 255, 0.34)';
        drawPegPlate(pegInnerRadius);
        ctx.stroke();

        ctx.strokeStyle = isLit ? 'rgba(255, 255, 255, 0.7)' : 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = Math.max(0.8, currentRadius * 0.16);
        ctx.beginPath();
        ctx.moveTo(this.pos.x - currentRadius * 0.42, this.pos.y - currentRadius * 0.3);
        ctx.lineTo(this.pos.x + currentRadius * 0.28, this.pos.y - currentRadius * 0.42);
        ctx.stroke();

        ctx.strokeStyle = isLit ? 'rgba(15, 23, 42, 0.44)' : 'rgba(15, 23, 42, 0.62)';
        ctx.lineWidth = Math.max(1, currentRadius * 0.22);
        ctx.beginPath();
        ctx.moveTo(this.pos.x - currentRadius * 0.36, this.pos.y + currentRadius * 0.38);
        ctx.lineTo(this.pos.x + currentRadius * 0.42, this.pos.y + currentRadius * 0.28);
        ctx.stroke();

        ctx.strokeStyle = isLit ? 'rgba(15, 23, 42, 0.46)' : 'rgba(15, 23, 42, 0.66)';
        ctx.lineWidth = Math.max(1, currentRadius * 0.18);
        ctx.beginPath();
        ctx.moveTo(this.pos.x - currentRadius * 0.24, this.pos.y);
        ctx.lineTo(this.pos.x + currentRadius * 0.24, this.pos.y);
        ctx.stroke();
        ctx.restore();

        // --- [T3] Peg 发光底部光晕（全局光照模拟）：为特殊/发光钉子绘制彩色地面光晕 ---
        // [自适应性能] pegGlowHalo 开关：中端及以下关闭（每帧径向渐变 + lighter 叠加）
        // @perf-impact: Peg halo retained under pegGlowHalo budget, with reduced radius/alpha for focus balance.
        if ((isSpecial || isLit) && _perfBudgetPeg.pegGlowHalo) {
            ctx.save();
            const glowColor = this.getColor();
            const glowAlpha = hexToRgba(glowColor, isLit ? 0.12 : 0.07);
            const glowGrad = ctx.createRadialGradient(
                this.pos.x, this.pos.y, 0,
                this.pos.x, this.pos.y, currentRadius * 2.4
            );
            glowGrad.addColorStop(0, glowAlpha);
            glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = glowGrad;
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, currentRadius * 2.4, 0, Math.PI * 2);
            // @section:peg_type_icons - 各属性钉子专属图标绘制
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            ctx.restore();
        }

        // 恢复 Context 状态
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';

        // [新增] 绘制冷却视觉反馈 (灰色圆弧 Slice)
        if (this.cooldownTimer > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(this.pos.x, this.pos.y);
            
            // 计算冷却比例 (当前剩余时间 / 总冷却时间)
            const cooldownProgress = this.cooldownTimer / this.dynamicCooldown;
            
            // 绘制半透明深灰色扇形 (Slice)
            // 从顶部开始，逆时针减少或顺时针增加
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.arc(this.pos.x, this.pos.y, currentRadius + 1, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * cooldownProgress));
            ctx.fill();
            
            // 添加一个细边框让它更明显
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = 1;
            ctx.stroke();
            
            ctx.restore();
        }

        // 2. 特殊绘制：如果是飞剑钉子，在圆钉子上绘制剑纹
        if (this.type === 'flying_sword') {
            this.drawSwordPeg(ctx, currentRadius, isLit);
        }
        // 特殊绘制：如果是风属性钉子，绘制风旋图标
        if (this.type === 'wind') {
            this.drawWindPeg(ctx, currentRadius, isLit);
        }

// @section:peg_border_and_level_pip - 钉子边框、等级指示器与光照反光

        // ==================== [特殊钉子样式标识] ====================
        // 每种属性钉子在圆形内部绘制专属几何符文，一眼可辨
        if (this.type === 'cryo')      this.drawCryoPeg(ctx, currentRadius, isLit);
        if (this.type === 'pyro')      this.drawPyroPeg(ctx, currentRadius, isLit);

        if (this.type === 'bounce')    this.drawBouncePeg(ctx, currentRadius, isLit);
        if (this.type === 'pierce')    this.drawPiercePeg(ctx, currentRadius, isLit);
        if (this.type === 'scatter')   this.drawScatterPeg(ctx, currentRadius, isLit);
        if (this.type === 'damage')    this.drawDamagePeg(ctx, currentRadius, isLit);
        if (this.type === 'laser')     this.drawLaserPeg(ctx, currentRadius, isLit);
        if (this.type === 'pink')      this.drawPinkPeg(ctx, currentRadius, isLit);
        if (this.type === 'resonance') this.drawResonancePeg(ctx, currentRadius, isLit);
        if (this.type === 'venom')     this.drawVenomPeg(ctx, currentRadius, isLit);

        // [legacy] Peg 冻结蓝色光晕（当前 Boss 机制不再写入）
        if (this.frozenTurns > 0) {
            const pulse = (Math.sin(Date.now() / 400) + 1) / 2;
            ctx.save();
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, currentRadius + 3 + pulse * 2, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(56, 189, 248, ${0.6 + pulse * 0.4})`; // 冰蓝色
            ctx.lineWidth = 2;
            ctx.shadowBlur = _sb(10 + pulse * 8);
            ctx.shadowColor = '#38bdf8';
            ctx.stroke();
            // 绘制冻结回合数角标
            ctx.font = 'bold 7px sans-serif';
            ctx.fillStyle = '#a5f3fc';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(this.frozenTurns, this.pos.x + currentRadius * 0.8, this.pos.y - currentRadius * 0.8);
            ctx.restore();
        }

        // ==================== [布局位置标记] 功能性位置钉子专属视觉 ====================
        // 根据 layoutRole 绘制外圈样式标识，让玩家一眼识别哪些钉子会触发特殊效果
        if (this.layoutRole) {
            this.drawLayoutRoleStyle(ctx, currentRadius);
        }

        // --- 2. 绘制光照反光 (Rim Light) ---
        // 仅当光照强度足够时才绘制，且使用 globalAlpha 替代渐变
        if (this.lightIntensity > 0.1 && !isLit) {
            ctx.save();
            ctx.globalAlpha = this.lightIntensity * 0.6; // 使用透明度控制强弱
            ctx.fillStyle = '#ffffff';
            
            // 简单的偏心圆模拟反光
            const offsetDist = currentRadius * 0.4;
            const fx = this.pos.x + Math.cos(this.lightAngle) * offsetDist;
            const fy = this.pos.y + Math.sin(this.lightAngle) * offsetDist;
            
            ctx.beginPath();
            ctx.arc(fx, fy, currentRadius * 0.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        
        // --- 3. 绘制特殊钉子边框 ---
        if (isSpecial) { 
            // 如果是升级过的钉子 (level > 1)，绘制带反光动画的金边
            if (this.level > 1) {
                const time = Date.now() / 1000;
                const goldColor = '#FFD700'; // 金色
                const shineColor = '#FFFFFF'; // 反光色
                
                ctx.save();
                // 绘制金边底色
                ctx.strokeStyle = goldColor;
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(this.pos.x, this.pos.y, currentRadius + 2.5, 0, Math.PI * 2);
                ctx.stroke();
                
                // 绘制反光动画
                // 使用线性渐变模拟扫过的反光
                const angle = (time * 2) % (Math.PI * 2); // 旋转速度
                const grad = ctx.createLinearGradient(
                    this.pos.x - currentRadius * Math.cos(angle), 
                    this.pos.y - currentRadius * Math.sin(angle),
                    this.pos.x + currentRadius * Math.cos(angle), 
                    this.pos.y + currentRadius * Math.sin(angle)
                );
                grad.addColorStop(0, goldColor);
                grad.addColorStop(0.45, goldColor);
                grad.addColorStop(0.5, shineColor); // 中间高亮
                grad.addColorStop(0.55, goldColor);
                grad.addColorStop(1, goldColor);
                
                ctx.strokeStyle = grad;
                ctx.lineWidth = 2.5;
                ctx.stroke();
                
                // 添加金色外发光
                ctx.shadowBlur = _sb(8);
                ctx.shadowColor = goldColor;
                ctx.stroke();
                ctx.restore();
            } else {
                // 普通特殊钉子边框
                ctx.strokeStyle = 'rgba(255,255,255,0.4)';
                ctx.lineWidth = 1.5; 
                ctx.stroke(); 
            }
        }

        // 2. [新增] 绘制等级指示器 (Level Indicator)
        // 只有特殊且等级>1的钉子才显示
        if (this.level > 1 && this.type !== 'normal') {
            this.drawLevelPips(ctx, currentRadius);
        }

        // [物理增强] 恢复旋转变换
        if (this.impactAngle !== 0) {
            ctx.restore();
        }
        this.drawAssimilationHalo(ctx, baseRadius);
    }
    // [新增] 绘制剑形钉子
    drawSwordPeg(ctx, r, isLit) {
        const time = Date.now() / 1000;
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);

        // 高等级（等级≥ 2）时增加金色外发光效果
        if (this.level >= 2) {
            const pulse = (Math.sin(time * 3) + 1) / 2;
            ctx.shadowBlur = _sb(12 + pulse * 10);
            ctx.shadowColor = '#fbbf24';
        }

        // 剑纹颜色：高等级用金色，否则按点亮状态切换
        ctx.fillStyle = this.level >= 2 ? '#fbbf24' : (isLit ? 'rgba(0, 0, 0, 0.5)' : 'rgba(255, 255, 255, 0.8)');

        const sr = r * 0.6;
        ctx.beginPath();
        ctx.moveTo(0, -sr * 1.2); // 剑尖
        ctx.lineTo(sr * 0.4, -sr * 0.2);
        ctx.lineTo(sr * 0.1, -sr * 0.2);
        ctx.lineTo(sr * 0.1, sr * 0.8);
        ctx.lineTo(-sr * 0.1, sr * 0.8);
        ctx.lineTo(-sr * 0.1, -sr * 0.2);
        ctx.lineTo(-sr * 0.4, -sr * 0.2);
        ctx.closePath();
        ctx.fill();

        // 高等级时加绘旋转剑气小圆弧
        if (this.level >= 3) {
            ctx.rotate(time * 3);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
            ctx.lineWidth = r * 0.1;
            ctx.lineCap = 'round';
            for (let i = 0; i < 4; i++) {
                const a = i * (Math.PI / 2);
                ctx.beginPath();
                ctx.arc(0, 0, r * 0.8, a, a + 0.8);
                ctx.stroke();
            }
        }

        ctx.restore();
    }
    // [优化] 绘制风属性钉子图标 - 螺旋风刃纹章 (方案升级版)
    drawWindPeg(ctx, r, isLit) {
        const time = Date.now() / 1000;
        
        // 1. 底色：使用更清透的薄荷绿渐变
        const gradient = ctx.createRadialGradient(this.pos.x, this.pos.y, 0, this.pos.x, this.pos.y, r);
        if (isLit) {
            gradient.addColorStop(0, '#ffffff');
            gradient.addColorStop(1, '#6ee7b7');
        } else {
            gradient.addColorStop(0, '#6ee7b7'); // light green
            gradient.addColorStop(1, '#059669'); // emerald
        }
        ctx.fillStyle = gradient;
        
        // 绘制底圆
        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, r, 0, Math.PI * 2);
        ctx.fill();

        // 2. 绘制动态旋转风刃 (与 Bounce 的纯圆区分)
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        ctx.rotate(time * 2.5); // 持续旋转
        
        const pulse = (Math.sin(Date.now() / 300) + 1) / 2;
        // 高等级时增强光晓
        ctx.shadowBlur = _sb((this.level >= 2 ? 16 : 8) + pulse * 10);
        ctx.shadowColor = this.level >= 2 ? '#a7f3d0' : '#34d399';
        
        ctx.strokeStyle = isLit ? 'rgba(0, 0, 0, 0.5)' : 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = r * 0.15;
        ctx.lineCap = 'round';
        
        for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            // 三段圆弧模拟风刃
            const startAngle = i * (Math.PI * 2 / 3);
            ctx.arc(0, 0, r * 0.65, startAngle, startAngle + 1.2); 
            ctx.stroke();
        }

        // 高等级时加绘外圈风刃
        if (this.level >= 2) {
            ctx.strokeStyle = 'rgba(167, 243, 208, 0.7)';
            ctx.lineWidth = r * 0.1;
            for (let i = 0; i < 3; i++) {
                const startAngle = i * (Math.PI * 2 / 3) + 0.5;
                ctx.beginPath();
                ctx.arc(0, 0, r * 0.9, startAngle, startAngle + 1.0);
                ctx.stroke();
            }
        }
        
        // 绘制中心气旋
        ctx.rotate(-time * 4); // 反向旋转中心
        ctx.strokeStyle = isLit ? 'rgba(0, 0, 0, 0.5)' : 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = r * 0.15;
        ctx.beginPath();
        for(let i=0; i<3; i++) {
            const a = i * (Math.PI * 2 / 3);
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(Math.cos(a)*r*0.4, Math.sin(a)*r*0.4, Math.cos(a+0.5)*r*0.3, Math.sin(a+0.5)*r*0.3);
        }
        ctx.stroke();
        
        ctx.restore();
    }
    // ==================== [特殊钉子样式标识] ====================
    // 每种属性钉子在圆形内部绘制专属几何符文，一眼可辨
    // 设计原则：形状语言与属性语义对应，不依赖 emoji（Canvas 渲染一致性）

    /**
     * [cryo] 冰属性：六角雪花
     * 六条对称线段 + 端点小圆，模拟冰晶结构
     */
    drawCryoPeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.lineWidth = r * 0.14;
        ctx.lineCap = 'round';
        // 六条主轴线
        for (let i = 0; i < 6; i++) {
            const a = i * Math.PI / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
            ctx.stroke();
            // 每条轴线上的小分叉
            const mx = Math.cos(a) * r * 0.42;
            const my = Math.sin(a) * r * 0.42;
            const pa = a + Math.PI / 2;
            ctx.beginPath();
            ctx.moveTo(mx + Math.cos(pa) * r * 0.2, my + Math.sin(pa) * r * 0.2);
            ctx.lineTo(mx - Math.cos(pa) * r * 0.2, my - Math.sin(pa) * r * 0.2);
            ctx.stroke();
        }
        ctx.restore();
    }

    /**
     * [pyro] 火属性：三角火焰
     * 向上的三角形 + 底部弧线，模拟火焰轮廓
     */
    drawPyroPeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.fillStyle = ic;
        ctx.beginPath();
        // 主火焰三角
        ctx.moveTo(0, -r * 0.72);
        ctx.lineTo(r * 0.48, r * 0.38);
        ctx.lineTo(-r * 0.48, r * 0.38);
        ctx.closePath();
        ctx.fill();
        // 底部小圆弧（火苗基部）
        ctx.beginPath();
        ctx.arc(0, r * 0.38, r * 0.28, 0, Math.PI);
        ctx.fill();
        ctx.restore();
    }

    /**
     * [bounce] 弹性属性：双弧箭头（回旋）
     * 两段反向圆弧 + 箭头，表示弹射
     */
    drawBouncePeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.lineWidth = r * 0.16;
        ctx.lineCap = 'round';
        // 上弧（向右）
        ctx.beginPath();
        ctx.arc(-r * 0.12, -r * 0.22, r * 0.42, Math.PI * 1.1, Math.PI * 0.1, false);
        ctx.stroke();
        // 上弧箭头
        ctx.beginPath();
        ctx.moveTo(r * 0.28, -r * 0.55);
        ctx.lineTo(r * 0.42, -r * 0.28);
        ctx.lineTo(r * 0.12, -r * 0.28);
        ctx.fill();
        // 下弧（向左）
        ctx.beginPath();
        ctx.arc(r * 0.12, r * 0.22, r * 0.42, Math.PI * 0.1, Math.PI * 1.1, false);
        ctx.stroke();
        // 下弧箭头
        ctx.fillStyle = ic;
        ctx.beginPath();
        ctx.moveTo(-r * 0.28, r * 0.55);
        ctx.lineTo(-r * 0.42, r * 0.28);
        ctx.lineTo(-r * 0.12, r * 0.28);
        ctx.fill();
        ctx.restore();
    }

    /**
     * [pierce] 穿透属性：斜向箭头
     * 对角线 + 箭头头，表示穿透
     */
    drawPiercePeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.fillStyle = ic;
        ctx.lineWidth = r * 0.16;
        ctx.lineCap = 'round';
        // 主箭杆（左下 → 右上）
        ctx.beginPath();
        ctx.moveTo(-r * 0.52, r * 0.52);
        ctx.lineTo(r * 0.38, -r * 0.38);
        ctx.stroke();
        // 箭头
        ctx.beginPath();
        ctx.moveTo(r * 0.52, -r * 0.52);
        ctx.lineTo(r * 0.14, -r * 0.52);
        ctx.lineTo(r * 0.52, -r * 0.14);
        ctx.closePath();
        ctx.fill();
        // 尾羽（两条短线）
        ctx.beginPath();
        ctx.moveTo(-r * 0.52, r * 0.52);
        ctx.lineTo(-r * 0.68, r * 0.28);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-r * 0.52, r * 0.52);
        ctx.lineTo(-r * 0.28, r * 0.68);
        ctx.stroke();
        ctx.restore();
    }

    /**
     * [scatter] 散射属性：放射线（三向扇形）
     * 从中心向三个方向发散的线条，表示散射
     */
    drawScatterPeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.fillStyle = ic;
        ctx.lineWidth = r * 0.14;
        ctx.lineCap = 'round';
        // 中心圆点
        ctx.beginPath();
        ctx.arc(0, r * 0.28, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        // 三条发散线（向右上、正上、左上）
        const angles = [-Math.PI / 4, -Math.PI / 2, -Math.PI * 3 / 4];
        angles.forEach(a => {
            ctx.beginPath();
            ctx.moveTo(Math.cos(a + Math.PI) * r * 0.18, r * 0.28 + Math.sin(a + Math.PI) * r * 0.18);
            ctx.lineTo(Math.cos(a) * r * 0.62, r * 0.28 + Math.sin(a) * r * 0.62);
            ctx.stroke();
            // 箭头小三角
            const ex = Math.cos(a) * r * 0.62;
            const ey = r * 0.28 + Math.sin(a) * r * 0.62;
            const pa = a + Math.PI / 2;
            ctx.beginPath();
            ctx.moveTo(ex + Math.cos(a) * r * 0.16, ey + Math.sin(a) * r * 0.16);
            ctx.lineTo(ex + Math.cos(pa) * r * 0.1, ey + Math.sin(pa) * r * 0.1);
            ctx.lineTo(ex - Math.cos(pa) * r * 0.1, ey - Math.sin(pa) * r * 0.1);
            ctx.closePath();
            ctx.fill();
        });
        ctx.restore();
    }

    /**
     * [damage] 增幅属性：双剑交叉
     * 两条对角线交叉，表示攻击增幅
     */
    drawDamagePeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.fillStyle = ic;
        ctx.lineWidth = r * 0.15;
        ctx.lineCap = 'round';
        // 左斜剑（左下 → 右上）
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, r * 0.55);
        ctx.lineTo(r * 0.55, -r * 0.55);
        ctx.stroke();
        // 右斜剑（右下 → 左上）
        ctx.beginPath();
        ctx.moveTo(r * 0.55, r * 0.55);
        ctx.lineTo(-r * 0.55, -r * 0.55);
        ctx.stroke();
        // 中心菱形（增幅核心）
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.22);
        ctx.lineTo(r * 0.22, 0);
        ctx.lineTo(0, r * 0.22);
        ctx.lineTo(-r * 0.22, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /**
     * [laser] 激光属性：十字准星
     * 水平+垂直线 + 中心小圆，表示精准激光
     */
    drawLaserPeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.lineWidth = r * 0.14;
        ctx.lineCap = 'round';
        // 水平线（中间留缺口）
        ctx.beginPath();
        ctx.moveTo(-r * 0.68, 0);
        ctx.lineTo(-r * 0.22, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(r * 0.22, 0);
        ctx.lineTo(r * 0.68, 0);
        ctx.stroke();
        // 垂直线（中间留缺口）
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.68);
        ctx.lineTo(0, -r * 0.22);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, r * 0.22);
        ctx.lineTo(0, r * 0.68);
        ctx.stroke();
        // 中心小圆
        ctx.fillStyle = ic;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    /**
     * [pink] 粉色钉子：心形
     * 两个圆弧 + 底部尖角，经典心形
     */
    drawPinkPeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.85)';
        ctx.fillStyle = ic;
        const s = r * 0.55;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.4);
        // 左半心
        ctx.bezierCurveTo(-s * 0.1, -s * 0.1, -s, -s * 0.1, -s, -s * 0.5);
        ctx.bezierCurveTo(-s, -s * 1.0, 0, -s * 0.9, 0, -s * 0.4);
        // 右半心
        ctx.bezierCurveTo(0, -s * 0.9, s, -s * 1.0, s, -s * 0.5);
        ctx.bezierCurveTo(s, -s * 0.1, s * 0.1, -s * 0.1, 0, s * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    /**
     * [resonance] 共鸣属性：同心弧波纹
     * 三圈由内向外扩散的圆弧，模拟声波/共鸣振动
     */
    drawResonancePeg(ctx, r, isLit) {
        const time = Date.now() / 1000;
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.lineCap = 'round';
        // 三圈弧线，左右对称，模拟声波辐射
        const radii = [r * 0.25, r * 0.48, r * 0.70];
        const arcSpan = Math.PI * 0.72;
        radii.forEach((ar, i) => {
            ctx.lineWidth = r * (0.15 - i * 0.03);
            // 左侧弧
            ctx.beginPath();
            ctx.arc(0, 0, ar, Math.PI - arcSpan / 2, Math.PI + arcSpan / 2);
            ctx.stroke();
            // 右侧弧
            ctx.beginPath();
            ctx.arc(0, 0, ar, -arcSpan / 2, arcSpan / 2);
            ctx.stroke();
        });
        // 中心小圆点（波源）
        ctx.fillStyle = ic;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    /**
     * [venom] 剧毒属性：骷髅轮廓
     * 圆形头骨 + 两条交叉骨骼，经典毒素符号
     */
    drawVenomPeg(ctx, r, isLit) {
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        const ic = isLit ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.9)';
        ctx.strokeStyle = ic;
        ctx.fillStyle = ic;
        ctx.lineWidth = r * 0.13;
        ctx.lineCap = 'round';
        // 头骨圆形（上半部分）
        ctx.beginPath();
        ctx.arc(0, -r * 0.12, r * 0.42, Math.PI * 0.15, Math.PI * 0.85, true);
        ctx.stroke();
        // 下颌底边
        ctx.beginPath();
        ctx.moveTo(-r * 0.38, r * 0.10);
        ctx.lineTo(r * 0.38, r * 0.10);
        ctx.stroke();
        // 两个眼孔（实心小圆）
        ctx.beginPath();
        ctx.arc(-r * 0.17, -r * 0.18, r * 0.10, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.17, -r * 0.18, r * 0.10, 0, Math.PI * 2);
        ctx.fill();
        // 交叉骨骼（下方）
        ctx.lineWidth = r * 0.11;
        ctx.beginPath();
        ctx.moveTo(-r * 0.38, r * 0.55);
        ctx.lineTo(r * 0.38, r * 0.20);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(r * 0.38, r * 0.55);
        ctx.lineTo(-r * 0.38, r * 0.20);
        ctx.stroke();
        ctx.restore();
    }

    /**
     * [布局位置标记] 根据 layoutRole 绘制功能性位置的专属视觉样式
     *
     * 设计原则：
     *  - 外圈样式不遮挡属性图标，只在圆形外侧叠加
     *  - 每种 role 有独特的形状语言，与其效果语义对应
     *  - 使用半透明+脉冲动画，静止时不干扰阅读，碰撞时更醒目
     *
     * layoutRole 对应关系：
     *  diamond_mid    → 橙色菱形外框（中段爆发区）
     *  sparse_narrow  → 绿色虚线外圈（通道蓄力行）
     *  wide_edge      → 橙色双侧括号（边缘共振钉）
     *  triangle_funnel→ 琥珀色向下三角标（漏斗共鸣区）
     *  mirror_center  → 粉色对称轴线（镜像同步边缘）
     *  mirror_axis    → 金色四芒星（镜像裂分中轴钉）
     */
    drawLayoutRoleStyle(ctx, r) {
        const x = this.pos.x;
        const y = this.pos.y;
        const pulse = (Math.sin(Date.now() / 600) + 1) / 2; // 0~1 脉冲
        const role = this.layoutRole;

        ctx.save();

        if (role === 'diamond_mid') {
            // ── 橙色菱形外框 ──
            // 菱形四顶点绕钉子旋转 45°，表示「中段爆发」的能量聚集
            const d = r * 1.72; // 菱形外接圆半径
            const alpha = 0.45 + pulse * 0.35;
            ctx.strokeStyle = `rgba(251, 146, 60, ${alpha})`; // 橙色
            ctx.lineWidth = 1.4;
            ctx.shadowBlur = _sb(4 + pulse * 6);
            ctx.shadowColor = 'rgba(251, 146, 60, 0.7)';
            ctx.beginPath();
            ctx.moveTo(x,     y - d); // 顶
            ctx.lineTo(x + d, y);     // 右
            ctx.lineTo(x,     y + d); // 底
            ctx.lineTo(x - d, y);     // 左
            ctx.closePath();
            ctx.stroke();

        } else if (role === 'sparse_narrow') {
            // ── 绿色虚线外圈 ──
            // 虚线表示「通道」（间隔感），绿色对应 sparse 布局主色
            const alpha = 0.40 + pulse * 0.30;
            ctx.strokeStyle = `rgba(52, 211, 153, ${alpha})`; // 翠绿
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            ctx.lineDashOffset = (Date.now() / 80) % 6; // 虚线流动动画
            ctx.shadowBlur = _sb(3 + pulse * 5);
            ctx.shadowColor = 'rgba(52, 211, 153, 0.6)';
            ctx.beginPath();
            ctx.arc(x, y, r * 1.55, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]); // 重置虚线

        } else if (role === 'wide_edge') {
            // ── 橙色双侧括号 ──
            // 左右各一段圆弧，像「( )」括号，表示边缘捕获
            const alpha = 0.50 + pulse * 0.35;
            ctx.strokeStyle = `rgba(251, 113, 133, ${alpha})`; // 玫瑰红
            ctx.lineWidth = 2.0;
            ctx.lineCap = 'round';
            ctx.shadowBlur = _sb(4 + pulse * 7);
            ctx.shadowColor = 'rgba(251, 113, 133, 0.7)';
            const arcR = r * 1.6;
            const arcSpan = Math.PI * 0.55; // 弧长约 99°
            // 左侧括号（朝左开口）
            ctx.beginPath();
            ctx.arc(x, y, arcR, Math.PI * 0.72, Math.PI * 1.28);
            ctx.stroke();
            // 右侧括号（朝右开口）
            ctx.beginPath();
            ctx.arc(x, y, arcR, -Math.PI * 0.28, Math.PI * 0.28);
            ctx.stroke();

        } else if (role === 'triangle_funnel') {
            // ── 琥珀色向下三角标 ──
            // 钉子下方绘制小三角箭头，表示「漏斗收窄，向下聚焦」
            const alpha = 0.50 + pulse * 0.35;
            ctx.fillStyle = `rgba(245, 158, 11, ${alpha})`; // 琥珀色
            ctx.shadowBlur = _sb(3 + pulse * 5);
            ctx.shadowColor = 'rgba(245, 158, 11, 0.6)';
            const ty = y + r * 1.55; // 三角形顶点 Y（钉子正下方）
            const tw = r * 0.55;     // 三角形半宽
            const th = r * 0.55;     // 三角形高度
            ctx.beginPath();
            ctx.moveTo(x - tw, ty);
            ctx.lineTo(x + tw, ty);
            ctx.lineTo(x,      ty + th);
            ctx.closePath();
            ctx.fill();
            // 外圈细线（漏斗感）
            ctx.strokeStyle = `rgba(245, 158, 11, ${alpha * 0.6})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(x, y, r * 1.45, Math.PI * 0.15, Math.PI * 0.85);
            ctx.stroke();

        } else if (role === 'mirror_center') {
            // ── 粉紫色对称轴双线 ──
            // 钉子两侧各一条短竖线，表示「镜像对称轴」边缘
            const alpha = 0.45 + pulse * 0.35;
            ctx.strokeStyle = `rgba(192, 132, 252, ${alpha})`; // 紫色
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            ctx.shadowBlur = _sb(4 + pulse * 6);
            ctx.shadowColor = 'rgba(192, 132, 252, 0.6)';
            const lx = r * 1.55;
            const lh = r * 0.8;
            // 左侧竖线
            ctx.beginPath();
            ctx.moveTo(x - lx, y - lh);
            ctx.lineTo(x - lx, y + lh);
            ctx.stroke();
            // 右侧竖线
            ctx.beginPath();
            ctx.moveTo(x + lx, y - lh);
            ctx.lineTo(x + lx, y + lh);
            ctx.stroke();
            // 连接两竖线的顶部横线（Π 形）
            ctx.globalAlpha = alpha * 0.5;
            ctx.beginPath();
            ctx.moveTo(x - lx, y - lh);
            ctx.lineTo(x + lx, y - lh);
            ctx.stroke();

        } else if (role === 'mirror_axis') {
            // ── 镜像轴线特殊钉子：金色四芒星形 + 外圈脉冲光晕 ──
            // 设计语言：金色四芒星（✦）表示「镜像裂分」的神秘力量，外圈脉冲光晕强调其特殊性
            const axisAlpha = 0.6 + pulse * 0.4;
            const starR = r * 1.4;

            // 外圈脉冲光晕（金色）
            ctx.beginPath();
            ctx.arc(x, y, r * 1.7 + pulse * r * 0.3, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 191, 36, ${axisAlpha * 0.5})`;
            ctx.lineWidth = 1.5;
            ctx.shadowBlur = _sb(8 + pulse * 10);
            ctx.shadowColor = 'rgba(251, 191, 36, 0.8)';
            ctx.stroke();

            // 四芒星形（✦）路径
            ctx.shadowBlur = _sb(6 + pulse * 8);
            ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
            ctx.fillStyle = `rgba(251, 191, 36, ${axisAlpha})`;
            ctx.beginPath();
            const arms = 4;
            for (let i = 0; i < arms * 2; i++) {
                const angle = (i * Math.PI / arms) - Math.PI / 2;
                const rr = (i % 2 === 0) ? starR : starR * 0.42;
                const sx = x + Math.cos(angle) * rr;
                const sy = y + Math.sin(angle) * rr;
                if (i === 0) ctx.moveTo(sx, sy);
                else ctx.lineTo(sx, sy);
            }
            ctx.closePath();
            ctx.fill();

            // 中心小圆（强调中心）
            ctx.beginPath();
            ctx.arc(x, y, r * 0.35, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${axisAlpha})`;
            ctx.shadowBlur = _sb(4);
            ctx.shadowColor = '#ffffff';
            ctx.fill();
        }

        ctx.restore();
    }

    // [新增] 绘制等级星级/点数
    drawLevelPips(ctx, r) {
        ctx.save();
        ctx.fillStyle = '#fbbf24'; // 金色星星
        
        const yOffset = -r * 1.8; // 显示在钉子上方
        const spacing = 5;
        // 居中排列星星
        const startX = this.pos.x - ((this.level - 1) * spacing) / 2;

        for (let i = 0; i < this.level; i++) {
            ctx.beginPath();
            ctx.arc(startX + i * spacing, this.pos.y + yOffset, 2, 0, Math.PI*2);
            ctx.fill();
        }
        ctx.restore();
    }

    update() { 
        if (this.litTimer > 0) this.litTimer--; else this.lit = false; 

        // --- [物理增强] 被击中旋转角度更新 ---
        if (this.impactSpin !== 0) {
            this.impactAngle += this.impactSpin;
            this.impactSpin *= 0.88; // 旋转衰减（类似钉子回弹到原位置）
            if (Math.abs(this.impactSpin) < 0.001) {
                this.impactSpin = 0;
                // 旋转停止后慢慢回到默认角度
                this.impactAngle *= 0.9;
                if (Math.abs(this.impactAngle) < 0.005) this.impactAngle = 0;
            }
        }
        
        // [修改] 冷却计时器递减 (每帧执行)
        if (this.cooldownTimer > 0) this.cooldownTimer--;

        // [修改] 动态冷却上限衰减 (每秒执行)
        if (!this.decayTimer) this.decayTimer = 0;
        this.decayTimer++;
        
        if (this.decayTimer >= 60) {
            const decayAmount = CONFIG.gameplay.pegCooldownDecay || 2;
            const minCooldown = CONFIG.gameplay.hitCooldowns || 12;
            
            if (this.dynamicCooldown > minCooldown) {
                this.dynamicCooldown = Math.max(minCooldown, this.dynamicCooldown - decayAmount);
            }
            this.decayTimer = 0;
        }

        //  弹性恢复动画 (Lerp back to 1.0)
        if (this.scale > 1.0) {
            this.scale -= 0.1; // 回弹速度
            if (this.scale < 1.0) this.scale = 1.0;
        }
        if (this.assimilationPulseTimer > 0) {
            this.assimilationPulseTimer--;
            if (this.assimilationPulseTimer <= 0) this.assimilationPulseColor = null;
        }
    }
}

class DropBall {
	    /**
	     * 收集阶段的弹珠类
	     * @param {number} x - **重要参数** 初始 x 坐标
	     * @param {number} y - **重要参数** 初始 y 坐标
	     * @param {MarbleDefinition} marbleDef - **重要参数** 弹珠定义
	     * @param {object} session - **重要参数** 当前收集会话数据 (包含 collected, multicast, currentHits 等)
	     */
	    constructor(x, y, marbleDef, session) {
            this._physicsRandom = session?.random || Math.random;
            this.pos = new Vec2(x, y);
            this.vel = new Vec2((this._physicsRandom() - 0.5) * 2, 2);
	        // 修正：game 引用错误，改为从 session 关联或使用默认值
	        const sizeBonus = (session && session.game) ? (session.game.marbleSizeBonus || 0) : 0;
	        this.radius = CONFIG.physics.marbleRadius + sizeBonus; 
	        this.active = true; this.def = marbleDef; this.session = session;
	        this.isRainbowShard = false; // 是否为彩虹弹珠分裂出的碎片
	        this.portalCooldown = 0; // 槽位冷却时间
	        this.hitCount = 0; // 撞击次数
	        this.canTriggerSplitSlot = true; // 是否可以触发分裂槽位
            this.rollingSound = audio.createRollingSound();
            // --- Visual State ---
            this.lifeTime = 0; // 用于驱动动画
            this.visualSeed = Math.random() * 1000; // 随机种子，用于闪电/噪点的不规则跳动
            this.windBladeAngle = 0; // 风属性环绕风刃的旋转角度
            // --- Tilt Boost (偏移加速度加成衰减机制) ---
            this.tiltBoostMultiplier = 1.0;  // 当前加成倍率，1.0 = 无加成
            this.lastTiltDirection = 0;      // 上一帧的倾斜方向：-1（左）/ 0（平衡）/ 1（右）
            // --- [物理增强] Galton Board 物理属性 ---
            this.spin = 0;                   // 角速度（顺时针为正），驱动 Magnus 效应
            this.layoutParams = null;        // 当前布局物理参数（由 game_phase 注入）
            // --- [布局补偿] 布局专属效果状态 ---
            this.channelCharged = false;     // [sparse] 通道蓄力：穿越窄行后下次碰撞属性等级+1
            this._lastRowPassed = -1;        // [sparse] 记录上次经过的行号，用于检测穿越窄行
            this._pendingChannelBoost = false; // [sparse] 待处理的通道蓄力等级加成
            this._mirrorAxisCooldown = 0;    // [mirror_sync] 镜像裂分冷却，防止同一钉子连续触发
            this.lastScoringPegKey = null;   // Per-ball guard: the same peg must be left before it can score again.
            this.assimilationsThisDrop = 0;  // [Ver 12.0] 单颗弹珠单次下落已触发的同化次数（防止满盘乱同化）
            this.rollAngle = Math.random() * Math.PI * 2; // 内部核心/纹样滚动角（外部高光与阴影锁死世界坐标系）
            this._absorbFlash = 0;           // 能量球汇入球体时的受能闪光强度
            this._absorbColor = '#fbbf24';   // 最近吸收能量的主色
            this._chargeBurstRings = [];     // 突破连射门槛时在球体自身爆开的蓄能脉冲环
            this._catchState = null;         // 底部接球漏斗与 3 槽黄铜导轨滚动状态
            // --- [V15.4 机构] 瞬态机构状态（不存档）---
            this.angularVel = 0;             // H3：发射器/能量轮会做 += ，构造器必须初始化，否则 NaN
            this._mechHold = null;           // kickout / ball_lock 扣留态
            this._mechCd = new Map();        // 每球每钉冷却
            this._mechUses = {};             // 每球机构注能次数
            this._mechAirtime = 0;           // 机构滞空计分冻结帧数
            this._mechMuted = 0;             // 看门狗静音机构帧数
            this._noclipFrames = 0;          // 看门狗穿钉帧数
            this.isMultiballExtra = false;   // 多球额外球
            this.payoutMuted = false;        // 额外球对全部资源槽静默
            this._extraCollected = 0;        // 本球属性收集计数（命中 attrCollectCap 后停收）
            this._spinnerRevs = 0;
	    }
        /** 弹珠吸收连胜能量时点亮球体受能辉光 */
        onEnergyAbsorbed(color = '#fbbf24') {
            this._absorbFlash = Math.min(1.4, Math.max(this._absorbFlash || 0, 0.95));
            if (color) this._absorbColor = color;
        }
        /** 突破连射门槛（+1 / +2 / +3）时在球体周围爆开璀璨蓄能脉冲环 */
        triggerChargeBreakthrough(tier = 1, color = null) {
            const lv = Math.max(1, Math.floor(Number(tier) || 1));
            const ringCol = color || (lv >= 3 ? '#fde047' : (lv === 2 ? '#fbbf24' : '#60a5fa'));
            this._absorbFlash = 1.35;
            this._absorbColor = ringCol;
            if (!Array.isArray(this._chargeBurstRings)) this._chargeBurstRings = [];
            this._chargeBurstRings.push({
                r: (this.radius || 6) * 1.15,
                maxR: (this.radius || 6) * (4.1 + Math.min(2.2, lv * 0.55)),
                life: 1.0,
                tier: lv,
                color: ringCol,
            });
            if (this._chargeBurstRings.length > 6) this._chargeBurstRings.shift();
        }
        /** 发射能量微粒/流光弧线：优先直接弯曲吸附汇入当前弹珠本体 */
        _emitChargeOrb(targetGame, x, y, velocity, type = 'normal', options = {}) {
            if (!targetGame) return;
            if (typeof targetGame.phase_spawnBallChargeOrb === 'function') {
                targetGame.phase_spawnBallChargeOrb(this, x, y, velocity, type, options);
            } else if (typeof targetGame.spawn_createHitFeedback === 'function') {
                targetGame.spawn_createHitFeedback(x, y, velocity, type, options);
            }
        }
        /**
         * [核心方法] 获取当前所有属性的层数
         * 结合了“弹珠自带属性”和“收集到的属性”
         */
        /**
         * [核心方法] 获取当前所有属性的层数
         * 兼容：弹珠自带属性 + 收集到的属性 (支持 String 和 Object 混合格式)
         */
        getBuffState() {
            const stats = {
                damage: 0,
                bounce: 0,
                pierce: 0,
                scatter: 0,
                cryo: 0,
                pyro: 0,
                lightning: 0,
                venom: 0,
                echo: 0,
                overcharge: 0,
                wind: 0,
                laser: this.def?.type === 'laser' ? 1 : 0,
                explosive: this.def?.type === 'explosive' ? 1 : 0,
                intensity: 0
            };

            const sourceList = (this.session && Array.isArray(this.session.collected))
                ? this.session.collected
                : (this.def && Array.isArray(this.def.collected) ? this.def.collected : []);

            sourceList.forEach(item => {
                const type = (typeof item === 'string') ? item : item?.type;
                const lv = (typeof item === 'string') ? 1 : Math.max(1, Number(item?.level) || 1);
                if (type && Object.prototype.hasOwnProperty.call(stats, type)) {
                    stats[type] += (type === 'bounce' || type === 'pierce' || type === 'scatter') ? 1 : lv;
                }
            });

            stats.cryo = Math.min(12, stats.cryo);
            stats.pyro = Math.min(12, stats.pyro);
            stats.lightning = Math.min(12, stats.lightning);
            stats.laser = Math.min(12, stats.laser);

            stats.intensity = stats.cryo + stats.pyro + stats.lightning + stats.laser + stats.venom;

            return stats;
        }
        _getPegTriggerKey(peg) {
            if (!peg) return null;
            if (peg.id !== undefined) return `id:${peg.id}`;
            if (peg.uid !== undefined) return `uid:${peg.uid}`;
            const row = Number.isFinite(peg.row) ? peg.row : 'x';
            const col = Number.isFinite(peg.col) ? peg.col : 'x';
            const x = peg.pos ? Math.round(peg.pos.x) : 'x';
            const y = peg.pos ? Math.round(peg.pos.y) : 'y';
            return `${row}:${col}:${x}:${y}`;
        }

        canScorePeg(peg) {
            const key = this._getPegTriggerKey(peg);
            return !key || key !== this.lastScoringPegKey;
        }

        markScoredPeg(peg) {
            this.lastScoringPegKey = this._getPegTriggerKey(peg);
            // Count only scored contacts, including barrier pegs. Charge orbs can arrive later or in pairs.
            if (this.session) {
                this.session._totalPegHits = (this.session._totalPegHits || 0) + 1;
                if (peg.type === 'pink') this.session._pinkPegHits = (this.session._pinkPegHits || 0) + 1;
            }
        }

        // [新增] 处理钉子交互（同化、突变、升级）

        handlePegInteraction(peg, game) {
            // @section:peg_audio_feedback - 钉子属性触发音效路由（mutation→playMagic, upgrade→playPowerup, attribute→playMagic）
            // 1. 获取当前弹珠的属性类型
            let ballType = this.def.type;

            // 2. 检查规则表
            const rules = CONFIG.evolutionRules[ballType];
            if (rules && rules[peg.type]) {
                const rule = rules[peg.type];
                
                // 概率设定：变异概率完全由符文词条控制，升级概率保持原逻辑
                const assimilationChance = CONFIG.gameplay.assimilationChance[ballType] || 0.2;
                const upgradeMult = CONFIG.gameplay.specialUpgradeMult || 1.0;
                let chance = 0;

                if (rule.type === 'mutation') {
                    // 变异概率：完全由 activeRunewordEffects 中的词条控制
                    if (typeof game !== 'undefined' && game.activeRunewordEffects) {
                        if (rule.result === 'flying_sword' && game.activeRunewordEffects['flying_sword_unlock']) {
                            chance = game.activeRunewordEffects['flying_sword_unlock'].params.mutationChance || 0.7;
                        } else if (rule.result === 'wind' && game.activeRunewordEffects['wind_unlock']) {
                            chance = game.activeRunewordEffects['wind_unlock'].params.mutationChance || 0.7;
                        }
                    }
                    // 无对应词条时 chance 保持为 0，即不发生变异
                } else if (rule.type === 'upgrade') {
                    // 升级概率保持原逻辑（基于同化概率 * 升级乘子）
                    chance = assimilationChance * upgradeMult;
                }

                if (chance > 0 && this._physicsRandom() < chance) {
                    
                    // === 逻辑 A: 突变 (Mutation) ===
                    // [修复] 没有激活词条时禁止变异：变异属于高级机制，需要词条解锁
                    const hasActiveRunewords = game.activeRunewordEffects && Object.keys(game.activeRunewordEffects).length > 0;
                    if (rule.type === 'mutation' && hasActiveRunewords) {
                        // [全场唯一性检查]
                        // 只有 flying_sword 需要全场唯一性检查
                        const needsUniqueness = (rule.result === 'flying_sword' || rule.result === 'wind');
                        const alreadyExists = needsUniqueness && game.pegs.some(p => p.type === rule.result);

                        if (!alreadyExists) {
                            // 允许突变
                            peg.type = rule.result;
                            // 将词条等级注入到钉子等级，以便生成高等级配方
                            if (rule.result === 'flying_sword' && game.activeRunewordEffects && game.activeRunewordEffects['flying_sword_unlock']) {
                                peg.level = game.activeRunewordEffects['flying_sword_unlock'].params.level || 1;
                            } else if (rule.result === 'wind' && game.activeRunewordEffects && game.activeRunewordEffects['wind_unlock']) {
                                peg.level = game.activeRunewordEffects['wind_unlock'].params.level || 1;
                            } else {
                                peg.level = 1;
                            }

                            // 强化变异瞬间特效：汇聚脉冲 + 高亮浮动文字
                            const mutColor = CONFIG.colors[rule.result] || '#ffffff';
                            game.spawn_createAssimilationPulse(peg.pos.x, peg.pos.y, mutColor, {isMutation: true});
                            game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 30, '✨ 变异', mutColor);
                            audio.playMagic();

                            // [镜像同步]
                            if (game.boardLayout === 'mirror_sync' && peg.mirrorIdx !== -1) {
                                const mirrorPeg = game.pegs[peg.mirrorIdx];
                                if (mirrorPeg && mirrorPeg.type !== rule.result) {
                                    mirrorPeg.type = rule.result;
                                    mirrorPeg.level = 1;
                                    game.spawn_createAssimilationPulse(mirrorPeg.pos.x, mirrorPeg.pos.y, CONFIG.colors[rule.result], {isMirror: true});
                                }
                            }
                        } else {
                            // 场上已有同类唯一实体 -> 禁止突变，退化为普通同化 (变成 Pierce)
                            if (peg.type === 'normal') {
                                peg.type = 'pierce';
                                game.spawn_createParticle(peg.pos.x, peg.pos.y, CONFIG.colors.matPierce);
                            }
                        }
                    } 
                    
                    // === 逻辑 B: 升级 (Upgrade) ===
                    else if (rule.type === 'upgrade') {
                        const success = peg.upgrade();
                        if (success) {
                            // 升级成功特效：汇聚脉冲
                            game.spawn_createAssimilationPulse(peg.pos.x, peg.pos.y, '#fbbf24');
                            game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 15, `Lv${peg.level} 剑意!`, '#fbbf24');
                            audio.playPowerup(peg.level + 3); // 音调更高

                            // [镜像同步]
                            if (game.boardLayout === 'mirror_sync' && peg.mirrorIdx !== -1) {
                                const mirrorPeg = game.pegs[peg.mirrorIdx];
                                if (mirrorPeg && mirrorPeg.level < peg.level) {
                                    mirrorPeg.level = peg.level;
                                    mirrorPeg.type = peg.type;
                                    game.spawn_createAssimilationPulse(mirrorPeg.pos.x, mirrorPeg.pos.y, '#fbbf24', {isMirror: true});
                                }
                            }
                        } else {
                            // 已满级特效 (可选)
                            game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 15, "满级", '#ef4444');
                        }
                    }
                }
            } 
            // 3. [Ver 12.0] 恢复并精调的钉盘同化机制（消费 CONFIG.balance.v12Funnel.assimilation，珍贵低概率 + 单珠/单回合上限 + 盘面饱和衰减 + 永久落盘）
            else if (peg.type === 'normal' && ballType) {
                if (peg.shape === 'barrier') return;
                const v12Assim = CONFIG?.balance?.v12Funnel?.assimilation || {};
                if (v12Assim.enabled === false) return;
                const forbiddenTypes = Array.isArray(v12Assim.forbiddenBallTypes)
                    ? v12Assim.forbiddenBallTypes
                    : ['white', 'normal', 'laser', 'rainbow', 'matryoshka', 'explosive'];
                // [设计约束] 白珠及激光/爆破/七彩/套娃等超稀有珠不能同化普通白钉
                if (forbiddenTypes.includes(ballType)) return;

                const perBallCap = Math.max(1, Math.floor(Number(v12Assim.maxPerBallDrop ?? 1)));
                if ((this.assimilationsThisDrop || 0) >= perBallCap) return;

                const roundCap = Math.max(1, Math.floor(Number(v12Assim.maxPerRound ?? 2)));
                const roundAssims = Math.max(0, Number(game?.roundAssimilationCount) || 0);
                if (roundAssims >= roundCap) return;

                let assimilationChance = Number.isFinite(CONFIG?.gameplay?.assimilationChance?.[ballType])
                    ? Number(CONFIG.gameplay.assimilationChance[ballType])
                    : (Number.isFinite(v12Assim.baseChanceDefault) ? Number(v12Assim.baseChanceDefault) : 0.10);

                const hasLegacyBoost = !!(game.assimilationBoostRounds && game.assimilationBoostRounds[ballType] > 0);
                const hasDoubleBoost = !!(game.doubleAssimilationBoostRounds && game.doubleAssimilationBoostRounds[ballType] > 0);
                if (hasLegacyBoost || hasDoubleBoost) {
                    const boostMult = Number(v12Assim.relicBoostMult ?? CONFIG.gameplay.assimilationDoubleMultiplier ?? 1.5);
                    assimilationChance *= Math.max(1, boostMult);
                }

                // 本回合已自然同化次数衰减
                const decayFactor = Number.isFinite(v12Assim.perRoundDecayFactor)
                    ? Math.max(0.2, Math.min(1, Number(v12Assim.perRoundDecayFactor)))
                    : 0.60;
                if (roundAssims > 0) {
                    assimilationChance *= Math.pow(decayFactor, roundAssims);
                }

                // 盘面属性钉占比饱和衰减（超过 boardSaturationStartRatio 后线性衰减至 boardSaturationMinMult）
                const circlePegs = Array.isArray(game?.pegs)
                    ? game.pegs.filter(p => p && p.shape !== 'barrier' && p.type !== 'pink')
                    : [];
                if (circlePegs.length > 0) {
                    const attrPegCount = circlePegs.filter(p => p.type !== 'normal').length;
                    const ratio = attrPegCount / circlePegs.length;
                    const satStart = Number.isFinite(v12Assim.boardSaturationStartRatio) ? Number(v12Assim.boardSaturationStartRatio) : 0.35;
                    const satMinMult = Number.isFinite(v12Assim.boardSaturationMinMult) ? Number(v12Assim.boardSaturationMinMult) : 0.35;
                    if (ratio > satStart && satStart < 1) {
                        const progress = Math.min(1, (ratio - satStart) / (1 - satStart));
                        const satMult = Math.max(satMinMult, 1 - progress * (1 - satMinMult));
                        assimilationChance *= satMult;
                    }
                }

                const maxChanceCap = Number.isFinite(v12Assim.maxEffectiveChance) ? Number(v12Assim.maxEffectiveChance) : 0.22;
                assimilationChance = Math.max(0, Math.min(maxChanceCap, assimilationChance));

                if (assimilationChance > 0 && this._physicsRandom() < assimilationChance) {
                    this.assimilationsThisDrop = (this.assimilationsThisDrop || 0) + 1;
                    peg.type = ballType;
                    peg.level = Math.max(1, peg.level || 1);
                    peg.scale = 2.25;
                    peg.lit = true;
                    peg.litTimer = 32;
                    peg.lightSource = 'assimilation';

                    // [Ver 12.0 同化特效] 清晰光环脉冲 + 扩散波 + 浮动文字 + 状态同步落盘
                    const attrColor = this.def.getColor();
                    const attrName = CONFIG.ui.attributeDisplay[ballType] ? CONFIG.ui.attributeDisplay[ballType].name : '属性';
                    peg.assimilationPulseTimer = 42;
                    peg.assimilationPulseColor = attrColor;
                    game.spawn_createAssimilationPulse?.(peg.pos.x, peg.pos.y, attrColor);
                    if (Array.isArray(game.shockwaves)) {
                        game.shockwaves.push(new AssimilationPulseWave(peg.pos.x, peg.pos.y, attrColor, {
                            canvasWidth: game.width || 400,
                            canvasHeight: game.height || 844,
                            element: ballType,
                            isPinboardAssimilation: true,
                        }));
                    }
                    game.spawn_createFloatingText?.(peg.pos.x, peg.pos.y - 22, `✨ ${attrName}同化!`, attrColor);
                    game.spawn_createParticle?.(peg.pos.x, peg.pos.y, attrColor);
                    if (typeof audio.playPegAssimilationEcho === 'function') {
                        audio.playPegAssimilationEcho(ballType);
                    } else {
                        audio.playMagic();
                    }

                    game.phase_recordPegAssimilation?.(peg, ballType, {
                        ball: this,
                        attrName,
                        attrColor,
                        isMirror: false,
                    });

                    // [镜像同步]
                    if (game.boardLayout === 'mirror_sync' && peg.mirrorIdx !== -1) {
                        const mirrorPeg = game.pegs[peg.mirrorIdx];
                        if (mirrorPeg && mirrorPeg.type !== ballType) {
                            mirrorPeg.type = ballType;
                            mirrorPeg.level = Math.max(1, mirrorPeg.level || 1);
                            mirrorPeg.assimilationPulseTimer = 42;
                            mirrorPeg.assimilationPulseColor = attrColor;
                            game.spawn_createAssimilationPulse?.(mirrorPeg.pos.x, mirrorPeg.pos.y, attrColor, { isMirror: true });
                            game.spawn_createParticle?.(mirrorPeg.pos.x, mirrorPeg.pos.y, attrColor);
                            game.phase_recordPegAssimilation?.(mirrorPeg, ballType, {
                                ball: this,
                                attrName,
                                attrColor,
                                isMirror: true,
                            });
                        }
                    }
                }
            }
        }
	    /**
	     * @method update
	     * @description 更新弹珠位置和处理碰撞。
	     * @param {Peg[]} pegs - **重要参数** 所有钉子。
	     * @param {SpecialSlot[]} slots - **重要参数** 所有特殊槽位。
	     * @param {number} width - 游戏区域宽度。
	     * @param {number} height - 游戏区域高度。
	     * @param {number} timeScale - 时间缩放因子。
	     * @returns {string|object|null} 碰撞结果 ('finished' 或 {action: 'split', ...} 或 null)。
	     */
	    update(pegs, slots, width, height, timeScale, tilt = {x:0, y:0}) {
            const previousX = this.pos.x;
            const previousY = this.pos.y;
            if (!this.active) {
                this.stopSound(); // 确保非活跃时停止声音
                return null;
            }

            // K1 扣留步进（kickout / ball_lock）：停留期由机构系统独家推进，不跑常规物理。
            if (this._mechHold) {
                const holdGame = this.session && this.session.game;
                if (holdGame && typeof holdGame.phase_pinballStepHold === 'function') {
                    return holdGame.phase_pinballStepHold(this, timeScale);
                }
                return null;
            }

            // 看门狗穿钉窗：短暂跳过全部钉碰撞（只保边界与落底）。
            const _skipPegCollision = this._noclipFrames > 0;
            this.lifeTime += timeScale;
            if (this._absorbFlash > 0) {
                this._absorbFlash = Math.max(0, this._absorbFlash - 0.065 * timeScale);
            }
            if (Array.isArray(this._chargeBurstRings) && this._chargeBurstRings.length > 0) {
                for (let ri = this._chargeBurstRings.length - 1; ri >= 0; ri--) {
                    const ring = this._chargeBurstRings[ri];
                    ring.r += (ring.maxR - ring.r) * Math.min(1, 0.16 * timeScale);
                    ring.life -= 0.042 * timeScale;
                    if (ring.life <= 0) this._chargeBurstRings.splice(ri, 1);
                }
            }
            const buffs = this.getBuffState(); // 获取实时属性
            
            // 更新风属性环绕风刃的旋转角度
            if (this.session && this.session.collected && this.session.collected.some(item => {
                const type = (typeof item === 'string') ? item : item.type;
                return type === 'wind';
            })) {
                this.windBladeAngle += 0.1 * timeScale;
            }

            // @section:particle_emission - 基于当前属性的粒子拖尾生成
            // --- 粒子生成逻辑 (基于当前拥有的属性) ---
            // 只要带有某种属性，就会掉落对应粒子
            if (Math.random() < 0.4 * timeScale) { 
                const r = this.radius;

                // --- 🔥 Pyro (过热): 上升的余烬 (Rising Embers) ---
                if (buffs.pyro > 0) {
                    // 层数越高，余烬越密集
                    const burnChance = 0.3 + (buffs.pyro * 0.42); 
                    
                    if (Math.random() < burnChance) {
                        // 1. 生成位置：在球体上半部分随机生成 (模拟热气)
                        // 稍微宽一点，让余烬不仅从中心冒出来
                        const spawnX = this.pos.x + (Math.random() - 0.5) * r * 1.5;
                        const spawnY = this.pos.y - (Math.random() * r * 0.8); 

                        // 2. 调用新的 ember 模式
                        // 颜色参数在这里会被 ember 内部的动态颜色覆盖，所以传个占位符即可
                        const ember = new Particle(spawnX, spawnY, '#fbbf24', 'ember');
                        
                        // [微调] 根据层数，让火焰升腾得更快
                        ember.vel.y -= (buffs.pyro * 0.2);  
                        ember.size *= (0.42 + Math.random() * 4.2); // 大小随机
                        
                        // [限制] 通过受限推送，风属性激活时自动压缩火焰配额
                        game.spawn_pushParticleWithLimit(ember);
                        
                        // 3. 偶尔生成黑烟 (增加对比度，让亮色更亮)
                        if (Math.random() < 0.15) {
                            const smoke = new Particle(spawnX, spawnY, 'rgba(0,0,0,0.3)', 'smoke');
                            smoke.size = r * 0.6; // 较小的烟
                            smoke.vel.y *= 0.5;   // 慢速飘
                            game.particles.push(smoke);
                        }
                    }
                }

                // --- ❄️ Cryo (过冷): 下沉的冷气 - [优化版：模糊寒雾] ---
                if (buffs.cryo > 0) {
                    // 层数越高，冷气越浓，生成频率越高
                    const mistChance = 0.25 + (buffs.cryo * 0.15);

                    if (Math.random() < mistChance) {
                        // 1. 生成位置：球体下半部分 (冷气下沉)
                        const spawnX = this.pos.x + (Math.random() - 0.5) * r * 1.2;
                        const spawnY = this.pos.y + (Math.random() * r * 0.6); 
                        
                        // 2. 使用 'mist' 模式
                        // 颜色参数传空即可，Particle 类内部写死了冷色调渐变
                        const mist = new Particle(spawnX, spawnY, null, 'mist');
                        
                        // 微调：根据 Cryo 层数，雾气可以更大一点
                        mist.size *= (1 + buffs.cryo * 0.1);
                        // [限制] 通过受限推送，风属性激活时自动压缩冰雾配额
                        game.spawn_pushParticleWithLimit(mist);
                        
                        // 3. 偶尔生成一点点晶莹的冰渣 (增加对比度)
                        if (Math.random() < 0.05) {
                            const shard = new Particle(spawnX, spawnY, '#a5f3fc', 'shard');
                            shard.size = 2; // 很小的冰晶
                            game.spawn_pushParticleWithLimit(shard);
                        }
                    }
                }
                
                // --- ⚡ Lightning (闪电): 偶尔残留电弧 ---
                // (既然做了就顺便加上)
                if (buffs.lightning > 0 && Math.random() < 0.02 * buffs.lightning) {
                     game.spawn_createParticle(this.pos.x, this.pos.y, '#facc15', 'spark');
                }
            }
            if (this.portalCooldown > 0) this.portalCooldown -= timeScale;
            // [镜像裂分] 冷却递减
            if (this._mirrorAxisCooldown > 0) this._mirrorAxisCooldown -= timeScale;
            // @section:gravity_and_tilt_physics - 重力计算与倾斜加速度衰减
            // 重力计算
            // 基础重力
            let gx = 0;
            let gy = CONFIG.physics.gravity;

            // --- 偏移加速度加成衰减机制 (Tilt Boost) ---
            // a. 计算当前帧的倾斜方向
            const tiltDeadzone = CONFIG.physics.tiltDeadzone || 0.025;
            const rawTiltX = Math.abs(tilt.x) < tiltDeadzone ? 0 : Math.max(-1, Math.min(1, tilt.x));
            const rawTiltY = Math.abs(tilt.y) < tiltDeadzone ? 0 : Math.max(-1, Math.min(1, tilt.y));
            const tiltX = rawTiltX === 0 ? 0 : Math.sign(rawTiltX) * Math.pow(Math.abs(rawTiltX), 0.85);
            const tiltY = rawTiltY === 0 ? 0 : Math.sign(rawTiltY) * Math.pow(Math.abs(rawTiltY), 0.9);
            const newTiltDir = Math.sign(rawTiltX);
            // b. 检测方向改变（越过平衡点）：新方向非零且与上一帧不同
            if (newTiltDir !== 0 && newTiltDir !== this.lastTiltDirection) {
                // 方向改变，重置加成为 25%
                this.tiltBoostMultiplier = CONFIG.physics.tiltBoostPeak || 1.25;
            }
            // c. 更新上一帧方向
            this.lastTiltDirection = newTiltDir;
            // d. 若加成大于 1.0，每帧衰减
            if (this.tiltBoostMultiplier > 1.0) {
                this.tiltBoostMultiplier = Math.max(1.0, this.tiltBoostMultiplier - (CONFIG.physics.tiltBoostDecay || 0.04) * timeScale);
            }
            // e. 叠加倾斜影响（含加成倍率）
            // x轴倾斜直接产生横向重力
            gx += tiltX * (CONFIG.physics.tiltGravityScale || 0.05) * this.tiltBoostMultiplier; // tilt gravity scale * boost

            // 可选视觉反馈：当 tiltBoostMultiplier > 1.05 时，生成少量尾迹粒子
            // @perf-impact: Tilt boost spark feedback reuses spawn_createParticle spark budget.
            if (this.tiltBoostMultiplier > 1.05 && Math.random() < 0.3 * timeScale) {
                // 在弹珠后方（与运动方向相反）生成尾迹粒子
                const trailColor = rawTiltX > 0 ? '#fbbf24' : '#60a5fa'; // right yellow, left blue
                game.spawn_createParticle(
                    this.pos.x - this.vel.x * 0.5,
                    this.pos.y - this.vel.y * 0.5,
                    trailColor,
                    'spark'
                );
            }
            
            // y轴倾斜微调垂直重力 (前倾加速，后倾减速)
            gy += tiltY * (CONFIG.physics.tiltVerticalGravityScale || 0);
            gy = Math.max(CONFIG.physics.gravity * 0.65, Math.min(CONFIG.physics.gravity * 1.45, gy));

            let gravityStep = new Vec2(gx * timeScale, gy * timeScale);

            // --- [物理增强] Magnus 效应：自旋导致轨迹偶尔 ---
            // 自旋弹珠在空气中受到与速度垂直的升力（Magnus Force）
            // 这是真实 Plinko 弹珠的物理特性：高速旋转的弹珠轨迹会偷偷弯曲
            if (this.spin !== 0 && this.layoutParams) {
                const magnus = calcMagnusForce(
                    this.spin,
                    { x: this.vel.x, y: this.vel.y },
                    this.layoutParams.magnusStrength
                );
                gravityStep.x += magnus.fx * timeScale;
                gravityStep.y += magnus.fy * timeScale;
            }
            // 自旋衰减（空气阻力使角速度逐渐减小）
            if (this.spin !== 0) {
                this.spin = decaySpin(this.spin, 0.018 * timeScale);
                // 自旋极小时清零，避免浮点误差累积
                if (Math.abs(this.spin) < 0.001) this.spin = 0;
            }

            this.vel = this.vel.add(gravityStep);
            // B8 子步进：位移拆成 ≤6.5 px 的扫掠段，高速也不穿钉（含既有 13/14.5 发射器）。
            const _stepVec = this.vel.mult(timeScale);
            const _stepLen = Math.hypot(_stepVec.x, _stepVec.y);
            const _pinCfg = (typeof CONFIG !== 'undefined' && CONFIG.pinball) || {};
            const _substepPx = Number(_pinCfg.substepPx) || 6.5;
            const _substepMax = Math.max(1, Math.floor(Number(_pinCfg.substepMax) || 4));
            const _subSteps = Math.max(1, Math.min(_substepMax, Math.ceil(_stepLen / _substepPx)));
            this._lastSubSteps = _subSteps;
            this._lastSubstepPx = _stepLen / _subSteps;
            if (_subSteps > 1 && typeof game !== 'undefined' && game
                && typeof game.phase_pinballSubstepSweep === 'function') {
                game.phase_pinballSubstepSweep(this, pegs, width, height, _stepVec, _subSteps);
            } else {
                this.pos = this.pos.add(_stepVec);
            }
            // 仅内部核心/纹样随物理水平滚动与自旋旋转（高光与阴影保持世界坐标固定）
            this.rollAngle = (this.rollAngle || 0)
                + ((this.vel.x / Math.max(4, this.radius || 6)) * 0.78 + (this.spin || 0) * 0.55) * timeScale;
            // 当弹珠处于倍化状态（sizeBonus > 0）时，使用更低的摩擦力，防止卡墙
            const effectiveFriction = (this.radius > CONFIG.physics.marbleRadius)
                ? Math.min(CONFIG.physics.friction + 0.005, 0.998)
                : CONFIG.physics.friction;
            this.vel = this.vel.mult(Math.pow(effectiveFriction, timeScale));

            // K2 速度/位置有限性守卫（不做速度截断：子步进已消隧穿）。
            if (!Number.isFinite(this.vel.x) || !Number.isFinite(this.vel.y)) {
                this.vel.x = 0;
                this.vel.y = 2;
            }
            if (!Number.isFinite(this.pos.x) || !Number.isFinite(this.pos.y)) {
                this.pos.x = Math.max(this.radius, Math.min(width - this.radius, Number(this.pos.x) || width / 2));
                this.pos.y = Number(this.pos.y) || 0;
                this.vel.x = 0;
                this.vel.y = 2;
            }

            //  更新滚动音效
            // 计算当前速度的大小 (Magnitude)
            const currentSpeed = this.vel.mag();
            // 只有当球在向下滚动或者速度较快时才有声音 (防止卡在某处时还有声音)
            if (this.rollingSound) {
                this.rollingSound.update(currentSpeed);
            }

            // 边界碰撞
            if (this.pos.x < this.radius) { this.pos.x = this.radius; this.vel.x *= -0.6; }
            if (this.pos.x > width - this.radius) { this.pos.x = width - this.radius; this.vel.x *= -0.6; }
            
            // ==================== [triangle 布局专属] 底部侧边转盘触发检测 ====================
            // 弹珠进入转盘触发半径内且转盘处于冷却完成状态时，自动触发转盘旋转
            const _game = this.session && this.session.game;
            if (_game && _game.triangleSideWheels && _game.triangleSideWheels.length > 0) {
                for (const wheel of _game.triangleSideWheels) {
                    if (!wheel.spinning && wheel.cooldown <= 0) {
                        const dx = this.pos.x - wheel.x;
                        const dy = this.pos.y - wheel.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist < wheel.triggerRadius) {
                            // 触发转盘！
                            const ball = this;
                            wheel.spin((multiplier, label, color) => {
                                if (multiplier > 0 && ball.session && ball.session.collected) {
                                    // 将当前已收集的属性按倍率复制
                                    const currentCollected = [...ball.session.collected];
                                    for (let _k = 0; _k < multiplier - 1; _k++) {
                                        currentCollected.forEach(item => {
                                            ball.session.collected.push(typeof item === 'string' ? item : { ...item });
                                            ball.def.collected.push(typeof item === 'string' ? item : item.type);
                                        });
                                    }
                                    _game.spawn_createFloatingText(
                                        wheel.x, wheel.y - wheel.radius - 30,
                                        `属性 x${multiplier}!`, color || '#fbbf24'
                                    );
                                    _game.spawn_createSlotBurst(wheel.x, wheel.y, color || '#fbbf24');
                                    _game.ui_renderRecipeHUD();
                                } else if (multiplier === 0) {
                                    _game.spawn_createFloatingText(
                                        wheel.x, wheel.y - wheel.radius - 30,
                                        '空转~', '#94a3b8'
                                    );
                                }
                                // [修复] 转盘停止后重新尝试结算
                                // 原因：弹珠落底时 attemptComplete 因转盘旋转被拦截，
                                // 转盘停止后需要在此处重新触发，否则结算永远不会执行
                                if (_game.dropBalls.length === 0 && (ball.session || _game.currentSession)) {
                                    _game.phase_gathering_attemptComplete();
                                }
                            }, this._physicsRandom);
                        }
                    }
                }
            }

            // 底部退出
            const rewardZones = _game && Array.isArray(_game.bottomRewardZones) ? _game.bottomRewardZones : [];
            if (!this._bottomRewardZoneHits) this._bottomRewardZoneHits = new Set();
            for (const zone of rewardZones) {
                if (!zone) continue;
                const zoneKey = zone.id || `${zone.type}:${Math.round(zone.x)}:${Math.round(zone.y)}`;
                if (this._bottomRewardZoneHits.has(zoneKey)) continue;
                const entryX1 = Number.isFinite(zone.entryX1) ? zone.entryX1 : zone.x;
                const entryX2 = Number.isFinite(zone.entryX2) ? zone.entryX2 : zone.x + zone.w;
                let inZone = this.pos.x >= entryX1 && this.pos.x <= entryX2
                    && this.pos.y >= zone.y && this.pos.y <= zone.y + zone.h;
                if (!inZone && zone.workshopDevice && previousY < zone.y && this.pos.y >= zone.y) {
                    const fraction = (zone.y - previousY) / (this.pos.y - previousY);
                    const crossingX = previousX + (this.pos.x - previousX) * fraction;
                    inZone = crossingX >= entryX1 && crossingX <= entryX2;
                    if (inZone) {
                        this.pos.x = crossingX;
                        this.pos.y = zone.y + 1;
                    }
                }
                if (!inZone) continue;
                this._bottomRewardZoneHits.add(zoneKey);
                const rewardType = zone.type || 'explosive';
                const rewardItem = { type: rewardType, level: 1, source: 'bottom_reward_zone' };
                if (this.session && this.session.collected) this.session.collected.push(rewardItem);
                if (this.def && this.def.collected) this.def.collected.push(rewardType);
                if (_game.spawn_createFloatingText) {
                    const display = CONFIG.ui.attributeDisplay[rewardType];
                    const label = display ? display.name : rewardType;
                    _game.spawn_createFloatingText(
                        zone.x + zone.w / 2,
                        zone.y - 14,
                        `${label} +1`,
                        zone.color || '#fbbf24'
                    );
                }
                audio.playPowerup();
                return { type: 'reward_zone', material: rewardType };
            }

            if (this.pos.y > height + 150) { 
                this.active = false; 
                this.stopSound(); 
                return 'finished'; 
            }

            // ... (特殊槽位检测逻辑保持不变，只需注意 active=false 时调用 this.stopSound()) ...
            // @section:slot_detection - 底部槽位碰撞检测与属性收集触发
            for (let slot of slots) {
                if (slot.hit) continue;
                if (this.portalCooldown <= 0) {
                    // [连线触发] 计算弹珠圆心到连线线段的最短距离，替代旧的矩形包围盒检测
                    // [修复] 排除端点钉子区域：_t 必须落在连线内部（排除两端钉子半径范围），
                    //        防止球仅碰撞端点钉子时错误触发特殊槽。
                    const _sx = slot.x2 - slot.x, _sy = slot.y2 - slot.y;
                    const _segLenSq = _sx * _sx + _sy * _sy;
                    let _t = 0;
                    let _onSegmentInterior = false;
                    if (_segLenSq > 0) {
                        _t = ((this.pos.x - slot.x) * _sx + (this.pos.y - slot.y) * _sy) / _segLenSq;
                        // 钉子半径 / 线段长度 = 端点排除区间宽度
                        const _pegR = 6; // Peg.radius
                        const _segLen = Math.sqrt(_segLenSq);
                        const _tMargin = _pegR / _segLen;
                        // 只有投影落在两端钉子之间的内部区间时才触发
                        _onSegmentInterior = (_t > _tMargin && _t < 1 - _tMargin);
                        _t = Math.max(0, Math.min(1, _t));
                    }
                    const _closestX = slot.x + _t * _sx;
                    const _closestY = slot.y + _t * _sy;
                    const _distToLine = Math.hypot(this.pos.x - _closestX, this.pos.y - _closestY);
                    const _triggerThreshold = this.radius + slot.height; // slot.height = 12 为触发带宽
                    if (_onSegmentInterior && _distToLine < _triggerThreshold) {
                        // K3 机构专属槽：自行把关激活条件；返回 undefined 则继续扫描其他槽。
                        if (game && typeof game.phase_pinballOnSlot === 'function'
                            && ['kickout', 'ball_lock', 'spinner', 'jackpot'].includes(slot.type)) {
                            const _mechResult = game.phase_pinballOnSlot(this, slot);
                            if (_mechResult !== undefined) return _mechResult;
                            continue;
                        }
                        if (typeof slot.tryActivate === 'function' && !slot.tryActivate(this.session, game, this)) continue;
                        if (typeof slot.tryActivate !== 'function') slot.hit = true;
                        this.portalCooldown = 40; 
                        if (slot.type === 'multicast') {
                            game.workshop_noteContact?.(this.session?.marbleIndex, slot.type, 'volley');
                        }
                        if (slot.type === 'recall') {
                            this.pos.y = 80; this.vel.y = 2; this.portalCooldown = 60; audio.playPowerup(); game.spawn_createSlotBurst(slot.x, slot.y, CONFIG.colors.slotRecall); showToast("时空回溯！");
                        } else if (slot.type === 'multicast') {
                            if (this.session.multicastAdded.indexOf(slot) === -1) {
                                this.session.multicastAdded.push(slot);
                                this.session.multicast += 2; audio.playPowerup(); game.spawn_createSlotBurst(slot.x, slot.y, CONFIG.colors.slotMulticast); showToast("连续发射+2！");
                                this.triggerChargeBreakthrough(this.session.multicast, '#fbbf24');
                                game.combat_updateMulticastDisplay(2);
                            }
                        } else if (slot.type === 'split') {
                            if (this.canTriggerSplitSlot) {
                                this.active = false; 
                                this.stopSound(); // 
                                audio.playPowerup(); game.spawn_createSlotBurst(slot.x, slot.y, CONFIG.colors.slotSplit);
                                return { action: 'split', pos: this.pos, vel: this.vel, def: this.def };
                            }
                        } else if (slot.type === 'relic') {
                            this.active = false; 
                            this.stopSound(); // 
                            audio.playPowerup(); 
                            game.spawn_createSlotBurst(slot.x, slot.y, '#facc15', {intensity: 1.3});
                            return { type: 'slot', slotType: 'relic', pos: this.pos };
                        } else if (slot.type === 'skill_point') {
                            // V15.4：SP 已满 → 溢出转超频（由 02 的 combat_skillOverclock_add 消费）。
                            const baseCap = Number(game.maxSkillPoints) || Number(CONFIG.gameplay?.maxSkillPoints) || 3;
                            const _spMax = hasRelic(game, 'rune_siphon')
                                ? relicSkillCap(game, baseCap + getCampaignModifier(game, 'sp_capacity'))
                                : baseCap;
                            if ((Number(game.skillPoints) || 0) >= _spMax
                                && typeof game.combat_skillOverclock_add === 'function') {
                                slot.hit = true;
                                game.spawn_createSlotBurst?.(slot.x, slot.y, '#a855f7');
                                game.spawn_createFloatingText?.(slot.x, slot.y - 16, 'SP 溢出·超频 +1', '#a855f7');
                                game.combat_skillOverclock_add(1, { source: 'pinball_sp_overflow' });
                                continue;
                            }
                            // 1. 标记槽位被击中 (立即消失)
                            slot.hit = true;

                            // 2. 播放原地音效与爆炸 (立即反馈)
                            audio.playPowerup();
                            game.spawn_createSlotBurst(slot.x, slot.y, CONFIG.colors.slotSkill);
                            showToast("技能点获取!");

                            // --- [新增] 引导动画逻辑 ---
                            
                            // A. 计算 UI 目标位置 (下一个空的技能槽)
                            // 获取所有槽位 DOM
                            const uiSlots = document.querySelectorAll('.sp-slot');
                            // 当前点数即为下一个空槽的索引 (例如有0点，下一个是第0个)
                            const targetIndex = game.skillPoints; 
                            
                            let targetX = game.width * 0.78;
                            let targetY = Math.max(80, game.height - 46);

                            // 如果能找到可见的旧 DOM 元素，计算其中心坐标（像素模式下 .sp-slot 隐藏时 rect 宽高为 0）
                            if (uiSlots && uiSlots[targetIndex]) {
                                const rect = uiSlots[targetIndex].getBoundingClientRect();
                                if (rect && rect.width > 0 && rect.height > 0) {
                                    targetX = rect.left + rect.width / 2;
                                    targetY = rect.top + rect.height / 2;
                                }
                            }

                            // B. 创建飞行能量球
                            const orb = new EnergyOrb(
                                slot.x, slot.y,   // 起点：槽位位置
                                targetX, targetY, // 终点：UI 位置
                                CONFIG.colors.slotSkill, // 颜色：绿色
                                new Vec2(0, -8),  // 初速度：向上喷出
                                () => {
                                    // --- C. 到达回调 (On Arrive) ---
                                    // 只有当球飞到时，才真正增加点数
                                    if (hasRelic(game, 'rune_siphon')) {
                                        game.skillPoints = Math.min(_spMax, (game.skillPoints || 0) + 1);
                                        game.ui?.updateSkillPoints?.(game.skillPoints);
                                        game.ui?.updateSkillBar?.(game.skillPoints, game.activeSkills);
                                    } else {
                                        game.spawn_addSkillPoint(1);
                                    }

                                    // 触发 UI 闪光特效
                                    // 重新获取一次 DOM，因为 addSkillPoint 可能重绘了它们
                                    const updatedSlots = document.querySelectorAll('.sp-slot');
                                    // 刚刚加了1点，所以现在要闪烁的是 (总点数 - 1) 的位置
                                    const filledSlot = updatedSlots[game.skillPoints - 1];
                                    
                                    if (filledSlot) {
                                        filledSlot.classList.remove('flash');
                                        void filledSlot.offsetWidth; // 强制重绘
                                        filledSlot.classList.add('flash');
                                    }
                                    
                                    // 播放到达音效 (可选)
                                    audio.playCollect();
                                },
                                {
                                    // @perf-impact: Skill point orb is a rare semantic reward; keep it brighter than peg-hit orbs.
                                    baseSize: 2.2,
                                    maxTrailLen: 6,
                                    trailAlpha: 0.24,
                                    haloAlpha: 0.32,
                                    coreAlpha: 0.95,
                                    compositeOperation: 'lighter',
                                    burstXMult: 2.4,
                                    burstYMult: 0.55,
                                    minSpeed: 2.5,
                                    hoverTime: 18,
                                    floatForce: 0.18
                                }
                            );

                            // 将光球加入游戏循环
                            game.energyOrbs.push(orb);
                        }else if (slot.type === 'wheel') {
                            slot.hit = true;
                            this.stopSound();
                            
                            const currentAttrs = [...this.session.collected];
                            
                            if (currentAttrs.length === 0) {
                                audio.playEffect('bump');
                                game.spawn_createSlotBurst(slot.x, slot.y, '#ffffff');
                                showToast("无属性可复制");
                                game.phase_gathering_attemptComplete(); 
                                return { type: 'slot', slotType: 'wheel', pos: this.pos };
                            }

                            // [修改] 触发转盘
                            audio.playPowerup(); 
                            game.spawn_createSlotBurst(slot.x, slot.y, CONFIG.colors.slotWheel);
                            showToast("命运轮盘启动!");

                            // [修改] 使用屏幕中心坐标 (game.width/2, game.height/2)
                            // 稍微向上偏移一点 (-50) 视觉更平衡
                            const wheelX = game.width / 2;
                            const wheelY = game.height / 2 - 50; 
                            
                            game.isWheelSpinning = true;

                            game.fortuneWheel.spin(wheelX, wheelY, currentAttrs, (winningType, rewardCount) => {
                                // [修改] 使用转盘计算出的 rewardCount
                                const addCount = rewardCount || 1; 
                                
                                for(let k=0; k<addCount; k++) {
                                    this.session.collected.push(winningType);
                                    this.def.collected.push(winningType);
                                }
                                // 3. 同步给主队列中的弹珠定义，防止结算时丢失
								/*
                                if (game.marbleQueue[game.activeMarbleIndex]) {
                                    game.marbleQueue[game.activeMarbleIndex].collected = [...this.session.collected];
                                }
                                */
                                // 获取属性名称
                                const attrName = CONFIG.ui.attributeDisplay[winningType] ? CONFIG.ui.attributeDisplay[winningType].name : winningType;
                                
                                // 文字提示位置也改为屏幕中间
                                game.spawn_createFloatingText(wheelX, wheelY + 80, `${attrName} +${addCount}!`, "#fff");
                                game.spawn_createSlotBurst(wheelX, wheelY, '#fff');
                                audio.playPowerup(5);
                                game.ui_renderRecipeHUD();
                                game.isWheelSpinning = false;
                                
                                if (game.dropBalls.length === 0) { 
                                    if (this.session) this.session.activeBalls = 0; 
                                    game.phase_gathering_attemptComplete();
                                }
                            }, this._physicsRandom);

                            return { type: 'slot', slotType: 'wheel', pos: this.pos };
                        } else if (slot.type === 'launcher') {
                            const midX = (slot.x + slot.x2) / 2;
                            const midY = (slot.y + slot.y2) / 2;
                            const dir = typeof slot.getLaunchDirection === 'function'
                                ? slot.getLaunchDirection()
                                : { x: 0, y: -1 };
                            const speed = Math.max(8, slot.launchSpeed || 13);
                            this.pos.x = midX + dir.x * (this.radius + 6);
                            this.pos.y = midY + dir.y * (this.radius + 6);
                            this.vel.x = dir.x * speed;
                            this.vel.y = dir.y * speed;
                            this.angularVel += speed * 0.05;
                            this.portalCooldown = Math.max(this.portalCooldown, 14);
                            if (slot.spinVisual !== false) slot._spinAngle += 0.45;
                            audio.playPowerup();
                            game.spawn_createSlotBurst(midX, midY, CONFIG.colors.slotLauncher || '#22d3ee');
                            if (game.spawn_createFloatingText) {
                                game.spawn_createFloatingText(midX, midY - 16, '高速发射!', CONFIG.colors.slotLauncher || '#22d3ee');
                            }
                            return { type: 'slot', slotType: 'launcher', pos: this.pos };
                        } else if (slot.type === 'energy_wheel') {
                            const midX = (slot.x + slot.x2) / 2;
                            const midY = (slot.y + slot.y2) / 2;
                            const sessions = Array.isArray(game.gatheringSessions) && game.gatheringSessions.length > 0
                                ? game.gatheringSessions
                                : [this.session];
                            const targets = sessions.filter(Boolean).slice(0, 3);
                            for (const target of targets) {
                                target.multicast = (target.multicast || 0) + 1;
                            }
                            if (this.session) {
                                this.triggerChargeBreakthrough(this.session.multicast || 1, CONFIG.colors.slotEnergyWheel || '#fde047');
                            }
                            this.vel.x *= 0.65;
                            this.vel.y = Math.min(this.vel.y + 1.8, 8);
                            this.angularVel += 0.35;
                            this.portalCooldown = Math.max(this.portalCooldown, 16);
                            if (slot.spinVisual !== false) slot._spinAngle += 0.75;
                            audio.playPowerup();
                            game.spawn_createSlotBurst(midX, midY, CONFIG.colors.slotEnergyWheel || '#fde047', {intensity: 1.3});
                            if (game.spawn_createFloatingText) {
                                game.spawn_createFloatingText(midX, midY - 18, `连射能量 +${targets.length}`, CONFIG.colors.slotEnergyWheel || '#fde047');
                            }
                            if (game.combat_updateMulticastDisplay && targets.length > 0) {
                                game.combat_updateMulticastDisplay(targets.length);
                            }
                            return { type: 'slot', slotType: 'energy_wheel', pos: this.pos };
                        }
                    }
                }
            }

            // @section:peg_collision_resolution - 钉子碰撞解算（增强版物理 + 布局修正）
            // --- [物理增强] Galton Board 钉子碰撞检测（增强版）---
            // 在原有法向反弹基础上，增加：
            //   1. 速度依赖弹性系数（高速碰撞更弹，低速碰撞更粘）
            //   2. 切向摩擦力（减小切向速度，产生角动量）
            //   3. 微观噪声（模拟钉子表面不规则）
            for (let peg of pegs) {
                if (!peg) continue;
                if (_skipPegCollision) continue;
                if (peg.mech && peg.mech.down) continue;
                if (peg.shape === 'barrier' && peg.segment) {
                    const sx = peg.segment.x2 - peg.segment.x1;
                    const sy = peg.segment.y2 - peg.segment.y1;
                    const segLenSq = sx * sx + sy * sy;
                    if (segLenSq <= 0) continue;
                    let t = ((this.pos.x - peg.segment.x1) * sx + (this.pos.y - peg.segment.y1) * sy) / segLenSq;
                    t = Math.max(0, Math.min(1, t));
                    const closest = new Vec2(peg.segment.x1 + sx * t, peg.segment.y1 + sy * t);
                    let dx = this.pos.x - closest.x;
                    let dy = this.pos.y - closest.y;
                    let dist = Math.hypot(dx, dy);
                    const halfThickness = (peg.thickness || peg.radius * 2) / 2;
                    const minDist = this.radius + halfThickness;
                    if (dist < minDist) {
                        let n;
                        if (dist > 0.001) {
                            n = new Vec2(dx / dist, dy / dist);
                        } else {
                            const segLen = Math.sqrt(segLenSq);
                            n = new Vec2(-sy / segLen, sx / segLen);
                        }
                        this.pos = closest.add(n.mult(minDist + 0.1));
                        const impactVel = new Vec2(this.vel.x, this.vel.y);
                        const d = this.vel.dot(n);
                        if (d < 0) {
                            const elasticity = Math.min(1.22, CONFIG.physics.elasticity * (CONFIG.physics.pinkpegElasticityMuti || 2.2) * 0.58);
                            this.vel = this.vel.sub(n.mult(2 * d)).mult(elasticity);
                            const tangent = new Vec2(-n.y, n.x);
                            const slide = this.vel.dot(tangent);
                            this.vel = this.vel.sub(tangent.mult(slide * 0.08));
                        }
                        if (peg.mech) {
                            if (game && typeof game.phase_pinballOnMechContact === 'function') {
                                game.phase_pinballOnMechContact(this, peg, n, impactVel, d);
                            }
                            continue;
                        }
                        if (peg.frozenTurns <= 0 && this.canScorePeg(peg) && !(this._mechAirtime > 0)) {
                            this.markScoredPeg(peg);
                            peg.hit(impactVel.mag());
                            this.hitCount++;
                            this._emitChargeOrb(game, this.pos.x, this.pos.y, impactVel, 'pink', { secondary: true, session: this.session });
                        }
                    }
                    continue;
                }
                let dist = this.pos.dist(peg.pos); let minDist = this.radius + peg.radius;
                if (dist < minDist) {
                    let n = this.pos.sub(peg.pos).norm();
                    this.pos = peg.pos.add(n.mult(minDist + 0.1));
                    const impactVel = new Vec2(this.vel.x, this.vel.y);

                    let d = this.vel.dot(n);
                    if (d < 0) {
                        // [增强版碰撞解算]
                        // 籁钉（pink）保持原有特殊弹性倍率逻辑
                        if (peg.type === 'pink') {
                            const elasticity = CONFIG.physics.elasticity * CONFIG.physics.pinkpegElasticityMuti;
                            this.vel = this.vel.sub(n.mult(2 * d)).mult(elasticity);
                            this.vel.x += (this._physicsRandom() - 0.5) * 0.5;
                        } else {
                            // 普通钉子：使用增强版物理碰撞（速度依赖弹性 + 切向摩擦 + 角动量）
                            const params = this.layoutParams || getLayoutParams('default');
                            const collResult = resolveEnhancedCollision(
                                { pos: this.pos, vel: this.vel, spin: this.spin },
                                peg,
                                params,
                                this._physicsRandom
                            );
                            this.vel.x = collResult.newVel.x;
                            this.vel.y = collResult.newVel.y;
                            this.spin  = collResult.newSpin;
                        }
                        // [v11.0-M1] 真实物理倾台碰钉偏转：倾斜台面时，每次碰钉均朝低侧施加明显横向冲量
                        if (Math.abs(tiltX) > 0.02) {
                            const pegDeflect = (CONFIG.physics.tiltPegDeflectImpulse || 0.95) * (this.tiltBoostMultiplier || 1);
                            this.vel.x = Math.max(-9.5, Math.min(9.5, this.vel.x + tiltX * pegDeflect));
                        }
                    }

                    // K4 机构钉：完成弹性解算后叠加机构冲量，然后整段跳过计分/充能/属性/同化/回响。
                    if (peg.mech) {
                        if (game && typeof game.phase_pinballOnMechContact === 'function') {
                            game.phase_pinballOnMechContact(this, peg, n, impactVel, d);
                        }
                        continue;
                    }

                    // ==================== [布局位置物理修正] ====================
                    // 根据 peg.layoutRole 在碰撞解算完成后施加额外物理修正
                    // 这是真实的力学差异，不只是视觉效果
                    if (peg.layoutRole && d < 0) {
                        const role = peg.layoutRole;
                        const boardCenterX = width / 2;

                        if (role === 'wide_edge') {
                            // 宽行边缘钉子：施加朝向内侧的横向冲量
                            // 模拟「括号」将偏移弹珠弹回中央的物理效果
                            // 冲量方向：从边缘指向中轴线
                            const toCenter = boardCenterX - this.pos.x;
                            const pushStrength = 0.55 + Math.abs(d) * 0.08; // 撞得越猛，回弹越强
                            this.vel.x += Math.sign(toCenter) * pushStrength;

                        } else if (role === 'sparse_narrow') {
                            // 窄行钉子：弹性增强 +18%，弹珠穿越窄行时速度损失更少
                            // 模拟「通道加速」效果：窄行间距大，弹珠在此加速蓄能
                            const speedBoost = 1.18;
                            this.vel.x *= speedBoost;
                            this.vel.y *= speedBoost;
                            // 同时轻微增加向下速度，保持下落动能
                            this.vel.y += 0.3;

                        } else if (role === 'diamond_mid') {
                            // 菱形中段钉子：施加轻微向下的额外冲量
                            // 模拟「中段密集区」将弹珠沉入菱形核心的物理效果
                            this.vel.y += 0.45;
                            // 同时轻微收拢横向速度，让弹珠在中段更集中
                            this.vel.x *= 0.88;

                        } else if (role === 'triangle_funnel') {
                            // 漏斗区钉子：施加朝向中轴线的横向收拢力
                            // 越往下（row 越大）收拢力越强，模拟漏斗物理
                            const toCenter = boardCenterX - this.pos.x;
                            // 收拢力随行号增大而增强（漏斗越窄越聚）
                            const funnelStrength = 0.35 + (peg.row / 20) * 0.25;
                            this.vel.x += Math.sign(toCenter) * funnelStrength;

                        } else if (role === 'mirror_center') {
                            // 镜像轴边缘钉子：横向速度取反（镜像反射）
                            // 强化对称感：弹珠碘到对称轴边缘后被「镜像」射回
                            this.vel.x *= -0.85; // 镜像反转 + 轻微衰减

                        } else if (role === 'mirror_axis') {
                            // [镜像裂分] 中轴线特殊钉子：有概率在对称位置复制弹珠
                            // 复制出的弹珠仅复制当前速度，不复制属性；其后续收集属性归入原弹珠
                            if (!this._mirrorAxisCooldown && this._physicsRandom() < CONFIG.balance.mirrorAxisCloneChance) {
                                // 计算对称位置：关于中轴线水平镜像
                                const centerX = width / 2;
                                const mirrorX = 2 * centerX - this.pos.x;
                                // 弹珠速度水平分量取反（对称运动）
                                const cloneVelX = -this.vel.x;
                                const cloneVelY = this.vel.y;

                                // 返回复制指令，由 game_phase.js 处理实际生成
                                // 设置短暂冷却，防止同一弹珠在同一钉子上连续触发
                                this._mirrorAxisCooldown = 20; // 20帧冷却

                                // 触发视觉特效：镜像裂分脉冲
                                game.spawn_createAssimilationPulse(peg.pos.x, peg.pos.y, '#fbbf24', {isMutation: true});
                                game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 28, '镜像裂分!', '#fbbf24');
                                audio.playPowerup();

                                return {
                                    action: 'mirror_clone',
                                    pos: this.pos,
                                    mirrorX: mirrorX,
                                    vel: new Vec2(cloneVelX, cloneVelY),
                                    originalBall: this
                                };
                            }
                        }
                    }

                    if (peg.frozenTurns <= 0 && this.canScorePeg(peg) && !(this._mechAirtime > 0)) {
                        // --- [关键修改：传递速度参数] ---
                        const impactSpeedVal = impactVel.mag(); 
                        this.markScoredPeg(peg);
                        peg.hit(impactSpeedVal);
                        game.workshop_noteContact?.(this.session?.marbleIndex, peg.type,
                            peg.type === 'damage' ? 'heavy' : null);
                        this.hitCount++; 
                        // 如果是普通钉子 (normal)，触发两次能量微粒汇入弹珠蓄能
                        this._emitChargeOrb(game, this.pos.x, this.pos.y, impactVel, peg.type, { session: this.session });

                        if (peg.type === 'normal' && this._physicsRandom() < CONFIG.balance.normalPegSecondEnergChancey) {
                            this._emitChargeOrb(game, this.pos.x, this.pos.y, impactVel.mult(0.65), 'normal', { secondary: true, session: this.session });
                        }

                        if (this.def.type === 'resonance') {
                            if (this._physicsRandom() < CONFIG.balance.normalPegSecondEnergChancey){
                                this._emitChargeOrb(game, this.pos.x, this.pos.y, impactVel.mult(0.21+0.42 * this._physicsRandom()), 'resonance', { secondary: true, session: this.session });
                            }
                            if (this._physicsRandom() < CONFIG.balance.normalPegSecondEnergChancey){
                                this._emitChargeOrb(game, this.pos.x, this.pos.y, impactVel.mult(-0.21-0.72 * this._physicsRandom()), 'resonance', { secondary: true, session: this.session });
                            }
                            
                        }

                        if (this.session.currentHits >= this.session.nextTriggerThreshold) {
                            this.session.currentHits = 0;
                            this.session.multicast++;
                          // 增加阈值
                            this.session.nextTriggerThreshold = this.session.nextTriggerThreshold + CONFIG.gameplay.nextTriggerThresholdIncrease;
                            // 同步更新 Game 类的持久变量，确保下一颗球能继承这个数值
                            game.persistentThreshold = this.session.nextTriggerThreshold;
                            this.triggerChargeBreakthrough(this.session.multicast);
                              showToast(`充能！下一次: ${this.session.nextTriggerThreshold}`); audio.playPowerup();
                        }

                        if (peg.type !== 'pink') {
                            this.handlePegInteraction(peg, game); // 传入 game
                        }

                        // ==================== [新属性] 回响虚影 Peg ====================
                        // 弹珠碰 Peg 时，按 (30% + echoLevel × 5% + 共鸣 triggerChanceBonus) 概率生成虚影 Peg。
                        // 虚影 Peg 复用 GhostPeg 实现，life ≈ 60 帧（约 1 秒）。
                        // 虚影的虚影固定 25% 概率再生（_isEchoChild=true，防止递归）。
                        if (isCollectiblePegType(peg.type) && game.ghostPegs && game.runeGrid) {
                            // 累加 grid 中所有 echo 符文等级
                            let echoLevel = 0;
                            for (const item of game.runeGrid) {
                                if (item && typeof item === 'object' && item.id && item.id.indexOf('rune_echo') === 0) {
                                    echoLevel += (item.level || 1);
                                }
                            }
                            if (echoLevel > 0) {
                                const echoCfg = (CONFIG.mechanics && CONFIG.mechanics.echo) || {};
                                const baseChance = echoCfg.phantomChance || 0.30;
                                const perLvl = echoCfg.phantomChancePerLevel || 0.05;
                                const echoRes = game.activeElementResonances && game.activeElementResonances['echo'];
                                const triggerBonus = (echoRes && echoRes.params) ? (echoRes.params.triggerChanceBonus || 0) : 0;
                                const isEchoChildPeg = !!peg._isEchoChild;
                                const finalChance = isEchoChildPeg
                                    ? (echoCfg.phantomChildChance || 0.25)
                                    : Math.min(1.0, baseChance + echoLevel * perLvl + triggerBonus);
                                if (this._physicsRandom() < finalChance && game.ghostPegs.length < 16) {
                                    // 虚影位置：略偏移于源 peg
                                    const offsetX = (this._physicsRandom() - 0.5) * 28;
                                    const offsetY = (this._physicsRandom() - 0.5) * 18;
                                    const gx = peg.pos.x + offsetX;
                                    const gy = peg.pos.y + offsetY;
                                    if (gx > 20 && gx < (game.width - 20) && gy > 40 && gy < (game.boardBottomY + 20)) {
                                        const ghost = new GhostPeg(gx, gy, peg.type, peg.level || 1);
                                        // 标记虚影来源：若已是 echo child，则不再继续传播
                                        ghost._isEchoChild = true;
                                        // 缩短生命：1000ms ≈ 60 帧
                                        ghost.life = 60;
                                        ghost.maxLife = 60;
                                        game.ghostPegs.push(ghost);
                                        if (game.spawn_createFloatingText) {
                                            game.spawn_createFloatingText(gx, gy - 18, '🔁回响', '#a78bfa');
                                        }
                                    }
                                }
                            }
                        }

                        // ==================== [新属性] 回响弹珠概率分裂 ====================
                        // 回响弹珠（def.type === 'echo'）撞击属性钉子时，按概率原地分裂
                        // 复用 SpecialSlot 'split' 同款分裂返回值，由 game_phase.js 创建两颗新球
                        // 限制：每颗球至多分裂一次（_echoSplitUsed），且 canTriggerSplitSlot=true
                        if (
                            this.def && this.def.type === 'echo' &&
                            !this._echoSplitUsed &&
                            this.canTriggerSplitSlot &&
                            isCollectiblePegType(peg.type)
                        ) {
                            const echoCfg2 = (CONFIG.mechanics && CONFIG.mechanics.echo) || {};
                            const splitChance = echoCfg2.marbleSplitChance || 0.18;
                            if (this._physicsRandom() < splitChance) {
                                this._echoSplitUsed = true;
                                this.active = false;
                                this.stopSound();
                                audio.playPowerup();
                                game.spawn_createSlotBurst(peg.pos.x, peg.pos.y, '#60a5fa');
                                game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 24, '🔁回响分裂!', '#60a5fa');
                                return { action: 'split', pos: this.pos, vel: this.vel, def: this.def };
                            }
                        }

                        // @section:layout_special_effects - 布局专属特殊效果（漏斗/菱形/稀疏通道）
                        // ==================== [布局补偿] 布局专属特殊效果 ====================
                        const boardLayout = game.boardLayout || 'default';

                        // --- [triangle] 漏斗共鸣 ---
                        // 弹珠碰撞任意钉子时，20% 概率额外再收集一次该钉子的属性
                        // 模拟弹珠在收窄通道中被多次反弹的物理效果
                        if (boardLayout === 'triangle' && isCollectiblePegType(peg.type)) {
                            if (this._physicsRandom() < 0.20) {
                                const bonusItem = { type: peg.type, level: peg.level || 1 };
                                this.session.collected.push(bonusItem);
                                this.def.collected.push(peg.type);
                                game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 24, '漏斗共鸣!', '#f59e0b');
                            }
                        }

                        // --- [diamond] 中段爆发 ---
                        // 弹珠碰撞菱形中段（行号在 rows/4 ~ 3*rows/4 范围内）的钉子时
                        // 充能计数额外 +1，加速多播积累
                        if (boardLayout === 'diamond') {
                            const totalRows = game.currentRows || CONFIG.gameplay.rows;
                            const rowQ1 = Math.floor(totalRows * 0.25);
                            const rowQ3 = Math.floor(totalRows * 0.75);
                            if (peg.row !== undefined && peg.row >= rowQ1 && peg.row <= rowQ3) {
                                this.session.currentHits++;
                                if (this.session.currentHits >= this.session.nextTriggerThreshold) {
                                    this.session.currentHits = 0;
                                    this.session.multicast++;
                                    this.session.nextTriggerThreshold += CONFIG.gameplay.nextTriggerThresholdIncrease;
                                    game.persistentThreshold = this.session.nextTriggerThreshold;
                                    this.triggerChargeBreakthrough(this.session.multicast, '#fbbf24');
                                    game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 24, '中段爆发!', '#a78bfa');
                                    audio.playPowerup();
                                }

                                // ==================== [菱形裂变回响] 生成虚影钉子 ====================
                                // 中段属性钉子被碰撞时，30% 概率在对角方向裂变出虚影钉子
                                if (isCollectiblePegType(peg.type) && this._physicsRandom() < 0.30) {
                                    if (game.ghostPegs && game.ghostPegs.length < 8) { // 最多 8 个虚影，防止堆积
                                        // 随机选择对角方向：左上/右上/左下/右下
                                        const diagDirs = [[-1,-1],[1,-1],[-1,1],[1,1]];
                                        const dir = diagDirs[Math.floor(this._physicsRandom() * 4)];
                                        const spacing = (CONFIG.gameplay.spacingX || 35); // 钉子间距
                                        const gx = peg.pos.x + dir[0] * spacing * 0.8;
                                        const gy = peg.pos.y + dir[1] * spacing * 0.6;
                                        // 边界检查：虚影钉子不能超出钉盘范围
                                        if (gx > 20 && gx < (game.width - 20) && gy > 40 && gy < (game.boardBottomY + 20)) {
                                            const ghost = new GhostPeg(gx, gy, peg.type, peg.level || 1);
                                            game.ghostPegs.push(ghost);
                                            game.spawn_createFloatingText(gx, gy - 20, '裂变!', '#c084fc');
                                        }
                                    }
                                }
                            }
                        }

                        // --- [sparse] 通道蓄力 ---
                        // [sparse] 通道蓄力：穿越窄行（奇数行）未碰任何钉子后，激活蓄力状态
                        // 触发时机：本次碰撞到属性钉子，且 channelCharged=true
                        // 效果：本次收集的属性等级 +1（蓄力后爆发，最高 Lv.3）
                        // 注意：蓄力状态在收集完成后消耗，不影响 normal/pink 钉子
                        if (boardLayout === 'sparse' && this.channelCharged && isCollectiblePegType(peg.type)) {
                            // 标记本次碰撞需要等级加成，在下方收集逻辑执行后提升
                            this._pendingChannelBoost = true;
                            this.channelCharged = false;
                        }

                        // --- [wide_narrow] 边缘共振 ---
                        // 弹珠碰撞偶数行（宽行）的边缘钉子（列号 0/1 或倒数 0/1）时
                        // 65% 概率额外收集一次该钉子属性
                        if (boardLayout === 'wide_narrow' && isCollectiblePegType(peg.type)) {
                            const isWideRow = (peg.row !== undefined && peg.row % 2 === 0);
                            if (isWideRow) {
                                const rowPegs = pegs.filter(p => p.row === peg.row);
                                const isEdge = rowPegs.length > 0 && (
                                    peg.col <= 1 || peg.col >= rowPegs.length - 2
                                );
                                if (isEdge && this._physicsRandom() < 0.65) {
                                    const bonusItem = { type: peg.type, level: peg.level || 1 };
                                    this.session.collected.push(bonusItem);
                                    this.def.collected.push(peg.type);
                                    game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 24, '边缘共振!', '#fb923c');
                                }
                            }
                        }

                        const _attrCapLimit = this.isMultiballExtra
                            ? (Number(CONFIG?.pinball?.multiball?.extraAttrCap) || 2)
                            : (Number(CONFIG?.pinball?.attrCollectCapPerBall) || 14);
                        if (isCollectiblePegType(peg.type) && (this._extraCollected || 0) < _attrCapLimit) { 
                            this._extraCollected = (this._extraCollected || 0) + 1;
                            // @section:attribute_collection - 属性收集逻辑与实时合成判断
                            // --- [新增/修改] 实时合成逻辑 ---
                            let finalType = peg.type;
                            let isSynthesized = false;
                            const collectedList = this.session.collected;

                            // 1. 元素合成逻辑 (冰 + 火 = 雷)
                            if (peg.type === 'pyro') {
                                const iceIdx = collectedList.findIndex(item => (typeof item === 'string' ? item : item.type) === 'cryo');
                                if (iceIdx !== -1) {
                                    collectedList.splice(iceIdx, 1);
                                    finalType = 'lightning';
                                    isSynthesized = true;
                                }
                            } else if (peg.type === 'cryo') {
                                const fireIdx = collectedList.findIndex(item => (typeof item === 'string' ? item : item.type) === 'pyro');
                                if (fireIdx !== -1) {
                                    collectedList.splice(fireIdx, 1);
                                    finalType = 'lightning';
                                    isSynthesized = true;
                                }
                            }

                            // 2. 进化属性唯一性检查 (飞剑、风)
                            const rules = CONFIG.evolutionRules;
                            let originalBaseType = null;
                            let isEvolutionResult = false;

                            for (const [baseType, ruleSet] of Object.entries(rules)) {
                                for (const [pegType, rule] of Object.entries(ruleSet)) {
                                    if (rule.result === peg.type) {
                                        isEvolutionResult = true;
                                        originalBaseType = baseType;
                                        break;
                                    }
                                }
                                if (isEvolutionResult) break;
                            }

                            if (isEvolutionResult) {
                                const alreadyInCurrent = this.session.collected.some(item => (typeof item === 'string' ? item : item.type) === peg.type);
                                const alreadyInQueue = game.marbleQueue.some(m => m.collected && m.collected.some(item => (typeof item === 'string' ? item : item.type) === peg.type));
                                
                                if (alreadyInCurrent || alreadyInQueue) {
                                    finalType = originalBaseType;
                                }
                            }

                            // [设计约束] 激光属性仅能通过弹珠本身或符文提供，不能由钉子给予。
                            // 即使场上存在激光钉子（如通过历史存档或其他途径产生），碰撞也不会给弹珠提供激光属性。
                            if (finalType === 'laser') {
                                return null;
                            }

                            // [修复] 确保 finalType 在 attributeDisplay 中有定义，否则不加入收集列表
                            if (!CONFIG.ui.attributeDisplay[finalType]) {
                                console.warn(`Attempted to collect unknown attribute type: ${finalType}`);
                                return null;
                            }

                            // 将最终结果加入收集列表
                            // [sparse 通道蓄力] 如果有待处理的等级加成，提升本次收集的属性等级
                            const baseLevel = peg.level || 1;
                            const boostedLevel = (this._pendingChannelBoost) 
                                ? Math.min(baseLevel + 1, 3) 
                                : baseLevel;
                            const collectedItem = { type: finalType, level: boostedLevel };
                            this.session.collected.push(collectedItem); 
                            this.def.collected.push(finalType); 

                            // [sparse 通道蓄力] 消耗蓄力并显示反馈
                            if (this._pendingChannelBoost) {
                                this._pendingChannelBoost = false;
                                game.spawn_createFloatingText(peg.pos.x, peg.pos.y - 24, '通道蓄力! +Lv', '#34d399');
                            }

                            // ---  合成反馈 ---
                            if (isSynthesized) {
                                game.spawn_createFloatingText(this.pos.x, this.pos.y, "⚡ 合成", "#c084fc");
                                audio.playLightning(); // 播放闪电音效
                            }

                            return { type: 'collected', material: finalType };
                        }
                        
                        if (this.def.type === 'rainbow' && !this.isRainbowShard) { 
                            this.active = false; 
                            this.stopSound(); // 
                            return { action: 'rainbow_split', pos: this.pos, vel: this.vel }; 
                        }
                    }
                }

            // @section:sparse_channel_charge - sparse 布局通道蓄力检测
            // ==================== [布局补偿] sparse 通道蓄力检测 ====================
            // 检测弹珠是否穿越了奇数行（窄行）而没有碰到任何钉子
            // 原理：记录弹珠当前 Y 坐标对应的行号，如果跨越了奇数行且该行没有碰撞，则激活蓄力
            if ((game.boardLayout || 'default') === 'sparse') {
                const spacingY = CONFIG.gameplay.spacingY || 32;
                const offsetY = Math.min(120, (this.pos.y > 0 ? this.pos.y : 0) * 0.2);
                // 估算当前行号（粗略）
                const estimatedRow = Math.floor((this.pos.y - offsetY) / spacingY);
                if (estimatedRow !== this._lastRowPassed && estimatedRow >= 0) {
                    // 如果刚经过的行是奇数行（窄行），且本帧没有碰到钉子，则激活蓄力
                    const isOddRow = (this._lastRowPassed % 2 !== 0);
                    if (isOddRow && this._lastRowPassed >= 0) {
                        // 检查上一行是否有碰撞（通过检查该行钉子的 litTimer）
                        const lastRowPegs = pegs.filter(p => p.row === this._lastRowPassed);
                        const hadCollision = lastRowPegs.some(p => p.litTimer > 0);
                        if (!hadCollision && lastRowPegs.length > 0) {
                            this.channelCharged = true;
                        }
                    }
                    this._lastRowPassed = estimatedRow;
                }
            }
            }

            // @section:ghost_peg_collision - diamond 布局虚影钉子碰撞检测
            // ==================== [diamond 布局专属] 虚影钉子碰撞检测 ====================
            // 弹珠碰撞虚影钉子时，额外收集一次属性并消除虚影
            if (_game && _game.ghostPegs && _game.ghostPegs.length > 0) {
                for (const ghost of _game.ghostPegs) {
                    if (!ghost.active || ghost.triggered) continue;
                    const gdx = this.pos.x - ghost.pos.x;
                    const gdy = this.pos.y - ghost.pos.y;
                    const gdist = Math.sqrt(gdx * gdx + gdy * gdy);
                    if (gdist < this.radius + ghost.radius) {
                        ghost.triggered = true;
                        ghost.active = false;
                        // 额外收集一次虚影钉子的属性
                        if (this.session && ghost.type !== 'normal') {
                            const ghostItem = { type: ghost.type, level: ghost.level || 1 };
                            this.session.collected.push(ghostItem);
                            this.def.collected.push(ghost.type);
                            _game.spawn_createFloatingText(
                                ghost.pos.x, ghost.pos.y - 20,
                                '回响!', '#c084fc'
                            );
                            _game.spawn_createSlotBurst(ghost.pos.x, ghost.pos.y, '#a855f7');
                            _game.ui_renderRecipeHUD();
                        }
                    }
                }
            }

            return null;
        }
        stopSound() {
            if (this.rollingSound) {
                this.rollingSound.stop();
                this.rollingSound = null;
            }
        }

                /**
         * @method draw
         * @description 分层绘制弹珠 (更新：爆破弹珠专属视觉)
         */
        draw(ctx) {
            if (!this.active) return;
            // [像素风] 弹珠：类型色阶像素球 + 最强两属性环绕点
            if (isPixelArtMode()) {
                pxDrawBall(ctx, this);
                return;
            }

            const x = this.pos.x;
            const y = this.pos.y;
            const r = this.radius;
            const buffs = this.getBuffState();
            // @perf-impact: LAYER 0 环境光晕为每球每帧 r*30 半径大面积径向填充，移动端 fill-rate 开销大。
            // 纯装饰性 ambient，low 档关闭以降温；球体本体（LAYER 2+）仍完整表达属性，可读性不受影响。
            const _ballAmbientGlow = ((typeof game !== 'undefined' && game.perfQualityLevel)
                ? CONFIG.performance[game.perfQualityLevel].ballAmbientGlow : true) !== false;

            ctx.save();
            ctx.translate(x, y);

            // 世界坐标系固定底部投影（绝不随弹珠滚动旋转）
            ctx.save();
            ctx.fillStyle = 'rgba(4, 7, 16, 0.42)';
            ctx.beginPath();
            ctx.ellipse(r * 0.16, r * 0.88, r * 0.88, Math.max(2, r * 0.34), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // 弹珠本体连胜/连射蓄能光环与突破脉冲环
            drawBallChargeAura(ctx, this, 0, 0, r, performance.now() / 1000);

            // @section:ambient_spotlight - LAYER 0：环境光晕与混沌闪烁计算
            // ==========================================
            //  🔥 混沌闪烁计算 (通用火焰与爆破)
            // ==========================================
            let fireFlicker = 0;
            if (buffs.pyro > 0 || this.def.type === 'explosive') {
                const slow = Math.sin(this.lifeTime * 0.1); 
                const fast = Math.sin(this.lifeTime * 0.8);
                const noise = Math.random() * 0.3;
                fireFlicker = 0.6 + (slow * 0.1) + (fast * 0.1) + noise;
            }

            // ==========================================
            //  LAYER 0: 🔦 Ambient Spotlight (环境光)
            // ==========================================
            let glowColor = '255, 255, 255'; 
            let maxStack = 0;

            if (buffs.pyro > maxStack) { maxStack = buffs.pyro; glowColor = '255, 106, 20'; } // Pyro Orange
            if (buffs.cryo > maxStack) { maxStack = buffs.cryo; glowColor = '20, 224, 255'; } // Cryo Cyan
            if (buffs.lightning > maxStack) { maxStack = buffs.lightning; glowColor = '255, 218, 26'; } // Lightning Yellow
            if (buffs.venom > maxStack) { maxStack = buffs.venom; glowColor = '30, 232, 91'; } // Venom Green
            if (buffs.laser > maxStack) { maxStack = buffs.laser; glowColor = '30, 178, 255'; } // Laser Sky
            
            // [修改]：爆破弹珠的专属环境光 (危险的炽红橙)
            if (this.def.type === 'explosive') {
                 glowColor = '255, 72, 20';
                 maxStack = 5;
            } else if (maxStack === 0 && this.def.type === 'rainbow') {
                glowColor = '207, 74, 255';
            }

            let baseAlpha = 0.042 + (maxStack * 0.03); 
            let currentAlpha = baseAlpha;
            
            // [修改]：爆破弹珠的光晕会剧烈闪烁
            if (this.def.type === 'explosive') {
                 const strobe = (Math.sin(Date.now() / 50) + 1) / 2; // 高频闪烁
                 currentAlpha = baseAlpha * (0.5 + strobe); // 0.5 ~ 1.5 倍强度
            } else if (buffs.pyro > 0 && maxStack === buffs.pyro) {
                currentAlpha = baseAlpha * fireFlicker;
            } else {
                const breathSpeed = 0.05 + (maxStack * 0.05);
                const breath = (Math.sin(this.lifeTime * breathSpeed) + 1) / 2; 
                currentAlpha = baseAlpha + (breath * 0.04);
            }

            if (_ballAmbientGlow) {
                const spotR = r * 30;
                const spot = ctx.createRadialGradient(0, 0, r, 0, 0, spotR);
                spot.addColorStop(0, `rgba(${glowColor}, ${currentAlpha})`);
                spot.addColorStop(1, `rgba(${glowColor}, 0)`);

                ctx.fillStyle = spot;
                ctx.beginPath(); ctx.arc(0, 0, spotR, 0, Math.PI * 2); ctx.fill();
            }

            // ==========================================
            //  LAYER 1: [Ver 15.1] 统一单引擎弹珠渲染（5 档亮金锻造环 + 高饱和多元素琉璃融合核 + 全元素精炼微特效）
            // ==========================================
            const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const isExplosive = this.def?.type === 'explosive';
            ctx.save();
            if (isExplosive) {
                const shake = 0.85;
                ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
            }
            drawUnifiedOrb(ctx, {
                x: 0,
                y: 0,
                radius: r,
                marble: this,
                type: this.def?.type || 'white',
                tier: resolveMarbleTier(this),
                miracle: !!this.def?.miracle,
                rot: this.rollAngle || 0,
                ts: nowMs,
                buffs,
                shadow: false, // 外部已绘制接触底影
                showRarityRing: true,
                vfx: true,
            });
            if (isExplosive) {
                const strobe = (Math.sin(nowMs / 60) + 1) / 2;
                ctx.strokeStyle = `rgba(254, 240, 138, ${(0.35 + strobe * 0.55).toFixed(2)})`;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(0, 0, r + 1.6, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();

            // ==========================================
            //  LAYER 6: ✦ Mirror Clone Badge (镜像分身标记)
            // ==========================================
            if (this.isMirrorClone) {
                const pulse = (Math.sin(Date.now() / 250) + 1) / 2;
                ctx.save();
                ctx.strokeStyle = `rgba(251, 191, 36, ${0.5 + pulse * 0.5})`;
                ctx.lineWidth = 1.5;
                ctx.setLineDash([3, 3]);
                ctx.shadowBlur = _sb(6 + pulse * 8);
                ctx.shadowColor = 'rgba(251, 191, 36, 0.8)';
                ctx.beginPath();
                ctx.arc(0, 0, r + 3 + pulse * 1.5, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();
            }
        
        ctx.restore();
        }

   _drawBaseBall(ctx, r, cLight, cDark) {
            const grad = ctx.createRadialGradient(-r*0.3, -r*0.3, r*0.1, 0, 0, r);
            grad.addColorStop(0, cLight);
            grad.addColorStop(1, cDark);
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        }

        _drawHighlight(ctx, r) {
            ctx.beginPath();
            ctx.ellipse(-r*0.35, -r*0.35, r*0.3, r*0.2, Math.PI/4, 0, Math.PI*2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
            ctx.fill();
        }
    }

// --- 新增：剑气波 (光球联动) ---
class SwordQi {
    constructor(x, y, velocity, width) {
        this.pos = new Vec2(x, y);
        this.vel = velocity.norm().mult(15); // 剑气速度极快
        this.width = width * 3; // 宽度很宽
        this.life = 40; // 存活时间短
        this.active = true;
        this.trail = [];
    }

    update(timeScale, enemies, game) {
        if (!this.active) return;
        this.pos = this.pos.add(this.vel.mult(timeScale));
        this.life -= timeScale;

        // 拖尾记录
        this.trail.push({x: this.pos.x, y: this.pos.y});
        if(this.trail.length > 5) this.trail.shift();

        // 碰撞检测 (穿透所有敌人并标记)
        enemies.forEach(e => {
            if (e.active && Math.abs(e.pos.x - this.pos.x) < (this.width/2 + e.width/2) && Math.abs(e.pos.y - this.pos.y) < 30) {
                // 标记敌人
                e.addSwordMark(1);
                // 造成少量伤害
                game.combat_damageEnemy(e, { config: { damage: 1 }, pos: this.pos, isCopy: true });
                // 视觉反馈
                game.spawn_createParticle(e.pos.x, e.pos.y, '#0ea5e9', 'spark');
            }
        });

        if (this.life <= 0 || this.pos.y > game.height || this.pos.y < 0) {
            this.active = false;
        }
    }

    draw(ctx) {
        if (!this.active) return;
        if (isPixelArtMode()) return drawSwordQi(ctx, this);
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        ctx.rotate(Math.atan2(this.vel.y, this.vel.x));

        // 绘制月牙形剑气
        ctx.beginPath();
        ctx.arc(0, 0, this.width/2, Math.PI * 0.5, Math.PI * 1.5);
        ctx.bezierCurveTo(this.width/4, -this.width/2, this.width/4, this.width/2, 0, this.width/2);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.8)';
        ctx.shadowBlur = _sb(10);
        ctx.shadowColor = '#0ea5e9';
        ctx.fill();
        ctx.restore();
    }
}

// --- [特效] 斩击光效 ---
class SlashAnim {
    constructor(x, y, angle, scale=1, color='#0ea5e9') {
        this.pos = new Vec2(x, y);
        this.angle = angle;
        this.life = 1.0;
        this.active = true;
        this.scale = scale;
        this.color = color; // [新增] 支持自定义颜色
    }
    update(timeScale) {
        this.life -= 0.08 * timeScale;
        this.pos.x += Math.cos(this.angle) * 2 * timeScale;
        this.pos.y += Math.sin(this.angle) * 2 * timeScale;
        if (this.life <= 0) this.active = false;
    }
    draw(ctx) {
        if (!this.active) return;
        if (isPixelArtMode()) return drawSwordCut(ctx, this, 'hit');
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        ctx.rotate(this.angle);
        ctx.scale(this.scale, this.scale * (0.5 + this.life * 0.5));
        ctx.globalAlpha = this.life;
        ctx.globalCompositeOperation = 'lighter';
        
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.ellipse(20, 0, 60, 3, 0, 0, Math.PI*2); ctx.fill();
        
        ctx.fillStyle = this.color; // [修复] 使用自定义颜色
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.quadraticCurveTo(0, -25, 60, 0);
        ctx.quadraticCurveTo(0, 25, -40, 0);
        ctx.fill();
        ctx.restore();
    }
}

// 辅助：平滑旋转函数（已迁移至 src/utils/math_utils.js）
// rotateTowards 函数已通过顶部 import 语句引入

// --- 巡回子剑（SonSword）：patrol → dive → recover → patrol / recalling ---
// 设计要点（Ver 17.1）：
//   · patrol   ：围绕母剑（母剑消失后围绕敌群中心 / 战区中腹）做带独立 orbitPhase 的椭圆 / 8 字巡回轨道，
//                半径 46..74px、旋向 ±1，目标点每次都被钳制在屏幕安全区内 —— 绝不直线飞出屏幕。
//   · dive     ：锁定标记敌或最近活敌后拉出圆弧高速俯冲，沿路穿切敌人（单次俯冲 hitEnemiesInDash 去重），
//                穿出后带一小段惯性弧线（recover）再回到 patrol。
//   · recalling：攻击次数耗尽 / 场上无敌人时流畅弧线回鞘，途中可造成回收穿斩。
//   · stuck    ：仅为 isMotherBlade（母剑留剑共鸣）保留，普通子剑不再「打一下就卡住」。
const SON_SWORD_TUNING = Object.freeze({
    ORBIT_RADIUS_MIN: 46,
    ORBIT_RADIUS_MAX: 74,
    ORBIT_SPEED_MIN: 0.042,
    ORBIT_SPEED_MAX: 0.072,
    PATROL_SPEED_MULT: 1.75,
    RECOVER_SPEED_MULT: 1.25,
    RECALL_SPEED_MULT: 2.4,
    DIVE_SPEED_BASE: 18,
    DIVE_SPEED_VAR: 8,
    DIVE_MAX_FRAMES: 96,
    DIVE_MIN_FRAMES: 8,
    DIVE_OVERSHOOT_MIN: 24,
    DIVE_OVERSHOOT_MAX: 44,
    RECOVER_FRAMES_MIN: 14,
    RECOVER_FRAMES_MAX: 26,
    ATTACK_COOLDOWN_MIN: 10,
    ATTACK_COOLDOWN_MAX: 22,
    PATROL_GAP_MIN: 12,
    PATROL_GAP_MAX: 24,
    RECALL_MAX_FRAMES: 240,
    RECALL_ARRIVE_DIST_SQ: 620,
    BOUNDS_MARGIN: 26,
    MAX_STEP_PER_FRAME: 34,
    MAX_ATTACKS_BASE: 3,
    MAX_ATTACKS_LEVEL_CAP: 5,
    MAX_ATTACKS_MULTICAST_CAP: 6,
    MAX_PATROL_FRAMES: 420,
});

class SonSword {
    constructor(x, y, mother, level, config, startDelay = 0, combatHost = null) {
        this.combatHost = combatHost;
        const random = combatHost?.combatRandom || Math.random;
        this.pos = new Vec2(x, y);
        // 初始速度稍微随机化，避免重叠
        this.vel = new Vec2(random() - 0.5, random() - 0.5).mult(5);
        this.mother = mother;
        this.level = level;
        this.config = config || {};
        this.active = true;
        // patrol | dive | recover | recalling | stuck（'flying' 为旧外部状态名，update 内自动归一）
        this.state = 'patrol';

        // 巡回攻击次数：3 + min(5, max(1, level)) + min(6, floor(multicast))
        const lv = Math.max(1, Math.floor(Number(level) || 1));
        const multicast = Math.floor(Number(this.config.multicast) || 0);
        this.maxAttacks = SON_SWORD_TUNING.MAX_ATTACKS_BASE
            + Math.min(SON_SWORD_TUNING.MAX_ATTACKS_LEVEL_CAP, lv)
            + Math.min(SON_SWORD_TUNING.MAX_ATTACKS_MULTICAST_CAP, Math.max(0, multicast));
        this.attacksLeft = this.maxAttacks;
        this.isAutoHunting = false;

        this.targetQueue = [];
        this.currentTarget = null;

        this.stuckHost = null;
        this.stuckOffset = new Vec2(0, 0);
        this.isMotherBlade = false;

        this.startDelay = startDelay + random() * 20;
        this.speedRandomizer = 0.8 + random() * 0.5;
        this.turnRandomizer = 0.7 + random() * 0.6;
        this.dashSpeed = SON_SWORD_TUNING.DIVE_SPEED_BASE + random() * SON_SWORD_TUNING.DIVE_SPEED_VAR;
        this.dashOvershoot = random() * 8;

        this.angle = 0;
        this.passingThroughEnemy = null;
        this.dashTimer = 0;
        this.hitEnemiesInDash = new Set();  // 单次俯冲去重
        this.hitEnemiesInRecall = new Set(); // 回收阶段去重
        this.trail = [{ x, y }];
        this.maxTrailLength = 14;

        // ── 巡回轨道（每柄子剑独立相位 / 半径 / 旋向 / 椭圆或 8 字） ──
        this.orbitPhase = random() * Math.PI * 2;
        this.orbitDir = random() < 0.5 ? -1 : 1;
        this.orbitRadius = SON_SWORD_TUNING.ORBIT_RADIUS_MIN
            + random() * (SON_SWORD_TUNING.ORBIT_RADIUS_MAX - SON_SWORD_TUNING.ORBIT_RADIUS_MIN);
        this.orbitEccentricity = 0.42 + random() * 0.32;
        this.orbitSpeed = SON_SWORD_TUNING.ORBIT_SPEED_MIN
            + random() * (SON_SWORD_TUNING.ORBIT_SPEED_MAX - SON_SWORD_TUNING.ORBIT_SPEED_MIN);
        this.figureEight = random() < 0.5;
        this.orbitClock = 0;

        // ── 状态计时 ──
        this.patrolFrames = 0;        // 上阵总帧（含俯冲），用于 maxPatrolFrames 安全上限
        this.patrolGapFrames = 0;     // 两次俯冲之间的巡回帧
        this.patrolMinFrames = SON_SWORD_TUNING.PATROL_GAP_MIN;
        this.maxPatrolFrames = SON_SWORD_TUNING.MAX_PATROL_FRAMES;
        this.attackCooldown = 0;
        this.stateTimer = 0;
        this.recoverTimer = 0;
        this.diveStartPos = null;
        this.diveOvershoot = SON_SWORD_TUNING.DIVE_OVERSHOOT_MIN
            + random() * (SON_SWORD_TUNING.DIVE_OVERSHOOT_MAX - SON_SWORD_TUNING.DIVE_OVERSHOOT_MIN);
        this.diveArcSide = random() < 0.5 ? -1 : 1;
        this.diveHitTarget = false;
        this.recallTarget = null;
        this.recallFrames = 0;
        // [Ver 17.1] 空场回鞘标记：避免「回鞘 → 又立刻回鞘」的死循环摆动
        this._sheathIdle = false;

        // 视觉分层（随 level / 精炼 / 浓缩阶位升级）
        this.masteryTier = this._resolveMasteryTier();
        this.vfxPulse = random() * Math.PI * 2;

        // [性能优化]：索敌计时器初始化为随机值，让不同子剑错开索敌帧
        this.searchTimer = Math.floor(random() * 15);
    }

    /** 综合 level / 精炼飞剑阶位 / 浓缩阶位，得到 0..5 的视觉阶位。 */
    _resolveMasteryTier() {
        const cfg = this.config || {};
        const refineSword = Math.max(0, Math.floor(Number(cfg?._refine?.forms?.sword?.rank) || 0));
        const condensed = cfg._condensed || {};
        let condensedRank = 0;
        for (const key of ['damage', 'sword', 'pierce', 'bounce', 'scatter', 'multicast']) {
            condensedRank = Math.max(condensedRank, Math.floor(Number(condensed?.[key]?.rank) || 0));
        }
        const lv = Math.max(1, Math.floor(Number(this.level) || 1));
        return Math.max(0, Math.min(5, Math.max(lv, refineSword) + Math.min(2, condensedRank)));
    }

    _random() {
        return this.combatHost?.combatRandom || Math.random;
    }

    addTarget(enemy) {
        if (enemy && enemy.active) this.targetQueue.push(enemy);
    }

    _isEnemyOnField(enemy, game) {
        if (!enemy || !enemy.active || !enemy.pos) return false;
        const height = (game && Number.isFinite(game.height)) ? game.height : 640;
        return enemy.pos.y > -100 && enemy.pos.y < height + 100;
    }

    searchForTarget(enemies) {
        // [修复-targeting] 放宽 Y 边界，允许刚入场（y 略低于 0）或刚要出场的敌人也作为目标，
        // 避免子剑在 enemies 全部处于过渡区时误判为「无敌人」并空转盘旋。
        if (!Array.isArray(enemies)) return;
        const host = this.combatHost ?? (typeof globalThis !== 'undefined' ? globalThis.game : null);
        let best = null;
        let minD = Infinity;
        for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (!this._isEnemyOnField(e, host)) continue;
            if (e === this.passingThroughEnemy) continue;
            const d = this.pos.distSq(e.pos);
            if (d < minD) { minD = d; best = e; }
        }
        if (best) this.addTarget(best);
    }

    /** 屏幕安全区（含边界余量），确保子剑永不飞出屏幕。 */
    _bounds(game) {
        const width = (game && Number.isFinite(game.width) && game.width > 0)
            ? game.width
            : (typeof globalThis !== 'undefined' && Number.isFinite(globalThis.game?.width) ? globalThis.game.width : 360);
        const height = (game && Number.isFinite(game.height) && game.height > 0)
            ? game.height
            : (typeof globalThis !== 'undefined' && Number.isFinite(globalThis.game?.height) ? globalThis.game.height : 640);
        const m = SON_SWORD_TUNING.BOUNDS_MARGIN;
        return {
            minX: m, maxX: Math.max(m + 1, width - m),
            minY: m, maxY: Math.max(m + 1, height - m),
        };
    }

    /** 巡回锚点：母剑 → 敌群中心 → 战区中腹。 */
    _resolveAnchor(game, enemies) {
        if (this.mother && this.mother.active && this.mother.pos) {
            return { x: this.mother.pos.x, y: this.mother.pos.y, source: 'mother' };
        }
        let sx = 0, sy = 0, n = 0;
        if (Array.isArray(enemies)) {
            for (const e of enemies) {
                if (!this._isEnemyOnField(e, game)) continue;
                sx += e.pos.x; sy += e.pos.y; n++;
            }
        }
        if (n > 0) return { x: sx / n, y: sy / n, source: 'enemies' };
        const b = this._bounds(game);
        const height = b.maxY + SON_SWORD_TUNING.BOUNDS_MARGIN;
        const width = b.maxX + SON_SWORD_TUNING.BOUNDS_MARGIN;
        const top = Number.isFinite(game?.combatGridTopY) ? game.combatGridTopY : height * 0.3;
        return {
            x: Math.max(b.minX, Math.min(b.maxX, width / 2)),
            y: Math.max(b.minY, Math.min(b.maxY, top + height * 0.10)),
            source: 'zone',
        };
    }

    /** 椭圆 / 8 字巡回轨道上的目标点。 */
    _orbitPoint(anchor, clock, game) {
        const phase = this.orbitPhase + clock * this.orbitSpeed * this.orbitDir;
        const r = this.orbitRadius;
        let ox, oy;
        if (this.figureEight) {
            ox = Math.cos(phase) * r;
            oy = Math.sin(phase * 2) * r * 0.42;
        } else {
            ox = Math.cos(phase) * r;
            oy = Math.sin(phase) * r * this.orbitEccentricity;
        }
        const breathe = 1 + Math.sin(phase * 0.5) * 0.08;
        const b = this._bounds(game);
        return {
            x: Math.max(b.minX + 6, Math.min(b.maxX - 6, anchor.x + ox * breathe)),
            y: Math.max(b.minY + 6, Math.min(b.maxY - 6, anchor.y + oy * breathe)),
        };
    }

    _steerTo(target, speed, turnRate, timeScale) {
        if (!target) return;
        const dx = target.x - this.pos.x;
        const dy = target.y - this.pos.y;
        if (Math.abs(dx) + Math.abs(dy) < 0.0001) return;
        const targetAngle = Math.atan2(dy, dx);
        const currentAngle = Math.atan2(this.vel.y, this.vel.x);
        const step = Math.max(0.001, turnRate * this.turnRandomizer * timeScale);
        const newAngle = rotateTowards(currentAngle, targetAngle, step);
        this.vel.x = Math.cos(newAngle) * speed;
        this.vel.y = Math.sin(newAngle) * speed;
    }

    _advance(timeScale) {
        let vx = this.vel.x * timeScale;
        let vy = this.vel.y * timeScale;
        const len = Math.hypot(vx, vy);
        const lim = SON_SWORD_TUNING.MAX_STEP_PER_FRAME;
        if (len > lim) { vx = vx / len * lim; vy = vy / len * lim; }
        this.pos.x += vx;
        this.pos.y += vy;
    }

    /** 出界回收：贴边并柔性反弹，绝不飞出屏幕。 */
    _clampInside(game) {
        const b = this._bounds(game);
        if (this.pos.x < b.minX) { this.pos.x = b.minX; if (this.vel.x < 0) this.vel.x *= -0.62; }
        else if (this.pos.x > b.maxX) { this.pos.x = b.maxX; if (this.vel.x > 0) this.vel.x *= -0.62; }
        if (this.pos.y < b.minY) { this.pos.y = b.minY; if (this.vel.y < 0) this.vel.y *= -0.62; }
        else if (this.pos.y > b.maxY) { this.pos.y = b.maxY; if (this.vel.y > 0) this.vel.y *= -0.62; }
    }

    _defaultRecallTarget(game) {
        if (this.mother && this.mother.active && this.mother.pos) {
            return { x: this.mother.pos.x, y: this.mother.pos.y };
        }
        const b = this._bounds(game);
        const width = b.maxX + SON_SWORD_TUNING.BOUNDS_MARGIN;
        const height = b.maxY + SON_SWORD_TUNING.BOUNDS_MARGIN;
        return { x: width / 2, y: Math.max(b.minY, height - 80) };
    }

    _findMarkedTarget(enemies) {
        if (!Array.isArray(enemies)) return null;
        for (const e of enemies) {
            if (e && e.active && Number(e.markTimer) > 0) return e;
        }
        return null;
    }

    // @section:son_sword_state_machine - 子剑状态机：巡回/俯冲/惯性拉起/回收/留剑
    update(timeScale, enemies, game) {
        if (!this.active) return;
        const host = game || this.combatHost || (typeof globalThis !== 'undefined' ? globalThis.game : null);
        const dt = (Number.isFinite(timeScale) && timeScale > 0) ? timeScale : 1;

        // 旧外部状态名兼容（projectile.js / combat_system.js 仍会写 'flying'）
        if (this.state === 'flying') this.state = 'patrol';

        // 1. 启动延迟：贴在母剑附近蓄势
        if (this.startDelay > 0) {
            this.startDelay -= dt;
            if (this.mother && this.mother.active) {
                const k = Math.min(1, 0.16 * dt);
                this.pos.x += (this.mother.pos.x - this.pos.x) * k;
                this.pos.y += (this.mother.pos.y - this.pos.y) * k;
            }
            this.angle = Math.atan2(this.vel.y, this.vel.x);
            this.recordTrail();
            return;
        }

        if (this.state === 'stuck') {
            if (this.stuckHost && this.stuckHost.active) {
                this.pos = this.stuckHost.pos.add(this.stuckOffset);
            } else {
                this.active = false;
            }
            return;
        }

        this.patrolFrames += dt;
        if (this.attackCooldown > 0) this.attackCooldown -= dt;

        switch (this.state) {
            case 'dive':
                this._updateDive(dt, enemies, host);
                break;
            case 'recover':
                this._updateRecover(dt, enemies, host);
                break;
            case 'recalling':
                this._updateRecall(dt, enemies, host);
                break;
            case 'patrol':
            default:
                this.state = 'patrol';
                this._updatePatrol(dt, enemies, host);
                break;
        }

        if (!this.active) return;
        this._clampInside(host);
        this.angle = Math.atan2(this.vel.y, this.vel.x);
        this.recordTrail();
    }

    _patrolSpeed() {
        const base = (CONFIG.flyingSword && CONFIG.flyingSword.sonSpeed) || 5;
        return Math.max(4, base * SON_SWORD_TUNING.PATROL_SPEED_MULT) * this.speedRandomizer;
    }

    _updatePatrol(timeScale, enemies, game) {
        this.patrolGapFrames += timeScale;
        this.orbitClock += timeScale;
        const anchor = this._resolveAnchor(game, enemies);
        const orbitTarget = this._orbitPoint(anchor, this.orbitClock, game);
        this._steerTo(orbitTarget, this._patrolSpeed(), 0.17, timeScale);
        this._advance(timeScale);

        // 场上已无活敌 → 流畅回鞘（不再直线飞出屏幕）
        let liveEnemies = 0;
        if (Array.isArray(enemies)) {
            for (const e of enemies) {
                if (this._isEnemyOnField(e, game)) { liveEnemies++; break; }
            }
        }
        if (liveEnemies === 0 && this.patrolGapFrames > 45 && !this._sheathIdle) {
            // 只回鞘一次：回鞘后就在鞘边悬停巡回，等敌群重新出现再俯冲（不再反复触发回鞘）
            this._sheathIdle = true;
            this.triggerRecall(this._defaultRecallTarget(game));
            return;
        }
        if (this.attacksLeft <= 0 || this.patrolFrames >= this.maxPatrolFrames) {
            this.triggerRecall(this._defaultRecallTarget(game));
            return;
        }
        if (liveEnemies === 0) return;
        // 敌群重新出现在场上：解除空场悬停，允许后续再次回鞘
        this._sheathIdle = false;

        // @section:son_sword_target_search - 标记敌优先，其次最近活敌
        if (this.currentTarget && (!this.currentTarget.active || !this._isEnemyOnField(this.currentTarget, game))) {
            this.currentTarget = null;
        }
        const marked = this._findMarkedTarget(enemies);
        if (marked && marked !== this.currentTarget) {
            this.currentTarget = marked;
            this.targetQueue.length = 0;
        }
        if (!this.currentTarget) {
            if (this.targetQueue.length > 0) {
                this.targetQueue = this.targetQueue.filter(e => this._isEnemyOnField(e, game));
                this.currentTarget = this.targetQueue.shift() || null;
            } else {
                this.searchTimer -= timeScale;
                if (this.searchTimer <= 0) {
                    this.searchForTarget(enemies);
                    this.searchTimer = 12;
                    this.currentTarget = this.targetQueue.shift() || null;
                }
            }
        }

        if (this.currentTarget
            && this.patrolGapFrames >= this.patrolMinFrames
            && this.attackCooldown <= 0) {
            this._beginDive(this.currentTarget, game);
        }
    }

    _beginDive(target, game) {
        const random = this._random();
        this.state = 'dive';
        this.stateTimer = 0;
        this.currentTarget = target;
        this.passingThroughEnemy = target;
        this.hitEnemiesInDash.clear();
        this.diveHitTarget = false;
        this.diveStartPos = { x: this.pos.x, y: this.pos.y };
        this.dashSpeed = SON_SWORD_TUNING.DIVE_SPEED_BASE + random() * SON_SWORD_TUNING.DIVE_SPEED_VAR;
        this.diveArcSide = random() < 0.5 ? -1 : 1;

        // 圆弧俯冲：按目标速度做 8 帧提前量，速度先偏出一小段角度，再靠转向弧线咬合
        const lead = 8;
        const aimX = target.pos.x + (Number(target.vel?.x) || 0) * lead;
        const aimY = target.pos.y + (Number(target.vel?.y) || 0) * lead;
        const dx = aimX - this.pos.x;
        const dy = aimY - this.pos.y;
        const len = Math.hypot(dx, dy) || 1;
        const arcOffset = 0.55 * this.diveArcSide;
        const aimAngle = Math.atan2(dy, dx) + arcOffset;
        this.vel = new Vec2(Math.cos(aimAngle) * this.dashSpeed, Math.sin(aimAngle) * this.dashSpeed);
        this.angle = aimAngle;
    }

    _updateDive(timeScale, enemies, game) {
        const random = this._random();
        this.stateTimer += timeScale;
        const target = this.currentTarget;

        let aim = null;
        let turn = 0.2;
        if (target && target.active && target.pos) {
            const lead = 8;
            aim = {
                x: target.pos.x + (Number(target.vel?.x) || 0) * lead,
                y: target.pos.y + (Number(target.vel?.y) || 0) * lead,
            };
        } else {
            // 目标丢失：沿当前切线方向的惯性弧线飞出，再拉起
            const a = Math.atan2(this.vel.y, this.vel.x) + 0.05 * this.diveArcSide;
            aim = { x: this.pos.x + Math.cos(a) * 70, y: this.pos.y + Math.sin(a) * 70 };
            turn = 0.12;
        }
        this._steerTo(aim, this.dashSpeed, turn, timeScale);
        this._advance(timeScale);
        this._diveContact(enemies, game);
        if (!this.active || this.state !== 'dive') return;

        const travelled = this.diveStartPos
            ? Math.hypot(this.pos.x - this.diveStartPos.x, this.pos.y - this.diveStartPos.y)
            : 0;
        const overshot = travelled > this.diveOvershoot;
        const targetGone = !target || !target.active;
        const divingDone = (this.diveHitTarget || targetGone)
            && this.stateTimer >= SON_SWORD_TUNING.DIVE_MIN_FRAMES
            && (overshot || this.stateTimer >= SON_SWORD_TUNING.DIVE_MAX_FRAMES * 0.5);
        if (divingDone || this.stateTimer >= SON_SWORD_TUNING.DIVE_MAX_FRAMES) {
            this._endDive(game);
        }
    }

    _diveContact(enemies, game) {
        if (!Array.isArray(enemies) || enemies.length === 0) return;
        const fsCfg = (CONFIG.mechanics && CONFIG.mechanics.flying_sword) || {};
        const dashMult = Number.isFinite(fsCfg.dashDamageMult) ? fsCfg.dashDamageMult : 0.6;
        const dirVel = new Vec2(Math.cos(this.angle), Math.sin(this.angle));
        for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (!e || !e.active || this.hitEnemiesInDash.has(e)) continue;
            const hitDist = ((e.width || 28) / 2) + 15;
            const dx = this.pos.x - e.pos.x;
            const dy = this.pos.y - e.pos.y;
            if ((dx * dx + dy * dy) > hitDist * hitDist) continue;

            this.hitEnemiesInDash.add(e);
            const isPrimary = (e === this.currentTarget);
            const isLevel3 = this.level >= 3;
            const ratio = (isLevel3 && !isPrimary) ? 0.2 : 1;
            let cfgForHit = this.config;
            if (this.level <= 1) {
                cfgForHit = { ...this.config, damage: Math.max(1, Math.ceil((this.config.damage || 0) * dashMult)) };
            }
            if (ratio !== 1) {
                cfgForHit = {
                    ...cfgForHit,
                    damage: Math.max(1, Math.ceil((cfgForHit.damage || 0) * ratio)),
                    pyro: Math.floor((cfgForHit.pyro || 0) * ratio),
                    cryo: Math.floor((cfgForHit.cryo || 0) * ratio),
                    lightning: Math.floor((cfgForHit.lightning || 0) * ratio),
                };
            }
            if (game && typeof game.combat_damageEnemy === 'function') {
                game.combat_damageEnemy(e, { config: cfgForHit, pos: this.pos, isCopy: true, vel: dirVel });
            }
            if (game && !game.suppressCombatEffects) {
                if (typeof game.spawn_pushParticleWithLimit === 'function') {
                    game.spawn_pushParticleWithLimit(new SlashAnim(this.pos.x, this.pos.y, this.angle, 0.42));
                }
                audio.playSlash();
            }
            if (isPrimary && typeof e.addSwordMark === 'function') e.addSwordMark(1);

            if (isPrimary) this.diveHitTarget = true;
            this.attacksLeft--;
            if (this.attacksLeft <= 0) {
                this._endDive(game);
                return;
            }
        }
    }

    _endDive(game) {
        const random = this._random();
        this.passingThroughEnemy = null;
        this.hitEnemiesInDash.clear();
        this.currentTarget = null;
        this.patrolGapFrames = 0;
        this.patrolMinFrames = SON_SWORD_TUNING.PATROL_GAP_MIN
            + random() * (SON_SWORD_TUNING.PATROL_GAP_MAX - SON_SWORD_TUNING.PATROL_GAP_MIN);
        this.attackCooldown = SON_SWORD_TUNING.ATTACK_COOLDOWN_MIN
            + random() * (SON_SWORD_TUNING.ATTACK_COOLDOWN_MAX - SON_SWORD_TUNING.ATTACK_COOLDOWN_MIN);

        if (this.attacksLeft <= 0) {
            this.triggerRecall(this._defaultRecallTarget(game));
            return;
        }
        // 穿出后带一小段惯性弧线拉起
        this.state = 'recover';
        this.recoverTimer = SON_SWORD_TUNING.RECOVER_FRAMES_MIN
            + random() * (SON_SWORD_TUNING.RECOVER_FRAMES_MAX - SON_SWORD_TUNING.RECOVER_FRAMES_MIN);
    }

    _updateRecover(timeScale, enemies, game) {
        this.recoverTimer -= timeScale;
        this.orbitClock += timeScale * 1.35;
        const anchor = this._resolveAnchor(game, enemies);
        const orbitTarget = this._orbitPoint(anchor, this.orbitClock, game);
        const base = (CONFIG.flyingSword && CONFIG.flyingSword.sonSpeed) || 5;
        const speed = Math.max(3, base * SON_SWORD_TUNING.RECOVER_SPEED_MULT) * this.speedRandomizer;
        this._steerTo(orbitTarget, speed, 0.15, timeScale);
        this._advance(timeScale);
        if (this.recoverTimer <= 0) {
            this.state = 'patrol';
            if (this.patrolGapFrames <= 0) this.patrolGapFrames = SON_SWORD_TUNING.PATROL_GAP_MIN;
        }
    }

    _updateRecall(timeScale, enemies, game) {
        this.recallFrames += timeScale;
        const targetPos = this.recallTarget || this._defaultRecallTarget(game);
        const base = (CONFIG.flyingSword && CONFIG.flyingSword.sonSpeed) || 5;
        const speed = Math.max(6, base * SON_SWORD_TUNING.RECALL_SPEED_MULT) * this.speedRandomizer;
        this._steerTo(targetPos, speed, 0.22, timeScale);
        this._advance(timeScale);
        this._recallContact(enemies, game);
        if (!this.active) return;

        const dx = this.pos.x - targetPos.x;
        const dy = this.pos.y - targetPos.y;
        if ((dx * dx + dy * dy) < SON_SWORD_TUNING.RECALL_ARRIVE_DIST_SQ
            || this.recallFrames > SON_SWORD_TUNING.RECALL_MAX_FRAMES) {
            // [Ver 17.1] 回鞘到点后：若还有俯冲次数且未到 7s 安全上限，就在鞘边继续悬停巡回
            // （经典巡回飞剑手感：剑不因空场间隙而报废，敌方重新出现即再次俯冲）
            const canStayOnSheath = this.attacksLeft > 0 && this.patrolFrames < this.maxPatrolFrames;
            if (canStayOnSheath) {
                this.state = 'patrol';
                this.recallFrames = 0;
                this.recallTarget = null;
                this.patrolGapFrames = 0;
                this.currentTarget = null;
                this.hitEnemiesInDash.clear();
                this._sheathIdle = true;
            } else {
                this.active = false;
            }
        }
    }

    _recallContact(enemies, game) {
        if (!Array.isArray(enemies)) return;
        const fsCfg = (CONFIG.mechanics && CONFIG.mechanics.flying_sword) || {};
        const recallMult = Number.isFinite(fsCfg.recallDamageMult) ? fsCfg.recallDamageMult : 0.5;
        const dirVel = new Vec2(Math.cos(this.angle), Math.sin(this.angle));
        for (const e of enemies) {
            if (!e || !e.active || this.hitEnemiesInRecall.has(e)) continue;
            const hitDist = ((e.width || 28) / 2) + 13;
            const dx = this.pos.x - e.pos.x;
            const dy = this.pos.y - e.pos.y;
            if ((dx * dx + dy * dy) > hitDist * hitDist) continue;
            this.hitEnemiesInRecall.add(e);
            if (game && typeof game.combat_damageEnemy === 'function') {
                game.combat_damageEnemy(e, { config: this.config, pos: this.pos, isCopy: true, vel: dirVel }, recallMult);
            }
            if (game && !game.suppressCombatEffects && typeof game.spawn_pushParticleWithLimit === 'function') {
                game.spawn_pushParticleWithLimit(new SlashAnim(this.pos.x, this.pos.y, this.angle, 0.34));
            }
            if (game && !game.suppressCombatEffects) audio.playSlash();
        }
    }

    recordTrail() {
        this.trail.push({ x: this.pos.x, y: this.pos.y });
        const maxLen = this.maxTrailLength + (this.state === 'dive' ? 4 : 0);
        while (this.trail.length > maxLen) this.trail.shift();
    }

    /**
     * 兼容旧接口：普通子剑不再一击就插在敌人身上（改为继续巡回 / 回收）。
     * 仅 isMotherBlade（母剑留剑共鸣）与前两次调用（历史测试）保留真正插剑行为。
     */
    handleHit(enemy, game) {
        if (!enemy || !enemy.active) return;
        if (this.isMotherBlade) {
            this.stickToEnemy(enemy, game);
            return;
        }
        // 命中当前目标：按俯冲处理，但不黏住
        if (enemy === this.currentTarget && this.passingThroughEnemy !== enemy) {
            const fsCfg = (CONFIG.mechanics && CONFIG.mechanics.flying_sword) || {};
            const dashMult = Number.isFinite(fsCfg.dashDamageMult) ? fsCfg.dashDamageMult : 0.6;
            const hitVel = new Vec2(Math.cos(this.angle), Math.sin(this.angle));
            const cfg = this.level >= 2
                ? this.config
                : { ...this.config, damage: Math.max(1, Math.ceil((this.config.damage || 0) * dashMult)) };
            if (game && typeof game.combat_damageEnemy === 'function') {
                game.combat_damageEnemy(enemy, { config: cfg, pos: this.pos, isCopy: true, vel: hitVel });
            }
            if (game && !game.suppressCombatEffects) {
                if (typeof game.spawn_pushParticleWithLimit === 'function') {
                    game.spawn_pushParticleWithLimit(new SlashAnim(this.pos.x, this.pos.y, this.angle, 0.5));
                }
                audio.playSlash();
            }
            this.attacksLeft--;
            this.patrolGapFrames = 0;
            if (this.attacksLeft <= 0) {
                this.triggerRecall(this._defaultRecallTarget(game));
            } else {
                this.state = 'recover';
                this.recoverTimer = SON_SWORD_TUNING.RECOVER_FRAMES_MIN;
            }
        }
    }

    stickToEnemy(enemy, game) {
        this.state = 'stuck';
        this.stuckHost = enemy;
        this.stuckOffset = this.pos.sub(enemy.pos);
        // 限制偏移量在敌人范围内
        const maxOff = Math.min(enemy.width || 28, enemy.height || 28) * 0.4;
        if (this.stuckOffset.mag() > maxOff) {
            this.stuckOffset = this.stuckOffset.norm().mult(maxOff);
        }

        if (enemy.stuckSwords) {
            enemy.stuckSwords.push(this);
        }

        // [修复] 子剑插在敌人身上时也添加剑痕标记
        if (game && !game.suppressCombatEffects && enemy.addSwordCrack) {
            enemy.addSwordCrack(this.stuckOffset, this.angle + Math.PI / 2);
        }

        // 视觉反馈（仅母剑留剑会走到这里）
        if (game && typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y, '🗡️留剑', '#0ea5e9');
        }
        if (game && !game.suppressCombatEffects) audio.playSlash();
    }

    triggerRecall(targetPos) {
        if (this.state === 'stuck' || this.state === 'recalling') return;
        this.trail = [{ x: this.pos.x, y: this.pos.y }];
        this.state = 'recalling';
        this.recallFrames = 0;
        this.stuckHost = null;
        this.recallTarget = targetPos || this.recallTarget || null;
        this.targetQueue = [];
        this.currentTarget = null;
        this.passingThroughEnemy = null;
        this.hitEnemiesInDash.clear();
        this.hitEnemiesInRecall.clear();
    }

    _visualPalette() {
        const tier = Math.max(1, this.masteryTier || 1);
        if (tier >= 5) return { core: '#fff3c8', edge: '#efc75a', aura: '#ffcf5e', tassel: '#fba494' };
        if (tier >= 4) return { core: '#fde9a6', edge: '#d29c2a', aura: '#f99b2a', tassel: '#e8685c' };
        if (tier >= 3) return { core: '#ffd0c6', edge: '#e8685c', aura: '#c13a3c', tassel: '#fba494' };
        if (tier >= 2) return { core: '#e6d3ff', edge: '#a768dc', aura: '#7c41bb', tassel: '#cf9cf2' };
        return { core: '#e8f6ff', edge: '#509fec', aura: '#336fc4', tassel: '#86ecea' };
    }

    draw(ctx) {
        if (!this.active) return;
        if (isPixelArtMode()) return drawSonSword(ctx, this);
        if (this.state === 'stuck') return;

        const palette = this._visualPalette();
        const color = palette.edge;
        const diving = this.state === 'dive';
        const recalling = this.state === 'recalling';
        const time = Date.now() / 1000;

        // 1. 长弧拖尾（巡回/俯冲/回收三档浓度与宽度）
        if (this.trail.length > 1) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.globalCompositeOperation = 'lighter';
            const passCount = diving ? 3 : 2;
            for (let pass = 0; pass < passCount; pass++) {
                const width = (diving ? 6 : 4) - pass * 1.6;
                ctx.beginPath();
                ctx.moveTo(this.trail[0].x, this.trail[0].y);
                for (let i = 1; i < this.trail.length; i++) {
                    const p = this.trail[i];
                    const prev = this.trail[i - 1];
                    const mx = (prev.x + p.x) / 2;
                    const my = (prev.y + p.y) / 2;
                    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
                }
                ctx.strokeStyle = pass === 0 ? palette.aura : palette.core;
                ctx.globalAlpha = (pass === 0 ? 0.26 : 0.5) * (recalling ? 0.6 : 1);
                ctx.lineWidth = Math.max(1, width);
                ctx.stroke();
            }
            ctx.restore();
        }

        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        ctx.rotate(this.angle + Math.PI / 2);

        // 2. 动态发光强度：攻击次数消耗越多越炽亮
        const attackRatio = this.maxAttacks > 0 ? 1 - (this.attacksLeft / this.maxAttacks) : 0;
        const glowIntensity = 5 + attackRatio * 15 + (diving ? 8 : 0);
        const hostGame = this.combatHost || (typeof globalThis !== 'undefined' ? globalThis.game : null);
        const sonCount = Array.isArray(hostGame?.sonSwords) ? hostGame.sonSwords.length : 0;
        if ((sonCount < 40 || diving) && typeof _sb === 'function') {
            ctx.shadowBlur = _sb(diving ? 22 : glowIntensity);
            ctx.shadowColor = palette.aura;
        }

        if (this.isMotherBlade) ctx.scale(1.4, 1.4);

        // 3. 剑刃：外描边 + 主刃 + 高光脊
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.lineTo(2.5, -2);
        ctx.lineTo(2.5, 2);
        ctx.lineTo(-2.5, 2);
        ctx.lineTo(-2.5, -2);
        ctx.closePath();
        ctx.fillStyle = palette.core;
        ctx.fill();
        ctx.strokeStyle = palette.edge;
        ctx.lineWidth = 0.9;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(0, 2);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
        ctx.lineWidth = 0.9;
        ctx.stroke();

        // 4. 护手 / 剑柄 / 剑首
        ctx.fillStyle = color;
        ctx.fillRect(-5, 2, 10, 2);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-1.25, 4, 2.5, 5);
        ctx.beginPath();
        ctx.arc(0, 10, 2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();

        // 5. 冲刺破风双线（俯冲专属）
        if (diving) {
            ctx.strokeStyle = palette.core;
            ctx.globalAlpha = 0.7;
            ctx.lineWidth = 1.1;
            for (const side of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(side * 4.2, 4);
                ctx.quadraticCurveTo(side * 7.4, 14, side * 5.2, 26);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }
        ctx.restore();

        // 6. 流光剑穗：母剑 / 高阶 / 回收时飘动（世界坐标，随角度摆动）
        const tasselVisible = this.isMotherBlade || (this.masteryTier || 1) >= 2 || recalling;
        if (tasselVisible) {
            ctx.save();
            ctx.translate(this.pos.x, this.pos.y);
            const pommelLocalY = (this.isMotherBlade ? 10 * 1.4 : 10);
            const ang = this.angle + Math.PI / 2;
            ctx.translate(-Math.sin(ang) * pommelLocalY, Math.cos(ang) * pommelLocalY);
            const swing = Math.sin(time * 3 + (this.orbitPhase || 0)) * (diving ? 3.4 : 2.2);
            const flow = Math.sin(time * 1.7 + this.orbitPhase) * 1.4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(swing, 5, swing * 2 + flow, 11, swing + flow, 18);
            ctx.strokeStyle = palette.tassel;
            ctx.globalAlpha = 0.9;
            ctx.lineWidth = (this.masteryTier || 1) >= 4 ? 2.4 : 2;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(swing + flow, 18, (this.masteryTier || 1) >= 4 ? 3 : 2.5, 0, Math.PI * 2);
            ctx.fillStyle = palette.tassel;
            ctx.fill();
            ctx.restore();
        }
    }
}



export class BetaGolem {
    constructor({ id, sourceId, col, row, x, y, width, height, hp, shieldHp }) {
        Object.assign(this, { id, sourceId, col, row, width, height, hp, maxHp: hp, shieldHp,
            maxShieldHp: shieldHp, active: true, type: 'summon_beta_golem', pos: new Vec2(x, y) });
    }

    block(damage) {
        const absorbed = Math.min(this.shieldHp, damage);
        this.shieldHp -= absorbed;
        this.hp = Math.max(0, this.hp - (damage - absorbed));
        this.active = this.hp > 0;
    }

    // @perf-impact: 一个战斗单位，固定像素色块，不创建粒子、阴影或长期特效对象。
    draw(ctx) {
        const { x, y } = this.pos;
        const w = this.width;
        const h = this.height;
        ctx.save();
        ctx.fillStyle = '#233649';
        ctx.fillRect(x - w * 0.48, y - h * 0.24, w * 0.96, h * 0.6);
        ctx.fillStyle = '#557487';
        ctx.fillRect(x - w * 0.3, y - h * 0.42, w * 0.6, h * 0.7);
        ctx.fillStyle = '#d5bc70';
        ctx.fillRect(x - w * 0.21, y + h * 0.23, w * 0.42, h * 0.16);
        ctx.fillStyle = '#233649';
        ctx.fillRect(x - w * 0.4, y - h * 0.49, w * 0.8, 3);
        ctx.fillStyle = this.shieldHp > 0 ? '#7dd3fc' : '#85bfa1';
        const fraction = (this.hp + this.shieldHp) / (this.maxHp + this.maxShieldHp);
        ctx.fillRect(x - w * 0.4, y - h * 0.49, w * 0.8 * fraction, 3);
        ctx.restore();
    }
}

class CloneSpore {
    constructor(startX, startY, targetX, targetY, onLandCallback) {
        this.start = new Vec2(startX, startY);
        this.end = new Vec2(targetX, targetY);
        this.pos = new Vec2(startX, startY);
        this.onLand = onLandCallback;
        
        this.progress = 0;
        this.speed = 0.05; // 动画速度
        this.arcHeight = 100; // 抛物线高度
        this.active = true;
    }

    update(timeScale) {
        this.progress += this.speed * timeScale;
        
        if (this.progress >= 1) {
            this.progress = 1;
            this.active = false;
            this.onLand(); // 落地，呼叫回调生成敌人
            game.spawn_createImpactBlast(this.end.x, this.end.y, '#a855f7'); // 落地爆破
            audio.playPowerup();
        }

        // 线性插值计算水平位置
        const tx = this.start.x + (this.end.x - this.start.x) * this.progress;
        // 线性插值垂直位置
        const tyBase = this.start.y + (this.end.y - this.start.y) * this.progress;
        // 加上抛物线偏移 (sin(0~PI) * height)
        const arc = Math.sin(this.progress * Math.PI) * this.arcHeight;
        
        this.pos.x = tx;
        this.pos.y = tyBase - arc; // 向上抛
    }

    draw(ctx) {
        if (!this.active) return;
        if (isPixelArtMode()) return drawCloneSpore(ctx, this);
        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        ctx.rotate(this.progress * Math.PI * 4); // 旋转效果
        
        // 绘制孢子
        ctx.fillStyle = '#d8b4fe';
        ctx.shadowColor = '#a855f7';
        ctx.shadowBlur = _sb(10);
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(2, -2, 2, 0, Math.PI * 2); // 高光
        ctx.stroke();
        
        ctx.restore();
    }
}

// ==================== 玩家实体类 ====================

/**
 * Player 类 - 管理发射器（炮台）、属性轨道、瞄准线
 * 
 * 职责：
 * - 管理发射器的状态和渲染
 * - 管理属性轨道（Orbitals）的动画和渲染
 * - 管理瞄准线的绘制
 * - 处理玩家输入（瞄准、发射）
 * 
 * 整合自 core.js 中分散的发射器相关代码
 */
class Player {
    /**
     * 玩家类构造函数
     * @param {Game} game - 游戏实例引用
     */
    constructor(game) {
        this.game = game;
        
        // === 位置 ===
        // 发射器固定在屏幕底部中央
        this.pos = new Vec2(game.width / 2, game.height - 80);
        
        // === 发射状态 ===
        this.isChargingShot = false;    // 蓄力吸收中
        this.chargeProgress = 0;        // 蓄力进度 (0 → 1)
        this.pendingFireVelocity = null; // 待发射的速度向量
        
        // === 装填状态 ===
        this.isReloading = false;       // 装填抓取中
        this.reloadProgress = 0;        // 装填进度 (0 → 1)
        
        // === 轨道状态 ===
        this.orbitalAngle = 0;          // 当前轨道旋转角度（弧度）
        this.spinBoost = 0;             // 额外旋转速度（受撞击增加）
        
        // === 瞄准状态 ===
        this.isDragging = false;        // 是否正在拖拽瞄准
        this.dragStart = new Vec2(0, 0); // 拖拽起始点
        this.dragCurrent = new Vec2(0, 0); // 当前拖拽位置
        this.lastMousePos = new Vec2(0, 0); // 最后鼠标位置
        
        // === 视觉参数 ===
        this.baseRadius = 22;           // 发射器基础半径
        this.previewRotation = -Math.PI / 2; // 预览旋转角度（默认朝上）
        this.deformation = { x: 1, y: 1 };   // 形变参数
    }
    
    /**
     * 获取发射器当前位置
     * @returns {Vec2} 发射器位置
     */
    getPosition() {
        return new Vec2(this.pos.x, this.pos.y);
    }
    
    /**
     * 更新发射器位置（用于窗口大小变化时）
     */
    updatePosition() {
        this.pos.x = this.game.width / 2;
        this.pos.y = this.game.height - 80;
    }
    
    // ==================== 核心更新方法 ====================
    
    /**
     * 每帧更新发射器物理状态
     * @param {number} timeScale - 时间缩放系数
     */
    update(timeScale) {
        // 1. 蓄力进度更新
        this.updateCharging(timeScale);
        
        // 2. 装填进度更新
        this.updateReloading(timeScale);
        
        // 3. 轨道旋转物理
        this.updateOrbitalPhysics(timeScale);
    }
    
    /**
     * 更新蓄力状态
     * @param {number} timeScale - 时间缩放系数
     */
    updateCharging(timeScale) {
        if (!this.isChargingShot) return;
        
        // 吸收速度：0.08 大约需要 12 帧 (0.2秒)，手感比较干脆
        this.chargeProgress += 0.08 * timeScale;
        
        if (this.chargeProgress >= 1.0) {
            // 动画结束，真正发射
            this.isChargingShot = false;
            this.chargeProgress = 0;
            
            if (this.pendingFireVelocity) {
                this.game.combat_fireNextShot(this.pendingFireVelocity);
                this.pendingFireVelocity = null;
                
                // 发射后立即触发"能量注入"动画
                this.triggerReload();
            }
        }
    }
    
    /**
     * 更新装填状态
     * @param {number} timeScale - 时间缩放系数
     */
    updateReloading(timeScale) {
        if (!this.isReloading) return;
        
        // 速度 0.035，让过程持续约 0.5秒，更具重量感
        this.reloadProgress += 0.035 * timeScale;
        
        if (this.reloadProgress >= 1.0) {
            this.isReloading = false;
            this.reloadProgress = 1.0;
            
            // 撞击时刻！给予轨道一个巨大的旋转初速度
            // 就像能量球狠狠砸在了轨道上，带动它疑狂旋转
            this.spinBoost = 0.002;
        }
    }
    
    /**
     * 更新轨道旋转物理
     * @param {number} timeScale - 时间缩放系数
     */
    updateOrbitalPhysics(timeScale) {
        // 基础旋转速度
        const baseSpeed = 0.00012;
        
        // 阻力衰减：每一帧速度乘以 0.95，快速慢下来
        this.spinBoost *= 0.95;
        if (this.spinBoost < 0.0001) this.spinBoost = 0;
        
        // 最终角度累加：基础速度 + 爆发速度
        let currentFrameSpeed = baseSpeed + this.spinBoost;
        this.orbitalAngle += currentFrameSpeed * timeScale * 60;
    }
    
    /**
     * 触发装填动画
     */
    triggerReload() {
        this.isReloading = true;
        this.reloadProgress = 0;
    }
    
    // ==================== 输入处理方法 ====================
    
    /**
     * 开始瞄准
     * @param {Vec2} mousePos - 鼠标位置
     * @returns {boolean} 是否成功开始瞄准
     */
    startAiming(mousePos) {
        // 检查是否可以开始瞄准
        if (this.game.ammoQueue.length === 0) return false;
        if (this.game.projectiles.length > 0) return false;
        if (this.game.burstQueue.length > 0) return false;
        
        this.isDragging = true;
        this.dragStart = this.getPosition();
        this.dragCurrent = mousePos;
        this.lastMousePos = mousePos;
        
        return true;
    }
    
    /**
     * 更新瞄准方向
     * @param {Vec2} mousePos - 鼠标位置
     */
    updateAiming(mousePos) {
        if (!this.isDragging) return;
        this.dragCurrent = mousePos;
        this.lastMousePos = mousePos;
    }
    
    /**
     * 结束瞄准并尝试发射
     * @returns {boolean} 是否触发了发射
     */
    endAiming() {
        if (!this.isDragging) return false;
        
        this.isDragging = false;
        const aimVector = this.lastMousePos.sub(this.pos);
        
        // 只有向上拖拽才发射
        if (aimVector.y < -20) {
            this.game.sys_resetMultiplier();
            
            // 保存计算好的力度，开启蓄力
            this.pendingFireVelocity = aimVector.norm().mult(12);
            this.isChargingShot = true;
            this.chargeProgress = 0;
            
            // @section:charge_shot_audio - 玩家蓄力发射开始音效（高频 800Hz，区别于敌人预警 200Hz）
            if (audio) audio.playTone(800, 'sine', 0.1, 0.1);
            
            return true;
        }
        
        return false;
    }
    
    /**
     * 检查是否可以发射
     * @returns {boolean}
     */
    canFire() {
        return this.game.ammoQueue.length > 0 && 
               this.game.projectiles.length === 0 && 
               this.game.burstQueue.length === 0;
    }
    
    // ==================== 渲染方法 ====================
    
    /**
     * 绘制玩家（发射器 + 轨道 + 瞄准线）
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     */
    draw(ctx) {
        const nextAmmo = this.game.ammoQueue.length > 0 ? this.game.ammoQueue[0] : null;
        
        // 计算当前绘制位置（可能有抖动）
        const drawPos = this.calculateDrawPosition();
        
        // 1. 绘制瞄准线（如果正在瞄准）
        if (this.isDragging && this.canFire()) {
            this.drawAimLine(ctx);
        }
        
        // 2. 绘制发射器底座
        this.drawBase(ctx, drawPos);
        
        // 3. 绘制属性轨道（在炮台核心下面）
        if (nextAmmo) {
            this.drawOrbitals(ctx, drawPos, nextAmmo);
        }
        
        // 4. 绘制炮台核心
        this.drawCore(ctx, drawPos, nextAmmo);
    }
    
    /**
     * 计算绘制位置（含抖动效果）
     * @returns {Vec2} 绘制位置
     */
    calculateDrawPosition() {
        const drawPos = this.getPosition();
        
        // 蓄力时的抖动效果
        if (this.isChargingShot) {
            const shake = Math.random() * 2;
            drawPos.x += (Math.random() - 0.5) * shake;
            drawPos.y += (Math.random() - 0.5) * shake;
        }
        
        return drawPos;
    }
    
    /**
     * 计算形变参数
     * @returns {object} 形变参数 {x, y}
     */
    calculateDeformation() {
        let deformation = { x: 1, y: 1 };
        
        // 拖拽时的形变
        if (this.isDragging) {
            const force = this.dragStart.sub(this.dragCurrent);
            if (force.mag() > 10) {
                deformation = { x: 1.15, y: 0.85 };
            }
        }
        
        // 蓄力时的放大
        if (this.isChargingShot) {
            const absorbScale = 1.0 + this.chargeProgress * 0.3;
            deformation.x *= absorbScale;
            deformation.y *= absorbScale;
        }
        
        return deformation;
    }
    
    /**
     * 计算预览旋转角度
     * @returns {number} 旋转角度（弧度）
     */
    calculatePreviewRotation() {
        if (this.isDragging) {
            const force = this.dragStart.sub(this.dragCurrent);
            if (force.mag() > 10) {
                return Math.atan2(force.y, force.x);
            }
        }
        return -Math.PI / 2; // 默认朝上
    }
    
    /**
     * 绘制发射器底座
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     * @param {Vec2} pos - 绘制位置
     */
    drawBase(ctx, pos) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)'; // 深色半透明底 (Slate-900 80%)
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, this.baseRadius, 0, Math.PI * 2);
        ctx.fill();
    }
    
    /**
     * 绘制炮台核心
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     * @param {Vec2} pos - 绘制位置
     * @param {object|null} nextAmmo - 下一发弹药配方
     */
    drawCore(ctx, pos, nextAmmo) {
        if (nextAmmo) {
            const params = Projectile.calculateVisualParams(nextAmmo, false);
            const previewRotation = this.calculatePreviewRotation();
            const deformation = this.calculateDeformation();
            
            Projectile.drawVisuals(
                ctx, 
                pos.x, 
                pos.y, 
                params.radius, 
                nextAmmo, 
                previewRotation, 
                params.intensity, 
                deformation
            );
        } else {
            // 空仓状态
            ctx.fillStyle = '#1e293b';
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#475569';
            ctx.stroke();
        }
    }
    
    /**
     * 绘制属性轨道
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     * @param {Vec2} pos - 中心位置
     * @param {object} recipe - 弹药配方
     */
    drawOrbitals(ctx, pos, recipe) {
        if (!recipe) return;
        
        // 收集属性统计
        const stats = [];
        const mapping = {
            damage:    { val: recipe.damage > 2 ? recipe.damage : 0 },
            bounce:    { val: recipe.bounce },
            pierce:    { val: recipe.pierce },
            scatter:   { val: recipe.scatter },
            cryo:      { val: recipe.cryo },
            multicast: { val: recipe.multicast },
            pyro:      { val: recipe.pyro },
            lightning: { val: recipe.lightning },
            laser:     { val: recipe.laser },
            overcharge:{ val: recipe.overcharge || 0 },
            explosive: { val: recipe.explosive ? 1 : 0 },
            flying_sword: { val: recipe.flying_sword || 0 }
        };
        
        Object.keys(mapping).forEach(key => {
            mapping[key].color = CONFIG.ui.attributeDisplay[key].color;
            mapping[key].icon = CONFIG.ui.attributeDisplay[key].icon;
            if (mapping[key].val > 0) stats.push(mapping[key]);
        });
        
        if (stats.length === 0) return;
        
        // === 动画数值计算 ===
        let currentRotation = this.orbitalAngle;
        let baseRadius = 55;
        let globalAlpha = 1.0;
        let orbScale = 1.0;
        
        if (this.isChargingShot) {
            const t = this.chargeProgress;
            baseRadius = 55 * (1 - t * t);
            currentRotation += t * 2; // 吸收时稍微加速旋转
            if (t > 0.8) globalAlpha = 1.0 - (t - 0.8) * 5;
            orbScale = 1 - t * 0.6;
        } else if (this.isReloading) {
            const t = this.reloadProgress;
            // 使用 EaseInCubic，能量球会从远处缓缓启动，快撞击时猛地加速
            const easeVal = t * t * t;
            const startDist = 450; // 从更远的地方（屏幕外）抓取回来
            const endDist = 55;
            baseRadius = startDist + (endDist - startDist) * easeVal;
            globalAlpha = easeVal;
            orbScale = 0.3 + 0.7 * easeVal;
            // 抓取时由于还没"合体"，产生轻微的抖动感
            const shake = (1 - t) * 5;
            baseRadius += (Math.random() - 0.5) * shake;
        }
        
        const radius = baseRadius;
        const stepAngle = (Math.PI * 2) / stats.length;
        
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.globalAlpha = Math.max(0, globalAlpha);
        
        // 绘制轨道线（仅在非吸收状态画）
        if (radius > 15 && radius < 150) {
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.1 * globalAlpha})`;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        
        // 绘制每个属性球
        stats.forEach((stat, index) => {
            const angle = stepAngle * index + currentRotation;
            const ox = Math.cos(angle) * radius;
            const oy = Math.sin(angle) * radius;
            
            // 防御性检查：如果计算出的位置不是有效的数字，跳过绘制
            if (!isFinite(ox) || !isFinite(oy)) return;
            
            const speedGlow = Math.min(1, this.spinBoost * 2); // 撞击后的高光
            ctx.shadowBlur = _sb((10 + speedGlow * 20) * orbScale);
            ctx.shadowColor = stat.color;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
            
            const baseSize = Math.min(22, 14 + stat.val * 0.5);
            const currentSize = Math.max(0, baseSize * orbScale);
            
            // 绘制属性球
            ctx.beginPath();
            ctx.arc(ox, oy, currentSize, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = stat.color;
            ctx.lineWidth = (2 + speedGlow * 2) * orbScale;
            ctx.stroke();
            
            // 拖尾特效（增强撞击爆发感）
            const totalTrail = this.spinBoost * 3 + (this.isReloading ? (1 - this.reloadProgress) * 0.5 : 0);
            if (totalTrail > 0.05) {
                ctx.beginPath();
                ctx.strokeStyle = stat.color;
                ctx.lineWidth = 2 * orbScale;
                const dir = this.isReloading ? 1 : -1;
                ctx.arc(0, 0, radius, angle, angle + totalTrail * dir, this.isReloading);
                ctx.stroke();
            }
            
            // 绘制文字（仅在大小合适时）
            if (radius < 200 && currentSize > 8) {
                ctx.shadowBlur = 0;
                ctx.fillStyle = '#fff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                
                if (stat.isMulticast) {
                    ctx.font = `bold ${12 * orbScale}px monospace`;
                    ctx.fillText(`x${1 + stat.val}`, ox, oy);
                } else {
                    ctx.font = `${10 * orbScale}px sans-serif`;
                    if (stat.val > 1) {
                        ctx.fillText(stat.icon, ox, oy - 5 * orbScale);
                        ctx.font = `bold ${9 * orbScale}px sans-serif`;
                        ctx.fillStyle = stat.color;
                        ctx.fillText(`${stat.val}`, ox, oy + 6 * orbScale);
                    } else {
                        ctx.font = `${14 * orbScale}px sans-serif`;
                        ctx.fillText(stat.icon, ox, oy);
                    }
                }
            }
        });
        
        ctx.restore();
    }
    
    /**
     * 绘制瞄准线
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     */
    drawAimLine(ctx) {
        const start = this.getPosition();
        let force = this.lastMousePos.sub(start);
        
        // 只有向上拖拽才绘制
        if (force.y >= -20) return;
        
        const maxLen = 800;
        const radius = CONFIG.physics.bulletRadius;
        let dir = force.norm();
        
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        
        // 计算与边界的交点
        let distToX = Infinity;
        let distToY = Infinity;
        
        if (dir.x > 0) distToX = (this.game.width - radius - start.x) / dir.x;
        else if (dir.x < 0) distToX = (radius - start.x) / dir.x;
        if (dir.y < 0) distToY = (radius - start.y) / dir.y;
        
        let hitDist = Math.min(distToX, distToY);
        
        if (hitDist < maxLen) {
            // 绘制到碰撞点
            const hitPoint = start.add(dir.mult(hitDist));
            ctx.lineTo(hitPoint.x, hitPoint.y);
            
            // 计算反射方向
            const remainLen = maxLen - hitDist;
            let reflectDir = new Vec2(dir.x, dir.y);
            if (distToX < distToY) reflectDir.x *= -1;
            else reflectDir.y *= -1;
            
            // 绘制反射线
            const endPoint = hitPoint.add(reflectDir.mult(remainLen));
            ctx.lineTo(endPoint.x, endPoint.y);
            ctx.stroke();
            
            // 绘制终点标记
            ctx.beginPath();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.arc(endPoint.x, endPoint.y, 3, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // 直接绘制到最大长度
            const end = start.add(dir.mult(maxLen));
            ctx.lineTo(end.x, end.y);
            ctx.stroke();
        }
        
        ctx.restore();
        
        // 绘制瞄准指示器（炮台方向）
        ctx.save();
        ctx.translate(start.x, start.y);
        ctx.rotate(Math.atan2(force.y, force.x));
        ctx.fillStyle = '#6366f1';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#818cf8';
        ctx.fillRect(10, -6, 12, 12);
        ctx.restore();
    }
    
    /**
     * 绘制空闲状态的炮台（无弹药时）
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     */
    drawIdleCannon(ctx) {
        const start = this.getPosition();
        
        ctx.save();
        ctx.translate(start.x, start.y);
        ctx.rotate(-Math.PI / 2); // 朝上
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(8, -4, 8, 8);
        ctx.restore();
    }
}

// ==================== 符文掉落物实体 ====================
/**
 * RuneLoot - 场地上待拾取的符文掉落物
 *
 * 当敌人被击杀时，可能在其位置生成一个 RuneLoot 实体。
 * 玩家进入拾取范围后自动拾取，将符文加入 runeInventory。
 */
/**
 * FieldLootItem - 战场持久掉落物实体
 * 
 * 职责：在敌人死亡后留在原地，直到回合结束进入选择阶段。
 * 支持遗物、弹珠包、旧资源包、混沌精华、纯净精华类型。
 */
class FieldLootItem {
    /**
     * @param {number} x - 掉落位置 X 坐标
     * @param {number} y - 掉落位置 Y 坐标
     * @param {'relic'|'marble_pack'|'run_resource_pack'|'chaos_essence'|'pure_essence'} type - 掉落物类型
     */
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.active = true;
        this.id = Math.random().toString(36).substr(2, 9); // 唯一 ID，用于飞行动画定位
        this._animTimer = Math.random() * Math.PI * 2; // 随机初始相位，避免同步呼吸
        this._spawnTimer = 0;
        this._spawnDuration = 0.5; // 入场动画时长
        this.scale = 0;
        this.opacity = 0;
    }

    update(timeScale = 1) {
        if (!this.active) return;
        
        // 入场动画
        if (this._spawnTimer < this._spawnDuration) {
            this._spawnTimer += (1/60) * timeScale;
            const p = Math.min(1, this._spawnTimer / this._spawnDuration);
            // 弹性入场曲线
            this.scale = p < 0.7 
                ? (p / 0.7) * 1.2 
                : 1.2 - ((p - 0.7) / 0.3) * 0.2;
            this.opacity = Math.min(1, p * 2);
        }

        this._animTimer += 0.05 * timeScale;
    }

    draw(ctx) {
        if (!this.active || this.opacity <= 0) return;

        // @perf-impact: a fixed pixel cartridge replaces the floating relic bitmap; existing entity controls pickup/lifetime.
        if (isPixelArtMode() && drawFieldRelic(ctx, this)) return;

        const floatY = Math.sin(this._animTimer) * 5;
        const pulseScale = 1 + Math.sin(this._animTimer * 0.8) * 0.05;
        const finalScale = this.scale * pulseScale;
        const drawY = this.y + floatY;

        ctx.save();
        ctx.translate(this.x, drawY);
        ctx.scale(finalScale, finalScale);
        ctx.globalAlpha = this.opacity;

        // 根据类型绘制不同的视觉效果
        let icon = '🎁';
        let glowColor = 'rgba(250, 204, 21, 0.5)'; // 默认金色 (Relic)
        
        if (this.type === 'relic') {
            icon = '🏆';
            glowColor = 'rgba(250, 204, 21, 0.6)';
        } else if (this.type === 'run_resource_pack') {
            icon = '💰';
            glowColor = 'rgba(251, 191, 36, 0.7)';
        } else if (this.type === 'marble_pack') {
            icon = '🔮';
            glowColor = 'rgba(125, 211, 252, 0.72)';
        } else if (this.type === 'chaos_essence') {
            icon = '🔮';
            glowColor = 'rgba(168, 85, 247, 0.6)';
        } else if (this.type === 'pure_essence') {
            icon = '💎';
            glowColor = 'rgba(56, 189, 248, 0.6)';
        }

        // 绘制底部光晕
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 25);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 25, 0, Math.PI * 2);
        ctx.fill();

        // 绘制图标 —— 优先位图，未加载则 fallback 到 emoji
        // [icon-fix] 战场掉落的遗物 / 混沌精华 / 纯净精华统一使用 RELIC_ICON_MAP 中的位图
        const capsulePath = getLootCapsuleSrc(this.type);
        const capsuleBitmap = capsulePath ? getUiBitmap(capsulePath) : null;
        if (capsuleBitmap) {
            const capsuleW = 50;
            const capsuleH = 58;
            ctx.drawImage(capsuleBitmap, -capsuleW / 2, -capsuleH / 2, capsuleW, capsuleH);
        }

        const lootBitmapPath = getRelicIconSrc(this.type);
        const lootBitmap = lootBitmapPath ? getUiBitmap(lootBitmapPath) : null;
        if (lootBitmap) {
            const sz = capsuleBitmap ? 24 : 36;
            ctx.shadowBlur = _sb(capsuleBitmap ? 6 : 10);
            ctx.shadowColor = glowColor;
            ctx.drawImage(lootBitmap, -sz / 2, -sz / 2, sz, sz);
        } else {
            ctx.font = '24px serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowBlur = _sb(10);
            ctx.shadowColor = glowColor;
            ctx.fillText(icon, 0, 0);
        }

        ctx.restore();
    }
}

class RuneLoot {
    /**
     * @param {number} x - 掉落位置 X 坐标
     * @param {number} y - 掉落位置 Y 坐标
     * @param {string} runeId - 符文 ID（对应 RUNE_DB 中的 id）
     */
    constructor(x, y, runeId) {
        this.x = x;
        this.y = y;
        this.runeId = runeId;
        this.active = true;          // 是否仍在场地上（未被拾取）
        this._animTimer = 0;         // 动画计时器（用于悬浮/发光效果）
        this._glowRadius = 18;       // 发光圈半径
        this._floatOffset = 0;       // 悬浮偏移量
        // [spawn 入场动画] 新增字段
        this._spawnTimer = 0;        // spawn 入场计时（单位：0~1）
        this._spawnDuration = 0.35;  // 入场动画持续时间（单位：秒）——用 _animTimer 递增模拟
        this._spawnBurst = 1.0;      // 入场爆发光效生命周期
    }

    /**
     * 在画布上绘制发光的符文图标
     * 包含 spawn 入场动画：旋转放大 + 爆发光效
     * @param {CanvasRenderingContext2D} ctx - 绘图上下文
     */
    draw(ctx) {
        if (!this.active) return;

        this._animTimer += 0.05;

        // ============================================================
        // [spawn 入场动画] 入场进度（用 _animTimer 模拟，前 7 帧为入场阶段）
        // _animTimer 每帧 +0.05，约 0.35（即 7 帧）内完成入场
        // ============================================================
        const SPAWN_END = 0.35; // 入场动画结束时间
        const spawnProgress = Math.min(1, this._animTimer / SPAWN_END); // 0~1
        const isSpawning = this._animTimer < SPAWN_END;

        // 入场缩放：从 0 到 1.15 再回弹到 1.0（弹算曲线）
        let spawnScale;
        if (spawnProgress < 0.7) {
            // 快速放大：0 → 1.15
            spawnScale = (spawnProgress / 0.7) * 1.15;
        } else {
            // 回弹到 1.0
            spawnScale = 1.15 - ((spawnProgress - 0.7) / 0.3) * 0.15;
        }
        // 入场旋转角度：从 -π/2 旋转到 0
        const spawnRotation = isSpawning ? (1 - spawnProgress) * (-Math.PI * 0.5) : 0;
        // 入场爆发光效强度：入场开始时强，快速消退
        const burstAlpha = isSpawning ? Math.max(0, 1 - spawnProgress * 2.5) : 0;

        // 悬浮偏移（入场完成后才开始悬浮）
        this._floatOffset = isSpawning ? 0 : Math.sin(this._animTimer) * 4;
        const drawY = this.y + this._floatOffset;

        // 从 RUNE_DB 获取符文定义（元素与稀有度，绝不再使用 Emoji 或 L1 贴字）
        const runeDef = RUNE_DB ? RUNE_DB.find(r => r.id === this.runeId) : null;
        const rarity  = (runeDef && runeDef.rarity) ? runeDef.rarity : 'common';
        const element = (runeDef && runeDef.element) ? runeDef.element : 'white';
        const level   = Math.max(1, Math.min(3, Math.floor(Number(this.level) || 1)));

        // 稀有度金属边框与发光色盘（4 档：黑曜暗铁 / 淬蓝冷钢 / 鎏紫奥术 / 皇室古铜赤金）
        const RARITY_METAL = {
            common:    { r: 160, g: 168, b: 180, hi: '#cbd5e1', mid: '#64748b', lo: '#1e293b', gem: '#cbd5e1', gemHi: '#f8fafc' },
            rare:      { r: 96,  g: 165, b: 250, hi: '#e0f2fe', mid: '#3b82f6', lo: '#1e3a8a', gem: '#60a5fa', gemHi: '#eff6ff' },
            epic:      { r: 192, g: 132, b: 252, hi: '#fae8ff', mid: '#9333ea', lo: '#3b0764', gem: '#c084fc', gemHi: '#fef08a' },
            legendary: { r: 251, g: 191, b: 36,  hi: '#fffbeb', mid: '#d97706', lo: '#78350f', gem: '#fbbf24', gemHi: '#fffbeb' },
        };
        const metal = RARITY_METAL[rarity] || RARITY_METAL.common;
        const glow = metal;

        ctx.save();

        // [spawn 入场爆发光效]
        if (burstAlpha > 0) {
            ctx.globalCompositeOperation = 'lighter';
            const burstR = this._glowRadius * 2.5 * (1 - burstAlpha * 0.5 + 0.5);
            const burstGrad = ctx.createRadialGradient(this.x, drawY, 0, this.x, drawY, burstR);
            burstGrad.addColorStop(0, `rgba(255,255,255,${burstAlpha * 0.8})`);
            burstGrad.addColorStop(0.3, `rgba(${glow.r},${glow.g},${glow.b},${burstAlpha * 0.6})`);
            burstGrad.addColorStop(1, `rgba(${glow.r},${glow.g},${glow.b},0)`);
            ctx.fillStyle = burstGrad;
            ctx.beginPath();
            ctx.arc(this.x, drawY, burstR, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
        }

        // 应用入场缩放和旋转变换
        ctx.translate(this.x, drawY);
        ctx.rotate(spawnRotation);
        ctx.scale(spawnScale, spawnScale);
        ctx.translate(-this.x, -drawY);

        // 外圈稀有度光晕（随强化等级提升光强）
        const lvBoost = level >= 3 ? 1.45 : (level === 2 ? 1.2 : 1.0);
        const glowPulse = 0.5 + 0.5 * Math.sin(this._animTimer * 1.5);
        const glowR = (this._glowRadius + glowPulse * 6) * Math.min(1.25, 0.92 + level * 0.1);
        const gradient = ctx.createRadialGradient(this.x, drawY, 0, this.x, drawY, glowR);
        gradient.addColorStop(0, `rgba(${glow.r}, ${glow.g}, ${glow.b}, ${Math.min(0.9, (0.48 + glowPulse * 0.25) * lvBoost)})`);
        gradient.addColorStop(0.5, `rgba(${glow.r}, ${glow.g}, ${glow.b}, ${Math.min(0.55, (0.22 + glowPulse * 0.14) * lvBoost)})`);
        gradient.addColorStop(1, `rgba(${glow.r}, ${glow.g}, ${glow.b}, 0)`);
        ctx.beginPath();
        ctx.arc(this.x, drawY, glowR, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();

        // 稀有度旋转星尘环（入场完成后展示）
        if (!isSpawning) {
            const ringAngle = this._animTimer * 0.8;
            const ringCount = rarity === 'legendary' ? 6 : (rarity === 'epic' ? 4 : (rarity === 'rare' ? 3 : 0));
            if (ringCount > 0) {
                ctx.save();
                ctx.translate(this.x, drawY);
                for (let i = 0; i < ringCount; i++) {
                    const a = ringAngle + (i / ringCount) * Math.PI * 2;
                    const rx = Math.cos(a) * (this._glowRadius - 1);
                    const ry = Math.sin(a) * (this._glowRadius - 1) * 0.52;
                    const dotAlpha = 0.38 + 0.48 * Math.sin(this._animTimer * 2 + i);
                    ctx.beginPath();
                    ctx.arc(rx, ry, rarity === 'legendary' ? 2.1 : 1.7, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(${glow.r},${glow.g},${glow.b},${dotAlpha})`;
                    ctx.fill();
                }
                ctx.restore();
            }
        }

        // 立体切角稀有度金属符文徽章框（取代旧纯黑抗锯齿圆）
        const halfW = 13.5;
        const halfH = 14.5;
        const cut = 4;
        const traceOctagon = (w, h, c) => {
            ctx.beginPath();
            ctx.moveTo(this.x - w + c, drawY - h);
            ctx.lineTo(this.x + w - c, drawY - h);
            ctx.lineTo(this.x + w, drawY - h + c);
            ctx.lineTo(this.x + w, drawY + h - c);
            ctx.lineTo(this.x + w - c, drawY + h);
            ctx.lineTo(this.x - w + c, drawY + h);
            ctx.lineTo(this.x - w, drawY + h - c);
            ctx.lineTo(this.x - w, drawY - h + c);
            ctx.closePath();
        };

        // 1) 外墨描边 + 立体金属斜角框
        traceOctagon(halfW + 1.4, halfH + 1.4, cut + 0.5);
        ctx.fillStyle = '#07060c';
        ctx.fill();

        const bezelGrad = ctx.createLinearGradient(this.x - halfW, drawY - halfH, this.x + halfW, drawY + halfH);
        bezelGrad.addColorStop(0, metal.hi);
        bezelGrad.addColorStop(0.45, metal.mid);
        bezelGrad.addColorStop(1, metal.lo);
        traceOctagon(halfW, halfH, cut);
        ctx.fillStyle = bezelGrad;
        ctx.fill();

        // 2) 黑曜石内凹石室底腔
        const innerGrad = ctx.createRadialGradient(this.x - 3, drawY - 4, 1, this.x, drawY, 14);
        innerGrad.addColorStop(0, '#1e2433');
        innerGrad.addColorStop(1, '#090c14');
        traceOctagon(halfW - 2.4, halfH - 2.4, Math.max(2, cut - 1));
        ctx.fillStyle = innerGrad;
        ctx.fill();

        // 3) 传说/史诗四角精工铆钉装饰
        if (rarity === 'legendary' || rarity === 'epic') {
            ctx.fillStyle = rarity === 'legendary' ? '#fde68a' : '#f5d0fe';
            for (const [ox, oy] of [[-9.5, -10.5], [9.5, -10.5], [-9.5, 10.5], [9.5, 10.5]]) {
                ctx.beginPath();
                ctx.arc(this.x + ox, drawY + oy, 1.35, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // 4) 绘制程序化像素符文石图标（无 Emoji 回退！缺失画布时画高对比元素矢量菱晶纹）
        const procRune = runeArtById(this.runeId, level);
        const runeBitmapPath = runeDef ? getRuneIconSrc(runeDef.id) : null;
        const runeBitmap = procRune?.art || ((runeBitmapPath && typeof Image !== 'undefined') ? getUiBitmap(runeBitmapPath) : null);
        if (runeBitmap) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            const sz = 21;
            ctx.drawImage(runeBitmap, this.x - sz / 2, drawY - sz / 2 - 1, sz, sz);
            ctx.restore();
        } else {
            const st = ATTRIBUTE_STYLE[element] || ATTRIBUTE_STYLE.white;
            const elemRamp = RAMPS[st.ramp] || RAMPS.slate;
            const elemHi = elemRamp[elemRamp.length - 1] || '#f8fafc';
            const elemMid = elemRamp[Math.max(1, elemRamp.length - 3)] || '#94a3b8';
            ctx.save();
            ctx.fillStyle = elemMid;
            ctx.strokeStyle = elemHi;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(this.x, drawY - 7.5);
            ctx.lineTo(this.x + 6, drawY - 1);
            ctx.lineTo(this.x, drawY + 5.5);
            ctx.lineTo(this.x - 6, drawY - 1);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = elemHi;
            ctx.beginPath();
            ctx.arc(this.x, drawY - 1, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 5) 底部 1 / 2 / 3 颗微光宝石点数（彻底取代丑陋的 "L1" 贴字！）
        const pipOffsets = level >= 3
            ? [[-5.6, 12.2], [0, 10.8], [5.6, 12.2]]
            : (level === 2 ? [[-3.6, 11.8], [3.6, 11.8]] : [[0, 11.8]]);
        for (const [px, py] of pipOffsets) {
            const gx = this.x + px;
            const gy = drawY + py;
            // 宝石镶座暗底
            ctx.fillStyle = '#07060c';
            ctx.beginPath();
            ctx.arc(gx, gy, 2.75, 0, Math.PI * 2);
            ctx.fill();
            // 宝石主体菱光
            ctx.fillStyle = metal.gem;
            ctx.beginPath();
            ctx.moveTo(gx, gy - 2.1);
            ctx.lineTo(gx + 2.1, gy);
            ctx.lineTo(gx, gy + 2.1);
            ctx.lineTo(gx - 2.1, gy);
            ctx.closePath();
            ctx.fill();
            // 宝石中心白金高光点
            ctx.fillStyle = metal.gemHi;
            ctx.beginPath();
            ctx.arc(gx - 0.45, gy - 0.45, 0.85, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    /**
     * 检测玩家是否进入拾取范围
     * @param {{ x: number, y: number }} playerPos - 玩家当前位置
     * @param {number} [radius=30] - 拾取判定半径（像素）
     * @returns {boolean} 是否在拾取范围内
     */
    checkPickup(playerPos, radius = 30) {
        if (!this.active) return false;
        const dx = playerPos.x - this.x;
        const dy = playerPos.y - this.y;
        return Math.sqrt(dx * dx + dy * dy) <= radius;
    }
}

// ==================== 导出实体类 ====================
// 注意：工具函数和特效类已迁移到独立文件，通过 import 引入后在此重新导出

export {
    Vec2,
    MarbleDefinition,
    SpecialSlot,
    FortuneWheel,
    TriangleSideWheel,
    GhostPeg,
    Peg,
    DropBall,
    Enemy,
    SwordQi,
    SlashAnim,
    SonSword,
    Projectile,
    CloneSpore,
    Particle,
    SlashEffect,
    PierceCutEffect,
    CollectionBeam,
    Shockwave,
    ImpactBlastWave,
    AssimilationPulseWave,
    LaserBeam,
    FloatingText,
    EnergyOrb,
    LightningBolt,
    FireWave,
    IceWave,
    DeathExplosion,
    HealWave,
    GreedyWheelEffect,
    DoomsdayClockEffect,
    BladeStormRing,
    BladeStormVortex,
    SwordScar,
    RewardDropEffect,
    MuzzleFlashV2,
    FiringBurst,
    AffixSkillVFX,
    BurnEffect, ElectrocuteEffect, VenomEffect, WindMarkEffect,
    BounceArcEffect, ScatterBurstEffect, EchoRippleEffect,
    Player,
    RuneLoot,
    FieldLootItem,
    showToast,
    rotateTowards,
    adjustColorBrightness,
    lerpColor,
    lerp,
    hexToRgba,
    setAudioProvider,
    setEnemyAudioProvider,
    setProjectileAudioProvider
};
