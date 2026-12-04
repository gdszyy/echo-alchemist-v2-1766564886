import { CONFIG } from './config.js';
import { isUsableAmmo } from './combat/ammo_diagnostics.js';
import { getWorkshopOrigin, issueWorkshopSelection, workshopAllowsRegrind } from './workshop_regrind.js';
import { workshopCloneRecipes } from './workshop_flow.js';

const COATINGS = ['pyro', 'cryo', 'lightning', 'venom'];
const COATING_LIMIT = 2;
const DAMAGE_LIMIT = 3;

function transferFrom(recipe) {
    let key = 'damage';
    let strongest = 0;
    for (const element of COATINGS) {
        const layers = recipe[element];
        if (Number.isFinite(layers) && layers > strongest) {
            key = element;
            strongest = layers;
        }
    }
    const value = key === 'damage' ? recipe.damage || 0 : strongest;
    const limit = key === 'damage' ? DAMAGE_LIMIT : COATING_LIMIT;
    return { key, amount: Math.min(limit, Math.ceil(value / 2)) };
}

function materialReason(slots, index) {
    const recipe = slots[index].recipe;
    if (!isUsableAmmo(recipe) || COATINGS.some(key => recipe[key] != null
        && (!Number.isFinite(recipe[key]) || recipe[key] < 0))) return '配方不完整';
    if (recipe._ammoFusion) return '已合成';
    if (recipe._workshopCarry || recipe._workshopTemporary) return '临时弹';
    if (recipe.isMatryoshka || slots[index - 1]?.recipe?.isMatryoshka || recipe.nestedPayload
        || recipe.chainPayload || recipe.potionPayload || recipe.potionSpell || recipe.enchantment) return '组合件或内芯';
    const id = getWorkshopOrigin(recipe)?.id;
    if (!id || slots.filter(slot => slot.recipe?._workshopOrigin?.id === id).length !== 1) return '原料身份不明';
    return '';
}

// Only the magazine the player is about to equip can be spent. Discarded
// comparison cards cannot pay the cost or fill the slot opened by the donor.
export function getAmmoFusionContext(game) {
    if (!workshopAllowsRegrind(game)) return null;
    const bench = game.workshopState;
    const compare = game.replaceAmmoContext;
    let owner, fresh, old, indices;
    if (game.phase === 'gathering' && bench?.active && bench.status === 'settled'
        && !bench.regrind && !bench.chargedRecipes?.length) {
        owner = bench;
        fresh = bench.recipes;
        old = [];
        indices = fresh.map((_, index) => index);
    } else if (game.phase === 'selection' && compare?.active
        && compare.newRecipes?.some(recipe => getWorkshopOrigin(recipe))) {
        owner = compare;
        fresh = compare.newRecipes;
        old = compare.chargedRecipes;
        indices = compare.selectedIndices;
    } else return null;
    const cap = CONFIG.gameplay.selectionReq || 3;
    const all = [...fresh, ...old];
    const complete = Array.isArray(indices) && indices.length === Math.min(cap, all.length)
        && new Set(indices).size === indices.length && indices.every(index => Number.isInteger(index)
            && index >= 0 && index < all.length && isUsableAmmo(all[index]));
    const slots = complete ? indices.map(index => ({
        recipe: all[index], oldIndex: index < fresh.length ? -1 : index - fresh.length,
    })) : [];
    const previouslyIssued = game._workshopBattleReturn?.ammo
        || (game._carryOverAmmo?.length
            ? [...game._carryOverAmmo.map(recipe => ({ ...recipe, _workshopCarry: true })), ...old] : []);
    const issued = issueWorkshopSelection(slots.map(slot => slot.recipe), old,
        slots.map(slot => slot.oldIndex), previouslyIssued);
    slots.forEach((slot, index) => { slot.reason = materialReason(slots, index); });
    const eligible = slots.filter(slot => !slot.reason);
    const reason = owner.ammoFusionSealed ? '本次已合成'
        : !complete ? '请先选满待装弹匣'
        : eligible.length < 2 ? '需要两枚可合成的独立子弹'
        : !eligible.some(slot => transferFrom(slot.recipe).amount > 0) ? '副弹没有可转入的属性或伤害' : '';
    return { owner, comparing: owner === compare, slots, old, previouslyIssued, issued, reason,
        discarded: all.length - slots.length };
}

