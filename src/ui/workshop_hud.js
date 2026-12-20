/**
 * Inline workshop station for the gathering phase.
 *
 * The station is intentionally not a modal. It exposes one primary action,
 * keeps package provenance and fixed marble contents beside the board, and
 * turns settlement into a review step rather than an automatic phase change.
 */
import { MarbleDefinition } from '../entities.js';
import { CONFIG } from '../config.js';
import { getEffectiveSelectionReq } from '../game_phase.js';
import { STARTER_LOADOUTS, applyStarterLoadout } from '../data/starter_loadouts.js';
import { renderBulletPentagon, renderBulletCardHtml, renderAttrSvgIcon, openBulletAnatomyModal, getAttrMeta } from './bullet_card.js';
import { containsTranscendent } from '../data/stage_shop_catalog.js';
import { commitFragmentSpend, getExtraGrindPrice, SHOP_ALLOWED_ATTR_TYPES } from '../data/run_economy_config.js';
import { setWorkshopOrigin, workshopAllowsRegrind } from '../workshop_regrind.js';
import { workshop_regrind_system } from './workshop_regrind_runtime.js';
import { workshop_regrind_hud } from './workshop_regrind_hud.js';
import { workshop_presentation_system } from './workshop_presentation.js';
import { workshop_trial_system } from './workshop_trial.js';
import { closeAmmoFusion } from './ammo_fusion.js';
import { storeBulletsInVault } from '../combat/ammo_vault.js';
import { showToast } from '../utils/math_utils.js';
import { rollRelicGatedMarbles, openGachaDrawCeremony, getArcadeGachaCandidateCount } from './gacha_ceremony.js';
import { openBulletShowcaseCeremony } from './bullet_showcase.js';
import {
    DISCLOSURE_KEYS,
    shouldShowPinboardEdit,
    shouldShowRuneInfusion,
    triggerFeatureTip,
} from './progressive_disclosure.js';
import {
    WORKSHOP_MARBLE_COUNT,
    classifyGrindOutcome, applyMaterialEssenceToBullet, grindEssenceGains, reforgeMainBulletSlot, smeltBaseMarbleToEssence,
    workshopBuildActiveState,
    workshopCanDeferBoundary,
    workshopCloneRecipes,
    workshopDescribeRecipe,
    workshopGetUsableOldAmmo,
    workshopIsAwaitingThrow,
    workshopIsSettled,
    workshopMarbleDisplay,
    workshopNormalizePack,
    workshopNormalizePersistedState,
    workshopSourceLabel,
} from '../workshop_flow.js';

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function isEditableTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return !!target.closest('input, textarea, select, [contenteditable="true"], button, a[href]');
}

function clonePack(pack) {
    return pack && typeof pack === 'object' ? JSON.parse(JSON.stringify(pack)) : null;
}

function workshopEffectiveOldAmmo(game, state) {
    return workshopCloneRecipes(state.chargedRecipes.length > 0 ? state.chargedRecipes : workshopGetUsableOldAmmo(game));
}

function workshopPackageOwnership(state) {
    if (!state) return '';
    if (state.source === 'run_shop_purchase') {
        const price = Math.max(0, Number(CONFIG.gameplay?.runShopMixedMarblePackPrice) || 18);
        return `已付 ${price} 碎片 · 本局归属`;
    }
    return '本局所属 · 不扣碎片';
}

function workshopLaunchLabel(state, width) {
    const launchX = Number.isFinite(state?.launchX) ? state.launchX : width / 2;
    const ratio = width > 0 ? launchX / width : 0.5;
    if (ratio < 0.42) return '盘面左侧';
    if (ratio > 0.58) return '盘面右侧';
    return '盘面中线';
}

function runWithVariableMarbleCap(marbleCount, fn) {
    const gameplay = CONFIG?.gameplay;
    const baseCap = Math.max(1, Number(gameplay?.selectionReq) || 3);
    if (!gameplay || !Number.isInteger(marbleCount) || marbleCount <= baseCap) {
        return fn();
    }
    const prevReq = gameplay.selectionReq;
    gameplay.selectionReq = marbleCount;
    try {
        return fn();
    } finally {
        gameplay.selectionReq = prevReq;
    }
}

function scoreRecipeForAutoEquip(recipe) {
    if (!recipe || typeof recipe !== 'object') return -1;
    const dmg = Math.max(1, Number(recipe.damage) || 1);
    const mc = Math.max(0, Number(recipe.multicast) || 0);
    const elemSum = (Number(recipe.pyro) || 0)
        + (Number(recipe.cryo) || 0)
        + (Number(recipe.lightning) || 0)
        + (Number(recipe.venom) || 0);
    const trajSum = (Number(recipe.bounce) || 0)
        + (Number(recipe.pierce) || 0)
        + (Number(recipe.scatter) || 0);
    const specialBonus = (recipe.isLaser || Number(recipe.laser) > 0 ? 12 : 0)
        + (recipe.explosive ? 10 : 0)
        + (Number(recipe.flying_sword) > 0 || recipe.type === 'flying_sword' ? 14 : 0)
        + (Number(recipe.wind) > 0 ? 12 : 0)
        + (Number(recipe.overcharge) > 0 ? 8 : 0)
        + (Number(recipe.echo) > 0 ? 6 : 0)
        + (recipe.isMatryoshka ? 8 : 0)
        + (Number(recipe.rainbow) > 0 ? 8 : 0);
    return dmg * (1 + mc * 0.65) * 3 + elemSum * 2.5 + trajSum * 2.0 + specialBonus;
}

function partitionExcessRecipesForMagazine(recipes, cap = 3) {
    const list = Array.isArray(recipes) ? recipes : [];
    const maxSlots = Math.max(1, Math.floor(Number(cap) || 3));
    if (list.length <= maxSlots) {
        return { equipped: list.slice(), overflow: [] };
    }
    const ranked = list
        .map((recipe, index) => ({ index, score: scoreRecipeForAutoEquip(recipe) }))
        .sort((a, b) => (b.score - a.score) || (a.index - b.index));
    const keepSet = new Set(ranked.slice(0, maxSlots).map(item => item.index));
    const equipped = [];
    const overflow = [];
    list.forEach((recipe, index) => {
        if (keepSet.has(index)) equipped.push(recipe);
        else overflow.push(recipe);
    });
    return { equipped, overflow };
}

function isPaidMaterial(pack) {
    return ['marble_shop_purchase', 'grind_material_pack', 'run_shop_purchase'].includes(pack?.source);
}

function weaponDialog(title) {
    const root = document.createElement('div');
    root.id = 'weapon-workbench';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', title);
    for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
        root.addEventListener(name, event => event.stopPropagation(), { passive: true });
    }
    root.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        const buttons = root.querySelectorAll('button:enabled');
        const edge = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
        if (document.activeElement === edge) {
            event.preventDefault();
            buttons[event.shiftKey ? buttons.length - 1 : 0]?.focus();
        }
    });
    document.body.appendChild(root);
    return root;
}

