import { CONFIG } from './config.js';
import { canAimCombatShot } from './combat/ammo_magazine.js';
import { workshopCloneRecipes } from './workshop_flow.js';

const JOURNAL_KEY = 'echo_alchemist_workshop_run_checkpoint';
const MIN_REGRIND_ROUND = 4;
const LATE_REGRIND_ROUND = 9;
const RUNE_SLOT_LIMIT = 3;
let workshopRunSequence = 0;

function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
}

function savedRound(value, maximum) {
    return Number.isInteger(value) && value >= 1 && value <= maximum ? value : null;
}

export function newWorkshopRunId() {
    return globalThis.crypto?.randomUUID?.() || `workshop-run-${Date.now()}-${++workshopRunSequence}`;
}

export function normalizeWorkshopRun(raw, round, scope = null) {
    const id = typeof raw?.id === 'string' && raw.id ? raw.id : scope || newWorkshopRunId();
    const lastActualRound = savedRound(raw?.lastActualRound, round) || round;
    let overlay = null;
    if (savedRound(raw?.overlay?.round, round)
        && getWorkshopOrigin(raw.overlay.base) && getWorkshopOrigin(raw.overlay.result)?.id === raw.overlay.base._workshopOrigin.id) {
        overlay = clone(raw.overlay);
    }
    return {
        id,
        lastActualRound,
        availableSinceRound: savedRound(raw?.availableSinceRound, round)
            ? raw.availableSinceRound
            : null,
        shotRound: savedRound(raw?.shotRound, round),
        reservedForRound: savedRound(raw?.reservedForRound, round + 1),
        baseMagazine: workshopCloneRecipes(raw?.baseMagazine)
            .filter(recipe => !recipe._workshopCarry && !recipe._workshopTemporary)
            .slice(0, CONFIG.gameplay.selectionReq || 3),
        overlay,
    };
}

export function readWorkshopProgress(store, runId) {
    try {
        const saved = JSON.parse(store?.getItem(JOURNAL_KEY) || 'null');
        return saved?.id === runId ? saved : null;
    } catch {
        return null;
    }
}

export function writeWorkshopProgress(store, run) {
    try {
        store.setItem(JOURNAL_KEY, JSON.stringify({
            id: run.id,
            shotRound: run.shotRound,
            reservedForRound: run.reservedForRound,
        }));
        return true;
    } catch {
        return false;
    }
}

export function nextWorkshopOpportunity(lastActualRound) {
    const early = Math.max(MIN_REGRIND_ROUND, lastActualRound + 3);
    return early < LATE_REGRIND_ROUND ? early : Math.max(LATE_REGRIND_ROUND, lastActualRound + 6);
}

export function workshopOpportunityRound(run) {
    return run.availableSinceRound || nextWorkshopOpportunity(run.lastActualRound);
}

export function recordWorkshopOpportunity(run, round) {
    const due = workshopOpportunityRound(run);
    if (run.lastActualRound < round && due <= round && !run.availableSinceRound) {
        run.availableSinceRound = due;
    }
    return run.availableSinceRound;
}

export function recordWorkshopGrind(run, round, preserveAvailable = false) {
    if (run.lastActualRound > round) return false;
    run.lastActualRound = round;
    if (!preserveAvailable) run.availableSinceRound = null;
    run.reservedForRound = null;
    return true;
}

export function getWorkshopOrigin(recipe) {
    const origin = recipe?._workshopOrigin;
    if (typeof origin?.id !== 'string' || !origin.id || typeof origin.type !== 'string'
        || !Object.hasOwn(CONFIG.ui.attributeDisplay, origin.type)
        || !Array.isArray(origin.runeSlots) || origin.runeSlots.length > RUNE_SLOT_LIMIT
        || origin.runeSlots.some(slot => typeof slot?.runeId !== 'string' || !slot.runeId
            || typeof slot.element !== 'string' || !slot.element)) return null;
    return origin;
}

export function setWorkshopOrigin(recipe, workshop, marble, index) {
    const original = workshop.regrind?.origin;
    const origin = {
        id: original?.id || `${workshop.packageId}:${index}`,
        type: marble.type,
        runeSlots: clone(marble.runeSlots || []),
    };
    recipe._marbleType = origin.type;
    recipe._workshopOrigin = origin;
    return recipe;
}

export function workshopBaseRecipes(run, recipes) {
    const overlay = run?.overlay;
    return workshopCloneRecipes(recipes).map(recipe =>
        overlay && recipe._workshopTemporary === overlay.id ? clone(overlay.base) : recipe);
}

export function workshopEffectiveRecipes(run, recipes, round) {
    const base = workshopBaseRecipes(run, recipes);
    const overlay = run?.overlay;
    if (!overlay || round < overlay.round || round > overlay.round + 1) return base;
    const target = getWorkshopOrigin(overlay.base)?.id;
    const slot = base.findIndex(recipe => !recipe._workshopCarry && getWorkshopOrigin(recipe)?.id === target);
    if (slot !== -1) base[slot] = { ...clone(overlay.result), _workshopTemporary: overlay.id };
    return base;
}

