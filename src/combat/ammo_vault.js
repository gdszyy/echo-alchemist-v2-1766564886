/**
 * src/combat/ammo_vault.js — [v11.0-M2] 持久化弹药库存系统与 375×667 移动端弹药管理页
 *
 * 设计要点：
 *  1) 换下来的旧子弹或多余炼成弹药全部自动存入 `game.ammoVault`（上限 18 枚），绝不消失；
 *  2) 出战弹匣固定 3 槽，库存可随时与任意出战槽 1 键互换，或直接作为副弹送入「炼金倍率熔炉」；
 *  3) 遵循 G3/G4/G5 门禁：挂载 document.body、阻断全套指针冒泡、getAmmoTokenCanvas() 渲染零破图。
 */
import { workshopCloneRecipes } from '../workshop_flow.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { buildBulletCardModel } from '../ui/bullet_card.js';
import { showToast } from '../utils/math_utils.js';

export const MAX_AMMO_VAULT_SIZE = 18;

export function ensureAmmoVault(game) {
    if (!game) return [];
    if (!Array.isArray(game.ammoVault)) game.ammoVault = [];
    return game.ammoVault;
}

function isStorableRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return false;
    if (recipe._workshopCarry) return false;
    return Number(recipe.damage) > 0 || Number(recipe.bounce) > 0 || Number(recipe.pierce) > 0
        || Number(recipe.pyro) > 0 || Number(recipe.cryo) > 0 || Number(recipe.lightning) > 0
        || Number(recipe.venom) > 0 || Number(recipe.scatter) > 0 || Number(recipe.laser) > 0
        || !!recipe.isLaser;
}

/**
 * 将换下或未上阵的子弹存入持久化弹药库存
 */
export function storeBulletsInVault(game, recipes = [], { silent = false } = {}) {
    if (!game) return 0;
    const vault = ensureAmmoVault(game);
    const list = Array.isArray(recipes) ? recipes : [recipes];
    const cloned = workshopCloneRecipes(list.filter(isStorableRecipe));
    let added = 0;
    for (const r of cloned) {
        delete r._workshopCarry;
        delete r._marbleIndex;
        vault.unshift(r);
        added += 1;
    }
    if (vault.length > MAX_AMMO_VAULT_SIZE) {
        vault.length = MAX_AMMO_VAULT_SIZE;
    }
    if (added > 0 && !silent) {
        showToast(`📦 ${added} 枚换下子弹已存入弹药库存（共 ${vault.length} 枚）`);
    }
    return added;
}

export function removeVaultBullet(game, vaultIndex) {
    const vault = ensureAmmoVault(game);
    if (!Number.isInteger(vaultIndex) || vaultIndex < 0 || vaultIndex >= vault.length) return null;
    const [removed] = vault.splice(vaultIndex, 1);
    return removed || null;
}

function getActiveMagazineSlots(game) {
    const base = Array.isArray(game?.workshopRun?.baseMagazine) && game.workshopRun.baseMagazine.length > 0
        ? game.workshopRun.baseMagazine
        : (Array.isArray(game?.ammoQueue) ? game.ammoQueue.filter(r => r && !r._workshopCarry) : []);
    return base;
}

/**
 * 将出战弹匣指定槽位与弹药库存指定槽位互换
 */
export function swapMagazineWithVault(game, magIndex, vaultIndex) {
    if (!game) return false;
    const vault = ensureAmmoVault(game);
    const mag = getActiveMagazineSlots(game);
    if (!Number.isInteger(magIndex) || magIndex < 0 || magIndex >= mag.length) return false;
    if (!Number.isInteger(vaultIndex) || vaultIndex < 0 || vaultIndex >= vault.length) return false;

    const nextMag = workshopCloneRecipes(mag);
    const [fromMag] = workshopCloneRecipes([nextMag[magIndex]]);
    const [fromVault] = workshopCloneRecipes([vault[vaultIndex]]);
    nextMag[magIndex] = fromVault;
    vault[vaultIndex] = fromMag;

    const carry = Array.isArray(game.ammoQueue)
        ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
        : [];
    if (game.workshopRun) {
        game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
    }
    game.ammoQueue = [...carry, ...workshopCloneRecipes(nextMag)];
    game._chargedAmmoQueue = null;
    if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
    if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
    try { game.sys_saveRunState?.(); } catch { /* ignore */ }
    return true;
}

function spriteUrl(recipe, size = 24) {
    try {
        const c = getAmmoTokenCanvas(recipe, size);
        return typeof c?.toDataURL === 'function' ? c.toDataURL() : '';
    } catch {
        return '';
    }
}

/**
 * 打开 375×667 移动端原生弹药库管理弹窗（出战 3 槽 ↔ 弹药库存互换 / 一键进熔炉）
 */
