/**
 * Workshop flow primitives.
 *
 * This module owns the stable data shapes for "package -> grind -> emplace".
 * It deliberately has no DOM or Game singleton access so the save boundary and
 * idempotence rules can be tested without a browser.
 */
import { CONFIG } from './config.js';
import { RUNE_DB } from './rune_config.js';
import { MARBLE_SHOP_PRICE, isMarbleShopDraw } from './marble_shop_data.js';
import { getAmmoReadabilityProfile } from './utils/ammo_readability.js';
import { readQueuedShot } from './combat/emplacement_load.js';

export const WORKSHOP_STATE_VERSION = 1;
export const WORKSHOP_MARBLE_COUNT = Math.max(1, CONFIG.gameplay?.selectionReq || 3);
export const WORKSHOP_PURCHASE_JOURNAL_KEY = 'echo_alchemist_workshop_purchase_journal';
export const WORKSHOP_PURCHASE_JOURNAL_VERSION = 1;

const VALID_STATUSES = new Set(['choice', 'ready', 'launched', 'settled']);
const DEFAULT_STATUS = 'ready';

function cloneJson(value) {
    if (value == null) return value;
    return JSON.parse(JSON.stringify(value));
}

function finitePositiveInt(value, fallback) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : fallback;
}

function cloneRefineState(refine) {
    if (!refine || typeof refine !== 'object') return undefined;
    const forms = {};
    if (refine.forms && typeof refine.forms === 'object') {
        for (const [k, v] of Object.entries(refine.forms)) {
            const rank = Math.max(0, Math.min(3, Math.floor(Number(v?.rank ?? v) || 0)));
            if (rank > 0) forms[k] = { rank };
        }
    }
    const pity = {};
    if (refine.pity && typeof refine.pity === 'object') {
        for (const [k, v] of Object.entries(refine.pity)) {
            const p = Number(v);
            if (Number.isFinite(p) && p > 0) pity[k] = Math.round(p * 10000) / 10000;
        }
    }
    const lastRefinedRound = Number.isInteger(refine.lastRefinedRound) ? refine.lastRefinedRound : null;
    if (Object.keys(forms).length === 0 && Object.keys(pity).length === 0 && lastRefinedRound === null) {
        return undefined;
    }
    return { forms, pity, lastRefinedRound };
}

function cloneRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return null;
    const cloned = JSON.parse(JSON.stringify(recipe));
    if (recipe._refine && typeof recipe._refine === 'object') {
        const clonedRefine = cloneRefineState(recipe._refine);
        if (clonedRefine) cloned._refine = clonedRefine;
        else delete cloned._refine;
    }
    return cloned;
}

export function workshopCloneRecipes(recipes) {
    return Array.isArray(recipes) ? recipes.map(cloneRecipe).filter(Boolean) : [];
}

export function workshopNormalizeMarbleTypes(types, maxCount = WORKSHOP_MARBLE_COUNT, preserveLength = false) {
    const clean = Array.isArray(types)
        ? types
            .filter(type => typeof type === 'string' && type.trim())
            .map(type => type.trim())
        : [];
    const targetLen = preserveLength && clean.length > 0 ? clean.length : Math.max(1, maxCount);
    const result = clean.slice(0, targetLen);
    while (result.length < WORKSHOP_MARBLE_COUNT) result.push('white');
    return result;
}

export function workshopSourceLabel(source) {
    switch (source) {
        case 'run_start':
            return '开局遗物附赠';
        case 'run_shop_purchase':
            return '局内商店购入';
        case 'grind_material_pack':
            return '商店研磨料包';
        case 'marble_shop_purchase':
            return '弹珠商店购入';
        case 'enemy_reward':
        case 'round_reward':
            return '战斗战利品';
        case 'skip_relic':
            return '放弃遗物补给';
        case 'legacy_save':
            return '旧存档待加工包';
        default:
            return source ? '局内获得' : '待加工包';
    }
}

