/**
 * docs/design/v154/03_combat_1m_calc.mjs — V15.4 设计稿 03 · Round 3 可复算数值模型（只读 import src，不修改 src）
 *
 * Round 3 变化（对应 04 红队 Round 2 #201 的 R2-A / R2-B / R2-D）：
 *  - R2-A 难度墙（结构性修复）：血量按**构筑档 τ 分层**（§B.2.5）。H(d,τ)：τ0≡1（旧版原值，永不比旧版更难），
 *    τ1/τ2/τ3 用「Boss 击杀回合目标」3.2 / 2.6 / 2.0 标定。τ 由「上一波实测填充率」量化（每波最多变 1 档、
 *    降档需 3 波），只读玩家已达成的构筑强度，不读瞬时伤害 → 不是 DDA。
 *    守门改为**填充率全扫描**：对 f∈[0,1] 逐 0.01 在 R6–R40 求 min(Π(f)/H(d,f))，断言 ≥0.55× 旧版。
 *  - R2-B 生产端可达性：pin 有效上限改用 01 §5.3 的 p95 曲线（R6=1.11 / R15=1.45 / R30=1.95 / R60=3.05 / R100=3.75），
 *    cat 用 02 §4.4 深度参考值（R10–19 2.5 / R20+ 3.6），deep 档 pin/cat 填充率降到 0.80。
 *    rxn 的跨度由「弹药实际拥有的反应 id 数」决定（`_rxnEscalation` 上限 = 可用 id 数，不是硬写 8），
 *    od 的跨度由「每波晶弹数 × 格挡率」决定。[表6] 逐档核算并断言可达。
 *  - R2-D 口径：只用 game.roundDamage（含击杀溢出）作承诺；表内保留「输出」列但不当承诺。
 *
 * 运行：node docs/design/v154/03_combat_1m_calc.mjs     （退出码 0 且末行 ASSERT OK）
 */
if (typeof globalThis.window === 'undefined') {
    globalThis.window = { devicePixelRatio: 1, innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {},
        localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } } };
}
if (typeof globalThis.localStorage === 'undefined') globalThis.localStorage = globalThis.window.localStorage;
if (typeof globalThis.document === 'undefined') {
    globalThis.document = { createElement() { return { width: 32, height: 32, getContext: () => null, toDataURL: () => '', style: {}, dataset: {},
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, appendChild() {}, remove() {},
        querySelector: () => null, querySelectorAll: () => [] }; },
        getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: { appendChild() {} } };
}
const { estimateRecipeExpectedShotDamage, calcRoundBaseEnemyHp, softCapHyperbolic } = await import('../../../src/combat/damage_calc.js');

// ═════════════ 参数（= 03 文档 §B.3，落地进入 CONFIG.balance.v154Compound） ═════════════
export const CBL = {
    gateStartDepth: 5, rampRho: 20, rampRefDepth: 100, endlessSoftCap: 1.25, rampPow: 1.5,
    layers: {
        pin:  { capMax: 5.0 },                                       // ← game.pinboardResonanceSnapshot（01）
        cat:  { capMax: 5.0 },                                       // ← game.skillCatalystMult（02）
        rxn:  { capMax: 5.0, perStep: 0.5, maxSteps: 8 },            // ← 1 + 0.5 × enemy._rxnEscalation（03）
        od:   { capMax: 5.0, perResonance: 0.35, resonanceCap: 12 },  // ← 1 + 0.35 × game.crystalResonance（03）
        vuln: { capMax: 2.5, floor: 1.35, perMatchedAttr: 0.25 },    // ← 1.35 × (1 + 0.25 m)，仅破绽暴露中（03）
    },
    // §B.2.5 构筑档阶梯：fill 上界 / 标定用代表填充率 / Boss 击杀回合目标（τ0 无目标 → H≡1）
    buildTiers: [
        { maxFill: 0.25, minFill: 0.00, repFill: 0.15, targetTurns: null },   // τ0 未构筑：旧版原值
        { maxFill: 0.50, minFill: 0.25, repFill: 0.375, targetTurns: 3.2 },   // τ1（在下界标定）
        { maxFill: 0.75, minFill: 0.50, repFill: 0.625, targetTurns: 2.6 },   // τ2（在下界标定）
        { maxFill: 1.01, minFill: 0.75, repFill: 0.875, targetTurns: 2.0 },   // τ3（在下界标定）
    ],
    tierStepPerWave: 1, tierDowngradeWaves: 3,
    hitCeilMult: 40, hitCeilAbs: 1e12, hpCeilAbs: 1e12,
    overkill: { spillRatio: 0.30, maxFracOfTargetMaxHp: 1.0, rangeCells: 2, depth: 1 },
    boss: { mult: 8.5, focus: 0.6, breakRatio: 0.12, breakGrowth: 1.25, breakGrowthMax: 4,
            // DECISION-1：Boss 血量倍数成为独立曲线（只影响 Boss，不影响杂兵/守门/1M 口径）
            targets: { 1: 3.0, 2: 2.5, 3: 2.0 } },
    field: { N: 12, hpPerEnemyAvg: 1.4, overkillEff: 0.7 },
    crystal: { startRound: 8, shotsPerEnemyPerWave: 1.4, liveCap: (d) => Math.min(4, 1 + Math.floor(Math.max(0, d - 8) / 10)),
               intercept: { skillPerTurn: 2, skillRatio: 3, ammoRatio: 1.2, pinBank: 2, shardXCoeff: 0.15, shardPCoeff: 0.5 } }, // Part A §A.3/§A.4 真实供给 + 拦截成本
};
// ── 上游硬上限（逐字段，全部引用对方文稿，无手填）──
// pin：01 §5.3「U_pin 与回合对应表」的 p95 曲线
const PIN_P95 = [[5, 1], [6, 1.11], [15, 1.45], [30, 1.95], [60, 3.05], [100, 3.75], [150, 4.0]];
export function pinUpc(d) {
    const dd = Math.max(1, Number(d) || 1);
    if (dd <= PIN_P95[0][0]) return 1;
    for (let i = 1; i < PIN_P95.length; i++) {
        const a = PIN_P95[i - 1], b = PIN_P95[i];
        if (dd <= b[0]) { const x = (dd - a[0]) / (b[0] - a[0]); return Math.exp(Math.log(a[1]) * (1 - x) + Math.log(b[1]) * x); }
    }
    return PIN_P95[PIN_P95.length - 1][1];
}
// cat：02 Round 2 §4.4 深度参考值（R1–9 ≡1.0；R10–19 2.5；R20+ 3.6；Grand 已移 P2）
export function catUpc(d) { return d <= 9 ? 1 : d <= 19 ? 2.5 : 3.6; }
const L = CBL.layers;
export const rxnUpc = () => 1 + L.rxn.perStep * L.rxn.maxSteps;            // 5.0（硬上限）
export const odUpc = () => 1 + L.od.perResonance * L.od.resonanceCap;      // 5.2
export const vulnUpc = (m) => 1.35 * (1 + L.vuln.perMatchedAttr * Math.max(0, Math.min(2, m)));  // ≤ 2.025

