import {
    cleanPinboard,
    confirmPinboardInfusion,
    countCleanablePinboardPegs,
    previewPinboardInfusion,
} from '../pinboard_collection.js';
import { RUNE_DB, getPegInfusionBlockReason } from '../rune_config.js';
import { getRuneId } from '../rune_system.js';
import { showToast } from '../utils/math_utils.js';
import { createWorkshopEditorDraft } from './workshop_editor.js';

const mountedLayers = new WeakSet();
const previewOverlays = new WeakMap();
const activeDragSessions = new WeakMap();

function clearPreviewOverlay(game) {
    const overlay = previewOverlays.get(game);
    if (!overlay) return;
    overlay.observer?.disconnect();
    window.removeEventListener('resize', overlay.draw);
    window.removeEventListener('scroll', overlay.draw, true);
    overlay.canvas.remove();
    previewOverlays.delete(game);
}

// @perf-impact: An editor-only transparent canvas redraws on input/resize, never
// ticks physics or allocates particles; its DPR is bounded at two on all tiers.
function drawPreviewOverlay(game) {
    const preview = game.pinboardInfusionPreview;
    const layer = document.getElementById('module-editor-layer');
    const board = game.canvas || document.getElementById('gameCanvas');
    if (!game._moduleEditorActive || !preview?.ok || !layer || !board) {
        clearPreviewOverlay(game);
        return;
    }
    let overlay = previewOverlays.get(game);
    if (!overlay || overlay.canvas.parentElement !== layer) {
        clearPreviewOverlay(game);
        const canvas = document.createElement('canvas');
        canvas.className = 'we-infusion-preview';
        canvas.setAttribute('aria-hidden', 'true');
        layer.prepend(canvas);
        const draw = () => drawPreviewOverlay(game);
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(draw) : null;
        observer?.observe(board);
        window.addEventListener('resize', draw);
        window.addEventListener('scroll', draw, true);
        overlay = { canvas, draw, observer };
        previewOverlays.set(game, overlay);
    }
    const rect = board.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const canvas = overlay.canvas;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    Object.assign(canvas.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
    });
    const context = canvas.getContext('2d');
    context.scale(canvas.width / Math.max(1, game.width), canvas.height / Math.max(1, game.height));
    context.save();
    context.fillStyle = 'rgba(212, 166, 68, 0.14)';
    context.strokeStyle = '#d4a644';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(preview.center.x, preview.center.y, preview.radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    context.setLineDash([5, 4]);
    context.strokeStyle = 'rgba(254, 240, 138, 0.78)';
    context.lineWidth = 1.4;
    context.beginPath();
    context.arc(preview.center.x, preview.center.y, Math.max(8, preview.radius * 0.72), 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);

    for (const target of preview.targets) {
        context.strokeStyle = 'rgba(212, 166, 68, 0.55)';
        context.lineWidth = 1.2;
        context.beginPath();
        context.arc(target.x, target.y, 10, 0, Math.PI * 2);
        context.stroke();

        context.strokeStyle = '#fef08a';
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(target.x, target.y, 6.5, 0, Math.PI * 2);
        context.stroke();
    }
    context.restore();
}

const controlsHtml = `
    <div class="we-infusion-buttons" data-infusion-tools>
        <span class="we-infusion-drag-title">✦ 拖拽符文到钉盘直接铭刻（也可点选后点钉盘）</span>
        <div class="we-infusion-actions-row">
            <button type="button" class="we-primary we-infusion-confirm" data-infusion-action="confirm" hidden disabled>确认铭刻</button>
            <button type="button" class="we-secondary" data-infusion-action="clean" data-we-focus="infusion-clean"></button>
        </div>
    </div>
    <div class="we-infusion-tray" data-infusion-tray role="list" aria-label="可铭刻符文拖拽区"></div>
    <div class="we-preview-copy" id="we-infusion-status" role="status"></div>
`;

