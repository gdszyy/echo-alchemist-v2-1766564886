/** Read-only mirror of phase_enemy_processTurn's venom tick and the DoT modifiers in Enemy.takeDamage. */
import { CONFIG } from '../config.js';
import * as AttrScalingV2 from '../combat/attribute_scaling.js';

// [Ver 17.2] 毒层 → 毒伤本金 的斐波那契折算（契约 D），契约未就位时退化为恒等映射
function v172VenomLayersToDamage(layers) {
    const n = Math.max(0, Math.floor(Number(layers) || 0));
    if (n <= 0) return 0;
    try {
        if (typeof AttrScalingV2.calcVenomFibonacciDamage === 'function') {
            const dmg = Number(AttrScalingV2.calcVenomFibonacciDamage(n));
            if (Number.isFinite(dmg) && dmg > 0) return dmg;
        }
    } catch (err) { /* 降级 */ }
    return n;
}

export function battleNumber(value) {
    const safe = Math.max(0, Number(value) || 0);
    if (safe === 0) return { text: '0', intPart: '0', decPart: '', approximate: false };
    // [v10.2] 血量最多保留 1 位小数，且整数/近似整数不显示小数；活体极小残血下限 0.1
    const rounded1 = Math.round(safe * 10) / 10;
    const displayVal = rounded1 <= 0 ? 0.1 : rounded1;
    const tenths = Math.round(displayVal * 10);
    const whole = Math.floor(tenths / 10);
    const frac = tenths % 10;
    if (frac === 0) {
        const str = String(whole);
        return { text: str, intPart: str, decPart: '', approximate: false };
    }
    const intPart = String(whole);
    const decPart = `.${frac}`;
    return { text: `${intPart}${decPart}`, intPart, decPart, approximate: false };
}

export function readEnemyVenomPerTurn(enemy, game) {
    // [Ver 17.2] 以「毒伤本金 venomDamage」为权威计量（命中时已按斐波那契折算），
    // 与 phase_enemy_processTurn 的结算口径完全一致；venomStacks 仅作兼容镜像。
    let principal = Math.max(0, Number(enemy.venomDamage) || 0);
    if (!(principal > 0)) principal = v172VenomLayersToDamage(enemy.venomStacks || 0);
    if (!(principal > 0)) return null;
    const stacks = Math.max(0, Math.round(Number(enemy.venomStacks) || principal));
    if (enemy.temp <= -80) return { amount: 0, paused: true, stacks };
    const cfg = CONFIG.mechanics?.venom || {};
    const dotMultiplier = Math.max(1, Number(enemy._venomDotMultiplier) || 1);
    const baseTick = principal * dotMultiplier;
    let amount = baseTick * (enemy.temp >= 100 ? 2 : 1);
    if (enemy._wasFrozenLastTurn === true || enemy.isFrozenCurrentTurn === true) {
        // 解冻追加一跳：分阶强化/脆冰裂斩的冰冻增伤记录在敌人身上
        const frozenAmp = Math.max(0, Number(enemy._cryoFrozenDmgAmp) || 0);
        amount += baseTick * (cfg.thawExtraTickMultiplier ?? 1) * (1 + frozenAmp);
    }
    // 蚀脉瘟种 / 毒分阶 ignoreShield：对护盾敌人双倍
    if (enemy._venomIgnoreShield === true && enemy.affixes?.includes('shield')) amount *= 2;
    amount = amount > 0 ? Math.max(1, Math.ceil(amount)) : 0;
    // DoT bypasses shield/armour, but still receives these three actual takeDamage multipliers.
    if (enemy.type === 'boss' && enemy.bossType === 'mikro') {
        const boss = CONFIG.balance.bossConfigs.mikro;
        const linked = (game?.enemies || []).filter(e => e.active && (e.isClone || e.bossOwnerId === 'mikro'
            || e.bossMechanicTags?.includes('fissionLink'))).length;
        amount *= 1 - Math.min(linked * (boss?.cloneDamageReductionPerClone ?? .1), boss?.cloneDamageReductionMax ?? .5);
    }
    if (enemy.temp < 0) amount *= 1 + Math.abs(enemy.temp) * .005;
    if (enemy._frostPrisonAmp > 0 && (enemy.temp <= -100 || enemy.frozenTurns > 0)) amount *= 1 + enemy._frostPrisonAmp;
    return { amount, paused: false, stacks };
}

export function readEnemyStatus(enemy, game) {
    return { hp: Math.max(0, enemy.hp || 0), hpLabel: battleNumber(enemy.hp), venom: readEnemyVenomPerTurn(enemy, game) };
}
