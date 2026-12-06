import { getAmmoFusionContext } from '../ammo_fusion.js';
import { closePlinkoFusion, openPlinkoFusion } from './plinko_fusion_ui.js';

export function closeAmmoFusion(game) {
    closePlinkoFusion(game);
}

export function openAmmoFusion(game, invoker, options = {}) {
    return openPlinkoFusion(game, invoker, options);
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
        button.textContent = context.reason || '🎰 倍率熔炉合成';
        button.disabled = !!context.reason;
        button.onclick = () => openAmmoFusion(game, button);
    }
    header.classList.add('ammo-fusion-row');
    header.append(button);
}