const KEYS4 = ['pin', 'cat', 'rxn', 'od'];
const num = (v, dflt) => { const n = Number(v); return Number.isFinite(n) ? n : dflt; };

export function depthRamp(d, cfg = CBL) {
    const dd = num(d, 1);
    if (dd <= cfg.gateStartDepth) return 0;
    const raw = Math.log1p((dd - cfg.gateStartDepth) / cfg.rampRho) / Math.log1p((cfg.rampRefDepth - cfg.gateStartDepth) / cfg.rampRho);
    return Math.pow(softCapHyperbolic(raw, 1.0, cfg.endlessSoftCap), cfg.rampPow);
}
export function layerCap(k, d, cfg = CBL) { return 1 + (cfg.layers[k].capMax - 1) * depthRamp(d, cfg); }
export function upc(k, d) { return k === 'pin' ? pinUpc(d) : k === 'cat' ? catUpc(d) : k === 'rxn' ? rxnUpc() : odUpc(); }
export function effCap(k, d) { return Math.min(layerCap(k, d), upc(k, d)); }
/** 唯一层算子：硬钳。非有限/≤1 → 1 */
export function layerMult(k, d, U) { const u = num(U, 1); return u <= 1 ? 1 : Math.min(u, effCap(k, num(d, 1))); }
export function vulnMult(d, exposed, m) {
    if (!exposed) return 1;
    return Math.max(L.vuln.floor, Math.min(layerCap('vuln', num(d, 1)), vulnUpc(num(m, 0))));
}
export function compoundTotal(d, U, exposed = false, m = 0) {
    let x = vulnMult(d, exposed, m);
    for (const k of KEYS4) x *= layerMult(k, d, U?.[k]);
    return Number.isFinite(x) && x >= 1 ? x : 1;
}

// ═════════════ 现有管线基线（真实 estimateRecipeExpectedShotDamage） ═════════════
const F = (o) => ({ forms: o });
const CP = [
    { d: 1, S: 3, T: 4, typ: { damage: 2, bounce: 1 }, deep: { damage: 3, bounce: 2 } },
    { d: 5, S: 3, T: 4, typ: { damage: 4, bounce: 2, multicast: 1, pyro: 1 }, deep: { damage: 7, bounce: 3, multicast: 1, pyro: 2, cryo: 1 } },
    { d: 15, S: 4, T: 5, typ: { damage: 10, bounce: 3, multicast: 2, pierce: 1, pyro: 3, lightning: 2, _refine: F({ solar: { rank: 1 } }) },
      deep: { damage: 14, bounce: 4, multicast: 3, pierce: 2, scatter: 2, pyro: 4, cryo: 3, lightning: 3, _refine: F({ prism: { rank: 2 }, tesla: { rank: 1 } }) } },
    { d: 30, S: 5, T: 6, typ: { damage: 18, bounce: 4, multicast: 2, pierce: 2, scatter: 2, pyro: 4, cryo: 3, lightning: 3, _refine: F({ solar: { rank: 2 }, prism: { rank: 1 } }) },
      deep: { damage: 24, bounce: 6, multicast: 4, pierce: 3, scatter: 3, pyro: 6, cryo: 5, lightning: 5, venom: 4, _refine: F({ prism: { rank: 3 }, tesla: { rank: 2 }, solar: { rank: 2 } }) } },
    { d: 40, S: 5, T: 6, typ: { damage: 22, bounce: 5, multicast: 3, pierce: 2, scatter: 2, pyro: 5, cryo: 4, lightning: 4, venom: 2, _refine: F({ solar: { rank: 2 }, prism: { rank: 2 } }) },
      deep: { damage: 30, bounce: 7, multicast: 5, pierce: 4, scatter: 4, pyro: 7, cryo: 6, lightning: 6, venom: 5, _refine: F({ prism: { rank: 3 }, tesla: { rank: 3 }, solar: { rank: 2 }, cluster: { rank: 1 } }) } },
    { d: 60, S: 6, T: 6, typ: { damage: 26, bounce: 5, multicast: 3, pierce: 2, scatter: 3, pyro: 5, cryo: 4, lightning: 4, venom: 3, _refine: F({ solar: { rank: 2 }, prism: { rank: 2 }, tesla: { rank: 1 } }) },
      deep: { damage: 36, bounce: 8, multicast: 5, pierce: 4, scatter: 4, pyro: 8, cryo: 6, lightning: 6, venom: 6, _refine: F({ prism: { rank: 3 }, tesla: { rank: 3 }, solar: { rank: 3 }, cluster: { rank: 2 } }) } },
    { d: 100, S: 6, T: 6, typ: { damage: 34, bounce: 6, multicast: 4, pierce: 3, scatter: 3, pyro: 6, cryo: 5, lightning: 5, venom: 4, _refine: F({ solar: { rank: 3 }, prism: { rank: 2 }, tesla: { rank: 2 } }) },
      deep: { damage: 48, bounce: 10, multicast: 6, pierce: 5, scatter: 5, pyro: 10, cryo: 8, lightning: 8, venom: 8, _refine: F({ prism: { rank: 3 }, tesla: { rank: 3 }, solar: { rank: 3 }, cluster: { rank: 3 }, sword: { rank: 3 } }) } },
];
const hitEvents = (r) => Math.max(1, (1 + (r.multicast || 0)) * (1 + 0.45 * (r.bounce || 0) + 0.4 * (r.pierce || 0) + 0.25 * (r.scatter || 0)));
for (const cp of CP) for (const t of ['typ', 'deep']) {
    cp[t + 'Base'] = estimateRecipeExpectedShotDamage(cp[t], { targetsInWave: cp.T }) * cp.S;
    cp[t + 'Hits'] = hitEvents(cp[t]) * cp.S;
}
function baseAt(d, t) {
    if (d <= CP[0].d) return CP[0][t + 'Base'];
    for (let i = 1; i < CP.length; i++) {
        const a = CP[i - 1], b = CP[i];
        if (d <= b.d) { const x = (d - a.d) / (b.d - a.d); return Math.exp(Math.log(a[t + 'Base']) * (1 - x) + Math.log(b[t + 'Base']) * x); }
    }
    return CP[CP.length - 1][t + 'Base'];
}
function hitsAt(d, t) {
    if (d <= CP[0].d) return CP[0][t + 'Hits'];
    for (let i = 1; i < CP.length; i++) {
        const a = CP[i - 1], b = CP[i];
        if (d <= b.d) { const x = (d - a.d) / (b.d - a.d); return Math.exp(Math.log(a[t + 'Hits']) * (1 - x) + Math.log(b[t + 'Hits']) * x); }
    }
    return CP[CP.length - 1][t + 'Hits'];
}

