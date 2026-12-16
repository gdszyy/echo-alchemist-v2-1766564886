/**
 * src/ui/bullet_showcase.js — [v12.0] 子弹炼成「实弹预演演出」（完全复用真实战斗发射与碰撞内核）
 *
 * Ver 12.0 统一引擎架构：
 *  - 彻底废弃假子弹/假反弹/假激光/假碰撞循环；
 *  - 使用轻量独立 `ShowcaseCombatSandbox`（零污染真实 game、零事件泄漏、零主舞台 PixiJS 泄漏）：
 *    1) 真实 `Projectile` 实例化 + `mainProjectileRecipe` + `scatterCopies`；
 *    2) 真实 `pxDrawProjectile` / `drawCompositeAmmo` 飞行弹体与拖尾渲染；
 *    3) 真实墙体反弹（`Projectile._applyMove`）与真实 `Enemy` 碰撞（`traceEnemyContact` / `combat_damageEnemy`）；
 *    4) 真实激光持续高频照射（`combat_calcContinuousLaserPlan` + `combat_laser_fire` + `combat_continuousLaser_update` + `LaserBeam` + `drawPixelLaser`）；
 *    5) 真实连射语义（`extraShots = Math.max(0, Math.floor(recipe.multicast || 0))`，单发=0 不显示连射标签，连射发射 `1 + extraShots` 发/脉冲）；
 *    6) 真实 `normalizeDamageFloatDisplay` 纯色 `-N` 伤害飘字；
 *  - 严格保持 `375×667` 下左下角铭牌 + 右下角按钮零裁切。
 */
import { CONFIG } from '../config.js';
import { combat_system } from '../combat_system.js';
import { CollisionSystem } from '../combat/collision.js';
import { DamageCalc } from '../combat/damage_calc.js';
import { mainProjectileRecipe, scatterCopies } from '../combat/projectile_recipe.js';
import { normalizeDamageFloatDisplay } from '../spawn_system.js';
import { Projectile } from '../entities/projectile.js';
import { Enemy } from '../entities/enemy.js';
import { LaserBeam, Particle, LightningBolt } from '../effects/particles.js';
import { pxDrawProjectile } from '../pixel/launcher_render.js';
import { drawPixelLaser, drawShotParticle } from '../pixel/shot_effects.js';
import { drawCompositeAmmo, extractCompositeProfile, getScatterFormation } from '../render/composite_ammo_visuals.js';
import { resolveMarbleTier, MARBLE_TIER_SPEC } from '../render/marble_craft_renderer.js';
import { renderBulletCardHtml, openBulletAnatomyModal } from './bullet_card.js';
import { getExtraMulticast } from '../utils/ammo_readability.js';
import { Vec2 } from '../utils/math_utils.js';
import { audio } from '../audio.js';

const TARGET_LAYOUT = Object.freeze([
    { rx: 0.24, ry: 0.22 },
    { rx: 0.50, ry: 0.165 },
    { rx: 0.76, ry: 0.22 },
]);
const TARGET_SIZE = 42;
const MUZZLE_LENGTH = 28;
const LAUNCH_SPEED = 12;
const BURST_INTERVAL_FRAMES = 14;
const SWIPE_THRESHOLD_PX = 38;
const SCALABLE_SCATTER_ATTRS = ['damage', 'cryo', 'pyro', 'lightning', 'laser', 'wind', 'pierce', 'bounce', 'venom', 'overcharge', 'echo'];

const noop = () => {};

function clonePlain(value, fallback = {}) {
    if (value == null) return fallback;
    try {
        return typeof structuredClone === 'function'
            ? structuredClone(value)
            : JSON.parse(JSON.stringify(value));
    } catch {
        return fallback;
    }
}

function getExtraShots(recipe) {
    return getExtraMulticast(recipe);
}

function isLaserRecipe(recipe) {
    if (!recipe || recipe.wind || recipe.type === 'flying_sword' || recipe._replaceWithSonSword) return false;
    return !!(recipe.isLaser || (Number(recipe.laser) || 0) > 0);
}

