import { readEnemyHealing, formatHealingAmount } from '../combat/enemy_healing.js';

const causes = { regen: '自身再生', healer: '治愈', frostSeam: '霜缝', digest: '吞食回复', orbit: '附环回复', echoRegen: '回响再生', echoHealer: '回响治愈' };

function hasDeparted(actor) {
    if (!actor.entity) return false; // Old saves with no recorded actor are not a known departed actor.
    const entity = actor.entity.deref();
    return !entity || !entity.active || entity.isDead || entity.hp <= 0;
}

export function updateEnemyHealingDetails(enemy, game) {
    const hp = document.getElementById('info-hp');
    if (!hp) return;
    let node = document.getElementById('info-healing');
    if (!node) {
        node = document.createElement('div');
        node.id = 'info-healing';
        node.style.cssText = 'font-size:12px;font-weight:400;line-height:1.5;color:inherit;margin-top:4px;white-space:normal;overflow-wrap:anywhere';
        hp.parentElement.after(node);
    }
    const entry = readEnemyHealing(enemy, game);
    const key = `${entry.epoch}:${entry.revision}:${entry.receivedBatch?.round}:${entry.sentBatch?.round}`;
    const departed = entry.received.concat(entry.sent).map(item => hasDeparted(item.actor) ? '1' : '0').join('');
    if (node._enemy === enemy && node.dataset.revision === key + departed) return;
    node._enemy = enemy;
    node.dataset.revision = key + departed;
    node.replaceChildren();
    const line = text => { const p = document.createElement('div'); p.textContent = text; node.append(p); };
    if (entry.received.length) {
        line(`第 ${entry.receivedBatch.round} 回合 · 最近受疗`);
        for (const item of entry.received) {
            const self = item.last.source.id === item.last.target.id;
            const label = item.actor.label + (hasDeparted(item.actor) ? '（已离场）' : '');
            line(`${self ? (causes[item.kind] || '自身回复') : label + ' · ' + (causes[item.kind] || '回复')} +${formatHealingAmount(item.amount)}`);
        }
    }
    if (entry.sent.some(item => item.last.source.id !== item.last.target.id)) {
        line(`第 ${entry.sentBatch.round} 回合 · 最近施疗`);
        for (const item of entry.sent.filter(item => item.last.source.id !== item.last.target.id))
            line(`${item.actor.label} +${formatHealingAmount(item.amount)}`);
        line('下发可先瞄准此治疗者，阻止后续治愈。');
    }
    node.hidden = !node.childNodes.length;
}
