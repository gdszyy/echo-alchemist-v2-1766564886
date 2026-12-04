import { confirmAmmoFusion, getAmmoFusionContext, previewAmmoFusion } from '../ammo_fusion.js';
import { readQueuedShot } from '../combat/emplacement_load.js';
import { getAmmoReadabilityProfile } from '../utils/ammo_readability.js';
import { workshopMarbleDisplay } from '../workshop_flow.js';

const sessions = new WeakMap();

function recipeSummary(recipe) {
    const view = getAmmoReadabilityProfile(recipe);
    const traits = view.entries.map(entry => entry.name + ' ' + entry.value);
    return [view.shapeLabel, '基础伤害 ' + view.damage, view.multicastCount > 1 && '连射 ' + view.multicastCount,
        ...traits].filter(Boolean).join(' · ');
}

function slotName(slot, index) {
    const shape = getAmmoReadabilityProfile(slot.recipe).shapeLabel;
    return '槽 ' + (index + 1) + ' · ' + (slot.oldIndex < 0 ? '新弹' : '旧弹') + ' · ' + shape;
}

function firstPair(game, context) {
    for (let primary = 0; primary < context.slots.length; primary++) {
        for (let donor = 0; donor < context.slots.length; donor++) {
            const preview = previewAmmoFusion(game, primary, donor);
            if (preview) return preview;
        }
    }
    return null;
}

export function closeAmmoFusion(game, restoreFocus = true) {
    const session = sessions.get(game);
    if (!session) return;
    sessions.delete(game);
    if (session.root.open) session.root.close();
    session.root.remove();
    if (session.pause != null) game.sys_releasePauseLease?.(session.pause);
    if (restoreFocus && session.invoker?.isConnected) session.invoker.focus({ preventScroll: true });
}

function renderPreview(game, session) {
    const { root, context } = session;
    const main = Number(root.querySelector('[data-fusion="primary"]').value);
    const donor = Number(root.querySelector('[data-fusion="donor"]').value);
    const proposed = previewAmmoFusion(game, main, donor);
    const preview = proposed?.owner === context.owner && proposed.signature === session.signature ? proposed : null;
    session.preview = preview;
    const set = (field, content) => { root.querySelector('[data-fusion="' + field + '"]').textContent = content; };
    set('primary-desc', recipeSummary(context.slots[main].recipe));
    set('donor-desc', recipeSummary(context.slots[donor].recipe));
    root.querySelector('[data-fusion="trial"]').disabled = !preview;
    root.querySelector('[data-fusion="confirm"]').disabled = !preview;
    if (!preview) {
        set('gain', '请选择两枚不同的可用子弹，副弹需有可转入的属性或伤害。');
        set('result', ''); set('chambers', '');
        root.querySelector('[data-fusion="carry-cost"]').hidden = true;
        return;
    }
    const { transfer, productIndex, issued } = preview;
    const effect = transfer.key === 'damage' ? '基础伤害' : workshopMarbleDisplay(transfer.key).attributeName;
    const shot = readQueuedShot(game, issued, productIndex, productIndex === 0);
    const spent = new Set([main, donor].map(index => context.slots[index].recipe._workshopOrigin.id));
    const carries = context.previouslyIssued.filter(recipe => recipe._workshopCarry && spent.has(recipe._workshopOrigin?.id));
    const carryCost = root.querySelector('[data-fusion="carry-cost"]');
    carryCost.hidden = !carries.length;
    carryCost.textContent = carries.length ? '本轮同时撤下清场留弹 · ' + carries.map(recipeSummary).join(' ／ ') : '';
    set('gain', '从副弹转入 ' + effect + ' +' + transfer.amount);
    set('result', recipeSummary(issued[productIndex]) + '。预计每发出膛 ' + shot.power + '，' + shot.burst + '。');
    const remaining = preview.slots.map((slot, index) => index === productIndex ? '合成弹'
        : getAmmoReadabilityProfile(slot.recipe).shapeLabel);
    set('chambers', context.slots.length + ' 槽 → ' + issued.length + ' 槽 · ' + remaining.join(' → '));
}