function renderRuneTray(game, controls) {
    const state = game._moduleEditorState;
    const tray = controls.querySelector('[data-infusion-tray]');
    if (!tray || !state) return;
    tray.innerHTML = '';

    const runes = Array.isArray(state.draft?.runes) ? state.draft.runes : [];
    const activeRuneIndex = state.pinboardInfusion?.runeIndex;
    let engravableCount = 0;
    let blockedCount = 0;

    runes.forEach((rune, index) => {
        const def = RUNE_DB.find(item => item.id === getRuneId(rune));
        if (!def) return;
        const elem = def.element || def.baseStat;
        const blockReason = getPegInfusionBlockReason(elem);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.dataset.runeIndex = String(index);
        chip.dataset.runeName = def.name;
        chip.dataset.runeIcon = def.icon || '✦';
        chip.setAttribute('role', 'listitem');
        if (blockReason) {
            blockedCount++;
            chip.className = 'we-rune-drag-chip is-blocked';
            chip.disabled = true;
            chip.dataset.blocked = 'true';
            chip.setAttribute('aria-disabled', 'true');
            chip.title = blockReason;
            chip.setAttribute('aria-label', `${def.name} Lv.${rune.level || 1} 不可铭刻：${blockReason}`);
            chip.innerHTML = `<span class="we-rune-chip-ico">🚫</span><span>${def.name} · 不可铭刻</span>`;
        } else {
            engravableCount++;
            const selected = activeRuneIndex === index;
            chip.className = `we-rune-drag-chip${selected ? ' is-selected' : ''}`;
            chip.setAttribute('aria-pressed', selected ? 'true' : 'false');
            chip.setAttribute('aria-label', `拖拽或点选 ${def.name} Lv.${rune.level || 1} 到钉盘铭刻`);
            chip.innerHTML = `<span class="we-rune-chip-ico">${def.icon || '✦'}</span><span>${def.name} Lv.${rune.level || 1}</span>`;
        }
        tray.appendChild(chip);
    });

    if (engravableCount === 0) {
        const empty = document.createElement('span');
        empty.className = 'we-infusion-empty';
        empty.textContent = blockedCount > 0
            ? '当前持有的特殊符文（超载/激光/闪电/回响等）不可直接转化钉子，请在 3×3 符文盘装配使用。'
            : '暂无可用符文。';
        tray.appendChild(empty);
    }
}

function updateControls(game, controls, { skipTrayRebuild = false } = {}) {
    const state = game._moduleEditorState;
    const infusion = state.pinboardInfusion;
    const preview = game.pinboardInfusionPreview;
    const busy = state.committing || state.applied || state.pendingOperation?.result?.ok;
    const stock = Math.max(0, Number(game.pinboardCleaners) || 0);
    const clean = controls.querySelector('[data-infusion-action="clean"]');
    const confirmBtn = controls.querySelector('[data-infusion-action="confirm"]');
    const status = controls.querySelector('#we-infusion-status');

    controls.parentElement?.toggleAttribute('data-infusion-active', Boolean(infusion.dragging));
    if (!skipTrayRebuild && !infusion.dragging) {
        renderRuneTray(game, controls);
    }

    const canConfirmTap = !infusion.dragging && !busy && Boolean(preview?.ok && preview.eligibleCount > 0);
    if (confirmBtn) {
        confirmBtn.hidden = !(infusion.selected && Number.isInteger(infusion.runeIndex));
        confirmBtn.disabled = !canConfirmTap;
        confirmBtn.textContent = canConfirmTap
            ? `确认铭刻 (${preview.guaranteedCount}+)`
            : '点上方钉盘选点';
    }

    const cleanable = !infusion.dragging && stock > 0 && countCleanablePinboardPegs(game) > 0;
    if (clean) {
        clean.disabled = Boolean(busy) || !cleanable;
        clean.textContent = `清洗钉盘 · ${stock} 剂`;
        clean.title = stock ? (cleanable ? '使用 1 件清洗剂' : '在场钉盘没有可清洗属性') : '需要 1 件清洗剂';
    }

    const summary = preview?.ok
        ? (infusion.dragging
            ? `松手铭刻：保底 ${preview.guaranteedCount} 颗 · 圈内白钉 ${preview.eligibleCount} 颗`
            : `已选落点：保底 ${preview.guaranteedCount} 颗 · 圈内白钉 ${preview.eligibleCount} 颗，点「确认铭刻」生效`)
        : '';
    const cleanNote = !infusion.dragging && stock > 0 && !cleanable ? '在场钉盘没有可清洗属性。' : '';
    if (status) {
        status.textContent = infusion.message || summary || cleanNote;
        status.hidden = !status.textContent;
    }
    drawPreviewOverlay(game);
}

