/**
 * tests/validate_v151_scoring_scale.mjs — Ver 15.1「子弹评分 100 关数值膨胀治理 + 精炼数值重标」全链路验收套件
 *
 * 覆盖：
 *  1) 向后兼容：不传 depth（及 depth=1 / round=1 / chapter=1）与 Ver 13.2/14.0 基线 100% 一致；单发弹严禁泄露 ×1 / 连射
 *  2) 动态阈值曲线：深度 1/25/50/75/100（及全量 1..100 逐关）严格单调递增；50 关 3★ 落于 3~5×；100 关 5★ 落于 12~20×；增速低于线性爆炸上界（含 >100 关无尽对数收敛）
 *  3) UI 文案与校准口径：ruleText 去死数字并改为「随关卡自动校准」，卡片/星行通过 title 与 aria-label 暴露当前关卡阈值口径
 *  4) 100 关蒙特卡洛模拟（4 流派 × 150 局 × 3 弹槽 = 1,800 弹）：验证旧固定阈值 99%+ 顶满 5★ 与高元素 200~300+ 无感缺陷，新动态阈值彻底恢复 1★–5★ 区分度
 *  5) 精炼数值重标：8 大超凡形态 × 3 阶 × 1/50/100 关凹形收敛曲线单调且不超硬顶；深度门槛保底守恒；四大 P0 约束全保持
 *
 * 运行方式：node tests/validate_v151_scoring_scale.mjs
 */
import assert from 'node:assert/strict';

// ── 无头最小 DOM 桩 ──
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
        addEventListener() {},
        removeEventListener() {},
        localStorage: {
            _m: new Map(),
            getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
            setItem(k, v) { this._m.set(k, String(v)); },
            removeItem(k) { this._m.delete(k); },
        },
    };
}
if (typeof globalThis.localStorage === 'undefined') {
    globalThis.localStorage = globalThis.window.localStorage;
}
if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
        createElement() {
            return {
                width: 32,
                height: 32,
                getContext: () => null,
                toDataURL: () => '',
                style: {},
                dataset: {},
                classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                addEventListener() {},
                appendChild() {},
                remove() {},
                querySelector: () => null,
                querySelectorAll: () => [],
            };
        },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { appendChild() {} },
    };
}

const { CONFIG } = await import('../src/config.js');
const {
    calcPlinkoFusionDampenedGain,
    calcRoundBaseEnemyHp,
    evaluateSlowMotionGate,
} = await import('../src/combat/damage_calc.js');
const cardMod = await import('../src/ui/bullet_card.js');
const refMod = await import('../src/combat/ammo_refinement.js');
const readMod = await import('../src/utils/ammo_readability.js');

const {
    STAR_DIMENSION_RULES,
    STAR_SCALING_CURVE,
    normalizeScoringDepth,
    getStarDepthScale,
    getStarThresholds,
    scoreToExactStars,
    computeBulletStarProfile,
    buildBulletCardModel,
    renderStarBarSvg,
    renderStarRowHtml,
    renderBulletCardHtml,
    BULLET_VISUAL_DEMO_PRESETS,
} = cardMod;

const {
    REFINEMENT_RECIPES,
    REFINEMENT_RECIPE_LIST,
    REFINEMENT_SCALING_CURVE,
    REFINEMENT_EFFECT_SPECS,
    getRefinementEffectiveTier,
    getRefinementDepthScaling,
    getRefinementScaledTier,
    getRefinementEffectProfile,
    getAllRefinementEffectProfiles,
    calcRefinementChance,
    evaluateRefinementStatus,
    previewRefinement,
    applyRefinementToBullet,
    inheritRefinementOnReplace,
    getRefineRank,
    getRefinePity,
} = refMod;

function createRng(seed = 20260151) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function approxEq(actual, expected, msg, eps = 1e-4) {
    assert.ok(
        Math.abs(Number(actual) - Number(expected)) <= eps,
        `${msg}: expected ${expected}, got ${actual}`
    );
}

/**
 * 100 关典型成型弹珠蒙特卡洛模拟器（4 流派 × 150 局 × 3 弹匣槽 = 1,800 弹/检查点）
 * 严格遵循实机机制：12 槽 96 钉盘扩容 + 3×3 符文盘上限 + 遗物成长 + 倍率熔炉多珠递减增益 + Ver 15.0 自带层数
 */