export function workshopInstallRegrind(run, round, base, result) {
    const origin = getWorkshopOrigin(base);
    if (!origin || getWorkshopOrigin(result)?.id !== origin.id) return false;
    run.overlay = { id: `${round}:${origin.id}`, round, base: clone(base), result: clone(result) };
    return true;
}

// A paid comparison or a subsequent fresh round must begin with the durable recipes.
export function workshopEndOverlay(game) {
    const run = game.workshopRun;
    if (!run?.overlay) return;
    for (const key of ['ammoQueue', '_lastFiredAmmoSnapshot', '_chargedAmmoQueue', '_carryOverAmmo']) {
        if (Array.isArray(game[key])) game[key] = workshopBaseRecipes(run, game[key]);
    }
    run.overlay = null;
}

export function workshopAllowsRegrind(game) {
    return !game._isTutorialRun && !game._tutorialActive && game.phase !== 'training'
        && !game.trainingGround?.active && !game.gameOver
        && !(game.ownedRelics || []).includes('chaos_pact');
}

export function workshopHasShot(game) {
    return game._roundFirstShotId != null || game.workshopRun?.shotRound === game.round;
}

export function workshopCanSuspendCombat(game) {
    return canAimCombatShot(game) && !workshopHasShot(game)
        && !game.workshopState?.active && !game._roundStartResolverActive
        && !game._roundStartRelicHookDelayActive && !game._roundStartCheckpointReady
        && !game.isVisualEffectActive && !game._runeClaimPending && !game._moduleEditorActive
        && !game._relicOverlaySession?.active && !game._runShopSession?.active
        && !game._potionAlchemySession?.active && !game._potionTowers?.length
        && !game.sonSwordQueue?.length && !game.enemies?.some(enemy => enemy.active
            && (enemy._pendingEntrance || enemy.entranceTimer > 0));
}

export function getWorkshopAvailability(game) {
    const round = game.round || 1;
    const run = game.workshopRun || { lastActualRound: 1 };
    const readyAt = workshopOpportunityRound(run);
    const eligibleRun = workshopAllowsRegrind(game) && game.phase === 'combat';
    const source = workshopHasShot(game) ? game._lastFiredAmmoSnapshot : game.ammoQueue;
    const slots = workshopCloneRecipes(source).map((recipe, index) => {
        const reason = getWorkshopRegrindSlotReason(recipe, source[index - 1], run.baseMagazine);
        return { index, recipe, eligible: !reason, reason };
    });
    const canUseSlot = slots.some(slot => slot.eligible);
    const available = eligibleRun && round >= readyAt && run.lastActualRound < round;
    const canOpen = available && canUseSlot && workshopCanSuspendCombat(game);
    const canReserve = eligibleRun && workshopHasShot(game)
        && ((canUseSlot && readyAt <= round + 1) || game.pendingWorkshopPacks?.length > 0);
    const pendingPacks = game.pendingWorkshopPacks?.length || 0;
    const firstPack = game.pendingWorkshopPacks?.[0];
    const packReadyAt = firstPack?.source === 'run_shop_purchase' ? firstPack.round + 1 : round;
    return {
        mode: !eligibleRun ? 'unavailable' : canOpen ? 'open' : canReserve ? 'reserve'
            : !canUseSlot && slots.length ? 'missing_origin' : 'waiting',
        available, canOpen, canReserve, reserved: run.reservedForRound >= round,
        canOpenPack: eligibleRun && pendingPacks > 0 && round >= packReadyAt
            && workshopCanSuspendCombat(game) && run.lastActualRound !== round,
        readyAt, packReadyAt: firstPack ? packReadyAt : null, slots, pendingPacks,
    };
}

export function getWorkshopStableBase(magazine, recipe) {
    const source = getWorkshopOrigin(recipe);
    if (!source || !Array.isArray(magazine)) return null;
    const candidates = magazine.filter(entry => {
        const origin = getWorkshopOrigin(entry);
        return !entry._workshopCarry && !entry._workshopTemporary && origin?.id === source.id
            && origin.type === source.type && origin.runeSlots.length === source.runeSlots.length
            && origin.runeSlots.every((slot, index) => slot.runeId === source.runeSlots[index].runeId
                && slot.element === source.runeSlots[index].element
                && slot.statAmount === source.runeSlots[index].statAmount);
    });
    return candidates.length === 1 ? candidates[0] : null;
}

export function getWorkshopRegrindSlotReason(recipe, previous, baseMagazine) {
    if (recipe?._workshopCarry) return 'carry_only';
    if (!getWorkshopStableBase(baseMagazine, recipe)) return 'missing_origin';
    if (previous?.isMatryoshka || recipe.isMatryoshka || recipe.nestedPayload || recipe.chainPayload || recipe.potionPayload
        || recipe.potionSpell || recipe.enchantment) return 'combined_recipe';
    return '';
}

export function workshopSeedRandom(seed) {
    let value = seed >>> 0;
    return () => {
        value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
        return value / 4294967296;
    };
}