export function workshopMarbleDisplay(type) {
    const key = typeof type === 'string' && type ? type : 'white';
    const display = CONFIG.ui?.attributeDisplay?.[key] || {};
    const fallbackNames = {
        white: '纯净弹',
        bounce: '弹射弹',
        pierce: '穿透弹',
        scatter: '散射弹',
        damage: '增幅弹',
        explosive: '爆破弹',
        rainbow: '七彩弹',
        resonance: '共鸣弹',
        matryoshka: '套娃弹',
        laser: '光束弹',
        cryo: '冰霜弹',
        pyro: '火焰弹',
        lightning: '闪电弹',
        wind: '风息弹',
        venom: '剧毒弹',
        echo: '回响弹',
        overcharge: '超载弹',
        flying_sword: '飞剑弹',
    };
    return {
        key,
        name: display.name ? `${display.name}弹` : (fallbackNames[key] || '异质弹'),
        attributeName: display.name || (fallbackNames[key] || '异质').replace(/弹$/, ''),
        icon: display.icon || '◈',
        color: display.color || '#cbd5e1',
    };
}

export function workshopDescribeRecipe(recipe, index = 0, game = {}) {
    const state = game.workshopState;
    const carry = game._carryOverAmmo || [];
    const queue = [...carry, ...(state?.recipes || [recipe])].slice(0, WORKSHOP_MARBLE_COUNT);
    const slot = carry.length + (state ? index : 0);
    let shot = null;
    let action = '待选装';
    let detail = '';
    // The comparison step can change selection and order. Do not claim an opening bonus
    // or assign a payload to a group until there is an actual prospective magazine.
    if (!state?.chargedRecipes?.length) {
        action = '超出弹仓容量';
        for (let start = 0, group = 1; start < queue.length; group++) {
            const outer = readQueuedShot(game, queue, start, start === 0);
            if (!outer) break;
            if (slot === start) {
                shot = outer;
                action = shot.burst;
                if (shot.swordAttacks) detail = `子剑各最多 ${shot.swordAttacks} 击`;
                else if (shot.payloads.length) detail = `携带 ${shot.payloads.length} 层内芯`;
                break;
            }
            if (slot < outer.end) {
                action = `第 ${group} 发内芯`;
                detail = '随外壳释放';
                break;
            }
            start = outer.end;
        }
    } else if (recipe?.isMatryoshka) {
        detail = '内芯随装填确定';
    }
    const profile = getAmmoReadabilityProfile(shot?.fired || recipe || {});
    const sourceType = recipe?._marbleType || state?.marbleTypes?.[recipe?._marbleIndex ?? index]
        || (recipe?.type === 'normal' ? 'white' : recipe?.type) || 'white';
    const marble = workshopMarbleDisplay(sourceType);
    const attributes = profile.entries.map(entry => `${entry.name}+${entry.value}`).join(' · ') || '无附加属性';
    const damage = recipe?.damage || 0;
    const power = shot?.power ?? null;
    const shape = recipe?.isMatryoshka ? '套娃' : shot?.special || (recipe?.type === 'flying_sword' ? '飞剑'
        : recipe?.wind ? '风弹' : profile.shapeLabel);
    const title = `第 ${index + 1} 枚 · ${marble.name}`;
    return {
        index, title, shape, attributes, damage, power, action, detail,
        multicast: shot?.count ?? null,
        color: marble.color,
        summary: [title, shape, attributes, `基础伤害 ${damage}`, power !== null && `预计出膛伤害 ${power}`, action, detail].filter(Boolean).join('，'),
    };
}

export function workshopNormalizePack(pack = {}, options = {}) {
    const rollTypes = typeof options.rollTypes === 'function' ? options.rollTypes : null;
    const source = pack.source || 'unknown';
    const hasFixedTypes = Array.isArray(pack.marbleTypes) && pack.marbleTypes.length > 0;
    const rolled = !hasFixedTypes && rollTypes ? rollTypes(options.packId || pack.packId || 'mixed') : null;
    const preservePackSize = pack.preservePackSize === true || source === 'grind_material_pack' || source === 'boss_pack_choice';
    const marbleTypes = Array.isArray(pack.marbleTypes) && pack.marbleTypes.length > 0
        ? workshopNormalizeMarbleTypes(pack.marbleTypes, WORKSHOP_MARBLE_COUNT, preservePackSize)
        : workshopNormalizeMarbleTypes(rolled);
    const stableId = String(
        pack.id
        || pack.rewardId
        || pack.purchasedItemId
        || options.fallbackId
        || `workshop-pack-${Date.now()}`
    );
    const explicitRarities = isMarbleShopDraw(pack)
        ? pack.marbleRarities.slice()
        : (['rare', 'epic', 'legendary'].includes(pack.rarity)
            ? marbleTypes.map((mt) => {
                if (mt === 'white' || mt === 'normal') return 'common';
                if (pack.rarity === 'legendary') return mt === pack.biasMarble ? 'legendary' : 'epic';
                if (pack.rarity === 'epic') return mt === pack.biasMarble ? 'epic' : 'rare';
                return 'rare';
            })
            : null);

    return {
        version: WORKSHOP_STATE_VERSION,
        id: stableId,
        packId: String(pack.packId || 'mixed'),
        source,
        sourceLabel: pack.sourceLabel || workshopSourceLabel(source),
        round: finitePositiveInt(pack.round, finitePositiveInt(options.round, 1)),
        marbleTypes,
        ...(explicitRarities ? { marbleRarities: explicitRarities } : {}),
        purchasedItemId: pack.purchasedItemId || null,
        rewardId: pack.rewardId || pack.id || null,
        createdAt: Number.isFinite(pack.createdAt) ? pack.createdAt : Date.now(),
        deferredCount: Math.max(0, Math.floor(Number(pack.deferredCount) || 0)),
    };
}

