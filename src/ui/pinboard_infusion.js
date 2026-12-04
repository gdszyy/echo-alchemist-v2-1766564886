import {
    cleanPinboard,
    confirmPinboardInfusion,
    countCleanablePinboardPegs,
    previewPinboardInfusion,
} from '../pinboard_collection.js';
import { RUNE_DB } from '../rune_config.js';
import { getRuneId } from '../rune_system.js';
import { showToast } from '../utils/math_utils.js';
import { createWorkshopEditorDraft } from './workshop_editor.js';

const mountedLayers = new WeakSet();
const previewOverlays = new WeakMap();
const directionKeys = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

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
    Object.assign(canvas.style, { left: `${rect.left}px`, top: `${rect.top}px`,
        width: `${rect.width}px`, height: `${rect.height}px` });
    const context = canvas.getContext('2d');
    context.scale(canvas.width / Math.max(1, game.width), canvas.height / Math.max(1, game.height));
    context.fillStyle = 'rgba(103, 232, 249, 0.12)';
    context.strokeStyle = '#67e8f9';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(preview.center.x, preview.center.y, preview.radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.lineWidth = 1.5;
    for (const target of preview.targets) {
        context.beginPath();
        context.arc(target.x, target.y, 7, 0, Math.PI * 2);
        context.stroke();
    }
}

const controlsHtml = `
    <div class="we-infusion-buttons" data-infusion-tools>
        <button type="button" class="we-secondary" data-infusion-action="open" data-we-focus="infusion-open">符文赋能</button>
        <button type="button" class="we-secondary" data-infusion-action="clean" data-we-focus="infusion-clean"></button>
    </div>
    <div class="we-infusion-buttons" data-infusion-picker hidden>
        <select class="we-secondary" data-infusion-rune data-we-focus="infusion-rune" aria-label="消耗的符文"></select>
        <button type="button" class="we-secondary" data-infusion-action="center" data-we-focus="infusion-center"
            aria-describedby="we-infusion-status">圆心定位</button>
    </div>
    <div class="we-preview-copy" id="we-infusion-status" role="status"></div>
    <div class="we-infusion-buttons" data-infusion-confirm hidden>
        <button type="button" class="we-secondary" data-infusion-action="cancel" data-we-focus="infusion-cancel">取消赋能</button>
        <button type="button" class="we-primary" data-infusion-action="confirm" data-we-focus="infusion-confirm">确认 · 1 枚符文</button>
    </div>
`;

function updateControls(game, controls) {
    const state = game._moduleEditorState;
    const infusion = state.pinboardInfusion;
    const active = infusion.runeIndex !== null;
    const preview = game.pinboardInfusionPreview;
    const busy = state.committing || state.applied || state.pendingOperation?.result?.ok;
    const stock = Math.max(0, Number(game.pinboardCleaners) || 0);
    const clean = controls.querySelector('[data-infusion-action="clean"]');
    const open = controls.querySelector('[data-infusion-action="open"]');
    const status = controls.querySelector('#we-infusion-status');

    controls.parentElement.toggleAttribute('data-infusion-active', active);
    controls.querySelector('[data-infusion-tools]').hidden = active;
    controls.querySelector('[data-infusion-picker]').hidden = !active;
    controls.querySelector('[data-infusion-confirm]').hidden = !active;
    open.disabled = Boolean(busy) || !controls.querySelector('[data-infusion-rune]').options.length;
    const cleanable = !active && stock > 0 && countCleanablePinboardPegs(game) > 0;
    clean.disabled = Boolean(busy) || !cleanable;
    clean.textContent = `清洗钉盘 · ${stock} 剂`;
    clean.title = stock ? (cleanable ? '使用 1 件清洗剂' : '在场钉盘没有可清洗属性') : '需要 1 件清洗剂';
    controls.querySelector('[data-infusion-action="confirm"]').disabled = Boolean(busy) || !preview?.eligibleCount;

    const summary = preview?.ok
        ? `保底 ${preview.guaranteedCount} 颗 · 其余白钉 ${Math.round(preview.extraProbability * 100)}% 额外 · 半径 ${preview.radius} · 圈内白钉 ${preview.eligibleCount}`
        : '点击钉盘选圆心，或用「圆心定位」和方向键。';
    const cleanNote = !active && stock > 0 && !cleanable ? '在场钉盘没有可清洗属性。' : '';
    status.textContent = infusion.message || (active ? summary : cleanNote);
    status.hidden = !status.textContent;
    drawPreviewOverlay(game);
}

