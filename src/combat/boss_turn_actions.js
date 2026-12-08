/**
 * src/combat/boss_turn_actions.js — [Ver 16.1] Boss 每回合专属战术动作循环与可拦截弹幕引擎
 *
 * 设计目标：
 *  - 所有 10 位 Boss **每回合** 必定执行高存在感专属战术动作（护盾/召唤/联动脉冲/可拦截晶弹齐射/牵引），
 *    但移动频率仍遵循各自的 `moveInterval`（每 3~5 回合下压一次），避免「只会傻站着等回合」或「每回合平推」；
 *  - 全部弹幕复用 `game.enemyProjectiles` 管线（带 telegraph 预警、可被玩家子弹拦截或护盾格挡），
 *    受 `CONFIG.balance.livingEnemies.enabled !== false` 与 `maxInFlight` 门控保护。
 */

import { CONFIG } from '../config.js';

export const BOSS_ACTION_CYCLES = Object.freeze({
    ignis: Object.freeze([
        Object.freeze({ key: 'ignis_surge', icon: '🔥', name: '炉压蓄盾', color: '#fb923c', tone: 165, kind: 'buff' }),
        Object.freeze({ key: 'ignis_cinder_volley', icon: '☄️', name: '熔渣齐射', color: '#f97316', tone: 195, kind: 'volley' }),
        Object.freeze({ key: 'ignis_forge_rally', icon: '🛡️', name: '锻炉号令', color: '#fde047', tone: 215, kind: 'rally' }),
    ]),
    glacies: Object.freeze([
        Object.freeze({ key: 'glacies_frost_stitch', icon: '❄️', name: '霜缝织网', color: '#67e8f9', tone: 230, kind: 'stitch' }),
        Object.freeze({ key: 'glacies_shard_volley', icon: '💠', name: '寒霜棱刺', color: '#38bdf8', tone: 255, kind: 'volley' }),
        Object.freeze({ key: 'glacies_permafrost_pulse', icon: '🧊', name: '极寒凝结', color: '#a5f3fc', tone: 210, kind: 'summon' }),
    ]),
    mikro: Object.freeze([
        Object.freeze({ key: 'mikro_mitosis', icon: '🦠', name: '母体分裂', color: '#c084fc', tone: 220, kind: 'summon' }),
        Object.freeze({ key: 'mikro_spore_volley', icon: '🔮', name: '孢子齐射', color: '#a855f7', tone: 245, kind: 'volley' }),
        Object.freeze({ key: 'mikro_hive_resonance', icon: '✨', name: '群体共鸣', color: '#e879f9', tone: 260, kind: 'rally' }),
    ]),
    devourer: Object.freeze([
        Object.freeze({ key: 'devourer_abyss_pull', icon: '🌀', name: '深渊引潮', color: '#ef4444', tone: 145, kind: 'pull' }),
        Object.freeze({ key: 'devourer_maw_feed', icon: '🩸', name: '深渊喂养', color: '#dc2626', tone: 160, kind: 'summon' }),
        Object.freeze({ key: 'devourer_void_spit', icon: '🌑', name: '虚空吐息', color: '#f87171', tone: 185, kind: 'volley' }),
    ]),
    viridis: Object.freeze([
        Object.freeze({ key: 'viridis_spore_bloom', icon: '🌿', name: '孢甲滋长', color: '#4ade80', tone: 205, kind: 'buff' }),
        Object.freeze({ key: 'viridis_venom_volley', icon: '☠️', name: '毒孢喷射', color: '#84cc16', tone: 225, kind: 'volley' }),
        Object.freeze({ key: 'viridis_symbiotic_mend', icon: '💚', name: '共生回春', color: '#34d399', tone: 240, kind: 'rally' }),
    ]),
    tesla: Object.freeze([
        Object.freeze({ key: 'tesla_coil_surge', icon: '⚡', name: '线圈过载', color: '#facc15', tone: 280, kind: 'buff' }),
        Object.freeze({ key: 'tesla_volt_volley', icon: '🌩️', name: '磁暴雷球', color: '#60a5fa', tone: 300, kind: 'volley' }),
        Object.freeze({ key: 'tesla_conductor_deploy', icon: '🔋', name: '导体部署', color: '#a78bfa', tone: 265, kind: 'summon' }),
    ]),
    chimera: Object.freeze([
        Object.freeze({ key: 'chimera_bipolar_spawn', icon: '⚖️', name: '双极养料', color: '#f0abfc', tone: 175, kind: 'summon' }),
        Object.freeze({ key: 'chimera_thermal_devour', icon: '◈', name: '热核吞噬', color: '#e879f9', tone: 155, kind: 'devour' }),
        Object.freeze({ key: 'chimera_crossfire', icon: '💥', name: '冰火齐射', color: '#fb923c', tone: 215, kind: 'volley' }),
    ]),
    ouroboros: Object.freeze([
        Object.freeze({ key: 'ouroboros_orbit_pulse', icon: '🐍', name: '轮转附体', color: '#facc15', tone: 225, kind: 'orbit' }),
        Object.freeze({ key: 'ouroboros_echo_volley', icon: '💫', name: '永恒齐射', color: '#93c5fd', tone: 250, kind: 'volley' }),
        Object.freeze({ key: 'ouroboros_coil_shift', icon: '🛡️', name: '鳞甲重整', color: '#86efac', tone: 205, kind: 'rally' }),
    ]),
    custos: Object.freeze([
        Object.freeze({ key: 'custos_auth_pulse', icon: '🏛️', name: '权标校验', color: '#efc75a', tone: 170, kind: 'buff' }),
        Object.freeze({ key: 'custos_decree_volley', icon: '✨', name: '律令裁决', color: '#fde047', tone: 200, kind: 'volley' }),
        Object.freeze({ key: 'custos_sentinel_call', icon: '🛡️', name: '圣殿征召', color: '#38bdf8', tone: 220, kind: 'summon' }),
    ]),
    arche: Object.freeze([
        Object.freeze({ key: 'arche_archive_volley', icon: '💎', name: '归档齐射', color: '#c084fc', tone: 240, kind: 'volley' }),
        Object.freeze({ key: 'arche_echo_shift', icon: '🌀', name: '残响律动', color: '#67e8f9', tone: 265, kind: 'summon' }),
        Object.freeze({ key: 'arche_singularity_pulse', icon: '🌟', name: '奇点震荡', color: '#fde047', tone: 290, kind: 'rally' }),
    ]),
});

