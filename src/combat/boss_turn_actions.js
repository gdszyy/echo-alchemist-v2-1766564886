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

/**
 * [Ver 17.0 B2] 统一 telegraph 时长表（帧）：severity 越高，蓄力读招窗口越长。
 * 弹幕 telegraph、头顶意图面板节拍、地面预警动画共用同一张表，禁止各处自写魔数。
 * 未显式指定 `spec.telegraphFrames` 时按本表取帧数。
 */
export const BOSS_TELEGRAPH_FRAMES_BY_SEVERITY = Object.freeze({ 1: 24, 2: 32, 3: 40, 4: 56 });

/** 弹幕类动作识别（弹幕只按真实出膛数分级，最高 3，绝不到 4） */
const BOSS_VOLLEY_RE = /volley|barrage|cinder|shard_throw|弹幕/;

/** 吞噬/巨口类动作识别：恒为 severity 4（含 force:true 的强制吞噬） */
const BOSS_DEVOUR_RE = /(^|_)(devour|thermal_devour|maw|maw_feed)$/;

/** 非 volleyCount 显式声明的弹幕动作基准出膛数（与各 Boss 循环原行为一致） */
const BOSS_VOLLEY_BASE_COUNT = Object.freeze({
    ignis_cinder_volley: 1,
    glacies_shard_volley: 2,
    mikro_spore_volley: 2,
    devourer_void_spit: 2,
    viridis_venom_volley: 2,
    viridis_symbiotic_mend: 2,
    tesla_volt_volley: 2,
    chimera_crossfire: 2,
    ouroboros_orbit_pulse: 1,
    ouroboros_echo_volley: 2,
    custos_decree_volley: 2,
    arche_archive_volley: 2,
    arche_conduit_volley: 2,
    arche_singularity_volley: 3,
    arche_singularity_pulse: 2,
});

/** buff / pull 的「层数」静态底表：单层 -> 2，双层/强化 -> 3 */
const BOSS_ACTION_LAYER_TABLE = Object.freeze({
    ignis_surge: 2,
    tesla_coil_surge: 2,
    viridis_spore_bloom: 2,
    ouroboros_coil_shift: 2,
    custos_auth_pulse: 2,
    arche_archive_guard: 2,
    devourer_abyss_pull: 1,
});

function bossActionKey(action) {
    return String(action?.key || '').toLowerCase();
}

function bossActionKind(action) {
    return String(action?.kind || action?.type || '').toLowerCase();
}

/** 是否吞噬/巨口类（force:true 强制吞噬同样计入） */
function isBossDevourAction(action, ctx = {}) {
    if (!action) return false;
    if (bossActionKind(action) === 'devour' || action.devour === true) return true;
    const key = bossActionKey(action);
    if (BOSS_DEVOUR_RE.test(key)) return true;
    if (action.force === true || ctx.force === true) {
        // 强制吞噬（巨口喂养/热核吞噬）：确认是吞噬类而非牵弐/吐息
        return /maw|devour/.test(key) && !/pull|spit/.test(key);
    }
    return false;
}

/**
 * 预告与执行共用的弹幕出膛数解析器（唯一事实源，保证 preview.severity === actual.severity）
 * - 显式 volleyCount 优先（Arche 各阶段）
 * - 狂暴加成在此统一叠加，不再被 `chosen.volleyCount` 静默短路
 */
export function resolveBossVolleyCount(intent, ctx = {}) {
    if (!intent) return 1;
    const key = bossActionKey(intent);
    const declared = Math.floor(Number(intent.volleyCount));
    let count = Number.isFinite(declared) && declared > 0
        ? declared
        : (BOSS_VOLLEY_BASE_COUNT[key] ?? 2);
    const round = Math.floor(Number(ctx.round ?? intent.round ?? 1));
    if (key === 'ignis_cinder_volley' && Number.isFinite(round) && round >= 12) count += 1;
    if (ctx.isEnraged === true && intent.noEnrageBoost !== true) count += 1;
    return Math.max(1, Math.min(4, count));
}