export function openAmmoVaultModal(game, { onOpenFusion = null, onClose = null } = {}) {
    if (typeof document === 'undefined' || !game) return false;
    const existing = document.getElementById('ammo-vault-overlay');
    if (existing) existing.remove();

    let selectedMag = 0;
    const overlay = document.createElement('div');
    overlay.id = 'ammo-vault-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '弹药库管理');

    // G3 门禁：阻断全部指针/鼠标/触控事件穿透
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        overlay.addEventListener(evt, stopLeak, { passive: true });
    });

    const closeModal = () => {
        overlay.style.opacity = '0';
        overlay.style.transition = 'opacity 60ms ease';
        setTimeout(() => {
            overlay.remove();
            if (typeof onClose === 'function') onClose();
        }, 80);
    };

    const render = () => {
        const mag = getActiveMagazineSlots(game);
        const vault = ensureAmmoVault(game);
        if (selectedMag >= mag.length) selectedMag = Math.max(0, mag.length - 1);

        const magHtml = mag.map((r, i) => {
            const m = buildBulletCardModel(r, i);
            const url = spriteUrl(r, 24);
            const attrs = (m.traits || []).slice(0, 3).map(a => `<span style="color:${a.color || '#cbd5e1'};">${a.name}${a.value}</span>`).join(' ');
            return `
                <button type="button" class="av-slot-card ${selectedMag === i ? 'is-selected' : ''}" data-av-mag="${i}">
                    <div class="av-slot-head">
                        <span>出战 #${i + 1}</span>
                        ${m.tier > 0 ? `<span class="vbc-tier">★${m.tier}</span>` : ''}
                    </div>
                    <div class="av-slot-body">
                        <img src="${url}" alt="" class="pf-sprite-orb" />
                        <div class="av-slot-meta">
                            <div class="av-slot-name">${m.shapeLabel}</div>
                            <div class="av-slot-stat">${m.statsBadge}</div>
                        </div>
                    </div>
                    <div class="av-slot-attrs">${attrs || '<span style="color:#94a3b8;">纯净胚</span>'}</div>
                </button>
            `;
        }).join('');

        const vaultHtml = vault.length > 0
            ? vault.map((r, idx) => {
                const m = buildBulletCardModel(r, idx);
                const url = spriteUrl(r, 22);
                const attrs = (m.traits || []).slice(0, 3).map(a => `<span style="color:${a.color || '#cbd5e1'};">${a.name}${a.value}</span>`).join(' ');
                return `
                    <div class="av-vault-card">
                        <div class="av-slot-body">
                            <img src="${url}" alt="" class="pf-mag-sprite" />
                            <div class="av-slot-meta">
                                <div class="av-slot-name">${m.shapeLabel}${m.tier > 0 ? ` ★${m.tier}` : ''}</div>
                                <div class="av-slot-stat">${m.statsBadge} · ${attrs || '纯净'}</div>
                            </div>
                        </div>
                        <button type="button" class="av-swap-btn" data-av-swap="${idx}">⇄ 换入 #${selectedMag + 1}</button>
                    </div>
                `;
            }).join('')
            : '<div class="av-empty">当前库存为空 · 研磨换下的旧弹药都会自动保存于此，可用于随时换装或投入倍率熔炉合成</div>';

        const canOpenFusion = (mag.length + vault.length) >= 2 && typeof onOpenFusion === 'function';

        overlay.innerHTML = `
            <div class="av-shell">
                <div class="pf-topbar">
                    <div class="pf-title-group">
                        <div class="pf-title"><span>📦 弹药库管理</span><span class="pf-ev-badge">库存 ${vault.length}/${MAX_AMMO_VAULT_SIZE}</span></div>
                        <div class="pf-subtitle">先点选上方出战槽，再点击库存子弹即可无损互换</div>
                    </div>
                    <button type="button" class="pf-mini-btn" data-av-close>完成</button>
                </div>

                <div class="av-section-title">⚔️ 当前出战弹匣（点选要替换的槽位）</div>
                <div class="av-mag-grid">${magHtml}</div>

                <div class="av-section-title">🗃️ 弹药库存（换下不消失 · 优先用于倍率熔炉合成）</div>
                <div class="av-vault-list">${vaultHtml}</div>

                <div class="pf-footer-actions" style="display:flex;gap:8px;">
                    ${canOpenFusion ? '<button type="button" class="pf-btn-primary" data-av-fusion style="background:#f59e0b;color:#0f172a;border:2px solid #fde68a;">🎰 进入倍率熔炉合成</button>' : ''}
                    <button type="button" class="pf-mini-btn" data-av-close style="flex:0 0 84px;min-height:40px;">返回</button>
                </div>
            </div>
        `;

        overlay.querySelectorAll('[data-av-close]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeModal();
            });
        });
        overlay.querySelectorAll('[data-av-mag]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                selectedMag = Number(btn.dataset.avMag) || 0;
                render();
            });
        });
        overlay.querySelectorAll('[data-av-swap]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const vIdx = Number(btn.dataset.avSwap);
                if (swapMagazineWithVault(game, selectedMag, vIdx)) {
                    showToast(`⇄ 已与出战 #${selectedMag + 1} 互换弹药`);
                    render();
                }
            });
        });
        overlay.querySelector('[data-av-fusion]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            overlay.remove();
            onOpenFusion();
        });
    };

    document.body.appendChild(overlay);
    render();
    return true;
}