export function resetPinboardInfusion(game) {
    game.pinboardInfusionPreview = null;
    clearPreviewOverlay(game);
    if (game._moduleEditorState) {
        game._moduleEditorState.pinboardInfusion = { runeIndex: null, message: '' };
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
    if (controls) updateControls(game, controls);
    return true;
}

function keyboardCenter(game, [dx, dy]) {
    const center = game._moduleEditorState?.pinboardInfusion?.center ||
        game.pegs?.find(peg => peg.type === 'normal' && Number.isInteger(peg.moduleSlotIdx))?.pos ||
        { x: game.width / 2, y: game.height / 2 };
    selectPinboardInfusionCenter(game, {
        x: Math.max(0, Math.min(game.width - 1, center.x + 10 * dx)),
        y: Math.max(0, Math.min(game.height - 1, center.y + 10 * dy)),
    });
}

function handleAction(game, controls, action) {
    const state = game._moduleEditorState;
    if (!state || state.committing || state.applied || state.pendingOperation?.result?.ok) return;

    if (action === 'open') {
        resetPinboardInfusion(game);
        game._moduleEditorPlacementPreview = null;
        const runeSelect = controls.querySelector('[data-infusion-rune]');
        state.pinboardInfusion.runeIndex = Number(runeSelect.value);
        updateControls(game, controls);
        runeSelect.focus({ preventScroll: true });
        return;
    }
    if (action === 'center') {
        keyboardCenter(game, [0, 0]);
        return;
    }
    if (action === 'cancel') {
        resetPinboardInfusion(game);
        updateControls(game, controls);
        controls.querySelector('[data-infusion-action="open"]').focus({ preventScroll: true });
        return;
    }

    if (action === 'confirm') {
        const preview = game.pinboardInfusionPreview;
        if (!preview?.eligibleCount) return;
        const result = confirmPinboardInfusion(game, preview.token);
        if (result.ok) {
            game._ui_updatePinboardFusionDisplay?.();
            game.ui_hideModuleEditor({ reason: 'apply' });
            showToast(`已消耗 1 枚符文：保底 ${result.guaranteedCount} 颗，其余白钉按 ${Math.round(result.extraProbability * 100)}% 额外；本次共赋能 ${result.affected} 颗钉。`);
            return;
        }
        game.pinboardInfusionPreview = null;
        state.pinboardInfusion.message = result.reason || '赋能未完成，请重新预览';
        updateControls(game, controls);
        controls.querySelector('[data-infusion-action="center"]').focus({ preventScroll: true });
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
    const layer = document.getElementById('module-editor-layer');
    const nextFocus = layer?.querySelector('[data-infusion-action="clean"]:not([disabled])')
        || layer?.querySelector('.we-slot-btn, .we-cancel');
    nextFocus?.focus({ preventScroll: true });
}

export function mountPinboardInfusionControls(game) {
    const layer = document.getElementById('module-editor-layer');
    const panel = layer?.querySelector('.we-panel');
    const state = game._moduleEditorState;
    if (!panel || !state || panel.querySelector('.we-infusion')) return;
    state.pinboardInfusion ||= { runeIndex: null, message: '' };

    const controls = document.createElement('section');
    controls.className = 'we-infusion';
    controls.setAttribute('aria-label', '钉盘赋能与清洗');
    controls.innerHTML = controlsHtml;
    const runeSelect = controls.querySelector('[data-infusion-rune]');
    state.draft.runes.forEach((rune, index) => {
        const def = RUNE_DB.find(item => item.id === getRuneId(rune));
        if (!def) return;
        runeSelect.add(new Option(`${def.name} · Lv.${rune.level || 1}`, String(index)));
    });
    if (state.pinboardInfusion.runeIndex !== null) runeSelect.value = String(state.pinboardInfusion.runeIndex);
    panel.insertBefore(controls, panel.querySelector('.we-footer'));
    updateControls(game, controls);

    if (mountedLayers.has(layer)) return;
    mountedLayers.add(layer);
    layer.addEventListener('click', event => {
        const button = event.target.closest('[data-infusion-action]');
        if (button && !button.disabled) handleAction(game, button.closest('.we-infusion'), button.dataset.infusionAction);
    });
    layer.addEventListener('change', event => {
        if (!event.target.matches('[data-infusion-rune]') || !event.target.value) return;
        game._moduleEditorState.pinboardInfusion.runeIndex = Number(event.target.value);
        const previous = game.pinboardInfusionPreview;
        if (previous?.center) selectPinboardInfusionCenter(game, previous.center);
    });
    layer.addEventListener('keydown', event => {
        if (!event.target.matches('[data-infusion-action="center"]')) return;
        const direction = directionKeys[event.key];
        if (!direction) return;
        event.preventDefault();
        keyboardCenter(game, direction);
    });
}
