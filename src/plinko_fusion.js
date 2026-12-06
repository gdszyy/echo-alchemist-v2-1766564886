/**
 * src/plinko_fusion.js — [v10.0] 倍率式弹珠机子弹合成核心引擎（独立概率与物理路径）
 *
 * 设计要点：
 *  1) 副弹拆珠：所有属性按 1 层 = 1 颗对应属性弹珠拆解（超 18 颗自动同属性 2 合 1 为双倍浓缩珠）。
 *  2) 标准 8 行正三角形 Plinko 盘（9 槽 0..8），绝不继承采集钉盘任何模块或符文状态。
 *  3) 严格二项分布 P(k) = C(8,k)/256：
 *       基础盘面：[3, 2, 1, 0, 0, 0, 1, 2, 3]
 *       0 倍概率 = 182/256 = 71.09%
 *       1 倍概率 =  56/256 = 21.88%
 *       2 倍概率 =  16/256 =  6.25%
 *       3 倍概率 =   2/256 =  0.78%
 *       基础单珠期望 E[M] = 0.367
 *  4) 5 大熔炉天赋动态改造盘面倍率、熔渣回收、偏折磁场、精华克隆与暴击过载。
 */
import { CONFIG } from './config.js';
import { getAmmoFusionContext } from './ammo_fusion.js';
import { workshopCloneRecipes } from './workshop_flow.js';
import { ensureAmmoVault, removeVaultBullet } from './combat/ammo_vault.js';

export const PLINKO_ROWS = 10;
export const PLINKO_BUCKETS = PLINKO_ROWS + 1; // 11 槽: 0..10
export const BASE_BUCKET_MULTIPLIERS = [3, 2, 1, 0, 0, 0, 0, 0, 1, 2, 3];
const BINOM_10 = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1];
export const MAX_FUSION_TIER = 3;
export const BASE_TILT_INFLUENCE = 0.13; // 物理倾台基础偏移权重（满倾 ±13%，叠加磁场天赋最高 ±21%）