function openStarter(game, resume) {
    if (game.starterLoadoutChosen !== false || game.round !== 1 || typeof document === 'undefined') return false;
    if (document.getElementById('weapon-workbench')) return true;
    const root = weaponDialog('选择起始弹匣');
    const cards = STARTER_LOADOUTS.map(pack => {
        const lead = pack.bullets[0];
        const rows = pack.bullets.map((recipe, index) => {
            const values = Object.entries(grindEssenceGains(recipe)).map(([key, n]) =>
                `<span>${renderAttrSvgIcon(key)}${n}</span>`).join('');
            return `<span class="weapon-column">列 ${index + 1}${values}</span>`;
        }).join('');
        return `<button type="button" class="weapon-pack" data-starter="${pack.id}">
            <strong>${pack.name}</strong><span class="weapon-focus">${pack.focus}</span>
            ${renderBulletPentagon(lead)}<span class="weapon-rows">${rows}</span>
        </button>`;
    }).join('');
    root.innerHTML = `<section class="weapon-panel alch-riveted-panel">
        <h2>选择起始弹匣</h2><p>三选一 · 三枚主力弹分别对应三列符文</p>
        <div class="weapon-packs">${cards}</div>
        <p class="weapon-note" role="status">图示为首发弹评级 · 选择后可持续强化</p>
    </section>`;
    root.querySelector('button').focus();
    root.addEventListener('click', event => {
        event.stopPropagation();
        const id = event.target.closest('[data-starter]')?.dataset.starter;
        if (!id || !root.isConnected) return;
        const before = { workshopRun: game.workshopRun, ammoQueue: game.ammoQueue,
            starterLoadoutChosen: false, starterLoadoutId: game.starterLoadoutId };
        if (!applyStarterLoadout(game, id)) return;
        if (game._roundStartCheckpointReady && game.sys_saveRunState?.() === false) {
            Object.assign(game, before);
            root.querySelector('.weapon-note').textContent = '弹匣未能保存，请重新选择';
            return;
        }
        root.remove();
        resume();
    });
    return true;
}

function growthTargets(game, state) {
    if (state.regrind || state.ammoFusionSealed || game._isTutorialRun) return null;
    const magazine = game.workshopRun?.baseMagazine;
    return magazine?.length === 3 ? magazine : null;
}

function resolveGrindResults(game, state) {
    if (!growthTargets(game, state) || state.growthOutcomes) return;
    const rng = typeof game.runRng === 'function' ? game.runRng : Math.random;
    state.growthOutcomes = state.recipes.map((recipe, i) => {
        const seed = recipe._marbleIndex ?? i;
        const opts = { source: state.source, seedRarity: state.marbleRarities?.[seed] ?? game.marbleQueue?.[seed]?.rarity, rng };
        const result = classifyGrindOutcome(recipe, opts);
        if (i === 0 && result === 'material_essence' && game.reforgeTickets > 0) {
            game.reforgeTickets--;
            return 'base_marble';
        }
        return result;
    });
}

function attributeChanges(before, after) {
    const next = grindEssenceGains(after);
    const previous = grindEssenceGains(before);
    return [...new Set([...Object.keys(next), ...Object.keys(previous)])].map(key => {
        const change = (next[key] || 0) - (previous[key] || 0);
        return change ? `<span class="${change > 0 ? 'is-up' : 'is-down'}">${getAttrMeta(key).name} ${change > 0 ? '↑' : '↓'}${Math.abs(change)}</span>` : '';
    }).join('') || '当前属性已满';
}

function openWeaponGrowth(game, state) {
    const targets = growthTargets(game, state);
    if (!targets || typeof document === 'undefined') return false;
    if (document.getElementById('weapon-workbench')) return true;
    resolveGrindResults(game, state);
    const root = weaponDialog('研磨结算');
    root.dataset.mode = 'growth';
    const steps = [workshopCloneRecipes(targets)];
    let slot = 0;
    function render() {
        const index = steps.length - 1;
        const magazine = steps[index];
        const input = state.recipes[index];
        const base = state.growthOutcomes[index] === 'base_marble';
        const gains = base ? smeltBaseMarbleToEssence(input) : grindEssenceGains(input);
        const old = magazine[slot];
        const infused = applyMaterialEssenceToBullet(old, gains);
        const forged = base ? reforgeMainBulletSlot(old, input) : null;
        const product = forged || infused;
        const source = base
            ? renderBulletPentagon(input, { round: game.round, compareTo: old })
            : '<svg class="weapon-vial" viewBox="0 0 48 56" aria-hidden="true"><path fill="#101c24" stroke="#d9b16a" stroke-width="2" d="M16 4h16v6h-2v8l12 21-6 11H12L6 39l12-21v-8h-2Z"/><path fill="#48caa5" d="M15 30h18l6 10-5 7H14l-5-7Z"/><path stroke="#f6dd99" stroke-width="3" d="M14 5h20M15 13h18"/><path stroke="#dbfff4" stroke-width="2" d="m18 32-4 8"/></svg>';
        const cards = magazine.map((recipe, i) => renderBulletCardHtml(recipe, {
            index: i, round: game.round, badgeText: '主力 ' + (i + 1), selected: slot === i,
            showInfoBtn: true, infoBtnAttrs: 'data-info="' + i + '"',
            dataAttrs: 'data-main-slot="' + i + '" aria-pressed="' + (slot === i) + '"',
        })).join('');
        const confirm = base ? '重铸替换 (继承40%)' : '吸收素材';
        root.innerHTML = `<section class="weapon-panel alch-riveted-panel">
            <h2>${base ? '新基底弹珠' : '强化素材'} <small class="alch-lcd">${index + 1} / ${state.recipes.length}</small></h2>
            <div class="weapon-result ${base ? 'is-forged' : ''}">${source}
                <div><strong>${base ? '选 1 颗主力弹重铸' : '选 1 颗主力弹吸收'}</strong>
                <div class="weapon-values">${attributeChanges({}, input)}</div></div>
            </div>
            <div class="weapon-slots">${cards}</div>
            <div class="weapon-compare" aria-live="polite">
                <strong>主力 ${slot + 1} · ${base ? '重铸后' : '吸收后'}</strong>
                <div class="weapon-values">${attributeChanges(old, product)}</div>
                ${base ? `<strong>熔炼吸收</strong><div class="weapon-values">${attributeChanges(old, infused)}</div>` : ''}
            </div>
            <div class="weapon-tools">${index ? '<button data-step="back">上一步</button>' : ''}
            <button data-step="trial">试射预览</button></div>
            <footer>${base ? '<button data-step="smelt">熔炼为素材</button>' : ''}
                <button class="weapon-primary" data-step="apply">${confirm}</button>
            </footer></section>`;
        root.querySelector('[data-main-slot="' + slot + '"]').focus({ preventScroll: true });
        root.onclick = event => {
            event.stopPropagation();
            if (game.workshopState !== state || !root.isConnected) return;
            const info = event.target.closest('[data-info]');
            if (info) return openBulletAnatomyModal(game, magazine[Number(info.dataset.info)]);
            const card = event.target.closest('[data-main-slot]');
            if (card) {
                slot = Number(card.dataset.mainSlot);
                return render();
            }
            const action = event.target.closest('[data-step]')?.dataset.step;
            if (!action) return;
            if (action === 'back') {
                steps.pop();
                return render();
            }
            const next = magazine.slice();
            next[slot] = action === 'smelt' ? infused : product;
            if (action === 'trial') return game.workshop_openTrial?.({ recipes: next, oldRecipes: magazine });
            if (steps.length === state.recipes.length) {
                if (game.workshop_commitWeaponGrowth(state, next)) root.remove();
            } else {
                steps.push(next);
                render();
            }
        };
    }
    root.addEventListener('keydown', event => {
        if (event.target.matches('[data-main-slot]') && ['Enter', ' '].includes(event.key)) {
            event.preventDefault();
            event.target.click();
        }
    });
    render();
    return true;
}

