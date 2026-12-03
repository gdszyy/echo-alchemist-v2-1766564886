/** Observes resolved HP writes. Never changes healing rules, health or action timing. */
import { eventBus, EVENT_TYPES } from '../event_bus.js';
import { CONFIG } from '../config.js';

const entries = new WeakMap();
const ids = new WeakMap();
const seamSources = new WeakMap();
let nextId = 1;
let sequence = 1;

export function rememberFrostSeamSource(target, source) {
    seamSources.set(target, source);
}

export function frostSeamSource(target) {
    return seamSources.get(target) || null;
}

function identity(enemy, game) {
    if (!enemy) return { id: null, label: '霜缝（来源未记录）' };
    if (!ids.has(enemy)) ids.set(enemy, nextId++);
    const id = ids.get(enemy);
    const col = Math.max(1, Math.floor((enemy.pos.x - (game?.combatGridLeftX || 0)) / (game?.enemyWidth || enemy.width)) + 1);
    const row = Math.max(1, Math.round((enemy.pos.y - (game?.combatGridTopY || 0)) / (game?.enemyHeight || enemy.height)) + 1);
    const name = enemy.type === 'boss' ? (CONFIG.balance.bossConfigs[enemy.bossType]?.name || '首领') : (enemy.affixes?.includes('healer') ? '治疗者' : '魔像');
    return { id, label: `${name} #${id}（${row}排${col}列）`, entity: new WeakRef(enemy) };
}

function state(enemy, game) {
    let entry = entries.get(enemy);
    if (!entry || entry.game !== game || entry.epoch !== game?._runLifecycleEpoch) {
        entry = { game, epoch: game?._runLifecycleEpoch, received: [], sent: [], revision: 0, clock: 0, receiveFrames: 0, sendFrames: 0 };
        entries.set(enemy, entry);
    }
    return entry;
}

export function readEnemyHealing(enemy, game) {
    return state(enemy, game);
}

export function tickEnemyHealing(enemy, game, frames) {
    const entry = state(enemy, game);
    entry.clock += frames * 1000 / 60;
    entry.receiveFrames = Math.max(0, entry.receiveFrames - frames);
    entry.sendFrames = Math.max(0, entry.sendFrames - frames);
}

export function formatHealingAmount(value) {
    if (Number.isInteger(value)) return String(value);
    if (value < .01) return '不足0.01';
    return '约' + Number(value.toFixed(2));
}

/** Call immediately after the original HP write, before any later damage. Zero gain emits nothing. */
export function recordEnemyHealing(game, source, target, before, requested, kind = 'healer') {
    const after = target.hp;
    const amount = Math.max(0, after - before);
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const sourceInfo = identity(source, game), targetInfo = identity(target, game);
    const record = Object.freeze({ seq: sequence++, source: sourceInfo, target: targetInfo, before, after, amount, requested,
        kind, round: game?.round, at: state(target, game).clock });
    // Fixed 250ms battle-time batch, retained until the next effective batch, including across rounds.
    const add = (entry, field, actor) => {
        const batch = field + 'Batch';
        if (!entry[batch] || entry[batch].round !== record.round || entry.clock - entry[batch].start > 250) {
            entry[field] = [];
            entry[batch] = { round: record.round, start: entry.clock };
        }
        const previous = entry[field].find(item => item.actor.id === actor.id && item.kind === kind);
        if (previous) { previous.amount += amount; previous.count++; previous.last = record; }
        else entry[field].push({ actor, kind, amount, count: 1, last: record });
        entry.revision++;
    };
    add(state(target, game), 'received', sourceInfo);
    if (source) add(state(source, game), 'sent', targetInfo);
    const frames = CONFIG.performance.healingFeedbackFrames;
    state(target, game).receiveFrames = frames;
    if (source && source !== target) state(source, game).sendFrames = frames;
    eventBus.emit(EVENT_TYPES.COMBAT_ENEMY_HEALED, { game, sourceEntity: source, targetEntity: target, ...record });
    return amount;
}
