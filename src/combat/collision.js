/**
 * @file collision.js
 * @description 碰撞检测模块 —— 从 combat_system.js 拆分出的碰撞检测函数。
 *
 * 包含：
 *  - 敌人移动碰撞检测（AABB + 边界检测）
 *  - 激光射线检测（墙壁反射面 + 护盾敌人）
 *  - 激光穿透伤害处理（线段与敌人的碰撞判定）
 *  - 激光折射任务生成（击中敌人后概率触发，消耗 bounce 层数）
 *
 * 使用方式：通过 window.CollisionSystem 访问，或直接 import。
 * 所有方法均以 mixin 形式设计，需绑定到 Game 实例（this）上调用。
 */

import { hasRelic, laserWidthMult, frozenHitMult, bounceHitMult } from '../relic_passives.js';
import { CONFIG } from '../config.js';
import { Vec2 } from '../entities.js';
import { getLaserBeamWidth, traceEnemyContact } from './collision_shapes.js';
import * as AttrScalingV2 from './attribute_scaling.js';

// [Ver 17.2] 子弹自身分阶强化 / 精炼专精词条读取（符文属性共鸣已取消，本文件不再读 this.activeElementResonances）
function _v172AttrPerks(recipe) {
    try {
        if (typeof AttrScalingV2.resolveBulletAttrPerks === 'function') {
            return AttrScalingV2.resolveBulletAttrPerks(recipe) || {};
        }
    } catch (err) { /* 契约未就位时降级为无加成 */ }
    return {};
}

function _v172AffixLevel(recipe, attrKey) {
    const mastery = recipe && typeof recipe === 'object' ? recipe._refinementMastery : null;
    const entry = mastery && typeof mastery === 'object' ? mastery[attrKey] : null;
    const lv = Math.floor(Number(entry && entry.level) || 0);
    return Math.max(0, Math.min(4, lv));
}

// ═══════════════════════════════════════════════════════════════════════════
// [v15.4] 玩家弹 / 激光 × 活体晶石敌晶弹 · 纯碰撞函数（03 §A.4）
//
// 约定（全部来自 CONFIG.balance.livingEnemies，本文件不写死速度/寿命/上限）：
//  - 只有 `state === 'flight'` 的晶弹可被拦截（telegraph / reflected / dead 不行）。
//  - 玩家弹已在本次拦截中耗尽（`_spentOnIntercept`）或已失效时不再结算。
//  - 圆对圆半径 = 玩家弹半径 + 晶弹半径（默认 CONFIG.balance.livingEnemies.shots.crystalRadiusPx）。
//  - 同一「玩家弹 × 晶弹」在 shots.dedupeFrames` 帧内只结算 1 次 —— 这里提供纯判定，
//    帧间隔去重由调用方（combat_updateEnemyProjectiles 的运行时）记账，函数本身不改任何状态。
//  - 非有限坐标 / 缺字段 / 对象传入 → 一律返回 false，绝不抛异常。
// ═══════════════════════════════════════════════════════════════════════════

function _livingShotsCfg() {
    const living = CONFIG && CONFIG.balance && CONFIG.balance.livingEnemies;
    return (living && living.shots) || {};
}

/** 统一取点：{x,y} / {pos:{x,y}} / {center:{x,y}} / 直接 {x,y} */
function _collidePointOf(value) {
    if (!value || typeof value !== 'object') return null;
    const direct = { x: Number(value.x), y: Number(value.y) };
    if (Number.isFinite(direct.x) && Number.isFinite(direct.y)) return direct;
    return _collidePointOf(value.pos) || _collidePointOf(value.center) || null;
}

/** 晶弹半径：shot.radius / shot.r / 配置默认值 */
function _crystalShotRadius(shot, options = {}) {
    const explicit = Number(options.crystalRadiusPx ?? shot?.radius ?? shot?.r);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const fromCfg = Number(_livingShotsCfg().crystalRadiusPx);
    if (Number.isFinite(fromCfg) && fromCfg > 0) return fromCfg;
    return Number(CONFIG?.physics?.bulletRadius) || 1;
}