export function simulate100FloorBulletDistribution({ trialsPerArchetype = 150, seed = 20260151 } = {}) {
    const ARCHETYPES = [
        { key: 'casual',         label: '普通玩家',   pegLvSlope: 0.028, runeRate: 0.22, fuseEvery: 8, donors: 1, relicRate: 0.14, elemW: 0.42, balW: 0.36, fpW: 0.22 },
        { key: 'assimilation',   label: '积极同化',   pegLvSlope: 0.040, runeRate: 0.34, fuseEvery: 5, donors: 2, relicRate: 0.20, elemW: 0.38, balW: 0.40, fpW: 0.22 },
        { key: 'plinko_forge',   label: '高倍率熔炉', pegLvSlope: 0.044, runeRate: 0.38, fuseEvery: 3, donors: 3, relicRate: 0.24, elemW: 0.32, balW: 0.36, fpW: 0.32 },
        { key: 'elemental_spec', label: '元素专精',   pegLvSlope: 0.048, runeRate: 0.45, fuseEvery: 4, donors: 2, relicRate: 0.22, elemW: 0.72, balW: 0.15, fpW: 0.13 },
    ];
    const CHECKPOINTS = [1, 25, 50, 75, 100];
    const byDepth = Object.fromEntries(CHECKPOINTS.map(d => [d, []]));
    const rng = createRng(seed);

    for (const arch of ARCHETYPES) {
        for (let t = 0; t < trialsPerArchetype; t++) {
            const pegCounts = { damage: 2, bounce: 3, pierce: 0, scatter: 0, pyro: 0, cryo: 0, lightning: 0, venom: 0 };
            let boardPegCap = 48;
            let relicFlatDmg = 0;
            let relicMulticast = 0;
            const runeSlots = [];
            let magazine = [
                { damage: 1, multicast: 0, bounce: 0, pierce: 0, scatter: 0, pyro: 0, cryo: 0, lightning: 0, venom: 0 },
                { damage: 1, multicast: 0, bounce: 0, pierce: 0, scatter: 0, pyro: 0, cryo: 0, lightning: 0, venom: 0 },
                { damage: 1, multicast: 0, bounce: 0, pierce: 0, scatter: 0, pyro: 0, cryo: 0, lightning: 0, venom: 0 },
            ];

            for (let r = 1; r <= 100; r++) {
                if (r === 10) boardPegCap = 72;
                if (r === 28) boardPegCap = 96;
                const pegAvgLv = 1 + (r - 1) * arch.pegLvSlope;

                if (r >= 2 && rng() < arch.runeRate) {
                    const roll = rng();
                    let attr;
                    if (roll < arch.elemW) {
                        const pool = arch.key === 'elemental_spec' ? ['pyro', 'cryo'] : ['pyro', 'cryo', 'lightning', 'venom'];
                        attr = pool[Math.floor(rng() * pool.length)];
                    } else if (roll < arch.elemW + arch.balW) {
                        attr = ['bounce', 'pierce', 'scatter'][Math.floor(rng() * 3)];
                    } else {
                        attr = 'damage';
                    }
                    const runeStat = r < 20 ? 1 : (r < 55 ? 2 + Math.floor(rng() * 3) : 4 + Math.floor(rng() * 6));
                    if (runeSlots.length < 9 && attr !== 'damage') {
                        runeSlots.push({ attr, val: runeStat });
                    } else if (attr !== 'damage' && rng() < 0.45 && runeSlots.length > 0) {
                        runeSlots.sort((a, b) => a.val - b.val);
                        runeSlots[0].val = Math.min(12, Math.max(runeSlots[0].val + 1, runeStat));
                    } else {
                        const curAttrPegs = Object.values(pegCounts).reduce((a, b) => a + b, 0);
                        if (curAttrPegs < boardPegCap * 0.78) pegCounts[attr] += 1;
                    }
                }

                const curAttrPegs = Object.values(pegCounts).reduce((a, b) => a + b, 0);
                if (r >= 2 && curAttrPegs < boardPegCap * 0.75 && rng() < 0.48) {
                    const keys = Object.keys(pegCounts);
                    const k = rng() < arch.elemW
                        ? (arch.key === 'elemental_spec' ? 'pyro' : ['pyro', 'cryo', 'lightning', 'venom'][Math.floor(rng() * 4)])
                        : keys[Math.floor(rng() * keys.length)];
                    pegCounts[k] += 1;
                }

                if (r >= 3 && rng() < arch.relicRate) {
                    relicFlatDmg += 1 + Math.floor(r / 20);
                    if (rng() < 0.22) relicMulticast += 1;
                }

                const totalAttrPegs = Object.values(pegCounts).reduce((a, b) => a + b, 0);
                const attrDensity = Math.min(0.80, totalAttrPegs / boardPegCap);
                const hitsBase = boardPegCap === 48 ? 10 : (boardPegCap === 72 ? 15 : 20);
                const freshList = [];

                for (let m = 0; m < 3; m++) {
                    const innate = r < 6 ? 1 : (r < 22 ? 1 + Math.floor(rng() * 2) : (r < 55 ? 2 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 3)));
                    const rec = {
                        damage: 1 + Math.floor(relicFlatDmg * 0.45),
                        multicast: Math.floor(relicMulticast * 0.35) + (rng() < Math.min(0.55, 0.14 + r * 0.004) ? 1 : 0),
                        bounce: 0, pierce: 0, scatter: 0, pyro: 0, cryo: 0, lightning: 0, venom: 0,
                    };
                    if (!(r === 1 && m < 2 && rng() < 0.75)) {
                        const roll = rng();
                        const ik = roll < arch.elemW
                            ? (arch.key === 'elemental_spec' ? 'pyro' : ['pyro', 'cryo', 'lightning', 'venom'][Math.floor(rng() * 4)])
                            : (roll < arch.elemW + arch.balW ? ['bounce', 'pierce', 'scatter'][Math.floor(rng() * 3)] : 'damage');
                        rec[ik] += innate;
                    }
                    const hits = hitsBase + Math.floor(rng() * 6);
                    for (let h = 0; h < hits; h++) {
                        if (rng() < attrDensity && totalAttrPegs > 0) {
                            let pickR = rng() * totalAttrPegs;
                            for (const [k, cnt] of Object.entries(pegCounts)) {
                                pickR -= cnt;
                                if (pickR <= 0) {
                                    rec[k] += Math.max(1, Math.round(pegAvgLv * (0.65 + rng() * 0.6)));
                                    break;
                                }
                            }
                        }
                    }
                    for (const rs of runeSlots) rec[rs.attr] += Math.floor(rs.val * 0.55);
                    freshList.push(rec);
                }

                const scoreQuick = (b) => b.damage + b.multicast * 3.5 + b.bounce + b.pierce * 2 + b.scatter * 2.6 + b.pyro + b.cryo + b.lightning + b.venom;
                if (r === 1) {
                    magazine = freshList;
                } else {
                    const pool = [...magazine, ...freshList].sort((a, b) => scoreQuick(b) - scoreQuick(a));
                    magazine = [pool[0], pool[1], freshList[2]];
                }

                if (r >= 4 && r % arch.fuseEvery === 0) {
                    const curTier = magazine[0]._ammoFusion?.tier || 0;
                    const targetIdx = (curTier >= 3 && rng() < 0.35) ? 1 : 0;
                    const primary = magazine[targetIdx];
                    const nextTier = Math.min(3, (primary._ammoFusion?.tier || 0) + 1);
                    const donors = arch.donors;
                    const capOverride = {
                        plinkoFusion: {
                            ...CONFIG.balance.v12Funnel.softCaps.plinkoFusion,
                            maxSingleAttrGainPerFusion: Math.min(32, 8 * donors),
                        },
                    };
                    const donorSample = freshList[0];
                    for (const k of ['damage', 'multicast', 'bounce', 'pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom']) {
                        const donorAmt = Math.max(0, Math.round((donorSample[k] || 0) * donors * (0.40 + rng() * 0.28)));
                        if (donorAmt > 0) {
                            const gain = calcPlinkoFusionDampenedGain(k, primary[k] || 0, donorAmt, nextTier, capOverride);
                            primary[k] = (primary[k] || 0) + (k === 'multicast' ? Math.min(2, Math.ceil(gain * 0.35)) : gain);
                        }
                    }
                    primary._ammoFusion = { tier: nextTier };
                }

                if (CHECKPOINTS.includes(r)) {
                    for (const b of magazine) {
                        byDepth[r].push({
                            ...b,
                            damage: b.damage + Math.floor(relicFlatDmg * 0.35),
                        });
                    }
                }
            }
        }
    }

    return byDepth;
}

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

