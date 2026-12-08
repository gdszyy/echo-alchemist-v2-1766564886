import { eventBus, EVENT_TYPES } from './event_bus.js';
import { audio } from './audio.js';
import { RUNE_DB, RUNEWORD_DB, STAT_DISPLAY, getPegInfusionBlockReason } from './rune_config.js';
import { CONFIG, META_SHOP_CONFIG, RELIC_DB, BOSS_DB, ENEMY_CURVE_CONFIG } from './config.js';
import { applyMetaUpgradeLevels, metaUpgradeLevel } from './meta_upgrades.js';
import { getAmmoIconSrcByKey, getBossPreviewIconSrc, getRelicIconSrc, getLootCapsuleSrc, getRuneIconSrc } from './bitmap_icons.js';
import { resolveMarblePackArtSpec } from './data/stage_shop_catalog.js';
import { buildPixelAmmoCard } from './pixel/dom_cards.js';
import { openBulletAnatomyModal } from './ui/bullet_card.js';
import { pxIconHtml } from './pixel/icon_html.js';
import { createRegrindEntry } from './ui/regrind_entry.js';
import { getAmmoReadabilityProfile } from './utils/ammo_readability.js';
import { canCycleCombatAmmo } from './combat/ammo_magazine.js';
import { getBossDisplayName, getBossPreviewInfo, getBossShortName } from './utils/boss_schedule_utils.js';
import {
    MODULE_DEFS,
    getModuleSpan,
    getCoveredSlots,
    calcModuleSlotRect,
    getActiveModuleSlots,
    getActiveModuleSlotSet,
    getModuleInstance,
    getModuleIdFromEntry,
    getModuleMetaSummary,
    isModuleRef,
    normalizeModuleInventory,
    selectFusionTargetPegs,
} from './pinboard_modules.js';
import { fuseRuneIntoBoard, getRuneId } from './rune_system.js';
import { showToast } from './utils/math_utils.js';
import { Z_INDEX } from './ui/kit/tokens.js';
import { ceremonyDirector } from './ui/ceremony_director.js';
import { openInfoBubble, closeInfoBubble } from './ui/kit/info_bubble.js';
import { mountPinboardInfusionControls, resetPinboardInfusion, selectPinboardInfusionCenter } from './ui/pinboard_infusion.js';
import {
    createWorkshopEditorDraft,
    getAvailableComponentChoices,
    getEditorSlotModels,
    getPlacementStatusForLayout,
    getWorkshopEditorEntryBlockReason,
    previewSlotOperation,
} from './ui/workshop_editor.js';
import { workshopQueuedMetrics } from './ui/workshop_regrind_hud.js';
import { mountAmmoFusionEntry } from './ui/ammo_fusion.js';
import { issueWorkshopSelection } from './workshop_regrind.js';
import { ensureAmmoVault, openAmmoVaultModal } from './combat/ammo_vault.js';
import { showAlchemistWorkshopHall, closeAlchemistWorkshopHall } from './ui/workshop_hall_ui.js';
import { showBossPackSelection } from './ui/boss_pack_reward_ui.js';
import {
    isMerchantVisitingThisRound,
    getMerchantVisitSummary,
    renderMerchantPortraitDataUrl,
    renderMerchantPortraitHtml,
    playMerchantArrivalCeremony,
    dismissMerchantArrivalCeremony,
} from './ui/merchant_ceremony.js';
import { MARBLE_SHOP_PRICE } from './marble_shop_data.js';
import {
    DISCLOSURE_KEYS,
    shouldShowAmmoVault,
    shouldShowPinboardEdit,
    shouldShowPlinkoFusion,
    shouldShowRuneInfusion,
    triggerFeatureTip,
} from './ui/progressive_disclosure.js';

function _escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function _getRuneLevel(entry) {
    return (entry && typeof entry === 'object' && typeof entry.level === 'number' && entry.level > 0)
        ? entry.level
        : 1;
}

function _getStatLabel(statKey) {
    const meta = (STAT_DISPLAY || {})[statKey] || {};
    return `${meta.icon || ''} ${meta.name || statKey}`.trim();
}

function _getNextBossThreatInfo(game) {
    const preview = getBossPreviewInfo(game, ENEMY_CURVE_CONFIG);
    if (!preview) return null;
    const { bossId, known, nextRound, turnsUntil } = preview;
    if (preview.activeBoss) {
        const name = getBossShortName(bossId, CONFIG.balance?.bossConfigs, BOSS_DB);
        return {
            state: 'active',
            known: true,
            bossId,
            label: '交战',
            iconSrc: getBossPreviewIconSrc(bossId, { tiny: true }),
            title: `当前威胁：${name} 已登场`,
        };
    }

    const shortName = known ? getBossShortName(bossId, CONFIG.balance?.bossConfigs, BOSS_DB) : '未知';
    const label = turnsUntil <= 0
        ? (known ? '本回合' : '未知')
        : `${known ? shortName : '未知'} ${turnsUntil}`;
    const title = known
        ? `下一威胁：${getBossDisplayName(bossId, CONFIG.balance?.bossConfigs, BOSS_DB)} 将在第 ${nextRound} 回合出现（${turnsUntil} 回合后）`
        : `下一威胁：未知首领将在第 ${nextRound} 回合出现（${turnsUntil} 回合后，未遭遇前仅显示剪影）`;

    return {
        state: turnsUntil <= 1 ? 'soon' : 'countdown',
        known,
        bossId,
        label,
        iconSrc: getBossPreviewIconSrc(bossId, { tiny: true, known }),
        title,
    };
}

// ======================================================================
// 钉板模块编辑器样式表
// 设计原则：
//   - 所有布局尺寸/网格/响应都用 class，禁止 inline style 决定布局
//   - JS 在每次 render 时根据 window.innerWidth 切换 .is-mobile / .is-tablet / .is-desktop
//   - 移动端单列堆叠 + sticky 底部按钮，桌面双栏
// ======================================================================
const ME_STYLES = `
/* ============================================================
   [v2 重构] 钉板内嵌编辑器样式
   设计：编辑器不再是覆盖全屏的抽象网格弹窗，而是直接在实时钉板画布上
   叠加可点击的虚框区域（由 canvas 绘制）。本样式表只负责：
     1) 顶部标题条（不遮挡钉板主体）
     2) 底部操作条（开始采集 / 符文融合入口）
     3) 点击钉板区域后弹出的「更换模块」浮层
   ============================================================ */

/* 编辑器激活时挂在 #game-container 上的薄层，仅承载 DOM 控件，
   不拦截画布点击（pointer-events 由子元素各自开启） */
#module-editor-layer {
    position: absolute; inset: 0; z-index: 150;
    pointer-events: none;
    font-family: 'Cinzel', 'Microsoft YaHei', sans-serif;
    color: #e2e8f0;
}

/* ---- 顶部标题条 ---- */
.me-topbar {
    position: absolute; top: 0; left: 0; right: 0;
    pointer-events: auto;
    display: flex; align-items: center; justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    background: linear-gradient(180deg, rgba(8,12,24,0.92) 0%, rgba(8,12,24,0.55) 80%, rgba(8,12,24,0) 100%);
    box-sizing: border-box;
}
.me-topbar-title {
    font-size: 15px; font-weight: 700; letter-spacing: 1px;
    color: #67e8f9; text-shadow: 0 0 8px rgba(34,211,238,0.5);
    white-space: nowrap;
}
.me-topbar-hint {
    font-size: 11px; color: #94a3b8; line-height: 1.3;
    flex: 1; text-align: right;
}

/* ---- 底部操作条 ---- */
.me-bottombar {
    position: absolute; top: 52px; left: 12px; right: auto; bottom: auto;
    pointer-events: none;
    display: flex; align-items: center; justify-content: center;
    gap: 8px;
    padding: 0;
    background: transparent;
    box-sizing: border-box;
}
.me-bottombar > * { pointer-events: auto; }
.me-fusion-summary {
    position: absolute; left: 12px; right: 188px; top: 96px; bottom: auto;
    pointer-events: auto;
    display: flex; align-items: center; justify-content: flex-start; flex-wrap: wrap;
    gap: 6px 8px;
    padding: 7px 9px;
    border: 1px solid rgba(167,139,250,0.24);
    border-radius: 10px;
    background: rgba(15,23,42,0.78);
    box-shadow: 0 6px 20px rgba(2,6,23,0.26);
    max-height: 52px;
    overflow: hidden;
}
.me-fusion-label {
    font-size: 10px; color: #c4b5fd; font-weight: 800; letter-spacing: 0.5px;
    text-transform: uppercase;
}
.me-fusion-chip {
    font-size: 11px; color: #e0f2fe; font-weight: 700;
    padding: 3px 7px;
    border-radius: 999px;
    background: rgba(30,41,59,0.82);
    border: 1px solid rgba(125,211,252,0.26);
}
.me-fusion-note {
    font-size: 10px; color: #94a3b8; line-height: 1.25;
}
.me-editor-alert {
    position: absolute; left: 12px; right: 188px; top: 154px; bottom: auto;
    pointer-events: auto;
    display: flex; align-items: flex-start; gap: 8px;
    padding: 9px 10px;
    border-radius: 10px;
    background: rgba(127, 29, 29, 0.86);
    border: 1px solid rgba(252, 165, 165, 0.38);
    color: #fee2e2;
    box-shadow: 0 8px 24px rgba(2, 6, 23, 0.32);
}
.me-editor-alert[data-type="info"] {
    background: rgba(14, 116, 144, 0.84);
    border-color: rgba(125, 211, 252, 0.38);
    color: #e0f2fe;
}
.me-editor-alert__icon { font-size: 14px; line-height: 1.25; }
.me-editor-alert__body { flex: 1; min-width: 0; }
.me-editor-alert__title { font-size: 12px; font-weight: 800; line-height: 1.25; }
.me-editor-alert__detail { margin-top: 2px; font-size: 10px; line-height: 1.35; color: rgba(255,255,255,0.72); }
.me-btn {
    pointer-events: auto;
    border: none; cursor: pointer;
    border-radius: 10px;
    font-family: inherit; font-weight: 700;
    transition: transform 0.08s ease, filter 0.12s ease;
    -webkit-tap-highlight-color: transparent;
}
.me-btn:active { transform: scale(0.96); }
.me-btn--start {
    flex: 0 0 auto; max-width: none;
    padding: 9px 12px; font-size: 12px; letter-spacing: 1px;
    color: #042f2e;
    background: linear-gradient(135deg, #5eead4, #14b8a6);
    box-shadow: 0 4px 16px rgba(20,184,166,0.45);
}
.me-btn--start:hover { filter: brightness(1.08); }
.me-btn--rune {
    padding: 9px 10px; font-size: 12px;
    color: #ede9fe;
    background: linear-gradient(135deg, #7c3aed, #6d28d9);
    box-shadow: 0 4px 14px rgba(124,58,237,0.4);
    position: relative;
}
.me-btn--rune .me-rune-badge {
    position: absolute; top: -6px; right: -6px;
    min-width: 18px; height: 18px; padding: 0 4px;
    border-radius: 9px; background: #f43f5e; color: #fff;
    font-size: 11px; line-height: 18px; text-align: center;
    box-shadow: 0 0 0 2px rgba(8,12,24,0.9);
}

/* ---- 模块选择浮层（点击钉板区域后弹出）---- */
.me-edit-entry {
    position: absolute; right: 12px; top: 58px; bottom: auto; z-index: 140;
    pointer-events: auto;
    display: flex; justify-content: flex-end;
}
.me-btn--edit-entry {
    padding: 10px 13px;
    color: #e0f2fe;
    background: rgba(15,23,42,0.88);
    border: 1px solid rgba(103,232,249,0.45);
    box-shadow: 0 6px 18px rgba(2,6,23,0.34), 0 0 16px rgba(34,211,238,0.16);
    font-size: 12px;
}
.me-btn--edit-entry span { margin-left: 6px; color: #93c5fd; font-size: 11px; }
.me-inventory-panel {
    position: absolute; left: auto; right: 10px; top: 54px; bottom: auto;
    width: min(168px, calc(100% - 20px));
    max-height: calc(100% - 176px);
    pointer-events: auto;
    display: flex; flex-direction: column;
    gap: 8px;
    padding: 8px;
    border: 1px solid rgba(148,163,184,0.22);
    border-radius: 10px;
    background: rgba(15,23,42,0.82);
    box-shadow: 0 8px 24px rgba(2,6,23,0.32);
    overflow: hidden;
}
.me-inventory-title,
.me-slot-title {
    font-size: 10px; color: #93c5fd; font-weight: 900;
    text-transform: uppercase; letter-spacing: 0.5px;
    flex: 0 0 auto;
}
.me-inventory-grid {
    display: flex; flex-direction: column; gap: 6px;
    flex: 1 1 auto; min-height: 0;
    overflow-x: hidden; overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    max-height: 160px;
    padding-top: 5px; padding-right: 2px;
}
.me-inventory-item {
    flex: 0 0 auto;
    width: 100%;
    min-height: 44px;
    border-radius: 8px;
    border: 1px solid rgba(148,163,184,0.26);
    background: rgba(30,41,59,0.82);
    color: #dbeafe;
    display: flex; flex-direction: row; align-items: center; justify-content: flex-start;
    gap: 3px;
    padding: 6px 8px;
    box-sizing: border-box;
    font-family: inherit;
    cursor: pointer;
}
.me-inventory-item.is-selected {
    border-color: #67e8f9;
    box-shadow: 0 0 0 2px rgba(103,232,249,0.16);
    background: rgba(8,47,73,0.9);
}
.me-inventory-icon { font-size: 18px; line-height: 1; }
.me-inventory-name {
    max-width: 74px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: 10px; font-weight: 800;
}
.me-inventory-empty {
    padding: 12px 8px;
    color: #94a3b8;
    font-size: 11px;
}
.me-slot-panel {
    border-left: 0;
    border-top: 1px solid rgba(148,163,184,0.18);
    padding-left: 0;
    padding-top: 8px;
    min-width: 0;
}
.me-slot-body {
    margin-top: 5px;
    color: #e2e8f0;
    font-size: 11px;
    line-height: 1.35;
}
.me-slot-actions {
    display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px;
}
.me-action-btn {
    border: 1px solid rgba(148,163,184,0.28);
    border-radius: 7px;
    padding: 5px 7px;
    color: #e2e8f0;
    background: rgba(30,41,59,0.86);
    font-family: inherit; font-size: 10px; font-weight: 800;
    cursor: pointer;
}
.me-action-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}
.me-action-btn--danger {
    border-color: rgba(251,113,133,0.42);
    color: #fecdd3;
}
.me-action-btn--equip {
    border-color: rgba(94,234,212,0.42);
    color: #ccfbf1;
}

.me-picker-backdrop {
    position: fixed; inset: 0; z-index: 250;
    background: rgba(4,8,18,0.78);
    backdrop-filter: blur(3px);
    display: flex; align-items: center; justify-content: center;
    padding: 16px; box-sizing: border-box;
    font-family: 'Cinzel', 'Microsoft YaHei', sans-serif;
    color: #e2e8f0;
}
.me-picker {
    width: 100%; max-width: 460px;
    max-height: min(92dvh, 620px); display: flex; flex-direction: column;
    background: linear-gradient(160deg, #131a2e, #0b1120);
    border: 1px solid rgba(103,232,249,0.25);
    border-radius: 16px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    overflow: hidden;
}
.me-picker-head {
    flex: 0 0 auto;
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 16px; border-bottom: 1px solid rgba(148,163,184,0.15);
    background: #0c0e17;
}
.me-picker-title { font-size: 15px; font-weight: 700; color: #67e8f9; }
.me-picker-close {
    width: 30px; height: 30px; border-radius: 8px;
    border: 1px solid rgba(148,163,184,0.25);
    background: rgba(30,41,59,0.6); color: #cbd5e1;
    font-size: 16px; cursor: pointer; line-height: 1;
}
.me-picker-body {
    flex: 1 1 auto; min-height: 0;
    padding: 12px; overflow-y: auto; overflow-x: hidden;
    overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
}
.me-picker-grid {
    display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px;
}
.me-picker-item {
    text-align: left; cursor: pointer;
    border: 1px solid rgba(148,163,184,0.2);
    background: rgba(30,41,59,0.45);
    border-radius: 12px; padding: 10px;
    display: flex; flex-direction: column; gap: 4px;
    transition: border-color 0.12s ease, background 0.12s ease, transform 0.08s ease;
    color: inherit; font-family: inherit;
}
.me-picker-item:hover { border-color: rgba(103,232,249,0.5); background: rgba(30,41,59,0.75); }
.me-picker-item:active { transform: scale(0.97); }
.me-picker-item.is-current { border-color: #14b8a6; background: rgba(20,184,166,0.18); }
.me-picker-item.is-previewing { border-color: #fbbf24; background: rgba(251,191,36,0.14); }
.me-picker-item.is-disabled {
    opacity: 0.48;
    cursor: not-allowed;
    border-style: dashed;
}
.me-picker-item.is-disabled:hover {
    border-color: rgba(148,163,184,0.2);
    background: rgba(30,41,59,0.45);
}
.me-picker-item.is-remove { grid-column: 1 / -1; align-items: center; flex-direction: row; justify-content: center; gap: 8px; border-style: dashed; color: #fca5a5; border-color: rgba(248,113,113,0.4); }
.me-picker-icon { font-size: 22px; line-height: 1; }
.me-picker-name { font-size: 13px; font-weight: 700; color: #f1f5f9; }
.me-picker-name .me-picker-span { font-size: 11px; color: #67e8f9; font-weight: 600; }
.me-picker-desc { font-size: 11px; color: #94a3b8; line-height: 1.35; }
.me-picker-empty { padding: 24px; text-align: center; color: #94a3b8; font-size: 13px; }

/* ---- 符文融合列表（复用 picker 外壳）---- */
.me-rune-row {
    display: flex; align-items: center; gap: 10px;
    width: 100%; cursor: pointer;
    border: 1px solid rgba(148,163,184,0.2);
    background: rgba(30,41,59,0.45);
    border-radius: 12px; padding: 10px; margin-bottom: 8px;
    color: inherit; font-family: inherit; text-align: left;
}
.me-rune-row:hover { border-color: rgba(167,139,250,0.6); }
.me-rune-row.is-selected { border-color: #a78bfa; background: rgba(124,58,237,0.22); }
.me-rune-row .me-picker-icon { font-size: 24px; }
.me-rune-meta { flex: 1; }
.me-rune-meta .me-picker-name { font-size: 13px; }
.me-rune-lv { color: #a78bfa; font-size: 11px; }
.me-rune-hints { color: #7dd3fc; }
.me-rune-preview {
    position: sticky; bottom: -12px;
    margin: 10px -12px -12px; padding: 10px 12px;
    border-top: 1px solid rgba(167,139,250,0.25);
    background: rgba(15,23,42,0.96);
}
.me-rune-preview-text { font-size: 12px; color: #c4b5fd; line-height: 1.35; margin-bottom: 8px; }
.me-rune-chain {
    margin-bottom: 8px;
    display: flex; flex-direction: column; gap: 4px;
    font-size: 11px; line-height: 1.35; color: #94a3b8;
}
.me-rune-chain strong { color: #e9d5ff; font-weight: 800; }
.me-rune-chain .is-good { color: #86efac; }
.me-rune-chain .is-hint { color: #7dd3fc; }
.me-rune-confirm {
    width: 100%; padding: 11px 12px; border: none; border-radius: 10px;
    background: linear-gradient(135deg, #8b5cf6, #6d28d9);
    color: #f5f3ff; font-family: inherit; font-size: 13px; font-weight: 800;
    cursor: pointer;
}
.me-rune-confirm:disabled {
    cursor: default; opacity: 0.45; filter: grayscale(0.4);
}

@media (max-width: 480px) {
    .me-topbar-title { font-size: 13px; }
    .me-topbar-hint { display: none; }
    .me-bottombar { top: 54px; left: 8px; }
    .me-btn--start { padding: 8px 10px; font-size: 11px; }
    .me-btn--rune { padding: 8px 9px; font-size: 11px; }
    .me-edit-entry { top: 54px; right: 8px; }
    .me-inventory-panel {
        top: 54px; right: 8px;
        width: 148px;
        max-height: calc(100% - 188px);
    }
    .me-inventory-item { min-height: 42px; }
    .me-inventory-name { max-width: 96px; }
    .me-fusion-summary {
        left: 8px; right: 164px; top: 96px;
        max-height: 48px;
    }
    .me-editor-alert {
        left: 8px; right: 164px; top: 150px;
        padding: 8px 9px;
    }
    .me-picker-grid { grid-template-columns: 1fr; }
}

@media (max-width: 360px) {
    .me-inventory-panel { right: 6px; width: 136px; }
    .me-fusion-summary,
    .me-editor-alert { right: 148px; }
}
`;