export function workshopNormalizePersistedState(raw, options = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const persistedStatus = VALID_STATUSES.has(raw.status) ? raw.status : DEFAULT_STATUS;
    // A live throw cannot be a checkpoint. If an interrupted/manual save says
    // "launched", restore the pre-throw station instead of locking forever.
    const hasRegrind = raw.source === 'regrind' && raw.regrind && typeof raw.regrind === 'object';
    const status = persistedStatus === 'launched' && !raw.physics ? 'ready' : persistedStatus;
    const preservePackSize = raw.preservePackSize === true || raw.source === 'grind_material_pack' || raw.source === 'boss_pack_choice';
    const marbleTypes = hasRegrind
        ? (raw.marbleTypes || []).slice(0, 1)
        : workshopNormalizeMarbleTypes(raw.marbleTypes, WORKSHOP_MARBLE_COUNT, preservePackSize);
    const recipes = workshopCloneRecipes(raw.recipes);
    const chargedRecipes = workshopCloneRecipes(raw.chargedRecipes);
    const width = Number.isFinite(options.width) && options.width > 0 ? options.width : 400;
    const launchX = Number.isFinite(raw.launchX)
        ? Math.max(12, Math.min(width - 12, raw.launchX))
        : width / 2;
    return {
        version: WORKSHOP_STATE_VERSION,
        active: true,
        status,
        packageId: String(raw.packageId || raw.id || `workshop-active-${Date.now()}`),
        packId: String(raw.packId || 'mixed'),
        source: raw.source || 'unknown',
        sourceLabel: raw.sourceLabel || workshopSourceLabel(raw.source),
        round: finitePositiveInt(raw.round, finitePositiveInt(options.round, 1)),
        purchasedItemId: raw.purchasedItemId || null,
        rewardId: raw.rewardId || null,
        createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
        marbleTypes,
        ...(isMarbleShopDraw(raw) ? { marbleRarities: raw.marbleRarities.slice() } : {}),
        launchX,
        recipes,
        chargedRecipes,
        ...(raw.ammoFusionSealed === true ? { ammoFusionSealed: true } : {}),
        deferredCount: Math.max(0, Math.floor(Number(raw.deferredCount) || 0)),
        boundaryChoice: raw.boundaryChoice === true,
        deferAllowed: raw.deferAllowed === true,
        ...(hasRegrind ? { regrind: cloneJson(raw.regrind) } : {}),
        ...(raw.physics ? { physics: cloneJson(raw.physics) } : {}),
        ...(Array.isArray(raw.contacts) ? { contacts: cloneJson(raw.contacts.slice(0, 160)) } : {}),
        ...(Array.isArray(raw.trajectory) ? { trajectory: cloneJson(raw.trajectory.slice(0, 3600)) } : {}),
        ...(raw.presentation ? { presentation: {
            reveal: Math.max(0, Math.min(recipes.length, Math.floor(Number(raw.presentation.reveal) || 0))),
            gains: Array.isArray(raw.presentation.gains) ? raw.presentation.gains.slice(0, recipes.length).map(gain => gain && ({
                attributes: Object.fromEntries(Object.entries(gain.attributes || {}).filter(([type, amount]) =>
                    type.length < 40 && Number.isFinite(amount) && amount > 0 && amount < 100000)),
                multicast: Math.max(0, Math.min(10000, Math.floor(Number(gain.multicast) || 0))),
            })) : [],
        } } : {}),
        aimGuide: ['heavy', 'volley'].includes(raw.aimGuide) ? raw.aimGuide : null,
    };
}