export function openAmmoFusion(game, invoker) {
    if (sessions.has(game) || game.isPaused || game.workshop_trialActive?.()) return false;
    const context = getAmmoFusionContext(game);
    if (!context || context.reason) return false;
    const initial = firstPair(game, context);
    if (!initial) return false;
    const root = document.createElement('dialog');
    root.className = 'ammo-fusion-sheet';
    root.setAttribute('aria-labelledby', 'ammo-fusion-title');
    root.innerHTML = `
        <header><h2 id="ammo-fusion-title">合成子弹</h2><button type="button" data-fusion="cancel">取消</button></header>
        <p>用两枚配方合成一枚。主弹保留原形态、伤害、属性和连射。</p>
        <div class="ammo-fusion-inputs">
            <label>主弹<select data-fusion="primary"></select><small data-fusion="primary-desc"></small></label>
            <label>副弹 · 将消耗<select data-fusion="donor"></select><small data-fusion="donor-desc"></small></label>
        </div>
        <section class="ammo-fusion-product" aria-live="polite">
            <strong data-fusion="gain"></strong><p data-fusion="result"></p><p data-fusion="chambers"></p>
        </section>
        <details><summary>继承规则与代价</summary>
            <p>火、冰、雷、毒取副弹层数最高的一项，取一半向上取整，最多 2 层。同层按上述顺序。四项皆空时改取一半基础伤害，最多 +3。副弹其余能力随材料消耗。</p>
            <p>原两枚配方退出弹匣，后续回合沿用合成结果。旧弹对应的清场留弹随之撤下。合成弹可射击和换装，无法再次合成或借磨。</p>
        </details>
        <p data-fusion="cost"></p><p data-fusion="carry-cost" hidden></p><p role="alert" data-fusion="error" hidden></p>
        <footer><button type="button" data-fusion="trial">试射合成前后</button><button type="button" data-fusion="confirm">确认合成</button></footer>`;
    const session = { root, context, invoker, preview: initial, signature: initial.signature };
    const alerts = root.querySelector('[data-fusion="error"]');
    const primary = root.querySelector('[data-fusion="primary"]');
    const material = root.querySelector('[data-fusion="donor"]');
    for (const select of [primary, material]) {
        context.slots.forEach((slot, index) => {
            const option = document.createElement('option');
            option.value = String(index);
            option.textContent = slotName(slot, index) + (slot.reason ? '（' + slot.reason + '）' : '');
            option.disabled = !!slot.reason;
            select.append(option);
        });
        select.value = String(select === primary ? initial.primary : initial.donor);
        select.addEventListener('change', () => {
            if (primary.value === material.value && session.preview) {
                const other = select === primary ? material : primary;
                other.value = String(select === primary ? session.preview.primary : session.preview.donor);
            }
            alerts.hidden = true;
            renderPreview(game, session);
        });
    }
    root.querySelector('[data-fusion="cost"]').textContent = '确认消耗两枚材料和 0 碎片。本次少装一枚，后续回合沿用，直至下次换装。'
        + (context.discarded ? '本次未选的 ' + context.discarded + ' 枚配方一并放弃。' : '');
    root.querySelector('[data-fusion="cancel"]').onclick = () => closeAmmoFusion(game);
    root.addEventListener('cancel', event => { event.preventDefault(); closeAmmoFusion(game); });
    root.querySelector('[data-fusion="trial"]').onclick = () => {
        if (session.preview) game.workshop_openTrial?.({
            recipes: session.preview.issued, oldRecipes: session.preview.before, fusion: true,
        });
    };
    root.querySelector('[data-fusion="confirm"]').onclick = () => {
        if (sessions.get(game) !== session || game.workshop_trialActive?.()) return;
        const result = confirmAmmoFusion(game, session.preview);
        if (result !== 'ok') {
            alerts.hidden = false;
            alerts.textContent = result === 'stale' ? '装填选择已变，请取消后重新选择。' : '未能保存合成，两枚材料均已保留。可以重试。';
            return;
        }
        closeAmmoFusion(game, false);
        if (context.comparing) game.ui_renderReplaceAmmoUI();
        else game.workshop_renderHud();
        const equip = document.querySelector(context.comparing ? '#confirm-selection-btn' : '#workshop-hud [data-workshop-action="emplace"]');
        equip?.focus({ preventScroll: true });
    };
    sessions.set(game, session);
    session.pause = game.sys_acquirePauseLease?.('ammo_fusion');
    document.body.append(root);
    renderPreview(game, session);
    root.showModal();
    primary.focus();
    return true;
}

export function mountAmmoFusionEntry(game, header) {
    const context = getAmmoFusionContext(game);
    if (!context) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ammo-fusion-entry';
    if (context.owner.ammoFusionSealed) {
        button.textContent = '试射待装弹匣';
        button.disabled = !context.slots.length;
        button.onclick = () => game.workshop_openTrial?.({ recipes: context.issued });
    } else {
        button.textContent = context.reason || '合成子弹';
        button.disabled = !!context.reason;
        button.onclick = () => openAmmoFusion(game, button);
    }
    header.classList.add('ammo-fusion-row');
    header.append(button);
}
