import { CONFIG, CAMPAIGN_100F_CONFIG } from '../config.js';

const DEFAULT_MINI_BOSS_ORDER = ['ignis', 'glacies', 'mikro', 'devourer'];
const DEFAULT_BIG_BOSS_ORDER = ['viridis', 'tesla', 'chimera', 'ouroboros'];
const CAMPAIGN_100F_BOSS_ORDER = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'custos', 'ouroboros', 'arche'];
const DEFAULT_BOSS_FIRST_ROUND = 5;
const DEFAULT_BOSS_INTERVAL = 14;
const FALLBACK_BOSS_ROUNDS = [5, 19, 33, 47, 61, 75, 89, 103];

function _positiveInteger(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function _resolveBossRoundConfig(curveConfig, bossRounds, campaignMode = 'standard_20f') {
    if (bossRounds !== undefined) return bossRounds || {};
    if (campaignMode === 'campaign_100f' || campaignMode === 'endless_101+') {
        return CAMPAIGN_100F_CONFIG.bossRounds;
    }
    return curveConfig?.BOSS_SCHEDULE || CONFIG?.balance?.bossRounds || {};
}

function _getBossScheduleConfig(curveConfig, bossRounds, campaignMode = 'standard_20f') {
    const config = _resolveBossRoundConfig(curveConfig, bossRounds, campaignMode);
    const configuredSchedule = Array.isArray(config?.schedule)
        ? config.schedule
            .map(round => Number(round))
            .filter(round => Number.isFinite(round) && round > 0)
            .map(round => Math.floor(round))
        : [];
    const schedule = configuredSchedule.length > 0 ? configuredSchedule : FALLBACK_BOSS_ROUNDS;
    const firstRound = _positiveInteger(
        config?.firstBoss ?? schedule[0],
        DEFAULT_BOSS_FIRST_ROUND
    );
    const interval = _positiveInteger(
        config?.fixedInterval ?? config?.intervalMin,
        DEFAULT_BOSS_INTERVAL
    );
    return { schedule, firstRound, interval };
}

export function getBossScheduleRound(spawnCount, curveConfig = null, bossRounds = undefined, campaignMode = 'standard_20f') {
    const index = Math.max(0, Math.floor(Number(spawnCount) || 0));
    const { schedule, firstRound, interval } = _getBossScheduleConfig(curveConfig, bossRounds, campaignMode);

    if (schedule.length > 0 && index < schedule.length) return schedule[index];
    if (campaignMode === 'campaign_100f' || campaignMode === 'endless_101+') {
        return 100 + (index - schedule.length + 1) * 10;
    }
    return firstRound + index * interval;
}

/** The HP templates were tuned on a seven-round boss cycle. Keep each boss's
 * template milestone when extending the number of playable rounds between them. */
export function getEnemyHealthRound(round, bossRounds = CONFIG.balance.bossRounds) {
    const wave = Math.max(1, Number(round) || 1);
    const first = _positiveInteger(bossRounds?.firstBoss, DEFAULT_BOSS_FIRST_ROUND);
    const interval = _positiveInteger(bossRounds?.fixedInterval, DEFAULT_BOSS_INTERVAL);
    const healthInterval = _positiveInteger(bossRounds?.healthCurveInterval, 7);
    return wave <= first ? wave : first + (wave - first) * healthInterval / interval;
}

/**
 * Return the next free fixed-schedule round at or after minRound.
 *
 * Boss identity remains tied to spawnCount. If a boss survives past its next
 * scheduled milestone, advancing only the due round would silently skip that
 * boss forever; this helper instead shifts the queued boss to the next free
 * cadence slot.
 */
export function getBossScheduleRoundAtOrAfter(
    spawnCount,
    minRound,
    curveConfig = null,
    bossRounds = undefined
) {
    const lowerBound = Math.max(1, Math.floor(Number(minRound) || 1));
    let scheduledRound = getBossScheduleRound(spawnCount, curveConfig, bossRounds);
    if (scheduledRound >= lowerBound) return scheduledRound;

    const { interval } = _getBossScheduleConfig(curveConfig, bossRounds);
    const steps = Math.ceil((lowerBound - scheduledRound) / interval);
    scheduledRound += steps * interval;
    return scheduledRound;
}

export function readSavedBossCount(state) {
    if (Number.isInteger(state?._bossSpawnCount) && state._bossSpawnCount >= 0) return state._bossSpawnCount;
    const history = Array.isArray(state?.bossHistory) ? state.bossHistory : [];
    const pending = normalizeBossKey(state?._pendingBossSpawn?.bossId);
    // Selecting a boss appends its ID before the pending entrance actually spawns it.
    return Math.max(0, history.length - (pending && normalizeBossKey(history.at(-1)) === pending ? 1 : 0));
}

/** Old saves use their actual encounter history to join the extended schedule. */
export function resolveBossScheduleOnLoad(state, curveConfig = null, bossRounds = undefined) {
    const round = Math.max(1, Math.floor(Number(state?.round) || 1));
    const spawnCount = readSavedBossCount(state);
    // [v9] 教程局复用标准首领日程（R5 首领），不再锁死 R2
    // A saved combat round has already prepared its wave. A real staged
    // entrance can still be due this round and must retain its identity.
    if (state?._pendingBossSpawn) return round;
    return getBossScheduleRoundAtOrAfter(spawnCount, round + 1, curveConfig, bossRounds);
}

export function normalizeBossKey(id) {
    const raw = String(id || '').replace(/^boss_/, '');
    return raw === 'micro' ? 'mikro' : raw;
}

export function getBossDisplayName(bossId, bossConfigs = null, bossDb = []) {
    const key = normalizeBossKey(bossId);
    if (!key) return 'Boss';
    const configName = bossConfigs?.[key]?.name;
    const dbEntry = (bossDb || []).find(entry => normalizeBossKey(entry?.id) === key);
    return configName || dbEntry?.name || key;
}

export function getBossShortName(bossId, bossConfigs = null, bossDb = []) {
    const fullName = getBossDisplayName(bossId, bossConfigs, bossDb);
    const parts = String(fullName).split(/[·・]/);
    return (parts[parts.length - 1] || fullName).trim();
}

function _uniqueKnownBosses(ids, fallbackOrder) {
    const fallbackSet = new Set(fallbackOrder);
    const unique = [];
    ids.forEach(id => {
        const key = normalizeBossKey(id);
        if (fallbackSet.has(key) && !unique.includes(key)) unique.push(key);
    });
    return unique.length > 0 ? unique : fallbackOrder;
}

export function getBossOrder(isBigBoss, curveConfig = null, campaignMode = 'standard_20f') {
    if (campaignMode === 'campaign_100f' || campaignMode === 'endless_101+') {
        return CAMPAIGN_100F_BOSS_ORDER;
    }
    const segmentIds = (curveConfig?.THEME_SEGMENTS || [])
        .map(segment => normalizeBossKey(segment?.bossId))
        .filter(Boolean);
    return isBigBoss
        ? _uniqueKnownBosses(segmentIds, DEFAULT_BIG_BOSS_ORDER)
        : _uniqueKnownBosses(segmentIds, DEFAULT_MINI_BOSS_ORDER);
}

export function predictBossIdFromHistory(history, isBigBoss, curveConfig = null, campaignMode = 'standard_20f') {
    const order = getBossOrder(isBigBoss, curveConfig, campaignMode);
    const normalizedHistory = Array.isArray(history) ? history.map(normalizeBossKey) : [];
    const appeared = normalizedHistory.filter(id => order.includes(id));
    const remaining = order.filter(id => !appeared.includes(id));
    return remaining.length > 0 ? remaining[0] : order[appeared.length % order.length];
}

export function getNextBossRoundPreview(game, curveConfig = null, bossRounds = undefined) {
    if (!game) return null;

    const scheduledRound = Number(game._nextBossRound);
    if (scheduledRound >= 9000) return null;
    if (Number.isFinite(scheduledRound) && scheduledRound > 0 && scheduledRound < 9000) {
        return scheduledRound;
    }

    const spawnCount = game._bossSpawnCount || 0;
    if (game._isTutorialRun) return spawnCount === 0 ? 2 : null;

    return getBossScheduleRound(spawnCount, curveConfig, bossRounds, game.campaignMode || 'standard_20f');
}

export function getBossPreviewInfo(game, curveConfig = null, bossRounds = undefined) {
    if (!game) return null;
    const currentRound = Math.max(1, Number(game.round) || 1);
    const boss = (game.enemies || []).find(enemy =>
        enemy?.type === 'boss' && enemy.active && !enemy.isDead && enemy.hp > 0
    );
    const entityId = normalizeBossKey(boss?.bossType || boss?.bossId || boss?.id);
    if (boss && !boss._pendingEntrance) {
        return {
            bossId: entityId, activeBoss: boss, currentRound, isBigBoss: !!boss.isBigBoss,
            isPending: false, known: true, nextRound: null, turnsUntil: 0,
        };
    }

    // A boss is allocated (and appended to history) before its entrance is shown.
    const pendingBossId = entityId || normalizeBossKey(game._pendingBossSpawn?.bossId);
    const nextRound = boss ? currentRound : getNextBossRoundPreview(game, curveConfig, bossRounds);
    if (!nextRound || nextRound < currentRound
        || (!pendingBossId && nextRound === game._lastBossSpawnRound)) return null;
    const isBigBoss = pendingBossId
        ? !!(boss?.isBigBoss ?? game._pendingBossSpawn?.isBigBoss)
        : (game?._isTutorialRun ? true : (game?._bossSpawnCount || 0) >= 4);
    const bossId = pendingBossId || predictBossIdFromHistory(game?.bossHistory, isBigBoss, curveConfig);

    let history = Array.isArray(game?.bossHistory) ? game.bossHistory.map(normalizeBossKey) : [];
    if (pendingBossId && history[history.length - 1] === pendingBossId) {
        history = history.slice(0, -1);
    }
    const defeated = Array.isArray(game?.bossDefeatedLog)
        ? game.bossDefeatedLog.map(entry => normalizeBossKey(entry?.bossId))
        : [];

    return {
        bossId,
        currentRound,
        isBigBoss,
        isPending: !!pendingBossId,
        known: [...history, ...defeated].includes(bossId),
        nextRound,
        turnsUntil: nextRound - currentRound,
    };
}
