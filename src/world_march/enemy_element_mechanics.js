export const ENEMY_ELEMENTS = Object.freeze([
    'none',
    'pyro',
    'cryo',
    'lightning',
    'venom',
    'alpha_resonant',
    'beta_inert',
]);

export const PROJECTILE_CHANNELS = Object.freeze([
    'pyro',
    'cryo',
    'lightning',
    'venom',
    'pierce',
    'bounce',
    'laser',
    'scatter',
    'wind',
    'sword',
]);

export const SOFT_RESIST_FLOOR = 0.65;
export const WEAKNESS_MULTIPLIER = 1.40;

const WEAKNESS_TABLE = Object.freeze({
    none: new Set(),
    pyro: new Set(['cryo', 'wind']),
    cryo: new Set(['pyro', 'pierce']),
    lightning: new Set(['cryo', 'venom']),
    venom: new Set(['pyro', 'laser']),
    alpha_resonant: new Set(['lightning', 'laser', 'sword']),
    beta_inert: new Set(['pierce', 'venom', 'pyro']),
});

const RESIST_TABLE = Object.freeze({
    none: new Set(),
    pyro: new Set(['pyro']),
    cryo: new Set(['cryo']),
    lightning: new Set(['lightning']),
    venom: new Set(['venom']),
    alpha_resonant: new Set(['pyro', 'cryo', 'venom', 'scatter', 'wind']),
    beta_inert: new Set(['scatter']),
});

/**
 * 计算敌人属性 × 弹珠通道的伤害倍率。
 * 严格遵守 R-1 软抗性地板原则：任何组合绝不低于 0.65x（严禁 0x 免疫）。
 */
export function computeElementDamageMultiplier(enemyElement, projectileChannel) {
    if (!ENEMY_ELEMENTS.includes(enemyElement) || enemyElement === 'none') return 1.0;
    if (WEAKNESS_TABLE[enemyElement]?.has(projectileChannel)) {
        return WEAKNESS_MULTIPLIER;
    }
    if (RESIST_TABLE[enemyElement]?.has(projectileChannel)) {
        return enemyElement === 'alpha_resonant' ? 0.75 : SOFT_RESIST_FLOOR;
    }
    return 1.0;
}

/**
 * 结算 4 大硬科幻元素反应 + WorldCellRecord / BattleTileType 环境共振交互。
 */
export function resolveElementalReactions(enemyState, incomingChannel, envContext = {}) {
    const applied = new Set(enemyState.elementTags || []);
    if (['pyro', 'cryo', 'lightning', 'venom'].includes(incomingChannel)) {
        applied.add(incomingChannel);
    }

    const reactions = [];
    let bonusDamageRatio = 0;
    let stripShield = false;
    let interruptCharge = false;
    let clearSporeMistTurns = 0;
    let extraChainHops = 0;

    // 1. 四大核心反应（三元晶格共振优先级高于二元反应）
    if (applied.has('pyro') && applied.has('cryo') && (applied.has('lightning') || applied.has('venom'))) {
        reactions.push('elemental_fusion');
        bonusDamageRatio += 0.50;
        interruptCharge = true;
        stripShield = true;
    }
    if (applied.has('pyro') && applied.has('venom')) {
        reactions.push('combustion');
        bonusDamageRatio += 0.27;
        applied.delete('venom');
    }
    if (applied.has('lightning') && applied.has('venom')) {
        reactions.push('electro_corrosion');
        bonusDamageRatio += 0.35;
        stripShield = true;
    }
    if (applied.has('cryo') && applied.has('venom')) {
        reactions.push('frost_blight');
        bonusDamageRatio += 0.15;
    }

    // 2. 环境共振
    const tileType = envContext.tileType || 'open_ground';
    const climate = envContext.climate || {};
    const crystal = envContext.crystal || {};

    if (climate.hasThunderstorm || (crystal.ionization ?? 0) >= 0.7) {
        if (incomingChannel === 'lightning') {
            extraChainHops += 2;
        }
    }
    if (tileType === 'water_channel' || (envContext.waterLevel ?? 0) >= 0.4) {
        if (incomingChannel === 'cryo') {
            bonusDamageRatio += 0.25;
        } else if (incomingChannel === 'lightning') {
            bonusDamageRatio += 0.50;
        }
    }
    if ((climate.temperature ?? 20) <= -10 && incomingChannel === 'cryo') {
        bonusDamageRatio += 0.50;
    }
    if ((crystal.sporeMist ?? 0) >= 0.5 && incomingChannel === 'pyro') {
        reactions.push('spore_chain_ignition');
        bonusDamageRatio += 0.40;
        clearSporeMistTurns = 3;
    }

    enemyState.elementTags = [...applied];
    return {
        reactions,
        bonusDamageRatio: Number(bonusDamageRatio.toFixed(2)),
        stripShield,
        interruptCharge,
        clearSporeMistTurns,
        extraChainHops,
    };
}