export function workshopBuildActiveState(pack, options = {}) {
    const width = Number.isFinite(options.width) && options.width > 0 ? options.width : 400;
    const requestedStatus = VALID_STATUSES.has(options.status) ? options.status : DEFAULT_STATUS;
    return {
        version: WORKSHOP_STATE_VERSION,
        active: true,
        status: requestedStatus,
        packageId: pack.id,
        packId: pack.packId || 'mixed',
        source: pack.source,
        sourceLabel: pack.sourceLabel || workshopSourceLabel(pack.source),
        round: finitePositiveInt(pack.round, 1),
        purchasedItemId: pack.purchasedItemId || null,
        rewardId: pack.rewardId || null,
        createdAt: Number.isFinite(pack.createdAt) ? pack.createdAt : Date.now(),
        marbleTypes: workshopNormalizeMarbleTypes(pack.marbleTypes),
        ...(isMarbleShopDraw(pack) ? { marbleRarities: pack.marbleRarities.slice() } : {}),
        launchX: width / 2,
        recipes: [],
        chargedRecipes: workshopCloneRecipes(options.chargedRecipes),
        deferredCount: Math.max(0, Math.floor(Number(pack.deferredCount) || 0)),
        boundaryChoice: options.boundaryChoice === true,
        deferAllowed: options.deferAllowed === true,
    };
}

export function workshopGetUsableOldAmmo(game) {
    if (!game || typeof game !== 'object') return [];
    const sources = [
        game.workshopRun?.baseMagazine,
        game._chargedAmmoQueue,
        game._carryOverAmmo,
        game._lastFiredAmmoSnapshot,
    ];
    for (const source of sources) {
        const recipes = workshopCloneRecipes(source);
        if (recipes.length > 0) return recipes;
    }
    return [];
}

export function workshopCanDeferBoundary(game) {
    return workshopGetUsableOldAmmo(game).length > 0;
}

export function workshopIsAwaitingThrow(state) {
    return !!state?.active && state.status === 'ready';
}

export function workshopIsSettled(state) {
    return !!state?.active && state.status === 'settled' && Array.isArray(state.recipes)
        && state.recipes.length > 0;
}

export function workshopGetCheckpointBinding(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    return {
        savedAt: Number(state.savedAt) || 0,
        round: finitePositiveInt(state.round, 0),
        phase: typeof state.phase === 'string' ? state.phase : null,
        resumePoint: typeof state.resumePoint === 'string' ? state.resumePoint : null,
        score: Number(state.score) || 0,
        enemyCount: Array.isArray(state.enemies) ? state.enemies.length : -1,
        pegCount: Array.isArray(state.pegs) ? state.pegs.length : -1,
        relicKey: Array.isArray(state.ownedRelics)
            ? state.ownedRelics.filter(id => typeof id === 'string').slice().sort().join(',')
            : '',
    };
}

export function workshopCheckpointBindingsMatch(left, right) {
    const a = left && typeof left === 'object' ? left : null;
    const b = right && typeof right === 'object' ? right : null;
    return !!a && !!b
        && a.savedAt === b.savedAt
        && a.round === b.round
        && a.phase === b.phase
        && a.resumePoint === b.resumePoint
        && a.score === b.score
        && a.enemyCount === b.enemyCount
        && a.pegCount === b.pegCount
        && a.relicKey === b.relicKey;
}

function normalizeRunShopResourcePurchase(raw) {
    const { type, id, itemId, price, itemSequence, visit, inventoryAfter } = raw;
    if (typeof id !== 'string' || !id || typeof itemId !== 'string' || !itemId
        || !Number.isInteger(price) || price < 0 || !Array.isArray(inventoryAfter)
        || !Number.isInteger(itemSequence) || itemSequence < 0 || !Number.isInteger(visit) || visit < 0) return null;
    const operation = { type, id, itemId, price, itemSequence, visit, inventoryAfter: cloneJson(inventoryAfter) };
    if (type === 'run_shop_starter_boost') {
        const { shield, damage, damageRounds, fragments } = raw;
        if (price !== 0 || ![shield, damage, damageRounds, fragments].every(value => Number.isInteger(value) && value > 0)) {
            return null;
        }
        return { ...operation, shield, damage, damageRounds, fragments };
    }
    if (!RUNE_DB.some(rune => rune.id === raw.runeId)) return null;
    return { ...operation, runeId: raw.runeId };
}