// ── 1. 旧行为 100% 向后兼容（不传 depth / depth=1 与基线完全一致） ──
{
    assert.deepEqual([...STAR_DIMENSION_RULES.firepower.thresholds], [4, 10, 24, 58, 140]);
    assert.deepEqual([...STAR_DIMENSION_RULES.ballistics.thresholds], [5, 12, 28, 66, 156]);
    assert.deepEqual([...STAR_DIMENSION_RULES.elements.thresholds], [4, 10, 24, 58, 140]);

    for (const dim of ['firepower', 'ballistics', 'elements']) {
        assert.deepEqual(getStarThresholds(dim), [...STAR_DIMENSION_RULES[dim].thresholds], `${dim} 默认阈值须等于第 1 关基准`);
        assert.deepEqual(getStarThresholds(dim, 1), [...STAR_DIMENSION_RULES[dim].thresholds], `${dim} depth=1 阈值须等于第 1 关基准`);
        assert.deepEqual(getStarThresholds(dim, 0), [...STAR_DIMENSION_RULES[dim].thresholds], `${dim} depth<=0 须安全夹紧到第 1 关`);
        assert.equal(getStarDepthScale(dim, 1), 1.0);
    }

    for (const preset of BULLET_VISUAL_DEMO_PRESETS) {
        const legacy = computeBulletStarProfile(preset.recipe);
        const explicit1 = computeBulletStarProfile(preset.recipe, { depth: 1 });
        const round1 = computeBulletStarProfile(preset.recipe, { round: 1 });
        const chapter1 = computeBulletStarProfile(preset.recipe, { chapter: 1 });
        assert.equal(legacy.depth, 1);
        assert.deepEqual(legacy, explicit1, `${preset.id}: 省略 opts 与 { depth: 1 } 必须 100% 一致`);
        assert.deepEqual(legacy, round1, `${preset.id}: { round: 1 } 与基线必须 100% 一致`);
        assert.deepEqual(legacy, chapter1, `${preset.id}: { chapter: 1 } 与基线必须 100% 一致`);
    }

    // 单发弹仍严守 Ver 12.0 语义（HTML 不泄露 ×1 / 连射）
    const singleCard = renderBulletCardHtml({ damage: 5, bounce: 3, multicast: 0 }, { depth: 50 });
    assert.equal(/×1|连射/.test(singleCard), false, '动态深度卡片对单发弹严禁泄露 ×1 或 连射');
    ok('1/6 向后兼容：省略 depth 与 depth=1/round=1/chapter=1 在 10 枚预设上 100% 与旧基线一致');
}

