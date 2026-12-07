/**
 * src/ui/progressive_disclosure.js — [Ver 12.0] 渐进式功能披露与资源触发式教学管理器
 *
 * 设计原则：
 *  1) 多机制并行存在，但玩家尚未获得对应前置资源时绝不提前塞满界面打扰；
 *  2) 一旦获得前置资源，立刻披露对应入口并弹出简洁、非阻塞的引导卡片（375×667 零裁切、符合 G3 防穿透）；
 *  3) 同时记录「本局状态」与 localStorage 本地持久化，避免重复打扰。
 */
import { CONFIG } from '../config.js';
import { isRefinementFeatureUnlocked } from '../combat/ammo_refinement.js';

export const DISCLOSURE_STORAGE_KEY = 'echo_alchemist_v12_disclosed_features';

export const DISCLOSURE_KEYS = Object.freeze({
    AMMO_VAULT: 'ammo_vault',
    PLINKO_FUSION: 'plinko_fusion',
    PINBOARD_EDIT: 'pinboard_edit',
    RUNE_INFUSION: 'rune_infusion',
    PEG_ASSIMILATION: 'peg_assimilation',
    REFINEMENT_QUENCH: 'refinement_quench',
});

export const FEATURE_TIPS = Object.freeze({
    [DISCLOSURE_KEYS.AMMO_VAULT]: Object.freeze({
        key: DISCLOSURE_KEYS.AMMO_VAULT,
        icon: '📦',
        badge: '新入口',
        title: '弹药库已开启',
        body: '换下或未入选的子弹会自动存进弹药库，可随时无损换装，也能在倍率熔炉中当作副弹合成。',
        accent: '#f59e0b',
    }),
    [DISCLOSURE_KEYS.PLINKO_FUSION]: Object.freeze({
        key: DISCLOSURE_KEYS.PLINKO_FUSION,
        icon: '🎰',
        badge: '合成解锁',
        title: '炼金倍率熔炉已就绪',
        body: '副弹属性将拆为彩色属性珠落入 11 槽倍率台强化主弹；优先使用弹药库存作副弹，不占现役 3 槽。',
        accent: '#10b981',
    }),
    [DISCLOSURE_KEYS.PINBOARD_EDIT]: Object.freeze({
        key: DISCLOSURE_KEYS.PINBOARD_EDIT,
        icon: '🧩',
        badge: '构筑解锁',
        title: '编辑钉板已开启',
        body: '你已获得钉盘组件或符文！投珠前可点「编辑钉板」装配模块或定向赋能白钉，长期塑造专属钉盘。',
        accent: '#38bdf8',
    }),
    [DISCLOSURE_KEYS.RUNE_INFUSION]: Object.freeze({
        key: DISCLOSURE_KEYS.RUNE_INFUSION,
        icon: '🔮',
        badge: '符文灌注',
        title: '符文赋能已就绪',
        body: '在钉盘编辑器中使用「符文赋能」，可消耗符文把指定范围内的白钉永久同化为对应属性钉。',
        accent: '#a855f7',
    }),
    [DISCLOSURE_KEYS.PEG_ASSIMILATION]: Object.freeze({
        key: DISCLOSURE_KEYS.PEG_ASSIMILATION,
        icon: '✨',
        badge: '钉盘同化',
        title: '属性珠同化了白钉！',
        body: '属性珠撞击普通白钉时有珍贵小概率永久同化白钉，亦可凭符文定点同化，让钉盘越打越强。',
        accent: '#d29c2a',
    }),
    [DISCLOSURE_KEYS.REFINEMENT_QUENCH]: Object.freeze({
        key: DISCLOSURE_KEYS.REFINEMENT_QUENCH,
        icon: '⚗️',
        badge: '超凡共鸣',
        title: '检测到未知超凡共鸣',
        body: '你的弹药某项属性已触及超凡阈值！可在倍率熔炉或弹药库中开启「淬火」，感应未知形态。',
        accent: '#c49a45',
    }),
});

const ATTRIBUTED_KEYS = [
    'bounce', 'pierce', 'scatter', 'pyro', 'cryo', 'lightning',
    'venom', 'laser', 'echo', 'wind', 'flying_sword', 'overcharge', 'resonance',
];

function safeStorage() {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
}

function readPersistedSeenSet() {
    const store = safeStorage();
    if (!store) return new Set();
    try {
        const raw = store.getItem(DISCLOSURE_STORAGE_KEY);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.filter(k => typeof k === 'string'));
    } catch {
        // ignore storage parse failure
    }
    return new Set();
}