export function previewAmmoFusion(game, primary, donor) {
    const context = getAmmoFusionContext(game);
    if (!context || context.reason || !Number.isInteger(primary) || !Number.isInteger(donor)
        || primary === donor || !context.slots[primary] || !context.slots[donor]
        || context.slots[primary].reason || context.slots[donor].reason) return null;
    const shell = context.slots[primary].recipe, material = context.slots[donor].recipe;
    const transfer = transferFrom(material);
    if (!transfer.amount) return null;
    const [product] = workshopCloneRecipes([shell]);
    const mainId = shell._workshopOrigin.id, donorId = material._workshopOrigin.id;
    product[transfer.key] = (product[transfer.key] || 0) + transfer.amount;
    product._ammoFusion = { mainId, donorId };
    product._workshopOrigin.id = 'fusion:' + JSON.stringify([mainId, donorId]);
    delete product._marbleIndex;
    const slots = context.slots.map((slot, index) => index === primary ? { recipe: product, oldIndex: -1 } : slot)
        .filter((_, index) => index !== donor);
    const issued = issueWorkshopSelection(slots.map(slot => slot.recipe), context.old,
        slots.map(slot => slot.oldIndex), context.previouslyIssued);
    const signature = JSON.stringify([game.workshopRun?.id, game.round, context.owner.newRecipes || context.owner.recipes,
        context.old, context.slots, context.previouslyIssued]);
    return { owner: context.owner, primary, donor, signature, slots, issued, before: context.issued,
        productIndex: slots.findIndex(slot => slot.recipe === product), transfer };
}

// Persist the sealed loadout at the ordinary settlement/selection checkpoint.
// Actual equipping still belongs to the existing battle-entry transaction.
export function confirmAmmoFusion(game, preview) {
    if (game._workshopActionInFlight || game._workshopLaunchInFlight || game._potionBlockedContinuation
        || game.workshop_trialActive?.()) return 'stale';
    const live = preview && previewAmmoFusion(game, preview.primary, preview.donor);
    if (!live || live.owner !== preview.owner || live.signature !== preview.signature) return 'stale';
    const previousAmmo = game.ammoQueue, previousCharged = game._chargedAmmoQueue;
    const comparing = game.phase === 'selection';
    const stateKey = comparing ? 'replaceAmmoContext' : 'workshopState';
    const fresh = [], old = [], selected = [];
    const freshCount = live.slots.filter(slot => slot.oldIndex < 0).length;
    for (const slot of live.slots) {
        const [recipe] = workshopCloneRecipes([slot.recipe]);
        selected.push(slot.oldIndex < 0 ? fresh.push(recipe) - 1 : freshCount + old.push(recipe) - 1);
    }
    game[stateKey] = comparing
        ? { ...live.owner, ammoFusionSealed: true, newRecipes: fresh, chargedRecipes: old, selectedIndices: selected }
        : { ...live.owner, ammoFusionSealed: true, recipes: fresh,
            presentation: { ...live.owner.presentation, reveal: fresh.length } };
    game.ammoQueue = workshopCloneRecipes(fresh);
    game._chargedAmmoQueue = old.length ? workshopCloneRecipes(old) : null;
    let saved = false;
    try { saved = game.sys_saveRunState?.() === true; } catch { /* Restore the same selectable objects below. */ }
    // The run writer can fail while clearing its old journal after setItem
    // succeeded. Resolve that ambiguous result before handing back materials.
    if (!saved) {
        try {
            const disk = JSON.parse(globalThis.localStorage?.getItem('echo_alchemist_run_state') || 'null');
            saved = !!disk && !!game.workshopRun?.id && disk.workshopRun?.id === game.workshopRun.id
                && disk.runId === (game._runId ?? null) && disk.round === game.round
                && disk.resumePoint === (comparing ? 'selection' : 'gathering_idle')
                && JSON.stringify(disk[stateKey]) === JSON.stringify(game[stateKey])
                && JSON.stringify(disk.ammoQueue) === JSON.stringify(game.ammoQueue);
        } catch { /* No matching durable loadout can be read. */ }
    }
    if (!saved) {
        game[stateKey] = live.owner;
        game.ammoQueue = previousAmmo;
        game._chargedAmmoQueue = previousCharged;
        return 'save_failed';
    }
    return 'ok';
}
