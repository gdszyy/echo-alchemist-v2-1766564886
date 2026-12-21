/**
 * src/ui/rune_launcher.js - 符文发射器界面渲染模块
 * 
 * 职责：符文发射器面板的完整 UI 交互
 * - 符文发射器面板（网格管理）
 * - 符文选择弹出层（从库存选择符文放入网格）
 * - 符文网格更新（词条解析、高亮激活格子）
 * - 符文库存显示（选中状态管理）
 * - 符文合成/重铸操作
 * 
 * 通信方式：通过 bind(this) 组合模式注入到 Game 实例
 * [Task 3.2 说明] 此模块作为实例方法注入 Game 实例，读取 this.xxx 是架构正常用法
 * 
 * @module ui/rune_launcher
 */

import { RUNE_DB, RUNEWORD_DB, STAT_DISPLAY, RARITY_DISPLAY } from '../rune_config.js';
import { isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import {
    MAX_CORE_AXIS_RUNEWORD_LEVEL, parseRuneGrid, calcRuneBaseStats, getRuneId,
    rune_merge, rune_reforge, getNewRunewordsOnPlacement, analyzeRuneGridAxes,
    predictPlacementDetails, findFormableRunewords, findMergeableRuneGroups,
    rune_merge_smart, selectReforgeCandidates, evaluateRuneGridByColumns, calcRuneColumnBonusesForBullet,
} from '../rune_system.js';
import { arrangeRunes, arrangeForRuneword } from './rune_arrangement.js';
import { getOnboardingGateState, isOnboardingActive } from './progressive_disclosure.js';
import { ONBOARDING_COPY } from '../data/progression_manifest.js';
import { onboardingDirector } from '../systems/onboarding_director.js';
import { buildBulletCardModel, renderAttrSvgIcon } from './bullet_card.js';
import { audio } from '../audio.js';
import { showToast } from '../entities.js';
import { showCombatHint } from './formation_hint.js';
import { SKILL_DB, CONFIG, POTION_SPELL_DB, RELIC_DB } from '../config.js'; // [技能系统迭代] 用于符文解锁技能派生 + 技能装配上限 + 贤者药匣炼金强化
import { getRuneIconSrc } from '../bitmap_icons.js'; // [Phase 5A Task 5.A6] 位图符文图标
import { pxIconHtml } from '../pixel/icon_html.js';
import { POTION_FORM_OPTIONS, getPotionFormOption, validatePotionNesting, validatePotionSpellTree } from '../potion_nesting.js';
import { POTION_SPELL_CONTENT_RUNE_COUNT, resolvePotionSpellContent } from '../potion_spell_content.js';
import { openInfoBubble, closeInfoBubble } from './kit/info_bubble.js';

function _ui_gemPips(level) {
    const lv = Math.max(1, Math.floor(Number(level) || 1));
    return lv <= 3 ? '◆'.repeat(lv) : `◆×${lv}`;
}

function _ui_renderPotionStatusRow(previewEl, { sigilClass, statusText, toneColor = '#f0f3f5', badgeLabel = '', detailItems = [], stableNodesHtml = '', game = null }) {
    if (!previewEl) return;
    previewEl.innerHTML = `
        <div class="potion-state-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                <span class="potion-preview-sigil ${sigilClass || ''}" aria-hidden="true"></span>
                <span style="font-size:12px;font-weight:700;color:${toneColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${_ui_escapeHtml(statusText)}</span>
            </div>
            <button type="button" data-potion-preview-info="true" aria-label="查看炼成详情" style="flex:0 0 auto;min-width:24px;min-height:24px;padding:0 5px;background:#1c222e;border:1px solid #4a576c;border-radius:0px;color:#f3dfaa;font-size:12px;font-weight:700;cursor:pointer;">ⓘ</button>
        </div>
        ${stableNodesHtml ? `<div class="potion-node-chain" aria-hidden="true">${stableNodesHtml}</div>` : ''}
    `;
    const infoBtn = previewEl.querySelector('[data-potion-preview-info="true"]');
    if (infoBtn) {
        infoBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openInfoBubble(infoBtn, {
                title: statusText,
                badge: badgeLabel || undefined,
                items: detailItems,
                categoryId: 'potion',
                showCodex: true,
                game,
            });
        });
    }
}
import { getAmmoTokenDataUrl } from '../pixel/ammo_token.js';
import { resumeRuneAnvilForge, openRuneAnvilForge, renderRuneGemPipsHtml, RUNE_RARITY_FRAME_TOKENS } from './rune_anvil_ui.js';
import { getRuneForgeCount, getRuneForgePrice, RUNE_ELEMENTS } from '../combat/rune_forging.js';

/**
 * 构建符文图标 HTML（统一的符文展示辅助函数 — Ver 14.0 彻底去除 "L1"/"Lv.1" 贴字）
 * 生成带黑曜石底、4 档稀有度金属边框、底部 1–3 颗微光宝石点的 .rune-icon-frame 元素 HTML 字符串。
 * @param {object} runeDef - RUNE_DB 中的符文定义对象（包含 icon, rarity 字段）
 * @param {number} runeLevel - 符文等级（1/2/3）
 * @param {string} [extraClass=''] - 额外的 CSS class（如尺寸类）
 * @returns {string} HTML 字符串
 */
function _ui_buildRuneIconHTML(runeDef, runeLevel, extraClass = '') {
    const rarity = (runeDef && runeDef.rarity) ? runeDef.rarity : 'common';
    const icon = renderAttrSvgIcon(runeDef?.element, { size: 22 });
    const lv     = Math.max(1, Math.min(3, Math.floor(Number(runeLevel) || 1)));
    const lvClass = `lv-${lv}`;
    const rarityClass = `rarity-${rarity}`;
    const tok = RUNE_RARITY_FRAME_TOKENS[rarity] || RUNE_RARITY_FRAME_TOKENS.common;
    const runeName = (runeDef && runeDef.name) ? runeDef.name : '符文';
    const borderWidth = rarity === 'legendary' ? 2 : (rarity === 'epic' ? 2 : 1.5);
    const frameStyle = [
        'position:relative',
        'display:inline-flex',
        'align-items:center',
        'justify-content:center',
        `background:${tok.bg}`,
        `border:${borderWidth}px solid ${tok.border}`,
        `box-shadow:inset 0 0 0 1px ${tok.borderInner}`,
        'padding-bottom:6px',
    ].join(';');

    // 位图不可用时回退到同色属性图标。
    const bitmapSrc = runeDef ? getRuneIconSrc(runeDef.id) : null;
    const iconContent = bitmapSrc
        ? `<img src="${bitmapSrc}" alt="${_ui_escapeHtml(runeName)}" style="width:78%;height:78%;object-fit:contain;display:block;margin:auto;" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='inline';"><span style="display:none;">${icon}</span>`
        : icon;
    const gemPips = renderRuneGemPipsHtml(lv, rarity);

    return `<span data-rarity="${rarity}" class="rune-icon-frame ${rarityClass} ${lvClass}${extraClass ? ' ' + extraClass : ''}" style="${frameStyle}" aria-label="${_ui_escapeHtml(runeName)} · ${tok.name} · ${lv}级">${iconContent}${gemPips}</span>`;
}

function _ui_escapeHtml(value) {
    return String(value == null ? '' : value)
        .split('&').join('&amp;')
        .split('<').join('&lt;')
        .split('>').join('&gt;')
        .split('"').join('&quot;');
}

function _ui_getRunewordPreviewLevels(activeLevel) {
    const maxLevel = Math.max(MAX_CORE_AXIS_RUNEWORD_LEVEL, activeLevel);
    return Array.from({ length: maxLevel }, (_, index) => index + 1);
}

function _ui_getRunewordBaseDescription(rw) {
    return rw.effectId === 'focused_fire' ? '<strong>Lv.1 基础效果</strong> ' + rw.effect_desc : rw.effect_desc;
}

function _ui_getStatInfo(key) {
    return STAT_DISPLAY[key] || { name: key, icon: '' };
}

const runeDefinition = entry => RUNE_DB.find(def => def.id === getRuneId(entry));
const runeLevelOf = entry => Math.max(1, Number(entry?.level) || 1);
const gainsWord = prediction => prediction.newRunewords.length || prediction.upgradedRunewords.length;

const COLUMN_LABELS = {
    damageMult: '伤害', shieldIgnore: '破盾', critChanceBonus: '暴击', executePct: '斩杀', fragOnKill: '击杀碎片',
    burnThresholdDelta: '燃点', pierceDecayReduction: '减衰', bounceBonus: '弹跳',
    scatterBonus: '散射', venomDotMult: '毒伤', affinityBonusMult: '增伤',
};

function columnValue(key, value, level = 1) {
    const delta = (key.endsWith('Mult') ? value - 1 : value) * level;
    const sign = delta < 0 ? '' : '+';
    if (key === 'burnThresholdDelta') return delta + '°';
    if (['fragOnKill', 'bounceBonus', 'scatterBonus'].includes(key)) return sign + delta;
    return sign + Math.round(delta * 100) + '%';
}

function columnEffectText(def, level) {
    const describe = effect => Object.entries(effect).map(([key, value]) =>
        COLUMN_LABELS[key] + columnValue(key, value, level)).join('、');
    return describe(def.columnEffect.universal) + ' · ' + _ui_getStatInfo(def.element).name
        + '共鸣 ' + describe(def.columnEffect.affinity);
}

// The five short tabs are visual filters, not new rune types. Wind uses the storm recipe.
const RUNE_FILTER_NAMES = { pyro: '炎', cryo: '冰', lightning: '电', venom: '毒', wind: '风' };
const WIND_RUNES = new Set(RUNEWORD_DB.find(word => word.effectId === 'wind_unlock')?.pattern);

function mountColumnBoard(grid) {
    if (!grid?.parentElement || grid.parentElement.classList.contains('rune-column-board')) return;
    const board = document.createElement('div');
    board.className = 'rune-column-board';
    board.innerHTML = `
        <div class="rune-column-heads" aria-label="按列生效的弹药加成"></div>
        <div class="rune-board-foot"><div class="rune-cross-combos" aria-live="polite"></div></div>`;
    const matrix = grid.parentElement;
    grid.before(board);
    board.lastElementChild.before(grid);
    const actions = matrix.querySelector('.rune-grid-actions');
    if (actions) {
        const clear = actions.querySelector('button');
        clear.textContent = '全卸';
        actions.append(clear);
        board.lastElementChild.append(actions);
    }
    // Keep DOM focus order consistent with the visible order, even after a tab change.
    const vault = matrix.parentElement.querySelector('.rune-vault');
    if (vault) matrix.after(vault);
}

function columnAmmo(game) {
    const ammo = game.ammoQueue?.length ? game.ammoQueue
        : game._chargedAmmoQueue?.length ? game._chargedAmmoQueue : game.workshopRun?.baseMagazine || [];
    // Firing shifts the queue, not the column bound when the magazine was issued.
    const slots = new Map();
    ammo.forEach((recipe, index) => {
        if (!recipe || recipe._isMirrorPhantom) return;
        const slot = Number.isInteger(recipe.slotIndex) ? recipe.slotIndex : index;
        slots.set(slot, recipe);
    });
    return slots;
}

function needsColumnGuide(game) {
    return isOnboardingActive(game) && game.onboardingRun.r3GiftClaimed && !game.onboardingRun.r3RuneCol1Matched;
}

function showColumnGuide(game) {
    if (!needsColumnGuide(game)) return;
    const preview = document.getElementById('rune-inline-preview');
    if (!preview) return;
    const id = 'r3_rune_col1';
    if (onboardingDirector.mount(game)?.showRibbon({ id, text: ONBOARDING_COPY.r3_rune_col1 })) {
        preview.after(document.querySelector('[data-onboard-id="r3_rune_col1"]'));
    }
}

function renderColumnBoard(game) {
    const { columns, crossCombos } = evaluateRuneGridByColumns(game.runeGrid);
    const grid = document.getElementById('rune-grid-container');
    if (!grid?.parentElement) return crossCombos;
    mountColumnBoard(grid);
    const board = grid.parentElement;
    const slots = columnAmmo(game);
    const synergies = [];
    board.querySelector('.rune-column-heads').innerHTML = columns.map(({ slotIndex, runes }) => {
        const recipe = slots.get(slotIndex);
        const bonus = calcRuneColumnBonusesForBullet(game.runeGrid, slotIndex, recipe);
        const attrs = RUNE_ELEMENTS.filter(key => recipe?.[key] > 0).sort((a, b) => recipe[b] - recipe[a]);
        const primary = attrs[0];
        const preview = primary ? _ui_getStatInfo(primary).name + ' ' + recipe[primary]
            : recipe ? '伤害 ' + Math.floor(recipe.damage || 0) : '空弹槽';
        const model = recipe && buildBulletCardModel(recipe, slotIndex, { round: game.round });
        const token = recipe && getAmmoTokenDataUrl(recipe, 48);
        const orb = token ? `<img src="${token}" alt="" width="36" height="36">` : '';
        const universal = new Set(runes.flatMap(rune => Object.keys(rune.columnEffect.universal)));
        const effects = [...universal].map(key => COLUMN_LABELS[key] + columnValue(key, bonus[key]));
        const matches = new Set(bonus.activeBadges.filter(badge => badge.matched).map(badge => badge.element));
        const resonance = [...matches].map(key => _ui_getStatInfo(key).name + '共鸣');
        const name = model?.shapeLabel || '空弹槽';
        const detail = [name, preview, ...runes.map(rune => columnEffectText(rune, rune.level))].join('；');
        const summary = [...resonance, ...effects].join(' ');
        if (summary) synergies.push(`列${slotIndex + 1} ${summary}`);
        return `<div class="rune-column" data-slot="${slotIndex}" data-resonant="${bonus.affinityMatched}"
            title="${_ui_escapeHtml(detail)}" aria-label="${slotIndex + 1} 号弹，${_ui_escapeHtml(detail)}">
            <span class="rune-ammo-orb">${orb}<b>${slotIndex + 1}</b></span>
            <span class="rune-ammo-caption"><strong>${_ui_escapeHtml(name)}</strong>
            <span>ATK ${model?.dmg ?? '—'}</span></span>
        </div>`;
    }).join('');
    const combos = crossCombos.map(word => word.name + (word.level > 1 ? ' ×' + word.level : ''));
    synergies.push('十字：' + (combos.join(' / ') || '未激活'));
    board.querySelector('.rune-cross-combos').textContent = synergies.join(' · ');
    return crossCombos;
}

function predictSwap(grid, from, to, before) {
    // 交换会同时改变两格，不能把原格的符文当成第二枚材料。
    const next = grid.slice();
    [next[from], next[to]] = [next[to], next[from]];
    const after = parseRuneGrid(next, RUNEWORD_DB).activatedRunewords;
    const level = (words, id) => words.find(word => word.id === id)?.level || 0;
    return {
        newRunewords: after.filter(word => !level(before, word.id)),
        upgradedRunewords: after.filter(word => level(before, word.id) && word.level > level(before, word.id)),
        lostRunewords: before.filter(word => word.level > level(after, word.id)),
    };
}

