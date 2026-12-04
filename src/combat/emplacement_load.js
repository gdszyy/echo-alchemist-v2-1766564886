import { getAmmoAppearance, getAmmoSignalEntries } from '../utils/ammo_readability.js';
import { applyFiringModifiers, applyBeamModifiers } from './emplacement_recipe.js';
import { continuousBeamTiming, directHitLimit, mainProjectileRecipe, scatterCopies } from './projectile_recipe.js';
import { parseRuneGrid, getRuneId } from '../rune_system.js';
import { RUNE_DB, RUNEWORD_DB } from '../rune_config.js';

const runeById = new Map(RUNE_DB.map(def => [def.id, def]));
const runeHoleIds = Object.freeze(RUNE_DB.map(def => def.id));
const runeCache = new WeakMap();

function readRuneLevel(entry) {
    const value = typeof entry === 'object' && entry !== null ? Number(entry.level) : 1;
    return Number.isFinite(value) && value > 0 ? value : 1;
}

export function readBaseSockets(game) {
    const sourceGrid = Array.isArray(game.runeGrid) ? game.runeGrid : [];
    const grid = Array.from({ length: 9 }, (_, index) => sourceGrid[index] ?? null);
    const signature = JSON.stringify(grid.map(entry => [getRuneId(entry), readRuneLevel(entry)]));
    const cached = runeCache.get(game);
    if (cached?.signature === signature) return cached;
    const { activatedCells, activatedRunewords } = parseRuneGrid(grid, RUNEWORD_DB);
    const slots = Array.from({ length: 9 }, (_, index) => {
        const entry = grid[index], id = getRuneId(entry);
        return id ? { id, def: runeById.get(id), level: readRuneLevel(entry), active: activatedCells.has(index) } : null;
    });
    const installed = new Map(runeHoleIds.map(id => [id, { count: 0, level: 0, active: false }]));
    grid.forEach((entry, index) => {
        const id = getRuneId(entry);
        const state = installed.get(id);
        if (!state) return;
        state.count += 1;
        state.level = Math.max(state.level, readRuneLevel(entry));
        if (activatedCells.has(index)) state.active = true;
    });
    const activeWordsByRune = new Map();
    activatedRunewords.forEach(word => {
        for (const id of new Set(word.pattern || [])) {
            if (!installed.has(id)) continue;
            if (!activeWordsByRune.has(id)) activeWordsByRune.set(id, []);
            if (word.name && !activeWordsByRune.get(id).includes(word.name)) {
                activeWordsByRune.get(id).push(word.name);
            }
        }
    });
    const holes = runeHoleIds.map(id => {
        const state = installed.get(id);
        return {
            id,
            def: runeById.get(id),
            active: state.active,
            level: state.level,
            count: state.count,
            words: state.active ? (activeWordsByRune.get(id) || []) : [],
        };
    });
    const value = { signature, slots, words: activatedRunewords.map(word => word.name), holes };
    runeCache.set(game, value);
    return value;
}

function describe(game, raw, fired, payloads, live = null) {
    const effects = game.activeRunewordEffects;
    const special = fired._replaceWithSonSword || fired.type === 'flying_sword' ? '飞剑'
        : fired.wind ? '风弹' : (effects?.irradiation || effects?.blazing_beam) && fired.isLaser ? '照射' : '';
    const beam = !fired.wind && special !== '飞剑' && fired.isLaser;
    const projectile = live || beam || special === '飞剑' ? fired : mainProjectileRecipe(game, fired);
    const entries = getAmmoSignalEntries(projectile);
    const cycles = 1 + Math.max(0, Math.floor(fired.multicast || 0));
    const count = special ? 1 : cycles;
    let burst = special === '照射' ? '持续照射' : special === '飞剑' ? '单次出剑'
        : count > 1 ? `连射 ${count} 发` : '单发';
    if (fired._greedyWheelEnabled) {
        burst = special ? burst + ' · 概率续射' : '概率续射';
    }
    // The native mother sword is one projectile. Only child swords get an attack budget.
    const swordAttacks = special === '飞剑' && (fired._replaceWithSonSword || fired.scatter > 0) ? cycles : null;
    const name = special || (beam ? '激光' : fired.isMatryoshka ? '套娃' : fired.explosive ? '爆破'
        : entries[0]?.key === 'laser' ? '光能弹' : entries[0]?.name || '直击');
    const maxHits = beam ? null : fired._replaceWithSonSword ? cycles : directHitLimit(projectile.pierce, projectile.bounce);
    const hitsLeft = live ? directHitLimit(live.piercesLeft, live.bouncesLeft) : maxHits;
    const hitLabel = special === '照射' ? `持续 ${continuousBeamTiming(fired).pulses} 段照射`
        : beam ? '射线沿途命中' : fired._replaceWithSonSword ? `子剑最多 ${maxHits} 击`
        : live ? `本弹剩余最多 ${hitsLeft} 击` : `主弹最多 ${maxHits} 击`;
    const copies = scatterCopies(game, fired);
    const scatterLabel = copies.full + copies.half ? `每发另有 ${copies.full + copies.half} ${beam ? '束散射' : '枚散弹'}` : '';
    const appearance = getAmmoAppearance(projectile, entries);
    const signal = entries.find(e => e.key === appearance.kind) || entries[0];
    const power = live?.launchDamage ?? (fired.damage || 0);
    const compact = {
        trait: signal ? `${signal.name}${signal.value}层${entries.length > 1 ? '+' : ''}` : name,
        stats: `${power}伤 · ${beam ? (special === '照射' ? '持续' : '沿途') : hitsLeft + '击'}`,
        burst: count > 1 ? `连${count}` : '',
    };
    return { raw, fired, projectile, entries, appearance, compact, payloads, name, special,
        count, burst, swordAttacks, beam, maxHits, hitsLeft, hitLabel, scatterLabel,
        base: raw?.damage ?? null, power };
}