function writePersistedSeenSet(seenSet) {
    const store = safeStorage();
    if (!store) return false;
    try {
        store.setItem(DISCLOSURE_STORAGE_KEY, JSON.stringify(Array.from(seenSet)));
        return true;
    } catch {
        return false;
    }
}

function ensureRunSeenMap(game) {
    if (!game || typeof game !== 'object') return {};
    if (!game._disclosedFeatureTips || typeof game._disclosedFeatureTips !== 'object') {
        game._disclosedFeatureTips = {};
    }
    return game._disclosedFeatureTips;
}

/**
 * 判断某枚子弹配方是否带有属性或强化（含元素、功能属性、连射、特殊弹芯或高于基础值的增伤）
 */
export function isAttributedAmmo(recipe, baseDamage = (CONFIG?.gameplay?.baseDamage || 1)) {
    if (!recipe || typeof recipe !== 'object') return false;
    if (recipe.isLaser || recipe.explosive || recipe.isMatryoshka) return true;
    if (Math.max(0, Math.floor(Number(recipe.multicast) || 0)) > 0) return true;
    if ((Number(recipe.damage) || 0) > Math.max(1, Number(baseDamage) || 1)) return true;
    for (const key of ATTRIBUTED_KEYS) {
        if ((Number(recipe[key]) || 0) > 0) return true;
    }
    return false;
}

export function countAttributedAmmo(recipes, baseDamage = (CONFIG?.gameplay?.baseDamage || 1)) {
    if (!Array.isArray(recipes)) return 0;
    let count = 0;
    for (const recipe of recipes) {
        if (isAttributedAmmo(recipe, baseDamage)) count++;
    }
    return count;
}

function getActiveMagazine(game) {
    if (!game) return [];
    if (Array.isArray(game.workshopRun?.baseMagazine) && game.workshopRun.baseMagazine.length > 0) {
        return game.workshopRun.baseMagazine;
    }
    if (Array.isArray(game.ammoQueue) && game.ammoQueue.length > 0) {
        return game.ammoQueue.filter(r => r && !r._workshopCarry);
    }
    if (Array.isArray(game.workshopState?.recipes) && game.workshopState.recipes.length > 0) {
        return game.workshopState.recipes;
    }
    return [];
}

/**
 * 弹药库（Ammo Vault）：仅当库存 >= 1 枚子弹时披露
 */
export function shouldShowAmmoVault(game) {
    return Array.isArray(game?.ammoVault) && game.ammoVault.length >= 1;
}

/**
 * 炼金倍率熔炉（Plinko Fusion）：
 * 仅当玩家拥有库存子弹（>=1），或至少拥有 2 枚含属性/可合成子弹时披露
 */
export function shouldShowPlinkoFusion(game, { canFuse = true } = {}) {
    if (!game || !canFuse) return false;
    const vault = Array.isArray(game.ammoVault) ? game.ammoVault : [];
    if (vault.length >= 1) return true;
    const mag = getActiveMagazine(game);
    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const attributedCount = countAttributedAmmo(mag, baseDmg);
    return attributedCount >= 2;
}

/**
 * 编辑钉板：仅当持有钉盘模块、符文、清洗剂或未开封钉盘包时披露
 */
export function shouldShowPinboardEdit(game) {
    if (!game) return false;
    const modules = Array.isArray(game.ownedModuleComponents) ? game.ownedModuleComponents.length : 0;
    const runes = Array.isArray(game.runeInventory) ? game.runeInventory.length : 0;
    const cleaners = Math.max(0, Number(game.pinboardCleaners) || 0);
    const packs = Array.isArray(game.pinboardPacks) ? game.pinboardPacks.length : 0;
    return modules >= 1 || runes >= 1 || cleaners >= 1 || packs >= 1;
}

/**
 * 符文灌注/赋能：仅当持有符文（>=1）时披露高亮
 */
export function shouldShowRuneInfusion(game) {
    return Array.isArray(game?.runeInventory) && game.runeInventory.length >= 1;
}

/**
 * [Ver 13.3] 超凡淬火：仅当已有弹药触及任意超凡形态门槛（或已觉醒形态）时按需解锁
 */
export function shouldShowRefinement(game, context = null) {
    return isRefinementFeatureUnlocked(game, context);
}

/**
 * 返回全量渐进式披露状态快照（供 UI 渲染与自动化验收读取）
 */
