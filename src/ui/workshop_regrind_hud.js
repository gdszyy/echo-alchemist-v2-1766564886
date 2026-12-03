import { getAmmoReadabilityProfile } from '../utils/ammo_readability.js';
import { readQueuedShot } from '../combat/emplacement_load.js';
import { getWorkshopOrigin, getWorkshopRegrindSlotReason } from '../workshop_regrind.js';
import { workshopMarbleDisplay, workshopSourceLabel } from '../workshop_flow.js';

const LABELS = { heavy: '增幅钉', volley: '连射槽' };
const MARBLE_NUMBERS = ['①', '②', '③'];
const CONTACT_LIMIT = 160;

function safe(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

function button(action, label, { primary = false, value, pressed, disabled = false } = {}) {
    const name = ['launch', 'edit', 'defer', 'emplace'].includes(action) ? action : `regrind-${action}`;
    return `<button type="button" aria-label="${safe(label)}" class="workshop-action${primary ? ' workshop-action-primary' : ''}" data-workshop-action="${name}"${value == null ? '' : ` data-value="${safe(value)}"`}${pressed == null ? '' : ` aria-pressed="${pressed}"`}${disabled ? ' disabled' : ''}>${safe(label)}</button>`;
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
    const card = MARBLE_NUMBERS[contact.index] || String(contact.index + 1);
    return contact.guide === 'volley' ? `${card} 穿过连射槽`
        : `${card} 碰到${contact.guide === 'heavy' ? '增幅钉' : titleForType(contact.type)}`;
}

function getReadyContent(game, state) {
    const lane = state.aimGuide;
    const threatened = game.enemies?.some(enemy => enemy.active && enemy.affixes?.includes?.('lowDamageImmune'));
    const affected = state.marbleTypes.length > 1 ? ' · 主要对准②' : '';
    const current = lane ? `${LABELS[lane]}${affected}` : '自由投位';
    const guidance = `
        <div class="workshop-guide" role="group" aria-label="往哪投？">
            <strong>往哪投？</strong>
            <div class="workshop-guide-options">
                ${button('guide', '增幅钉 · 提高每发伤害', { value: 'heavy', pressed: lane === 'heavy' })}
                ${button('guide', '连射槽 · 争取多发', { value: 'volley', pressed: lane === 'volley' })}
            </div>
            <small>${safe(current)}${lane && state.marbleTypes.length > 1 ? ' · 本批可争取' : ''}
                ${threatened ? ' · 敌阵有低伤免疫' : ''}</small>
        </div>`;
    const materials = state.marbleTypes.map((type, index) => {
        const display = workshopMarbleDisplay(type);
        return `<span class="workshop-marble" style="--marble-color:${safe(display.color)}">
            <b>${MARBLE_NUMBERS[index]}</b><i aria-hidden="true">${safe(display.icon)}</i><strong>${safe(display.name)}</strong>
        </span>`;
    }).join('');
    const n = state.marbleTypes.length;
    return `<div class="workshop-main">${guidance}<div class="workshop-marbles">${materials}</div></div>
        <div class="workshop-actions">${button('launch', `投下 ${n} 枚`, { primary: true })}
        ${state.regrind ? button('cancel', '返回') : button('edit', '编辑钉板')}
        ${!state.regrind && state.deferAllowed ? button('defer', '存好并继续') : ''}</div>`;
}

function slotChoices(game) {
    const ammo = game._workshopBattleReturn?.ammo || [];
    const base = game.workshop_getBaseMagazineForPack();
    return ammo.map((recipe, index) => {
        const origin = getWorkshopOrigin(recipe);
        const reason = getWorkshopRegrindSlotReason(recipe, ammo[index - 1], base);
        const disabledLabels = { missing_origin: '原料身份缺失', carry_only: '本轮清场留弹', combined_recipe: '内芯或组合配方' };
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
        const cards = state.recipes.map((recipe, index) =>
            `<button class="workshop-result workshop-result-bead" type="button" data-workshop-action="regrind-review-bead"
                data-value="${index}" aria-label="回看第 ${index + 1} 枚碰钉">
                <strong>${MARBLE_NUMBERS[index]} ${safe(workshopMarbleDisplay(recipe._marbleType).name)}</strong>
                <small>${safe(getAmmoReadabilityProfile(recipe).entries.slice(0, 2)
                    .map(attr => `${attr.name}+${attr.value}`).join('、') || '无附加属性')}</small>
                <span class="workshop-shot-metric">${shotMetric(game, state.recipes, index)}</span>
            </button>`).join('');
        const action = state.chargedRecipes.length > 0 ? '对比并装填' : '装填并出战';
        const keepLegacy = game._workshopBattleReturn && !state.chargedRecipes.length
            ? button('keep-legacy', '沿用已装旧弹') : '';
        return `<div class="workshop-results" aria-label="研磨结果">${cards}</div>
            <div class="workshop-actions">${button('emplace', action, { primary: true })}${keepLegacy}${button('review', '回看碰钉')}</div>`;
    }
    const original = game._workshopBattleReturn?.ammo || [];
    const slot = state.regrind.slot;
    const proposal = original.slice();
    proposal[slot] = state.recipes[0];
    const liveThrough = `第 ${game.round}、${game.round + 1} 回合生效，第 ${game.round + 2} 回合恢复`;
    return `<div class="workshop-results workshop-slot-comparison" aria-label="同槽新旧比较">
        <article class="workshop-result"><strong>旧弹</strong><p class="workshop-shot-metric">${shotMetric(game, original, slot)}</p></article>
        <article class="workshop-result"><strong>新成品</strong><p class="workshop-shot-metric">${shotMetric(game, proposal, slot)}</p></article>
    </div>
    <small>${liveThrough}。两种选择均已用本次机会。</small>
    <div class="workshop-actions">${button('finish', `替换第 ${slot + 1} 槽`, { primary: true, value: 'new' })}
        ${button('finish', '保留旧弹', { value: 'old' })}${button('review', '回看碰钉')}</div>`;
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
    return `${group}<div class="workshop-review" tabindex="0" aria-label="碰钉记录">${rows ? `<ol>${rows}</ol>` : '<p>没有碰钉记录。</p>'}</div>
        <div class="workshop-actions">${button('replay-track', '重播轨迹')}${button('review', '返回比较', { primary: true })}</div>`;
}

export const workshop_regrind_hud = {
    workshop_renderRegrindHud(hud, phaseGathering) {
        const state = this.workshopState;
        const { status, regrind } = state;
        this._workshopUsesGuides = true;
        hud.hidden = false;
        phaseGathering?.classList.add('workshop-active', 'workshop-guided');
        if (phaseGathering) phaseGathering.dataset.workshopStatus = status;
        document.body?.classList.add('workshop-phase-active', 'workshop-guidance-active');
        hud.dataset.status = status;
        if (status === 'launched') {
            const last = state.contacts?.at(-1);
            hud.innerHTML = `<div class="workshop-guided-flight"><span data-workshop-contact role="status">${last ? safe(contactText(last)) : '弹珠下落中'}</span>
                ${button('speed', '慢看 ½×', { value: 'slow', pressed: this._workshopPlayback === 'slow' })}
                ${button('speed', '快进', { value: 'fast', pressed: this._workshopPlayback === 'fast' })}</div>`;
            return;
        }
        const title = regrind ? (regrind.slot == null ? '选择要借磨的旧槽'
            : `借磨第 ${regrind.slot + 1} 槽 · 本轮和下轮`)
            : state.source === 'run_shop_purchase' ? '已购三珠 · 本局最多换三槽'
                : state.sourceLabel || workshopSourceLabel(state.source);
        let content;
        if (status === 'choice') {
            content = `<div class="workshop-slot-options">${slotChoices(this)}</div>
                <div class="workshop-actions">${button('cancel', '继续用旧弹')}</div>`;
        } else if (status === 'settled') {
            content = this._workshopReviewContacts ? getReviewContent(state, this._workshopReviewBead) : getSettlementContent(this, state);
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
                if (this.workshop_selectLaunchX(this.workshop_regrindLaunches()[value], value)) {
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
            case 'regrind-edit': this.workshop_openEditor(); return;
            case 'regrind-defer': this.workshop_deferAndContinue(); return;
            case 'regrind-emplace': this.workshop_confirmEmplace(); return;
            case 'regrind-keep-legacy': this.workshop_keepLegacyAmmoAfterPack(); return;
            case 'regrind-finish': this.workshop_finishRegrind(value === 'new'); return;
            case 'regrind-speed':
                this._workshopPlayback = this._workshopPlayback === value ? null : value;
                this._workshopRegrindFastForward = this._workshopPlayback === 'fast';
                this.workshop_renderHud();
                document.querySelector(`[data-workshop-action="regrind-speed"][data-value="${value}"]`)?.focus();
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
        const record = { index, type, guide };
        if (!state.contacts) state.contacts = [];
        if (state.contacts.length < CONTACT_LIMIT) state.contacts.push(record);
        if (guide) this._workshopGuidePulse = { guide, frame: this._workshopPhysicsFrame || 0 };
        const indicator = document.querySelector('[data-workshop-contact]');
        if (indicator) indicator.textContent = contactText(record);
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
        const colors = ['#ffe8a1', '#8feaf0', '#e3bcfd'];
        ctx.save();
        ctx.globalAlpha = 0.86;
        for (const { step, points } of track) {
            if (step > this._workshopReviewStep) break;
            for (const { x, y, index } of points) {
                if (chosen != null && index !== chosen) continue;
                ctx.fillStyle = colors[index] || colors[0];
                ctx.fillRect(x - 1, y - 1, 3, 3);
            }
        }
        ctx.restore();
    },

    workshop_drawGuidedInlets(ctx) {
        const state = this.workshopState;
        const active = state?.status === 'ready' || state?.status === 'launched';
        if (!ctx || !this._workshopUsesGuides || !active) return false;
        const launches = this.workshop_regrindLaunches();
        const count = state.marbleTypes.length;
        const pulse = this._workshopGuidePulse;
        const highlight = pulse && this._workshopPhysicsFrame - pulse.frame < 16 ? pulse.guide : null;
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = highlight === 'heavy' || state.aimGuide === 'heavy' ? '#ffe8a1' : '#ad9162';
        const x = launches.heavy + 4;
        ctx.beginPath();
        ctx.moveTo(x, 34);
        ctx.lineTo(x + 10, 44);
        ctx.lineTo(x, 54);
        ctx.lineTo(x - 10, 44);
        ctx.closePath();
        ctx.stroke();
        ctx.strokeStyle = highlight === 'volley' || state.aimGuide === 'volley' ? '#ffe8a1' : '#ad9162';
        for (const sign of [-1, 1]) {
            const gateX = launches.volley + sign * 33;
            ctx.beginPath();
            ctx.moveTo(gateX - sign * 7, 65);
            ctx.lineTo(gateX, 65);
            ctx.lineTo(gateX, 79);
            ctx.lineTo(gateX - sign * 7, 79);
            ctx.stroke();
        }
        if (active) {
            const spread = Math.min(30, Math.max(16, this.width / 18));
            ctx.fillStyle = '#ffe8a1';
            ctx.strokeStyle = '#24180d';
            ctx.textAlign = 'center';
            ctx.font = 'bold 13px sans-serif';
            for (let i = 0; i < count; i++) {
                const inlet = Math.max(20, Math.min(this.width - 20, state.launchX + (i - (count - 1) / 2) * spread));
                ctx.beginPath();
                ctx.moveTo(inlet - 6, 20);
                ctx.lineTo(inlet + 6, 20);
                ctx.lineTo(inlet, 28);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                ctx.fillText(String(i + 1), inlet, 17);
            }
        }
        ctx.restore();
        return true;
    },
};