export function applyRunShopResourcePurchase(state, operation) {
    state.runFragments = (state.runFragments || 0) - operation.price;
    if (operation.type === 'run_shop_starter_boost') {
        state.playerShield = (state.playerShield || 0) + operation.shield;
        state.flatDamageBonus = (state.flatDamageBonus || 0) + operation.damage;
        state.runShopStarterBoostDamageAmount = operation.damage;
        state.runShopStarterBoostDamageRounds = operation.damageRounds;
        state.runFragments += operation.fragments;
        state.runShopStarterBoostClaimed = true;
    } else {
        // [v9 里程碑2] 商店购得符文优先自动填入 3×3 炼金盘首个空位立即生效，满格后再入背包
        if (!Array.isArray(state.runeGrid) || state.runeGrid.length < 9) {
            state.runeGrid = Array.from({ length: 9 }, (_, idx) => state.runeGrid?.[idx] || null);
        }
        const entry = { id: operation.runeId, level: 1, uid: operation.id };
        const emptyIdx = state.runeGrid.findIndex(cell => !cell);
        if (emptyIdx >= 0) {
            state.runeGrid[emptyIdx] = entry;
        } else {
            state.runeInventory ||= [];
            state.runeInventory.push(entry);
        }
    }
    state.runShopInventory = cloneJson(operation.inventoryAfter);
    state._runShopInventoryGeneratedForRound = operation.visit;
    state._runShopItemSequence = Math.max(state._runShopItemSequence || 0, operation.itemSequence);
}

function workshopNormalizePurchaseOperation(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.type === 'run_shop_starter_boost' || raw.type === 'run_shop_rune_purchase') {
        return normalizeRunShopResourcePurchase(raw);
    }
    if (raw.type === 'marble_shop_pack_purchase') {
        if (typeof raw.id !== 'string' || !raw.id || raw.pack?.id !== raw.id
            || raw.price !== MARBLE_SHOP_PRICE || !isMarbleShopDraw(raw.pack)
            || !Number.isInteger(raw.pack.round) || raw.pack.round < 1) return null;
        return { type: raw.type, id: raw.id, price: raw.price, pack: workshopNormalizePack(raw.pack) };
    }
    if (raw.type !== 'workshop_marble_pack_purchase') return null;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const itemId = typeof raw.itemId === 'string' ? raw.itemId.trim() : '';
    const price = Number(raw.price);
    const fragmentsBefore = Number(raw.fragmentsBefore);
    if (!id || !itemId || !Number.isInteger(price) || price < 0
        || !Number.isInteger(fragmentsBefore) || fragmentsBefore < price) return null;
    const pack = raw.pack;
    if (!pack || typeof pack !== 'object' || Array.isArray(pack)
        || typeof pack.id !== 'string' || !pack.id
        || !Array.isArray(pack.marbleTypes)
        || pack.marbleTypes.length !== WORKSHOP_MARBLE_COUNT
        || pack.marbleTypes.some(type => typeof type !== 'string' || !type)
        || !Array.isArray(raw.inventoryAfter)) return null;
    const replacementRewardId = raw.replacementRewardId == null
        ? null
        : String(raw.replacementRewardId);
    return {
        id,
        type: 'workshop_marble_pack_purchase',
        itemId,
        price,
        fragmentsBefore,
        pack: workshopNormalizePack(pack, { packId: pack.packId || 'mixed' }),
        inventoryAfter: cloneJson(raw.inventoryAfter),
        replacementRewardId: replacementRewardId || null,
        createdAt: Number(raw.createdAt) || Date.now(),
    };
}

export function workshopNormalizePurchaseJournal(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.version !== WORKSHOP_PURCHASE_JOURNAL_VERSION) return null;
    const base = raw.base && typeof raw.base === 'object' ? raw.base : null;
    if (!base || !Array.isArray(raw.operations)) return null;
    const seen = new Set();
    const operations = [];
    for (const entry of raw.operations) {
        const operation = workshopNormalizePurchaseOperation(entry);
        if (!operation || seen.has(operation.id)) return null;
        seen.add(operation.id);
        operations.push(operation);
    }
    if (operations.length === 0) return null;
    return {
        version: WORKSHOP_PURCHASE_JOURNAL_VERSION,
        base: cloneJson(base),
        operations,
    };
}

