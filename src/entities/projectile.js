/**
 * projectile.js - 子弹（弹珠）实体类
 * 
 * 职责：
 * - Projectile 类定义（包含完整的物理更新、碰撞检测、视觉渲染）
 * - 子弹的弹跳、穿透、各属性特效逻辑
 * - 子弹与敌人的碰撞检测和伤害触发
 * 
 * 依赖：
 * - CONFIG（来自 config.js）
 * - Vec2（来自 utils/math_utils.js）
 * - Particle、SlashEffect（来自 effects/particles.js）
 * - audio（来自 entities.js 的音频注入代理）
 * 
 * 注意：Projectile 使用 Enemy 作为参数类型，但不直接 import Enemy
 * （通过 game.combat_damageEnemy 间接交互，避免循环依赖）
 * 
 * 重构历史：
 * - Task 2.2: 从 entities.js 中提取
 */
import { hasRelic, explosionMult, frozenHitMult } from '../relic_passives.js';
import { CONFIG } from '../config.js';
import { Vec2 } from '../utils/math_utils.js';
import { Particle, SlashEffect } from '../effects/particles.js';
import { isPixelArtMode } from '../render/art_mode.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { pxDrawProjectile } from '../pixel/launcher_render.js';
import { sb as _sb } from '../utils/perf.js';
import { pixiIsActive, pixiAcquireParticleSprite, pixiReleaseParticleSprite, pixiCssColor, pixiGetEffectTexture, pixiGetEffectContainer } from '../render/pixi_bridge.js';
import { evaluateProjectileFate } from '../combat/trajectory_guard.js';
import { nextProjectileEntityId, projectileImpactBaseDamage } from '../combat/projectile_recipe.js';
import {
    PHYSICAL_ATTR_CAPS,
    computeAttrScalingProfile,
    computeProjectileSizeProfile,
} from '../combat/attribute_scaling.js';