/** Preview one independent trigger pull without consuming its outer round or its inner recipes. */
export function readQueuedShot(game, queue, start, opening) {
    if (!queue[start]) return null;
    let end = start + 1;
    while (queue[end - 1]?.isMatryoshka && queue[end]) end++;
    const raw = queue[start], fired = { ...raw };
    applyFiringModifiers(game, fired, queue.slice(end), opening);
    applyBeamModifiers(game, fired);
    const payloads = queue.slice(start + 1, end);
    let carried = queue[end - 1]?.isMatryoshka && queue[end - 1].nestedPayload;
    while (carried && !payloads.includes(carried)) {
        payloads.push(carried);
        carried = carried.nestedPayload;
    }
    return { ...describe(game, raw, fired, payloads), end };
}

export function readEmplacement(game) {
    const queue = game.ammoQueue || [];
    const idle = game.isEnemyTurn || game.enemyWaveActive;
    const laser = !idle && game._continuousLaserFiring && game._continuousLaserState;
    const pending = !idle && (laser || game.burstQueue?.find(shot => shot.recipe));
    const live = !idle && !pending && (game.projectiles?.find(p => p.active && p.config && !p.isCopy)
        || game.projectiles?.find(p => p.active && p.config));
    let current = null, next = null;
    if (pending) {
        const r = pending.recipe;
        const payloads = [];
        for (let inner = r.nestedPayload; inner && !payloads.includes(inner); inner = inner.nestedPayload) payloads.push(inner);
        current = describe(game, null, r, payloads);
        next = readQueuedShot(game, queue, 0, false);
    } else if (!idle) {
        current = readQueuedShot(game, queue, 0, game._roundFirstShotId == null || game._roundFirstShotId === game.shotIdCounter);
        if (current) next = readQueuedShot(game, queue, current.end, false);
    }
    return { current, next, live: live ? describe(game, null, live.config, [], live) : null,
        sockets: readBaseSockets(game), remaining: queue.length,
        state: idle ? '敌方行动' : laser ? '照射' : pending?.type?.startsWith('greedy_wheel') ? '续射' : pending ? '出膛' : game.isChargingShot ? '蓄力' : '本发',
        burstsLeft: pending ? (game.burstQueue || []).filter(s => s.recipe && s.shotId === pending.shotId).length : 0,
        rotationTarget: queue.length > 1 ? queue[1] : null };
}

export function shotDescription(shot) {
    if (!shot) return '空';
    const attributes = shot.entries.map(e => `${e.name} ${e.value} 层`).join('、') || '无属性';
    const damage = shot.base == null ? `出膛伤害 ${shot.power}` : `基础伤害 ${shot.base}，出膛伤害 ${shot.power}`;
    const payload = shot.payloads.map(r => {
        const attrs = getAmmoSignalEntries(r).map(e => `${e.name} ${e.value} 层`).join('、');
        return `${r.isMatryoshka ? '套娃' : attrs || '直击'}，基础伤害 ${r.damage || 0}`;
    }).join('；');
    const sword = shot.swordAttacks && !shot.fired._replaceWithSonSword ? `，子剑各最多 ${shot.swordAttacks} 击` : '';
    const pattern = [shot.burst, shot.hitLabel, shot.scatterLabel].filter(Boolean).join('，');
    return `${shot.name}，${attributes}，${damage}，${pattern}${sword}${payload ? '，内芯依次为 ' + payload : ''}`;
}
