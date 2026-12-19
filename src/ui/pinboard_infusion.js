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

const previewOverlays = new WeakMap();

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
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    Object.assign(canvas.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
    });
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, width, height);
    context.save();
    context.scale(width / Math.max(1, game.width), height / Math.max(1, game.height));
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
    <div class="we-infusion-tools">
        <span class="we-infusion-drag-title">拖拽符文到钉盘直接铭刻<br>也可点选落点后确认</span>
        <button type="button" class="we-secondary" data-infusion-action="clean" data-we-focus="infusion-clean"></button>
    </div>
    <div class="we-infusion-tray" data-infusion-tray></div>
    <div class="we-infusion-target">
        <span id="we-infusion-status" role="status"></span>
        <button type="button" class="we-infusion-confirm-btn" data-infusion-action="confirm" disabled>确认铭刻</button>
        <button type="button" class="we-secondary" data-infusion-action="cancel">取消选点</button>
    </div>
`;

function renderRuneTray(game, controls) {
    const state = game._moduleEditorState;
    const tray = controls.querySelector('[data-infusion-tray]');
    const groups = new Map();
    state.draft.runes.forEach((rune, index) => {
        const id = getRuneId(rune);
        const level = rune.level || 1;
        const key = `${id}::${level}`;
        if (groups.has(key)) {
            groups.get(key).count++;
            return;
        }
        const def = RUNE_DB.find(item => item.id === id);
        if (def) groups.set(key, { index, def, level, count: 1 });
    });

    const blocked = document.createElement('details');
    blocked.className = 'we-blocked-runes';
    const summary = document.createElement('summary');
    blocked.appendChild(summary);
    let blockedCount = 0;
    const hasTargets = !game.workshopState?.regrind && game._moduleEditor_getRunePreviewTargets({ count: 1 }).length > 0;
    for (const { index, def, level, count } of groups.values()) {
        const reason = getPegInfusionBlockReason(def.element || def.baseStat);
        const label = `${def.name} Lv.${level}`;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'we-rune-drag-chip';
        chip.dataset.runeIndex = String(index);
        chip.dataset.runeName = def.name;
        chip.dataset.weFocus = `chip-${index}`;
        chip.innerHTML = '<span class="we-rune-chip-ico"></span><span class="we-rune-label"></span><b></b>';
        chip.firstElementChild.textContent = def.icon || '✦';
        chip.querySelector('.we-rune-label').textContent = label;
        chip.lastElementChild.textContent = `×${count}`;
        if (reason) {
            blockedCount += count;
            chip.classList.add('is-blocked');
            chip.disabled = true;
            chip.title = reason;
            chip.setAttribute('aria-label', `${label} 不可铭刻：${reason}`);
            blocked.appendChild(chip);
            continue;
        }

        chip.setAttribute('aria-label', `点选或拖拽 ${label}，库存 ${count} 枚`);
        const row = document.createElement('div');
        row.className = 'we-infusion-row';
        const auto = document.createElement('button');
        auto.type = 'button';
        auto.className = 'we-auto-fuse';
        auto.dataset.weRuneIndex = String(index);
        auto.dataset.weFocus = `rune-${index}`;
        auto.disabled = !hasTargets;
        auto.textContent = hasTargets ? '自动融合' : '无可用钉';
        auto.setAttribute('aria-label', `自动融合 ${label}`);
        auto.setAttribute('aria-pressed', String(game._moduleEditorRunePreview?.inventoryIndex === index));
        row.append(chip, auto);
        tray.appendChild(row);
    }
    if (!tray.childElementCount) {
        const empty = document.createElement('div');
        empty.className = 'we-infusion-empty';
        empty.textContent = blockedCount ? '特殊符文请在 3×3 符文盘装配。' : '符文仓库为空';
        tray.appendChild(empty);
    }
    if (blockedCount) {
        summary.textContent = `不可铭刻的特殊符文 · ${blockedCount} 枚`;
        tray.appendChild(blocked);
    }
}

function updateControls(game, controls) {
    const infusion = game._moduleEditorState.pinboardInfusion;
    const preview = game.pinboardInfusionPreview;
    const targeting = infusion.selected || infusion.dragging;
    const panel = controls.closest('.we-panel');
    const previous = panel.dataset.infusionTargeting;
    panel.dataset.infusionTargeting = String(targeting);
    // Mount already paints both layers. During a drag only the circle moves.
    if (previous !== undefined && previous !== panel.dataset.infusionTargeting) {
        game._moduleEditor_drawOverlay(panel.closest('#module-editor-layer'));
    }
    const confirm = controls.querySelector('[data-infusion-action="confirm"]');
    confirm.disabled = !infusion.selected || !infusion.center || !preview?.ok;
    confirm.textContent = preview?.ok ? `确认铭刻 (${preview.guaranteedCount}+)` : '确认铭刻';
    const status = controls.querySelector('#we-infusion-status');
    status.textContent = infusion.message || (infusion.dragging
        ? '松手直接铭刻' : infusion.center ? `圈内白钉 ${preview.eligibleCount} 颗` : '点击上方钉盘选落点');
    drawPreviewOverlay(game);
}

export function resetPinboardInfusion(game) {
    game.pinboardInfusionPreview = null;
    clearPreviewOverlay(game);
    const state = game._moduleEditorState;
    if (!state) return;
    state.pinboardInfusion?.cleanup?.();
    state.pinboardInfusion = { runeIndex: null, dragging: false, selected: false };
}

function previewCenter(game, center, pinned) {
    const infusion = game._moduleEditorState.pinboardInfusion;
    const preview = previewPinboardInfusion(game, infusion.runeIndex, center);
    infusion.center = preview.ok && pinned ? preview.center : null;
    infusion.message = preview.ok ? '' : (preview.reason || '请重新选点');
    const controls = document.querySelector('#module-editor-layer .we-infusion');
    if (controls) updateControls(game, controls);
}

export function selectPinboardInfusionCenter(game, center) {
    const infusion = game._moduleEditorState?.pinboardInfusion;
    if (!game._moduleEditorActive || !Number.isInteger(infusion?.runeIndex)) return false;
    if (infusion.selected) previewCenter(game, center, true);
    return true;
}

function pointerCenter(game, event, dragging) {
    const board = game.canvas || document.getElementById('gameCanvas');
    const rect = board?.getBoundingClientRect();
    const x = event.clientX;
    const y = event.clientY - (dragging && event.pointerType === 'touch' ? 36 : 0);
    if (!rect?.width || !rect.height || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    return { x: (x - rect.left) * game.width / rect.width, y: (y - rect.top) * game.height / rect.height };
}

function beginSelection(game, controls, chip) {
    const state = game._moduleEditorState;
    resetPinboardInfusion(game);
    const infusion = state.pinboardInfusion;
    infusion.runeIndex = Number(chip.dataset.runeIndex);
    infusion.selected = true;
    // Pin a clicked preview until the next click. Moving to the confirm
    // button must not shift the chosen center or invalidate its token.
    const board = game.canvas || document.getElementById('gameCanvas');
    const hover = event => {
        if (event.pointerType === 'touch' || infusion.center || event.buttons) return;
        const point = pointerCenter(game, event, false);
        if (point) previewCenter(game, point, false);
    };
    board?.addEventListener('pointermove', hover);
    infusion.cleanup = () => board?.removeEventListener('pointermove', hover);
    updateControls(game, controls);
    controls.querySelector('[data-infusion-action="cancel"]').focus({ preventScroll: true });
}

function cancelTarget(game, controls) {
    const index = game._moduleEditorState.pinboardInfusion.runeIndex;
    resetPinboardInfusion(game);
    updateControls(game, controls);
    controls.querySelector(`[data-rune-index="${index}"]`)?.focus({ preventScroll: true });
}

function handleAction(game, controls, action) {
    const state = game._moduleEditorState;
    if (!state || state.committing || state.applied) return;
    if (action === 'cancel') return cancelTarget(game, controls);
    const infusion = state.pinboardInfusion;
    const preview = game.pinboardInfusionPreview;
    const cleaning = action === 'clean';
    if (!cleaning && (!preview?.ok || !infusion.center)) return;
    const result = cleaning ? cleanPinboard(game) : confirmPinboardInfusion(game, preview.token);
    if (!result.ok) {
        infusion.message = result.reason || '操作未完成';
        infusion.center = null;
        updateControls(game, controls);
        if (cleaning) game._moduleEditor_showNotice(infusion.message);
        return;
    }

    // The circle and cleaner operate on the live board. Rebase staged
    // placements by UID, without spending or duplicating an auto-fusion.
    const auto = game._moduleEditorRunePreview;
    if (!cleaning && auto) {
        if (auto.inventoryIndex === infusion.runeIndex) game._moduleEditorRunePreview = null;
        else if (auto.inventoryIndex > infusion.runeIndex) auto.inventoryIndex--;
    }
    resetPinboardInfusion(game);
    state.draft = createWorkshopEditorDraft(game, state.draft.cfg);
    state.workingDraft = state.workingDraft.refreshInstances(state.draft);
    state.fusionPegs = null;
    game._ui_updatePinboardFusionDisplay?.();
    game.ui_renderModuleEditorControls();
    showToast(cleaning ? `已清洗 ${result.cleared} 颗钉` : `已铭刻 ${result.affected} 颗白钉，额外命中 ${result.extraAffected} 颗`);
}

function startRuneDrag(game, controls, chip, start) {
    const state = game._moduleEditorState;
    if (!state || state.committing || state.applied || start.button !== 0 || start.isPrimary === false) return;
    start.preventDefault();
    start.stopPropagation();
    resetPinboardInfusion(game);
    const infusion = state.pinboardInfusion;
    const ghost = document.createElement('div');
    ghost.className = 'we-rune-drag-ghost';
    ghost.textContent = chip.dataset.runeName;

    const move = event => {
        if (event.pointerId !== start.pointerId) return;
        if (!infusion.dragging) {
            if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) <= 8) return;
            infusion.dragging = true;
            infusion.runeIndex = Number(chip.dataset.runeIndex);
            document.body.appendChild(ghost);
        }
        event.preventDefault();
        ghost.style.left = `${event.clientX}px`;
        ghost.style.top = `${event.clientY}px`;
        const point = pointerCenter(game, event, true);
        if (point) previewCenter(game, point, true);
        else {
            game.pinboardInfusionPreview = null;
            infusion.center = null;
            infusion.message = '拖到钉盘内';
            updateControls(game, controls);
        }
    };
    const finish = event => {
        if (event.pointerId !== start.pointerId) return;
        if (!infusion.dragging) return beginSelection(game, controls, chip);
        move(event);
        infusion.cleanup();
        infusion.dragging = false;
        if (!game.pinboardInfusionPreview?.ok) return cancelTarget(game, controls);
        infusion.selected = true;
        handleAction(game, controls, 'confirm');
    };
    const cancel = event => {
        if (event.pointerId == null || event.pointerId === start.pointerId) cancelTarget(game, controls);
    };
    infusion.cleanup = () => {
        ghost.remove();
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('blur', cancel);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
}

export function mountPinboardInfusionControls(game) {
    const state = game._moduleEditorState;
    const section = document.querySelector('#module-editor-layer .we-section');
    if (!section || state?.view !== 'runes' || section.querySelector('.we-infusion')) return;
    state.pinboardInfusion ||= { runeIndex: null, dragging: false, selected: false };
    const controls = document.createElement('section');
    controls.className = 'we-infusion';
    controls.setAttribute('aria-label', '符文铭刻与清洗');
    controls.innerHTML = controlsHtml;
    section.appendChild(controls);
    if (state.stagedOperations.length) {
        controls.querySelector('.we-infusion-drag-title').textContent = '圈选和清洗立即作用于原盘，自动融合随装配生效。';
    }
    const stock = Math.max(0, Number(game.pinboardCleaners) || 0);
    const clean = controls.querySelector('[data-infusion-action="clean"]');
    clean.disabled = !stock || !countCleanablePinboardPegs(game);
    clean.textContent = `清洗钉盘 · ${stock} 剂`;
    clean.title = !stock ? '没有钉盘清洗剂' : clean.disabled ? '在场钉盘没有可清洗属性' : '使用 1 剂清洗剂';
    renderRuneTray(game, controls);
    updateControls(game, controls);
    controls.addEventListener('click', event => {
        const button = event.target.closest('[data-infusion-action]');
        if (button && !button.disabled) handleAction(game, controls, button.dataset.infusionAction);
        const chip = event.target.closest('.we-rune-drag-chip:not(:disabled)');
        if (chip && event.detail === 0) beginSelection(game, controls, chip);
    });
    controls.addEventListener('pointerdown', event => {
        const chip = event.target.closest('.we-rune-drag-chip:not(:disabled)');
        if (chip) startRuneDrag(game, controls, chip, event);
    });
}