// ── 2. 深度 1/25/50/75/100（及全量 1..100）严格单调递增 + 目标倍率区间 + 增速低于线性爆炸上界 ──
{
    assert.ok(STAR_SCALING_CURVE && STAR_SCALING_CURVE.dimensions);
    assert.equal(normalizeScoringDepth({ chapter: 1 }), 1);
    assert.equal(normalizeScoringDepth({ chapter: 10 }), 46);
    assert.equal(normalizeScoringDepth({ round: 50 }), 50);

    const checkpoints = [1, 25, 50, 75, 100];
    for (const dim of ['firepower', 'ballistics', 'elements']) {
        const base = STAR_DIMENSION_RULES[dim].thresholds;

        // 全量 1..100 逐关严格单调递增（所有 5 档阈值）
        for (let d = 1; d < 100; d++) {
            const cur = getStarThresholds(dim, d);
            const next = getStarThresholds(dim, d + 1);
            for (let i = 0; i < 5; i++) {
                assert.ok(next[i] > cur[i], `${dim} 档位 ${i + 1}★ 在 D${d}->D${d + 1} 必须严格递增 (${cur[i]} -> ${next[i]})`);
            }
        }

        // 检查点 1 / 25 / 50 / 75 / 100 严格单调递增
        const cpThresholds = checkpoints.map(d => getStarThresholds(dim, d));
        for (let c = 1; c < cpThresholds.length; c++) {
            for (let i = 0; i < 5; i++) {
                assert.ok(
                    cpThresholds[c][i] > cpThresholds[c - 1][i],
                    `${dim} 检查点 D${checkpoints[c - 1]}->D${checkpoints[c]} 阈值须严格递增`
                );
            }
        }

        // 第 50 关 3★ 约为第 1 关的 3~5 倍
        const ratio50Star3 = cpThresholds[2][2] / base[2];
        assert.ok(
            ratio50Star3 >= 3.0 && ratio50Star3 <= 5.0,
            `${dim} 第 50 关 3★ 倍率须在 [3.0, 5.0]，实测 ${ratio50Star3.toFixed(3)}x`
        );

        // 第 100 关 5★ 约为第 1 关的 12~20 倍
        const ratio100Star5 = cpThresholds[4][4] / base[4];
        assert.ok(
            ratio100Star5 >= 12.0 && ratio100Star5 <= 20.0,
            `${dim} 第 100 关 5★ 倍率须在 [12.0, 20.0]，实测 ${ratio100Star5.toFixed(3)}x`
        );

        // 5★ 门槛增速严格低于线性爆炸上界（base[4] * depth）及无尽对数收敛（D150）
        for (const d of [25, 50, 75, 100, 150]) {
            const t5 = getStarThresholds(dim, d)[4];
            const linearExplosionUpper = base[4] * d;
            assert.ok(
                t5 < linearExplosionUpper * 0.35,
                `${dim} D${d} 的 5★ 门槛(${t5}) 必须显著低于线性爆炸上界(${linearExplosionUpper})`
            );
        }
        const t5_100 = getStarThresholds(dim, 100)[4];
        const t5_150 = getStarThresholds(dim, 150)[4];
        assert.ok(t5_150 > t5_100 && t5_150 < base[4] * 45, `${dim} 无尽模式 D150 须单调且对数收敛，实测 ${t5_150}`);
    }

    const fp50 = getStarThresholds('firepower', 50);
    const el100 = getStarThresholds('elements', 100);
    ok(`2/6 动态阈值单调性与区间验证通过（火力 D50 3★=${fp50[2]}/${(fp50[2] / 9).toFixed(2)}×；元素 D100 5★=${el100[4]}/${(el100[4] / 20).toFixed(2)}×）`);
}

