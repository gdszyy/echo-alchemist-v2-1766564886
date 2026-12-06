/**
 * src/combat/trajectory_guard.js — [v10.1] 弹道可达性判定与长循环加速评估器
 *
 * 解决两大痛点：
 *  1) 肯定无法再撞到任何敌人的子弹（如无底墙时低于所有敌人向下飞、或近水平在空带反复撞墙）：
 *     通过解析几何射线-包围盒检测直接判定为 hopeless，即时消除不浪费时间。
 *  2) 可以撞到敌人但要反复弹墙很久的低仰角/长路径子弹：
 *     判定为 long_loop，自动拉高飞行倍速直至命中或消失，命中瞬间自动恢复正常流速。
 */

/**
 * 射线 P(t) = (ox + dx*t, oy + dy*t), t in [0, maxT] 与扩展 AABB 相交检测
 * 返回最早相交 t（若不相交返回 null）
 */
function rayIntersectsAABB(ox, oy, dx, dy, maxT, minX, maxX, minY, maxY) {
    let tMin = 0;
    let tMax = maxT;

    if (Math.abs(dx) < 1e-8) {
        if (ox < minX || ox > maxX) return null;
    } else {
        let tx1 = (minX - ox) / dx;
        let tx2 = (maxX - ox) / dx;
        if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
        tMin = Math.max(tMin, tx1);
        tMax = Math.min(tMax, tx2);
        if (tMin > tMax) return null;
    }

    if (Math.abs(dy) < 1e-8) {
        if (oy < minY || oy > maxY) return null;
    } else {
        let ty1 = (minY - oy) / dy;
        let ty2 = (maxY - oy) / dy;
        if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
        tMin = Math.max(tMin, ty1);
        tMax = Math.min(tMax, ty2);
        if (tMin > tMax) return null;
    }

    return tMin >= 0 && tMin <= maxT ? tMin : null;
}

/**
 * 解析模拟单颗子弹在当前墙体与剩余生命时间内的直线/折返轨迹，判断：
 *  - 'hopeless'  : 数学上肯定无法再命中任何活跃敌人 → 可直接消除
 *  - 'long_loop' : 可命中敌人，但需经历 >= 4 次墙反弹或 >= 90 帧空飞 → 触发自动加速
 *  - 'normal'    : 正常可快速命中，无需干预
 *
 * @param {object} proj - Projectile 实例
 * @param {object} ctx  - { left, right, top, bottom, hasBottomWall, activeEnemies, hasGravityWell }
 */
