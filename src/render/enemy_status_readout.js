/** Read-only mirror of phase_enemy_processTurn's venom tick and the DoT modifiers in Enemy.takeDamage. */
import { CONFIG } from '../config.js';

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
    const stacks = Math.max(0, Number(enemy.venomStacks) || 0);
    if (!stacks) return null;
    if (enemy.temp <= -80) return { amount: 0, paused: true, stacks };
    const cfg = CONFIG.mechanics?.venom || {};
    const linear = Math.max(0, Math.floor(cfg.linearStacks ?? 30));
    const effective = typeof game?.phase_calcVenomEffectiveStacks === 'function'
        ? game.phase_calcVenomEffectiveStacks(stacks)
        : Math.floor(stacks) <= linear ? Math.floor(stacks) : linear + Math.sqrt(Math.floor(stacks) - linear) * Math.max(0, cfg.overflowSqrtScale ?? 6);
    const venom = game?.activeElementResonances?.venom?.params;
    const base = effective * (cfg.dotPerStack || .8) * (venom?.dotMultiplier || 1);
    let amount = base * (enemy.temp >= 100 ? 2 : 1);
    if (enemy._wasFrozenLastTurn === true || enemy.isFrozenCurrentTurn === true) {
        const cryo = game?.activeElementResonances?.cryo?.params;
        amount += base * (cfg.thawExtraTickMultiplier ?? 1) * (1 + (cryo?.frozenPhysDmgBonus || 0));
    }
    if (venom?.ignoreShield && enemy.affixes?.includes('shield')) amount *= 2;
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