function getCycleForBoss(boss) {
    const type = boss?.bossType || 'ignis';
    if (type === 'arche') {
        const pPhase = Math.max(1, Math.min(3, Math.floor(Number(boss?.archePhase) || 1)));
        if (pPhase === 3) {
            return [
                { key: 'arche_singularity_volley', icon: '🌟', name: '奇点齐射', color: '#fde047', tone: 295, kind: 'volley', volleyCount: 3 },
                { key: 'arche_singularity_pulse', icon: '💎', name: '记忆震荡', color: '#c084fc', tone: 270, kind: 'volley', volleyCount: 3 },
                { key: 'arche_archive_guard', icon: '🛡️', name: '奇点护壁', color: '#67e8f9', tone: 245, kind: 'buff' },
            ];
        }
        if (pPhase === 2) {
            return [
                { key: 'arche_conduit_volley', icon: '⚡', name: '脉网齐射', color: '#f0abfc', tone: 260, kind: 'volley', volleyCount: 2 },
                { key: 'arche_echo_shift', icon: '🌀', name: '失控增殖', color: '#67e8f9', tone: 245, kind: 'summon' },
                { key: 'arche_singularity_pulse', icon: '🌟', name: '共鸣震荡', color: '#fde047', tone: 280, kind: 'volley', volleyCount: 3 },
            ];
        }
    }
    return BOSS_ACTION_CYCLES[type] || BOSS_ACTION_CYCLES.ignis;
}

/**
 * 预览 Boss 本回合/下回合即将执行的签名动作与移动倒计时
 */
export function getBossNextActionPreview(boss, game = null) {
    const cycle = getCycleForBoss(boss);
    const beat = Math.max(0, Math.floor(Number(boss?._bossActionBeat) || 0));
    const entry = cycle[beat % cycle.length];
    const moveCooldown = Math.max(0, Math.floor(Number(boss?._moveCooldown) || 0));
    const willMoveNext = moveCooldown <= 0;

    let label = entry.name;
    if (boss?.bossType === 'ouroboros' && entry.kind === 'orbit' && typeof boss._getOuroborosAttachments === 'function') {
        const atts = boss._getOuroborosAttachments();
        const activeIdx = Math.max(0, Math.floor(Number(boss.ouroborosActiveIndex) || 0)) % Math.max(1, atts.length);
        const att = atts[activeIdx];
        if (att?.name) label = att.name;
    }

    return {
        key: entry.key,
        icon: entry.icon,
        name: entry.name,
        label,
        color: entry.color,
        tone: entry.tone,
        kind: entry.kind,
        volleyCount: entry.volleyCount || null,
        moveCountdown: moveCooldown,
        willMoveNext,
        severity: 3,
    };
}

