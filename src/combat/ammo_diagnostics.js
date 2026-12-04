import { eventBus, EVENT_TYPES } from '../event_bus.js';

const HISTORY_LIMIT = 32;
const short = value => typeof value === 'string' ? value.slice(0, 112) : '';

export function isUsableAmmo(recipe) {
    return !!recipe && typeof recipe === 'object' && !Array.isArray(recipe)
        && (recipe.damage == null || (Number.isFinite(recipe.damage) && recipe.damage >= 0))
        && (Number.isFinite(recipe.damage) || (typeof recipe.type === 'string' && !!recipe.type));
}

function describeSlots(recipes, firstSlot = 1) {
    return (Array.isArray(recipes) ? recipes : []).slice(0, 6).map((recipe, index) => ({
        slot: firstSlot + index,
        origin: short(recipe?._workshopOrigin?.id),
        type: short(recipe?._marbleType || recipe?.type),
        damage: Number.isFinite(recipe?.damage) ? recipe.damage : null,
        multicast: Number.isFinite(recipe?.multicast) ? recipe.multicast : 0,
        carry: !!recipe?._workshopCarry,
    }));
}

export function restoreAmmoHistory(game, saved) {
    game._ammoHistory = (Array.isArray(saved) ? saved : []).slice(-HISTORY_LIMIT)
        .filter(item => typeof item?.op === 'string' && typeof item.reason === 'string'
            && Number.isInteger(item.round) && Array.isArray(item.slots))
        .map(item => ({
            op: short(item.op), reason: short(item.reason), source: short(item.source), round: item.round,
            slots: item.slots.slice(0, 6).map((slot, i) => ({
                slot: Number.isInteger(slot?.slot) ? slot.slot : i + 1, origin: short(slot?.origin), type: short(slot?.type),
                damage: Number.isFinite(slot?.damage) ? slot.damage : null, multicast: Number(slot?.multicast) || 0,
                carry: !!slot?.carry,
            })),
            remaining: Number.isInteger(item.remaining) ? item.remaining : 0,
        }));
}

export function recordAmmo(game, op, reason, source, recipes = game.ammoQueue) {
    if (!isLiveAmmoRun(game)) return;
    const history = game._ammoHistory ??= [];
    if (history.length >= HISTORY_LIMIT) history.shift();
    const firstSlot = op === 'fire' ? Math.max(1, (game._lastFiredAmmoSnapshot?.length || 0) - game.ammoQueue.length) : 1;
    history.push({ op, reason, source, round: game.round || 1, slots: describeSlots(recipes, firstSlot),
        remaining: game.ammoQueue?.length || 0 });
}

export function isOrdinaryAmmoRun(game) {
    return isLiveAmmoRun(game) && !game._isTutorialRun && !game._tutorialActive;
}

function isLiveAmmoRun(game) {
    return !game.gameOver && !game.trainingGround?.active && game.phase !== 'training' && !game.workshop_trialActive?.();
}

export function reportAmmoFailure(game, reason, source) {
    if (!isLiveAmmoRun(game) || game._ammoFailureRound === game.round) return;
    game._ammoFailureRound = game.round;
    recordAmmo(game, 'blocked', reason, source);
    const report = {
        reason, source, round: game.round, phase: game.phase,
        firstShot: game._roundFirstShotId ?? null, enemyTurn: !!game.isEnemyTurn,
        chamber: describeSlots(game.ammoQueue), equipped: describeSlots(game.workshopRun?.baseMagazine),
        issued: describeSlots(game._lastFiredAmmoSnapshot), carry: describeSlots(game._carryOverAmmo),
        workshop: game.workshopState?.status || null, materials: game.marbleQueue?.length || 0,
        sealedPacks: game.pendingWorkshopPacks?.length || 0, history: game._ammoHistory,
    };
    const diagnostic = JSON.stringify(report, null, 2);
    console.error('[Ammo] 弹仓无法继续', diagnostic);
    eventBus.emit(EVENT_TYPES.UI_AMMO_DIAGNOSTIC, { diagnostic });
}