/** 晶弹是否处于可被拦截状态（起飞中、hp>0、坐标有限） */
function _isCrystalShotInterceptable(shot) {
    if (!shot || typeof shot !== 'object') return false;
    if (!_collidePointOf(shot)) return false;
    const state = shot.state ?? shot.status;
    if (typeof state === 'string' && state !== 'flight') return false;
    const hp = Number(shot.hp);
    if (Number.isFinite(hp) && hp <= 0) return false;
    return true;
}

/** 形状识别：只有带晶弹字段的对象才按「晶弹」解释，避免把线段终点误判成晶弹 */
function _looksLikeCrystalShot(value) {
    if (!value || typeof value !== 'object') return false;
    return value.hp !== undefined || value.archetype !== undefined
        || value.state !== undefined || value.status !== undefined
        || value.charge !== undefined || value.crystal !== undefined;
}

/**
 * 玩家弹 × 晶弹（圆对圆）。
 *
 * @param {object} projectile - Projectile（需 pos、radius、active）
 * @param {object} crystalShot - 晶弹（pos|{x,y}，hp，state:'flight'）
 * @param {object} [options] - { crystalRadiusPx } 覆盖晶弹半径
 * @returns {boolean} 是否相交（纯函数，无副作用）
 */
export function collideProjectileVsCrystalShot(projectile, crystalShot, options = {}) {
    if (!projectile || typeof projectile !== 'object') return false;
    if (projectile.active === false || projectile.dead === true) return false;
    if (projectile._spentOnIntercept === true) return false;
    if (!_isCrystalShotInterceptable(crystalShot)) return false;
    const p = _collidePointOf(projectile);
    const s = _collidePointOf(crystalShot);
    if (!p || !s) return false;
    const bulletR = Number(projectile.radius);
    const baseBulletR = Number(CONFIG?.physics?.bulletRadius) || 0;
    const rSum = (Number.isFinite(bulletR) && bulletR > 0 ? bulletR : baseBulletR) + _crystalShotRadius(crystalShot, options);
    if (!Number.isFinite(rSum) || rSum <= 0) return false;
    const dx = s.x - p.x;
    const dy = s.y - p.y;
    return dx * dx + dy * dy <= rSum * rSum;
}

function _beamEndpoints(a, b) {
    // (beamObject, shot, opts) 形式
    if (a && typeof a === 'object' && (a.start || a.from || Number.isFinite(Number(a.x1)))) {
        const start = _collidePointOf(a.start || a.from) || { x: Number(a.x1), y: Number(a.y1) };
        const end = _collidePointOf(a.end || a.to) || { x: Number(a.x2), y: Number(a.y2) };
        if (!Number.isFinite(start.x) || !Number.isFinite(start.y) || !Number.isFinite(end.x) || !Number.isFinite(end.y)) return null;
        return { start, end };
    }
    // 射线形式：{pos, dir, length|maxDist}
    if (a && typeof a === 'object' && a.pos && a.dir) {
        const origin = _collidePointOf(a.pos);
        const dx = Number(a.dir.x);
        const dy = Number(a.dir.y);
        const len = Number(a.length ?? a.maxDist ?? a.remainLen);
        if (!origin || !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(len) || len <= 0) return null;
        return { start: origin, end: { x: origin.x + dx * len, y: origin.y + dy * len } };
    }
    // (start, end, shot, opts) 形式
    const start = _collidePointOf(a);
    const end = _collidePointOf(b);
    if (!start || !end) return null;
    return { start, end };
}