// audio 代理由 entities.js 注入，通过模块级变量共享
let _audioProvider = null;
export function setProjectileAudioProvider(provider) {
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

import { circleEnemyContact, traceEnemyContact } from '../combat/collision_shapes.js';

class Projectile {
    constructor(x, y, vel, config, isCopy = false, shotId = null, isLast = false, combatHost = null) {
        this.combatHost = combatHost;
        const relicOwner = combatHost ?? globalThis.game;
        if (config._kitPellet) {
            isCopy = true;
            config.isScatterChild = true;
        }
        const random = combatHost?.combatRandom || Math.random;
        this.pos = new Vec2(x, y);
        this.vel = new Vec2(vel.x, vel.y); // 创建vel的副本，避免共享引用
        this.config = config;
        this.launchDamage = config.damage || 0;
        this.slotIndex = config.slotIndex;
        this.id = nextProjectileEntityId('projectile');
        this.shotId = shotId;
        // === [v15.4 · 05 §A.3/§A.5] 出膛快照（乘区在出膛瞬间冻结，一把子弹只有一个） ===
        // cbl = { pin, cat, od, depth }；damageMeta 是唯一契约（取代 _skillOrigin / alreadyCompounded）
        this.cbl = Projectile.buildCblSnapshot(config, isCopy, combatHost);
        this.damageMeta = Projectile.buildDamageMeta(config, this.cbl, shotId);
        // 灌注（弹射洞灌注 / infusion_<element>）：命中时由 combat_applyProjectileInfusion 读取
        this.infusion = (config && config.infusion) || null;
        this.isLast = isLast;
        // [Ver 17.1] 百层物理上限：穿透封顶 10 / 弹跳封顶 14（超额层数浓缩为伤害，不再无限叠层）
        this.attrScaling = Projectile.resolveAttrScaling(config);
        this.maxPierces = this.attrScaling.pierce.effectivePierces;
        this.maxBounces = this.attrScaling.bounce.effectiveBounces;
        // @perf-impact: extend the existing projectile's durability, not the number of trail emitters.
        if (this.maxPierces > 0 && hasRelic(relicOwner, 'tactical_kit_pierce')) this.maxPierces++;
        if (this.maxBounces > 0 && hasRelic(relicOwner, 'surge_bounce')) this.maxBounces += 2;
        this._pierceEscalationPerHit = this.attrScaling.pierce.escalationPerHit;
        this._bounceMomentumPerBounce = this.attrScaling.bounce.momentumPerBounce;
        this._pierceEscalationMult = 1;
        this._bounceMomentumMult = 1;
        this._pierceStacks = 0;
        this._bounceStacks = 0;
        const params = Projectile.calculateVisualParams(config, isCopy);
        this.radius = params.radius;
        this.visualRadius = Number.isFinite(params.visualRadius) ? params.visualRadius : params.radius;
        this.intensity = params.intensity;
        this.masteryTier = params.masteryTier || 0;
        this.active = true;
        this.isCopy = isCopy;
        this.bouncesLeft = this.maxBounces;
        this.piercesLeft = this.maxPierces;
        this.hasAreaDamage = config.damage > 0;
        this.maxDurability = (this.maxBounces + this.maxPierces) || 1;
        this.hitCooldowns = new Map();
        
        // [词条 Hook] 动能衰变 (kinetic_decay)
        this._kineticDecayCurrentBonus = config._kineticDecayBonus || 0;

        // [新属性] venom / overcharge / echo（激光/超载/回响为单层特殊属性，严格 0 | 1）
        this.venom = config.venom || 0;
        this.overcharge = (Number(config.overcharge) || 0) > 0 ? 1 : 0;
        this.echo = (Number(config.echo) || 0) > 0 ? 1 : 0;
        // 回响镜像计数：每弹上限 3 次镜像，且镜像不继承 echo
        this._echoMirrorCount = 0;
        this._echoMirrorCap = Number(PHYSICAL_ATTR_CAPS?.echoTriggersPerShot) || 3;
        // 超载充能计数（穿透 +3，弹跳 +1）
        this._chargeCount = 0;
        // scatter 副弹继承比例（默认 1.0，spawn_system 派生时按需设置 0.5）
        this._scatterInheritRatio = (typeof config._scatterInheritRatio === 'number') ? config._scatterInheritRatio : 1.0;
        // 防止 echo 子弹无限链式触发
        this._isEchoChild = config._isEchoChild || false;
        
        // [词条 Hook] 回响射击 (echo_shot)
        this._echoShotFired = config._echoShotFired || false;
        this.rotation = 0;
        this.windBladeAngle = 0; // 风属性环绕风刃的旋转角度
        this.lifeTime = 60 * 30; // [修改] 加倍子弹生命时间 (从15秒增加到30秒)
        // 回响子弹寿命限制为 1 秒，避免镜像反方向子弹长时间留存
        if (this._isEchoChild) this.lifeTime = 60;
        this.chainHistory = [];
        this.trail = [{ x, y }];
        // @perf-impact: 低层只留两段尾迹，形态特效不延长历史记录，仍受 pixelTrailSteps 限制。
        this.tierStat = params.primaryStacks;
        this.maxTrailLength = this.tierStat < 10 ? 2 : 3 + Math.floor(this.tierStat / 10);
        this._bulletGlowHitFlash = 0;   // [Bullet Glow V2] 命中闪光帧计数器
        this._bulletGlowSprite = null;  // [Bullet Glow V2] 弹道光照精灵
        this._trailV2Sprites = null;    // [Trail V2] GPU 拖尾精灵数组
        this.deformation = { x: 1, y: 1 };
        this.targetDeformation = { x: 1, y: 1 }; 
        this.elasticity = 0.2;
        this.crackSeed = [];
        this.lastHitEnemy = null;
        // [v10.1/v11.1] 弹道可达性判定与长循环自动加速状态
        this._wallBouncesSinceHit = 0;
        this._noHitFrames = 0;
        this._fateCheckCooldown = 4;
        this._autoBoostScale = 1.0;
        this._autoBoostRemainder = 0;
        this._isAutoAccelerated = false;
        // [Ver 13.1] 疾风 / 飞剑 / 集束星雨精炼弹道计数与状态
        this._windAnchorsDropped = 0;
        this._windBounceCounter = 0;
        this._windFirstHitDropped = false;
        this._swordFirstHitTriggered = false;
        this._swordWallSpawnedCount = 0;
        this._isClusterChild = !!(config && config._isClusterChild);
        this._clusterSplitDone = false;
        this._clusterHomingUsedRad = 0;
        this._clusterHomingSignedRad = 0;
        for(let i=0; i<3; i++) {
            this.crackSeed.push({
                angle: random() * Math.PI * 2,
                len: 0.3 + random() * 0.4,
                jagged: (random() - 0.5) * 0.5
            });
        }
        // [Ver 13.1] 集束星雨 Ⅲ 阶：主弹发射时调度延迟陨星砸击（combat_system 按 shotId 去重）
        if (this._getRefineRank('cluster') >= 3 && !this.isCopy && !this._isClusterChild && !this._isEchoChild) {
            const gRef = combatHost ?? (typeof globalThis !== 'undefined' ? globalThis.game : null);
            if (gRef && typeof gRef.combat_refine_scheduleClusterMeteor === 'function') {
                gRef.combat_refine_scheduleClusterMeteor(config, shotId);
            }
        }
    }

    /**
     * [Ver 13.1] 读取配方中指定超凡形态的精炼阶位（0 / 1 / 2 / 3）。
     */
    _getRefineRank(formKey) {
        const rank = Number(this.config?._refine?.forms?.[formKey]?.rank);
        return Number.isFinite(rank) && rank > 0 ? Math.min(3, Math.floor(rank)) : 0;
    }

    /**
     * [Ver 14.1] 统一读取子弹有效风等级（整合原生 `config.wind` 与精炼 `_refine.forms.wind`）。
     */
    _getEffectiveWindRank() {
        const refined = this._getRefineRank('wind');
        const nativeWind = this.config?.wind === true ? 1 : (Number(this.config?.wind) || 0);
        return Math.max(refined, nativeWind > 0 ? Math.floor(nativeWind) : 0);
    }

    /**
     * [Ver 14.1] 统一读取子弹有效飞剑等级（整合原生 `config.flying_sword`/`type='flying_sword'` 与精炼 `_refine.forms.sword`）。
     */
    _getEffectiveSwordRank() {
        const refined = this._getRefineRank('sword');
        const nativeSword = Math.max(
            Number(this.config?.flying_sword) || 0,
            this.config?.type === 'flying_sword' ? 1 : 0
        );
        return Math.max(refined, nativeSword > 0 ? Math.floor(nativeSword) : 0);
    }

    /**
     * [Ver 14.1] 判断该子弹是否承载飞剑母剑核心机制（原生飞剑或非复制主弹的精炼飞剑）。
     */
    _isFlyingSwordCarrier() {
        if (this.config?.flying_sword || this.config?.type === 'flying_sword') return true;
        return this._getRefineRank('sword') >= 1 && !this.isCopy && !this._isClusterChild && !this._isEchoChild;
    }

    /**
     * [Ver 14.1] 疾风 / 风弹核心落锚控制（完整找回每跳落锚 → 4 锚蝴蝶双三角 / 风道 / 风暴核 / 大飓风）：
     *   - Ⅰ 阶：每跳必落锚（碰敌或碰墙），单发上限 4 锚（anchorCap=4），绝不在 1 阶 instantPop 抹掉风锚；
     *   - Ⅱ 阶：每跳必落锚，单发上限 5 锚（anchorCap=4），成阵叠加网格安全聚怪 + 30% 减速；
     *   - Ⅲ 阶：每跳必落锚，单发上限 6 锚（anchorCap=6），直达 6 锚超级飓风终阵；
     *   - 移除旧版 `this.isLast` 苛刻限制，允许非分裂主弹稳定落锚织阵。
     */
    _tryDropRefinedWindAnchor(game, reason = 'bounce') {
        const refinedWindRank = this._getRefineRank('wind');
        const effectiveRank = this._getEffectiveWindRank();
        if (effectiveRank <= 0) return false;
        if (this.isCopy || this._isClusterChild || this._isEchoChild) return false;
        if (!game || typeof game.combat_wind_addAnchor !== 'function') return false;

        // 单发落锚上限：Lv1=4 / Lv2=5 / Lv3=6，保证 1 阶疾风单发弹射 4 次也能稳定凑满 4 锚织出完整风法阵
        const maxPerShot = effectiveRank >= 3 ? 6 : (effectiveRank === 2 ? 5 : 4);
        if (this._windAnchorsDropped >= maxPerShot) return false;

        // 统一在每次有效碰敌反弹、碰墙反弹或末击时落锚，避免同帧首击与反弹在同一点重复落双锚
        if (reason === 'first_hit') return false;

        this._windBounceCounter += 1;
        this._windAnchorsDropped += 1;
        const opts = refinedWindRank > 0
            ? (refinedWindRank >= 3
                ? { refineRank: 3, anchorCap: 6, shotId: this.shotId }
                : { refineRank: refinedWindRank, anchorCap: 4, shotId: this.shotId })
            : { refineRank: 0, anchorCap: 4, shotId: this.shotId };
        game.combat_wind_addAnchor(this.pos.x, this.pos.y, this.config.damage, this.config, opts);
        return true;
    }

    /**
     * [Ver 14.1] 飞剑母剑召唤子剑辅助（受全局 60 把安全上限保护）：
     *   - 穿透路径调用时联结母剑 (`mother = this`)，随母剑牵引并在每次命中响应 `combat_flyingSword_assignTarget` 群剑集火；
     *   - 独立/非穿透兜底调用时召唤自动索敌子剑，兼容 V13.1 既有单测契约。
     */
    _spawnMotherLinkedSonSword(enemy, game, random, { autoHunt = false, attachMother = true } = {}) {
        if (!game || typeof game.combat_flyingSword_addSon !== 'function') return null;
        const maxSonCap = 60;
        if (Array.isArray(game.sonSwords) && game.sonSwords.length >= maxSonCap) return null;

        const swordRank = this._getRefineRank('sword');
        const effectiveLevel = Math.max(1, this.config.level || 1, swordRank, Number(this.config.flying_sword) || 0);
        const spawnX = (enemy?.pos?.x ?? this.pos.x) + (random() - 0.5) * 20;
        const spawnY = (enemy?.pos?.y ?? this.pos.y) + (random() - 0.5) * 20;

        let sonCfg = this.config;
        if (swordRank > 0 && !this.config.flying_sword && this.config.type !== 'flying_sword') {
            const dmgScale = swordRank >= 3 ? 0.85 : (swordRank === 2 ? 0.75 : 0.65);
            sonCfg = {
                ...this.config,
                damage: Math.max(1, Math.min(12, Math.round((this.config.damage || 1) * dmgScale))),
                level: effectiveLevel,
                multicast: Math.min(3, Math.max(0, Math.floor(Number(this.config.multicast) || 0))),
                scatter: 0,
                _isRefinedSonSword: true,
                _damageTypeOverride: 'flying_sword',
                _sourceTypeOverride: 'flying_sword',
            };
        }

        const prevLen = Array.isArray(game.sonSwords) ? game.sonSwords.length : 0;
        const motherRef = attachMother ? this : null;
        const returned = game.combat_flyingSword_addSon(spawnX, spawnY, motherRef, effectiveLevel, sonCfg, 0);
        const spawned = returned || (Array.isArray(game.sonSwords) && game.sonSwords.length > prevLen
            ? game.sonSwords[game.sonSwords.length - 1]
            : null);
        if (spawned) {
            if (autoHunt) {
                spawned.isAutoHunting = true;
                if (typeof spawned.searchTimer === 'number') spawned.searchTimer = 0;
            }
            if (!attachMother) {
                spawned.mother = null;
                if (typeof spawned.startDelay === 'number') spawned.startDelay = 0;
            }
        }
        return spawned;
    }

    /**
     * [Ver 13.1 + Ver 14.1] 飞剑精炼命中钩子：
     *   - 每次命中叠加剑痕并结算剑痕斩击 / Ⅲ 阶 3 剑痕「万剑归宗」齐射 (`combat_refine_onSwordPierce`)；
     *   - 穿透路径由 `_handleCollision` 每穿必唤联结母剑的子剑 + 范围剑气斩；若本次非穿透（或直接单测调用）且尚未生剑，则兜底唤 1 把自动索敌子剑。
     */
    _triggerRefinedSwordOnHit(enemy, game, random, opts = {}) {
        const swordRank = this._getRefineRank('sword');
        if (swordRank < 1 || !game || this.isCopy || this._isClusterChild || this._isEchoChild) return;

        const willSpawnOnPierce = !!(opts && opts.willSpawnOnPierce);
        if (!willSpawnOnPierce && !this._swordFirstHitTriggered) {
            this._swordFirstHitTriggered = true;
            this._spawnMotherLinkedSonSword(enemy, game, random, {
                autoHunt: true,
                attachMother: false,
            });
        }

        if (typeof game.combat_refine_onSwordPierce === 'function') {
            game.combat_refine_onSwordPierce(enemy, this, swordRank);
        }
    }

    /**
     * [Ver 13.1] 飞剑 Ⅱ 阶及以上穿透轨迹生成 1.2s 驻留剑墙
     */
    _triggerRefinedSwordWallOnPierce(enemy, game) {
        const swordRank = this._getRefineRank('sword');
        if (swordRank < 2 || !game || this.isCopy || this._isClusterChild || this._isEchoChild) return;
        if (typeof game.combat_refine_spawnSwordWall !== 'function') return;
        if (this._swordWallSpawnedCount >= 3) return;

        const speed = this.vel ? this.vel.mag() : 0;
        const dx = speed > 0.01 ? (this.vel.x / speed) : 0;
        const dy = speed > 0.01 ? (this.vel.y / speed) : -1;
        const halfLen = Math.max(48, (enemy?.width || 48) * 1.15);
        const cx = enemy?.pos?.x ?? this.pos.x;
        const cy = enemy?.pos?.y ?? this.pos.y;
        const wallDmg = Math.max(1, Math.min(12, Math.round(this.config.damage || 1)));

        this._swordWallSpawnedCount += 1;
        game.combat_refine_spawnSwordWall(
            cx - dx * halfLen,
            cy - dy * halfLen,
            cx + dx * halfLen,
            cy + dy * halfLen,
            wallDmg,
            this.shotId
        );
    }

    /**
     * [Ver 13.1] 集束星雨 Ⅰ 阶：非子破片首次命中时向后排 ±26° 扇形额外迸裂 2 枚高能子破片（绝不递归分裂）
     */
    _triggerRefinedClusterSplit(enemy, game, spawnCallback) {
        const clusterRank = this._getRefineRank('cluster');
        if (clusterRank < 1 || this._isClusterChild || this._clusterSplitDone || this._isEchoChild) return;
        this._clusterSplitDone = true;

        const speed = Math.max(6, this.vel ? this.vel.mag() : 10);
        const baseAngle = Math.atan2(this.vel.y, this.vel.x);
        const spreadRad = 26 * Math.PI / 180;
        const childDmg = Math.max(1, Math.round((this.config.damage || 1) * 0.55));
        const maxProjectiles = 160;
        const childBaseCfg = {
            ...this.config,
            damage: childDmg,
            scatter: 0,
            multicast: 0,
            bounce: 0,
            pierce: 0,
            nestedPayload: null,
            chainPayload: null,
            isScatterChild: true,
            _isClusterChild: true,
            _echoShotChance: 0,
        };

        for (const sign of [-1, 1]) {
            if (game && Array.isArray(game.projectiles) && game.projectiles.length >= maxProjectiles) break;
            const ang = baseAngle + sign * spreadRad;
            const childVel = new Vec2(Math.cos(ang) * speed, Math.sin(ang) * speed);
            const childCfg = { ...childBaseCfg };
            const child = new Projectile(this.pos.x, this.pos.y, childVel, childCfg, true, this.shotId, false, this.combatHost);
            if (enemy) {
                child.hitCooldowns.set(enemy, Math.max(8, CONFIG.gameplay.hitCooldowns || 8));
            }
            if (game && Array.isArray(game.projectiles)) {
                game.projectiles.push(child);
                if (this.shotId != null && game.shotDamageMap?.has?.(this.shotId)) {
                    const st = game.shotDamageMap.get(this.shotId);
                    if (st) st.projectileCount = (st.projectileCount || 0) + 1;
                }
            } else if (typeof spawnCallback === 'function') {
                spawnCallback({ x: this.pos.x, y: this.pos.y, vel: childVel, config: childCfg });
            }
        }
    }

    /**
     * [Ver 13.1] 集束星雨 Ⅱ 阶：散射/破片弹体每帧向最近存活敌军温和磁吸转向（累计偏角硬上限 ±12°，防转圈死循环）
     */
    _applyClusterMagneticHoming(activeEnemies, timeScale) {
        const clusterRank = this._getRefineRank('cluster');
        if (clusterRank < 2) return;
        const isScatterOrFrag = this._isClusterChild || !!this.config.isScatterChild || this.isCopy || (this.config.scatter || 0) > 0;
        if (!isScatterOrFrag) return;
        if (!this.vel || this.vel.mag() <= 0.1 || !Array.isArray(activeEnemies) || activeEnemies.length === 0) return;

        const maxTotalRad = 12 * Math.PI / 180;
        const remainingBudget = maxTotalRad - (this._clusterHomingUsedRad || 0);
        if (remainingBudget <= 1e-5) return;

        let nearest = null;
        let bestDistSq = Infinity;
        for (const e of activeEnemies) {
            if (!e || !e.active || this.hitCooldowns.has(e)) continue;
            const dx = e.pos.x - this.pos.x;
            const dy = e.pos.y - this.pos.y;
            const dSq = dx * dx + dy * dy;
            if (dSq > 1 && dSq < bestDistSq) {
                bestDistSq = dSq;
                nearest = e;
            }
        }
        if (!nearest) return;

        const curAngle = Math.atan2(this.vel.y, this.vel.x);
        const targetAngle = Math.atan2(nearest.pos.y - this.pos.y, nearest.pos.x - this.pos.x);
        const diff = Math.atan2(Math.sin(targetAngle - curAngle), Math.cos(targetAngle - curAngle));
        if (Math.abs(diff) > Math.PI * 0.75) return; // 仅朝前方半域温和吸附，绝不掉头绕圈

        const maxStep = (1.5 * Math.PI / 180) * Math.max(0.2, Math.min(2, timeScale || 1));
        const clampedStep = Math.max(-maxStep, Math.min(maxStep, diff));
        const appliedStep = Math.sign(clampedStep) * Math.min(Math.abs(clampedStep), remainingBudget);
        if (Math.abs(appliedStep) <= 1e-6) return;

        const cos = Math.cos(appliedStep);
        const sin = Math.sin(appliedStep);
        const vx = this.vel.x;
        const vy = this.vel.y;
        this.vel.x = vx * cos - vy * sin;
        this.vel.y = vx * sin + vy * cos;
        this._clusterHomingUsedRad = (this._clusterHomingUsedRad || 0) + Math.abs(appliedStep);
        this._clusterHomingSignedRad = (this._clusterHomingSignedRad || 0) + appliedStep;
    }

    /**
     * [v15.4 · 05 §A.3] 构造/继承出膛快照。
     * 优先级：显式 `config.cbl`（复制弹继承）→ 宿主实时值快照。
     * 快照字段语义（与 03_combat_1m_calc.mjs 一致）：
     *   pin = U_pin（game.pinboardResonanceSnapshot）
     *   cat = U_cat（game.skillCatalystMult，T0/T1 恒 1）
     *   od  = U_od = 1 + 0.35 × min(12, game.crystalResonance)
     *   depth = 本回合深度（gateStartDepth 之前全层恒 1）
     */
    static buildCblSnapshot(config, isCopy = false, combatHost = null) {
        const positive = (value, fallback) => {
            const n = Number(value);
            return Number.isFinite(n) && n > 0 ? n : fallback;
        };
        const host = combatHost
            ?? (typeof globalThis !== 'undefined' ? globalThis.game : null)
            ?? null;
        const depthRaw = host ? (host.round ?? host.currentRound ?? host.stageRound) : null;
        const depth = Math.max(1, Math.floor(positive(depthRaw, 1)));
        const explicit = (config && (config.cbl || config._cblSnapshot)) || null;
        if (explicit && typeof explicit === 'object') {
            return {
                pin: Math.max(1, positive(explicit.pin, 1)),
                cat: Math.max(1, positive(explicit.cat, 1)),
                od: Math.max(1, positive(explicit.od, 1)),
                depth: Math.max(1, Math.floor(positive(explicit.depth, depth))),
            };
        }
        const resonance = Math.max(0, Number(host && host.crystalResonance) || 0);
        return {
            pin: Math.max(1, positive(host && host.pinboardResonanceSnapshot, 1)),
            cat: Math.max(1, positive(host && host.skillCatalystMult, 1)),
            od: Math.max(1, 1 + 0.35 * Math.min(12, resonance)),
            depth,
        };
    }

    /**
     * [v15.4 · 05 §A.5] damageMeta 唯一契约。
     * 默认 origin='bullet'；弹体生成方可覆写（enemyShot / shard / percentHp 等）。
     */
    static buildDamageMeta(config, cbl, shotId = null) {
        const meta = {
            origin: 'bullet',
            compounded: false,
            exemptX: false,
            shotId: shotId ?? null,
            sourceId: null,
            spentOnIntercept: false,
            cbl: cbl || null,
        };
        const raw = (config && (config.damageMeta || config._damageMeta)) || null;
        if (raw && typeof raw === 'object') {
            if (typeof raw.origin === 'string') meta.origin = raw.origin;
            if (raw.compounded === true) meta.compounded = true;
            if (raw.exemptX === true) meta.exemptX = true;
            if (raw.shotId !== undefined && raw.shotId !== null) meta.shotId = raw.shotId;
            if (typeof raw.sourceId === 'string') meta.sourceId = raw.sourceId;
            if (raw.spentOnIntercept === true) meta.spentOnIntercept = true;
            if (raw.cbl && typeof raw.cbl === 'object') meta.cbl = raw.cbl;
        }
        return meta;
    }

    /** 该弹体是否免除敌人碰撞（敌弹/晶弹） */
    isEnemyShot() {
        return !!(this.damageMeta && this.damageMeta.origin === 'enemyShot');
    }

    /**
     * [Ver 17.1] 读取百层物理上限剖面（穿透 10 / 弹跳 14 / 连射 12 / 散射 9 弹）。
     * 任何异常（属性引擎未就位 / 非法配方）都退化为旧口径，绝不抛错。
     */
    static resolveAttrScaling(config) {
        try {
            const profile = computeAttrScalingProfile(config || {});
            if (profile && profile.pierce && profile.bounce && profile.scatter && profile.multicast) {
                return profile;
            }
        } catch (e) { /* 防御性：纯函数永不应抛错，但绝不让它拦住子弹生成 */ }
        const pierce = Math.max(0, Math.floor(Number(config?.pierce) || 0));
        const bounce = Math.max(0, Math.floor(Number(config?.bounce) || 0));
        return {
            pierce: { raw: pierce, effectivePierces: Math.min(10, pierce), overflow: 0, escalationPerHit: 0, decayReduction: 0, damageMult: 1 },
            bounce: { raw: bounce, effectiveBounces: Math.min(14, bounce), overflow: 0, momentumPerBounce: 0, damageMult: 1 },
            scatter: { raw: 0, physicalCopies: 0, fullCopies: 0, halfCopies: 0, overflow: 0, damageMult: 1, fanHalfRad: 0.9075 },
            multicast: { rawExtra: 0, actualTotalShots: 1, actualExtraShots: 0, delayStepFrames: 20, overflow: 0, damageMult: 1 },
            elements: {},
            specials: {},
        };
    }

    /**
     * 弹体尺寸：碰撞半径 = 百层专精剖面（封顶 12.5），视觉半径 = 专精尺寸 × 散射档位（封顶 16）。
     * 散射缩放只由 `_scatterRole` 一处决定，彻底消除旧 `copyScale=0.6` 的二次误缩。
     */
    static calculateVisualParams(config, isCopy) {
        const cfg = config || {};
        const profile = computeProjectileSizeProfile(cfg, { isCopy: !!isCopy });
        let scatterScale = profile.scatterScale;
        if (cfg._scatterRole === 'partial') {
            // [Ver 17.2] partial 副弹尺寸严格按契约：0.56 + 0.34 × partialShare（0.2/0.4/0.6/0.8）
            const share = Number.isFinite(Number(cfg._scatterPartialShare))
                ? Math.max(0, Math.min(1, Number(cfg._scatterPartialShare)))
                : Math.max(0, Math.min(1, Number(cfg._scatterInheritRatio) || 0));
            scatterScale = 0.56 + 0.34 * share;
        }
        const collisionRadius = Math.max(1, profile.collisionRadius * scatterScale);
        const visualRadius = profile.visualRadius * scatterScale;

        return {
            radius: collisionRadius,
            visualRadius,
            intensity: 0.55 + profile.primaryStacks * 0.009,
            primaryStacks: profile.primaryStacks,
            masteryTier: profile?.masteryTier || 0,
            scatterScale,
        };
    }

    update(width, height, enemies, spawnCallback, timeScale) {
        if (!this.active) return;
        // 更新风属性环绕风刃的旋转角度
        if (this.config.wind || this._getRefineRank('wind') > 0) {
            this.windBladeAngle += 0.15 * timeScale;
        }
        if (this.config.pierce > 0) {
            this.rotation = Math.atan2(this.vel.y, this.vel.x);
        } else if (this.config.scatter > 0 || this.config.isScatterChild) {
            this.rotation += (this.isCopy ? 0.08 : 0.11) * timeScale;
        } else {
            this.rotation += 0.1 * timeScale;
        }
        if (this.config.bounce > 0) {
            const speed = this.vel.mag();
            if (speed > 1) {
                const wobble = 1.0 + Math.sin(Date.now() / 100) * 0.1;
                this.targetDeformation = { x: 1/wobble, y: wobble };
            }
        }
        this.deformation.x += (this.targetDeformation.x - this.deformation.x) * this.elasticity * timeScale;
        this.deformation.y += (this.targetDeformation.y - this.deformation.y) * this.elasticity * timeScale;
        const activeEnemies = enemies.filter(e => e.active);
        const gameRef = this.combatHost ?? globalThis.game;
        const guardEnabled = gameRef && !gameRef.isDemo && gameRef.projectileFateGuardEnabled !== false;

        // [v10.1] 空飞快进只重放正常的物理步，不能改变撞墙时子步的截断位置。
        this._fateCheckCooldown -= 1;
        if (guardEnabled && this._fateCheckCooldown <= 0) {
            const combatBounds = gameRef.sys_getCombatBounds?.() ?? { left: 0, right: width };
            const topBound = (gameRef.combatGridTopY != null && gameRef.enemyHeight != null)
                ? (gameRef.combatGridTopY - gameRef.enemyHeight / 2 + this.radius)
                : this.radius;
            const verdict = evaluateProjectileFate(this, {
                left: combatBounds.left + this.radius,
                right: combatBounds.right - this.radius,
                top: topBound,
                bottom: height - this.radius,
                hasBottomWall: !!gameRef.hasCombatWall,
                activeEnemies,
                hasGravityWell: activeEnemies.some(e => e.affixes?.includes('gravityWell')),
                hasOtherContacts: gameRef.crystalTerrains?.some(t => t?.active)
                    || gameRef.enemyProjectiles?.some(s => s?.state === 'flight' || s?.state === 'telegraph')
                    || gameRef.combat_getActiveBetaGolem?.() != null,
            });
            if (verdict.fate === 'hopeless') {
                if (!gameRef.suppressCombatEffects && typeof gameRef.spawn_createParticle === 'function') {
                    for (let k = 0; k < 4; k++) {
                        gameRef.spawn_createParticle(this.pos.x, this.pos.y, '#94a3b8', 'spark');
                    }
                }
                this.destroy(spawnCallback, `hopeless:${verdict.reason}`);
                return;
            }
            if (verdict.fate === 'long_loop') {
                this._isAutoAccelerated = true;
                const extra = Math.floor((verdict.bouncesToHit || 0) / 3) * 0.6 + (this._noHitFrames > 120 ? 0.7 : 0);
                this._autoBoostScale = Math.min(5.0, 2.5 + extra);
            } else if (verdict.reason === 'special_type') {
                this._isAutoAccelerated = false;
                this._autoBoostScale = 1;
            }
            this._fateCheckCooldown = this._isAutoAccelerated ? 8 : 12;
        }

        const flightBudget = guardEnabled && !gameRef.isSlowMotion && this._isAutoAccelerated
            ? this._autoBoostScale + this._autoBoostRemainder
            : 1;
        const flightSteps = Math.floor(flightBudget);
        this._autoBoostRemainder = flightBudget - flightSteps;
        for (let i = 0; i < flightSteps; i++) {
            this._advanceFlight({ width, height, enemies, activeEnemies, spawnCallback, timeScale });
            if (!this.active) return;
            if (!this._isAutoAccelerated) break;
        }

        this.trail.push({ x: this.pos.x, y: this.pos.y });
        if (this.trail.length > this.maxTrailLength + 1) this.trail.shift();
        this._spawnEffect();
    }

    _advanceFlight({ width, height, enemies, activeEnemies, spawnCallback, timeScale }) {
        for (const [enemy, timer] of this.hitCooldowns) {
            if (timer > 0) this.hitCooldowns.set(enemy, timer - timeScale);
            else this.hitCooldowns.delete(enemy);
        }
        this.lifeTime -= timeScale;
        if (this.lifeTime <= 0) { this.destroy(spawnCallback, 'lifetime'); return; }
        this._noHitFrames += timeScale;

        // [V2 gravityWell] 场域类大型敌人：牵引附近子弹，造成可预测的弹道干扰
        // 仅对带速度的常规子弹生效；激光/风刀等无 vel 主体不在此处理。
        if (this.vel && this.vel.mag() > 0.1) {
            const cfgAfx = (typeof CONFIG !== 'undefined' && CONFIG.balance) ? CONFIG.balance.affixes : null;
            if (cfgAfx) {
                for (const e of activeEnemies) {
                    if (!e || !e.active || !e.affixes) continue;
                    const isGravityWell = e.affixes.includes('gravityWell');
                    if (!isGravityWell) continue;
                    const pullR = cfgAfx.gravityWellPullRadius || 220;
                    const dx = e.pos.x - this.pos.x;
                    const dy = e.pos.y - this.pos.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 1 && dist < pullR) {
                        const falloff = 1 - dist / pullR;
                        const pullS = cfgAfx.gravityWellPullStrength || 0.18;
                        const accel = pullS * falloff * timeScale;
                        this.vel.x += (dx / dist) * accel;
                        this.vel.y += (dy / dist) * accel;
                    }
                }
            }
        }

        // [Ver 13.1] 集束星雨 Ⅱ 阶温和磁吸转向（受累计 ±12° 偏角硬上限保护）
        this._applyClusterMagneticHoming(activeEnemies, timeScale);

        const speed = this.vel.mag();
        const safeStep = this.radius * 0.5;
        const steps = Math.ceil(speed * timeScale / safeStep) || 1;
        const stepTime = timeScale / steps;
        const isEnemyShot = this.isEnemyShot();
        const game = this.combatHost ?? globalThis.game;
        const golem = isEnemyShot ? null : game?.combat_getActiveBetaGolem?.();

        for (let s = 0; s < steps; s++) {
            const start = this.pos;
            this._applyMove(this.vel.mult(stepTime), width, height, spawnCallback);
            if (!this.active) return;
            const end = this.pos;
            const delta = end.sub(start), distance = delta.mag();
            const dir = distance > 0 ? delta.mult(1 / distance) : null;
            const contacts = [];
            // [v15.4 · 03 §A.1] 敌弹（晶弹）不与敌人/钉子碰撞，只与玩家弹、激光、防线交互
            for (const enemy of (isEnemyShot ? [] : activeEnemies)) {
                if (!enemy.active || this.hitCooldowns.has(enemy)) continue;
                const hit = dir ? traceEnemyContact(enemy, start, dir, distance, this.radius, true)
                    : circleEnemyContact(enemy, end, this.radius);
                if (hit) contacts.push({enemy, hit});
            }
            if (golem?.active && dir?.y < 0 && !this.hitCooldowns.has(golem)) {
                const hit = traceEnemyContact(golem, start, dir, distance, this.radius, true);
                if (hit?.normal.y > 0.5) contacts.push({ enemy: golem, hit });
            }
            if (contacts.length > 1) contacts.sort((a,b) => a.hit.dist - b.hit.dist);
            for (const {enemy, hit} of contacts) {
                if (!enemy.active) continue;
                this.pos = dir ? start.add(dir.mult(hit.dist)) : end;
                if (enemy === golem) {
                    // 背面的折返棱面反转横向分量，让弹珠从巨人上方继续朝敌阵飞行。
                    this.vel.x = -this.vel.x;
                    this.hitCooldowns.set(golem, CONFIG.gameplay.hitCooldowns);
                    this.lastBetaGolemReflectionId = golem.id;
                    this._resetFlightAcceleration();
                    break;
                }
                const result = this._handleCollision(enemy, enemies, spawnCallback, hit);
                if (!this.active) return;
                if (result === 'bounced') break;
                this.pos = end; // Piercing retains the unspent part of the substep.
            }
        }
    }

    /**
     * 处理弹丸接触实体后的伤害、穿透与法线反弹
     * @param {Enemy} e - 目标敌人
     * @param {Enemy[]} enemies - 所有敌人列表（用于 onHit）
     * @param {Function} spawnCallback - 子弹销毁时的回调
     * @returns {'destroyed'|'bounced'|undefined} 反弹时结束旧方向的当前子步。
     */
    _handleCollision(e, enemies, spawnCallback, hitResult = circleEnemyContact(e, this.pos, this.radius)) {
        const game = this.combatHost ?? globalThis.game;
        const random = this.combatHost?.combatRandom || Math.random;
        if (hitResult) {
            const {closestX, closestY, normal: shapeNormal} = hitResult;
            // [反弹算法优化] 命中冷却仅作用于"最近一次接触的同一目标"，
            // 防止同一帧/连续子步内对同一敌人重复结算（数值稳定性）。
            // 一旦子弹接触了任何其他敌人或墙壁（见反弹分支与 _applyMove 中的 hitCooldowns.clear），
            // 该冷却即被清除——这样"反弹 A → 反弹 B → 回到 A"会正确再次反弹，而非穿过。
            if (this.hitCooldowns.has(e)) return;
            this.hitCooldowns.set(e, CONFIG.gameplay.hitCooldowns);
            this.lastHitEnemy = e;
            const damageResult = this.onHit(e, enemies);
            const blockedPierce = !!(damageResult && damageResult.blockedPierce);

            // [Ver 13.1 + Ver 14.1] 飞剑精炼剑痕/万剑归宗结算、集束星雨 Ⅰ 阶二段裂变
            const isFlyingSword = this._isFlyingSwordCarrier();
            const willPierceNow = !blockedPierce && this.piercesLeft > 0;
            this._triggerRefinedSwordOnHit(e, game, random, { willSpawnOnPierce: isFlyingSword && willPierceNow });
            this._triggerRefinedClusterSplit(e, game, spawnCallback);

            // [词条 Hook] 回响射击 (echo_shot)
            // 首次命中时，有概率触发回响射击，按原角度额外发射一颗子弹
            if (!this._echoShotFired && this.config._echoShotChance && random() < this.config._echoShotChance) {
                this._echoShotFired = true; // 标记已触发，防止重复触发
                if (typeof game !== 'undefined' && game.burstQueue) {
                    // 创建新的配方，继承原配方，但清空分裂属性并标记已回响
                    // [修复] 明确清除 _echoShotChance，防止潜在的无限循环（防御性编程）
                    const echoRecipe = {
                        ...this.config,
                        multicast: 0,
                        scatter: 0,
                        bounce: 0,
                        _echoShotFired: true,   // 传递标记给新子弹
                        _echoShotChance: 0      // 明确清除触发概率，防止无限循环
                    };
                    
                    // 速度方向：当前速度方向
                    const speed = this.vel.mag();
                    const dir = speed > 0 ? this.vel.mult(1 / speed) : new Vec2(0, 1);
                    const newVel = dir.mult(speed > 0 ? speed : 10);
                    
                    // 推入 burstQueue
                    game.burstQueue.push({
                        delay: 0,
                        vel: newVel,
                        recipe: echoRecipe,
                        shotId: this.shotId,
                        isLast: false
                    });
                    
                    // 视觉反馈
                    if (game.spawn_createFloatingText) {
                        game.spawn_createFloatingText(this.pos.x, this.pos.y - 20, '回响', '#facc15');
                    }
                }
            }

            if (isFlyingSword) {
                if (typeof game !== 'undefined' && typeof game.combat_flyingSword_assignTarget === 'function') {
                    game.combat_flyingSword_assignTarget(e);
                }
            }
            if (blockedPierce && this.piercesLeft > 0) {
                this.piercesLeft--;
                if (typeof game !== 'undefined' && game.spawn_createFloatingText) {
                    game.spawn_createFloatingText(this.pos.x, this.pos.y - 18, '穿透无效', '#67e8f9', 12);
                }
            } else if (this.piercesLeft > 0) {
                if (isFlyingSword) {
                    this._swordFirstHitTriggered = true;
                    const slashEnemies = (game && Array.isArray(game.enemies) && game.enemies.length > 0)
                        ? game.enemies
                        : (Array.isArray(enemies) ? enemies : []);
                    if (this.hasAreaDamage) this.performSlashAttack(e, slashEnemies);
                    if (this.config.flying_sword) {
                        const pegLevel = this.config.level || 1;
                        if (typeof game !== 'undefined' && typeof game.combat_flyingSword_addSon === 'function'
                            && (!Array.isArray(game.sonSwords) || game.sonSwords.length < 60)) {
                            const spawnX = e.pos.x + (random()-0.5)*20;
                            const spawnY = e.pos.y + (random()-0.5)*20;
                            game.combat_flyingSword_addSon(spawnX, spawnY, this, pegLevel, this.config);
                        }
                    } else {
                        this._spawnMotherLinkedSonSword(e, game, random, {
                            autoHunt: true,
                            attachMother: true,
                        });
                    }
                }
                // [Ver 13.1] 飞剑 Ⅱ 阶及以上：穿透轨迹留下 1.2s 剑墙
                this._triggerRefinedSwordWallOnPierce(e, game);
                this.piercesLeft--;
                // [Ver 17.1] 越穿越痛：超额穿透层数浓缩为逐次递增伤害（封顶 3.5×）
                if (this._pierceEscalationPerHit > 0) {
                    this._pierceStacks += 1;
                    this._pierceEscalationMult = Math.min(3.5, this._pierceEscalationMult * (1 + this._pierceEscalationPerHit));
                }
                // [新属性] 超载：穿透命中敌人 +3 充能
                if (this.overcharge > 0) {
                    this._chargeCount += 3;
                }
                return;
            }
            if (this.bouncesLeft > 0) {
                this.bouncesLeft--;

                // [Ver 17.1] 弹跳动能增伤：超额弹跳层数转为每次反弹的动能蓄力（封顶 2.2×）
                if (this._bounceMomentumPerBounce > 0) {
                    this._bounceStacks += 1;
                    this._bounceMomentumMult = Math.min(2.2, this._bounceMomentumMult * (1 + this._bounceMomentumPerBounce));
                }
                // [新属性] 超载：弹跳（敌人）+1 充能
                if (this.overcharge > 0) {
                    this._chargeCount += 1;
                }

                // [新属性] 回响：弹跳点按概率生成回响子弹（向反方向镜像）
                if (this.echo > 0 && !this._isEchoChild && typeof game !== 'undefined') {
                    this._tryTriggerEchoBullet();
                }

                // ─────────────────────────────────────────────────────────────────────
                // [词条 Hook] 动能激增（kinetic_surge）
                // 效果：每次弹跳后，子弹伤害增加 damagePerBounce
                // 实现：直接修改 this.config.damage，后续命中将使用新伤害值
                // ─────────────────────────────────────────────────────────────────────
                if (typeof game !== 'undefined' && game.activeRunewordEffects) {
                    const kineticEffect = game.activeRunewordEffects['kinetic_surge'];
                    if (kineticEffect) {
                        // 参数字段：flatDamage（每次弹跳固定增加的伤害值）
                        const flatDamage = kineticEffect.params.flatDamage || 0;
                        if (flatDamage > 0) {
                            this.config.damage += flatDamage;
                        }
                    }
                }

                // ─────────────────────────────────────────────────────────────────────
                // [词条 Hook] 冰霜新星（frost_nova）
                // 效果：每经过 bounceInterval 次弹跳，触发一次冰霜新星（范围冰冻）
                // 加强：被新星命中的敌人按其当前冻结概率额外触发一次新星，链式触发概率每次减半。
                // 链式逻辑由 combat_triggerFrostNova 实现，确保与首次触发表现一致。
                // ─────────────────────────────────────────────────────────────────────
                if (typeof game !== 'undefined' && game.activeRunewordEffects) {
                    const frostNovaEffect = game.activeRunewordEffects['frost_nova'];
                    if (frostNovaEffect) {
                        if (!this._frostNovaBounceCount) this._frostNovaBounceCount = 0;
                        this._frostNovaBounceCount++;
                        const requiredBounces = Math.max(1, Math.floor(frostNovaEffect.params.requiredBounces || 5));
                        if (this._frostNovaBounceCount % requiredBounces === 0
                            && typeof game.combat_triggerFrostNova === 'function') {
                            game.combat_triggerFrostNova(
                                new Vec2(this.pos.x, this.pos.y),
                                this.config,
                                frostNovaEffect.params || {},
                                1.0,
                                0
                            );
                        }
                    }
                }

                // 风属性锚点逻辑（Ver 14.1 统一恢复每跳落锚：精炼疾风 + 原生风弹共享完整 4 锚/6 锚织阵）
                if (this._getEffectiveWindRank() > 0) {
                    this._tryDropRefinedWindAnchor(game, 'bounce');
                }

                // [核心修复] 基于最近点的精确物理反弹
                let normal = shapeNormal;
                if (e.affixes && e.affixes.includes('deflectShell')) {
                    const gridCols = Math.max(1, Math.round(e.gridCols || 1));
                    const gridRows = Math.max(1, Math.round(e.gridRows || 1));
                    if (gridCols === 1 && gridRows === 1) {
                        const afx = CONFIG.balance.affixes || {};
                        const amp = afx.deflectShellNormalRotateAmp || 0.85;
                        const speed = afx.deflectShellNormalRotateSpeed || 1.8;
                        const phase = Date.now() / 1000 * speed + (e.visualSeed || 0) * Math.PI * 2;
                        const rot = Math.sin(phase) * amp;
                        const cos = Math.cos(rot);
                        const sin = Math.sin(rot);
                        normal = new Vec2(
                            normal.x * cos - normal.y * sin,
                            normal.x * sin + normal.y * cos
                        );
                        if (typeof game !== 'undefined' && game.spawn_createFloatingText && (!e._deflectShellTextTimer || e._deflectShellTextTimer <= 0)) {
                            e._deflectShellTextTimer = 14;
                            game.spawn_createFloatingText(e.pos.x, e.pos.y - 26, '偏折', '#67e8f9', 12);
                        }
                    }
                }

                // [反弹算法优化] 位置修正 (Push Out)：使用更大的安全间隙，
                // 避免高速反弹时下一子步因浮点误差/外力（gravityWell 等）再次穿入。
                const pushOutDist = this.radius + 1.0;
                this.pos.x = closestX + normal.x * pushOutDist;
                this.pos.y = closestY + normal.y * pushOutDist;

                // 速度反弹 (Reflection): v' = v - 2 * (v · n) * n
                const dot = this.vel.dot(normal);
                if (dot < 0) {
                    this.vel = this.vel.sub(normal.mult(2 * dot));
                }

                // [反弹算法优化] 反向速度下限：保证反弹后法向分量足够大，
                // 防止切向滑过 + 微小法向速度时被外力反向拉回造成穿模/粘连。
                const outwardSpeed = this.vel.x * normal.x + this.vel.y * normal.y;
                const minOutward = Math.max(0.5, this.radius * 0.15);
                if (outwardSpeed < minOutward) {
                    const correction = minOutward - outwardSpeed;
                    this.vel.x += normal.x * correction;
                    this.vel.y += normal.y * correction;
                }

                // [反弹算法优化] 反弹后清除其他敌人的命中冷却，仅保留对当前敌人 e 的冷却。
                // 语义：子弹"接触了一个新物体"，与所有先前敌人之间的关系即被重置；
                // 因此再次接触它们时会正常反弹/造成伤害，而不是被旧冷却误判为可穿过。
                const _selfCd = this.hitCooldowns.get(e);
                this.hitCooldowns.clear();
                if (_selfCd != null) this.hitCooldowns.set(e, _selfCd);

                // 视觉挤压效果
                this.deformation = { x: 1.3, y: 0.7 };
                return 'bounced';
            } else {
                // 反弹耗尽的末次撞敌若仍有风锚额度，补落最后一锚以收口法阵
                if (this._getEffectiveWindRank() > 0) {
                    this._tryDropRefinedWindAnchor(game, 'final_hit');
                }
                this.destroy(spawnCallback, 'enemy_hit');
                return 'destroyed';
            }
        }
    }

    /**
     * 生成子弹自身的粒子特效（如爆炸子弹的火花）
     */
    _spawnEffect() {
        const game = this.combatHost ?? globalThis.game;
        if (this.combatHost?.suppressCombatEffects || !game || typeof game.spawn_pushParticleWithLimit !== 'function') return;
        const random = this.combatHost?.combatRandom || Math.random;
        if (this.config.explosive) {
            if (random() < 0.7) {
                const spark = new Particle(this.pos.x, this.pos.y, '#fbbf24', 'spark');
                spark.vel = this.vel.mult(-0.2).add(new Vec2((random()-0.5)*2, (random()-0.5)*2));
                // [限制] 爆炸火花受全局粒子上限约束
                game.spawn_pushParticleWithLimit(spark);
            }
        }
    }

    _applyMove(vel, width, height, spawnCallback) {
        const game = this.combatHost ?? globalThis.game;
        const random = this.combatHost?.combatRandom || Math.random;
        this.pos = this.pos.add(vel);

        // [优化] 在 Demo / 沙盒模式下强制开启底墙（修复原 this.game 判空笔误）
        const hasBottomWall = (game?.isDemo || this.game?.isDemo) ? true : game?.hasCombatWall;
        const combatBounds = (typeof game !== 'undefined' && game.sys_getCombatBounds)
            ? game.sys_getCombatBounds()
            : { left: 0, right: width };
        const leftBound = combatBounds.left + this.radius;
        const rightBound = combatBounds.right - this.radius;

        // [新属性] 超载/回响 墙壁碰撞钩子 + [v10.1] 墙反弹后立即复核弹道可达性 + [Ver 14.1] 疾风/风弹墙弹落锚（单子步墙角去重）
        let wallWindDropped = false;
        const _onWallBounce = () => {
            this._wallBouncesSinceHit = (this._wallBouncesSinceHit || 0) + 1;
            this._fateCheckCooldown = 0;
            if (this.overcharge > 0) this._chargeCount += 1;
            if (this.echo > 0 && !this._isEchoChild && typeof this._tryTriggerEchoBullet === 'function') {
                this._tryTriggerEchoBullet();
            }
            if (!wallWindDropped && this._getEffectiveWindRank() > 0) {
                if (this._tryDropRefinedWindAnchor(game, 'wall_bounce')) {
                    wallWindDropped = true;
                }
            }
        };

        // --- [v2 即时感重塑] 遗物墙壁联动统一处理函数 ---
        // 1. 回廊电弧 (corridor_arc)：撞击左/右墙壁时 +1 层闪电属性（写入 this.config.lightning）
        // 2. 力场护盾诅咒 (energy_shield)：一次墙体接触最多消耗 1 层反弹或穿透。
        // 同一帧若同时擦到角落的两面墙，也只扣 1 层；耐久耗尽时只按普通墙体反弹，
        // 不再销毁子弹，避免墙体表现成“吞子弹”。
        // 返回值保留给旧调用点兼容；当前不会因 energy_shield 返回 true。
        let shieldWallDurabilityConsumed = false;
        const handleRelicWallHit = (side) => {
            const g = (typeof game !== 'undefined') ? game : null;
            if (!g || !g.ownedRelics) return false;
            if ((side === 'left' || side === 'right') && g.ownedRelics.includes('corridor_arc')) {
                this.config.lightning = (this.config.lightning || 0) + 1;
                // @perf-impact: 回廊电弧墙撞火花 - 使用 spawn_createParticle 的 sparkLimit 预算
                const budget = CONFIG.performance[g.perfQualityLevel || 'high'];
                const sparkCount = Math.max(1, Math.floor((budget.relicCinematicSparkCount || 0) / 4));
                for (let i = 0; i < sparkCount; i++) {
                    if (typeof g.spawn_createParticle === 'function') {
                        const p = g.spawn_createParticle(this.pos.x, this.pos.y, '#d8b4fe', 'spark');
                        if (p) {
                            p.vel.x += side === 'left' ? 2 + random() * 2 : -2 - random() * 2;
                            p.vel.y += (random() - 0.5) * 2;
                        }
                    }
                }
            }
            if (g.ownedRelics.includes('energy_shield') && !shieldWallDurabilityConsumed) {
                if ((this.bouncesLeft || 0) > 0) {
                    this.bouncesLeft--;
                    shieldWallDurabilityConsumed = true;
                } else if ((this.piercesLeft || 0) > 0) {
                    this.piercesLeft--;
                    shieldWallDurabilityConsumed = true;
                }
            }
            return false;
        };

        if (this.pos.x < leftBound) {
            this.pos.x = leftBound; this.vel.x = Math.abs(this.vel.x);
            _onWallBounce();
            const angle = Math.abs(Math.atan2(this.vel.x, this.vel.y));
            if (angle < (10 * Math.PI / 180)) {
                const speed = this.vel.mag();
                const newAngle = angle + (1 * Math.PI / 180);
                this.vel.x = speed * Math.sin(newAngle);
                this.vel.y = speed * Math.cos(newAngle) * (this.vel.y > 0 ? 1 : -1);
            }
            if(this.config.bounce > 0) this.deformation = { x: 0.7, y: 1.3 };
            // [打击感] 反弹左墙壁：低频大幅震动 (已降低 40%)
            if (typeof game !== 'undefined' && game.triggerScreenShake) {
                const wallShake = (2 + Math.min(1, this.config.damage / 20) * 5) * 0.6; // 1.2~4.2px
                game.triggerScreenShake(wallShake);
            }
            this.hitCooldowns.clear();
            if (handleRelicWallHit('left')) return;
        }
        if (this.pos.x > rightBound) {
            this.pos.x = rightBound; this.vel.x = -Math.abs(this.vel.x);
            _onWallBounce();
            const angle = Math.abs(Math.atan2(this.vel.x, this.vel.y));
            if (angle < (10 * Math.PI / 180)) {
                const speed = this.vel.mag();
                const newAngle = angle + (1 * Math.PI / 180);
                this.vel.x = -speed * Math.sin(newAngle);
                this.vel.y = speed * Math.cos(newAngle) * (this.vel.y > 0 ? 1 : -1);
            }
            if(this.config.bounce > 0) this.deformation = { x: 0.7, y: 1.3 };
            // [打击感] 反弹右墙壁：低频大幅震动 (已降低 40%)
            if (typeof game !== 'undefined' && game.triggerScreenShake) {
                const wallShake = (2 + Math.min(1, this.config.damage / 20) * 5) * 0.6; // 1.2~4.2px
                game.triggerScreenShake(wallShake);
            }
            this.hitCooldowns.clear();
            if (handleRelicWallHit('right')) return;
        }
        // [修复] 顶部边界使用 combatGridTopY 计算真实反弹墙位置，与绘制位置保持一致
        // 绘制层：wallTopY = combatGridTopY - enemyHeight/2（见 game_phase.js）
        // 若 game 未就绪则回退到 y=0（this.radius）
        const topBound = (typeof game !== 'undefined' && game.combatGridTopY != null && game.enemyHeight != null)
            ? (game.combatGridTopY - game.enemyHeight / 2 + this.radius)
            : this.radius;
        if (this.pos.y < topBound) {
            this.pos.y = topBound; this.vel.y = Math.abs(this.vel.y);
            _onWallBounce();
            if(this.config.bounce > 0) this.deformation = { x: 1.3, y: 0.7 };
            // [打击感] 反弹顶墙壁：低频大幅震动 (已降低 40%)
            if (typeof game !== 'undefined' && game.triggerScreenShake) {
                const wallShake = (2 + Math.min(1, this.config.damage / 20) * 5) * 0.6; // 1.2~4.2px
                game.triggerScreenShake(wallShake);
            }
            // [反弹算法优化] 接触墙壁视为"接触新物体"，重置敌人冷却，
            // 保证墙弹回后再撞同一敌人能正常反弹。
            this.hitCooldowns.clear();
            if (handleRelicWallHit('top')) return;
        }
        if (this.pos.y > height - this.radius) {
            if (hasBottomWall) {
                this.pos.y = height - this.radius; this.vel.y = -Math.abs(this.vel.y);
                _onWallBounce();

                // [力场护盾] 底部护盾反弹同样参与墙体联动：
                // 单次接触最多消耗 1 层 bounce/pierce；无耐久时继续正常反弹，不吞子弹。
                if(this.config.bounce > 0) this.deformation = { x: 1.3, y: 0.7 };
                // [打击感] 反弹底墙壁：低频大幅震动 (已降低 40%)
                if (typeof game !== 'undefined' && game.triggerScreenShake) {
                    const wallShake = (2 + Math.min(1, this.config.damage / 20) * 5) * 0.6; // 1.2~4.2px
                    game.triggerScreenShake(wallShake);
                }
                this.hitCooldowns.clear();
                if (handleRelicWallHit('bottom')) return;
            } else {
                this.destroy(spawnCallback, 'out_of_bounds');
            }
        }
    }

    _resetFlightAcceleration() {
        this._wallBouncesSinceHit = 0;
        this._noHitFrames = 0;
        this._autoBoostScale = 1.0;
        this._autoBoostRemainder = 0;
        this._isAutoAccelerated = false;
        this._fateCheckCooldown = 10;
    }

    onHit(enemy, allEnemies) {
        const game = this.combatHost ?? globalThis.game;
        this._resetFlightAcceleration();
        // [Bullet Glow V2] 命中闪光脉冲：触发 6 帧光照增强（受三档配置门控）
        {
            const _perfQ = this.combatHost?.perfQualityLevel || Projectile.resolvePerfQuality();
            const _perfTier = CONFIG.performance && CONFIG.performance[_perfQ];
            if (_perfTier && _perfTier.bulletGlowHitFlash) {
                this._bulletGlowHitFlash = 6;
            }
        }

        // ─────────────────────────────────────────────────────────────────────
        // [词条 Hook] 元素聚变（elemental_fusion）——火/冰状态标记
        // 在伤害结算前，标记该敌人本回合被火/冰属性命中
        // 雷状态标记在 damage_calc.js 的 combat_lightning_triggerChain 中设置
        // ─────────────────────────────────────────────────────────────────────
        if (this.config.pyro > 0) {
            enemy._pyroHitThisRound = true;
        }
        if (this.config.cryo > 0) {
            enemy._cryoHitThisRound = true;
        }
        // [技能系统迭代] 棱光炮技能的 _forceFusion 标记传递到敌人
        if (this.config._forceFusion) {
            enemy._forceFusionThisRound = true;
        }

        // ─────────────────────────────────────────────────────────────────────
        // [词条 Hook] 绝对零度（absolute_zero）
        // 效果：敌人处于冰冻状态时，每次受到物理伤害，令该敌人本回合受到的所有伤害加深
        // 实现：在 combat_damageEnemy 之前计算伤害加深系数，通过 damageOverride 传入
        // ─────────────────────────────────────────────────────────────────────
        let damageOverride = null;
        
        // 计算基础伤害（包含 isCopy 平衡；集束星雨子破片已在裂变时按 0.55× 缩放，不再二次折半）
        let baseDmg = projectileImpactBaseDamage(this);
        if (this._isClusterChild) {
            damageOverride = baseDmg;
        }
        
        // [词条 Hook] 动能衰变 (kinetic_decay)
        // 伤害值乘以 (1 + _kineticDecayCurrentBonus)，然后按乘法衰减
        // 衰减公式: bonus *= (1 - decayRate)，确保加成平滑递减而非线性递减
        if (this._kineticDecayCurrentBonus > 0) {
            baseDmg = baseDmg * (1 + this._kineticDecayCurrentBonus);
            this._kineticDecayCurrentBonus *= (1 - (this.config._kineticDecayRate || 0));
            if (this._kineticDecayCurrentBonus < 0) this._kineticDecayCurrentBonus = 0;
            damageOverride = baseDmg;
        }

        // [Ver 17.1] 溢层化能：越穿越痛（超额穿透）/ 弹跳动能增伤（超额弹跳）
        if (this._pierceEscalationMult > 1) {
            baseDmg = baseDmg * this._pierceEscalationMult;
            damageOverride = baseDmg;
        }
        if (this._bounceMomentumMult > 1) {
            baseDmg = baseDmg * this._bounceMomentumMult;
            damageOverride = baseDmg;
        }

        if (typeof game !== 'undefined' && game.combat_runeword_absoluteZero_calcAmp) {
            const amp = game.combat_runeword_absoluteZero_calcAmp(enemy);
            if (amp > 0) {
                damageOverride = baseDmg * (1 + amp);
            }
        }

        return game.combat_damageEnemy(enemy, this, damageOverride);
    }

    performSlashAttack(target, enemies) {
        const game = this.combatHost ?? globalThis.game;
        const random = this.combatHost?.combatRandom || Math.random;
        const angle = random() * Math.PI * 2;
        const length = 160;
        const width = 40;
        const center = target.pos;
        const halfLen = length / 2;
        const dir = new Vec2(Math.cos(angle), Math.sin(angle));
        const p1 = center.add(dir.mult(-halfLen));
        const p2 = center.add(dir.mult(halfLen));

        if (game && !this.combatHost?.suppressCombatEffects) {
            let slashColor = CONFIG.colors.flying_sword || '#0ea5e9';
            if (this.config.lightning > 0) slashColor = '#c084fc';
            else if (this.config.pyro > 0) slashColor = '#f97316';
            else if (this.config.cryo > 0) slashColor = '#06b6d4';
            // [限制] SlashEffect 受全局粒子上限约束
            if (typeof game.spawn_pushParticleWithLimit === 'function') {
                game.spawn_pushParticleWithLimit(new SlashEffect(center.x, center.y, angle, length, slashColor));
            }
            if (!this.combatHost?.isShowcaseSandbox) audio.playSlash();
        }

        // [平衡] 三级子飞剑的剑痕仅对非主目标触发 20% 的伤害与属性效果
        const swordLevel = Math.max(1, this.config.level || 1, this._getRefineRank('sword'));
        const isLevel3 = swordLevel >= 3;
        const markRatio = 0.20;
        const isRefinedOnlySword = this._getRefineRank('sword') > 0 && !this.config.flying_sword && this.config.type !== 'flying_sword';

        (enemies || []).forEach(other => {
            if (!other || !other.active) return;
            const E = other.pos;
            const AB = p2.sub(p1);
            const AE = E.sub(p1);
            const lenSq = AB.dot(AB);
            let t = (lenSq === 0) ? -1 : AE.dot(AB) / lenSq;
            t = Math.max(0, Math.min(1, t));
            const closest = p1.add(AB.mult(t));
            const dist = E.dist(closest);
            const hitRadius = (other.width / 2) + (width / 2);
            if (dist < hitRadius) {
                const fsCfg = CONFIG.mechanics.flying_sword;
                const isMark = (other !== target);
                const ratio = (isLevel3 && isMark) ? markRatio : 1.0;
                const slashConfig = {
                    ...this.config,
                    damage: Math.max(1, Math.ceil(this.config.damage * fsCfg.dashDamageMult * ratio)),
                    pyro: Math.floor((this.config.pyro || 0) * ratio),
                    cryo: Math.floor((this.config.cryo || 0) * ratio),
                    lightning: Math.floor((this.config.lightning || 0) * ratio),
                    ...(isRefinedOnlySword ? { _damageTypeOverride: 'flying_sword', _sourceTypeOverride: 'flying_sword' } : {})
                };
                if (game && typeof game.combat_damageEnemy === 'function') {
                    game.combat_damageEnemy(other, {
                        config: slashConfig,
                        pos: closest,
                        isCopy: true,
                        shotId: this.shotId
                    });
                }
                if (isMark && typeof other.addSwordMark === 'function') {
                    other.addSwordMark(1);
                }
            }
        });
    }
    
    /**
     * [新属性] 回响：以镜像反方向生成一颗 echo 子弹（继承 50% 属性，向下取整）。
     * 仅在非 echo 子弹上触发；带 _isEchoChild 标记防止链式无限。
     * 二阶共鸣 allowOneRelay 时，echo 子弹也能再触发一次（通过 _echoRelayUsed 控制）。
     */
    _tryTriggerEchoBullet() {
        const game = this.combatHost ?? globalThis.game;
        const random = this.combatHost?.combatRandom || Math.random;
        if (typeof game === 'undefined') return;
        const echoLevel = this.echo || 0;
        if (echoLevel <= 0) return;
        // [Ver 17.1] 回响为单层特殊属性：单层固定基础概率 0.45，每弹上限 3 次镜像
        // [Ver 17.2] 符文属性共鸣已取消，不再读 activeElementResonances；额外概率仅来自道具/词条
        if (this._echoMirrorCount >= (this._echoMirrorCap || 3)) return;

        const baseChance = 0.45;
        const triggerBonus = Number(this.config._echoChanceBonus) || 0;
        const chamberChanceBonus = this.config._echoChamberChanceBonus || 0;
        const chamberInheritBonus = this.config._echoChamberInheritBonus || 0;
        // @perf-impact: the per-shot echo cap above still applies to the increased chance.
        const echoBonus = hasRelic(game, 'surge_echo') ? 0.15 : 0;
        const inheritRatio = Math.min(0.9, 0.5 + chamberInheritBonus + echoBonus);
        const triggerChance = Math.min(1.0, baseChance + triggerBonus + chamberChanceBonus + echoBonus);

        if (random() >= triggerChance) return;

        // 镜像方向（反方向）
        const mirrorVel = new Vec2(-this.vel.x, -this.vel.y);
        const _floor = (v) => Math.floor((v || 0) * inheritRatio);
        const echoRecipe = {
            ...this.config,
            damage: Math.max(1, _floor(this.config.damage)),
            cryo: _floor(this.config.cryo),
            pyro: _floor(this.config.pyro),
            lightning: _floor(this.config.lightning),
            bounce: _floor(this.config.bounce),
            pierce: _floor(this.config.pierce),
            scatter: _floor(this.config.scatter),
            laser: Math.min(1, _floor(this.config.laser)),
            venom: _floor(this.config.venom),
            overcharge: Math.min(1, _floor(this.config.overcharge)),
            // 镜像不继承 echo（单层特殊属性，绝不链式复制）
            echo: 0,
            _isEchoChild: true,
            // 防止再触发 echo_shot 词条无限循环
            _echoShotChance: 0,
        };
        if (game.burstQueue) {
            // [echo-origin] 回响发射点 = 触发回响的反弹点（this.pos），而非发射器
            // 由 game_phase.js 的 burstQueue 处理器读取 x/y 字段，缺省时回退到发射器位置
            this._echoMirrorCount = (this._echoMirrorCount || 0) + 1;
            game.burstQueue.push({
                delay: 0,
                x: this.pos.x,
                y: this.pos.y,
                vel: mirrorVel,
                recipe: echoRecipe,
                shotId: this.shotId,
                isLast: false,
            });
        }
        if (game.spawn_createFloatingText) {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - 16, '🔁回响', '#a78bfa');
        }
    }

    /** [Ver 17.1] C¹ 连续对数软上限（与 damage_calc.softCapLog 同口径，此处内联以避开循环依赖）。 */
    static _softCapLog(value, knee = 8, scale = 10) {
        const v = Number(value);
        if (!Number.isFinite(v) || v <= 0) return 0;
        const k = Math.max(0, Number(knee) || 0);
        const s = Math.max(0.0001, Number(scale) || 1);
        if (v <= k) return v;
        return k + s * Math.log1p((v - k) / s);
    }

    /**
     * [新属性] 超载：子弹销毁时结算一次 AoE 爆炸。
     * explosionDmg = chargeCount × overcharge × baseDmg × baseChargeMult × scatterInheritRatio × explosionMultiplier
     * AoE 半径 = aoeBaseRadius + chargeCount × aoeRadiusPerCharge
     */
    _detonateOvercharge() {
        const game = this.combatHost ?? globalThis.game;
        if (typeof game === 'undefined') return;
        if (this.overcharge <= 0 || this._chargeCount <= 0) return;
        // [Ver 17.2] 符文属性共鸣已取消：爆炸倍率/半径加成仅来自配方与遗物
        const explosionMultiplier = Math.max(0.5, Number(this.config._overchargeExplosionMult) || 1.0);
        const aoeBonus = this.config._overchargeAoeBonus === true;

        const ocCfg = (CONFIG.mechanics && CONFIG.mechanics.overcharge) || {};
        const baseChargeMult = ocCfg.baseChargeMult || 0.3;
        const aoeBaseRadius = ocCfg.aoeBaseRadius || 60;
        const aoeRadiusPerCharge = ocCfg.aoeRadiusPerCharge || 4;

        const baseDmg = this.config.damage || 1;
        const inherit = this._scatterInheritRatio || 1.0;
        const overloadDamageMult = this.config._overloadDamageMult || 0;
        const overloadRadiusBonus = this.config._overloadRadiusBonus || 0;
        // [Ver 17.1] 超额充能对数软上限（膝点 8 / 斜率 10）：单层 overcharge 不再三项连乘溢出
        const chargeFactor = Projectile._softCapLog(this._chargeCount, 8, 10);
        let dmg = chargeFactor * this.overcharge * baseDmg * baseChargeMult * inherit * explosionMultiplier * (1 + overloadDamageMult);
        let radius = aoeBaseRadius + this._chargeCount * aoeRadiusPerCharge + overloadRadiusBonus;
        if (aoeBonus) radius *= 1.4;
        // @perf-impact: the same budgeted blast uses the adjusted radius for damage and visuals.
        const explosive = explosionMult(game);
        radius *= explosive;
        dmg *= explosive;
        dmg = Math.max(1, Math.ceil(dmg));

        const enemies = game.enemies || [];
        enemies.forEach(en => {
            if (!en.active) return;
            const dx = en.pos.x - this.pos.x;
            const dy = en.pos.y - this.pos.y;
            if (dx * dx + dy * dy <= radius * radius) {
                const r = en.takeDamage(dmg * frozenHitMult(game, en));
                const hpDamage = r.hpDamage ?? r.actualDamage ?? 0;
                if (typeof game.combat_recordDamage === 'function') {
                    game.combat_recordDamage(r.actualDamage, 'pyro', 'main', this.shotId);
                }
                if (hpDamage > 0 && typeof game.spawn_createExplosionHitGust === 'function') {
                    game.spawn_createExplosionHitGust(en, this.pos.x, this.pos.y, {
                        color: '#ef4444',
                        emberColor: '#fb7185',
                        intensity: Math.min(1.6, 0.9 + radius / 160),
                    });
                }
                if (r.killed && typeof game.spawn_addScore === 'function') game.spawn_addScore(en.maxHp);
            }
        });
        const impactDirection = this.vel && Number.isFinite(this.vel.x) && Number.isFinite(this.vel.y)
            ? { x: this.vel.x, y: this.vel.y }
            : null;
        if (typeof game.spawn_createProjectileExplosion === 'function') {
            game.spawn_createProjectileExplosion(this.pos.x, this.pos.y, {
                waveColor: '#ef4444',
                particleColor: '#fbbf24',
                particleMode: 'spark',
            }, {
                radius,
                impactDirection,
                isOvercharge: true,
            });
        } else {
            if (typeof game.spawn_createShockwave === 'function') {
                game.spawn_createShockwave(this.pos.x, this.pos.y, '#ef4444');
            }
            if (typeof game.spawn_createImpactBlast === 'function') {
                game.spawn_createImpactBlast(this.pos.x, this.pos.y, '#fbbf24', { isOvercharge: true });
            }
        }
        if (typeof game.spawn_createFloatingText === 'function') {
            game.spawn_createFloatingText(this.pos.x, this.pos.y - 24, `💥${dmg}`, '#fbbf24');
        }
    }

    /**
     * [拖尾残留修复] 释放本子弹占用的所有 PixiJS GPU 资源（拖尾精灵 + 弹道光照精灵），
     * 无任何游戏逻辑副作用，可在销毁 / 失活 / 阶段切换 / 重置等任意路径安全调用。
     *
     * 子弹经非常规路径离场（被吞噬 / 阶段切换 / 关卡重置 / 调试清场）时若不释放，
     * 其拖尾 Sprite 会孤立残留在 ParticleContainer 上，表现为拖尾永久留在场上不消失。
     *
     * 幂等：以数组 / 引用是否存在为守卫，可安全重复调用。
     */
    releasePixiResources() {
        // [Trail V2] 释放拖尾 GPU 精灵回池
        if (this._trailV2Sprites) {
            for (const s of this._trailV2Sprites) pixiReleaseParticleSprite(s);
            this._trailV2Sprites.length = 0;
        }
        // [Bullet Glow V2] 释放弹道光照精灵
        if (this._bulletGlowSprite) {
            if (this._bulletGlowSprite.parent) this._bulletGlowSprite.parent.removeChild(this._bulletGlowSprite);
            this._bulletGlowSprite.destroy();
            this._bulletGlowSprite = null;
        }
    }

    destroy(spawnCallback, reason = 'destroyed') {
        if (this.destroyed) return;
        const game = this.combatHost ?? globalThis.game;
        // [新属性] 超载爆炸（在标记 destroyed 之前以便其它系统可读 chargeCount）
        try { this._detonateOvercharge(); } catch (e) { /* 防御性：销毁路径不应抛错 */ }

        this.active = false;
        this.destroyed = true;
        this.destroyReason = reason;

        // [拖尾残留修复] 释放拖尾 / 光照 GPU 精灵
        this.releasePixiResources();

        // [修改重点]：允许套娃子弹触发嵌套逻辑，即使它是 Copy (散射出来的)
        // 之前的逻辑是 !this.isCopy，这会阻止散射子弹裂变
        // 现在放宽条件：如果是非 Copy，或者 虽然是 Copy 但是是套娃(isMatryoshka)
        const canSpawnNested = !this.isCopy || this.config.isMatryoshka;

        if (this.config.nestedPayload && canSpawnNested) {
             let nextVel = this.vel.norm().mult(this.vel.mag() * 1.1); 
             if (nextVel.mag() < 2) nextVel = new Vec2(0, -5);
             spawnCallback({ x: this.pos.x, y: this.pos.y, vel: nextVel, config: this.config.nestedPayload });
        } else if (this.config.chainPayload && !this.isCopy) {
            // 普通链式载荷依然禁止 Copy 触发，防止无限循环
            let nextVel = this.vel; if (nextVel.mag() < 1) nextVel = new Vec2(0, 5);
            spawnCallback({ x: this.pos.x, y: this.pos.y, vel: nextVel.norm().mult(10), config: this.config.chainPayload });
        }
        
        if (this.config.type === 'flying_sword') {
            if (this.lastHitEnemy && this.lastHitEnemy.active) this.stickToEnemy(this.lastHitEnemy);
            else this.handleFlyingSwordFinish(null, game);
        } else if (this._isFlyingSwordCarrier() && game) {
            // [Ver 14.1] 精炼飞剑母剑结束：留剑驻敌（触发剑痕共鸣）或释放/回收牵引子剑群继续追猎
            if (this.lastHitEnemy && this.lastHitEnemy.active) this._finishRefinedSwordStick(this.lastHitEnemy, game);
            else this._finishRefinedSwordRelease(game);
        }
    }

    stickToEnemy(enemy) {
        const game = this.combatHost ?? globalThis.game;
        const random = this.combatHost?.combatRandom || Math.random;
        if (typeof game !== 'undefined') {
            const pegLevel = this.config.level || 1;
            const hitAngle = Math.atan2(this.vel.y, this.vel.x);
            const randomAngle = hitAngle + (random() - 0.5) * (Math.PI / 6);
            const randomOffsetX = (random() - 0.5) * (enemy.width * 0.6);
            const randomOffsetY = (random() - 0.5) * (enemy.height * 0.6);
            const stuckPos = enemy.pos.add(new Vec2(randomOffsetX, randomOffsetY));
            
            // 使用 game.combat_flyingSword_addSon 而不是直接 new SonSword，以保持逻辑一致性
            const stuckBlade = game.combat_flyingSword_addSon(stuckPos.x, stuckPos.y, this, pegLevel, this.config, true);
            
            this.performSlashAttack(enemy, game.enemies);

            game.sonSwords.forEach(s => {
                if (s.mother === this && s !== stuckBlade && s.active) {
                    if (pegLevel === 1) {
                        s.active = false;
                        game.spawn_createParticle(s.pos.x, s.pos.y, '#0ea5e9', 'mist');
                    } 
                    else if (pegLevel === 2) {
                        s.attacksLeft = s.maxAttacks; 
                        s.isAutoHunting = true;       
                        game.spawn_createFloatingText(s.pos.x, s.pos.y, "重置", "#6366f1");
                    } 
                    else if (pegLevel >= 3) {
                        // [修复-targeting] 与 handleFlyingSwordFinish 行为一致：lv3 子剑脱离母剑独立猎杀，
                        // 否则保留对已 destroyed 母剑的引用会让自动猎杀阶段读取到不一致的 mother 状态。
                        s.isAutoHunting = true;
                        s.mother = null;
                        s.state = 'flying';
                    }
                }
            });
        }
    }

    /**
     * [Ver 14.1] 精炼飞剑母剑命中终结：留剑插敌激活剑痕共鸣 + 触发范围剑气斩 + 释放联结子剑继续俯冲猎杀
     */
    _finishRefinedSwordStick(enemy, game) {
        if (!game || !enemy || !enemy.active) return;
        const random = this.combatHost?.combatRandom || Math.random;
        const swordLevel = Math.max(1, this.config.level || 1, this._getRefineRank('sword'));
        const hitAngle = Math.atan2(this.vel.y, this.vel.x);
        const randomAngle = hitAngle + (random() - 0.5) * (Math.PI / 6);
        const stuckBlade = this._spawnMotherLinkedSonSword(enemy, game, random, {
            autoHunt: false,
            attachMother: false,
        });
        if (stuckBlade && typeof stuckBlade.stickToEnemy === 'function') {
            stuckBlade.isMotherBlade = true;
            stuckBlade.angle = randomAngle;
            stuckBlade.stickToEnemy(enemy, game);
        }
        if (this.hasAreaDamage) {
            this.performSlashAttack(enemy, game.enemies || []);
        }
        (game.sonSwords || []).forEach(s => {
            if (s && s.mother === this && s !== stuckBlade && s.active) {
                if (swordLevel >= 2 && typeof s.maxAttacks === 'number') {
                    s.attacksLeft = s.maxAttacks;
                    if (swordLevel === 2) game.spawn_createFloatingText?.(s.pos.x, s.pos.y, '重置', '#6366f1');
                }
                s.isAutoHunting = true;
                s.mother = null;
                s.state = 'flying';
                if (typeof s.searchTimer === 'number') s.searchTimer = 0;
            }
        });
    }

    /**
     * [Ver 14.1] 精炼飞剑母剑离场终结：Ⅰ 阶释放余击追猎 / Ⅱ 阶贯穿回收 / Ⅲ 阶无限追猎
     */
    _finishRefinedSwordRelease(game) {
        if (!game || !Array.isArray(game.sonSwords)) return;
        const swordLevel = Math.max(1, this.config.level || 1, this._getRefineRank('sword'));
        const recallTarget = (this.lastHitEnemy && this.lastHitEnemy.active)
            ? this.lastHitEnemy.pos
            : { x: (game.width || 360) / 2, y: (game.height || 640) - 80 };
        const hasLiveEnemy = Array.isArray(game.enemies) && game.enemies.some(e => e && e.active);
        game.sonSwords.forEach(s => {
            if (!s || s.mother !== this || !s.active) return;
            const lv = Math.max(swordLevel, s.level || 1);
            if (lv >= 3) {
                s.state = 'flying';
                s.isAutoHunting = true;
                s.mother = null;
                if (typeof s.searchTimer === 'number') s.searchTimer = 0;
                game.spawn_createFloatingText?.(s.pos.x, s.pos.y, '追猎', '#f43f5e');
            } else if (lv === 2 && typeof s.triggerRecall === 'function') {
                s.mother = null;
                s.triggerRecall(recallTarget);
            } else if (hasLiveEnemy && (s.attacksLeft ?? 1) > 0) {
                s.state = 'flying';
                s.isAutoHunting = true;
                s.mother = null;
                if (typeof s.searchTimer === 'number') s.searchTimer = 0;
            } else if (typeof s.triggerRecall === 'function') {
                s.mother = null;
                s.triggerRecall(recallTarget);
            } else {
                s.active = false;
            }
        });
    }

    handleFlyingSwordFinish(host, game, isBottomExit = false) {
        let targetPos = null;
        if (host) {
            targetPos = host.pos;
        } else if (!isBottomExit && this.lastHitEnemy && this.lastHitEnemy.active) {
            targetPos = this.lastHitEnemy.pos;
        } else {
            targetPos = { x: game.width / 2, y: game.height - 80 };
        }

        game.sonSwords.forEach(s => {
            const level = s.level || 1;
            if (s.mother === this && s.active) {
                if (level >= 3) {
                    s.state = 'flying'; 
                    s.isAutoHunting = true; 
                    s.mother = null; 
                    game.spawn_createFloatingText(s.pos.x, s.pos.y, "追猎", "#f43f5e");
                } else if (level === 2) {
                    s.triggerRecall(targetPos);
                } else {
                    s.active = false; 
                    game.spawn_createParticle(s.pos.x, s.pos.y, '#0ea5e9', 'mist');
                }
            }
        });
    }

    draw(ctx, entityShiftX = 0, entityShiftY = 0) {
        // [拖尾/光晕残留修复] 仅绘制「存活且未销毁」的子弹。
        // 关键：主循环顺序为 update()→draw()→（destroyed 则 splice）。若 update() 内部
        // 触发了 destroy()（生命周期耗尽 / 命中销毁），此处必须早退，否则会重新创建弹道
        // 光晕 Sprite、重新从池中取拖尾 Sprite，而该子弹随即被移出数组，导致这些 Sprite
        // 孤立残留在场上（即「拖尾/光晕有时滞留」）。原 `!active && !destroyed` 守卫只挡住
        // 被吞噬的 limbo 子弹，挡不住已 destroyed 的子弹。
        if (this.destroyed || !this.active) return;
        // [像素风 / 独立画布沙盒] 主属性色像素球 + 阶梯拖尾 + M3 复合渲染（零污染主战场 PixiJS 舞台）
        if (isPixelArtMode() || this.combatHost?.isolatedCanvas) {
            const perfQ = this.combatHost?.perfQualityLevel || Projectile.resolvePerfQuality();
            const budget = CONFIG.performance[perfQ] || CONFIG.performance.high;
            pxDrawProjectile(ctx, this, budget.pixelTrailSteps);
            return;
        }
        this._syncBulletGlow(entityShiftX, entityShiftY);

        // [拖尾 #6] 在主体之前先绘制拖尾，主体覆盖在最前
        this._drawTrail(ctx, entityShiftX, entityShiftY);
        // [Ver 17.1] 视觉半径已在 calculateVisualParams 内按 `_scatterRole`（main 1.00 / full 0.90 / half 0.66）
        // 一次性乘好（封顶11.5px），此处绝不二次误缩；碰撞仍用 this.radius。
        const visualRadius = Number.isFinite(this.visualRadius) ? this.visualRadius : this.radius;
        // @perf-impact: 位图与像素实弹共享分级合成，按战斗宿主的画质预算限制光晕。
        drawCompositeAmmo(ctx, this.config, {
            x: this.pos.x, y: this.pos.y, radius: visualRadius, angle: Math.atan2(this.vel.y, this.vel.x),
            time: performance.now() / 1000, combat: true, quality: this.combatHost?.perfQualityLevel || Projectile.resolvePerfQuality(),
        });
    }

    // [Bullet Glow V2] 同步子弹环境光照精灵
    // @perf-impact: 每子弹 1 个 Sprite（ADD 混合），低透明度微弱光照；命中时短暂脉冲
    _syncBulletGlow(entityShiftX, entityShiftY) {
        const perfCfg = CONFIG.performance;
        const perfQuality = this.combatHost?.perfQualityLevel || Projectile.resolvePerfQuality();
        const glowEnabled = perfCfg && perfCfg[perfQuality] && perfCfg[perfQuality].bulletGlow;

        if (glowEnabled && pixiIsActive()) {
            // 惰性创建
            if (!this._bulletGlowSprite) {
                const tex = pixiGetEffectTexture('bulletGlow');
                const container = pixiGetEffectContainer();
                if (!tex || !container) return;
                this._bulletGlowSprite = new PIXI.Sprite(tex);
                this._bulletGlowSprite.blendMode = PIXI.BLEND_MODES.ADD;
                this._bulletGlowSprite.anchor.set(0.5);
                container.addChild(this._bulletGlowSprite);
            }

            const glow = this._bulletGlowSprite;
            glow.x = this.pos.x + entityShiftX;
            glow.y = this.pos.y + entityShiftY;

            // 元素色 tint
            const cfg = this.config || {};
            const trailColor = this._resolveTrailColor(cfg);
            glow.tint = pixiCssColor(trailColor);

            // @perf-impact: GPU 晕光只在十层起淡入，按实际纹理直径限制在弹体的 1.35 倍。
            const tierStat = this.tierStat || 0;
            let alpha = tierStat < 10 ? 0 : 0.02 + tierStat * 0.001;

            // 命中闪光脉冲：6 帧内从 0.22 衰减至基础值
            if (this._bulletGlowHitFlash > 0) {
                const flashT = this._bulletGlowHitFlash / 6;
                if (tierStat >= 10) alpha += 0.04 * flashT;
                this._bulletGlowHitFlash--;
            }

            glow.alpha = alpha;

            const glowScale = perfCfg[perfQuality].bulletGlowScale || 1.0;
            const baseScale = 2 * this.visualRadius * Math.min(1.35, glowScale) / Math.max(glow.texture.width, glow.texture.height, 1);
            glow.scale.set(baseScale);
            glow.visible = true;
        } else {
            // PixiJS 未激活或 bulletGlow 关闭：隐藏/清理
            if (this._bulletGlowSprite) {
                this._bulletGlowSprite.visible = false;
                if (this._bulletGlowSprite.parent) {
                    this._bulletGlowSprite.parent.removeChild(this._bulletGlowSprite);
                }
                this._bulletGlowSprite.destroy();
                this._bulletGlowSprite = null;
            }
        }
    }

    // @perf-impact: 子弹拖尾 - 每子弹每帧 1 条 lineTo + 渐变描边；高强度子弹 trail 长度可达 ~30 个点。
    // [Trail V2] PixiJS 激活时使用 GPU 批渲染 Sprite 替代 Canvas 2D 逐段 stroke
    _drawTrail(ctx, entityShiftX, entityShiftY) {
        const trail = this.trail;
        if (!trail || trail.length < 2) {
            // 拖尾太短或为空时，释放残留 V2 精灵
            if (this._trailV2Sprites) {
                for (const s of this._trailV2Sprites) pixiReleaseParticleSprite(s);
                this._trailV2Sprites.length = 0;
            }
            return;
        }

        // [Trail V2] PixiJS 路径
        const perfCfg = CONFIG.performance;
        const perfQuality = this.combatHost?.perfQualityLevel || Projectile.resolvePerfQuality();
        const trailV2Enabled = perfCfg && perfCfg[perfQuality] && perfCfg[perfQuality].trailV2;
        if (trailV2Enabled && pixiIsActive()) {
            this._drawTrailV2(entityShiftX, entityShiftY);
            return;
        }

        // PixiJS 未激活：清理残留 V2 精灵，走 Canvas 2D 兜底
        if (this._trailV2Sprites) {
            for (const s of this._trailV2Sprites) pixiReleaseParticleSprite(s);
            this._trailV2Sprites.length = 0;
        }
        this._drawTrailCanvas2D(ctx, perfQuality);
    }

    // @perf-impact: GPU 与 Canvas 短尾沿用分档段数上限，降低宽度和透明度。
    // [Trail V2] GPU 批渲染拖尾：每个 trail 段一个 Sprite，统一 ParticleContainer 一次 draw call
    _drawTrailV2(entityShiftX = 0, entityShiftY = 0) {
        const trail = this.trail;
        const len = trail.length;
        if (!this._trailV2Sprites) this._trailV2Sprites = [];

        const cfg = this.config || {};
        const perfCfg = CONFIG.performance;
        const perfQuality = this.combatHost?.perfQualityLevel || Projectile.resolvePerfQuality();
        const tierCfg = perfCfg[perfQuality] || {};

        // 渲染段数上限（三档策略）
        const maxSegments = tierCfg.trailV2MaxSegments || len;
        const startIndex = Math.max(1, len - maxSegments);
        const visibleSpan = Math.max(1, len - startIndex);

        // 元素色 → PixiJS tint
        const trailColor = this._resolveTrailColor(cfg);
        const tint = pixiCssColor(trailColor);

        // 基础宽度
        const tier = Math.min(3, Math.floor((this.tierStat || 0) / 12));
        const baseWidth = Math.max(1.0, this.radius * (0.25 + tier * 0.06));
        const widthMult = tierCfg.trailV2WidthMult || 1.0;

        // 速度动态宽度：高速子弹拖尾更宽
        const speed = (this.vel && typeof this.vel.mag === 'function') ? this.vel.mag() : 0;
        const speedFactor = tierCfg.trailV2SpeedDynamic
            ? (0.5 + 0.5 * Math.min(1, speed / 800))
            : 0.75;

        // 开幕齐射金色拖尾
        const isOpeningSalvo = !!cfg._openingSalvo;
        const useGoldTint = isOpeningSalvo && tierCfg.trailV2OpeningSalvo;

        // 同步 Sprite 数组：确保数量与可见段匹配
        while (this._trailV2Sprites.length < visibleSpan) {
            const s = pixiAcquireParticleSprite('trail');
            if (!s) break;
            // [拖尾居中修复] 精灵来自共享池，默认锚点为 (0,0)，且可能残留上次使用者
            // （beam=0.5,1 / flare=0.05,0.5 等）的锚点。拖尾段以「段中点」定位并绕锚点旋转，
            // 必须将锚点重置为中心 (0.5,0.5)，否则 64×16 纹理会从角部绘制，导致拖尾相对子弹偏移。
            s.anchor.set(0.5);
            this._trailV2Sprites.push(s);
        }

        const spriteCount = Math.min(this._trailV2Sprites.length, visibleSpan);
        for (let j = 0; j < spriteCount; j++) {
            const i = startIndex + j;
            if (i >= len) break;
            const a = trail[i - 1];
            const b = trail[i];
            const t = (j + 1) / spriteCount;  // 0=最旧 → 1=最新
            const sprite = this._trailV2Sprites[j];

            // 位置：段中点
            // Pixi 根容器已有屏震；战斗实体的独立视差由调用者提供。
            sprite.x = (a.x + b.x) * 0.5 + entityShiftX;
            sprite.y = (a.y + b.y) * 0.5 + entityShiftY;

            // 旋转：对齐运动方向
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            sprite.rotation = Math.atan2(dy, dx);

            // 缩放：scaleX = 段长 / 纹理宽(64)，scaleY = 段宽 / 纹理高(16)
            const segLen = Math.hypot(dx, dy) || 1;
            const segWidth = Math.max(0.5, baseWidth * t * speedFactor * widthMult);
            sprite.scale.x = segLen / 64;
            sprite.scale.y = segWidth / 16;

            // 透明度：越旧越淡
            sprite.alpha = Math.max(0.03, t * (0.14 + tier * 0.04));

            // 着色
            sprite.tint = useGoldTint ? 0xFFD700 : tint;
            if (useGoldTint) sprite.alpha = Math.min(1, sprite.alpha * 1.3);
        }

        // 释放多余 Sprite（拖尾缩短时）
        while (this._trailV2Sprites.length > spriteCount) {
            pixiReleaseParticleSprite(this._trailV2Sprites.pop());
        }
    }

    // [Trail V2] 解析拖尾颜色（与 Canvas 2D 路径一致的属性→颜色映射）
    _resolveTrailColor(cfg) {
        // [Phase 2.11] 回响幽灵弹蓝色残影：优先于继承的元素色，使其与原始弹体明显区分
        if (cfg._isEchoChild) return '#60a5fa';
        if (cfg.isLaser) return '#7dd3fc';
        if (cfg.type === 'flying_sword' || (cfg.flying_sword || 0) > 0 || (cfg._refine?.forms?.sword?.rank || 0) > 0) return '#0ea5e9';
        if (cfg.type === 'rainbow') return '#e9d5ff';
        if (cfg.explosive) return '#ef4444';
        if ((cfg.pyro || 0) > 0) return '#f97316';
        if ((cfg.cryo || 0) > 0) return '#22d3ee';
        if ((cfg.lightning || 0) > 0) return '#c084fc';
        if ((cfg.wind || 0) > 0 || (cfg._refine?.forms?.wind?.rank || 0) > 0) return '#34d399';
        if ((cfg.scatter || 0) > 0 || cfg.isScatterChild) return '#facc15';
        if ((cfg.bounce || 0) > 0) return '#86efac';
        if ((cfg.pierce || 0) > 0) return '#fca5a5';
        if ((cfg.venom || 0) > 0) return '#84cc16';
        if ((cfg.overcharge || 0) > 0) return '#f59e0b';
        if ((cfg.echo || 0) > 0) return '#60a5fa';
        return '#94a3b8';
    }

    // Canvas 2D 兜底路径（原有逻辑提取）
    // @perf-impact: 三档均用普通合成，只有高档高层尾迹保留 1px 柔光。
    _drawTrailCanvas2D(ctx, perfQuality) {
        const trail = this.trail;
        if (!trail || trail.length < 2) return;
        const cfg = this.config || {};
        const trailColor = this._resolveTrailColor(cfg);
        const tier = Math.min(3, Math.floor((this.tierStat || 0) / 12));
        const baseWidth = Math.max(1.0, this.radius * (0.25 + tier * 0.06));
        const len = trail.length;
        const isLowQuality = perfQuality === 'low';
        const isHighQuality = perfQuality === 'high';
        const renderLimit = isLowQuality ? 6 : (isHighQuality ? len : 10);
        const startIndex = Math.max(1, len - renderLimit);
        const visibleSpan = Math.max(1, len - startIndex);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = trailColor;
        ctx.shadowBlur = isHighQuality && tier >= 2 ? _sb(1) : 0;

        for (let i = startIndex; i < len; i++) {
            const a = trail[i - 1];
            const b = trail[i];
            const t = (i - startIndex + 1) / visibleSpan;
            const alphaBase = isLowQuality ? 0.12 : (0.14 + tier * 0.04);
            const alpha = Math.max(isLowQuality ? 0.035 : 0.02, t * alphaBase);
            const width = Math.max(0.4, baseWidth * t);
            ctx.strokeStyle = `${trailColor}`;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = width;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
        }

        // S 级追加核心亮线
        if (tier >= 3 && isHighQuality) {
            ctx.shadowBlur = 0;
            for (let i = Math.max(startIndex, len - 5); i < len; i++) {
                const a = trail[i - 1];
                const b = trail[i];
                const t = i / (len - 1);
                ctx.strokeStyle = '#ffffff';
                ctx.globalAlpha = 0.16 * t;
                ctx.lineWidth = Math.max(0.6, baseWidth * 0.30 * t);
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    static resolvePerfQuality() {
        const g = (typeof window !== 'undefined' && window.game)
            ? window.game
            : ((typeof game !== 'undefined') ? game : null);
        return (g && g.perfQualityLevel) || 'high';
    }

    static resolveAccentColors(config, fallbackColor = '#94a3b8') {
        const colors = [];

        if (!config) return [fallbackColor];
        if (config.type === 'rainbow') {
            colors.push('#fca5a5', '#facc15', '#4ade80', '#60a5fa', '#c084fc');
        }
        if (config.explosive) colors.push('#ef4444');
        if ((config.pyro || 0) > 0) colors.push('#f97316');
        if ((config.cryo || 0) > 0) colors.push('#22d3ee');
        if ((config.lightning || 0) > 0) colors.push('#a855f7');
        if ((config.wind || 0) > 0 || (config._refine?.forms?.wind?.rank || 0) > 0) colors.push('#34d399');
        if ((config.flying_sword || 0) > 0 || (config._refine?.forms?.sword?.rank || 0) > 0) colors.push('#38bdf8');
        if ((config.pierce || 0) > 0) colors.push('#fb7185');
        if ((config.bounce || 0) > 0) colors.push('#22c55e');
        if ((config.scatter || 0) > 0 || config.isScatterChild) colors.push('#facc15');
        if ((config.venom || 0) > 0) colors.push('#84cc16');
        if ((config.overcharge || 0) > 0) colors.push('#f59e0b');
        if ((config.echo || 0) > 0) colors.push('#c084fc');

        const uniqueColors = [...new Set(colors.filter(Boolean))];
        return uniqueColors.length > 0 ? uniqueColors : [fallbackColor];
    }

    static resolveProjectileMaterial(config, mainColor, glowColor) {
        const accents = Projectile.resolveAccentColors(config, glowColor);
        let shell = '#1e293b';
        let edge = 'rgba(180, 145, 82, 0.78)';
        let edgeDim = 'rgba(100, 116, 139, 0.72)';
        let core = accents[0] || glowColor || '#94a3b8';

        if (config.explosive) {
            shell = '#38201d';
            edge = 'rgba(248, 113, 113, 0.78)';
        } else if ((config.pyro || 0) > 0) {
            shell = '#31241b';
            edge = 'rgba(217, 119, 6, 0.82)';
        } else if ((config.cryo || 0) > 0 || config.isLaser) {
            shell = '#172633';
            edge = 'rgba(125, 211, 252, 0.78)';
        } else if ((config.lightning || 0) > 0 || (config.echo || 0) > 0 || config.type === 'rainbow') {
            shell = '#241b34';
            edge = 'rgba(192, 132, 252, 0.74)';
        } else if ((config.wind || 0) > 0 || (config.venom || 0) > 0) {
            shell = '#172a24';
            edge = 'rgba(52, 211, 153, 0.74)';
        } else if ((config.scatter || 0) > 0 || config.isScatterChild || (config.overcharge || 0) > 0) {
            shell = '#302614';
            edge = 'rgba(250, 204, 21, 0.72)';
        } else if ((config.pierce || 0) > 0) {
            shell = '#2f2326';
            edge = 'rgba(251, 113, 133, 0.72)';
        } else if ((config.bounce || 0) > 0) {
            shell = '#1d2b22';
            edge = 'rgba(74, 222, 128, 0.68)';
        } else if (mainColor && mainColor !== 'rainbow') {
            core = mainColor;
        }

        return {
            accents,
            shell,
            shellShadow: 'rgba(2, 6, 23, 0.72)',
            socket: 'rgba(2, 6, 23, 0.82)',
            edge,
            edgeDim,
            core,
            glint: 'rgba(226, 232, 240, 0.48)'
        };
    }

    static traceProjectileShape(ctx, shapeType, radius) {
        if (shapeType === 'arrow') {
            const arrowScale = 1.8;
            ctx.moveTo(radius * arrowScale, 0);
            ctx.lineTo(-radius * 0.8, radius * 0.7);
            ctx.lineTo(-radius * 0.3, 0);
            ctx.lineTo(-radius * 0.8, -radius * 0.7);
        } else if (shapeType === 'star') {
            const outerR = radius * 1.08;
            const innerR = radius * 0.48;
            for (let i = 0; i < 8; i++) {
                const a = -Math.PI / 2 + i * Math.PI / 4;
                const r = i % 2 === 0 ? outerR : innerR;
                const px = Math.cos(a) * r;
                const py = Math.sin(a) * r;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
        } else if (shapeType === 'crystal') {
            ctx.moveTo(0, -radius * 1.3);
            ctx.lineTo(radius * 0.8, 0);
            ctx.lineTo(0, radius * 1.3);
            ctx.lineTo(-radius * 0.8, 0);
        } else {
            ctx.arc(0, 0, radius, 0, Math.PI * 2);
        }
    }

    static drawAlchemicalDetails(ctx, shapeType, radius, material, isLowQuality, isHighQuality) {
        // @perf-impact: projectile alchemical casing - flat clipped strokes/fills only; glow is perfQualityLevel gated.
        ctx.save();
        ctx.beginPath();
        Projectile.traceProjectileShape(ctx, shapeType, radius);
        ctx.closePath();
        ctx.clip();
        ctx.globalAlpha = isLowQuality ? 0.28 : 0.38;
        ctx.fillStyle = material.shellShadow;
        ctx.fillRect(-radius * 1.7, radius * 0.05, radius * 3.4, radius * 1.65);

        ctx.globalAlpha = isLowQuality ? 0.16 : 0.28;
        ctx.strokeStyle = material.glint;
        ctx.lineWidth = Math.max(0.7, radius * 0.06);
        ctx.beginPath();
        ctx.moveTo(-radius * 0.78, -radius * 0.18);
        ctx.lineTo(radius * 0.54, -radius * 0.48);
        ctx.moveTo(-radius * 0.46, radius * 0.52);
        ctx.lineTo(radius * 0.82, radius * 0.22);
        if (isHighQuality) {
            ctx.moveTo(-radius * 0.86, radius * 0.04);
            ctx.lineTo(-radius * 0.52, -radius * 0.34);
            ctx.moveTo(radius * 0.38, radius * 0.48);
            ctx.lineTo(radius * 0.74, radius * 0.10);
        }
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.shadowBlur = isLowQuality ? 0 : _sb(isHighQuality ? 5 : 2);
        ctx.shadowColor = material.core;
        ctx.fillStyle = material.socket;
        ctx.strokeStyle = material.edge;
        ctx.lineWidth = Math.max(0.9, radius * 0.11);
        ctx.beginPath();
        if (shapeType === 'arrow') {
            ctx.ellipse(-radius * 0.08, 0, radius * 0.46, radius * 0.32, 0, 0, Math.PI * 2);
        } else if (shapeType === 'star') {
            ctx.moveTo(0, -radius * 0.50);
            ctx.lineTo(radius * 0.42, 0);
            ctx.lineTo(0, radius * 0.50);
            ctx.lineTo(-radius * 0.42, 0);
            ctx.closePath();
        } else if (shapeType === 'crystal') {
            ctx.moveTo(0, -radius * 0.62);
            ctx.lineTo(radius * 0.38, 0);
            ctx.lineTo(0, radius * 0.62);
            ctx.lineTo(-radius * 0.38, 0);
            ctx.closePath();
        } else {
            ctx.arc(0, 0, radius * 0.48, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();

        ctx.shadowBlur = isLowQuality ? 0 : _sb(isHighQuality ? 6 : 3);
        ctx.fillStyle = material.core;
        ctx.beginPath();
        if (shapeType === 'star') {
            ctx.moveTo(0, -radius * 0.26);
            ctx.lineTo(radius * 0.22, 0);
            ctx.lineTo(0, radius * 0.26);
            ctx.lineTo(-radius * 0.22, 0);
            ctx.closePath();
        } else if (shapeType === 'crystal') {
            ctx.moveTo(0, -radius * 0.34);
            ctx.lineTo(radius * 0.22, 0);
            ctx.lineTo(0, radius * 0.34);
            ctx.lineTo(-radius * 0.22, 0);
            ctx.closePath();
        } else {
            ctx.arc(0, 0, radius * 0.25, 0, Math.PI * 2);
        }
        ctx.fill();

        if (!isLowQuality) {
            ctx.globalAlpha = 0.78;
            ctx.fillStyle = material.glint;
            ctx.beginPath();
            ctx.arc(-radius * 0.10, -radius * 0.12, Math.max(1, radius * 0.07), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    static drawScatterSplitterDetails(ctx, radius, material, isLowQuality, isHighQuality) {
        // @perf-impact: scatter projectile splitter glyph - flat strokes only; no gradients, particles, or extra budgets.
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = isLowQuality ? 0.34 : 0.48;
        ctx.strokeStyle = material.edge;
        ctx.lineWidth = Math.max(0.7, radius * 0.075);
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 2;
            ctx.moveTo(Math.cos(a) * radius * 0.44, Math.sin(a) * radius * 0.44);
            ctx.lineTo(Math.cos(a) * radius * 0.86, Math.sin(a) * radius * 0.86);
        }
        ctx.stroke();
        if (isHighQuality) {
            ctx.globalAlpha = 0.40;
            ctx.fillStyle = material.core;
            for (let i = 0; i < 4; i++) {
                const a = Math.PI / 4 + i * Math.PI / 2;
                ctx.beginPath();
                ctx.arc(Math.cos(a) * radius * 0.55, Math.sin(a) * radius * 0.55, Math.max(0.7, radius * 0.055), 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    static drawVisuals(ctx, x, y, radius, config, rotation, intensity, deformation = {x:1, y:1}, integrity = 1.0, crackSeed = [], windBladeAngle = 0) {
        // @section:draw_entry_transform - 坐标变换入口（translate + rotate），确定绘制坐标系
        const perfQuality = Projectile.resolvePerfQuality();
        const isLowQuality = perfQuality === 'low';
        const isHighQuality = perfQuality === 'high';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rotation);
        // [fix] 重构为 if-else 结构，确保每条执行路径只有一个顶层 restore
        if (config.type === 'flying_sword') {
            // @section:draw_flying_sword - 飞剑完整绘制：剑身/剑格/剑柄/剑首/剑穗（独立 restore+return）
            // 修正角度：假设画笔是朝右(0度)画的，如果原图是朝上则需旋转
            // 这里我们直接画朝右的剑，与 velocity 方向一致
            const scale = radius / 6; // 根据半径动态调整大小 (基础半径约7~10)
            // 1. 剑身发光 (Spirit Aura) - 随耐久度减弱
            ctx.shadowBlur = isLowQuality ? 0 : _sb(15 * intensity * integrity);
            ctx.shadowColor = '#0ea5e9'; // 青色光晕
            // 2. 剑身 (Blade) - 双刃剑，指向右侧
            ctx.beginPath();
            ctx.moveTo(32 * scale, 0);       // 剑尖 (最右)
            ctx.lineTo(8 * scale, -4 * scale); // 上刃
            ctx.lineTo(-12 * scale, -4 * scale); // 剑身后段
            ctx.lineTo(-12 * scale, 4 * scale);  // 剑身后段
            ctx.lineTo(8 * scale, 4 * scale);  // 下刃
            ctx.closePath();
            // 剑刃金属渐变 (横向)
            const bladeGrad = ctx.createLinearGradient(-10 * scale, -5*scale, -10 * scale, 5*scale);
            bladeGrad.addColorStop(0, '#e0f2fe');   // 亮白边缘
            bladeGrad.addColorStop(0.5, '#0284c7'); // 深青中脊 (立体感)
            bladeGrad.addColorStop(1, '#e0f2fe');   // 亮白边缘
            ctx.fillStyle = bladeGrad;
            ctx.fill();
            // 剑脊线 (Ridge)
            ctx.beginPath();
            ctx.moveTo(30 * scale, 0);
            ctx.lineTo(-12 * scale, 0);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            // 3. 剑格 (Guard) - 祥云/蝙蝠纹饰
            ctx.shadowBlur = isLowQuality ? 0 : _sb(5);
            ctx.shadowColor = '#f59e0b';
            ctx.fillStyle = '#fbbf24'; // 金色
            ctx.beginPath();
            // 画一个横向的菱形或云纹
            ctx.moveTo(-10 * scale, 0);
            ctx.quadraticCurveTo(-10 * scale, -10 * scale, -14 * scale, -8 * scale); // 上翼
            ctx.lineTo(-14 * scale, 8 * scale); // 下翼
            ctx.quadraticCurveTo(-10 * scale, 10 * scale, -10 * scale, 0);
            ctx.fill();
            // 4. 剑柄 (Hilt)
            ctx.fillStyle = '#451a03'; // 深褐色木柄
            ctx.fillRect(-22 * scale, -2 * scale, 10 * scale, 4 * scale);
            // 5. 剑首 (Pommel)
            ctx.beginPath();
            ctx.arc(-24 * scale, 0, 3 * scale, 0, Math.PI * 2);
            ctx.fillStyle = '#fbbf24';
            ctx.fill();
            // 6. 剑穗 (Tassel) - 随时间飘动的红穗
            // 使用 Math.sin 模拟风吹效果
            const time = Date.now() / 100;
            const swing = Math.sin(time) * 3 * scale;
            ctx.beginPath();
            ctx.moveTo(-26 * scale, 0); // 连接剑首
            // 贝塞尔曲线模拟向后飘动 (向左)
            ctx.bezierCurveTo(
                -35 * scale, swing,           // 控制点1
                -40 * scale, -swing,          // 控制点2
                -50 * scale, swing * 0.5      // 终点
            );
            ctx.shadowColor = '#ef4444';
            ctx.shadowBlur = isLowQuality ? 0 : _sb(5);
            ctx.strokeStyle = '#ef4444'; // 红色
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.restore(); // [bugfix] flying_sword 分支必须自行 restore，否则跳过 else 块时状态栈泄漏，导致后续 sonSwords/特效跟随大宝剑坐标系渲染
            return; // flying_sword 分支结束，直接返回
        } else {
        
        // @section:draw_shape_and_color_resolve - 形状类型与颜色决策（shapeType / mainColor / glowColor）
        // 1. 确定形状
        let shapeType = 'circle';
        if (config.pierce > 0) shapeType = 'arrow';
        if (config.scatter > 0 || config.isScatterChild) shapeType = 'star';
        if (config.isLaser) shapeType = 'orb';
        if (config.isMatryoshka) shapeType = 'matryoshka';
        if (config.wind) shapeType = 'crystal'; // 风属性使用菱形

        // 2. 决定颜色
        let mainColors = [];
        let glowColors = [];
        
        if (config.isLaser) { 
            mainColors.push('#ffffff'); // 核心纯白
            glowColors.push(CONFIG.colors.laser); // 外圈天蓝
        }
        if (config.type === 'rainbow') { mainColors.push('rainbow'); glowColors.push('#ffffff'); }
        if (config.explosive) { mainColors.push('#fff'); glowColors.push('#ef4444'); }
        if (config.pyro > 0) { mainColors.push('#fdba74'); glowColors.push('#f97316'); }
        if (config.cryo > 0) { mainColors.push('#cffafe'); glowColors.push('#06b6d4'); }
        if (config.lightning > 0) { mainColors.push('#f3e8ff'); glowColors.push('#c084fc'); }
        if (config.wind) { mainColors.push('#d1fae5'); glowColors.push('#34d399'); } // 风属性颜色
        if (config.venom > 0) { mainColors.push('#ecfccb'); glowColors.push('#84cc16'); }
        if (config.overcharge > 0) { mainColors.push('#fef3c7'); glowColors.push('#f59e0b'); }
        if (config.echo > 0) { mainColors.push('#f3e8ff'); glowColors.push('#c084fc'); }
        // [Ver 17.0 B1] 散射主色保真：仅「纯物理散射弹」补暖金；带火/冰/电/毒/风/飞剑/激光元素身份时保留元素主色
        const hasElementIdentity = (config.pyro || 0) > 0
            || (config.cryo || 0) > 0
            || (config.lightning || 0) > 0
            || (config.venom || 0) > 0
            || (config.wind || 0) > 0
            || (config.flying_sword || 0) > 0
            || (Number(config?._refine?.forms?.sword?.rank) || 0) > 0
            || (Number(config?._refine?.forms?.wind?.rank) || 0) > 0
            || config.isLaser === true
            || config.type === 'flying_sword';
        if ((config.scatter > 0 || config.isScatterChild) && !hasElementIdentity) {
            mainColors.push('#fef3c7'); glowColors.push('#eab308');
        }
        if (config.pierce > 0 && mainColors.length === 0) { mainColors.push('#fee2e2'); glowColors.push('#ef4444'); }
        if (mainColors.length === 0) {
            if (config.bounce > 0) { mainColors.push('#dcfce7'); glowColors.push('#22c55e'); }
            else { mainColors.push('#f1f5f9'); glowColors.push('#94a3b8'); }
        }
        let mainColor = mainColors[mainColors.length - 1];
        let glowColor = glowColors[glowColors.length - 1];
        if (config.explosive && integrity > 0.1) {
            const time = Date.now();
            const pulse = (Math.sin(time / 50) + 1) / 2; 
            if (pulse > 0.7) {
                mainColors[mainColors.length - 1] = '#ffffff'; 
                glowColors[glowColors.length - 1] = '#fca5a5'; 
                intensity *= 1.5; 
            }
            mainColor = mainColors[mainColors.length - 1];
            glowColor = glowColors[glowColors.length - 1];
            const scaleMod = 1.0 + pulse * 0.15;
            deformation.x *= scaleMod;
            deformation.y *= scaleMod;
            const shakeAmount = 1.5; 
            ctx.translate((Math.random() - 0.5) * shakeAmount, (Math.random() - 0.5) * shakeAmount);
        }
        const material = Projectile.resolveProjectileMaterial(config, mainColor, glowColor);
        // @section:draw_orb_special - 光球(orb)特殊渲染：脉冲光晕 + 纯白核心（独立 restore）
        // ---  光球的特殊渲染逻辑 (绑定特效) ---
        if (shapeType === 'orb') {  // [fix] 此 if 在 else 块内，与 flying_sword 互斥
            const time = Date.now() / 200;
            const pulse = Math.sin(time) * 0.1 + 1.0; 
            const laserPower = config.laser || 0;
            const sizeMod = 1 + (laserPower * 0.1); 
            ctx.globalCompositeOperation = isHighQuality ? 'lighter' : 'source-over';
            ctx.shadowBlur = isLowQuality ? 0 : _sb(14 * intensity * sizeMod);
            ctx.shadowColor = glowColor;
            ctx.fillStyle = glowColor;
            ctx.globalAlpha = isLowQuality ? 0.16 : 0.28;
            ctx.beginPath();
            ctx.arc(0, 0, radius * 1.2 * pulse * sizeMod, 0, Math.PI * 2);
            ctx.fill();
            if (!isLowQuality) {
                ctx.globalAlpha = 0.46;
                ctx.lineWidth = Math.max(1, radius * 0.16);
                ctx.strokeStyle = material.edge;
                ctx.beginPath();
                ctx.arc(0, 0, radius * 1.02 * pulse * sizeMod, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.globalCompositeOperation = 'source-over';
            // @perf-impact: laser orb alchemical shell - flat rings only; glow remains perfQualityLevel gated.
            ctx.shadowBlur = isLowQuality ? 0 : _sb(6);
            ctx.shadowColor = material.core;
            ctx.fillStyle = material.shell;
            ctx.globalAlpha = 0.94;
            ctx.beginPath();
            ctx.arc(0, 0, radius * 0.92 * sizeMod, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = Math.max(1, radius * 0.12);
            ctx.strokeStyle = isLowQuality ? material.edgeDim : material.edge;
            ctx.stroke();
            ctx.shadowBlur = isLowQuality ? 0 : _sb(4);
            ctx.fillStyle = material.socket;
            ctx.globalAlpha = 1.0;
            ctx.beginPath();
            ctx.arc(0, 0, radius * 0.56 * sizeMod, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = Math.max(0.8, radius * 0.08);
            ctx.strokeStyle = material.edge;
            ctx.stroke();
            ctx.shadowBlur = isLowQuality ? 0 : _sb(6);
            ctx.fillStyle = material.core;
            ctx.beginPath();
            ctx.arc(0, 0, radius * 0.30 * sizeMod, 0, Math.PI * 2);
            ctx.fill();
            if (isHighQuality) {
                ctx.globalAlpha = 0.65;
                ctx.lineWidth = Math.max(1, radius * 0.12);
                ctx.strokeStyle = material.glint;
                ctx.beginPath();
                ctx.moveTo(-radius * 0.46 * sizeMod, -radius * 0.18 * sizeMod);
                ctx.quadraticCurveTo(0, -radius * 0.48 * sizeMod, radius * 0.46 * sizeMod, -radius * 0.18 * sizeMod);
                ctx.stroke();
            }
            ctx.restore(); // [bugfix] orb 分支必须自行 restore，否则 else 块被跳过时状态栈泄漏
        } else {
        // @section:draw_shape_fill - 形状绘制与填色：arrow/star/crystal/matryoshka/circle 分支 + 渐变/发光
        // 3. 绘制形状 (orb 的 else 分支，即正常绘制路径)
        ctx.scale(deformation.x, deformation.y);
        ctx.beginPath();
        Projectile.traceProjectileShape(ctx, shapeType, radius);
        ctx.closePath();
        ctx.shadowBlur = isLowQuality ? 0 : _sb(CONFIG.visuals.glowBase * intensity * integrity);
        ctx.shadowColor = material.core;
        ctx.fillStyle = material.shell;
        ctx.fill();
        if (integrity < 1.0) {
            ctx.fillStyle = `rgba(0, 0, 0, ${0.6 - 0.6 * integrity})`; 
            ctx.fill();
        }
        const accentColors = material.accents;
        // @perf-impact: projectile casing and accent ticks - perfQualityLevel gates glow/blend/tick count; no new CONFIG budget.
        ctx.save();
        ctx.shadowBlur = isLowQuality ? 0 : _sb(Math.max(1.5, 2.5 * intensity * integrity));
        ctx.shadowColor = material.core;
        ctx.lineWidth = Math.max(1, radius * 0.13);
        ctx.strokeStyle = isLowQuality ? material.edgeDim : material.edge;
        ctx.stroke();
        if (!isLowQuality) {
            ctx.globalAlpha = 0.5;
            ctx.lineWidth = Math.max(0.6, radius * 0.055);
            ctx.strokeStyle = material.edgeDim;
            ctx.stroke();
        }
        ctx.restore();
        Projectile.drawAlchemicalDetails(ctx, shapeType, radius, material, isLowQuality, isHighQuality);
        if (shapeType === 'star') {
            Projectile.drawScatterSplitterDetails(ctx, radius, material, isLowQuality, isHighQuality);
        }
        // [Ver 17.0 B1] 散射主弹 1px 暖金导引芯：副弹不画，主从身份在实战里也能一眼分辨
        if (config._scatterRole === 'main') {
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#efc75a';
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(1, Math.min(1.6, radius * 0.2)), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        // @perf-impact: Pure pyro bullet molten core - small flat fills and gated glow only; no particles or gradient rebuild.
        if (config.pyro > 0 && !config.explosive) {
            const time = Date.now() / 180;
            const corePulse = 1 + Math.sin(time) * 0.05;
            ctx.save();
            ctx.globalCompositeOperation = isHighQuality ? 'lighter' : 'source-over';
            ctx.shadowBlur = isLowQuality ? 0 : _sb(5 * intensity * integrity);
            ctx.shadowColor = '#f97316';
            ctx.fillStyle = 'rgba(251, 146, 60, 0.54)';
            ctx.beginPath();
            ctx.arc(0, 0, radius * 0.42 * corePulse, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
            ctx.beginPath();
            ctx.ellipse(-radius * 0.14, -radius * 0.14, radius * 0.22, radius * 0.15, -0.55, 0, Math.PI * 2);
            ctx.fill();
            if (!isLowQuality) {
                ctx.globalAlpha = 0.62;
                ctx.lineWidth = Math.max(0.8, radius * 0.08);
                ctx.strokeStyle = 'rgba(254, 215, 170, 0.78)';
                ctx.beginPath();
                ctx.arc(radius * 0.04, radius * 0.03, radius * 0.32, Math.PI * 0.15, Math.PI * 0.88);
                ctx.stroke();
            }
            ctx.restore();
        }
        if (config.cryo > 0) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
            ctx.beginPath();
            if (shapeType === 'arrow') {
                ctx.moveTo(0, -radius * 0.25); ctx.lineTo(radius*0.3, 0); ctx.lineTo(0, radius*0.25); ctx.lineTo(-radius*0.3, 0);
            } else if (shapeType === 'crystal') {
                ctx.moveTo(0, -radius * 0.6); 
                ctx.lineTo(radius * 0.3, 0); 
                ctx.lineTo(0, radius * 0.6); 
                ctx.lineTo(-radius * 0.3, 0);
            } else {
                for(let i=0; i<6; i++) {
                    const a = i * Math.PI / 3;
                    const r = radius * 0.5;
                    ctx.lineTo(Math.cos(a)*r, Math.sin(a)*r);
                }
            }
            ctx.fill();
        }
        // @section:draw_damage_cracks - 耐久度低于 0.6 时绘制裂纹贝塞尔曲线
        if (integrity < 0.6 && crackSeed && crackSeed.length > 0) {
            ctx.save();
            ctx.shadowBlur = 0; 
            ctx.lineWidth = 1.5; 
            ctx.strokeStyle = 'rgba(30, 41, 59, 0.8)'; 
            ctx.beginPath();
            Projectile.traceProjectileShape(ctx, shapeType, radius);
            ctx.closePath();
            ctx.clip(); 
            crackSeed.forEach(seed => {
                ctx.beginPath();
                ctx.moveTo(0, 0); 
                const r = radius * seed.len;
                const endX = Math.cos(seed.angle) * r;
                const endY = Math.sin(seed.angle) * r;
                const midX = endX * 0.5 + Math.cos(seed.angle + Math.PI/2) * (radius * seed.jagged);
                const midY = endY * 0.5 + Math.sin(seed.angle + Math.PI/2) * (radius * seed.jagged);
                ctx.lineTo(midX, midY);
                ctx.lineTo(endX, endY);
                ctx.stroke();
            });
            ctx.restore();
        }
        if (config.bounce > 0 && integrity < 0.2) {
            ctx.beginPath();
            Projectile.traceProjectileShape(ctx, shapeType, radius);
            ctx.closePath();
            ctx.strokeStyle = material.edgeDim;
            ctx.lineWidth = 2;
            ctx.stroke(); 
        }
        if (!isLowQuality) {
            ctx.save();
            ctx.globalAlpha = 0.45;
            ctx.lineWidth = Math.max(0.8, radius * 0.12);
            ctx.strokeStyle = material.glint;
            ctx.beginPath();
            if (shapeType === 'arrow') {
                ctx.moveTo(radius * 0.65, -radius * 0.16);
                ctx.lineTo(-radius * 0.12, -radius * 0.28);
            } else {
                ctx.arc(-radius * 0.18, -radius * 0.22, radius * 0.52, Math.PI * 1.05, Math.PI * 1.62);
            }
            ctx.stroke();
            ctx.restore();
        }
        const tickLimit = isLowQuality ? 0 : (isHighQuality ? Math.min(accentColors.length, 5) : Math.min(accentColors.length, 3));
        if (tickLimit > 1) {
            ctx.save();
            ctx.globalCompositeOperation = isHighQuality ? 'lighter' : 'source-over';
            ctx.shadowBlur = isHighQuality ? _sb(4) : 0;
            const tickRadius = Math.max(1.1, radius * 0.12);
            const orbitRadius = radius * (shapeType === 'arrow' ? 1.0 : 1.12);
            for (let i = 0; i < tickLimit; i++) {
                const angle = -Math.PI / 2 + (i * Math.PI * 2 / tickLimit);
                const tx = Math.cos(angle) * orbitRadius;
                const ty = Math.sin(angle) * orbitRadius;
                ctx.shadowColor = accentColors[i];
                ctx.fillStyle = accentColors[i];
                ctx.globalAlpha = isHighQuality ? 0.68 : 0.54;
                ctx.beginPath();
                ctx.arc(tx, ty, tickRadius, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
        if (config.lightning > 0) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalCompositeOperation = isLowQuality ? 'source-over' : 'lighter';
            const baseArcCount = 1 + Math.floor(config.lightning / 2);
            const arcCount = isLowQuality ? 1 : (isHighQuality ? baseArcCount : Math.min(2, baseArcCount));
            ctx.shadowBlur = isLowQuality ? 0 : _sb(8 + config.lightning);
            ctx.shadowColor = '#a855f7'; 
            ctx.strokeStyle = '#e9d5ff'; 
            for (let k = 0; k < arcCount; k++) {
                ctx.beginPath();
                const startAngle = Math.random() * Math.PI * 2;
                const arcLen = 0.5 + Math.random() * 0.5; 
                const segments = isLowQuality ? 2 : (3 + Math.floor(Math.random() * 2));
                for (let i = 0; i <= segments; i++) {
                    const t = i / segments;
                    const currentAngle = startAngle + t * arcLen;
                    const jitter = (Math.random() - 0.5) * (radius * 0.3);
                    const dist = radius * 1.2 + jitter;
                    const px = Math.cos(currentAngle) * dist;
                    const py = Math.sin(currentAngle) * dist;
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.lineWidth = isLowQuality ? 0.8 : (0.8 + Math.random() * 1.2);
                ctx.stroke();
            }
            if (!isLowQuality && Math.random() < 0.2) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
                ctx.beginPath();
                ctx.arc(0, 0, radius * 0.8, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
        if (config.isMatryoshka) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#d946ef'; 
            ctx.beginPath(); ctx.arc(0, -radius*0.2, radius*0.4, 0, Math.PI*2); ctx.fill(); 
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; 
            ctx.beginPath(); ctx.arc(0, 0, radius*0.8, 0, Math.PI*2); ctx.stroke();
        }
        // @section:draw_wind_blades - 风属性环绕风刃特效：弯月形风刃按轨道旋转（兼容原生 wind 与精炼疾风）
        // 风属性环绕风刃特效
        const effectiveWindVisual = Math.max(Number(config.wind) || 0, Number(config._refine?.forms?.wind?.rank) || 0);
        if (effectiveWindVisual > 0) {
            ctx.save();
            ctx.shadowBlur = isLowQuality ? 0 : _sb(isHighQuality ? 10 : 5);
            ctx.shadowColor = '#34d399';
            const maxBlades = isLowQuality ? 3 : (isHighQuality ? 6 : 4);
            const bladeCount = Math.min(3 + effectiveWindVisual, maxBlades); // 根据风属性等级决定风刃数量
            const orbitRadius = radius * 1.8; // 环绕轨道半径
            
            for (let i = 0; i < bladeCount; i++) {
                const angle = windBladeAngle + (i * Math.PI * 2 / bladeCount);
                const bladeX = Math.cos(angle) * orbitRadius;
                const bladeY = Math.sin(angle) * orbitRadius;
                
                ctx.save();
                ctx.translate(bladeX, bladeY);
                ctx.rotate(angle + Math.PI / 2); // 风刃沿切线方向
                
                // 绘制弯月形风刃
                ctx.strokeStyle = '#d1fae5';
                ctx.fillStyle = 'rgba(209, 250, 229, 0.3)';
                ctx.lineWidth = 1.5;
                ctx.lineCap = 'round';
                
                const bladeLength = radius * 0.8;
                const bladeCurve = radius * 0.3;
                
                ctx.beginPath();
                ctx.moveTo(-bladeLength/2, 0);
                ctx.quadraticCurveTo(0, bladeCurve, bladeLength/2, 0);
                ctx.quadraticCurveTo(0, bladeCurve * 0.5, -bladeLength/2, 0);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                
                ctx.restore();
            }
            
            ctx.restore();
        }
         ctx.restore();
        } // [fix] 关闭 orb else 块
        } // [fix] 关闭 flying_sword else 块
    } // drawVisuals 函数结束
}

// ==================== 导出 ====================
export { Projectile };