/**
 * 生成可被玩家子弹拦截或护盾格挡的 Boss 能量弹幕（注入 game.enemyProjectiles）
 */
export function spawnBossEnergyProjectiles(boss, game, spec = {}) {
    if (!boss || !game || !boss.pos) return 0;
    const livingCfg = CONFIG.balance?.livingEnemies || {};
    if (livingCfg.enabled === false) return 0;

    const shotsCfg = livingCfg.shots || {};
    const maxInFlight = Math.max(2, Math.floor(Number(shotsCfg.maxInFlight) || 6));
    if (!Array.isArray(game.enemyProjectiles)) game.enemyProjectiles = [];
    const inFlight = game.enemyProjectiles.filter((s) => s && s.state !== 'settled' && s.state !== 'dead').length;
    if (inFlight >= maxInFlight) return 0;

    const count = Math.max(1, Math.min(4, Math.floor(Number(spec.count) || 2)));
    const spreadDeg = Number.isFinite(spec.spreadDeg) ? spec.spreadDeg : 18;
    const spreadRad = (spreadDeg * Math.PI) / 180;
    const speed = Math.max(1.4, Math.min(3.2, Number(spec.speed) || 2.15));
    const round = Math.max(1, Math.floor(Number(game.round) || 1));
    const hp = Math.max(1, Math.floor(Number(spec.hp) || (round >= 25 ? 2 : 1)));
    const damage = Math.max(1, Math.floor(Number(spec.damage) || 1));
    const radius = Math.max(7, Math.floor(Number(spec.radius) || Number(shotsCfg.crystalRadiusPx) || 9));
    const lifeFrames = Math.max(120, Math.floor(Number(shotsCfg.lifeFrames) || 600));
    const telegraphFrames = Math.max(18, Math.floor(Number(spec.telegraphFrames) || 40));

    const metrics = typeof game.getCombatPlayfieldMetrics === 'function' ? game.getCombatPlayfieldMetrics() : null;
    const cannonX = Number.isFinite(metrics?.cannonX) ? metrics.cannonX : (Number(game.width) || 390) * 0.5;
    const defeatLineY = Number.isFinite(metrics?.defeatLineY) ? metrics.defeatLineY : (Number(game.height) || 844) * 0.8;
    const startX = boss.pos.x;
    const startY = boss.pos.y + (boss.height || 52) * 0.42;
    const baseAngle = Math.atan2(defeatLineY - startY, cannonX - startX);

    let created = 0;
    for (let i = 0; i < count; i++) {
        if (inFlight + created >= maxInFlight) break;
        const offset = count <= 1 ? 0 : (i - (count - 1) / 2) * spreadRad;
        const angle = baseAngle + offset;
        const shotColor = Array.isArray(spec.colors) ? spec.colors[i % spec.colors.length] : (spec.color || '#f97316');
        game.enemyProjectiles.push({
            archetype: `boss_${boss.bossType || 'boss'}`,
            isBossProjectile: true,
            bossType: boss.bossType || 'boss',
            ownerId: boss.id || `boss_${boss.bossType || 'boss'}`,
            hp,
            damage,
            crystalCharge: 1,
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
            shape: spec.shape || 'diamond',
            color: shotColor,
            splitOnIntercept: 0,
            splitOnParry: 0,
            filled: 0,
        });
        created++;
    }
    return created;
}

function getAllies(boss, game, maxCount = 3) {
    const list = Array.isArray(game?.enemies) ? game.enemies : [];
    return list
        .filter((e) => e && e.active && e !== boss && e.type !== 'boss' && e.pos)
        .sort((a, b) => a.pos.dist(boss.pos) - b.pos.dist(boss.pos))
        .slice(0, maxCount);
}