/** 点到线段最短距离的平方 */
function _pointSegmentDistSq(p, start, end) {
    const vx = end.x - start.x;
    const vy = end.y - start.y;
    const lenSq = vx * vx + vy * vy;
    if (!(lenSq > 0)) {
        const dx = p.x - start.x;
        const dy = p.y - start.y;
        return dx * dx + dy * dy;
    }
    let t = ((p.x - start.x) * vx + (p.y - start.y) * vy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const dx = p.x - (start.x + vx * t);
    const dy = p.y - (start.y + vy * t);
    return dx * dx + dy * dy;
}

/**
 * 激光（线段）× 晶弹（圆）。每束每帧最多拦 1 发的「每束」计数由调用方维护。
 *
 * 两种调用形式（等价）：
 *   collideBeamVsCrystalShot(beam, crystalShot, options)
 *   collideBeamVsCrystalShot(start, end, crystalShot, options)
 *
 * @param {object|object} a - beam {start,end} | {from,to} | {x1,y1,x2,y2} | {pos,dir,length}，或起点
 * @param {object|object} b - crystalShot（两参数形式）或终点（四参数形式）
 * @param {object} [c] - options（两参数形式）或 crystalShot（四参数形式）
 * @param {object} [d] - options（四参数形式）
 * @returns {boolean} 是否相交（纯函数，无副作用）
 */
export function collideBeamVsCrystalShot(a, b, c = {}, d = {}) {
    let shot = null;
    let options = {};
    let endpoints = null;
    const bIsShot = _looksLikeCrystalShot(b);
    if (bIsShot) {
        shot = b;
        options = (c && typeof c === 'object') ? c : {};
        endpoints = _beamEndpoints(a, null);
    } else {
        shot = c;
        options = (d && typeof d === 'object') ? d : {};
        endpoints = _beamEndpoints(a, b);
    }
    if (!endpoints || !_isCrystalShotInterceptable(shot)) return false;
    const s = _collidePointOf(shot);
    if (!s) return false;
    const radius = _crystalShotRadius(shot, options);
    if (!Number.isFinite(radius) || radius < 0) return false;
    return _pointSegmentDistSq(s, endpoints.start, endpoints.end) <= radius * radius;
}

/**
 * @namespace CollisionSystem
 * @description 碰撞检测 mixin，挂载到 Game 实例上使用。
 */
export const CollisionSystem = {

    /** [v15.4] mixin 入口：玩家弹 × 晶弹（转发纯函数） */
    collideProjectileVsCrystalShot(projectile, crystalShot, options = {}) {
        return collideProjectileVsCrystalShot(projectile, crystalShot, options);
    },

    /** [v15.4] mixin 入口：激光 × 晶弹（转发纯函数） */
    collideBeamVsCrystalShot(a, b, c = {}, d = {}) {
        return collideBeamVsCrystalShot(a, b, c, d);
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 1. 敌人移动碰撞检测
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_tryMoveEnemy
     * @description 尝试移动敌人，确保其不超出边界且不与其他敌人重叠。
     *   使用 AABB（轴对齐包围盒）碰撞检测。
     * @param {Enemy} enemy - 要移动的敌人
     * @param {Vec2} delta - 移动向量
     * @returns {boolean} 是否成功移动
     */
    combat_tryMoveEnemy(enemy, delta) {
        if (!enemy || !enemy.active) return false;
        const newPos = enemy.pos.add(delta);
        const halfW = enemy.width / 2;
        const halfH = enemy.height / 2;
        const moveBounds = this.sys_getCombatBounds ? this.sys_getCombatBounds() : { left: 0, right: this.width };
        // 1. 边界检查 (确保不超出画布左右和上下边界)
        if (newPos.x - halfW < moveBounds.left || newPos.x + halfW > moveBounds.right) return false;
        if (newPos.y - halfH < 0 || newPos.y + halfH > this.height) return false;
        // 2. 碰撞检查 (确保不与其他活跃敌人重叠)
        // 使用简单的 AABB 碰撞检测
        const hasCollision = this.enemies.some(other => {
            if (other === enemy || !other.active) return false;

            return Math.abs(newPos.x - other.pos.x) < (enemy.width + other.width) * 0.45 &&
                   Math.abs(newPos.y - other.pos.y) < (enemy.height + other.height) * 0.45;
        });
        if (hasCollision) return false;
        // 3. 执行移动
        enemy.pos = newPos;
        return true;
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 2. 激光射线检测（反射面检测）
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_laser_castRay
     * @description 寻找最近的反射面（墙壁或带盾敌人）。
     *   用于激光射线追踪，决定激光在哪里折射或终止。
     * @param {Vec2} start - 射线起点
     * @param {Vec2} dir - 射线方向（单位向量）
     * @param {number} maxDist - 最大检测距离
     * @param {number} beamRadius - 当前光束半宽（世界坐标）
     * @returns {{ dist: number, hitType: string, normal: string|Vec2|null, enemy?: Enemy|null }}
     */
    combat_laser_castRay(start, dir, maxDist, beamRadius = 0) {
        let closest = { dist: maxDist, hitType: 'none', normal: null, enemy: null };
        const combatBounds = this.sys_getCombatBounds ? this.sys_getCombatBounds() : { left: 0, right: this.width };
        const leftBound = combatBounds.left + CONFIG.physics.bulletRadius;
        const rightBound = combatBounds.right - CONFIG.physics.bulletRadius;
        // 1. 检测墙壁
        // 左墙 (x=radius)
        if (dir.x < 0) {
            let d = (leftBound - start.x) / dir.x;
            if (d > 0 && d < closest.dist) closest = { dist: d, hitType: 'wall', normal: 'x' };
        }
        // 右墙 (x=width-radius)
        if (dir.x > 0) {
            let d = (rightBound - start.x) / dir.x;
            if (d > 0 && d < closest.dist) closest = { dist: d, hitType: 'wall', normal: 'x' };
        }
        // 顶墙 (y=radius)
        if (dir.y < 0) {
            let d = (CONFIG.physics.bulletRadius - start.y) / dir.y;
            if (d > 0 && d < closest.dist) closest = { dist: d, hitType: 'wall', normal: 'y' };
        }
        // 底墙 (y=height-radius) - 只有在有 CombatWall 遗物时才反弹
        if (this.hasCombatWall && dir.y > 0) {
            let d = (this.height - CONFIG.physics.bulletRadius - start.y) / dir.y;
            if (d > 0 && d < closest.dist) closest = { dist: d, hitType: 'wall', normal: 'y' };
        }
        // 2. 检测带盾敌人 (视为反射面)
        //    [V2 prism] 折光棱柱（prism 词条）也作为激光偏折面参与处理。
        this.enemies.forEach(e => {
            if (!e.active) return;
            if (!(e.affixes.includes('shield') || e.affixes.includes('prism'))) return;

            const hit = traceEnemyContact(e, start, dir, closest.dist, beamRadius);
            if (hit && hit.dist < closest.dist) {
                closest = { ...hit, hitType:e.affixes.includes('prism') ? 'prism' : 'shield', enemy:e };
            }
        });
        return closest;
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 3. 激光穿透伤害处理（线段与敌人碰撞）+ 折射任务生成
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_laser_processPenetration
     * @description 处理激光线段路径上所有普通敌人的穿透伤害，并在命中后尝试触发折射。
     *
     *   【照射词条激活时的特殊行为】：
     *     - 不穿透：激光命中第一个敌人后立即停止，不继续伤害后续敌人。
     *     - 强制随机折射：命中第一个敌人后，在折射搜寻半径内随机选取一个目标进行折射，
     *       不消耗 bounce 层数，折射方向每次重新计算（由持续照射状态机每 0.5s 重调本函数）。
     *     - 穿透层数改为伤害加深：每层 pierce 使该次命中伤害额外 +1%。
     *
     *   【普通模式（无照射词条）】：
     *     穿透衰减：第 n 个目标（0-indexed）受到的伤害 = 原始伤害 × (0.5)^n
     *     折射机制：每个被命中的敌人独立判定折射概率，触发时消耗 1 层 bounce。
     *
     * @param {Vec2} p1 - 线段起点
     * @param {Vec2} p2 - 线段终点
     * @param {Object} recipe - 子弹配方（包含 laser、explosive、pierce、bounce 等属性）
     * @param {number} remainLen - 当前射线的剩余长度（用于折射继承）
     * @param {number} bouncesLeft - 当前射线剩余的反弹次数
     * @param {Set<Enemy>} hitEnemiesSet - 本次激光（含所有折射链）已命中的敌人集合（防循环）
     * @param {number} currentWidth - 当前射线的视觉宽度（折射时衰减）
     * @param {number} refractionDepth - 当前折射深度（0 为主射线），用于概率衰减计算
     * @returns {{ refractionTasks: Array, bouncesLeft: number }}
     *   refractionTasks: 折射任务列表，每项为 { startPos, dir, remainLen, recipe, bouncesLeft, hitEnemiesSet, width, refractionDepth }
     *   bouncesLeft: 处理后剩余的反弹次数（已被折射消耗）
     */
    combat_laser_processPenetration(p1, p2, recipe, remainLen = 0, bouncesLeft = 0, hitEnemiesSet = null, currentWidth = null, refractionDepth = 0, skipDamage = false, chargeShotId = null, bouncesUsed = refractionDepth) {
        const random = this.combatRandom || Math.random;
        // @perf-impact: inherit an already widened refracted beam, never multiply its width twice.
        const laserVisualWidth = currentWidth ?? (getLaserBeamWidth(recipe) * laserWidthMult(this));
        const laserLogicRadius = laserVisualWidth / 2;
        const bounceMult = bounceHitMult(this, bouncesUsed);

        // 初始化已命中集合（首次调用时创建）
        if (!hitEnemiesSet) hitEnemiesSet = new Set();

        const hits = [];
        const length = p1.dist(p2);
        if (!length) return { refractionTasks: [], bouncesLeft };
        const dir = new Vec2((p2.x-p1.x)/length, (p2.y-p1.y)/length);
        for (const enemy of this.enemies) {
            if (!enemy.active) continue;
            const hit = traceEnemyContact(enemy, p1, dir, length, laserLogicRadius, true);
            if (hit) hits.push({enemy, t:hit.dist/length, projX:hit.closestX, projY:hit.closestY});
        }

        // 按激光路径顺序排序（t 值从小到大，即从激光起点到终点）
        hits.sort((a, b) => a.t - b.t);

        // 折射任务列表
        const refractionTasks = [];

        // 读取折射配置
        const rfCfg = CONFIG.gameplay;
        const rfBaseChance = rfCfg.laserRefractionBaseChance || 0.30;
        const rfBounceBonus = rfCfg.laserRefractionBounceBonus || 0.05;
        const rfMaxChance = rfCfg.laserRefractionMaxChance || 0.80;
        const rfRadius = rfCfg.laserRefractionRadius || 150;
        const rfDmgDecay = rfCfg.laserRefractionDamageDecay || 0.75;
        const rfWidthDecay = rfCfg.laserRefractionWidthDecay || 0.85;
        const rfDepthDecay = rfCfg.laserRefractionDepthDecay || 0.65;

        // ─────────────────────────────────────────────────────────────────────
        // [照射词条] 检查是否激活
        // ─────────────────────────────────────────────────────────────────────
        const irradiationFx = this.activeRunewordEffects && this.activeRunewordEffects['irradiation'];

        if (irradiationFx) {
            // ═════════════════════════════════════════════════════════════════
            // 【照射模式】：不穿透。命中第一个敌人后，有剩余 bounce 才能强制折射。
            // ═════════════════════════════════════════════════════════════════
            if (hits.length === 0) return { refractionTasks: [], bouncesLeft };

            // 只取第一个命中的敌人
            const hit = hits[0];
            const amp = (irradiationFx.params && irradiationFx.params.damageAmp) || 0;

            // 穿透层数改为伤害加深：每层 pierce +1% 伤害
            const pierce = recipe.pierce || 0;
            const pierceBonus = 1 + pierce * 0.01;
            const prismFactor = hit.enemy.affixes?.includes('prism') ? CONFIG.balance.affixes.prismLaserDeflect ?? 0.5 : 1;
            const finalDamage = recipe.damage * pierceBonus * prismFactor;
            const finalRecipe = { ...recipe, damage: finalDamage * bounceMult };

            if (!skipDamage) {
                // [动画与伤害同步] 只有由状态机 tick 触发或首次发射时才计算伤害。
                // burstQueue 额外连射发射时 skipDamage=true，仅更新视觉。
                console.log(`[COLLISION] 照射伤害触发! 敌人=${hit.enemy.type||'?'} damage=${finalDamage.toFixed(1)} irradiationStacks=${hit.enemy._irradiationStacks||0}`);

                // 对第一个敌人造成伤害
                this.combat_damageEnemy(hit.enemy, { config: finalRecipe, pos: new Vec2(hit.projX, hit.projY), isCopy: false, chargeShotId });
                hitEnemiesSet.add(hit.enemy);

                // === D4: 激光照射抖动反馈 ===
                // 每次照射命中都触发抖动效果
                hit.enemy.triggerLaserHitShake();
                // [打击感] 照射激光持续命中：小幅高频持续震动 (已降低 40%)
                if (typeof this.triggerScreenShakeAdvanced === 'function') {
                    const irradAmp = (1.5 + Math.min(1, finalDamage / 20) * 3) * 0.6; // 0.9~2.7px
                    this.triggerScreenShakeAdvanced(irradAmp, 10);
                }

                // 视觉：照射激光命中表面高能光效 - 光束停止于敌人表面的密集粒子爆发
                for (let _i = 0; _i < 5; _i++) this.spawn_createParticle(hit.projX, hit.projY, '#fff', 'spark');
                for (let _i = 0; _i < 4; _i++) this.spawn_createParticle(hit.projX, hit.projY, '#fbbf24', 'spark');
                for (let _i = 0; _i < 2; _i++) this.spawn_createParticle(hit.projX, hit.projY, '#f97316', 'spark');
                if (typeof this.spawn_createShockwave === 'function') {
                    this.spawn_createShockwave(hit.projX, hit.projY, '#fde68a');
                }

                // 照射词条 Hook：累积照射同一敌人伤害加深
                // [切换目标检测] 若命中的敌人与上次不同，重置旧敌人的 _irradiationStacks
                const laserState = this._continuousLaserState;
                if (laserState && laserState.lastHitEnemy && laserState.lastHitEnemy !== hit.enemy) {
                    laserState.lastHitEnemy._irradiationStacks = 0;
                }
                if (laserState) laserState.lastHitEnemy = hit.enemy;
                if (!hit.enemy._irradiationStacks) hit.enemy._irradiationStacks = 0;
                hit.enemy._irradiationStacks++;
                const stackDmg = hit.enemy._irradiationStacks * amp * finalDamage;
                if (stackDmg >= 1) {
                    const stackResult = hit.enemy.takeDamage(stackDmg * frozenHitMult(this, hit.enemy));
                    this.combat_recordDamage(stackResult.actualDamage, 'pyro', 'main', null);
                    this.spawn_createFloatingText(hit.enemy.pos.x, hit.enemy.pos.y - 35, `照射+${Math.ceil(stackResult.actualDamage)}`, '#fbbf24');
                }

                // 炙热光线词条 Hook：激光命中敌人时额外升温
                const blazingBeamFx = this.activeRunewordEffects && this.activeRunewordEffects['blazing_beam'];
                if (blazingBeamFx) {
                    const tempIncrease = (blazingBeamFx.params && blazingBeamFx.params.tempIncrease) || 0;
                    hit.enemy.applyTemp(tempIncrease);
                    if (random() < 0.3) this.spawn_createParticle(hit.projX, hit.projY, '#f97316', 'spark');
                }
            } else {
                // skipDamage=true：仅更新 hitEnemiesSet，不计算伤害
                console.log(`[COLLISION] skipDamage=true 跳过伤害 敌人=${hit.enemy.type||'?'}`);
                hitEnemiesSet.add(hit.enemy);
            }

            if (!(recipe.bounce > 0) || bouncesLeft <= 0 || remainLen <= 10) {
                return { refractionTasks, bouncesLeft };
            }
            // 强制随机折射：在折射半径内随机选取一个未被命中的敌人
            const rfSearchRadius = rfCfg.laserRefractionRadius || 150;
            const candidates = this.enemies.filter(e =>
                e.active &&
                e !== hit.enemy &&
                !hitEnemiesSet.has(e) &&
                e.pos.dist(hit.enemy.pos) <= rfSearchRadius
            );

            if (candidates.length > 0) {
                // 随机选取目标
                const target = candidates[Math.floor(random() * candidates.length)];
                const rfDir = target.pos.sub(new Vec2(hit.projX, hit.projY)).norm();
                const rfRemainLen = remainLen * (1 - hit.t);
                // 折射伤害：继承当前伤害 × 折射衰减系数
                const rfDamage = finalDamage * rfDmgDecay;
                const rfWidth = Math.max(1, laserVisualWidth * rfWidthDecay);

                // 折射特效：金色火花（代表照射词条触发）
                this.spawn_createParticle(hit.projX, hit.projY, '#fbbf24', 'spark');
                this.spawn_createParticle(hit.projX, hit.projY, '#fde68a', 'spark');

                bouncesLeft--;
                refractionTasks.push({
                    startPos: new Vec2(hit.projX, hit.projY),
                    dir: rfDir,
                    remainLen: rfRemainLen,
                    recipe: { ...recipe, damage: rfDamage },
                    bouncesLeft,
                    hitEnemiesSet,
                    width: rfWidth,
                    refractionDepth: refractionDepth + 1
                });
            }

            return { refractionTasks, bouncesLeft };
        }

        // ═════════════════════════════════════════════════════════════════════
        // 【普通模式】：穿透衰减 + 概率折射（原有逻辑）
        // ═════════════════════════════════════════════════════════════════════

        // [Ver 17.2] 符文属性共鸣取消：`laser` 为单层特殊属性（无分阶强化、无精炼词条），
        // 不再叠加共鸣升温与共鸣伤害倍率；升温改由「炽热光线」等词条驱动（见下）。
        const laserMultiplier = 1.0;

        // 按穿透顺序施加衰减伤害：第 n 个目标（0-indexed）受到 原始伤害 × 衰减底数^n
        // [Ver 17.2] 穿透衰减降低改由子弹自身分阶强化（pierce.pierceDecayReduction，最高 +0.40）
        // 与精炼词条【裂甲穿心】（每级 +0.05）驱动；共鸣读取已删除。
        const _v172Perks = _v172AttrPerks(recipe);
        const _v172PierceAffixLv = _v172AffixLevel(recipe, 'pierce');
        const _laserPierceDecayReduction = Math.min(
            0.60,
            (Number(_v172Perks?.pierce?.pierceDecayReduction) || 0) + 0.05 * _v172PierceAffixLv
        );
        // 衰减底数：默认 0.5，宗阶穿透可提升至 0.9（+0.40）
        const retention = recipe.pierce > 0 && hasRelic(this, 'tactical_kit_pierce') ? 0.12 : 0;
        const _laserDecayBase = Math.min(0.95, 0.5 + _laserPierceDecayReduction + retention);
        const ramp = hasRelic(this, 'optical_lens') ? 0.15 : 0;
        const previousHits = hitEnemiesSet.size;
        // [打击感] 激光穿透敌人：小幅高频持续震动 (已降低 40%)
        if (hits.length > 0 && typeof this.triggerScreenShakeAdvanced === 'function') {
            const laserAmp = (1.5 + Math.min(1, recipe.damage / 20) * 3) * 0.6; // 0.9~2.7px
            const laserDur = 8 + hits.length * 2; // 命中敌人越多持续越长
            this.triggerScreenShakeAdvanced(laserAmp, laserDur);
        }
        hits.forEach((hit, index) => {
            const penetrationBonus = Math.min(5, previousHits + index) * ramp;
            const damageMultiplier = Math.pow(_laserDecayBase, index);
            // [Ver 17.2] 共鸣取消后 laserMultiplier 恒为 1.0（保留字段供后续词条扩展）
            const prismFactor = hit.enemy.affixes?.includes('prism') ? CONFIG.balance.affixes.prismLaserDeflect ?? 0.5 : 1;
            const attenuatedDamage = recipe.damage * damageMultiplier * laserMultiplier * prismFactor;
            // 构造衰减后的配方，仅覆盖 damage 字段，其余属性保持不变
            // Refracted children inherit attenuatedDamage, never the previous hit's ramp or bounce bonus.
            const attenuatedRecipe = { ...recipe, damage: attenuatedDamage * (1 + penetrationBonus) * bounceMult };
            this.combat_damageEnemy(hit.enemy, { config: attenuatedRecipe, pos: new Vec2(hit.projX, hit.projY), isCopy: false, chargeShotId: skipDamage ? null : chargeShotId });
            // 将此敌人加入已命中集合
            hitEnemiesSet.add(hit.enemy);
            // 视觉：受击点特效
            if (random() < 0.3) this.spawn_createParticle(hit.projX, hit.projY, '#fff', 'spark');

            // [炽热光线词条] Hook：激光命中敌人时额外升温（每 0.5s 触发一次，由持续照射状态机驱动）
            const blazingBeamFx = this.activeRunewordEffects && this.activeRunewordEffects['blazing_beam'];
            if (blazingBeamFx) {
                const tempIncrease = (blazingBeamFx.params && blazingBeamFx.params.tempIncrease) || 0;
                hit.enemy.applyTemp(tempIncrease);
                if (random() < 0.3) this.spawn_createParticle(hit.projX, hit.projY, '#f97316', 'spark');
            }

            // ─────────────────────────────────────────────────────────────────
            // [Ver 17.1] 激光折射严格由 bounce 驱动（单一事实源）：
            //   - `bounce > 0`（且 `bouncesLeft > 0`）即可折射，与 `laser` 层数、与 `pierce` 大小无关；
            //     旧实现用 `pierce <= bounce` 做闸门，导致「穿透 10 + 弹跳 4」这类百层配置永远零折射。
            //   - 折射次数只由 `bouncesLeft` 决定：每次折射消耗 1 层，子射线继承剩余层数，
            //     概率由 `rfBaseChance + bouncesLeft * rfBounceBonus`（+激光共鸣）叠加深度衰减给出。
            //   - 触发位置：`bounce > pierce` 首个命中即折射（折射主导）；
            //     否则最后一击折射（穿透主导），保证单道射线每次只派生 1 条子射线、不会指数爆散。
            // ─────────────────────────────────────────────────────────────────
            const pierce = recipe.pierce || 0;
            const bounce = recipe.bounce || 0;
            const refractionAllowed = bounce > 0;
            // bounce > pierce：折射主导，第一个命中即触发；否则最后一个命中触发
            const isFirstHit = (index === 0);
            const isLastHit  = (index === hits.length - 1);
            const isRefractionTriggerHit = bounce > pierce ? isFirstHit : isLastHit;
            if (refractionAllowed && isRefractionTriggerHit && bouncesLeft > 0 && remainLen > 10) {
                // 折射概率：(基础 + 每层 bounce 加成) × 层级衰减系数^depth，上限 maxChance
                // [Ver 17.2] 共鸣加成已删除：折射次数/概率只由 bounce 层数驱动（单一事实源）
                const baseChance = Math.min(rfMaxChance, rfBaseChance + bouncesLeft * rfBounceBonus);
                const triggerChance = baseChance * Math.pow(rfDepthDecay, refractionDepth);
                if (random() < triggerChance) {
                    // 在折射半径内寻找合法目标（排除已命中的敌人）
                    const candidates = this.enemies.filter(e =>
                        e.active &&
                        e !== hit.enemy &&
                        !hitEnemiesSet.has(e) &&
                        e.pos.dist(hit.enemy.pos) <= rfRadius
                    );

                    if (candidates.length > 0) {
                        // 随机选取一个目标
                        const target = candidates[Math.floor(random() * candidates.length)];
                        // 计算折射方向（从当前命中点指向目标中心）
                        const rfDir = target.pos.sub(new Vec2(hit.projX, hit.projY)).norm();
                        // 折射光线的剩余长度：当前射线剩余长度 × 命中点之后的比例
                        const rfRemainLen = remainLen * (1 - hit.t);
                        // 折射伤害：当前衰减后伤害 × 折射衰减系数
                        const rfDamage = attenuatedDamage * rfDmgDecay;
                        // 折射光线宽度：当前宽度 × 宽度衰减系数（最小 1px）
                        const rfWidth = Math.max(1, laserVisualWidth * rfWidthDecay);

                        // 消耗一层 bounce
                        bouncesLeft--;

                        // 折射特效：在折射点生成绿色火花（代表 Bounce 属性触发）
                        this.spawn_createParticle(hit.projX, hit.projY, '#a3e635', 'spark');
                        this.spawn_createParticle(hit.projX, hit.projY, '#22c55e', 'spark');

                        // 将折射任务加入队列，并传递折射深度 +1
                        refractionTasks.push({
                            startPos: new Vec2(hit.projX, hit.projY),
                            dir: rfDir,
                            remainLen: rfRemainLen,
                            recipe: { ...recipe, damage: rfDamage },
                            bouncesLeft,
                            hitEnemiesSet,
                            width: rfWidth,
                            refractionDepth: refractionDepth + 1
                        });
                    }
                }
            }
        });

        return { refractionTasks, bouncesLeft };
    },

};

// 暴露到全局，供非模块化脚本访问
window.CollisionSystem = CollisionSystem;