// ═════════════ 档位（= §B.8）：f 为各层「有效上限跨度」上的填充率 ═════════════
export const TIERS = {
    low:  { tau: 0, recipe: 'typ',  f: { pin: 0.20, cat: 0.20, rxn: 0.20, od: 0.00 }, m: 0 },
    typ:  { tau: 1, recipe: 'typ',  f: { pin: 0.45, cat: 0.45, rxn: 0.45, od: 0.45 }, m: 1 },
    deep: { tau: 3, recipe: 'deep', f: { pin: 0.80, cat: 0.80, rxn: 0.85, od: 0.75 }, m: 2 },
};
function tierU(f, d) { return Object.fromEntries(KEYS4.map(k => [k, 1 + f[k] * (effCap(k, d) - 1)])); }
function piNormal(d, U) { return KEYS4.reduce((a, k) => a * layerMult(k, d, U[k]), 1); }
function piFill(d, fill) { const f = { pin: fill, cat: fill, rxn: fill, od: fill }; return piNormal(d, tierU(f, d)); }

// ═════════════ H(d,τ)：分档节点表（τ0≡1；τi 用代表填充率标定 Boss 击杀回合目标） ═════════════
function bossKillTurns(d, bossHp, f, m, recipe) {
    const B = CBL.boss;
    const fo = typeof f === 'number' ? { pin: f, cat: f, rxn: f, od: f } : f;
    const U = { pin: 1 + fo.pin * (effCap('pin', d) - 1), cat: 1 + fo.cat * (effCap('cat', d) - 1),
        rxn: 1 + fo.rxn * (effCap('rxn', d) - 1), od: 1 + fo.od * (effCap('od', d) - 1) };
    const Tn = baseAt(d, recipe) * piNormal(d, U) * B.focus;
    const Mv = vulnMult(d, true, m);
    let hp = bossHp, thrMult = 1, progress = 0;
    for (let t = 1; t <= 80; t++) {
        const thr = B.breakRatio * bossHp * thrMult;
        let dealt;
        if (progress + Tn >= thr) {
            const x = Math.max(0, (thr - progress) / Tn);
            dealt = Tn * (x + (1 - x) * Mv);
            progress = 0; thrMult = Math.min(B.breakGrowthMax, thrMult * B.breakGrowth);
        } else { dealt = Tn; progress += Tn; }
        if (dealt >= hp) return t - 1 + hp / dealt;
        hp -= dealt;
    }
    return 80;
}
export const HP_KNOTS_DEPTHS = [5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100];
function solveHAt(d, ti) {
    if (d <= CBL.gateStartDepth) return 1;
    const T = CBL.buildTiers[ti];
    if (!T.targetTurns) return 1;
    const base = calcRoundBaseEnemyHp(d);
    // R2-E：目标回合不得慢于旧版（0.98×），否则下界构筑会比旧版更慢
    const legacyTurns = bossKillTurns(d, CBL.boss.mult * base, 0, 1, 'typ');
    const target = Math.min(T.targetTurns, 0.98 * legacyTurns);
    let lo = 1, hi = 400;
    if (bossKillTurns(d, CBL.boss.mult * base * lo, T.minFill, 1, 'typ') >= target) return 1;
    for (let i = 0; i < 60; i++) {
        const mid = Math.sqrt(lo * hi);
        if (bossKillTurns(d, CBL.boss.mult * base * mid, T.minFill, 1, 'typ') < target) lo = mid; else hi = mid;
    }
    return lo;
}
/** [d, H(τ0), H(τ1), H(τ2), H(τ3)] —— 先取累计最大保证阶梯单调，再各自钳到 Π(下界) 保证边界比值 ≥1 */
export const HP_KNOTS = HP_KNOTS_DEPTHS.map(d => {
    const h1 = solveHAt(d, 1);
    const h2 = Math.max(h1, solveHAt(d, 2));
    const h3 = Math.max(h2, solveHAt(d, 3));
    const capAtFloor = [1, 2, 3].map(ti => piFill(d, CBL.buildTiers[ti].minFill));
    return [d, 1, +Math.min(h1, capAtFloor[0]).toFixed(3), +Math.min(h2, capAtFloor[1]).toFixed(3), +Math.min(h3, capAtFloor[2]).toFixed(3)];
});
export function hpScale(d, tau = 3) {
    const dd = num(d, 1);
    const t = Math.max(0, Math.min(3, Math.floor(num(tau, 0))));
    if (dd <= CBL.gateStartDepth || t === 0) return 1;
    const col = t + 1;
    const K = HP_KNOTS;
    if (dd >= K[K.length - 1][0]) return K[K.length - 1][col];
    for (let i = 1; i < K.length; i++) {
        if (dd <= K[i][0]) { const x = (dd - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return Math.exp(Math.log(K[i - 1][col]) * (1 - x) + Math.log(K[i][col]) * x); }
    }
    return 1;
}
/** §B.2.5：填充率 → 目标构筑档（纯量化，无迟滞） */
export function tauTarget(fill) {
    const f = Math.max(0, Math.min(1, num(fill, 0)));
    for (let i = 0; i < CBL.buildTiers.length; i++) if (f < CBL.buildTiers[i].maxFill) return i;
    return CBL.buildTiers.length - 1;
}
/** §B.2.5：填充率 → 构筑档（量化 + 每波最多 1 档；降档需 3 波，本函数只做单步钳制） */
export function fillToTau(fill, prevTau = 0) {
    const t = Math.max(0, Math.min(3, Math.floor(num(prevTau, 0))));
    const want = tauTarget(fill);
    return Math.max(t - CBL.tierStepPerWave, Math.min(t + CBL.tierStepPerWave, want));
}
export function compoundRoundEnemyHp(d, tau = 3) {
    const dd = Math.max(1, Math.floor(num(d, 1)));
    return Math.max(1, Math.min(CBL.hpCeilAbs, Math.floor(calcRoundBaseEnemyHp(dd) * hpScale(dd, tau))));
}
// ═════════════ DECISION-1：Boss 血量倍数曲线 BM(d,τ)（按 B-3 行口径标定回合目标） ═════════════
const BOSS_CAL = {
    1: { f: { pin: 0.45, cat: 0.45, rxn: 0.45, od: 0.45 }, m: 1, recipe: 'typ' },
    2: { f: { pin: 0.625, cat: 0.625, rxn: 0.625, od: 0.625 }, m: 1, recipe: 'typ' },
    3: { f: { pin: 0.80, cat: 0.80, rxn: 0.85, od: 0.75 }, m: 2, recipe: 'deep' },
};
function solveBMAt(d, tau) {
    if (d <= CBL.gateStartDepth) return CBL.boss.mult;
    const C = BOSS_CAL[tau], target = CBL.boss.targets[tau], hp = compoundRoundEnemyHp(d, tau);
    let lo = 0.2, hi = 400;
    if (bossKillTurns(d, lo * hp, C.f, C.m, C.recipe) >= target) return lo;
    for (let i = 0; i < 80; i++) {
        const mid = Math.sqrt(lo * hi);
        if (bossKillTurns(d, mid * hp, C.f, C.m, C.recipe) < target) lo = mid; else hi = mid;
    }
    return lo;
}
/** [d, BM(τ0), BM(τ1), BM(τ2), BM(τ3)] */
export const BOSS_KNOTS = HP_KNOTS_DEPTHS.map(d => [d, +CBL.boss.mult.toFixed(3),
    +solveBMAt(d, 1).toFixed(3), +solveBMAt(d, 2).toFixed(3), +solveBMAt(d, 3).toFixed(3)]);
export function bossMult(d, tau = 3) {
    const dd = num(d, 1);
    const t = Math.max(0, Math.min(3, Math.floor(num(tau, 0))));
    if (t === 0) return CBL.boss.mult;
    const col = t + 1, K = BOSS_KNOTS;
    if (dd <= K[0][0]) return CBL.boss.mult;
    if (dd >= K[K.length - 1][0]) return K[K.length - 1][col];
    for (let i = 1; i < K.length; i++) {
        if (dd <= K[i][0]) { const x = (dd - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return Math.exp(Math.log(K[i - 1][col]) * (1 - x) + Math.log(K[i][col]) * x); }
    }
    return CBL.boss.mult;
}
export function bossHpAt(d, tau = 3) { return bossMult(d, tau) * compoundRoundEnemyHp(d, tau); }
export function clampHit(x, d, tau = 3) {
    const v = num(x, 0);
    return Math.round(Math.min(CBL.hitCeilAbs, CBL.hitCeilMult * compoundRoundEnemyHp(d, tau), Math.max(0, v)));
}
export function realRoundDamage(d, dealt, hitsPerTurn, bossFight, tau = 3) {
    const hp = compoundRoundEnemyHp(d, tau);
    const pool = CBL.field.N * CBL.field.hpPerEnemyAvg * hp + (bossFight ? bossMult(d, tau) * hp : 0);
    const absorbed = Math.min(dealt, pool);
    const kills = Math.min(CBL.field.N + (bossFight ? 1 : 0), absorbed / (CBL.field.hpPerEnemyAvg * hp));
    const avgHit = dealt / Math.max(1, hitsPerTurn);
    const overkill = kills * 0.5 * avgHit * (1 + CBL.overkill.spillRatio);
    return { pool, real: absorbed + Math.min(overkill, Math.max(0, dealt - absorbed)), kills };
}

// ═════════════ 输出 ═════════════
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(n < 100 ? 1 : 0));
console.log('H(d,τ) knots [d, τ0, τ1, τ2, τ3]:', JSON.stringify(HP_KNOTS));
console.log('BM(d,τ) knots [d, τ0, τ1, τ2, τ3]:', JSON.stringify(BOSS_KNOTS));
console.log('\n[表1] 检查点 × 档位（roundDamage = 一个玩家战斗阶段总伤害；破绽回合 = 本回合内触发破绽）');
console.log('d\ttier\tτ\tbase/turn\tPin\tCat\tRxn\tOD\tVuln\tΠnorm\tdealtNormal\tdealtBreak\tH\tHP_c\tkills/turn\tlegacyKills\tbossHP\tbossTurns\tpool\treal');
const rows = [];
for (const cp of CP) {
    for (const tier of ['low', 'typ', 'deep']) {
        const T = TIERS[tier], base = cp[T.recipe + 'Base'], U = tierU(T.f, cp.d);
        const ms = Object.fromEntries(KEYS4.map(k => [k, layerMult(k, cp.d, U[k])]));
        const pn = piNormal(cp.d, U), mv = cp.d >= 5 ? vulnMult(cp.d, true, T.m) : 1;
        const beta = tier === 'deep' ? 1 / cp.S : 0.5;
        const normal = base * pn, brk = normal * (beta + (1 - beta) * mv);
        const hp = compoundRoundEnemyHp(cp.d, T.tau), bossHp = bossMult(cp.d, T.tau) * hp;
        const kills = Math.min(normal / hp, CBL.field.N), legacyKills = Math.min(base / calcRoundBaseEnemyHp(cp.d), CBL.field.N);
        const bt = cp.d >= 5 ? bossKillTurns(cp.d, bossHp, T.f, T.m, T.recipe) : NaN;
        const rr = realRoundDamage(cp.d, cp.d >= 5 ? brk : normal, cp[T.recipe + 'Hits'], cp.d >= 5, T.tau);
        const r = { d: cp.d, tier, tau: T.tau, base, ms, mv, pn, normal, brk, H: hpScale(cp.d, T.tau), hp, kills, legacyKills, bossHp, bt, pool: rr.pool, real: rr.real };
        rows.push(r);
        console.log([cp.d, tier, T.tau, fmt(base), ...KEYS4.map(k => ms[k].toFixed(2)), mv.toFixed(2), pn.toFixed(2), fmt(normal), fmt(brk), r.H.toFixed(2), fmt(hp),
            kills.toFixed(1), legacyKills.toFixed(1), fmt(bossHp), Number.isFinite(bt) ? bt.toFixed(2) : '—', fmt(rr.pool), fmt(rr.real)].join('\t'));
    }
}

console.log('\n[表2] R6–R20 逐回合：普通回合伤害 / HP_c / 清场回合（场上 N=12、均值 1.4×HP_c、溢出效率 0.7） / Boss 击杀回合');
console.log('d\ttauTyp\tHP_c0\tHP_c1\tHP_c2\tHP_c3\ttypNormal\tdeepNormal\tτ(typ)\ttypClear\tdeepClear\tlegacyDeepClear\ttypBoss\tdeepBoss\tlowBoss');
const early = [];
for (let d = 6; d <= 20; d++) {
    const hp = [0, 1, 2, 3].map(t => compoundRoundEnemyHp(d, t));
    const tn = baseAt(d, 'typ') * piNormal(d, tierU(TIERS.typ.f, d));
    const dn = baseAt(d, 'deep') * piNormal(d, tierU(TIERS.deep.f, d));
    const legacyFieldHp = CBL.field.N * CBL.field.hpPerEnemyAvg * calcRoundBaseEnemyHp(d);
    const r = { d,
        tc: CBL.field.N * CBL.field.hpPerEnemyAvg * hp[1] / (tn * CBL.field.overkillEff),
        dc: CBL.field.N * CBL.field.hpPerEnemyAvg * hp[3] / (dn * CBL.field.overkillEff),
        ldc: legacyFieldHp / (baseAt(d, 'deep') * CBL.field.overkillEff),
        tb: bossKillTurns(d, bossMult(d, 1) * hp[1], TIERS.typ.f, TIERS.typ.m, 'typ'),
        db: bossKillTurns(d, bossMult(d, 3) * hp[3], TIERS.deep.f, TIERS.deep.m, 'deep'),
        lb: bossKillTurns(d, bossMult(d, 0) * hp[0], TIERS.low.f, TIERS.low.m, 'typ') };
    early.push(r);
    console.log([d, tauTarget(TIERS.typ.f.pin), ...hp, fmt(tn), fmt(dn), tauTarget(TIERS.typ.f.pin),
        r.tc.toFixed(2), r.dc.toFixed(2), r.ldc.toFixed(2), r.tb.toFixed(2), r.db.toFixed(2), r.lb.toFixed(2)].join('\t'));
}

console.log('\n[表3] 逐层有效上限（ramp cap / 上游 Upc / 有效）+ 四档血量');
for (const d of [1, 5, 6, 10, 15, 20, 30, 40, 60, 80, 100, 150, 300]) {
    console.log(d, 's=' + depthRamp(d).toFixed(3),
        KEYS4.map(k => `${k}:${layerCap(k, d).toFixed(2)}/${upc(k, d).toFixed(2)}→${effCap(k, d).toFixed(2)}`).join(' '),
        'vulnCap=' + layerCap('vuln', d).toFixed(2),
        'H=' + [0, 1, 2, 3].map(t => hpScale(d, t).toFixed(2)).join('/'),
        'HP_c=' + [0, 1, 2, 3].map(t => compoundRoundEnemyHp(d, t)).join('/'));
}

// ═════════════ R2-A 守门：填充率全扫描（f∈[0,1] 步长 0.01），R6–R40 ═════════════
console.log('\n[表5] R2-E 守门：min over f∈[0,1] of Π(f)/H(d,τ(f)) 相对旧版。τ 边界 0.25/0.50/0.75（H 只在下界标定）');
console.log('d\tworstRatio\tatFill\tτ\tH\tΠ(f)\tboundaryRatios(τ1/τ2/τ3)\tboundaryTurns(旧)')
const guard = [];
for (let d = 6; d <= 100; d++) {
    let worst = Infinity, wf = 0, wt = 0;
    for (let i = 0; i <= 400; i++) {
        const f = i / 400, t = tauTarget(f);
        const ratio = piFill(d, f) / hpScale(d, t);
        if (ratio < worst) { worst = ratio; wf = f; wt = t; }
    }
    const bR = [1, 2, 3].map(ti => piFill(d, CBL.buildTiers[ti].minFill) / hpScale(d, ti));
    const g = { d, worst, wf, wt, boundary: bR };
    guard.push(g);
    if (d <= 40 || d % 10 === 0) console.log([d, worst.toFixed(3), wf.toFixed(3), wt,
        hpScale(d, wt).toFixed(2), piFill(d, wf).toFixed(2), bR.map(x => x.toFixed(2)).join('/'),
        (14.17 / Math.min(12, baseAt(d, 'typ') / calcRoundBaseEnemyHp(d))).toFixed(2)].join('\t'));
}
const worstAll = guard.reduce((a, b) => (b.worst < a.worst ? b : a));
const boundaryMin = Math.min(...guard.flatMap(g => g.boundary));

// ═════════════ R2-B 生产端核算 ═════════════
const REFINE_ELEMENTS = ['pyro', 'cryo', 'lightning', 'venom'];
function elementsOf(r) { return REFINE_ELEMENTS.filter(e => Number(r[e]) > 0); }
function reactionIdsFor(r) {
    const el = new Set(elementsOf(r)), ids = [];
    const PAIRS = [['pyro', 'cryo', 'thermal_shock'], ['cryo', 'lightning', 'superconduct'], ['pyro', 'venom', 'combustion'],
        ['lightning', 'venom', 'electro_corrosion'], ['pyro', 'lightning', 'overload_arc'], ['cryo', 'venom', 'frost_blight']];
    for (const [a, b, id] of PAIRS) if (el.has(a) && el.has(b)) ids.push(id);
    if (el.size >= 3) ids.push('elemental_fusion');
    const first = elementsOf(r)[0];
    if (first) ids.push('infusion_' + first);
    return ids;
}
function crystalEnemies(d) { return Math.max(1, CBL.crystal.liveCap(d)); }
console.log('\n[表6] R2-F 生产端核算：每层「τ 需要的 U」vs「生产端上限」+ rxn/od 可达 + 拦截成本后的净 roundDamage');
console.log('d\ttier\telem\trxnIds\trxnSpanNeed\tpinNeed/p95\tcatNeed/ref\tlive\tshots\todEvents\tskillInt\tammoInt\tforfeit\tnetRoundDamage\tOK');
const producer = [];
const IC = CBL.crystal.intercept;
for (const cp of CP) {
    if (cp.d < 6) continue;
    const S = cp.S;
    for (const tier of ['low', 'typ', 'deep']) {
        const T = TIERS[tier], U = tierU(T.f, cp.d);
        const ids = reactionIdsFor(cp[T.recipe]).length;
        const rxnSpanNeed = Math.ceil((U.rxn - 1) / L.rxn.perStep);
        const live = crystalEnemies(cp.d);
        const shots = Math.floor(live * CBL.crystal.shotsPerEnemyPerWave);
        const odEvents = Math.max(0, Math.ceil((U.od - 1) / L.od.perResonance));
        const skillInt = Math.min(IC.skillPerTurn, Math.ceil(odEvents / IC.skillRatio));
        const ammoInt = Math.max(0, Math.ceil((odEvents - IC.pinBank - skillInt * IC.skillRatio) / IC.ammoRatio));
        const forfeit = S > 0 ? ammoInt / S : 0;
        const base = cp[T.recipe + 'Base'], pn = piNormal(cp.d, U);
        const beta = tier === 'deep' ? 1 / S : 0.5;
        const mv = vulnMult(cp.d, true, T.m);
        const dealt = base * pn * (beta + (1 - beta) * mv);
        const avgHit = dealt / Math.max(1, cp[T.recipe + 'Hits']);
        const hp = compoundRoundEnemyHp(cp.d, T.tau);
        const net = dealt * (1 - forfeit) + ammoInt * (IC.shardXCoeff * hp + IC.shardPCoeff * avgHit);
        const ok = rxnSpanNeed <= ids && U.pin <= pinUpc(cp.d) + 1e-9 && U.cat <= catUpc(cp.d) + 1e-9
            && ammoInt + skillInt <= shots && ammoInt <= Math.ceil(S / 3) && odEvents <= L.od.resonanceCap;
        producer.push({ d: cp.d, tier, ok, rxnSpanNeed, ids, pinNeed: U.pin, catNeed: U.cat, odEvents, ammoInt, skillInt, shots, forfeit, net });
        if (cp.d >= 30 || tier !== 'low') console.log([cp.d, tier, elementsOf(cp[T.recipe]).join('+'), ids, rxnSpanNeed,
            `${U.pin.toFixed(2)}/${pinUpc(cp.d).toFixed(2)}`, `${U.cat.toFixed(2)}/${catUpc(cp.d).toFixed(2)}`,
            live, shots, odEvents, skillInt, ammoInt, (forfeit * 100).toFixed(0) + '%', fmt(net), ok ? 'OK' : 'FAIL'].join('\t'));
    }
}

// ═════════════ 10,000 局种子化蒙特卡洛 ═════════════
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261207);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const MC_N = 10000, mc = {};
for (const tier of ['typ', 'deep']) {
    mc[tier] = {};
    for (const cp of CP) {
        const arr = [];
        for (let i = 0; i < MC_N; i++) {
            const fm = TIERS[tier].f;
            const f = Object.fromEntries(KEYS4.map(k => [k, clamp01(fm[k] + (R() - 0.5) * 0.30)]));
            const U = tierU(f, cp.d);
            const base = cp[TIERS[tier].recipe + 'Base'] * (0.85 + 0.30 * R());
            const m = Math.min(2, Math.max(0, TIERS[tier].m + (R() < 0.3 ? -1 : 0)));
            const exposedShare = cp.d >= 5 ? (tier === 'deep' ? 1 - 1 / cp.S : 0.5) * (R() < 0.85 ? 1 : 0) : 0;
            const normal = base * piNormal(cp.d, U);
            const dealt = normal * ((1 - exposedShare) + exposedShare * (cp.d >= 5 ? vulnMult(cp.d, true, m) : 1));
            const turn = realRoundDamage(cp.d, dealt, cp[TIERS[tier].recipe + 'Hits'], cp.d >= 5, TIERS[tier].tau).real;
            if (!Number.isFinite(turn) || turn < 0) throw new Error('MC non-finite');
            arr.push(turn);
        }
        arr.sort((a, b) => a - b);
        const q = (p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
        mc[tier][cp.d] = { p10: q(0.10), p50: q(0.50), p90: q(0.90), p1m: arr.filter(x => x >= 1e6).length / arr.length };
    }
}
console.log('\n[表4] 蒙特卡洛 10,000 局 / 检查点（Boss 战首回合真实 roundDamage；含 15% 未破绽回合）');
console.log('tier\td\tP10\tP50\tP90\tP(≥1M)');
for (const tier of ['typ', 'deep']) for (const cp of CP) { const s = mc[tier][cp.d]; console.log([tier, cp.d, fmt(s.p10), fmt(s.p50), fmt(s.p90), (s.p1m * 100).toFixed(1) + '%'].join('\t')); }

let crossDealt = null, crossReal = null, crossTyp = null;
for (let d = 6; d <= 150; d++) {
    const S = d < 15 ? 3 : d < 30 ? 4 : d < 60 ? 5 : 6;
    const normal = baseAt(d, 'deep') * piNormal(d, tierU(TIERS.deep.f, d));
    const brk = normal * (1 / S + (1 - 1 / S) * vulnMult(d, true, 2));
    const real = realRoundDamage(d, brk, hitsAt(d, 'deep'), true, 3).real;
    const tn = baseAt(d, 'typ') * piNormal(d, tierU(TIERS.typ.f, d));
    const treal = realRoundDamage(d, tn * (0.5 + 0.5 * vulnMult(d, true, 1)), hitsAt(d, 'typ'), true, 1).real;
    if (crossDealt === null && brk >= 1e6) crossDealt = d;
    if (crossReal === null && real >= 1e6) crossReal = d;
    if (crossTyp === null && treal >= 1e6) crossTyp = d;
}
console.log(`\ndeep 档 Boss 战首回合：输出（飘字合计）首次 ≥1M @R${crossDealt}；真实 roundDamage 首次 ≥1M @R${crossReal}；typ 档真实首次 ≥1M @R${crossTyp ?? '>150'}`);

// ═════════════ 断言（落地迁入 tests/validate_v154_compound_burst.mjs） ═════════════
const fail = (m) => { throw new Error(m); };
const bad = [NaN, Infinity, -Infinity, -5, 0, 1e308, undefined, null, '12', {}];
for (const v of bad) {
    for (const ex of [false, true]) { const x = compoundTotal(v, { pin: v, cat: v, rxn: v, od: v }, ex, v); if (!Number.isFinite(x) || x < 1) fail('unsafe compoundTotal ' + String(v)); }
    for (const t of [0, 1, 2, 3, v]) if (!Number.isFinite(hpScale(v, t)) || hpScale(v, t) < 1) fail('unsafe hpScale ' + String(v));
    const h = clampHit(v, 60, 3); if (!Number.isFinite(h) || h < 0) fail('unsafe clampHit ' + String(v));
    for (const p of [0, 1, 3, v]) if (!Number.isFinite(fillToTau(v, p))) fail('unsafe fillToTau ' + String(v));
    if (!Number.isFinite(tauTarget(v))) fail('unsafe tauTarget ' + String(v));
}
for (let d = 1; d <= 300; d++) {
    for (const k of [...KEYS4, 'vuln']) {
        if (layerCap(k, d + 1) < layerCap(k, d) - 1e-12) fail('cap non-monotonic ' + k + '@' + d);
        if (d <= 5 && k !== 'vuln' && layerCap(k, d) !== 1) fail('early creep ' + k + '@' + d);
    }
    for (const k of KEYS4) if (effCap(k, d) > upc(k, d) + 1e-12) fail('effCap exceeds producer cap ' + k + '@' + d);
    for (const t of [0, 1, 2, 3]) if (compoundRoundEnemyHp(d + 1, t) < compoundRoundEnemyHp(d, t)) fail('HP_c non-monotonic τ' + t + '@' + d);
    if (hpScale(d, 0) !== 1) fail('τ0 HP must stay legacy @' + d);
    if (compoundRoundEnemyHp(d, 0) !== calcRoundBaseEnemyHp(d)) fail('τ0 HP_c != legacy @' + d);
    if (d <= 5 && compoundRoundEnemyHp(d, 3) !== calcRoundBaseEnemyHp(d)) fail('HP_c != legacy @' + d);
    if (d <= 4 && compoundTotal(d, { pin: 99, cat: 99, rxn: 99, od: 99 }, false) !== 1) fail('R1–R4 Π != 1');
    for (const t of [1, 2]) if (hpScale(d, t) > hpScale(d, t + 1) + 1e-12) fail('H ladder not increasing at τ' + t + '@' + d);
}
if (vulnMult(5, true, 2) !== 1.35) fail('R5 exposed must stay legacy 1.35');
// R2-A：τ0 恒等旧版；填充率全扫描最差 ≥0.55× 旧版（R6–R40）
for (const g of guard) {
    if (!(g.worst >= 0.95)) fail(`R2-E worst build ${g.worst.toFixed(3)}× legacy @R${g.d} at fill ${g.wf}`);
    for (let i = 0; i < 3; i++) if (!(g.boundary[i] >= 0.999)) fail(`R2-E boundary τ${i + 1} ratio ${g.boundary[i].toFixed(3)} < 1 @R${g.d}`);
}
// R2-B/R2-F：生产端可达 + 拦截成本后的净伤害
for (const p of producer) if (!p.ok) fail(`producer unreachable @R${p.d}/${p.tier}: rxn ${p.rxnSpanNeed}/${p.ids} pin ${p.pinNeed.toFixed(2)} cat ${p.catNeed.toFixed(2)} ammoInt ${p.ammoInt}/${p.shots} odEvents ${p.odEvents}`);
const netAt = (d, t) => (producer.find(p => p.d === d && p.tier === t) || {}).net;
if (!(netAt(100, 'deep') >= 1e6)) fail('R2-F net@R100 deep after interception must be ≥ 1M, got ' + fmt(netAt(100, 'deep')));
if (!(netAt(60, 'deep') >= 6e5)) fail('R2-F net@R60 deep after interception must be ≥ 600k, got ' + fmt(netAt(60, 'deep')));
for (const p of producer) if (p.tier === 'deep' && p.d >= 30 && p.ammoInt > 2) fail(`R2-F ammo intercept too high @R${p.d}: ${p.ammoInt} of ${p.shots}`);
const get = (d, t) => rows.find(r => r.d === d && r.tier === t);
for (const t of ['low', 'typ', 'deep']) {
    if (get(1, t).normal !== get(1, t).base || get(5, t).normal !== get(5, t).base) fail('R1/R5 normal must equal legacy (' + t + ')');
    if (!(get(1, t).normal >= 10 && get(5, t).brk <= 300)) fail('R1–R5 band violated (' + t + ')');
    if (!(get(15, t).brk <= 30000)) fail('R15 ceiling 30k (' + t + ')');
}
for (const t of ['typ', 'deep']) if (!(get(15, t).normal >= 1000)) fail('R15 floor 1k (' + t + ')');
if (!(get(100, 'deep').real >= 1e6)) fail('R100 deep boss-T1 real roundDamage must be ≥ 1M');
if (!(mc.deep[100].p1m >= 0.5)) fail('MC: deep R100 P(real ≥1M) must be ≥ 0.5');
if (!(crossReal !== null && crossReal >= 40 && crossReal <= 100)) fail('deep real 1M crossing must lie in R40–R100, got ' + crossReal);
if (!(get(60, 'deep').real >= 6e5)) fail('R60 deep real roundDamage must be ≥ 600k');
// DECISION-1：R40–R100 的 Boss 回合区间（Boss 血量倍数曲线 BM 只加 Boss 血量）
for (const d of [40, 50, 60, 80, 100]) {
    const ty = bossKillTurns(d, bossHpAt(d, 1), TIERS.typ.f, TIERS.typ.m, 'typ');
    const de = bossKillTurns(d, bossHpAt(d, 3), TIERS.deep.f, TIERS.deep.m, 'deep');
    if (!(ty >= 2.5 && ty <= 3.5)) fail(`DECISION-1 typ boss ${ty.toFixed(2)} not in [2.5,3.5] @R${d}`);
    if (!(de >= 1.5 && de <= 2.5)) fail(`DECISION-1 deep boss ${de.toFixed(2)} not in [1.5,2.5] @R${d}`);
}
for (const d of [1, 2, 3, 4, 5]) if (bossMult(d, 3) !== CBL.boss.mult) fail('BM must be 8.5 for R1–R5 @' + d);
for (const r of early) if (!(r.dc >= 1.0)) fail('deep one-turn field clear @R' + r.d + ' clearTurns=' + r.dc.toFixed(2));
console.log('\nASSERT OK: 安全(NaN/±Inf/负/0/1e308/str/obj)；cap 单调且 R1–R5≡1、有效上限≤01/02 硬上限；H 四档阶梯单调、τ0 全程≡旧版；' +
    'R5 暴露≡1.35；R1–R5∈[10,300]；R15∈[1k,30k]；R2-E 填充率全扫 [6,100] 最差 ' + worstAll.worst.toFixed(3) + '× 旧版 @R' + worstAll.d + '(fill ' + worstAll.wf + ') ≥0.95，边界最小值 ' + boundaryMin.toFixed(3) + ' ≥1；' +
    'R2-B 生产端逐档可达；R2-F 拦截成本净额：R100 deep ' + fmt(netAt(100, 'deep')) + ' ≥1M、R60 deep ' + fmt(netAt(60, 'deep')) + ' ≥600k、耗弹 ≤2；' +
    'deep 真实 1M 过线于 R' + crossReal + '、MC deep R100 P(≥1M)≥50%；DECISION-1 R40–R100 typBoss∈[2.5,3.5]/deepBoss∈[1.5,2.5]、BM(d≤5)=8.5；deep Boss 击杀回合≤3；R6–R20 deep 清场≥1 回合');