function easeOutBackProgress(t) {
    const u = Math.max(0, Math.min(1, Number(t) || 0));
    const c1 = 1.35;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

function resolveShowcaseConduitColor(recipe) {
    const r = recipe || {};
    const disp = CONFIG?.ui?.attributeDisplay || {};
    if (r.isLaser || (Number(r.laser) || 0) > 0) return disp.laser?.color || '#38bdf8';
    if ((Number(r.lightning) || 0) > 0) return disp.lightning?.color || '#facc15';
    if ((Number(r.pyro) || 0) > 0) return disp.pyro?.color || '#fb923c';
    if ((Number(r.cryo) || 0) > 0) return disp.cryo?.color || '#67e8f9';
    if ((Number(r.venom) || 0) > 0) return disp.venom?.color || '#4ade80';
    if ((Number(r.pierce) || 0) > 0) return disp.pierce?.color || '#a855f7';
    if ((Number(r.bounce) || 0) > 0) return disp.bounce?.color || '#f472b6';
    if ((Number(r.scatter) || 0) > 0) return disp.scatter?.color || '#f59e0b';
    if ((Number(r.damage) || 0) > 1) return disp.damage?.color || '#ef4444';
    return '#fbbf24';
}

/**
 * 轻量独立战斗沙盒：直接复用真实战斗引擎（Projectile / Enemy / combat_system / CollisionSystem / DamageCalc）
 * 保证零污染真实 game 状态，亦可在 Node 无头单测中直接步进验证。
 */
export class ShowcaseCombatSandbox {
    constructor(game = null, { width = 375, height = 667 } = {}) {
        this.width = Math.max(260, Math.round(width || 375));
        this.stageHeight = Math.max(300, Math.round(height || 667));
        this.moduleDockTopY = Math.round(this.stageHeight * 0.70);
        this.arenaBottomY = Math.round(this.moduleDockTopY - 8);
        this.height = this.arenaBottomY;
        this.combatGridTopY = 56;
        this.enemyHeight = 38;
        // 炮台从底部动态 N 槽弹珠模块上方机械伸出状态（默认 1.0 保证无头沙盒测试立即可射）
        this.activeSlotIndex = 0;
        this.totalSlots = 3;
        this.moduleAnchorX = this.width * 0.5;
        this.turretCurrentX = this.width * 0.5;
        this.turretExtendProgress = 1.0;
        this.moduleSlotCenters = null;
        this.moduleSlotEntries = null;
        this.slotRecipes = [];

        // 沙盒隔离标志：真实视觉效果开启，但严禁污染主战斗 PixiJS、全局 eventBus、全局 audio 与慢动作
        this.isShowcaseSandbox = true;
        this.isolatedCanvas = true;
        this.suppressCombatEffects = false;
        this.isDemo = true;
        this.hasCombatWall = true;
        this.showDamageNumbers = true;
        this.phase = 'showcase';
        this.isSlowMotion = false;
        this.slowMotionTimer = 0;

        // 从真实 game 只读快照必要的玩家强化上下文
        const src = game && typeof game === 'object' ? game : {};
        this.round = Math.max(1, Number(src.round) || 1);
        this.flatDamageBonus = Number(src.flatDamageBonus) || 0;
        this.chaosPactDamageMult = Number(src.chaosPactDamageMult) || 1;
        this.ownedRelics = Array.isArray(src.ownedRelics) ? [...src.ownedRelics] : [];
        this.activeRunewordEffects = clonePlain(src.activeRunewordEffects, {});
        this.activeElementResonances = clonePlain(src.activeElementResonances, {});
        this.perfQualityLevel = CONFIG.performance[src.perfQualityLevel] ? src.perfQualityLevel : 'high';
        const despMult = this.ownedRelics.includes('desperation_blade')
            ? (src._calcDesperationMult?.() ?? 1)
            : 1;
        this._calcDesperationMult = () => despMult;

        // 运行态容器
        this.frames = 0;
        this.shotIdCounter = 0;
        this.turretAngle = -Math.PI / 2;
        this.turretRecoil = 0;
        this.muzzleFlash = 0;
        this.shakeTimer = 0;
        this.shakeAmp = 0;
        this.targetCycleIdx = 0;
        this.currentRecipe = null;
        this._targetBaseHp = 48;

        this.projectiles = [];
        this.burstQueue = [];
        this.sonSwords = [];
        this.sonSwordQueue = [];
        this.sonSwordTimer = 0;
        this.swordQis = [];
        this.spores = [];
        this.scheduled = [];
        this.shotDamageMap = new Map();
        this.shotDamageHistory = [];
        this.roundDamage = 0;
        this.currentShotDamage = 0;
        this.currentShotDamageByAttr = {};

        // 局部 Canvas2D 视觉队列（零 PixiJS 精灵）
        this.laserBeams = [];
        this.particles = [];
        this.lightningBolts = [];
        this.shockwaves = [];
        this.shards = [];
        this.floatNums = [];
        this.enemies = [];

        // 持续激光状态机字段
        this._continuousLaserFiring = false;
        this._continuousLaserState = null;
        this._laserFadeOutFrames = 0;
        this.isVisualEffectActive = false;
        this._lightningVenomProcCounter = 0;

        this._connectRealCombatEngine();
        this.resetTargets(null);
    }

    _connectRealCombatEngine() {
        Object.assign(this, {
            combat_damageEnemy: combat_system.combat_damageEnemy,
            combat_getBossVulnerabilityProfile: combat_system.combat_getBossVulnerabilityProfile,
            combat_applyBossVulnerability: combat_system.combat_applyBossVulnerability,
            combat_updateBossVulnerabilityProgress: combat_system.combat_updateBossVulnerabilityProgress,
            combat_getHitFeedbackLabel: () => null,
            combat_applyExplosionKnockback: combat_system.combat_applyExplosionKnockback,
            combat_spreadVenomStacks: combat_system.combat_spreadVenomStacks,
            combat_calcContinuousLaserPlan: combat_system.combat_calcContinuousLaserPlan,
            combat_laser_fire: combat_system.combat_laser_fire,
            combat_continuousLaser_update: combat_system.combat_continuousLaser_update,
            _laser_blendRefractionColor: combat_system._laser_blendRefractionColor,
            combat_laser_castRay: CollisionSystem.combat_laser_castRay,
            combat_laser_processPenetration: CollisionSystem.combat_laser_processPenetration,
            combat_lightningVenom_createProcKey: DamageCalc.combat_lightningVenom_createProcKey,
            combat_lightningVenom_trigger: DamageCalc.combat_lightningVenom_trigger,
            combat_lightning_triggerChain: DamageCalc.combat_lightning_triggerChain,
            combat_runeword_absoluteZero_calcAmp: DamageCalc.combat_runeword_absoluteZero_calcAmp,
            combat_runeword_elementalFusion_check: DamageCalc.combat_runeword_elementalFusion_check,
            combat_flyingSword_assignTarget: combat_system.combat_flyingSword_assignTarget,
            combat_flyingSword_addSon: combat_system.combat_flyingSword_addSon,
            combat_triggerFrostNova: combat_system.combat_triggerFrostNova,
            combat_reportDamage: noop,
            combat_wind_addAnchor: noop,
            combat_triggerChromaticAberration: noop,
            combat_triggerBigDamageSlowMo: () => false,
            combat_checkBossPhaseChange: noop,
            combat_skillCharge_awardFirstShotBonus: noop,
            combat_skillCharge_onBreak: noop,
            _triggerDeathFX: noop,
            spawn_createSkillIgnition: noop,
            spawn_createAssimilationWave: noop,
            spawn_createAssimilationPulse: noop,
            spawn_addScore: noop,
            ui_updateDamageStats: noop,
            ui_updateRoundDamage: noop,
        });
    }

    get turretX() {
        const raw = Number.isFinite(this.turretCurrentX) ? this.turretCurrentX : (this.width * 0.5);
        return Math.max(46, Math.min(this.width - 46, raw));
    }
    get turretY() {
        const dockY = Number.isFinite(this.moduleDockTopY) ? this.moduleDockTopY : Math.round(this.stageHeight * 0.70);
        const rise = Math.max(48, Math.min(74, this.stageHeight * 0.108));
        const ext = easeOutBackProgress(this.turretExtendProgress);
        return Math.round(dockY - rise * Math.max(0.08, ext));
    }

    setModuleDockTopY(dockY) {
        if (!Number.isFinite(dockY)) return;
        const clamped = Math.max(Math.round(this.stageHeight * 0.52), Math.min(this.stageHeight - 96, Math.round(dockY)));
        this.moduleDockTopY = clamped;
        this.arenaBottomY = Math.max(220, clamped - 6);
        this.height = this.arenaBottomY;
    }

    setSlotRecipes(recipes) {
        this.slotRecipes = Array.isArray(recipes) ? recipes.slice() : [];
        if (this.slotRecipes.length > 0) {
            this.totalSlots = this.slotRecipes.length;
        }
    }

    setModuleSlotCenters(centers) {
        if (Array.isArray(centers) && centers.length > 0) {
            if (typeof centers[0] === 'object' && centers[0] !== null) {
                this.moduleSlotEntries = centers
                    .filter(item => item && Number.isFinite(item.cx))
                    .map(item => ({
                        idx: Math.max(0, Math.floor(Number(item.idx) || 0)),
                        cx: Number(item.cx),
                    }));
                this.moduleSlotCenters = this.moduleSlotEntries.map(e => Math.max(24, Math.min(this.width - 24, e.cx)));
            } else {
                this.moduleSlotEntries = centers.map((x, idx) => ({
                    idx,
                    cx: Math.max(24, Math.min(this.width - 24, Number(x) || this.width * 0.5)),
                }));
                this.moduleSlotCenters = this.moduleSlotEntries.map(e => e.cx);
            }
        }
    }

    setActiveModuleAnchor(slotIndex = 0, totalSlots = 3, explicitX = null) {
        this.totalSlots = Math.max(1, Math.floor(Number(totalSlots) || 3));
        this.activeSlotIndex = Math.max(0, Math.min(this.totalSlots - 1, Math.floor(Number(slotIndex) || 0)));
        if (Number.isFinite(explicitX)) {
            this.moduleAnchorX = Math.max(46, Math.min(this.width - 46, explicitX));
        } else {
            const count = this.totalSlots;
            const pad = count <= 3 ? 0.18 : (count <= 5 ? 0.12 : 0.09);
            const ratio = count === 1 ? 0.5 : (pad + (this.activeSlotIndex / (count - 1)) * (1 - 2 * pad));
            this.moduleAnchorX = Math.max(46, Math.min(this.width - 46, this.width * ratio));
        }
    }

    triggerTurretExtend(slotIndex = 0, totalSlots = 3, explicitX = null) {
        this.setActiveModuleAnchor(slotIndex, totalSlots, explicitX);
        this.turretExtendProgress = 0.04;
    }

    get isIdle() {
        return this.projectiles.length === 0
            && this.burstQueue.length === 0
            && !this._continuousLaserFiring
            && this.scheduled.length === 0
            && this.sonSwords.length === 0
            && this.swordQis.length === 0;
    }

    sys_getCombatBounds() {
        return { left: 10, right: this.width - 10 };
    }

    combatSchedule = (action, delayMs = 0) => {
        const delayFrames = Math.max(1, Math.round((Number(delayMs) || 0) * 0.06));
        this.scheduled.push({ action, frame: this.frames + delayFrames });
    };

    resize(width, height) {
        const W = Math.max(260, Math.round(width || 375));
        const H = Math.max(300, Math.round(height || 667));
        if (W === this.width && H === this.stageHeight) return;
        this.width = W;
        this.stageHeight = H;
        if (!Number.isFinite(this.moduleDockTopY) || Math.abs(this.moduleDockTopY - Math.round(H * 0.70)) > H * 0.28) {
            this.moduleDockTopY = Math.round(H * 0.70);
        }
        this.arenaBottomY = Math.max(220, Math.round(this.moduleDockTopY - 6));
        this.height = this.arenaBottomY;
        this.moduleAnchorX = Math.max(46, Math.min(W - 46, this.moduleAnchorX));
        this.turretCurrentX = Math.max(46, Math.min(W - 46, this.turretCurrentX));
        this.enemies.forEach((enemy, idx) => {
            const slot = TARGET_LAYOUT[idx];
            if (!enemy || !slot) return;
            enemy.pos.x = W * slot.rx;
            enemy.pos.y = H * slot.ry;
            enemy._baseY = enemy.pos.y;
        });
    }

    _calcTargetHpForRecipe(recipe) {
        if (!recipe) return 48;
        const dmg = Math.max(1, Number(recipe.damage) || 1);
        const totalShots = 1 + getExtraShots(recipe);
        return Math.max(36, Math.min(2400, Math.round(dmg * totalShots * 3.2)));
    }

    _createCrystalTarget(index, hp) {
        const slot = TARGET_LAYOUT[index] || TARGET_LAYOUT[0];
        const x = this.width * slot.rx;
        const y = this.stageHeight * slot.ry;
        const prevSuppress = this.suppressCombatEffects;
        this.suppressCombatEffects = true;
        let enemy;
        try {
            enemy = new Enemy(x, y, TARGET_SIZE, TARGET_SIZE, hp, hp, 'normal', [], this);
        } finally {
            this.suppressCombatEffects = prevSuppress;
        }
        enemy._showcaseSlot = index;
        enemy._baseY = y;
        enemy._respawnFlash = 0;
        enemy.startTurnAction = noop;
        return enemy;
    }

    resetTargets(recipe = null) {
        if (recipe) this._targetBaseHp = this._calcTargetHpForRecipe(recipe);
        this.enemies = TARGET_LAYOUT.map((_, idx) => this._createCrystalTarget(idx, this._targetBaseHp));
    }

    clearActiveVolley() {
        for (const p of this.projectiles) {
            if (p && typeof p.releasePixiResources === 'function') p.releasePixiResources();
        }
        this.projectiles = [];
        this.burstQueue = [];
        this.sonSwords = [];
        this.sonSwordQueue = [];
        this.swordQis = [];
        this.scheduled = [];
        this.laserBeams = [];
        this.lightningBolts = [];
        this._continuousLaserFiring = false;
        this._continuousLaserState = null;
        this._laserFadeOutFrames = 0;
        this.isVisualEffectActive = false;
    }

    dispose() {
        this.clearActiveVolley();
        this.particles = [];
        this.shockwaves = [];
        this.shards = [];
        this.floatNums = [];
        this.enemies = [];
    }

    triggerScreenShake(amp = 4) {
        this.shakeAmp = Math.max(this.shakeAmp, Math.min(8, Number(amp) || 3));
        this.shakeTimer = Math.max(this.shakeTimer, 0.12);
    }

    triggerScreenShakeAdvanced(amp = 2, durFrames = 8) {
        this.shakeAmp = Math.max(this.shakeAmp, Math.min(5, Number(amp) || 2));
        this.shakeTimer = Math.max(this.shakeTimer, Math.min(0.16, (Number(durFrames) || 6) / 60));
    }

    combat_recordDamage(amount, attrType = 'damage', sourceType = 'main', shotId = null) {
        if (!Number.isFinite(amount) || amount <= 0) return;
        this.roundDamage += amount;
        this.currentShotDamage += amount;
        if (shotId !== null && this.shotDamageMap.has(shotId)) {
            const shotStats = this.shotDamageMap.get(shotId);
            shotStats.total += amount;
            if (!shotStats.byAttr[attrType]) shotStats.byAttr[attrType] = {};
            shotStats.byAttr[attrType][sourceType] = (shotStats.byAttr[attrType][sourceType] || 0) + amount;
        }
    }

    combat_finalizeEnemyKill(enemy) {
        if (!enemy || enemy._combatKillFinalized) return;
        enemy._combatKillFinalized = true;
        const tx = enemy.pos.x;
        const ty = enemy.pos.y;
        // 晶石靶标击碎爆裂并瞬间重构新靶，保持持续实弹预演张力
        for (let sh = 0; sh < 8; sh++) {
            const a = (Math.PI * 2 * sh) / 8 + Math.random() * 0.4;
            this.shards.push({
                x: tx,
                y: ty,
                vx: Math.cos(a) * (2.2 + Math.random() * 2.6),
                vy: Math.sin(a) * (2.2 + Math.random() * 2.6) - 1.2,
                rot: Math.random() * Math.PI,
                vrot: (Math.random() - 0.5) * 0.25,
                size: 4 + Math.random() * 3.5,
                life: 1,
                color: '#fde68a',
            });
        }
        this.spawn_createShockwave(tx, ty, '#fbbf24', 52);
        const slotIdx = Number.isInteger(enemy._showcaseSlot)
            ? enemy._showcaseSlot
            : this.enemies.indexOf(enemy);
        if (slotIdx >= 0 && slotIdx < TARGET_LAYOUT.length) {
            const fresh = this._createCrystalTarget(slotIdx, this._targetBaseHp);
            fresh._respawnFlash = 1.0;
            this.enemies[slotIdx] = fresh;
        }
    }

    spawn_pushParticleWithLimit(item) {
        if (!item) return false;
        if (item instanceof LaserBeam || (Array.isArray(item.segments) && typeof item.startFadeOut === 'function')) {
            if (this.laserBeams.length >= 24) this.laserBeams.shift();
            this.laserBeams.push(item);
            return true;
        }
        if (item instanceof LightningBolt) {
            if (this.lightningBolts.length >= 16) this.lightningBolts.shift();
            this.lightningBolts.push(item);
            return true;
        }
        if (this.particles.length >= 140) this.particles.shift();
        this.particles.push(item);
        return true;
    }

    spawn_createParticle(x, y, color = '#fde047', mode = 'spark') {
        const p = new Particle(x, y, color || '#fde047', mode || 'spark');
        this.spawn_pushParticleWithLimit(p);
        return p;
    }

    spawn_createShockwave(x, y, color = '#fbbf24', maxR = 46) {
        if (this.shockwaves.length >= 16) this.shockwaves.shift();
        this.shockwaves.push({ x, y, r: 8, maxR, color: color || '#fbbf24', life: 1 });
    }

    spawn_createImpactWave(x, y, color = '#ef4444', opts = {}) {
        const maxR = Math.max(36, Math.min(110, Number(opts.radius || opts.maxRadius) || 58));
        this.spawn_createShockwave(x, y, color, maxR);
    }

    spawn_createImpactBlast(x, y, color = '#fbbf24', opts = {}) {
        const count = opts.isOvercharge ? 10 : 7;
        const mode = opts.particleMode || 'spark';
        for (let i = 0; i < count; i++) {
            const p = this.spawn_createParticle(x, y, color, mode);
            if (p?.vel) {
                const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
                const spd = 1.8 + Math.random() * 2.8;
                p.vel.x = Math.cos(ang) * spd;
                p.vel.y = Math.sin(ang) * spd;
            }
        }
    }

    spawn_createProjectileExplosion(x, y, theme = {}, opts = {}) {
        const waveCol = (typeof theme === 'string' ? theme : theme?.waveColor) || '#ef4444';
        const partCol = (typeof theme === 'string' ? theme : theme?.particleColor) || waveCol;
        this.spawn_createImpactWave(x, y, waveCol, opts);
        this.spawn_createImpactBlast(x, y, partCol, { ...opts, particleMode: theme?.particleMode || 'spark' });
    }

    spawn_createExplosionHitGust(target, originX, originY, opts = {}) {
        if (!target?.pos) return;
        for (let i = 0; i < 3; i++) {
            this.spawn_createParticle(target.pos.x, target.pos.y, opts.emberColor || '#fb7185', 'spark');
        }
    }

    spawn_createFloatingText(x, y, text, color = '#fef08a', fontSize = 14) {
        const rawStr = String(text ?? '').trim();
        // [Ver 13.2] 试射靶场严禁出现任何裸 "+N"（如 "+1"）避免误导为子弹给靶子回血
        if (!rawStr || /^\+\s*\d+(?:\.\d+)?$/.test(rawStr)) return;
        const normalized = normalizeDamageFloatDisplay(rawStr, color);
        const finalText = String(normalized?.text ?? rawStr).trim();
        if (!finalText || /^\+\s*\d+(?:\.\d+)?$/.test(finalText)) return;
        if (this.floatNums.length >= 28) this.floatNums.shift();
        this.floatNums.push({
            x: x + (Math.random() - 0.5) * 14,
            y: y - 10,
            text: finalText,
            color: normalized?.color || color || '#fef08a',
            size: Math.max(12, Math.min(19, Number(fontSize) || 14)),
            life: 1.0,
        });
    }

    /**
     * 与 src/spawn_system.js 完全一致的实弹 / 散射 / 激光生成逻辑，显式绑定 combatHost = this。
     */
    spawn_spawnBullet(x, y, vel, recipe, shotId = null, isLast = false) {
        const velVec = (vel && typeof vel.rotate === 'function')
            ? vel
            : new Vec2(Number(vel?.x) || 0, Number(vel?.y) || -LAUNCH_SPEED);
        if (shotId == null) shotId = ++this.shotIdCounter;
        if (!this.shotDamageMap.has(shotId)) {
            this.shotDamageMap.set(shotId, { total: 0, projectileCount: 0, destroyedCount: 0, byAttr: {} });
            this.currentShotDamage = 0;
            this.currentShotDamageByAttr = {};
        }
        const shotStats = this.shotDamageMap.get(shotId);

        // 1. 激光分支：直接复用真实 combat_laser_fire + scatterCopies + 持续高频照射
        if (isLaserRecipe(recipe)) {
            const laserRecipe = { ...recipe, isLaser: true };
            this.combat_laser_fire(x, y, velVec, laserRecipe, shotId);
            if ((laserRecipe.scatter || 0) > 0) {
                const { full: fullInheritCount, half: halfInheritCount } = scatterCopies(this, laserRecipe);
                const angleMult = laserRecipe._scatterAngleMultiplier !== undefined ? laserRecipe._scatterAngleMultiplier : 1.0;
                let idx = 1;
                for (let i = 0; i < fullInheritCount; i++) {
                    const sign = idx % 2 === 0 ? -1 : 1;
                    const mult = Math.ceil(idx / 2);
                    const rotVel = velVec.rotate(0.2 * mult * sign * angleMult);
                    this.combat_laser_fire(x, y, rotVel, { ...laserRecipe, scatter: 0 }, shotId);
                    idx++;
                }
                for (let i = 0; i < halfInheritCount; i++) {
                    const sign = idx % 2 === 0 ? -1 : 1;
                    const mult = Math.ceil(idx / 2);
                    const rotVel = velVec.rotate(0.2 * mult * sign * angleMult);
                    this.combat_laser_fire(x, y, rotVel, {
                        ...laserRecipe,
                        scatter: 0,
                        damage: Math.max(1, Math.floor((laserRecipe.damage || 1) * 0.5)),
                    }, shotId);
                    idx++;
                }
            }
            return;
        }

        // 2. 实体子弹散射副弹：完全复用 scatterCopies + 真实 Projectile（绑定 combatHost = this）
        if ((recipe.scatter || 0) > 0 && !recipe.wind && recipe.type !== 'flying_sword') {
            const { full: fullInheritCount, half: halfInheritCount } = scatterCopies(this, recipe);
            const scatterAngleMult = recipe._scatterAngleMultiplier !== undefined ? recipe._scatterAngleMultiplier : 1.0;
            const createScatterRecipe = (base, factor) => {
                const copy = { ...base, scatter: 0, chainPayload: null, isScatterChild: true, _scatterInheritRatio: factor };
                for (const attr of SCALABLE_SCATTER_ATTRS) {
                    if (typeof copy[attr] === 'number') {
                        copy[attr] = attr === 'damage'
                            ? Math.max(1, Math.floor(copy[attr] * factor))
                            : Math.floor(copy[attr] * factor);
                    }
                }
                return copy;
            };
            let idx = 1;
            for (let i = 0; i < fullInheritCount; i++) {
                const sign = idx % 2 === 0 ? -1 : 1;
                const mult = Math.ceil(idx / 2);
                const newVel = velVec.rotate(0.2 * mult * sign * scatterAngleMult);
                const copyRecipe = createScatterRecipe(recipe, 1.0);
                this.projectiles.push(new Projectile(x, y, newVel, copyRecipe, true, shotId, false, this));
                shotStats.projectileCount++;
                idx++;
            }
            for (let i = 0; i < halfInheritCount; i++) {
                const sign = idx % 2 === 0 ? -1 : 1;
                const mult = Math.ceil(idx / 2);
                const newVel = velVec.rotate(0.2 * mult * sign * scatterAngleMult);
                const copyRecipe = createScatterRecipe(recipe, 0.5);
                this.projectiles.push(new Projectile(x, y, newVel, copyRecipe, true, shotId, false, this));
                shotStats.projectileCount++;
                idx++;
            }
        }

        // 3. 主弹体：完全复用 mainProjectileRecipe + 真实 Projectile（绑定 combatHost = this）
        const mainRecipe = mainProjectileRecipe(this, recipe);
        // [Ver 17.0 B1] tag main round so projectile visuals keep it biggest / topmost / ringed
        if ((recipe.scatter || 0) > 0) mainRecipe._scatterRole = 'main';
        shotStats.projectileCount++;
        const proj = new Projectile(x, y, velVec, mainRecipe, false, shotId, isLast, this);
        // 沙盒预演寿命收束至 3.2s，防止无限反弹拖慢循环观赏节奏
        proj.lifeTime = Math.min(proj.lifeTime, 60 * 3.2);
        this.projectiles.push(proj);
    }

    /**
     * 发射一整轮预演弹药（严格遵循 Ver 12.0 multicast 与激光持续高频照射语义）
     */
    fireRecipe(recipe, targetIndex = null, aimPoint = null) {
        if (!recipe) return false;
        this.currentRecipe = recipe;
        const desiredHp = this._calcTargetHpForRecipe(recipe);
        if (Math.abs(desiredHp - this._targetBaseHp) > Math.max(8, this._targetBaseHp * 0.25)) {
            this.resetTargets(recipe);
        }

        const sx = this.turretX;
        const sy = this.turretY;
        if (!aimPoint) {
            const idx = Number.isInteger(targetIndex)
                ? ((targetIndex % this.enemies.length) + this.enemies.length) % this.enemies.length
                : (this.targetCycleIdx++ % this.enemies.length);
            aimPoint = this.enemies[idx]?.pos;
        }
        if (!aimPoint || (aimPoint.x === sx && aimPoint.y === sy)) return false;
        const aimVec = new Vec2(aimPoint.x - sx, aimPoint.y - sy);
        const aimDir = aimVec.norm();
        const baseAngle = Math.atan2(aimDir.y, aimDir.x);
        this.turretAngle = baseAngle;
        this.turretRecoil = 1.0;
        this.muzzleFlash = 1.0;

        const muzzleX = sx + aimDir.x * MUZZLE_LENGTH;
        const muzzleY = sy + aimDir.y * MUZZLE_LENGTH;
        const vel = aimDir.mult(LAUNCH_SPEED);

        for (let i = 0; i < 6; i++) {
            const p = this.spawn_createParticle(muzzleX, muzzleY, '#fde047', 'spark');
            if (p?.vel) {
                const a = baseAngle + (Math.random() - 0.5) * 0.7;
                const s = 1.6 + Math.random() * 2.2;
                p.vel.x = Math.cos(a) * s;
                p.vel.y = Math.sin(a) * s;
            }
        }

        const firedRecipe = clonePlain(recipe, { damage: 1 });
        const extraShots = getExtraShots(firedRecipe);
        firedRecipe.multicast = extraShots;
        const laserShot = isLaserRecipe(firedRecipe);
        if (laserShot) firedRecipe.isLaser = true;

        const shotId = ++this.shotIdCounter;
        this.shotDamageMap.set(shotId, { total: 0, byAttr: {}, projectileCount: 0, destroyedCount: 0 });

        if (laserShot) {
            // 激光连射不再拆分多次间隔发射，由单道高能持续高频照射统一结算 1 + extraShots 次脉冲
            this.burstQueue.push({
                delay: 0,
                x: muzzleX,
                y: muzzleY,
                vel,
                recipe: firedRecipe,
                shotId,
                isLast: true,
            });
            this.triggerScreenShake(3.5);
            return true;
        }

        const totalShots = (firedRecipe.wind || firedRecipe.type === 'flying_sword' || firedRecipe._replaceWithSonSword)
            ? 1
            : (1 + extraShots);
        for (let i = 0; i < totalShots; i++) {
            this.burstQueue.push({
                delay: i * BURST_INTERVAL_FRAMES,
                x: muzzleX,
                y: muzzleY,
                vel: new Vec2(vel.x, vel.y),
                recipe: clonePlain(firedRecipe, firedRecipe),
                shotId,
                isLast: i === totalShots - 1,
            });
        }
        return true;
    }

    step(timeScale = 1, rawDt = 1 / 60) {
        const ts = Number.isFinite(timeScale) ? Math.max(0, timeScale) : 1;
        this.frames += ts;
        if (this.turretExtendProgress < 1) {
            this.turretExtendProgress = Math.min(1, this.turretExtendProgress + rawDt * 2.85);
        }
        if (Number.isFinite(this.moduleAnchorX)) {
            this.turretCurrentX += (this.moduleAnchorX - this.turretCurrentX) * Math.min(1, rawDt * 15);
        }
        if (this.turretRecoil > 0) this.turretRecoil = Math.max(0, this.turretRecoil - rawDt * 6.5);
        if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - rawDt * 10);
        if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - rawDt);

        // 1. 调度任务（闪电链延迟跳转等）
        for (let i = this.scheduled.length - 1; i >= 0; i--) {
            if (this.scheduled[i].frame <= this.frames) {
                const task = this.scheduled.splice(i, 1)[0];
                try { task.action(); } catch { /* ignore */ }
            }
        }

        // 2. 连射队列出膛
        for (let i = this.burstQueue.length - 1; i >= 0; i--) {
            const shot = this.burstQueue[i];
            shot.delay -= ts;
            if (shot.delay <= 0) {
                this.burstQueue.splice(i, 1);
                this.turretRecoil = Math.max(this.turretRecoil, 0.72);
                this.muzzleFlash = Math.max(this.muzzleFlash, 0.8);
                this.spawn_spawnBullet(shot.x, shot.y, shot.vel, shot.recipe, shot.shotId, shot.isLast);
            }
        }

        // 3. 真实 Projectile 物理步进、墙体反弹与 Enemy 碰撞
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            if (!p) { this.projectiles.splice(i, 1); continue; }
            p.update(this.width, this.arenaBottomY, this.enemies, (spawnInfo) => {
                this.spawn_spawnBullet(spawnInfo.x, spawnInfo.y, spawnInfo.vel, spawnInfo.config, p.shotId, false);
            }, ts);
            if (p.destroyed || !p.active) {
                if (typeof p.releasePixiResources === 'function') p.releasePixiResources();
                this.projectiles.splice(i, 1);
            }
        }

        // 4. 真实激光持续高频照射状态机驱动
        if (this._continuousLaserFiring || this._laserFadeOutFrames > 0) {
            this.combat_continuousLaser_update(ts);
        }

        // 5. 局部视觉对象衰减
        for (let i = this.laserBeams.length - 1; i >= 0; i--) {
            const b = this.laserBeams[i];
            b.update(ts);
            if (b.life <= 0) this.laserBeams.splice(i, 1);
        }
        for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
            const bolt = this.lightningBolts[i];
            bolt.update(ts);
            if (bolt.life <= 0) this.lightningBolts.splice(i, 1);
        }
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const pt = this.particles[i];
            if (typeof pt.update === 'function') pt.update(ts);
            if (pt.life <= 0 || pt.active === false) this.particles.splice(i, 1);
        }
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const rg = this.shockwaves[i];
            rg.r += (rg.maxR - rg.r) * Math.min(1, rawDt * 8.5);
            rg.life -= rawDt * 2.5;
            if (rg.life <= 0) this.shockwaves.splice(i, 1);
        }
        for (let i = this.shards.length - 1; i >= 0; i--) {
            const sh = this.shards[i];
            sh.x += sh.vx * ts;
            sh.y += sh.vy * ts;
            sh.vy += 0.14 * ts;
            sh.rot += sh.vrot * ts;
            sh.life -= rawDt * 1.9;
            if (sh.life <= 0) this.shards.splice(i, 1);
        }
        for (let i = this.floatNums.length - 1; i >= 0; i--) {
            const fn = this.floatNums[i];
            fn.y -= rawDt * 34;
            fn.life -= rawDt * 1.45;
            if (fn.life <= 0) this.floatNums.splice(i, 1);
        }
        for (let i = 0; i < this.enemies.length; i++) {
            const e = this.enemies[i];
            if (!e) continue;
            if (e.hitTimer > 0) e.hitTimer = Math.max(0, e.hitTimer - ts * 1.4);
            if (e._respawnFlash > 0) e._respawnFlash = Math.max(0, e._respawnFlash - rawDt * 2.6);
            if (e.temp > 0) e.temp = Math.max(0, e.temp - rawDt * 12);
            else if (e.temp < 0) e.temp = Math.min(0, e.temp + rawDt * 12);
            if (!e.active || e.hp <= 0) {
                this.combat_finalizeEnemyKill(e);
            }
        }
    }

    render(ctx, ts, activeRecipe) {
        const W = this.width;
        const H = this.stageHeight;

        // 暗金高张力试炼场背景
        const bg = ctx.createRadialGradient(W * 0.5, H * 0.36, 20, W * 0.5, H * 0.44, H * 0.72);
        bg.addColorStop(0, '#16223c');
        bg.addColorStop(0.6, '#091022');
        bg.addColorStop(1, '#03060f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        if (this.shakeTimer > 0) {
            const a = this.shakeAmp || 3;
            ctx.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
        }

        // 试炼场透视炼金阵地纹与真实反弹壁框线
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.08)';
        ctx.lineWidth = 1;
        for (let i = 1; i < 6; i++) {
            ctx.beginPath();
            ctx.moveTo(0, (H * i) / 6);
            ctx.lineTo(W, (H * i) / 6);
            ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
        ctx.strokeRect(10, 47, W - 20, this.arenaBottomY - 47);

        ctx.save();
        ctx.translate(W * 0.5, H * 0.34);
        ctx.rotate(ts * 0.00035);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.12)';
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(W, H) * 0.28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // [Ver 14.1] 试车台正下方动态 N 槽黄铜弹珠底座（无缝兼容 3–8+ 颗多弹）+ 从当前选中弹珠模块机械伸出的炼金炮台
        const launchX = this.turretX;
        const launchY = this.turretY;
        const dockY = Number.isFinite(this.moduleDockTopY) ? this.moduleDockTopY : Math.round(H * 0.70);
        const extRaw = Math.max(0, Math.min(1, Number(this.turretExtendProgress) || 0));
        const extEase = easeOutBackProgress(extRaw);
        const conduitColor = resolveShowcaseConduitColor(activeRecipe);
        const activeComp = extractCompositeProfile(activeRecipe || {});
        const activeTier = resolveMarbleTier(activeRecipe || {});
        const defaultSlots = (() => {
            const cnt = Math.max(1, this.totalSlots || 3);
            const pad = cnt <= 3 ? 0.18 : (cnt <= 5 ? 0.12 : 0.09);
            if (cnt === 1) return [{ idx: 0, cx: W * 0.5 }];
            return Array.from({ length: cnt }, (_, idx) => ({
                idx,
                cx: W * (pad + (idx / (cnt - 1)) * (1 - 2 * pad)),
            }));
        })();
        const rawBayEntries = (Array.isArray(this.moduleSlotEntries) && this.moduleSlotEntries.length > 0)
            ? this.moduleSlotEntries
            : defaultSlots;
        const visibleBayEntries = rawBayEntries.filter(entry => entry.cx >= 16 && entry.cx <= W - 16);

        // 1. 底部动态 N 槽锻铁黄铜弹珠模块承接甲板
        ctx.save();
        const deckLeft = 10;
        const deckW = W - 20;
        const deckTop = dockY - 8;
        const deckH = 16;
        const deckGrad = ctx.createLinearGradient(0, deckTop, 0, deckTop + deckH);
        deckGrad.addColorStop(0, '#473620');
        deckGrad.addColorStop(0.28, '#1e2433');
        deckGrad.addColorStop(0.75, '#0c111e');
        deckGrad.addColorStop(1, '#050811');
        ctx.fillStyle = deckGrad;
        ctx.strokeStyle = '#07060c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(deckLeft, deckTop, deckW, deckH, 6);
        ctx.fill();
        ctx.stroke();

        // 甲板顶缘古铜高光梁
        const rimG = ctx.createLinearGradient(0, deckTop, 0, deckTop + 4);
        rimG.addColorStop(0, '#fde9a6');
        rimG.addColorStop(0.55, '#c28a26');
        rimG.addColorStop(1, '#5e3c10');
        ctx.fillStyle = rimG;
        ctx.fillRect(deckLeft + 4, deckTop + 1, deckW - 8, 3.6);

        // 动态 N 个弹珠模块卡口黄铜接口座（含 5 档金属微型弹珠卡槽徽记，精准对齐滚动后的多弹卡槽）
        const bayDense = visibleBayEntries.length > 4;
        visibleBayEntries.forEach(({ idx, cx }) => {
            const isSelectedBay = idx === this.activeSlotIndex;
            const slotRecipe = this.slotRecipes[idx] || (isSelectedBay ? activeRecipe : null);
            const bayTier = resolveMarbleTier(slotRecipe || {});
            const bayTierSpec = MARBLE_TIER_SPEC[bayTier] || MARBLE_TIER_SPEC.common;
            const bayW = isSelectedBay ? (bayDense ? 38 : 48) : (bayDense ? 26 : 34);
            const bayH = isSelectedBay ? 13 : 9;
            ctx.save();
            ctx.fillStyle = '#07060c';
            ctx.beginPath();
            ctx.roundRect(cx - bayW / 2 - 1.5, dockY - bayH + 2, bayW + 3, bayH + 5, 4);
            ctx.fill();

            const collarG = ctx.createLinearGradient(cx - bayW / 2, dockY - bayH, cx + bayW / 2, dockY + 4);
            if (isSelectedBay) {
                collarG.addColorStop(0, '#8a5d22');
                collarG.addColorStop(0.5, bayTierSpec.ringRim || '#fde9a6');
                collarG.addColorStop(1, '#8a5d22');
            } else {
                collarG.addColorStop(0, '#2a242e');
                collarG.addColorStop(0.5, '#6b532d');
                collarG.addColorStop(1, '#1e1b26');
            }
            ctx.fillStyle = collarG;
            ctx.beginPath();
            ctx.roundRect(cx - bayW / 2, dockY - bayH + 3, bayW, bayH + 3, 3.5);
            ctx.fill();

            // 槽口嵌饰统一单引擎微型弹珠徽记（含 5 档亮金锻造环与多元素琉璃核）
            if (slotRecipe) {
                drawCompositeAmmo(ctx, slotRecipe, {
                    x: cx,
                    y: dockY - (isSelectedBay ? 2.5 : 0.5),
                    radius: isSelectedBay ? 4.8 : 3.6,
                    angle: -Math.PI / 2,
                    time: ts / 1000,
                    rot: ts * 0.001 + idx,
                    tier: bayTier,
                    animated: isSelectedBay,
                    shadow: false,
                    showRarityRing: isSelectedBay,
                });
            }

            // 选中槽位卡口能量辉光缝
            if (isSelectedBay) {
                ctx.globalCompositeOperation = 'lighter';
                ctx.fillStyle = conduitColor;
                ctx.globalAlpha = 0.72 + 0.22 * Math.sin(ts * 0.008);
                ctx.fillRect(cx - Math.min(16, bayW * 0.34), dockY - 3, Math.min(32, bayW * 0.68), 3.5);
            }
            ctx.restore();
        });

        // 2. 机械伸缩黄铜支柱 + 玻璃能量导流管（从当前选中弹珠模块正上方延伸生长出炮台）
        const stemSpan = Math.max(8, dockY - launchY);
        ctx.save();
        // 左右双液压锻铁黄铜伸缩臂
        const strutSpread = 13 + (1 - Math.min(1, extRaw)) * 4;
        for (const side of [-1, 1]) {
            const sx = launchX + side * strutSpread;
            ctx.fillStyle = '#07060c';
            ctx.fillRect(sx - 4.2, launchY + 10, 8.4, Math.max(4, stemSpan - 8));
            const stG = ctx.createLinearGradient(sx - 3, 0, sx + 3, 0);
            stG.addColorStop(0, '#4f3212');
            stG.addColorStop(0.45, '#efc75a');
            stG.addColorStop(1, '#312111');
            ctx.fillStyle = stG;
            ctx.fillRect(sx - 3, launchY + 11, 6, Math.max(2, stemSpan - 10));
            // 中段机械卡箍节环
            const jointY = launchY + stemSpan * 0.56;
            ctx.fillStyle = '#1e293b';
            ctx.strokeStyle = '#d97706';
            ctx.lineWidth = 1.1;
            ctx.fillRect(sx - 4.5, jointY - 3, 9, 6);
            ctx.strokeRect(sx - 4.5, jointY - 3, 9, 6);
        }

        // 中央炼金能量导流玻璃管（可见能量珠自弹珠模块向上泵入炮膛）
        ctx.fillStyle = '#090f1d';
        ctx.strokeStyle = '#926018';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(launchX - 6.5, launchY + 6, 13, Math.max(6, stemSpan - 4), 4);
        ctx.fill();
        ctx.stroke();

        // 导流管内流动元素光柱与上涌光珠
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(launchX - 4.8, launchY + 7, 9.6, Math.max(4, stemSpan - 6), 3);
        ctx.clip();
        ctx.globalCompositeOperation = 'lighter';
        const flowG = ctx.createLinearGradient(launchX, dockY, launchX, launchY);
        flowG.addColorStop(0, conduitColor);
        flowG.addColorStop(0.6, conduitColor);
        flowG.addColorStop(1, '#ffffff');
        ctx.globalAlpha = 0.42 + 0.16 * Math.sin(ts * 0.009);
        ctx.fillStyle = flowG;
        ctx.fillRect(launchX - 5, launchY, 10, stemSpan + 4);

        const beadCount = 4;
        for (let b = 0; b < beadCount; b++) {
            const phase = ((ts * 0.0022 + b / beadCount) % 1);
            const by = dockY - phase * stemSpan;
            ctx.globalAlpha = 0.92;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(launchX, by, 2.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 0.5;
            ctx.fillStyle = conduitColor;
            ctx.beginPath();
            ctx.arc(launchX, by, 4.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // 底部双黄铜咬合锁爪（将炮台底座稳固卡扣在弹珠模块上）
        const clampOffset = 14 + Math.min(1, extRaw) * 4;
        ctx.fillStyle = '#d29c2a';
        ctx.strokeStyle = '#07060c';
        ctx.lineWidth = 1.4;
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(launchX + side * clampOffset, dockY + 2);
            ctx.lineTo(launchX + side * (clampOffset + 9), dockY + 2);
            ctx.lineTo(launchX + side * (clampOffset + 4), dockY - 12);
            ctx.lineTo(launchX + side * (clampOffset - 2), dockY - 12);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();

        // 3. 机械伸出的黄铜炼金炮台本体 + 伸缩炮管 + 膛口火光 + 真实复合形态备弹
        ctx.save();
        ctx.translate(launchX, launchY);
        const housingScale = 0.62 + 0.38 * Math.max(0, Math.min(1.08, extEase));
        ctx.scale(housingScale, housingScale);

        // 炮座外光环（反映当前装填弹珠的主属性能量）
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const auraG = ctx.createRadialGradient(0, 0, 12, 0, 0, 34);
        auraG.addColorStop(0, 'rgba(255,255,255,0)');
        auraG.addColorStop(0.65, conduitColor);
        auraG.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 0.28 + 0.1 * Math.sin(ts * 0.007);
        ctx.fillStyle = auraG;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const padG = ctx.createRadialGradient(-5, -5, 3, 0, 0, 26);
        padG.addColorStop(0, '#475569');
        padG.addColorStop(0.62, '#1e293b');
        padG.addColorStop(1, '#090f1d');
        ctx.fillStyle = padG;
        ctx.strokeStyle = '#efc75a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 炮座黄铜铆钉圈
        for (let rv = 0; rv < 6; rv++) {
            const ra = (rv * Math.PI) / 3;
            ctx.fillStyle = '#fde9a6';
            ctx.beginPath();
            ctx.arc(Math.cos(ra) * 19.5, Math.sin(ra) * 19.5, 1.5, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.save();
        ctx.rotate(this.turretAngle);
        const barrelLen = 12 + 19 * Math.max(0.1, Math.min(1.06, extEase));
        const kick = -this.turretRecoil * 6.5;
        const barrelG = ctx.createLinearGradient(0, -8, 0, 8);
        barrelG.addColorStop(0, '#64748b');
        barrelG.addColorStop(0.45, '#334155');
        barrelG.addColorStop(1, '#0f172a');
        ctx.fillStyle = barrelG;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.roundRect(kick - 4, -8, barrelLen, 16, 4);
        ctx.fill();
        ctx.stroke();

        // 黄铜炮口箍环
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(kick + barrelLen - 10, -9.5, 6.5, 19);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(kick + barrelLen - 9, -8.5, 1.8, 17);
        if (this.muzzleFlash > 0.05) {
            const fx = kick + barrelLen + 2;
            const fg = ctx.createRadialGradient(fx, 0, 1, fx, 0, 18 * this.muzzleFlash);
            fg.addColorStop(0, '#ffffff');
            fg.addColorStop(0.45, 'rgba(253, 224, 71, 0.85)');
            fg.addColorStop(1, 'rgba(251, 146, 60, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.arc(fx, 0, 18 * this.muzzleFlash, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        if (activeComp.scatter > 0 && activeRecipe) {
            // [Ver 17.0 B1] 与 HUD / 图鉴 / 炮台同一阵型：z 升序绘制，仅主弹带环
            const formation = getScatterFormation(activeComp.scatter, 8.2, { angleMult: activeRecipe._scatterAngleMultiplier });
            const ordered = formation.slice().sort((a, b) => a.z - b.z);
            for (let s = 0; s < ordered.length; s++) {
                const entry = ordered[s];
                const isMain = entry.role === 'main';
                const subRecipe = isMain
                    ? activeRecipe
                    : { ...activeRecipe, scatter: 0, isScatterChild: true, _scatterRole: entry.role, _scatterInheritRatio: entry.dmgShare };
                drawCompositeAmmo(ctx, subRecipe, {
                    x: entry.dx,
                    y: entry.dy,
                    radius: Math.max(4.4, 8.2 * entry.scale),
                    angle: this.turretAngle,
                    time: ts / 1000,
                    rot: ts * 0.0014 + s,
                    tier: activeTier,
                    animated: true,
                    shadow: false,
                    showRarityRing: entry.ring === true,
                    inScatterFormation: true,
                });
            }
        } else if (activeRecipe) {
            // [Ver 15.1] 严格统一单引擎绘制：一次 drawCompositeAmmo 完成亮金锻造环 + 高饱和多元素琉璃核 + 全外环特效
            drawCompositeAmmo(ctx, activeRecipe, {
                x: 0,
                y: 0,
                radius: 9.4,
                angle: this.turretAngle,
                time: ts / 1000,
                rot: ts * 0.0015,
                tier: activeTier,
                animated: true,
                shadow: false,
                showRarityRing: true,
            });
        }
        ctx.restore();
        ctx.restore();

        // 3 枚真实 Enemy 晶石靶标（同步真实 hp / temp / venomStacks / hitTimer）
        for (let i = 0; i < this.enemies.length; i++) {
            const t = this.enemies[i];
            if (!t || !t.active) continue;
            const tx = t.pos.x;
            const ty = t.pos.y + Math.sin(ts * 0.003 + i * 1.7) * 2.5;
            const hitFlash = Math.min(1, (t.hitTimer || 0) / 10);
            const isBurning = (t.temp || 0) > 8;
            const isFrozen = (t.temp || 0) < -8;
            const isPoisoned = (t.venomStacks || 0) > 0;
            const r = 21 + hitFlash * 4;

            ctx.save();
            ctx.translate(tx, ty);
            if (isBurning || isFrozen || isPoisoned) {
                const auraCol = isBurning ? 'rgba(251,146,60,0.45)' : (isFrozen ? 'rgba(103,232,249,0.48)' : 'rgba(74,222,128,0.45)');
                ctx.strokeStyle = auraCol;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
                ctx.stroke();
            }
            const crystalG = ctx.createLinearGradient(-r, -r, r, r);
            crystalG.addColorStop(0, hitFlash > 0.1 ? '#fef9c3' : (isFrozen ? '#164e63' : '#334155'));
            crystalG.addColorStop(1, hitFlash > 0.1 ? '#f59e0b' : '#0f172a');
            ctx.fillStyle = crystalG;
            ctx.strokeStyle = hitFlash > 0.1 ? '#ffffff' : (t._respawnFlash > 0 ? '#38bdf8' : '#d97706');
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.lineTo(r * 0.82, -r * 0.25);
            ctx.lineTo(r * 0.68, r * 0.78);
            ctx.lineTo(0, r);
            ctx.lineTo(-r * 0.68, r * 0.78);
            ctx.lineTo(-r * 0.82, -r * 0.25);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = isBurning ? '#fb923c' : (isFrozen ? '#67e8f9' : (isPoisoned ? '#4ade80' : '#f59e0b'));
            ctx.beginPath();
            ctx.moveTo(0, -7);
            ctx.lineTo(6, 0);
            ctx.lineTo(0, 7);
            ctx.lineTo(-6, 0);
            ctx.closePath();
            ctx.fill();

            const hpRatio = Math.max(0, Math.min(1, t.hp / Math.max(1, t.maxHp)));
            ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
            ctx.fillRect(-18, r + 5, 36, 5);
            ctx.fillStyle = hpRatio > 0.45 ? '#22c55e' : (hpRatio > 0.2 ? '#f59e0b' : '#ef4444');
            ctx.fillRect(-17, r + 6, Math.round(34 * hpRatio), 3);
            ctx.restore();
        }

        // 真实 LaserBeam 光束（含持续高频照射脉动核心 + 折射光线）
        for (const beam of this.laserBeams) {
            if (!beam || beam.life <= 0 || !Array.isArray(beam.segments) || beam.segments.length < 2) continue;
            // 柔和外辉光
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalAlpha = Math.max(0, Math.min(1, Math.sqrt(beam.life) * 0.42));
            ctx.strokeStyle = beam.color || '#38bdf8';
            ctx.lineWidth = Math.max(3, (beam.initialWidth || beam.width || 6) * beam.life * 2.1);
            ctx.beginPath();
            ctx.moveTo(beam.segments[0].x, beam.segments[0].y);
            for (let k = 1; k < beam.segments.length; k++) ctx.lineTo(beam.segments[k].x, beam.segments[k].y);
            ctx.stroke();
            ctx.restore();
            // 像素权威激光渲染
            drawPixelLaser(ctx, beam, 'high');
        }

        // 真实 LightningBolt 闪电链
        for (const bolt of this.lightningBolts) {
            if (!bolt || bolt.life <= 0 || !Array.isArray(bolt.segments)) continue;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';
            for (const seg of bolt.segments) {
                ctx.globalAlpha = Math.max(0, bolt.life * (seg.alpha || 1));
                ctx.strokeStyle = '#facc15';
                ctx.lineWidth = (seg.width || 2) + 1.5;
                ctx.beginPath();
                ctx.moveTo(seg.p1.x, seg.p1.y);
                ctx.lineTo(seg.p2.x, seg.p2.y);
                ctx.stroke();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = Math.max(1, (seg.width || 2) * 0.6);
                ctx.stroke();
            }
            ctx.restore();
        }

        // 真实 Projectile 绘制（经 Projectile.draw -> pxDrawProjectile -> drawCompositeAmmo）
        for (const p of this.projectiles) {
            if (p && p.active && !p.destroyed) {
                p.draw(ctx);
            }
        }

        // 冲击波环
        for (const rg of this.shockwaves) {
            ctx.save();
            ctx.strokeStyle = rg.color;
            ctx.globalAlpha = Math.max(0, rg.life);
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        // 晶石碎片
        for (const sh of this.shards) {
            ctx.save();
            ctx.translate(sh.x, sh.y);
            ctx.rotate(sh.rot);
            ctx.globalAlpha = Math.max(0, sh.life);
            ctx.fillStyle = sh.color;
            ctx.beginPath();
            ctx.moveTo(0, -sh.size);
            ctx.lineTo(sh.size * 0.7, 0);
            ctx.lineTo(0, sh.size * 0.8);
            ctx.lineTo(-sh.size * 0.6, 0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        // 真实战斗粒子（drawShotParticle + 通用斩击/穿透切痕轻量绘制）
        for (const pt of this.particles) {
            if (!pt || pt.life <= 0) continue;
            if (pt instanceof Particle || (pt.pos && pt.vel && pt.mode)) {
                drawShotParticle(ctx, pt);
            } else if (pt.pos && Number.isFinite(pt.angle)) {
                ctx.save();
                ctx.translate(pt.pos.x, pt.pos.y);
                ctx.rotate(pt.angle);
                ctx.globalAlpha = Math.max(0, Math.min(1, pt.life || 0.7));
                ctx.strokeStyle = pt.color || '#fca5a5';
                ctx.lineWidth = 2.2;
                const half = Math.max(14, (pt.length || 48) * 0.45);
                ctx.beginPath();
                ctx.moveTo(-half, 0);
                ctx.lineTo(half, 0);
                ctx.stroke();
                ctx.restore();
            }
        }

        // 真实 normalizeDamageFloatDisplay 纯色伤害飘字
        for (const fn of this.floatNums) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, fn.life);
            ctx.font = `900 ${fn.size || 15}px "Microsoft YaHei", sans-serif`;
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 3;
            ctx.strokeText(fn.text, fn.x, fn.y);
            ctx.fillStyle = fn.color;
            ctx.fillText(fn.text, fn.x, fn.y);
            ctx.restore();
        }
    }
}

export function createShowcaseCombatSandbox(game, options = {}) {
    return new ShowcaseCombatSandbox(game, options);
}

export function openBulletShowcaseCeremony(game, recipes = [], {
    primaryActionLabel = '进入下一步',
    onPrimaryAction = null,
    onDismiss = null,
} = {}) {
    if (typeof document === 'undefined' || !Array.isArray(recipes) || recipes.length === 0) {
        onDismiss?.();
        return false;
    }
    document.getElementById('bullet-showcase-overlay')?.remove();

    let activeIdx = 0;
    const root = document.createElement('div');
    root.id = 'bullet-showcase-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '子弹炼成实弹预演');

    // G3 门禁：阻断全部指针/鼠标/触控冒泡
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopLeak, { passive: true });
    });

    root.innerHTML = `
        <div class="bs-shell" data-bs-stage>
            <canvas id="bullet-showcase-canvas"></canvas>
            <div class="bs-swipe-toast" data-bs-swipe-toast aria-live="polite"></div>
            <div class="bs-top-banner">
                <div class="bs-top-badge">✦ 炼成实弹预演</div>
                <div class="bs-swipe-hint" data-bs-swipe-hint></div>
                <button type="button" class="pf-mini-btn bs-detail-btn" data-bs-close>工坊详情</button>
            </div>
            <div class="bs-bottom-dock">
                <div class="bs-cards-row ${recipes.length > 3 ? 'is-scrollable' : ''}" data-bs-cards></div>
                <button type="button" class="pf-btn-primary bs-go-btn" data-bs-go></button>
            </div>
        </div>
    `;

    const shellEl = root.querySelector('[data-bs-stage]');
    const canvas = root.querySelector('#bullet-showcase-canvas');
    const swipeHintEl = root.querySelector('[data-bs-swipe-hint]');
    const swipeToastEl = root.querySelector('[data-bs-swipe-toast]');
    const cardsEl = root.querySelector('[data-bs-cards]');
    const closeBtn = root.querySelector('[data-bs-close]');
    const goBtn = root.querySelector('[data-bs-go]');
    // 兼容旧工坊传入的带剑图标文案，保留实际的下一步动作名。
    goBtn.textContent = String(primaryActionLabel).replace(/^\u2694\uFE0F?\s*/, '');

    const sandbox = createShowcaseCombatSandbox(game, { width: 375, height: 667 });
    sandbox.setSlotRecipes(recipes);
    let rafId = null;
    let lastTs = 0;
    let fireCooldown = 0.36;
    let toastTimer = null;

    const syncModuleGeometry = () => {
        if (!canvas || !cardsEl) return;
        const canvasRect = canvas.getBoundingClientRect?.();
        if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) return;
        const cardsRect = cardsEl.getBoundingClientRect?.();
        if (cardsRect && cardsRect.top > 120) {
            sandbox.setModuleDockTopY(cardsRect.top - canvasRect.top - 4);
        }
        const slotEntries = [];
        let activeCenterX = null;
        cardsEl.querySelectorAll('[data-bs-card-idx]').forEach((cardNode) => {
            const rect = cardNode.getBoundingClientRect?.();
            if (!rect || rect.width <= 0) return;
            const cx = (rect.left + rect.width * 0.5) - canvasRect.left;
            const cIdx = Number(cardNode.dataset.bsCardIdx) || 0;
            slotEntries.push({ idx: cIdx, cx });
            if (cIdx === activeIdx) activeCenterX = cx;
        });
        if (slotEntries.length > 0) sandbox.setModuleSlotCenters(slotEntries);
        sandbox.setActiveModuleAnchor(activeIdx, recipes.length, activeCenterX);
    };
    cardsEl?.addEventListener('scroll', syncModuleGeometry, { passive: true });

    const showSwipeFeedback = (dir) => {
        if (!swipeToastEl) return;
        const label = dir === 'left'
            ? `弹 ${activeIdx + 1} / ${recipes.length} →`
            : dir === 'right'
                ? `← 弹 ${activeIdx + 1} / ${recipes.length}`
                : `试射 · 弹 ${activeIdx + 1}`;
        swipeToastEl.textContent = label;
        swipeToastEl.classList.remove('is-show', 'is-dir-left', 'is-dir-right');
        void swipeToastEl.offsetWidth;
        swipeToastEl.classList.add('is-show');
        if (dir === 'left') swipeToastEl.classList.add('is-dir-left');
        if (dir === 'right') swipeToastEl.classList.add('is-dir-right');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            swipeToastEl.classList.remove('is-show');
        }, 520);
    };

    const switchActiveBullet = (nextIdx, swipeDir = '') => {
        const len = recipes.length;
        if (len <= 0) return;
        const normalized = ((nextIdx % len) + len) % len;
        const changed = normalized !== activeIdx;
        activeIdx = normalized;
        sandbox.clearActiveVolley();
        sandbox.resetTargets(recipes[activeIdx] || recipes[0]);
        renderHud();
        syncModuleGeometry();
        sandbox.triggerTurretExtend(activeIdx, recipes.length, sandbox.moduleAnchorX);
        audio.playTone?.(420 + activeIdx * 75, 'triangle', 0.08, 0.14);
        fireCooldown = 0.28;
        if (changed || swipeDir) showSwipeFeedback(swipeDir);
    };

    const renderHud = () => {
        if (swipeHintEl) {
            swipeHintEl.textContent = recipes.length > 1
                ? `点按试射 · 滑动切弹 ${activeIdx + 1}/${recipes.length}`
                : '点按舞台定向试射';
        }
        if (cardsEl) {
            const colCount = Math.max(1, Math.min(3, recipes.length));
            if (recipes.length <= 3) {
                cardsEl.style.gridTemplateColumns = `repeat(${colCount}, minmax(0, 1fr))`;
            } else {
                cardsEl.style.gridTemplateColumns = '';
            }
            cardsEl.innerHTML = recipes.map((recipe, idx) => {
                const isActive = idx === activeIdx;
                const tier = resolveMarbleTier(recipe);
                return renderBulletCardHtml(recipe, {
                    index: idx,
                    compact: true,
                    round: game?.round,
                    role: isActive ? 'chamber' : '',
                    selected: isActive,
                    showInfoBtn: true,
                    infoBtnAttrs: `data-bs-info-idx="${idx}"`,
                    badgeText: isActive ? '试射中' : `弹${idx + 1}`,
                    tokenSize: 36,
                    dataAttrs: `data-bs-card-idx="${idx}" data-marble-tier="${tier}"`,
                });
            }).join('');

            cardsEl.querySelectorAll('[data-bs-info-idx]').forEach(infoBtn => {
                infoBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const idx = Number(infoBtn.dataset.bsInfoIdx) || 0;
                    if (recipes[idx]) openBulletAnatomyModal(game, recipes[idx]);
                });
            });

            cardsEl.querySelectorAll('[data-bs-card-idx]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    if (e.target && e.target.closest && e.target.closest('[data-vbc-info-btn]')) return;
                    e.stopPropagation();
                    const idx = Number(btn.dataset.bsCardIdx) || 0;
                    if (idx === activeIdx) {
                        // 再次点击当前高亮卡可重新触发一轮试射，点右上「详」即可查看精确属性
                        sandbox.clearActiveVolley();
                        fireCooldown = 0.06;
                    } else {
                        switchActiveBullet(idx);
                    }
                });
            });

            const activeCard = cardsEl.querySelector(`[data-bs-card-idx="${activeIdx}"]`);
            if (recipes.length > 3 && activeCard && typeof activeCard.scrollIntoView === 'function') {
                activeCard.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            }
        }
    };

    // 全舞台水平触控/指针滑动切弹（水平拖动 >= 38px 切换上一枚/下一枚）
    let swipeStart = null;
    let lastPointerSwipeAt = 0;
    let dragged = false;

    const isSwipeExemptTarget = (target) => !!(target && target.closest && target.closest('[data-bs-close], [data-bs-go], [data-vbc-info-btn], .bs-cards-row.is-scrollable'));

    const handleSwipeStart = (x, y, target, isPointer) => {
        if (isSwipeExemptTarget(target)) return;
        dragged = false;
        swipeStart = { x, y, isPointer, time: Date.now() };
    };

    const handleSwipeEnd = (x, y, isPointer) => {
        if (!swipeStart) return;
        if (!isPointer && Date.now() - lastPointerSwipeAt < 250) {
            swipeStart = null;
            return;
        }
        const dx = x - swipeStart.x;
        const dy = y - swipeStart.y;
        swipeStart = null;
        dragged = Math.hypot(dx, dy) > 10;
        if (recipes.length > 1 && Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.15) {
            if (isPointer) lastPointerSwipeAt = Date.now();
            if (dx < 0) switchActiveBullet(activeIdx + 1, 'left');
            else switchActiveBullet(activeIdx - 1, 'right');
        }
    };

    // 只消费画布点击，滑动切弹产生的尾随 click 不再触发第二次发射。
    canvas.addEventListener('click', event => {
        event.stopPropagation();
        if (dragged) return;
        const bounds = canvas.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const point = {
            x: (event.clientX - bounds.left) * sandbox.width / bounds.width,
            y: (event.clientY - bounds.top) * sandbox.stageHeight / bounds.height,
        };
        if (Math.hypot(point.x - sandbox.turretX, point.y - sandbox.turretY) < 1) return;
        sandbox.clearActiveVolley();
        sandbox.fireRecipe(recipes[activeIdx], null, point);
        fireCooldown = 0.42;
    });
    canvas.style.cursor = 'crosshair';

    if (shellEl) {
        shellEl.addEventListener('pointerdown', (e) => {
            handleSwipeStart(e.clientX, e.clientY, e.target, true);
        }, { passive: true });
        shellEl.addEventListener('pointerup', (e) => {
            handleSwipeEnd(e.clientX, e.clientY, true);
        }, { passive: true });
        shellEl.addEventListener('pointercancel', () => { swipeStart = null; }, { passive: true });

        shellEl.addEventListener('touchstart', (e) => {
            if (swipeStart?.isPointer) return;
            const touch = e.changedTouches?.[0];
            if (touch) handleSwipeStart(touch.clientX, touch.clientY, e.target, false);
        }, { passive: true });
        shellEl.addEventListener('touchend', (e) => {
            if (swipeStart?.isPointer) return;
            const touch = e.changedTouches?.[0];
            if (touch) handleSwipeEnd(touch.clientX, touch.clientY, false);
        }, { passive: true });
    }

    const closeAll = (runPrimary) => {
        if (rafId) cancelAnimationFrame(rafId);
        if (toastTimer) clearTimeout(toastTimer);
        sandbox.dispose();
        root.style.opacity = '0';
        root.style.transition = 'opacity 70ms ease';
        setTimeout(() => {
            root.remove();
            if (runPrimary && typeof onPrimaryAction === 'function') onPrimaryAction();
            else onDismiss?.();
        }, 80);
    };

    closeBtn?.addEventListener('click', (e) => { e.stopPropagation(); closeAll(false); });
    goBtn?.addEventListener('click', (e) => { e.stopPropagation(); closeAll(true); });

    const draw = (ts) => {
        const rawDt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;
        const frameScale = rawDt * 60;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(260, Math.round(canvas.clientWidth || 375));
        const H = Math.max(300, Math.round(canvas.clientHeight || 667));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }
        sandbox.resize(W, H);
        syncModuleGeometry();

        const activeRecipe = recipes[activeIdx] || recipes[0];
        if (sandbox.isIdle && sandbox.turretExtendProgress >= 0.88) {
            fireCooldown -= rawDt;
            if (fireCooldown <= 0) {
                sandbox.fireRecipe(activeRecipe);
                fireCooldown = 0.42;
            }
        }

        sandbox.step(frameScale, rawDt);

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);
        sandbox.render(ctx, ts, activeRecipe);
        ctx.restore();

        rafId = requestAnimationFrame(draw);
    };

    // 丝滑衔接进入：若由钉板退场切换而来，短暂柔滑淡入并从 1 号弹珠模块伸出炮台
    const fromExit = !!(game && game._showcaseFromPegboardExit);
    if (game && '_showcaseFromPegboardExit' in game) {
        game._showcaseFromPegboardExit = false;
    }
    if (fromExit) {
        root.style.opacity = '0';
        root.style.transition = 'opacity 180ms ease-out';
    }
    document.body.appendChild(root);
    sandbox.resetTargets(recipes[0]);
    renderHud();
    syncModuleGeometry();
    sandbox.turretCurrentX = sandbox.moduleAnchorX;
    sandbox.triggerTurretExtend(0, recipes.length, sandbox.moduleAnchorX);
    if (fromExit) {
        requestAnimationFrame(() => { root.style.opacity = '1'; });
    }
    rafId = requestAnimationFrame(draw);
    return true;
}
