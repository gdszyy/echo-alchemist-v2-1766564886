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
import { isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import { getCampaignGateEvidence } from '../data/narrative_fragments.js';
import { Z_INDEX } from './kit/tokens.js';

export const DISCLOSURE_STORAGE_KEY = 'echo_alchemist_v12_disclosed_features';

export const DISCLOSURE_KEYS = Object.freeze({
    AMMO_VAULT: 'ammo_vault',
    PLINKO_FUSION: 'plinko_fusion',
    PINBOARD_EDIT: 'pinboard_edit',
    RUNE_INFUSION: 'rune_infusion',
    PEG_ASSIMILATION: 'peg_assimilation',
    REFINEMENT_QUENCH: 'refinement_quench',
    // [Ver 15.4] 技能联动 / 钉盘机构 / 活体晶石：一次性里程碑提示（T0 与 R1–R5 绝不触发）
    SKILL_SYNERGY_T1: 'skill_synergy_t1',
    SKILL_SYNERGY_T2: 'skill_synergy_t2',
    SKILL_SYNERGY_T3: 'skill_synergy_t3',
    PINBALL_MECH_UNLOCK: 'pinball_mech_unlock',
    CRYSTAL_ENEMY_FIRST: 'crystal_enemy_first',
    META_FIRST_DEATH_AWAKENED: 'meta_first_death_awakened',
    META_FIRST_IMPRINT_UNLOCKED: 'meta_first_imprint_unlocked',
    CARRIER_CUT_WARNING: 'carrier_cut_warning',
    SIGNAL_LOW_20_WARNING: 'signal_low_20_warning',
});

// [first visible round, first usable round]. A hidden feature has no lock badge.
const GUIDED_ROUNDS = new Map([
    ['fractionator_feed', [1, 2]],
    ['merchant_shop', [1, 2]],
    ['rune_anvil', [1, 3]],
    ['rune_launcher', [2, 3]],
    ['furnace_reforge', [2, 5]],
    [DISCLOSURE_KEYS.PLINKO_FUSION, [2, 5]],
    [DISCLOSURE_KEYS.PINBOARD_EDIT, [5, 5]],
    [DISCLOSURE_KEYS.RUNE_INFUSION, [5, 5]],
    ['potions', [5, 5]],
    [DISCLOSURE_KEYS.REFINEMENT_QUENCH, [5, 5]],
    ['boss_weakness', [4, 4]],
]);

export function isOnboardingActive(game) {
    return game?.onboardingRun?.active === true && game.saveData?.onboarding?.mode === 'guided'
        && !isCampaign100fMode(game) && !game._isTrainingMode && !game.trainingGround?.active;
}

export function getOnboardingGateState(game, featureKey) {
    const round = Math.max(1, Number(game?.round) || 1);
    const rule = GUIDED_ROUNDS.get(featureKey);
    if (!rule || round >= 5 || !isOnboardingActive(game)) return 'unlocked';
    const [visible, usable] = rule;
    if (round < visible) return 'hidden';
    return round < usable ? 'locked' : 'unlocked';
}

export function getOnboardingLockLabel(game, featureKey) {
    return getOnboardingGateState(game, featureKey) === 'locked'
        ? `R${GUIDED_ROUNDS.get(featureKey)[1]} 解锁` : '';
}

// Callers supply the actual feature prerequisites and any applicable campaign permission.
export function isFeatureAvailable(game, featureKey, nativeFeatureCondition, campaignGateAllowed = true) {
    return Boolean(nativeFeatureCondition && campaignGateAllowed
        && getOnboardingGateState(game, featureKey) === 'unlocked');
}

// Only static path data is used here. Callers cannot supply SVG markup.
function brassEmblem(path) {
    return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#e6be73" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

export const FEATURE_TIPS = Object.freeze({
    [DISCLOSURE_KEYS.AMMO_VAULT]: Object.freeze({
        key: DISCLOSURE_KEYS.AMMO_VAULT,
        iconSvg: brassEmblem('M3 7h18v13H3z M3 12h18 M10 10h4v5h-4z M6 7V4h12v3'),
        badge: '新入口',
        title: '弹药库已开启',
        body: '换下子弹自动入库，可无损换装或作副弹。',
        accent: '#f59e0b',
    }),
    [DISCLOSURE_KEYS.PLINKO_FUSION]: Object.freeze({
        key: DISCLOSURE_KEYS.PLINKO_FUSION,
        iconSvg: brassEmblem('M4 4h16l-6 10v6h-4v-6z M7 9h10'),
        badge: '合成解锁',
        title: '炼金倍率熔炉已就绪',
        body: '副弹拆珠落入倍率台强化主弹，不占现役槽。',
        accent: '#10b981',
    }),
    [DISCLOSURE_KEYS.PINBOARD_EDIT]: Object.freeze({
        key: DISCLOSURE_KEYS.PINBOARD_EDIT,
        iconSvg: brassEmblem('M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18'),
        badge: '构筑解锁',
        title: '编辑钉板已开启',
        body: '点「编辑钉板」装配组件或赋能白钉。',
        accent: '#38bdf8',
    }),
    [DISCLOSURE_KEYS.RUNE_INFUSION]: Object.freeze({
        key: DISCLOSURE_KEYS.RUNE_INFUSION,
        iconSvg: brassEmblem('M12 2l8 10-8 10-8-10z M8 12h8 M12 6v12'),
        badge: '符文灌注',
        title: '符文赋能已就绪',
        body: '消耗符文可将白钉永久同化为属性钉。',
        accent: '#a855f7',
    }),
    [DISCLOSURE_KEYS.PEG_ASSIMILATION]: Object.freeze({
        key: DISCLOSURE_KEYS.PEG_ASSIMILATION,
        iconSvg: brassEmblem('M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'),
        badge: '钉盘同化',
        title: '属性珠同化了白钉！',
        body: '属性珠撞击白钉有概率永久同化，越打越强。',
        accent: '#d29c2a',
    }),
    [DISCLOSURE_KEYS.REFINEMENT_QUENCH]: Object.freeze({
        key: DISCLOSURE_KEYS.REFINEMENT_QUENCH,
        iconSvg: brassEmblem('M8 3h8 M10 3v7L4 20h16l-6-10V3 M8 14h8'),
        badge: '超凡共鸣',
        title: '检测到未知超凡共鸣',
        body: '属性达超凡阈值，可在熔炉或弹药库淬火。',
        accent: '#c49a45',
    }),
    // ── [Ver 15.4] 五条里程碑一次性提示（05 §B.5 / 02 §4）────────────────────
    [DISCLOSURE_KEYS.SKILL_SYNERGY_T1]: Object.freeze({
        key: DISCLOSURE_KEYS.SKILL_SYNERGY_T1,
        iconSvg: brassEmblem('M4 15l8-7 8 7'),
        badge: '联动 T1',
        title: '技能联动已开启',
        body: '槽2 解锁：超频开始累积，词条变异写入技能。',
        accent: '#a855f7',
    }),
    [DISCLOSURE_KEYS.SKILL_SYNERGY_T2]: Object.freeze({
        key: DISCLOSURE_KEYS.SKILL_SYNERGY_T2,
        iconSvg: brassEmblem('M4 12l8-7 8 7 M4 19l8-7 8 7'),
        badge: '联动 T2',
        title: '共鸣爆发已就绪',
        body: '连环引爆后开窗：出膛短窗吃催化加成，格挡可反打晶石弹。',
        accent: '#c084fc',
    }),
    [DISCLOSURE_KEYS.SKILL_SYNERGY_T3]: Object.freeze({
        key: DISCLOSURE_KEYS.SKILL_SYNERGY_T3,
        iconSvg: brassEmblem('M4 9l8-6 8 6 M4 15l8-6 8 6 M4 21l8-6 8 6'),
        badge: '联动 T3',
        title: '双词条变异已解锁',
        body: '同一技能可叠 2 条词条变异，超频上限升至 3 枚。',
        accent: '#f0abfc',
    }),
    [DISCLOSURE_KEYS.PINBALL_MECH_UNLOCK]: Object.freeze({
        key: DISCLOSURE_KEYS.PINBALL_MECH_UNLOCK,
        iconSvg: brassEmblem('M12 2l9 5v10l-9 5-9-5V7z M12 8l4 4-4 4-4-4z'),
        badge: '机构上盘',
        title: '钉盘机构已就位',
        body: '撞机构攒连击与充能，磨满即换超频。',
        accent: '#b8863b',
    }),
    [DISCLOSURE_KEYS.CRYSTAL_ENEMY_FIRST]: Object.freeze({
        key: DISCLOSURE_KEYS.CRYSTAL_ENEMY_FIRST,
        iconSvg: brassEmblem('M12 2l8 7-8 13L4 9z M4 9h16 M12 2v20'),
        badge: '晶石来袭',
        title: '敌方开始发射晶石弹',
        body: '晶石弹会越过防线：格挡或击落可换共鸣，漏掉会积晶淤。',
        accent: '#e879f9',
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
    const defaultSlots = CONFIG?.gameplay?.moduleDefaultSlots || 3;
    const unlockedSlots = Math.max(0, Number(game.unlockedModuleSlots) || 0);
    const hasEmptyUnlockedSlot = Array.isArray(game.currentModuleLayout)
        && unlockedSlots > 0
        && game.currentModuleLayout.slice(0, unlockedSlots).some(entry => entry == null);
    return modules >= 1 || runes >= 1 || cleaners >= 1 || packs >= 1 || unlockedSlots > defaultSlots || hasEmptyUnlockedSlot;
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

// 标准局没有这两道门，不读战役账本。
export function getMetaProgressionDisclosure(game) {
    const { cognitive, carrier, carrierNodeTouched } = isCampaign100fMode(game)
        ? getCampaignGateEvidence(game) : { cognitive: true, carrier: true };
    const metaProgression = cognitive && carrier;
    return {
        metaProgression,
        metaGate1Cognitive: cognitive,
        metaGate2Carrier: carrier,
        // 误触只留工程噪点；已经知道真相的玩家仍需成功调谐，不能靠旧的触碰记录开门。
        metaGateState: cognitive ? (carrier ? 'unlocked' : 'cognitive_only')
            : (carrier || carrierNodeTouched ? 'carrier_touched' : 'locked'),
    };
}

export function shouldShowMetaProgression(game) {
    return getMetaProgressionDisclosure(game).metaProgression;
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
        ...getMetaProgressionDisclosure(game),
        ammoVault: shouldShowAmmoVault(game),
        plinkoFusion: isFeatureAvailable(game, DISCLOSURE_KEYS.PLINKO_FUSION, shouldShowPlinkoFusion(game, { canFuse })),
        pinboardEdit: isFeatureAvailable(game, DISCLOSURE_KEYS.PINBOARD_EDIT, shouldShowPinboardEdit(game)),
        runeInfusion: isFeatureAvailable(game, DISCLOSURE_KEYS.RUNE_INFUSION, shouldShowRuneInfusion(game)),
        pegAssimilation: assimilationCount >= 1,
        refinementQuench: isFeatureAvailable(game, DISCLOSURE_KEYS.REFINEMENT_QUENCH, shouldShowRefinement(game)),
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
            z-index: ${Z_INDEX.DISCLOSURE ?? 7350};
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
            border-radius: 0;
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
            border-radius: 0;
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
            border-radius: 0;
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

export function plainTipText(text) {
    return String(text ?? '')
        .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3\u2726\u25C6]/gu, '')
        .replace(/\s+/g, ' ').trim();
}

function escapeHtml(text) {
    return plainTipText(text)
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
                <span class="v12-tip-icon" aria-hidden="true">${next.iconSvg}</span>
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
    if (isOnboardingActive(game) && (Number(game.round) || 1) < 5) return false;
    if (game?._isTutorialRun && !options.allowInTutorial) return false;
    if (!options.force && hasSeenFeatureTip(game, key)) return false;

    markFeatureTipSeen(game, key, { persist: options.persist !== false });
    const payload = {
        key,
        iconSvg: base.iconSvg,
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

// ============================================================================
// [Ver 15.4] 里程碑一次性提示（T1–T3 联动阶位 / 钉盘机构 / 活体晶石）
// ----------------------------------------------------------------------------
// 全部复用 `triggerFeatureTip`：同一 key 全局只弹一次（localStorage 持久化），
// T0（R1–R5）与教程局一律静默，绝不提前塞满界面（G3）。
// ============================================================================

/** 联动阶位 → 提示 key（0 = T0 不弹） */
export const V154_TIER_TIP_KEYS = Object.freeze({
    1: DISCLOSURE_KEYS.SKILL_SYNERGY_T1,
    2: DISCLOSURE_KEYS.SKILL_SYNERGY_T2,
    3: DISCLOSURE_KEYS.SKILL_SYNERGY_T3,
});

export const V154_MILESTONE_TIP_KEYS = Object.freeze({
    TIER: V154_TIER_TIP_KEYS,
    PINBALL_MECH: DISCLOSURE_KEYS.PINBALL_MECH_UNLOCK,
    CRYSTAL_ENEMY: DISCLOSURE_KEYS.CRYSTAL_ENEMY_FIRST,
});

/**
 * 联动阶位提示：仅在首次进入 T1/T2/T3 时弹一次。
 * 读取 `game.skillSynergyTierPeak`（单调峰值）而不是本次 tier，避免回退/读档重复触发。
 * @param {object} game
 * @param {number} tier 0–3
 * @returns {boolean} 本次是否真的触发了新提示
 */
export function triggerSkillSynergyTierTip(game, tier) {
    const t = Math.floor(Number(tier) || 0);
    const key = V154_TIER_TIP_KEYS[t];
    if (!key) return false;
    if (!FEATURE_TIPS[key]) return false;
    // 峰值守卫：只有「第一次到达该阶」才允许记录（旧局读档不会重复弹）
    const peak = Math.floor(Number(game?.skillSynergyTierPeak) || 0);
    if (peak > 0 && t < peak && hasSeenFeatureTip(game, key)) return false;
    return triggerFeatureTip(game, key, { persist: true });
}

/**
 * 钉盘机构首次上盘提示（只弹一次）。
 * @param {object} game
 * @param {{kind?:string, title?:string}} [detail]
 */
export function triggerPinballMechUnlockTip(game, detail = {}) {
    const key = DISCLOSURE_KEYS.PINBALL_MECH_UNLOCK;
    if (!FEATURE_TIPS[key]) return false;
    const body = detail.kind
        ? `${detail.kind} 已上盘：撞机构攒连击与充能，磨满即换超频。`
        : undefined;
    return triggerFeatureTip(game, key, body ? { body } : {});
}

/** 活体晶石首次出现提示（只弹一次）。 */
export function triggerCrystalEnemyFirstTip(game) {
    const key = DISCLOSURE_KEYS.CRYSTAL_ENEMY_FIRST;
    if (!FEATURE_TIPS[key]) return false;
    return triggerFeatureTip(game, key, {});
}

/**
 * 统一入口（HUD 侧只调这一个）：按 key 触发任意一条 Ver 15.4 里程碑提示。
 * @param {object} game
 * @param {'skill_synergy_t1'|'skill_synergy_t2'|'skill_synergy_t3'|'pinball_mech_unlock'|'crystal_enemy_first'} key
 */
export function triggerV154MilestoneTip(game, key) {
    if (key === DISCLOSURE_KEYS.SKILL_SYNERGY_T1) return triggerSkillSynergyTierTip(game, 1);
    if (key === DISCLOSURE_KEYS.SKILL_SYNERGY_T2) return triggerSkillSynergyTierTip(game, 2);
    if (key === DISCLOSURE_KEYS.SKILL_SYNERGY_T3) return triggerSkillSynergyTierTip(game, 3);
    if (key === DISCLOSURE_KEYS.PINBALL_MECH_UNLOCK) return triggerPinballMechUnlockTip(game);
    if (key === DISCLOSURE_KEYS.CRYSTAL_ENEMY_FIRST) return triggerCrystalEnemyFirstTip(game);
    return false;
}
