/**
 * src/combat/ammo_refinement.js — [Ver 13.0] 属性精炼核心系统（溢出属性 → 疾风 / 飞剑 / 棱镜超载质变）
 *
 * 设计要点：
 *  1) 将极易膨胀的常规溢出层数主动回收，转化为现有战斗引擎原生支持的超凡质变形态：
 *     - wind_refine（🌪️ 疾风精炼）：需 bounce >= 20 → 消耗 18 层弹射（保留 >= 2 层以布设风锚）→ 赋予 wind: +1
 *     - sword_refine（⚔️ 飞剑精炼）：需 pierce >= 12 → 消耗 10 层穿透（保留 >= 2 层）→ 赋予 flying_sword: +1 且 type = 'flying_sword'
 *     - prism_refine（🌈 棱镜超载精炼）：需总元素 pyro+cryo+lightning+venom >= 24 且 >= 2 种元素
 *       → 按比例回收 16 层元素（各在场元素至少留 2 层）→ 赋予 overcharge: +2, echo: +1, _prismRefined: true
 *  2) 同时支持 mag（现役弹匣 / 替换页 / 工坊结算页）与 vault（持久化弹药库存）原地无损精炼。
 */
import { workshopCloneRecipes } from '../workshop_flow.js';

function ensureVaultArray(game) {
    if (!game) return [];
    if (!Array.isArray(game.ammoVault)) game.ammoVault = [];
    return game.ammoVault;
}

export const ELEMENTAL_REFINE_KEYS = Object.freeze(['pyro', 'cryo', 'lightning', 'venom']);

export const REFINEMENT_RECIPES = Object.freeze({
    wind_refine: Object.freeze({
        id: 'wind_refine',
        name: '疾风精炼',
        shortName: '疾风',
        icon: '🌪️',
        color: '#5eead4',
        bg: 'rgba(94, 234, 212, 0.16)',
        border: 'rgba(94, 234, 212, 0.65)',
        requireSummary: '弹射 ≥ 20',
        costSummary: '消耗 18 弹射（保留 ≥ 2）',
        gainSummary: '疾风 +1（布设风锚成阵）',
        desc: '回收溢出弹射层数并蜕变为超凡疾风弹，保留 ≥2 层弹射以便实战反弹布设 4 风锚，触发蝴蝶法阵 / 风暴核心 / 疾风风道。',
        minBounce: 20,
        consumeBounce: 18,
        minKeepBounce: 2,
    }),
    sword_refine: Object.freeze({
        id: 'sword_refine',
        name: '飞剑精炼',
        shortName: '飞剑',
        icon: '⚔️',
        color: '#7dd3fc',
        bg: 'rgba(125, 211, 252, 0.16)',
        border: 'rgba(125, 211, 252, 0.68)',
        requireSummary: '穿透 ≥ 12',
        costSummary: '消耗 10 穿透（保留 ≥ 2）',
        gainSummary: '飞剑 +1（自动分化索敌子剑）',
        desc: '回收溢出穿透层数并铸为超凡飞剑剑匣，保留 ≥2 层穿透并在飞行穿透中持续分化自动索敌子剑群，破盾清杂质变。',
        minPierce: 12,
        consumePierce: 10,
        minKeepPierce: 2,
    }),
    prism_refine: Object.freeze({
        id: 'prism_refine',
        name: '棱镜超载精炼',
        shortName: '棱镜',
        icon: '🌈',
        color: '#f0abfc',
        bg: 'rgba(240, 171, 252, 0.16)',
        border: 'rgba(240, 171, 252, 0.68)',
        requireSummary: '四元素总层 ≥ 24 且 ≥ 2 种元素',
        costSummary: '按比例回收 16 元素（各在场元素留 ≥ 2）',
        gainSummary: '超载 +2 · 回响 +1（棱镜核）',
        desc: '将多元素溢出层数压缩提纯为七彩棱镜超载核，保留各元素底色并赋予高频超载引爆与回响追击。',
        minTotalElements: 24,
        minDistinctElements: 2,
        consumeElements: 16,
        minKeepPerElement: 2,
    }),
});