export function evaluateProjectileFate(proj, ctx) {
    if (!proj || !proj.active || proj.destroyed) {
        return { fate: 'normal', reason: 'inactive' };
    }
    // 特殊非直线或自带持续机制的子弹不提前误杀
    if (proj.config?.wind || proj.config?.type === 'flying_sword' || proj.config?.isLaser) {
        return { fate: 'normal', reason: 'special_type' };
    }
    const enemies = Array.isArray(ctx?.activeEnemies) ? ctx.activeEnemies : [];
    if (enemies.length === 0) {
        return { fate: 'hopeless', reason: 'no_enemies' };
    }
    // 若场上存在重力井敌人（会弯曲弹道），不直接消除，仅按已空弹次数触发加速
    if (ctx?.hasGravityWell) {
        const wallStall = (proj._wallBouncesSinceHit || 0) >= 4 || (proj._noHitFrames || 0) >= 100;
        return wallStall
            ? { fate: 'long_loop', reason: 'gravity_well_stall', bouncesToHit: 4, framesToHit: 100 }
            : { fate: 'normal', reason: 'gravity_well' };
    }

    const r = Math.max(1, Number(proj.radius) || 6);
    const left = Number(ctx.left);
    const right = Number(ctx.right);
    const top = Number(ctx.top);
    const bottom = Number(ctx.bottom);
    const hasBottomWall = !!ctx.hasBottomWall;

    let ox = Number(proj.pos?.x);
    let oy = Number(proj.pos?.y);
    let vx = Number(proj.vel?.x);
    let vy = Number(proj.vel?.y);
    const speed = Math.hypot(vx, vy);
    if (!Number.isFinite(speed) || speed < 1e-4) {
        return { fate: 'hopeless', reason: 'zero_speed' };
    }

    // 预计算活跃敌人扩展包围盒（加 2px 安全余量，宁可多判命中绝不误杀）
    const pad = r + 2;
    let maxEnemyBottom = -Infinity;
    const boxes = [];
    for (const e of enemies) {
        if (!e || !e.active || !e.pos) continue;
        const hw = Math.max(8, (e.width || 40) * 0.5) + pad;
        const hh = Math.max(8, (e.height || 40) * 0.5) + pad;
        const minX = e.pos.x - hw;
        const maxX = e.pos.x + hw;
        const minY = e.pos.y - hh;
        const maxY = e.pos.y + hh;
        if (maxY > maxEnemyBottom) maxEnemyBottom = maxY;
        boxes.push({ minX, maxX, minY, maxY });
    }
    if (boxes.length === 0) {
        return { fate: 'hopeless', reason: 'no_enemies' };
    }

    // 快速剪枝 1：无底墙且正在向下飞离所有敌人下方
    if (!hasBottomWall && vy >= 0 && oy > maxEnemyBottom) {
        return { fate: 'hopeless', reason: 'below_all_enemies_downward' };
    }

    // [v11.1] 快速剪枝 2：近水平空带飞行（如炮口低仰角在所有敌人下方水平横穿）直接秒判 hopeless
    const maxTotalFrames = Math.max(1, Math.min(Number(proj.lifeTime) || 1800, 1800));
    const absVyRatio = Math.abs(vy) / speed;
    if (absVyRatio < 0.06) {
        const minReachY = Math.min(oy, oy + vy * maxTotalFrames);
        const maxReachY = Math.max(oy, oy + vy * maxTotalFrames);
        const overlapsNow = boxes.some(b => oy >= b.minY - 2 && oy <= b.maxY + 2);
        const overlapsEver = boxes.some(b => maxReachY >= b.minY - 2 && minReachY <= b.maxY + 2);
        if (!overlapsNow && (!overlapsEver || (!hasBottomWall && vy >= -0.02 && oy > maxEnemyBottom + 4))) {
            return { fate: 'hopeless', reason: 'horizontal_empty_band' };
        }
    }
    if (oy > maxEnemyBottom + 16 && absVyRatio < 0.09 && (!hasBottomWall || vy >= -0.02)) {
        return { fate: 'hopeless', reason: 'below_enemies_shallow_horizontal' };
    }

    // 解析分段折返模拟（最多模拟剩余 lifeTime 或 64 次墙反弹）
    const maxWallSegments = 64;
    let elapsedFrames = 0;
    let wallBounces = 0;

    for (let seg = 0; seg < maxWallSegments && elapsedFrames < maxTotalFrames; seg++) {
        const remFrames = maxTotalFrames - elapsedFrames;

        // 计算到达四面墙的时间
        let tWall = remFrames;
        let hitSide = 'timeout';

        if (vx < -1e-7) {
            const tL = (left - ox) / vx;
            if (tL >= 0 && tL < tWall) { tWall = tL; hitSide = 'left'; }
        } else if (vx > 1e-7) {
            const tR = (right - ox) / vx;
            if (tR >= 0 && tR < tWall) { tWall = tR; hitSide = 'right'; }
        }

        if (vy < -1e-7) {
            const tT = (top - oy) / vy;
            if (tT >= 0 && tT < tWall) { tWall = tT; hitSide = 'top'; }
        } else if (vy > 1e-7) {
            const tB = (bottom - oy) / vy;
            if (tB >= 0 && tB < tWall) { tWall = tB; hitSide = 'bottom'; }
        }

        // 在当前线段 [0, tWall] 上检测是否命中任意活跃敌人
        let earliestHit = null;
        for (let i = 0; i < boxes.length; i++) {
            const b = boxes[i];
            const tHit = rayIntersectsAABB(ox, oy, vx, vy, tWall, b.minX, b.maxX, b.minY, b.maxY);
            if (tHit !== null && (earliestHit === null || tHit < earliestHit)) {
                earliestHit = tHit;
            }
        }

        if (earliestHit !== null) {
            const framesToHit = elapsedFrames + earliestHit;
            const totalWallBounces = (proj._wallBouncesSinceHit || 0) + wallBounces;
            if (wallBounces >= 4 || totalWallBounces >= 5 || framesToHit >= 85) {
                return {
                    fate: 'long_loop',
                    reason: 'distant_hit',
                    bouncesToHit: wallBounces,
                    framesToHit,
                };
            }
            return {
                fate: 'normal',
                reason: 'will_hit',
                bouncesToHit: wallBounces,
                framesToHit,
            };
        }

        // 推进到墙撞点
        const stepT = Math.max(1e-4, tWall);
        ox += vx * stepT;
        oy += vy * stepT;
        elapsedFrames += stepT;

        if (hitSide === 'timeout') break;
        if (hitSide === 'bottom' && !hasBottomWall) {
            // 已经确定掉出底边界，全程零命中
            return { fate: 'hopeless', reason: 'exits_bottom_without_hit' };
        }

        // 反射速度
        wallBounces += 1;
        if (hitSide === 'left') { ox = left + 0.05; vx = Math.abs(vx); }
        else if (hitSide === 'right') { ox = right - 0.05; vx = -Math.abs(vx); }
        else if (hitSide === 'top') { oy = top + 0.05; vy = Math.abs(vy); }
        else if (hitSide === 'bottom') { oy = bottom - 0.05; vy = -Math.abs(vy); }

        // 极端近水平在安全空带内来回撞墙，提前确认永不触及敌人
        if (wallBounces >= 5 && Math.abs(vy) / speed < 0.09) {
            const minReachY = Math.min(oy, oy + vy * (maxTotalFrames - elapsedFrames));
            const maxReachY = Math.max(oy, oy + vy * (maxTotalFrames - elapsedFrames));
            const overlapsAny = boxes.some(b => maxReachY >= b.minY && minReachY <= b.maxY);
            if (!overlapsAny) {
                return { fate: 'hopeless', reason: 'horizontal_empty_band' };
            }
        }
    }

    // 若跑满 64 段墙反弹仍未命中敌人，说明处于超长空弹循环：
    // 若在所有敌人下方空带或耗尽生命时间 → hopeless；否则加速快进
    if (elapsedFrames >= maxTotalFrames || (oy > maxEnemyBottom + 8 && Math.abs(vy) / speed < 0.14)) {
        return { fate: 'hopeless', reason: 'lifetime_no_hit' };
    }
    return {
        fate: 'long_loop',
        reason: 'many_bounces',
        bouncesToHit: wallBounces,
        framesToHit: elapsedFrames,
    };
}
