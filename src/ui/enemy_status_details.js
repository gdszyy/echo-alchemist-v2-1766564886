import { readEnemyVenomPerTurn } from '../render/enemy_status_readout.js';
import { BURN_TEMPERATURE, getTurnBurnDamage, isFurnaceBoss } from '../combat/turn_burn.js';

export function updateEnemyTemperatureDetails(enemy) {
    const bar = document.getElementById('info-temp-bar');
    const label = document.getElementById('info-temp-text');
    if (!bar || !label) return;
    const temperature = enemy.temp || 0;
    const width = Math.min(100, Math.abs(temperature)) / 2;
    bar.style.width = `${width}%`;
    bar.style.left = temperature < 0 ? `${50 - width}%` : '50%';
    bar.style.transformOrigin = temperature < 0 ? 'right' : 'left';
    bar.style.background = temperature < 0 ? '#06b6d4' : '#f97316';
    label.style.color = temperature < 0 ? '#67e8f9' : temperature > 0 ? '#fbbf24' : '#94a3b8';

    const display = `${temperature > 0 ? '+' : ''}${Number(temperature.toFixed(1))}°C`;
    let effect = temperature < 0 ? '过冷' : '稳定';
    if (temperature > 0) {
        if (isFurnaceBoss(enemy)) {
            effect = temperature >= BURN_TEMPERATURE ? '回合末转为温压' : '升至 100°C 可积累温压';
        } else if (temperature < BURN_TEMPERATURE) {
            effect = '升至 100°C 触发灼烧';
        } else {
            const damage = getTurnBurnDamage(temperature);
            effect = enemy.affixes?.includes('berserk')
                ? `首次灼烧 ${damage} 点（护盾前），降温后再结算`
                : `回合末灼烧 ${damage} 点（护盾前）`;
        }
    }
    label.textContent = `${display} · ${effect}`;
}

/** Same read-only tick estimate as the body label; details retain the exact HP value. */
export function updateEnemyPoisonDetails(enemy, game) {
    const hp = document.getElementById('info-hp');
    if (!hp) return;
    let line = document.getElementById('info-venom-tick');
    const venom = readEnemyVenomPerTurn(enemy, game);
    if (!line && !venom) return;
    if (!line) {
        line = document.createElement('p');line.id = 'info-venom-tick';
        line.style.cssText = 'font-size:12px;font-weight:400;color:#c1ea84;line-height:1.5;margin-top:4px';
        hp.parentElement.insertAdjacentElement('afterend', line);
    }
    line.hidden = !venom;
    if (!venom) return;
    const remaining = Math.max(0, Number(enemy.hp) || 0);
    const loss = Math.min(remaining, venom.amount);
    line.textContent = venom.paused
        ? `中毒 ${venom.stacks} 层 · 当前冻结，本回合毒伤 0；解冻后重新计算。`
        : `中毒 ${venom.stacks} 层 · 当前每回合毒伤 ${venom.amount}；最多扣除 ${loss} 点剩余生命。即时引毒伤害单独结算。`;
}