function renderConduits(container, axes, grid, crossCombos) {
    if (!container) return;
    const point = cell => [10 + cell % 3 * 20, 10 + Math.floor(cell / 3) * 20];
    const wire = (cells, status) => {
        const [x1, y1] = point(cells[0]);
        const [x2, y2] = point(cells.at(-1));
        return `<line data-axis="${status}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    };
    const paths = axes.filter(axis => axis.status === 'almost').map(axis => wire(axis.cells, axis.status));
    // The same paths that light a word also light the wires, including rows 1 and 3.
    for (const cells of crossCombos.flatMap(word => word.paths)) {
        paths.push(wire(cells, 'active'));
    }
    for (let col = 0; col < 3; col++) {
        const filled = [col, col + 3, col + 6].filter(i => grid[i]);
        if (filled.length > 1) paths.push(wire(filled, 'column'));
    }
    container.innerHTML = `<svg viewBox="0 0 60 60" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>`;
}

function readRuneDrag(e) {
    try {
        const data = JSON.parse(e.dataTransfer?.getData('text/plain') || 'null');
        return Number.isInteger(data?.index) && data.index >= 0 ? data : null;
    } catch {
        return null;
    }
}

function runeButton(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    return button;
}

// PC 侧栏直接挂载，不经过移动端开窗流程。只同步视图，不触发暂停、解锁或保存。
if (typeof IntersectionObserver !== 'undefined' && typeof document !== 'undefined') {
    const panel = document.getElementById('phase-rune-launcher');
    if (panel) {
        const chamber = document.getElementById('current-ammo-render');
        const ammoChanges = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
            if (window.game && document.body.classList.contains('pc-mode')) window.game._ui_renderRuneColumns();
        });
        new IntersectionObserver(([entry]) => {
            ammoChanges?.disconnect();
            const game = window.game;
            if (!entry.isIntersecting || !game || !document.body.classList.contains('pc-mode')) return;
            if (chamber) ammoChanges?.observe(chamber, { childList: true });
        if (!panel.classList.contains('is-anvil-config')) game._ui_applyRuneLauncherSemantics(panel, true);
        game._ui_renderRuneWorkbench();
        }).observe(panel);
    }
}

/**
 * 符文发射器 UI 方法集合
 * 通过 bind(this) 组合模式作为实例方法注入到 Game 实例
 */
export const rune_launcher_system = {


    // ==================== 符文发射器 UI ====================

    _ui_getDialogFocusable(container) {
        if (!container || typeof container.querySelectorAll !== 'function') return [];
        const selector = [
            'button:not([disabled])',
            '[href]',
            'input:not([disabled])',
            'select:not([disabled])',
            'textarea:not([disabled])',
            '[tabindex]:not([tabindex="-1"])',
        ].join(',');
        return Array.from(container.querySelectorAll(selector)).filter(el => (
            !el.disabled
            && el.getAttribute?.('aria-hidden') !== 'true'
            && !el.closest?.('.hidden')
        ));
    },

    _ui_trapDialogFocus(container, event) {
        if (!event || event.key !== 'Tab') return false;
        const focusable = this._ui_getDialogFocusable(container);
        if (focusable.length <= 0) {
            event.preventDefault();
            container?.focus?.();
            return true;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !container.contains(active))) {
            event.preventDefault();
            last.focus();
            return true;
        }
        if (!event.shiftKey && (active === last || !container.contains(active))) {
            event.preventDefault();
            first.focus();
            return true;
        }
        return false;
    },

    _ui_focusFirstDialogControl(container) {
        const first = this._ui_getDialogFocusable(container)[0];
        (first || container)?.focus?.();
    },

    _ui_releaseRuneLauncherPauseLease() {
        const token = this._runeLauncherPauseToken;
        this._runeLauncherPauseToken = null;
        if (token == null || typeof this.sys_releasePauseLease !== 'function') return false;
        return this.sys_releasePauseLease(token) === true;
    },

    _ui_restoreRuneLauncherFocus(returnFocus, panel, options = {}) {
        if (options.restoreFocus === false || returnFocus?.isConnected === false) return false;
        if (options.returnPhase && this.phase !== options.returnPhase) return false;
        if (!options.allowVisibleLauncher && typeof this._isRuneLauncherOpen === 'function'
            && this._isRuneLauncherOpen()) {
            return false;
        }
        if (this._runShopSession?.active || this._relicOverlaySession?.active || this._moduleEditorActive) {
            return false;
        }
        const active = document.activeElement;
        if (active && active !== document.body && !panel?.contains?.(active)) return false;
        returnFocus?.focus?.();
        return true;
    },

    _ui_applyRuneLauncherSemantics(panel, isPCMode) {
        if (!panel) return;
        panel.setAttribute('aria-label', '炼金台与符文配置');
        panel.setAttribute('aria-hidden', 'false');
        panel.tabIndex = -1;
        if (isPCMode) {
            panel.setAttribute('role', 'region');
            panel.removeAttribute('aria-modal');
            return;
        }
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
    },

    /**
     * 打开符文发射器面板
     */
    ui_openRuneLauncher({ fromAnvil = false } = {}) {
        if (getOnboardingGateState(this, 'rune_launcher') !== 'unlocked') return false;
        const panel = document.getElementById('phase-rune-launcher');
        panel?.querySelector?.('.rune-launcher-close-btn')?.classList?.add('alch-btn');
        if (fromAnvil && panel) {
            // The anvil owns the pause lease and restores the original panel on return.
            this.ui_switchRuneTab('launcher');
            this.ui_updateRuneGrid({ announceUnlocks: false });
            showColumnGuide(this);
            this._ui_focusFirstDialogControl(panel);
            return;
        }
        const isPCMode = document.body.classList.contains('pc-mode')
            || (typeof window !== 'undefined' && window.innerWidth > 1024);
        const launcherWasOpen = typeof this._isRuneLauncherOpen === 'function'
            ? this._isRuneLauncherOpen()
            : !!(panel && panel.style.display !== 'none');
        if (panel && !isPCMode && (!launcherWasOpen || !panel.contains(document.activeElement))) {
            this._runeLauncherReturnFocus = panel.contains(document.activeElement)
                ? null
                : document.activeElement;
            this._runeLauncherReturnPhase = this.phase;
        }
        if (isPCMode) {
            this._ui_releaseRuneLauncherPauseLease();
        } else if (panel && this._runeLauncherPauseToken == null && typeof this.sys_acquirePauseLease === 'function') {
            const token = this.sys_acquirePauseLease('rune_launcher');
            if (token != null) this._runeLauncherPauseToken = token;
        }
        // [DEBUG-LOG] 每次点击时记录 phase-rune-launcher 面板的完整状态快照
        {
            const _rect = panel ? panel.getBoundingClientRect() : null;
            const _cs   = panel ? window.getComputedStyle(panel) : null;
            console.group('[ui_openRuneLauncher] ▶ 符文发射器打开 — 状态快照');
            console.log('  game.phase         =', this.phase);
            console.log('  isPCMode           =', isPCMode);
            console.log('  panel 存在         =', !!panel);
            if (panel) {
                console.log('  panel.style.display=', panel.style.display);
                console.log('  computed display   =', _cs.display);
                console.log('  computed visibility=', _cs.visibility);
                console.log('  computed opacity   =', _cs.opacity);
                console.log('  computed z-index   =', _cs.zIndex);
                console.log('  classList          =', [...panel.classList].join(' '));
                console.log('  dataset            =', JSON.stringify(panel.dataset));
                console.log('  BoundingRect       =', _rect
                    ? `top:${_rect.top.toFixed(1)} left:${_rect.left.toFixed(1)} width:${_rect.width.toFixed(1)} height:${_rect.height.toFixed(1)}`
                    : 'N/A');
                console.log('  parentElement      =', panel.parentElement ? panel.parentElement.id || panel.parentElement.tagName : 'null');
            }
            console.log('  调用栈             =', new Error().stack.split('\n').slice(1, 4).join(' | '));
            console.groupEnd();
        }

        if (panel) {
            this._ui_applyRuneLauncherSemantics(panel, isPCMode);
            const closeButton = panel.querySelector('.rune-launcher-close-btn');
            closeButton?.setAttribute('aria-label', '关闭炼金台');
            panel._runeLauncherDialogOwner = this;
            if (!panel._runeLauncherDialogBound) {
                panel.addEventListener('keydown', event => {
                    const owner = panel._runeLauncherDialogOwner;
                    if (!owner) return;
                    if (document.body.classList.contains('pc-mode') || window.innerWidth > 1024) return;
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        const picker = document.getElementById('rune-picker-overlay');
                        if (picker && !picker.classList.contains('hidden')) owner.ui_closeRunePicker();
                        else owner.ui_closeRuneLauncher();
                        return;
                    }
                    owner._ui_trapDialogFocus(panel, event);
                });
                panel._runeLauncherDialogBound = true;
            }
            if (!panel._runeLauncherViewportBound
                && typeof window !== 'undefined'
                && typeof window.addEventListener === 'function') {
                window.addEventListener('resize', () => {
                    const owner = panel._runeLauncherDialogOwner;
                    // 与 ui_updatePCLayout() 使用同一断点，避免依赖 resize 监听器的注册顺序。
                    const nowPCMode = window.innerWidth > 1024;
                    if (!owner) return;
                    if (!nowPCMode) {
                        if (panel.getAttribute('role') === 'region') {
                            panel.style.display = 'none';
                            panel.setAttribute('aria-hidden', 'true');
                        }
                        return;
                    }
                    const returnFocus = owner._runeLauncherReturnFocus;
                    const returnPhase = owner._runeLauncherReturnPhase;
                    owner._runeLauncherReturnFocus = null;
                    owner._runeLauncherReturnPhase = null;
                    owner._ui_releaseRuneLauncherPauseLease();
                    owner._ui_applyRuneLauncherSemantics(panel, true);
                    owner._ui_restoreRuneLauncherFocus(returnFocus, panel, {
                        returnPhase,
                        allowVisibleLauncher: true,
                    });
                }, { passive: true });
                panel._runeLauncherViewportBound = true;
            }
            if (isPCMode) {
                // PC 模式：面板已常驻在右侧边栏，不需要修改 display
                // 仅刷新内容即可
            } else {
                // 移动端模式：弹出全屏覆盖层
                panel.style.display = 'flex';
                // [BUGFIX] ui_updateUI 在隐藏所有 .ui-overlay 时会将 pointer-events 设为 none（内联样式）。
                // 打开面板时必须显式恢复为 auto，否则面板内所有按钮和 Tab 均无法点击。
                panel.style.pointerEvents = 'auto';
                // [BUGFIX 第二道防线] 在面板上拦截 touchmove 事件，防止触摸滑动穿透到底层 Canvas。
                // 在冒泡阶段截断，既让选项先识别 touchmove 取消，也不让事件穿透到 window/Canvas。
                // 仅在首次打开时绑定一次（通过 dataset 标记防止重复绑定）。
                if (!panel._touchMoveGuardBound) {
                    panel.addEventListener('touchmove', (e) => {
                        // 允许面板内部的滚动容器正常滚动（overflow-y: auto 的元素）
                        // 但阻止事件冒泡到 window，防止被 canvas 的 touchmove 处理器捕获
                        e.stopPropagation();
                    }, { passive: true });
                    panel._touchMoveGuardBound = true;
                }
            }
        }
        // [BUGFIX] 符文发射器面板打开时，临时隐藏教程卡片和遮罩层，防止其以 z-index:9000+ 遮挡面板内的 Tab 按钮
        // 关闭面板时（ui_closeRuneLauncher）会恢复显示
        if (this._tutorialActive) {
            const tutCard = document.getElementById('tutorial-card');
            if (tutCard) tutCard.style.display = 'none';
            const tutOverlay = document.getElementById('tutorial-overlay');
            if (tutOverlay) tutOverlay.style.display = 'none';
            const tutHighlight = document.getElementById('tutorial-highlight');
            if (tutHighlight) tutHighlight.style.display = 'none';
        }
        // [BUGFIX] 确保 picker 蒙层在打开时是关闭状态（防止上次残留）
        const pickerOverlay = document.getElementById('rune-picker-overlay');
        if (pickerOverlay) pickerOverlay.classList.add('hidden');
        // [BUGFIX] 每次打开发射器时重置到「发射器」Tab，防止上次切换到「词条图鉴」Tab 后
        // #rune-launcher-content 仍带有 hidden 类，导致 3x3 Grid 不可见
        this.ui_switchRuneTab('launcher');
        // 初始化发射器内符文碎片计数显示
        this._ui_updateLauncherShardCount();
        if (typeof this.ui_updatePotionAlchemyPanel === 'function') this.ui_updatePotionAlchemyPanel();
        this.ui_initRuneGrid();
        this.ui_updateRuneGrid();
        showColumnGuide(this);
        // 关闭气泡提示（玩家已进入发射器）
        this._ui_hideRunewordBubble();
        if (panel && !isPCMode) this._ui_focusFirstDialogControl(panel);
        // 首次打开时显示内部引导教学（移动端不影响 PC 端常驻）
        // [ARCHIVED] 教程功能暂时禁用，如需恢复请取消下方注释
        // if (!isPCMode && this.saveData && !this.saveData.runeLauncherTourDone) {
        //     setTimeout(() => this.ui_showRuneLauncherTour(), 400);
        // }
    },


    /**
     * [Ver 14.0] 一键唤起暗黑炼金「符文锻铁台」（L4 z-index: 3350 无损覆层）
     */
    ui_openRuneAnvilForge(options = {}) {
        return openRuneAnvilForge(this, {
            ...options,
            onComplete: (output) => {
                this._ui_updateLauncherShardCount();
                this.ui_updateRuneGrid({ announceUnlocks: false });
                if (typeof options.onComplete === 'function') options.onComplete(output);
            },
            onCancel: () => {
                this._ui_updateLauncherShardCount();
                if (typeof options.onCancel === 'function') options.onCancel();
            },
        });
    },

    /**
     * 更新法阵页的锻铁台可用碎片与起炉状态。
     * @private
     */
    _ui_ensureRuneAnvilEntryBtn() {
        if (typeof document === 'undefined') return;
        const header = document.querySelector?.('#phase-rune-launcher .rune-workbench-head');
        const codex = header?.querySelector?.('#alchemy-transcendent-codex-btn');
        const codexBar = document.getElementById('rune-codex-panel')?.firstElementChild;
        if (codex && codexBar) {
            codex.textContent = '超凡图鉴';
            codexBar.prepend(codex);
        }
        if (header && !document.getElementById('rune-vault-anvil')) {
            const jump = document.createElement('button');
            jump.type = 'button';
            jump.id = 'rune-vault-anvil';
            jump.className = 'alch-btn';
            jump.textContent = '前往铁砧';
            jump.title = '前往铁砧打造';
            jump.onclick = () => this.ui_openRuneAnvilForge();
            header.appendChild(jump);
        }
        const runFrags = Math.max(0, Math.floor(Number(this.runFragments) || 0));
        const forgePrice = getRuneForgePrice(getRuneForgeCount(this));
        const metaEl = document.getElementById('rune-anvil-entry-meta');
        const btnEl = document.getElementById('rune-anvil-entry-btn');
        if (metaEl) {
            const ready = runFrags >= forgePrice;
            metaEl.textContent = ready
                ? `局内碎片 ${runFrags} · 起炉 ${forgePrice} ›`
                : `局内碎片 ${runFrags} / ${forgePrice}`;
        }
        if (btnEl) {
            btnEl.dataset.ready = String(runFrags >= forgePrice);
        }
    },

    /**
     * 更新符文发射器面板顶部的符文碎片计数显示（局内优先主显局内碎片，局外主显局外符文碎片）
     * @private
     */
    _ui_updateLauncherShardCount() {
        this._ui_ensureRuneAnvilEntryBtn();
        const el = document.getElementById('launcher-shard-count');
        if (el) {
            const inWorkshop = Boolean(this._onRuneLauncherClosedRestoreWorkshop || this.workshopRun?.baseMagazine?.length);
            const isInRun = this.phase !== 'gameover' && (inWorkshop
                || document.getElementById('rune-anvil-forge-overlay')
                || (this.phase && !['meta', 'menu', 'title'].includes(this.phase)));
            const metaFragments = (typeof this.meta_getResourceCount === 'function')
                ? this.meta_getResourceCount('rune_fragments')
                : (this.saveData && this.saveData.runeFragments ? this.saveData.runeFragments : 0);
            const runFragments = Math.max(0, Math.floor(Number(this.runFragments) || 0));
            const shown = isInRun ? runFragments : metaFragments;
            el.textContent = shown.toLocaleString();
            const display = document.getElementById('launcher-shard-display');
            if (display) {
                let scopeLabel = document.getElementById('launcher-shard-scope-label');
                if (!scopeLabel) {
                    scopeLabel = document.createElement('span');
                    scopeLabel.id = 'launcher-shard-scope-label';
                    scopeLabel.className = 'text-[10px] text-purple-200/70 ml-1 whitespace-nowrap';
                    display.appendChild(scopeLabel);
                }
                if (isInRun) {
                    scopeLabel.textContent = '局内碎片';
                    display.setAttribute('aria-label', `局内碎片（仅本局），当前 ${runFragments}，可用于符文锻铁台与商摊`);
                    display.title = `局内碎片（仅本局）：${runFragments} · 局外符文碎片：${metaFragments}`;
                } else {
                    scopeLabel.textContent = '局外符文碎片';
                    display.setAttribute('aria-label', `局外符文碎片，跨局保留，当前 ${metaFragments}`);
                    display.title = '局外符文碎片：跨局保留，可用于永久成长';
                }
            }
        }
    },


    /**
     * 关闭符文发射器面板
     */
    ui_closeRuneLauncher(options = {}) {
        // [DEBUG-LOG] 记录关闭时的调用栈
        console.log('[ui_closeRuneLauncher] 关闭符文发射器，调用栈:', new Error().stack);
        if (typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt(
                options.interruptContext || 'close_launcher',
                { confirm: options.force !== true }
            ) && options.force !== true) {
            return false;
        }
        if (document.querySelector?.('[data-onboard-id="r3_rune_col1"]')) onboardingDirector.dismissActive();
        // [BUGFIX] 关闭时先清理内部蒙层和教学层，防止残留
        const pickerOverlay = document.getElementById('rune-picker-overlay');
        if (pickerOverlay && !pickerOverlay.classList.contains('hidden')) {
            this.ui_closeRunePicker({ restoreFocus: false });
        }
        const tourOverlay = document.getElementById('rune-launcher-tour-overlay');
        if (tourOverlay) {
            tourOverlay.remove();
            // [BUGFIX] 教学期间临时将 panel.overflow 设为 hidden，关闭时需恢复，防止用户未完成教学直接关闭面板时溢出效果残留
            const panel2 = document.getElementById('phase-rune-launcher');
            if (panel2) panel2.style.overflow = '';
        }
        this._pendingRuneGridIndex = null;
        this._pendingPlacementRuneIdx = null;
        this._selectedGridCellIdx = null;
        this._targetCellForHighlight = null;
        const drawer = document.getElementById('rune-reforge-drawer');
        if (drawer) drawer.open = false;
        if (resumeRuneAnvilForge(this)) return true;
        // [BUGFIX] 关闭符文发射器面板时，恢复教程卡片和遮罩层的显示（与 ui_openRuneLauncher 中的隐藏操作对应）
        if (this._tutorialActive) {
            const tutCard = document.getElementById('tutorial-card');
            if (tutCard) tutCard.style.display = 'block';
            const tutOverlay = document.getElementById('tutorial-overlay');
            if (tutOverlay) tutOverlay.style.display = 'block';
            // 高亮框的显示状态由 _tutorial_updateHighlight 控制，此处不强制恢复，避免覆盖 noOverlay 步骤的隐藏逻辑
        }
        const panel = document.getElementById('phase-rune-launcher');
        if (panel) {
            const isPCMode = document.body.classList.contains('pc-mode')
                || (typeof window !== 'undefined' && window.innerWidth > 1024);
            if (!isPCMode) {
                // 移动端模式：隐藏全屏覆盖层
                panel.style.display = 'none';
                panel.setAttribute('aria-hidden', 'true');
            } else {
                this._ui_applyRuneLauncherSemantics(panel, true);
            }
            // PC 模式：面板常驻在右侧边栏，不隐藏
        }
        if (typeof this._onRuneLauncherClosedRestoreWorkshop === 'function') {
            const restoreWorkshop = this._onRuneLauncherClosedRestoreWorkshop;
            this._onRuneLauncherClosedRestoreWorkshop = null;
            try { restoreWorkshop(); } catch (_) {}
        }
        const returnFocus = this._runeLauncherReturnFocus;
        const returnPhase = this._runeLauncherReturnPhase;
        this._runeLauncherReturnFocus = null;
        this._runeLauncherReturnPhase = null;
        this._ui_releaseRuneLauncherPauseLease();
        this._ui_restoreRuneLauncherFocus(returnFocus, panel, {
            restoreFocus: options.restoreFocus,
            returnPhase,
        });
        return true;
    },


    /**
     * 关闭符文选择弹出层
     */
    ui_closeRunePicker(options = {}) {
        const overlay = document.getElementById('rune-picker-overlay');
        if (overlay) {
            overlay.classList.add('hidden');
            overlay.setAttribute('aria-hidden', 'true');
        }
        this._pendingRuneGridIndex = null;
        const returnFocus = this._runePickerReturnFocus;
        this._runePickerReturnFocus = null;
        if (options.restoreFocus !== false && returnFocus?.isConnected !== false) returnFocus?.focus?.();
    },


    /**
     * Commit a successful rune loadout mutation, refresh derived grid state,
     * then persist through the normal safe-point save path.
     * @private
     */
    _ui_commitRuneLoadoutChange(commit, { requireSave = false } = {}) {
        const previous = needsColumnGuide(this) ? this.runeGrid.slice() : null;
        const runeLoadoutBefore = this.phase === 'combat'
            ? JSON.stringify([this.runeGrid, this.runeInventory])
            : undefined;
        const rollback = requireSave && {
            runeInventory: this.runeInventory.slice(),
            runeGrid: this.runeGrid.slice(),
            equippedSkillIds: this.equippedSkillIds,
            _seenSkillIds: this._seenSkillIds,
            _selectedRuneIndices: this._selectedRuneIndices,
            _pendingPlacementRuneIdx: this._pendingPlacementRuneIdx,
            _selectedGridCellIdx: this._selectedGridCellIdx,
            _targetCellForHighlight: this._targetCellForHighlight,
        };
        try {
            if (commit() !== true) return false;
        } catch (error) {
            if (rollback) Object.assign(this, rollback);
            console.error('[RuneLauncher] 符文装配变更失败:', error);
            return false;
        }
        // 装配后仓库索引可能已变化，不让下一次重铸沿用旧选择。
        this._selectedRuneIndices = new Set();
        this._pendingPlacementRuneIdx = null;
        this._selectedGridCellIdx = null;
        this._targetCellForHighlight = null;
        this._ui_updateRuneInlinePreview?.(null);
        try {
            this.ui_updateRuneGrid({ recordDiscovery: !requireSave, announceUnlocks: !requireSave });
        } catch (error) {
            console.error('[RuneLauncher] 符文装配界面刷新失败:', error);
        }
        // Compare only newly occupied cells. An existing resonance elsewhere is not a placement.
        const placements = [];
        if (previous) {
            const ammo = columnAmmo(this);
            this.runeGrid.forEach((rune, cell) => {
                if (!rune || rune === previous[cell]) return;
                const colIndex = cell % 3;
                const bonus = calcRuneColumnBonusesForBullet(this.runeGrid, colIndex, ammo.get(colIndex));
                const affinityMatched = bonus.activeBadges.some(b => b.cellIndex === cell && b.matched);
                placements.push({ colIndex, affinityMatched });
            });
        }
        const matched = placements.some(p => p.colIndex === 0 && p.affinityMatched);
        if (matched) this.onboardingRun.r3RuneCol1Matched = true;
        let saved = false;
        try {
            saved = this.sys_saveRunState?.({ runeLoadoutBefore }) === true;
        } catch (error) {
            console.error('[RuneLauncher] 符文装配存档失败:', error);
        }
        if (matched && !saved) this.onboardingRun.r3RuneCol1Matched = false;
        if (saved) {
            for (const placement of placements) onboardingDirector.notifyRuneSlotted(this, placement);
            // A deferred gift can still be equipped in R4, beyond the director's R3 callback.
            if (matched && globalThis.document?.querySelector?.('[data-onboard-id="r3_rune_col1"]')) {
                onboardingDirector.dismissActive();
            }
        }
        if (requireSave && !saved) {
            Object.assign(this, rollback);
            this.ui_updateRuneGrid({ announceUnlocks: false, recordDiscovery: false });
            return false;
        }
        if (requireSave) this._ui_recordRuneDiscoveries(this._activeRunewordIds || []);
        return true;
    },

    /**
     * ui_clearRuneGrid - 一键卸下 3×3 符文盘上所有已镶嵌的符文，全部退回库存
     */
    ui_clearRuneGrid() {
        if (!Array.isArray(this.runeGrid)) return false;
        const removed = [];
        for (let i = 0; i < 9; i++) {
            if (this.runeGrid[i]) {
                removed.push(this.runeGrid[i]);
            }
        }
        if (removed.length === 0) return false;
        return this._ui_commitRuneLoadoutChange(() => {
            for (let i = 0; i < 9; i++) {
                if (this.runeGrid[i]) {
                    this.runeInventory.push(this.runeGrid[i]);
                    this.runeGrid[i] = null;
                }
            }
            this._pendingPlacementRuneIdx = null;
            this._selectedGridCellIdx = null;
            return true;
        }, { requireSave: true });
    },

    /**
     * _ui_updateRuneInlinePreview - 立即刷新符文配置面板内联预览条 (#rune-inline-preview)
     */
    _ui_updateRuneInlinePreview(rune, hintText = '') {
        const previewEl = document.getElementById('rune-inline-preview');
        if (!previewEl) return;
        const runeId = getRuneId(rune);
        const def = runeId ? RUNE_DB.find(r => r.id === runeId) : null;
        if (!def) {
            previewEl.innerHTML = `<span class="rune-preview-empty">${hintText || '选符文后点槽位装入，再点已选槽位卸下'}</span>`;
            previewEl.dataset.hasRune = '0';
            return;
        }
        const lv = (typeof rune === 'object' && rune.level) ? Math.max(1, rune.level) : 1;

        previewEl.dataset.hasRune = '1';
        previewEl.innerHTML = `
            <span class="rune-preview-icon">${renderAttrSvgIcon(def.element, { size: 18 })}</span>
            <span class="rune-preview-body">
                <strong class="rune-preview-name">${def.name} <em>Lv.${lv}</em></strong>
                <small class="rune-preview-meta">${columnEffectText(def, lv)}${hintText ? ` · ${hintText}` : ''}</small>
            </span>
        `;
    },

    _ui_unequipCell(index) {
        const rune = this.runeGrid[index];
        if (!rune) return false;
        return this._ui_commitRuneLoadoutChange(() => {
            this.runeInventory.push(rune);
            this.runeGrid[index] = null;
            return true;
        });
    },

    _ui_placeRune(index, source, from) {
        const fromGrid = source === 'grid';
        const rune = (fromGrid ? this.runeGrid : this.runeInventory)[from];
        if (!rune || (fromGrid && from === index)) return;
        const changed = this._ui_commitRuneLoadoutChange(() => {
            const displaced = this.runeGrid[index];
            if (fromGrid) {
                this.runeGrid[from] = displaced || null;
            } else {
                this.runeInventory.splice(from, 1);
                if (displaced) this.runeInventory.push(displaced);
            }
            this.runeGrid[index] = rune;
            return true;
        });
        if (changed) {
            this._ui_updateRuneInlinePreview(rune, `已装入第 ${index + 1} 格`);
            audio.playTone(600, 'sine', 0.1, 0.2);
        }
    },

    _ui_selectRuneCell(i) {
        if (this._pendingPlacementRuneIdx != null) {
            return this._ui_placeRune(i, 'inventory', this._pendingPlacementRuneIdx);
        }
        if (this._selectedGridCellIdx === i) return this._ui_unequipCell(i);
        if (this._selectedGridCellIdx != null) {
            return this._ui_placeRune(i, 'grid', this._selectedGridCellIdx);
        }
        const drawer = document.getElementById('rune-reforge-drawer');
        if (drawer?.open) drawer.open = false;
        this._targetCellForHighlight = null;
        if (this.runeGrid[i]) {
            this._selectedGridCellIdx = i;
        } else {
            this._targetCellForHighlight = i;
            this._runeInventoryFilter = 'all';
            this._ui_updateRuneInlinePreview(null, `选择仓库符文装入第 ${i + 1} 格，金框可激活或升级词条`);
        }
        this._ui_drawRuneMatrix();
        this._ui_renderLauncherInventory();
        if (!this.runeGrid[i]) {
            const vault = document.getElementById('rune-inventory-container');
            vault?.focus({ preventScroll: true });
            vault?.scrollIntoView({ block: 'nearest' });
        }
    },

    ui_initRuneGrid() {
        const container = document.getElementById('rune-grid-container');
        if (!container) return;
        const tabs = document.querySelector?.('#phase-rune-launcher .rune-workbench-tabs');
        if (tabs) {
            tabs.onkeydown = event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                const visible = [...tabs.querySelectorAll('[role="tab"]')].filter(tab => tab.offsetWidth);
                const current = visible.indexOf(event.target);
                if (current < 0) return;
                event.preventDefault();
                const step = event.key === 'ArrowRight' ? 1 : -1;
                let target = (current + step + visible.length) % visible.length;
                if (event.key === 'Home') target = 0;
                if (event.key === 'End') target = visible.length - 1;
                visible[target].focus();
                visible[target].click();
            };
        }
        container.innerHTML = '';
        container.insertAdjacentHTML?.('afterbegin', '<div id="rune-conduits" aria-hidden="true"></div>');
        for (let i = 0; i < 9; i++) {
            const cell = document.createElement('div');
            cell.id = `rune-cell-${i}`;
            cell.dataset.index = i;
            cell.dataset.state = 'idle';
            cell.setAttribute('role', 'button');
            cell.setAttribute('aria-label', `符文配置格 ${i + 1}`);
            cell.tabIndex = 0;
            cell.className = 'rune-grid-cell';
            cell.addEventListener('click', () => this._ui_selectRuneCell(i));
            cell.addEventListener('dblclick', () => this._ui_unequipCell(i));
            cell.addEventListener('contextmenu', e => {
                e.preventDefault();
                this._ui_unequipCell(i);
            });
            cell.addEventListener('keydown', e => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                if (e.shiftKey && !this.runeGrid[i]) this.ui_openRunePicker(i);
                else this._ui_selectRuneCell(i);
            });
            cell.addEventListener('dragstart', e => {
                if (!this.runeGrid[i]) return e.preventDefault();
                e.dataTransfer?.setData('text/plain', JSON.stringify({ source: 'grid', index: i }));
                cell.classList.add('rune-cell-dragging');
            });
            cell.addEventListener('dragend', () => cell.classList.remove('rune-cell-dragging'));
            cell.addEventListener('dragover', e => {
                e.preventDefault();
                cell.classList.add('rune-cell-dragover');
            });
            cell.addEventListener('dragleave', () => cell.classList.remove('rune-cell-dragover'));
            cell.addEventListener('drop', e => {
                e.preventDefault();
                cell.classList.remove('rune-cell-dragover');
                const data = readRuneDrag(e);
                if (data?.source === 'inventory' || data?.source === 'grid') {
                    this._ui_placeRune(i, data.source, data.index);
                }
            });
            container.appendChild(cell);
        }
        const vault = document.getElementById('rune-inventory-container');
        if (vault) {
            vault.ondragover = e => e.preventDefault();
            vault.ondrop = e => {
                e.preventDefault();
                const data = readRuneDrag(e);
                if (data?.source === 'grid') this._ui_unequipCell(data.index);
            };
        }
    },

    _ui_renderRuneColumns() {
        const crossCombos = renderColumnBoard(this);
        this._ui_updateActivatedRunewordsDisplay(crossCombos);
        return crossCombos;
    },

    _ui_drawRuneMatrix(crossCombos = evaluateRuneGridByColumns(this.runeGrid).crossCombos) {
        const grid = this.runeGrid;
        const from = this._selectedGridCellIdx;
        const pending = from != null ? grid[from] : this.runeInventory?.[this._pendingPlacementRuneIdx];
        const before = from != null ? parseRuneGrid(grid, RUNEWORD_DB).activatedRunewords : [];
        const axes = analyzeRuneGridAxes(grid, this.runeInventory, RUNEWORD_DB);
        renderConduits(document.getElementById('rune-conduits'), axes, grid, crossCombos);
        const almost = axes.flatMap(axis => axis.almostMatches);
        const risks = new Set();
        for (let i = 0; i < 9; i++) {
            const cell = document.getElementById(`rune-cell-${i}`);
            if (!cell) continue;
            const def = runeDefinition(grid[i]);
            const level = runeLevelOf(grid[i]);
            const selected = i === from || i === this._targetCellForHighlight;
            const missing = almost.filter(match => match.missingCell === i);
            const target = Boolean(pending && i !== from);
            let prediction;
            if (target) {
                prediction = from != null ? predictSwap(grid, from, i, before)
                    : predictPlacementDetails(this.runeGrid, i, pending, RUNEWORD_DB);
            }
            const added = prediction?.newRunewords[0];
            const upgrade = prediction?.upgradedRunewords[0];
            const losses = prediction?.lostRunewords || [];
            const badge = added?.name || (upgrade ? `↑Lv.${upgrade.level}` : '');
            const warning = losses.length ? `将失去或降级：${losses.map(word => word.name).join('、')}` : '';
            losses.forEach(word => risks.add(word.name));
            const label = `${i === 4 ? '核心槽' : '符文配置格'} ${i + 1}，${def ? `${def.name} Lv.${level}` : '空槽'}`;
            cell.title = [label, badge, warning].filter(Boolean).join(' · ');
            cell.setAttribute('aria-label', cell.title);
            cell.setAttribute('aria-pressed', String(selected));
            cell.draggable = Boolean(def);
            cell.dataset.state = def ? 'filled' : 'idle';
            cell.className = [
                'rune-grid-cell',
                selected && 'rune-cell-selected',
                target && 'rune-cell-targetable',
                badge && 'rune-cell-will-trigger',
                missing.length && 'rune-cell-almost',
                missing.some(match => match.ownedInInventory) && 'rune-cell-owned',
            ].filter(Boolean).join(' ');
            const empty = i === 4 ? '<span class="rune-core-mark">✦ 核心</span>' : '';
            cell.innerHTML = (def ? _ui_buildRuneIconHTML(def, level) : empty)
                + (badge ? `<span class="rune-cell-trigger-badge">${badge}</span>` : '')
                + (warning ? '<span class="rune-loss">!</span>' : '');
        }
        if (pending) {
            const hint = from != null ? '点其他格交换，再点卸下' : '点槽位装入';
            this._ui_updateRuneInlinePreview(pending, risks.size
                ? `! 标记格会失去或降级：${[...risks].join('、')}` : hint);
        }
    },


    /**
     * ui_openRunePicker - 打开符文选择弹出层
     * [优化]：增加触发预测、前置显示、闪烁特效、长按预览功能
     * @param {number} cellIndex - 目标格子索引
     */
    ui_openRunePicker(cellIndex) {
        if (!this.runeInventory || this.runeInventory.length === 0) {
            if (window.showToast) showToast('库存中没有符文');
            return;
        }
        // 打开 picker 时取消「待放置」状态，避免索引错位
        this._pendingPlacementRuneIdx = null;

        const overlay = document.getElementById('rune-picker-overlay');
        const list = document.getElementById('rune-picker-list');
        const detail = document.getElementById('rune-picker-detail');
        const tooltip = document.getElementById('runeword-preview-tooltip');
        const tooltipContent = document.getElementById('runeword-preview-content');
        if (!overlay || !list) return;

        if (!overlay.contains(document.activeElement)) {
            this._runePickerReturnFocus = document.activeElement;
        }
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', `选择符文放入第 ${cellIndex + 1} 格`);
        overlay.setAttribute('aria-hidden', 'false');
        overlay.tabIndex = -1;
        overlay._runePickerDialogOwner = this;
        if (!overlay._runePickerDialogBound) {
            overlay.addEventListener('keydown', event => {
                const owner = overlay._runePickerDialogOwner;
                if (!owner) return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    owner.ui_closeRunePicker();
                    return;
                }
                owner._ui_trapDialogFocus(overlay, event);
            });
            overlay._runePickerDialogBound = true;
        }
        if (tooltip) tooltip.setAttribute('role', 'tooltip');

        list.innerHTML = '';
        if (detail) detail.innerHTML = '';
        if (tooltip) tooltip.classList.add('hidden');

        // 1. 预处理库存：计算每个符文放入该格子后能触发的新词条
        const analyzedInventory = this.runeInventory.map((runeEntry, originalIdx) => {
            const newRunewords = getNewRunewordsOnPlacement(this.runeGrid, cellIndex, runeEntry, RUNEWORD_DB);
            return {
                runeEntry,
                originalIdx,
                newRunewords,
                isTrigger: newRunewords.length > 0
            };
        });

        // 2. 排序：能触发新词条的符文排在前面
        analyzedInventory.sort((a, b) => {
            if (a.isTrigger && !b.isTrigger) return -1;
            if (!a.isTrigger && b.isTrigger) return 1;
            return 0;
        });

        // 3. 渲染列表
        const renderPickerDetail = (runeEntry, runeDef, runeLevel, newRunewords, btn) => {
            if (!detail || !runeDef) return;
            list.querySelectorAll('.rune-picker-option-active').forEach(el => el.classList.remove('rune-picker-option-active'));
            if (btn) btn.classList.add('rune-picker-option-active');
            const rarity = runeDef.rarity || 'common';
            const rarityMeta = RARITY_DISPLAY[rarity] || {};
            const statKey = runeDef.baseStat || runeDef.element;
            const elementMeta = _ui_getStatInfo(statKey);
            const statAmount = calcRuneBaseStats([runeEntry], RUNE_DB)[statKey];
            const runewordHtml = (newRunewords || []).length > 0
                ? `<div class="rune-picker-trigger-list">${newRunewords.map(rw => `
                    <div class="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2">
                        <div class="text-amber-200 text-xs font-bold">${rw.name} <span class="text-amber-500/70 font-normal">Lv.${rw.level}</span></div>
                        <div class="text-[10px] text-slate-400 mt-1 leading-relaxed">${rw.effect_desc}</div>
                    </div>
                `).join('')}</div>`
                : '<div class="text-[11px] text-slate-500 mt-3">放入此格暂不会触发新词条。</div>';

            detail.innerHTML = `
                <div class="rune-picker-detail-header">
                    <div class="rune-picker-detail-icon">${_ui_buildRuneIconHTML(runeDef, runeLevel)}</div>
                    <div class="min-w-0">
                        <div class="rune-picker-detail-name">${runeDef.name}</div>
                        <div class="rune-picker-detail-meta">
                            <span class="rune-picker-pill ea-rarity" data-rarity="${rarity}">${rarityMeta.name || rarity}</span>
                            <span class="rune-picker-pill">${renderAttrSvgIcon(runeDef.element)} ${elementMeta.name || runeDef.element}</span>
                            <span class="rune-picker-pill">Lv.${runeLevel}</span>
                        </div>
                    </div>
                </div>
            <div class="rune-picker-detail-desc">${columnEffectText(runeDef, runeLevel)}。装入后，${elementMeta.name}属性层数 +${statAmount}（仅计法阵，不给子弹添加属性）。</div>
                ${runewordHtml}
            `;
        };

        analyzedInventory.forEach(({ runeEntry, newRunewords, isTrigger }) => {
            const runeId = getRuneId(runeEntry);
            if (!runeId) return;
            const runeDef = RUNE_DB.find(r => r.id === runeId);
            if (!runeDef) return;
            const runeLevel = (typeof runeEntry === 'object' && runeEntry.level) ? runeEntry.level : 1;

            const btn = document.createElement('button');
            btn.className = [
                'flex flex-col items-center gap-1 p-3 relative',
                'bg-slate-800/80 border border-slate-600/50 rounded-xl',
                'hover:border-purple-400/60 hover:bg-slate-700/80',
                'transition-all duration-200 min-w-[72px]',
                isTrigger ? 'rune-glow-active' : ''
            ].join(' ');
            btn.type = 'button';

            btn.innerHTML = `
                <span style="font-size:24px;">${_ui_buildRuneIconHTML(runeDef, runeLevel)}</span>
                <span class="text-[10px] text-slate-300 text-center leading-tight">${runeDef.name}</span>
                ${isTrigger ? `<span class="absolute -top-1 -right-1 bg-amber-500 text-black text-[10px] font-bold px-1 rounded-full shadow-sm">NEW</span>` : ''}
            `;

            // --- 交互逻辑 ---
            let longPressTimer = null;
            let didLongPress = false;
            let pressCancelled = false;
            let pressStartX = null;
            let pressStartY = null;
            let suppressClick = false;
            let suppressClickTimer = null;

            const handleSelect = () => {
                const removeIdx = this.runeInventory.indexOf(runeEntry);
                if (removeIdx === -1) return;
                const changed = this._ui_commitRuneLoadoutChange(() => {
                    this.runeInventory.splice(removeIdx, 1);
                    this.runeGrid[cellIndex] = runeEntry;
                    return true;
                });
                if (!changed) return;
                this.ui_closeRunePicker({ restoreFocus: false });
                const refreshedCell = document.getElementById(`rune-cell-${cellIndex}`);
                (refreshedCell || this._runePickerReturnFocus)?.focus?.();
                this._runePickerReturnFocus = null;
                // @section:rune_picker_place_audio - 符文从选择器放入格子的确认音效（600Hz）
                audio.playTone(600, 'sine', 0.1, 0.2);
            };

            const showPreview = () => {
                renderPickerDetail(runeEntry, runeDef, runeLevel, newRunewords, btn);
                if (!isTrigger || !tooltip || !tooltipContent) return;
                tooltipContent.innerHTML = newRunewords.map(rw => `
                    <div class="bg-slate-900/60 p-2 rounded-lg border border-amber-500/30">
                        <div class="text-amber-200 text-xs font-bold">${rw.name} <span class="text-amber-500/70 font-normal">Lv.${rw.level}</span></div>
                        <div class="text-[10px] text-slate-400 mt-1">${rw.effect_desc}</div>
                    </div>
                `).join('');
                tooltip.classList.remove('hidden');
                // @section:rune_hover_audio - 符文词条悬停预览音效（880Hz 极轻，仅提示）
                try { if (audio?.playTone) audio.playTone(880, 'sine', 0.05, 0.1); } catch(e) {}
            };

            const hidePreview = () => {
                if (tooltip) tooltip.classList.add('hidden');
            };

            // 鼠标/触摸事件处理
            const startPress = (touch = null) => {
                if (longPressTimer) clearTimeout(longPressTimer);
                didLongPress = false;
                pressCancelled = false;
                pressStartX = Number.isFinite(touch?.clientX) ? touch.clientX : null;
                pressStartY = Number.isFinite(touch?.clientY) ? touch.clientY : null;
                longPressTimer = setTimeout(() => {
                    longPressTimer = null;
                    if (pressCancelled) return;
                    didLongPress = true;
                    showPreview();
                }, 500);
            };
            const endPress = () => {
                if (longPressTimer) {
                    clearTimeout(longPressTimer);
                    longPressTimer = null;
                }
                hidePreview();
                pressStartX = null;
                pressStartY = null;
            };

            const suppressSyntheticClick = () => {
                suppressClick = true;
                if (suppressClickTimer) clearTimeout(suppressClickTimer);
                suppressClickTimer = setTimeout(() => {
                    suppressClick = false;
                    suppressClickTimer = null;
                }, 800);
            };

            btn.addEventListener('mousedown', startPress);
            btn.addEventListener('mouseenter', () => renderPickerDetail(runeEntry, runeDef, runeLevel, newRunewords, btn));
            btn.addEventListener('focus', () => renderPickerDetail(runeEntry, runeDef, runeLevel, newRunewords, btn));
            btn.addEventListener('mouseup', () => {
                if (didLongPress) suppressSyntheticClick();
                endPress();
            });
            btn.addEventListener('mouseleave', () => {
                pressCancelled = true;
                endPress();
            });
            btn.addEventListener('touchstart', (e) => {
                renderPickerDetail(runeEntry, runeDef, runeLevel, newRunewords, btn);
                startPress(e.touches?.[0] || e.changedTouches?.[0] || null);
            }, { passive: true });
            btn.addEventListener('touchmove', (e) => {
                const touch = e.touches?.[0] || e.changedTouches?.[0];
                if (!touch || pressStartX == null || pressStartY == null) return;
                const moved = Math.hypot(touch.clientX - pressStartX, touch.clientY - pressStartY);
                if (moved < 10) return;
                pressCancelled = true;
                endPress();
                suppressSyntheticClick();
            }, { passive: true });
            btn.addEventListener('touchend', (e) => {
                const shouldSelect = !pressCancelled && !didLongPress;
                if (shouldSelect) e.preventDefault();
                endPress();
                suppressSyntheticClick();
                if (shouldSelect) handleSelect();
            }, { passive: false });
            btn.addEventListener('touchcancel', () => {
                pressCancelled = true;
                endPress();
                suppressSyntheticClick();
            }, { passive: true });
            btn.addEventListener('pointercancel', () => {
                pressCancelled = true;
                endPress();
                suppressSyntheticClick();
            });

            btn.addEventListener('click', (e) => {
                if (suppressClick) {
                    suppressClick = false;
                    e.preventDefault();
                    return;
                }
                handleSelect();
            });

            list.appendChild(btn);
        });
        const first = analyzedInventory.find(item => {
            const runeId = getRuneId(item.runeEntry);
            return runeId && RUNE_DB.find(r => r.id === runeId);
        });
        if (first) {
            const runeId = getRuneId(first.runeEntry);
            const runeDef = RUNE_DB.find(r => r.id === runeId);
            const runeLevel = (typeof first.runeEntry === 'object' && first.runeEntry.level) ? first.runeEntry.level : 1;
            renderPickerDetail(first.runeEntry, runeDef, runeLevel, first.newRunewords, list.querySelector('button'));
        }

        overlay.classList.remove('hidden');
        this._ui_focusFirstDialogControl(overlay);
    },


    /**
     * ui_updateRuneGrid - 更新网格 DOM 显示，重新解析词条，更新 activeRunewordStats
     * 每次网格内容变化时调用。
     */
    ui_updateRuneGrid({ announceUnlocks = true, recordDiscovery = true } = {}) {
        // 2. 解析词条，计算 activeRunewordStats
        const { activeStats, activatedRunewords } = parseRuneGrid(this.runeGrid, RUNEWORD_DB);  // [Mixin 正常用法：读取 Game 实例状态]
        this.activeRunewordStats = activeStats;
        // [词条 Hook] 构建 activeRunewordEffects: effectId -> { level, params } 映射
        // 供 damage_calc.js / projectile.js 在战斗层读取词条效果参数
        const newEffects = {};
        activatedRunewords.forEach(rw => {
            if (rw.effectId) {
                const level = rw.level || 1;
                const baseParams = rw.baseParams || {};
                const perLevelParams = rw.perLevelParams || {};
                // 计算最终参数：baseParams + (level - 1) * perLevelParams
                const params = {};
                for (const key of Object.keys(baseParams)) {
                    params[key] = (baseParams[key] || 0) + (level - 1) * (perLevelParams[key] || 0);
                }
                newEffects[rw.effectId] = { level, params };
            }
        });
        this.activeRunewordEffects = newEffects;

        if (recordDiscovery) this._ui_recordRuneDiscoveries(activatedRunewords.map(word => word.id));
        this._ui_renderRuneWorkbench();

        // 6.5 [Ver 17.2] 属性共鸣已全面取消（ELEMENT_RESONANCE_DB 已空表）。
        //     所有非加属性效果迁入「子弹属性分阶专属强化（1/10/20/35/50 层）」
        //     与「精炼专精词条（Lv.1–4）」，由子弹自身层数 + 精炼等级驱动；
        //     符文盘只负责词条组合与钉板铭刻，绝不再写入任何共鸣参数。
        this.activeElementResonances = {};
        const activationNotices = [];

        // 6.6 兼容旧调用：本函数现在只负责收起已退役的共鸣面板
        this._ui_updateResonanceDisplay();

        // 8. 更新 meta 页面的激活徽章
        const badge = document.getElementById('meta-rune-active-badge');
        if (badge) {
            if (activatedRunewords.length > 0) {
                badge.classList.remove('hidden');
                badge.textContent = `${activatedRunewords.length} 激活`;
            } else {
                badge.classList.add('hidden');
            }
        }

        // 9. [技能来源扩展] 将当前激活的词条 id 写入实例，并交由统一的
        //    combat_recomputeActiveSkills() 计算「基础/词条/遗物/商店」四类技能并集。
        //    （槽位增删与技能栏/SP 面板的显隐刷新都在该方法内统一处理。）
        const prevPoolIds = new Set((this.unlockedSkills || []).map(s => s.id));
        this._activeRunewordIds = new Set(activatedRunewords.map(rw => rw.id));
        if (typeof this.combat_recomputeActiveSkills === 'function') {
            this.combat_recomputeActiveSkills();
        } else {
            // 兜底：旧逻辑（仅词条来源）
            this.activeSkills = SKILL_DB.filter(sk => sk.unlockRuneword && this._activeRunewordIds.has(sk.unlockRuneword));
        }

        // 词条新解锁技能时给出提示（基于技能池增量，避免局开始的基础技能也弹提示）
        const newlyUnlocked = (this.unlockedSkills || []).filter(s => s.unlockRuneword && !prevPoolIds.has(s.id));
        if (newlyUnlocked.length > 0 && announceUnlocks) {
            activationNotices.push(`符文解锁技能：${newlyUnlocked.map(s => s.name).join('、')}`);
        }
        if (activationNotices.length) {
            const message = activationNotices.join(' · ');
            if (this.phase === 'combat' || this.phase === 'training') showCombatHint(this, message);
            else showToast(message);
        }
    },


    _ui_recordRuneDiscoveries(ids) {
        if (!this.saveData) return;
        const known = this.saveData.discoveredRunewords ??= [];
        const added = [...ids].filter(id => id && !known.includes(id));
        if (!added.length) return;
        known.push(...added);
        this.sys_saveData?.();
    },

    _ui_renderRuneWorkbench() {
        if (!document.getElementById('rune-cell-4')) this.ui_initRuneGrid();
        if (needsColumnGuide(this) && document.getElementById('pc-right-rune-mount')?.offsetWidth) {
            showColumnGuide(this);
        }
        this._ui_updateLauncherShardCount();
        const crossCombos = this._ui_renderRuneColumns();
        const activatedCells = new Set(crossCombos.flatMap(word => word.paths.flat()));
        this._ui_drawRuneMatrix(crossCombos);
        for (let i = 0; i < 9; i++) {
            const cell = document.getElementById(`rune-cell-${i}`);
            if (!cell) continue;
            if (activatedCells.has(i)) cell.dataset.active = '1';
            else delete cell.dataset.active;
        }
        this._ui_updateRuneInventoryDisplay(crossCombos);
        this._ui_updatePinboardFusionDisplay();
        this._ui_updateRuneStatsDisplay(calcRuneBaseStats(this.runeGrid, RUNE_DB));
    },

    /**
     * 更新符文库存显示
     * @private
     */
    _ui_updateRuneInventoryDisplay(crossCombos) {
        // 初始化选中状态
        if (!this._selectedRuneIndices) this._selectedRuneIndices = new Set();
        // 校验 _selectedRuneIndices 中的索引仍在范围内
        const len = this.runeInventory ? this.runeInventory.length : 0;
        for (const idx of Array.from(this._selectedRuneIndices)) {
            if (idx >= len) this._selectedRuneIndices.delete(idx);
        }
        // 校验 pending 放置索引
        if (this._pendingPlacementRuneIdx != null && this._pendingPlacementRuneIdx >= len) {
            this._pendingPlacementRuneIdx = null;
        }

        this._ui_renderLauncherInventory();
        this._ui_renderRuneRecommendations(crossCombos);
        this._ui_updateRuneActionButtons();
        if (typeof this.ui_updatePotionAlchemyPanel === 'function') this.ui_updatePotionAlchemyPanel();
    },


    _ui_renderRuneRecommendations(crossCombos = evaluateRuneGridByColumns(this.runeGrid).crossCombos) {
        const strip = document.getElementById('rune-recommended-runewords');
        if (!strip) return;
        const active = new Set(crossCombos.map(word => word.id));
        const options = findFormableRunewords(this.runeGrid, this.runeInventory, RUNEWORD_DB)
            .filter(item => !item.isCurrentlyActive && !active.has(item.id)).slice(0, 3);
        strip.hidden = !options.length;
        strip.innerHTML = options.length ? '<h3>可配推荐</h3>' : '';
        for (const rw of options) {
            const button = runeButton('', () => this.ui_applyRunewordPreset(rw.id));
            button.dataset.applyRuneword = rw.id;
            button.innerHTML = `<strong>${rw.runeword.name}</strong><span>可达 Lv.${rw.maxLevel}</span><b>装配</b>`;
            strip.appendChild(button);
        }
    },

    ui_applyRunewordPreset(id) {
        const next = arrangeForRuneword(this.runeGrid, this.runeInventory || [], id);
        if (!next.applied) {
            showToast('材料不足，无法装配', 'rune-arrange');
            return false;
        }
        const saved = this._ui_commitRuneLoadoutChange(() => {
            this.runeGrid = next.grid;
            this.runeInventory = next.inventory;
            return true;
        }, { requireSave: true });
        if (!saved) {
            showToast('无法保存，已还原法阵', 'rune-arrange');
            return false;
        }
        this.ui_switchRuneTab('launcher');
        const content = document.getElementById('rune-launcher-content');
        if (content) content.scrollTop = 0;
        document.getElementById('rune-conduits')?.querySelectorAll('[data-axis="active"]').forEach(line => {
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                line.animate([{ stroke: '#fff9dc', strokeWidth: 2 }, { stroke: '#62e6b0', strokeWidth: 1 }], 650);
            }
        });
        const word = RUNEWORD_DB.find(rw => rw.id === id);
        showToast(`已装配 ${word.name} Lv.${next.targetLevel}`, 'rune-arrange');
        return true;
    },

    _ui_renderLauncherInventory() {
        const container = document.getElementById('rune-inventory-container');
        if (!container) return;
        const inventory = this.runeInventory || [];
        const groups = findMergeableRuneGroups(this.runeGrid, inventory);
        this._ui_renderQuickMergeBar(groups);
        const stacks = new Map();
        const elements = new Set();
        inventory.forEach((entry, index) => {
            const def = runeDefinition(entry);
            if (!def) return;
            const level = runeLevelOf(entry);
            const key = `${def.id}:${level}`;
            elements.add(def.element);
            if (!stacks.has(key)) stacks.set(key, { def, level, indices: [] });
            stacks.get(key).indices.push(index);
        });

        const filters = document.getElementById('rune-inventory-filter-bar');
        const mainFilters = Object.keys(RUNE_FILTER_NAMES);
        const choices = ['all', ...mainFilters, 'merge', ...[...elements].filter(key => !mainFilters.includes(key))];
        if (!choices.includes(this._runeInventoryFilter)) this._runeInventoryFilter = 'all';
        const filter = this._runeInventoryFilter;
        if (filters) {
            filters.innerHTML = '';
            const more = runeButton('更多', () => {
                const expanded = more.getAttribute('aria-expanded') !== 'true';
                more.setAttribute('aria-expanded', String(expanded));
                filters.classList.toggle('is-expanded', expanded);
            });
            if (filter !== 'all' && !mainFilters.includes(filter)) filters.classList.add('is-expanded');
            more.setAttribute('aria-expanded', String(filters.classList.contains('is-expanded')));
            more.setAttribute('aria-label', '更多筛选，包括可合成符文');
            for (const key of choices) {
                if (key === 'merge') filters.appendChild(more);
                const label = { all: '全部', merge: '可合成' }[key];
                const name = key === 'wind' ? '风暴共鸣所需符文' : label || _ui_getStatInfo(key).name;
                const choice = runeButton(name, () => {
                    this._runeInventoryFilter = key;
                    this._ui_renderLauncherInventory();
                    filters.querySelector(`[data-filter="${key}"]`)?.focus({ preventScroll: true });
                });
                choice.dataset.filter = key;
                if (key !== 'all' && !mainFilters.includes(key)) choice.classList.add('rune-extra-filter');
                choice.title = name;
                choice.setAttribute('aria-label', name);
                choice.setAttribute('aria-pressed', String(filter === key));
                if (RUNE_FILTER_NAMES[key]) choice.textContent = RUNE_FILTER_NAMES[key];
                else if (!label) choice.innerHTML = renderAttrSvgIcon(key, { size: 17 });
                filters.appendChild(choice);
            }
        }

        const picking = document.getElementById('rune-reforge-drawer')?.open;
        const target = this._targetCellForHighlight;
        const count = document.getElementById('rune-inventory-count');
        if (count) count.textContent = `(${inventory.length})`;
        const hint = document.getElementById('rune-placement-hint');
        if (hint) hint.textContent = picking ? '点符文选入重铸炉' : target != null
            ? `选择符文装入第 ${target + 1} 格` : '金框可激活或升级';
        container.innerHTML = '';
        const cells = target != null ? [target] : Array.from({ length: 9 }, (_, i) => i);
        for (const { def, level, indices } of stacks.values()) {
            const merge = groups.some(group => group.id === def.id && group.level === level);
            if (filter === 'merge' && !merge) continue;
            if (filter === 'wind' && !WIND_RUNES.has(def.id)) continue;
            if (!['all', 'merge', 'wind'].includes(filter) && filter !== def.element) continue;
            const entry = inventory[indices[0]];
            const triggers = cells.some(i => gainsWord(predictPlacementDetails(this.runeGrid, i, entry, RUNEWORD_DB)));
            const picked = indices.filter(i => this._selectedRuneIndices?.has(i)).length;
            const selected = picking ? picked > 0 : indices.includes(this._pendingPlacementRuneIdx);
            const label = `${def.name} Lv.${level} ×${indices.length}`;
            const tile = runeButton('', () => {
                if (picking) {
                    const free = indices.find(i => !this._selectedRuneIndices.has(i));
                    if (free == null || this._selectedRuneIndices.size >= 3) {
                        showToast('点重铸槽中的符文可移除', 'rune-arrange');
                        return;
                    }
                    this._selectedRuneIndices.add(free);
                    this._ui_updateRuneActionButtons();
                    this._ui_renderLauncherInventory();
                } else if (target != null) {
                    this._ui_placeRune(target, 'inventory', indices[0]);
                } else {
                    this._selectedGridCellIdx = null;
                    this._pendingPlacementRuneIdx = selected ? null : indices[0];
                    if (selected) this._ui_updateRuneInlinePreview(null);
                    this._ui_drawRuneMatrix();
                    this._ui_renderLauncherInventory();
                    document.getElementById('rune-grid-container')?.scrollIntoView({ block: 'nearest' });
                }
                container.querySelector(`[data-inventory-idx="${indices[0]}"]`)?.focus({ preventScroll: true });
            });
            tile.className = 'rune-stack' + (triggers ? ' rune-glow-active' : '');
            tile.dataset.inventoryIdx = indices[0];
            tile.setAttribute('aria-pressed', String(selected));
            tile.setAttribute('aria-label', label + (merge ? '，可合成' : '') + (triggers ? '，可激活或升级' : '')
                + (picking && picked ? `，已选入重铸 ${picked} 枚` : ''));
            tile.title = label;
            tile.draggable = !picking;
            tile.addEventListener('dragstart', e => {
                e.dataTransfer?.setData('text/plain', JSON.stringify({ source: 'inventory', index: indices[0] }));
            });
            tile.innerHTML = _ui_buildRuneIconHTML(def, level)
                + `<span class="rune-stack-level" aria-hidden="true">Lv.${level}</span>`
                + (indices.length > 1 ? `<b class="rune-stack-count">×${indices.length}</b>` : '')
                + (merge ? '<b class="rune-stack-merge">可合</b>' : '')
                + (picking && picked ? `<b class="rune-stack-picked">${picked}</b>` : '');
            container.appendChild(tile);
        }
        if (!container.children.length) {
            container.innerHTML = `<span id="rune-inventory-empty">${inventory.length ? '没有符合筛选的符文' : '暂无符文'}</span>`;
        }
    },

    _ui_renderQuickMergeBar(groups) {
        const bar = document.getElementById('rune-quick-merge-bar');
        if (!bar) return;
        bar.innerHTML = '';
        bar.hidden = !groups.length;
        if (!groups.length) return;
        // 同一种同等级符文也可能凑齐多组，仍需保留批量合成入口。
        const count = groups.reduce((sum, group) => sum + group.mergeCount, 0);
        if (count > 1) {
            const all = runeButton(`全合(${count})`, () => this.ui_doQuickMergeAll());
            all.title = `一键合成全部 (${count}组)`;
            all.setAttribute('aria-label', all.title);
            all.className = 'rune-brass';
            bar.appendChild(all);
        }
        for (const { id, level, usesGrid } of groups) {
            const name = runeDefinition(id)?.name || id;
            const hint = usesGrid ? ' (盘上)' : '';
            const shortName = name.replace(/符文$/, '');
            const label = count === 1
                ? `合成 ${shortName} Lv.${level + 1}${hint}`
                : `${shortName}→Lv.${level + 1}${usesGrid ? '(盘)' : ''}`;
            const button = runeButton(label, () => this.ui_doSmartMerge(id, level));
            button.title = `合成 ${name} Lv.${level} → Lv.${level + 1}${hint}`;
            button.setAttribute('aria-label', button.title);
            if (count === 1) button.className = 'rune-brass';
            bar.appendChild(button);
        }
    },


    /**
     * 更新已激活词条列表显示
     * @private
     */
    _ui_updateActivatedRunewordsDisplay(activatedRunewords) {
        const container = document.getElementById('rune-active-runewords');
        const noRunewordsEl = document.getElementById('rune-no-runewords');
        if (!container) return;

        Array.from(container.children).forEach(child => {
            if (child.id !== 'rune-no-runewords') child.remove();
        });

        if (!activatedRunewords || activatedRunewords.length === 0) {
            if (noRunewordsEl) noRunewordsEl.classList.remove('hidden');
            return;
        }
        if (noRunewordsEl) noRunewordsEl.classList.add('hidden');

        activatedRunewords.forEach(rw => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = [
                'rune-list-card rune-list-card--active',
                'cursor-pointer hover:bg-purple-900/40 hover:border-purple-500/60 transition-all duration-150',
            ].join(' ');
            card.title = '点击查看词条详细效果';
            card.onclick = () => {
                if (typeof this.ui_showRunewordDetail === 'function') {
                    this.ui_showRunewordDetail(rw.id || rw.effectId, rw.level || 1);
                }
            };
            // [Agent D] 根据 level 动态计算效果数值描述
            const level = rw.level || 1;
            const bp = rw.baseParams || {};
            const lp = rw.perLevelParams || {};
            const calcParam = (key) => (bp[key] || 0) + (lp[key] || 0) * (level - 1);
            let dynamicDesc = '';
            if (rw.effectId === 'meltdown') {
                const bonus = Math.round(calcParam('damageBonus') * 100);
                dynamicDesc = `火焰/过热伤害 +${bonus}%`;
            } else if (rw.effectId === 'irradiation') {
                const amp = Math.round(calcParam('damageAmp') * 100);
                dynamicDesc = `激光累积伤害加深 +${amp}%/次`;
            } else if (rw.effectId === 'blazing_beam') {
                const temp = calcParam('tempIncrease');
                dynamicDesc = `持续升温模式：每 0.5s 升温 +${temp}`;
            } else if (rw.effectId === 'flame_sword') {
                const chance = Math.round(calcParam('triggerChance') * 100);
                const ratio = Math.round(calcParam('damageRatio') * 100);
                dynamicDesc = `穿透触发率 ${chance}%，剑光伤害 ${ratio}%`;
            } else if (rw.effectId === 'lightning_shield') {
                const chance = Math.round(calcParam('triggerChance') * 100);
                const ratio = Math.round(calcParam('damageRatio') * 100);
                dynamicDesc = `弹跳触发率 ${chance}%，静电场伤害 ${ratio}%`;
            } else if (rw.effectId === 'blade_storm') {
                const radius = calcParam('radius');
                const ratio = Math.round(calcParam('damageRatio') * 100);
                const interval = Math.max(0.1, calcParam('interval')).toFixed(1);
                dynamicDesc = `范围 ${radius}px，伤害 ${ratio}%，间隔 ${interval}s`;
            }
            const statsText = rw.stats
                ? Object.entries(rw.stats).map(([k, v]) => `${_ui_getStatInfo(k).name} +${v}`).join('、')
                : '';
            // 窄屏卡片只显示摘要，完整效果仍可通过读屏或点开详情查看。
            card.setAttribute('aria-label', [rw.name, `Lv.${level}`, rw.effect_desc, dynamicDesc, statsText, '查看详情']
                .filter(Boolean).join('，'));
            card.innerHTML = `
                <div class="rune-list-card__body">
                    <div class="rune-list-card__title">${rw.name} <span class="text-xs text-amber-400 font-normal">${level > 1 ? '×' + level : ''} ${_ui_gemPips(level)}</span></div>
                    <div class="rune-list-card__meta">${rw.effect_desc || ''}</div>
                    ${dynamicDesc ? `<div class="text-[10px] text-emerald-400 mt-1">${dynamicDesc}</div>` : ''}
                    ${statsText ? `<div class="text-[10px] text-amber-300 mt-1">${statsText}</div>` : ''}
                </div>
                <span class="text-green-400 text-xs font-bold whitespace-nowrap">激活</span>
            `;
            container.appendChild(card);
        });
    },


    /**
     * 汇总法阵材料层数。弹药加成另按列预览，不向配方注入属性。
     * @param {Object} baseStats - calcRuneBaseStats 算出的各属性累计层数
     * @private
     */
    _ui_updateRuneStatsDisplay(baseStats = {}) {
        const summary = document.getElementById('rune-stats-summary');
        const list = document.getElementById('rune-stats-list');
        if (!summary || !list) return;

        list.innerHTML = '';
        const entries = Object.entries(baseStats);
        summary.classList.toggle('hidden', entries.length === 0);
        if (!entries.length) return;

        entries.forEach(([key, count]) => {
            const stat = _ui_getStatInfo(key);
            const tag = document.createElement('div');
            tag.className = 'rune-layer';
            tag.textContent = `${stat.name} ${count} 层`;
            list.appendChild(tag);
        });
    },

    /**
     * [Ver 17.2] 属性共鸣已全面取消：本函数只负责收起（并清空）已退役的共鸣面板，
     * 不再基于 activeElementResonances 渲染任何阶段卡片。
     * 非加属性效果已迁入「子弹属性分阶专属强化」与「精炼专精词条」，由子弹自身驱动。
     * @private
     */
    _ui_updateResonanceDisplay() {
        const summary = document.getElementById('rune-resonance-summary');
        const list    = document.getElementById('rune-resonance-list');
        if (summary) summary.classList.add('hidden');
        if (list) list.innerHTML = '';
    },

    /**
     * 更新合成/重铸按钮状态
     * @private
     */
    ui_toggleRuneReforge(open) {
        if (open) {
            this._pendingPlacementRuneIdx = null;
            this._selectedGridCellIdx = null;
            this._targetCellForHighlight = null;
            this._ui_updateRuneInlinePreview(null);
            this._ui_drawRuneMatrix();
        }
        this.ui_clearReforgeSelection();
        if (open) document.getElementById('rune-reforge-drawer').scrollIntoView({ block: 'nearest' });
    },

    ui_autoFillReforge() {
        const { indices } = selectReforgeCandidates(this.runeInventory, this.runeGrid, RUNEWORD_DB);
        this._selectedRuneIndices = new Set(indices);
        this._ui_updateRuneActionButtons();
        this._ui_renderLauncherInventory();
    },

    ui_clearReforgeSelection() {
        this._selectedRuneIndices = new Set();
        this._ui_updateRuneActionButtons();
        this._ui_renderLauncherInventory();
    },

    _ui_updateRuneActionButtons() {
        this._selectedRuneIndices ??= new Set();
        const indices = [...this._selectedRuneIndices];
        const selected = indices.map(index => this.runeInventory[index]).filter(Boolean);
        const ready = selected.length === 3;
        const counter = document.getElementById('rune-management-selected-count');
        if (counter) counter.textContent = `${selected.length} / 3`;
        const merge = document.getElementById('rune-merge-btn');
        if (merge) merge.disabled = !ready || !selected.every(entry =>
            getRuneId(entry) === getRuneId(selected[0]) && runeLevelOf(entry) === runeLevelOf(selected[0]));
        const reforge = document.getElementById('rune-reforge-btn');
        if (reforge) reforge.disabled = !ready;
        const slots = document.getElementById('rune-reforge-slots');
        const preview = document.getElementById('rune-reforge-preview');
        if (!slots || !preview) return;
        slots.innerHTML = '';
        for (let i = 0; i < 3; i++) {
            const def = runeDefinition(selected[i]);
            const level = runeLevelOf(selected[i]);
            const button = runeButton('+', () => {
                if (!def) {
                    const vault = document.getElementById('rune-inventory-container');
                    vault.scrollIntoView({ block: 'nearest' });
                    vault.focus({ preventScroll: true });
                    return;
                }
                this._selectedRuneIndices.delete(indices[i]);
                this._ui_updateRuneActionButtons();
                this._ui_renderLauncherInventory();
            });
            button.setAttribute('aria-label', def ? `移除 ${def.name} Lv.${level}` : '从仓库选入重铸');
            if (def) button.innerHTML = _ui_buildRuneIconHTML(def, level);
            slots.appendChild(button);
        }
        const expected = Math.floor(selected.reduce((sum, rune) => sum + runeLevelOf(rune), 0) / 3);
        preview.textContent = ready ? `预期产出：Lv.${expected} 随机符文`
            : this.runeInventory.length < 3 ? '仓库需至少 3 枚符文' : '点仓库符文填入，点炉槽移除';
        if (!selected.length) return;
        const highValue = selected.some(entry => runeLevelOf(entry) >= 2
            || ['epic', 'legendary'].includes(runeDefinition(entry)?.rarity));
        const needed = findFormableRunewords(this.runeGrid, this.runeInventory, RUNEWORD_DB)
            .filter(item => !item.isCurrentlyActive && selected.some(rune => item.runeword.pattern.includes(getRuneId(rune))))
            .map(item => item.runeword.name);
        if (highValue || needed.length) {
            const names = needed.slice(0, 2).join('、') + (needed.length > 2 ? `等 ${needed.length} 种` : '');
            const warnings = [highValue && '含高价值符文', names && `含可配词条材料：${names}`];
            const note = document.createElement('strong');
            note.textContent = warnings.filter(Boolean).join(' · ');
            note.title = needed.join('、');
            preview.appendChild(note);
        }
    },

    ui_doSmartMerge(id, level) {
        return this._ui_commitSmartMerges([{ id, level, mergeCount: 1 }]);
    },

    ui_doQuickMergeAll() {
        const groups = findMergeableRuneGroups(this.runeGrid, this.runeInventory);
        // 高阶先合，避免盘上刚升级的一枚挤掉原本应消耗的仓库材料。
        return this._ui_commitSmartMerges(groups.sort((a, b) => b.level - a.level));
    },

    _ui_commitSmartMerges(groups) {
        if (!groups.length) return false;
        const origin = document.getElementById('rune-quick-merge-bar')?.getBoundingClientRect();
        const results = [];
        let error;
        const saved = this._ui_commitRuneLoadoutChange(() => {
            // 只消费点击时可见的组。本批产物不自动投入下一级合成。
            const grid = this.runeGrid.slice();
            const inventory = this.runeInventory.slice();
            for (const { id, level, mergeCount } of groups) {
                for (let n = 0; n < mergeCount; n++) {
                    const merge = rune_merge_smart(id, level, grid, inventory, RUNEWORD_DB);
                    if (!merge.success) {
                        error = merge.error;
                        return false;
                    }
                    results.push(merge.result);
                }
            }
            this.runeGrid = grid;
            this.runeInventory = inventory;
            return true;
        }, { requireSave: true });
        if (saved) this._ui_rewardRuneMerges(results, origin);
        else this._ui_showRuneActionResult(`合成失败：${error || '无法保存，已还原法阵和仓库'}`, 'error');
        return saved;
    },

    _ui_rewardRuneMerges(results, origin) {
        const rewards = [0, 1, 3, 6];
        const shards = isCampaign100fMode(this) ? 0 : results.reduce((sum, entry) =>
            sum + (rewards[Math.min(entry.level, 3)] || 1), 0);
        if (shards) this.meta_addCurrency(shards);
        if (origin) {
            for (let i = 0; i < shards; i++) {
                const x = origin.left + origin.width / 2 + (Math.random() - 0.5) * 40;
                const y = origin.top + origin.height / 2 + (Math.random() - 0.5) * 20;
                setTimeout(() => this._ui_playMergeShardFlyEffect(x, y, 1), i * 80);
            }
        }
        const first = results[0];
        const gain = results.length > 1 ? `${results.length} 枚符文`
            : `${runeDefinition(first)?.name || first.id} Lv.${first.level}`;
        this._ui_showRuneActionResult(`合成成功！获得 ${gain}${shards ? `，+${shards} 局外符文碎片` : ''}`, 'success');
        // @section:rune_merge_audio - 符文合成成功音效
        audio.playTone(880, 'sine', 0.15, 0.3);
    },


    /**
     * 执行符文合成
     */
    ui_doRuneMerge() {
        if (!this._selectedRuneIndices || this._selectedRuneIndices.size !== 3) return;  // [Mixin 正常用法：读取 Game 实例状态]

        const selectedRunes = Array.from(this._selectedRuneIndices).map(idx => {  // [Mixin 正常用法：读取 Game 实例状态]
            const entry = this.runeInventory[idx];  // [Mixin 正常用法：读取 Game 实例状态]
            return typeof entry === 'object' ? entry : { id: entry, level: 1 };
        }).filter(Boolean);

        let result = null;
        const committed = this._ui_commitRuneLoadoutChange(() => {
            result = rune_merge(selectedRunes, this.runeInventory);  // [Mixin 正常用法：读取 Game 实例状态]
            if (!result.success) return false;
            this._selectedRuneIndices = new Set();  // [Mixin 正常用法：读取 Game 实例状态]
            return true;
        }, { requireSave: true });

        if (committed) {
            this._ui_rewardRuneMerges([result.result], document.getElementById('rune-merge-btn')?.getBoundingClientRect());
        } else {
            this._ui_showRuneActionResult(`合成失败：${result?.error || '当前无法保存，请在下一次待瞄时重试'}`, 'error');
        }
    },


    /**
     * 执行符文重铸
     */
    ui_doRuneReforge() {
        if (!this._selectedRuneIndices || this._selectedRuneIndices.size !== 3) return;  // [Mixin 正常用法：读取 Game 实例状态]

        const selectedRunes = Array.from(this._selectedRuneIndices).map(idx => {  // [Mixin 正常用法：读取 Game 实例状态]
            const entry = this.runeInventory[idx];  // [Mixin 正常用法：读取 Game 实例状态]
            return typeof entry === 'object' ? entry : { id: entry, level: 1 };
        }).filter(Boolean);

        let result = null;
        const committed = this._ui_commitRuneLoadoutChange(() => {
            // 旧存档的字符串条目也能参加重铸；引擎按 id 和 level 匹配。
            const inventory = this.runeInventory.map(entry => typeof entry === 'string' ? { id: entry, level: 1 } : entry);
            result = rune_reforge(selectedRunes, inventory, this);
            if (!result.success) return false;
            this.runeInventory = inventory;
            this._selectedRuneIndices = new Set();  // [Mixin 正常用法：读取 Game 实例状态]
            return true;
        }, { requireSave: true });

        if (committed) {
            const runeDef = RUNE_DB.find(r => r.id === result.result.id);
            const runeName = runeDef?.name || result.result.id;
            this._ui_showRuneActionResult(
                `重铸完成！获得 ${runeName} Lv.${result.result.level}`,
                'success'
            );
            // @section:rune_reforge_audio - 符文重铸完成音效（660Hz triangle，柔和质感）
            audio.playTone(660, 'triangle', 0.12, 0.4);
        } else {
            this._ui_showRuneActionResult(`重铸失败：${result?.error || '当前无法保存，请在下一次待瞄时重试'}`, 'error');
        }
    },


    /**
     * 局内符文合成成功时，符文碎片飞向局外货币显示区的动画
     * 与 ui_playResourceFlyEffect 的区别：这里使用独立的 DOM 节点，
     * 并应用合成主题的紫色光晓特效，以区分普通资源飞行动画。
     * @param {number} startX - 起始 X 坐标（页面坐标）
     * @param {number} startY - 起始 Y 坐标（页面坐标）
     * @param {number} amount - 碎片数量（显示用）
     * @private
     */
    _ui_playMergeShardFlyEffect(startX, startY, amount) {
        const node = document.createElement('div');
        node.innerHTML = renderAttrSvgIcon('fusion', { size: 20 });
        node.style.cssText = [
            'position: fixed;',
            `left: ${startX}px;`,
            `top: ${startY}px;`,
            'font-size: 18px;',
            'pointer-events: none;',
            'z-index: 9999;',
            'opacity: 1;',
            'transform: translate(-50%, -50%) scale(1.2);',
            'transition: all 0.75s cubic-bezier(0.16, 1, 0.3, 1);',
            'filter: drop-shadow(0 0 6px rgba(168,85,247,0.9)) drop-shadow(0 0 12px rgba(168,85,247,0.5));',
            'will-change: transform, opacity;',
        ].join(' ');
        document.body.appendChild(node);

        // 目标元素：优先飞向发射器面板内的碎片计数显示，其次才是局外货币显示区
        const launcherShardEl = document.getElementById('launcher-shard-count');
        const metaCurrencyEl = document.getElementById('meta-currency-display');
        const targetEl = launcherShardEl || metaCurrencyEl;
        const targetRect = targetEl
            ? targetEl.getBoundingClientRect()
            : { left: window.innerWidth - 80, top: 30, width: 0, height: 0 };
        const targetX = targetRect.left + targetRect.width / 2;
        const targetY = targetRect.top + targetRect.height / 2;

        // 强制重排以触发过渡
        void node.offsetWidth;

        // 开始飞行动画
        node.style.left = `${targetX}px`;
        node.style.top = `${targetY}px`;
        node.style.opacity = '0';
        node.style.transform = 'translate(-50%, -50%) scale(0.4)';

        // 动画结束后清理 DOM 并播放货币闪烁反馈
        setTimeout(() => {
            if (node.parentNode) node.parentNode.removeChild(node);
            // 更新发射器内碎片计数显示
            this._ui_updateLauncherShardCount();
            // 货币显示区闪烁反馈
            if (targetEl) {
                const parent = targetEl.parentElement;
                if (parent) {
                    parent.style.transition = 'transform 0.1s ease, filter 0.1s ease';
                    parent.style.transform = 'scale(1.25)';
                    parent.style.filter = 'brightness(1.8) drop-shadow(0 0 8px rgba(168,85,247,0.9))';
                    setTimeout(() => {
                        parent.style.transform = 'scale(1)';
                        parent.style.filter = 'none';
                    }, 160);
                }
            }
        }, 750);
    },


    /**
     * 展示操作结果提示
     * @param {string} message - 提示文字
     * @param {'success'|'error'} type - 提示类型
     * @private
     */
    _ui_showRuneActionResult(message, type) {
        const el = document.getElementById('rune-action-result');
        if (!el) return;
        el.textContent = message;
        el.className = [
            'mb-4 text-sm font-bold text-center py-2 px-3 rounded-xl',
            type === 'success'
                ? 'bg-green-900/30 border border-green-500/50 text-green-300'
                : 'bg-red-900/30 border border-red-500/50 text-red-300',
        ].join(' ');
        el.classList.remove('hidden');
        // 3 秒后自动隐藏
        clearTimeout(this._runeActionResultTimer);
        this._runeActionResultTimer = setTimeout(() => {
            el.classList.add('hidden');
        }, 3000);
    },

    // ==================== 药剂/合技炼成（Ver 13.0 默认常驻；贤者药匣为炼金强化遗物） ====================

    _ui_isPotionAlchemyUnlocked() {
        return this.potionAlchemyUnlocked !== false && getOnboardingGateState(this, 'potions') === 'unlocked';
    },

    _ui_hasSageApothecaryEnhancement() {
        return Array.isArray(this.ownedRelics) && this.ownedRelics.includes('relic_sage_apothecary');
    },

    _ui_getPotionAlchemyBonusCharges() {
        if (!this._ui_hasSageApothecaryEnhancement()) return 0;
        const relic = (RELIC_DB || []).find(r => r && r.id === 'relic_sage_apothecary');
        return Math.max(1, Number(relic?.potionBonusCharges) || 1);
    },

    _ui_getPotionAlchemyFailRefundRatio() {
        const baseRatio = CONFIG.gameplay.potionAlchemyFailRefundRatio || 0.35;
        if (!this._ui_hasSageApothecaryEnhancement()) return baseRatio;
        const relic = (RELIC_DB || []).find(r => r && r.id === 'relic_sage_apothecary');
        return Math.max(baseRatio, Number(relic?.failRefundRatio) || 0.75);
    },

    _ui_getPotionRuneEntry(idx) {
        const entry = this.runeInventory && this.runeInventory[idx];
        if (!entry) return null;
        const id = getRuneId(entry);
        const def = RUNE_DB.find(r => r.id === id);
        if (!def) return null;
        return {
            index: idx,
            id,
            def,
            level: (typeof entry === 'object' && entry.level) ? entry.level : 1,
            element: def.element || def.baseStat,
        };
    },

    _ui_getSelectedPotionRunes() {
        if (!this._selectedPotionRuneIndices) this._selectedPotionRuneIndices = new Set();
        const len = this.runeInventory ? this.runeInventory.length : 0;
        for (const idx of Array.from(this._selectedPotionRuneIndices)) {
            if (idx >= len) this._selectedPotionRuneIndices.delete(idx);
        }
        return Array.from(this._selectedPotionRuneIndices)
            .sort((a, b) => a - b)
            .map(idx => this._ui_getPotionRuneEntry(idx))
            .filter(Boolean);
    },

    _ui_estimatePotionRuneValue(runeInfo) {
        const rarityBonus = { common: 6, rare: 9, epic: 13, legendary: 18 }[runeInfo.def.rarity] || 6;
        return rarityBonus * Math.max(1, runeInfo.level || 1);
    },

    _ui_hydratePotionRuneRecord(runeInfo) {
        if (!runeInfo) return null;
        const id = runeInfo.id || getRuneId(runeInfo);
        const def = runeInfo.def || RUNE_DB.find(r => r.id === id);
        if (!id || !def) return null;
        return {
            id,
            def,
            level: Math.max(1, Number(runeInfo.level) || 1),
            element: runeInfo.element || def.element || def.baseStat,
        };
    },

    _ui_clonePotionNode(node) {
        return node ? JSON.parse(JSON.stringify(node)) : null;
    },

    _ui_countPotionSpellNodes(node) {
        if (!node) return 0;
        const children = Array.isArray(node.children) ? node.children : [];
        return 1 + children.reduce((sum, child) => sum + this._ui_countPotionSpellNodes(child), 0);
    },

    _ui_resetPotionNodeForm(draft = null) {
        const target = draft || this._ui_getPotionAlchemyDraft();
        const form = getPotionFormOption('bottle', null);
        target.formId = form.formId;
        target.nestingMode = form.nestingMode;
        target.slotType = form.slotType;
    },

    _ui_buildPotionResultFromSpellTree(spellTree, extras = {}) {
        const draft = this._ui_getPotionAlchemyDraft();
        const root = this._ui_clonePotionNode(spellTree?.root || draft.root);
        const { resultRunes: explicitResultRunes, ...resultExtras } = extras;
        const refundRunes = Array.isArray(explicitResultRunes) && explicitResultRunes.length > 0
            ? explicitResultRunes
            : this._ui_getPotionAlchemyLedgerRunes();
        const elements = refundRunes.map(r => r.element);
        const levelSum = refundRunes.reduce((sum, r) => sum + (r.level || 1), 0);
        const refund = Math.floor(
            refundRunes.reduce((sum, r) => sum + this._ui_estimatePotionRuneValue(r), 0)
            * this._ui_getPotionAlchemyFailRefundRatio()
        );
        if (!root) {
            return {
                success: false,
                status: 'pending',
                reason: 'No stable potion structure exists.',
                refund,
                elements,
                levelSum,
            };
        }
        const validation = validatePotionSpellTree({ root });
        if (!validation.ok) {
            return {
                success: false,
                status: extras.status || 'collapse',
                rejectedBy: 'potion_nesting',
                reason: validation.reason || 'Potion spell tree collapsed.',
                validation,
                spellTree: { root },
                refund,
                elements,
                levelSum,
            };
        }
        const potion = (POTION_SPELL_DB || []).find(p => p.id === root.potionId);
        if (!potion) {
            return {
                success: false,
                status: 'collapse',
                rejectedBy: 'potion_compatibility',
                ruleId: 'missing_compatibility_potion',
                reason: 'Stable potion structure has no compatible release entry.',
                spellTree: { root },
                refund,
                elements,
                levelSum,
            };
        }
        const runeCount = Math.max(1, refundRunes.length);
        const quality = Math.max(1, Math.min(3, Math.floor((levelSum || runeCount) / runeCount)));
        const purityBonus = elements.length > 0 && elements.every(e => e === elements[0]) ? 1 : 0;
        const qualityBonus = quality >= 3 ? 1 : 0;
        const relicBonusCharges = this._ui_getPotionAlchemyBonusCharges();
        const maxCharges = (potion.maxCharges || 3) + relicBonusCharges;
        const charges = Math.max(1, Math.min(maxCharges, (potion.baseCharges || 1) + purityBonus + qualityBonus + relicBonusCharges));
        return {
            success: true,
            potion,
            quality,
            charges,
            maxCharges,
            sourceRunes: refundRunes,
            form: getPotionFormOption(root.formId || 'bottle', root.slotType || null),
            spellTree: { root },
            validation,
            nodeCount: this._ui_countPotionSpellNodes(root),
            elements,
            levelSum,
            refund,
            ...resultExtras,
        };
    },

    _ui_buildPotionTreeCandidate(node) {
        const draft = this._ui_getPotionAlchemyDraft();
        const incoming = this._ui_clonePotionNode(node);
        incoming.children = Array.isArray(incoming.children) ? incoming.children : [];
        if (!draft.root) {
            const spellTree = { root: incoming };
            return {
                node: incoming,
                spellTree,
                validation: validatePotionSpellTree(spellTree),
                attachRuleId: null,
            };
        }
        const root = this._ui_clonePotionNode(draft.root);
        root.children = Array.isArray(root.children) ? root.children : [];
        const edge = validatePotionNesting(root, incoming, root.children);
        if (!edge.ok) {
            return {
                node: incoming,
                spellTree: { root: { ...root, children: root.children.concat([incoming]) } },
                validation: edge,
                attachRuleId: edge.ruleId || edge.code || null,
            };
        }
        incoming.attachRuleId = edge.ruleId || edge.code || null;
        root.children = root.children.concat([incoming]);
        const spellTree = { root };
        return {
            node: incoming,
            spellTree,
            validation: validatePotionSpellTree(spellTree),
            attachRuleId: incoming.attachRuleId,
        };
    },

    _ui_commitPotionAlchemyNode(result) {
        if (!result || !result.success || !result.spellTree?.root) return false;
        const draft = this._ui_getPotionAlchemyDraft();
        draft.root = this._ui_clonePotionNode(result.spellTree.root);
        draft.pendingRunes = [];
        draft.nodeSeq = this._ui_countPotionSpellNodes(draft.root);
        draft.state = 'form_ready';
        draft.collapseLocked = false;
        this._ui_resetPotionNodeForm(draft);
        return true;
    },

    _ui_resolvePotionRecipe(selectedRunes) {
        const runes = selectedRunes || [];
        const draft = this._ui_getPotionAlchemyDraft();
        const ledgerRunes = this._ui_getPotionAlchemyLedgerRunes();
        const refundRunes = ledgerRunes.length > 0 ? ledgerRunes : runes;
        const refund = Math.floor(
            refundRunes.reduce((sum, r) => sum + this._ui_estimatePotionRuneValue(r), 0)
            * this._ui_getPotionAlchemyFailRefundRatio()
        );
        const elements = refundRunes.map(r => r.element);
        const levelSum = refundRunes.reduce((sum, r) => sum + (r.level || 1), 0);
        const contentResult = resolvePotionSpellContent(runes, RUNEWORD_DB);

        if (!contentResult.success) {
            const collapse = !!draft.root && contentResult.status !== 'pending';
            return {
                success: false,
                reason: contentResult.reason || `未形成稳定结构。确认后会消耗符文并返还 ${refund} 局内碎片（仅本局）。`,
                refund,
                elements,
                levelSum,
                sourceRunes: contentResult.sourceRunes || [],
                status: collapse ? 'collapse' : (contentResult.status || 'rejected'),
                rejectedBy: collapse ? 'potion_nesting' : (contentResult.rejectedBy || (contentResult.status === 'rejected' ? 'spell_content' : null)),
                ruleId: contentResult.ruleId || contentResult.code || null,
                collapse,
            };
        }

        const choose = (id) => (POTION_SPELL_DB || []).find(p => p.id === id);
        const potion = choose(contentResult.compatibilityPotionId || contentResult.potionId);
        if (!potion) {
            return {
                success: false,
                reason: '隐藏法术缺少静态药剂兼容释放入口。',
                refund,
                elements,
                levelSum,
                sourceRunes: contentResult.sourceRunes || [],
                status: 'rejected',
                rejectedBy: 'potion_compatibility',
                ruleId: 'missing_compatibility_potion',
            };
        }

        const form = getPotionFormOption(draft.formId || potion.formId || 'bottle', draft.slotType || null);
        const sourceRunes = contentResult.sourceRunes || runes.map(r => ({ id: r.id, level: r.level, element: r.element }));
        const node = {
            nodeId: draft.root ? `node_${(Number(draft.nodeSeq) || this._ui_countPotionSpellNodes(draft.root) || 1) + 1}` : 'node_root',
            potionId: potion.id,
            spellContentId: contentResult.spellContentId,
            spellType: contentResult.spellType,
            formId: form.formId,
            nestingMode: draft.nestingMode || form.nestingMode,
            slotType: form.slotType,
            sourceRunes,
            children: [],
        };
        const candidate = this._ui_buildPotionTreeCandidate(node);
        if (!candidate.validation.ok) {
            return {
                success: false,
                reason: candidate.validation.reason || 'Potion form rejected this spell content.',
                rejectedBy: 'potion_nesting',
                validation: candidate.validation,
                form,
                spellTree: candidate.spellTree,
                elements,
                levelSum,
                refund,
                status: draft.root ? 'collapse' : 'rejected',
                collapse: !!draft.root,
                attachRuleId: candidate.attachRuleId,
            };
        }
        const treeResult = this._ui_buildPotionResultFromSpellTree(candidate.spellTree, {
            resultRunes: refundRunes,
            spellContent: contentResult.spellContent,
            spellContentId: contentResult.spellContentId,
            runewordId: contentResult.runewordId,
            spellType: contentResult.spellType,
            compatibilityPotionId: contentResult.compatibilityPotionId,
            ruleId: contentResult.ruleId,
            form,
            node: candidate.node,
            isNested: !!draft.root,
            attachRuleId: candidate.attachRuleId,
        });
        return {
            ...treeResult,
            refund,
        };
    },

    _ui_getPotionAlchemyDraft() {
        if (!this._potionAlchemyDraft) {
            this._potionAlchemyDraft = {
                state: 'empty',
                consumedRunes: [],
                pendingRunes: [],
                root: null,
                nodeSeq: 0,
                formId: 'bottle',
                nestingMode: 'shatter',
                slotType: null,
            };
        }
        if (!Array.isArray(this._potionAlchemyDraft.consumedRunes)) {
            this._potionAlchemyDraft.consumedRunes = [];
        }
        this._potionAlchemyDraft.consumedRunes = this._potionAlchemyDraft.consumedRunes
            .map(rune => this._ui_hydratePotionRuneRecord(rune))
            .filter(Boolean);
        if (!Array.isArray(this._potionAlchemyDraft.pendingRunes)) {
            this._potionAlchemyDraft.pendingRunes = this._potionAlchemyDraft.root
                ? []
                : this._potionAlchemyDraft.consumedRunes.slice(-POTION_SPELL_CONTENT_RUNE_COUNT);
        }
        this._potionAlchemyDraft.pendingRunes = this._potionAlchemyDraft.pendingRunes
            .map(rune => this._ui_hydratePotionRuneRecord(rune))
            .filter(Boolean);
        if (this._potionAlchemyDraft.root && !Array.isArray(this._potionAlchemyDraft.root.children)) {
            this._potionAlchemyDraft.root.children = [];
        }
        if (!Number.isFinite(Number(this._potionAlchemyDraft.nodeSeq))) {
            this._potionAlchemyDraft.nodeSeq = this._ui_countPotionSpellNodes(this._potionAlchemyDraft.root);
        }
        const form = getPotionFormOption(this._potionAlchemyDraft.formId || 'bottle', this._potionAlchemyDraft.slotType || null);
        this._potionAlchemyDraft.formId = form.formId;
        this._potionAlchemyDraft.nestingMode = form.nestingMode;
        this._potionAlchemyDraft.slotType = form.slotType;
        return this._potionAlchemyDraft;
    },

    _ui_resetPotionAlchemyDraft() {
        this._potionAlchemyDraft = {
            state: 'empty',
            consumedRunes: [],
            pendingRunes: [],
            root: null,
            nodeSeq: 0,
            formId: 'bottle',
            nestingMode: 'shatter',
            slotType: null,
        };
        if (!this._selectedPotionRuneIndices) this._selectedPotionRuneIndices = new Set();
        this._selectedPotionRuneIndices.clear();
    },

    _ui_getPotionDraftRunes() {
        const draft = this._ui_getPotionAlchemyDraft();
        return (draft.pendingRunes || []).filter(Boolean);
    },

    _ui_getPotionAlchemyLedgerRunes() {
        const draft = this._ui_getPotionAlchemyDraft();
        return (draft.consumedRunes || []).filter(Boolean);
    },

    _ui_renderPotionDraftRunes() {
        const container = document.getElementById('potion-draft-runes');
        const workbench = document.getElementById('potion-alchemy-workbench');
        const draft = this._ui_getPotionAlchemyDraft();
        const runes = this._ui_getPotionDraftRunes();
        const nodeCount = this._ui_countPotionSpellNodes(draft.root);
        if (workbench) workbench.dataset.draftState = draft.state || 'empty';
        if (!container) return;
        container.innerHTML = '';
        for (let i = 0; i < POTION_SPELL_CONTENT_RUNE_COUNT; i++) {
            const rune = runes[i];
            const slot = document.createElement('div');
            slot.className = `potion-draft-rune${rune ? '' : ' is-empty'}`;
            if (rune) {
                slot.innerHTML = `
                    <div class="potion-draft-rune__icon">${_ui_buildRuneIconHTML(rune.def, rune.level)}</div>
                `;
                slot.title = `${rune.def?.name || rune.id || '符文'}（${rune.level || 1}级，已消耗）`;
            } else {
                slot.innerHTML = '<span class="potion-draft-rune__empty-dot"></span>';
                slot.title = '空投料槽';
            }
            container.appendChild(slot);
        }
        if (nodeCount > 0) {
            const stableNode = document.createElement('div');
            stableNode.className = 'potion-draft-rune potion-draft-rune--stable-node';
            stableNode.innerHTML = '<span class="potion-unknown-node" aria-hidden="true"></span>';
            stableNode.title = `未知稳定节点 x${nodeCount}`;
            container.appendChild(stableNode);
        }
    },

    _ui_renderPotionFormControls(result = null) {
        const container = document.getElementById('potion-form-controls');
        if (!container) return;
        const draft = this._ui_getPotionAlchemyDraft();
        const selected = getPotionFormOption(draft.formId || 'bottle', draft.slotType || null);
        container.innerHTML = POTION_FORM_OPTIONS.map(option => {
            const active = selected.formId === option.formId && (selected.slotType || null) === (option.slotType || null);
            const hiddenSpellType = result?.spellType || result?.spellContent?.spellType || result?.potion?.spellType || null;
            const disabledBySpell = !!(hiddenSpellType && !option.spellTypes.includes(hiddenSpellType));
            const title = disabledBySpell ? '当前隐藏结构被此法阵排斥。' : option.label;
            const className = [
                'potion-form-option rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors',
                active ? 'is-active border-emerald-400/70 bg-emerald-900/30 text-emerald-100' : 'border-slate-700/60 bg-slate-900/50 text-slate-400 hover:border-slate-500/70',
                disabledBySpell ? 'is-rejected opacity-45' : '',
            ].filter(Boolean).join(' ');
            return `
                <button type="button"
                    class="${className}"
                    data-form-id="${_ui_escapeHtml(option.formId)}"
                    data-slot-type="${_ui_escapeHtml(option.slotType || '')}"
                    title="${_ui_escapeHtml(title)}"
                    onclick="game.ui_selectPotionForm('${option.formId}', ${option.slotType ? `'${option.slotType}'` : 'null'})">
                    ${_ui_escapeHtml(option.label)}
                </button>
            `;
        }).join('');
    },

    _ui_commitPotionAlchemyChange(change) {
        const runeLoadoutBefore = JSON.stringify([this.runeGrid, this.runeInventory]);
        const runeInventory = this.runeInventory.slice();
        const selected = new Set(this._selectedPotionRuneIndices);
        const potionAlchemyBefore = {
            potionAlchemyDraft: this._ui_clonePotionNode(this._potionAlchemyDraft),
            preparedPotionSpell: this.preparedPotionSpell,
            knownPotionSpellIds: this.knownPotionSpellIds?.slice(),
            potionRecipeHistory: this.potionRecipeHistory?.slice(),
            runFragments: this.runFragments,
        };
        try {
            change();
            if (this.sys_saveRunState?.({ runeLoadoutBefore, potionAlchemyBefore }) === true) return true;
        } catch (error) {
            console.error('[RuneLauncher] 药剂炼成存档失败:', error);
        }

        this.runeInventory = runeInventory;
        this._selectedPotionRuneIndices = selected;
        this._potionAlchemyDraft = potionAlchemyBefore.potionAlchemyDraft;
        this.preparedPotionSpell = potionAlchemyBefore.preparedPotionSpell;
        this.knownPotionSpellIds = potionAlchemyBefore.knownPotionSpellIds;
        this.potionRecipeHistory = potionAlchemyBefore.potionRecipeHistory;
        this.runFragments = potionAlchemyBefore.runFragments;
        this._ui_showPotionActionResult('当前无法保存，本次炼成操作未生效。', 'error');
        return false;
    },

    ui_selectPotionForm(formId, slotType = null) {
        if (!this._ui_isPotionAlchemyUnlocked()) return;
        const form = getPotionFormOption(formId || 'bottle', slotType || null);
        const draft = this._ui_getPotionAlchemyDraft();
        if (draft.collapseLocked) {
            showToast('结构已坍塌，先领取失败返还。');
            return;
        }
        if (draft.formId === form.formId && draft.slotType === form.slotType) return;
        if (!this._ui_commitPotionAlchemyChange(() => {
            draft.formId = form.formId;
            draft.nestingMode = form.nestingMode;
            draft.slotType = form.slotType;
        })) return;
        this._ui_updatePotionAlchemyPreview();
    },

    _ui_getPotionInterruptMessage(context = 'manual') {
        const prefixMap = {
            close_launcher: '关闭炼金台会中断本次炼成。',
            switch_tab: '切出药剂炼成会中断本次炼成。',
            enter_combat: '进入战斗前会中断本次炼成。',
            manual: '放弃本次炼成？',
        };
        const prefix = prefixMap[context] || prefixMap.manual;
        return `${prefix} 已投入符文不会返还，只按失败规则返还局内碎片（仅本局）。确认继续？`;
    },

    _ui_abortPotionAlchemyDraft(context = 'manual') {
        const ledgerRunes = this._ui_getPotionAlchemyLedgerRunes();
        if (ledgerRunes.length <= 0) {
            this._ui_resetPotionAlchemyDraft();
            return { aborted: false, refund: 0 };
        }
        const refund = this._ui_calcPotionDraftRefund(ledgerRunes, null);
        const committed = this._ui_commitPotionAlchemyChange(() => {
            this.runFragments = (this.runFragments || 0) + refund;
            this.potionRecipeHistory = [...(this.potionRecipeHistory || []), {
                outcome: 'aborted',
                context,
                refund,
                round: this.round || 1,
                consumedRunes: ledgerRunes.length,
            }].slice(-10);
            this._ui_resetPotionAlchemyDraft();
        });
        if (!committed) return { aborted: false, refund: 0 };
        this._ui_showPotionActionResult(`炼成中断，返还 ${refund} 局内碎片（仅本局）；已投入符文不返还`, 'error');
        showToast(`炼成中断，返还 ${refund} 局内碎片（仅本局）；符文不返还。`);
        this._ui_renderPotionAlchemyInventory();
        this._ui_updatePotionAlchemyPreview();
        this.sys_retryPotionBlockedContinuation?.();
        return { aborted: true, refund };
    },

    ui_handlePotionAlchemyInterrupt(context = 'manual', options = {}) {
        const ledgerRunes = this._ui_getPotionAlchemyLedgerRunes();
        if (ledgerRunes.length <= 0) return true;
        const shouldConfirm = options.confirm !== false;
        if (!shouldConfirm) return this._ui_abortPotionAlchemyDraft(context).aborted;
        if (typeof this.ui_showConfirmModal !== 'function') return false;
        const msg = this._ui_getPotionInterruptMessage(context);
        // 切页入口只传入上下文，在确认框接管焦点前记下触发的页签。
        const trigger = typeof document !== 'undefined'
            ? document.defaultView?.event?.currentTarget || document.activeElement : null;
        const targetTab = trigger?.id?.match(/^rune-tab-(launcher|codex|management)$/)?.[1];
        this.ui_showConfirmModal({
            title: '中断炼成确认',
            message: msg,
            confirmText: '确认中断',
            cancelText: '继续炼成',
            danger: true,
            onCancel: () => this._ui_showPotionActionResult('炼成仍保留在炉内；已投入符文仍不能撤回。', 'error'),
            onConfirm: () => {
                if (!this._ui_abortPotionAlchemyDraft(context).aborted) return;
                if (context === 'close_launcher') this.ui_closeRuneLauncher();
                if (context === 'switch_tab') this.ui_switchRuneTab(targetTab || 'launcher');
            },
        });
        // 打开确认框不等于允许离开。战斗入口由中断成功后的续接逻辑恢复。
        return false;
    },

    _ui_calcPotionDraftRefund(runes, result = null) {
        if (result && typeof result.refund === 'number') return Math.max(0, result.refund);
        return Math.floor(
            (runes || []).reduce((sum, r) => sum + this._ui_estimatePotionRuneValue(r), 0)
            * this._ui_getPotionAlchemyFailRefundRatio()
        );
    },

    _ui_consumePotionRune(idx) {
        if (!this._ui_isPotionAlchemyUnlocked()) return;
        if (!Array.isArray(this.runeInventory) || idx < 0 || idx >= this.runeInventory.length) return;
        const info = this._ui_getPotionRuneEntry(idx);
        if (!info) return;
        const draft = this._ui_getPotionAlchemyDraft();
        if (draft.collapseLocked || draft.state === 'failed') {
            showToast('结构坍塌，先领取失败返还。');
            return;
        }
        const currentResult = (draft.pendingRunes || []).length >= POTION_SPELL_CONTENT_RUNE_COUNT
            ? this._ui_resolvePotionRecipe(this._ui_getPotionDraftRunes()) : null;
        if (currentResult && !currentResult.success) {
            const rejected = currentResult.rejectedBy === 'potion_nesting' && currentResult.status !== 'collapse';
            if (!this._ui_commitPotionAlchemyChange(() => {
                draft.state = rejected ? 'form_rejected' : 'failed';
                draft.collapseLocked = !rejected;
            })) return;
            this._ui_updatePotionAlchemyPreview();
            showToast(rejected ? '先调整法阵，再继续投料。' : '结构坍塌，已投入符文不返还。');
            return;
        }
        if (!this._ui_commitPotionAlchemyChange(() => {
            if (currentResult) this._ui_commitPotionAlchemyNode(currentResult);
            this.runeInventory.splice(idx, 1);
            const consumed = {
                id: info.id,
                def: info.def,
                level: info.level,
                element: info.element,
            };
            draft.consumedRunes.push(consumed);
            draft.pendingRunes.push(consumed);
            draft.state = draft.pendingRunes.length >= POTION_SPELL_CONTENT_RUNE_COUNT ? 'spell_ready' : 'feeding';
        })) return;
        showToast(`投入符文：${info.def.name} Lv.${info.level}`);
        this._ui_renderPotionAlchemyInventory();
        this._ui_updatePotionAlchemyPreview();
        this._ui_updateRuneInventoryDisplay();
        try { audio.playTone(620, 'triangle', 0.05, 0.06); } catch (e) {}
    },

    ui_updatePotionAlchemyPanel() {
        const unlocked = this._ui_isPotionAlchemyUnlocked();
        const tabPotion = document.getElementById('rune-tab-potion');
        const panel = document.getElementById('rune-potion-panel');
        const locked = document.getElementById('potion-alchemy-locked');
        const workbench = document.getElementById('potion-alchemy-workbench');
        if (tabPotion) {
            tabPotion.hidden = !unlocked;
            tabPotion.style.display = unlocked ? '' : 'none';
        }
        if (!panel) return;
        if (!unlocked) {
            if (locked) locked.classList.remove('hidden');
            if (workbench) workbench.classList.add('hidden');
            if (!panel.classList.contains('hidden')) this.ui_switchRuneTab('launcher');
            return;
        }
        if (locked) locked.classList.add('hidden');
        if (workbench) workbench.classList.remove('hidden');
        this._ui_renderPotionCurrent();
        this._ui_renderAlchemyNotes();
        this._ui_renderPotionAlchemyInventory();
        this._ui_renderPotionDraftRunes();
        this._ui_renderPotionFormControls();
        this._ui_updatePotionAlchemyPreview();
    },

    _ui_renderPotionCurrent() {
        const el = document.getElementById('potion-current-card');
        if (!el) return;
        const prepared = this.preparedPotionSpell;
        const def = prepared ? (POTION_SPELL_DB || []).find(p => p.id === prepared.potionId) : null;
        const hasEnhancement = this._ui_hasSageApothecaryEnhancement();
        const statusSummary = !def
            ? '空药剂槽 · 投入 3 枚符文调制零灵能战备法术'
            : `${def.name}（${Math.max(0, prepared.charges || 0)}/${Math.max(1, prepared.maxCharges || def.maxCharges || 1)}）`;
        const detailItems = !def
            ? [
                { label: '槽位说明', value: '炼成后会显示在战斗技能栏（不消耗灵能）。', tone: 'main' },
                { label: '炼成规则', value: hasEnhancement ? '贤者药匣生效：药剂初始装药 +1 · 失败返还 75%' : '药剂/合技炼成常驻开放：投入 3 枚符文调制零灵能消耗的战备法术。' },
            ]
            : [
                { label: '药剂效果', value: def.desc || '', tone: 'main' },
                { label: '覆盖提示', value: '封装新药剂会弃置当前剩余装药，不返还。', tone: 'warn' },
                ...(hasEnhancement ? [{ label: '贤者药匣', value: '装药 +1 · 失败返还 75%', tone: 'gold' }] : []),
            ];

        if (!def) {
            el.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="potion-bottle-slot is-empty" aria-hidden="true"></span>
                        <div class="min-w-0">
                            <div class="text-sm font-bold" style="color:#f0f3f5;">空药剂槽</div>
                            <div class="text-[11px] truncate" style="color:#cbd3dc;">${_ui_escapeHtml(statusSummary)}</div>
                        </div>
                    </div>
                    <button type="button" data-potion-current-info="true" aria-label="查看药剂槽说明" style="flex:0 0 auto;min-width:24px;min-height:24px;padding:0 5px;background:#1c222e;border:1px solid #4a576c;border-radius:0px;color:#f3dfaa;font-size:12px;font-weight:700;cursor:pointer;">ⓘ</button>
                </div>
            `;
        } else {
            const maxCharges = Math.max(1, prepared.maxCharges || def.maxCharges || 1);
            const charges = Math.max(0, prepared.charges || 0);
            const fillPct = Math.max(0, Math.min(100, Math.round((charges / maxCharges) * 100)));
            el.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                        <span class="potion-bottle-slot is-filled" style="--potion-liquid:${def.color || '#2dd4bf'}; --potion-fill:${fillPct}%;" aria-hidden="true">
                            <span class="potion-bottle-slot__liquid"></span>
                            <span class="potion-bottle-slot__icon">${renderAttrSvgIcon('fusion', { color: def.color })}</span>
                        </span>
                        <div class="min-w-0 flex-1">
                            <div class="text-sm font-bold truncate" style="color:${def.color || '#f0f3f5'}">${def.name}</div>
                            <div class="text-[11px] truncate" style="color:#cbd3dc;">装药 ${charges}/${maxCharges}${hasEnhancement ? ' · 贤者药匣加成' : ''}</div>
                            ${def.desc ? `<div class="text-[11px] leading-snug mt-0.5" style="color:#94a3b8;">${_ui_escapeHtml(def.desc)}</div>` : ''}
                        </div>
                    </div>
                    <button type="button" data-potion-current-info="true" aria-label="查看当前药剂详情" style="flex:0 0 auto;min-width:24px;min-height:24px;padding:0 5px;background:#1c222e;border:1px solid #4a576c;border-radius:0px;color:#f3dfaa;font-size:12px;font-weight:700;cursor:pointer;">ⓘ</button>
                </div>
            `;
        }
        const curInfoBtn = el.querySelector('[data-potion-current-info="true"]');
        if (curInfoBtn) {
            curInfoBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                openInfoBubble(curInfoBtn, {
                    title: def ? def.name : '药剂炼成槽',
                    badge: def ? `装药 ${Math.max(0, prepared.charges || 0)}/${Math.max(1, prepared.maxCharges || def.maxCharges || 1)}` : '零灵能战备',
                    items: detailItems,
                    categoryId: 'potion',
                    showCodex: true,
                    game: this,
                });
            });
        }
    },

    _ui_renderAlchemyNotes() {
        const container = document.getElementById('potion-alchemy-notes');
        const countEl = document.getElementById('potion-notes-count');
        if (!container) return;
        const allPotions = POTION_SPELL_DB || [];
        const knownIds = new Set(this.knownPotionSpellIds || []);
        const knownPotions = allPotions.filter(p => p && knownIds.has(p.id));
        if (countEl) countEl.textContent = `${knownPotions.length} / ${allPotions.length}`;
        if (knownPotions.length === 0) {
            container.innerHTML = '<div class="potion-notes-empty">尚无记录。完成一次封装后，药剂会写入笔记。</div>';
            return;
        }
        container.innerHTML = knownPotions.map(potion => `
            <div class="potion-note-entry">
                <div class="potion-note-entry__icon">${renderAttrSvgIcon('fusion', { color: potion.color })}</div>
                <div class="potion-note-entry__body">
                    <div class="potion-note-entry__name" style="color:${potion.color || '#e2e8f0'}">${potion.name}</div>
                    <div class="potion-note-entry__meta">装药 ${potion.baseCharges || 1}-${potion.maxCharges || potion.baseCharges || 1} · 已揭示</div>
                    <div class="potion-note-entry__desc">${potion.desc || '已记录的炼金药剂。'}</div>
                </div>
            </div>
        `).join('');
    },

    _ui_renderPotionAlchemyInventory() {
        const container = document.getElementById('potion-rune-inventory');
        const emptyEl = document.getElementById('potion-rune-empty');
        const countEl = document.getElementById('potion-rune-selected-count');
        if (!container) return;
        if (!this._selectedPotionRuneIndices) this._selectedPotionRuneIndices = new Set();
        const draft = this._ui_getPotionAlchemyDraft();
        Array.from(container.children).forEach(child => {
            if (child.id !== 'potion-rune-empty') child.remove();
        });
        if (countEl) countEl.textContent = `本节点 ${(draft.pendingRunes || []).length} / ${POTION_SPELL_CONTENT_RUNE_COUNT} · 炉中 ${(draft.consumedRunes || []).length}`;
        if (!this.runeInventory || this.runeInventory.length === 0) {
            if (emptyEl) emptyEl.classList.remove('hidden');
            return;
        }
        if (emptyEl) emptyEl.classList.add('hidden');

        this.runeInventory.forEach((runeEntry, idx) => {
            const info = this._ui_getPotionRuneEntry(idx);
            if (!info) return;
            const card = document.createElement('button');
            card.type = 'button';
            card.setAttribute('aria-label', `投入 ${info.def.name} Lv.${info.level}，符文投入后不可撤回`);
            card.className = [
                'rune-list-card w-full cursor-pointer select-none text-left',
            ].join(' ');
            const pStat = _ui_getStatInfo(info.def?.baseStat || info.element);
            card.innerHTML = `
                <div class="rune-list-card__icon" style="font-size:22px;">${_ui_buildRuneIconHTML(info.def, info.level)}</div>
                <div class="rune-list-card__body">
                    <div class="rune-list-card__title">${info.def.name}</div>
                    <div class="rune-list-card__meta">${renderAttrSvgIcon(info.def.element)} ${pStat.name}</div>
                </div>
                <span class="text-emerald-300 text-[10px] shrink-0">投入</span>
            `;
            card.addEventListener('click', () => {
                this._ui_consumePotionRune(idx);
            });
            container.appendChild(card);
        });
    },

    ui_continuePotionAlchemy() {
        const inventory = document.getElementById('potion-rune-inventory');
        const nextRune = inventory?.querySelector('button:not([disabled])');
        if (!nextRune) {
            showToast('库存中没有可继续投入的符文。');
            return false;
        }
        nextRune.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        nextRune.focus?.();
        showToast('请选择下一枚符文继续投料；投入后不可撤回。');
        return true;
    },

    /**
     * 更新钉板符文融合摘要，让发射器配置页能看到采集侧的词条线索。
     * 该摘要只读现有 pegStates / pegs，不改变 3x3 词条解析或采集结算。
     * @private
     */
    _ui_updatePinboardFusionDisplay() {
        const summaryEl = document.getElementById('rune-pinboard-fusion-summary');
        const totalEl = document.getElementById('rune-pinboard-fusion-total');
        const listEl = document.getElementById('rune-pinboard-fusion-list');
        if (!summaryEl || !listEl) return;

        const summary = (typeof this._moduleEditor_collectFusionSummary === 'function')
            ? this._moduleEditor_collectFusionSummary()
            : { entries: [], totalCount: 0, totalLevel: 0 };
        const entries = Array.isArray(summary.entries) ? summary.entries : [];
        listEl.innerHTML = '';

        if (entries.length <= 0) {
            summaryEl.classList.add('hidden');
            if (totalEl) totalEl.textContent = '0';
            return;
        }

        summaryEl.classList.remove('hidden');
        if (totalEl) totalEl.textContent = `${summary.totalCount || 0} 钉 / Lv.${summary.totalLevel || 0}`;

        entries.slice(0, 4).forEach(item => {
            const statInfo = _ui_getStatInfo(item.element);
            const runeIds = Array.isArray(item.runeIds) && item.runeIds.length > 0
                ? item.runeIds
                : RUNE_DB.filter(r => r.element === item.element || r.baseStat === item.element).map(r => r.id);
            const hintNames = [];
            runeIds.forEach(runeId => {
                const hints = (typeof this._moduleEditor_getRunewordHintsForRune === 'function')
                    ? this._moduleEditor_getRunewordHintsForRune(runeId, 4)
                    : (RUNEWORD_DB || [])
                        .filter(rw => Array.isArray(rw.pattern) && rw.pattern.includes(runeId))
                        .slice(0, 4)
                        .map(rw => rw.name || rw.id);
                hints.forEach(name => {
                    if (name && !hintNames.includes(name)) hintNames.push(name);
                });
            });

            const card = document.createElement('div');
            card.className = 'rune-list-card rune-list-card--pinboard';
            const hintsText = hintNames.length > 0
                ? `发射器可用线索：${hintNames.slice(0, 4).join(' / ')}`
                : '暂无直接词条线索，可作为采集属性补强。';
            card.innerHTML = `
                <div class="rune-list-card__body">
                    <div class="rune-list-card__title">${_ui_escapeHtml(statInfo.icon || '')} ${_ui_escapeHtml(statInfo.name || item.element)} <span class="text-xs text-cyan-300 font-normal">x${item.count || 0}</span></div>
                    <div class="rune-list-card__meta">采集命中后写入弹药属性；3×3 词条仍在配置区激活。</div>
                    <div class="text-[10px] text-amber-300 mt-1">${_ui_escapeHtml(hintsText)}</div>
                </div>
                <span class="text-cyan-300 text-xs font-bold whitespace-nowrap">Lv.${item.levelTotal || 0}</span>
            `;
            listEl.appendChild(card);
        });
    },

    _ui_updatePotionAlchemyPreview() {
        const preview = document.getElementById('potion-preview-card');
        const confirmBtn = document.getElementById('potion-confirm-btn');
        if (!preview || !confirmBtn) return;
        let continueBtn = document.getElementById('potion-continue-btn');
        if (!continueBtn) {
            continueBtn = document.createElement('button');
            continueBtn.id = 'potion-continue-btn';
            continueBtn.type = 'button';
            continueBtn.textContent = '继续投料（选择符文）';
            continueBtn.className = 'hidden w-full mt-2 py-2 px-3 rounded-xl text-sm font-bold bg-slate-800/80 text-amber-200 border border-amber-500/40 hover:bg-slate-700/80 cursor-pointer transition-all duration-200';
            continueBtn.setAttribute('aria-controls', 'potion-rune-inventory');
            continueBtn.addEventListener('click', () => this.ui_continuePotionAlchemy());
            confirmBtn.parentElement?.appendChild(continueBtn);
        }
        const setContinueVisible = visible => {
            if (visible) continueBtn.classList.remove('hidden');
            else continueBtn.classList.add('hidden');
            continueBtn.disabled = !visible;
            continueBtn.setAttribute('aria-hidden', visible ? 'false' : 'true');
        };
        setContinueVisible(false);
        const draftRunes = this._ui_getPotionDraftRunes();
        const draft = this._ui_getPotionAlchemyDraft();
        const result = draftRunes.length > 0
            ? this._ui_resolvePotionRecipe(draftRunes)
            : (draft.root ? this._ui_buildPotionResultFromSpellTree({ root: draft.root }) : this._ui_resolvePotionRecipe(draftRunes));
        const nodeCount = result.nodeCount || this._ui_countPotionSpellNodes(result.spellTree?.root || draft.root);
        const stableNodesHtml = Array.from({ length: Math.max(1, nodeCount || 1) }, () => '<span class="potion-unknown-node"></span>').join('<span class="potion-node-link"></span>');
        const restoredCopy = draft.restoredFromSave
            ? '<div class="text-xs text-amber-300 mt-1">已恢复上次未封装草稿；这些符文已被消耗，关闭或进入战斗会按中断处理。</div>'
            : '';
        this._ui_renderPotionFormControls(result);
        if (draft.root && draftRunes.length <= 0 && result.success) {
            draft.state = 'form_ready';
            draft.collapseLocked = false;
            this._ui_renderPotionDraftRunes();
            const restoredPlain = restoredCopy ? restoredCopy.replace(/<[^>]+>/g, '').trim() : '';
            _ui_renderPotionStatusRow(preview, {
                sigilClass: 'is-stable',
                statusText: '结构稳定，可以封装或继续投入',
                toneColor: '#6ee7b7',
                badgeLabel: `已入炉 ${(draft.consumedRunes || []).length} 枚`,
                detailItems: [
                    { label: '节点状态', value: '已形成未知稳定节点；继续投料会尝试接入新的隐藏节点。', tone: 'main' },
                    { label: '炉内消耗', value: `已入炉 ${(draft.consumedRunes || []).length} 枚符文，成本已支付。` },
                    ...(this.preparedPotionSpell ? [{ label: '覆盖提示', value: '封装会覆盖旧药剂；剩余装药不返还。', tone: 'warn' }] : []),
                    ...(restoredPlain ? [{ label: '恢复记录', value: restoredPlain }] : []),
                ],
                stableNodesHtml,
                game: this,
            });
            confirmBtn.disabled = false;
            confirmBtn.style.cssText = '';
            confirmBtn.className = 'w-full py-2 px-3 rounded-xl text-sm font-bold bg-emerald-700/70 text-emerald-100 border border-emerald-400/60 hover:bg-emerald-600/80 cursor-pointer transition-all duration-200 shadow-[0_0_8px_rgba(16,185,129,0.25)]';
            confirmBtn.textContent = this.preparedPotionSpell ? '手动接触并覆盖旧药剂' : '手动接触封装';
            setContinueVisible(true);
            return;
        }
        if (draftRunes.length < POTION_SPELL_CONTENT_RUNE_COUNT) {
            draft.state = draftRunes.length > 0 ? 'feeding' : 'empty';
            this._ui_renderPotionDraftRunes();
            const restoredPlain = restoredCopy ? restoredCopy.replace(/<[^>]+>/g, '').trim() : '';
            _ui_renderPotionStatusRow(preview, {
                sigilClass: 'is-feeding',
                statusText: `炉内尚未成法（已投 ${draftRunes.length} 枚）`,
                toneColor: '#cbd3dc',
                badgeLabel: '投料中',
                detailItems: [
                    { label: '投料说明', value: `已投入 ${draftRunes.length} 个符文。继续投料；投入符文不会返还。`, tone: 'main' },
                    ...(restoredPlain ? [{ label: '恢复记录', value: restoredPlain }] : []),
                ],
                game: this,
            });
            confirmBtn.disabled = true;
            confirmBtn.className = 'w-full py-2 px-3 text-sm font-bold cursor-not-allowed transition-all duration-200';
            confirmBtn.style.cssText = 'background:var(--ea-surface-1);color:var(--ea-text-muted);border:1px dashed var(--ea-border-default);border-radius:0px;opacity:1;';
            confirmBtn.textContent = '继续投料';
            return;
        }
        if (result.rejectedBy === 'potion_nesting' && result.status !== 'collapse') {
            this._ui_getPotionAlchemyDraft().state = 'form_rejected';
            this._ui_getPotionAlchemyDraft().collapseLocked = false;
            this._ui_renderPotionDraftRunes();
            const restoredPlain = restoredCopy ? restoredCopy.replace(/<[^>]+>/g, '').trim() : '';
            _ui_renderPotionStatusRow(preview, {
                sigilClass: 'is-rejected',
                statusText: '法阵排斥，无法封装',
                toneColor: '#fda4af',
                badgeLabel: '需调形态',
                detailItems: [
                    { label: '排斥原因', value: result.reason || '当前形态不能承载这组隐藏法术。', tone: 'warn' },
                    { label: '处理方式', value: '切换法阵形态后会重新校验；若中断，已投入符文不返还。' },
                    ...(restoredPlain ? [{ label: '恢复记录', value: restoredPlain }] : []),
                ],
                game: this,
            });
            confirmBtn.disabled = true;
            confirmBtn.className = 'w-full py-2 px-3 text-sm font-bold cursor-not-allowed transition-all duration-200';
            confirmBtn.style.cssText = 'background:var(--ea-surface-1);color:var(--ea-text-muted);border:1px dashed var(--ea-border-default);border-radius:0px;opacity:1;';
            confirmBtn.textContent = '调整法阵';
            return;
        }
        confirmBtn.disabled = false;
        confirmBtn.style.cssText = '';
        confirmBtn.className = 'w-full py-2 px-3 rounded-xl text-sm font-bold bg-emerald-700/70 text-emerald-100 border border-emerald-400/60 hover:bg-emerald-600/80 cursor-pointer transition-all duration-200 shadow-[0_0_8px_rgba(16,185,129,0.25)]';
        if (result.success) {
            this._ui_getPotionAlchemyDraft().state = 'form_ready';
            this._ui_renderPotionDraftRunes();
            const restoredPlain = restoredCopy ? restoredCopy.replace(/<[^>]+>/g, '').trim() : '';
            _ui_renderPotionStatusRow(preview, {
                sigilClass: 'is-stable',
                statusText: '结构稳定，可以封装',
                toneColor: '#6ee7b7',
                badgeLabel: `已投 ${draftRunes.length} 枚`,
                detailItems: [
                    { label: '揭示说明', value: '最终药剂会在手动接触后揭示。', tone: 'main' },
                    { label: '炉内消耗', value: `已投入 ${draftRunes.length} 个符文，成本已支付。` },
                    ...(this.preparedPotionSpell ? [{ label: '覆盖提示', value: '封装会覆盖旧药剂；剩余装药不返还。', tone: 'warn' }] : []),
                    ...(restoredPlain ? [{ label: '恢复记录', value: restoredPlain }] : []),
                ],
                stableNodesHtml,
                game: this,
            });
            confirmBtn.textContent = this.preparedPotionSpell ? '手动接触并覆盖旧药剂' : '手动接触封装';
            setContinueVisible(true);
        } else {
            if (result.status === 'pending') {
                this._ui_getPotionAlchemyDraft().state = 'feeding';
                this._ui_renderPotionDraftRunes();
                const restoredPlain = restoredCopy ? restoredCopy.replace(/<[^>]+>/g, '').trim() : '';
                _ui_renderPotionStatusRow(preview, {
                    sigilClass: 'is-feeding',
                    statusText: `结构未稳（炉内 ${draftRunes.length} 枚）`,
                    toneColor: '#fcd34d',
                    badgeLabel: '可继续投料',
                    detailItems: [
                        { label: '当前进度', value: `炉内已有 ${draftRunes.length} 个符文，但尚未形成可封装结构。`, tone: 'main' },
                        { label: '风险提示', value: '继续投入符文可能稳定，也可能坍塌。', tone: 'warn' },
                        ...(restoredPlain ? [{ label: '恢复记录', value: restoredPlain }] : []),
                    ],
                    game: this,
                });
                confirmBtn.disabled = true;
                confirmBtn.className = 'w-full py-2 px-3 text-sm font-bold cursor-not-allowed transition-all duration-200';
                confirmBtn.style.cssText = 'background:var(--ea-surface-1);color:var(--ea-text-muted);border:1px dashed var(--ea-border-default);border-radius:0px;opacity:1;';
                confirmBtn.textContent = '继续投料';
                return;
            }
            this._ui_getPotionAlchemyDraft().state = 'failed';
            this._ui_getPotionAlchemyDraft().collapseLocked = true;
            this._ui_renderPotionDraftRunes();
            const restoredPlain = restoredCopy ? restoredCopy.replace(/<[^>]+>/g, '').trim() : '';
            _ui_renderPotionStatusRow(preview, {
                sigilClass: 'is-collapse',
                statusText: '结构坍塌，炼成失败',
                toneColor: '#fda4af',
                badgeLabel: '失败返还',
                detailItems: [
                    { label: '坍塌说明', value: '已投入符文不会返还，可领取失败返还。', tone: 'warn' },
                    ...(restoredPlain ? [{ label: '恢复记录', value: restoredPlain }] : []),
                ],
                game: this,
            });
            confirmBtn.disabled = false;
            confirmBtn.style.cssText = '';
            confirmBtn.className = 'w-full py-2 px-3 rounded-xl text-sm font-bold bg-rose-800/70 text-rose-100 border border-rose-400/50 hover:bg-rose-700/80 cursor-pointer transition-all duration-200';
            confirmBtn.textContent = '领取失败返还';
        }
    },

    ui_clearPotionSelection() {
        const draft = this._ui_getPotionAlchemyDraft();
        if (draft.consumedRunes.length > 0) return this.ui_handlePotionAlchemyInterrupt('manual');
        if (draft.formId !== 'bottle' && !this._ui_commitPotionAlchemyChange(() => this._ui_resetPotionAlchemyDraft())) return false;
        this._ui_renderPotionAlchemyInventory();
        this._ui_updatePotionAlchemyPreview();
        return true;
    },

    ui_confirmPotionAlchemy(options = {}) {
        if (!this._ui_isPotionAlchemyUnlocked()) return;
        const draftRunes = this._ui_getPotionDraftRunes();
        const draft = this._ui_getPotionAlchemyDraft();
        if (draftRunes.length > 0 && draftRunes.length !== POTION_SPELL_CONTENT_RUNE_COUNT) {
            showToast('继续投料后才能封装。');
            return;
        }
        if (draftRunes.length <= 0 && !draft.root) {
            showToast('继续投料后才能封装。');
            return;
        }
        const result = draftRunes.length === POTION_SPELL_CONTENT_RUNE_COUNT
            ? this._ui_resolvePotionRecipe(draftRunes)
            : this._ui_buildPotionResultFromSpellTree({ root: draft.root });

        if (!options._skipOverwriteConfirm && result.success && this.preparedPotionSpell && (this.preparedPotionSpell.charges || 0) > 0) {
            const currentCharges = `${this.preparedPotionSpell.charges || 0}/${this.preparedPotionSpell.maxCharges || this.preparedPotionSpell.charges || 0}`;
            const overwriteMsg = `封装新药剂会废弃当前药剂（剩余装药 ${currentCharges}），旧药剂和装药不返还。确认继续？`;
            if (typeof this.ui_showConfirmModal !== 'function') return false;
            return this.ui_showConfirmModal({
                title: '覆盖药剂确认',
                message: overwriteMsg,
                confirmText: '覆盖封装',
                cancelText: '保留旧药剂',
                danger: true,
                onConfirm: () => this.ui_confirmPotionAlchemy({ ...options, _skipOverwriteConfirm: true }),
            });
        }

        const refund = result.success ? 0 : this._ui_calcPotionDraftRefund(this._ui_getPotionAlchemyLedgerRunes(), result);
        if (!this._ui_commitPotionAlchemyChange(() => {
            let historyEntry;
            if (result.success) {
                this.preparedPotionSpell = {
                    potionId: result.potion.id,
                    charges: result.charges,
                    maxCharges: result.maxCharges,
                    quality: result.quality,
                    sourceRunes: result.sourceRunes,
                    formId: result.form?.formId || result.spellTree?.root?.formId || 'bottle',
                    nestingMode: result.form?.nestingMode || result.spellTree?.root?.nestingMode || 'shatter',
                    slotType: result.form?.slotType || result.spellTree?.root?.slotType || null,
                    spellTree: result.spellTree,
                    createdRound: this.round || 1,
                };
                this.knownPotionSpellIds = [...new Set([...(this.knownPotionSpellIds || []), result.potion.id])];
                historyEntry = {
                    outcome: 'success',
                    potionId: result.potion.id,
                    formId: this.preparedPotionSpell.formId,
                    slotType: this.preparedPotionSpell.slotType,
                    round: this.round || 1,
                    levelSum: result.levelSum,
                };
            } else {
                this.runFragments = (this.runFragments || 0) + refund;
                historyEntry = { outcome: 'failure', refund, round: this.round || 1, elements: result.elements || [] };
            }
            this.potionRecipeHistory = [...(this.potionRecipeHistory || []), historyEntry].slice(-10);
            this._ui_resetPotionAlchemyDraft();
        })) return;

        if (result.success) {
            this._ui_showPotionActionResult(`炼成成功：${result.potion.name} ${result.charges}/${result.maxCharges}`, 'success');
            showToast(`炼成药剂：${result.potion.name}`);
            try { audio.playTone(880, 'sine', 0.12, 0.18); } catch (e) {}
        } else {
            this._ui_showPotionActionResult(`配方失稳，返还 ${refund} 局内碎片（仅本局）`, 'error');
            showToast(`配方失稳，返还 ${refund} 局内碎片（仅本局）。`);
            try { audio.playTone(260, 'sawtooth', 0.08, 0.12); } catch (e) {}
        }
        this._ui_updateRuneInventoryDisplay();
        this.ui_updateRuneGrid();
        this.ui_updatePotionAlchemyPanel();
        this.ui?.updateSkillBar?.(this.skillPoints || 0, this.activeSkills || []);
        this.sys_retryPotionBlockedContinuation?.();
    },

    _ui_showPotionActionResult(message, type) {
        const el = document.getElementById('potion-action-result');
        if (!el) return;
        el.textContent = message;
        el.className = [
            'mb-4 text-sm font-bold text-center py-2 px-3 rounded-xl',
            type === 'success'
                ? 'bg-green-900/30 border border-green-500/50 text-green-300'
                : 'bg-red-900/30 border border-red-500/50 text-red-300',
        ].join(' ');
        el.classList.remove('hidden');
        clearTimeout(this._potionActionResultTimer);
        this._potionActionResultTimer = setTimeout(() => {
            el.classList.add('hidden');
        }, 3000);
    },


    // ==================== 词条图鉴 ====================

    /**
     * ui_switchRuneTab - 切换符文发射器面板的 Tab
     * @param {'launcher'|'management'|'potion'|'codex'} tab - 目标 Tab
     */
    ui_switchRuneTab(tab) {
        const launcherContent = document.getElementById('rune-launcher-content');
        const managementPanel = document.getElementById('rune-management-panel');
        const potionPanel = document.getElementById('rune-potion-panel');
        const codexPanel = document.getElementById('rune-codex-panel');
        const tabLauncher = document.getElementById('rune-tab-launcher');
        const tabManagement = document.getElementById('rune-tab-management');
        const tabPotion = document.getElementById('rune-tab-potion');
        const tabCodex = document.getElementById('rune-tab-codex');
        if (!launcherContent || !codexPanel) return;
        const leavingPotion = tab !== 'potion' && potionPanel && !potionPanel.classList.contains('hidden');
        if (leavingPotion && typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt('switch_tab')) {
            return false;
        }

        const openReforge = tab === 'management';
        if (openReforge) tab = 'launcher';
        const drawer = document.getElementById('rune-reforge-drawer');
        if (drawer && tab !== 'launcher') drawer.open = false;
        const setActive = (btn, on) => {
            if (!btn) return;
            btn.dataset.active = String(on);
            btn.setAttribute('aria-selected', String(on));
        };

        // 默认隐藏全部内容
        launcherContent.classList.add('hidden');
        if (managementPanel) managementPanel.classList.add('hidden');
        if (potionPanel) potionPanel.classList.add('hidden');
        codexPanel.classList.add('hidden');

        if (tab === 'launcher') {
            launcherContent.classList.remove('hidden');
            setActive(tabLauncher, true);
            setActive(tabManagement, false);
            setActive(tabPotion, false);
            setActive(tabCodex, false);
            if (typeof this._ui_updatePinboardFusionDisplay === 'function') this._ui_updatePinboardFusionDisplay();
            if (openReforge && drawer) {
                drawer.open = true;
                drawer.scrollIntoView?.({ block: 'nearest' });
            }
        } else if (tab === 'potion') {
            if (!this._ui_isPotionAlchemyUnlocked()) {
                showToast('需要获得贤者药匣才能炼成药剂。');
                this.ui_switchRuneTab('launcher');
                return;
            }
            if (potionPanel) potionPanel.classList.remove('hidden');
            setActive(tabLauncher, false);
            setActive(tabManagement, false);
            setActive(tabPotion, true);
            setActive(tabCodex, false);
            this.ui_updatePotionAlchemyPanel();
        } else {
            codexPanel.classList.remove('hidden');
            setActive(tabLauncher, false);
            setActive(tabManagement, false);
            setActive(tabPotion, false);
            setActive(tabCodex, true);
            this.ui_renderRuneCodex();
        }
    },


    /**
     * ui_showRunewordDetail - 弹出词条详细效果浮层
     * @param {string} runewordId
     * @param {number} [level] - 预览等级，默认显示实装等级
     */
    ui_showRunewordDetail(runewordId, level) {
        const rw = RUNEWORD_DB.find(r => r.id === runewordId);
        if (!rw) return;
        const activeLevel = parseRuneGrid(this.runeGrid || [], RUNEWORD_DB)
            .activatedRunewords.find(runeword => runeword.id === runewordId)?.level || 1;
        const previewLevel = level ?? activeLevel;
        let overlay = document.getElementById('runeword-detail-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'runeword-detail-overlay';
            overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:600;display:flex;align-items:center;justify-content:center;padding:16px;';
            overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
            document.body.appendChild(overlay);
        } else {
            overlay.innerHTML = '';
            overlay.style.display = 'flex';
        }

        const patternIcons = rw.pattern.map(rid => {
            const rd = RUNE_DB.find(r => r.id === rid);
            return rd ? `<span title="${rd.name}">${_ui_buildRuneIconHTML(rd, 1)}</span>` : '?';
        }).join('<span style="color:#64748b;margin:0 2px;">→</span>');

        const dynamicDesc = (typeof this._ui_calcRunewordDynamicDesc === 'function')
            ? this._ui_calcRunewordDynamicDesc(rw, previewLevel) : '';

        const tabs = _ui_getRunewordPreviewLevels(activeLevel).map(lv => {
            const active = lv === previewLevel;
            return `<button data-lv="${lv}" aria-pressed="${active}" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:bold;cursor:pointer;border:1px solid ${active ? '#fbbf24' : '#475569'};background:${active ? 'rgba(251,191,36,0.25)' : 'rgba(30,41,59,0.6)'};color:${active ? '#fde68a' : '#94a3b8'};">Lv.${lv}</button>`;
        }).join('');

        const card = document.createElement('div');
        card.style.cssText = 'max-width:380px;width:100%;background:#0f172a;border:1px solid rgba(168,85,247,0.5);border-radius:14px;padding:18px;box-shadow:0 0 40px rgba(168,85,247,0.3);';
        card.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;">
                    ${renderAttrSvgIcon('book', { size: 22 })}
                    <span style="font-size:16px;font-weight:bold;color:#e9d5ff;">${rw.name}</span>
                    <span style="font-size:10px;color:#94a3b8;background:rgba(30,41,59,0.7);padding:2px 6px;border-radius:4px;">${rw.effect_desc.match(/【(.+?)】/)?.[1] || ''}</span>
                </div>
                <button id="runeword-detail-close" style="width:28px;height:28px;border-radius:50%;background:#1e293b;color:#cbd5e1;border:1px solid #334155;cursor:pointer;font-size:14px;">✕</button>
            </div>
            <div style="font-size:11px;color:#cbd5e1;margin-bottom:8px;">符文组合：<span style="font-size:16px;">${patternIcons}</span></div>
            <div style="font-size:12px;color:#e2e8f0;line-height:1.6;margin-bottom:10px;">${_ui_getRunewordBaseDescription(rw)}</div>
            <div id="runeword-detail-dynamic" style="font-size:12px;color:#34d399;font-weight:bold;min-height:18px;margin-bottom:12px;">${dynamicDesc}</div>
            <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:11px;color:#94a3b8;">等级：</span>
                <div id="runeword-detail-tabs" style="display:flex;gap:6px;">${tabs}</div>
            </div>
        `;
        overlay.appendChild(card);

        card.querySelector('#runeword-detail-close').onclick = () => overlay.remove();
        card.querySelectorAll('#runeword-detail-tabs button').forEach(btn => {
            btn.onclick = () => {
                const lv = parseInt(btn.dataset.lv, 10);
                this.ui_showRunewordDetail(runewordId, lv);
            };
        });
    },


    /**
     * [v13.0] 为词条生成清晰的 3×3 迷你几何法阵图 HTML（一眼看出横/竖/斜/穿心摆位 + 红绿材料缺口色点）
     */
    _ui_renderCodexMiniMatrix(rw, availableRuneCounts, opts = {}) {
        const isUndiscovered = !!opts.isUndiscovered;
        const isActive = !!opts.isActive;
        const pattern = Array.isArray(rw?.pattern) ? rw.pattern : [];
        const formula = rw?.spellFormula || {};
        const isLoose = formula.shape === 'loose_line' || pattern.length !== 3;
        const centerSlot = Number.isInteger(formula.centerSlot) ? formula.centerSlot : 1;

        // 优先高亮当前 3×3 网格上实际激活的穿心轴线，否则默认用水平穿心轴 [3,4,5]（松散三连用顶行 [0,1,2]）
        const CORE_AXES = [
            { cells: [3, 4, 5], label: '横轴穿心', line: [10, 50, 90, 50] },
            { cells: [1, 4, 7], label: '竖轴穿心', line: [50, 10, 50, 90] },
            { cells: [0, 4, 8], label: '主斜穿心', line: [14, 14, 86, 86] },
            { cells: [2, 4, 6], label: '反斜穿心', line: [86, 14, 14, 86] },
        ];
        let chosenAxis = isLoose
            ? { cells: [0, 1, 2], label: '横/竖/斜三连', line: [10, 17, 90, 17] }
            : CORE_AXES[0];

        if (!isLoose && isActive && Array.isArray(this.runeGrid)) {
            const idGrid = this.runeGrid.map(entry => getRuneId(entry));
            const centerRune = pattern[centerSlot];
            const outer = pattern.filter((_, idx) => idx !== centerSlot).sort().join('|');
            for (const axis of CORE_AXES) {
                if (idGrid[4] !== centerRune) break;
                const ends = [idGrid[axis.cells[0]], idGrid[axis.cells[2]]].filter(Boolean).sort().join('|');
                if (ends === outer) {
                    chosenAxis = axis;
                    break;
                }
            }
        }

        // 将 pattern 映射到对应的 3 个目标格，并按可用库存逐格分配红/绿材料缺口色点
        const cellRuneMap = new Map();
        const remainingCounts = new Map(availableRuneCounts || []);
        const orderedSlots = isLoose
            ? pattern.slice(0, 3)
            : [pattern[0], pattern[centerSlot], pattern[2]];

        chosenAxis.cells.forEach((cellIdx, posIdx) => {
            const rid = orderedSlots[posIdx];
            if (!rid) return;
            const rd = RUNE_DB.find(r => r.id === rid) || null;
            const avail = remainingCounts.get(rid) || 0;
            const hasOne = avail > 0;
            if (hasOne) remainingCounts.set(rid, avail - 1);
            cellRuneMap.set(cellIdx, {
                runeId: rid,
                runeDef: rd,
                hasMaterial: hasOne,
                isCore: !isLoose && cellIdx === 4,
            });
        });

        const strokeColor = isActive ? '#34d399' : (isUndiscovered ? '#64748b' : '#fbbf24');
        const guideSvgLines = isLoose
            ? ''
            : `<line x1="50" y1="10" x2="50" y2="90" stroke="rgba(148,163,184,0.22)" stroke-width="2" stroke-dasharray="3 3" />
               <line x1="14" y1="14" x2="86" y2="86" stroke="rgba(148,163,184,0.20)" stroke-width="2" stroke-dasharray="3 3" />
               <line x1="86" y1="14" x2="14" y2="86" stroke="rgba(148,163,184,0.20)" stroke-width="2" stroke-dasharray="3 3" />`;
        const [x1, y1, x2, y2] = chosenAxis.line;

        const cellsHtml = Array.from({ length: 9 }, (_, idx) => {
            const info = cellRuneMap.get(idx);
            const isCenter = idx === 4;
            if (!info) {
                return `<span class="codex-mini-cell ${isCenter ? 'is-center-empty' : ''}" data-grid-idx="${idx}" style="position:relative;display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:5px;background:rgba(15,23,42,0.85);border:1px solid rgba(71,85,105,0.55);font-size:10px;color:var(--ea-text-muted);">${isCenter && !isLoose ? '✦' : '·'}</span>`;
            }
            const dotColor = info.hasMaterial ? '#4ade80' : '#f87171';
            const cellBg = info.isCore
                ? (isActive ? 'rgba(6,78,59,0.95)' : 'rgba(120,53,15,0.85)')
                : 'rgba(30,41,59,0.96)';
            const cellBorder = info.isCore
                ? (isActive ? '1.5px solid #34d399' : '1.5px solid #fbbf24')
                : (info.hasMaterial ? '1.5px solid #4ade80' : '1.5px solid #f87171');
            const glyph = isUndiscovered ? '?' : renderAttrSvgIcon(info.runeDef?.element);
            const runeImgSrc = info.runeId ? getRuneIconSrc(info.runeId) : null;
            const visualInner = runeImgSrc
                ? `<img src="${_ui_escapeHtml(runeImgSrc)}" alt="" style="width:16px;height:16px;object-fit:contain;image-rendering:pixelated;display:block;" />`
                : glyph;
            const titleText = isUndiscovered
                ? '探索提示位'
                : `${info.runeDef?.name || '符文'}${info.isCore ? '（中心核心）' : '（轴线端点）'} · ${info.hasMaterial ? '已拥有' : '缺少材料'}`;
            const statusDot = isUndiscovered
                ? ''
                : `<span class="codex-mat-dot" data-has-material="${info.hasMaterial ? 'true' : 'false'}" style="position:absolute;right:-2px;bottom:-2px;width:7px;height:7px;border-radius:0;background:${dotColor};border:1px solid #090d16;"></span>`;
            return `<span class="codex-mini-cell is-target ${info.isCore ? 'is-core' : ''}" data-grid-idx="${idx}" title="${_ui_escapeHtml(titleText)}" style="position:relative;z-index:2;display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:0;background:${cellBg};border:${cellBorder};font-size:11px;line-height:1;">${visualInner}${statusDot}</span>`;
        }).join('');

        const formationTag = isLoose ? '横/竖/斜三连' : '穿心（横/竖/斜）';
        return `
            <div class="codex-mini-matrix-wrap shrink-0" data-codex-matrix="3x3" data-formation="${isLoose ? 'loose_line' : 'core_axis'}" style="display:flex;flex-direction:column;align-items:center;gap:3px;width:72px;">
                <div class="codex-mini-grid" style="position:relative;display:grid;grid-template-columns:repeat(3,20px);grid-template-rows:repeat(3,20px);gap:3px;padding:3px;border-radius:8px;background:#020617;border:1px solid rgba(148,163,184,0.45);">
                    <svg viewBox="0 0 100 100" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;">
                        ${guideSvgLines}
                        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${strokeColor}" stroke-width="5" stroke-linecap="round" opacity="0.85" />
                    </svg>
                    ${cellsHtml}
                </div>
                <span style="font-size:10px;font-weight:800;color:${isActive ? '#6ee7b7' : '#cbd5e1'};white-space:nowrap;">${formationTag}</span>
            </div>
        `;
    },

    /**
     * ui_renderRuneCodex - 渲染词条图鉴面板（Ver 13.0 重构：3×3 迷你几何法阵 + 红绿材料缺口色点 + 四态分区排序）
     */
    ui_renderRuneCodex() {
        const list = document.getElementById('rune-codex-list');
        const discoveredCountEl = document.getElementById('rune-codex-discovered-count');
        const totalCountEl = document.getElementById('rune-codex-total-count');
        if (!list) return;

        const discovered = (this.saveData && this.saveData.discoveredRunewords) ? this.saveData.discoveredRunewords : [];
        const total = RUNEWORD_DB.length;
        const discoveredCount = RUNEWORD_DB.filter(rw => discovered.includes(rw.id)).length;
        const activeLevels = new Map();
        if (Array.isArray(this.runeGrid)) {
            const { activatedRunewords } = parseRuneGrid(this.runeGrid, RUNEWORD_DB);
            activatedRunewords.forEach(rw => activeLevels.set(rw.id, rw.level));
        } else if (this._activeRunewordIds instanceof Set) {
            this._activeRunewordIds.forEach(id => activeLevels.set(id, 1));
        }
        const availableRuneCounts = new Map();
        [...(this.runeGrid || []), ...(this.runeInventory || [])].forEach(entry => {
            const runeId = getRuneId(entry);
            if (!runeId) return;
            availableRuneCounts.set(runeId, (availableRuneCounts.get(runeId) || 0) + 1);
        });
        const getMaterialStatus = rw => {
            const required = new Map();
            (rw.pattern || []).forEach(runeId => required.set(runeId, (required.get(runeId) || 0) + 1));
            const missing = [];
            const breakdown = [];
            required.forEach((count, runeId) => {
                const owned = availableRuneCounts.get(runeId) || 0;
                const shortage = Math.max(0, count - owned);
                const runeDef = RUNE_DB.find(rune => rune.id === runeId);
                breakdown.push({
                    runeId,
                    name: runeDef?.name || '未知符文',
                    element: runeDef?.element,
                    owned: Math.min(owned, count),
                    required: count,
                    shortage,
                });
                if (shortage > 0) {
                    missing.push(`${runeDef?.name || '未知符文'} x${shortage}`);
                }
            });
            return { enough: missing.length === 0, missing, breakdown };
        };

        if (discoveredCountEl) discoveredCountEl.textContent = discoveredCount;
        if (totalCountEl) totalCountEl.textContent = total;

        this._ui_renderCodexFilterBar();

        const filterRune = this._codexRuneFilter || null;
        const filteredDB = filterRune
            ? RUNEWORD_DB.filter(rw => rw.pattern && rw.pattern.includes(filterRune))
            : RUNEWORD_DB;

        list.innerHTML = '';

        if (filteredDB.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'text-center text-slate-300 text-xs py-6';
            empty.textContent = '此符文暂无相关词条';
            list.appendChild(empty);
            return;
        }

        // [v13.0] 四态分区排序：已激活 → 可激活 → 材料不足 → 未发现
        const buckets = {
            active: [],
            activatable: [],
            insufficient: [],
            undiscovered: [],
        };
        filteredDB.forEach(rw => {
            const isDiscovered = discovered.includes(rw.id);
            if (!isDiscovered) {
                buckets.undiscovered.push({ rw, codexState: 'undiscovered', isDiscovered: false });
                return;
            }
            const isActive = activeLevels.has(rw.id);
            const materialStatus = getMaterialStatus(rw);
            const codexState = isActive ? 'active' : (materialStatus.enough ? 'activatable' : 'insufficient');
            buckets[codexState].push({ rw, codexState, isDiscovered: true, isActive, materialStatus });
        });

        const groupMeta = [
            { key: 'active',       title: '已激活', color: '#6ee7b7', border: '#3d8c70', bg: '#102a22' },
            { key: 'activatable',  title: '可激活', color: '#f3dfaa', border: '#a6823c', bg: '#291f0d' },
            { key: 'insufficient', title: '缺材料', color: '#fecaca', border: '#9e4b4b', bg: '#2b1416' },
            { key: 'undiscovered', title: '未发现', color: '#cbd5e1', border: '#4a576c', bg: '#141923' },
        ];

        const renderRuneIconCountChips = (items, locked = false) => items.map(item => {
            const runeSrc = getRuneIconSrc(item.runeId);
            const iconHtml = runeSrc
                ? `<img src="${_ui_escapeHtml(runeSrc)}" alt="${_ui_escapeHtml(item.name)}" class="codex-mat-img" style="width:18px;height:18px;object-fit:contain;image-rendering:pixelated;display:block;" />`
                : renderAttrSvgIcon(item.element);
            if (locked) {
                return `<span class="codex-mat-chip is-locked" title="${_ui_escapeHtml(item.name)}" style="display:inline-flex;align-items:center;gap:4px;padding:2px 6px;background:#141923;border:1.5px solid #4a576c;color:#cbd5e1;font-size:11px;font-weight:900;">${iconHtml}<span>×${item.required}</span></span>`;
            }
            const ok = item.shortage === 0;
            const chipBg = ok ? '#102a22' : '#2b1416';
            const chipBorder = ok ? '#3d8c70' : '#9e4b4b';
            const chipText = ok ? '#e6faf1' : '#fde8e8';
            return `<span class="codex-mat-chip" data-material-ok="${ok ? 'true' : 'false'}" title="${_ui_escapeHtml(item.name)} ${item.owned}/${item.required}" style="display:inline-flex;align-items:center;gap:4px;padding:2px 6px;background:${chipBg};border:1.5px solid ${chipBorder};color:${chipText};font-size:11px;font-weight:900;">${iconHtml}<span>${item.owned}/${item.required}</span></span>`;
        }).join('');

        groupMeta.forEach(group => {
            const entries = buckets[group.key];
            if (!entries || entries.length === 0) return;

            const groupHeader = document.createElement('div');
            groupHeader.className = 'rune-codex-group-header flex items-center justify-between px-2.5 py-1.5 text-[11px] font-extrabold';
            groupHeader.dataset.codexGroup = group.key;
            groupHeader.style.background = group.bg;
            groupHeader.style.border = `1.5px solid ${group.border}`;
            groupHeader.style.color = group.color;
            groupHeader.innerHTML = `<span>${group.title}</span><span style="background:#0c0f18;color:#f0e8d4;padding:1px 7px;border:1px solid ${group.border};font-size:10px;">${entries.length}</span>`;
            list.appendChild(groupHeader);

            entries.forEach(entry => {
                const { rw, codexState, isDiscovered } = entry;
                const card = document.createElement('div');

                if (!isDiscovered) {
                    card.className = 'rune-list-card rune-list-card--locked';
                    card.dataset.codexState = 'undiscovered';
                    card.setAttribute('aria-label', '未发现词条');
                    const miniMatrix = this._ui_renderCodexMiniMatrix(rw, availableRuneCounts, { isUndiscovered: true, isActive: false });
                    const reqCounts = new Map();
                    (rw.pattern || []).forEach(rid => reqCounts.set(rid, (reqCounts.get(rid) || 0) + 1));
                    const clueItems = Array.from(reqCounts.entries()).map(([runeId, required]) => {
                        const rd = RUNE_DB.find(r => r.id === runeId);
                        return { runeId, name: rd?.name || '符文', element: rd?.element, required };
                    });
                    card.innerHTML = `
                        <div class="flex items-center gap-3 w-full">
                            ${miniMatrix}
                            <div class="flex-1 min-w-0">
                                <div class="text-sm font-extrabold text-slate-200 tracking-wider">未发现</div>
                                <div class="flex flex-wrap gap-1.5 mt-1.5">${renderRuneIconCountChips(clueItems, true)}</div>
                            </div>
                        </div>
                    `;
                } else {
                    const { isActive, materialStatus } = entry;
                    const defaultLevel = activeLevels.get(rw.id) ?? 1;
                    const actionLabel = isActive ? '已激活' : (materialStatus.enough ? '可激活' : '缺材料');

                    card.className = 'rune-list-card rune-codex-card '
                        + (isActive ? 'rune-list-card--active' : 'rune-list-card--discovered');
                    card.dataset.runewordId = rw.id;
                    card.dataset.codexState = codexState;
                    card.setAttribute('aria-label', `${rw.name}，已发现，${actionLabel}`);

                    const miniMatrix = this._ui_renderCodexMiniMatrix(rw, availableRuneCounts, { isUndiscovered: false, isActive });
                    const materialChipsHtml = renderRuneIconCountChips(materialStatus.breakdown, false);
                    const dynamicDesc = this._ui_calcRunewordDynamicDesc(rw, defaultLevel);

                    const tabBtns = _ui_getRunewordPreviewLevels(defaultLevel).map(lv => {
                        const selected = lv === defaultLevel;
                        const tabStyle = selected
                            ? 'background:#d4a644;color:#07060c;border:1.5px solid #f4c856;'
                            : 'background:#181d25;color:#f0e8d4;border:1.5px solid #4a576c;';
                        return `<button
                            type="button"
                            class="codex-lv-tab px-2 py-0.5 text-[10.5px] font-extrabold"
                            style="${tabStyle}"
                            data-runeword-id="${rw.id}"
                            data-level="${lv}"
                            aria-pressed="${selected}"
                            onclick="game.ui_switchRunewordCodexLevel('${rw.id}', ${lv})"
                        >Lv.${lv}</button>`;
                    }).join('');

                    card.innerHTML = `
                        <div class="flex items-center gap-3 w-full">
                            ${miniMatrix}
                            <div class="flex-1 min-w-0">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="text-sm font-extrabold text-slate-50">${rw.name}</span>
                                    <span class="rcx-status-badge is-${codexState}">${actionLabel}</span>
                                </div>
                                <div class="flex flex-wrap gap-1.5 mt-1.5">${materialChipsHtml}</div>
                            </div>
                        </div>
                        ${codexState === 'activatable' ? `<button type="button" data-codex-apply-runeword="${rw.id}" onclick="game.ui_applyRunewordPreset('${rw.id}')">一键装配</button>` : ''}
                        <details class="rcx-detail-drawer mt-2">
                            <summary class="rcx-detail-toggle">详情 · Lv.${defaultLevel}</summary>
                            <div class="rcx-detail-body">
                                <div class="text-[11px] text-slate-200 leading-relaxed mb-1.5">${_ui_getRunewordBaseDescription(rw)}</div>
                                <div id="codex-desc-${rw.id}" class="text-[11px] text-emerald-300 font-extrabold mb-2 min-h-[16px]">${dynamicDesc}</div>
                                <div class="rune-codex-levels flex items-center gap-1.5">
                                    ${tabBtns}
                                </div>
                            </div>
                        </details>
                    `;
                }

                list.appendChild(card);
            });
        });
    },


    /**
     * 渲染图鉴的「按符文筛选」条
     * 列出 RUNEWORD_DB pattern 中出现过的所有符文，每个一个芯片可切换筛选
     * @private
     */
    _ui_renderCodexFilterBar() {
        const bar = document.getElementById('rune-codex-filter-bar');
        if (!bar) return;
        bar.innerHTML = '';

        // 收集所有出现在词条 pattern 中的符文 id（去重，按 RUNE_DB 顺序）
        const usedIds = new Set();
        RUNEWORD_DB.forEach(rw => (rw.pattern || []).forEach(rid => usedIds.add(rid)));
        const orderedIds = RUNE_DB.filter(r => usedIds.has(r.id)).map(r => r.id);

        const current = this._codexRuneFilter || null;

        const makeChip = (label, runeId, iconHTML) => {
            const isActive = current === runeId;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'flex items-center gap-1 rounded-lg';
            btn.setAttribute('aria-pressed', String(isActive));
            btn.innerHTML = (iconHTML ? iconHTML + ' ' : '') + `<span>${label}</span>`;
            btn.onclick = () => {
                this._codexRuneFilter = runeId;
                this.ui_renderRuneCodex();
                bar.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
            };
            return btn;
        };

        bar.appendChild(makeChip('全部', null, ''));
        orderedIds.forEach(rid => {
            const rd = RUNE_DB.find(r => r.id === rid);
            if (!rd) return;
            bar.appendChild(makeChip(rd.name, rid, _ui_buildRuneIconHTML(rd, 1)));
        });
    },


    /**
     * ui_switchRunewordCodexLevel - 切换图鉴中某个词条的展示等级
     * @param {string} runewordId - 词条 ID
     * @param {number} level - 目标预览等级
     */
    ui_switchRunewordCodexLevel(runewordId, level) {
        const rw = RUNEWORD_DB.find(r => r.id === runewordId);
        if (!rw) return;

        // 更新动态效果描述
        const descEl = document.getElementById(`codex-desc-${runewordId}`);
        if (descEl) {
            descEl.textContent = this._ui_calcRunewordDynamicDesc(rw, level);
        }

        // 更新 Tab 按钮样式（WCAG AAA 高对比）
        const allTabs = document.querySelectorAll(`.codex-lv-tab[data-runeword-id="${runewordId}"]`);
        allTabs.forEach(btn => {
            const selected = Number(btn.dataset.level) === level;
            btn.setAttribute('aria-pressed', String(selected));
            if (selected) {
                if (btn.style) {
                    btn.style.background = '#fbbf24';
                    btn.style.color = '#090d16';
                    btn.style.borderColor = '#fef08a';
                }
                btn.classList?.add('is-selected');
            } else {
                if (btn.style) {
                    btn.style.background = '#1e293b';
                    btn.style.color = '#e2e8f0';
                    btn.style.borderColor = '#64748b';
                }
                btn.classList?.remove('is-selected');
            }
        });
    },


    /**
     * _ui_calcRunewordDynamicDesc - 根据词条和等级计算动态效果描述
     * @param {Object} rw - RUNEWORD_DB 中的词条对象
     * @param {number} level - 目标预览等级
     * @returns {string} 动态效果描述文本
     * @private
     */
    _ui_calcRunewordDynamicDesc(rw, level) {
        const bp = rw.baseParams || {};
        const lp = rw.perLevelParams || {};
        const calc = (key) => (bp[key] || 0) + (level - 1) * (lp[key] || 0);

        switch (rw.effectId) {
            case 'meltdown': {
                const bonus = Math.round(calc('damageBonus') * 100);
                return `火焰燃烧 / 过热爆炸最终伤害 +${bonus}%`;
            }
            case 'absolute_zero': {
                const amp = (calc('damageAmp') * 100).toFixed(1);
                return `冰冻状态下，每次物理伤害使本回全部伤害加深 +${amp}%`;
            }
            case 'frost_nova': {
                const bounces = calc('requiredBounces');
                const radius = calc('radius');
                const ratio = Math.round(calc('damageRatio') * 100);
                const tempDrop = calc('tempDrop');
                return `每弹跳 ${bounces} 次释放冰霜新星，范围 ${radius}px，冰伤害 ${ratio}%，降温 ${tempDrop}；被命中敌人按当前冻结概率链式触发新星（每次链式概率减半）`;
            }
            case 'thunderstorm': {
                const decay = Math.round(calc('decayBonus') * 100);
                return `闪电链伤害衰减系数提升 +${decay}%`;
            }
            case 'thunder_scatter': {
                const chains = calc('extraChains');
                return `闪电链触发时，额外释放 ${chains} 条闪电链`;
            }
            case 'kinetic_surge': {
                const flat = calc('flatDamage');
                return `每次弹跳伤害固定增加 +${flat}`;
            }
            case 'irradiation': {
                const amp = Math.round(calc('damageAmp') * 100);
                return `激光累积照射同一敌人，受到的伤害加深 +${amp}%/次`;
            }
            case 'flame_sword': {
                const chance = Math.round(calc('triggerChance') * 100);
                const ratio = Math.round(calc('damageRatio') * 100);
                const tempRatio = Math.round(calc('tempDamageRatio') * 100);
                const radius = Math.round(calc('radius') || 110);
                return `子母剑穿透触发率 ${chance}%，剑光 AOE 范围 ${radius}px，伤害 ${ratio}%，附加升温 ${tempRatio}%`;
            }
            case 'armor_piercing_meteor': {
                const bonus = Math.round(calc('damageBonus') * 100);
                return bonus > 0
                    ? `散射子弹丸继承 100% 穿透层数，额外伤害 +${bonus}%`
                    : `散射子弹丸继承 100% 穿透层数`;
            }
            case 'blazing_beam': {
                const temp = calc('tempIncrease');
                return `激光变为持续升温模式：每 0.5s 额外提升敌人温度 +${temp}`;
            }
            case 'lightning_shield': {
                const chance = Math.round(calc('triggerChance') * 100);
                const ratio = Math.round(calc('damageRatio') * 100);
                const stacks = calc('shockStacks');
                return `弹跳触发率 ${chance}%，静电场伤害 ${ratio}%，附加 ${stacks} 层闪电；被静电场击中后必定触发闪电链`;
            }
            case 'blade_storm': {
                const radius = calc('radius');
                const ratio = Math.round(calc('damageRatio') * 100);
                const interval = Math.max(0.1, calc('interval')).toFixed(1);
                return `范围 ${radius}px，剑光斩击伤害 ${ratio}%，间隔 ${interval}s`;
            }
            case 'elemental_fusion': {
                const ratio = Math.round(calc('trueDamageRatio') * 100);
                return `元素聚变爆炸，真实伤害 = 敌人最大血量 × ${ratio}%`;
            }
            case 'focused_fire': {
                const chance = Math.round(calc('critChance') * 100);
                const dmg = Math.round(calc('critDamage') * 100);
                return `所有弹跳/连射层数转化为基础伤害；${chance}% 暴击率，造成 ${dmg}% 伤害`;
            }
            case 'mass_collapse': {
                const baseRatio = Math.round(calc('baseRadiusRatio') * 100);
                const perLayer = Math.round(calc('radiusBonusPerLayer') * 100);
                return `强制爆炸（基础范围 ${baseRatio}%）；清空所有散射，每清空 1 层散射爆炸范围 +${perLayer}%`;
            }
            case 'son_sword_summon': {
                const chance = Math.round(calc('triggerChance') * 100);
                const lv = calc('swordLevel') || 3;
                const dmgBonus = Math.round((calc('damageMultiplier') - 1) * 100);
                return `命中触发率 ${chance}%，召唤一把 Lv${lv} 子飞剑（伤害继承 ${100 + dmgBonus}%）`;
            }
            case 'bullet_to_sword': {
                const lv = calc('swordLevel') || 1;
                const cap = Math.min(3, Math.max(1, lv));
                return `首轮发射的子弹替换为 Lv${cap} 子飞剑（取消连射），原连射层数转为子飞剑攻击次数`;
            }
            default:
                return '';
        }
    },


    // ==================== 气泡提示：可以组成词条时弹出 ====================

    /**
     * 检测当前库存中是否可以组成任意词条，如可以则展示气泡提示
     * 应在每次获得新符文后调用（如 phase_claimPendingRunes 后）
     */
    _ui_checkRunewordBubble() {
        const active = new Set(evaluateRuneGridByColumns(this.runeGrid).crossCombos.map(word => word.id));
        const formableRunewords = findFormableRunewords(this.runeGrid, this.runeInventory, RUNEWORD_DB)
            .filter(item => !item.isCurrentlyActive && !active.has(item.id))
            .map(item => item.runeword);

        if (formableRunewords.length === 0) {
            this._ui_hideRunewordBubble();
            return;
        }

        // 如果气泡已被手动关闭则不再展示
        if (this._runewordBubbleDismissed) return;

        this._ui_showRunewordBubble(formableRunewords);
    },

    /**
     * 展示词条气泡提示
     * @param {Array} formableRunewords - 可组成的词条列表
     * @private
     */
    _ui_showRunewordBubble(formableRunewords) {
        // 寻找所有符文发射器按钮（可能在多个阶段）
        const launcherBtns = document.querySelectorAll('[onclick="game.ui_openRuneLauncher()"]');
        if (launcherBtns.length === 0) return;

        // 找到当前可见的按钮
        let targetBtn = null;
        for (const btn of launcherBtns) {
            const rect = btn.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                targetBtn = btn;
                break;
            }
        }
        if (!targetBtn) return;

        // 移除旧气泡
        const existingBubble = document.getElementById('runeword-formable-bubble');
        if (existingBubble) existingBubble.remove();

        // 创建气泡元素
        const bubble = document.createElement('div');
        bubble.id = 'runeword-formable-bubble';
        const names = formableRunewords.slice(0, 2).map(rw => rw.name).join('、');
        const moreText = formableRunewords.length > 2 ? ` 等${formableRunewords.length}个` : '';
        bubble.innerHTML = `
            <div class="flex items-center gap-1.5">
                ${renderAttrSvgIcon('book')}
                <span class="text-xs font-bold text-amber-100">可组成词条！</span>
                <span class="text-[10px] text-amber-300/80">${names}${moreText}</span>
                <button id="runeword-bubble-close" class="ml-1 text-slate-400 hover:text-white text-xs leading-none">×</button>
            </div>
        `;
        bubble.style.cssText = [
            'position: fixed;',
            'z-index: 9000;',
            'background: linear-gradient(135deg, rgba(120,53,15,0.95), rgba(92,38,10,0.95));',
            'border: 1px solid rgba(245,158,11,0.6);',
            'border-radius: 20px;',
            'padding: 6px 12px;',
            'box-shadow: 0 0 16px rgba(245,158,11,0.4), 0 2px 8px rgba(0,0,0,0.6);',
            'pointer-events: auto;',
            'cursor: pointer;',
            'animation: runeword-bubble-in 0.4s cubic-bezier(0.34,1.56,0.64,1) forwards;',
        ].join(' ');

        // 定位到按钮附近
        document.body.appendChild(bubble);
        const btnRect = targetBtn.getBoundingClientRect();
        bubble.style.bottom = (window.innerHeight - btnRect.top + 8) + 'px';
        bubble.style.right = (window.innerWidth - btnRect.right - 4) + 'px';

        // 点击气泡主体→打开发射器
        bubble.addEventListener('click', (e) => {
            if (e.target.id === 'runeword-bubble-close') return;
            this.ui_openRuneLauncher();
        });

        // 关闭按钮
        const closeBtn = document.getElementById('runeword-bubble-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this._runewordBubbleDismissed = true;
                bubble.style.animation = 'runeword-bubble-out 0.25s ease forwards';
                setTimeout(() => bubble.remove(), 260);
            });
        }

        // 注入动画 CSS（只注入一次）
        if (!document.getElementById('runeword-bubble-style')) {
            const style = document.createElement('style');
            style.id = 'runeword-bubble-style';
            style.textContent = `
                @keyframes runeword-bubble-in {
                    from { opacity: 0; transform: scale(0.7) translateY(10px); }
                    to   { opacity: 1; transform: scale(1) translateY(0); }
                }
                @keyframes runeword-bubble-out {
                    from { opacity: 1; transform: scale(1); }
                    to   { opacity: 0; transform: scale(0.7) translateY(6px); }
                }
            `;
            document.head.appendChild(style);
        }
    },

    /**
     * 隐藏词条气泡提示
     * @private
     */
    _ui_hideRunewordBubble() {
        const bubble = document.getElementById('runeword-formable-bubble');
        if (bubble) {
            bubble.style.animation = 'runeword-bubble-out 0.2s ease forwards';
            setTimeout(() => bubble.remove(), 220);
        }
    },


    // ==================== 一键快速排布 ====================

    /**
     * 比较最终盘面的词条种数，只提交选定结果。
     */
    ui_autoArrangeRunes() {
        const placement = 'rune-arrange';
        const previousGrid = this.runeGrid || [];
        const inventory = this.runeInventory || [];
        const next = arrangeRunes(previousGrid, inventory);
        const changed = next.grid.some((entry, cell) => entry !== (previousGrid[cell] ?? null));
        if (!changed && !inventory.length) {
            showToast('库存中没有符文', placement);
            return;
        }
        if (changed && !this._ui_commitRuneLoadoutChange(() => {
            this.runeGrid = next.grid;
            this.runeInventory = next.inventory;
            return true;
        })) return false;

        showToast(next.count
            ? `已排布，激活 ${next.count} 种词条`
            : '已排布，当前组合未激活词条', placement);
        audio.playTone(660, 'sine', 0.1, 0.3);
        return changed;
    },


    // ==================== 引导式教学（暂时归档，如需恢复请取消注释） ====================

    /*
     * [ARCHIVED] ui_showRuneLauncherTour
     * 展示符文发射器内部引导教学
     * 首次打开发射器时自动调用，也可通过帮助按钮手动触发
     */
    // ui_showRuneLauncherTour() {
        // 如果发射器面板不在显示状态则不展示
        // const panel = document.getElementById('phase-rune-launcher');
        // if (!panel || panel.style.display === 'none') return;

//         // 移除旧教学层
        // const existingTour = document.getElementById('rune-launcher-tour-overlay');
        // if (existingTour) existingTour.remove();

//         // const tourSteps = [
            // {
                // targetId: 'rune-grid-container',
                // title: '① 符文网格',
                // desc: '将库存中的符文拖入这里。特定符文组合可触发强力「词条」！',
                // position: 'bottom',
            // },
            // {
                // targetId: 'rune-inventory-container',
                // title: '② 符文库存',
                // desc: '你拥有的所有符文在这里。点击符文可选中，选中 3 个可进行合成或重铸。',
                // position: 'top',
            // },
            // {
                // targetId: 'rune-merge-btn',
                // title: '③ 合成炉',
                // desc: '选中 3 个相同 ID 且相同等级的符文，合成为更高等级的同类符文。',
                // position: 'top',
            // },
            // {
                // targetId: 'rune-reforge-btn',
                // title: '④ 重铸炉',
                // desc: '选中任意 3 个符文消耗，随机获得一个全新符文。当库存符文不理想时可用。',
                // position: 'top',
            // },
            // {
                // targetId: 'rune-active-runewords',
                // title: '⑤ 已激活词条',
                // desc: '当网格中符文组合匹配词条时，词条将在这里展示并生效。',
                // position: 'top',
            // },
        // ];

//         // 创建教学层容器（不阔读背景，只展示高亮提示）
        // const overlay = document.createElement('div');
        // overlay.id = 'rune-launcher-tour-overlay';
        // overlay.style.cssText = [
            // 'position: absolute;',
            // 'inset: 0;',
            // 'z-index: 500;',
            // 'pointer-events: none;',
        // ].join(' ');
        // panel.style.position = 'relative';
        // [BUGFIX] 防止 highlight 的超大 box-shadow (2000px) 溢出 panel 边界，在屏幕外形成常驻黑色蒙版
        // const _prevOverflow = panel.style.overflow;
        // panel.style.overflow = 'hidden';
        // panel.appendChild(overlay);

//         // let currentStep = 0;

//         // const showStep = (stepIdx) => {
            // 清除当前提示卡
            // overlay.innerHTML = '';

//             // if (stepIdx >= tourSteps.length) {
                // 教学完成
                // overlay.remove();
                // [BUGFIX] 恢复 panel 的 overflow 属性（教学期间临时设为 hidden 防止 box-shadow 溢出）
                // panel.style.overflow = _prevOverflow;
                // if (this.saveData) this.saveData.runeLauncherTourDone = true;
                // this.sys_saveData(); // [BUGFIX] 原为 this.saveGame()，该方法不存在，导致存档从未持久化，教学每次都重复触发
                // return;
            // }

//             // const step = tourSteps[stepIdx];
            // const targetEl = document.getElementById(step.targetId);
            // if (!targetEl) {
                // 目标元素不存在，跳过
                // showStep(stepIdx + 1);
                // return;
            // }

//             // 计算目标元素相对于 panel 的位置
            // const panelRect = panel.getBoundingClientRect();
            // const targetRect = targetEl.getBoundingClientRect();
            // const relTop = targetRect.top - panelRect.top;
            // const relLeft = targetRect.left - panelRect.left;

//             // 创建高亮边框
            // const highlight = document.createElement('div');
            // highlight.style.cssText = [
                // 'position: absolute;',
                // `top: ${relTop - 4}px;`,
                // `left: ${relLeft - 4}px;`,
                // `width: ${targetRect.width + 8}px;`,
                // `height: ${targetRect.height + 8}px;`,
                // 'border: 2px solid rgba(245,158,11,0.8);',
                // 'border-radius: 12px;',
                // 'box-shadow: 0 0 0 2000px rgba(0,0,0,0.45);',
                // 'pointer-events: none;',
                // 'animation: tour-highlight-pulse 1.5s ease-in-out infinite;',
            // ].join(' ');
            // overlay.appendChild(highlight);

//             // 创建提示卡
            // const card = document.createElement('div');
            // card.style.cssText = [
                // 'position: absolute;',
                // 'pointer-events: auto;',
                // 'background: linear-gradient(135deg, rgba(15,23,42,0.97), rgba(30,27,75,0.97));',
                // 'border: 1px solid rgba(245,158,11,0.5);',
                // 'border-radius: 14px;',
                // 'padding: 12px 14px;',
                // 'width: 220px;',
                // 'box-shadow: 0 4px 20px rgba(0,0,0,0.6), 0 0 12px rgba(245,158,11,0.2);',
                // 'z-index: 10;',
            // ].join(' ');

//             // 卡片定位
            // const cardTop = step.position === 'bottom'
                // ? relTop + targetRect.height + 12
                // : relTop - 120;
            // const cardLeft = Math.max(4, Math.min(relLeft, panelRect.width - 230));
            // card.style.top = `${cardTop}px`;
            // card.style.left = `${cardLeft}px`;

//             // card.innerHTML = `
                // <div class="text-xs font-bold text-amber-300 mb-1">${step.title}</div>
                // <div class="text-[11px] text-slate-300 leading-relaxed mb-3">${step.desc}</div>
                // <div class="flex items-center justify-between">
                    // <span class="text-[10px] text-slate-500">${stepIdx + 1} / ${tourSteps.length}</span>
                    // <div class="flex gap-2">
                        // ${stepIdx > 0 ? `<button id="tour-skip-btn" style="font-size:10px;color:#94a3b8;background:none;border:none;cursor:pointer;">跳过</button>` : ''}
                        // <button id="tour-next-btn" style="font-size:11px;font-weight:bold;color:#fef3c7;background:rgba(120,53,15,0.8);border:1px solid rgba(245,158,11,0.5);border-radius:8px;padding:4px 10px;cursor:pointer;">${stepIdx < tourSteps.length - 1 ? '下一步 →' : '知道了 ✓'}</button>
                    // </div>
                // </div>
            // `;
            // overlay.appendChild(card);

