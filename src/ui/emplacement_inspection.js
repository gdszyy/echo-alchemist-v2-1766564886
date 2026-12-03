import { readEmplacement, shotDescription } from '../combat/emplacement_load.js';

export function openLoadInspection(game) {
    if (game.phase !== 'combat' || document.getElementById('emplacement-inspection')) return;
    const source = document.activeElement;
    const state = readEmplacement(game);
    const dialog = document.createElement('dialog');
    dialog.id = 'emplacement-inspection';
    dialog.setAttribute('aria-labelledby','emplacement-title');
    function add(tag, text, parent = dialog) {
        const node = document.createElement(tag);
        node.textContent = text;
        parent.append(node);
        return node;
    }
    add('h2','炮膛').id = 'emplacement-title';
    for (const [title, shot] of [[state.state, state.current], ['下一次发射', state.next]]) {
        add('h3',title);
        add('p',shot ? shotDescription(shot) : '空');
    }
    add('small','伤害刻度显示配方基础值。出膛时计入当前遗物和词条，命中时再结算目标防御、克制与暴击。');
    const nav = add('div','');
    const close = add('button','返回战斗',nav);
    close.type = 'button';
    close.autofocus = true;
    close.addEventListener('click',()=>dialog.close());
    const tools = [['伤害分析', '#damage-stats-btn'], ['技能装配','#skill-editor-open-btn']];
    let destination = null;
    for (const [name,selector] of tools) {
        const target=document.querySelector(selector);
        if (!target || target.style.display === 'none') continue;
        const btn=add('button',name,nav);
        btn.type='button';
        btn.addEventListener('click',()=>{destination=target;dialog.close();});
    }
    const token = game.sys_acquirePauseLease('emplacement-inspection');
    dialog.addEventListener('close',()=>{
        dialog.remove();
        game.sys_releasePauseLease(token);
        if (source?.isConnected) source.focus({preventScroll:true});
        destination?.click();
    }, {once:true});
    document.body.append(dialog);
    dialog.showModal();
}
