import { readEnemyVenomPerTurn } from '../render/enemy_status_readout.js';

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