// ── 3. UI 文案同步（去死数字 + 随关卡自动校准 + title/aria-label 暴露口径不堆字） ──
{
    for (const dim of ['firepower', 'ballistics', 'elements']) {
        const rt = STAR_DIMENSION_RULES[dim].ruleText;
        assert.ok(rt.includes('随关卡自动校准'), `${dim}.ruleText 必须改为「随关卡自动校准」表述，实际=${rt}`);
        assert.equal(/1★:\d|5★:\d/.test(rt), false, `${dim}.ruleText 严禁继续写死绝对数字阈值，实际=${rt}`);
    }

    const recipe = { damage: 85, multicast: 8, bounce: 35, pierce: 20, pyro: 160, cryo: 90 };
    const prof50 = computeBulletStarProfile(recipe, { depth: 50 });
    const prof100 = computeBulletStarProfile(recipe, { depth: 100 });
    assert.ok(prof100.firepower.exactStars < prof50.firepower.exactStars, '同一枚弹药在第 100 关相对星级必须低于第 50 关');
    assert.ok(prof100.elements.exactStars < prof50.elements.exactStars, '同一枚元素弹在第 100 关相对星级必须低于第 50 关');

    const card100 = renderBulletCardHtml(recipe, { depth: 100, compact: true });
    assert.ok(card100.includes('data-scoring-depth="100"'), '卡片须标记 data-scoring-depth');
    assert.ok(card100.includes('title="第100关阈值校准｜'), '卡片星阵须通过 title 暴露当前关卡阈值口径');
    assert.ok(card100.includes('aria-label="第100关阈值校准｜'), '卡片星阵须通过 aria-label 暴露当前关卡阈值口径');
    assert.ok(card100.includes('第100关校准｜火力'), '单行星条须通过 title 暴露该维度 1★..5★ 阈值');
    assert.equal(card100.includes('vbc-star-rule-hint'), false, '紧凑卡片主体不应堆砌可见规则文字');

    const rowHtml = renderStarRowHtml(prof100.elements, { showRule: true });
    assert.ok(rowHtml.includes('随关卡自动校准') && rowHtml.includes('第100关校准'));
    const svgHtml = renderStarBarSvg(prof100.elements);
    assert.ok(svgHtml.includes('data-depth="100"') && !svgHtml.includes('stroke="#7b8ba3"'));
    ok('3/6 UI 文案去硬编码数字 + 卡片 title/aria-label 动态关卡阈值口径校验通过');
}