export function getFeatureDisclosureState(game, { canFuse = true } = {}) {
    const vaultCount = Array.isArray(game?.ammoVault) ? game.ammoVault.length : 0;
    const mag = getActiveMagazine(game);
    const baseDmg = Math.max(1, Number(CONFIG?.gameplay?.baseDamage) || 1);
    const attributedAmmoCount = countAttributedAmmo([...mag, ...(Array.isArray(game?.ammoVault) ? game.ammoVault : [])], baseDmg);
    const modulesCount = Array.isArray(game?.ownedModuleComponents) ? game.ownedModuleComponents.length : 0;
    const runesCount = Array.isArray(game?.runeInventory) ? game.runeInventory.length : 0;
    const cleanersCount = Math.max(0, Number(game?.pinboardCleaners) || 0);
    const packsCount = Array.isArray(game?.pinboardPacks) ? game.pinboardPacks.length : 0;
    const assimilationCount = Math.max(0, Number(game?.runAssimilationCount) || 0);

    return {
        ammoVault: shouldShowAmmoVault(game),
        plinkoFusion: shouldShowPlinkoFusion(game, { canFuse }),
        pinboardEdit: shouldShowPinboardEdit(game),
        runeInfusion: shouldShowRuneInfusion(game),
        pegAssimilation: assimilationCount >= 1,
        refinementQuench: shouldShowRefinement(game),
        counts: {
            vault: vaultCount,
            attributedAmmo: attributedAmmoCount,
            modules: modulesCount,
            runes: runesCount,
            cleaners: cleanersCount,
            packs: packsCount,
            assimilations: assimilationCount,
        },
    };
}

export function hasSeenFeatureTip(game, key) {
    if (!key) return true;
    const runMap = game?._disclosedFeatureTips;
    if (runMap && runMap[key]) return true;
    if (game?._ignorePersistedDisclosureTips) return false;
    return readPersistedSeenSet().has(key);
}

export function markFeatureTipSeen(game, key, { persist = true } = {}) {
    if (!key) return;
    if (game && typeof game === 'object') {
        const runMap = ensureRunSeenMap(game);
        runMap[key] = true;
    }
    if (persist && !game?._ignorePersistedDisclosureTips) {
        const seen = readPersistedSeenSet();
        seen.add(key);
        writePersistedSeenSet(seen);
    }
}

export function resetFeatureTips(game = null, { clearStorage = false } = {}) {
    if (game && typeof game === 'object') {
        game._disclosedFeatureTips = {};
        game._lastDisclosedTip = null;
    }
    if (clearStorage) {
        const store = safeStorage();
        try { store?.removeItem(DISCLOSURE_STORAGE_KEY); } catch { /* ignore */ }
    }
    dismissFeatureTip();
}

// ── 非阻塞引导卡片 DOM 渲染（375×667 零裁切 + G3 防穿透 + 自动队列） ──

const _tipQueue = [];
let _activeTipEl = null;
let _activeDismissTimer = null;

function ensureDisclosureStyles() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    if (document.getElementById?.('v12-disclosure-styles')) return;
    const style = document.createElement('style');
    style.id = 'v12-disclosure-styles';
    style.textContent = `
        #v12-disclosure-tip-host {
            position: fixed;
            top: 52px;
            left: 50%;
            transform: translateX(-50%);
            width: min(350px, calc(100vw - 20px));
            z-index: 10050;
            pointer-events: none;
            display: flex;
            justify-content: center;
            box-sizing: border-box;
        }
        .v12-tip-card {
            pointer-events: auto;
            width: 100%;
            background: linear-gradient(160deg, rgba(15, 23, 42, 0.96), rgba(9, 13, 26, 0.97));
            border: 1.5px solid var(--v12-tip-accent, #fbbf24);
            border-radius: 12px;
            padding: 10px 12px;
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.58), 0 0 18px rgba(251, 191, 36, 0.16);
            color: #f8fafc;
            font-family: 'Microsoft YaHei', 'PingFang SC', sans-serif;
            display: flex;
            flex-direction: column;
            gap: 5px;
            box-sizing: border-box;
            opacity: 0;
            transform: translateY(-8px) scale(0.98);
            transition: opacity 0.18s ease, transform 0.18s ease;
        }
        .v12-tip-card.is-visible {
            opacity: 1;
            transform: translateY(0) scale(1);
        }
        .v12-tip-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .v12-tip-title-wrap {
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
        }
        .v12-tip-icon {
            font-size: 16px;
            line-height: 1;
            flex-shrink: 0;
        }
        .v12-tip-title {
            font-size: 13px;
            font-weight: 800;
            color: #fef3c7;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .v12-tip-badge {
            font-size: 10px;
            font-weight: 700;
            padding: 1px 6px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.1);
            color: var(--v12-tip-accent, #fde68a);
            border: 1px solid rgba(255, 255, 255, 0.16);
            white-space: nowrap;
            flex-shrink: 0;
        }
        .v12-tip-body {
            font-size: 11.5px;
            line-height: 1.42;
            color: #cbd5e1;
        }
        .v12-tip-foot {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            margin-top: 2px;
        }
        .v12-tip-close {
            appearance: none;
            border: 1px solid rgba(255, 255, 255, 0.22);
            background: rgba(30, 41, 59, 0.9);
            color: #e2e8f0;
            border-radius: 7px;
            padding: 3px 10px;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            line-height: 1.3;
        }
        .v12-tip-close:hover {
            filter: brightness(1.12);
        }
        .v12-disclosed-highlight {
            box-shadow: 0 0 0 1.5px rgba(251, 191, 36, 0.65), 0 0 14px rgba(56, 189, 248, 0.35) !important;
        }
    `;
    document.head?.appendChild(style);
}