export function resetPinboardInfusion(game) {
    game.pinboardInfusionPreview = null;
    clearPreviewOverlay(game);
    const drag = activeDragSessions.get(game);
    if (drag?.ghost?.parentNode) drag.ghost.remove();
    activeDragSessions.delete(game);
    if (game._moduleEditorState) {
        game._moduleEditorState.pinboardInfusion = { runeIndex: null, dragging: false, message: '' };
    }
}

export function selectPinboardInfusionCenter(game, center) {
    const infusion = game._moduleEditorState?.pinboardInfusion;
    if (!game._moduleEditorActive || !Number.isInteger(infusion?.runeIndex)) return false;

    const preview = previewPinboardInfusion(game, infusion.runeIndex, center);
    game.pinboardInfusionPreview = preview.ok ? preview : null;
    if (preview.ok) infusion.center = preview.center;
    infusion.message = preview.ok ? '' : (preview.reason || '圆心预览不可用');
    const controls = document.querySelector('#module-editor-layer .we-infusion');
    if (controls) updateControls(game, controls, { skipTrayRebuild: Boolean(infusion.dragging) });
    return true;
}

function handleAction(game, controls, action) {
    const state = game._moduleEditorState;
    if (!state || state.committing || state.applied || state.pendingOperation?.result?.ok) return;
    if (action === 'confirm') {
        const preview = game.pinboardInfusionPreview;
        if (!preview?.ok || preview.eligibleCount <= 0) return;
        const runeIndex = state.pinboardInfusion?.runeIndex;
        const rune = Number.isInteger(runeIndex) ? state.draft?.runes?.[runeIndex] : null;
        const def = rune ? RUNE_DB.find(item => item.id === getRuneId(rune)) : null;
        const result = confirmPinboardInfusion(game, preview.token);
        if (result.ok) {
            resetPinboardInfusion(game);
            state.draft = createWorkshopEditorDraft(game, state.draft.cfg);
            game._ui_updatePinboardFusionDisplay?.();
            game.ui_renderModuleEditorControls();
            showToast(`已铭刻「${def?.name || '符文'}」：同化 ${result.affected} 颗白钉`);
            return;
        }
        state.pinboardInfusion.message = result.reason || '铭刻未完成';
        updateControls(game, controls);
        return;
    }
    if (action !== 'clean') return;

    const result = cleanPinboard(game);
    state.pinboardInfusion.message = result.ok ? `已清洗 ${result.cleared} 颗钉。` : (result.reason || '清洗未完成');
    if (result.ok) {
        state.draft = createWorkshopEditorDraft(game, state.draft.cfg);
        game._ui_updatePinboardFusionDisplay?.();
        game.ui_renderModuleEditorControls();
    } else {
        updateControls(game, controls);
    }
}