// ── 4. 100 关蒙特卡洛星级分布对比（彻底消除 99% 全 5★ 与元素 300+ 无感） ──
{
    const sim = simulate100FloorBulletDistribution({ trialsPerArchetype: 150, seed: 20260151 });
    const bullets100 = sim[100];
    assert.equal(bullets100.length, 1800, '第 100 关应采样 1800 枚弹珠');

    const tally = (bullets, depth) => {
        const res = {
            firepower: [0, 0, 0, 0, 0, 0],
            ballistics: [0, 0, 0, 0, 0, 0],
            elements: [0, 0, 0, 0, 0, 0],
            overall: [0, 0, 0, 0, 0, 0],
            maxSingleElem: 0,
            maxElemRaw: 0,
        };
        for (const b of bullets) {
            const p = computeBulletStarProfile(b, depth === 1 ? undefined : { depth });
            res.firepower[p.firepower.stars]++;
            res.ballistics[p.ballistics.stars]++;
            res.elements[p.elements.stars]++;
            res.overall[p.overallStars]++;
            const mSingle = Math.max(b.pyro || 0, b.cryo || 0, b.lightning || 0, b.venom || 0);
            if (mSingle > res.maxSingleElem) res.maxSingleElem = mSingle;
            if (p.elements.raw > res.maxElemRaw) res.maxElemRaw = p.elements.raw;
        }
        return res;
    };

    const legacy100 = tally(bullets100, 1);
    const dynamic100 = tally(bullets100, 100);
    const pct5 = (arr) => (arr[5] / bullets100.length) * 100;

    // 量化现状基线：旧固定阈值(depth=1)下 D100 5★占比显著高于动态阈值(depth=100)
    assert.ok(pct5(legacy100.firepower) > pct5(dynamic100.firepower), `静态阈值 D100 火力 5★(${pct5(legacy100.firepower).toFixed(1)}%) 应高于动态阈值(${pct5(dynamic100.firepower).toFixed(1)}%)`);
    assert.ok(pct5(legacy100.elements) > pct5(dynamic100.elements), `静态阈值 D100 元素 5★(${pct5(legacy100.elements).toFixed(1)}%) 应高于动态阈值(${pct5(dynamic100.elements).toFixed(1)}%)`);
    assert.ok(pct5(legacy100.overall) >= pct5(dynamic100.overall));
    assert.ok(legacy100.maxSingleElem >= 200 && legacy100.maxElemRaw >= 300, `D100 高配元素数值应突破 200+/300+，实测单元素最大=${legacy100.maxSingleElem}、元素总分最大=${legacy100.maxElemRaw}`);

    // 治理后：绝不出现「99% 全 5★」，各维 5★ 占比收敛至合理精英区间（<=35%），且星级分布跨越至少 3 档
    for (const dim of ['firepower', 'ballistics', 'elements']) {
        const p5 = pct5(dynamic100[dim]);
        assert.ok(p5 <= 35, `新动态阈值 D100 ${dim} 5★ 占比应在 <=35%，实测 ${p5.toFixed(1)}%`);
        const populatedTiers = dynamic100[dim].slice(1).filter(c => c / bullets100.length >= 0.05).length;
        assert.ok(populatedTiers >= 3, `新动态阈值 D100 ${dim} 至少应覆盖 3 个星档(>=5%)，实测 ${populatedTiers}`);
    }
    const ov5Dyn = pct5(dynamic100.overall);
    assert.ok(ov5Dyn < 55, `新动态阈值 D100 综合 5★ 占比应 <55%（绝不 99% 全满），实测 ${ov5Dyn.toFixed(1)}%`);

    // 专项验证「300+ 元素区分度」：D100 下 pyro=50 < pyro=160 < pyro=350 具备清晰梯度
    const eLow = computeBulletStarProfile({ damage: 50, pyro: 50 }, { depth: 100 }).elements.exactStars;
    const eMid = computeBulletStarProfile({ damage: 50, pyro: 160 }, { depth: 100 }).elements.exactStars;
    const eTop = computeBulletStarProfile({ damage: 50, pyro: 350 }, { depth: 100 }).elements.exactStars;
    assert.ok(eLow < eMid && eMid < eTop && eLow < 1.5 && eTop >= 2.5, `D100 元素梯度异常: pyro50=${eLow}★, pyro160=${eMid}★, pyro350=${eTop}★`);

    ok(`4/6 100 关分布对比通过（D100 5★占比：火力 ${pct5(legacy100.firepower).toFixed(1)}%→${pct5(dynamic100.firepower).toFixed(1)}%、弹道 ${pct5(legacy100.ballistics).toFixed(1)}%→${pct5(dynamic100.ballistics).toFixed(1)}%、元素 ${pct5(legacy100.elements).toFixed(1)}%→${pct5(dynamic100.elements).toFixed(1)}%、综合 ${pct5(legacy100.overall).toFixed(1)}%→${ov5Dyn.toFixed(1)}%）`);
}