export const ui_system = {
    // @section:ui_fly_effects - 飞行特效池管理
    _flyEffectPool: [],
    _getFlyEffectNode() {
        if (this._flyEffectPool.length > 0) return this._flyEffectPool.pop();
        const node = document.createElement('div');
        node.className = 'resource-fly-effect';
        node.style.cssText = `
            position: absolute;
            pointer-events: none;
            z-index: 1000;
            font-weight: bold;
            font-family: 'Cinzel', serif;
            text-shadow: 0 0 10px rgba(0,0,0,0.8);
            display: flex;
            align-items: center;
            gap: 4px;
            transition: all 0.8s cubic-bezier(0.19, 1, 0.22, 1);
        `;
        return node;
    },
    _releaseFlyEffectNode(node) {
        if (node.parentNode) node.parentNode.removeChild(node);
        this._flyEffectPool.push(node);
    },

    ui_playResourceFlyEffect(startX, startY, amount) {
        const container = document.getElementById('game-container');
        if (!container) return;
        const node = this._getFlyEffectNode();
        node.innerHTML = `<span>+${amount}</span><span style="color:#a855f7">🔮</span>`;
        node.style.left = startX + 'px';
        node.style.top = startY + 'px';
        node.style.opacity = '1';
        node.style.transform = 'translate(-50%, -50%) scale(0.5)';
        container.appendChild(node);

        requestAnimationFrame(() => {
            node.style.transform = 'translate(-50%, -150%) scale(1.2)';
            setTimeout(() => {
                node.style.opacity = '0';
                node.style.transform = 'translate(-50%, -250%) scale(0.8)';
                setTimeout(() => this._releaseFlyEffectNode(node), 800);
            }, 600);
        });
    },

    /**
     * @method ui_playLootToCardAnimation
     * @description 播放掉落物开启 → 飞出「卡片」的 3D 动画。
     * [BUGFIX #8] 旧版本只是把图标整体放大并翻转，没有「卡片从掉落物中飞出」的实感。
     * 新版本分两段：
     *   1) 掉落物原地脉冲一下并迸发出 8 道光束（开启感）
     *   2) 一张带边框/标题/图标的「卡片」从掉落物位置弹出，缩小 → 沿弧线飞向屏幕中央
     *      并放大成最终展示卡片，再淡出移交给后续选择 UI。
     */
    ui_playLootToCardAnimation(startX, startY, type, callback, rewardMeta = null) {
        const lifecycleToken = typeof this.sys_captureLifecycleToken === 'function'
            ? this.sys_captureLifecycleToken()
            : null;
        const container = document.getElementById('game-container');
        if (!container) {
            if (!lifecycleToken || this.sys_isLifecycleTokenCurrent(lifecycleToken)) return callback && callback();
            return false;
        }

        const isMarblePack = type === 'marble_pack' || type === 'boss_marble_pack_choice';
        const packArtSpec = isMarblePack ? resolveMarblePackArtSpec(rewardMeta) : null;

        let icon = '🏆';
        let glow = 'rgba(250, 204, 21, 0.85)';
        let cardBg = 'linear-gradient(160deg,#78350f 0%,#3b1f05 60%,#150b01 100%)';
        let cardBorder = '#fbbf24';
        let title = '遗物';
        if (type === 'chaos_essence') {
            icon = '🔮'; glow = 'rgba(168, 85, 247, 0.85)';
            cardBg = 'linear-gradient(160deg,#4a1d96 0%,#2e1065 60%,#0f0528 100%)';
            cardBorder = '#c084fc';
            title = '混沌精华';
        } else if (type === 'pure_essence') {
            icon = '💎'; glow = 'rgba(56, 189, 248, 0.85)';
            cardBg = 'linear-gradient(160deg,#0c4a6e 0%,#082f49 60%,#020f1a 100%)';
            cardBorder = '#38bdf8';
            title = '纯净精华';
        } else if (type === 'run_resource_pack') {
            icon = '💰'; glow = 'rgba(251, 191, 36, 0.9)';
            cardBg = 'linear-gradient(160deg,#854d0e 0%,#422006 60%,#120a02 100%)';
            cardBorder = '#facc15';
            title = '资源包';
        } else if (isMarblePack && packArtSpec) {
            glow = packArtSpec.glow;
            cardBg = packArtSpec.bg;
            cardBorder = packArtSpec.border;
            title = packArtSpec.title;
        }

        // ---- A. 掉落物开启脉冲 + 光束迸发（保留原图标位置感） ----
        const rewardIconSrc = getRelicIconSrc(type);
        const rewardCapsuleSrc = getLootCapsuleSrc(type);
        const capsuleHtml = rewardCapsuleSrc
            ? `<img class="loot-fly-card-capsule" src="${rewardCapsuleSrc}" alt="">`
            : '';
        const iconHtml = rewardIconSrc
            ? `<img class="loot-fly-card-icon-img" src="${rewardIconSrc}" alt="">`
            : `<span class="loot-fly-card-icon-text">${icon}</span>`;

        const burst = document.createElement('div');
        burst.style.cssText = `
            position: absolute;
            left: ${startX}px;
            top: ${startY}px;
            width: 8px; height: 8px;
            transform: translate(-50%, -50%);
            border-radius: 50%;
            box-shadow: 0 0 0 0 ${glow};
            z-index: 1990;
            pointer-events: none;
            transition: box-shadow 0.35s ease-out, opacity 0.35s ease-out;
            opacity: 1;
        `;
        container.appendChild(burst);

        const ray = document.createElement('div');
        ray.style.cssText = `
            position: absolute;
            left: ${startX}px;
            top: ${startY}px;
            width: 4px; height: 4px;
            transform: translate(-50%, -50%);
            z-index: 1991;
            pointer-events: none;
        `;
        for (let i = 0; i < 8; i++) {
            const beam = document.createElement('div');
            const angle = (i / 8) * 360;
            beam.style.cssText = `
                position: absolute;
                left: 0; top: 0;
                width: 2px; height: 60px;
                background: linear-gradient(to top, transparent, ${glow});
                transform-origin: 1px 0;
                transform: rotate(${angle}deg) translateY(0);
                opacity: 0;
                transition: transform 0.45s ease-out, opacity 0.45s ease-out;
            `;
            ray.appendChild(beam);
        }
        container.appendChild(ray);

        // ---- B. 创建「飞出的卡片」节点 ----
        const card = document.createElement('div');
        card.className = isMarblePack ? 'loot-fly-card is-marble-pack-art' : 'loot-fly-card';
        if (isMarblePack && packArtSpec) {
            card.innerHTML = `
                <div class="loot-fly-pack-badge" style="font-size:9px;letter-spacing:1px;padding:1px 6px;border-radius:999px;background:rgba(9,13,22,0.82);border:1px solid ${cardBorder};color:${cardBorder};">${packArtSpec.rarityLabel}料包</div>
                <div class="loot-fly-pack-art" style="width:76px;height:96px;border-radius:6px;overflow:hidden;border:1px solid ${cardBorder};box-shadow:inset 0 0 10px rgba(0,0,0,0.6);">
                    <img src="${packArtSpec.imgSrc}" alt="${title}" style="width:100%;height:100%;object-fit:cover;image-rendering:pixelated;display:block;" />
                </div>
                <div class="loot-fly-card-title" style="font-size:10px;font-weight:700;color:${cardBorder};text-align:center;line-height:1.15;max-width:98px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${title}</div>
                <div class="loot-fly-pack-sub" style="font-size:9px;color:#cbd5e1;opacity:0.9;">${packArtSpec.subtitle}</div>
            `;
            card.style.cssText = `
                position: absolute;
                left: ${startX}px;
                top: ${startY}px;
                width: 112px;
                height: 158px;
                padding: 6px;
                transform: translate(-50%, -50%) scale(0.05) rotate(-12deg);
                opacity: 0;
                background: ${cardBg};
                border: 2px solid ${cardBorder};
                border-radius: 10px;
                box-shadow: 0 14px 36px rgba(0,0,0,0.75), 0 0 22px ${glow};
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: space-between;
                color: #f8fafc;
                font-family: 'Cinzel', serif;
                z-index: 2000;
                pointer-events: none;
                transition: transform 0.7s cubic-bezier(0.22, 1.2, 0.36, 1), opacity 0.5s ease-out, left 0.7s cubic-bezier(0.22, 1.2, 0.36, 1), top 0.7s cubic-bezier(0.22, 1.2, 0.36, 1);
            `;
        } else {
            card.innerHTML = `
                <div class="loot-fly-card-icon">${capsuleHtml}${iconHtml}</div>
                <div class="loot-fly-card-title">${title}</div>
            `;
            card.style.cssText = `
                position: absolute;
                left: ${startX}px;
                top: ${startY}px;
                width: 84px;
                height: 116px;
                transform: translate(-50%, -50%) scale(0.05) rotate(-12deg);
                opacity: 0;
                background: ${cardBg};
                border: 2px solid ${cardBorder};
                border-radius: 10px;
                box-shadow: 0 12px 32px rgba(0,0,0,0.6), 0 0 18px ${glow};
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 8px;
                color: #f8fafc;
                font-family: 'Cinzel', serif;
                z-index: 2000;
                pointer-events: none;
                transition: transform 0.7s cubic-bezier(0.22, 1.2, 0.36, 1), opacity 0.5s ease-out, left 0.7s cubic-bezier(0.22, 1.2, 0.36, 1), top 0.7s cubic-bezier(0.22, 1.2, 0.36, 1);
            `;
            const iconEl = card.querySelector('.loot-fly-card-icon');
            if (iconEl) iconEl.style.cssText = `position: relative; width: 54px; height: 62px; display: flex; align-items: center; justify-content: center; font-size: 32px; text-shadow: 0 0 14px ${glow};`;
            const capsuleEl = card.querySelector('.loot-fly-card-capsule');
            if (capsuleEl) capsuleEl.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; object-fit:contain; pointer-events:none;';
            const iconImgEl = card.querySelector('.loot-fly-card-icon-img');
            if (iconImgEl) iconImgEl.style.cssText = `position:relative; z-index:1; width:${rewardCapsuleSrc ? 24 : 36}px; height:${rewardCapsuleSrc ? 24 : 36}px; object-fit:contain; filter: drop-shadow(0 0 8px ${glow});`;
            const iconTextEl = card.querySelector('.loot-fly-card-icon-text');
            if (iconTextEl) iconTextEl.style.cssText = 'position:relative; z-index:1;';
            const titleEl = card.querySelector('.loot-fly-card-title');
            if (titleEl) titleEl.style.cssText = `font-size: 12px; letter-spacing: 2px; color: ${cardBorder}; text-shadow: 0 0 6px ${glow};`;
        }
        container.appendChild(card);

        const targetX = this.width / 2;
        const targetY = this.height * 0.4;

        const cleanupAnimation = () => {
            if (card.parentNode) card.parentNode.removeChild(card);
            if (burst.parentNode) burst.parentNode.removeChild(burst);
            if (ray.parentNode) ray.parentNode.removeChild(ray);
        };
        const schedule = (fn, delay) => {
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                return this.sys_scheduleLifecycleTimeout(fn, delay, {
                    token: lifecycleToken,
                    onCancel: cleanupAnimation,
                });
            }
            return setTimeout(fn, delay);
        };
        const startFrame = (fn) => {
            if (typeof this.sys_scheduleLifecycleFrame === 'function') {
                return this.sys_scheduleLifecycleFrame(fn, {
                    token: lifecycleToken,
                    onCancel: cleanupAnimation,
                });
            }
            return requestAnimationFrame(fn);
        };

        // 触发开启脉冲
        startFrame(() => {
            burst.style.boxShadow = `0 0 0 80px rgba(255,255,255,0)`;
            burst.style.opacity = '0';
            ray.querySelectorAll('div').forEach((beam) => {
                const angle = beam.style.transform.match(/rotate\(([-\d.]+)deg\)/);
                const a = angle ? parseFloat(angle[1]) : 0;
                beam.style.opacity = '0.9';
                beam.style.transform = `rotate(${a}deg) translateY(-40px)`;
            });

            // 卡片从掉落物中蹦出（先稍微停留一帧再起飞，强化「打开掉落物」的感觉）
            schedule(() => {
                card.style.opacity = '1';
                card.style.transform = 'translate(-50%, -50%) scale(0.6) rotate(-6deg)';
            }, 80);

            // 沿弧线飞向中心，并放大
            schedule(() => {
                card.style.left = targetX + 'px';
                card.style.top = targetY + 'px';
                card.style.transform = 'translate(-50%, -50%) scale(1.4) rotate(0deg)';
            }, 220);

            // 抵达后短暂停留 → 淡出，触发后续 UI
            schedule(() => {
                card.style.transition = 'transform 0.25s ease-in, opacity 0.25s ease-in';
                card.style.opacity = '0';
                card.style.transform = 'translate(-50%, -50%) scale(1.7) rotate(0deg)';
                schedule(() => {
                    cleanupAnimation();
                    if (callback) callback();
                }, 260);
            }, 920);
        });
        return true;
    },

    ui_updateSlowMotion() {
        const overlay = document.getElementById('slow-motion-overlay');
        if (!overlay) return;
        const callout = document.getElementById('slow-motion-callout');
        if (this.isSlowMotion && this._slowMotionLabel) {
            if (this._slowMoHideTimer) {
                clearTimeout(this._slowMoHideTimer);
                this._slowMoHideTimer = null;
            }
            if (callout) callout.textContent = this._slowMotionLabel;
            overlay.classList.remove('hidden');
            overlay.style.opacity = '1';
        } else {
            if (overlay.style.opacity !== '0') {
                overlay.style.opacity = '0';
                if (this._slowMoHideTimer) clearTimeout(this._slowMoHideTimer);
                this._slowMoHideTimer = setTimeout(() => {
                    overlay.classList.add('hidden');
                    this._slowMoHideTimer = null;
                }, 220);
            }
        }
    },

    ui_updateMetaCurrency() {
        const value = this.meta_getResourceCount('rune_fragments') || 0;
        const el = document.getElementById('meta-currency-value') || document.getElementById('meta-currency-display');
        if (el) el.innerText = value.toLocaleString();
        const runFragEl = document.getElementById('topbar-fragments-count');
        if (runFragEl) runFragEl.textContent = String(Math.max(0, Math.floor(Number(this.runFragments) || 0)));
        const roundTotalEl = document.getElementById('round-total-num');
        if (roundTotalEl) {
            const intel = typeof this.sys_getUpcomingBossIntel === 'function' ? this.sys_getUpcomingBossIntel() : null;
            const totalRounds = intel?.targetRounds ?? (
                (this.campaignMode === 'campaign_100f' || this.saveData?.campaignMode === 'campaign_100f')
                    ? 100
                    : (this.campaignMode === 'endless_101+' ? '∞' : (CONFIG?.gameplay?.targetRounds || 20))
            );
            roundTotalEl.textContent = `/${totalRounds}`;
        }
    },

    ui_updateRuneCountDisplay() {
        const el = document.getElementById('rune-count-value');
        if (el) el.innerText = (this.runeInventory || []).length;
    },

    ui_updateShieldPill() {
        const pill = document.getElementById('shield-pill');
        const countEl = document.getElementById('shield-count');
        if (!pill || !countEl) return;
        const shield = this.playerShield || 0;
        countEl.innerText = String(shield);
        pill.classList.toggle('is-visible', shield > 0 && this.phase !== 'meta');
        pill.title = shield > 0
            ? `守护者结界：防线屏障剩余 ${shield} 层。敌人抵达防线前会被拦停，后续移动撞击消耗 1 层。`
            : '守护者结界：当前没有防线屏障';
    },

    ui_updateCombatStatusPanel(force = false) {
        const panel = document.getElementById('combat-status-panel');
        if (!panel) return;
        if (this.phase !== 'combat' && this.phase !== 'training') {
            panel.classList.add('is-hidden');
            this._combatStatusSignature = '';
            return;
        }

        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (!force && this._combatStatusUpdatedAt && now - this._combatStatusUpdatedAt < 180) return;
        this._combatStatusUpdatedAt = now;
        this._legacyRegrindToolbarGuard?.update();

        const cycleButton = this._hudAmmoCycleButton;
        if (!this.pixelArtMode && cycleButton?.isConnected) {
            const disabled = !canCycleCombatAmmo(this);
            if (cycleButton.disabled !== disabled) cycleButton.disabled = disabled;
        }

        const activeEnemies = (this.enemies || []).filter(e => e && e.active && !e.isDead && e.hp > 0);
        let eliteCount = 0;
        let bossCount = 0;
        let shieldedCount = 0;
        let enemyShieldLayers = 0;

        activeEnemies.forEach(enemy => {
            if (enemy.type === 'elite') eliteCount++;
            if (enemy.type === 'boss') bossCount++;
            const shieldLayers = Math.max(0, Math.floor(enemy.shieldCharges || 0));
            if (shieldLayers > 0 || (enemy.affixes || []).includes('shield')) shieldedCount++;
            enemyShieldLayers += shieldLayers;
        });

        const playerShield = this.playerShield || 0;
        const ammoCount = (this.ammoQueue || []).length;
        const currentAmmo = ammoCount > 0 ? this.ammoQueue[0] : null;
        const ammoProfile = currentAmmo ? getAmmoReadabilityProfile(currentAmmo) : null;
        const ammoLabel = currentAmmo
            ? ammoProfile.attributeSummary + (ammoProfile.scatter > 0 ? ` / 散${ammoProfile.scatterPelletCount}` : '') + (ammoProfile.multicast > 0 ? ` / ×${ammoProfile.multicastCount}` : '')
            : '空膛';
        const nextBossThreat = _getNextBossThreatInfo(this);
        const nextBossSignature = nextBossThreat
            ? `${nextBossThreat.state}:${nextBossThreat.known ? 'known' : 'unknown'}:${nextBossThreat.bossId}:${nextBossThreat.label}:${nextBossThreat.iconSrc}`
            : 'none';

        let threatClass = '';
        let threatLabel = '交战';
        let note = activeEnemies.length > 0
            ? `敌军 ${activeEnemies.length} / 待发 ${ammoLabel}`
            : `清场 / 待发 ${ammoLabel}`;

        if (activeEnemies.length === 0) {
            threatLabel = '清场';
        } else if (bossCount > 0) {
            threatClass = 'is-danger';
            threatLabel = '首领';
        } else if (eliteCount >= 2) {
            threatClass = 'is-watch';
            threatLabel = '精英';
        }

        const signature = [
            threatClass, threatLabel, activeEnemies.length, eliteCount, bossCount,
            shieldedCount, enemyShieldLayers, playerShield, ammoCount, ammoLabel, note, nextBossSignature
        ].join('|');
        if (!force && signature === this._combatStatusSignature) return;
        this._combatStatusSignature = signature;

        const threatPill = document.getElementById('combat-threat-pill');
        const threatLabelEl = document.getElementById('combat-threat-label');
        const enemyCountEl = document.getElementById('combat-enemy-count');
        const eliteCountEl = document.getElementById('combat-elite-count');
        const bossCountEl = document.getElementById('combat-boss-count');
        const shieldCountEl = document.getElementById('combat-shield-count');
        const ammoCountEl = document.getElementById('combat-ammo-count');
        const nextThreatEl = document.getElementById('combat-next-threat');
        const nextThreatLabelEl = document.getElementById('combat-next-threat-label');
        const nextThreatIconEl = document.getElementById('combat-next-threat-icon');
        const noteEl = document.getElementById('combat-status-note');

        panel.classList.remove('is-hidden');
        if (threatPill) {
            threatPill.classList.toggle('is-watch', threatClass === 'is-watch');
            threatPill.classList.toggle('is-danger', threatClass === 'is-danger');
        }
        if (threatLabelEl) threatLabelEl.innerText = threatLabel;
        if (enemyCountEl) enemyCountEl.innerText = String(activeEnemies.length);
        if (eliteCountEl) eliteCountEl.innerText = String(eliteCount);
        if (bossCountEl) bossCountEl.innerText = String(bossCount);
        if (shieldCountEl) {
            shieldCountEl.innerText = String(enemyShieldLayers);
            const shieldMetric = shieldCountEl.closest('.combat-status-metric');
            if (shieldMetric) {
                shieldMetric.title = enemyShieldLayers > 0
                    ? `敌方护盾：${shieldedCount} 个目标，共 ${enemyShieldLayers} 层。首领护盾也计入。`
                    : '敌方护盾：当前没有可消耗护盾层。防线屏障在顶部结界胶囊显示。';
                shieldMetric.setAttribute('aria-label', shieldMetric.title);
            }
        }
        if (ammoCountEl) ammoCountEl.innerText = String(ammoCount);
        if (nextThreatEl) {
            nextThreatEl.classList.toggle('is-hidden', !nextBossThreat);
            nextThreatEl.classList.toggle('is-active', nextBossThreat?.state === 'active');
            nextThreatEl.classList.toggle('is-soon', nextBossThreat?.state === 'soon');
            nextThreatEl.classList.toggle('is-known', !!nextBossThreat?.known);
            nextThreatEl.classList.toggle('is-unknown', !!nextBossThreat && !nextBossThreat.known);
            nextThreatEl.title = nextBossThreat?.title || '';
            nextThreatEl.setAttribute('aria-label', nextBossThreat?.title || '下一威胁未排定');
        }
        if (nextThreatLabelEl) nextThreatLabelEl.innerText = nextBossThreat?.label || '--';
        if (nextThreatIconEl) {
            nextThreatIconEl.classList.toggle('is-silhouette', !!nextBossThreat && !nextBossThreat.known);
            if (nextBossThreat?.iconSrc) {
                nextThreatIconEl.style.setProperty('--boss-preview-icon', `url("${nextBossThreat.iconSrc}")`);
            } else {
                nextThreatIconEl.style.removeProperty('--boss-preview-icon');
            }
        }
        if (noteEl) noteEl.innerText = note;
    },
    ui_resetCombatPhaseHud(options = {}) {
        const preserveStatusPanel = !!options.preserveStatusPanel;
        const statusPanel = document.getElementById('combat-status-panel');
        if (!preserveStatusPanel) {
            if (statusPanel) statusPanel.classList.add('is-hidden');
            this._combatStatusSignature = '';
        }

        const recipeHud = document.getElementById('recipe-hud-container');
        if (recipeHud) {
            recipeHud.classList.add('hidden');
            recipeHud.classList.remove('recipe-hud-floating');
            recipeHud.innerHTML = '';
        }

        const skillBar = document.getElementById('skill-bar');
        if (skillBar) skillBar.style.display = 'none';

        const runeChargeUi = document.getElementById('combat-rune-charge-ui');
        if (runeChargeUi) runeChargeUi.style.display = 'none';

        const damageDisplay = document.getElementById('round-damage-display');
        const damageValue = document.getElementById('round-damage-val');
        const damageDps = document.getElementById('round-damage-dps');
        if (this._damageScrollInterval) {
            clearInterval(this._damageScrollInterval);
            this._damageScrollInterval = null;
        }
        if (damageDisplay) {
            damageDisplay.classList.add('opacity-0');
            damageDisplay.classList.remove('opacity-100');
        }
        if (damageValue) damageValue.innerText = '0';
        if (damageDps) damageDps.innerText = '';

        const damageTab = document.getElementById('tab-damage');
        const drawer = document.getElementById('info-drawer');
        const damageTabActive = damageTab && !damageTab.classList.contains('hidden');
        if (damageTabActive && drawer && !drawer.classList.contains('translate-y-full')) {
            if (this.ui && typeof this.ui.closeDrawer === 'function') this.ui.closeDrawer();
            else drawer.classList.add('translate-y-full');
        }
    },

    ui_clearTransientOverlays(options = {}) {
        const keepRuneLauncher = !!options.keepRuneLauncher;
        const keepRelicOverlay = !!options.keepRelicOverlay;
        const forceRuneLauncher = options.forceRuneLauncher === true;

        if (!keepRelicOverlay && this._relicOverlaySession?.active
            && typeof this.ui_closeRelicSelection === 'function') {
            this.ui_closeRelicSelection({ resume: false, restoreFocus: false, outcome: 'cancelled' });
        }
        if (this._marbleShopSession) this.ui_closeMarbleShop?.({ restoreFocus: false, invokeOnClose: false });
        closeAlchemistWorkshopHall(this);
        dismissMerchantArrivalCeremony(this, 'transient_cleanup');
        ceremonyDirector.dismissAll(this, 'transient_cleanup');
        closeInfoBubble();
        resetPinboardInfusion(this);
        if (this._runShopSession?.active && typeof this.ui_hideRunShop === 'function') {
            this.ui_hideRunShop({ invokeOnClose: false, restoreFocus: false, reason: 'transient_cleanup' });
        }
        if (this._moduleEditorActive && typeof this.ui_hideModuleEditor === 'function') {
            this.ui_hideModuleEditor({ invokeOnComplete: false });
        } else if (this._moduleEditorPauseLeaseToken && typeof this.sys_releasePauseLease === 'function') {
            this.sys_releasePauseLease(this._moduleEditorPauseLeaseToken);
            this._moduleEditorPauseLeaseToken = null;
        }

        const bossOverlay = document.getElementById('boss-entrance-overlay');
        if (bossOverlay) {
            bossOverlay.style.display = 'none';
            bossOverlay.classList.remove('boss-entrance-active', 'active');
            bossOverlay.innerHTML = '';
        }

        const chaosOverlay = document.getElementById('chaos-slot-machine-overlay');
        if (chaosOverlay) chaosOverlay.style.display = 'none';

        if (!keepRelicOverlay) {
            const relicOverlay = document.getElementById('phase-relic');
            if (relicOverlay && this.phase !== 'relic') {
                relicOverlay.style.display = 'none';
                relicOverlay.style.pointerEvents = 'none';
                relicOverlay.classList.add('hidden-phase');
                relicOverlay.classList.remove('active-phase', 'relic-debug-picker');
            }
            this.relicOverlayReturnState = null;
            this.stateBeforeRelic = null;
        }

        if (!keepRuneLauncher) {
            if (typeof this.ui_closeRunePicker === 'function') {
                this.ui_closeRunePicker({ restoreFocus: false });
            } else {
                const runePickerOverlay = document.getElementById('rune-picker-overlay');
                if (runePickerOverlay) runePickerOverlay.classList.add('hidden');
                this._pendingRuneGridIndex = null;
            }
            const launcherOpen = typeof this._isRuneLauncherOpen === 'function'
                ? this._isRuneLauncherOpen()
                : false;
            if ((forceRuneLauncher || launcherOpen || this._runeLauncherPauseToken != null)
                && typeof this.ui_closeRuneLauncher === 'function') {
                this.ui_closeRuneLauncher({
                    force: forceRuneLauncher,
                    restoreFocus: false,
                    interruptContext: options.reason || 'transient_cleanup',
                });
            } else if (forceRuneLauncher) {
                const runeLauncher = document.getElementById('phase-rune-launcher');
                if (runeLauncher && !document.body.classList.contains('pc-mode')) {
                    runeLauncher.style.display = 'none';
                    runeLauncher.style.pointerEvents = 'none';
                    runeLauncher.setAttribute('aria-hidden', 'true');
                }
                this._runeLauncherPauseToken = null;
                this._runeLauncherReturnFocus = null;
                this._runeLauncherReturnPhase = null;
            }
        }

        const moduleLayer = document.getElementById('module-editor-layer');
        if (moduleLayer) moduleLayer.remove();
        const moduleEntryLayer = document.getElementById('module-editor-entry-layer');
        if (moduleEntryLayer) moduleEntryLayer.remove();
        if (typeof this._moduleEditor_closePicker === 'function') this._moduleEditor_closePicker();
        this._moduleEditorActive = false;
        this._moduleEditorState = null;
        this._moduleEditorSelectedComponentUid = null;
        this._moduleEditorSelectedSlotIdx = null;

        const toast = document.getElementById('toast');
        if (toast && (this.phase === 'meta' || this.phase === 'gameover')) {
            toast.classList.remove('toast-visible');
            toast.innerText = '';
        }
    },

    ui_getSelectionRequirement() {
        return this.selectionRequiredCount || 3;
    },

    ui_isSelectionConfirmReady() {
        const required = this.ui_getSelectionRequirement();
        if ((this.selectedMarbles || []).length !== required) return false;
        if (this.selectionMode === 'pure_essence') {
            // [feat] 纯净精华允许不注入符文直接进入研磨（只有一个弹珠）
            // 有符文注入时仍需校验 marbleIndex 匹配；无符文时直接放行
            return true;
        }
        return true;
    },

    ui_updateSelectionChoiceStrip() {
        const stripEl = document.getElementById('selection-choice-strip');
        const progressEl = document.getElementById('selection-progress');
        if (!stripEl && !progressEl) return;

        const attrDisplay = (typeof CONFIG !== 'undefined' && CONFIG.ui?.attributeDisplay) ? CONFIG.ui.attributeDisplay : {};
        const isReplace = !!(this.replaceAmmoContext && this.replaceAmmoContext.active);
        let required = this.ui_getSelectionRequirement();
        let selectedItems = [];

        if (isReplace) {
            const ctx = this.replaceAmmoContext;
            const allRecipes = [...(ctx.newRecipes || []), ...(ctx.chargedRecipes || [])];
            const bulletCap = (CONFIG.gameplay.selectionReq || 3);
            required = Math.min(bulletCap, allRecipes.length);
            selectedItems = (ctx.selectedIndices || [])
                .filter(idx => idx >= 0 && idx < allRecipes.length)
                .map(idx => {
                    const recipe = allRecipes[idx];
                    const profile = getAmmoReadabilityProfile(recipe);
                    const source = idx < (ctx.newRecipes || []).length ? '新' : '充';
                    return {
                        icon: profile.primary?.icon || '',
                        label: `${source} ${profile.shapeLabel || '子弹'}`,
                        detail: profile.attributeSummary || profile.directSummary || '',
                    };
                });
        } else {
            required = this.ui_getSelectionRequirement();
            selectedItems = (this.selectedMarbles || []).map(idx => {
                const marble = this.marblesPool?.[idx];
                if (!marble) return null;
                const info = attrDisplay[marble.type] || {};
                const runeCount = Array.isArray(marble.runeSlots) ? marble.runeSlots.length : 0;
                const maxRuneSlots = marble.maxRuneSlots || 3;
                return {
                    icon: info.icon || '',
                    label: marble.getName ? marble.getName() : (info.name || marble.type || '弹珠'),
                    detail: `${info.name || marble.type || ''}${runeCount ? ` / Rune ${runeCount}/${maxRuneSlots}` : ''}`,
                };
            }).filter(Boolean);
        }

        const filled = Math.min(selectedItems.length, required);
        if (stripEl) {
            const chips = [];
            for (let i = 0; i < Math.max(required, filled); i++) {
                const item = selectedItems[i];
                if (item) {
                    const title = [item.label, item.detail].filter(Boolean).join(' · ');
                    chips.push(`<span class="selection-choice-chip is-filled" title="${_escapeHtml(title)}"><span>${i + 1}</span><strong>${item.icon ? `${_escapeHtml(item.icon)} ` : ''}${_escapeHtml(item.label)}</strong></span>`);
                } else {
                    chips.push(`<span class="selection-choice-chip is-empty"><span>${i + 1}</span><strong>待选择</strong></span>`);
                }
            }
            stripEl.innerHTML = chips.join('');
        }

        if (progressEl) {
            progressEl.innerHTML = Array.from({ length: Math.max(1, required) }, (_, i) => (
                `<span class="selection-progress-dot${i < filled ? ' is-filled' : ''}"></span>`
            )).join('');
        }
    },

    ui_getPureEssenceRuneOptions(marbleDef) {
        // [feat] 纯净精华允许任意自己拥有的符文与弹珠合成，
        // 合成后保留弹珠原类型，并把符文元素追加到本轮子弹属性中。
        return (this.runeInventory || []).map((rune, inventoryIndex) => {
            const runeDef = (RUNE_DB || []).find(item => item.id === rune.id);
            if (!runeDef) return null;
            return { inventoryIndex, rune, runeDef };
        }).filter(Boolean);
    },

    ui_fuseRuneIntoMarble(selectionIndex, inventoryIndex) {
        if (!(this.selectedMarbles || []).includes(selectionIndex)) {
            if (typeof showToast === 'function') showToast('请先选中这枚弹珠，再融合符文');
            return;
        }
        const marbleDef = this.marblesPool?.[selectionIndex];
        if (!marbleDef) return;
        if (!Array.isArray(marbleDef.runeSlots)) marbleDef.runeSlots = [];
        marbleDef.maxRuneSlots = marbleDef.maxRuneSlots || 3;
        if (marbleDef.runeSlots.length >= marbleDef.maxRuneSlots) {
            if (typeof showToast === 'function') showToast('符文槽已满');
            return;
        }
        const option = this.ui_getPureEssenceRuneOptions(marbleDef).find(item => item.inventoryIndex === inventoryIndex);
        if (!option) {
            if (typeof showToast === 'function') showToast('找不到该符文');
            return;
        }
        const level = Math.max(1, option.rune.level || 1);
        const statAmount = level * Math.max(1, option.runeDef.baseStatPerLevel || 1);
        marbleDef.runeSlots.push({
            runeId: option.rune.id,
            level,
            element: option.runeDef.element,
            statAmount,
            name: option.runeDef.name,
            icon: option.runeDef.icon,
            rarity: option.runeDef.rarity || 'common',
        });
        if (typeof marbleDef.normalizeRuneSlots === 'function') marbleDef.normalizeRuneSlots();
        if (Array.isArray(this.runeInventory) && inventoryIndex >= 0) {
            this.runeInventory.splice(inventoryIndex, 1);
        }
        this.selectionInjectedRune = null;
        this.ui_updateRuneCountDisplay();
        this.ui_refreshSelectionModeUI();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        if (typeof showToast === 'function') showToast(`已将 ${option.runeDef.name} 融入弹珠`);
    },

    ui_selectPureEssenceRune(selectionIndex, inventoryIndex) {
        this.ui_fuseRuneIntoMarble(selectionIndex, inventoryIndex);
        return;
        if (this.selectionMode !== 'pure_essence') return;
        if (!(this.selectedMarbles || []).includes(selectionIndex)) {
            if (typeof showToast === 'function') showToast('请先选中这枚弹珠，再注入符文。');
            return;
        }
        const marbleDef = this.marblesPool?.[selectionIndex];
        const option = this.ui_getPureEssenceRuneOptions(marbleDef).find(item => item.inventoryIndex === inventoryIndex);
        if (!option) {
            if (typeof showToast === 'function') showToast('找不到该符文。');
            return;
        }
        this.selectionInjectedRune = {
            marbleIndex: selectionIndex,
            inventoryIndex,
            runeId: option.rune.id,
            level: option.rune.level || 1,
            element: option.runeDef.element,
            icon: option.runeDef.icon,
            name: option.runeDef.name,
            baseStatPerLevel: option.runeDef.baseStatPerLevel || 1,
        };
        this.ui_refreshSelectionModeUI();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    ui_renderMarbleRuneSlotsPanel(host, marbleDef, selectionIndex) {
        const isSelected = (this.selectedMarbles || []).includes(selectionIndex);
        if (!Array.isArray(marbleDef.runeSlots)) marbleDef.runeSlots = [];
        marbleDef.maxRuneSlots = marbleDef.maxRuneSlots || 3;
        if (typeof marbleDef.normalizeRuneSlots === 'function') marbleDef.normalizeRuneSlots();
        const slots = marbleDef.runeSlots || [];
        const attrDisplay = (typeof CONFIG !== 'undefined' && CONFIG.ui?.attributeDisplay) ? CONFIG.ui.attributeDisplay : {};
        const slotHtml = Array.from({ length: marbleDef.maxRuneSlots }, (_, idx) => {
            const slot = slots[idx];
            if (!slot) {
                return `<span class="inline-flex min-w-[46px] items-center justify-center rounded-md border border-dashed border-slate-500/70 bg-slate-900/50 px-2 py-1 text-[11px] text-slate-500">空槽</span>`;
            }
            const attr = attrDisplay[slot.element] || {};
            return `<span class="inline-flex min-w-[46px] items-center justify-center gap-1 rounded-md border border-amber-300/70 bg-amber-500/15 px-2 py-1 text-[11px] text-amber-100" title="${_escapeHtml(slot.name || slot.runeId)}">${_escapeHtml(slot.icon || attr.icon || '✦')} ${_escapeHtml(attr.name || slot.element)} +${slot.statAmount || slot.level || 1}</span>`;
        }).join('');
        const options = this.ui_getPureEssenceRuneOptions(marbleDef);
        let optionsHtml = '';
        if (!isSelected) {
            optionsHtml = '<div class="text-xs text-slate-400">选中这枚弹珠后可融合符文。</div>';
        } else if (slots.length >= marbleDef.maxRuneSlots) {
            optionsHtml = '<div class="text-xs text-amber-200">符文槽已满</div>';
        } else if (options.length === 0) {
            optionsHtml = '<div class="text-xs text-slate-400">符文仓库为空。</div>';
        } else {
            optionsHtml = options.map(item => {
                const attr = attrDisplay[item.runeDef.element] || {};
                const amount = Math.max(1, item.rune.level || 1) * Math.max(1, item.runeDef.baseStatPerLevel || 1);
                return `<button type="button" data-inventory-index="${item.inventoryIndex}" class="pure-essence-rune-btn px-2 py-1 rounded-lg border border-slate-600 bg-slate-800/80 text-xs text-slate-200 transition-all hover:border-amber-300 hover:text-white">${item.runeDef.icon || '✦'} ${item.runeDef.name} Lv.${item.rune.level || 1} / ${attr.name || item.runeDef.element} +${amount}</button>`;
            }).join('');
        }
        host.style.display = 'block';
        host.innerHTML = `
            <div class="preview-divider"></div>
            <div class="preview-peg-label">弹珠符文槽</div>
            <div class="text-xs text-slate-300 mb-2">每颗弹珠最多融合 3 枚符文；融合会立即消耗符文，并把它的属性加到这颗弹珠上。</div>
            <div class="flex flex-wrap gap-2 mb-2">${slotHtml}</div>
            <div class="flex flex-wrap gap-2">${optionsHtml}</div>
        `;
        host.querySelectorAll('.pure-essence-rune-btn').forEach(btn => {
            btn.onclick = () => this.ui_fuseRuneIntoMarble(selectionIndex, Number(btn.dataset.inventoryIndex));
        });
    },

    ui_renderPureEssencePanel(marbleDef, selectionIndex) {
        const phaseSelection = document.getElementById('phase-selection');
        if (phaseSelection) phaseSelection.classList.remove('is-replace-ammo');
        const panel = document.getElementById('marble-preview-panel');
        if (!panel) return;
        let host = document.getElementById('selection-augment-panel');
        if (!host) {
            host = document.createElement('div');
            host.id = 'selection-augment-panel';
            host.className = 'mt-3';
            panel.appendChild(host);
        }
        if (!marbleDef || selectionIndex < 0) {
            host.style.display = 'none';
            host.innerHTML = '';
            return;
        }
        if (typeof this.ui_renderMarbleRuneSlotsPanel === 'function') {
            this.ui_renderMarbleRuneSlotsPanel(host, marbleDef, selectionIndex);
            return;
        }
        if (this.selectionMode !== 'pure_essence' || !marbleDef || selectionIndex < 0) {
            host.style.display = 'none';
            host.innerHTML = '';
            return;
        }
        host.style.display = 'block';
        const options = this.ui_getPureEssenceRuneOptions(marbleDef);
        const selectedIndex = (this.selectedMarbles || [])[0];
        const isSelected = selectedIndex === selectionIndex;
        const selectedRune = (isSelected && this.selectionInjectedRune && this.selectionInjectedRune.marbleIndex === selectionIndex)
            ? this.selectionInjectedRune
            : null;
        const attrDisplay = (typeof CONFIG !== 'undefined' && CONFIG.ui?.attributeDisplay) ? CONFIG.ui.attributeDisplay : {};
        const currentDisplay = attrDisplay[marbleDef.type] || {};
        const currentAttrHtml = `<span class="inline-flex items-center gap-1 rounded-full border border-slate-200/45 bg-slate-100/10 px-2 py-0.5 text-[11px] text-slate-100">${currentDisplay.icon || '\u2726'} ${currentDisplay.name || marbleDef.type}</span>`;
        let optionsHtml = '';
        if (!isSelected) {
            optionsHtml = '<div class="text-xs text-slate-400">先选中这枚弹珠，再从下方符文中注入。</div>';
        } else if (options.length === 0) {
            optionsHtml = '<div class="text-xs text-rose-300">当前符文库为空。可直接以原属性进入研磨，或点「跳过研磨」获得随机符文。</div>';
        } else {
            optionsHtml = options.map(item => {
                const active = selectedRune && selectedRune.inventoryIndex === item.inventoryIndex;
                return `<button type="button" data-inventory-index="${item.inventoryIndex}" class="pure-essence-rune-btn px-2 py-1 rounded-lg border text-xs transition-all ${active ? 'border-amber-300 bg-amber-500/20 text-amber-100' : 'border-slate-600 bg-slate-800/80 text-slate-200 hover:border-slate-200 hover:text-white'}">${item.runeDef.icon || '\u2726'} ${item.runeDef.name} Lv.${item.rune.level || 1}</button>`;
            }).join('');
        }
        const selectedRuneText = selectedRune
            ? `已选中合成符文：${selectedRune.icon || '\u2726'} ${selectedRune.name} \u2192 将为弹珠额外添加 ${attrDisplay[selectedRune.element]?.name || selectedRune.element} +${Math.max(1, selectedRune.level || 1) * Math.max(1, selectedRune.baseStatPerLevel || 1)}`
            : '未选中符文：将以原属性进入研磨。';
        host.innerHTML = `
            <div class="preview-divider"></div>
            <div class="preview-peg-label">纯净精华 / 符文合成</div>
            <div class="text-xs text-slate-300 mb-2">可选择任意符文与弹珠合成，为本轮子弹添加对应属性；也可不合成以原属性进入研磨。</div>
            <div class="flex flex-wrap gap-2 mb-2">弹珠原属性：${currentAttrHtml}</div>
            <div class="flex flex-wrap gap-2">${optionsHtml}</div>
            <div class="text-xs ${selectedRune ? 'text-amber-200' : 'text-slate-500'} mt-2">${selectedRuneText}</div>
        `;
        host.querySelectorAll('.pure-essence-rune-btn').forEach(btn => {
            btn.onclick = () => this.ui_selectPureEssenceRune(selectionIndex, Number(btn.dataset.inventoryIndex));
        });
    },

    ui_isFateMomentPhase() {
        return this.phase === 'selection' && this.fateMomentContext && this.fateMomentContext.active;
    },

    /**
     * @method ui_showChaosBulletSlotMachine
     * @description [chaos-skip-upgrade] 渲染混沌精华跳过时的子弹老虎机覆盖层并播放动画。
     * @param {string[][]} slotAttrs 每个 slot 可用的属性列表（顺序）。
     * @param {string[]} finalPicks 每个 slot 最终命中的属性。
     * @param {Object<string,string>} ATTR_LABEL 属性 key -> 显示文本映射。
     * @param {boolean} allSame 是否三连同款。
     * @param {Function} onComplete 玩家点击「进入战斗」按钮后的回调。
     */
    ui_showChaosBulletSlotMachine(slotAttrs, finalPicks, ATTR_LABEL, allSame, onComplete) {
        const runToken = typeof this.sys_captureLifecycleToken === 'function'
            ? this.sys_captureLifecycleToken()
            : null;
        const phaseToken = typeof this.sys_captureLifecycleToken === 'function'
            ? this.sys_captureLifecycleToken({ phaseBound: true })
            : null;
        const expectedPhase = this.phase;
        if (!Number.isInteger(this._chaosSlotMachineSequence)) this._chaosSlotMachineSequence = 0;
        const sessionKey = `chaos-slot:${this._runLifecycleEpoch || 0}:${++this._chaosSlotMachineSequence}`;
        const overlay = document.getElementById('chaos-slot-machine-overlay');
        const slotsEl = document.getElementById('chaos-slot-machine-slots');
        const resultEl = document.getElementById('chaos-slot-machine-result');
        const continueBtn = document.getElementById('chaos-slot-machine-continue');
        if (!overlay || !slotsEl || !resultEl || !continueBtn) {
            if ((!runToken || this.sys_isLifecycleTokenCurrent(runToken)) && typeof onComplete === 'function') onComplete();
            return;
        }
        this._chaosSlotMachineActive = true;
        let completed = false;
        let interruptionHandled = false;
        const teardownSlotMachine = () => {
            overlay.style.display = 'none';
            continueBtn.onclick = null;
        };
        const cancelSlotMachine = () => {
            if (completed) return;
            completed = true;
            this._chaosSlotMachineActive = false;
            teardownSlotMachine();
        };
        const restartSlotMachine = () => {
            if (completed) return false;
            teardownSlotMachine();
            this.ui_showChaosBulletSlotMachine(slotAttrs, finalPicks, ATTR_LABEL, allSame, onComplete);
            return true;
        };
        const handlePhaseInterruption = () => {
            if (completed || interruptionHandled) return;
            interruptionHandled = true;
            teardownSlotMachine();
            if (typeof this.sys_runOrDeferLifecycleContinuation === 'function') {
                const result = this.sys_runOrDeferLifecycleContinuation(
                    `${sessionKey}:restart`,
                    restartSlotMachine,
                    {
                        token: runToken,
                        expectedPhase,
                        onCancel: cancelSlotMachine,
                    }
                );
                if (result === 'deferred') this._chaosSlotMachineActive = true;
                return result;
            }
            return cancelSlotMachine();
        };
        const schedule = (fn, delay) => typeof this.sys_scheduleLifecycleTimeout === 'function'
            ? this.sys_scheduleLifecycleTimeout(fn, delay, { token: phaseToken, onCancel: handlePhaseInterruption })
            : setTimeout(fn, delay);
        const frame = fn => typeof this.sys_scheduleLifecycleFrame === 'function'
            ? this.sys_scheduleLifecycleFrame(fn, { token: phaseToken, onCancel: handlePhaseInterruption })
            : requestAnimationFrame(fn);

        slotsEl.innerHTML = '';
        resultEl.innerText = '';
        continueBtn.style.display = 'none';

        // [v9 里程碑2] 将原“结果先定、仅单按钮观看”的假老虎机升级为【真三选一强化】
        const focusSummary = allSame
            ? `三连共鸣：全弹匣【${ATTR_LABEL[finalPicks[0]] || finalPicks[0]}】+5`
            : finalPicks.map((p, i) => `弹${i + 1} ${ATTR_LABEL[p] || p}+2`).join(' · ');
        const plans = [
            {
                id: 'focus',
                icon: '🎯',
                title: allSame ? '共鸣爆发' : '精准强化',
                desc: focusSummary,
                tag: '强化现有流派',
            },
            {
                id: 'firepower',
                icon: '🔥',
                title: '火力倍增',
                desc: '全弹匣 增幅 +2 · 首位弹药 连射 +1',
                tag: '爆发输出',
            },
            {
                id: 'alchemy',
                icon: '⚗️',
                title: '炼金补给',
                desc: '+1 SP · +15 局内碎片 · 全弹匣随机属性 +1',
                tag: '资源续航',
            },
        ];

        const finishWithPlan = (chosenPlan) => {
            if (completed || (runToken && !this.sys_isLifecycleTokenCurrent(runToken))) return;
            const completeChoice = () => {
                if (completed) return false;
                completed = true;
                this._chaosSlotMachineActive = false;
                teardownSlotMachine();
                if (typeof onComplete === 'function') onComplete(chosenPlan);
                return true;
            };
            if (typeof this.sys_runOrDeferLifecycleContinuation === 'function') {
                this.sys_runOrDeferLifecycleContinuation(`${sessionKey}:complete`, completeChoice, {
                    token: runToken,
                    expectedPhase,
                    onCancel: cancelSlotMachine,
                });
            } else {
                completeChoice();
            }
        };

        resultEl.innerText = '请选择本回合的炼金强化方案（三选一）';
        slotsEl.style.display = 'grid';
        slotsEl.style.gridTemplateColumns = window.innerWidth <= 520 ? '1fr' : 'repeat(auto-fit, minmax(150px, 1fr))';
        slotsEl.style.gap = '10px';
        slotsEl.style.width = '100%';
        plans.forEach((plan) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'chaos-choice-card';
            card.dataset.planId = plan.id;
            card.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-height:64px;padding:12px;border-radius:10px;border:1px solid rgba(251,191,36,0.45);background:rgba(15,23,42,0.94);color:#f8fafc;cursor:pointer;text-align:left;transition:transform 0.12s,border-color 0.12s;';
            card.innerHTML = `
                <div style="display:flex;justify-content:space-between;width:100%;align-items:center;">
                    <span style="font-size:18px;">${plan.icon}</span>
                    <span style="font-size:10px;padding:2px 6px;border-radius:999px;background:rgba(251,191,36,0.16);color:#fcd34d;">${plan.tag}</span>
                </div>
                <div style="font-size:14px;font-weight:bold;color:#fef3c7;">${plan.title}</div>
                <div style="font-size:12px;color:#cbd5e1;line-height:1.4;">${plan.desc}</div>
            `;
            card.onmouseenter = () => { card.style.borderColor = '#fbbf24'; card.style.transform = 'translateY(-2px)'; };
            card.onmouseleave = () => { card.style.borderColor = 'rgba(251,191,36,0.45)'; card.style.transform = 'none'; };
            card.onclick = () => finishWithPlan(plan.id);
            slotsEl.appendChild(card);
        });

        overlay.style.display = 'flex';
    },

    /**
     * @method ui_showNormalWorkshopDispatch
     * @description [Ver 15.1] 普通局 R2+ 回合炼金工坊三仪殿（分馏研磨 / 熔炉合成 / 符文打造，
     *              彻底移除旧版送破绽符文选项）+ 神秘炼金商限时到访第 4 席位与立绘到访演出。
     */
    ui_showBossPackSelection(reward = {}, options = {}) {
        return showBossPackSelection(this, reward, options);
    },

    ui_showNormalWorkshopDispatch(terminalKey, dispatchOptions = {}) {
        if (this._normalDispatchActive) return true;
        const container = document.body || document.getElementById('game-container');
        if (!container) return false;

        // 打开工坊前先收起非 PC 敌人信息抽屉，避免残留抽屉叠加在工坊之下
        if (this.ui && typeof this.ui.closeDrawer === 'function') {
            this.ui.closeDrawer();
        }

        const runToken = typeof this.sys_captureLifecycleToken === 'function'
            ? this.sys_captureLifecycleToken()
            : null;
        const intel = typeof this.sys_getUpcomingBossIntel === 'function'
            ? this.sys_getUpcomingBossIntel()
            : { round: this.round || 2, chapter: 1, targetRounds: (this.campaignMode === 'campaign_100f' || this.saveData?.campaignMode === 'campaign_100f') ? 100 : 20, bossName: '伊格尼斯', roundsUntilBoss: 3, vulnLabel: '穿刺/火焰' };
        const fusionCtx = typeof this.sys_getStandaloneAmmoFusionContext === 'function'
            ? this.sys_getStandaloneAmmoFusionContext()
            : null;
        const canFuse = !!(fusionCtx && !fusionCtx.reason);
        const showAmmoVault = shouldShowAmmoVault(this);
        const showPlinkoFusion = shouldShowPlinkoFusion(this, { canFuse });

        const merchantVisit = getMerchantVisitSummary(this);
        const merchantStation = merchantVisit.visiting ? {
            icon: '🕯️',
            title: merchantVisit.stallName || '神秘炼金商',
            deviceName: '阶段秘摊',
            badge: merchantVisit.badge,
            stockSummary: merchantVisit.stockSummary,
            merchantPortraitHtml: renderMerchantPortraitHtml({ size: 88, variant: 'card' }),
            portraitSrc: renderMerchantPortraitDataUrl(144),
            chips: [
                { text: '📐 阵型直购', tone: 'is-arcane' },
                { text: `💎 ${merchantVisit.fragments}`, tone: 'is-gold' },
            ],
        } : null;

        let resolved = false;
        const reopenHall = () => {
            if (!runToken || this.sys_isLifecycleTokenCurrent(runToken)) {
                this.ui_showNormalWorkshopDispatch(terminalKey, { skipCeremony: true });
            }
        };

        const choose = (choiceId) => {
            if (resolved) return;
            if (runToken && !this.sys_isLifecycleTokenCurrent(runToken)) {
                closeAlchemistWorkshopHall(this);
                return;
            }
            resolved = true;
            closeAlchemistWorkshopHall(this);
            dismissMerchantArrivalCeremony(this, 'choice_selected');

            if (choiceId === 'grind' || choiceId === 'regrind_or_pack') {
                this._lastNormalDispatchRound = this.round || 2;
                const purchasedPack = Array.isArray(this.pendingGrindMaterialPacks) && this.pendingGrindMaterialPacks.length > 0
                    ? this.pendingGrindMaterialPacks.shift()
                    : null;
                this.sys_queueRoundStartReward(purchasedPack ? {
                    type: 'marble_pack',
                    packId: purchasedPack.packDirection || 'mixed',
                    source: 'grind_material_pack',
                    sourceLabel: purchasedPack.name || '商店研磨料包',
                    preservePackSize: true,
                    marbleTypes: purchasedPack.marbleTypes.slice(),
                    round: this.round || 2,
                } : {
                    type: 'marble_pack',
                    packId: 'mixed',
                    source: 'round_dispatch',
                    round: this.round || 2,
                });
                this.sys_startRoundStartResolver();
                return;
            }

            if (choiceId === 'fusion') {
                const opened = typeof this.sys_openStandaloneAmmoFusion === 'function'
                    ? this.sys_openStandaloneAmmoFusion({
                        onDone: () => {
                            this._lastNormalDispatchRound = this.round || 2;
                            showToast('⚗️ 合成子弹已装入弹匣！');
                            this.sys_startRoundStartResolver();
                        },
                        onCancel: () => {
                            reopenHall();
                        },
                    })
                    : false;
                if (!opened) {
                    this._lastNormalDispatchRound = this.round || 2;
                    this.sys_queueRoundStartReward({
                        type: 'marble_pack',
                        packId: 'mixed',
                        source: 'round_dispatch_fallback',
                        round: this.round || 2,
                    });
                    this.sys_startRoundStartResolver();
                }
                return;
            }

            if (choiceId === 'rune_forge') {
                const opened = typeof this.ui_openRuneAnvilForge === 'function'
                    ? this.ui_openRuneAnvilForge({
                        workshopMode: true,
                        freeWorkshopFuel: true,
                        onComplete: () => {
                            this._lastNormalDispatchRound = this.round || 2;
                            this.sys_startRoundStartResolver();
                        },
                        onCancel: () => {
                            reopenHall();
                        },
                    })
                    : false;
                if (opened === false) {
                    reopenHall();
                }
                return;
            }

            if (choiceId === 'merchant_shop') {
                if (typeof this.ui_showRunShop === 'function') {
                    this.ui_showRunShop(() => {
                        reopenHall();
                    }, {
                        reason: 'workshop_merchant',
                    });
                } else {
                    reopenHall();
                }
            }
        };

        const shown = showAlchemistWorkshopHall(this, {
            intel,
            canFuse,
            showPlinkoFusion,
            showAmmoVault,
            merchantStation,
            onChoice: choose,
            onSkipCombat: (bonusFragments) => {
                if (resolved) return;
                resolved = true;
                closeAlchemistWorkshopHall(this);
                dismissMerchantArrivalCeremony(this, 'skip_to_combat');
                const bonus = Math.max(0, Math.floor(Number(bonusFragments) || 0));
                if (bonus > 0) {
                    this.runFragments = Math.max(0, Math.floor(Number(this.runFragments) || 0)) + bonus;
                    this._displayedRunFragments = this.runFragments;
                    this.ui_updateRunFragments?.({ pulse: true, delta: bonus });
                }
                this._lastNormalDispatchRound = this.round || 2;
                showToast(`⚔️ 直接开战！获赠 ${bonus} 局内碎片`);
                this.sys_saveRunState?.();
                this.sys_startRoundStartResolver();
            },
            onOpenCodex: () => {
                this.ui_openTruthBook?.({ fromOverlay: true, entryId: 'truth_core_workshop_dispatch' });
            },
            onOpenTranscendentCodex: () => {
                this.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent', returnLabel: '返回工坊' });
            },
        });
        if (!shown) return false;

        // 兼容标记：同步确认工坊大厅内的锻铁席位(data-nwd-anvil)、图鉴直达(data-nwd-codex)与超凡图鉴(data-nwd-transcendent-codex)
        const anvilStationBtn = document.querySelector?.('#normal-workshop-dispatch-overlay [data-dispatch-choice="rune_forge"]');
        anvilStationBtn?.setAttribute?.('data-nwd-anvil', 'true');
        const codexBtn = document.querySelector?.('#normal-workshop-dispatch-overlay [data-nwd-codex]');
        codexBtn?.setAttribute?.('data-nwd-codex', 'true');
        const transcendentBtn = document.querySelector?.('#normal-workshop-dispatch-overlay [data-nwd-transcendent-codex]');
        transcendentBtn?.setAttribute?.('data-nwd-transcendent-codex', 'true');

        // 本回合首次进入工坊且神秘炼金商到访时，叠加 L8 轻覆层到访演出（1.4s 自动落幕，轻点即跳过）
        if (merchantVisit.visiting && !dispatchOptions.skipCeremony) {
            playMerchantArrivalCeremony(this);
        }

        return true;
    },

    ui_renderReplaceAmmoUI() {
        // @section:replace_ammo_init - 初始化上下文、获取 DOM 元素并设置标题文字
        const ctx = this.replaceAmmoContext;
        if (!ctx || !ctx.active) return;

        const gridEl = document.getElementById('marble-selection-grid');
        const labelEl = document.getElementById('selection-mode-label');
        const subtitleEl = document.getElementById('selection-mode-subtitle');
        const confirmBtn = document.getElementById('confirm-selection-btn');
        const skipGrindBtn = document.getElementById('skip-grind-btn');
        const countEl = document.getElementById('selected-count');
        const requiredEl = document.getElementById('selected-required-count');
        const recipeHud = document.getElementById('recipe-hud-container');
        const previewPanel = document.getElementById('marble-preview-panel');

        if (recipeHud) recipeHud.classList.add('hidden');
        if (skipGrindBtn) skipGrindBtn.style.display = 'none';
        const _skipChaosBtnInReplace = document.getElementById('skip-chaos-btn');
        if (_skipChaosBtnInReplace) _skipChaosBtnInReplace.style.display = 'none';
        document.getElementById('phase-selection')?.classList.add('is-replace-ammo');
        if (previewPanel) previewPanel.className = 'marble-preview-hidden';

        const newRecipes = ctx.newRecipes || [];
        const chargedRecipes = ctx.chargedRecipes || [];
        const bulletCap = (CONFIG.gameplay.selectionReq || 3);
        const maxSelect = Math.min(bulletCap, newRecipes.length + chargedRecipes.length);
        const selectedIndices = ctx.selectedIndices || [];
        const needed = Math.max(0, maxSelect - selectedIndices.length);

        if (labelEl) labelEl.innerText = ctx.ammoFusionSealed ? '合成后的弹匣' : '子弹替换';
        if (subtitleEl) {
            subtitleEl.style.display = 'block';
            const allAmmo = [...newRecipes, ...chargedRecipes];
            const selected = selectedIndices.map(index => allAmmo[index]).filter(Boolean);
            const retainedOldSlots = selectedIndices.map(index => index < newRecipes.length ? -1 : index - newRecipes.length);
            const selectedAmmo = ctx.workshopPackComparison
                ? issueWorkshopSelection(selected, chargedRecipes, retainedOldSlots, this._workshopBattleReturn?.ammo || [])
                : selected;
            subtitleEl.innerText = ctx.workshopPackComparison
                ? `已选 ${selectedAmmo.length}/${maxSelect} 槽 · 点卡片选弹，点右上「详」查属性`
                : `选择出战的 ${maxSelect} 枚子弹 · 点右上「详」查精确属性`;
        }
        if (countEl) countEl.innerText = String(selectedIndices.length);
        if (requiredEl) requiredEl.innerText = String(maxSelect);
        this.ui_updateSelectionChoiceStrip();

        // @section:replace_ammo_tier_calc - 子弹等级与主属性计算函数（_calcTier / _calcDominant）
        // [tsk-bullet-ui] 稀有度同时考虑普通属性、连射倍率以及爆破/套娃/激光/共鸣/七彩等特殊属性。
        const _statKeys = ['damage','bounce','pierce','scatter','cryo','pyro','lightning','laser','flying_sword','wind','resonance','venom','overcharge','echo'];
        const _calcSpecialBonus = (recipe) => {
            let bonus = 0;
            if (recipe.explosive) bonus += 8;            // 爆破：等同 1 张 A 级属性
            if (recipe.isMatryoshka) bonus += 6;         // 套娃：连锁载荷
            if (recipe.isLaser) bonus += 5;              // 激光本体
            if (recipe.type === 'rainbow' || recipe._marbleType === 'rainbow') bonus += 6;
            if (recipe.type === 'resonance' || recipe._marbleType === 'resonance') bonus += 4;
            if (recipe.type === 'venom' || recipe._marbleType === 'venom') bonus += 4;
            if (recipe.type === 'overcharge' || recipe._marbleType === 'overcharge') bonus += 5;
            if (recipe.type === 'echo' || recipe._marbleType === 'echo') bonus += 4;
            return bonus;
        };
        const _calcTier = (recipe) => {
            const mc = recipe.multicast || 0;
            const mcTier = mc >= 12 ? 3 : mc >= 6 ? 2 : mc >= 3 ? 1 : 0;
            let statSum = 0;
            _statKeys.forEach(k => { if (recipe[k] > 0) statSum += recipe[k]; });
            statSum += _calcSpecialBonus(recipe);
            const statTier = statSum >= 35 ? 3 : statSum >= 20 ? 2 : statSum >= 8 ? 1 : 0;
            return Math.max(mcTier, statTier);
        };

        const _calcDominant = (recipe) => {
            let statSum = 0;
            let maxKey = null, maxVal = 0;
            _statKeys.forEach(k => {
                const v = recipe[k] || 0;
                if (v > 0) { statSum += v; if (v > maxVal) { maxVal = v; maxKey = k; } }
            });
            // [tsk-bullet-ui] 主题色优先取特殊属性（爆破/激光/飞剑/套娃），保证视觉与玩法对应
            if (recipe.explosive && (!maxKey || maxVal < 6)) maxKey = 'pyro';
            if (recipe.isLaser) { maxKey = 'laser'; maxVal = Math.max(maxVal, 8); }
            if (recipe.isMatryoshka && !maxKey) maxKey = 'lightning';
            if (!maxKey || maxVal <= 5 || statSum === 0 || maxVal / statSum < 0.5) return null;
            const ATTR_THEMES = {
                pyro:        ['linear-gradient(160deg,#7c2d12 0%,#431407 60%,#1c0a03 100%)', '#f97316', '#fdba74', '#7c2d12'],
                cryo:        ['linear-gradient(160deg,#0c4a6e 0%,#082f49 60%,#020f1a 100%)', '#06b6d4', '#bae6fd', '#0c4a6e'],
                lightning:   ['linear-gradient(160deg,#3b0764 0%,#1e0536 60%,#0a0118 100%)', '#c084fc', '#e9d5ff', '#3b0764'],
                laser:       ['linear-gradient(160deg,#0c2a4a 0%,#061525 60%,#020810 100%)', '#60a5fa', '#bfdbfe', '#0c2a4a'],
                bounce:      ['linear-gradient(160deg,#14532d 0%,#052e16 60%,#010f07 100%)', '#22c55e', '#bbf7d0', '#14532d'],
                pierce:      ['linear-gradient(160deg,#7f1d1d 0%,#450a0a 60%,#1a0303 100%)', '#ef4444', '#fecaca', '#7f1d1d'],
                scatter:     ['linear-gradient(160deg,#713f12 0%,#3b1f05 60%,#150b01 100%)', '#eab308', '#fef08a', '#713f12'],
                damage:      ['linear-gradient(160deg,#4a1d96 0%,#2e1065 60%,#0f0528 100%)', '#a855f7', '#e9d5ff', '#4a1d96'],
                wind:        ['linear-gradient(160deg,#064e3b 0%,#022c22 60%,#010f0a 100%)', '#34d399', '#a7f3d0', '#064e3b'],
                flying_sword:['linear-gradient(160deg,#0c4a6e 0%,#082f49 60%,#020f1a 100%)', '#0ea5e9', '#bae6fd', '#0c4a6e'],
                resonance:   ['linear-gradient(160deg,#78350f 0%,#451a03 60%,#1c0a00 100%)', '#f59e0b', '#fde68a', '#78350f'],
                venom:       ['linear-gradient(160deg,#14532d 0%,#052e16 60%,#010f07 100%)', '#4ade80', '#bbf7d0', '#14532d'],
                overcharge:  ['linear-gradient(160deg,#78350f 0%,#451a03 60%,#1c0a00 100%)', '#f59e0b', '#fde68a', '#78350f'],
                echo:        ['linear-gradient(160deg,#0c2a4a 0%,#061525 60%,#020810 100%)', '#60a5fa', '#bfdbfe', '#0c2a4a'],
            };
            const theme = ATTR_THEMES[maxKey] || null;
            return theme ? { key: maxKey, val: maxVal, theme } : null;
        };

        const TIER_STYLES = [
            { label: 'C', labelColor: '#94a3b8', borderIdle: '#475569', bgIdle: 'rgba(30,41,59,0.75)', bgSelected: 'rgba(245,158,11,0.12)', pulseClass: '' },
            { label: 'B', labelColor: '#34d399', borderIdle: '#34d399', bgIdle: 'rgba(6,78,59,0.35)', bgSelected: 'rgba(245,158,11,0.15)', pulseClass: 'pulse-b' },
            { label: 'A', labelColor: '#c084fc', borderIdle: '#c084fc', bgIdle: 'rgba(88,28,135,0.35)', bgSelected: 'rgba(245,158,11,0.15)', pulseClass: 'pulse-a' },
            { label: 'S', labelColor: '#facc15', borderIdle: '#facc15', bgIdle: 'rgba(120,53,15,0.40)', bgSelected: 'rgba(245,158,11,0.22)', pulseClass: 'pulse-s' },
        ];

        // @section:replace_ammo_card_render - 子弹卡片 DOM 渲染：renderCard + makeRow + 将卡片添加到网格
        if (gridEl) {
            // [BUGFIX v2] 改用绝对定位方案，彻底绕开多层 flex 高度链传递问题。
            // 原方案依赖 flex:1 逐层传递高度（phase-selection→parentEl→gridEl→wrapper→row→cards），
            // 任何一层的 padding/items-center/justify-content:space-between 都可能导致高度塌陷。
            // 新方案：parentEl 设为 position:relative，gridEl 绝对定位充满 parentEl，
            // 完全绕开 flex 高度传递，gridEl 的高度 = parentEl 的实际高度（由 flex:1 正确分配）。
            const parentEl = gridEl.parentElement;
            if (parentEl) {
                parentEl.style.position = 'relative';
                parentEl.style.overflow = 'hidden';
            }
            gridEl.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;padding:0;max-width:none;max-height:none;margin:0;gap:0;overflow:hidden;';
            gridEl.innerHTML = '';

            // [v11.1] 允许纵向平滑滚动 + 紧凑内边距，彻底消除 375×667 下子弹卡片被截断
            const wrapper = document.createElement('div');
            wrapper.className = 'replace-ammo-scroll-wrap custom-scrollbar';
            wrapper.style.cssText = 'width:100%;flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;padding:6px 8px 8px;';

            const renderCard = (recipe, globalIdx) => {
                const isSelected = selectedIndices.includes(globalIdx);
                const tier = _calcTier(recipe);
                const ts = TIER_STYLES[tier];
                const dominant = _calcDominant(recipe);

                const cardWrap = document.createElement('div');
                // [tsk-bullet-ui] 添加 .replace-ammo-card 类用于全局 hover 样式（鼠标悬浮时上抬+加亮）
                cardWrap.className = 'replace-ammo-card';
                cardWrap.style.cssText = 'position:relative;border-radius:12px;overflow:visible;height:100%;display:flex;flex-direction:column;box-sizing:border-box;transition:transform 0.25s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.25s ease;';
                cardWrap.tabIndex = 0;
                cardWrap.setAttribute('role', 'button');
                cardWrap.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
                cardWrap.title = isSelected ? '已选择，点击或按 Enter 取消' : '点击或按 Enter 选择这枚子弹';
                cardWrap.dataset.dominantColor = dominant ? dominant.theme[1] : ts.borderIdle;
                // [bitmap-replace-ammo] 标记稀有度，CSS 用 [data-tier] 切换 9-Slice 边框
                cardWrap.dataset.tier = ['C','B','A','S'][tier] || 'C';
                if (isSelected) {
                    cardWrap.style.margin = '0 6px';
                    cardWrap.style.transform = 'translateY(-8px) scale(1.05)';
                    cardWrap.style.boxShadow = '0 12px 32px rgba(0,0,0,0.6), 0 0 20px ' + (dominant ? dominant.theme[1] : ts.borderIdle) + '44';
                }

                const card = document.createElement('div');
                card.className = isSelected ? ts.pulseClass : '';
                if (dominant) {
                    const [bgGrad, accent, embossL, embossD] = dominant.theme;
                    const embossOverlay = 'linear-gradient(135deg,' + embossL + '22 0%,transparent 40%,transparent 60%,' + embossD + '44 100%)';
                    card.style.background = bgGrad;
                    const embossLayer = document.createElement('div');
                    embossLayer.style.cssText = 'position:absolute;inset:0;border-radius:12px;pointer-events:none;background:' + embossOverlay + ';';
                    cardWrap.appendChild(embossLayer);
                } else {
                    card.style.background = isSelected ? ts.bgSelected : ts.bgIdle;
                }

                const qualityBorder = dominant ? dominant.theme[1] : ts.borderIdle;
                card.style.cssText += [
                    'position:relative',
                    'display:flex',
                    'flex-direction:column',
                    'align-items:stretch',
                    'padding:24px 6px 8px',
                    'border-radius:12px',
                    'cursor:pointer',
                    'user-select:none',
                    'flex:1',
                    'height:100%',
                    'border:2px solid ' + qualityBorder,
                    isSelected ? 'outline:2px solid #f59e0b;outline-offset:3px;' : 'outline:none;',
                ].join(';');
                cardWrap.appendChild(card);

                const iconArea = document.createElement('div');
                // [tsk-bullet-ui] 顶部图标常驻：所有卡片都展示主属性图标（原来仅在 isSelected 时浮动）
                iconArea.style.cssText = 'position:absolute;top:-18px;left:50%;transform:translateX(-50%);z-index:20;pointer-events:none;';
                iconArea.className = isSelected ? 'card-floating' : 'card-icon-idle';

                const attrIcons = (typeof CONFIG !== 'undefined' && CONFIG.ui && CONFIG.ui.attributeDisplay) ? CONFIG.ui.attributeDisplay : {};
                // [tsk-bullet-ui] 主属性优先识别：爆破/激光/套娃/连射 等特殊属性优先显示，其次才是数值最高的元素属性
                let mainAttrKey;
                if (recipe.explosive) mainAttrKey = 'explosive';
                else if (recipe.isLaser) mainAttrKey = 'laser';
                else if (recipe.isMatryoshka) mainAttrKey = 'matryoshka';
                else if (recipe.type === 'rainbow' || recipe._marbleType === 'rainbow') mainAttrKey = 'rainbow';
                else if (recipe.type === 'resonance' || recipe._marbleType === 'resonance') mainAttrKey = 'resonance';
                else if (recipe.type === 'venom' || recipe._marbleType === 'venom') mainAttrKey = 'venom';
                else if (recipe.type === 'overcharge' || recipe._marbleType === 'overcharge') mainAttrKey = 'overcharge';
                else if (recipe.type === 'echo' || recipe._marbleType === 'echo') mainAttrKey = 'echo';
                else if (dominant) mainAttrKey = dominant.key;
                else mainAttrKey = recipe.pyro > 0 ? 'pyro' : recipe.cryo > 0 ? 'cryo' : recipe.lightning > 0 ? 'lightning' : 'damage';
                if (this.pixelArtMode) {
                    // 像素模式：四维灰描边水平星条卡 + 右上角独立「详」按钮（与选弹零冲突）
                    return buildPixelAmmoCard({
                        recipe,
                        selected: isSelected,
                        tier,
                        mainAttrKey,
                        onToggle: () => this.ui_toggleReplaceAmmoCard(globalIdx),
                        onInspect: () => openBulletAnatomyModal(this, recipe, {
                            isSelected,
                            onToggleSelect: () => this.ui_toggleReplaceAmmoCard(globalIdx),
                        }),
                    });
                }
                const mainAttrInfo = attrIcons[mainAttrKey] || { icon: '🔮', color: '#94a3b8' };
                const _iconBorderColor = (mainAttrInfo.color && mainAttrInfo.color.indexOf('gradient') === -1) ? mainAttrInfo.color : '#facc15';

                // [icon-fix] 替换子弹卡片：优先使用与命运选择卡片一致的 ammo 位图
                const ammoBitmapSrc = getAmmoIconSrcByKey(mainAttrKey);
                const iconInner = ammoBitmapSrc
                    ? `<img src="${ammoBitmapSrc}" alt="${mainAttrInfo.icon}" style="width:24px;height:24px;object-fit:contain;display:block;" loading="lazy" onerror="this.outerHTML='${(mainAttrInfo.icon || '').replace(/'/g, '&#39;')}';" />`
                    : (mainAttrInfo.icon || '');
                iconArea.innerHTML = `
                    <div style="width:38px;height:38px;background:rgba(15,23,42,0.92);border:2px solid ${_iconBorderColor};border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:20px;box-shadow:0 4px 12px rgba(0,0,0,0.55), 0 0 10px ${_iconBorderColor}88;">
                        ${iconInner}
                    </div>
                `;
                cardWrap.appendChild(iconArea);

                const tierBadge = document.createElement('div');
                tierBadge.style.cssText = 'position:absolute;top:4px;left:6px;font-size:10px;font-weight:900;padding:1px 4px;border-radius:4px;z-index:12;color:' + (dominant ? dominant.theme[1] : ts.labelColor) + ';background:rgba(15,23,42,0.8);border:1px solid ' + (dominant ? dominant.theme[1] : ts.labelColor) + ';';
                tierBadge.innerText = tier === 3 ? '✦ S' : tier === 2 ? 'A' : tier === 1 ? 'B' : 'C';
                card.appendChild(tierBadge);

                const fallbackInfoBtn = document.createElement('button');
                fallbackInfoBtn.type = 'button';
                fallbackInfoBtn.className = 'vbc-info-btn';
                fallbackInfoBtn.dataset.vbcInfoBtn = 'true';
                fallbackInfoBtn.textContent = '详';
                fallbackInfoBtn.setAttribute('aria-label', '查看子弹详细属性');
                fallbackInfoBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openBulletAnatomyModal(this, recipe, {
                        isSelected,
                        onToggleSelect: () => this.ui_toggleReplaceAmmoCard(globalIdx),
                    });
                });
                card.appendChild(fallbackInfoBtn);

                // [tsk-bullet-ui] 显示数值属性 + 特殊属性（爆破/套娃/激光/连射/七彩/共鸣）
                const attrKeys = ['damage','bounce','pierce','scatter','cryo','pyro','lightning','laser','flying_sword','wind','resonance','venom','overcharge','echo'];
                const sortedAttrs = attrKeys
                    .map(k => ({ key: k, val: recipe[k] || 0 }))
                    .filter(a => a.val > 0)
                    .sort((a, b) => b.val - a.val);

                const specialAttrs = [];
                if (recipe.explosive) specialAttrs.push({ key: 'explosive', label: '✓' });
                if (recipe.isMatryoshka) specialAttrs.push({ key: 'matryoshka', label: '✓' });
                if (recipe.isLaser && (recipe.laser || 0) === 0) specialAttrs.push({ key: 'laser', label: '✓' });
                if (recipe.type === 'rainbow' || recipe._marbleType === 'rainbow') specialAttrs.push({ key: 'rainbow', label: '✓' });
                if (recipe.type === 'resonance' || recipe._marbleType === 'resonance') specialAttrs.push({ key: 'resonance', label: '✓' });
                if (recipe.type === 'venom' || recipe._marbleType === 'venom') specialAttrs.push({ key: 'venom', label: '✓' });
                if (recipe.type === 'overcharge' || recipe._marbleType === 'overcharge') specialAttrs.push({ key: 'overcharge', label: '✓' });
                if (recipe.type === 'echo' || recipe._marbleType === 'echo') specialAttrs.push({ key: 'echo', label: '✓' });
                const extraMc = Math.max(0, Math.floor(Number(recipe.multicast) || 0));
                if (extraMc > 0) specialAttrs.push({ key: 'multicast', label: `×${1 + extraMc}` });

                const attrsContainer = document.createElement('div');
                attrsContainer.style.cssText = 'display:flex;flex-direction:column;gap:3px;margin-top:auto;width:100%;';

                // 特殊属性优先显示在顶部（更醒目），数值属性补足到 4 行
                const allRows = specialAttrs.concat(sortedAttrs).slice(0, 4);
                allRows.forEach(attr => {
                    const info = attrIcons[attr.key] || {};
                    const isSpecial = attr.label !== undefined;
                    const valText = isSpecial ? attr.label : String(attr.val);
                    const borderColor = (info.color && info.color.indexOf('gradient') === -1) ? info.color : '#facc15';
                    const labelColor = borderColor;
                    const row = document.createElement('div');
                    row.style.cssText = `display:flex;align-items:center;justify-content:space-between;width:100%;padding:2px 6px;background:rgba(0,0,0,${isSpecial ? '0.45' : '0.3'});border-radius:4px;border-left:2px solid ${borderColor};`;
                    row.innerHTML = `
                        <span style="font-size:10px;color:${labelColor};display:flex;align-items:center;gap:2px;">
                            <span style="font-size:11px;">${info.icon || '◆'}</span>
                            <span>${info.name || attr.key}</span>
                        </span>
                        <span style="font-size:11px;font-weight:800;color:#fff;">${valText}</span>
                    `;
                    attrsContainer.appendChild(row);
                });
                card.appendChild(attrsContainer);

                cardWrap.onclick = () => this.ui_toggleReplaceAmmoCard(globalIdx);
                cardWrap.onkeydown = (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        this.ui_toggleReplaceAmmoCard(globalIdx);
                    }
                };
                return cardWrap;
            };

            const makeRow = (recipes, startIdx, headerText, headerColor) => {
                const row = document.createElement('div');
                row.className = 'replace-ammo-section';
                row.style.cssText = 'display:flex;flex-direction:column;gap:5px;flex:0 0 auto;overflow:visible;';
                const header = document.createElement('div');
                header.style.cssText = 'font-size:11px;color:' + headerColor + ';font-weight:800;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 2px;letter-spacing:0.4px;';
                const titleSpan = document.createElement('span');
                titleSpan.innerText = headerText;
                header.appendChild(titleSpan);
                if (recipes === newRecipes) mountAmmoFusionEntry(this, header);
                row.appendChild(header);
                const cards = document.createElement('div');
                cards.style.cssText = 'display:grid;gap:6px;width:100%;align-items:stretch;';
                const cols = Math.min(3, Math.max(1, recipes.length));
                cards.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
                recipes.forEach((recipe, i) => {
                    cards.appendChild(renderCard(recipe, startIdx + i));
                });
                row.appendChild(cards);
                return row;
            };

            if (newRecipes.length > 0) wrapper.appendChild(makeRow(newRecipes, 0, ctx.ammoFusionSealed ? '合成与新弹' : '✨ 本回合研磨', '#38bdf8'));
            if (chargedRecipes.length > 0) wrapper.appendChild(makeRow(chargedRecipes, newRecipes.length, ctx.ammoFusionSealed ? '保留旧弹' : '⚡ 上回合充能', '#fbbf24'));
            gridEl.appendChild(wrapper);
        }

        // @section:replace_ammo_confirm_btn - 确认按钮与跳过按钮状态同步
        if (confirmBtn) {
            confirmBtn.disabled = maxSelect <= 0 || selectedIndices.length !== maxSelect;
            confirmBtn.innerText = '确认（已选 ' + selectedIndices.length + '/' + maxSelect + '）';
            confirmBtn.innerText = maxSelect <= 0
                ? '没有可用子弹'
                : ctx.ammoFusionSealed ? '装填 ' + selectedIndices.length + ' 枚并出战'
                    : '确认（已选 ' + selectedIndices.length + '/' + maxSelect + '）';
            confirmBtn.title = confirmBtn.disabled
                ? (maxSelect <= 0 ? '当前没有可用子弹' : `还需要选择 ${needed} 枚子弹`)
                : '确认这些子弹并进入战斗';
            confirmBtn.setAttribute('aria-disabled', confirmBtn.disabled ? 'true' : 'false');
            confirmBtn.onclick = () => { if (typeof this.sys_confirmReplaceAmmo === 'function') this.sys_confirmReplaceAmmo(); };
        }

        let hintEl = document.getElementById('selection-action-hint');
        if (!hintEl && confirmBtn && confirmBtn.parentNode) {
            hintEl = document.createElement('div');
            hintEl.id = 'selection-action-hint';
            hintEl.className = 'selection-action-hint';
            confirmBtn.parentNode.insertBefore(hintEl, confirmBtn);
        }
        if (hintEl) {
            hintEl.style.display = 'block';
            hintEl.className = 'selection-action-hint' + (needed > 0 || maxSelect <= 0 ? ' warn' : '');
            hintEl.innerText = maxSelect <= 0
                ? '没有可用子弹，无法进入战斗。'
                : needed > 0
                    ? `还需要选择 ${needed} 枚子弹。`
                    : '选择完成，可以确认进入战斗。';
        }

        let skipBtn = document.getElementById('replace-ammo-skip-btn');
        if (!skipBtn) {
            skipBtn = document.createElement('button');
            skipBtn.id = 'replace-ammo-skip-btn';
            skipBtn.className = 'mt-2 flex items-center gap-1.5 px-4 py-2 bg-slate-800/80 border border-slate-600/60 rounded-lg text-xs text-slate-300 hover:bg-slate-700/80 hover:border-slate-400/80 hover:text-white transition-all duration-200';
            skipBtn.innerHTML = '<span>⏩</span><span>跳过替换（保留现役主弹 · 新弹入库）</span>';
            if (confirmBtn && confirmBtn.parentNode) confirmBtn.parentNode.insertBefore(skipBtn, confirmBtn.nextSibling);
        }
        // [bullet-replace-fix] 纯净精华跳过研磨场景下没有「新研磨子弹」可回退，
        // 跳过将导致 ammoQueue 为空进入战斗死循环，因此仅在有新研磨子弹时显示该按钮。
        skipBtn.style.display = newRecipes.length > 0 && !ctx.ammoFusionSealed ? 'flex' : 'none';
        skipBtn.onclick = () => { if (typeof this.sys_skipReplaceAmmo === 'function') this.sys_skipReplaceAmmo(); };
    },

    ui_toggleReplaceAmmoCard(globalIdx) {
        const ctx = this.replaceAmmoContext;
        if (!ctx || !ctx.active) return false;
        const selectedIndices = ctx.selectedIndices || [];
        const bulletCap = (CONFIG.gameplay.selectionReq || 3);
        const maxSelect = Math.min(bulletCap, ((ctx.newRecipes || []).length + (ctx.chargedRecipes || []).length));
        const idx = selectedIndices.indexOf(globalIdx);
        let changed = false;
        if (idx > -1) {
            selectedIndices.splice(idx, 1);
            changed = true;
        } else if (selectedIndices.length < maxSelect) {
            selectedIndices.push(globalIdx);
            changed = true;
        } else {
            showToast(`最多选择 ${maxSelect} 枚子弹`);
        }
        ctx.selectedIndices = selectedIndices;
        this.ui_renderReplaceAmmoUI();
        if (changed && typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        return changed;
    },

    ui_selectReplaceAmmoTarget(ammoIdx) {
        if (this.replaceAmmoContext) this.replaceAmmoContext.selectedIndex = ammoIdx;
    },

    ui_rerollMarbleSelection() {
        if (this.phase !== 'selection' || (this.replaceAmmoContext && this.replaceAmmoContext.active)) return;
        const isFateSelection = this.selectionMode === 'chaos_essence' || this.selectionMode === 'pure_essence';
        if (!isFateSelection) {
            showToast('已抽出的弹珠不能使用命运重铸。');
            return;
        }
        if (!(this.ownedRelics || []).includes('fate_reroll_token')) {
            if (window.showToast) showToast('需要遗物「命运重铸币」才能刷新弹珠候选。');
            return;
        }
        if (this.selectionRerollUsed) {
            if (window.showToast) showToast('本次命运抉择已经刷新过。');
            return;
        }
        this.selectionRerollUsed = true;
        this.selectedMarbles = [];
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;
        const countEl = document.getElementById('selected-count');
        const confirmBtn = document.getElementById('confirm-selection-btn');
        if (countEl) countEl.innerText = '0';
        if (confirmBtn) confirmBtn.disabled = true;
        if (typeof this.spawn_generateMarbleOptions === 'function') this.spawn_generateMarbleOptions();
        if (typeof this.ui_refreshSelectionModeUI === 'function') this.ui_refreshSelectionModeUI();
        if (window.showToast) showToast('弹珠候选已刷新。');
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    ui_refreshSelectionModeUI() {
        // [ammo-replace] 如果当前处于替换阶段，跳过普通选择 UI 刷新，改由 ui_renderReplaceAmmoUI 控制
        if (this.replaceAmmoContext && this.replaceAmmoContext.active) {
            const rerollBtn = document.getElementById('selection-reroll-btn');
            if (rerollBtn) rerollBtn.style.display = 'none';
            this.ui_renderReplaceAmmoUI();
            return;
        }
        const isFateSelection = this.selectionMode === 'chaos_essence' || this.selectionMode === 'pure_essence';
        const countEl = document.getElementById('selected-count');
        const requiredEl = document.getElementById('selected-required-count');
        const labelEl = document.getElementById('selection-mode-label');
        const subtitleEl = document.getElementById('selection-mode-subtitle');
        const confirmBtn = document.getElementById('confirm-selection-btn');
        const selectedCount = (this.selectedMarbles || []).length;
        const required = this.ui_getSelectionRequirement();
        // [pure_essence 修复] 纯净精华模式下展示单卡居中布局
        const gridEl = document.getElementById('marble-selection-grid');
        if (gridEl) {
            if (this.selectionMode === 'pure_essence') {
                gridEl.style.gridTemplateColumns = '1fr';
                gridEl.style.maxWidth = '160px';
            } else {
                gridEl.style.gridTemplateColumns = '';
                gridEl.style.maxWidth = '';
            }
        }
        // [pure_essence] 控制「跳过研磨」按钮的显示/隐藏
        const skipGrindBtn = document.getElementById('skip-grind-btn');
        if (skipGrindBtn) {
            skipGrindBtn.style.display = (this.selectionMode === 'pure_essence') ? 'flex' : 'none';
        }
        // [chaos-skip-upgrade] 混沌精华跳过按钮：仅在混沌精华模式下，且存在可升级的充能子弹时显示
        const skipChaosBtn = document.getElementById('skip-chaos-btn');
        if (skipChaosBtn) {
            const hasChargedAmmo = Array.isArray(this._chargedAmmoQueue) && this._chargedAmmoQueue.length > 0;
            skipChaosBtn.style.display = (this.selectionMode === 'chaos_essence' && hasChargedAmmo) ? 'flex' : 'none';
        }
        // [tsk-668f3dba] 进入正常选择阶段时隐藏替换跳过按钮
        const replaceSkipBtn = document.getElementById('replace-ammo-skip-btn');
        if (replaceSkipBtn) replaceSkipBtn.style.display = 'none';
        const actionHint = document.getElementById('selection-action-hint');
        if (actionHint) {
            actionHint.innerText = '';
            actionHint.style.display = 'none';
        }
        if (countEl) countEl.innerText = String(selectedCount);
        if (requiredEl) requiredEl.innerText = String(required);
        this.ui_updateSelectionChoiceStrip();
        if (labelEl) {
            labelEl.innerText = this.selectionMode === 'pure_essence'
                ? '纯净精华'
                : this.selectionMode === 'chaos_essence'
                    ? '混沌精华'
                    : '选择弹珠';
        }
        if (subtitleEl) {
            if (this.selectionMode === 'pure_essence') {
                const injected = this.selectionInjectedRune
                    ? `已选：${this.selectionInjectedRune.icon || '\u2726'} ${this.selectionInjectedRune.name}`
                    : '尚未注入符文';
                subtitleEl.style.display = 'block';
                subtitleEl.classList.remove('hidden');
                subtitleEl.innerText = `选择 1 枚弹珠并注入 1 个合法符文。${injected}`;
            } else if (this.selectionMode === 'chaos_essence') {
                subtitleEl.style.display = 'block';
                subtitleEl.classList.remove('hidden');
                subtitleEl.innerText = `命运时刻已开启，请选择 ${required} 枚弹珠后进入练金。`;
            } else {
                subtitleEl.style.display = 'block';
                subtitleEl.classList.remove('hidden');
                subtitleEl.innerText = `从这些弹珠中保留 ${required} 颗，按选中顺序装填。`;
            }
        }
        if (confirmBtn) {
            confirmBtn.disabled = !this.ui_isSelectionConfirmReady();
            confirmBtn.innerText = this.selectionMode === 'pure_essence'
                ? '注入后开始练金'
                : this.selectionMode === 'chaos_essence'
                    ? '接受命运后开始练金'
                    : '保留胚珠并开始炼金';
        }
        let rerollBtn = document.getElementById('selection-reroll-btn');
        if (!rerollBtn && confirmBtn && confirmBtn.parentNode) {
            rerollBtn = document.createElement('button');
            rerollBtn.id = 'selection-reroll-btn';
            rerollBtn.className = 'mb-2 flex items-center gap-1.5 px-4 py-2 bg-cyan-900/50 border border-cyan-500/60 rounded-lg text-xs text-cyan-100 hover:bg-cyan-800/70 hover:border-cyan-300/80 transition-all duration-200';
            confirmBtn.parentNode.insertBefore(rerollBtn, confirmBtn);
        }
        if (rerollBtn) {
            const hasRerollRelic = (this.ownedRelics || []).includes('fate_reroll_token');
            const canReroll = isFateSelection && hasRerollRelic && !this.selectionRerollUsed && this.phase === 'selection';
            rerollBtn.style.display = canReroll ? 'flex' : 'none';
            rerollBtn.innerHTML = '<span>🪙</span><span>刷新弹珠候选</span>';
            rerollBtn.onclick = () => this.ui_rerollMarbleSelection();
        }
        if (this.selectionPreviewState) {
            this.ui_renderPureEssencePanel(this.selectionPreviewState.marble, this.selectionPreviewState.selectionIndex);
        } else {
            this.ui_renderPureEssencePanel(null, -1);
        }
    },

    _meta_ensureResourceStore(account = (this.saveData ||= {})) {
        if (!account.resources || typeof account.resources !== 'object') {
            account.resources = {};
        }

        const resources = account.resources;
        const storedFragments = Number(resources.rune_fragments || 0);
        const legacyFragments = Number(account.runeFragments || 0);
        const legacyCurrency = Number(account.currency || 0);
        let canonicalFragments = storedFragments;
        if (!storedFragments && (legacyFragments || legacyCurrency)) {
            canonicalFragments = legacyFragments + legacyCurrency;
        } else {
            canonicalFragments = Math.max(storedFragments, legacyFragments, legacyCurrency);
        }
        resources.rune_fragments = Math.max(0, Math.floor(canonicalFragments || 0));
        account.runeFragments = resources.rune_fragments;
        account.currency = resources.rune_fragments;
        return resources;
    },

    meta_getResourceCount(resourceId, account) {
        const resources = this._meta_ensureResourceStore(account);
        const stored = Math.max(0, Math.floor(Number(resources[resourceId] || 0)));
        return stored;
    },

    meta_spendResource(resourceId, amount) {
        if (!this._meta_deductResource(resourceId, amount)) return false;
        this.sys_saveData();
        this.ui_updateMetaCurrency();
        return true;
    },

    _meta_deductResource(resourceId, amount, account = (this.saveData ||= {})) {
        const cost = Math.max(0, Math.floor(Number(amount || 0)));
        const available = this.meta_getResourceCount(resourceId, account);
        if (available < cost) return false;

        account.resources[resourceId] = available - cost;
        if (resourceId === 'rune_fragments') {
            account.runeFragments = account.resources.rune_fragments;
            account.currency = account.resources.rune_fragments;
        }

        return true;
    },

    ui_updateUI() {
        // [BUGFIX] 使用 _isRuneLauncherOpen() 兼容 PC 模式和移动端模式
        const runeLauncherEl = document.getElementById('phase-rune-launcher');
        // [v9.1 修复] 窄屏从 PC 切回移动视口时，若符文台已标记 hidden-phase 且无有效暂停租约，强制清理残留 display:flex，防止遮挡 #phase-combat 与顶部情报条
        if (runeLauncherEl && !document.body.classList.contains('pc-mode')
            && runeLauncherEl.classList.contains('hidden-phase') && this._runeLauncherPauseToken == null) {
            runeLauncherEl.style.display = 'none';
            runeLauncherEl.style.pointerEvents = 'none';
        }
        let launcherVisible = this._isRuneLauncherOpen ? this._isRuneLauncherOpen()
            : (runeLauncherEl && runeLauncherEl.style.display !== 'none');
        const terminalPhase = ['meta', 'shop', 'truth_book', 'gameover'].includes(this.phase);
        if (terminalPhase) {
            this.ui_clearTransientOverlays({
                keepRuneLauncher: false,
                forceRuneLauncher: true,
                reason: `terminal:${this.phase}`,
            });
            launcherVisible = this._isRuneLauncherOpen ? this._isRuneLauncherOpen() : false;
        }

        // 1. 隐藏所有阶段的主容器 (.ui-overlay)
        // [BUGFIX] 符文发射器打开时跳过隐藏，防止每次调用将其强制关闭
        document.querySelectorAll('.ui-overlay').forEach(el => {
            if (el === runeLauncherEl && launcherVisible) return;
            el.style.display = 'none';
            el.classList.add('hidden-phase');
            el.classList.remove('active-phase');
            el.style.pointerEvents = 'none';
        });

        // 2. 显示当前阶段的主容器
        // [BUGFIX] 符文发射器打开期间，跳过底层阶段面板的重新激活，
        // 防止 #marble-selection-grid 等子元素（pointer-events: auto）遮挡发射器 Tab 按钮
        if (!launcherVisible) {
            const activeEl = document.getElementById(`phase-${this.phase}`);
            if (activeEl) {
                activeEl.style.display = (this.phase === 'gameover') ? 'block' : 'flex';
                // [BUGFIX] 将 'selection' 加入 needsAuto 列表：
                // phase-selection 的父容器 pointer-events 必须为 auto，
                // 否则底部「开始炼金」按钮无法响应点击（父容器 none 会阻断事件传递）。
                // [BUGFIX] 将 'training' 加入 needsAuto 列表：
                // 试炼场 #phase-training 是 DOM 驱动的（场景列表/属性 +/- 按钮/退出按钮等），
                // 默认 pointer-events:none 会让所有按钮失效（点击穿透到底层 canvas）。
                const needsAuto = ['meta', 'shop', 'truth_book', 'gameover', 'relic', 'pause', 'selection', 'training'].includes(this.phase);
                activeEl.style.pointerEvents = needsAuto ? 'auto' : 'none';
                setTimeout(() => {
                    activeEl.classList.remove('hidden-phase');
                    activeEl.classList.add('active-phase');
                }, 10);
            }
        }

        // 3. 各阶段专属 UI 更新
        this.ui_updateMetaCurrency();
        this.ui_updateRuneCountDisplay();
        this.ui_updateShieldPill();
        if (typeof this.ui_updateRunShopScheduleUI === 'function') {
            this.ui_updateRunShopScheduleUI();
        }
        this.ui_updateCombatStatusPanel(true);
        if (typeof this.ui_updateChapterIntel === 'function') {
            this.ui_updateChapterIntel();
        }
        if (this.phase !== 'combat') {
            this.ui_resetCombatPhaseHud({ preserveStatusPanel: this.phase === 'training' });
        } else {
            this.ui_hideModuleEditorEntry();
        }
        if (this.phase === 'meta') {
            this.meta_updateContinueButton();
        }
        this._legacyRegrindToolbarGuard?.update();
        if (this.phase === 'selection') {
            if (this.replaceAmmoContext && this.replaceAmmoContext.active) {
                this.ui_renderReplaceAmmoUI();
            } else {
                this.ui_refreshSelectionModeUI();
            }
        }

        // [PC 布局 #3] 同步左侧栏「收集 / 战斗」内容显隐
        if (typeof this._ui_updateLeftSidebarContent === 'function') {
            this._ui_updateLeftSidebarContent(this.phase);
        }
        const pcSidebarPhaseActive = ['gathering', 'combat', 'selection', 'training'].includes(this.phase);
        const pcSidebarVisible = document.body.classList.contains('pc-mode') && pcSidebarPhaseActive;
        const pcLeftSidebar = document.getElementById('pc-left-sidebar');
        const pcRightSidebar = document.getElementById('pc-right-sidebar');
        if (pcLeftSidebar) pcLeftSidebar.style.display = pcSidebarVisible ? 'flex' : 'none';
        if (pcRightSidebar) pcRightSidebar.style.display = pcSidebarVisible ? 'flex' : 'none';

        // 4. 底部面板：仅在收集阶段且非 PC 模式下显示
        const bottomPanel = document.querySelector('.bottom-panel');
        if (bottomPanel) {
            const isPCMode = document.body.classList.contains('pc-mode');
            bottomPanel.style.display = (this.phase === 'gathering' && !isPCMode) ? 'flex' : 'none';
        }

        // 5. 技能栏：仅在战斗阶段且有已解锁技能时显示
        const skillBar = document.getElementById('skill-bar');
        if (skillBar) {
            const hasSkills = this.activeSkills && this.activeSkills.length > 0;
            skillBar.style.display = (this.phase === 'combat' && hasSkills) ? 'flex' : 'none';
        }

        // 6. 连击倍率显示
        const multiplierEl = document.getElementById('multiplier-display');
        if (multiplierEl) {
            multiplierEl.style.opacity = (this.phase === 'combat') ? '1' : '0';
        }

        // 7. 统一顶部栏：在全屏阶段隐藏
        const unifiedTopBar = document.getElementById('unified-top-bar');
        if (unifiedTopBar) {
            const hideInPhases = ['meta', 'shop', 'truth_book', 'training', 'relic', 'selection', 'gameover'];
            const shouldHideTopBar = hideInPhases.includes(this.phase) && !(typeof this.ui_isFateMomentPhase === 'function' && this.ui_isFateMomentPhase());
            unifiedTopBar.classList.toggle('is-gathering', this.phase === 'gathering');
            unifiedTopBar.classList.toggle('is-combat', this.phase === 'combat' || this.phase === 'training');
            unifiedTopBar.style.display = shouldHideTopBar ? 'none' : 'grid';
        }
        const topPhaseLabel = document.getElementById('top-phase-label');
        if (topPhaseLabel) {
            const topLabelMap = {
                gathering: '研磨',
                combat: '战斗',
                training: '试炼',
            };
            topPhaseLabel.textContent = topLabelMap[this.phase] || '';
        }

        // 8. 战斗技能充能 UI
        const runeChargeUi = document.getElementById('combat-rune-charge-ui');
        if (runeChargeUi) {
            runeChargeUi.style.display = (this.phase === 'combat') ? 'flex' : 'none';
        }
    },

    ui_updatePCLayout() {
        const isPC = window.innerWidth > 1024;
        const wasPC = document.body.classList.contains('pc-mode');
        document.body.classList.toggle('pc-mode', isPC);
        this._legacyRegrindToolbarGuard?.update();
        const leftSidebar = document.getElementById('pc-left-sidebar');
        const rightSidebar = document.getElementById('pc-right-sidebar');
        const sidebarPhaseActive = ['gathering', 'combat', 'selection', 'training'].includes(this.phase);
        if (leftSidebar) leftSidebar.style.display = (isPC && sidebarPhaseActive) ? 'flex' : 'none';
        if (rightSidebar) rightSidebar.style.display = (isPC && sidebarPhaseActive) ? 'flex' : 'none';

        // [PC 布局恢复 #3] 实际把右侧符文发射器、左侧 info-drawer / 收集队列 / 配方 HUD
        // 迁移到 PC 侧边栏；离开 PC 模式时再迁回原始位置。
        this._ui_migrateRuneLauncherToSidebar(isPC);
        this._ui_migrateDrawerToLeftSidebar(isPC);
        this._ui_migrateHUDToLeftSidebar(isPC);
        this._ui_updateLeftSidebarContent(this.phase, wasPC);
    },

    _ui_updateLeftSidebarContent(phase /* , wasPC */) {
        const gatheringPane = document.getElementById('pc-left-gathering');
        const combatPane = document.getElementById('pc-left-combat');
        const leftTrainingPane = document.getElementById('pc-left-training');
        const rightTrainingPane = document.getElementById('pc-right-training');
        const runeLauncherMount = document.getElementById('pc-right-rune-mount');
        const isPC = document.body.classList.contains('pc-mode');

        // TrainingGround owns node migration; this phase coordinator owns final
        // visibility so an interrupted exit cannot strand the PC sidebars.
        const trainingActive = isPC && phase === 'training';
        if (leftTrainingPane) leftTrainingPane.style.display = trainingActive ? 'flex' : 'none';
        if (rightTrainingPane) rightTrainingPane.style.display = trainingActive ? 'flex' : 'none';
        if (runeLauncherMount) runeLauncherMount.style.display = trainingActive ? 'none' : '';

        if (!gatheringPane || !combatPane) return;
        if (!isPC) {
            gatheringPane.style.display = 'none';
            combatPane.style.display = 'none';
            return;
        }
        if (phase === 'gathering' || phase === 'selection') {
            gatheringPane.style.display = 'flex';
            combatPane.style.display = 'none';
        } else if (phase === 'combat') {
            gatheringPane.style.display = 'none';
            combatPane.style.display = 'flex';
        } else {
            gatheringPane.style.display = 'none';
            combatPane.style.display = 'none';
        }
    },

    /**
     * @description 在 PC / 移动模式之间迁移指定元素。第一次调用时记录原始 parent，
     * 之后通过 dataset 标志位把元素移入侧边栏挂载点 / 还原回原父节点。
     */
    _ui_movePanelTo(elId, mountId, toSidebar) {
        const el = document.getElementById(elId);
        const mount = document.getElementById(mountId);
        if (!el) return;
        if (toSidebar) {
            if (!mount) return;
            if (el.parentElement !== mount) {
                if (!el.dataset.originalParentId) {
                    const origParent = el.parentElement;
                    if (origParent) {
                        if (!origParent.id) origParent.id = '_orig_parent_' + elId;
                        el.dataset.originalParentId = origParent.id;
                    }
                }
                mount.appendChild(el);
            }
        } else {
            const origId = el.dataset.originalParentId;
            if (origId) {
                const origParent = document.getElementById(origId);
                if (origParent && el.parentElement !== origParent) {
                    origParent.appendChild(el);
                }
            }
        }
    },

    _ui_migrateDrawerToLeftSidebar(toSidebar) {
        const drawer = document.getElementById('info-drawer');
        if (!drawer) return;
        if (toSidebar) {
            const mount = document.getElementById('pc-left-drawer-mount');
            if (mount && drawer.parentElement !== mount) {
                mount.appendChild(drawer);
            }
            drawer.dataset.pcDrawerMigrated = 'true';
            delete drawer.dataset.bodyPortal;
        } else {
            // [Ver 15.1] 非 PC 模式下始终 Portal 挂在 document.body 顶层，彻底解除 #game-container 左右黑边截断
            if (document.body && drawer.parentElement !== document.body) {
                document.body.appendChild(drawer);
            }
            delete drawer.dataset.pcDrawerMigrated;
            drawer.dataset.bodyPortal = 'true';
            if (!this.ui?.isOpen) {
                drawer.classList.add('translate-y-full');
            }
        }
    },

    _ui_migrateHUDToLeftSidebar(toSidebar) {
        this._ui_movePanelTo('gathering-queue', 'pc-left-queue-mount', toSidebar);
        this._ui_movePanelTo('gathering-hud-mount', 'pc-left-recipe-mount', toSidebar);
    },

    _ui_migrateRuneLauncherToSidebar(toSidebar) {
        this._ui_movePanelTo('phase-rune-launcher', 'pc-right-rune-mount', toSidebar);
        // PC 模式下符文发射器常驻显示；切回移动端时若非符文发射器阶段必须显式隐藏，防止桌面拉窄残留暗色背板
        const launcher = document.getElementById('phase-rune-launcher');
        if (launcher && toSidebar) {
            launcher.style.display = 'flex';
        } else if (launcher && !toSidebar && this.phase !== 'rune_launcher') {
            launcher.style.display = 'none';
            launcher.classList.add('hidden-phase');
            launcher.classList.remove('active-phase');
        }
    },

    /**
     * @method ui_confirmSelection
     * @description 确认玩家选择的弹珠，将 selectedMarbles 映射为 marbleQueue，
     * 处理 pure_essence 注入逻辑，清理选择状态，并进入收集（研磨）阶段。
     * [BUGFIX] 原实现调用不存在的 sys_confirmSelection，导致点击"开始炼金"无响应。
     */
    ui_confirmSelection() {
        // [BUGFIX] 如果当前处于子弹替换阶段，应由 sys_confirmReplaceAmmo 处理，
        // 防止 ui_initEventListeners 绑定的 onclick 在替换阶段被误触发导致进入研磨阶段。
        if (this.replaceAmmoContext && this.replaceAmmoContext.active) {
            console.warn('[ui_confirmSelection] 检测到 replaceAmmoContext 激活，转发到 sys_confirmReplaceAmmo');
            if (typeof this.sys_confirmReplaceAmmo === 'function') this.sys_confirmReplaceAmmo();
            return;
        }
        const required = this.ui_getSelectionRequirement();
        if ((this.selectedMarbles || []).length !== required) {
            console.warn('[DEBUG] ui_confirmSelection: 选中的弹珠数量不符合要求，当前为:', (this.selectedMarbles || []).length, '要求为:', required);
            return;
        }
        this.marbleQueue = this.selectedMarbles.map(i => this.marblesPool[i]);

        if (this.selectionMode === 'pure_essence') {
            const injected = this.selectionInjectedRune;
            const selectedIndex = this.selectedMarbles[0];
            const marble = this.marbleQueue[0];
            if (injected) {
                // Combine the rune with the selected marble: keep the marble type and add rune stats.
                if (injected.marbleIndex !== selectedIndex) {
                    if (typeof showToast === 'function') showToast('纯净精华尚未完成符文注入。');
                    return;
                }
                if (!Array.isArray(marble.collected)) marble.collected = [];
                const injectCount = Math.max(1, injected.level || 1) * Math.max(1, injected.baseStatPerLevel || 1);
                marble.collected.push({ type: injected.element, level: injectCount, source: 'pure_essence_rune' });
                marble.source = 'pure_essence';
                marble.infusedRuneId = injected.runeId;
                marble.infusedAttribute = injected.element;
                marble.assimilationMultiplier = Math.max(1, (typeof CONFIG !== 'undefined' && CONFIG.gameplay.assimilationDoubleMultiplier) || 2);
                if (!this.doubleAssimilationBoostRounds) this.doubleAssimilationBoostRounds = {};
                this.doubleAssimilationBoostRounds[marble.type] = Math.max(this.doubleAssimilationBoostRounds[marble.type] || 0, 1);
                if (Array.isArray(this.runeInventory) && injected.inventoryIndex >= 0) {
                    this.runeInventory.splice(injected.inventoryIndex, 1);
                }
                this.ui_updateRuneCountDisplay();
                const multiplier = (typeof CONFIG !== 'undefined' && CONFIG.gameplay.assimilationDoubleMultiplier) || 2;
                if (typeof showToast === 'function') showToast(`已为 ${marble.getName()} 合成 ${injected.icon || '✦'} ${injected.name}，本轮子弹获得 ${injected.element} +${injectCount}，同化率 x${multiplier}。`);
            } else {
                // [feat] 无符文注入时直接进入研磨（纯净精华单弹珠，无同化加成）
                marble.source = 'pure_essence';
                if (typeof showToast === 'function') showToast(`纯净精华：未注入符文，直接进入研磨。`);
            }
        }

        // 清理替换上下文（如果存在）
        this.replaceAmmoContext = null;

        this.selectionMode = 'standard';
        this.selectionRequiredCount = ((typeof CONFIG !== 'undefined' && CONFIG.gameplay.selectionReq) || 3);
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;
        this.fateMomentContext = null;
        this.phase_startGatheringPhase();
    },

    meta_applyUpgrades(temporaryLevels = this._runTemporaryGrant === undefined
        ? this.saveData?.temporaryUpgrades : (this._runTemporaryGrant?.levels || {})) {
        applyMetaUpgradeLevels(this.saveData?.upgrades, temporaryLevels);
    },

    meta_addCurrency(amount, resourceId = 'rune_fragments') {
        const resources = this._meta_ensureResourceStore();
        const add = Math.max(0, Math.floor(Number(amount || 0)));
        resources[resourceId] = Math.max(0, Math.floor(Number(resources[resourceId] || 0))) + add;
        if (resourceId === 'rune_fragments') {
            this.saveData.runeFragments = resources.rune_fragments;
            this.saveData.currency = resources.rune_fragments;
        }
        this.sys_saveData();
        this.ui_updateMetaCurrency();
    },

    ui_showConfirmModal({
        title = '炼金确认',
        message = '',
        confirmText = '确认',
        cancelText = '取消',
        danger = false,
        onConfirm = null,
    } = {}) {
        if (typeof document === 'undefined' || !document.body) {
            if (typeof onConfirm === 'function') onConfirm();
            return true;
        }
        const existing = document.getElementById('alch-confirm-modal');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'alch-confirm-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', title);
        overlay.style.cssText = [
            'position:fixed', 'inset:0', `z-index:${Z_INDEX.CONFIRM || 4200}`,
            'background:rgba(7,6,12,0.82)',
            'display:flex', 'align-items:center', 'justify-content:center',
            'padding:18px', 'box-sizing:border-box',
        ].join(';');

        const accent = danger ? '#9e4b4b' : '#d4a644';
        const btnBg = danger ? '#7f1d1d' : '#d4a644';
        const btnColor = danger ? '#f0f3f5' : '#07060c';
        overlay.innerHTML = `
            <div style="width:min(360px,100%);background:#141923;border:2px solid ${accent};box-shadow:inset 1px 1px 0 #293142,inset -2px -2px 0 #07060c,0 8px 0 #07060c;padding:16px;color:#f0f3f5;border-radius:0;">
                <div style="font-size:15px;font-weight:700;color:#f3dfaa;margin-bottom:8px;">${title}</div>
                <div style="font-size:12px;line-height:1.55;color:#cbd3dc;margin-bottom:14px;">${message}</div>
                <div style="display:flex;gap:10px;justify-content:flex-end;">
                    <button type="button" id="alch-confirm-cancel" style="min-height:40px;padding:6px 14px;background:#181d25;border:2px solid #3c4657;color:#f0f3f5;font-size:12px;font-weight:700;cursor:pointer;border-radius:0;">${cancelText}</button>
                    <button type="button" id="alch-confirm-ok" style="min-height:40px;padding:6px 16px;background:${btnBg};border:2px solid ${accent};color:${btnColor};font-size:12px;font-weight:700;cursor:pointer;border-radius:0;">${confirmText}</button>
                </div>
            </div>
        `;

        const stop = (e) => { e.stopPropagation(); };
        ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'].forEach(evt => {
            overlay.addEventListener(evt, stop);
        });

        const cleanup = () => {
            document.removeEventListener('keydown', onKeyDown);
            overlay.remove();
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                cleanup();
            }
        };
        document.addEventListener('keydown', onKeyDown);

        overlay.querySelector('#alch-confirm-cancel')?.addEventListener('click', cleanup);
        overlay.querySelector('#alch-confirm-ok')?.addEventListener('click', () => {
            cleanup();
            if (typeof onConfirm === 'function') onConfirm();
        });
        document.body.appendChild(overlay);
        overlay.querySelector('#alch-confirm-cancel')?.focus?.();
        return true;
    },

    ui_requestAbandonRun() {
        return this.ui_showConfirmModal({
            title: '放弃本局炼成',
            message: '确定放弃本局并返回主圣所？未结算的局内进度将不会保留。',
            confirmText: '确认放弃',
            cancelText: '继续坚守',
            danger: true,
            onConfirm: () => this.ui_abandonRunToMeta(),
        });
    },

    meta_startRun() {
        const executeStart = () => {
            this.sys_clearRunState();
            this.sys_resetGame();
            this.sys_initGameStart();
        };
        const summary = this.sys_getRunStateSummary({ discardInvalid: false });
        if (summary.valid) {
            this.ui_showConfirmModal({
                title: '覆盖旧局存档',
                message: `另开新局会覆盖第 ${summary.round} 回合的进度。确定另开新局吗？`,
                confirmText: '确认新开',
                cancelText: '返回',
                danger: true,
                onConfirm: executeStart,
            });
            return true;
        }
        executeStart();
        // sys_initGameStart 内部已经调用了 ui_showRelicSelection
    },

    meta_continueRun() {
        const ok = this.sys_loadRunState();
        if (!ok) {
            if (typeof showToast === 'function') showToast('⚠️ 存档读取失败，请开始新游戏');
            if (typeof this.phase_switchPhase === 'function' && this.phase !== 'meta') this.phase_switchPhase('meta');
            this.meta_updateContinueButton();
        }
    },

    meta_updateContinueButton() {
        const btn = document.getElementById('meta-continue-btn');
        if (!btn) return;
        const summary = typeof this.sys_getRunStateSummary === 'function'
            ? this.sys_getRunStateSummary({ discardInvalid: true })
            : { valid: !!this.sys_hasRunState?.(), round: null };
        btn.style.display = summary.valid ? 'block' : 'none';
        btn.disabled = !summary.valid;
        btn.setAttribute('aria-disabled', summary.valid ? 'false' : 'true');
        const startLabel = document.getElementById('meta-start-label');
        const startHint = document.getElementById('meta-start-hint');
        if (startLabel) startLabel.textContent = summary.valid ? '另开新局' : '开始炼成';
        if (startHint) startHint.hidden = summary.valid;
        const roundEl = btn.querySelector('.continue-round');
        if (roundEl) roundEl.textContent = summary.valid ? `第 ${summary.round} 回合` : '无有效存档';
        if (summary.valid) {
            btn.title = `继续 第 ${summary.round} 回合`;
            btn.setAttribute('aria-label', `继续游戏，第 ${summary.round} 回合`);
        } else {
            btn.title = '没有可安全恢复的局内存档';
            btn.setAttribute('aria-label', '没有可安全恢复的局内存档');
        }
    },

    meta_openShop() {
        this.phase_switchPhase('shop');
        // meta_currentShopCategory 初始化由 ui_renderShop 内部处理（META_SHOP_CONFIG 在 shop_system 中导入）
        if (!this.meta_currentShopCategory) {
            this.meta_currentShopCategory = 'attribute';
        }
        this.ui_renderShop();
    },

    meta_calculateUpgradeCost(upgrade, level) {
        if (upgrade.cost.type === 'fixed') return upgrade.cost.values[level] || 0;
        return Math.floor(upgrade.cost.base * Math.pow(upgrade.cost.growth, level));
    },

    meta_buyUpgrade(upgradeId) {
        const upgrade = META_SHOP_CONFIG.upgrades.find(u => u.id === upgradeId);
        if (!upgrade) return false;
        if (upgrade.unavailableReason) {
            if (typeof showToast === 'function') showToast(`暂不可购买：${upgrade.unavailableReason}`);
            return false;
        }
        const debugShopDisabled = typeof localStorage !== 'undefined'
            && localStorage.getItem('echo_debug_shop') === '0';
        const debugShopEnabled = !debugShopDisabled && (
            CONFIG.debugShopDefaultEnabled === true
            || CONFIG.debug === true
            || this.debugMode === true
            || (typeof localStorage !== 'undefined' && localStorage.getItem('echo_debug_shop') === '1')
        );
        if (upgrade.debugOnly && !debugShopEnabled) {
            if (typeof showToast === 'function') showToast('测试商品未启用');
            return false;
        }

        if (upgrade.effect && upgrade.effect.type === 'debug_pick_any_relic') {
            if (typeof this.ui_showRelicSelection === 'function') {
                this.relicOverlayReturnState = { phase: 'shop' };
                this.ui_showRelicSelection({
                    resumeTarget: 'shop',
                    source: 'debug_pick_any_relic',
                    showAllRelics: true,
                });
                if (typeof showToast === 'function') showToast('测试模式：请选择任意遗物');
                return true;
            }
            return false;
        }

        const isTemporary = upgrade.temporary || false;
        const levelsKey = isTemporary ? 'temporaryUpgrades' : 'upgrades';
        const account = this.saveData;
        const levels = { ...account[levelsKey] };
        const level = metaUpgradeLevel(upgrade, levels);
        if (level >= upgrade.maxLevel) {
            if (typeof showToast === 'function') showToast('已达到最高等级');
            return false;
        }

        const cost = this.meta_calculateUpgradeCost(upgrade, level);
        const resourceId = upgrade.cost.resourceId || 'rune_fragments';
        const nextAccount = { ...account, resources: { ...account.resources }, [levelsKey]: levels };
        // [v9 双货币兼容] 若旧版元素符文不足，自动允许用通用符文碎片按 1:4 折抵购买，彻底消除 7 种元素 0 锁死墙
        let paid = this._meta_deductResource(resourceId, cost, nextAccount);
        if (!paid && resourceId !== 'rune_fragments') {
            const fragCost = Math.max(1, cost * 4);
            paid = this._meta_deductResource('rune_fragments', fragCost, nextAccount);
        }
        if (!paid) {
            if (typeof showToast === 'function') showToast('符文碎片不足');
            return false;
        }

        levels[upgrade.id] = level + 1;
        if (isTemporary) {
            nextAccount.temporaryUpgradeBatch = (account.temporaryUpgradeBatch || 0) + 1;
        }
        let persisted = false;
        try {
            persisted = this.sys_saveData(nextAccount) !== false;
        } catch (error) {
            console.error('[MetaShop] 购买存档失败:', error);
        }
        if (!persisted) {
            if (typeof showToast === 'function') showToast('购买未保存，余额和等级已恢复。');
            return false;
        }

        this.saveData = nextAccount;
        this.meta_applyUpgrades();
        this.ui_updateMetaCurrency();
        if (typeof this.ui_renderShop === 'function') this.ui_renderShop({ focusUpgrade: upgrade.id });
        if (typeof showToast === 'function') {
            showToast(isTemporary ? `${upgrade.name}已购 · 下一局生效` : `${upgrade.name}已升至 ${level + 1} 级`);
        }
        return true;
    },

    ui_onPhaseChange(newPhase) {
        // [BUGFIX] 移除多余的 ui_updateUI() 调用：
        // phase_switchPhase 已经调用过 ui_updateUI()，再在 ui_onPhaseChange 里重复调用
        // 会导致用旧的 selectionMode 重新渲染上一次的命运选择卡片。
        if (newPhase === 'selection' && this.replaceAmmoContext && this.replaceAmmoContext.active) {
            this.ui_renderReplaceAmmoUI();
        }
    },

    ui_triggerScreenShake(duration = 200) {
        const container = document.getElementById('game-container');
        if (!container) return;
        container.classList.add('shake-hard');
        setTimeout(() => container.classList.remove('shake-hard'), duration);
    },

    ui_initEventListeners() {
        const confirmBtn = document.getElementById('confirm-selection-btn');
        if (confirmBtn) confirmBtn.onclick = () => this.ui_confirmSelection();
        // [Ver 15.1] 战斗顶栏不再挂载外部弹珠商店/借磨条；保持 _regrindEntry 为 null 以让像素顶栏原生绘制单行速度与暂停钮
        if (!this._legacyRegrindToolbarGuard) {
            this._legacyRegrindToolbarGuard = createRegrindEntry(this, document, eventBus);
        }
        this._regrindEntry = null;
        // [Ver 14.1 L8] 确保 #toast 挂载于 document.body，z-index: 7500 永远浮于所有浮层之上
        if (typeof document !== 'undefined') {
            const toast = document.getElementById('toast');
            if (toast && document.body && toast.parentElement !== document.body) {
                document.body.appendChild(toast);
            }
        }
        this.ui_mountTranscendentCodexShortcuts?.();
        window.addEventListener('resize', () => this.ui_updatePCLayout());
    },

    /**
     * [Ver 15.1] 全站挂载醒目「✦ 超凡图鉴」一键直达按钮（信息抽屉 / 炼金台，严格幂等且不破坏既有子元素序）
     */
    ui_mountTranscendentCodexShortcuts() {
        if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;

        // 1. 信息抽屉（#info-drawer）：置于 .enemy-info-tabs 之后（不占用 :first-child 关闭按钮位置、不混入 .tab-btn 索引）
        const drawer = document.getElementById('info-drawer');
        if (drawer && !document.getElementById('info-drawer-transcendent-strip')) {
            const tabsBar = typeof drawer.querySelector === 'function' ? drawer.querySelector('.enemy-info-tabs') : null;
            if (tabsBar && typeof tabsBar.insertAdjacentElement === 'function') {
                const strip = document.createElement('div');
                strip.id = 'info-drawer-transcendent-strip';
                strip.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 12px;background:#111520;border-bottom:1px solid #2b3342;flex-shrink:0;';
                const label = document.createElement('span');
                label.style.cssText = 'font-size:10.5px;font-weight:800;color:#cbd5e1;';
                label.textContent = '8 大超凡形态 & 7 种传奇弹珠';
                const drawerBtn = document.createElement('button');
                drawerBtn.id = 'info-drawer-transcendent-codex-btn';
                drawerBtn.type = 'button';
                drawerBtn.dataset.openTranscendentCodex = 'drawer';
                drawerBtn.className = 'pf-mini-btn';
                drawerBtn.setAttribute('aria-label', '打开超凡子弹全图鉴');
                drawerBtn.style.cssText = 'min-height:26px;padding:0 9px;background:#241a09;color:#fde9a6;border:1.5px solid #d4a644;font-size:11px;font-weight:900;cursor:pointer;';
                drawerBtn.textContent = '✦ 超凡图鉴';
                drawerBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    audio.playUiClick('tap');
                    this.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent', returnLabel: '返回战场' });
                });
                strip.appendChild(label);
                strip.appendChild(drawerBtn);
                tabsBar.insertAdjacentElement('afterend', strip);
            }
        }

        // 2. 炼金台（#phase-rune-launcher）：顶栏挂入「✦ 超凡图鉴」快捷直达（走 L7 无损跨浮层叠开，不丢符文/药剂态）
        const runeLauncher = document.getElementById('phase-rune-launcher');
        if (runeLauncher && !document.getElementById('alchemy-transcendent-codex-btn')) {
            const shardDisplay = document.getElementById('launcher-shard-display');
            const headerRow = shardDisplay?.parentElement || (typeof runeLauncher.querySelector === 'function'
                ? runeLauncher.querySelector('.rune-launcher-card > .flex.justify-between')
                : null);
            if (headerRow) {
                const btn = document.createElement('button');
                btn.id = 'alchemy-transcendent-codex-btn';
                btn.type = 'button';
                btn.dataset.openTranscendentCodex = 'alchemy';
                btn.className = 'pf-mini-btn';
                btn.setAttribute('aria-label', '在炼金台查看超凡子弹全图鉴');
                btn.title = '查看 8 大超凡形态与 7 种特殊弹珠图鉴';
                btn.style.cssText = 'min-height:30px;padding:0 9px;background:#241a09;color:#fde9a6;border:1.5px solid #d4a644;font-size:11px;font-weight:900;cursor:pointer;white-space:nowrap;flex-shrink:0;';
                btn.textContent = '✦ 超凡图鉴';
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    audio.playUiClick('tap');
                    this.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent', returnLabel: '返回炼金台' });
                });
                if (shardDisplay && shardDisplay.parentElement === headerRow) {
                    headerRow.insertBefore(btn, shardDisplay);
                } else {
                    headerRow.appendChild(btn);
                }
            }
        }
    },

    _ui_navigateTruthBookTarget(options = {}) {
        if (!this.truthBook) return false;
        let navigated = false;
        if (options.entryId && typeof this.truthBook.selectEntryById === 'function') {
            navigated = !!this.truthBook.selectEntryById(options.entryId, { openDetail: true });
        }
        if (!navigated && options.categoryId) {
            const openDetail = options.openDetail === true;
            if (typeof this.truthBook.selectCategoryById === 'function') {
                navigated = !!this.truthBook.selectCategoryById(options.categoryId, {
                    autoSelectFirst: options.autoSelectFirst !== false,
                    openDetail,
                });
            } else {
                this.truthBook.selectedCategoryId = options.categoryId;
                this.truthBook.renderCategoryTabs?.();
                this.truthBook.renderEntryList?.();
                this.truthBook.setDetailOpen?.(openDetail);
                navigated = true;
            }
        }
        if (!navigated && !options.entryId) {
            this.truthBook.setDetailOpen?.(false);
        }
        return navigated;
    },

    ui_openTruthBook(options = {}) {
        const fromPhase = this.phase || 'meta';
        const returnablePhases = new Set(['selection', 'gathering', 'combat', 'shop']);
        const defaultReturnState = returnablePhases.has(fromPhase)
            ? {
                phase: fromPhase,
                selectionMode: this.selectionMode || null,
                fateMomentContext: this.fateMomentContext ? { ...this.fateMomentContext } : null,
            }
            : { phase: 'meta' };
        if (this._pauseTruthBookOpen || this._overlayTruthBookOpen) {
            if ((options.entryId || options.categoryId) && this.truthBook) {
                this._ui_navigateTruthBookTarget(options);
                if (typeof this.truthBook.resize === 'function') this.truthBook.resize();
                return true;
            }
            return false;
        }
        const fromPause = options.fromPause === true;
        const fromOverlay = options.fromOverlay === true;
        if (fromPause && !this._pauseMenuLeaseToken) return false;
        this.truthBookReturnState = options.returnState || defaultReturnState;

        if (fromOverlay || fromPause) {
            this._truthBookOpenerEl = typeof document !== 'undefined' ? document.activeElement : null;
        }

        if (fromOverlay) {
            // [Ver 13.6 / 14.1] 浮层内直达图鉴模式：不切 phase、不破坏底层现场；自动申请暂停租约冻结战斗/后台帧循环
            this._overlayTruthBookOpen = true;
            if (!this._overlayTruthBookLeaseToken && typeof this.sys_acquirePauseLease === 'function') {
                this._overlayTruthBookLeaseToken = this.sys_acquirePauseLease('truth_book_overlay');
            }
            this._truthBookFreezesBackground = true;
            if (typeof document !== 'undefined' && document.body) {
                document.body.dataset.truthBookOverlayOpen = 'true';
            }
            if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('ea:truthbook-overlay', { detail: { open: true } }));
            }
        } else if (fromPause) {
            // Keep the gameplay phase and its active lease throughout the book visit.
            this._pauseTruthBookOpen = true;
            const pause = document.getElementById('phase-pause');
            if (pause) {
                pause.style.display = 'none';
                pause.style.pointerEvents = 'none';
            }
        } else if (this.trainingGround && this.trainingGround.active && typeof this.trainingGround.exit === 'function') {
            this.trainingGround.exit();
            this.truthBookReturnState = { phase: 'meta' };
        }
        if (!fromPause && !fromOverlay) {
            if (typeof this.phase_switchPhase === 'function') {
                this.phase_switchPhase('truth_book');
            } else {
                this.phase = 'truth_book';
                this.ui_updateUI();
            }
        }

        const panel = document.getElementById('phase-truth-book');
        if (panel) {
            // [Ver 14.1 L7] 跨浮层/暂停打开时自动移挂 document.body 并升至 L7 (6100 > BulletAnatomy:5100)
            if ((fromOverlay || fromPause) && typeof document !== 'undefined' && document.body && panel.parentElement !== document.body) {
                this._truthBookHomeParent = panel.parentElement;
                this._truthBookHomeNextSibling = panel.nextSibling;
                document.body.appendChild(panel);
            }
            if (!panel.__eaTruthG3Bound) {
                panel.__eaTruthG3Bound = true;
                const stopTruthBleed = (ev) => {
                    if (this._overlayTruthBookOpen || this._pauseTruthBookOpen) ev.stopPropagation();
                };
                ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach((evt) => {
                    panel.addEventListener(evt, stopTruthBleed, { passive: true });
                });
            }
            panel.style.display = 'flex';
            panel.style.pointerEvents = 'auto';
            panel.style.zIndex = (fromOverlay || fromPause) ? String(Z_INDEX.TRUTH_BOOK_OVERLAY) : String(Z_INDEX.PHASE_TRUTH_BOOK);
            panel.classList.remove('hidden-phase', 'is-detail-open');
            panel.classList.add('active-phase');
            panel.classList.toggle('is-from-pause', fromPause);
            panel.classList.toggle('is-from-overlay', fromOverlay);
        }
        if ((fromOverlay || fromPause) && typeof window !== 'undefined') {
            if (this._truthBookEscHandler) {
                window.removeEventListener('keydown', this._truthBookEscHandler, true);
            }
            this._truthBookEscHandler = (ev) => {
                if (ev.key === 'Escape' && (this._overlayTruthBookOpen || this._pauseTruthBookOpen)) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    this.ui_closeTruthBook();
                }
            };
            window.addEventListener('keydown', this._truthBookEscHandler, true);
        }
        const close = document.getElementById('truth-book-close');
        if (close) {
            const label = fromPause ? '返回暂停' : (fromOverlay ? (options.returnLabel || '返回') : '关闭真理之书');
            close.textContent = (fromPause || fromOverlay) ? label : '✕';
            close.setAttribute('aria-label', label);
            if (fromPause || fromOverlay) close.focus?.({ preventScroll: true });
        }
        if (this.truthBook) {
            if (typeof this.truthBook.initUI === 'function') this.truthBook.initUI();
            this._ui_navigateTruthBookTarget(options);
            if (typeof this.truthBook.resize === 'function') this.truthBook.resize();
        }
        return true;
    },

    ui_closeTruthBook() {
        if (!this._pauseTruthBookOpen && !this._overlayTruthBookOpen && this.phase !== 'truth_book') return false;
        if (this._truthBookEscHandler && typeof window !== 'undefined') {
            window.removeEventListener('keydown', this._truthBookEscHandler, true);
            this._truthBookEscHandler = null;
        }
        if (this.truthBook) {
            this.truthBook.active = false;
            this.truthBook.currentEntry = null;
            this.truthBook.demoGame = null;
            this.truthBook._isDetailOpen = false;
            this.truthBook._savedListScrollTop = 0;
        }
        const panel = document.getElementById('phase-truth-book');
        if (panel) {
            panel.style.display = 'none';
            panel.style.pointerEvents = 'none';
            panel.style.zIndex = String(Z_INDEX.PHASE_TRUTH_BOOK);
            panel.classList.add('hidden-phase');
            panel.classList.remove('active-phase', 'is-from-pause', 'is-from-overlay', 'is-detail-open');
            // 归还原始父容器，保持 DOM 结构干净可逆
            if (this._truthBookHomeParent && panel.parentElement !== this._truthBookHomeParent) {
                if (this._truthBookHomeNextSibling && this._truthBookHomeNextSibling.parentNode === this._truthBookHomeParent) {
                    this._truthBookHomeParent.insertBefore(panel, this._truthBookHomeNextSibling);
                } else {
                    this._truthBookHomeParent.appendChild(panel);
                }
            }
            this._truthBookHomeParent = null;
            this._truthBookHomeNextSibling = null;
        }
        if (this._overlayTruthBookOpen) {
            this._overlayTruthBookOpen = false;
            this.truthBookReturnState = null;
            this._truthBookFreezesBackground = false;
            if (typeof document !== 'undefined' && document.body) {
                delete document.body.dataset.truthBookOverlayOpen;
            }
            if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('ea:truthbook-overlay', { detail: { open: false } }));
            }
            const lease = this._overlayTruthBookLeaseToken;
            this._overlayTruthBookLeaseToken = null;
            if (lease && typeof this.sys_releasePauseLease === 'function') {
                this.sys_releasePauseLease(lease);
            }
            const opener = this._truthBookOpenerEl;
            this._truthBookOpenerEl = null;
            if (opener && opener.isConnected && typeof opener.focus === 'function') {
                try { opener.focus({ preventScroll: true }); } catch (_) {}
            }
            return true;
        }
        if (this._pauseTruthBookOpen) {
            this._pauseTruthBookOpen = false;
            this.truthBookReturnState = null;
            const pause = document.getElementById('phase-pause');
            if (pause) {
                pause.style.display = 'flex';
                pause.style.pointerEvents = 'auto';
            }
            const opener = this._truthBookOpenerEl;
            this._truthBookOpenerEl = null;
            if (opener && opener.isConnected && typeof opener.focus === 'function') {
                try { opener.focus({ preventScroll: true }); } catch (_) {}
            } else {
                document.getElementById('pause-truth-book-button')?.focus?.({ preventScroll: true });
            }
            return true;
        }
        const returnState = this.truthBookReturnState || { phase: 'meta' };
        this.truthBookReturnState = null;
        const targetPhase = returnState.phase && returnState.phase !== 'truth_book'
            ? returnState.phase
            : 'meta';

        if (targetPhase === 'selection') {
            if (returnState.selectionMode) this.selectionMode = returnState.selectionMode;
            if (returnState.fateMomentContext) this.fateMomentContext = { ...returnState.fateMomentContext };
        }

        if (typeof this.phase_switchPhase === 'function') {
            this.phase_switchPhase(targetPhase);
        } else {
            this.phase = targetPhase;
            this.ui_updateUI();
        }

        if (targetPhase === 'selection' && typeof this.ui_refreshSelectionModeUI === 'function') {
            this.ui_refreshSelectionModeUI();
        } else if (targetPhase === 'shop' && typeof this.ui_renderShop === 'function') {
            this.ui_renderShop();
        }
    },

    ui_handlePauseTruthBookKey(event) {
        if (!this._pauseTruthBookOpen && !this._overlayTruthBookOpen) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.ui_closeTruthBook();
        } else if (event.key === 'Tab') {
            const controls = Array.from(event.currentTarget.querySelectorAll('button:not([disabled]), input:not([disabled])'))
                .filter(control => control.getClientRects().length > 0);
            const boundary = event.shiftKey ? controls[0] : controls.at(-1);
            if (event.target === boundary) {
                event.preventDefault();
                (event.shiftKey ? controls.at(-1) : controls[0]).focus();
            }
        }
    },

    ui_openPause() {
        if (this._pauseTruthBookOpen) return;
        // [BUGFIX #5] 暂停/设置面板的 DOM id 是 `phase-pause`，原代码错把它当成 `pause-overlay` 处理，
        // 导致点击「⚙️」按钮没有任何反应。这里改为正确的 id，并补上 hidden-phase / display 切换。
        const pause = document.getElementById('phase-pause');
        if (!pause) return;
        if (!this._pauseMenuLeaseToken && typeof this.input_cancelActiveInteraction === 'function') {
            this.input_cancelActiveInteraction(null, { reason: 'overlay:pause_menu' });
        }
        if (!this._pauseMenuLeaseToken && typeof this.sys_acquirePauseLease === 'function') {
            this._pauseMenuLeaseToken = this.sys_acquirePauseLease('pause_menu');
        }
        pause.classList.remove('hidden');
        pause.classList.remove('hidden-phase');
        pause.classList.add('active-phase');
        pause.style.display = 'flex';
        pause.style.zIndex = String(Z_INDEX.PAUSE);
        pause.style.pointerEvents = 'auto';
        this.ui_setPauseSaveStatus('');
        document.getElementById('pause-truth-book-button')?.focus({ preventScroll: true });
        const schedule = this.sys_getRunShopScheduleState?.();
        const merchant = document.getElementById('pause-merchant-status');
        if (merchant) {
            merchant.hidden = !schedule || schedule.hidden;
            if (!merchant.hidden) {
                merchant.textContent = !schedule.isActive ? `商人 · 第 ${schedule.nextRound} 回合到访`
                    : schedule.remainingRounds === 1 ? '商人已到访 · 本回合结束后离开'
                    : `商人已到访 · 至第 ${schedule.activeUntilRound} 回合结束`;
            }
        }
        if (typeof this.ui_syncPauseSettings === 'function') this.ui_syncPauseSettings();
    },

    ui_setPauseSaveStatus(message) {
        const status = document.getElementById('pause-save-status');
        if (status) {
            status.hidden = !message;
            status.textContent = message;
        }
    },

    ui_savePausedRun() {
        const options = { pauseMenu: true };
        if (!this._pauseMenuLeaseToken || this._pauseTruthBookOpen || !this.sys_getRunSavePoint(options)) {
            this.ui_setPauseSaveStatus('此刻不能保存，请继续游戏，等本次行动结束。');
            return false;
        }
        try {
            if (this.sys_saveRunState(options) === true) return true;
        } catch (error) {
            console.error('[RunSave] 暂停存档失败:', error);
        }
        this.ui_setPauseSaveStatus('保存失败，仍在本局。');
        return false;
    },

    ui_savePausedRunToMeta() {
        if (!this.ui_savePausedRun()) return false;
        this.sys_invalidateRunLifecycle('save_home');
        this.ui?.closeDrawer?.();
        this.ui_closePause();
        this.phase_switchPhase('meta');
        return true;
    },

    ui_closePause() {
        if (this._pauseTruthBookOpen) return false;
        const pause = document.getElementById('phase-pause');
        const token = this._pauseMenuLeaseToken;
        this._pauseMenuLeaseToken = null;
        if (pause) {
            pause.classList.add('hidden');
            pause.classList.add('hidden-phase');
            pause.classList.remove('active-phase');
            pause.style.display = 'none';
            pause.style.pointerEvents = 'none';
        }
        if (token && typeof this.sys_releasePauseLease === 'function') this.sys_releasePauseLease(token);
        return !!pause;
    },

    ui_abandonRunToMeta() {
        // Terminal ownership begins before any overlay releases its lease;
        // otherwise the last release could flush a due continuation while the
        // abandoned run is still current.
        if (typeof this.sys_invalidateRunLifecycle === 'function') this.sys_invalidateRunLifecycle('abandon_begin');
        this.ui?.closeDrawer?.();
        this.ui_closePause();
        if (typeof this.ui_clearTransientOverlays === 'function') {
            this.ui_clearTransientOverlays({
                forceRuneLauncher: true,
                reason: 'abandon_run',
            });
        }
        if (typeof this.sys_clearRunState === 'function') this.sys_clearRunState();
        if (typeof this.sys_resetGame === 'function') this.sys_resetGame();
        if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('meta');
        if (typeof this.meta_updateContinueButton === 'function') this.meta_updateContinueButton();
    },

    ui_syncPauseSettings() {
        if (typeof this.ui_renderPauseRelics === 'function') this.ui_renderPauseRelics();

        // 同步静音状态
        const isMuted = audio.muted;
        const muteIcon = document.getElementById('pause-mute-icon');
        const muteBadge = document.getElementById('pause-mute-badge');
        const muteRow = document.getElementById('pause-mute-row');
        if (muteIcon) muteIcon.textContent = isMuted ? '🔇' : '🔊';
        if (muteBadge) {
            muteBadge.textContent = isMuted ? '关闭' : '开启';
            isMuted ? muteBadge.classList.remove('active') : muteBadge.classList.add('active');
        }
        if (muteRow) isMuted ? muteRow.classList.remove('active') : muteRow.classList.add('active');

        // 同步伤害数字状态
        const showDmgNum = this.showDamageNumbers !== false;
        const dmgBadge = document.getElementById('pause-damage-numbers-badge');
        const dmgRow = document.getElementById('pause-damage-numbers-row');
        if (dmgBadge) {
            dmgBadge.textContent = showDmgNum ? '开启' : '关闭';
            showDmgNum ? dmgBadge.classList.add('active') : dmgBadge.classList.remove('active');
        }
        if (dmgRow) showDmgNum ? dmgRow.classList.add('active') : dmgRow.classList.remove('active');

        // 同步 CRT 状态
        const isCrtOn = localStorage.getItem('ea_crt_enabled') !== 'false';
        const crtBadge = document.getElementById('pause-crt-badge');
        const crtRow = document.getElementById('pause-crt-row');
        if (crtBadge) {
            crtBadge.textContent = isCrtOn ? '开启' : '关闭';
            isCrtOn ? crtBadge.classList.add('active') : crtBadge.classList.remove('active');
        }
        if (crtRow) isCrtOn ? crtRow.classList.add('active') : crtRow.classList.remove('active');

        // 同步美术模式（像素风 / 位图）
        const isPixelArt = this.pixelArtMode === true;
        const artBadge = document.getElementById('pause-art-mode-badge');
        const artRow = document.getElementById('pause-art-mode-row');
        if (artBadge) {
            artBadge.textContent = isPixelArt ? '开启' : '关闭';
            artBadge.classList.toggle('active', isPixelArt);
        }
        if (artRow) artRow.classList.toggle('active', isPixelArt);

        // 同步渲染品质按钮高亮
        const activeLevel = this.perfQualityLevel;
        const isAuto = !this._perfManualMode;
        ['low', 'medium', 'high', 'auto'].forEach(id => {
            const btn = document.getElementById(`pause-perf-${id}`);
            if (!btn) return;
            const isActive = id === 'auto' ? isAuto : (!isAuto && id === activeLevel);
            btn.classList.toggle('active', isActive);
        });

        // 同步音量滑块值
        const sfxSlider = document.getElementById('pause-sfx-volume');
        const bgmSlider = document.getElementById('pause-bgm-volume');
        if (sfxSlider) sfxSlider.value = Math.round((audio.sfxVolume ?? 1) * 100);
        if (bgmSlider) bgmSlider.value = Math.round((audio.bgmVolume ?? 1) * 100);

        // [Ver 13.7] 同步方案 C 混合音源 / 纯合成模式状态
        const audioModeRow = document.getElementById('pause-audio-mode-row');
        const audioModeBadge = document.getElementById('pause-audio-mode-badge');
        if (audioModeRow || audioModeBadge) {
            const packStatus = typeof window !== 'undefined' && window.__audioPack?.getStatus
                ? window.__audioPack.getStatus()
                : null;
            const mode = packStatus?.mode
                || (typeof audio.getAudioPackMode === 'function' ? audio.getAudioPackMode() : null)
                || (typeof localStorage !== 'undefined' ? localStorage.getItem('ea_audio_pack_mode') : null)
                || 'hybrid';
            const isHybrid = mode !== 'synth';
            const stemsLoaded = packStatus?.stems?.loadedCount || 0;
            const stemsTotal = packStatus?.stems?.totalSlots || 4;
            const label = !isHybrid
                ? '纯合成'
                : (stemsLoaded >= stemsTotal
                    ? `混合·全轨(${stemsLoaded}/${stemsTotal})`
                    : (stemsLoaded > 0 ? `混合·分轨(${stemsLoaded}/${stemsTotal})` : '混合·合成护航'));
            if (audioModeBadge) {
                audioModeBadge.textContent = label;
                audioModeBadge.classList.toggle('active', isHybrid);
            }
            if (audioModeRow) audioModeRow.classList.toggle('active', isHybrid);
        }

        // [Ver 16.2 · Tier 3] 同步工坊环境音开关状态
        const ambienceRow = document.getElementById('pause-ambience-row');
        const ambienceBadge = document.getElementById('pause-ambience-badge');
        if (ambienceRow || ambienceBadge) {
            const on = typeof audio.isWorkshopAmbienceEnabled === 'function'
                ? audio.isWorkshopAmbienceEnabled()
                : (typeof localStorage !== 'undefined' ? localStorage.getItem('ea_workshop_ambience') !== 'false' : true);
            if (ambienceBadge) {
                ambienceBadge.textContent = on ? '开启' : '关闭';
                ambienceBadge.classList.toggle('active', on);
            }
            if (ambienceRow) ambienceRow.classList.toggle('active', on);
        }
    },
    ui_renderPauseRelics() {
        const list = document.getElementById('pause-relic-list');
        if (!list) return;
        const owned = (this.ownedRelics || []);
        if (owned.length === 0) {
            list.innerHTML = '<div class="pause-empty-relics">尚未获得任何遗物</div>';
            return;
        }
        const counts = {};
        owned.forEach(id => { counts[id] = (counts[id] || 0) + 1; });
        list.innerHTML = '';
        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px;';
        Object.entries(counts).forEach(([id, count]) => {
            const def = RELIC_DB.find(r => r.id === id) || { name: id, icon: '❓', desc: '' };
            const relicBitmapSrc = getRelicIconSrc(id);
            const iconFallback = def.icon || '🔮';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pause-relic-tile';
            btn.setAttribute('aria-label', `${def.name}${count > 1 ? ` ×${count}` : ''}`);
            btn.style.cssText = 'position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:6px 4px;background:#141923;border:2px solid #3c4657;box-shadow:inset 1px 1px 0 #293142,inset -2px -2px 0 #07060c;border-radius:0;color:#f0f3f5;cursor:pointer;min-height:60px;';
            const iconWrap = document.createElement('span');
            iconWrap.style.cssText = 'width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:18px;line-height:1;';
            if (relicBitmapSrc) {
                const img = document.createElement('img');
                img.src = relicBitmapSrc;
                img.alt = '';
                img.style.cssText = 'width:28px;height:28px;object-fit:contain;display:block;';
                img.loading = 'lazy';
                img.onerror = () => {
                    img.style.display = 'none';
                    iconWrap.textContent = iconFallback;
                };
                iconWrap.appendChild(img);
            } else {
                iconWrap.textContent = iconFallback;
            }
            const nameSpan = document.createElement('span');
            nameSpan.textContent = def.name;
            nameSpan.style.cssText = 'font-size:10px;line-height:1.15;color:#cbd3dc;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            btn.appendChild(iconWrap);
            btn.appendChild(nameSpan);
            if (count > 1) {
                const badge = document.createElement('span');
                badge.textContent = `×${count}`;
                badge.style.cssText = 'position:absolute;top:2px;right:3px;font-size:10px;font-weight:700;color:#f3dfaa;';
                btn.appendChild(badge);
            }
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                openInfoBubble(btn, {
                    title: def.name,
                    badge: count > 1 ? `持有 ×${count}` : '遗物',
                    items: [def.desc || '暂无说明'],
                    game: this,
                });
            });
            grid.appendChild(btn);
        });
        list.appendChild(grid);
    },

    // ======================================================================
    // [v2 重构] 钉板内嵌编辑器
    // ======================================================================
    // 设计目标（用户需求）：
    //   - 直接在实时钉板画布上编辑，能看到真实的钉盘区域；
    //   - 每个「可编辑钉盘区域」（已解锁的模块槽）用虚框描边标出（由 canvas 绘制）；
    //   - 点击空槽 → 打开库存装备组件；点击已装备槽 → 卸下组件并放回库存。
    // 画布上的虚框绘制见 game_phase.js: render_moduleEditorOverlay；
    // 点击命中检测见 game_system.js: input_handleInputStart → _moduleEditor_handleClick。
    _moduleEditorState: null,
    _moduleEditorPlacementPreview: null,

    _moduleEditor_ensureStyles() {
        if (!document.getElementById('module-editor-styles')) {
            const styleEl = document.createElement('style');
            styleEl.id = 'module-editor-styles';
            styleEl.textContent = ME_STYLES;
            document.head.appendChild(styleEl);
        }
        if (!document.getElementById('workshop-editor-styles')) {
            const linkEl = document.createElement('link');
            linkEl.id = 'workshop-editor-styles';
            linkEl.rel = 'stylesheet';
            linkEl.href = new URL('./styles/workshop_editor.css', import.meta.url).href;
            document.head.appendChild(linkEl);
        }
    },

    ui_showModuleEditorEntry() {
        const container = document.getElementById('game-container');
        if (!container || this._moduleEditorActive) return;
        if (getWorkshopEditorEntryBlockReason(this)) return;
        if (!shouldShowPinboardEdit(this)) {
            this.ui_hideModuleEditorEntry();
            return;
        }
        this._moduleEditor_ensureStyles();
        let layer = document.getElementById('module-editor-entry-layer');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'module-editor-entry-layer';
            layer.className = 'me-edit-entry';
            container.appendChild(layer);
        }
        layer.innerHTML = `<button id="me-edit-entry-btn" class="me-btn me-btn--edit-entry v12-disclosed-highlight" type="button" aria-haspopup="dialog">调整钉盘<span>有可用组件/符文</span></button>`;
        const btn = layer.querySelector('#me-edit-entry-btn');
        if (btn) btn.addEventListener('click', () => this.ui_showModuleEditor());
        triggerFeatureTip(this, DISCLOSURE_KEYS.PINBOARD_EDIT);
    },

    ui_hideModuleEditorEntry() {
        const layer = document.getElementById('module-editor-entry-layer');
        if (layer) layer.remove();
    },

    /**
     * 进入钉板编辑模式。此时游戏已处于 gathering 阶段且实时钉板已构建，
     * 本方法只负责：标记编辑态、冻结倾斜、挂载顶部 / 底部 DOM 控件。
     */
    ui_showModuleEditor(onComplete) {
        if (this._moduleEditorActive) {
            const activeLayer = document.getElementById('module-editor-layer');
            const focusTarget = activeLayer?.querySelector(
                'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            (focusTarget || activeLayer)?.focus?.();
            return false;
        }
        const blockedReason = getWorkshopEditorEntryBlockReason(this);
        if (blockedReason) {
            if (typeof showToast === 'function') showToast(blockedReason);
            return false;
        }
        if (typeof this.input_cancelActiveInteraction === 'function') {
            this.input_cancelActiveInteraction(null, { reason: 'overlay:module_editor' });
        }
        const cfg = CONFIG.gameplay || {};
        const draft = createWorkshopEditorDraft(this, cfg);
        this._moduleEditorState = {
            onComplete: onComplete || null,
            draft,
            view: 'components',
            pendingOperation: null,
            committing: false,
            applied: false,
            returnFocus: document.activeElement || null,
            returnPhase: this.phase,
        };
        this._moduleEditorActive = true;
        if (!this._moduleEditorPauseLeaseToken && typeof this.sys_acquirePauseLease === 'function') {
            this._moduleEditorPauseLeaseToken = this.sys_acquirePauseLease('module_editor');
        }
        const initialSlots = getEditorSlotModels(draft);
        const initialSlot = initialSlots.find(slot => slot.empty) || initialSlots[0] || null;
        this._moduleEditorSelectedComponentUid = null;
        this._moduleEditorSelectedSlotIdx = initialSlot ? initialSlot.slotIdx : null;
        if (initialSlot) {
            this._moduleEditor_setPlacementPreview(initialSlot.slotIdx, initialSlot.moduleId || null, { mode: 'target' });
        }
        this.ui_hideModuleEditorEntry();

        // 编辑期间冻结钉板倾斜，使虚框与指针 1:1 对齐
        if (this.boardTilt) {
            this.boardTilt.target = { x: 0, y: 0 };
            this.boardTilt.current = { x: 0, y: 0 };
        }

        // ---- 注入样式 ----
        this._moduleEditor_ensureStyles();

        this.ui_renderModuleEditorControls();
        const layer = document.getElementById('module-editor-layer');
        if (layer) {
            layer.setAttribute('tabindex', '-1');
            layer.addEventListener('keydown', (event) => this._moduleEditor_handleKeydown(event));
            layer.querySelector('.we-slot-btn, .we-primary, .we-cancel')?.focus?.();
        }
        return true;
    },

    /**
     * 渲染 / 刷新编辑器的 DOM 控件（顶部标题条 + 底部操作条）。
     * 真正的钉盘区域虚框由 canvas 在 render_moduleEditorOverlay 中绘制。
     */
    ui_renderModuleEditorControls() {
        const container = document.getElementById('game-container');
        if (!container) return;
        let layer = document.getElementById('module-editor-layer');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'module-editor-layer';
            layer.setAttribute('role', 'dialog');
            layer.setAttribute('aria-modal', 'true');
            layer.setAttribute('aria-label', '调整钉盘');
            container.appendChild(layer);
        }
        const state = this._moduleEditorState;
        if (!state?.draft) return;

        const previousFocusKey = layer.querySelector(':focus')?.dataset?.weFocus || '';
        const draft = state.draft;
        const slots = getEditorSlotModels(draft);
        const selectedSlotIdx = Number.isInteger(this._moduleEditorSelectedSlotIdx)
            ? this._moduleEditorSelectedSlotIdx
            : null;
        const selectedSlot = slots.find(slot => slot.slotIdx === selectedSlotIdx) || null;
        const pending = state.pendingOperation;
        const runePreview = this._moduleEditorRunePreview;
        const runeCount = draft.runes.length;
        const step = !selectedSlot ? 1 : (pending || runePreview ? 3 : 2);

        const slotNavHtml = slots.map(slot => {
            const selected = selectedSlotIdx === slot.slotIdx;
            return `<button type="button" class="we-slot-btn${selected ? ' is-selected' : ''}${slot.empty ? ' is-empty' : ''}"
                data-we-slot="${slot.slotIdx}" data-we-focus="slot-${slot.slotIdx}"
                aria-pressed="${selected}" aria-label="槽位 ${slot.slotIdx + 1}，${slot.empty ? '空槽' : _escapeHtml(slot.name)}">
                <span class="we-slot-index">槽位 ${slot.slotIdx + 1}</span>
                <span class="we-slot-name">${slot.empty ? '＋ 空槽' : `${_escapeHtml(slot.icon)} ${_escapeHtml(slot.name)}`}</span>
            </button>`;
        }).join('');

        const selectedCurrent = selectedSlot?.moduleId
            ? MODULE_DEFS[selectedSlot.moduleId]
            : null;
        const available = selectedSlot
            ? getAvailableComponentChoices(draft, selectedSlot.slotIdx)
            : [];
        const componentChoicesHtml = available.map(choice => {
            const { component, moduleId, def } = choice;
            const selected = component.uid === this._moduleEditorSelectedComponentUid;
            return `<button type="button" class="we-component${selected ? ' is-selected' : ''}"
                data-we-component="${_escapeHtml(component.uid)}" data-we-module="${_escapeHtml(moduleId)}"
                data-we-focus="component-${_escapeHtml(component.uid)}" aria-pressed="${selected}">
                <span class="we-component-icon">${pxIconHtml({ kind: 'module', id: moduleId, rarity: def.rarity }, def.icon || '▦')}</span>
                <span class="we-component-copy">
                    <span class="we-component-name">${_escapeHtml(def.name || moduleId)}</span>
                    <span class="we-component-meta">${_escapeHtml(getModuleMetaSummary(moduleId) || def.desc || '')}</span>
                </span>
                <span class="we-state-badge">可放</span>
            </button>`;
        }).join('');

        const selectedChoice = available.find(choice => choice.component.uid === this._moduleEditorSelectedComponentUid);
        const operationPreview = pending?.result || null;
        let componentPreviewHtml = '';
        if (selectedChoice) {
            const from = selectedCurrent?.name || '空槽';
            const to = selectedChoice.def.name || selectedChoice.moduleId;
            const action = selectedCurrent ? '替换' : '装入空槽';
            componentPreviewHtml = `<div class="we-preview" role="status">
                <div class="we-preview-title">预览 · ${action}</div>
                <div class="we-preview-copy">${_escapeHtml(from)} → <strong>${_escapeHtml(to)}</strong></div>
                <div class="we-preview-copy is-good">${_escapeHtml(selectedChoice.def.desc || '')}</div>
                <button type="button" class="we-remove" data-we-clear-preview="true" data-we-focus="clear-preview">撤回预览</button>
            </div>`;
        } else if (operationPreview?.kind === 'remove') {
            componentPreviewHtml = `<div class="we-preview" role="status">
                <div class="we-preview-title">预览 · 取下组件</div>
                <div class="we-preview-copy">${_escapeHtml(MODULE_DEFS[operationPreview.previousModuleId]?.name || '组件')} 将回到组件库存，槽位保留为空。</div>
                <button type="button" class="we-remove" data-we-clear-preview="true" data-we-focus="clear-preview">撤回预览</button>
            </div>`;
        }

        const runeRowsHtml = draft.runes.map((rune, idx) => {
            const runeId = getRuneId(rune);
            const def = (RUNE_DB || []).find(item => item.id === runeId);
            if (!def) return '';
            const level = _getRuneLevel(rune);
            const selected = runePreview && (runePreview.runeUid
                ? runePreview.runeUid === rune.uid
                : runePreview.inventoryIndex === idx);
            const elem = def.element || def.baseStat;
            const blockReason = getPegInfusionBlockReason(elem);
            const preview = {
                runeId,
                element: elem,
                count: level,
                level,
            };
            const targetCount = blockReason ? 0 : this._moduleEditor_getRunePreviewTargets(preview).length;
            const metaText = blockReason
                ? `不可铭刻 (${_getStatLabel(elem)})`
                : `${_getStatLabel(elem)} · ${targetCount > 0 ? `可注入 ${targetCount} 颗钉` : '当前没有可注入钉'}`;
            return `<button type="button" class="we-rune${selected ? ' is-selected' : ''}"
                data-we-rune-index="${idx}" data-we-focus="rune-${idx}" aria-pressed="${selected}"
                ${blockReason ? `title="${_escapeHtml(blockReason)}"` : ''}
                ${targetCount > 0 && !blockReason ? '' : 'disabled'}>
                <span class="we-rune-icon">${blockReason ? '🚫' : _escapeHtml(def.icon || 'R')}</span>
                <span class="we-rune-copy">
                    <span class="we-rune-name">${_escapeHtml(def.name || runeId)} · Lv.${level}</span>
                    <span class="we-rune-meta">${_escapeHtml(metaText)}</span>
                </span>
            </button>`;
        }).join('');

        let runePreviewHtml = '';
        if (runePreview) {
            const targets = this._moduleEditor_getRunePreviewTargets(runePreview);
            runePreviewHtml = `<div class="we-preview is-rune" role="status">
                <div class="we-preview-title">预览 · 符文融合</div>
                <div class="we-preview-copy">${_escapeHtml(runePreview.name)} Lv.${runePreview.level} → ${_escapeHtml(this._moduleEditor_describeRuneTargets(targets))}</div>
                <div class="we-preview-copy is-good">紫色圆环标出实际注入位置；确认前不会消耗符文。</div>
            </div>`;
        }

        const mode = state.view === 'runes' ? 'runes' : 'components';
        const workspaceHtml = selectedSlot
            ? (mode === 'runes'
                ? `<div class="we-section">
                    <div class="we-section-title"><span>可用符文</span><button type="button" class="we-inline-action" data-we-mode="components" data-we-focus="mode-components">返回组件</button></div>
                    ${runeRowsHtml ? `<div class="we-component-grid">${runeRowsHtml}</div>` : '<div class="we-empty-box">符文仓库为空。融合只在此处预览，应用后才消耗。</div>'}
                    ${runePreviewHtml}
                </div>`
                : `<div class="we-section">
                    <div class="we-section-title"><span>所选槽位可用组件</span><span class="we-count">${available.length} 件</span></div>
                    ${componentChoicesHtml ? `<div class="we-component-grid">${componentChoicesHtml}</div>` : '<div class="we-empty-box">库存中没有适配这个槽位的组件。已装备组件仍可取下。</div>'}
                    ${selectedCurrent ? `<button type="button" class="we-remove" data-we-remove="${selectedSlot.slotIdx}" data-we-focus="remove">取下当前组件</button>` : ''}
                    ${componentPreviewHtml}
                </div>`)
            : `<div class="we-empty-box">先在画布或上方槽位列表选择一个槽位。选定后，这里只列出该槽位可用的组件。</div>`;

        const applyLabel = pending?.result?.kind === 'remove'
            ? '应用并保留空槽'
            : (runePreview ? '应用符文融合' : '应用组件改动');
        const canApply = !state.committing && !state.applied && (!!pending?.result?.ok || !!runePreview);
        const placedCount = slots.filter(slot => !slot.empty).length;

        layer.innerHTML = `
            <div class="we-topbar">
                <h2 class="we-title">钉盘组装</h2>
                <div class="we-steps" aria-label="编辑步骤">
                    <span class="we-step ${step >= 1 ? (step === 1 ? 'is-current' : 'is-done') : ''}">1 选槽位</span>
                    <span class="we-step ${step >= 2 ? (step === 2 ? 'is-current' : 'is-done') : ''}">2 选内容</span>
                    <span class="we-step ${step >= 3 ? 'is-current' : ''}">3 预览并应用</span>
                </div>
                <button type="button" id="we-cancel-btn" class="we-cancel" data-we-focus="cancel">取消</button>
            </div>
            <section class="we-panel" aria-label="钉盘编辑工作区">
                <div class="we-panel-head">
                    <div>
                        <div class="we-kicker">${selectedSlot ? `正在编辑槽位 ${selectedSlot.slotIdx + 1}` : '等待选择槽位'}</div>
                        <h3 class="we-h2">${selectedSlot ? (selectedCurrent ? `${_escapeHtml(selectedCurrent.icon || '▦')} ${_escapeHtml(selectedCurrent.name)}` : '空槽') : '选择要改的位置'}</h3>
                    </div>
                    <span class="we-pill${selectedCurrent ? '' : ' is-empty'}">${placedCount}/${slots.length} 已装</span>
                </div>
                <div class="we-slot-nav" role="group" aria-label="钉盘槽位">${slotNavHtml}</div>
                ${workspaceHtml}
                <div class="we-footer">
                    <button type="button" class="we-secondary" data-we-focus="cancel-footer" data-we-cancel="true">返回</button>
                    <button type="button" id="me-start-btn" class="we-primary" data-we-focus="apply"
                        ${canApply ? '' : 'disabled'} aria-busy="${state.committing ? 'true' : 'false'}">${state.committing ? '正在应用…' : applyLabel}</button>
                </div>
            </section>
        `;

        layer.querySelector('#we-cancel-btn')?.addEventListener('click', () => this._moduleEditor_cancel());
        layer.querySelectorAll('[data-we-cancel]').forEach(btn => {
            btn.addEventListener('click', () => this._moduleEditor_cancel());
        });
        layer.querySelectorAll('[data-we-slot]').forEach(btn => {
            btn.addEventListener('click', () => this._moduleEditor_selectSlot(Number(btn.dataset.weSlot)));
        });
        layer.querySelectorAll('[data-we-component]').forEach(btn => {
            btn.addEventListener('click', () => {
                this._moduleEditor_stageComponent(btn.dataset.weComponent, btn.dataset.weModule);
            });
        });
        layer.querySelectorAll('[data-we-remove]').forEach(btn => {
            btn.addEventListener('click', () => this._moduleEditor_stageRemoval(Number(btn.dataset.weRemove)));
        });
        layer.querySelectorAll('[data-we-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.view = btn.dataset.weMode === 'runes' ? 'runes' : 'components';
                this._moduleEditorRunePreview = null;
                this.ui_renderModuleEditorControls();
            });
        });
        layer.querySelectorAll('[data-we-rune-index]').forEach(btn => {
            btn.addEventListener('click', () => this._moduleEditor_stageRune(Number(btn.dataset.weRuneIndex)));
        });
        layer.querySelectorAll('[data-we-clear-preview]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.pendingOperation = null;
                this._moduleEditorSelectedComponentUid = null;
                this._moduleEditorRunePreview = null;
                const slot = slots.find(item => item.slotIdx === selectedSlotIdx);
                if (slot) this._moduleEditor_setPlacementPreview(slot.slotIdx, slot.moduleId || null, { mode: 'target' });
                this.ui_renderModuleEditorControls();
            });
        });
        layer.querySelector('#me-start-btn')?.addEventListener('click', () => this._moduleEditor_commitChanges());

        mountPinboardInfusionControls(this);
        const infusionSection = layer.querySelector('.we-infusion');
        if (infusionSection) {
            const hasRunes = shouldShowRuneInfusion(this);
            const hasCleaners = (Number(this.pinboardCleaners) || 0) > 0;
            const infusionActive = this._moduleEditorState?.pinboardInfusion?.runeIndex !== null
                && this._moduleEditorState?.pinboardInfusion?.runeIndex !== undefined;
            if (!hasRunes && !hasCleaners && !infusionActive) {
                infusionSection.hidden = true;
            } else {
                infusionSection.hidden = false;
                const openBtn = infusionSection.querySelector('[data-infusion-action="open"]');
                if (openBtn) openBtn.classList.toggle('v12-disclosed-highlight', hasRunes);
                if (hasRunes) triggerFeatureTip(this, DISCLOSURE_KEYS.RUNE_INFUSION);
            }
        }
        const preferredFocus = previousFocusKey || (selectedSlot ? `slot-${selectedSlot.slotIdx}` : 'slot-0');
        const focusTarget = layer.querySelector(`[data-we-focus="${preferredFocus}"]`)
            || layer.querySelector('.we-slot-btn, .we-primary:not([disabled]), .we-cancel');
        if (focusTarget) focusTarget.focus({ preventScroll: true });
    },

    _moduleEditor_selectSlot(slotIdx) {
        const state = this._moduleEditorState;
        if (!state?.draft || !Number.isInteger(slotIdx)) return;
        const slots = getEditorSlotModels(state.draft);
        const slot = slots.find(item => item.slotIdx === slotIdx);
        if (!slot) return;

        this._moduleEditorSelectedSlotIdx = slotIdx;
        state.view = 'components';
        if (state.pendingOperation && state.pendingOperation.slotIdx !== slotIdx) {
            state.pendingOperation = null;
            this._moduleEditorSelectedComponentUid = null;
        }
        if (this._moduleEditorRunePreview) {
            this._moduleEditorRunePreview = null;
        }
        this._moduleEditor_setPlacementPreview(slotIdx, slot.moduleId || null, { mode: 'target' });
        this._moduleEditor_clearNotice();
        this.ui_renderModuleEditorControls();
    },

    _moduleEditor_stageComponent(componentUid, moduleId = null) {
        const state = this._moduleEditorState;
        const slotIdx = this._moduleEditorSelectedSlotIdx;
        if (!state?.draft || !Number.isInteger(slotIdx) || !componentUid) return false;

        const result = previewSlotOperation(state.draft, {
            kind: 'equip',
            slotIdx,
            componentUid,
        }, CONFIG.gameplay || {});
        if (!result.ok) {
            this._moduleEditor_showNotice(result.reason || '该组件无法放入当前槽位');
            return false;
        }

        this._moduleEditorSelectedComponentUid = componentUid;
        this._moduleEditorRunePreview = null;
        state.pendingOperation = { slotIdx, kind: 'equip', componentUid, result };
        this._moduleEditor_setPlacementPreview(slotIdx, moduleId || result.nextModuleId, { mode: 'candidate' });
        this._moduleEditor_clearNotice();
        this.ui_renderModuleEditorControls();
        return true;
    },

    _moduleEditor_stageRemoval(slotIdx = this._moduleEditorSelectedSlotIdx) {
        const state = this._moduleEditorState;
        if (!state?.draft || !Number.isInteger(slotIdx)) return false;
        const result = previewSlotOperation(state.draft, { kind: 'remove', slotIdx }, CONFIG.gameplay || {});
        if (!result.ok) {
            this._moduleEditor_showNotice(result.reason || '当前无法取下组件');
            return false;
        }

        state.pendingOperation = { slotIdx, kind: 'remove', result };
        this._moduleEditorSelectedSlotIdx = result.slotIdx;
        this._moduleEditorSelectedComponentUid = null;
        this._moduleEditorRunePreview = null;
        this._moduleEditor_setPlacementPreview(result.slotIdx, null, { mode: 'remove' });
        this._moduleEditor_clearNotice();
        this.ui_renderModuleEditorControls();
        return true;
    },

    _moduleEditor_stageRune(inventoryIndex) {
        const state = this._moduleEditorState;
        const rune = state?.draft?.runes?.[inventoryIndex];
        if (!rune) return false;
        if (!Number.isInteger(this._moduleEditorSelectedSlotIdx)) {
            this._moduleEditor_showNotice('请先选择一个钉盘槽位');
            return false;
        }

        const runeId = getRuneId(rune);
        const def = (RUNE_DB || []).find(item => item.id === runeId);
        if (!def) {
            this._moduleEditor_showNotice('该符文定义不存在');
            return false;
        }
        const elem = def.element || def.baseStat;
        const blockReason = getPegInfusionBlockReason(elem);
        if (blockReason) {
            this._moduleEditor_showNotice(blockReason);
            return false;
        }
        const level = _getRuneLevel(rune);
        const preview = {
            inventoryIndex,
            runeId,
            runeUid: rune.uid || null,
            element: def.element || def.baseStat,
            count: level,
            level,
            name: def.name || runeId,
            sourceLevel: level,
        };
        const targets = this._moduleEditor_getRunePreviewTargets(preview);
        if (targets.length <= 0) {
            this._moduleEditor_showNotice('当前钉板没有可注入的普通钉');
            return false;
        }

        state.pendingOperation = null;
        this._moduleEditorSelectedComponentUid = null;
        this._moduleEditorRunePreview = preview;
        this._moduleEditorPlacementPreview = null;
        this._moduleEditor_clearNotice();
        this.ui_renderModuleEditorControls();
        return true;
    },

    _moduleEditor_resolveSelectedRune() {
        const preview = this._moduleEditorRunePreview;
        if (!preview) return null;
        const inventory = Array.isArray(this.runeInventory) ? this.runeInventory : [];
        if (preview.runeUid) {
            return inventory.find(rune => rune && rune.uid === preview.runeUid) || null;
        }
        return inventory.find(rune => getRuneId(rune) === preview.runeId && _getRuneLevel(rune) === preview.level) || null;
    },

    _moduleEditor_cancel() {
        if (this._moduleEditorState?.committing) return false;
        return this.ui_hideModuleEditor({
            invokeOnComplete: true,
            reason: 'cancel',
        });
    },

    _moduleEditor_handleKeydown(event) {
        if (!this._moduleEditorActive) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            this._moduleEditor_cancel();
            return;
        }
        if (event.key !== 'Tab') return;
        const layer = document.getElementById('module-editor-layer');
        if (!layer) return;
        const focusables = Array.from(layer.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(el => el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    },

    _moduleEditor_commitChanges() {
        const state = this._moduleEditorState;
        if (!state || state.committing || state.applied) return false;
        const pending = state.pendingOperation;
        const runePreview = this._moduleEditorRunePreview;
        if (!pending?.result?.ok && !runePreview) {
            this._moduleEditor_showNotice('先选择组件、取下组件或符文融合');
            return false;
        }

        const blockedReason = getWorkshopEditorEntryBlockReason(this);
        if (blockedReason) {
            this._moduleEditor_showNotice(blockedReason);
            return false;
        }

        const rune = runePreview ? this._moduleEditor_resolveSelectedRune() : null;
        if (runePreview && !rune) {
            this._moduleEditor_showNotice('该符文已不在仓库中，预览已失效');
            this._moduleEditorRunePreview = null;
            this.ui_renderModuleEditorControls();
            return false;
        }
        if (rune) {
            const targets = this._moduleEditor_getRunePreviewTargets(runePreview);
            if (targets.length <= 0) {
                this._moduleEditor_showNotice('当前钉板没有可注入的普通钉');
                return false;
            }
        }

        let actualOperation = null;
        if (pending?.kind === 'equip') {
            actualOperation = previewSlotOperation(state.draft, {
                kind: 'equip',
                slotIdx: pending.slotIdx,
                componentUid: pending.componentUid,
            }, CONFIG.gameplay || {});
        } else if (pending?.kind === 'remove') {
            actualOperation = previewSlotOperation(state.draft, {
                kind: 'remove',
                slotIdx: pending.slotIdx,
            }, CONFIG.gameplay || {});
        }
        if (actualOperation && !actualOperation.ok) {
            this._moduleEditor_showNotice(actualOperation.reason || '钉盘改动已失效');
            return false;
        }

        state.committing = true;
        this.ui_renderModuleEditorControls();
        try {
            if (actualOperation) {
                this.currentModuleLayout = actualOperation.layout;
                this.ownedModuleComponents = actualOperation.inventory;
            }

            if (rune) {
                const fusion = fuseRuneIntoBoard(this, rune, RUNE_DB, { deferSave: true });
                if (!fusion.ok) throw new Error(fusion.message || '符文融合失败');
            }

            if (typeof this.phase_gathering_initPachinko === 'function') {
                this.phase_gathering_initPachinko(false);
            }
            if (typeof this._ui_updatePinboardFusionDisplay === 'function') {
                this._ui_updatePinboardFusionDisplay();
            }

            const saved = typeof this.sys_saveRunState === 'function'
                ? this.sys_saveRunState()
                : true;
            if (saved !== false && typeof this.sys_saveData === 'function') {
                this.sys_saveData();
            }
            state.applied = true;
            state.committing = false;
            if (saved === false) {
                this._moduleEditor_showNotice('已应用到当前钉盘，但存档未能写入', {
                    detail: '请保持本回合不要刷新；下一步应重新建立可保存的待投状态。',
                    type: 'error',
                });
                this.ui_renderModuleEditorControls();
                return false;
            }
            this.ui_hideModuleEditor({ invokeOnComplete: true, reason: 'apply' });
            if (typeof showToast === 'function') showToast('钉盘改动已应用');
            return true;
        } catch (error) {
            state.committing = false;
            console.error('[WorkshopEditor] apply failed:', error);
            this._moduleEditor_showNotice('应用失败，正式钉盘未保存', {
                detail: error?.message || '请取消后重新打开编辑器。',
            });
            this.ui_renderModuleEditorControls();
            return false;
        }
    },

    _moduleEditor_showNotice(message, options = {}) {
        const layer = document.getElementById('module-editor-layer');
        const host = document.getElementById('me-picker-backdrop')
            || document.getElementById('me-rune-picker-backdrop')
            || layer;
        if (!host) {
            if (typeof showToast === 'function') showToast(message);
            return;
        }
        const type = options.type || 'error';
        const detail = options.detail || '';
        let alert = host.querySelector('#me-editor-alert');
        if (!alert) {
            alert = document.createElement('div');
            alert.id = 'me-editor-alert';
            alert.className = 'me-editor-alert';
            host.appendChild(alert);
        }
        alert.dataset.type = type;
        alert.innerHTML = `
            <div class="me-editor-alert__icon">${type === 'info' ? 'i' : '!'}</div>
            <div class="me-editor-alert__body">
                <div class="me-editor-alert__title">${_escapeHtml(message)}</div>
                ${detail ? `<div class="me-editor-alert__detail">${_escapeHtml(detail)}</div>` : ''}
            </div>
        `;
        if (this._moduleEditorNoticeTimer) clearTimeout(this._moduleEditorNoticeTimer);
        this._moduleEditorNoticeTimer = setTimeout(() => {
            const current = document.getElementById('me-editor-alert');
            if (current) current.remove();
            this._moduleEditorNoticeTimer = null;
        }, options.duration || 3200);
    },

    _moduleEditor_clearNotice() {
        if (this._moduleEditorNoticeTimer) {
            clearTimeout(this._moduleEditorNoticeTimer);
            this._moduleEditorNoticeTimer = null;
        }
        const alert = document.getElementById('me-editor-alert');
        if (alert) alert.remove();
    },

    _moduleEditor_validateBeforeStart() {
        const cfg = CONFIG.gameplay || {};
        const cols = cfg.moduleCols || 4;
        const rows = cfg.moduleRows || 3;
        const totalSlots = cols * rows;
        const layout = this.currentModuleLayout || [];
        const unlockedCount = this.unlockedModuleSlots || cfg.moduleDefaultSlots || 3;
        const activeSlots = getActiveModuleSlots(unlockedCount, totalSlots, cfg);
        const activeSet = getActiveModuleSlotSet(unlockedCount, totalSlots, cfg);

        if (!Array.isArray(this.currentModuleLayout) || this.currentModuleLayout.length !== totalSlots) {
            return { ok: false, reason: '钉板布局尚未初始化', detail: '请重新打开编辑器，或更换一个组件后再开始采集。' };
        }

        const seenCovered = new Set();
        for (const i of activeSlots) {
            const entry = layout[i];
            if (!entry) continue;
            if (isModuleRef(entry)) {
                if (!activeSet.has(entry.ref) || !getModuleIdFromEntry(layout[entry.ref])) {
                    return { ok: false, reason: '钉板占位引用失效', detail: `槽位 ${i + 1} 指向了不存在的组件。` };
                }
                continue;
            }

            const moduleId = getModuleIdFromEntry(entry);
            if (!moduleId) {
                return { ok: false, reason: '钉板组件数据异常', detail: `槽位 ${i + 1} 没有有效组件 ID。` };
            }
            const span = getModuleSpan(moduleId);
            const covered = getCoveredSlots(i, span, cols, rows);
            if (!covered) {
                return { ok: false, reason: `${span.cols}x${span.rows} 组件越过钉板边界`, detail: `请调整槽位 ${i + 1} 的组件。` };
            }
            if (covered.some(ci => !activeSet.has(ci))) {
                return { ok: false, reason: `${span.cols}x${span.rows} 组件超出已解锁区域`, detail: `请把槽位 ${i + 1} 的组件换成更小组件，或先扩展槽位。` };
            }
            for (const ci of covered) {
                if (seenCovered.has(ci)) {
                    return { ok: false, reason: '钉板组件覆盖区域重叠', detail: `槽位 ${ci + 1} 被多个组件覆盖。` };
                }
                seenCovered.add(ci);
                if (ci !== i) {
                    const ref = layout[ci];
                    if (!isModuleRef(ref) || ref.ref !== i) {
                        return { ok: false, reason: '多格组件占位未同步', detail: `槽位 ${ci + 1} 应该被槽位 ${i + 1} 的组件占用。` };
                    }
                }
            }
        }

        if (this._moduleEditorRunePreview) {
            return { ok: false, reason: '还有未确认的符文融合预览', detail: '请先确认融合，或关闭符文融合弹层取消预览。' };
        }

        return { ok: true, reason: '', detail: '' };
    },

    _moduleEditor_tryStartCollection() {
        const validation = this._moduleEditor_validateBeforeStart();
        if (!validation.ok) {
            this._moduleEditor_showNotice(validation.reason, { detail: validation.detail });
            if (typeof showToast === 'function') showToast(validation.reason);
            return;
        }
        this._moduleEditor_clearNotice();
        this.ui_hideModuleEditor();
    },

    /**
     * 退出编辑模式：移除 DOM 控件与浮层，恢复正常采集输入。
     */
    ui_hideModuleEditor(options = {}) {
        const wasActive = !!this._moduleEditorActive;
        const closingState = this._moduleEditorState;
        if (closingState?.committing && options.force !== true) return false;
        resetPinboardInfusion(this);
        this._moduleEditorActive = false;
        const onComplete = (closingState || {}).onComplete;
        this._moduleEditorState = null;
        this._moduleEditorSelectedComponentUid = null;
        this._moduleEditorSelectedSlotIdx = null;
        const layer = document.getElementById('module-editor-layer');
        if (layer) layer.remove();
        this._moduleEditor_clearNotice();
        this._moduleEditor_closePicker();
        const token = this._moduleEditorPauseLeaseToken;
        this._moduleEditorPauseLeaseToken = null;
        if (token && typeof this.sys_releasePauseLease === 'function') this.sys_releasePauseLease(token);
        if (this.phase === 'gathering' && typeof this.ui_showModuleEditorEntry === 'function') {
            this.ui_showModuleEditorEntry();
        }
        const focusTarget = closingState?.returnFocus;
        if (closingState?.returnPhase === this.phase
            && focusTarget
            && typeof focusTarget.focus === 'function'
            && focusTarget.isConnected !== false) {
            focusTarget.focus({ preventScroll: true });
        } else if (closingState?.returnPhase === this.phase && this.phase === 'gathering') {
            document.getElementById('me-edit-entry-btn')?.focus?.({ preventScroll: true });
        }
        if (wasActive && options.invokeOnComplete !== false && typeof onComplete === 'function') onComplete();
        return wasActive;
    },

    /**
     * [命中检测] 在编辑模式下点击画布时调用，logicPos 为画布坐标。
     * 命中槽位时只更新当前选中槽；装备/卸下由库存栏和槽位操作按钮确认。
     */
    _moduleEditor_handleClick(logicPos) {
        if (selectPinboardInfusionCenter(this, logicPos)) return;
        const rects = this._moduleEditor_getSlotRects();
        for (const r of rects) {
            if (logicPos.x >= r.rect.x && logicPos.x <= r.rect.x + r.rect.w &&
                logicPos.y >= r.rect.y && logicPos.y <= r.rect.y + r.rect.h) {
                this._moduleEditor_selectSlot(r.idx);
                return;
            }
        }
    },

    /**
     * 计算所有「可编辑钉盘区域」的画布矩形。
     * 可编辑区域 = moduleUnlockOrder 的前 unlockedModuleSlots 个槽位（与 phase_gathering_initPachinko_v2 一致）。
     * 多格模块只在锚点处返回合并后的矩形；被覆盖的 ref 槽不返回独立矩形。
     * 返回 [{ idx, rect:{x,y,w,h}, moduleId }]
     */
    _moduleEditor_getSlotRects() {
        const cfg = CONFIG.gameplay || {};
        const cols = cfg.moduleCols || 4;
        const rows = cfg.moduleRows || 3;
        const totalSlots = cols * rows;
        const activeSlots = getActiveModuleSlots(
            this.unlockedModuleSlots || cfg.moduleDefaultSlots || 3,
            totalSlots,
            cfg
        );
        const w = (this.width && this.width > 0) ? this.width : 400;
        const h = (this.height && this.height > 0) ? this.height : 600;
        const layout = this.currentModuleLayout || [];
        const out = [];
        for (const i of activeSlots) {
            const entry = layout[i];
            if (isModuleRef(entry)) continue; // 被多格模块覆盖
            const moduleId = getModuleIdFromEntry(entry);
            const span = moduleId ? getModuleSpan(moduleId) : { cols: 1, rows: 1 };
            const rect = calcModuleSlotRect(i, w, h, cfg, span);
            out.push({ idx: i, rect, moduleId });
        }
        return out;
    },

    /**
     * 弹出「更换模块」浮层，slotIdx 为目标槽位锚点索引。
     */
    _moduleEditor_getModulePlacementStatus(slotIdx, moduleId) {
        const cfg = CONFIG.gameplay || {};
        const draft = this._moduleEditorState?.draft;
        const layout = draft?.layout || this.currentModuleLayout || [];
        const activeSlotSet = draft?.activeSlots || getActiveModuleSlotSet(
            this.unlockedModuleSlots || cfg.moduleDefaultSlots || 3,
            (cfg.moduleCols || 4) * (cfg.moduleRows || 3),
            cfg
        );
        return getPlacementStatusForLayout(
            layout,
            activeSlotSet,
            cfg,
            slotIdx,
            moduleId
        );
    },

    _moduleEditor_closePicker() {
        const bd = document.getElementById('me-picker-backdrop');
        if (bd) bd.remove();
        const rbd = document.getElementById('me-rune-picker-backdrop');
        if (rbd) rbd.remove();
        this._moduleEditorRunePreview = null;
        this._moduleEditorPlacementPreview = null;
        if (this._moduleEditorState) this._moduleEditorState.view = 'components';
    },

    _moduleEditor_setPlacementPreview(slotIdx, moduleId = null, options = {}) {
        const mode = options.mode || 'candidate';
        let status = {
            ok: true,
            reason: '',
            covered: [slotIdx],
            span: { cols: 1, rows: 1 },
        };
        if (moduleId) {
            status = this._moduleEditor_getModulePlacementStatus(slotIdx, moduleId);
            if (!status.covered || status.covered.length <= 0) {
                status.covered = [slotIdx];
            }
        }
        this._moduleEditorPlacementPreview = {
            slotIdx,
            moduleId,
            mode,
            ok: !!status.ok,
            reason: status.reason || '',
            covered: status.covered || [slotIdx],
            span: status.span || { cols: 1, rows: 1 },
        };
    },

    _moduleEditor_normalizeComponentInventory() {
        this.ownedModuleComponents = normalizeModuleInventory(this.ownedModuleComponents);
        return this.ownedModuleComponents;
    },

    _moduleEditor_takeInventoryComponent(componentUid) {
        const inventory = this._moduleEditor_normalizeComponentInventory();
        const idx = inventory.findIndex(item => item && item.uid === componentUid);
        if (idx < 0) return null;
        const [component] = inventory.splice(idx, 1);
        return component || null;
    },

    _moduleEditor_detachComponent(slotIdx, layout, cols, rows) {
        const entry = layout[slotIdx];
        const anchorIdx = isModuleRef(entry) ? entry.ref : slotIdx;
        const component = getModuleInstance(layout[anchorIdx]);
        const moduleId = getModuleIdFromEntry(component);
        const covered = moduleId ? (getCoveredSlots(anchorIdx, getModuleSpan(moduleId), cols, rows) || [anchorIdx]) : [anchorIdx];
        for (const ci of covered) layout[ci] = null;
        if (component) {
            this.ownedModuleComponents = normalizeModuleInventory([...(this.ownedModuleComponents || []), component]);
        }
        return component;
    },

    _moduleEditor_unequipComponent(slotIdx) {
        return this._moduleEditor_stageRemoval(slotIdx);
    },

    /**
     * 应用模块选择：写入 currentModuleLayout，重建实时钉板，刷新控件。
     */
    _moduleEditor_openPicker(slotIdx) {
        this._moduleEditor_selectSlot(Number(slotIdx));
        if (this._moduleEditorState) this._moduleEditorState.view = 'components';
        this.ui_renderModuleEditorControls();
        return true;
    },

    /**
     * 符文融合浮层：复用 picker 外壳，选中符文即注入钉板。
     */
    _moduleEditor_applyModule(slotIdx, componentKey) {
        if (componentKey === '__remove__') {
            return this._moduleEditor_stageRemoval(slotIdx);
        }
        return this._moduleEditor_stageComponent(componentKey);
    },

    _moduleEditor_getRunePreviewTargets(preview) {
        const fusion = preview ? {
            element: preview.element,
            count: preview.count,
            runeId: preview.runeId,
            sourceLevel: preview.level,
        } : null;
        return selectFusionTargetPegs(this.pegs || [], fusion, this.width || 400, this.height || 600, false);
    },

    _moduleEditor_collectFusionSummary(extraFusion = null) {
        const byElement = {};
        const addFusion = (element, level = 1, runeId = null, count = 1) => {
            if (!element || count <= 0) return;
            if (!byElement[element]) {
                byElement[element] = { element, count: 0, levelTotal: 0, runeIds: new Set() };
            }
            byElement[element].count += count;
            byElement[element].levelTotal += Math.max(1, level || 1) * count;
            if (runeId) byElement[element].runeIds.add(runeId);
        };

        const seenStateKeys = new Set();
        let fusionPegCount = 0;
        for (const peg of (this.pegs || [])) {
            if (!peg || !peg.type || (!peg.infusedRuneId && !peg.fusionSourceLevel)) continue;
            fusionPegCount++;
            if (Number.isInteger(peg.moduleSlotIdx) && peg.modulePegIdx !== undefined) {
                seenStateKeys.add(`${peg.moduleSlotIdx}:${peg.modulePegIdx}`);
            }
            addFusion(peg.type, peg.level || peg.fusionSourceLevel || 1, peg.infusedRuneId || null, 1);
        }

        if (fusionPegCount <= 0) {
            (this.currentModuleLayout || []).forEach((entry, slotIdx) => {
                const inst = getModuleInstance(entry);
                if (!inst || !inst.pegStates) return;
                Object.entries(inst.pegStates).forEach(([pegIdx, state]) => {
                    if (!state || state.source !== 'fusion' || !state.type) return;
                    if (seenStateKeys.has(`${slotIdx}:${pegIdx}`)) return;
                    addFusion(state.type, state.level || state.fusionSourceLevel || 1, state.infusedRuneId || null, 1);
                });
            });
        }

        if (extraFusion && extraFusion.element) {
            addFusion(extraFusion.element, extraFusion.level || extraFusion.sourceLevel || 1, extraFusion.runeId || null, extraFusion.count || 1);
        }

        const entries = Object.values(byElement)
            .map(item => ({
                ...item,
                runeIds: Array.from(item.runeIds),
            }))
            .sort((a, b) => b.levelTotal - a.levelTotal || a.element.localeCompare(b.element));
        const totalCount = entries.reduce((sum, item) => sum + item.count, 0);
        const totalLevel = entries.reduce((sum, item) => sum + item.levelTotal, 0);
        return { entries, totalCount, totalLevel };
    },

    _moduleEditor_getRunewordHintsForRune(runeId, limit = 3) {
        if (!runeId) return [];
        return (RUNEWORD_DB || [])
            .filter(rw => Array.isArray(rw.pattern) && rw.pattern.includes(runeId))
            .slice(0, limit)
            .map(rw => rw.name || rw.id)
            .filter(Boolean);
    },

    _moduleEditor_describeRuneTargets(targets) {
        if (!Array.isArray(targets) || targets.length <= 0) return '无可注入目标';
        const layout = this.currentModuleLayout || [];
        const groups = new Map();
        for (const peg of targets) {
            const slotIdx = Number.isInteger(peg && peg.moduleSlotIdx) ? peg.moduleSlotIdx : -1;
            const key = slotIdx >= 0 ? String(slotIdx) : 'board';
            if (!groups.has(key)) {
                const moduleId = slotIdx >= 0 ? getModuleIdFromEntry(layout[slotIdx]) : null;
                const def = moduleId ? MODULE_DEFS[moduleId] : null;
                const label = slotIdx >= 0
                    ? `槽位 ${slotIdx + 1}${def ? `「${def.name || moduleId}」` : ''}`
                    : '钉盘';
                groups.set(key, { label, count: 0 });
            }
            groups.get(key).count++;
        }
        const parts = Array.from(groups.values())
            .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
            .map(item => `${item.label} x${item.count}`);
        return parts.slice(0, 3).join('，') + (parts.length > 3 ? `，另 ${parts.length - 3} 处` : '');
    },

    _moduleEditor_buildFusionSummaryHtml(extraFusion = null) {
        const summary = this._moduleEditor_collectFusionSummary(extraFusion);
        if (!summary.entries.length) return '';
        const chips = summary.entries.slice(0, 5).map(item => {
            const label = _getStatLabel(item.element);
            return `<span class="me-fusion-chip">${_escapeHtml(label)} x${item.count} / Lv.${item.levelTotal}</span>`;
        }).join('');
        const more = summary.entries.length > 5
            ? `<span class="me-fusion-chip">+${summary.entries.length - 5}</span>`
            : '';
        return `<div class="me-fusion-summary">
            <span class="me-fusion-label">已融合</span>
            ${chips}${more}
            <span class="me-fusion-note">采集中改变属性钉；词条仍在发射器 3x3 排布中激活</span>
        </div>`;
    },

    _moduleEditor_buildRunePreviewChainHtml(preview, targets) {
        if (!preview) return '';
        const targetCount = Array.isArray(targets) ? targets.length : 0;
        const summary = this._moduleEditor_collectFusionSummary({ ...preview, count: targetCount });
        const elementLabel = _getStatLabel(preview.element);
        const targetDesc = this._moduleEditor_describeRuneTargets(targets);
        const hints = this._moduleEditor_getRunewordHintsForRune(preview.runeId, 3);
        const hintHtml = hints.length
            ? `<div class="is-hint">发射器词条线索：${hints.map(_escapeHtml).join(' / ')}</div>`
            : '<div>该符文暂无直接词条线索，可作为属性层补强。</div>';
        const totalHtml = summary.entries.length
            ? `<div class="is-good">确认后钉板累计：${summary.entries.map(item => `${_escapeHtml(_getStatLabel(item.element))} x${item.count}`).join('，')}</div>`
            : '';
        return `<div class="me-rune-chain">
            <div><strong>${_escapeHtml(preview.name)}</strong> 将注入 ${targetCount}/${preview.count} 颗 ${_escapeHtml(elementLabel)} 钉</div>
            <div class="is-good">作用位置：${_escapeHtml(targetDesc)}。画布紫色圆环为实际落点。</div>
            ${totalHtml}
            ${hintHtml}
        </div>`;
    },

    _moduleEditor_updateRunePickerPreview() {
        const preview = this._moduleEditorRunePreview;
        const backdrop = document.getElementById('me-rune-picker-backdrop');
        if (!backdrop) return;
        backdrop.querySelectorAll('[data-rune-idx]').forEach(btn => {
            const idx = parseInt(btn.dataset.runeIdx, 10);
            btn.classList.toggle('is-selected', !!preview && preview.inventoryIndex === idx);
        });
        const text = backdrop.querySelector('#me-rune-preview-text');
        const confirm = backdrop.querySelector('#me-rune-confirm');
        const chain = backdrop.querySelector('#me-rune-chain-text');
        if (!text || !confirm) return;
        if (!preview) {
            text.textContent = '选择一个符文预览落点。';
            if (chain) chain.innerHTML = '';
            confirm.disabled = true;
            confirm.textContent = '先选择符文';
            return;
        }
        const targets = this._moduleEditor_getRunePreviewTargets(preview);
        const targetDesc = this._moduleEditor_describeRuneTargets(targets);
        text.textContent = `${preview.name} L${preview.level}：作用于 ${targetDesc}，注入 ${targets.length}/${preview.count} 颗 ${preview.element} 钉。`;
        if (chain) chain.innerHTML = this._moduleEditor_buildRunePreviewChainHtml(preview, targets);
        confirm.disabled = targets.length <= 0;
        confirm.textContent = targets.length > 0 ? '确认融合' : '没有可注入钉';
    },

    _moduleEditor_openRunePicker() {
        if (!this._moduleEditorState?.draft) return false;
        if (!Number.isInteger(this._moduleEditorSelectedSlotIdx)) {
            this._moduleEditor_showNotice('请先选择一个钉盘槽位');
            return false;
        }
        this._moduleEditorState.view = 'runes';
        this._moduleEditorSelectedComponentUid = null;
        this._moduleEditorPlacementPreview = null;
        this._moduleEditorRunePreview = null;
        this._moduleEditor_clearNotice();
        this.ui_renderModuleEditorControls();
        return true;
    }
};
