import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';

function append(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    parent.append(node);
    return node;
}

function addShotCard(dialog, title, shot, current) {
    const card = append(dialog, 'section', '', current ? 'load-card current' : 'load-card');
    const header = append(card, 'header');
    append(header, 'h3', title);
    if (!shot) {
        append(header, 'span', '空膛', 'load-empty');
        return;
    }
    append(header, 'span', shot.name, 'load-type');
    const line = append(card, 'div', '', 'load-output');
    const token = getAmmoTokenCanvas(shot.projectile || shot.fired || shot.raw || {}, 28);
    const icon = append(line,'canvas','','load-token');
    icon.width = token.width;
    icon.height = token.height;
    icon.setAttribute('aria-hidden','true');
    icon.getContext('2d').drawImage(token,0,0);
    append(line, 'span', '出膛伤害');
    append(line, 'strong', String(shot.power));
    append(line, 'span', shot.burst, 'load-pattern');
    append(line, 'span', shot.hitLabel, 'load-pattern');
    const traits = append(card, 'div', '', 'load-traits');
    if (shot.scatterLabel) append(traits, 'span', shot.scatterLabel);
    for (const entry of shot.entries) {
        const chip = append(traits, 'span', entry.name + ' ' + entry.value + ' 层');
        chip.style.setProperty('--signal', entry.color);
    }
    if (!shot.entries.length) append(traits, 'span', '无元素');
    if (shot.payloads.length) append(traits, 'span', '内芯 ' + shot.payloads.length + ' 枚');
    if (shot.swordAttacks && !shot.fired._replaceWithSonSword) append(traits, 'span', '子剑最多 ' + shot.swordAttacks + ' 击');
}

export function openLoadInspection(game) {
    if (game.phase !== 'combat' || document.getElementById('emplacement-inspection')) return;
    const source = document.activeElement;
    const state = readEmplacement(game);
    const dialog = document.createElement('dialog');
    dialog.id = 'emplacement-inspection';
    dialog.setAttribute('aria-labelledby', 'emplacement-title');
    append(dialog, 'h2', '炮膛').id = 'emplacement-title';
    if (state.live) addShotCard(dialog, '飞行中', state.live, true);
    const currentTitle = state.state === '本发' ? '本发' : '本发 · ' + state.state;
    addShotCard(dialog, currentTitle, state.current, true);
    addShotCard(dialog, '下一次发射', state.next, false);
    if (state.current || state.next || state.live) {
        const details = append(dialog, 'details', '', 'load-formula');
        append(details, 'summary', '查看配方与伤害结算');
        for (const [label, shot] of [['飞行中', state.live], ['本发', state.current], ['下一次发射', state.next]]) {
            if (shot) append(details, 'p', label + ' · ' + shotDescription(shot));
        }
        append(details, 'p', '出膛伤害已计入遗物和词条。命中时再结算防御、克制与暴击。');
        if ([state.current,state.next,state.live].some(s => s?.maxHits && !s.fired._replaceWithSonSword)) {
            append(details,'p','主弹每次穿透或反弹都能再打一次。护盾、落空及离场会减少实际命中。爆破与元素的范围伤害另计。');
        }
    }
    const nav = append(dialog, 'nav');
    let destination = null;
    for (const [name, selector] of [['伤害分析', '#damage-stats-btn'], ['技能装配', '#skill-editor-open-btn']]) {
        const target = document.querySelector(selector);
        if (!target || target.style.display === 'none') continue;
        const button = append(nav, 'button', name);
        button.type = 'button';
        button.addEventListener('click', () => { destination = target; dialog.close(); });
    }
    const close = append(nav, 'button', '返回战斗', 'load-return');
    close.type = 'button';
    close.autofocus = true;
    close.addEventListener('click', () => dialog.close());
    const token = game.sys_acquirePauseLease('emplacement-inspection');
    dialog.addEventListener('close', () => {
        dialog.remove();
        game.sys_releasePauseLease(token);
        if (source?.isConnected) source.focus({ preventScroll: true });
        destination?.click();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
}