export function workshopCreatePurchaseJournal(baseState, existingJournal, operation) {
    const base = workshopGetCheckpointBinding(baseState);
    const normalizedOperation = workshopNormalizePurchaseOperation(operation);
    if (!base || !normalizedOperation) return null;
    const existing = workshopNormalizePurchaseJournal(existingJournal);
    if (existing && !workshopCheckpointBindingsMatch(existing.base, base)) return null;
    const operations = existing
        ? existing.operations.map(entry => cloneJson(entry))
        : [];
    if (!operations.some(entry => entry.id === normalizedOperation.id)) {
        operations.push(normalizedOperation);
    }
    return {
        version: WORKSHOP_PURCHASE_JOURNAL_VERSION,
        base,
        operations,
    };
}

export function workshopApplyPurchaseJournal(baseState, rawJournal) {
    const journal = workshopNormalizePurchaseJournal(rawJournal);
    if (!journal) return { ok: false, reason: 'journal_invalid', state: null, appliedIds: [] };
    const base = workshopGetCheckpointBinding(baseState);
    if (!base || !workshopCheckpointBindingsMatch(journal.base, base)) {
        return { ok: false, reason: 'checkpoint_mismatch', state: null, appliedIds: [] };
    }

    const next = cloneJson(baseState);
    if (!Array.isArray(next.runShopInventory)) next.runShopInventory = [];
    if (!Array.isArray(next.pendingWorkshopPacks)) next.pendingWorkshopPacks = [];
    if (!Array.isArray(next.pendingRoundStartRewards)) next.pendingRoundStartRewards = [];
    const applied = new Set(Array.isArray(next.appliedWorkshopPurchaseIds)
        ? next.appliedWorkshopPurchaseIds
        : []);
    const appliedIds = [];

    for (const operation of journal.operations) {
        if (applied.has(operation.id)) continue;
        const currentFragments = Number(next.runFragments) || 0;
        if (operation.type === 'marble_shop_pack_purchase') {
            if (operation.pack.round !== next.round) {
                return { ok: false, reason: 'checkpoint_mismatch', state: null, appliedIds };
            }
            if (next.workshopState?.packageId === operation.pack.id
                || next.pendingWorkshopPacks.some(pack => pack?.id === operation.pack.id)) continue;
            if (currentFragments < operation.price) {
                return { ok: false, reason: 'checkpoint_funds', state: null, appliedIds };
            }
            next.pendingWorkshopPacks.push(cloneJson(operation.pack));
            next.runFragments = currentFragments - operation.price;
            applied.add(operation.id);
            appliedIds.push(operation.id);
            continue;
        }
        if (operation.type !== 'workshop_marble_pack_purchase') {
            if (operation.type === 'run_shop_starter_boost' && next.runShopStarterBoostClaimed) continue;
            if (currentFragments < operation.price) {
                return { ok: false, reason: 'checkpoint_funds', state: null, appliedIds };
            }
            applyRunShopResourcePurchase(next, operation);
            applied.add(operation.id);
            appliedIds.push(operation.id);
            continue;
        }
        if (currentFragments !== operation.fragmentsBefore) {
            return {
                ok: false,
                reason: 'fragments_mismatch',
                state: null,
                appliedIds,
            };
        }

        if (operation.replacementRewardId) {
            const rewardIndex = next.pendingRoundStartRewards.findIndex(
                reward => reward?.id === operation.replacementRewardId
            );
            if (rewardIndex < 0) {
                return {
                    ok: false,
                    reason: 'reward_missing',
                    state: null,
                    appliedIds,
                };
            }
            const queuedReward = next.pendingRoundStartRewards[rewardIndex];
            next.pendingRoundStartRewards[rewardIndex] = {
                ...queuedReward,
                type: 'marble_pack',
                packId: operation.pack.packId,
                source: operation.pack.source,
                purchasedItemId: operation.pack.purchasedItemId || operation.itemId,
                marbleTypes: operation.pack.marbleTypes.slice(),
                workshopPackId: operation.pack.id,
            };
            next.pendingWorkshopPacks = next.pendingWorkshopPacks
                .filter(pack => pack?.id !== operation.pack.id);
        } else if (!next.pendingWorkshopPacks.some(pack => pack?.id === operation.pack.id)) {
            next.pendingWorkshopPacks.push(cloneJson(operation.pack));
        }

        next.runShopInventory = cloneJson(operation.inventoryAfter);
        next.runFragments = currentFragments - operation.price;
        applied.add(operation.id);
        appliedIds.push(operation.id);
    }

    next.appliedWorkshopPurchaseIds = Array.from(applied);
    return { ok: true, reason: null, state: next, appliedIds, journal };
}
