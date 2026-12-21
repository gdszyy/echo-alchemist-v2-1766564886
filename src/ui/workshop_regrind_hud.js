import { MARBLE_SHOP_RARITY_BY_ID } from '../marble_shop_data.js';
import { getAmmoReadabilityProfile } from '../utils/ammo_readability.js';
import { readQueuedShot } from '../combat/emplacement_load.js';
import { getWorkshopOrigin, getWorkshopRegrindSlotReason } from '../workshop_regrind.js';
import { workshopMarbleDisplay, workshopSourceLabel } from '../workshop_flow.js';
import { workshopSettlementStage } from './workshop_presentation.js';
import { getAmmoFusionContext } from '../ammo_fusion.js';
import { openAmmoFusion } from './ammo_fusion.js';
import {
    DISCLOSURE_KEYS,
    shouldShowPinboardEdit,
    shouldShowPlinkoFusion,
    shouldShowRuneInfusion,
    triggerFeatureTip,
} from './progressive_disclosure.js';

const LABELS = { heavy: '增幅钉', volley: '连射槽' };
const MARBLE_NUMBERS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];
const CONTACT_LIMIT = 160;

function marbleBadge(index) {
    return MARBLE_NUMBERS[index] || `#${index + 1}`;
}

function safe(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

function button(action, label, { primary = false, highlight = false, value, pressed, disabled = false } = {}) {
    const name = ['launch', 'edit', 'defer', 'emplace'].includes(action) ? action : `regrind-${action}`;
    return `<button type="button" aria-label="${safe(label)}" class="workshop-action${primary ? ' workshop-action-primary' : ''}${highlight ? ' v12-disclosed-highlight' : ''}" data-workshop-action="${name}"${value == null ? '' : ` data-value="${safe(value)}"`}${pressed == null ? '' : ` aria-pressed="${pressed}"`}${disabled ? ' disabled' : ''}>${safe(label)}</button>`;
}

function formatShot(game, ammo, index) {
    for (let position = 0, shotNumber = 1; position < ammo.length; shotNumber++) {
        const shot = readQueuedShot(game, ammo, position, position === 0);
        if (!shot) break;
        if (position === index) {
            return `每发 ${shot.power} · ${shot.special ? shot.burst : `${shot.count} 发`}`;
        }
        if (index < shot.end) return `随第 ${shotNumber} 发释放`;
        position = shot.end;
    }
    return '—';
}

function shotMetric(game, ammo, index) {
    return formatShot(game, ammo, index).split(' · ')
        .map(value => `<span>${safe(value)}</span>`).join('<span class="workshop-metric-divider" aria-hidden="true">·</span>');
}

export function workshopQueuedMetrics(game, ammo) {
    return ammo.map((_, index) => `第 ${index + 1} 槽 ${formatShot(game, ammo, index)}`).join(' ／ ');
}

function titleForType(type) {
    return type === 'normal' ? '普通钉' : `${workshopMarbleDisplay(type).attributeName}钉`;
}

function contactText(contact) {
    const card = marbleBadge(contact.index);
    if (contact.guide === 'device') return `${card} 捕获${workshopMarbleDisplay(contact.type).attributeName} · 已写入成品`;
    return contact.guide === 'volley' ? `${card} 穿过连射槽`
        : `${card} 碰到${contact.guide === 'heavy' ? '增幅钉' : titleForType(contact.type)}`;
}

function getReadyContent(game, state) {
    const growth = !state.regrind && !state.ammoFusionSealed && !game._isTutorialRun
        && game.workshopRun?.baseMagazine?.length === 3;
    const guidance = `
        <div class="workshop-guide" role="group" aria-label="选择投放位置">
            <strong>${growth ? '提炼属性经验 · 拖动选落点，碰钉后注入主力弹' : '点钉盘选投放位置 · 下落时可微调倾台'}</strong>
        </div>`;
    const materials = state.marbleTypes.map((type, index) => {
        const display = workshopMarbleDisplay(type);
        const tier = MARBLE_SHOP_RARITY_BY_ID[state.marbleRarities?.[index]];
        return `<span class="workshop-marble" style="--marble-color:${safe(display.color)}">
            <b>${marbleBadge(index)}</b><i aria-hidden="true">${safe(display.icon)}</i><strong>${tier ? safe(tier.label) + ' · ' : ''}${safe(display.name)}</strong>
        </span>`;
    }).join('');
    const n = state.marbleTypes.length;
    const reveal = game.pinboardReveal;
    const skipInitial = reveal?.active && reveal.kind === 'initial';
    const showEdit = !state.regrind && shouldShowPinboardEdit(game);
    const showRune = !state.regrind && shouldShowRuneInfusion(game);
    if (showEdit) {
        triggerFeatureTip(game, DISCLOSURE_KEYS.PINBOARD_EDIT);
        if (showRune) triggerFeatureTip(game, DISCLOSURE_KEYS.RUNE_INFUSION);
    }
    const editLabel = showRune ? '编辑钉板 · 符文' : '编辑钉板';
    return `<div class="workshop-main">${guidance}<div class="workshop-marbles">${materials}</div></div>
        <div class="workshop-actions">${button(skipInitial ? 'skip-launch' : 'launch', skipInitial ? `跳过并投下 ${n} 枚` : reveal?.active ? '先看完或跳过扫光' : `投下 ${n} 枚`, { primary: true, disabled: !!reveal?.active && !skipInitial })}
        ${state.regrind ? button('cancel', '返回') : (showEdit ? button('edit', editLabel, { highlight: true }) : '')}
        ${state.regrind ? '' : button('shop', '钉盘商店', { disabled: false })}
        ${!state.regrind && state.deferAllowed ? button('defer', '存好并继续') : ''}</div>`;
}

function slotChoices(game) {
    const ammo = game._workshopBattleReturn?.ammo || [];
    const base = game.workshop_getBaseMagazineForPack();
    return ammo.map((recipe, index) => {
        const origin = getWorkshopOrigin(recipe);
        const reason = getWorkshopRegrindSlotReason(recipe, ammo[index - 1], base);
        const disabledLabels = { missing_origin: '原料身份缺失', carry_only: '本轮清场留弹', combined_recipe: '内芯或组合配方', fused_recipe: '已合成的子弹' };
        const label = reason ? disabledLabels[reason] : workshopMarbleDisplay(origin.type).name;
        const bindings = origin?.runeSlots?.map(slot => slot.name || slot.runeId).join('、');
        const baseIndex = base.findIndex(entry => getWorkshopOrigin(entry)?.id === origin?.id);
        const summary = baseIndex >= 0
            ? `基础 ${formatShot(game, base, baseIndex)} · ${bindings ? `绑定 ${bindings}` : '无绑定符文'}`
            : '';
        return `<div class="workshop-slot-option">
            ${button('slot', `第 ${index + 1} 槽 · ${label}`, { value: index, disabled: !!reason })}
            ${summary ? `<small>${safe(summary)}</small>` : ''}
        </div>`;
    }).join('');
}

function getSettlementContent(game, state) {
    if (!state.regrind) {
        if (state.ammoFusionSealed) {
            const slots = state.recipes.map((recipe, index) => `<article class="workshop-result">
                <strong>${index + 1} · ${safe(recipe._ammoFusion ? '合成弹' : getAmmoReadabilityProfile(recipe).shapeLabel)}</strong>
                <small>${safe(getAmmoReadabilityProfile(recipe).entries.map(attr => attr.name + '+' + attr.value).join(' · ') || '直接伤害')}</small>
                <span class="workshop-shot-metric">${shotMetric(game, state.recipes, index)}</span></article>`).join('');
            return `<div class="workshop-results" aria-label="已合成的待装弹匣">${slots}</div><div class="workshop-actions">
                ${button('emplace', '装填 ' + state.recipes.length + ' 枚并出战', { primary: true })}${button('trial', '试射待装弹匣')}</div>`;
        }
        const cards = state.recipes.map((recipe, index) =>
            `<article class="workshop-result workshop-result-bead">
                <strong>${marbleBadge(index)} ${safe(workshopMarbleDisplay(recipe._marbleType).name)}</strong>
                <small>${safe(getAmmoReadabilityProfile(recipe).entries.slice(0, 2)
                    .map(attr => `${attr.name}+${attr.value}`).join('、') || '无附加属性')}</small>
                <span class="workshop-shot-metric">${shotMetric(game, state.recipes, index)}</span>
            </article>`).join('');
        const action = state.chargedRecipes.length > 0 ? '对比并装填' : '装填并出战';
        const keepLegacy = game._workshopBattleReturn && !state.chargedRecipes.length
            ? button('keep-legacy', '沿用已装旧弹') : '';
        const overflowCount = Math.max(0, state.recipes.length - 3);
        const overflowHint = overflowCount > 0
            ? `<small>📦 本轮多珠出货（${state.recipes.length} 枚）：${state.chargedRecipes.length > 0 ? '对比后未入选弹药自动存入弹药库存' : `自动装入最优 3 枚出战，其余 ${overflowCount} 枚存入弹药库存`}</small>`
            : '';
        return `<div class="workshop-results" aria-label="研磨结果">${cards}</div>${overflowHint}
            <div class="workshop-actions">${button('emplace', action, { primary: true })}${button('trial', '进入试射')}${fusionEntry(game)}${keepLegacy}</div>`;
    }
    const original = game._workshopBattleReturn?.ammo || [];
    const slot = state.regrind.slot;
    const proposal = original.slice();
    proposal[slot] = state.recipes[0];
    const liveThrough = '确认换新后持续使用，直到再次换装';
    return `<div class="workshop-results workshop-slot-comparison" aria-label="同槽新旧比较">
        <article class="workshop-result"><strong>旧弹</strong><p class="workshop-shot-metric">${shotMetric(game, original, slot)}</p></article>
        <article class="workshop-result"><strong>新成品</strong><p class="workshop-shot-metric">${shotMetric(game, proposal, slot)}</p></article>
    </div>
    <small>${liveThrough}。两种选择均已用本次机会。</small>
    <div class="workshop-actions">${button('finish', `替换第 ${slot + 1} 槽`, { value: 'new', primary: true })}${button('trial', '进入试射')}
        ${button('finish', '保留旧弹', { value: 'old' })}</div>`;
}

function fusionEntry(game) {
    const context = getAmmoFusionContext(game);
    const canFuse = !!(context && !context.reason);
    if (!shouldShowPlinkoFusion(game, { canFuse })) return '';
    triggerFeatureTip(game, DISCLOSURE_KEYS.PLINKO_FUSION);
    return button('fusion', '合成子弹', { highlight: true });
}

function getProgressiveSettlement(game, state) {
    const reveal = workshopSettlementStage(state);
    if (reveal >= state.recipes.length) return getSettlementContent(game, state);
    const recipe = state.recipes[reveal];
    const gain = state.presentation?.gains?.[reveal];
    const actual = gain && Object.entries(gain.attributes || {}).map(([type, amount]) => `${workshopMarbleDisplay(type).attributeName}+${amount}`);
    if (gain?.multicast) actual.push(`连射+${gain.multicast}`);
    const attrs = gain ? `本次获得 ${actual.join(' · ') || '无新增属性'}`
        : `配方含 ${getAmmoReadabilityProfile(recipe).entries.map(attr => `${attr.name}+${attr.value}`).join(' · ') || '直接伤害'}`;
    return `<div class="workshop-settlement-step" aria-label="逐枚查看成品">
        <div class="workshop-settlement-progress">${state.recipes.map((_, index) => `<span${index === reveal ? ' aria-current="step"' : ''}>${marbleBadge(index)}</span>`).join('')}</div>
        <article class="workshop-result"><strong>${marbleBadge(reveal)} ${safe(workshopMarbleDisplay(recipe._marbleType || state.marbleTypes[reveal]).name)}</strong>
            <p>${safe(attrs)}</p><p class="workshop-shot-metric">${shotMetric(game, state.recipes, reveal)}</p>
            <small>有效碰钉 ${recipe.finalHits || 0} 次</small></article>
        <div class="workshop-actions">${button('next-result', reveal < state.recipes.length - 1 ? '看下一枚' : '查看全部成品', { primary: true })}
            ${reveal < state.recipes.length - 1 ? button('all-results', '直接看全部') : ''}${button('trial', '直接试射')}
            ${state.regrind ? button('finish', '直接换新', { value: 'new' }) : button('emplace', '直接装填')}${fusionEntry(game)}</div>
        </div>`;
}

function getReviewContent(state, bead) {
    const rows = (state.contacts || []).filter(contact => bead == null || contact.index === bead)
        .map(contact => `<li>${safe(contactText(contact))}</li>`).join('');
    const group = state.marbleTypes.length > 1 ? `<div class="workshop-actions workshop-review-filter" aria-label="查看哪枚弹珠">
        ${button('review-bead', '全批', { value: 'all', pressed: bead == null })}
        ${state.marbleTypes.map((_, index) => button('review-bead', `第 ${index + 1} 枚`, {
            value: index, pressed: bead === index,
        })).join('')}
    </div>` : '';
    return `${group}<div class="workshop-review" tabindex="0" aria-label="碰钉记录">${(state.contacts || []).length >= CONTACT_LIMIT ? '<small>显示最近160次碰钉；所有实际收益均已计入成品。</small>' : ''}${rows ? `<ol>${rows}</ol>` : '<p>没有碰钉记录。</p>'}</div>
        <div class="workshop-actions">${button('review', '返回比较', { primary: true })}</div>`;
}

function positionWorkshopFlightBar(wrapper) {
    const style = getComputedStyle(wrapper);
    const width = wrapper.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = wrapper.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const boardWidth = Math.min(width, height * 9 / 16, 480);
    wrapper.classList.toggle('workshop-flight-side', (width - boardWidth) / 2 >= 168);
}

function getWorkshopInletLabels(ctx, launchX, width, count) {
    const baseSpread = Math.min(30, Math.max(16, width / 18));
    const spread = count > 3
        ? Math.min(baseSpread, Math.max(14, (width - 60) / Math.max(1, count - 1)))
        : baseSpread;
    const groups = new Map();
    for (let index = 0; index < count; index++) {
        const inlet = Math.max(20, Math.min(width - 20, launchX + (index - (count - 1) / 2) * spread));
        groups.set(inlet, (groups.get(inlet) || '') + marbleBadge(index));
    }
    const labels = [...groups].map(([inlet, text]) => {
        const atLeft = inlet === 20;
        const atRight = inlet === width - 20;
        const align = atLeft ? 'left' : atRight ? 'right' : 'center';
        const labelX = inlet + (atLeft ? 3 : atRight ? -3 : 0);
        ctx.textAlign = align;
        const metrics = ctx.measureText(text);
        const advance = atRight ? metrics.width : atLeft ? 0 : metrics.width / 2;
        const left = labelX - (metrics.actualBoundingBoxLeft ?? advance);
        const right = labelX + (metrics.actualBoundingBoxRight ?? metrics.width - advance);
        return { inlet, text, labelX, align, left, right, row: 0 };
    });
    const rows = [];
    // Keep isolated bead labels nearest their arrows when a combined label needs more room.
    for (const label of [...labels].sort((a, b) => a.text.length - b.text.length)) {
        const clear = rows.findIndex(row => row.every(other =>
            label.right + 2 <= other.left || other.right + 2 <= label.left));
        label.row = clear === -1 ? rows.length : clear;
        (rows[label.row] ??= []).push(label);
    }
    return labels;
}

export const workshop_regrind_hud = {
    workshop_setFlightLayout(status) {
        const wrapper = document.getElementById('app-wrapper');
        if (!wrapper) return null;
        let bar = wrapper.querySelector('#workshop-flight-bar');
        // [Ver 15.1] 战斗阶段绝不在顶部塞回研磨控制条，仅收集研磨阶段启用飞行控制条
        const reserve = this.phase !== 'combat' && (status === 'ready' || status === 'launched');
        wrapper.classList.toggle('workshop-flight-layout', reserve);
        wrapper.classList.toggle('workshop-flight-playing', status === 'launched');
        if (!reserve) {
            wrapper.classList.remove('workshop-flight-side');
            if (bar) {
                bar.hidden = true;
                delete bar.dataset.status;
            }
            this._workshopFlightObserver?.disconnect();
            this._workshopFlightObserver = null;
            return null;
        }
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'workshop-flight-bar';
            bar.className = 'workshop-guided-flight';
            bar.addEventListener('click', event => {
                const control = event.target.closest('[data-workshop-action]');
                const status = this.workshopState?.status;
                const action = control?.dataset.workshopAction;
                if (!action || this.isPaused
                    || (status !== 'launched' && !(status === 'ready' && action === 'regrind-pause'))) return;
                event.stopPropagation();
                this.workshop_handleRegrindAction(action, control);
            });
            wrapper.append(bar);
        }
        bar.hidden = false;
        positionWorkshopFlightBar(wrapper);
        if (!this._workshopFlightObserver) {
            this._workshopFlightObserver = new ResizeObserver(() => positionWorkshopFlightBar(wrapper));
            this._workshopFlightObserver.observe(wrapper);
        }
        return bar;
    },

    workshop_renderRegrindHud(hud, phaseGathering) {
        const state = this.workshopState;
        const { status, regrind } = state;
        this._workshopUsesGuides = true;
        hud.hidden = false;
        phaseGathering?.classList.add('workshop-active', 'workshop-guided');
        if (phaseGathering) phaseGathering.dataset.workshopStatus = status;
        document.body?.classList.add('workshop-phase-active', 'workshop-guidance-active');
        hud.dataset.status = status;
        const bar = this.workshop_setFlightLayout(status);
        if (status === 'ready' && bar && bar.dataset.status !== status) {
            bar.dataset.status = status;
            bar.innerHTML = button('pause', '暂停');
        }
        if (status === 'launched') {
            const last = state.contacts?.at(-1);
            hud.hidden = true;
            hud.replaceChildren();
            if (!bar) return;
            bar.dataset.status = status;
            bar.innerHTML = `<span class="workshop-flight-readout">
                    <span data-workshop-contact role="status">${safe(this.workshop_contactFeedback())}</span>
                    <span class="workshop-live-xp" data-workshop-live-xp></span>
                </span>
                ${button('speed', this._workshopPlayback === 'fast' ? '0.7×' : '快进 3×', { value: 'fast', pressed: this._workshopPlayback === 'fast' })}
                ${button('pause', this._workshopPlaybackPaused ? '继续' : '暂停', { pressed: !!this._workshopPlaybackPaused })}
                ${button('skip', '跳过')}`;
            return;
        }
        const title = regrind ? (regrind.slot == null ? '选择要借磨的旧槽'
            : `重新研磨第 ${regrind.slot + 1} 槽`)
            : state.source === 'run_shop_purchase'
                ? (state.marbleTypes.length === 3 ? '已购三珠 · 本局最多换三槽' : `已购 ${state.marbleTypes.length} 珠 · 本局最多换三槽`)
                : state.sourceLabel || workshopSourceLabel(state.source);
        let content;
        if (status === 'choice') {
            content = `<div class="workshop-slot-options">${slotChoices(this)}</div>
                <div class="workshop-actions">${button('cancel', '继续用旧弹')}</div>`;
        } else if (status === 'settled') {
            content = this._workshopReviewContacts ? getReviewContent(state, this._workshopReviewBead) : getProgressiveSettlement(this, state);
        } else {
            content = getReadyContent(this, state);
        }
        hud.innerHTML = `<div class="workshop-guided-title"><strong>${safe(title)}</strong>
            ${regrind && status === 'ready' ? button('slots', '换个旧槽') : ''}
            </div>${content}${this._workshopSaveFailed
                ? '<p role="alert">未能保存这次选择，请重试。</p>' : ''}`;
        this.workshop_syncEditorAvailability();
    },

    workshop_handleRegrindAction(action, buttonEl) {
        const value = buttonEl.dataset.value;
        const state = this.workshopState;
        switch (action) {
            case 'regrind-guide':
                if (Number.isFinite(this.workshop_regrindLaunches()[value])
                    && this.workshop_selectLaunchX(this.workshop_regrindLaunches()[value], value)) {
                    this.workshop_finishAimSelection();
                    this.workshop_focusGuide(value);
                }
                return;
            case 'regrind-slot': this.workshop_selectRegrindSlot(Number(value)); return;
            case 'regrind-slots':
                state.status = 'choice';
                state.regrind.slot = null;
                state.regrind.origin = null;
                state.marbleTypes = [];
                this.marbleQueue = [];
                this.marblesPool = [];
                this.selectedMarbles = [];
                this.workshop_renderHud();
                this.sys_saveRunState();
                return;
            case 'regrind-cancel': this.workshop_cancelRegrind(); return;
            case 'regrind-launch': this.workshop_requestLaunch(); return;
            case 'regrind-skip-launch': this.workshop_skipInitialRevealAndLaunch(); return;
            case 'regrind-edit': this.workshop_openEditor(); return;
            case 'regrind-shop':
                if (this.pinboardReveal?.active) this.pinboardReveal.skip?.();
                this.ui_showRunShop?.(null, { reason: 'regrind_hud', returnFocus: buttonEl });
                return;
            case 'regrind-defer': this.workshop_deferAndContinue(); return;
            case 'regrind-emplace': this.workshop_confirmEmplace(); return;
            case 'regrind-keep-legacy': this.workshop_keepLegacyAmmoAfterPack(); return;
            case 'regrind-finish': this.workshop_finishRegrind(value === 'new'); return;
            case 'regrind-fusion': openAmmoFusion(this, buttonEl); return;
            case 'regrind-next-result': this.workshop_advanceSettlement(); return;
            case 'regrind-all-results':
                state.presentation = { ...state.presentation, reveal: state.recipes.length };
                this.workshop_renderHud(); this.sys_saveRunState?.(); return;
            case 'regrind-trial':
                this.workshop_openTrial?.({ recipes: state.regrind
                    ? (this._workshopBattleReturn?.ammo || []).map((recipe, index) => index === state.regrind.slot ? state.recipes[0] : recipe)
                    : state.recipes,
                    oldRecipes: state.regrind ? this._workshopBattleReturn?.ammo || []
                        : state.chargedRecipes.length ? state.chargedRecipes : this._workshopBattleReturn?.ammo || [],
                    slot: state.regrind?.slot,
                    onConfirm: () => state.regrind ? this.workshop_finishRegrind(true) : this.workshop_confirmEmplace(),
                    onKeep: state.regrind ? () => this.workshop_finishRegrind(false) : null,
                    onClose: () => this.workshop_renderHud(),
                }); return;
            case 'regrind-pause':
                if (state.status === 'ready') { this.ui_openPause(); return; }
                this._workshopPlaybackPaused = !this._workshopPlaybackPaused;
                this.workshop_renderHud(); return;
            case 'regrind-skip':
                this._workshopPlayback = 'skip'; this._workshopPlaybackPaused = false;
                this.workshop_renderHud(); return;
            case 'regrind-speed':
                this._workshopPlayback = this._workshopPlayback === value ? null : value;
                this._workshopRegrindFastForward = this._workshopPlayback === 'fast';
                this.workshop_renderHud();
                document.querySelector(`[data-workshop-action="regrind-speed"][data-value="${value}"]`)?.focus({ preventScroll: true });
                return;
            case 'regrind-review':
                this._workshopReviewContacts = !this._workshopReviewContacts;
                this._workshopReviewBead = null;
                this._workshopReviewStep = 0;
                this.workshop_renderHud();
                document.querySelector('[data-workshop-action="regrind-review"]')?.focus({ preventScroll: true });
                return;
            case 'regrind-review-bead':
                this._workshopReviewContacts = true;
                this._workshopReviewBead = value === 'all' ? null : Number(value);
                this._workshopReviewStep = 0;
                this.workshop_renderHud();
                document.querySelector('[data-workshop-action="regrind-replay-track"]')?.focus({ preventScroll: true });
                return;
            case 'regrind-replay-track':
                this._workshopReviewStep = 0;
                return;
        }
    },

    workshop_focusGuide(value) {
        document.querySelector(`[data-workshop-action="regrind-guide"][data-value="${value}"]`)?.focus();
    },

    workshop_noteContact(index, type, guide = null) {
        const state = this.workshopState;
        if (!this._workshopUsesGuides || state?.status !== 'launched' || !Number.isInteger(index)) return;
        const step = this._workshopPhysicsFrame || 0;
        const previous = state.contacts?.findLast(contact => contact.index === index);
        const combo = previous && step - previous.step <= 36 ? (previous.combo || 1) + 1 : 1;
        const record = { index, type, guide, step, combo };
        if (!state.contacts) state.contacts = [];
        if (state.contacts.length >= CONTACT_LIMIT) state.contacts.shift();
        state.contacts.push(record);
        if (guide) this._workshopGuidePulse = { guide, frame: this._workshopPhysicsFrame || 0 };
        const indicator = document.querySelector('[data-workshop-contact]');
        if (indicator) indicator.textContent = this.workshop_contactFeedback();
    },

    workshop_recordTrajectory() {
        const step = this._workshopPhysicsFrame;
        const track = this.workshopState?.trajectory;
        if (!Array.isArray(track) || track.length >= 1200 || (step - 1) % 3 !== 0 || !this.dropBalls?.length) return;
        track.push({ step, points: this.dropBalls.map(ball => ({
            x: Math.round(ball.pos.x),
            y: Math.round(ball.pos.y),
            index: ball.session?.marbleIndex ?? 0,
        })) });
    },

    workshop_drawReviewTrajectory(ctx) {
        const track = this.workshopState?.trajectory;
        if (!track?.length) return;
        this._workshopReviewStep = Math.min(track.at(-1).step, (this._workshopReviewStep || 0) + 1);
        const chosen = this._workshopReviewBead;
        const colors = ['#ffe8a1', '#8feaf0', '#e3bcfd', '#6ee7b7', '#fca5a5', '#fdba74', '#93c5fd', '#f9a8d4'];
        ctx.save();
        ctx.globalAlpha = 0.86;
        for (const { step, points } of track) {
            if (step > this._workshopReviewStep) break;
            for (const { x, y, index } of points) {
                if (chosen != null && index !== chosen) continue;
                ctx.fillStyle = colors[index % colors.length] || colors[0];
                ctx.fillRect(x - 1, y - 1, 3, 3);
            }
        }
        ctx.restore();
    },

    workshop_drawGuidedInlets(ctx) {
        const state = this.workshopState;
        const active = state?.status === 'ready' || state?.status === 'launched';
        if (!ctx || !this._workshopUsesGuides || !active) return false;
        const count = state.marbleTypes.length;
        const targets = this.workshop_regrindTargets?.() || {};
        const pulse = this._workshopGuidePulse;
        const recent = pulse && this._workshopPhysicsFrame - pulse.frame < 16 ? pulse.guide : null;
        const selected = this.pinboardReveal?.active ? null : targets[recent || state.aimGuide];
        ctx.save();
        ctx.lineWidth = 2;
        if (selected) {
            const x = selected.pos?.x ?? (selected.x + selected.x2) / 2;
            const y = selected.pos?.y ?? (selected.y + selected.y2) / 2;
            ctx.strokeStyle = '#ffe8a1';
            ctx.beginPath();
            ctx.moveTo(x, y - 10);
            ctx.lineTo(x + 10, y);
            ctx.lineTo(x, y + 10);
            ctx.lineTo(x - 10, y);
            ctx.closePath();
            ctx.stroke();
        }
        ctx.fillStyle = '#ffe8a1';
        ctx.strokeStyle = '#24180d';
        ctx.font = 'bold 13px sans-serif';
        const labels = getWorkshopInletLabels(ctx, state.launchX, this.width, count);
        for (const label of labels) {
            const { inlet, text, labelX, align, row } = label;
            ctx.beginPath();
            ctx.moveTo(inlet - 6, 20);
            ctx.lineTo(inlet + 6, 20);
            ctx.lineTo(inlet, 28);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.textAlign = align;
            ctx.fillText(text, labelX, row === 0 ? 17 : 39 + (row - 1) * 14);
        }
        ctx.restore();
        return true;
    },
};