/**
 * 零位移替代 #1：受击硬直停步（含 2 回合惯性稳态防永动，绝不改变敌人 row/col 网格坐标）。
 */
export function applyStaggerHalt(enemy) {
    if (enemy.isEliteOrBoss) {
        enemy.chargeDelayed = true;
        return { applied: true, mode: 'charge_delayed' };
    }
    if ((enemy.staggerImmunityTurns ?? 0) > 0) {
        return { applied: false, mode: 'inertial_immune' };
    }
    enemy.staggered = true;
    enemy.staggerImmunityTurns = 2;
    return { applied: true, mode: 'stagger_halt' };
}

/**
 * 零位移替代 #2：原地 ±4px 弹性微颤 + 邻接障碍物地形共振冲击波（不改 row/col）。
 */
export function resolveTileShockwave(hitEnemy, tiles, allEnemies, baseDamage = 10) {
    hitEnemy.tremorPx = 4;
    const r = Math.floor(hitEnemy.row);
    const c = Math.floor(hitEnemy.col);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let hasResonantObstacle = false;

    for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        const tile = tiles[nr]?.[nc];
        if (tile === 'ruin_wall' || tile === 'destructible_pillar' || tile === 'crystal_vein') {
            hasResonantObstacle = true;
            break;
        }
    }

    if (!hasResonantObstacle) {
        return { shockwaveTriggered: false, affectedIds: [] };
    }

    const shockDamage = Math.max(1, Math.round(baseDamage * 0.35));
    const affectedIds = [];
    for (const other of allEnemies) {
        if (other.id === hitEnemy.id || other.hp <= 0) continue;
        if (Math.abs(other.row - hitEnemy.row) <= 1 && Math.abs(other.col - hitEnemy.col) <= 1) {
            other.hp = Math.max(0, other.hp - shockDamage);
            affectedIds.push(other.id);
        }
    }
    return { shockwaveTriggered: true, shockDamage, affectedIds };
}

/**
 * 零位移替代 #3：wind 声子气旋场（30% 聚伤溅射，严禁拖动敌方网格坐标）。
 */
export function resolveWindCycloneSplash(primaryEnemy, primaryDamage, allEnemies) {
    const splashDamage = Math.max(1, Math.round(primaryDamage * 0.3));
    const affectedIds = [];
    for (const other of allEnemies) {
        if (other.id === primaryEnemy.id || other.hp <= 0) continue;
        if (Math.abs(other.row - primaryEnemy.row) <= 1 && Math.abs(other.col - primaryEnemy.col) <= 1) {
            other.hp = Math.max(0, other.hp - splashDamage);
            affectedIds.push(other.id);
        }
    }
    return { splashDamage, affectedIds };
}

/**
 * 零位移替代 #4：Armor Shatter 硅甲/晶甲碎裂剥离。
 */