export function workshopSupplySummary(game) {
    const buffs = game._runPreCombatBuffs;
    const parts = [`弹匣 ${getEffectiveSelectionReq(game)} 发`];
    if (game.reforgeTickets) parts.push('重铸券 ×' + game.reforgeTickets);
    if (buffs?.damageMultBonus) parts.push(`锋刃 +${Math.round(buffs.damageMultBonus * 100)}%`);
    if (buffs?.shieldGrant) parts.push(`铁壁 +${buffs.shieldGrant}`);
    return parts.join(' · ');
}

export const workshop_system = {
    workshop_chooseStarter(resume) {
        return openStarter(this, resume);
    },

    workshop_commitWeaponGrowth(state, next) {
        if (this.workshopState !== state || !workshopIsSettled(state) || this._workshopActionInFlight
            || !growthTargets(this, state) || next.length !== 3) return false;
        if (this._workshopBattleReturn) return this.workshop_returnAfterPack(next);
        if (!this.workshop_resolvePotionBeforeCombat('growth:' + state.packageId, () => {
            this.workshop_commitWeaponGrowth(state, next);
        })) return false;
        if (this.workshopState !== state) return true;
        this._workshopActionInFlight = true;
        try {
            this.ammoQueue = workshopCloneRecipes(next);
            this._chargedAmmoQueue = null;
            this.workshop_finishPackOverlay(this.ammoQueue);
            this.workshopState = null;
            this._marblePackGrindActive = false;
            this._marblePackGrindKey = null;
            this.workshop_hideHud();
            this.ui_hideModuleEditorEntry?.();
            this.phase_startCombatPhase();
            return true;
        } finally {
            this._workshopActionInFlight = false;
        }
    },

    workshop_buyExtraGrind() {
        const paid = this.runShopPaidExtraGrindsThisRound || 0;
        const price = getExtraGrindPrice(paid);
        if (paid >= 2 || !(this.runFragments >= price)) return false;
        const roll = () => SHOP_ALLOWED_ATTR_TYPES[Math.floor(Math.random() * SHOP_ALLOWED_ATTR_TYPES.length)];
        // Resolve an additional fixed pack before the free dispatch, without replacing it.
        const round = this.round || 1;
        const reward = { id: `extra-grind:${round}:${paid}`, round, type: 'marble_pack', packId: 'mixed',
            source: 'grind_material_pack', sourceLabel: '加炉再磨', preservePackSize: true,
            marbleTypes: ['white', roll(), roll()] };
        const ok = commitFragmentSpend(this, price, {
            pendingRoundStartRewards: [...(this.pendingRoundStartRewards || []), reward],
            runShopPaidExtraGrindsThisRound: paid + 1,
        });
        if (ok) this.ui_updateMetaCurrency?.();
        return ok;
    },
    ...workshop_regrind_system,
    ...workshop_regrind_hud,
    ...workshop_presentation_system,
    ...workshop_trial_system,
    _workshopKeyHandler: null,

    workshop_resetRunState() {
        if (typeof document !== 'undefined') document.getElementById('weapon-workbench')?.remove();
        this.workshop_closeTrial();
        closeAmmoFusion(this, false);
        this._workshopPlaybackPaused = false;
        this._workshopClock = {};
        this.workshop_resetRegrindState();
        this.pendingWorkshopPacks = [];
        this.workshopState = null;
        this._workshopActionInFlight = false;
        this._workshopLaunchInFlight = false;
        this.isWorkshopAiming = false;
        this._workshopLastBoundaryKey = null;
        this.roundAssimilationCount = 0;
        this.runAssimilationCount = 0;
        this.workshop_hideHud();
        if (typeof this.ui_hideModuleEditorEntry === 'function') this.ui_hideModuleEditorEntry();
    },

    workshop_restorePersistedState(pending, active, options = {}) {
        const normalizerOptions = { round: this.round || 1, width: this.width || 400 };
        const restoredPending = Array.isArray(pending)
            ? pending
                .filter(pack => !isPaidMaterial(pack) || !containsTranscendent(pack))
                .map(pack => {
                    const normalized = workshopNormalizePack(pack, normalizerOptions);
                    if (isPaidMaterial(pack) && pack.marbleTypes?.length) normalized.marbleTypes = pack.marbleTypes.slice();
                    return normalized;
                })
                .filter(pack => pack && pack.id)
            : [];
        const restoredActive = workshopNormalizePersistedState(active, normalizerOptions);
        if (restoredActive && !restoredActive.regrind && Array.isArray(active?.marbleTypes)) {
            const validRawTypes = active.marbleTypes
                .filter(type => typeof type === 'string' && type.trim())
                .map(type => type.trim())
                .slice(0, 12);
            if (validRawTypes.length > 0 && validRawTypes.length !== restoredActive.marbleTypes.length) {
                restoredActive.marbleTypes = validRawTypes;
            }
        }
        const activeId = restoredActive?.packageId || null;
        this.pendingWorkshopPacks = restoredPending.filter(pack => pack.id !== activeId);
        this.workshopState = restoredActive;
        this._workshopActionInFlight = false;
        this._workshopLaunchInFlight = false;
        if (restoredActive && Array.isArray(restoredActive.marbleTypes) && restoredActive.marbleTypes.length > 0) {
            this.marbleQueue = restoredActive.marbleTypes.map(type => new MarbleDefinition(type));
        }
        return { pending: this.pendingWorkshopPacks.length, active: !!restoredActive };
    },

    workshop_enqueuePack(pack = {}, options = {}) {
        if (!Array.isArray(this.pendingWorkshopPacks)) this.pendingWorkshopPacks = [];
        const normalized = workshopNormalizePack(pack, {
            round: this.round || 1,
            packId: pack.packId || 'mixed',
            fallbackId: options.fallbackId,
            rollTypes: packId => this.sys_rollMarblePackTypes(packId, WORKSHOP_MARBLE_COUNT),
        });
        const activeId = this.workshopState?.packageId;
        if (normalized.id === activeId || this.pendingWorkshopPacks.some(item => item?.id === normalized.id)) {
            const existing = normalized.id === activeId
                ? normalized
                : this.pendingWorkshopPacks.find(item => item?.id === normalized.id);
            return { pack: existing || normalized, added: false };
        }
        this.pendingWorkshopPacks.push(normalized);
        if (options.persist !== false
            && !this._workshopPurchaseEnqueueSuppressSave
            && typeof this.sys_saveRunState === 'function') {
            this.sys_saveRunState();
        }
        return { pack: normalized, added: true };
    },

    workshop_hasPendingPacks() {
        return Array.isArray(this.pendingWorkshopPacks) && this.pendingWorkshopPacks.length > 0;
    },

    workshop_ensureActiveForGathering(source = 'legacy_save') {
        if (this.workshopState?.active) return false;
        const types = (this.marbleQueue || []).map(marble => marble?.type || 'white');
        const pack = workshopNormalizePack({
            id: `legacy-grind:${this._runLifecycleEpoch || 0}:${this.round || 1}:${types.join('-')}`,
            packId: 'mixed',
            source,
            round: this.round || 1,
            marbleTypes: types,
        }, { round: this.round || 1 });
        this.workshopState = workshopBuildActiveState(pack, {
            width: this.width || 400,
            status: 'ready',
            chargedRecipes: workshopGetUsableOldAmmo(this),
        });
        this._marblePackGrindActive = true;
        this._marblePackGrindKey = pack.id;
        return true;
    },

    workshop_resolvePotionBeforeCombat(key, retry) {
        if (typeof this.ui_handlePotionAlchemyInterrupt !== 'function'
            || this.ui_handlePotionAlchemyInterrupt('enter_combat')) return true;
        this.sys_deferPotionBlockedContinuation?.(key, retry, { expectedPhase: this.phase });
        return false;
    },

    workshop_startPack(pack, options = {}) {
        if (!pack || !Array.isArray(pack.marbleTypes) || pack.marbleTypes.length === 0) return false;
        if (this.starterLoadoutChosen === false && openStarter(this, () => this.workshop_startPack(pack, options))) return true;
        const fixedPurchase = isPaidMaterial(pack);
        if (containsTranscendent(pack)) return false;
        if (this.workshopState?.active && !options.replaceActive) return false;
        if (this.round > 1 && this.workshopRun?.lastActualRound === this.round
            && workshopAllowsRegrind(this)) return false;
        if (typeof this.phase_startGatheringPhase !== 'function') return false;
        const bypassGrind = (this.ownedRelics || []).includes('chaos_pact');
        if (bypassGrind) {
            const pending = this.pendingWorkshopPacks;
            const active = this.workshopState;
            const retryKey = `workshop-pack:${this._runLifecycleEpoch || 0}:${this.round || 1}:${pack.id}`;
            if (!this.workshop_resolvePotionBeforeCombat(retryKey, () => {
                if (this.pendingWorkshopPacks === pending && this.workshopState === active) {
                    if (options.boundary && typeof this.sys_startRoundStartResolver === 'function') {
                        this.sys_startRoundStartResolver();
                    } else {
                        this.workshop_startPack(pack, options);
                    }
                }
            })) return options.boundary ? 'potion-deferred' : false;
            if (this.pendingWorkshopPacks !== pending || this.workshopState !== active) return true;
        }
        // Opening a package transfers it from the sealed queue to the bench.
        // This is shared by starter gifts, paid packs and the round boundary.
        this.pendingWorkshopPacks = (this.pendingWorkshopPacks || []).filter(item => item.id !== pack.id);
        if (bypassGrind) {
            // Chaos Pact explicitly forbids grinding. Compile the fixed package
            // once into this round's ammo instead of entering a state that the
            // pact would immediately reject.
            const definitions = pack.marbleTypes.map(type => new MarbleDefinition(type));
            const compiled = definitions.map(marble => {
                const collected = Array.isArray(marble.collected) ? marble.collected : [];
                return this.calc_compileCollectionToRecipe(marble, collected, 0);
            });
            const magCap = getEffectiveSelectionReq(this);
            const { equipped, overflow } = partitionExcessRecipesForMagazine(compiled, magCap);
            if (overflow.length > 0) storeBulletsInVault(this, overflow, { silent: false });
            this.ammoQueue = equipped;
            this.workshopState = null;
            this._marblePackGrindActive = false;
            this._marblePackGrindKey = null;
            if (options.boundary) {
                this._roundStartCheckpointReady = false;
                // The accepted boundary pack owns a fresh issue, even when a
                // saved pre-boundary combat checkpoint used this round number.
                this._combatAmmoRound = null;
            }
            this.phase_startCombatPhase();
            return true;
        }
        const chargedRecipes = workshopCloneRecipes(options.chargedRecipes || workshopGetUsableOldAmmo(this));
        const canDefer = options.boundary === true
            && (chargedRecipes.length > 0 || this._workshopBattleReturn?.ammo?.length > 0);
        const status = options.status || (canDefer ? 'choice' : 'ready');

        // [v11.0-M4 / Ver 16.7] 遗物解锁弹珠池 + 弹珠素材包真实注入分馏仪（不再被默认漏斗覆盖）
        const sourcePack = pack;
        const isMaterialPack = !!(
            sourcePack
            && Array.isArray(sourcePack.marbleTypes)
            && sourcePack.marbleTypes.length > 0
            && (
                sourcePack.preservePackSize === true
                || sourcePack.source === 'grind_material_pack'
                || sourcePack.source === 'boss_pack_choice'
                || !!sourcePack.packDirection
            )
        );
        let gachaDrawn = null;
        // Paid material is already rolled. The free funnel can replace even a
        // one-bead targeted pack with a miracle draw, so never re-roll it here.
        if (!fixedPurchase && !isMaterialPack && !this._isTutorialRun && !options.restored && !options.skipGacha) {
            gachaDrawn = rollRelicGatedMarbles(this, Math.max(1, pack.marbleTypes?.length || WORKSHOP_MARBLE_COUNT));
            pack = { ...pack, marbleTypes: gachaDrawn.map(d => d.type) };
        }

        this.workshopState = workshopBuildActiveState(pack, {
            width: this.width || 400,
            status,
            chargedRecipes,
            boundaryChoice: canDefer,
            deferAllowed: canDefer,
        });
        // Paid packs retain the exact purchase count, including one targeted bead.
        if (fixedPurchase || isMaterialPack) this.workshopState.marbleTypes = pack.marbleTypes.slice();
        this._marblePackGrindActive = true;
        this._marblePackGrindKey = pack.id;
        this._roundStartCheckpointReady = false;
        this.marbleQueue = pack.marbleTypes.map((type, idx) => {
            const m = new MarbleDefinition(type);
            const rar = pack.marbleRarities?.[idx];
            if (rar && typeof m.applyRarityTier === 'function') m.applyRarityTier(rar);
            return m;
        });
        this.marblesPool = this.marbleQueue.slice();
        this.selectedMarbles = this.marbleQueue.map((_, index) => index);
        this.selectionMode = 'standard';
        this.pendingSelectionMode = null;
        this.fateMomentContext = null;

        this.phase_startGatheringPhase();
        if (this.phase !== 'gathering') {
            this.workshopState = null;
            this._marblePackGrindActive = false;
            this._marblePackGrindKey = null;
            if (Array.isArray(this.pendingWorkshopPacks)
                && !this.pendingWorkshopPacks.some(item => item?.id === pack.id)) {
                this.pendingWorkshopPacks.unshift(clonePack(pack));
            }
            return false;
        }
        this.workshop_renderHud();
        this.workshop_syncEditorAvailability();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        if (gachaDrawn && gachaDrawn.length > 0) {
            const targetCount = Math.max(1, getArcadeGachaCandidateCount(this) || gachaDrawn.length);
            openGachaDrawCeremony(this, targetCount, {
                pack: null,
                onComplete: (physicallyDrawn) => {
                    // [v13.5 / Ver 16.7] 将三段式炼金分馏仪真实析出的弹珠（含稀有度/初始层数）同步写回工坊队列与钉盘手牌
                    if (Array.isArray(physicallyDrawn) && physicallyDrawn.length > 0 && this.workshopState?.active) {
                        const types = physicallyDrawn.map(d => d.type || 'white');
                        this.workshopState.marbleTypes = types.slice();
                        this.workshopState.marbleRarities = physicallyDrawn.map(d => d?.rarity || 'common');
                        this.workshopState.arcadeGachaCount = types.length;
                        if (this.workshopState.pack) {
                            this.workshopState.pack.marbleTypes = types.slice();
                            this.workshopState.pack.marbleRarities = this.workshopState.marbleRarities.slice();
                        }
                        this.marbleQueue = physicallyDrawn.map((d) => {
                            const m = new MarbleDefinition(d.type || 'white');
                            if (typeof m.applyRarityTier === 'function') {
                                m.applyRarityTier(d.rarity, d.innateStacks, { miracle: !!d.miracle });
                            }
                            return m;
                        });
                        this.marblesPool = this.marbleQueue.slice();
                        this.selectedMarbles = this.marbleQueue.map((_, index) => index);
                        this.workshop_renderHud();
                        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
                    }
                },
            });
        }
        return true;
    },

    workshop_startNextPack(options = {}) {
        if (!this.workshop_hasPendingPacks()) return false;
        const pack = this.pendingWorkshopPacks[0];
        return this.workshop_startPack(pack, { ...options, replaceActive: false });
    },

    workshop_handleSafeBoundary() {
        if (!this.workshop_hasPendingPacks() || this.workshopState?.active) return false;
        const pack = this.pendingWorkshopPacks[0];
        const hasOldAmmo = workshopCanDeferBoundary(this);
        if (hasOldAmmo && workshopAllowsRegrind(this)) return false;
        return this.workshop_startPack(pack, {
            boundary: true,
            status: hasOldAmmo ? 'choice' : 'ready',
            chargedRecipes: hasOldAmmo ? workshopGetUsableOldAmmo(this) : [],
        });
    },

    workshop_acceptBoundaryGrind() {
        if (!this.workshopState?.active || this.workshopState.status !== 'choice') return false;
        this.workshopState.status = 'ready';
        this.workshopState.boundaryChoice = false;
        this.workshop_renderHud();
        this.workshop_syncEditorAvailability();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        return true;
    },

    workshop_deferAndContinue() {
        if (this._workshopActionInFlight) return false;
        const state = this.workshopState;
        if (!state?.active || !['choice', 'ready'].includes(state.status)) return false;
        if (state.regrind) return this.workshop_cancelRegrind();
        const oldAmmo = this._workshopBattleReturn?.ammo || workshopEffectiveOldAmmo(this, state);
        if (oldAmmo.length === 0) return false;
        const flowId = `workshop-deferred:${this._runLifecycleEpoch || 0}:${this.round || 1}:${state.packageId}`;
        if (!this.workshop_resolvePotionBeforeCombat(flowId, () => {
            if (this.workshopState === state) this.workshop_deferAndContinue();
        })) return false;
        // A successful refund may already have replayed this action.
        if (this.workshopState !== state) return true;

        const deferredPack = workshopNormalizePack({
            id: state.packageId,
            packId: state.packId || 'mixed',
            source: state.source,
            sourceLabel: state.sourceLabel,
            round: state.round,
            purchasedItemId: state.purchasedItemId || null,
            rewardId: state.rewardId || null,
            createdAt: state.createdAt,
            marbleTypes: state.marbleTypes,
            marbleRarities: state.marbleRarities,
            deferredCount: Math.max(
                Number(state.deferredCount) || 0,
                (this.pendingWorkshopPacks || []).find(pack => pack.id === state.packageId)?.deferredCount || 0
            ) + 1,
        }, { round: this.round || 1 });
        if (!Array.isArray(this.pendingWorkshopPacks)) this.pendingWorkshopPacks = [];
        if (this._workshopBattleReturn) {
            const queued = this.pendingWorkshopPacks.slice();
            this.pendingWorkshopPacks.unshift(deferredPack);
            if (this.workshop_returnToBattle(oldAmmo)) return true;
            this.pendingWorkshopPacks = queued;
            return false;
        }
        this.pendingWorkshopPacks.unshift(deferredPack);

        this._workshopActionInFlight = true;
        this.workshopState = null;
        this._marblePackGrindActive = false;
        this._marblePackGrindKey = null;
        this.marbleQueue = [];
        this.marblesPool = [];
        this.selectedMarbles = [];
        this.ammoQueue = workshopCloneRecipes(oldAmmo);
        this._chargedAmmoQueue = workshopCloneRecipes(oldAmmo);
        this.isWorkshopAiming = false;
        this.workshop_hideHud();
        if (typeof this.ui_hideModuleEditorEntry === 'function') this.ui_hideModuleEditorEntry();

        const bannerStarted = typeof this.sys_showRoundStartBanner === 'function'
            ? this.sys_showRoundStartBanner({
                flowId,
                retryOwner: () => this.workshop_deferAndContinue(),
            })
            : false;
        if (!bannerStarted && typeof this.phase_startCombatPhase === 'function') {
            this.phase_startCombatPhase();
        }
        this._workshopActionInFlight = false;
        return true;
    },

    workshop_selectLaunchX(x, guide = null) {
        if (!workshopIsAwaitingThrow(this.workshopState) || this.workshop_isInteractionLocked()) return false;
        const width = this.width || 400;
        this.workshopState.launchX = Math.max(20, Math.min(width - 20, Number(x) || width / 2));
        this.workshopState.aimGuide = guide;
        this.workshop_renderHud();
        return true;
    },

    workshop_finishAimSelection() {
        this.isWorkshopAiming = false;
        if (!this.workshopState?.active) return false;
        this.workshop_renderHud();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        return true;
    },

    workshop_skipInitialRevealAndLaunch() {
        const reveal = this.pinboardReveal;
        if (this.phase !== 'gathering' || !reveal?.active || reveal.kind !== 'initial'
            || this._workshopLaunchInFlight || this._workshopSkipLaunchInFlight
            || this.workshop_isInteractionLocked({ allowInitialReveal: true })
            || (this.dropBalls || []).length > 0
            || (this.energyOrbs || []).some(orb => orb?.active)
            || (this.gatheringSessions || []).some(session => session && !session.isFinished)) return false;
        this._workshopSkipLaunchInFlight = true;
        this._workshopLaunchInFlight = true;
        try {
            // Only this explicit two-action button may finish the reveal and throw.
            // Block synchronous reveal listeners from launching the same batch.
            if (!reveal.skip() || reveal.active) return false;
            this._workshopLaunchInFlight = false;
            return this.workshop_requestLaunch();
        } finally {
            this._workshopLaunchInFlight = false;
            this._workshopSkipLaunchInFlight = false;
        }
    },

    workshop_resumeRegrindThrow(options = {}) {
        const variableCount = !this.workshopState?.regrind ? (this.marbleQueue?.length || 0) : 0;
        return runWithVariableMarbleCap(variableCount, () =>
            workshop_regrind_system.workshop_resumeRegrindThrow.call(this, options)
        );
    },

    workshop_requestLaunch() {
        if (!workshopIsAwaitingThrow(this.workshopState)
            || this._workshopLaunchInFlight
            || this.workshop_isInteractionLocked()) return false;
        if ((this.dropBalls || []).length > 0
            || (this.energyOrbs || []).some(orb => orb?.active)
            || (this.gatheringSessions || []).some(session => session && !session.isFinished)) {
            return false;
        }
        if (this.workshopState.regrind || workshopAllowsRegrind(this)) return this.workshop_startLockedThrow();
        if (this._isTutorialRun || this._tutorialActive) return this.workshop_startPresentationThrow();
        this._workshopLaunchInFlight = true;
        const launchX = Number.isFinite(this.workshopState.launchX)
            ? this.workshopState.launchX
            : (this.width || 400) / 2;
        let started = false;
        try {
            started = typeof this.phase_gathering_launchMarbleBatch === 'function'
                ? runWithVariableMarbleCap(this.marbleQueue?.length || 0, () =>
                    this.phase_gathering_launchMarbleBatch({ x: launchX, y: 24 })
                )
                : false;
            if (!started) return false;
            this.workshopState.status = 'launched';
            this.workshopState.launchX = launchX;
            this.isWorkshopAiming = false;
            this.workshop_renderHud();
            this.workshop_syncEditorAvailability();
            this.eventBus?.emit?.('workshop:launched', {
                round: this.round || 1,
                packageId: this.workshopState.packageId,
                count: this.workshopState.marbleTypes.length,
                launchX,
            });
            return true;
        } finally {
            this._workshopLaunchInFlight = false;
        }
    },

    workshop_markSettled() {
        if (!this.workshopState?.active || this.workshopState.status === 'settled') return false;
        const state = this.workshopState;
        if (state.status === 'launched') {
            this.ammoQueue.forEach((recipe, index) => {
                const marble = this.marbleQueue[recipe._marbleIndex ?? index];
                if (marble) setWorkshopOrigin(recipe, state, marble, index);
            });
            if (!state.regrind) this.workshop_recordPackGrind();
        }
        const recipes = workshopCloneRecipes(this.ammoQueue);
        if (recipes.length === 0) return false;
        this._workshopRegrindRandom = null;
        this._workshopRegrindFastForward = false;
        this._workshopPlaybackPaused = false;
        state.status = 'settled';
        this.workshopState.recipes = recipes;
        resolveGrindResults(this, state);
        this._marblePackGrindActive = false;
        this.isWorkshopAiming = false;
        this.workshop_renderHud();
        this.workshop_syncEditorAvailability();
        this.eventBus?.emit?.('workshop:settled', {
            round: this.round || 1,
            packageId: this.workshopState.packageId,
            recipes,
        });
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        // [v11.0-M4] 子弹炼成高张力实弹预演演出（左下角铭牌 + 主画面实弹试射靶场）
        if (!state.growthOutcomes && !this._isTutorialRun && !state.regrind && recipes.length > 0) {
            const label = state.chargedRecipes?.length > 0 ? '⚔️ 对比并装填' : '⚔️ 装填并出战';
            openBulletShowcaseCeremony(this, recipes, {
                primaryActionLabel: label,
                onPrimaryAction: () => this.workshop_confirmEmplace(),
            });
        }
        return true;
    },

    workshop_confirmEmplace() {
        if (this._workshopActionInFlight || !workshopIsSettled(this.workshopState)) return false;
        const state = this.workshopState;
        if (state.regrind) return false;
        if (growthTargets(this, state)) return openWeaponGrowth(this, state);
        const newRecipes = workshopCloneRecipes(state.recipes);
        newRecipes.forEach((recipe, slot) => {
            const index = recipe._marbleIndex;
            const marble = this.marbleQueue[index];
            if (!recipe._workshopOrigin && index === slot && marble
                && marble.type === state.marbleTypes[index]
                && (!recipe._marbleType || recipe._marbleType === marble.type)) {
                setWorkshopOrigin(recipe, state, marble, index);
            }
        });
        const chargedRecipes = workshopCloneRecipes(state.chargedRecipes);
        if (newRecipes.length === 0) return false;
        const replaceAmmo = chargedRecipes.length > 0 && typeof this.sys_initReplaceAmmoPhase === 'function';
        // Keep the settled workbench eligible for an alchemy refund checkpoint.
        const retryKey = `workshop-emplace:${this._runLifecycleEpoch || 0}:${this.round || 1}`;
        if (!replaceAmmo && !this.workshop_resolvePotionBeforeCombat(retryKey, () => {
            if (this.workshopState === state) this.workshop_confirmEmplace();
        })) return false;
        // Resolving the draft may already have retried this exact emplace action.
        if (this.workshopState !== state) return true;

        const magCap = getEffectiveSelectionReq(this);

        if (this._workshopBattleReturn && chargedRecipes.length === 0) {
            const { equipped, overflow } = partitionExcessRecipesForMagazine(newRecipes, magCap);
            if (overflow.length > 0) {
                storeBulletsInVault(this, overflow, { silent: true });
                if (typeof document !== 'undefined' && document.getElementById?.('toast')) {
                    showToast(`📦 欧皇多珠！最优 ${equipped.length} 枚已装入弹匣，其余 ${overflow.length} 枚自动存入弹药库存`);
                }
            }
            return this.workshop_returnAfterPack(equipped);
        }

        this._workshopActionInFlight = true;
        const partitioned = replaceAmmo
            ? { equipped: newRecipes, overflow: [] }
            : partitionExcessRecipesForMagazine(newRecipes, magCap);
        if (partitioned.overflow.length > 0) {
            storeBulletsInVault(this, partitioned.overflow, { silent: true });
            if (typeof document !== 'undefined' && document.getElementById?.('toast')) {
                showToast(`📦 欧皇多珠！最优 ${partitioned.equipped.length} 枚已装入弹匣，其余 ${partitioned.overflow.length} 枚自动存入弹药库存`);
            }
        }
        this.ammoQueue = partitioned.equipped;
        this.workshopState = null;
        this._marblePackGrindActive = false;
        this._marblePackGrindKey = null;
        this.workshop_hideHud();
        if (typeof this.ui_hideModuleEditorEntry === 'function') this.ui_hideModuleEditorEntry();
        try {
            if (replaceAmmo) {
                this._chargedAmmoQueue = chargedRecipes;
                this.sys_initReplaceAmmoPhase({ workshopPackComparison: this._workshopBattleReturn != null });
                return true;
            }
            this._chargedAmmoQueue = null;
            this.workshop_finishPackOverlay(partitioned.equipped);
            if (typeof this.phase_startCombatPhase !== 'function') return false;
            this.phase_startCombatPhase();
            return true;
        } finally {
            this._workshopActionInFlight = false;
        }
    },

    workshop_openEditor() {
        if (this.workshopState?.regrind) return false;
        if (!workshopIsAwaitingThrow(this.workshopState) || this.workshop_isInteractionLocked()) return false;
        if (typeof this.ui_showModuleEditor !== 'function') return false;
        return this.ui_showModuleEditor();
    },

    workshop_syncEditorAvailability() {
        const workshopOwnsEntry = this.phase === 'gathering' && !!this.workshopState?.active;
        document.body?.classList.toggle('workshop-suppress-external-editor', workshopOwnsEntry);
        // The workshop itself owns the sole "编辑钉板" action. The generic
        // gathering entry would otherwise create a second, competing button.
        if (workshopOwnsEntry || typeof this.ui_hideModuleEditorEntry === 'function') {
            this.ui_hideModuleEditorEntry?.();
        }
    },

    workshop_isInteractionLocked({ allowInitialReveal = false } = {}) {
        if ((this.pinboardReveal?.active && !(allowInitialReveal && this.pinboardReveal.kind === 'initial'))
            || this.workshop_trialActive?.()) return true;
        if (this.isPaused || this._moduleEditorActive) return true;
        if (this._relicOverlaySession?.active || this._runShopSession?.active) return true;
        if (this._roundStartBannerActive || this._roundStartResolverActive) return true;
        return !workshopIsAwaitingThrow(this.workshopState);
    },

    workshop_drawLaunchMarker(ctx = this.ctx) {
        if (this.phase !== 'gathering' || !workshopIsAwaitingThrow(this.workshopState) || !ctx) return;
        const x = Number.isFinite(this.workshopState.launchX)
            ? this.workshopState.launchX
            : (this.width || 400) / 2;
        if (this.workshop_drawGuidedInlets(ctx)) return;
        const top = Math.max(90, (this.height || 600) * 0.17);
        const bottom = (this.height || 600) * 0.84;
        ctx.save();
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
        ctx.fillStyle = 'rgba(103, 232, 249, 0.92)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(x - 6, top - 9);
        ctx.lineTo(x + 6, top - 9);
        ctx.lineTo(x, top + 1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    },

    workshop_hideHud() {
        if (!this.workshopState && document.getElementById('weapon-workbench')?.dataset.mode === 'growth') {
            document.getElementById('weapon-workbench').remove();
        }
        if (this.phase !== 'gathering' && this.workshop_trialActive?.()) this.workshop_closeTrial();
        const hud = document.getElementById('workshop-hud');
        const phaseGathering = document.getElementById('phase-gathering');
        if (hud) hud.hidden = true;
        if (phaseGathering) {
            phaseGathering.classList.remove('workshop-active', 'workshop-guided');
            delete phaseGathering.dataset.workshopStatus;
        }
        const wasGuided = this._workshopUsesGuides;
        if (wasGuided) document.getElementById('toast')?.classList.remove('toast-visible');
        this._workshopUsesGuides = false;
        this.workshop_setFlightLayout?.();
        document.body?.classList.remove('workshop-phase-active', 'workshop-suppress-external-editor', 'workshop-guidance-active');
        if (wasGuided) document.getElementById('game-container')?.scrollTo?.(0, 0);
    },

    workshop_handleAction(action) {
        switch (action) {
            case 'grind':
                return this.workshop_acceptBoundaryGrind();
            case 'launch':
                return this.workshop_requestLaunch();
            case 'skip-launch':
                return this.workshop_skipInitialRevealAndLaunch();
            case 'emplace':
                return this.workshop_confirmEmplace();
            case 'defer':
                return this.workshop_deferAndContinue();
            case 'edit':
                return this.workshop_openEditor();
            case 'runes':
                return this.ui_openRuneLauncher?.();
            default:
                return false;
        }
    },

    workshop_ensureHudBinding() {
        const hud = document.getElementById('workshop-hud');
        if (!hud) return null;
        if (!this._workshopRevealBound) {
            this._workshopRevealBound = true;
            this.eventBus?.on?.('pinboard:reveal-state', () => {
                if (this.phase === 'gathering' && this.workshopState?.active) this.workshop_renderHud();
            });
        }
        if (hud.dataset.workshopBound !== 'true') {
            hud.dataset.workshopBound = 'true';
            hud.addEventListener('click', event => {
                const button = event.target?.closest?.('[data-workshop-action]');
                if (!button || button.disabled) return;
                event.preventDefault();
                if (button.dataset.workshopAction.startsWith('regrind-')) {
                    this.workshop_handleRegrindAction(button.dataset.workshopAction, button);
                } else {
                    this.workshop_handleAction(button.dataset.workshopAction);
                }
            });
        }
        if (!this._workshopKeyHandler) {
            this._workshopKeyHandler = event => {
                if (this._workshopUsesGuides && ['ArrowLeft', 'ArrowRight'].includes(event.key)
                    && !isEditableTarget(event.target) && this.phase === 'gathering'
                    && this.workshopState?.status === 'ready') {
                    event.preventDefault();
                    const delta = event.key === 'ArrowLeft' ? -8 : 8;
                    this.workshop_selectLaunchX(this.workshopState.launchX + delta);
                    this.workshop_finishAimSelection();
                    return;
                }
                if (!['Enter', ' ', 'Spacebar'].includes(event.key)) return;
                if (isEditableTarget(event.target)) return;
                if (this.phase !== 'gathering' || !this.workshopState?.active) return;
                if (this.workshop_isInteractionLocked()) return;
                const state = this.workshopState;
                if (state.status === 'ready') {
                    event.preventDefault();
                    this.workshop_requestLaunch();
                } else if (state.status === 'choice') {
                    event.preventDefault();
                    this.workshop_acceptBoundaryGrind();
                } else if (state.status === 'settled') {
                    event.preventDefault();
                    this.workshop_confirmEmplace();
                }
            };
            document.addEventListener('keydown', this._workshopKeyHandler);
        }
        return hud;
    },

    workshop_renderHud() {
        const phaseGathering = document.getElementById('phase-gathering');
        if (this.phase !== 'gathering' || !this.workshopState?.active) {
            this.workshop_hideHud();
            return;
        }
        const hud = this.workshop_ensureHudBinding();
        if (!hud) return;
        const state = this.workshopState;
        if (state.status === 'settled' && growthTargets(this, state)) {
            hud.hidden = true;
            openWeaponGrowth(this, state);
            return;
        }
        this.workshop_preparePresentation();
        if (state.status === 'settled' || state.regrind || this.workshop_addsPackGuidance() || this._isTutorialRun || this._tutorialActive) {
            this.workshop_renderRegrindHud(hud, phaseGathering);
            return;
        }
        const status = state.status || 'ready';
        const pendingCount = Array.isArray(this.pendingWorkshopPacks) ? this.pendingWorkshopPacks.length : 0;
        const deferredCount = Math.max(0, Number(state.deferredCount) || 0);
        const packageLedger = workshopPackageOwnership(state);
        const roundSummary = [
            `第 ${state.round} 回合`,
            deferredCount > 0 ? `延期 ${deferredCount} 次` : '',
            pendingCount > 0 ? `另有 ${pendingCount} 包` : '',
        ].filter(Boolean).join(' · ');
        const marbleCards = state.marbleTypes.map((type, index) => {
            const marble = workshopMarbleDisplay(type);
            return `<span class="workshop-marble" style="--marble-color:${escapeHtml(marble.color)}" title="${escapeHtml(marble.name)} · 主属性：${escapeHtml(marble.attributeName)}" aria-label="原料 ${index + 1}，${escapeHtml(marble.name)}">
                <b>原料 ${index + 1}</b><i aria-hidden="true">${escapeHtml(marble.icon)}</i><strong>${escapeHtml(marble.name)}</strong>
            </span>`;
        }).join('');
        const resultCards = state.recipes.map((recipe, index) => {
            const result = workshopDescribeRecipe(recipe, index, this);
            const power = result.power !== null && result.power !== result.damage
                ? `<span>出膛 <b>${escapeHtml(result.power)}</b></span>` : '';
            return `<article class="workshop-result" style="--result-color:${escapeHtml(result.color)}" aria-label="${escapeHtml(result.summary)}">
                <div class="workshop-result-head">
                    <b>成品 ${index + 1}</b>
                    <span>${escapeHtml(result.shape)}</span>
                </div>
                <strong>${escapeHtml(result.title.replace(/^第 \d+ 枚 · /, ''))}</strong>
                <p class="workshop-result-metric"><span>基础 <b>${escapeHtml(result.damage)}</b></span>${power}</p>
                <p class="workshop-result-attrs">${escapeHtml(result.attributes)}</p>
                <p class="workshop-result-action"><b>${escapeHtml(result.action)}</b>${result.detail ? `<span>${escapeHtml(result.detail)}</span>` : ''}</p>
            </article>`;
        }).join('');
        const launchLabel = workshopLaunchLabel(state, this.width || phaseGathering?.clientWidth || 400);
        const explainer = `
            <details class="workshop-explainer">
                <summary>成品怎么来</summary>
                <p>准备页显示本包原料；投下后按实际碰钉结算。成品页按投放顺序列出配方基础值、预计出膛值与出射发数，不以原料外观代替结算结果。</p>
            </details>`;

        const showPinboardEdit = shouldShowPinboardEdit(this);
        const showRuneInfusion = shouldShowRuneInfusion(this);
        let hint = `<div class="workshop-context">
            <span><b>落点</b>${escapeHtml(launchLabel)} · 点盘移动</span>
            <span>${escapeHtml(workshopSupplySummary(this))}</span>
        </div>`;
        const hasOpenRuneSlot = Array.isArray(this.runeGrid) && this.runeGrid.some(r => !r);
        const runeStockCount = Array.isArray(this.runeInventory) ? this.runeInventory.length : 0;
        const showRuneEntry = hasOpenRuneSlot && runeStockCount > 0;
        let actions = `
            <button type="button" class="workshop-action workshop-action-primary" data-workshop-action="launch" aria-label="投下 ${state.marbleTypes.length} 枚弹珠">投下 ${state.marbleTypes.length} 枚</button>
            ${showPinboardEdit ? `<button type="button" class="workshop-action v12-disclosed-highlight" data-workshop-action="edit">编辑钉板</button>` : ''}
            ${showRuneEntry ? `<button type="button" class="workshop-action" data-workshop-action="runes">⚡ 嵌符文(${runeStockCount})</button>` : ''}`;
        if (status === 'ready' && showPinboardEdit) {
            triggerFeatureTip(this, DISCLOSURE_KEYS.PINBOARD_EDIT);
            if (showRuneInfusion) triggerFeatureTip(this, DISCLOSURE_KEYS.RUNE_INFUSION);
        }
        if ((state.deferAllowed || state.boundaryChoice) && state.chargedRecipes.length > 0) {
            actions += `<button type="button" class="workshop-action" data-workshop-action="defer">存好并继续</button>`;
        }
        if (status === 'choice') {
            hint = escapeHtml('旧弹还能打本回合。现在研磨会消耗这包；存好则下一安全时点再打开。');
            actions = `
                <button type="button" class="workshop-action workshop-action-primary" data-workshop-action="grind">现在研磨</button>
                <button type="button" class="workshop-action" data-workshop-action="defer">存好并继续</button>`;
        } else if (status === 'settled') {
            const hasOld = state.chargedRecipes.length > 0;
            const totalNew = state.recipes.length;
            const overflowCount = Math.max(0, totalNew - getEffectiveSelectionReq(this));
            hint = hasOld
                ? escapeHtml('旧弹已经备好。确认后进入新旧配方对比，未入选弹药自动存入库存。')
                : escapeHtml(overflowCount > 0
                    ? `确认后自动装入最优 ${totalNew - overflowCount} 枚出战，其余 ${overflowCount} 枚自动存入弹药库存。`
                    : `确认后把这 ${totalNew} 枚成品装入下一场战斗。`);
            actions = `<button type="button" class="workshop-action workshop-action-primary" data-workshop-action="emplace">${hasOld ? '对比并装填' : '装填并出战'}</button>`;
        }

        hud.hidden = false;
        phaseGathering?.classList.add('workshop-active');
        if (phaseGathering) phaseGathering.dataset.workshopStatus = status;
        document.body?.classList.add('workshop-phase-active');
        hud.dataset.status = status;
        hud.innerHTML = `
            <div class="workshop-head">
                <span class="workshop-kicker">研磨台</span>
                <span class="workshop-identity">
                    <strong>${escapeHtml(state.sourceLabel || workshopSourceLabel(state.source))}</strong>
                    <small>${escapeHtml(packageLedger)}</small>
                </span>
                <span class="workshop-count">${escapeHtml(roundSummary)}</span>
            </div>
            ${status === 'launched' ? `
                <div class="workshop-live" aria-live="polite">
                    <strong>弹珠正在碰钉</strong>
                    <span>只看实际碰撞：元素钉加属性，连射进度满后多发。</span>
                </div>
            ` : `
                <div class="workshop-main">
                    ${status === 'settled'
                        ? `<div class="workshop-results-head"><b>结算成品</b><span>按投放顺序</span></div>
                           <div class="workshop-results" aria-label="本包研磨结果">${resultCards}</div>`
                        : `<div class="workshop-material-bar"><b>本包原料</b><span>按投放顺序，共 ${state.marbleTypes.length} 枚</span></div>
                           <div class="workshop-marbles" aria-label="本包 ${state.marbleTypes.length} 枚原料">${marbleCards}</div>`}
                    ${explainer}
                </div>
                <div class="workshop-foot">
                    <span class="workshop-hint">${hint}</span>
                    <div class="workshop-actions">${actions}</div>
                </div>
            `}
        `;
        this.workshop_syncEditorAvailability();
    },
};