export const REFINEMENT_RECIPE_LIST = Object.freeze([
    REFINEMENT_RECIPES.wind_refine,
    REFINEMENT_RECIPES.sword_refine,
    REFINEMENT_RECIPES.prism_refine,
]);

function safeLayer(recipe, key) {
    const v = Number(recipe?.[key]);
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function isRefinableBulletObject(recipe) {
    if (!recipe || typeof recipe !== 'object') return false;
    if (recipe._workshopCarry || recipe._workshopTemporary) return false;
    return true;
}

/**
 * 计算棱镜超载精炼的按比例元素回收方案（最大余数法）：
 *  - 总计精确回收 16 层元素；
 *  - 每个原始层数 >= 2 的在场元素精炼后至少保留 2 层（原始层数为 1 的保留 1 层，绝不扣成负数或凭空增加）。
 */
function computePrismElementDeduction(recipe) {
    const def = REFINEMENT_RECIPES.prism_refine;
    const present = [];
    let totalElements = 0;
    for (const key of ELEMENTAL_REFINE_KEYS) {
        const val = safeLayer(recipe, key);
        if (val > 0) {
            const keepFloor = Math.min(val, def.minKeepPerElement);
            const reducible = Math.max(0, val - keepFloor);
            present.push({ key, val, keepFloor, reducible });
            totalElements += val;
        }
    }
    const totalReducible = present.reduce((sum, item) => sum + item.reducible, 0);
    const eligible = present.length >= def.minDistinctElements
        && totalElements >= def.minTotalElements
        && totalReducible >= def.consumeElements;

    if (!eligible) {
        return {
            eligible: false,
            totalElements,
            distinctCount: present.length,
            totalReducible,
            consumed: {},
        };
    }

    const targetSpend = def.consumeElements;
    const allocations = present.map((item, order) => {
        const exact = totalReducible > 0 ? (item.reducible / totalReducible) * targetSpend : 0;
        const base = Math.min(item.reducible, Math.floor(exact));
        return {
            ...item,
            order,
            exact,
            take: base,
            frac: exact - base,
        };
    });

    let remaining = targetSpend - allocations.reduce((sum, a) => sum + a.take, 0);
    if (remaining > 0) {
        const candidates = allocations
            .filter(a => a.take < a.reducible)
            .sort((a, b) => (b.frac - a.frac) || (b.reducible - a.reducible) || (a.order - b.order));
        let idx = 0;
        while (remaining > 0 && candidates.length > 0) {
            const picked = candidates[idx % candidates.length];
            if (picked.take < picked.reducible) {
                picked.take += 1;
                remaining -= 1;
            }
            idx += 1;
            if (idx > candidates.length * targetSpend + 16) break;
        }
    }

    const consumed = {};
    for (const a of allocations) {
        if (a.take > 0) consumed[a.key] = a.take;
    }

    return {
        eligible: true,
        totalElements,
        distinctCount: present.length,
        totalReducible,
        consumed,
    };
}

/**
 * 评估单枚子弹对指定精炼配方的满足度（供 UI 进度条与拦截提示使用）
 */
export function evaluateRefinementStatus(recipe, recipeId) {
    const def = REFINEMENT_RECIPES[recipeId];
    if (!def) {
        return { eligible: false, recipeId, reason: '未知精炼配方', progressRatio: 0, progressText: '' };
    }
    if (!isRefinableBulletObject(recipe)) {
        return { eligible: false, recipeId, def, reason: '临时或无效弹药不可精炼', progressRatio: 0, progressText: '' };
    }

    if (recipeId === 'wind_refine') {
        const bounce = safeLayer(recipe, 'bounce');
        const eligible = bounce >= def.minBounce;
        return {
            eligible,
            recipeId,
            def,
            progressRatio: Math.min(1, bounce / def.minBounce),
            progressText: `弹射 ${bounce}/${def.minBounce}`,
            reason: eligible ? '' : `需弹射 ≥ ${def.minBounce}（当前 ${bounce}）`,
        };
    }

    if (recipeId === 'sword_refine') {
        const pierce = safeLayer(recipe, 'pierce');
        const eligible = pierce >= def.minPierce;
        return {
            eligible,
            recipeId,
            def,
            progressRatio: Math.min(1, pierce / def.minPierce),
            progressText: `穿透 ${pierce}/${def.minPierce}`,
            reason: eligible ? '' : `需穿透 ≥ ${def.minPierce}（当前 ${pierce}）`,
        };
    }

    if (recipeId === 'prism_refine') {
        const plan = computePrismElementDeduction(recipe);
        const layerRatio = Math.min(1, plan.totalElements / def.minTotalElements);
        const typeRatio = Math.min(1, plan.distinctCount / def.minDistinctElements);
        let reason = '';
        if (!plan.eligible) {
            if (plan.distinctCount < def.minDistinctElements) {
                reason = `需至少 ${def.minDistinctElements} 种元素（当前 ${plan.distinctCount} 种）`;
            } else {
                reason = `需四元素总层 ≥ ${def.minTotalElements}（当前 ${plan.totalElements}）`;
            }
        }
        return {
            eligible: plan.eligible,
            recipeId,
            def,
            progressRatio: Math.min(layerRatio, typeRatio),
            progressText: `元素 ${plan.totalElements}/${def.minTotalElements} · ${plan.distinctCount}/${def.minDistinctElements}种`,
            reason,
        };
    }

    return { eligible: false, recipeId, def, reason: '未支持的精炼配方', progressRatio: 0, progressText: '' };
}

/**
 * 预览对单枚子弹执行指定属性精炼的前后配方与精确增减量（纯函数，不修改原配方）
 * @returns {object|null} 不满足条件时返回 null
 */
export function previewRefinement(recipe, recipeId) {
    const def = REFINEMENT_RECIPES[recipeId];
    if (!def || !isRefinableBulletObject(recipe)) return null;

    const status = evaluateRefinementStatus(recipe, recipeId);
    if (!status.eligible) return null;

    const [before] = workshopCloneRecipes([recipe]);
    const [after] = workshopCloneRecipes([recipe]);
    const consumed = {};
    const granted = {};
    const deltas = {};
    const warnings = [];
    const prevMulticast = safeLayer(before, 'multicast');

    if (recipeId === 'wind_refine') {
        const curBounce = safeLayer(before, 'bounce');
        const nextBounce = Math.max(def.minKeepBounce, curBounce - def.consumeBounce);
        const spent = curBounce - nextBounce;
        const nextWind = safeLayer(before, 'wind') + 1;
        after.bounce = nextBounce;
        after.wind = nextWind;
        after.level = Math.max(safeLayer(before, 'level'), nextWind);
        if (prevMulticast > 0) {
            after._refinedMulticastKeep = prevMulticast;
            warnings.push(`⚠️ 疾风为超凡单发形态：原连射 +${prevMulticast} 已封存于 _refinedMulticastKeep（原伤害 ${safeLayer(before, 'damage') || 1} 与 ${nextBounce} 层弹射完整保留）`);
        }
        consumed.bounce = spent;
        granted.wind = 1;
        deltas.bounce = -spent;
        deltas.wind = 1;
    } else if (recipeId === 'sword_refine') {
        const curPierce = safeLayer(before, 'pierce');
        const nextPierce = Math.max(def.minKeepPierce, curPierce - def.consumePierce);
        const spent = curPierce - nextPierce;
        const nextSword = safeLayer(before, 'flying_sword') + 1;
        after.pierce = nextPierce;
        after.flying_sword = nextSword;
        after.type = 'flying_sword';
        after.level = Math.max(safeLayer(before, 'level'), nextSword);
        if (prevMulticast > 0) {
            after._refinedMulticastKeep = prevMulticast;
            warnings.push(`⚠️ 飞剑为超凡单发形态：原连射 +${prevMulticast} 已封存于 _refinedMulticastKeep（原伤害 ${safeLayer(before, 'damage') || 1} 与 ${nextPierce} 层穿透完整保留）`);
        }
        consumed.pierce = spent;
        granted.flying_sword = 1;
        deltas.pierce = -spent;
        deltas.flying_sword = 1;
    } else if (recipeId === 'prism_refine') {
        const plan = computePrismElementDeduction(before);
        if (!plan.eligible) return null;
        for (const [key, take] of Object.entries(plan.consumed)) {
            const cur = safeLayer(before, key);
            after[key] = Math.max(0, cur - take);
            consumed[key] = take;
            deltas[key] = -take;
        }
        after.overcharge = safeLayer(before, 'overcharge') + 2;
        after.echo = safeLayer(before, 'echo') + 1;
        after._prismRefined = true;
        granted.overcharge = 2;
        granted.echo = 1;
        deltas.overcharge = 2;
        deltas.echo = 1;
    } else {
        return null;
    }

    const history = Array.isArray(after._refinements) ? after._refinements.slice() : [];
    history.push(recipeId);
    after._refinements = history;
    delete after._marbleIndex;

    return {
        ok: true,
        eligible: true,
        recipeId,
        def,
        before,
        after,
        product: after,
        consumed,
        granted,
        deltas,
        warnings,
    };
}

/**
 * 返回指定子弹当前满足条件的全部精炼配方列表（含实时预览数据）
 */
export function getEligibleRefinements(recipe) {
    if (!isRefinableBulletObject(recipe)) return [];
    const list = [];
    for (const def of REFINEMENT_RECIPE_LIST) {
        const preview = previewRefinement(recipe, def.id);
        if (preview) {
            list.push({
                ...def,
                eligible: true,
                consumed: preview.consumed,
                granted: preview.granted,
                deltas: preview.deltas,
                preview,
            });
        }
    }
    return list;
}

function getStandaloneMagazine(game) {
    if (Array.isArray(game?.workshopRun?.baseMagazine) && game.workshopRun.baseMagazine.length > 0) {
        return game.workshopRun.baseMagazine;
    }
    if (Array.isArray(game?.ammoQueue)) {
        return game.ammoQueue.filter(r => r && !r._workshopCarry);
    }
    return [];
}

/**
 * 列出当前可检查精炼的全部子弹（现役弹匣 + 弹药库存），供 UI 徽标与选择器复用
 */
export function collectRefinementTargets(game, context = null) {
    const targets = [];
    if (!game) return targets;

    if (context && Array.isArray(context.slots) && context.slots.length > 0) {
        context.slots.forEach((slot, index) => {
            if (!slot?.recipe) return;
            const eligible = getEligibleRefinements(slot.recipe);
            targets.push({
                ref: { source: 'mag', index },
                label: `出战 #${index + 1}`,
                recipe: slot.recipe,
                eligible,
                hasEligible: eligible.length > 0,
            });
        });
    } else if (game.phase === 'selection' && game.replaceAmmoContext?.active && Array.isArray(game.replaceAmmoContext.selectedIndices)) {
        const ctx = game.replaceAmmoContext;
        const all = [...(ctx.newRecipes || []), ...(ctx.chargedRecipes || [])];
        ctx.selectedIndices.forEach((allIdx, slotIdx) => {
            const recipe = all[allIdx];
            if (!recipe) return;
            const eligible = getEligibleRefinements(recipe);
            targets.push({
                ref: { source: 'mag', index: slotIdx },
                label: `出战 #${slotIdx + 1}`,
                recipe,
                eligible,
                hasEligible: eligible.length > 0,
            });
        });
    } else if (game.phase === 'gathering' && game.workshopState?.active && game.workshopState.status === 'settled' && Array.isArray(game.workshopState.recipes)) {
        game.workshopState.recipes.forEach((recipe, index) => {
            if (!recipe) return;
            const eligible = getEligibleRefinements(recipe);
            targets.push({
                ref: { source: 'mag', index },
                label: `新弹 #${index + 1}`,
                recipe,
                eligible,
                hasEligible: eligible.length > 0,
            });
        });
    } else {
        const mag = getStandaloneMagazine(game);
        mag.forEach((recipe, index) => {
            if (!recipe) return;
            const eligible = getEligibleRefinements(recipe);
            targets.push({
                ref: { source: 'mag', index },
                label: `出战 #${index + 1}`,
                recipe,
                eligible,
                hasEligible: eligible.length > 0,
            });
        });
    }

    const vault = ensureVaultArray(game);
    vault.forEach((recipe, index) => {
        if (!recipe) return;
        const eligible = getEligibleRefinements(recipe);
        targets.push({
            ref: { source: 'vault', index },
            label: `库存 #${index + 1}`,
            recipe,
            eligible,
            hasEligible: eligible.length > 0,
        });
    });

    return targets;
}

/**
 * 对现役弹匣（mag）或弹药库存（vault）中的指定子弹执行属性精炼并持久化
 * @param {object} game
 * @param {number|{source:'mag'|'vault', index:number, context?:object, standalone?:boolean}} targetRef
 * @param {string} recipeId - 'wind_refine' | 'sword_refine' | 'prism_refine'
 */
export function applyRefinementToBullet(game, targetRef, recipeId) {
    if (!game) return { ok: false, reason: '缺少游戏上下文' };
    const ref = (typeof targetRef === 'object' && targetRef !== null)
        ? {
            source: targetRef.source === 'vault' ? 'vault' : 'mag',
            index: Number(targetRef.index),
            context: targetRef.context || null,
            standalone: !!targetRef.standalone,
        }
        : { source: 'mag', index: Number(targetRef), context: null, standalone: false };

    if (!Number.isInteger(ref.index) || ref.index < 0) {
        return { ok: false, reason: '目标子弹槽位无效' };
    }

    // 路径 A：弹药库存精炼
    if (ref.source === 'vault') {
        const vault = ensureVaultArray(game);
        if (ref.index >= vault.length) return { ok: false, reason: '库存槽位越界' };
        const preview = previewRefinement(vault[ref.index], recipeId);
        if (!preview) {
            const st = evaluateRefinementStatus(vault[ref.index], recipeId);
            return { ok: false, reason: st.reason || '不满足精炼条件' };
        }
        const [clonedProduct] = workshopCloneRecipes([preview.product]);
        vault[ref.index] = clonedProduct;
        if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
        if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        return {
            ok: true,
            source: 'vault',
            index: ref.index,
            targetRef: { source: 'vault', index: ref.index },
            recipeId,
            def: preview.def,
            before: preview.before,
            after: clonedProduct,
            product: clonedProduct,
            consumed: preview.consumed,
            granted: preview.granted,
            deltas: preview.deltas,
        };
    }

    // 路径 B：现役弹匣 / 替换页 / 工坊结算页精炼
    const useSelectionCtx = !ref.standalone
        && game.phase === 'selection'
        && game.replaceAmmoContext?.active
        && Array.isArray(game.replaceAmmoContext.selectedIndices);
    const useWorkshopCtx = !ref.standalone
        && game.phase === 'gathering'
        && game.workshopState?.active
        && game.workshopState.status === 'settled'
        && Array.isArray(game.workshopState.recipes);

    if (useSelectionCtx) {
        const ctx = game.replaceAmmoContext;
        const newLen = Array.isArray(ctx.newRecipes) ? ctx.newRecipes.length : 0;
        const allIdx = ctx.selectedIndices[ref.index];
        const all = [...(ctx.newRecipes || []), ...(ctx.chargedRecipes || [])];
        if (!Number.isInteger(allIdx) || allIdx < 0 || allIdx >= all.length) {
            return { ok: false, reason: '选弹槽位越界' };
        }
        const currentRecipe = all[allIdx];
        const preview = previewRefinement(currentRecipe, recipeId);
        if (!preview) {
            const st = evaluateRefinementStatus(currentRecipe, recipeId);
            return { ok: false, reason: st.reason || '不满足精炼条件' };
        }
        const [clonedProduct] = workshopCloneRecipes([preview.product]);
        if (allIdx < newLen) {
            ctx.newRecipes[allIdx] = clonedProduct;
        } else {
            ctx.chargedRecipes[allIdx - newLen] = clonedProduct;
        }
        if (ref.context?.slots?.[ref.index]) {
            ref.context.slots[ref.index].recipe = clonedProduct;
        }
        game.ammoQueue = workshopCloneRecipes(ctx.newRecipes || []);
        game._chargedAmmoQueue = (ctx.chargedRecipes || []).length ? workshopCloneRecipes(ctx.chargedRecipes) : null;
        if (typeof game.ui_renderReplaceAmmoUI === 'function') game.ui_renderReplaceAmmoUI();
        if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        return {
            ok: true,
            source: 'mag',
            index: ref.index,
            targetRef: { source: 'mag', index: ref.index },
            recipeId,
            def: preview.def,
            before: preview.before,
            after: clonedProduct,
            product: clonedProduct,
            consumed: preview.consumed,
            granted: preview.granted,
            deltas: preview.deltas,
        };
    }

    if (useWorkshopCtx) {
        const recipes = game.workshopState.recipes;
        if (ref.index >= recipes.length) return { ok: false, reason: '工坊槽位越界' };
        const preview = previewRefinement(recipes[ref.index], recipeId);
        if (!preview) {
            const st = evaluateRefinementStatus(recipes[ref.index], recipeId);
            return { ok: false, reason: st.reason || '不满足精炼条件' };
        }
        const [clonedProduct] = workshopCloneRecipes([preview.product]);
        recipes[ref.index] = clonedProduct;
        if (ref.context?.slots?.[ref.index]) {
            ref.context.slots[ref.index].recipe = clonedProduct;
        }
        game.ammoQueue = workshopCloneRecipes(recipes);
        if (typeof game.workshop_renderHud === 'function') game.workshop_renderHud();
        if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        return {
            ok: true,
            source: 'mag',
            index: ref.index,
            targetRef: { source: 'mag', index: ref.index },
            recipeId,
            def: preview.def,
            before: preview.before,
            after: clonedProduct,
            product: clonedProduct,
            consumed: preview.consumed,
            granted: preview.granted,
            deltas: preview.deltas,
        };
    }

    // 常规现役弹匣路径（combat / standalone / 无头测试）
    const mag = getStandaloneMagazine(game);
    if (ref.index >= mag.length) return { ok: false, reason: '弹匣槽位越界' };
    const preview = previewRefinement(mag[ref.index], recipeId);
    if (!preview) {
        const st = evaluateRefinementStatus(mag[ref.index], recipeId);
        return { ok: false, reason: st.reason || '不满足精炼条件' };
    }
    const [clonedProduct] = workshopCloneRecipes([preview.product]);
    const nextMag = workshopCloneRecipes(mag);
    nextMag[ref.index] = clonedProduct;

    if (ref.context?.slots?.[ref.index]) {
        ref.context.slots[ref.index].recipe = clonedProduct;
    }

    const carry = Array.isArray(game.ammoQueue)
        ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
        : [];
    if (game.workshopRun) {
        game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
    }
    game.ammoQueue = [...carry, ...workshopCloneRecipes(nextMag)];
    game._chargedAmmoQueue = null;
    if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
    if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
    try { game.sys_saveRunState?.(); } catch { /* ignore */ }

    return {
        ok: true,
        source: 'mag',
        index: ref.index,
        targetRef: { source: 'mag', index: ref.index },
        recipeId,
        def: preview.def,
        before: preview.before,
        after: clonedProduct,
        product: clonedProduct,
        consumed: preview.consumed,
        granted: preview.granted,
        deltas: preview.deltas,
    };
}