export function applyArmorShatter(enemy, stacks = 1) {
    const before = enemy.armorStacks ?? 0;
    const after = Math.max(0, before - stacks);
    enemy.armorStacks = after;
    return { before, after, shattered: before - after };
}

/**
 * 全 4 大主体圈层机制怪模板库（ring_beta 100% 严守零枪械远程铁律）。
 */
export const MECHANIC_ENEMY_DB = Object.freeze({
    outer_mill_golem: { id: 'outer_mill_golem', ringId: 'ring_outer', enemyElement: 'beta_inert', zeroFirearms: true, mechanic: 'rotating_block' },
    outer_vane_sentry: { id: 'outer_vane_sentry', ringId: 'ring_outer', enemyElement: 'pyro', zeroFirearms: true, mechanic: 'thermal_shift' },
    outer_slag_crawler: { id: 'outer_slag_crawler', ringId: 'ring_outer', enemyElement: 'pyro', zeroFirearms: true, mechanic: 'slag_drop_guarded' },

    alpha_conduit_walker: { id: 'alpha_conduit_walker', ringId: 'ring_alpha', enemyElement: 'lightning', zeroFirearms: true, mechanic: 'arc_relay' },
    alpha_reservoir_maw: { id: 'alpha_reservoir_maw', ringId: 'ring_alpha', enemyElement: 'alpha_resonant', zeroFirearms: true, mechanic: 'vein_absorb' },
    alpha_frontier_sporer: { id: 'alpha_frontier_sporer', ringId: 'ring_alpha', enemyElement: 'venom', zeroFirearms: true, mechanic: 'spore_trail' },
    alpha_bithermal_rift: { id: 'alpha_bithermal_rift', ringId: 'ring_alpha', enemyElement: 'cryo', zeroFirearms: true, mechanic: 'bithermal_shield' },

    beta_xeno_spearman: { id: 'beta_xeno_spearman', ringId: 'ring_beta', enemyElement: 'beta_inert', zeroFirearms: true, mechanic: 'silicon_javelin' },
    beta_xeno_drummer: { id: 'beta_xeno_drummer', ringId: 'ring_beta', enemyElement: 'beta_inert', zeroFirearms: true, mechanic: 'resonance_drum' },
    beta_subcity_fission: { id: 'beta_subcity_fission', ringId: 'ring_beta', enemyElement: 'alpha_resonant', zeroFirearms: true, mechanic: 'fission_mirror' },
    beta_city_rough_golem: { id: 'beta_city_rough_golem', ringId: 'ring_beta', enemyElement: 'beta_inert', zeroFirearms: true, mechanic: 'unencrypted_hijack' },

    core_aegis_sentinel: { id: 'core_aegis_sentinel', ringId: 'ring_core', enemyElement: 'alpha_resonant', zeroFirearms: false, mechanic: 'thermal_null_aegis' },
    core_auth_pylon: { id: 'core_auth_pylon', ringId: 'ring_core', enemyElement: 'lightning', zeroFirearms: false, mechanic: 'permission_lock_invert' },
    core_echo_mimic: { id: 'core_echo_mimic', ringId: 'ring_core', enemyElement: 'alpha_resonant', zeroFirearms: false, mechanic: 'first_marble_mimic' },
});

/**
 * 检查城邦粗糙 Beta 魔石人是否因同场强 Alpha 声子场而触发串频劫持狂暴。
 */
export function evaluateBetaGolemHijack(enemy, activeEnemies, crystalSnapshot = {}) {
    if (enemy.templateId !== 'beta_city_rough_golem') return { hijacked: false };
    const hasAlphaPartner = activeEnemies.some(
        (e) => e.id !== enemy.id && e.hp > 0 && e.enemyElement === 'alpha_resonant'
    );
    const highAlphaDensity = (crystalSnapshot.alphaDensity ?? 0) >= 0.5;
    if (hasAlphaPartner || highAlphaDensity) {
        enemy.hijackedBerserk = true;
        return { hijacked: true };
    }
    return { hijacked: false };
}