function spawnEscortMinion(boss, game, options = {}) {
    if (!boss || !game || typeof game.spawn_spawnEnemyAt !== 'function') return null;
    const enemies = Array.isArray(game.enemies) ? game.enemies : [];
    const activeNonBoss = enemies.filter((e) => e && e.active && e.type !== 'boss').length;
    if (activeNonBoss >= 10) return null;

    const cellW = Math.max(24, Number(game.enemyWidth) || 44);
    const cellH = Math.max(24, Number(game.enemyHeight) || 44);
    const offsets = [-cellW * 1.15, cellW * 1.15, 0];
    for (const dx of offsets) {
        const tx = boss.pos.x + dx;
        const ty = boss.pos.y + (dx === 0 ? cellH : 0);
        const occupied = typeof game.calc_isAreaOccupied === 'function'
            ? game.calc_isAreaOccupied(tx, ty, cellW * 0.72, cellH * 0.72, boss)
            : false;
        if (occupied) continue;
        const hp = Math.max(4, Math.ceil((boss.maxHp || 60) * (options.hpPct || 0.12)));
        const m = game.spawn_spawnEnemyAt(tx, ty, hp, options.affixes || []);
        if (m) {
            if (options.shieldCharges) m.shieldCharges = (m.shieldCharges || 0) + options.shieldCharges;
            if (options.isClone) {
                m.isClone = true;
                m.bossOwnerId = boss.id || boss.bossType;
            }
            return m;
        }
    }
    return null;
}

/**
 * 执行 Boss 本回合专属战术动作，并在战场上留下可见光环与冲击反馈
 */