//             // 事件绑定
            // const nextBtn = document.getElementById('tour-next-btn');
            // if (nextBtn) nextBtn.addEventListener('click', () => showStep(stepIdx + 1));

//             // const skipBtn = document.getElementById('tour-skip-btn');
            // if (skipBtn) skipBtn.addEventListener('click', () => showStep(tourSteps.length));
        // };

//         // 注入动画 CSS
        // if (!document.getElementById('rune-tour-style')) {
            // const style = document.createElement('style');
            // style.id = 'rune-tour-style';
            // style.textContent = `
                // @keyframes tour-highlight-pulse {
                    // 0%, 100% { box-shadow: 0 0 0 2000px rgba(0,0,0,0.45), 0 0 8px rgba(245,158,11,0.4); }
                    // 50%       { box-shadow: 0 0 0 2000px rgba(0,0,0,0.55), 0 0 16px rgba(245,158,11,0.8); }
                // }
            // `;
            // document.head.appendChild(style);
        // }

//         // showStep(0);
    // },

    // ==================== [技能装配系统] 技能编辑器（loadout） ====================
    /**
     * ui_openSkillEditor - 打开技能装配编辑器
     * @param {object} [opts]
     * @param {boolean} [opts.forced] 是否为「装备已满又解锁新技能」触发的强制弹出
     */
    ui_openSkillEditor(opts = {}) {
        if (typeof document === 'undefined') return;
        const overlay = document.getElementById('skill-editor-overlay');
        if (!overlay) return;
        this._skillEditorForced = !!opts.forced;
        overlay.classList.add('is-open');
        overlay.style.display = 'flex';
        // 绑定一次性按钮事件
        if (overlay.dataset.bound !== 'true') {
            overlay.dataset.bound = 'true';
            const closeBtn = document.getElementById('skill-editor-close-btn');
            if (closeBtn) closeBtn.addEventListener('click', () => this.ui_closeSkillEditor());
            // 点击遮罩空白处关闭
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) this.ui_closeSkillEditor();
            });
        }
        this.ui_renderSkillEditor();
    },

    ui_closeSkillEditor() {
        if (typeof document === 'undefined') return;
        const overlay = document.getElementById('skill-editor-overlay');
        if (!overlay) return;
        overlay.classList.remove('is-open');
        overlay.style.display = 'none';
        this._skillEditorForced = false;
    },

    /**
     * ui_toggleEquipSkill - 装备 / 卸下一个技能（受 maxEquippedSkills 上限约束）
     */
    ui_toggleEquipSkill(skillId) {
        const pool = Array.isArray(this.unlockedSkills) ? this.unlockedSkills : [];
        if (!pool.some(s => s.id === skillId)) return; // 不在池中，忽略
        if (!Array.isArray(this.equippedSkillIds)) this.equippedSkillIds = [];
        const cap = (CONFIG.gameplay && CONFIG.gameplay.maxEquippedSkills) || 4;
        const equippedSkillsBefore = this.equippedSkillIds.slice();
        const idx = this.equippedSkillIds.indexOf(skillId);
        if (idx >= 0) {
            // 卸下（仍保留在池中，可重装）
            this.equippedSkillIds.splice(idx, 1);
        } else {
            if (this.equippedSkillIds.length >= cap) {
                showToast(`最多装备 ${cap} 个技能，请先卸下一个`);
                return;
            }
            this.equippedSkillIds.push(skillId);
        }
        // 重算 activeSkills 与技能栏（不触发再次弹窗）
        if (typeof this.combat_recomputeActiveSkills === 'function') {
            this.combat_recomputeActiveSkills({ allowEditorPopup: false });
        }
        const runeLoadoutBefore = JSON.stringify([this.runeGrid, this.runeInventory]);
        this.sys_saveRunState?.({ runeLoadoutBefore, equippedSkillsBefore });
        this.ui_renderSkillEditor();
    },

    /**
     * ui_renderSkillEditor - 渲染技能编辑器内容（池中全部技能 + 装备状态）
     */
    ui_renderSkillEditor() {
        if (typeof document === 'undefined') return;
        const body = document.getElementById('skill-editor-body');
        if (!body) return;
        const pool = Array.isArray(this.unlockedSkills) ? this.unlockedSkills : [];
        const equipped = new Set(this.equippedSkillIds || []);
        const cap = (CONFIG.gameplay && CONFIG.gameplay.maxEquippedSkills) || 4;

        // 头部计数与强制提示
        const countEl = document.getElementById('skill-editor-count');
        if (countEl) countEl.textContent = `已装备 ${equipped.size}/${cap}`;
        const hintEl = document.getElementById('skill-editor-hint');
        if (hintEl) {
            if (this._skillEditorForced) {
                hintEl.textContent = '技能已超过上限：请卸下不需要的技能，为新技能腾出装备位。';
                hintEl.style.display = 'block';
            } else {
                hintEl.style.display = 'none';
            }
        }

        const SOURCE_LABEL = { base: '基础', runeword: '词条', relic: '遗物', shop: '商店' };

        body.innerHTML = '';
        if (pool.length === 0) {
            body.innerHTML = '<div class="skill-editor-empty">尚未解锁任何技能。激活符文词条、拾取遗物或在局内商店购买即可获得技能。</div>';
            return;
        }
        pool.forEach(sk => {
            const isEquipped = equipped.has(sk.id);
            const atCap = equipped.size >= cap;
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'skill-editor-card' + (isEquipped ? ' is-equipped' : '');
            // 未装备且已满 → 视觉置灰但仍可点（点了会提示先卸下）
            if (!isEquipped && atCap) card.classList.add('is-locked');
            card.style.setProperty('--skill-color', sk.color || '#94a3b8');
            const cost = Math.max(0, Number(sk.cost) || 0);
            const lv = typeof this.combat_getSkillLevel === 'function' ? this.combat_getSkillLevel(sk.id) : 1;
            card.innerHTML = `
                <span class="skill-editor-card-icon">${pxIconHtml({ kind: 'skill', id: sk.id }, sk.icon || '✦')}</span>
                <span class="skill-editor-card-main">
                    <span class="skill-editor-card-title">
                        <b>${sk.name}</b>
                        <span class="skill-editor-card-lv" style="font-size:10px;padding:1px 5px;border-radius:0px;background:#1e293b;color:#fde68a;border:1px solid #fbbf24;">${_ui_gemPips(lv)}</span>
                        <span class="skill-editor-card-cost">${cost} 灵能</span>
                    </span>
                    <span class="skill-editor-card-desc">${sk.desc || ''}</span>
                </span>
                <span class="skill-editor-card-meta">
                    <span class="skill-editor-card-source">${SOURCE_LABEL[sk.source] || '技能'}</span>
                    <span class="skill-editor-card-toggle">${isEquipped ? '✓ 已装备' : '＋ 装备'}</span>
                </span>
            `;
            card.addEventListener('click', () => this.ui_toggleEquipSkill(sk.id));
            body.appendChild(card);
        });
    },


};

// 暴露到全局，供向后兼容
window.rune_launcher_system = rune_launcher_system;