function escapeHtml(text) {
    return String(text ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

export function dismissFeatureTip() {
    if (_activeDismissTimer) {
        clearTimeout(_activeDismissTimer);
        _activeDismissTimer = null;
    }
    if (_activeTipEl) {
        const el = _activeTipEl;
        _activeTipEl = null;
        el.classList.remove('is-visible');
        setTimeout(() => {
            el.remove();
            pumpTipQueue();
        }, 160);
    }
}

function pumpTipQueue() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    if (_activeTipEl || _tipQueue.length === 0) return;

    const next = _tipQueue.shift();
    if (!next) return;

    ensureDisclosureStyles();
    let host = document.getElementById('v12-disclosure-tip-host');
    if (!host) {
        host = document.createElement('div');
        host.id = 'v12-disclosure-tip-host';
        document.body?.appendChild(host);
    }

    const card = document.createElement('aside');
    card.className = 'v12-tip-card';
    card.dataset.tipKey = next.key;
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    card.style.setProperty('--v12-tip-accent', next.accent || '#fbbf24');

    // G3 门禁：阻断卡片上的指针/触控穿透，不影响卡片外区域交互
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        card.addEventListener(evt, stopLeak, { passive: true });
    });

    card.innerHTML = `
        <div class="v12-tip-head">
            <div class="v12-tip-title-wrap">
                <span class="v12-tip-icon" aria-hidden="true">${escapeHtml(next.icon)}</span>
                <span class="v12-tip-title">${escapeHtml(next.title)}</span>
            </div>
            <span class="v12-tip-badge">${escapeHtml(next.badge)}</span>
        </div>
        <div class="v12-tip-body">${escapeHtml(next.body)}</div>
        <div class="v12-tip-foot">
            <button type="button" class="v12-tip-close" data-v12-tip-close>知道了</button>
        </div>
    `;

    card.querySelector('[data-v12-tip-close]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissFeatureTip();
    });

    host.appendChild(card);
    _activeTipEl = card;
    requestAnimationFrame(() => card.classList.add('is-visible'));

    const duration = Math.max(2200, Number(next.durationMs) || 5800);
    _activeDismissTimer = setTimeout(() => {
        dismissFeatureTip();
    }, duration);
}

/**
 * 资源触发式首次引导：若尚未看过该特性说明，则记录已读并弹出非阻塞提示卡
 * @param {object} game
 * @param {string} key - DISCLOSURE_KEYS 之一
 * @param {object} options - { title, body, badge, durationMs, force, allowInTutorial, persist }
 * @returns {boolean} 是否本次新触发
 */
export function triggerFeatureTip(game, key, options = {}) {
    const base = FEATURE_TIPS[key];
    if (!base) return false;
    if (game?._isTutorialRun && !options.allowInTutorial) return false;
    if (!options.force && hasSeenFeatureTip(game, key)) return false;

    markFeatureTipSeen(game, key, { persist: options.persist !== false });
    const payload = {
        key,
        icon: options.icon || base.icon,
        badge: options.badge || base.badge,
        title: options.title || base.title,
        body: options.body || base.body,
        accent: options.accent || base.accent,
        durationMs: options.durationMs || 5800,
    };
    if (game && typeof game === 'object') {
        game._lastDisclosedTip = { ...payload, at: Date.now() };
    }
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return true;
    _tipQueue.push(payload);
    pumpTipQueue();
    return true;
}
