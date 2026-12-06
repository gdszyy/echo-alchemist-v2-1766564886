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
import { getExtraMulticast } from './utils/ammo_readability.js';
import { calcPlinkoFusionDampenedGain } from './combat/damage_calc.js';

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
        // Ver 12.0 连射语义：multicast 严格等于额外连射次数（单发=0），绝不把基础首射拆成连射珠
        let layers = key === 'multicast'
            ? getExtraMulticast(donorRecipe, { respectSingleLock: false })
            : Math.max(0, Math.floor(Number(donorRecipe[key]) || 0));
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

    const mainId = primaryRecipe?._workshopOrigin?.id || `mag:${round}:main`;
    const donorId = donorRecipe?._workshopOrigin?.id || `mag:${round}:donor`;
    const prevTier = Number(primaryRecipe?._ammoFusion?.tier || (primaryRecipe?._ammoFusion ? 1 : 0));
    const nextTier = Math.min(MAX_FUSION_TIER, prevTier + 1);

    // [v12.0] 应用防爆软上限（T1 100% / T2 85% / T3 70%，高存量平滑递减，单属性单次封顶）
    const rawGains = { ...gains };
    const effectiveGains = {};
    for (const [key, amount] of Object.entries(rawGains)) {
        if (!amount || amount <= 0) continue;
        const existing = key === 'multicast'
            ? getExtraMulticast(primaryRecipe, { respectSingleLock: false })
            : (key === 'laser'
                ? Math.max(Number(primaryRecipe?.laser) || 0, primaryRecipe?.isLaser ? 1 : 0)
                : Math.max(0, Number(primaryRecipe?.[key]) || 0));
        effectiveGains[key] = calcPlinkoFusionDampenedGain(key, existing, amount, nextTier);
    }

    // 生成最终产物配方
    const [product] = workshopCloneRecipes([primaryRecipe]);
    // 规范化主弹既有连射层数（严格非负整数，避免遗留 boolean 脏值）
    product.multicast = getExtraMulticast(primaryRecipe, { respectSingleLock: false });
    for (const [key, amount] of Object.entries(effectiveGains)) {
        if (!amount || amount <= 0) continue;
        if (key === 'multicast') {
            product.multicast = getExtraMulticast(product, { respectSingleLock: false }) + Math.floor(amount);
        } else {
            product[key] = (Number(product[key]) || 0) + amount;
        }
        if (key === 'laser') product.isLaser = true;
    }

    product._ammoFusion = {
        mainId,
        donorId,
        tier: nextTier,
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
        gains: effectiveGains,
        rawGains,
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

// ==================== [v12.0] 纯 2D 刚体物理 Plinko 引擎（UI 与万次蒙特卡洛单测共用） ====================

export const PLINKO_PHYSICS_CONFIG = Object.freeze({
    substeps: 3,
    gravityY: 535,
    maxSpeed: 485,
    dragXPer60Hz: 0.978,
    dragYPer60Hz: 0.992,
    pegRestitution: 0.415,
    pegRoughness: 13,
    // 两侧三角形物理斜导流挡板：紧贴最外侧圆钉 (r, 0) 与 (r, r) 外侧 0.95 * colSpacing 处
    railOffsetRatio: 0.95,
    railThickness: 2.2,
    railRestitution: 0.40,
    railInwardKick: 4,
    // 护栏内壁黄铜导流凸铆（中上段 r=0..6 阻断贴壁直线外淌通道，下段保留自然落槽口且零卡球）
    railBumperRadiusRatio: 0.10,
    railBumperMaxRow: 6,
    railBumperRestitution: 0.40,
    railBumperInwardKick: 6,
    // 中段倾台生效窗口：仅在第 2.0 行 ~ 第 7.5 行高度区间且限时窗口内施加侧向倾台重力
    tiltZoneStartRow: 2.0,
    tiltZoneEndRow: 7.5,
    tiltRampRows: 0.40,
    tiltMaxWindowSec: 0.65,
    tiltFadeOutSec: 0.14,
    // 柔和物理倾台侧向加速度（顶部出漏斗与底部隔板区衰减至 0）
    tiltBaseAccel: 44,
    tiltMagnetBonusAccel: 185,
    dividerCapR: 2.0,
    dividerRestitution: 0.34,
    maxBallAgeSec: 7.0,
});

function buildSlantedRail(side, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    // 左挡板向右下倾斜（dx < 0, dy > 0），朝三角形内部的法线为 (+dy/len, -dx/len)
    // 右挡板向右下倾斜（dx > 0, dy > 0），朝三角形内部的法线为 (-dy/len, +dx/len)
    const nx = side === 'left' ? (dy / len) : (-dy / len);
    const ny = side === 'left' ? (-dx / len) : (dx / len);
    return { side, x1, y1, x2, y2, dx, dy, len, nx, ny };
}

/**
 * 构建 10 行正三角钉阵、两侧三角形斜导流挡板、护栏内壁折返齿与中段倾台生效区几何布局
 */
export function createPlinkoPhysicsLayout(W, H, board = {}) {
    const rows = Math.max(1, Number(board?.rows) || PLINKO_ROWS);
    const bucketCount = Math.max(2, Number(board?.bucketCount) || PLINKO_BUCKETS);
    const colSpacing = Math.min((W - 14) / bucketCount, 33);
    const totalW = colSpacing * bucketCount;
    const startX = (W - totalW) / 2;
    const endX = startX + totalW;
    const topY = H * 0.135;
    const botY = H * 0.785;
    const rowH = (botY - topY) / rows;
    const bucketTopY = H * 0.815;
    const bucketH = Math.max(32, H * 0.155);
    const pegR = Math.max(2.5, Math.min(3.2, colSpacing * 0.105));
    const ballR = Math.max(4.4, Math.min(5.6, colSpacing * 0.185));

    const pegs = [];
    for (let r = 0; r < rows; r++) {
        const rowWidth = r * colSpacing;
        const y = topY + r * rowH;
        for (let c = 0; c <= r; c++) {
            pegs.push({
                r,
                c,
                key: `${r}:${c}`,
                x: W / 2 - rowWidth / 2 + c * colSpacing,
                y,
            });
        }
    }

    // 两侧三角形斜导流挡板：沿最外侧圆钉 (r, 0) 与 (r, r) 外侧 railOffsetRatio * colSpacing 平行下延
    const offsetRatio = PLINKO_PHYSICS_CONFIG.railOffsetRatio;
    const offsetX = offsetRatio * colSpacing;
    const rStart = -0.75;
    // 在 rEnd = bucketCount - 2 * offsetRatio 处恰好与底部最外侧箱壁 startX / endX 无缝衔接
    const rEnd = Math.min((bucketTopY - topY) / rowH, bucketCount - 2 * offsetRatio);
    const railY1 = topY + rStart * rowH;
    const railY2 = topY + rEnd * rowH;
    const leftX1 = W / 2 - (0.5 * rStart + offsetRatio) * colSpacing;
    const leftX2 = Math.max(startX, W / 2 - (0.5 * rEnd + offsetRatio) * colSpacing);
    const rightX1 = W / 2 + (0.5 * rStart + offsetRatio) * colSpacing;
    const rightX2 = Math.min(endX, W / 2 + (0.5 * rEnd + offsetRatio) * colSpacing);

    const leftRail = buildSlantedRail('left', leftX1, railY1, leftX2, railY2);
    const rightRail = buildSlantedRail('right', rightX1, railY1, rightX2, railY2);

    // 护栏内壁黄铜导流凸铆：按最外侧两钉中垂线投影至护栏，中上段封死贴壁滑槽且保证零卡球
    const segLen = Math.hypot(0.5 * colSpacing, rowH) || 1;
    const dPerp = offsetX * (rowH / segLen);
    const bumperR = Math.max(2.4, Math.min(4.0, colSpacing * PLINKO_PHYSICS_CONFIG.railBumperRadiusRatio));
    const bumperMaxRow = Math.min(rows - 2, PLINKO_PHYSICS_CONFIG.railBumperMaxRow ?? 6);
    const railBumpers = [];
    for (let r = 0; r <= bumperMaxRow; r++) {
        const my = topY + (r + 0.5) * rowH;
        const leftMidX = W / 2 - (0.5 * r + 0.25) * colSpacing;
        const lbx = leftMidX - leftRail.nx * dPerp;
        const lby = my - leftRail.ny * dPerp;
        if (lby >= railY1 + bumperR * 0.5 && lby <= railY2 - bumperR * 0.4) {
            railBumpers.push({ side: 'left', r, key: `L:${r}`, x: lbx, y: lby, radius: bumperR });
        }
        const rightMidX = W / 2 + (0.5 * r + 0.25) * colSpacing;
        const rbx = rightMidX - rightRail.nx * dPerp;
        const rby = my - rightRail.ny * dPerp;
        if (rby >= railY1 + bumperR * 0.5 && rby <= railY2 - bumperR * 0.4) {
            railBumpers.push({ side: 'right', r, key: `R:${r}`, x: rbx, y: rby, radius: bumperR });
        }
    }

    const tzStart = PLINKO_PHYSICS_CONFIG.tiltZoneStartRow;
    const tzEnd = PLINKO_PHYSICS_CONFIG.tiltZoneEndRow;
    const tiltZone = {
        startRow: tzStart,
        endRow: tzEnd,
        rampRows: PLINKO_PHYSICS_CONFIG.tiltRampRows,
        yStart: topY + tzStart * rowH,
        yEnd: topY + tzEnd * rowH,
        leftStartX: W / 2 - (0.5 * tzStart + offsetRatio) * colSpacing,
        rightStartX: W / 2 + (0.5 * tzStart + offsetRatio) * colSpacing,
        leftEndX: Math.max(startX, W / 2 - (0.5 * tzEnd + offsetRatio) * colSpacing),
        rightEndX: Math.min(endX, W / 2 + (0.5 * tzEnd + offsetRatio) * colSpacing),
        maxWindowSec: PLINKO_PHYSICS_CONFIG.tiltMaxWindowSec,
        fadeOutSec: PLINKO_PHYSICS_CONFIG.tiltFadeOutSec,
    };

    return {
        W,
        H,
        rows,
        bucketCount,
        colSpacing,
        totalW,
        startX,
        endX,
        topY,
        botY,
        rowH,
        bucketTopY,
        bucketH,
        pegR,
        ballR,
        pegs,
        rails: { left: leftRail, right: rightRail, offsetRatio, thickness: PLINKO_PHYSICS_CONFIG.railThickness },
        railBumpers,
        tiltZone,
    };
}

/**
 * 计算单颗弹珠当前是否处于中段倾台生效窗口，返回 [0, 1] 侧向重力衰减权重
 * - 顶部刚出漏斗（row < 2.0）与底部隔板区（row >= 7.5）：权重自动衰减为 0
 * - 进入中段后受限时窗口（maxWindowSec）约束，超时同样平滑衰减归零
 */
export function computeBallTiltFactor(ball, layout) {
    const tz = layout?.tiltZone;
    if (!ball || !tz || !layout?.rowH) {
        return { factor: 0, spatialWeight: 0, timeWeight: 0, phase: 'bottom', rowPos: 0, remainingRatio: 0 };
    }
    const rowPos = (ball.y - layout.topY) / layout.rowH;
    if (rowPos < tz.startRow) {
        return { factor: 0, spatialWeight: 0, timeWeight: 1, phase: 'top', rowPos, remainingRatio: 1 };
    }
    if (rowPos >= tz.endRow) {
        return { factor: 0, spatialWeight: 0, timeWeight: 0, phase: 'bottom', rowPos, remainingRatio: 0 };
    }

    const ramp = Math.max(0.05, tz.rampRows || 0.45);
    const inRamp = Math.max(0, Math.min(1, (rowPos - tz.startRow) / ramp));
    const outRamp = Math.max(0, Math.min(1, (tz.endRow - rowPos) / ramp));
    const spatialWeight = Math.min(inRamp, outRamp);

    const used = Math.max(0, Number(ball.tiltWindowElapsed) || 0);
    const remaining = Math.max(0, tz.maxWindowSec - used);
    const remainingRatio = tz.maxWindowSec > 0 ? remaining / tz.maxWindowSec : 0;
    const timeWeight = remaining <= 0
        ? 0
        : Math.min(1, remaining / Math.max(0.01, tz.fadeOutSec || 0.14));
    const factor = spatialWeight * timeWeight;
    const phase = remaining <= 0 ? 'expired' : 'active';
    return { factor, spatialWeight, timeWeight, phase, rowPos, remainingRatio };
}

/**
 * 生成一颗从顶部居中漏斗落出的纯 2D 刚体弹珠（顶部出漏斗阶段严禁叠加倾台偏移）
 */
export function spawnPlinkoPhysicsBall(marble, layout, rng = Math.random) {
    const funnelY = layout.topY - 22;
    const funnelX = layout.W / 2;
    const jitterX = (rng() - 0.5) * 4.4;
    return {
        marble,
        x: funnelX + jitterX,
        y: funnelY + 5,
        vx: (rng() - 0.5) * 26,
        vy: 38 + rng() * 18,
        age: 0,
        hitCooldown: 0,
        landed: false,
        bucket: -1,
        trail: [],
        tiltWindowElapsed: 0,
        tiltFactor: 0,
        tiltPhase: 'top',
        tiltRemainingRatio: 1,
        pegHits: 0,
        railHits: 0,
    };
}

/**
 * 单帧纯 2D 刚体物理步进（3 子步积分 + 三角斜导流挡板 + 护栏折返齿 + 55 圆钉 + 12 底部隔板 + 中段限时倾台窗口）
 * 供 UI 动画、「瞬间物理结算」与 tests/sim_plinko_physics.mjs 万次蒙特卡洛验算完全共用。
 */
export function stepPlinkoPhysicsBall(ball, dt, layout, tilt = 0, options = {}) {
    if (!ball || ball.landed) return false;
    const cfg = PLINKO_PHYSICS_CONFIG;
    const board = options.board || {};
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;
    const onPegHit = typeof options.onPegHit === 'function' ? options.onPegHit : null;
    const onRailHit = typeof options.onRailHit === 'function' ? options.onRailHit : null;

    const SUBSTEPS = cfg.substeps;
    const subDt = dt / SUBSTEPS;
    const clampedTilt = Math.max(-1, Math.min(1, Number(tilt) || 0));
    const tiltScale = cfg.tiltBaseAccel + (Number(board?.magnetMaxBias) || 0) * cfg.tiltMagnetBonusAccel;

    const pegR = layout.pegR;
    const ballR = layout.ballR;
    const minPegDist = pegR + ballR;
    const minPegDistSq = minPegDist * minPegDist;
    const capR = cfg.dividerCapR;
    const minCapDist = capR + ballR;
    const railMinDist = ballR + (layout.rails?.thickness || cfg.railThickness) * 0.5;
    const leftWall = layout.startX + ballR + 1.5;
    const rightWall = layout.endX - ballR - 1.5;
    const railsList = layout.rails ? [layout.rails.left, layout.rails.right] : [];
    const railBumpers = layout.railBumpers || [];

    ball.age += dt;
    if (ball.hitCooldown > 0) ball.hitCooldown = Math.max(0, ball.hitCooldown - dt);

    for (let s = 0; s < SUBSTEPS; s++) {
        // 0. 中段倾台生效窗口：仅在 row ∈ [2.0, 7.5] 且未超时才施加侧向重力
        const tiltInfo = computeBallTiltFactor(ball, layout);
        if (tiltInfo.spatialWeight > 0) {
            ball.tiltWindowElapsed = (ball.tiltWindowElapsed || 0) + subDt;
        }
        ball.tiltFactor = tiltInfo.factor;
        ball.tiltPhase = tiltInfo.phase;
        ball.tiltRemainingRatio = tiltInfo.remainingRatio;

        const tiltGx = clampedTilt * tiltScale * tiltInfo.factor;
        ball.vx += tiltGx * subDt;
        ball.vy += cfg.gravityY * subDt;

        // 轻微空气/盘面阻尼与限速，防止高速隧穿与跨多列乱弹
        const dragX = Math.pow(cfg.dragXPer60Hz, subDt * 60);
        const dragY = Math.pow(cfg.dragYPer60Hz, subDt * 60);
        ball.vx *= dragX;
        ball.vy *= dragY;
        const spd = Math.hypot(ball.vx, ball.vy);
        if (spd < 14) {
            ball._stallSec = (ball._stallSec || 0) + subDt;
            if (ball._stallSec >= 0.10) {
                ball.vx += (rng() < 0.5 ? -1 : 1) * 28;
                ball.vy += 20;
                ball._stallSec = 0;
            }
        } else {
            ball._stallSec = 0;
        }
        if (spd > cfg.maxSpeed) {
            const k = cfg.maxSpeed / spd;
            ball.vx *= k;
            ball.vy *= k;
        }

        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // 1. 两侧三角形斜导流挡板刚体碰撞（防止弹珠从三角形两侧空槽直接外淌进边角大奖槽）
        for (let ri = 0; ri < railsList.length; ri++) {
            const rail = railsList[ri];
            if (ball.y >= rail.y1 - ballR && ball.y <= rail.y2 + ballR) {
                const signedDist = (ball.x - rail.x1) * rail.nx + (ball.y - rail.y1) * rail.ny;
                if (signedDist < railMinDist) {
                    const push = railMinDist - signedDist + 0.14;
                    ball.x += rail.nx * push;
                    ball.y += rail.ny * push;
                    const vn = ball.vx * rail.nx + ball.vy * rail.ny;
                    if (vn < 0) {
                        ball.vx -= (1 + cfg.railRestitution) * vn * rail.nx;
                        ball.vy -= (1 + cfg.railRestitution) * vn * rail.ny;
                        // 轻微向内导流回弹，迫使边缘弹珠回到主钉阵参与真实随机碰撞
                        ball.vx += rail.nx * cfg.railInwardKick;
                        ball.vy += rail.ny * (cfg.railInwardKick * 0.25);
                        ball.railHits = (ball.railHits || 0) + 1;
                        if (onRailHit) onRailHit(rail, ball);
                    }
                }
            }
        }

        // 1.5 护栏内壁黄铜折返凸齿碰撞（封死贴壁滑槽，确保不可顺着斜挡板直滑入 ×3/×4）
        for (let bi = 0; bi < railBumpers.length; bi++) {
            const bmp = railBumpers[bi];
            const dx = ball.x - bmp.x;
            const dy = ball.y - bmp.y;
            const minD = bmp.radius + ballR;
            const distSq = dx * dx + dy * dy;
            if (distSq < minD * minD) {
                const dist = Math.sqrt(distSq) || 0.001;
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = minD - dist;
                ball.x += nx * (overlap + 0.14);
                ball.y += ny * (overlap + 0.14);
                const vn = ball.vx * nx + ball.vy * ny;
                if (vn < 0) {
                    ball.vx -= (1 + cfg.railBumperRestitution) * vn * nx;
                    ball.vy -= (1 + cfg.railBumperRestitution) * vn * ny;
                    const inwardSign = bmp.side === 'left' ? 1 : -1;
                    ball.vx += inwardSign * cfg.railBumperInwardKick;
                    ball.railHits = (ball.railHits || 0) + 1;
                    if (onRailHit) onRailHit(bmp, ball);
                }
            }
        }

        // 2. 机台左右玻璃侧壁碰撞（底部箱壁兜底）
        if (ball.x < leftWall) {
            ball.x = leftWall;
            ball.vx = Math.abs(ball.vx) * 0.56 + 10;
        } else if (ball.x > rightWall) {
            ball.x = rightWall;
            ball.vx = -Math.abs(ball.vx) * 0.56 - 10;
        }

        // 3. 55 颗圆钉真实刚体弹性碰撞
        if (ball.y < layout.bucketTopY + 4) {
            for (let i = 0; i < layout.pegs.length; i++) {
                const peg = layout.pegs[i];
                const dx = ball.x - peg.x;
                const dy = ball.y - peg.y;
                const distSq = dx * dx + dy * dy;
                if (distSq < minPegDistSq) {
                    const dist = Math.sqrt(distSq) || 0.001;
                    let nx = dx / dist;
                    let ny = dy / dist;
                    // 防止正顶死点无限平衡，施加真实微观表面偏角
                    if (Math.abs(nx) < 0.035 && ny < 0) {
                        nx = (rng() < 0.5 ? -1 : 1) * (0.06 + rng() * 0.05);
                        const normLen = Math.hypot(nx, ny);
                        nx /= normLen;
                        ny /= normLen;
                    }
                    // 分离穿透
                    const overlap = minPegDist - dist;
                    ball.x += nx * (overlap + 0.12);
                    ball.y += ny * (overlap + 0.12);

                    const vn = ball.vx * nx + ball.vy * ny;
                    if (vn < 0) {
                        ball.vx -= (1 + cfg.pegRestitution) * vn * nx;
                        ball.vy -= (1 + cfg.pegRestitution) * vn * ny;
                        // 切向微摩擦 + 物理粗糙度微小扰动
                        const tx = -ny;
                        const ty = nx;
                        const vt = ball.vx * tx + ball.vy * ty;
                        const roughness = (rng() - 0.5) * cfg.pegRoughness;
                        ball.vx = (ball.vx - vt * tx) + (vt * 0.93 + roughness) * tx;
                        ball.vy = (ball.vy - vt * ty) + (vt * 0.93 + roughness) * ty;
                    }
                    ball.pegHits = (ball.pegHits || 0) + 1;
                    if (onPegHit) onPegHit(peg, ball);
                }
            }
        }

        // 4. 12 道底部舱口隔板圆顶 + 竖板物理碰撞（落点由真实越过隔板决定）
        if (ball.y >= layout.bucketTopY - minCapDist - 2) {
            for (let d = 0; d <= layout.bucketCount; d++) {
                const divX = layout.startX + d * layout.colSpacing;
                const cdx = ball.x - divX;
                const cdy = ball.y - layout.bucketTopY;
                const cDistSq = cdx * cdx + cdy * cdy;
                if (cDistSq < minCapDist * minCapDist) {
                    const cDist = Math.sqrt(cDistSq) || 0.001;
                    let nx = cdx / cDist;
                    let ny = cdy / cDist;
                    if (Math.abs(nx) < 0.08 && ny < 0) {
                        nx = (rng() < 0.5 ? -1 : 1) * 0.14;
                        const nLen = Math.hypot(nx, ny);
                        nx /= nLen;
                        ny /= nLen;
                    }
                    ball.x += nx * (minCapDist - cDist + 0.1);
                    ball.y += ny * (minCapDist - cDist + 0.1);
                    const vn = ball.vx * nx + ball.vy * ny;
                    if (vn < 0) {
                        ball.vx -= (1 + cfg.dividerRestitution) * vn * nx;
                        ball.vy -= (1 + cfg.dividerRestitution) * vn * ny;
                    }
                } else if (ball.y > layout.bucketTopY) {
                    const distX = ball.x - divX;
                    if (Math.abs(distX) < ballR + 1.1) {
                        const sign = distX >= 0 ? 1 : -1;
                        ball.x = divX + sign * (ballR + 1.2);
                        ball.vx = Math.abs(ball.vx) * 0.35 * sign;
                    }
                }
            }
        }

        // 5. 判定物理落入对应倍率槽
        if (ball.y >= layout.bucketTopY + 15 || ball.age >= cfg.maxBallAgeSec) {
            const rawIdx = Math.floor((ball.x - layout.startX) / layout.colSpacing);
            ball.bucket = Math.max(0, Math.min(layout.bucketCount - 1, rawIdx));
            ball.landed = true;
            return true;
        }
    }
    return false;
}

/**
 * 离线运行单颗弹珠的完整 2D 物理落点模拟（供单测与万次蒙特卡洛验算使用）
 */
export function simulatePlinkoBallPhysics({
    board = { rows: PLINKO_ROWS, bucketCount: PLINKO_BUCKETS, buckets: BASE_BUCKET_MULTIPLIERS, magnetMaxBias: 0 },
    layout = null,
    width = 350,
    height = 280,
    tilt = 0,
    rng = Math.random,
    dt = 1 / 60,
    maxFrames = 480,
} = {}) {
    const geom = layout || createPlinkoPhysicsLayout(width, height, board);
    const ball = spawnPlinkoPhysicsBall({ id: 0, key: 'damage', weight: 1 }, geom, rng);
    let frames = 0;
    let peakTiltFactor = 0;
    while (!ball.landed && frames < maxFrames) {
        stepPlinkoPhysicsBall(ball, dt, geom, tilt, { board, rng });
        if (ball.tiltFactor > peakTiltFactor) peakTiltFactor = ball.tiltFactor;
        frames++;
    }
    if (!ball.landed) {
        const rawIdx = Math.floor((ball.x - geom.startX) / geom.colSpacing);
        ball.bucket = Math.max(0, Math.min(geom.bucketCount - 1, rawIdx));
        ball.landed = true;
    }
    const buckets = Array.isArray(board?.buckets) ? board.buckets : BASE_BUCKET_MULTIPLIERS;
    const multiplier = buckets[ball.bucket] ?? 0;
    return {
        bucket: ball.bucket,
        multiplier,
        age: ball.age,
        frames,
        pegHits: ball.pegHits,
        railHits: ball.railHits,
        peakTiltFactor,
        tiltWindowElapsed: ball.tiltWindowElapsed,
    };
}