function createSeededRng(seed = 1) {
    let s = (Math.floor(Math.abs(Number(seed) || 1)) * 2654435761) >>> 0;
    if (s === 0) s = 0x9e3779b9;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const DISSOLVE_ATTR_KEYS = [
    'pyro', 'cryo', 'lightning', 'venom',
    'bounce', 'pierce', 'scatter', 'laser',
    'multicast',
];

const MAX_VISUAL_MARBLES = 18;

/**
 * 读取当前局外熔炉天赋等级（兼容无 saveData 的单测环境）
 */
export function readPlinkoTalents(game) {
    const cfg = CONFIG?.plinkoFusion || {};
    const upg = game?.saveData?.upgrades || {};
    const read = (cfgKey, upgId, maxLv) => {
        const fromCfg = Number(cfg[cfgKey]);
        const fromSave = Number(upg[upgId]);
        const val = Number.isFinite(fromCfg) && fromCfg > 0 ? fromCfg : (Number.isFinite(fromSave) ? fromSave : 0);
        return Math.max(0, Math.min(maxLv, Math.floor(val)));
    };
    return {
        slotWiden: read('slotWidenLevel', 'plinko_slot_widen', 3),
        slagSalvage: read('slagSalvageLevel', 'plinko_slag_salvage', 3),
        magnetBias: read('magnetBiasLevel', 'plinko_magnet_bias', 2),
        essenceClone: read('essenceCloneLevel', 'plinko_essence_clone', 2),
        critOverload: read('critOverloadLevel', 'plinko_crit_overload', 2),
    };
}

/**
 * 根据熔炉天赋 + 独立随机突变构建 10 行 11 槽动态倍率盘面
 * 每轮每个槽位都有独立升级概率（中段 0 有概率升为 ×1/×2，外翼可升至 ×3/×4），告别固定死板排布
 * @param {object} talents - readPlinkoTalents 返回值
 * @param {number} seed - 确定性/每轮随机种子
 * @param {Function} [rng] - 可选外部随机源
 */
export function buildPlinkoBoardConfig(talents = {}, seed = 0, rng = null) {
    const t = {
        slotWiden: Number(talents.slotWiden) || 0,
        slagSalvage: Number(talents.slagSalvage) || 0,
        magnetBias: Number(talents.magnetBias) || 0,
        essenceClone: Number(talents.essenceClone) || 0,
        critOverload: Number(talents.critOverload) || 0,
    };
    const rand = typeof rng === 'function' ? rng : createSeededRng(seed + 17);
    const buckets = [...BASE_BUCKET_MULTIPLIERS];
    const upgradedIndices = new Set();
    const mutatedIndices = new Set();

    // 1) 每轮动态随机突变：中段 0 槽有概率突变为 ×1（极罕见 ×2），高倍翼有概率进一步升格至 ×3 / ×4
    for (let i = 0; i < buckets.length; i++) {
        const base = buckets[i];
        const roll = rand();
        if (base === 0) {
            const pTo2 = 0.02 + t.slotWiden * 0.01;
            const pTo1 = 0.16 + t.slotWiden * 0.06;
            if (roll < pTo2) {
                buckets[i] = 2;
                mutatedIndices.add(i);
            } else if (roll < pTo2 + pTo1) {
                buckets[i] = 1;
                mutatedIndices.add(i);
            }
        } else if (base === 1) {
            if (roll < 0.14 + t.slotWiden * 0.05) {
                buckets[i] = 2;
                mutatedIndices.add(i);
            }
        } else if (base === 2) {
            if (roll < 0.10 + t.slotWiden * 0.04) {
                buckets[i] = 3;
                mutatedIndices.add(i);
            }
        } else if (base === 3) {
            if (roll < 0.06 + (t.slotWiden >= 2 ? 0.14 : 0)) {
                buckets[i] = 4;
                mutatedIndices.add(i);
            }
        }
    }

    // 2) 天赋 1（槽位拓宽）保底固定强化
    const side = Math.abs(Math.floor(seed)) % 2;
    if (t.slotWiden >= 1) {
        const idx = side === 0 ? 3 : 7;
        if (buckets[idx] < 1) buckets[idx] = 1;
        upgradedIndices.add(idx);
    }
    if (t.slotWiden >= 2) {
        buckets[0] = Math.max(buckets[0], 4);
        buckets[10] = Math.max(buckets[10], 4);
        upgradedIndices.add(0);
        upgradedIndices.add(10);
    }
    if (t.slotWiden >= 3) {
        const idx = side === 0 ? 9 : 1;
        buckets[idx] = Math.max(buckets[idx], 3);
        upgradedIndices.add(idx);
    }

    // 计算当前 10 行盘面精确二项理论数学期望（居中无倾台）
    let expectedMultiplier = 0;
    for (let i = 0; i < buckets.length; i++) {
        expectedMultiplier += (BINOM_10[i] / 1024) * buckets[i];
    }

    return {
        rows: PLINKO_ROWS,
        bucketCount: PLINKO_BUCKETS,
        buckets,
        upgradedIndices: Array.from(upgradedIndices),
        mutatedIndices: Array.from(mutatedIndices),
        expectedMultiplier,
        magnetMaxBias: t.magnetBias * 0.04, // Lv1: ±4%, Lv2: ±8%
        talents: t,
    };
}

/**
 * 将副子弹的属性打散为对应属性弹珠队列
 * 规则：1 层属性 = 1 颗属性珠；若无属性或存在额外基础伤害，补充增幅珠（至少 2 颗）
 */
export function dissolveDonorToMarbles(donorRecipe, talents = {}) {
    if (!donorRecipe) return [];
    const raw = [];
    const countsByKey = new Map();

    for (const key of DISSOLVE_ATTR_KEYS) {
        let layers = Math.max(0, Math.floor(Number(donorRecipe[key]) || 0));
        if (key === 'laser' && donorRecipe.isLaser && layers === 0) layers = 1;
        if (layers > 0) {
            countsByKey.set(key, layers);
            for (let i = 0; i < layers; i++) {
                raw.push({ key, weight: 1, cloned: false });
            }
        }
    }

    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const recipeDmg = Math.max(1, Math.floor(Number(donorRecipe.damage) || baseDmg));
    const extraDmg = Math.max(0, recipeDmg - baseDmg);
    if (extraDmg > 0) {
        const dmgMarbles = Math.min(6, extraDmg);
        for (let i = 0; i < dmgMarbles; i++) {
            raw.push({ key: 'damage', weight: 1, cloned: false });
        }
    }

    // 保底：纯白基础弹至少拆出 2 颗增幅珠，确保任何副弹都有可投之珠
    if (raw.length < 2) {
        const need = 2 - raw.length;
        for (let i = 0; i < need; i++) {
            raw.push({ key: 'damage', weight: 1, cloned: false });
        }
    }

    // 天赋 4：精华增殖（克隆最高层数属性珠）
    const cloneLv = Math.max(0, Math.floor(Number(talents.essenceClone) || 0));
    if (cloneLv > 0) {
        const ranked = Array.from(countsByKey.entries()).sort((a, b) => b[1] - a[1]);
        if (ranked.length > 0) {
            raw.push({ key: ranked[0][0], weight: 1, cloned: true });
            if (cloneLv >= 2) {
                const secondKey = ranked[1]?.[0] || ranked[0][0];
                raw.push({ key: secondKey, weight: 1, cloned: true });
            }
        } else {
            for (let i = 0; i < cloneLv; i++) {
                raw.push({ key: 'damage', weight: 1, cloned: true });
            }
        }
    }

    // 高配浓缩保护：总珠数 > 18 时，将同属性两两合并为 weight: 2 的浓缩珠，保持动画干脆
    let marbles = raw;
    if (marbles.length > MAX_VISUAL_MARBLES) {
        const grouped = new Map();
        for (const m of marbles) {
            grouped.set(m.key, (grouped.get(m.key) || 0) + m.weight);
        }
        const compacted = [];
        for (const [key, total] of grouped.entries()) {
            let rem = total;
            while (rem >= 2) {
                compacted.push({ key, weight: 2, cloned: false });
                rem -= 2;
            }
            if (rem === 1) compacted.push({ key, weight: 1, cloned: false });
        }
        marbles = compacted;
    }

    // 交错排列不同属性，让视觉掉落更具多彩层次感
    const byKey = new Map();
    for (const m of marbles) {
        if (!byKey.has(m.key)) byKey.set(m.key, []);
        byKey.get(m.key).push(m);
    }
    const interleaved = [];
    let added = true;
    while (added) {
        added = false;
        for (const list of byKey.values()) {
            if (list.length > 0) {
                interleaved.push(list.shift());
                added = true;
            }
        }
    }
    return interleaved.map((m, idx) => ({ ...m, id: idx }));
}

/**
 * 汇总拆解弹珠统计，供顶部预览条显示
 */
export function summarizeMarbles(marbles) {
    const map = new Map();
    let totalCount = 0;
    let totalWeight = 0;
    for (const m of (marbles || [])) {
        totalCount += 1;
        totalWeight += m.weight || 1;
        const cur = map.get(m.key) || { key: m.key, count: 0, weight: 0, cloned: 0 };
        cur.count += 1;
        cur.weight += m.weight || 1;
        if (m.cloned) cur.cloned += 1;
        map.set(m.key, cur);
    }
    return {
        totalCount,
        totalWeight,
        groups: Array.from(map.values()).sort((a, b) => b.weight - a.weight),
    };
}

function createRefillEmbryo(game, slotTag = 0) {
    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const seq = (game && Number.isInteger(game._ammoFusionSeq)) ? game._ammoFusionSeq : 0;
    const id = `refill:${game?.round || 1}:${seq}:${slotTag}`;
    return {
        damage: baseDmg,
        bounce: 0,
        pierce: 0,
        scatter: 0,
        multicast: 0,
        finalHits: 0,
        _marbleType: 'white',
        _workshopOrigin: { id, type: 'white', runeSlots: [] },
    };
}

/**
 * 实时单行弹钉判定：根据当前物理倾台值 liveTilt ∈ [-1, 1] 与盘面磁场天赋决定向左(0)或向右(1)
 */
export function stepPlinkoRow(tilt = 0, board = {}, rng = Math.random) {
    const clampedTilt = Math.max(-1, Math.min(1, Number(tilt) || 0));
    const maxShift = BASE_TILT_INFLUENCE + (Number(board?.magnetMaxBias) || 0);
    const pRight = Math.max(0.26, Math.min(0.74, 0.5 + clampedTilt * maxShift));
    return rng() < pRight ? 1 : 0;
}

/**
 * 根据已落定的逐颗弹珠结果（可由实时倾台物理逐行产生，也可由离线模拟产生）统一结算天赋奖励与产物配方
 */
export function finalizePlinkoFusion({
    primaryRecipe,
    donorRecipe,
    board,
    marbles = [],
    drops = [],
    bias = 0,
    pRight = 0.5,
    round = 1,
} = {}) {
    const gains = {};
    const zeroDrops = [];
    let maxHitMultiplier = 0;
    let totalHitCount = 0;

    for (const d of drops) {
        const mult = Number(d.multiplier) || 0;
        const gain = Number(d.gain) || 0;
        if (mult > maxHitMultiplier) maxHitMultiplier = mult;
        if (gain > 0) {
            totalHitCount += 1;
            gains[d.key] = (gains[d.key] || 0) + gain;
        } else {
            zeroDrops.push({ marble: d, bucket: d.bucket });
        }
    }

    // 天赋 2：熔渣回收（0 倍返碎片 + 累计归零挽救）
    const slagLv = board?.talents?.slagSalvage || 0;
    const refundedFragments = slagLv >= 3
        ? zeroDrops.length * 3
        : (slagLv >= 1 ? zeroDrops.length * 2 : 0);
    const salvaged = [];
    if (slagLv >= 2 && zeroDrops.length > 0) {
        const threshold = slagLv >= 3 ? 3 : 4;
        const rescueCount = Math.floor(zeroDrops.length / threshold);
        for (let i = 0; i < rescueCount; i++) {
            const pick = zeroDrops[i % zeroDrops.length];
            const amount = pick.marble.weight || 1;
            gains[pick.marble.key] = (gains[pick.marble.key] || 0) + amount;
            salvaged.push({ key: pick.marble.key, amount });
        }
    }

    // 天赋 5：暴击过载（任意弹珠命中 ≥ ×2 时额外增伤 + Lv2 送 1 SP）
    const critLv = board?.talents?.critOverload || 0;
    let critBonusDamage = 0;
    let critBonusSp = 0;
    if (critLv > 0 && maxHitMultiplier >= 2) {
        critBonusDamage = critLv >= 2 ? 2 : 1;
        gains.damage = (gains.damage || 0) + critBonusDamage;
        if (critLv >= 2) critBonusSp = 1;
    }

    // 生成最终产物配方
    const [product] = workshopCloneRecipes([primaryRecipe]);
    for (const [key, amount] of Object.entries(gains)) {
        if (!amount || amount <= 0) continue;
        product[key] = (Number(product[key]) || 0) + amount;
        if (key === 'laser') product.isLaser = true;
    }

    const mainId = primaryRecipe?._workshopOrigin?.id || `mag:${round}:main`;
    const donorId = donorRecipe?._workshopOrigin?.id || `mag:${round}:donor`;
    const prevTier = Number(primaryRecipe?._ammoFusion?.tier || (primaryRecipe?._ammoFusion ? 1 : 0));
    product._ammoFusion = {
        mainId,
        donorId,
        tier: Math.min(MAX_FUSION_TIER, prevTier + 1),
        round,
        plinko: true,
    };
    if (!product._workshopOrigin) {
        product._workshopOrigin = { id: mainId, type: product._marbleType || 'white', runeSlots: [] };
    }
    product._workshopOrigin.id = 'fusion:' + JSON.stringify([mainId, donorId, product._ammoFusion.tier]);
    delete product._marbleIndex;

    return {
        board,
        bias: Math.max(-1, Math.min(1, Number(bias) || 0)),
        pRight,
        marbles,
        drops,
        gains,
        zeroCount: zeroDrops.length,
        hitCount: totalHitCount,
        maxHitMultiplier,
        refundedFragments,
        salvaged,
        critBonusDamage,
        critBonusSp,
        product,
    };
}

/**
 * 执行一次完整的倍率弹珠机模拟（返回每颗弹珠逐行路径 + 最终增益 + 产物配方）
 */
export function simulatePlinkoFusion({
    primaryRecipe,
    donorRecipe,
    talents = {},
    bias = 0,
    seed = 0,
    rng = Math.random,
    round = 1,
} = {}) {
    const board = buildPlinkoBoardConfig(talents, seed);
    const marbles = dissolveDonorToMarbles(donorRecipe, board.talents);
    const clampBias = Math.max(-1, Math.min(1, Number(bias) || 0));
    const shift = clampBias * board.magnetMaxBias;
    const pRight = Math.max(0.35, Math.min(0.65, 0.5 + shift));

    const drops = [];
    for (const marble of marbles) {
        const steps = [];
        let bucket = 0;
        for (let r = 0; r < board.rows; r++) {
            const goRight = rng() < pRight ? 1 : 0;
            steps.push(goRight);
            bucket += goRight;
        }
        const multiplier = board.buckets[bucket] ?? 0;
        const gain = (marble.weight || 1) * multiplier;
        drops.push({
            id: marble.id,
            key: marble.key,
            weight: marble.weight || 1,
            cloned: !!marble.cloned,
            steps,
            bucket,
            multiplier,
            gain,
        });
    }

    return finalizePlinkoFusion({
        primaryRecipe,
        donorRecipe,
        board,
        marbles,
        drops,
        bias: clampBias,
        pRight,
        round,
    });
}

/**
 * 将倍率熔炉合成结果提交回游戏状态（支持库存副弹消耗不占弹匣 + 出战弹匣提交双路径）
 * @param {number|{source:'mag'|'vault', index:number}} primaryRef
 * @param {number|{source:'mag'|'vault', index:number}} donorRef
 */
export function commitPlinkoFusion(game, context, primaryRef, donorRef, simulation) {
    if (!game || !context || !simulation?.product) return 'stale';
    if (game._workshopActionInFlight || game._workshopLaunchInFlight || game._potionBlockedContinuation
        || game.workshop_trialActive?.()) return 'stale';

    const pRef = typeof primaryRef === 'object' && primaryRef !== null
        ? primaryRef
        : { source: 'mag', index: primaryRef };
    const dRef = typeof donorRef === 'object' && donorRef !== null
        ? donorRef
        : { source: 'mag', index: donorRef };

    // 额外奖励：熔渣返碎片 & 暴击过载 SP
    if (simulation.refundedFragments > 0) {
        game.runFragments = (game.runFragments || 0) + simulation.refundedFragments;
    }
    if (simulation.critBonusSp > 0) {
        const cap = CONFIG?.gameplay?.maxSkillPoints || 3;
        game.skillPoints = Math.min(cap, (game.skillPoints || 0) + simulation.critBonusSp);
        if (typeof game.ui_updateSkillBar === 'function') game.ui_updateSkillBar();
    }

    const vault = ensureAmmoVault(game);

    // 路径 A：主弹或副弹来自弹药库存（库存副弹拆解后直接出库，不消耗现役 3 槽弹匣！）
    if (pRef.source === 'vault' || dRef.source === 'vault') {
        const [productClone] = workshopCloneRecipes([simulation.product]);
        if (pRef.source === 'vault') {
            if (pRef.index < 0 || pRef.index >= vault.length) return 'stale';
            vault[pRef.index] = productClone;
        }
        if (dRef.source === 'vault') {
            if (dRef.index < 0 || dRef.index >= vault.length) return 'stale';
            removeVaultBullet(game, dRef.index);
        }

        const nextSlots = context.slots.map((slot, idx) => {
            if (pRef.source === 'mag' && idx === pRef.index) return { recipe: productClone, oldIndex: -1 };
            if (dRef.source === 'mag' && idx === dRef.index) return { recipe: createRefillEmbryo(game, idx), oldIndex: -1, isRefill: true };
            return slot;
        });

        if (context.standalone) {
            game._ammoFusionSeq = (Number.isInteger(game._ammoFusionSeq) ? game._ammoFusionSeq : 0) + 1;
            const nextMag = workshopCloneRecipes(nextSlots.map(s => s.recipe));
            const carryBullets = Array.isArray(game.ammoQueue)
                ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
                : [];
            if (game.workshopRun) game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
            game.ammoQueue = [...carryBullets, ...workshopCloneRecipes(nextMag)];
            game._chargedAmmoQueue = null;
            if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
            if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
            try { game.sys_saveRunState?.(); } catch { /* ignore */ }
            return 'ok';
        }
        const comparing = game.phase === 'selection';
        const stateKey = comparing ? 'replaceAmmoContext' : 'workshopState';
        const fresh = [], old = [], selected = [];
        const freshCount = nextSlots.filter(s => s.oldIndex < 0).length;
        for (const slot of nextSlots) {
            const [recipe] = workshopCloneRecipes([slot.recipe]);
            selected.push(slot.oldIndex < 0 ? fresh.push(recipe) - 1 : freshCount + old.push(recipe) - 1);
        }
        game[stateKey] = comparing
            ? { ...context.owner, ammoFusionSealed: true, newRecipes: fresh, chargedRecipes: old, selectedIndices: selected }
            : {
                ...context.owner,
                ammoFusionSealed: true,
                recipes: fresh,
                presentation: { ...(context.owner.presentation || {}), reveal: fresh.length },
            };
        game.ammoQueue = workshopCloneRecipes(fresh);
        game._chargedAmmoQueue = old.length ? workshopCloneRecipes(old) : null;
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        return 'ok';
    }

    // 路径 B：主弹与副弹均来自出战弹匣（原兼容路径）
    const primaryIndex = pRef.index;
    const donorIndex = dRef.index;
    const refill = createRefillEmbryo(game, donorIndex);
    const nextSlots = context.slots.map((slot, idx) => {
        if (idx === primaryIndex) return { recipe: simulation.product, oldIndex: -1 };
        if (idx === donorIndex) return { recipe: refill, oldIndex: -1, isRefill: true };
        return slot;
    });

    if (context.standalone) {
        game._ammoFusionSeq = (Number.isInteger(game._ammoFusionSeq) ? game._ammoFusionSeq : 0) + 1;
        const nextMag = workshopCloneRecipes(nextSlots.map(s => s.recipe));
        const carryBullets = Array.isArray(game.ammoQueue)
            ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
            : [];
        if (game.workshopRun) game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
        game.ammoQueue = [...carryBullets, ...workshopCloneRecipes(nextMag)];
        game._chargedAmmoQueue = null;
        if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
        if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        return 'ok';
    }

    // 研磨结算 / 对比页提交
    const comparing = game.phase === 'selection';
    const stateKey = comparing ? 'replaceAmmoContext' : 'workshopState';
    const fresh = [], old = [], selected = [];
    const freshCount = nextSlots.filter(s => s.oldIndex < 0).length;
    for (const slot of nextSlots) {
        const [recipe] = workshopCloneRecipes([slot.recipe]);
        selected.push(slot.oldIndex < 0 ? fresh.push(recipe) - 1 : freshCount + old.push(recipe) - 1);
    }
    game[stateKey] = comparing
        ? { ...context.owner, ammoFusionSealed: true, newRecipes: fresh, chargedRecipes: old, selectedIndices: selected }
        : {
            ...context.owner,
            ammoFusionSealed: true,
            recipes: fresh,
            presentation: { ...(context.owner.presentation || {}), reveal: fresh.length },
        };
    game.ammoQueue = workshopCloneRecipes(fresh);
    game._chargedAmmoQueue = old.length ? workshopCloneRecipes(old) : null;
    try { game.sys_saveRunState?.(); } catch { /* ignore */ }
    return 'ok';
}

export function getPlinkoFusionContext(game, options = {}) {
    const base = getAmmoFusionContext(game, options);
    const vault = ensureAmmoVault(game);
    // 若弹匣有效槽位不足 2，但弹匣 + 库存合计 ≥ 2，依然允许开启倍率熔炉！
    if (base && base.reason && vault.length > 0 && Array.isArray(base.slots)) {
        const validMag = base.slots.filter(s => !s.reason).length;
        if (validMag + vault.length >= 2) {
            return { ...base, reason: null, vaultCount: vault.length };
        }
    }
    return base ? { ...base, vaultCount: vault.length } : base;
}