// ── 5. 精炼数值重标（8 形态 × 3 阶 × 1/50/100 关收敛单调 + 不超硬顶 + 旧概率公式兼容） ──
{
    assert.equal(Object.keys(REFINEMENT_RECIPES).length, 8);
    assert.equal(Object.keys(REFINEMENT_EFFECT_SPECS).length, 8);

    const sc1 = getRefinementDepthScaling(1);
    const sc25 = getRefinementDepthScaling(25);
    const sc50 = getRefinementDepthScaling(50);
    const sc75 = getRefinementDepthScaling(75);
    const sc100 = getRefinementDepthScaling(100);
    const sc300 = getRefinementDepthScaling(300);

    // 严格单调递增（1 -> 25 -> 50 -> 75 -> 100）且 100 关以上硬顶收敛不线性爆炸
    assert.equal(sc1.effectiveTier, 0);
    assert.equal(sc1.potencyMult, 1.0);
    assert.equal(sc1.baseDamageCap, 12);
    assert.ok(sc1.potencyMult < sc25.potencyMult && sc25.potencyMult < sc50.potencyMult && sc50.potencyMult < sc75.potencyMult && sc75.potencyMult < sc100.potencyMult);
    assert.ok(sc1.baseDamageCap < sc25.baseDamageCap && sc25.baseDamageCap < sc50.baseDamageCap && sc50.baseDamageCap < sc75.baseDamageCap && sc75.baseDamageCap < sc100.baseDamageCap);
    // 凹形边际递减验证：前半程(1→50)增幅 > 后半程(50→100)增幅
    assert.ok((sc50.potencyMult - sc1.potencyMult) > (sc100.potencyMult - sc50.potencyMult), '精炼成长曲线必须呈凹形边际递减收敛');
    // 无尽超界封顶
    assert.equal(sc100.effectiveTier, REFINEMENT_SCALING_CURVE.maxTier);
    assert.equal(sc300.potencyMult, sc100.potencyMult, '超过 100 关严禁突破硬顶线性爆炸');
    assert.equal(sc300.baseDamageCap, sc100.baseDamageCap, '超过 100 关伤害软顶严禁继续爆炸');

    // 全量 8 大超凡形态 × Ⅰ/Ⅱ/Ⅲ 阶 × 1/50/100 关单调性与硬上界
    for (const def of REFINEMENT_RECIPE_LIST) {
        const fk = def.formKey;
        for (const rank of [1, 2, 3]) {
            const p1 = getRefinementEffectProfile(fk, rank, 1);
            const p50 = getRefinementEffectProfile(fk, rank, 50);
            const p100 = getRefinementEffectProfile(fk, rank, 100);
            const p500 = getRefinementEffectProfile(fk, rank, 500);

            assert.ok(p1.primaryMult < p50.primaryMult && p50.primaryMult < p100.primaryMult, `${fk} rank=${rank} primaryMult 须 1<50<100 严格递增`);
            assert.ok(p100.primaryMult <= p100.maxPrimaryMultCap + 1e-6, `${fk} rank=${rank} 不得超 primaryMult 硬顶`);
            assert.ok(p1.scaledProcDamageCap < p50.scaledProcDamageCap && p50.scaledProcDamageCap < p100.scaledProcDamageCap, `${fk} rank=${rank} scaledProcDamageCap 须 1<50<100`);
            assert.ok(p100.scaledProcDamageCap <= p100.maxProcDamageCeiling + 0.1, `${fk} rank=${rank} 不得超单次触发伤害上限`);
            assert.equal(p500.scaledProcDamageCap, p100.scaledProcDamageCap, `${fk} rank=${rank} D500 必须收敛封顶`);

            // 深度门槛单调且守 floor 保底
            const t1 = getRefinementScaledTier(fk, rank, 1);
            const t50 = getRefinementScaledTier(fk, rank, 50);
            const t100 = getRefinementScaledTier(fk, rank, 100);
            assert.equal(t1.minReq, def.tiers[rank].minReq, `${fk} D1 minReq 必须 100% 兼容旧值`);
            assert.equal(t1.fullReq, def.tiers[rank].fullReq, `${fk} D1 fullReq 必须 100% 兼容旧值`);
            assert.equal(t1.cost, def.tiers[rank].cost, `${fk} D1 cost 必须 100% 兼容旧值`);
            assert.ok(t1.minReq < t50.minReq && t50.minReq < t100.minReq, `${fk} rank=${rank} minReq 须 1<50<100`);
            assert.ok(t100.minReq - t100.cost >= t100.floor, `${fk} rank=${rank} D100 扣层后必须守住 floor=${t100.floor}`);
        }
        // 同深度下阶位单调：Ⅰ <= Ⅱ <= Ⅲ
        const r1 = getRefinementEffectProfile(fk, 1, 100);
        const r2 = getRefinementEffectProfile(fk, 2, 100);
        const r3 = getRefinementEffectProfile(fk, 3, 100);
        assert.ok(r1.primaryMult <= r2.primaryMult && r2.primaryMult <= r3.primaryMult, `${fk} D100 阶位收益须 Ⅰ<=Ⅱ<=Ⅲ`);
    }

    // 显式传 depth 的概率公式边界（minReq=5%, fullReq=45%）
    const w50 = getRefinementScaledTier('wind', 1, 50);
    assert.equal(calcRefinementChance({ damage: 20, bounce: w50.minReq - 1 }, 'wind', { depth: 50 }), 0);
    approxEq(calcRefinementChance({ damage: 20, bounce: w50.minReq }, 'wind', { depth: 50 }), 0.05, 'wind D50 minReq 应为 5%');
    approxEq(calcRefinementChance({ damage: 20, bounce: w50.fullReq }, 'wind', { depth: 50 }), 0.45, 'wind D50 fullReq 应为 45%');
    // 省略 depth 仍按 >=3★ 门槛（bounce=28 -> 5%）
    approxEq(calcRefinementChance({ damage: 4, bounce: 28 }, 'wind'), 0.05, '省略 depth 时 wind bounce=28 应为 5%');
    assert.equal(getAllRefinementEffectProfiles(3, 100).length, 8);
    ok(`5/6 精炼 8 形态 × 3 阶收敛曲线校验通过（D1 ${sc1.potencyMult}×/cap${sc1.baseDamageCap} → D50 ${sc50.potencyMult}×/cap${sc50.baseDamageCap} → D100 ${sc100.potencyMult}×/cap${sc100.baseDamageCap}，D300 封顶不炸）`);
}