function resolveBossAllyCount(action, ctx = {}) {
    const n = Number(action?.allyCount ?? ctx.allyCount);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function resolveBossActionLayers(action, ctx = {}) {
    const declared = Number(action?.layers ?? action?.stacks ?? action?.tiers ?? ctx.layers);
    if (Number.isFinite(declared) && declared > 0) return Math.floor(declared);
    const table = BOSS_ACTION_LAYER_TABLE[bossActionKey(action)];
    if (Number.isFinite(table) && table > 0) return table;
    if (action?.boosted === true || action?.enraged === true) return 2;
    return 1;
}

function resolveBossFiredCount(action, ctx = {}) {
    const observed = Math.floor(Number(action?.fired ?? action?.projectilesFired ?? ctx.fired));
    // 实发 > 0 时以实发为准；被 maxInFlight 门控挡回（0）时回落到计划出膛数，避免预告/实发漂移
    if (Number.isFinite(observed) && observed > 0) return observed;
    return resolveBossVolleyCount(action, ctx);
}

function severityForSingleAction(action, ctx = {}) {
    if (!action) return 0;
    const kind = bossActionKind(action);
    const key = bossActionKey(action);
    if (isBossDevourAction(action, ctx)) return 4;
    if (kind === 'summon' || kind === 'stitch' || kind === 'orbit') return 3;
    if (kind === 'rally' || kind === 'heal') return resolveBossAllyCount(action, ctx) >= 1 ? 3 : 2;
    if (kind === 'buff' || kind === 'pull') return resolveBossActionLayers(action, ctx) >= 2 ? 3 : 2;
    if (kind === 'volley' || BOSS_VOLLEY_RE.test(key)) {
        const fired = resolveBossFiredCount(action, ctx);
        if (fired <= 1) return 1;
        if (fired === 2) return 2;
        return 3;
    }
    // 未登记动作：强化/双层 -> 3，其余按轻压 2 兜底
    return resolveBossActionLayers(action, ctx) >= 2 ? 3 : 2;
}

/**
 * Boss 战术动作真 severity 分级（纯函数，范围 0..4）
 *
 * 分级不变量：
 *  1. 单调性：同等条件下威胁越强 severity 不降（弹幕按出膛数单调递增）；
 *  2. 弹幕天花板：volley 最高 3，绝不出现 4；
 *  3. 吞噬定级：devour / maw / force:true 巨口恒为 4；
 *  4. 双动作取 max（`intent.extraActions` 或 `ctx.actions`），绝不求和；
 *  5. 预告与执行共用 `resolveBossVolleyCount`，故 preview.severity === actual.severity。
 *
 * @param {object|null} intent Boss 战术意图（含 key/kind/volleyCount/fired/allyCount/layers）
 * @param {{round?:number, allyCount?:number, isEnraged?:boolean, fired?:number, force?:boolean, layers?:number, actions?:object[]}} ctx
 * @returns {number} 0..4
 */
export function computeBossActionSeverity(intent, ctx = {}) {
    const extras = [];
    if (Array.isArray(intent?.extraActions)) extras.push(...intent.extraActions);
    if (Array.isArray(ctx.actions)) extras.push(...ctx.actions);
    let severity = severityForSingleAction(intent, ctx);
    for (const extra of extras) {
        if (!extra) continue;
        severity = Math.max(severity, severityForSingleAction(extra, ctx));
    }
    return Math.max(0, Math.min(4, severity));
}

/** Boss 当前是否处于狂暴（与执行期同一判定） */
function isBossActionEnraged(boss) {
    if (!boss) return false;
    const ratio = CONFIG.balance?.bossEnrageHpRatio ?? 0.2;
    return Boolean(boss.berserked || (boss.hp / Math.max(1, boss.maxHp)) < ratio);
}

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

    // [Ver 17.0 B2] 真 severity：预告阶段就按存活友军/狂暴/弹幕量算好，执行期复用同一套规则
    const severityCtx = {
        round: Math.max(1, Math.floor(Number(game?.round) || 1)),
        allyCount: getAllies(boss, game, 3).length,
        isEnraged: isBossActionEnraged(boss),
    };
    const severity = computeBossActionSeverity(entry, severityCtx);
    const telegraphFrames = BOSS_TELEGRAPH_FRAMES_BY_SEVERITY[severity]
        || BOSS_TELEGRAPH_FRAMES_BY_SEVERITY[2];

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
        severity,
        telegraphFrames,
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
    // [Ver 17.0 B2] 未显式指定时按统一 severity 帧表取蓄力窗口
    const severity = Math.max(1, Math.min(4, Math.floor(Number(spec.severity) || 3)));
    const telegraphFrames = Math.max(
        18,
        Math.floor(Number(spec.telegraphFrames) || BOSS_TELEGRAPH_FRAMES_BY_SEVERITY[severity] || 40)
    );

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
    const origin = boss?.pos;
    return list
        .filter((e) => e && e.active && e !== boss && e.type !== 'boss' && e.pos
            && typeof e.pos.dist === 'function')
        .sort((a, b) => (origin && typeof origin.dist === 'function' ? a.pos.dist(origin) - b.pos.dist(origin) : 0))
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
    const isEnraged = isBossActionEnraged(boss);
    const sevCtx = {
        round,
        isEnraged,
        allyCount: getAllies(boss, game, 3).length,
    };

    let fired = 0;
    // 双动作（如 环绕+齐射、共生回春+反击齐射）登记实发量，最终 severity 取 max 不求和
    const performedActions = [];
    const fireVolley = (spec = {}) => {
        const planned = Math.max(1, Math.min(4, Math.floor(Number(spec.count) || 1)));
        const severity = computeBossActionSeverity(chosen, { ...sevCtx, fired: planned });
        fired = spawnBossEnergyProjectiles(boss, game, { ...spec, count: planned, severity });
        if (fired > 0) {
            performedActions.push({ key: chosen.key, kind: 'volley', fired, volleyCount: planned });
        }
        return fired;
    };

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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
                color: '#84cc16',
                speed: 2.1,
            });
            break;
        }
        case 'viridis_symbiotic_mend': {
            const allies = getAllies(boss, game, 2);
            for (const ally of allies) ally._grantShieldLayer?.(1);
            if (allies.length === 0 || isEnraged) {
                fired = fireVolley({ count: resolveBossVolleyCount(chosen, sevCtx), color: '#4ade80', speed: 2.2 });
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
                colors: ['#67e8f9', '#fb923c', '#f0abfc'],
                speed: 2.25,
            });
            break;
        }
        case 'ouroboros_orbit_pulse': {
            boss._tickOuroborosOrbit?.(game);
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
                color: '#facc15',
                speed: 2.25,
            });
            break;
        }
        case 'ouroboros_echo_volley': {
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            // [Ver 17.0 B2] 狂暴加成统一走 resolveBossVolleyCount，不再被 chosen.volleyCount 静默短路
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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
            fired = fireVolley({
                count: resolveBossVolleyCount(chosen, sevCtx),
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

    // [Ver 17.0 B2] 实发闭环：预告 severity 与执行 severity 共用同一套规则（双动作取 max）
    const actualSeverity = computeBossActionSeverity(chosen, { ...sevCtx, fired, actions: performedActions });
    if (boss._bossActionFx) boss._bossActionFx.severity = actualSeverity;

    if (!game.suppressCombatEffects) {
        game.spawn_createShockwave?.(boss.pos.x, boss.pos.y, chosen.color || '#fb923c');
        game.triggerScreenShake?.(3);
    }

    return {
        ...chosen,
        severity: actualSeverity,
        previewSeverity: Math.max(0, Math.min(4, Math.floor(Number(chosen.severity) || 0))),
        projectilesFired: fired,
    };
}