export function executeBossSignatureTurnAction(boss, game, intent = null) {
    if (!boss || !game || !boss.active || boss.type !== 'boss') return null;
    const chosen = intent && intent.key ? intent : getBossNextActionPreview(boss, game);
    boss._bossActionBeat = (Math.max(0, Math.floor(Number(boss._bossActionBeat) || 0)) + 1);
    boss._lastBossActionIcon = chosen.icon;
    boss._lastBossActionName = chosen.label || chosen.name;
    boss._bossActionFx = {
        key: chosen.key,
        kind: chosen.kind,
        name: chosen.label || chosen.name,
        color: chosen.color || '#fb923c',
        timer: 42,
        maxTimer: 42,
    };
    boss._bossAnimPose = {
        kind: chosen.kind || 'buff',
        timer: 32,
        maxTimer: 32,
    };

    const round = Math.max(1, Math.floor(Number(game.round) || 1));
    const isEnraged = Boolean(boss.berserked || (boss.hp / Math.max(1, boss.maxHp)) < (CONFIG.balance?.bossEnrageHpRatio ?? 0.2));
    const volleyBoost = isEnraged ? 1 : 0;

    let fired = 0;
    switch (chosen.key) {
        case 'ignis_surge': {
            boss.furnacePressure = Math.min(
                (boss.furnacePressureThreshold || 45),
                (boss.furnacePressure || 0) + 18
            );
            boss._grantShieldLayer?.(isEnraged ? 3 : 2);
            break;
        }
        case 'ignis_cinder_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: (round >= 12 ? 2 : 1) + volleyBoost,
                color: '#fb923c',
                speed: 2.05,
            });
            break;
        }
        case 'ignis_forge_rally': {
            const allies = getAllies(boss, game, 2);
            for (const ally of allies) {
                ally._grantShieldLayer?.(1);
                ally.applyTemp?.(20);
            }
            if (allies.length === 0) boss._grantShieldLayer?.(2);
            break;
        }
        case 'glacies_frost_stitch': {
            boss._tickGlaciesFrostSeams?.(game, { landing: true });
            break;
        }
        case 'glacies_shard_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#67e8f9',
                speed: 2.2,
                shape: 'triangle',
            });
            break;
        }
        case 'glacies_permafrost_pulse': {
            const m = spawnEscortMinion(boss, game, { hpPct: 0.12, affixes: ['regen'], shieldCharges: 1 });
            if (!m) {
                for (const ally of getAllies(boss, game, 2)) ally._grantShieldLayer?.(1);
            }
            break;
        }
        case 'mikro_mitosis': {
            spawnEscortMinion(boss, game, { hpPct: 0.14, affixes: ['healer'], isClone: true });
            break;
        }
        case 'mikro_spore_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#c084fc',
                speed: 2.15,
            });
            break;
        }
        case 'mikro_hive_resonance': {
            const allies = getAllies(boss, game, 3);
            for (const ally of allies) ally._grantShieldLayer?.(1);
            if (allies.length === 0) boss._grantShieldLayer?.(2);
            break;
        }
        case 'devourer_abyss_pull': {
            boss.devourState = 'OPENING';
            boss._tickDevourerMawField?.(game);
            break;
        }
        case 'devourer_maw_feed': {
            const didDevour = boss._devourerDevourTargets?.(game, { force: true });
            if (!didDevour) {
                spawnEscortMinion(boss, game, { hpPct: 0.12, affixes: ['shield'] });
            }
            break;
        }
        case 'devourer_void_spit': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#f87171',
                speed: 2.0,
            });
            break;
        }
        case 'viridis_spore_bloom': {
            const maxBloom = CONFIG.balance?.bossConfigs?.viridis?.sporeBloomMax || 18;
            boss.viridisSporeBloom = Math.min(maxBloom, (boss.viridisSporeBloom || 0) + 3);
            for (const ally of getAllies(boss, game, 2)) {
                if (!ally.affixes.includes('armorSpore')) ally.affixes.push('armorSpore');
            }
            break;
        }
        case 'viridis_venom_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#84cc16',
                speed: 2.1,
            });
            break;
        }
        case 'viridis_symbiotic_mend': {
            const allies = getAllies(boss, game, 2);
            for (const ally of allies) ally._grantShieldLayer?.(1);
            if (allies.length === 0 || isEnraged) {
                fired = spawnBossEnergyProjectiles(boss, game, { count: 2, color: '#4ade80', speed: 2.2 });
            }
            break;
        }
        case 'tesla_coil_surge': {
            if ((boss._teslaGroundedTurns || 0) <= 0) {
                const maxP = boss.teslaFieldPowerMax || CONFIG.balance?.bossConfigs?.tesla?.teslaFieldPowerMax || 36;
                boss.teslaFieldPower = Math.min(maxP, (boss.teslaFieldPower || 0) + 6);
            }
            for (const ally of getAllies(boss, game, 3)) {
                ally._teslaChargedTurns = Math.max(ally._teslaChargedTurns || 0, 2);
            }
            break;
        }
        case 'tesla_volt_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#facc15',
                speed: 2.45,
            });
            break;
        }
        case 'tesla_conductor_deploy': {
            const m = spawnEscortMinion(boss, game, { hpPct: 0.14, affixes: ['clone'] });
            if (m) m._teslaChargedTurns = 2;
            break;
        }
        case 'chimera_bipolar_spawn': {
            boss._chimeraSummonFeedersForTurn?.(game);
            break;
        }
        case 'chimera_thermal_devour': {
            boss._chimeraDevourTargets?.(game, { force: true });
            break;
        }
        case 'chimera_crossfire': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                colors: ['#67e8f9', '#fb923c', '#f0abfc'],
                speed: 2.25,
            });
            break;
        }
        case 'ouroboros_orbit_pulse': {
            boss._tickOuroborosOrbit?.(game);
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 1 + volleyBoost,
                color: '#facc15',
                speed: 2.25,
            });
            break;
        }
        case 'ouroboros_echo_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#93c5fd',
                speed: 2.3,
            });
            break;
        }
        case 'ouroboros_coil_shift': {
            boss._grantShieldLayer?.(2);
            for (const ally of getAllies(boss, game, 2)) ally._grantShieldLayer?.(1);
            break;
        }
        case 'custos_auth_pulse': {
            boss._grantShieldLayer?.(2);
            break;
        }
        case 'custos_decree_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: 2 + volleyBoost,
                color: '#efc75a',
                speed: 2.3,
            });
            break;
        }
        case 'custos_sentinel_call': {
            const m = spawnEscortMinion(boss, game, { hpPct: 0.14, affixes: ['shield'], shieldCharges: 2 });
            if (!m) boss._grantShieldLayer?.(2);
            break;
        }
        case 'arche_archive_volley':
        case 'arche_conduit_volley':
        case 'arche_singularity_volley': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: chosen.volleyCount || (2 + volleyBoost),
                color: chosen.color || '#c084fc',
                speed: 2.35,
            });
            break;
        }
        case 'arche_echo_shift': {
            spawnEscortMinion(boss, game, { hpPct: 0.12, affixes: ['shield'], isClone: true });
            break;
        }
        case 'arche_singularity_pulse': {
            fired = spawnBossEnergyProjectiles(boss, game, {
                count: chosen.volleyCount || 2,
                color: '#fde047',
                speed: 2.4,
            });
            boss._grantShieldLayer?.(1);
            break;
        }
        case 'arche_archive_guard':
        default: {
            boss._grantShieldLayer?.(2);
            break;
        }
    }

    if (!game.suppressCombatEffects) {
        game.spawn_createShockwave?.(boss.pos.x, boss.pos.y, chosen.color || '#fb923c');
        game.triggerScreenShake?.(3);
    }

    return { ...chosen, projectilesFired: fired };
}