function startRuneDrag(game, chip, startEvent) {
    const state = game._moduleEditorState;
    if (!state || state.committing || state.applied || state.pendingOperation?.result?.ok) return;
    if (chip.disabled || chip.dataset.blocked === 'true') {
        const msg = chip.title || '该符文不可直接铭刻为钉子';
        state.pinboardInfusion.message = msg;
        showToast(msg);
        const controls = document.querySelector('#module-editor-layer .we-infusion');
        if (controls) updateControls(game, controls);
        return;
    }
    const runeIndex = Number(chip.dataset.runeIndex);
    if (!Number.isInteger(runeIndex)) return;

    const wasSelectedSame = !state.pinboardInfusion?.dragging && state.pinboardInfusion?.runeIndex === runeIndex && state.pinboardInfusion?.selected;
    resetPinboardInfusion(game);
    game._moduleEditorPlacementPreview = null;
    state.pinboardInfusion = { runeIndex, dragging: true, selected: false, message: '' };

    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    let moved = false;

    const ghost = document.createElement('div');
    ghost.className = 'we-rune-drag-ghost';
    ghost.textContent = `${chip.dataset.runeIcon || '✦'} ${chip.dataset.runeName || '符文'}`;
    ghost.style.left = `${startX}px`;
    ghost.style.top = `${startY}px`;
    document.body.appendChild(ghost);
    activeDragSessions.set(game, { runeIndex, runeName: chip.dataset.runeName || '符文', ghost });

    const updatePreviewAtClient = (clientX, clientY) => {
        ghost.style.left = `${clientX}px`;
        ghost.style.top = `${clientY}px`;
        const board = game.canvas || document.getElementById('gameCanvas');
        const rect = board?.getBoundingClientRect?.();
        if (rect && rect.width > 0 && rect.height > 0
            && clientX >= rect.left && clientX <= rect.right
            && clientY >= rect.top && clientY <= rect.bottom) {
            const pt = {
                x: (clientX - rect.left) * (game.width / rect.width),
                y: (clientY - rect.top) * (game.height / rect.height),
            };
            selectPinboardInfusionCenter(game, pt);
        } else {
            game.pinboardInfusionPreview = null;
            clearPreviewOverlay(game);
        }
    };

    const finishDrag = (ev, cancelled = false) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (ghost.parentNode) ghost.remove();
        activeDragSessions.delete(game);

        if (!cancelled && ev && moved) {
            updatePreviewAtClient(ev.clientX, ev.clientY);
        }
        const preview = game.pinboardInfusionPreview;
        if (!cancelled && moved && preview?.ok && preview.eligibleCount > 0) {
            const result = confirmPinboardInfusion(game, preview.token);
            if (result.ok) {
                resetPinboardInfusion(game);
                state.draft = createWorkshopEditorDraft(game, state.draft.cfg);
                game._ui_updatePinboardFusionDisplay?.();
                game.ui_renderModuleEditorControls();
                showToast(`已铭刻「${chip.dataset.runeName || '符文'}」：同化 ${result.affected} 颗白钉`);
                return;
            }
            state.pinboardInfusion.message = result.reason || '铭刻未完成';
        }
        if (!cancelled && !moved) {
            if (wasSelectedSame) {
                resetPinboardInfusion(game);
            } else {
                state.pinboardInfusion = {
                    runeIndex,
                    dragging: false,
                    selected: true,
                    message: `已选「${chip.dataset.runeName || '符文'}」，点击上方钉盘白钉区域即可预览并铭刻`,
                };
            }
            const controls = document.querySelector('#module-editor-layer .we-infusion');
            if (controls) updateControls(game, controls);
            return;
        }
        resetPinboardInfusion(game);
        const controls = document.querySelector('#module-editor-layer .we-infusion');
        if (controls) updateControls(game, controls);
    };

    const onMove = (ev) => {
        ev.preventDefault?.();
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) {
            moved = true;
            const panel = document.querySelector('#module-editor-layer .we-panel');
            panel?.setAttribute('data-infusion-active', 'true');
        }
        if (moved) updatePreviewAtClient(ev.clientX, ev.clientY);
    };
    const onUp = (ev) => finishDrag(ev, false);
    const onCancel = (ev) => finishDrag(ev, true);

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp, { once: true });
    window.addEventListener('pointercancel', onCancel, { once: true });
}

export function mountPinboardInfusionControls(game) {
    const layer = document.getElementById('module-editor-layer');
    const panel = layer?.querySelector('.we-panel');
    const state = game._moduleEditorState;
    if (!panel || !state || panel.querySelector('.we-infusion')) return;
    state.pinboardInfusion ||= { runeIndex: null, dragging: false, message: '' };

    const controls = document.createElement('section');
    controls.className = 'we-infusion';
    controls.setAttribute('aria-label', '钉盘拖拽铭刻与清洗');
    controls.innerHTML = controlsHtml;
    panel.insertBefore(controls, panel.querySelector('.we-footer'));
    updateControls(game, controls);

    if (mountedLayers.has(layer)) return;
    mountedLayers.add(layer);
    layer.addEventListener('click', event => {
        const button = event.target.closest('[data-infusion-action]');
        if (button && !button.disabled) handleAction(game, button.closest('.we-infusion'), button.dataset.infusionAction);
    });
    layer.addEventListener('pointerdown', event => {
        const chip = event.target.closest('.we-rune-drag-chip');
        if (!chip) return;
        event.preventDefault();
        event.stopPropagation();
        startRuneDrag(game, chip, event);
    });
}
