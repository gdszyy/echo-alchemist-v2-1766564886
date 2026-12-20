// 局内碎片价格按成交前次数计算。货架展示与结算共用同一组函数。
export const SHOP_ALLOWED_ATTR_TYPES = Object.freeze(['damage', 'bounce', 'pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom']);
export const SHOP_RELIC_PRICE_BY_RARITY = Object.freeze({ common: 32, rare: 50, legendary: 78 });
const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

export const getRunShopRefreshPrice = n => 6 + count(n) * 6;
export const getExtraGrindPrice = n => count(n) === 0 ? 18 : 34;
export const getPaidPreHeatPrice = n => Math.min(36, 14 + count(n) * 6);
export const getPaidFurnaceFloorPrice = n => Math.min(54, 24 + count(n) * 10);
export const getPaidPegInfusionPrice = n => Math.min(44, 14 + count(n) * 5);
export const getRelicRerollPrice = n => 8 + count(n) * 6;
export const getRuneRerollPrice = n => 8 + count(n) * 6;
export const REFORGE_TICKET_PRICE = 32;
export function runShelfCapacity(round) {
    return round >= 11 ? 7 : round >= 6 ? 6 : round >= 3 ? 5 : 3;
}
export const getTargetedMarblePrice = n => 14 + count(n) * 4;

export const COMBAT_POTION_CATALOG = Object.freeze({
    blade_elixir: Object.freeze({ name: '锋刃灵药', desc: '本回合基础伤害 +35%', damageMultBonus: 0.35, price: round => 14 + round }),
    iron_ward_tonic: Object.freeze({ name: '铁壁补剂', desc: '本回合开战时获得 3 层护盾', shieldGrant: 3, price: round => 12 + round }),
    vital_salve: Object.freeze({ name: '修复药膏', desc: '立即修复 2 点防线耐久', heal: 2, price: round => 16 + round }),
});

export function roundEconomy() {
    return {
        runShopRefreshes: 0,
        runShopPaidExtraGrindsThisRound: 0,
        runShopPotionsBoughtThisRound: 0,
        runShopTargetedMarblesBoughtThisRound: 0,
        _runPreCombatBuffs: { damageMultBonus: 0, flatDamageBonus: 0, shieldGrant: 0, potionPurchasesThisRound: 0 },
        _runFurnaceFloorPaid: false,
        _paidRuneOffer: null,
    };
}

export function readRunEconomy(state = {}) {
    const saved = roundEconomy();
    for (const field of ['runShopRefreshes', 'runShopPaidExtraGrindsThisRound', 'runShopPotionsBoughtThisRound',
        'runShopTargetedMarblesBoughtThisRound', 'runPaidPreHeats', 'runPaidFurnaceFloors', 'runPaidPegInfusions',
        'runCondenseCount']) {
        saved[field] = count(state[field]);
    }
    for (const key of Object.keys(saved._runPreCombatBuffs)) {
        const value = state._runPreCombatBuffs?.[key];
        if (Number.isFinite(value) && value > 0) saved._runPreCombatBuffs[key] = value;
    }
    saved.runMagazineBonusSlots = 0; // Retire expansion credits on legacy saves.
    saved.reforgeTickets = count(state.reforgeTickets);
    saved._runFurnaceFloorPaid = state._runFurnaceFloorPaid === true;
    saved._paidRuneOffer = state._paidRuneOffer ? { ...state._paidRuneOffer } : null;
    return saved;
}

// Callers stage replacements, not in-place mutations. A failed checkpoint must not consume the offer.
export function commitFragmentSpend(game, price, patch) {
    const balance = game.runFragments ?? 0;
    if (!Number.isSafeInteger(price) || price < 0 || !Number.isFinite(balance) || balance < price
        || game.gameOver || game._fragmentSpendActive || !patch || typeof game.sys_saveRunState !== 'function') return false;
    const changes = { ...patch, runFragments: balance - price };
    const before = Object.fromEntries(Object.keys(changes).map(key => [key, game[key]]));
    game._fragmentSpendActive = true;
    try {
        Object.assign(game, changes);
        if (game.sys_saveRunState({ economyPurchase: Object.keys(changes) }) === true) return true;
    } catch (error) {
        console.error('[RunShop] 碎片消费存档失败', error);
    } finally {
        game._fragmentSpendActive = false;
    }
    Object.assign(game, before);
    return false;
}