// ── 6. 四大 P0 硬约束回归验证（不锁连射 / 换弹传承 / 慢动作 bypass / R3 首炼券） ──
{
    const noop = () => {};
    // P0-1: 不锁连射（高深度下同样不覆写原生 wind / flying_sword / _replaceWithSonSword）
    const game = {
        round: 50,
        runRefineCount: 0,
        firstRefineTicket: true,
        _ignorePersistedRefinementDiscovery: true,
        discoveredRefinementForms: [],
        ammoQueue: [
            { damage: 40, multicast: 4, bounce: 65, pierce: 35, pyro: 30, cryo: 25 },
            { damage: 35, multicast: 3, pierce: 35 },
        ],
        ammoVault: [],
        workshopRun: {
            baseMagazine: [
                { damage: 40, multicast: 4, bounce: 65, pierce: 35, pyro: 30, cryo: 25 },
                { damage: 35, multicast: 3, pierce: 35 },
            ],
        },
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        sys_saveRunState: noop,
    };

    // P0-4: [Ver 17.1] 精炼台改为「浓缩转化」——100% 确定性、不消耗首炼券、绝不产出 _refine.forms
    const rTicket = applyRefinementToBullet(game, { source: 'mag', index: 0 }, 'bounce');
    assert.equal(rTicket.ok, true, `浓缩转化必须可执行, got=${JSON.stringify({ ok: rTicket.ok, reason: rTicket.reason })}`);
    assert.equal(rTicket.succeeded, true, '浓缩转化必须是确定性成功');
    assert.equal(rTicket.chance, 1, '浓缩转化必须 chance === 1（无概率、无首炼券保底）');
    assert.equal(rTicket.ticketUsed, false, '浓缩转化绝不消耗首炼券');
    assert.equal(rTicket.kind, 'condensation', '结果类型必须是 condensation');
    assert.equal(game.ammoQueue[0].bounce, 61, 'Ⅰ阶浓缩耗 4 层（65 → 61）');
    assert.equal(game.ammoQueue[0]._condensed.bounce.rank, 1, '浓缩态必须写入 _condensed.bounce.rank = 1');
    assert.equal(game.ammoQueue[0]._refine, undefined, '精炼台绝不再产出 _refine.forms 形态');
    assert.equal(game.ammoQueue[0].wind, undefined, 'P0-1: 严禁覆写原生 wind');
    assert.equal(readMod.isSingleShotLockedRecipe(game.ammoQueue[0]), false, 'P0-1: 严禁锁死连射');
    assert.equal(readMod.getExtraMulticast(game.ammoQueue[0], { respectSingleLock: true }), 4, 'P0-1: 连射零损失');
    assert.equal(rTicket.effectProfile?.depth, undefined); // status/preview carry effectProfile, result retains clean schema
    const st50 = evaluateRefinementStatus(game.ammoQueue[1], 'sword', { game, depth: 50 });
    assert.equal(st50.effectProfile.depth, 50);
    assert.equal(st50.effectProfile.invariants.locksMulticast, false);

    // P0-2: 换弹传承 Ⅲ→Ⅱ / Ⅱ→Ⅱ / Ⅰ→Ⅰ（无垫刀保底，pity 归零）
    const oldBullet = {
        damage: 80,
        _refine: { forms: { wind: { rank: 3 }, sword: { rank: 2 }, prism: { rank: 1 } }, pity: { solar: 0.30 } },
    };
    const nextBullet = { damage: 110, pyro: 40 };
    inheritRefinementOnReplace(oldBullet, nextBullet);
    assert.equal(getRefineRank(nextBullet, 'wind'), 2);
    assert.equal(getRefineRank(nextBullet, 'sword'), 2);
    assert.equal(getRefineRank(nextBullet, 'prism'), 1);
    approxEq(getRefinePity(nextBullet, 'solar'), 0, '无保底：pity 归零');

    // P0-3: 慢动作 refineFormationBypass 在第 100 关高血环境下依然放行且不占普通冷却
    const now = 90000;
    const gate = evaluateSlowMotionGate({
        damage: 20,
        targetMaxHp: calcRoundBaseEnemyHp(100),
        round: 100,
        now,
        lastSlowMoAt: now - 50,
        refineFormationBypass: true,
    });
    assert.equal(gate.allowed, true, 'P0-3: refineFormationBypass 必须放行');
    assert.equal(gate.consumeNormalCooldown, false, 'P0-3: 不得占用普通慢动作冷却');
    ok('6/6 四大 P0 硬约束（不锁连射 / 换弹传承 / 慢动作 bypass / R3 首炼券）在高深度下全部守恒');
}

console.log(`\nALL ${passed}/6 VER 15.1 SCORING & REFINEMENT SCALING CHECKS PASSED.`);
