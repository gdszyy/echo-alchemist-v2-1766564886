/**
 * game_system.js - 游戏核心系统
 * 
 * 职责：
 * - 游戏主循环 (sys_loop)
 * - 输入管理 (input_xxx)
 * - 视差偏移计算
 * - 存档读写 (sys_saveData / sys_loadSaveData)
 * - 游戏重置与初始化 (sys_resetGame / sys_initGameStart)
 * - 窗口尺寸响应 (sys_resize)
 * - 输入事件绑定 (sys_setupInputs)
 * - 选择阶段初始化 (sys_initSelectionPhase)
 * - 弹珠选择切换 (sys_toggleMarbleSelection)
 * - 分数乘数重置 (sys_resetMultiplier)
 */
import { calcDesperationMultiplier, relicSkillCap } from './relic_passives.js';
import {
    Vec2,
    showToast,
    Enemy,
    RewardDropEffect,
    FieldLootItem,
    RuneLoot,
    MarbleDefinition,
    Peg,
    SpecialSlot,
} from './entities.js';
import { CONFIG, RELIC_DB, BOSS_DB, ENEMY_CURVE_CONFIG } from './config.js';
import { getBossRewardPackRarity, generateStageShopInventory, isShelfItemUnlocked, containsTranscendent } from './data/stage_shop_catalog.js';
import { readRunEconomy, roundEconomy, runShelfCapacity } from './data/run_economy_config.js';
import { ecaEmit, ensureNarrativeProgress } from './campaign/eca_companion.js';
import { isCampaign100fMode } from './campaign/campaign_meta_economy.js';
import { getCampaignModifier } from './campaign/campaign_meta_talents.js';
import {
    clearCampaignMarchRuntime, initializeCampaignMarchRuntime, prepareCampaignMarchBattle,
    restoreCampaignMarchCheckpoint, saveCampaignMarchCheckpoint,
} from './campaign/world_march_runtime.js';
import { workshopPlaybackSteps } from './workshop_playback.js';
import { audio } from './audio.js';
import { loot_calcRuneDrop, loot_calcDefeatRuneDrop, loot_calcBossDeathRunes, readEnemyRelicCarrier } from './loot_system.js';
import { attachFieldRelicOrigin } from './pixel/enemy_relic.js';
import { RUNE_DB } from './rune_config.js';
import { POTION_SPELL_CONTENT_RUNE_COUNT } from './potion_spell_content.js';
import { pixiTick, pixiResize, pixiSetVisibility } from './render/pixi_bridge.js';
import { computePixelLayout, readPixelTargetWidth, beginPixelFrame, snapToArtPixel } from './render/pixel_canvas.js';
import { ceremonyDirector } from './ui/ceremony_director.js';
import { ensureAmmoVault, storeBulletsInVault } from './combat/ammo_vault.js';
import {
    getAllRefinedForms,
    hasAnyRefinePity,
    hasAnyRefinement,
    inheritRefinementOnReplace,
} from './combat/ammo_refinement.js';
import { drawPixelHud, PIXEL_HUD_TOP_CSS } from './pixel/hud_combat.js';
import { installDomKit } from './pixel/dom_kit.js';
import { pixiCleanupAllEffects, fireWave_pixiDestroy, greedyWheelEffect_pixiDestroy, doomsdayClock_pixiDestroy } from './render/pixi_effect_adapter.js';
import { eventBus, EVENT_TYPES } from './event_bus.js';
import { isUsableAmmo, recordAmmo, restoreAmmoHistory } from './combat/ammo_diagnostics.js';
import { evaluateSlowMotionGate } from './combat/damage_calc.js';
import { computeSkillCatalystMult } from './combat/skill_synergy.js';
import { hasUnexpectedEmptyOpening, recoverEmptyMagazine } from './combat/ammo_magazine.js';
import { calcCombatLauncherGeometryToTarget } from './utils/emitter_geometry.js';
import { captureRunViewport, combatSideInset, restoreRunViewport } from './utils/run_viewport.js';
import {
    getBossDisplayName,
    getBossPreviewInfo,
    getBossShortName,
    predictBossIdFromHistory,
    readSavedBossCount,
    resolveBossScheduleOnLoad,
} from './utils/boss_schedule_utils.js';
import { getAmmoFusionContext } from './ammo_fusion.js';
import { hasBlockingOverlayOpen } from './systems.js';
import { openAmmoFusion } from './ui/ammo_fusion.js';
import { getBossPreviewIconSrc } from './bitmap_icons.js';
import {
    addModuleComponentToInventory,
    createDefaultModuleLayout,
    collectModuleLayoutOverflow,
    setModulePegState,
    ensureModuleLayoutInstances,
    normalizeModuleInventory,
} from './pinboard_modules.js';
import {
    WORKSHOP_PURCHASE_JOURNAL_KEY,
    workshopApplyPurchaseJournal,
    workshopCheckpointBindingsMatch,
    workshopCloneRecipes,
    workshopCreatePurchaseJournal,
    workshopGetCheckpointBinding,
    workshopNormalizePurchaseJournal,
    prepareOnboardingGrind,
} from './workshop_flow.js';
import { drawRelicChoices } from './relic_choices.js';
import { ONBOARDING_GIFT_RUNES_BY_STARTER } from './data/progression_manifest.js';
import {
    applyElementRuneCredits,
    calculateBossAlchemyEssence,
    calculateRuneFragmentConversion,
    consumeTemporaryGrant,
    countPayableElementRunes,
    pendingTemporaryGrant,
} from './meta_upgrades.js';

/**
 * @function resolveRunTargetRounds
 * @description [Ver 17.0 B3] 全局「本局目标回合数」唯一事实源（SSOT）。
 *   此前 HUD 顶栏 / 元货币刷新 / 工坊圆桌抬头 / 首领情报 各自复制一份
 *   「100F 战役 → 100、无尽 → '∞'、普通 → CONFIG.gameplay.targetRounds」的三态判定，
 *   任一处漏改就会出现 R2/20 与 R2/100 并存的读数漂移。
 *   现在所有取值点一律调用本纯函数（无副作用、不读 DOM、无模块级状态）。
 *
 * 取值优先级：
 *   1. intel.targetRounds 为正数或 '∞'（首领情报已算好的权威值）
 *   2. game.campaignMode / game.saveData.campaignMode === 'campaign_100f' → 100
 *   3. game.campaignMode === 'endless_101+' → '∞'
 *   4. CONFIG.gameplay.targetRounds → 兜底 20
 *
 * @param {object|null} game 对局对象（只读 campaignMode / saveData.campaignMode）
 * @param {object|null} intel 首领情报对象（只读 targetRounds）
 * @returns {number|string} 目标回合数；无尽模式返回字符串 '∞'
 */
export function resolveRunTargetRounds(game = null, intel = null) {
    const intelRounds = intel?.targetRounds;
    if (intelRounds === '∞') return '∞';
    const intelNum = Number(intelRounds);
    if (Number.isFinite(intelNum) && intelNum > 0) return intelNum;
    const mode = game?.campaignMode;
    const savedMode = game?.saveData?.campaignMode;
    if (mode === 'campaign_100f' || savedMode === 'campaign_100f') return 100;
    if (mode === 'endless_101+') return '∞';
    return Number(CONFIG?.gameplay?.targetRounds) || 20;
}

const RUN_STATE_SCHEMA = 'echo-alchemist-run-state';
const RUN_STATE_VERSION = 2;

function createRunId() {
    return Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16)).join('-');
}
function getSavedRunId(state) {
    if (typeof state.runId === 'string' && state.runId) return state.runId;
    // A legacy checkpoint must get the same ID on repeat loads until the next
    // normal save includes it. Existing v2 checkpoints carry savedAt.
    return 'legacy-' + (state.savedAt || 0) + '-' + state.round + '-' + (state.score || 0);
}

const TUTORIAL_START_PEGS_PER_TYPE = 3;
import {
    isWorkshopLockedThrow, normalizeWorkshopBattle,
} from './ui/workshop_regrind_runtime.js';

const RUN_SAVE_POINTS = new Set(['round_start', 'selection', 'gathering_idle', 'combat_idle']);

// ─────────────────────────────────────────────────────────────────────────────
// [v15.4 · 05 §A.7] 持久化取值安全阀（非法/缺失 → 默认值，旧存档逐位兼容）
// ─────────────────────────────────────────────────────────────────────────────
function _v154SaveNum(value, fallback, min = -Infinity, max = Infinity) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}
function _v154SaveInt(value, fallback, min = 0, max = 1e9) {
    return Math.floor(_v154SaveNum(value, fallback, min, max));
}
const V154_ENEMY_SAVE_FIELDS = [
    '_livingArchetype', '_livingId', '_livingCooldown', '_livingShotsFired',
    '_spireCharge', '_rxnEscalation', '_rxnIds', '_cblDotMult', '_cblLedgerMult',
    'crystalFractureTurns',
];
const PERMANENT_ROUND_BOOST = 'permanent';

function _encodeRoundBoostMap(source) {
    const result = {};
    for (const [key, rawValue] of Object.entries(source || {})) {
        if (rawValue === Infinity) result[key] = PERMANENT_ROUND_BOOST;
        else if (Number.isFinite(rawValue) && rawValue >= 0) result[key] = rawValue;
    }
    return result;
}

function _decodeRoundBoostMap(source) {
    const result = {};
    for (const [key, rawValue] of Object.entries(source || {})) {
        if (rawValue === PERMANENT_ROUND_BOOST) result[key] = Infinity;
        else if (Number.isFinite(rawValue) && rawValue >= 0) result[key] = rawValue;
    }
    return result;
}

function _isValidRoundBoostMap(source) {
    return !!source && typeof source === 'object' && !Array.isArray(source)
        && Object.values(source).every(value => value === PERMANENT_ROUND_BOOST
            || (Number.isFinite(value) && value >= 0));
}

function _potionAlchemyFingerprint(state) {
    const draft = state.potionAlchemyDraft || {};
    // Rendered state, the restoration notice and hydrated descriptions are derived.
    const runeKeys = entries => (entries || []).map(rune => [rune.id, Number(rune.level) || 1]);
    const consumed = Array.isArray(draft.consumedRunes) ? draft.consumedRunes : [];
    const pending = Array.isArray(draft.pendingRunes) ? draft.pendingRunes
        : (draft.root ? [] : consumed.slice(-POTION_SPELL_CONTENT_RUNE_COUNT));
    return JSON.stringify([
        state.preparedPotionSpell ?? null,
        state.knownPotionSpellIds || [],
        state.potionRecipeHistory || [],
        state.runFragments || 0,
        runeKeys(consumed),
        runeKeys(pending),
        draft.root ?? null,
        draft.formId || 'bottle',
        draft.slotType ?? null,
    ]);
}

function _getRoundStartBossThreat(game) {
    const preview = getBossPreviewInfo(game, ENEMY_CURVE_CONFIG);
    if (!preview) return null;

    const { bossId, known, nextRound, turnsUntil } = preview;
    const isNow = turnsUntil <= 0;
    const shortName = known ? getBossShortName(bossId, CONFIG.balance?.bossConfigs, BOSS_DB) : '未知首领';
    const fullName = known ? getBossDisplayName(bossId, CONFIG.balance?.bossConfigs, BOSS_DB) : '未知首领';

    if (preview.activeBoss) {
        return {
            bossId, known, stateClass: 'is-now', kicker: '当前首领',
            label: shortName + ' · 交战中', meta: '',
            iconSrc: getBossPreviewIconSrc(bossId, { known }),
            title: fullName + ' 交战中',
        };
    }
    return {
        bossId,
        known,
        stateClass: isNow ? 'is-now' : (turnsUntil <= 1 ? 'is-soon' : 'is-countdown'),
        kicker: isNow ? '本回合首领' : '下一首领',
        label: isNow ? `${shortName} 登场` : `${shortName} · ${turnsUntil} 回合后`,
        meta: known ? `第 ${nextRound} 回合` : `第 ${nextRound} 回合 · 尚未遭遇`,
        iconSrc: getBossPreviewIconSrc(bossId, { known }),
        title: isNow
            ? `${fullName} 将在本回合登场`
            : `${fullName} 将在第 ${nextRound} 回合出现（${turnsUntil} 回合后）`,
    };
}

function isReplay(game) {
    return !!(game.isOnboardingReplay || game._isOnboardingReplay);
}

function guidedStandard(game) {
    const profile = game.saveData?.onboarding;
    return profile?.mode === 'guided' && !profile.completedRuns
        && game.campaignMode === 'standard_20f' && !game._isTutorialRun && !isReplay(game)
        && !game._isTrainingMode && !game.trainingGround?.active && game.phase !== 'training';
}

function attachGuidedGrind(game) {
    const settle = game.workshop_markSettled;
    if (!settle || game.onboardingRun.r1WorkshopEssenceUsed) return;
    // Both instant and animated exits use this bound reducer. Detach after the first eligible pack.
    game._detachGuidedGrind = () => {
        game.workshop_markSettled = settle;
        game._detachGuidedGrind = null;
    };
    game.workshop_markSettled = function (...args) {
        if (prepareOnboardingGrind(game)) game._detachGuidedGrind();
        return settle.apply(game, args);
    };
}

function completedProfile(game, runId) {
    const profile = game.saveData?.onboarding;
    if (!runId || runId !== game._runId || !profile || isReplay(game)
        || game._isTutorialRun || game._isTrainingMode || game.trainingGround?.active
        || game.phase === 'training' || isCampaign100fMode(game)
        || profile.lastCompletedRunId === runId || game.onboardingRun?.completedCounted) return null;
    return { ...profile, completedRuns: (profile.completedRuns || 0) + 1, lastCompletedRunId: runId };
}

export const game_system = {
    onboarding_setVeteranMode() {
        if (isReplay(this) || !this.saveData) return false;
        const onboarding = { version: 1, completedRuns: 0, ...this.saveData.onboarding, mode: 'veteran' };
        if (!this.sys_saveData({ ...this.saveData, onboarding })) return false;
        this.saveData.onboarding = onboarding;
        if (this.onboardingRun) this.onboardingRun.active = false;
        this._detachGuidedGrind?.();
        return true;
    },

    onboarding_markRunCompleted(runId = this._runId) {
        const onboarding = completedProfile(this, runId);
        if (!onboarding || !this.sys_saveData({ ...this.saveData, onboarding })) return false;
        this.saveData.onboarding = onboarding;
        if (this.onboardingRun) this.onboardingRun.completedCounted = true;
        return true;
    },

    /**
     * Capture the current run/phase ownership for an asynchronous continuation.
     * Phase-bound tokens are invalidated by an actual phase change; run-bound
     * tokens survive phase changes but never survive abandon, game over or reset.
     */
    sys_captureLifecycleToken(options = {}) {
        if (!Number.isInteger(this._runLifecycleEpoch)) this._runLifecycleEpoch = 1;
        if (!Number.isInteger(this._phaseLifecycleEpoch)) this._phaseLifecycleEpoch = 1;
        return Object.freeze({
            runEpoch: this._runLifecycleEpoch,
            phaseEpoch: options.phaseBound ? this._phaseLifecycleEpoch : null,
        });
    },

    sys_isLifecycleTokenCurrent(token) {
        if (!token || token.runEpoch !== this._runLifecycleEpoch) return false;
        return token.phaseEpoch === null || token.phaseEpoch === this._phaseLifecycleEpoch;
    },

    sys_scheduleLifecycleTimeout(callback, delayMs = 0, options = {}) {
        if (typeof callback !== 'function') return null;
        if (!(this._lifecycleTimeouts instanceof Map)) this._lifecycleTimeouts = new Map();
        const token = options.token || this.sys_captureLifecycleToken({ phaseBound: !!options.phaseBound });
        const timeoutId = setTimeout(() => {
            const record = this._lifecycleTimeouts?.get(timeoutId);
            this._lifecycleTimeouts?.delete(timeoutId);
            if (!this.sys_isLifecycleTokenCurrent(token)) {
                if (typeof record?.onStale === 'function') record.onStale();
                return;
            }
            callback();
        }, Math.max(0, Number(delayMs) || 0));
        this._lifecycleTimeouts.set(timeoutId, {
            onCancel: options.onCancel || null,
            onStale: options.onStale || options.onCancel || null,
        });
        return timeoutId;
    },

    sys_scheduleLifecycleFrame(callback, options = {}) {
        if (typeof callback !== 'function') return null;
        if (!(this._lifecycleFrames instanceof Map)) this._lifecycleFrames = new Map();
        const token = options.token || this.sys_captureLifecycleToken({ phaseBound: !!options.phaseBound });
        const frameId = requestAnimationFrame(() => {
            const record = this._lifecycleFrames?.get(frameId);
            this._lifecycleFrames?.delete(frameId);
            if (!this.sys_isLifecycleTokenCurrent(token)) {
                if (typeof record?.onStale === 'function') record.onStale();
                return;
            }
            callback();
        });
        this._lifecycleFrames.set(frameId, {
            onCancel: options.onCancel || null,
            onStale: options.onStale || options.onCancel || null,
        });
        return frameId;
    },

    sys_cancelLifecycleTimeout(timeoutId) {
        const record = this._lifecycleTimeouts?.get(timeoutId);
        if (!record) return false;
        clearTimeout(timeoutId);
        this._lifecycleTimeouts.delete(timeoutId);
        if (typeof record.onCancel === 'function') record.onCancel();
        return true;
    },

    /**
     * Execute a state-machine continuation in its owning gameplay phase. The
     * Truth Book is a temporary phase with an explicit return target, so a due
     * continuation is parked until that target returns. A real phase change
     * cancels it instead of advancing behind the new flow.
     */
    sys_runOrDeferLifecycleContinuation(key, callback, options = {}) {
        if (typeof callback !== 'function') return false;
        const token = options.token || this.sys_captureLifecycleToken();
        const expectedPhase = options.expectedPhase || this.phase || null;
        const cancel = () => {
            if (typeof options.onCancel === 'function') options.onCancel();
            return false;
        };
        if (!this.sys_isLifecycleTokenCurrent(token)) return cancel();
        const phaseMatches = !expectedPhase || this.phase === expectedPhase;
        if (phaseMatches && !this.isPaused) {
            callback();
            return true;
        }

        const canReturnFromTemporaryPhase = this.phase === 'truth_book'
            && this.truthBookReturnState?.phase === expectedPhase;
        const canResumeAfterPause = phaseMatches && this.isPaused;
        if (!canReturnFromTemporaryPhase && !canResumeAfterPause) return cancel();

        if (!(this._deferredLifecycleContinuations instanceof Map)) {
            this._deferredLifecycleContinuations = new Map();
        }
        const continuationKey = String(key || `continuation:${Date.now()}`);
        if (!this._deferredLifecycleContinuations.has(continuationKey)) {
            this._deferredLifecycleContinuations.set(continuationKey, {
                callback,
                token,
                expectedPhase,
                onCancel: options.onCancel || null,
            });
        }
        return 'deferred';
    },

    sys_flushDeferredLifecycleContinuations() {
        if (!(this._deferredLifecycleContinuations instanceof Map)
            || this._deferredLifecycleContinuations.size === 0) return 0;
        if (this.isPaused) return 0;
        let executed = 0;
        for (const [key, record] of [...this._deferredLifecycleContinuations]) {
            if (this.isPaused) break;
            if (!this.sys_isLifecycleTokenCurrent(record.token)) {
                this._deferredLifecycleContinuations.delete(key);
                if (typeof record.onCancel === 'function') record.onCancel();
                continue;
            }
            if (this.phase === record.expectedPhase) {
                this._deferredLifecycleContinuations.delete(key);
                record.callback();
                executed++;
            } else if (this.phase !== 'truth_book') {
                this._deferredLifecycleContinuations.delete(key);
                if (typeof record.onCancel === 'function') record.onCancel();
            }
        }
        return executed;
    },

    /**
     * Invalidate every continuation owned by the previous run. Clearing native
     * timers is an optimization; callback wrappers also check the epoch so a
     * cancelled callback forced by a test/fake clock still cannot mutate state.
     */
    sys_invalidateRunLifecycle(reason = 'reset') {
        this.pinboardReveal?.cancel(reason);
        this._runLifecycleEpoch = (Number.isInteger(this._runLifecycleEpoch) ? this._runLifecycleEpoch : 0) + 1;
        this._phaseLifecycleEpoch = 1;

        if (this._lifecycleTimeouts instanceof Map) {
            for (const [timeoutId, record] of this._lifecycleTimeouts) {
                clearTimeout(timeoutId);
                if (typeof record?.onCancel === 'function') record.onCancel();
            }
            this._lifecycleTimeouts.clear();
        }
        if (this._lifecycleFrames instanceof Map) {
            for (const [frameId, record] of this._lifecycleFrames) {
                cancelAnimationFrame(frameId);
                if (typeof record?.onCancel === 'function') record.onCancel();
            }
            this._lifecycleFrames.clear();
        }
        if (this._deferredLifecycleContinuations instanceof Map) {
            for (const record of this._deferredLifecycleContinuations.values()) {
                if (typeof record?.onCancel === 'function') record.onCancel();
            }
            this._deferredLifecycleContinuations.clear();
        }
        const potionContinuation = this._potionBlockedContinuation;
        this._potionBlockedContinuation = null;
        this._retryingPotionBlockedContinuation = false;
        if (typeof potionContinuation?.onCancel === 'function') potionContinuation.onCancel();

        if (typeof this.input_cancelActiveInteraction === 'function') {
            this.input_cancelActiveInteraction(null, { reason: `lifecycle:${reason}` });
        }
        if (this._marbleShopSession) this.ui_closeMarbleShop?.({ restoreFocus: false });
        this._pauseLeases = new Map();
        this.isPaused = false;
        this._pausedFromPhase = null;
        this._runeLauncherPauseToken = null;
        this._runeLauncherReturnFocus = null;
        this._runeLauncherReturnPhase = null;
        this._roundStartResolverActive = false;
        this._roundStartResolverCurrentRewardId = null;
        this._roundStartBannerActive = false;
        this._roundStartBannerFlowKey = null;
        this._roundStartTerminalKey = null;
        this._roundStartCheckpointReady = false;
        this._combatCheckpointReady = false;
        this._combatCheckpointSavedAt = null;
        this._roundFinalizeKey = null;
        this._roundStartRelicHookDelayActive = false;
        this._marblePackGrindActive = false;
        this._normalDispatchActive = false;
        if (typeof document !== 'undefined') {
            document.getElementById('normal-workshop-dispatch-overlay')?.remove();
            document.getElementById('plinko-fusion-overlay')?.remove();
            document.getElementById('bullet-anatomy-overlay')?.remove();
            document.getElementById('mobile-skill-guide-overlay')?.remove();
        }
        return this._runLifecycleEpoch;
    },

    /**
     * Acquire an opaque pause ownership token. Every caller must retain and
     * release only its own token; gameplay resumes after the final lease leaves.
     */
    sys_acquirePauseLease(ownerId) {
        const normalizedOwner = String(ownerId || '').trim();
        if (!normalizedOwner) throw new TypeError('pause lease ownerId is required');
        if (!(this._pauseLeases instanceof Map)) this._pauseLeases = new Map();
        if (!Number.isInteger(this._pauseLeaseSequence)) this._pauseLeaseSequence = 0;
        const token = Object.freeze({
            leaseId: `${this._runLifecycleEpoch || 0}:${++this._pauseLeaseSequence}`,
        });
        if (this._pauseLeases.size === 0) this._pausedFromPhase = this.phase || null;
        this._pauseLeases.set(token, normalizedOwner);
        this.isPaused = true;
        return token;
    },

    sys_releasePauseLease(token) {
        if (!(this._pauseLeases instanceof Map) || !this._pauseLeases.has(token)) return false;
        this._pauseLeases.delete(token);
        if (this._pauseLeases.size === 0) {
            this.isPaused = false;
            this._pausedFromPhase = null;
            this.sys_flushDeferredLifecycleContinuations();
        } else {
            this.isPaused = true;
        }
        return true;
    },

    sys_hasPendingPotionAlchemyDraft() {
        return Array.isArray(this._potionAlchemyDraft?.consumedRunes)
            && this._potionAlchemyDraft.consumedRunes.length > 0;
    },

    /**
     * Own a transition that the player explicitly vetoed while an alchemy
     * draft was still live. Rune-launcher actions save after the draft is
     * resolved; sys_saveRunState uses that boundary to retry exactly once.
     */
    sys_deferPotionBlockedContinuation(key, callback, options = {}) {
        if (typeof callback !== 'function') return false;
        const continuationKey = String(key || `potion-transition:${this._runLifecycleEpoch || 0}`);
        const current = this._potionBlockedContinuation;
        if (current) {
            if (this.sys_isLifecycleTokenCurrent(current.token)) return false;
            if (typeof current.onCancel === 'function') current.onCancel();
        }
        this._potionBlockedContinuation = {
            key: continuationKey,
            callback,
            expectedPhase: options.expectedPhase || this.phase || null,
            token: options.token || this.sys_captureLifecycleToken(),
            onCancel: options.onCancel || null,
        };
        return false;
    },

    sys_retryPotionBlockedContinuation() {
        const record = this._potionBlockedContinuation;
        if (!record || this._retryingPotionBlockedContinuation
            || this.sys_hasPendingPotionAlchemyDraft()) return false;
        const phaseMatches = !record.expectedPhase || this.phase === record.expectedPhase;
        if (!this.sys_isLifecycleTokenCurrent(record.token) || !phaseMatches) {
            this._potionBlockedContinuation = null;
            if (typeof record.onCancel === 'function') record.onCancel();
            return false;
        }
        this._potionBlockedContinuation = null;
        this._retryingPotionBlockedContinuation = true;
        try {
            record.callback();
            return true;
        } finally {
            this._retryingPotionBlockedContinuation = false;
        }
    },

    /**
     * @method sys_loop
     * @description 游戏主循环，由 requestAnimationFrame 驱动。
     */
    sys_loop() {
        // [省电] 循环被 visibilitychange 后台暂停时，不再继续渲染（rAF 链就此中断）
        if (this._loopStopped) return;

        const _now = performance.now();

        // ==================== [省电] 静态阶段降帧节流 ====================
        // 战斗/试炼/研磨为动画活跃阶段，满帧运行；其余菜单阶段（抉择/商店/图鉴等）及暂停态
        // 画面基本静止，按 idleFrameInterval 节流到低帧，显著降低移动端 GPU 占用与发热。
        const _activePhase = !this.isPaused && (this.phase === 'combat' || this.phase === 'training' || this.phase === 'gathering');
        if (!_activePhase) {
            const _idleInterval = CONFIG.performance.idleFrameInterval || 66;
            if (this._lastRenderTime && (_now - this._lastRenderTime) < _idleInterval) {
                this._rafId = requestAnimationFrame(() => this.sys_loop());
                return;
            }
        }
        this._lastRenderTime = _now;

        // ==================== [自适应性能] FPS 采样与等级调整 ====================
        // 仅在活跃阶段采样，避免菜单降帧被误判为卡顿而错误降级特效等级。
        if (_activePhase) {
        if (this._lastFrameTime > 0) {
            const _dt = _now - this._lastFrameTime;
            // 只记录合理范围内的帧时间（5ms ~ 200ms），过滤标签页切换等异常
            if (_dt > 5 && _dt < 200) {
                const _perfCfg = CONFIG.performance;
                const _samples = this._fpsSamples;
                _samples.push(_dt);
                if (_samples.length > _perfCfg.fpsSampleWindow) _samples.shift();
                // 计算滑动平均 FPS
                const _avgDt = _samples.reduce((a, b) => a + b, 0) / _samples.length;
                this.avgFps = Math.round(1000 / _avgDt);

                // 仅在采样窗口满后才开始评估等级（避免启动时误判）
                // 手动模式下跳过自适应调整
                if (_samples.length >= _perfCfg.fpsSampleWindow && !this._perfManualMode) {
                    const _dtSec = _dt / 1000; // 本帧时长（秒），用于计时器累加
                    const _level = this.perfQualityLevel;

                    if (this.avgFps < _perfCfg.fpsThresholdDown && _level !== 'low') {
                        // 连续低帧：累加降级计时器
                        this._perfDownTimer += _dtSec;
                        this._perfUpTimer = 0;
                        if (this._perfDownTimer >= _perfCfg.downgradeHoldSec) {
                            this._perfDownTimer = 0;
                            const _prev = _level;
                            this.perfQualityLevel = _level === 'high' ? 'medium' : 'low';
                            this.shadowBlurEnabled = _perfCfg[this.perfQualityLevel].shadowBlurEnabled !== false;
                            if (CONFIG.debug) console.info(`[Perf] 特效等级降级: ${_prev} → ${this.perfQualityLevel}（平均 FPS: ${this.avgFps}）`);
                        }
                    } else if (this.avgFps > _perfCfg.fpsThresholdUp && _level !== 'high') {
                        // 连续高帧：累加升级计时器
                        this._perfUpTimer += _dtSec;
                        this._perfDownTimer = 0;
                        if (this._perfUpTimer >= _perfCfg.upgradeHoldSec) {
                            this._perfUpTimer = 0;
                            const _prev = _level;
                            this.perfQualityLevel = _level === 'low' ? 'medium' : 'high';
                            this.shadowBlurEnabled = _perfCfg[this.perfQualityLevel].shadowBlurEnabled !== false;
                            if (CONFIG.debug) console.info(`[Perf] 特效等级升级: ${_prev} → ${this.perfQualityLevel}（平均 FPS: ${this.avgFps}）`);
                        }
                    } else {
                        // FPS 处于正常区间，重置两个计时器
                        this._perfDownTimer = 0;
                        this._perfUpTimer = 0;
                    }
                }
            }
        }
        this._lastFrameTime = _now;
        } else {
            this._lastFrameTime = 0;  // 重置，回到活跃阶段时重新起算 dt（避免跨菜单的超大 dt）
        }
        // ==================== [自适应性能] END ====================

        // 暂停时跳过物理更新，但继续请求下一帧以保持 rAF 循环活跃
        if (this.isPaused) {
            if (this._pauseTruthBookOpen || this._overlayTruthBookOpen) this.truthBook?.update();
            this._rafId = requestAnimationFrame(() => this.sys_loop());
            return;
        }

        let workshopSteps = 0;
        if (this.phase === 'gathering' && isWorkshopLockedThrow(this.workshopState)) {
            this._workshopClock ??= {};
            workshopSteps = workshopPlaybackSteps(this._workshopClock, _now, {
                identity: this.workshopState.physics,
                rate: this._workshopPlayback === 'fast' ? 3 : this._workshopPlayback === 'slow' ? 0.35 : 0.7,
                paused: this._workshopPlaybackPaused,
                skip: this._workshopPlayback === 'skip',
            });
            if (!workshopSteps) {
                this._rafId = requestAnimationFrame(() => this.sys_loop());
                return;
            }
        }

        // [修复-bullet-time + v10.1 平滑缓出 + v12.0 离战自动清理] 子弹时间倒计时与恢复
        this.frameDamageAccumulator = 0;
        this._bypassParticlesThisFrame = 0;
        if (this.phase !== 'combat' && this.phase !== 'training') {
            this._hitstopFrames = 0;
            this._hitstopTotalFrames = 0;
            this._hitstopCooldown = 0;
            this._critFlashFrames = 0;
        }
        if (this._hitstopCooldown > 0) this._hitstopCooldown--;
        if (this.phase !== 'combat' && (this.slowMotionTimer > 0 || this.isSlowMotion)) {
            this.slowMotionTimer = 0;
            this.isSlowMotion = false;
            this._slowMotionLabel = '';
            this.timeScale = this.baseTimeScale || 1.0;
        } else if (this.slowMotionTimer > 0) {
            this.slowMotionTimer -= 1;
            if (this.slowMotionTimer <= 0) {
                this.slowMotionTimer = 0;
                this.timeScale = this.baseTimeScale;
                this._slowMotionLabel = '';
            } else if (this.slowMotionTimer <= 6) {
                // 尾段 6 帧丝滑恢复至 baseTimeScale，手感更顺畅
                const t = 1 - this.slowMotionTimer / 6;
                const slowBase = this._slowMotionTargetScale || 0.22;
                this.timeScale = slowBase + (this.baseTimeScale - slowBase) * t;
            }
        }
        // 同步 UI 蒙版状态（ui_updateSlowMotion 读取此 flag 控制 #slow-motion-overlay 显隐）
        this.isSlowMotion = this.slowMotionTimer > 0;

        let effectiveTimeScale = this.timeScale;
        if ((this.phase === 'combat' || this.phase === 'training') && this._hitstopFrames > 0) {
            const total = Math.max(1, this._hitstopTotalFrames || this._hitstopFrames);
            const elapsed = total - this._hitstopFrames;
            const progress = elapsed / total;
            const easeOut = 1 - Math.pow(1 - progress, 2);
            const factor = elapsed === 0 ? 0.04 : (0.04 + 0.96 * easeOut);
            effectiveTimeScale = this.timeScale * factor;
            this._hitstopFrames -= 1;
            if (this._hitstopFrames <= 0) this._hitstopTotalFrames = 0;
        }
        const timeScale = effectiveTimeScale;

        // 处理震动衰减
        let shakeX = 0, shakeY = 0;
        if (this.screenShake > 0) {
            shakeX = (Math.random() - 0.5) * this.screenShake;
            shakeY = (Math.random() - 0.5) * this.screenShake;
            this.screenShake *= 0.9;
            if (this.screenShake < 0.5) this.screenShake = 0;
        }
        // [打击感] 高频持续震动（穿透类）：幅度随剩余时间衰减
        if (this._shakeHighFreq && this._shakeHighFreq.duration > 0) {
            const hf = this._shakeHighFreq;
            const ratio = hf.duration / hf.totalDuration;  // 1→0 线性衰减
            const amp = hf.amplitude * ratio;
            shakeX += (Math.random() - 0.5) * amp;
            shakeY += (Math.random() - 0.5) * amp;
            hf.duration--;
            if (hf.duration <= 0) this._shakeHighFreq = null;
        }

        // [像素风] 每帧把逻辑坐标映射到美术像素缓冲；震动位移吸附到整美术像素，避免整屏亚像素抖糊
        if (this.pixelLayout) {
            beginPixelFrame(this.ctx, this.pixelLayout);
            shakeX = snapToArtPixel(shakeX, this.pixelLayout.sx);
            shakeY = snapToArtPixel(shakeY, this.pixelLayout.sy);
        }

        this.ctx.save();

        // 应用震动偏移
        this.ctx.translate(shakeX, shakeY);

        // 1. 基础渲染准备
        this.render_clearCanvas();

        // 2. 全局状态更新（平滑倾斜插值）
        const manualWorkshopFlight = this.phase === 'gathering'
            && isWorkshopLockedThrow(this.workshopState) && this.workshopState.physics.mode === 'manual';
        if (!manualWorkshopFlight) {
            const smoothSpeed = Math.min(1, (CONFIG.physics.tiltSmoothing || 0.05) * timeScale);
            this.boardTilt.current.x += (this.boardTilt.target.x - this.boardTilt.current.x) * smoothSpeed;
            this.boardTilt.current.y += (this.boardTilt.target.y - this.boardTilt.current.y) * smoothSpeed;
        }
        this.sys_syncPegboard3DTilt?.();

        // 3. 背景层渲染
        if (this.phase !== 'combat' && this.phase !== 'training') {
            this.render_background();
        }

        // 4. 特殊阶段更新
        if (this.phase === 'truth_book' || this._overlayTruthBookOpen) {
            this.truthBook.update();
        }
        if (this.phase === 'training') {
            this.trainingGround.update();
        }

        // 5. 阶段逻辑与渲染分发
        switch (this.phase) {
            case 'gathering':
                if (isWorkshopLockedThrow(this.workshopState)) {
                    const steps = workshopSteps;
                    for (let frame = 0; frame < steps && isWorkshopLockedThrow(this.workshopState); frame++) {
                        if (frame > 0) {
                            this.render_clearCanvas();
                            this.render_background();
                        }
                        this.workshop_beginPresentationStep?.();
                        this.phase_gathering_update(1);
                    }
                } else {
                    this.phase_gathering_update(timeScale);
                }
                this.workshop_drawPresentation?.(this.ctx);
                break;
            case 'training':
            case 'combat':
                this.phase_combat_update(timeScale);
                if (this.ui?.hoveredEnemy) this.ui.updateInspectedHealth();
                break;
        }

        if (typeof this.ui_updateCombatStatusPanel === 'function') {
            this.ui_updateCombatStatusPanel();
        }

        // 6. 战场掉落物更新与渲染
        // [BUGFIX] fieldLootItems 已移入 phase_combat_update 的 LAYER 2（实体层）内渲染，
        // 原因：此处无阶段限制，会导致宝石在 selection 等非战斗阶段泄漏显示。
        // 现在由 phase_combat_update 负责 fieldLootItems 的 update 和 draw。

        // 7. 特效与文字层渲染
        if (this.phase !== 'gathering' || !this._workshopUsesGuides) this.render_floatingTexts(timeScale);

        // 8. 风属性法阵渲染（仅战斗/试炼阶段）
        if (this.phase === 'combat' || this.phase === 'training') {
            this.render_windAnchors();
            for (let i = this.activeWindMatrices.length - 1; i >= 0; i--) {
                const matrix = this.activeWindMatrices[i];
                if (matrix.active) {
                    matrix.timer--;
                    this.render_singleWindMatrix(matrix);
                    if (matrix.timer <= 0) {
                        matrix.active = false;
                        if (matrix.onComplete) matrix.onComplete();
                        this.activeWindMatrices.splice(i, 1);
                    }
                }
            }
        }

        // 8.5 [像素风] 局内 HUD：画布即时绘制，每帧直读状态（docs/design/pixel_art_mode.md §4）
        if (this._critFlashFrames > 0) {
            this._critFlashFrames -= 1;
            const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
            if (this.perfQualityLevel !== 'low' && !reducedMotion) {
                this.ctx.save();
                this.ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
                this.ctx.fillRect(0, 0, this.width, this.height);
                this.ctx.restore();
            }
        }
        if (this.pixelArtMode) drawPixelHud(this, this.ctx);

        // 9. [自适应性能] FPS 和性能等级指示层
        this.render_perfOverlay();

        // 9.5 [PixiJS 迁移] 驱动 WebGL 层渲染（粒子/特效，阶段二起生效）
        if (this._pixiReady) {
            pixiTick(shakeX, shakeY);
        }

        // 10. 下一帧请求
        this.ctx.restore();
        this._rafId = requestAnimationFrame(() => this.sys_loop());
    },

    /**
     * @method sys_setupVisibilityHandling
     * @description [省电] 注册页面可见性监听。切到后台/锁屏时硬停主循环并挂起音频上下文，
     *              回到前台时恢复。浏览器虽会把隐藏标签页的 rAF 限到 ~1Hz，但音频处理仍在进行，
     *              主动 suspend 可彻底消除后台功耗。仅注册一次。
     */
    sys_setupVisibilityHandling() {
        if (this._visibilityBound) return;
        this._visibilityBound = true;
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                // 切到后台：硬停循环 + 挂起音频
                this._loopStopped = true;
                if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = null; }
                try { audio.suspend(); } catch (e) {}
                // [PixiJS 迁移] 通知 WebGL 层暂停
                if (this._pixiReady) pixiSetVisibility(true);
            } else {
                // 回到前台：恢复音频，若循环已停则重启
                try { audio.resume(); } catch (e) {}
                // [PixiJS 迁移] 通知 WebGL 层恢复
                if (this._pixiReady) pixiSetVisibility(false);
                if (this._loopStopped) {
                    this._loopStopped = false;
                    this._lastFrameTime = 0;   // 重置采样起点，避免后台期的超大 dt
                    this._lastRenderTime = 0;
                    this._rafId = requestAnimationFrame(() => this.sys_loop());
                }
            }
        });
    },

    /**
     * @method sys_resize
     * @description 响应窗口大小变化，调整 Canvas 尺寸和游戏布局参数。
     */
     sys_resize({ measureCombatEntry = false } = {}) {
        const container = document.getElementById('game-container');
        // [CSS 等比缩放] 宽高均由 CSS 控制：
        //   width: min(100vw, calc(100dvh*9/16), 480px)
        //   aspect-ratio: 9/16  (height 由 CSS 自动计算)
        //   max-height: 100dvh
        // 不再通过 JS 覆盖 height，避免与 aspect-ratio 冲突。
        // 用 getBoundingClientRect() 读取 CSS 计算后的实际尺寸。
        const rect = container.getBoundingClientRect();
        // [BUGFIX] 若 rect.width/height 为 0（CSS 布局未完成），跳过本次 resize，
        // 等待下一帧由 ResizeObserver 或 window.resize 重新触发。
        if (!rect.width || !rect.height) return;
        const displayW = this._displayWidth = Math.round(rect.width);
        const displayH = this._displayHeight = Math.round(rect.height);
        this.width = this._runViewport?.width || displayW;
        this.height = this._runViewport?.height || displayH;
        if (this.pixelArtMode) {
            this.pixelLayout = computePixelLayout(displayW, displayH, window.devicePixelRatio || 1, readPixelTargetWidth());
            this.pixelLayout.sx = this.pixelLayout.bufW / this.width;
            this.pixelLayout.sy = this.pixelLayout.bufH / this.height;
            this.canvas.width = this.pixelLayout.bufW;
            this.canvas.height = this.pixelLayout.bufH;
            beginPixelFrame(this.ctx, this.pixelLayout);
            // DOM 菜单与画布同一像素尺度（--px）与同一套组件外观
            installDomKit(Math.round(this.pixelLayout.cssPerArtPx * 1000) / 1000);
        } else {
            this.canvas.width = this.width;
            this.canvas.height = this.height;
        }

        // [PixiJS 迁移] 同步 WebGL canvas 尺寸
        if (this._pixiReady) {
            pixiResize(this.width, this.height);
        }

        // 动态调整失败判定线
        // PC 模式下底部面板隐藏，可以缩小安全边距
        const isPCMode = document.body.classList.contains('pc-mode');
        if (typeof this.ui_renderMobileCombatDock === 'function') this.ui_renderMobileCombatDock();
        this.defeatLineY = this._runViewport?.defeatLine ?? this.height - (isPCMode && !this.pixelArtMode ? 20 : 120);
        this.combatSideInset = combatSideInset(this.width, CONFIG.gameplay);
        this.combatGridLeftX = this.combatSideInset;
        this.combatGridRightX = this.width - this.combatSideInset;
        this.combatGridWidth = Math.max(1, this.combatGridRightX - this.combatGridLeftX);

        this.enemyWidth = (this.combatGridWidth / CONFIG.gameplay.enemyCols);
        this.enemyHeight = this.enemyWidth;

        // 动态计算战斗网格第一行敌人的中心 Y（避免被顶部半透明栏遮挡）
        // 语义：combatGridTopY = 第一行敌人中心点 Y
        // 计算：顶部栏高度 + 8px 安全间距 + 半个敌人高度（中心点偏移）
        // 这样第一行上边界 = topBarH + 8，恰好在顶部栏下方，且与后续行网格完全对齐
        const topBarEl = document.getElementById('unified-top-bar');
        let combatDisplayH = rect.height;
        // [Ver 15.1] 顶部外置弹珠商店/研磨台栏已退役，移除 regrind-mobile 占高并确保画布享受完整视口
        document.body?.classList?.remove('regrind-mobile', 'is-regrind-choice-open');
        const gridClearance = this.pixelArtMode
            ? Math.ceil((PIXEL_HUD_TOP_CSS + 8) * this.height / combatDisplayH)
            : (topBarEl ? topBarEl.getBoundingClientRect().height : 64) + 8;
        this.combatGridTopY = this._runViewport?.gridTop ?? gridClearance + this.enemyHeight / 2;

        this.ui_updateUICache();
        if (this.workshopState?.active && Number.isFinite(this.workshopState.launchX)) {
            this.workshopState.launchX = Math.max(16, Math.min(this.width - 16, this.workshopState.launchX));
        }
        if (this.phase === 'gathering' && typeof this.workshop_renderHud === 'function') {
            this.workshop_renderHud();
        }

        if (!this._runViewport && this.phase === 'gathering') {
            this.phase_gathering_initPachinko(true);
        }
    },

    sys_getCombatBounds() {
        const left = Number.isFinite(this.combatGridLeftX) ? this.combatGridLeftX : 0;
        const right = Number.isFinite(this.combatGridRightX) ? this.combatGridRightX : (this.width || 0);
        const top = (this.combatGridTopY != null && this.enemyHeight != null)
            ? this.combatGridTopY - this.enemyHeight / 2
            : 0;
        return {
            left,
            right,
            top,
            bottom: this.height || 0,
            width: Math.max(1, right - left)
        };
    },

    sys_getCombatColumnCenterX(col, spanCols = 1) {
        const left = Number.isFinite(this.combatGridLeftX) ? this.combatGridLeftX : 0;
        const w = this.enemyWidth || ((this.width || 1) / (CONFIG.gameplay.enemyCols || 1));
        return left + (col + (spanCols - 1) / 2) * w + w / 2;
    },

    /**
     * @method sys_initGameStart
     * @description 初始化游戏开始状态（注入局外升级、生成初始敌人、进入遗物选择）。
     */
    meta_setCampaignMode(mode = 'standard_20f') {
        const normalized = (mode === 'campaign_100f' || mode === 'endless_101+') ? mode : 'standard_20f';
        if (normalized !== 'campaign_100f' && isCampaign100fMode(this)) {
            clearCampaignMarchRuntime(this, { clearStorage: false });
        }
        this.campaignMode = normalized;
        if (typeof document !== 'undefined') {
            const btnStd = document.getElementById('mode-btn-standard');
            const btnCamp = document.getElementById('mode-btn-campaign');
            const isCamp = normalized !== 'standard_20f';
            btnStd?.classList?.toggle('is-active', !isCamp);
            btnCamp?.classList?.toggle('is-active', isCamp);
            btnStd?.setAttribute?.('aria-pressed', isCamp ? 'false' : 'true');
            btnCamp?.setAttribute?.('aria-pressed', isCamp ? 'true' : 'false');
            const startHint = document.getElementById('meta-start-hint');
            if (startHint && !startHint.hidden) {
                startHint.textContent = normalized === 'campaign_100f' ? '开启 100 关剧情战役' : '开启 20 关标准局';
            }
            const totalEl = document.getElementById('round-total-num');
            if (totalEl) {
                totalEl.textContent = normalized === 'endless_101+' ? '/∞' : (normalized === 'campaign_100f' ? '/100' : '/20');
            }
        }
        return this.campaignMode;
    },

    sys_initGameStart() {
        if (isReplay(this)) return false;
        this._runId = createRunId();
        this.starterLoadoutChosen = false;
        this.starterLoadoutId = null;
        this.campaignMode = isCampaign100fMode(this) ? 'campaign_100f' : (this.campaignMode || 'standard_20f');
        this.crystalTerrains = [];
        this.pendingGrindMaterialPacks = [];
        const np = ensureNarrativeProgress(this);
        np.runCount = Math.max(0, Math.floor(Number(np.runCount) || 0)) + 1;
        this.meta_setCampaignMode(this.campaignMode);
        if (this.canvas) this.sys_resize({ measureCombatEntry: true });
        this._runViewport = captureRunViewport(this);
        // Keep the paid bundle pending until its first durable run checkpoint.
        this._runTemporaryGrant = pendingTemporaryGrant(this.saveData);
        this.meta_applyUpgrades();

        // [v9] 废除教程暗中注入 4 件隐藏遗物（倍化 + 3 根火药管）的黑箱配置，让教程局复用真实标准局规则
        if (this._tutorialActive) {
            this._isTutorialRun = true;
        }

        this._detachGuidedGrind?.();
        this.onboardingRun = null;
        if (guidedStandard(this)) {
            this._tutorialActive = false;
            this._isTutorialRun = false;
            this.onboardingRun = {
                active: true, runId: this._runId, startedAtMs: Date.now(),
                r1WorkshopEssenceUsed: false, r2RelicEnqueued: false, r2ShopCuratedDone: false,
                r3GiftGranted: false, r3GiftClaimed: false, r3GiftRuneId: null,
                r3RuneCol1Matched: false, firstShotDone: false, completedCounted: false,
            };
            attachGuidedGrind(this);
        }

        const debugStartRelicIds = Array.isArray(this.saveData?.debugStartRelicIds)
            ? this.saveData.debugStartRelicIds
            : (this.saveData?.debugStartRelicId ? [this.saveData.debugStartRelicId] : []);
        const debugStartRelics = [...new Set(debugStartRelicIds)]
            .map(id => RELIC_DB.find(r => r.id === id))
            .filter(Boolean);
        if (debugStartRelics.length > 0 && typeof this.ui_selectRelic === 'function') {
            debugStartRelics.forEach(relic => {
                this.ui_selectRelic(relic, { skipClose: true, source: 'debug_start_relic' });
            });
            if (window.showToast) showToast(`测试开局遗物已生效：${debugStartRelics.map(r => r.name).join('、')}`);
        }

        // 生成初始敌人（使用 combatGridTopY 确保不被顶部半透明栏遮挡）
        if (isCampaign100fMode(this)) {
            prepareCampaignMarchBattle(this);
        } else {
            const startY = this.combatGridTopY;
            for (let i = 0; i < CONFIG.gameplay.startRows; i++) {
                // 真实新局起手入口；最终血量由行生成末尾统一收口，避免导演和精英覆盖。
                this.spawn_spawnEnemyRowAt(startY + i * this.enemyHeight, {
                    openingWave: true,
                    spawnRound: 1,
                });
            }
        }

        // 新局首个遗物也走 round-start resolver，避免再依赖固定入口。
        if (!this.onboardingRun?.active) {
            this.sys_queueRoundStartReward({ type: 'relic', source: 'run_start', round: this.round });
        }
        // The tutorial still needs its scripted first throw. Normal runs go straight to the three equipped columns.
        if (this._isTutorialRun) {
            this.sys_queueRoundStartReward({ type: 'marble_pack', packId: 'mixed', source: 'run_start', round: this.round });
        }
        if (CONFIG.gameplay.runShopAlwaysAvailable !== false) this.sys_updateRunShopScheduleForRound();
        this._roundStartCheckpointReady = true;
        this.sys_saveRunState();
        this.sys_startRoundStartResolver();
        ecaEmit(this, 'run_start', { round: 1 });
    },

    /**
     * @method sys_resetGame
     * @description 重置游戏状态（清空实体、重置回合/分数/货币、清空临时升级）。
     */
    sys_resetGame() {
        this._runViewport = null;
        this._detachGuidedGrind?.();
        this.onboardingRun = null;
        this._runId = null;
        this._shopChargeCheckpoint = null;
        this._shopChargeUsedRound = null;
        this._shopChargeShots = null;

        // @section:reset_lifecycle_pause - 生命周期与暂停清理
        ceremonyDirector.dismissAll(this, 'reset');
        this.sys_invalidateRunLifecycle('reset');
        if (typeof this.ui_clearTransientOverlays === 'function') {
            this.ui_clearTransientOverlays({
                forceRuneLauncher: true,
                reason: 'reset',
            });
        }
        this.runCurrency = 0;
        this.gameOver = false;
        // 生命周期失效会释放所有暂停 owner；这里同步清理兼容字段与面板。
        this._pauseLeases = new Map();
        this._pauseLeaseSequence = 0;
        this.isPaused = false;
        this._pausedFromPhase = null;
        const pauseOverlay = document.getElementById('phase-pause');
        if (pauseOverlay) {
            pauseOverlay.style.display = 'none';
            pauseOverlay.classList.remove('active-phase');
            pauseOverlay.classList.add('hidden-phase');
        }

        // @section:reset_run_progression - 局内进度与选择态重置
        this._runTemporaryGrant = undefined;
        clearCampaignMarchRuntime(this, { clearStorage: false });
        if (isCampaign100fMode(this) && !this._runStateRestoreActive) {
            initializeCampaignMarchRuntime(this, { round: 1 });
        }
        this.meta_applyUpgrades();

        this.round = 1;
        this.score = 0;
        this.scoreMultiplier = 1.0;

        // 重置解锁权重回初始状态
        this.unlockedWeights = { ...CONFIG.probabilities };
        this.guaranteedNextRound = [];
        this.assimilationBoostRounds = {}; // { marbleType: roundsLeft }（旧字段，兼容保留）
        this.doubleAssimilationBoostRounds = {};
        this.pendingSelectionMode = null;
        this.selectionMode = 'standard';
        this.bulletCapBonus = 0;
        this.selectionRequiredCount = CONFIG.gameplay.selectionReq || 3;
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;
        this.selectionRerollUsed = false;
        this.relicRerollUsed = false;
        this._lastRelicSelectionOptions = null;
        this.relicOverlayReturnState = null;
        this.fateMomentContext = null;
        this.replaceAmmoContext = null; // [tsk-668f3dba] 替换当前子弹阶段上下文
        this._chargedAmmoQueue = null; // [ammo-replace] 充能子弹
        this._roundStartResolverTotalCount = 0;
        this._roundStartRewardSequence = 0;
        this._roundStartResolverCurrentRewardId = null;
        this._resolvedRoundStartRewardIds = new Set();
        this._roundStartTerminalKey = null;
        this._roundStartBannerFlowKey = null;
        this._roundStartCheckpointReady = false;
        this._combatCheckpointReady = false;
        this._roundFinalizeKey = null;
        this._marblePackGrindActive = false;
        this._marblePackGrindKey = null;
        this._lastNormalDispatchRound = 0;
        this._normalDispatchActive = false;
        this._ammoFusionSeq = 0;
        this._lastSpGrantRound = 0;
        this._v10SelectedResonanceId = null;
        this._v10SelectedTrumpId = null;
        this.slowMotionTimer = 0;
        this.isSlowMotion = false;
        this._lastBigSlowMoAt = 0;
        this._burstDamageSamples = [];
        this._lastDamageContext = null;
        this._slowMotionLabel = '';
        this._slowMotionTargetScale = CONFIG?.balance?.v12Funnel?.slowMotion?.timeScale ?? 0.22;
        this.pendingWorkshopPacks = [];
        this.workshopState = null;
        this._appliedWorkshopPurchaseIds = new Set();
        this.isWorkshopAiming = false;
        this._lastFiredAmmoSnapshot = null; // [bullet-charge-fix] 上回合实际发射的子弹快照
        this._combatAmmoRound = null;
        this._mirrorMagazineRound = null;
        this._skillCastDamageBuffRound = null;
        this._potionCastDamageBuffRound = null;
        this._potionNextShotAttrBoost = 0;
        this._ammoFailureRound = null;
        this._ammoHistory = [];
        this.ownedRelics = [];
        this.potionAlchemyUnlocked = true; // [v13.0] 符文炼药/合技炼成默认常驻开放
        this.preparedPotionSpell = null;
        this.knownPotionSpellIds = [];
        this.potionRecipeHistory = [];
        this._potionAlchemyDraft = null;
        this._selectedPotionRuneIndices = new Set();
        this._potionBlockedContinuation = null;
        this._retryingPotionBlockedContinuation = false;
        
        // 补充遗物相关的重置字段
        this.pinkPegCount = 0;
        this.hasCombatWall = false;
        this.unlockedSlots = ['multicast', 'skill_point']; // 初始特殊槽：连射槽 + 技能槽
        this.slotCount = 2; // 初始 2 个随机槽位
        this.activeSkills = []; // 重置装备到技能栏的技能
        this.unlockedSkills = []; // [技能装配] 重置技能池
        this.equippedSkillIds = []; // [技能装配] 重置装备列表
        this._seenSkillIds = new Set(); // [技能装配] 重置池快照
        this.purchasedSkillIds = []; // [技能来源扩展] 重置商店购买的技能
        this.firstSkillChargeUnlocked = false; // [v13.0] 初始零技能，首次技能充能满条后觉醒解锁首技
        this.skillLevels = {}; // [v13.0] 重置技能等级
        this._lastSpGrantRound = 0;
        this._activeRunewordIds = new Set(); // [技能来源扩展] 重置激活词条集合
        this.marbleSizeBonus = 0;

        // @section:reset_runtime_entities - 实体与运行态清空
        // [PixiJS 迁移] 销毁所有残留特效的 PixiJS 适配器，防止阶段切换后孤立 Sprite 残留
        pixiCleanupAllEffects(this);

        // 清空实体
        this.enemies = [];
        this.projectiles = [];
        this.activeWindMatrices = [];
        this.windAnchors = [];
        this.stormCores = [];
        // [Ver 13.1/13.3] 概率淬火精炼局内计数、R3 首炼券与战场持续实体重置（图鉴 discoveredRefinementForms 跨局保留）
        this.runRefineCount = 0;
        this.firstRefineTicket = false;
        this._firstRefineTicketGranted = false;
        if (!Array.isArray(this.discoveredRefinementForms)) this.discoveredRefinementForms = [];
        this.scorchedCells = [];
        this.icePillars = [];
        this.swordWalls = [];
        this.lightningRods = [];
        this.burstQueue = [];
        this.pendingShots = [];
        this._carryOverAmmo = null;
        this._chaosSlotMachineActive = false;
        this._inWallClearLotteryActive = false;
        this.dropBalls = [];
        this.ammoQueue = [];
        this.ammoVault = [];
        this.marbleQueue = [];
        this.gatheringSessions = [];
        this.energyOrbs = [];
        this.spores = [];
        this.currentRows = CONFIG.gameplay.rows;
        // 钉盘形态遗物状态重置
        this.boardLayout = 'default';
        this.ownedBoardLayouts = [];
        this._lastUnlockedSlotType = null;

        // @section:reset_rune_skill_state - 符文技能状态重置
        // Task 1: 数据结构升级 - 局内重置时清空符文库存和网格
        // runeInventory 和 runeGrid 属于局内状态，每局开始时重置
        this.runeInventory = [];
        this.runeGrid = Array(9).fill(null);
        this.activeRunewordStats = {};
        this.activeRunewordEffects = {};
        this.activeElementResonances = {};  // [Ver 17.2 属性共鸣已退役] 恒为空表；属性效果改由子弹分阶强化 + 精炼词条驱动
        this.runeLootItems = [];
        this.skillPoints = 0;
        this.ui.updateSkillPoints(this.skillPoints);
        // [技能充能系统] 持久条跨回合累积，但整局开始时清零
        this.skillChargeActualValue = 0;
        this.skillChargeTempValue = 0;
        this.skillChargeLevel = 0;

        // 重置 UI
        document.getElementById('combat-message').innerHTML = '';
        document.getElementById('round-num').innerText = '1';
        // 更新符文数量显示
        this.ui_updateRuneCountDisplay();

        // @section:reset_boss_difficulty - Boss与难度状态重置
        // 重置 Boss 系统状态
        this.bossHistory = [];
        
        // [动态掉落与保底系统 V2] 重置计数器
        this.essenceSpawnMissCount = 0;  // 连续生成未命中精华的行数
        this.relicSpawnMissCount = 0;    // 连续生成未命中遗物的行数
        this.emergencyCooldown = 0;      // 紧急救援冷却回合计数器
        // [V3 动态遗物保底] 初始化随机阈值：2~4 行（每行=每回合）
        this.nextRelicPityThreshold = 2 + Math.floor(Math.random() * 3);
        this._pendingBossSpawn = null;
        // [Boss 调度] 重置动态间隔调度状态
        this._nextBossRound = null;      // 下一个 Boss 预定回合
        this._lastBossSpawnRound = null; // 上一个 Boss 生成回合
        this._bossSpawnCount = 0;        // 已生成 Boss 数量
        // [教学闸门] 本局玩家已"见过"的词条集合（用于"一次只教一个" + boss 预教学去重）
        this.directorSeenAffixes = new Set();
        // 重置 遗物串行标志
        this._pendingBossRelic = false;
        this._pendingRelicEvent = false;
        // [爽游模式] 重置爽游胜利标志（防止下一局正常局也显示胜利标题）
        this._isTutorialRunCleared = false;
        // [爽游模式] 重置爽游局标志（新开一局时始终清除，在 sys_initGameStart 中根据 _tutorialActive 重新设置）
        this._isTutorialRun = false;
        // [爽游模式] 重置教程局钉子数量临时字段
        this._tutorialInitWindPegs = 0;
        this._tutorialInitSwordPegs = 0;
        // 重置 遗物选择计数器（用于前三次推荐逻辑）
        this.relicSelectionCount = 0;
        this.pendingRoundStartRewards = [];
        this._wavePresetUsage = {};
        this._wavePresetIntroShown = {};
        this._wavePresetRoundUsed = null;
        this._directorScriptUsage = {};
        this._directorLastScriptId = null;
        this._roundStartResolverActive = false;
        this.fieldLootItems = []; // 重置战场持久掉落物，防止跨局残留
        this._roundStartBannerActive = false; // 重置横幅保护标志
        // 重置 炼金火药管平坦伤害加成
        this.flatDamageBonus = 0;
        // 守护者结界：防线屏障层数
        this.playerShield = 0;
        this._doomsdayTimerTriggerCount = 0;
        // [v2 即时感重塑] 重置 混沌契约伤害倍率
        this.chaosPactDamageMult = 1;
        // 重置 敌人动作后符文领取标志
        this._runeClaimPending = false;
        // [难度平衡] 重置战后高压因子
        this.postBossMultiplier = 1.0;
        this.postBossSurgeRoundsLeft = 0;
        // [Task C.2] 重置战后高压期双词缀精英概率提升计数器
        this.postBossRoundsLeft = 0;
        // [清屏奖励] 重置清屏标志位
        this._prevRoundCleared = false;
        
        // [剑刃风暴] 重置首发子弹相关状态
        this._roundFirstShotId = null;
        this._bladeStormProjectile = null;
        this._bladeStormTimer = 0;
        
        // @section:reset_stats_modules_shop - 统计模块与商店重置
        // [本局统计] 重置本局统计字段
        this.runKillCount = 0;
        this.runDamageTotal = 0;
        this.runDamagePartial = false;
        this.runRuneFragmentsGained = 0;
        this.bossDefeatedLog = [];
        // [词条 Hook] 嗜血初锋 (bloodthirst_growth) - 每局重置击杀计数（跨回合持久）
        this.runewordKillCount = 0;

        // ==================== [v2 钉板模块化] 模块系统状态 ====================
        // 钉板由 CONFIG.gameplay.moduleCols/Rows 定义；默认开放前两行 2x5 首发异形组件。
        this.unlockedModuleTypes = []; // legacy save compatibility only; placement uses ownedModuleComponents.
        this.unlockedModuleSlots = CONFIG.gameplay.moduleDefaultSlots || 3;
        this.currentModuleLayout = createDefaultModuleLayout(
            (CONFIG.gameplay.moduleCols || 4) * (CONFIG.gameplay.moduleRows || 3),
            this.unlockedModuleSlots
        );
        this.ownedModuleComponents = [];
        this.pinboardCollectionVersion = 1;
        this.pinboardPacks = [];
        this.pinboardCleaners = 0;
        this.pinboardStarterSeeded = false;
        this.pinboardBonusStage = null;
        this.pinboardStartUpgradesApplied = false;
        this.pinboardInfusionPreview = null;
        // pendingFusions: 模块编辑器关闭时写入；phase_gathering_initPachinko 末尾消费
        // 形如 [{ element: 'pyro', count: 1, runeUid: '...' }]
        this.pendingFusions = [];

        // ==================== [v2 局内商店 + 符文碎片经济] ====================
        this.runFragments = 0;          // 局内当前持有符文碎片
        Object.assign(this, readRunEconomy());
        this.plinkoFever = null;
        this.runShopInventory = [];     // 当前刷新结果
        this.runShopRefreshes = 0;      // 已刷新次数
        this._runShopOpenedRound = -1;  // 防止同回合重复打开
        this.runShopNextOfferRound = CONFIG.gameplay.runShopFirstOfferRound || 3;
        this.runShopActiveUntilRound = 0;
        this.runShopLastArrivalRound = 0;
        this.runShopScheduleStartRound = 1;
        this.runShopScheduleGap = Math.max(1, (this.runShopNextOfferRound || 3) - 1);
        this.runShopStarterBoostClaimed = false;
        this.runShopStarterBoostDamageAmount = 0;
        this.runShopStarterBoostDamageRounds = 0;
        this._runShopInventoryGeneratedForRound = 0;
        this._runShopItemSequence = 0;
        this._runShopSession = null;
        this._runShopPauseLeaseToken = null;
        this._runShopPurchaseInFlight = null;
        this._relicOverlaySession = null;
        this._relicOverlayPauseLeaseToken = null;
        this._pauseMenuLeaseToken = null;
        this._moduleEditorPauseLeaseToken = null;
        this._runeLauncherPauseToken = null;
        this._runeLauncherReturnFocus = null;
        this._runeLauncherReturnPhase = null;

        if (typeof this.workshop_resetRunState === 'function') {
            this.workshop_resetRunState();
        }
        // 输入状态必须与 run 生命周期同时清空，避免新局继承旧拖拽或待发射状态。
        this.input_cancelActiveInteraction(null, { reason: 'reset' });
    },

    /**
     * @method sys_loadSaveData
     * @description 从 localStorage 读取存档数据并应用到游戏状态。
     */
    sys_loadSaveData() {
        if (isReplay(this)) return false;
        this.saveData ??= {};
        this._accountReadFailed = false;
        try {
            const saved = localStorage.getItem('echo_alchemist_save');
            const parsed = saved?.trim() ? JSON.parse(saved) : {};
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid account');
            const legacy = Object.keys(parsed).length > 0;
            if (!Object.hasOwn(parsed, 'onboarding')) {
                parsed.onboarding = legacy
                    ? { version: 1, mode: 'veteran', completedRuns: 1 }
                    : { version: 1, mode: 'guided', completedRuns: 0 };
            } else if (!['guided', 'veteran'].includes(parsed.onboarding?.mode)
                || !Number.isSafeInteger(parsed.onboarding.completedRuns) || parsed.onboarding.completedRuns < 0) {
                throw new Error('Invalid onboarding profile');
            }
            if (legacy) {
                // 合并而非覆盖，确保新字段有默认值
                this.saveData = Object.assign(
                    { currency: 0, runeFragments: 0, resources: { rune_fragments: 0 }, upgrades: {}, temporaryUpgrades: {}, unlockedItems: [], highScore: 0, discoveredRunewords: [], debugStartRelicId: null, debugStartRelicIds: [] },
                    parsed
                );
                if (!this.saveData.resources || typeof this.saveData.resources !== 'object') {
                    this.saveData.resources = {};
                }
                // 确保 discoveredRunewords 字段存在（存档升级兼容）
                if (!this.saveData.discoveredRunewords) this.saveData.discoveredRunewords = [];
                // 确保 tutorialCompleted 字段存在（存档升级兼容：老存档默认视为已完成，不重复触发教程）
                if (this.saveData.tutorialCompleted === undefined) this.saveData.tutorialCompleted = true;
                if (typeof this._meta_ensureResourceStore === 'function') this._meta_ensureResourceStore();
                this.sys_migrateLegacyElementRunes();
                // Recover a tab closed between the run write and the account write.
                if (pendingTemporaryGrant(this.saveData)) {
                    const savedRun = this.sys_getRunStateSummary({ discardInvalid: false }).state;
                    if (consumeTemporaryGrant(this.saveData, savedRun?.temporaryGrant)) this.sys_saveData();
                }
            } else {
                this.saveData.onboarding = parsed.onboarding;
            }
        } catch (e) {
            this._accountReadFailed = true;
            this.saveData.onboarding = { version: 1, mode: 'veteran', completedRuns: 1 };
            console.error('[sys_loadSaveData] Save load failed:', e);
        }
        this.meta_applyUpgrades();
        this.ui_updateMetaCurrency();
    },

    /**
     * @method sys_saveData
     * @description 将当前存档数据持久化到 localStorage。
     */
    sys_saveData(account = this.saveData) {
        if (this._accountReadFailed || isReplay(this)) return false;
        try {
            localStorage.setItem('echo_alchemist_save', JSON.stringify(account));
            return true;
        } catch (e) {
            console.error('[sys_saveData] Save failed:', e);
            return false;
        }
    },

    sys_migrateLegacyElementRunes() {
        const account = this.saveData;
        if (!Array.isArray(account.runeInventory)) return;
        const { valid, state } = this.sys_getRunStateSummary({ discardInvalid: false });
        const possibleActiveMirror = valid && (!account.runeInventoryRunId
            || account.runeInventoryRunId === getSavedRunId(state));
        const oldInventory = account.runeInventory;
        const nextAccount = { ...account };
        delete nextAccount.runeInventory;
        delete nextAccount.runeInventoryRunId;
        if (oldInventory.length && possibleActiveMirror) {
            // Legacy copies lack a durable run ID. Keep the ambiguous source
            // for diagnosis without counting it in the spendable account.
            nextAccount.legacyActiveRuneMirror = oldInventory;
        } else {
            nextAccount.resources = applyElementRuneCredits(account.resources, countPayableElementRunes(oldInventory));
        }
        if (this.sys_saveData(nextAccount)) this.saveData = nextAccount;
    },

    sys_settleRunElementRunes({ round, outcome, fragmentCredit = 0 }) {
        if (isReplay(this)) return { ok: false, receipt: null };
        if (isCampaign100fMode(this)) {
            return {
                ok: true,
                receipt: {
                    runId: this._runId || null, round, outcome, credited: [], total: 0,
                    runeConversionFragments: 0, fragmentsCredited: 0, essenceCredited: 0,
                },
            };
        }
        const runId = this._runId;
        if (!runId) return { ok: false, receipt: null };
        const account = this.saveData;
        // A refresh or stale instance may have already committed this run.
        try {
            const storedAccount = JSON.parse(localStorage.getItem('echo_alchemist_save'));
            const persistedReceipt = storedAccount?.elementRuneSettlements?.[runId];
            if (persistedReceipt) {
                this.saveData = storedAccount;
                return { ok: true, receipt: persistedReceipt };
            }
        } catch (error) {
            console.error('[RunSave] 局外账户读取失败:', error);
            return { ok: false, receipt: null };
        }
        const prior = account.elementRuneSettlements?.[runId];
        if (prior) return { ok: true, receipt: prior };
        const credited = countPayableElementRunes(this.runeInventory || [], this.runeGrid || []);
        const resources = applyElementRuneCredits(account.resources, credited);
        // [v9 里程碑2] 全部 17 种符文（含 venom/echo/overcharge）折算为通用符文碎片 + 首领击杀发放炼金精华
        const runeConversion = calculateRuneFragmentConversion(this.runeInventory || [], this.runeGrid || []);
        const essenceCredited = calculateBossAlchemyEssence(this.bossDefeatedLog || [], this._isStandardVictory === true);
        const fragmentsCredited = Math.max(0, Math.floor(fragmentCredit || 0)) + runeConversion.totalFragments;
        const fragmentBalanceAfter = this.meta_getResourceCount('rune_fragments') + fragmentsCredited;
        const essenceBalanceAfter = this.meta_getResourceCount('alchemy_essence') + essenceCredited;
        resources.rune_fragments = fragmentBalanceAfter;
        resources.alchemy_essence = essenceBalanceAfter;
        const receipt = {
            runId, round, outcome, credited, total: credited.reduce((sum, grant) => sum + grant.count, 0),
            runeConversionFragments: runeConversion.totalFragments,
            fragmentsCredited, fragmentBalanceAfter,
            essenceCredited, essenceBalanceAfter,
        };
        // Economy and first-run completion share the same durable settlement receipt.
        const onboarding = completedProfile(this, runId);
        const nextAccount = {
            ...account,
            ...(onboarding ? { onboarding } : {}),
            resources,
            runeFragments: fragmentBalanceAfter,
            currency: fragmentBalanceAfter,
            elementRuneSettlements: { ...account.elementRuneSettlements, [runId]: receipt },
        };
        if (!this.sys_saveData(nextAccount)) return { ok: false, receipt: null };
        this.saveData = nextAccount;
        if (onboarding && this.onboardingRun) this.onboardingRun.completedCounted = true;
        return { ok: true, receipt };
    },

    /**
     * 手动设置渲染性能等级
     * @param {'low'|'medium'|'high'|'auto'} level
     */
    sys_setPerfQuality(level) {
        const perfCfg = CONFIG.performance;
        if (level === 'auto') {
            this._perfManualMode = null;
            this._perfDownTimer = 0;
            this._perfUpTimer = 0;
        } else if (perfCfg[level]) {
            this._perfManualMode = level;
            this.perfQualityLevel = level;
            this.shadowBlurEnabled = perfCfg[level].shadowBlurEnabled !== false;
            this._perfDownTimer = 0;
            this._perfUpTimer = 0;
        }
        if (typeof this.ui_syncPauseSettings === 'function') this.ui_syncPauseSettings();
    },

    /**
     * @method sys_setupInputs
     * @description 设置所有输入事件监听器（鼠标/触摸、按钮点击、陀螺仪）。
     */
    sys_setupInputs() {
        // 辅助函数：获取鼠标/触摸在 Canvas 上的相对位置
        const getPos = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const contact = (e.touches && e.touches.length > 0)
                ? e.touches[0]
                : ((e.changedTouches && e.changedTouches.length > 0) ? e.changedTouches[0] : e);
            const x = Number.isFinite(contact?.clientX) && rect.width
                ? (contact.clientX - rect.left) * this.width / rect.width : this.lastMousePos?.x || 0;
            const y = Number.isFinite(contact?.clientY) && rect.height
                ? (contact.clientY - rect.top) * this.height / rect.height : this.lastMousePos?.y || 0;
            return new Vec2(x, y);
        };

        // 绑定输入事件
        this.canvas.addEventListener('mousedown', e => this.input_handleInputStart(getPos(e), e));
        this.canvas.addEventListener('touchstart', e => this.input_handleInputStart(getPos(e), e), { passive: false });
        window.addEventListener('mousemove', e => this.input_handleInputMove(getPos(e), e));
        window.addEventListener('touchmove', e => this.input_handleInputMove(getPos(e), e), { passive: false });
        window.addEventListener('mouseup', e => this.input_handleInputEnd(getPos(e), e));
        window.addEventListener('touchend', e => this.input_handleInputEnd(getPos(e), e));
        window.addEventListener('touchcancel', e => this.input_handleInputCancel(e), { passive: false });
        window.addEventListener('pointercancel', e => this.input_handleInputCancel(e));

        // 确认选择按钮
        const confirmBtn = document.getElementById('confirm-selection-btn');
        if (confirmBtn) confirmBtn.onclick = () => this.ui_confirmSelection();

        // 速度控制按钮
        const speedBtn = document.getElementById('speed-btn');
        if (speedBtn) {
            const syncSpeedButton = () => {
                const speed = this.baseTimeScale || 1.0;
                const speedKey = speed === 0.42 ? 'slow' : String(Math.round(speed));
                const label = speed === 0.42 ? '慢' : `${Math.round(speed)}x`;
                speedBtn.dataset.speed = speedKey;
                speedBtn.dataset.speedLabel = label;
                speedBtn.textContent = label;
                speedBtn.title = `当前速度：${label}`;
                speedBtn.setAttribute('aria-label', `当前速度：${label}，点击切换速度`);
            };
            syncSpeedButton();
            speedBtn.onclick = () => {
                // [修复-bullet-time] 基于 baseTimeScale（玩家选择的速度）循环，
                // 而不是基于当前 timeScale —— 否则在子弹时间生效期间点击会读到 0.2/0.02 等慢动作值，
                // 导致循环卡到「⏩ x1.0」并把玩家原本选择的 2x/3x 设置丢失。
                if (this.baseTimeScale === 1.0) this.baseTimeScale = 2.0;
                else if (this.baseTimeScale === 2.0) this.baseTimeScale = 3.0;
                else if (this.baseTimeScale === 3.0) this.baseTimeScale = 0.42;
                else this.baseTimeScale = 1.0;
                // 立即生效：强制结束当前的子弹时间，避免风系技能 tick 又把 timeScale 拉回慢动作。
                this.timeScale = this.baseTimeScale;
                this.slowMotionTimer = 0;
                this.isSlowMotion = false;
                syncSpeedButton();
            };
        }

        // 静音按钮（已迁移到设置面板，此处保留兼容处理）
        const muteBtn = document.getElementById('mute-btn');
        if (muteBtn) {
            muteBtn.onclick = () => {
                if (this.sys_toggleMute) this.sys_toggleMute();
                else {
                    audio.resume();
                    audio.toggleMute();
                }
            };
        }

        // 伤害数字开关按钮（已迁移到设置面板，此处保留兼容处理）
        const damageNumbersBtn = document.getElementById('damage-numbers-btn');
        if (damageNumbersBtn) {
            damageNumbersBtn.onclick = () => {
                if (this.sys_toggleDamageNumbers) this.sys_toggleDamageNumbers();
                else {
                    this.showDamageNumbers = !this.showDamageNumbers;
                    showToast(this.showDamageNumbers ? '伤害数字：开启' : '伤害数字：关闭');
                }
            };
        }

        // 陀螺仪权限申请（iOS 13+ 需要用户交互）
        const enableGyro = async () => {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                try {
                    const permission = await DeviceOrientationEvent.requestPermission();
                    if (permission === 'granted') {
                        this.boardTilt.enabled = true;
                        window.addEventListener('deviceorientation', e => this.input_handleOrientation(e));
                    }
                } catch (e) {
                    console.log('[sys_setupInputs] Gyro permission failed:', e);
                }
            } else if ('ondeviceorientation' in window) {
                this.boardTilt.enabled = true;
                window.addEventListener('deviceorientation', e => this.input_handleOrientation(e));
            }
        };

        // 将陀螺仪权限申请绑定到第一次用户交互
        const initialClickHandler = () => {
            enableGyro();
            window.removeEventListener('click', initialClickHandler);
            window.removeEventListener('touchstart', initialClickHandler);
        };
        window.addEventListener('click', initialClickHandler);
        window.addEventListener('touchstart', initialClickHandler);

        // [v10.3] 研磨钉盘键盘 A/D / ←→ 物理倾台操控
        this._pegboardKeys = new Set();
        const applyPegboardKeyTilt = () => {
            if (this.phase !== 'gathering' || document.getElementById('plinko-fusion-overlay')) return;
            const left = this._pegboardKeys.has('ArrowLeft') || this._pegboardKeys.has('KeyA');
            const right = this._pegboardKeys.has('ArrowRight') || this._pegboardKeys.has('KeyD');
            const dir = (right ? 1 : 0) - (left ? 1 : 0);
            if (!this.workshop_setManualTiltTarget?.(dir, 0)) {
                this.boardTilt.target.x = dir;
                this.boardTilt.target.y = 0;
            }
        };
        window.addEventListener('keydown', (e) => {
            if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
                this._pegboardKeys.add(e.code);
                applyPegboardKeyTilt();
            }
        });
        window.addEventListener('keyup', (e) => {
            if (this._pegboardKeys.delete(e.code)) {
                applyPegboardKeyTilt();
            }
        });
        this._enableGyroExplicit = enableGyro;
    },

    /**
     * @method sys_initSelectionPhase
     * @description 初始化弹珠选择阶段。
     * [tsk-668f3dba] 命运时刻（chaos_essence / pure_essence）触发时，如果 ammoQueue 非空，
     * 先进入「替换当前子弹」阶段；否则直接进入原有选择流程。
     */
    sys_initSelectionPhase() {
        const pendingMode = this.pendingSelectionMode;
        const mode = pendingMode?.mode || 'standard';
        if (CONFIG.debug) console.log('[DEBUG][sys_initSelectionPhase] 进入', {
            mode,
            pendingMode: JSON.stringify(pendingMode),
            ammoQueueLen: (this.ammoQueue || []).length,
            phase: this.phase,
            fateMomentContext: JSON.stringify(this.fateMomentContext),
        });

        if (mode === 'standard') {
            this._chargedAmmoQueue = null;
        }

        // [ammo-replace] 已移除命运选择前的替换阶段检测。
        // 替换阶段现在在研磨全部完成后触发（phase_gathering_attemptComplete 中），
        // 展示新研磨的子弹 vs 充能子弹，让玩家选择。

        // [BUGFIX] 先设置 selectionMode / fateMomentContext，再调用 phase_switchPhase，
        // 确保 phase_switchPhase 内部触发的 ui_updateUI 能读到正确状态，
        // 避免渲染出旧的命运选择界面（如上一次的 chaos_essence / pure_essence 卡片）。
        this.selectionMode = mode;
        this.selectionRequiredCount = Math.max(1, pendingMode?.requiredCount || (CONFIG.gameplay.selectionReq || 3));
        this.fateMomentContext = this.selectionMode === 'standard'
            ? null
            : {
                active: true,
                type: this.selectionMode,
                source: pendingMode?.source || 'unknown',
                round: pendingMode?.round || this.round || 1,
                enemyType: pendingMode?.enemyType || null,
                sourceRewardType: pendingMode?.sourceRewardType || this.selectionMode,
            };
        this.pendingSelectionMode = null;
        // [BUGFIX #7] 在 phase_switchPhase 触发 ui_updateUI 前预先清空 marble grid，
        // 否则 ui_refreshSelectionModeUI 会用新的 selectionMode 文案搭配上一轮残留的卡片
        // DOM，造成「先闪一帧另一种精华内容」的体验问题。
        const _initGridEl = document.getElementById('marble-selection-grid');
        if (_initGridEl) {
            _initGridEl.style.cssText = '';
            _initGridEl.innerHTML = '';
        }
        // 同步清掉旧的 marblesPool / 已选索引，防止 ui_refreshSelectionModeUI 读取到过期数据
        this.marblesPool = [];
        this.selectedMarbles = [];
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;

        this.phase_switchPhase('selection');
        this.selectionRerollUsed = false;
        this.spawn_generateMarbleOptions();
        this.selectedMarbles = [];
        const countEl = document.getElementById('selected-count');
        const confirmBtn = document.getElementById('confirm-selection-btn');
        const recipeHud = document.getElementById('recipe-hud-container');
        if (countEl) countEl.innerText = '0';
        if (confirmBtn) {
            confirmBtn.disabled = true;
            // [BUGFIX] 上一轮 sys_initReplaceAmmoPhase / ui_renderReplaceAmmoUI 把 confirmBtn.onclick
            // 覆盖为 sys_confirmReplaceAmmo。如果不在新一轮命运时刻强制恢复，
            // 第二/三次触发精华或潮涌类遗物触发的混沌精华时，
            // 玩家点击「接受命运开始炼金」会触发 sys_confirmReplaceAmmo（输出
            // "[sys_confirmReplaceAmmo] replaceAmmoContext 未激活"）而无任何反应。
            confirmBtn.onclick = () => {
                if (typeof this.ui_confirmSelection === 'function') this.ui_confirmSelection();
            };
        }
        if (recipeHud) recipeHud.classList.add('hidden');
        if (typeof this.ui_refreshSelectionModeUI === 'function') this.ui_refreshSelectionModeUI();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    /**
     * @method sys_initReplaceAmmoPhase
     * @description [ammo-replace] 初始化「研磨完成后子弹替换」阶段。
     * 研磨全部完成后触发，展示 6 张卡片：
     *   - 左侧 3 张：新研磨的 recipe（ammoQueue）
     *   - 右侧 3 张：充能子弹（_chargedAmmoQueue）
     * 默认选中右侧 3 张（保持充能子弹），玩家可切换选中。
     * 确认后将选中的子弹写入 ammoQueue，进入战斗。
     */
    sys_initReplaceAmmoPhase() {
        const { workshopPackComparison = false } = arguments[0] || {};
        const newRecipes = (this.ammoQueue || []).slice();
        const chargedRecipes = (this._chargedAmmoQueue || []).slice();
        if (CONFIG.debug) console.log('[ammo-replace][sys_initReplaceAmmoPhase] 进入', {
            newRecipes: newRecipes.length,
            chargedRecipes: chargedRecipes.length,
            phase: this.phase,
        });

        // [tsk-bullet-ui] 继承玩家上回合的选择偏好：
        // 1. 通过 _lastReplaceAmmoSignatures 记录玩家上回合实际选中子弹的「特征签名」
        //    （主弹珠类型 + 主属性 + multicast 等级），作为本回合 default 选中的依据。
        // 2. 若签名匹配不到（首次进入或弹珠彻底改变），回退到原默认逻辑：选中所有充能子弹。
        const allRecipes = newRecipes.concat(chargedRecipes);
        const bulletCap = (CONFIG.gameplay.selectionReq || 3);
        const maxSelect = Math.min(bulletCap, allRecipes.length);
        const _signatureOf = (r) => {
            if (!r) return '';
            const main = r._marbleType || r.type || 'normal';
            const flags = `${r.explosive ? 'E' : ''}${r.isMatryoshka ? 'M' : ''}${r.isLaser ? 'L' : ''}`;
            const mc = (r.multicast || 0) >= 3 ? 'm' : '';
            const stats = ['damage','bounce','pierce','scatter','cryo','pyro','lightning','laser','overcharge','flying_sword','wind']
                .map(k => r[k] || 0).join('-');
            return `${main}|${flags}|${mc}|${stats}`;
        };
        const lastSigs = Array.isArray(this._lastReplaceAmmoSignatures) ? this._lastReplaceAmmoSignatures.slice() : [];
        let defaultSelected;
        if (lastSigs.length > 0) {
            const usedIdx = new Set();
            defaultSelected = [];
            lastSigs.forEach(sig => {
                if (defaultSelected.length >= maxSelect) return;
                // 优先匹配现役充能子弹（newRecipes.length .. allRecipes.length - 1），绝不让新研磨子弹静默挤掉旧主弹
                let matchedIdx = -1;
                for (let i = newRecipes.length; i < allRecipes.length; i++) {
                    if (usedIdx.has(i)) continue;
                    if (_signatureOf(allRecipes[i]) === sig) {
                        matchedIdx = i;
                        break;
                    }
                }
                if (matchedIdx < 0) {
                    for (let i = 0; i < newRecipes.length; i++) {
                        if (usedIdx.has(i)) continue;
                        if (_signatureOf(allRecipes[i]) === sig) {
                            matchedIdx = i;
                            break;
                        }
                    }
                }
                if (matchedIdx >= 0) {
                    defaultSelected.push(matchedIdx);
                    usedIdx.add(matchedIdx);
                }
            });
            // 数量不足时用充能子弹补齐
            for (let j = 0; j < chargedRecipes.length && defaultSelected.length < maxSelect; j++) {
                const idx = newRecipes.length + j;
                if (!usedIdx.has(idx)) { defaultSelected.push(idx); usedIdx.add(idx); }
            }
            for (let i = 0; i < allRecipes.length && defaultSelected.length < maxSelect; i++) {
                if (!usedIdx.has(i)) { defaultSelected.push(i); usedIdx.add(i); }
            }
        } else {
            // 首次进入：默认优先选中右侧（充能子弹），索引 newRecipes.length 起，不足 maxSelect 时用新研磨子弹补位
            defaultSelected = chargedRecipes.map((_, i) => newRecipes.length + i).slice(0, maxSelect);
            for (let i = 0; i < newRecipes.length && defaultSelected.length < maxSelect; i++) {
                defaultSelected.push(i);
            }
        }

        this.replaceAmmoContext = {
            active: true,
            newRecipes,          // 新研磨的 recipe（左侧）
            chargedRecipes,      // 充能子弹（右侧）
            selectedIndices: defaultSelected, // 继承上回合或默认选中右侧
            ...(workshopPackComparison ? { workshopPackComparison } : {}),
        };
        // [tsk-bullet-ui] 修复闪烁：先清空 grid DOM，再切阶段，再渲染 replace UI。
        // 之前顺序是 switch → render，导致 ui_updateUI() 用 ui_refreshSelectionModeUI
        // 闪一帧标准命运选择内容，再被 ui_renderReplaceAmmoUI 覆盖。
        const _gridElPre = document.getElementById('marble-selection-grid');
        if (_gridElPre) {
            _gridElPre.style.cssText = '';
            _gridElPre.innerHTML = '';
        }
        this.phase_switchPhase('selection');
        if (typeof this.ui_renderReplaceAmmoUI === 'function') {
            this.ui_renderReplaceAmmoUI();
        }
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    /**
     * @method sys_confirmReplaceAmmo
     * @description [ammo-replace] 确认子弹替换选择。
     * 将 replaceAmmoContext.selectedIndices 中选中的子弹写入 ammoQueue，然后进入战斗。
     * 卡片索引规则：0~(newRecipes.length-1) 为新研磨，newRecipes.length~ 为充能子弹。
     */
    sys_confirmReplaceAmmo() {
        if (!this.replaceAmmoContext || !this.replaceAmmoContext.active) {
            console.warn('[sys_confirmReplaceAmmo] replaceAmmoContext 未激活');
            return;
        }
        const ctx = this.replaceAmmoContext;
        const newRecipes = ctx.newRecipes || [];
        const chargedRecipes = ctx.chargedRecipes || [];
        const allRecipes = [...newRecipes, ...chargedRecipes];
        const selectedIndices = ctx.selectedIndices || [];
        const bulletCap = (CONFIG.gameplay.selectionReq || 3);
        const maxSelect = Math.min(bulletCap, allRecipes.length);
        if (maxSelect <= 0 || selectedIndices.length !== maxSelect || new Set(selectedIndices).size !== maxSelect
            || selectedIndices.some(i => !Number.isInteger(i) || !isUsableAmmo(allRecipes[i]))) {
            console.warn('[sys_confirmReplaceAmmo] 子弹选择数量不合法', {
                selected: selectedIndices.length,
                required: maxSelect,
                available: allRecipes.length,
            });
            showToast(maxSelect <= 0 ? '没有可用子弹' : `请选择 ${maxSelect} 枚子弹`);
            return;
        }

        if (typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt('enter_combat')) {
            if (typeof this.sys_deferPotionBlockedContinuation === 'function') {
                this.sys_deferPotionBlockedContinuation(
                    `replace-ammo-confirm:${this._runLifecycleEpoch || 0}:${this.round || 1}`,
                    () => this.sys_confirmReplaceAmmo(),
                    { expectedPhase: 'selection' }
                );
            }
            return false;
        }

        // 按选中索引构建最终 ammoQueue；未入选的换下子弹自动收入弹药库存（绝不丢失）
        const selectedSet = new Set(selectedIndices);
        const finalAmmo = selectedIndices
            .filter(i => i >= 0 && i < allRecipes.length)
            .map(i => (allRecipes[i]?._refine ? (workshopCloneRecipes([allRecipes[i]])[0] || allRecipes[i]) : allRecipes[i]));

        // [Ver 13.1 P0-2] 换弹传承：新弹替换掉带 _refine 的旧弹槽时，自动传承精炼阶位（Ⅲ→Ⅱ / Ⅱ→Ⅱ / Ⅰ→Ⅰ，pity 减半）
        const replacedOldWithRefine = [];
        for (let oldIdx = 0; oldIdx < chargedRecipes.length; oldIdx++) {
            const allIdx = newRecipes.length + oldIdx;
            const oldRec = chargedRecipes[oldIdx];
            if (!selectedSet.has(allIdx) && oldRec && (hasAnyRefinement(oldRec) || hasAnyRefinePity(oldRec))) {
                replacedOldWithRefine.push({ oldIdx, allIdx, recipe: oldRec });
            }
        }
        const selectedNewPositions = [];
        selectedIndices.forEach((allIdx, pos) => {
            if (allIdx >= 0 && allIdx < newRecipes.length) {
                selectedNewPositions.push({ pos, allIdx });
            }
        });
        const transferredOldIndices = new Set();
        const inheritedLabels = [];
        if (replacedOldWithRefine.length > 0 && selectedNewPositions.length > 0) {
            const usedNewPos = new Set();
            const pairList = [];
            // 优先匹配同槽位替换
            for (const oldEntry of replacedOldWithRefine) {
                const sameSlot = selectedNewPositions.find(n => n.pos === oldEntry.oldIdx && !usedNewPos.has(n.pos));
                if (sameSlot) {
                    usedNewPos.add(sameSlot.pos);
                    pairList.push({ oldEntry, newPos: sameSlot.pos });
                }
            }
            for (const oldEntry of replacedOldWithRefine) {
                if (pairList.some(p => p.oldEntry === oldEntry)) continue;
                const nextSlot = selectedNewPositions.find(n => !usedNewPos.has(n.pos));
                if (!nextSlot) break;
                usedNewPos.add(nextSlot.pos);
                pairList.push({ oldEntry, newPos: nextSlot.pos });
            }
            for (const { oldEntry, newPos } of pairList) {
                const rawTarget = finalAmmo[newPos];
                if (!rawTarget) continue;
                const targetNew = workshopCloneRecipes([rawTarget])[0] || rawTarget;
                finalAmmo[newPos] = targetNew;
                inheritRefinementOnReplace(oldEntry.recipe, targetNew);
                transferredOldIndices.add(oldEntry.allIdx);
                const forms = getAllRefinedForms(targetNew);
                for (const f of forms) {
                    inheritedLabels.push(`${f.icon}${f.shortName}${f.roman}`);
                }
            }
        }

        const benchedBullets = [];
        for (let i = 0; i < allRecipes.length; i++) {
            if (selectedSet.has(i) || !allRecipes[i]) continue;
            const [clonedBench] = workshopCloneRecipes([allRecipes[i]]);
            if (!clonedBench) continue;
            // 已完成阶位传承的旧弹剥离 _refine 后再入库，杜绝换弹复制超凡态套利
            if (transferredOldIndices.has(i) && clonedBench._refine) {
                delete clonedBench._refine;
            }
            benchedBullets.push(clonedBench);
        }
        if (benchedBullets.length > 0) {
            storeBulletsInVault(this, benchedBullets, { silent: false });
        }
        if (inheritedLabels.length > 0) {
            try {
                showToast(`✨ 精炼传承：新弹继承 ${inheritedLabels.join(' / ')}（最多降 1 阶）`);
            } catch { /* headless env */ }
        }

        if (CONFIG.debug) console.log('[ammo-replace][sys_confirmReplaceAmmo] 确认替换', {
            selectedIndices,
            finalAmmoCount: finalAmmo.length,
        });

        const returningToBattle = !!this._workshopBattleReturn;
        const retained = selectedIndices.map(i => i >= newRecipes.length ? i - newRecipes.length : -1);
        if (returningToBattle && !this.workshop_returnAfterPack(finalAmmo, chargedRecipes, retained)) return false;

        // [tsk-bullet-ui] 记录玩家本回合实际选中子弹的特征签名，下回合用于继承默认选择。
        const _sigOf = (r) => {
            if (!r) return '';
            const main = r._marbleType || r.type || 'normal';
            const flags = `${r.explosive ? 'E' : ''}${r.isMatryoshka ? 'M' : ''}${r.isLaser ? 'L' : ''}`;
            const mc = (r.multicast || 0) >= 3 ? 'm' : '';
            const stats = ['damage','bounce','pierce','scatter','cryo','pyro','lightning','laser','overcharge','flying_sword','wind']
                .map(k => r[k] || 0).join('-');
            return `${main}|${flags}|${mc}|${stats}`;
        };
        this._lastReplaceAmmoSignatures = finalAmmo.map(_sigOf);

        if (!returningToBattle) {
            this.ammoQueue = finalAmmo;
            this.workshop_finishPackOverlay?.(finalAmmo, chargedRecipes, retained);
        }
        this.replaceAmmoContext = null;
        this._chargedAmmoQueue = null;
        // 恢复滚动容器样式（子弹替换阶段修改过）
        const _gridEl1 = document.getElementById('marble-selection-grid');
        if (_gridEl1) {
            // [BUGFIX] ui_renderReplaceAmmoUI 用 cssText 覆盖了 gridEl 的 display:grid，
            // 必须在此处清空，否则下一轮「接受命运后开始炼金」会继承 flex 布局，导致卡片竖排且高度极小。
            _gridEl1.style.cssText = '';
        }
        if (_gridEl1 && _gridEl1.parentElement) {
            const _p1 = _gridEl1.parentElement;
            _p1.style.overflow = '';
            _p1.style.display = '';
            _p1.style.flexDirection = '';
            _p1.style.flex = '';
            _p1.style.minHeight = '';
            _p1.style.alignItems = '';
            _p1.style.position = ''; // [BUGFIX v2] 清除绝对定位方案设置的 position:relative
        }
        if (returningToBattle) return true;
        if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
        if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();
        // 进入战斗阶段
        if (typeof this.phase_startCombatPhase === 'function') {
            this.phase_startCombatPhase();
        } else {
            this.phase_switchPhase('combat');
        }
    },

    /**
     * @method sys_skipReplaceAmmo
     * @description [ammo-replace] 跳过替换阶段，直接使用新研磨的子弹进入战斗。
     */
    sys_skipReplaceAmmo() {
        if (!this.replaceAmmoContext) return;
        const ctx = this.replaceAmmoContext;
        if (ctx.ammoFusionSealed) return false;
        const newRecipes = ctx.newRecipes || [];
        if (newRecipes.length === 0) {
            showToast('当前没有新研磨子弹可跳过');
            return;
        }
        if (typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt('enter_combat')) {
            if (typeof this.sys_deferPotionBlockedContinuation === 'function') {
                this.sys_deferPotionBlockedContinuation(
                    `replace-ammo-skip:${this._runLifecycleEpoch || 0}:${this.round || 1}`,
                    () => this.sys_skipReplaceAmmo(),
                    { expectedPhase: 'selection' }
                );
            }
            return false;
        }
        const chargedRecipes = ctx.chargedRecipes || [];
        const allRecipes = [...newRecipes, ...chargedRecipes];
        const bulletCap = (CONFIG.gameplay.selectionReq || 3);
        const maxSelect = Math.min(bulletCap, allRecipes.length);
        const keptIndices = [];
        const keptSet = new Set();
        if (chargedRecipes.length > 0) {
            for (let j = 0; j < chargedRecipes.length && keptIndices.length < maxSelect; j++) {
                const idx = newRecipes.length + j;
                keptIndices.push(idx);
                keptSet.add(idx);
            }
            for (let i = 0; i < newRecipes.length && keptIndices.length < maxSelect; i++) {
                keptIndices.push(i);
                keptSet.add(i);
            }
        } else {
            for (let i = 0; i < newRecipes.length && keptIndices.length < maxSelect; i++) {
                keptIndices.push(i);
                keptSet.add(i);
            }
        }
        const keptAmmo = keptIndices.map(i => (
            allRecipes[i]?._refine ? (workshopCloneRecipes([allRecipes[i]])[0] || allRecipes[i]) : allRecipes[i]
        ));
        const retained = keptIndices.map(i => (i >= newRecipes.length ? i - newRecipes.length : -1));
        const returningToBattle = !!this._workshopBattleReturn;
        if (returningToBattle && !this.workshop_returnAfterPack(keptAmmo, chargedRecipes, retained)) return false;

        const benchedBullets = [];
        for (let i = 0; i < allRecipes.length; i++) {
            if (keptSet.has(i) || !allRecipes[i]) continue;
            const [clonedBench] = workshopCloneRecipes([allRecipes[i]]);
            if (clonedBench) benchedBullets.push(clonedBench);
        }
        if (benchedBullets.length > 0) {
            storeBulletsInVault(this, benchedBullets, { silent: false });
        }

        if (!returningToBattle) {
            this.ammoQueue = keptAmmo.slice();
            this.workshop_finishPackOverlay?.(keptAmmo, chargedRecipes, retained);
        }
        // [tsk-bullet-ui] 跳过时也记录签名（取保留后的主弹）以便下次继承
        const _sigOf = (r) => {
            if (!r) return '';
            const main = r._marbleType || r.type || 'normal';
            const flags = `${r.explosive ? 'E' : ''}${r.isMatryoshka ? 'M' : ''}${r.isLaser ? 'L' : ''}`;
            const mc = (r.multicast || 0) >= 3 ? 'm' : '';
            const stats = ['damage','bounce','pierce','scatter','cryo','pyro','lightning','laser','overcharge','flying_sword','wind']
                .map(k => r[k] || 0).join('-');
            return `${main}|${flags}|${mc}|${stats}`;
        };
        this._lastReplaceAmmoSignatures = keptAmmo.map(_sigOf);
        this.replaceAmmoContext = null;
        this._chargedAmmoQueue = null;
        // 恢复滚动容器样式（子弹替换阶段修改过）
        const _gridEl2 = document.getElementById('marble-selection-grid');
        if (_gridEl2) {
            // [BUGFIX] 同 sys_confirmReplaceAmmo：清空 gridEl 的 inline cssText，恢复 CSS grid 布局。
            _gridEl2.style.cssText = '';
        }
        if (_gridEl2 && _gridEl2.parentElement) {
            const _p2 = _gridEl2.parentElement;
            _p2.style.overflow = '';
            _p2.style.display = '';
            _p2.style.flexDirection = '';
            _p2.style.flex = '';
            _p2.style.minHeight = '';
            _p2.style.alignItems = '';
            _p2.style.position = ''; // [BUGFIX v2] 清除绝对定位方案设置的 position:relative
        }
        if (returningToBattle) return true;
        if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
        if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();
        // 进入战斗阶段
        if (typeof this.phase_startCombatPhase === 'function') {
            this.phase_startCombatPhase();
        } else {
            this.phase_switchPhase('combat');
        }
    },

    /**
     * @method _proceedToFateMomentSelection
     * @description [tsk-668f3dba] 内部辅助：替换阶段完成后进入原有命运时刻选择流程。
     */
    _proceedToFateMomentSelection() {
        const pendingMode = this.pendingSelectionMode;
        const mode = pendingMode?.mode || (this.replaceAmmoContext?.fateMomentMode) || 'chaos_essence';
        if (CONFIG.debug) console.log('[DEBUG][_proceedToFateMomentSelection] 进入', {
            mode,
            pendingMode: JSON.stringify(pendingMode),
            replaceAmmoContext: JSON.stringify(this.replaceAmmoContext),
            phase: this.phase,
        });
        this.selectionMode = mode;
        this.selectionRequiredCount = Math.max(1, pendingMode?.requiredCount || (CONFIG.gameplay.selectionReq || 3));
        this.fateMomentContext = {
            active: true,
            type: mode,
            source: pendingMode?.source || 'unknown',
            round: pendingMode?.round || this.round || 1,
            enemyType: pendingMode?.enemyType || null,
            sourceRewardType: pendingMode?.sourceRewardType || mode,
        };
        this.pendingSelectionMode = null;
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;
        this.selectionRerollUsed = false;
        this.spawn_generateMarbleOptions();
        this.selectedMarbles = [];
        const countEl = document.getElementById('selected-count');
        const confirmBtn = document.getElementById('confirm-selection-btn');
        const recipeHud = document.getElementById('recipe-hud-container');
        if (countEl) countEl.innerText = '0';
        if (confirmBtn) {
            confirmBtn.disabled = true;
            // [tsk-668f3dba 修复] 从替换阶段跳过后，confirmBtn.onclick 被 ui_renderReplaceAmmoUI
            // 覆盖为 sys_confirmReplaceAmmo，必须在此处恢复为 ui_confirmSelection，
            // 否则玩家点击「注入后开始炼金」时会触发错误的处理函数，导致 marbleQueue 为空、
            // 无法进入研磨阶段，直接循环敌人回合。
            confirmBtn.onclick = () => {
                if (typeof this.ui_confirmSelection === 'function') this.ui_confirmSelection();
            };
        }
        if (recipeHud) recipeHud.classList.add('hidden');
        if (typeof this.ui_refreshSelectionModeUI === 'function') this.ui_refreshSelectionModeUI();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    /**
     * @method sys_skipGrindGetRune
     * @description 纯净精华命运时刻「跳过研磨」逻辑：随机获取一个符文，然后进入「单个子弹替换」阶段。
     * 符文等级基于当前回合数：Round 1-5 → Lv1，Round 6-15 → Lv2，Round 16+ → Lv3。
     * 跳过后不得触发 sys_initSelectionPhase() 或 phase_gathering_initPachinko()。
     * [bullet-replace-fix] 不再直接进入战斗：若存在充能子弹（_chargedAmmoQueue 或可由 marbleQueue 编译），
     * 必须调用 sys_initReplaceAmmoPhase 进入替换阶段，让玩家选择保留哪些子弹；仅当没有任何可用子弹时才直接进战斗。
     */
    sys_skipGrindGetRune() {
        if (this.selectionMode !== 'pure_essence') {
            console.warn('[sys_skipGrindGetRune] 只允许在 pure_essence 模式下调用');
            return;
        }
        // 根据回合数确定符文等级
        const round = this.round || 1;
        let forcedLevel = 1;
        if (round >= 16) {
            forcedLevel = 3;
        } else if (round >= 6) {
            forcedLevel = 2;
        }
        // 调用 loot_calcRuneDrop 生成随机符文
        const drop = loot_calcRuneDrop(this, { forcedLevel });
        if (drop && drop.runeId) {
            const runeDef = (RUNE_DB || []).find(r => r.id === drop.runeId);
            const runeName = runeDef ? runeDef.name : drop.runeId;
            const runeIcon = runeDef ? (runeDef.icon || '✦') : '✦';
            this.runeInventory.push({ id: drop.runeId, level: drop.level || forcedLevel });
            showToast(`跳过研磨！获得 ${runeIcon} ${runeName} Lv.${drop.level || forcedLevel}`);
        } else {
            showToast('跳过研磨！（未获得符文）');
        }
        // [bullet-replace-fix] 纯净精华跳过研磨时，应进入「单个子弹替换」阶段（仅展示充能子弹），
        // 让玩家自主决定要保留哪些上回合的子弹，而不是直接拿着这些子弹去发射。
        // 准备右侧（充能子弹）：优先使用 _chargedAmmoQueue，否则把当前 marbleQueue 编译进去。
        if (!this._chargedAmmoQueue || this._chargedAmmoQueue.length === 0) {
            if (this.marbleQueue && this.marbleQueue.length > 0) {
                this._chargedAmmoQueue = this.marbleQueue.map(marbleDef => {
                    const collected = Array.isArray(marbleDef.collected) ? marbleDef.collected : [];
                    const recipe = this.calc_compileCollectionToRecipe(marbleDef, collected, (marbleDef.multicast || 0) > 0);
                    recipe.finalHits = 0;
                    recipe.multicast = marbleDef.multicast || 0;
                    recipe._marbleType = marbleDef.type;
                    return recipe;
                });
            }
        }
        // 跳过研磨没有「新研磨子弹」，左侧 ammoQueue 必须清空
        this.ammoQueue = [];
        // 清理命运时刻上下文和弹珠队列
        this.marbleQueue = [];
        this.gatheringSessions = [];
        this.currentSession = null;
        this.activeMarbleIndex = 0;
        this.selectionMode = 'standard';
        this.selectionRequiredCount = (CONFIG.gameplay.selectionReq || 3);
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;
        this.fateMomentContext = null;
        this.pendingSelectionMode = null;
        // 存档
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        // [bullet-replace-fix] 有充能子弹时进入「子弹替换」阶段；否则回到标准选择，避免空弹药进入战斗。
        if (this._chargedAmmoQueue && this._chargedAmmoQueue.length > 0
            && typeof this.sys_initReplaceAmmoPhase === 'function') {
            this.sys_initReplaceAmmoPhase();
            return;
        }
        // 无充能子弹兜底：清理替换上下文并回到标准选择
        this._chargedAmmoQueue = null;
        this.replaceAmmoContext = null;
        showToast('没有可保留的充能子弹，请重新选择弹珠');
        if (typeof this.sys_initSelectionPhase === 'function') {
            this.sys_initSelectionPhase();
        } else {
            this.phase_switchPhase('selection');
        }
    },

    /**
     * @method sys_skipChaosEssenceUpgrade
     * @description [chaos-skip-upgrade] 混沌精华命运时刻「跳过 + 子弹老虎机升级」逻辑。
     * 玩家点击「跳过混沌，升级当前子弹」后：
     *   - 三个 slot 对应三枚充能子弹（_chargedAmmoQueue），每个 slot 内容是该子弹「当前拥有的所有属性」（含 multicast）。
     *   - 老虎机滚动随机选中各 slot 的属性。
     *   - 若三个 slot 全部相同，则三枚子弹的对应属性各 +5；否则每枚子弹各自命中的属性 +2。
     *   - 升级后跳过研磨阶段，直接以升级后的子弹进入战斗。
     */
    sys_skipChaosEssenceUpgrade() {
        if (this.selectionMode !== 'chaos_essence') {
            console.warn('[sys_skipChaosEssenceUpgrade] 仅在 chaos_essence 模式下可调用');
            return;
        }
        if (this._chaosSlotMachineActive) {
            return; // 防止动画进行中重复触发
        }
        const charged = Array.isArray(this._chargedAmmoQueue) ? this._chargedAmmoQueue : [];
        if (charged.length === 0) {
            console.warn('[sys_skipChaosEssenceUpgrade] 没有可升级的充能子弹');
            return;
        }
        // Settle any draft while selection is still a writable checkpoint.
        if (typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt('enter_combat')) {
            this.sys_deferPotionBlockedContinuation?.(
                `chaos-upgrade:${this._runLifecycleEpoch || 0}:${this.round || 1}`,
                () => this.sys_skipChaosEssenceUpgrade(),
                { expectedPhase: 'selection' }
            );
            return false;
        }
        // A successful refund can synchronously retry an earlier cancelled action.
        if (this._chaosSlotMachineActive || this._chargedAmmoQueue !== charged) return;
        this._chaosSlotMachineActive = true;

        const STAT_KEYS = ['damage','bounce','pierce','scatter','multicast','cryo','pyro','lightning','laser','overcharge','flying_sword','wind'];
        const ATTR_LABEL = {
            damage: '增幅', bounce: '弹性', pierce: '穿透', scatter: '散射',
            multicast: '连射', cryo: '冰霜', pyro: '火焰', lightning: '闪电',
            laser: '激光', overcharge: '超载', flying_sword: '飞剑', wind: '风',
        };

        // 每枚子弹当前拥有（>0）的属性集合
        const slotAttrs = charged.map(recipe => {
            const avail = STAT_KEYS.filter(k => (recipe[k] || 0) > 0);
            return avail.length > 0 ? avail : ['damage'];
        });

        // 预先随机选定每个 slot 的最终命中属性
        const finalPicks = slotAttrs.map(arr => arr[Math.floor(Math.random() * arr.length)]);

        const allSame = finalPicks.length >= 3 && finalPicks.every(p => p === finalPicks[0]);
        const incVal = allSame ? 5 : 1;

        const applyUpgrade = (chosenPlan = 'focus') => {
            if (chosenPlan === 'firepower') {
                charged.forEach((r, idx) => {
                    r.damage = (r.damage || 1) + 2;
                    if (idx === 0) r.multicast = (r.multicast || 0) + 1;
                });
            } else if (chosenPlan === 'alchemy') {
                const maxSp = relicSkillCap(this, isCampaign100fMode(this)
                    ? 3 + getCampaignModifier(this, 'sp_capacity')
                    : CONFIG.gameplay?.maxSkillPoints || 3);
                if (typeof this.skillPoints === 'number') {
                    this.skillPoints = Math.min(maxSp, this.skillPoints + 1);
                    if (typeof this.ui_updateSkillBar === 'function') this.ui_updateSkillBar();
                }
                this.runFragments = (this.runFragments || 0) + 15;
                if (typeof this.ui_updateRunFragments === 'function') this.ui_updateRunFragments();
                charged.forEach((r, i) => {
                    const attr = finalPicks[i] || 'damage';
                    r[attr] = (r[attr] || 0) + 1;
                });
            } else if (allSame) {
                const attr = finalPicks[0];
                charged.forEach(r => { r[attr] = (r[attr] || 0) + 5; });
            } else {
                charged.forEach((r, i) => {
                    const attr = finalPicks[i];
                    r[attr] = (r[attr] || 0) + 2;
                });
            }
            // 重新生效衍生标记（如 laser>0 时 isLaser 必须为 true）
            charged.forEach(r => { if ((r.laser || 0) > 0) r.isLaser = true; });

            // 升级后的充能子弹直接作为本回合 ammoQueue
            this.ammoQueue = charged.map(r => {
                const recipe = { ...r };
                recipe.finalHits = 0;
                recipe.multicast = r.multicast || 0;
                return recipe;
            });

            // 清理命运时刻 / 替换 / 选择阶段相关上下文，跳过研磨直接进战斗
            this._chargedAmmoQueue = null;
            this.replaceAmmoContext = null;
            this.fateMomentContext = null;
            this.pendingSelectionMode = null;
            this.selectionMode = 'standard';
            this.selectionRequiredCount = ((typeof CONFIG !== 'undefined' && CONFIG.gameplay.selectionReq) || 3);
            this.selectionInjectedRune = null;
            this.selectionPreviewState = null;
            this.marbleQueue = [];
            this.gatheringSessions = [];
            this.currentSession = null;
            this.activeMarbleIndex = 0;

            if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
            if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();

            this._chaosSlotMachineActive = false;
            if (typeof this.phase_startCombatPhase === 'function') {
                this.phase_startCombatPhase();
            } else {
                this.phase_switchPhase('combat');
            }
        };

        if (typeof this.ui_showChaosBulletSlotMachine === 'function') {
            this.ui_showChaosBulletSlotMachine(slotAttrs, finalPicks, ATTR_LABEL, allSame, applyUpgrade);
        } else {
            applyUpgrade();
        }
    },

    /**
     * @method sys_runInWallClearLottery
     * @description [in-wall-clear-lottery] 围墙内敌人全灭时触发的子弹老虎机抽奖。
     * 复用 `ui_showChaosBulletSlotMachine` 的视觉与命中规则（与跳过混沌精华的抽奖一致），
     * 但额外按「剩余子弹数量」放大每个 slot 的提升幅度（incVal = base + bonusCount）。
     * 抽奖结束后将升级后的子弹携带到下回合（_carryOverAmmo），解除暂停标志，并触发精英援军刷新。
     * @param {Array<Object>} chargedSnapshot 用于抽奖的子弹快照（每个元素是 recipe 副本）。
     * @param {number} [bonusCount=0] 抽奖结算时叠加到 incVal 的剩余子弹数量。
     * @param {Function} [onComplete] 抽奖动画 + 升级应用全部完成后触发的回调。
     */
    sys_runInWallClearLottery(chargedSnapshot, bonusCount = 0, onComplete) {
        const STAT_KEYS = ['damage','bounce','pierce','scatter','multicast','cryo','pyro','lightning','laser','overcharge','flying_sword','wind'];
        const ATTR_LABEL = {
            damage: '增幅', bounce: '弹性', pierce: '穿透', scatter: '散射',
            multicast: '连射', cryo: '冰霜', pyro: '火焰', lightning: '闪电',
            laser: '激光', overcharge: '超载', flying_sword: '飞剑', wind: '风',
        };

        const charged = Array.isArray(chargedSnapshot) ? chargedSnapshot.map(r => ({ ...r })) : [];
        if (charged.length === 0) {
            if (typeof onComplete === 'function') onComplete();
            return;
        }

        const slotAttrs = charged.map(recipe => {
            const avail = STAT_KEYS.filter(k => (recipe[k] || 0) > 0);
            return avail.length > 0 ? avail : ['damage'];
        });
        const finalPicks = slotAttrs.map(arr => arr[Math.floor(Math.random() * arr.length)]);
        const allSame = finalPicks.length >= 3 && finalPicks.every(p => p === finalPicks[0]);
        const baseInc = allSame ? 5 : 1;
        const incVal = baseInc + Math.max(0, bonusCount | 0);
        const rewardRound = this.round;
        const rewardEpoch = this._runLifecycleEpoch;
        const equipped = this.workshopRun?.baseMagazine;
        let settled = false;

        const applyUpgrade = (chosenPlan = 'focus') => {
            if (settled || this.gameOver || this.round !== rewardRound || this._runLifecycleEpoch !== rewardEpoch) return;
            settled = true;
            if (this.workshopRun?.baseMagazine !== equipped) {
                recordAmmo(this, 'ignore', 'loadout-replaced-before-reward', 'clear-lottery', charged);
                onComplete?.();
                return;
            }
            if (chosenPlan === 'firepower') {
                charged.forEach((r, idx) => {
                    r.damage = (r.damage || 1) + 2;
                    if (idx === 0) r.multicast = (r.multicast || 0) + 1;
                });
            } else if (chosenPlan === 'alchemy') {
                const maxSp = relicSkillCap(this, isCampaign100fMode(this)
                    ? 3 + getCampaignModifier(this, 'sp_capacity')
                    : CONFIG.gameplay?.maxSkillPoints || 3);
                if (typeof this.skillPoints === 'number') {
                    this.skillPoints = Math.min(maxSp, this.skillPoints + 1);
                }
                this.runFragments = (this.runFragments || 0) + 15;
                charged.forEach((r, i) => {
                    const attr = finalPicks[i] || 'damage';
                    r[attr] = (r[attr] || 0) + 1;
                });
            } else if (allSame) {
                const attr = finalPicks[0];
                charged.forEach(r => { r[attr] = (r[attr] || 0) + incVal; });
            } else {
                charged.forEach((r, i) => {
                    const attr = finalPicks[i];
                    r[attr] = (r[attr] || 0) + Math.max(2, incVal);
                });
            }
            charged.forEach(r => { if ((r.laser || 0) > 0) r.isLaser = true; });

            // 把升级后的子弹携带到下一回合（与 perfect-clear-upgrade 同一通道）
            this._carryOverAmmo = charged.map(r => {
                const recipe = { ...r };
                recipe.finalHits = 0;
                recipe.multicast = r.multicast || 0;
                return recipe;
            });
            recordAmmo(this, 'carry', 'clear-lottery-resolved', 'reward', this._carryOverAmmo);

            if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
            if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();

            if (typeof onComplete === 'function') onComplete();
        };

        if (typeof this.ui_showChaosBulletSlotMachine === 'function') {
            this.ui_showChaosBulletSlotMachine(slotAttrs, finalPicks, ATTR_LABEL, allSame, applyUpgrade);
        } else {
            applyUpgrade();
        }
    },

    /**
     * @method sys_queueRoundStartReward
     * @description 将下一回合开始需要统一结算的奖励写入队列。
     */
    sys_queueRoundStartReward(reward = {}) {
        if (!this.pendingRoundStartRewards) this.pendingRoundStartRewards = [];
        if (!(this._resolvedRoundStartRewardIds instanceof Set)) this._resolvedRoundStartRewardIds = new Set();
        if (!Number.isInteger(this._roundStartRewardSequence)) this._roundStartRewardSequence = 0;

        const legacyRewardType = reward.type === 'essence' ? 'marble_pack' : reward.type;
        const requestedType = ['relic', 'marble_pack', 'boss_marble_pack_choice', 'run_resource_pack', 'chaos_essence', 'pure_essence'].includes(legacyRewardType)
            ? legacyRewardType
            : 'relic';

        const rewardId = String(reward.id || reward.rewardId ||
            `run-${this._runLifecycleEpoch || 0}-round-${reward.round || this.round || 1}-reward-${++this._roundStartRewardSequence}`);
        const alreadyQueued = this.pendingRoundStartRewards.find(item => item?.id === rewardId);
        if (alreadyQueued) return alreadyQueued;
        if (this._resolvedRoundStartRewardIds.has(rewardId)) return null;

        const preservePackSize = reward.preservePackSize === true
            || reward.source === 'grind_material_pack'
            || reward.source === 'boss_pack_choice';
        const normalized = {
            id: rewardId,
            type: requestedType,
            source: reward.source || 'unknown',
            sourceLabel: reward.sourceLabel || null,
            ...(reward.source === 'run_start' && reward.choiceLimit === 3 ? { choiceLimit: 3 } : {}),
            round: reward.round || this.round || 1,
            enemyType: reward.enemyType || null,
            enemyMaxHp: reward.enemyMaxHp || 0,
            sourceRelicId: reward.sourceRelicId || null,
            sourceRelicName: reward.sourceRelicName || null,
            packId: reward.packId || 'mixed',
            preservePackSize,
            marbleTypes: Array.isArray(reward.marbleTypes)
                ? (preservePackSize ? reward.marbleTypes.slice() : reward.marbleTypes.slice(0, 3))
                : null,
            fragmentAmount: Math.max(0, Math.floor(Number(reward.fragmentAmount || 0))),
            ...(reward.rarity ? { rarity: reward.rarity } : {}),
            ...(reward.bossId ? { bossId: reward.bossId } : {}),
            ...(reward.bossName ? { bossName: reward.bossName } : {}),
            ...(reward.isBigBoss !== undefined ? { isBigBoss: !!reward.isBigBoss } : {}),
            ...(reward.packDirection ? { packDirection: reward.packDirection } : {}),
            ...(reward.biasMarble ? { biasMarble: reward.biasMarble } : {}),
        };
        this.pendingRoundStartRewards.push(normalized);
        this._roundStartTerminalKey = null;
        eventBus.emit(EVENT_TYPES.ROUND_START_REWARD_QUEUED, {
            reward: { ...normalized },
            pendingCount: this.pendingRoundStartRewards.length,
        });
        return normalized;
    },

    sys_completeRoundStartReward(rewardId) {
        const normalizedId = String(rewardId || '');
        if (!normalizedId) return false;
        if (!(this._resolvedRoundStartRewardIds instanceof Set)) this._resolvedRoundStartRewardIds = new Set();
        if (this._resolvedRoundStartRewardIds.has(normalizedId)) return false;
        const rewardIndex = (this.pendingRoundStartRewards || []).findIndex(item => item?.id === normalizedId);
        if (rewardIndex < 0) return false;
        this.pendingRoundStartRewards.splice(rewardIndex, 1);
        this._resolvedRoundStartRewardIds.add(normalizedId);
        if (this._roundStartResolverCurrentRewardId === normalizedId) {
            this._roundStartResolverCurrentRewardId = null;
        }
        return true;
    },

    sys_rollMarblePackTypes(packId = 'mixed', count = CONFIG.gameplay.selectionReq || 3) {
        const rewardOnly = new Set(CONFIG.gameplay.bottomRewardOnlyTypes || []);
        const weights = this.unlockedWeights || CONFIG.probabilities || {};
        const candidates = Object.entries(weights)
            .filter(([type, weight]) => !containsTranscendent(type) && !rewardOnly.has(type) && (weight || 0) > 0)
            .map(([type, weight]) => ({ type, weight: Math.max(0, Number(weight) || 0) }));
        if (candidates.length === 0) return Array.from({ length: count }, () => 'white');

        const result = [];
        for (let i = 0; i < count; i++) {
            const total = candidates.reduce((sum, item) => sum + item.weight, 0);
            let roll = Math.random() * total;
            let picked = candidates[candidates.length - 1].type;
            for (const item of candidates) {
                roll -= item.weight;
                if (roll <= 0) {
                    picked = item.type;
                    break;
                }
            }
            result.push(picked);
        }
        return result;
    },

    sys_startMarblePackGrind(reward = {}) {
        if (this.workshopState?.active) return false;
        if (!Number.isInteger(this._marblePackEntrySequence)) this._marblePackEntrySequence = 0;
        const entryId = String(
            reward.id
            || reward.rewardId
            || reward.entryId
            || reward._grindEntryId
            || `pack-${this._runLifecycleEpoch || 0}-${++this._marblePackEntrySequence}`
        );
        const enqueued = typeof this.workshop_enqueuePack === 'function'
            ? this.workshop_enqueuePack({ ...reward, id: entryId })
            : null;
        if (!enqueued?.pack) return false;
        const started = typeof this.workshop_startPack === 'function'
            ? this.workshop_startPack(enqueued.pack, { replaceActive: false })
            : false;
        if (!started) return false;
        return true;
    },

    sys_grantRunResourcePack(reward = {}) {
        const cfg = CONFIG.gameplay || {};
        const amount = Math.max(1, Math.floor(Number(reward.fragmentAmount || cfg.runResourcePackFragments || 48)));
        const x = Number.isFinite(reward.dropX) ? reward.dropX : (this.width || 400) / 2;
        const y = Number.isFinite(reward.dropY) ? reward.dropY : Math.max(80, (this.height || 700) * 0.32);

        if (typeof this.spawn_dropRuneFragments === 'function') {
            this.spawn_dropRuneFragments(x, y, amount, 'resource_pack');
        } else {
            this.runFragments = (this.runFragments || 0) + amount;
            this.runRuneFragmentsGained = (this.runRuneFragmentsGained || 0) + amount;
        }
        if (typeof showToast === 'function') {
            showToast(`资源包 +${amount} 局内碎片。你有一大笔钱，等着去商店消费。`);
        }
        if (typeof this.ui_updateRunShopScheduleUI === 'function') this.ui_updateRunShopScheduleUI();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        return amount;
    },

    /**
     * @method sys_preCalcEnemyRewardType
     * @description 敌人生成时预先计算掉落奖励类型并标记到 _pendingRewardType，
     *              供渲染管线在敌人存活期间显示专属视觉光晕。
     *              注意：此方法只做概率计算和标记，不排队奖励（排队在死亡时进行）。
     */
    /**
     * @method sys_determineEnemyReward
     * @description [V3] 回合生成时判定掉落类型。
     *   将所有概率计算、保底判定、战力碾压判定、密度控制、紧急救援全部在此完成。
     *   命中时将 rewardType 写入 enemy.rewardType，死亡时由 sys_tryQueueEnemyRoundReward 直接读取。
     *   保底计数器在此处统一累加和重置，不再在死亡时操作。
     *
     *   [V3 保底算法] 保底触发新增前置条件：
     *   - 计算三回合滑动平均伤害 avgDamage3（via calc_getRecentAverageDamage(3)）
     *   - 计算当前场上所有活跃敌人总 HP（currentTotalHP）
     *   - 计算最近敌人距失败线的格数 x（via defeatLineY / enemyHeight）
     *   - 估算未来 x 行敌人总 HP（futureXRowsHP，使用与 spawn_spawnEnemyRowAt 相同的 HP 公式）
     *   - 仅当 avgDamage3 < (currentTotalHP + futureXRowsHP) 时，保底计数器才触发掉落
     *   - 即玩家伤害不足以清场时才给予保底，战力碾压时不触发保底
     * @param {Enemy} enemy - 当前生成的敌人实体
     * @param {boolean} [isRowRepresentative=false] - 是否为该行的代表敌人（只有代表敌人才进行保底判定）
     */
    sys_determineEnemyReward(enemy, isRowRepresentative = false) {
        if (!enemy || enemy.type === 'boss' || enemy.isClone || enemy.bossOwnerId
            || enemy.rewardType !== undefined || enemy._pendingRewardType !== undefined) return;

        const affixCount = Array.isArray(enemy.affixes) ? enemy.affixes.length : 0;
        const gameplayCfg = CONFIG.gameplay || {};
        const pityCfg = gameplayCfg.dropPity || {};

        // @section:field_reward_density - 第一步：统计场上奖励数量，达硬上限时直接返回
        // --- 1. 场上奖励密度统计 ---
        let fieldRewardCount = 0;
        if (this.enemies) {
            this.enemies.forEach(e => {
                if (e !== enemy && readEnemyRelicCarrier(e)) fieldRewardCount++;
            });
        }
        if (this.pendingRoundStartRewards) {
            fieldRewardCount += this.pendingRoundStartRewards.length;
        }

        // 硬上限：场上奖励达到硬上限时，强制归零且暂停保底累加
        const hardCap = pityCfg.fieldRewardHardCap || 5;
        if (fieldRewardCount >= hardCap) {
            enemy.rewardType = null;
            return; // 已达硬上限，不进行任何判定也不累加保底
        }

        // @section:power_pressure_eval - 第二步：计算玩家战力比和踪迹血量，评估生存压力
        // --- 2. 战力与生存压力评估 ---
        let powerRatio = 1.0;
        let isPowerCrushing = false;
        let traceRatio = 1.0;

        if (typeof this.combat_calculatePlayerExpectedDamage === 'function') {
            const playerPower = this.combat_calculatePlayerExpectedDamage();
            const b = CONFIG.balance || {};
            const expectedEnemyHp = (b.enemyBaseHp || 30) + (this.round * (b.enemyHpPerRound || 10));
            powerRatio = playerPower / (expectedEnemyHp || 1);
            if (powerRatio >= (pityCfg.powerCrushThreshold || 2.0)) {
                isPowerCrushing = true;
            }
        }

        if (this.traceHp !== undefined && this.traceMaxHp) {
            traceRatio = this.traceHp / this.traceMaxHp;
        }

        // 生存压力公式：战力越弱、踪迹越低则压力越大
        const survivalPressure = Math.max(0, (1.0 - powerRatio) * 0.6 + (1.0 - traceRatio) * 0.4);

        // @section:emergency_relief - 第三步：生存压力超阈时强制标记遗物线索（紧急救援）
        // --- 3. 紧急救援判定（预测性提前送出）---
        // 只有行代表敌人才进行紧急救援判定，防止同一行多个敌人重复触发
        if (isRowRepresentative && !isPowerCrushing && this.emergencyCooldown <= 0) {
            const emergencyThreshold = pityCfg.emergencyReliefThreshold || 0.7;
            if (survivalPressure >= emergencyThreshold) {
                // 紧急救援：强制标记为遗物线索，并启动冷却
                enemy.rewardType = 'relic';
                this.emergencyCooldown = pityCfg.emergencyReliefCooldown || 3;
                this.essenceSpawnMissCount = 0;
                console.log(`[DropV2] 紧急救援触发 (pressure=${survivalPressure.toFixed(2)})，标记 relic`);
                return;
            }
        }

        // @section:base_drop_chance - 第四步：基础概率 = 基础值 + 回合加成 + 词缀加成
        // --- 4. 基础概率计算 ---
        let baseDropChance = (gameplayCfg.enemyDropBaseChance || 0.04)
            + Math.min(this.round || 1, gameplayCfg.enemyDropRoundBonusCap || 20) * (gameplayCfg.enemyDropRoundBonus || 0.004)
            + affixCount * (gameplayCfg.enemyDropAffixBonus || 0.03);

        // @section:dynamic_multiplier - 第五步：战力/血量/密度四维动态倍率修正
        // --- 5. 动态倍率修正 ---
        let dynamicMult = 1.0;

        // A. 玩家战力（战力越低，掉率越高）
        if (powerRatio < 1) {
            dynamicMult += (1 - powerRatio) * (pityCfg.playerPowerWeight || 0.5);
        }

        // B. 敌人血量（血量越高，掉率越高）
        const hpBonus = Math.min(1.0, (enemy.maxHp || 0) / (gameplayCfg.enemyDropRelicHighHpThreshold || 120));
        dynamicMult += hpBonus * (pityCfg.enemyHpWeight || 0.3);

        // C. 踪迹血量（踪迹越低，掉率越高）
        if (traceRatio < 0.5) {
            dynamicMult += (0.5 - traceRatio) * 2 * (pityCfg.traceHpWeight || 0.4);
        }

        // D. 场上奖励密度衰减
        const fieldLimit = pityCfg.fieldRewardLimit || 3;
        if (fieldRewardCount >= fieldLimit) {
            const excess = fieldRewardCount - fieldLimit + 1;
            dynamicMult *= Math.pow(pityCfg.fieldRewardDecay || 0.4, excess);
        }

        dynamicMult = Math.max(pityCfg.minChanceMult || 0.5, Math.min(pityCfg.maxChanceMult || 2.5, dynamicMult));
        const finalDropChance = Math.min(gameplayCfg.enemyDropMaxChance || 0.24, baseDropChance * dynamicMult);

        // @section:pity_guarantee - 第六步：三回合平均伤害 vs 威胁HP保底判定（V3算法）
        // --- 6. 保底判定（仅对行代表敌人生效）---
        // 新算法：用三回合平均伤害与（当前敌人总HP + x行敌人总HP）比较
        // x = 最近敌人距玩家（失败线）的格数距离
        let forceDrop = false;
        let forcedType = null;

        if (isRowRepresentative && !isPowerCrushing) {
            // 6a. 计算三回合平均伤害
            const avgDamage3 = typeof this.calc_getRecentAverageDamage === 'function'
                ? this.calc_getRecentAverageDamage(3)
                : 0;

            // 6b. 计算当前场上所有活跃敌人的总 HP
            let currentTotalHP = 0;
            if (this.enemies) {
                for (const e of this.enemies) {
                    if (e.active && !e.isDead && e.hp > 0) {
                        currentTotalHP += e.hp;
                    }
                }
            }

            // 6c. 计算最近敌人距玩家（失败线）的格数 x
            let nearestGridDist = 3; // 默认 3 格（无压力时的保守估算）
            if (this.enemies && this.enemies.length > 0) {
                const defeatY = this.defeatLineY || (this.height - 120);
                const enemyH = this.enemyHeight || 50;
                const viewShiftY = this.boardTilt ? this.boardTilt.current.y * -20 : 0;
                let minPixelDist = Infinity;
                for (const e of this.enemies) {
                    if (!e.active) continue;
                    const ey = e.pos.y + viewShiftY;
                    const dist = defeatY - ey;
                    if (dist < minPixelDist) minPixelDist = dist;
                }
                if (minPixelDist !== Infinity) {
                    nearestGridDist = Math.max(0, Math.round(minPixelDist / enemyH));
                }
            }
            const x = nearestGridDist;

            // 6d. 估算未来 x 行的敌人总 HP
            // 使用与 spawn_spawnEnemyRowAt 相同的公式：(baseHp + round*hpPerRound) * expFactor * diffFactor
            // 每行敌人数量估算为 enemyCols（满列）
            let futureXRowsHP = 0;
            if (x > 0) {
                const b = CONFIG.balance || {};
                const hpExponent = b.hpExponent || 1.08;
                const effectiveRound = this.round || 1;
                const exponentialFactor = Math.pow(hpExponent, Math.max(0, effectiveRound - 5));
                const linearHP = (b.enemyBaseHp || 5) + (effectiveRound * (b.enemyHpPerRound || 4));
                const baseHpPerEnemy = linearHP * exponentialFactor * (this.difficultyGrowthFactor || 1.0);
                const colsPerRow = CONFIG.gameplay.enemyCols || 6;
                futureXRowsHP = baseHpPerEnemy * colsPerRow * x;
            }

            // 6e. 保底触发条件：三回合平均伤害 < (当前总HP + 未来x行总HP) 时才允许保底
            // 即玩家伤害不足以清场，才需要给予保底奖励
            const totalThreatHP = currentTotalHP + futureXRowsHP;
            const isPityEligible = avgDamage3 < totalThreatHP || avgDamage3 === 0;

            if (isPityEligible) {
                // 遗物保底：使用动态随机阈值（2.5~4 回合），不存在则回退到 config 固定值
                const relicPityThreshold = this.nextRelicPityThreshold || (pityCfg.relicSpawnMiss || 12);
                if (this.relicSpawnMissCount >= relicPityThreshold) {
                    forceDrop = true;
                    forcedType = 'relic';
                }
            }

            console.log(`[PityV3] avgDmg3=${avgDamage3.toFixed(1)}, currentHP=${currentTotalHP}, x=${x}, futureHP=${futureXRowsHP.toFixed(1)}, totalThreat=${totalThreatHP.toFixed(1)}, eligible=${isPityEligible}, relic=${this.relicSpawnMissCount}, essence=${this.essenceSpawnMissCount}`);
        }

        // @section:final_reward_type - 第七步：随机判定奖励类型（遗物线索）
        // --- 7. 最终判定 ---
        let rewardType = null;

        if (forceDrop) {
            rewardType = forcedType;
        } else if (Math.random() < finalDropChance) {
            const relicChance = Math.min(
                (gameplayCfg.enemyDropRelicBaseChance || 0.12)
                    + affixCount * (gameplayCfg.enemyDropRelicAffixBonus || 0.12)
                    + ((enemy.maxHp || 0) >= (gameplayCfg.enemyDropRelicHighHpThreshold || 120) ? (gameplayCfg.enemyDropRelicHighHpBonus || 0.08) : 0),
                gameplayCfg.enemyDropRelicMaxChance || 0.45
            );
            rewardType = Math.random() < relicChance ? 'relic' : null;
        }

        enemy.rewardType = rewardType;

        // --- 8. 保底计数器更新（仅行代表敌人更新）---
        if (isRowRepresentative) {
            if (rewardType === 'relic') {
                this.relicSpawnMissCount = 0;
                this.essenceSpawnMissCount = 0;
                // 遗物掉落后重新随机生成下一次保底阈值（2~4 行，每行=每回合）
                this.nextRelicPityThreshold = 2 + Math.floor(Math.random() * 3);
                console.log(`[PityV3] 遗物掉落，下一次保底阈值设为 ${this.nextRelicPityThreshold} 行`);
            } else {
                // 未命中：两个计数器都累加（不在碾压和硬上限状态下）
                if (!isPowerCrushing) {
                    this.essenceSpawnMissCount++;
                    this.relicSpawnMissCount++;
                }
            }
        }
    },

    // 兼容别名，防止其他地方调用旧名称
    sys_preCalcEnemyRewardType(enemy) {
        return this.sys_determineEnemyReward(enemy, false);
    },

    // Every lethal damage path pays the same reserved relic or Boss rune reward.
    sys_dispatchEnemyDeathLoot(enemy) {
        if (enemy.active === false && enemy.hp <= 0 && !enemy._breachRewardClaimed) {
            this.combat_grantSmugglerKillRune?.(enemy);
        }
        if (enemy.type !== 'boss') return this.sys_tryQueueEnemyRoundReward(enemy);
        if (enemy.active !== false || !(enemy.hp <= 0)
            || enemy._bossDeathLootDispatched || enemy._breachRewardClaimed) return;
        enemy._bossDeathLootDispatched = true;
        if (isCampaign100fMode(this)) this.phase_recordCampaignBossDefeated(enemy);

        loot_calcBossDeathRunes(this, enemy).forEach((drop, index) => {
            if (!drop.runeId) return;
            const loot = new RuneLoot(enemy.pos.x + (index - 1) * 20, enemy.pos.y, drop.runeId);
            loot.level = drop.level;
            this.runeLootItems.push(loot);
        });
        // [Ver 16.0] 击杀首领后免费赠送「稀有/史诗/传说弹珠包三选一」
        if (!this._isTutorialRun && !enemy._marblePackQueued) {
            enemy._marblePackQueued = true;
            const bossPackRarity = getBossRewardPackRarity(this.round || 1, { isBigBoss: !!enemy.isBigBoss });
            const rarityText = bossPackRarity === 'legendary' ? '传说' : (bossPackRarity === 'epic' ? '史诗' : '稀有');
            this.sys_queueRoundStartReward({
                type: 'boss_marble_pack_choice',
                source: 'boss_drop',
                round: this.round || 1,
                enemyType: 'boss',
                bossId: enemy.bossType,
                bossName: enemy.bossName,
                isBigBoss: !!enemy.isBigBoss,
                rarity: bossPackRarity,
            });
            showToast(`🏆 击败首领！免费解锁【${rarityText}弹珠包 · 三选一】`);
        }
        eventBus.emit(EVENT_TYPES.BOSS_DEFEATED, {
            boss: enemy,
            bossId: enemy.bossType,
            bossName: enemy.bossName,
            round: this.round,
        });
    },

    /**
     * @method sys_tryQueueEnemyRoundReward
     * @description 敌人死亡后，为下一回合开始登记遗物线索与精英弹珠包奖励。
     */
    sys_tryQueueEnemyRoundReward(enemy) {
        if (enemy?.active !== false || !(enemy.hp <= 0)) return null;
        // [v9.1] 普通局击杀精英怪时额外掉落 1 组 3 枚弹珠包，打通战斗 -> 钉板研磨循环
        if (!this._isTutorialRun && enemy.isElite && !enemy._marblePackQueued) {
            enemy._marblePackQueued = true;
            this.sys_queueRoundStartReward({
                type: 'marble_pack',
                packId: 'mixed',
                source: 'elite_drop',
                round: this.round,
                enemyType: enemy.type || 'elite',
            });
            showToast('✨ 击破精英！掉落【3 枚弹珠包】将在下回合研磨');
        }
        if (!readEnemyRelicCarrier(enemy, { includeDefeated: true })) return null;
        enemy._roundStartRewardQueued = true;
        const queuedReward = this.sys_queueRoundStartReward(
            {
                type: 'relic',
                source: 'enemy_drop',
                round: this.round,
                enemyType: enemy.type || 'normal',
                enemyMaxHp: enemy.maxHp || 0,
            }
        );

        if (!queuedReward) return null;
        // 同步最终确认的奖励类型（sys_queueRoundStartReward 可能因遗物已满而降级为精华）
        enemy._pendingRewardType = queuedReward.type;

        // [RewardDropEffect] 在敌人死亡位置播放对应类型的掉落特效，并生成持久掉落物实体
        if (enemy.pos) {
            if (!this.rewardDropEffects) this.rewardDropEffects = [];
            this.rewardDropEffects.push(new RewardDropEffect(enemy.pos.x, enemy.pos.y, queuedReward.type));
            
            // 生成持久掉落物实体
            if (!this.fieldLootItems) this.fieldLootItems = [];
            const lootItem = new FieldLootItem(enemy.pos.x, enemy.pos.y, queuedReward.type);
            attachFieldRelicOrigin(lootItem, enemy);
            this.fieldLootItems.push(lootItem);
            
            // 将掉落物坐标存入奖励对象，供后续飞行动画使用
            queuedReward.dropX = enemy.pos.x;
            queuedReward.dropY = enemy.pos.y;
            queuedReward.lootItemId = lootItem.id; // FieldLootItem 构造时已生成唯一 id
        }

        showToast('✨ 敌人掉落了遗物线索，将在下回合开始结算');

        return queuedReward;
    },

    sys_initRunShopSchedule() {
        Object.assign(this, readRunEconomy());
        const firstRound = (CONFIG.gameplay && CONFIG.gameplay.runShopFirstOfferRound) || 3;
        this.runShopNextOfferRound = firstRound;
        this.runShopActiveUntilRound = 0;
        this.runShopLastArrivalRound = 0;
        this.runShopScheduleStartRound = 1;
        this.runShopScheduleGap = Math.max(1, firstRound - 1);
        this.runShopStarterBoostClaimed = false;
        this.runShopStarterBoostDamageAmount = 0;
        this.runShopStarterBoostDamageRounds = 0;
        this._runShopInventoryGeneratedForRound = 0;
    },

    sys_rollNextRunShopRound(fromRound = this.round || 1) {
        // [v9 里程碑2] 按 5 回合章节节拍固定开放章节工坊站：R3 → R8 → R13 → R18 → 每 5 回合一次
        const nextChapterShop = (Math.floor((fromRound - 1) / 5) + 1) * 5 + 3;
        const targetRound = nextChapterShop <= fromRound ? fromRound + 5 : nextChapterShop;
        this.runShopScheduleStartRound = fromRound;
        this.runShopScheduleGap = Math.max(1, targetRound - fromRound);
        this.runShopNextOfferRound = targetRound;
    },

    sys_activateRunShopVisit(round = this.round || 1) {
        const duration = Math.max(1, (CONFIG.gameplay || {}).runShopVisitDurationRounds || 2);
        this.runShopLastArrivalRound = round;
        this.runShopActiveUntilRound = round + duration - 1;
        this.runShopNextOfferRound = null;
        this.runShopInventory = [];
        this._runShopInventoryGeneratedForRound = 0;
        this.runShopRefreshes = 0;
        this._runShopOpenedRound = -1;
        if (window.showToast) showToast(round === ((CONFIG.gameplay || {}).runShopFirstOfferRound || 3)
            ? '商人到访：首访援助已备好'
            : '商人到访：本回合秘摊开放');
    },

    sys_updateRunShopScheduleForRound() {
        const cfg = CONFIG.gameplay || {};
        const round = this.round || 1;
        if (cfg.runShopAlwaysAvailable !== false && round >= 1) {
            if (this.runShopLastArrivalRound !== round) {
                Object.assign(this, roundEconomy());
                this.runShopLastArrivalRound = round;
                this._runShopOpenedRound = -1;
                this.runShopInventory = generateStageShopInventory(this);
                this._runShopInventoryGeneratedForRound = round;
            }
            this.runShopNextOfferRound = null;
            this.runShopActiveUntilRound = round;
            return;
        }
        const firstRound = cfg.runShopFirstOfferRound || 3;
        if ((this.campaignMode === 'campaign_100f' || this.campaignMode === 'endless_101+')
            && round >= 8 && round % 10 === 8 && !this.sys_isRunShopActive()
            && this.runShopLastArrivalRound !== round) {
            this.sys_activateRunShopVisit(round);
            return;
        }

        if (!this.runShopNextOfferRound && !this.runShopActiveUntilRound && !this.runShopLastArrivalRound) {
            if (round <= firstRound) {
                this.runShopNextOfferRound = firstRound;
                this.runShopScheduleStartRound = 1;
                this.runShopScheduleGap = Math.max(1, firstRound - 1);
            } else {
                this.sys_activateRunShopVisit(round);
                return;
            }
        }

        if (this.runShopActiveUntilRound && round > this.runShopActiveUntilRound) {
            this.runShopActiveUntilRound = 0;
            this.runShopInventory = [];
            this._runShopInventoryGeneratedForRound = 0;
            if (!this.runShopNextOfferRound || this.runShopNextOfferRound <= round) {
                this.sys_rollNextRunShopRound(round);
            }
        }

        if (!this.runShopActiveUntilRound && this.runShopNextOfferRound && round >= this.runShopNextOfferRound) {
            this.sys_activateRunShopVisit(round);
        }
    },

    sys_isRunShopActive() {
        const round = this.round || 1;
        if (CONFIG.gameplay?.runShopAlwaysAvailable !== false && round >= 1) return true;
        return !!(this.runShopActiveUntilRound && round <= this.runShopActiveUntilRound);
    },

    sys_getRunShopScheduleState() {
        const cfg = CONFIG.gameplay || {};
        const round = this.round || 1;
        if (cfg.runShopAlwaysAvailable !== false && round >= 1) {
            return { hidden: false, isActive: true, round, remainingRounds: 1, activeUntilRound: round, progress: 1 };
        }
        const duration = Math.max(1, cfg.runShopVisitDurationRounds || 2);
        if (this.sys_isRunShopActive()) {
            const remaining = Math.max(1, this.runShopActiveUntilRound - round + 1);
            return {
                hidden: false,
                isActive: true,
                round,
                remainingRounds: remaining,
                activeUntilRound: this.runShopActiveUntilRound,
                progress: Math.max(0, Math.min(1, remaining / duration)),
            };
        }

        const nextRound = this.runShopNextOfferRound || cfg.runShopFirstOfferRound || 3;
        if (!nextRound) return { hidden: true };
        const startRound = this.runShopScheduleStartRound || 1;
        const total = Math.max(1, nextRound - startRound);
        const elapsed = Math.max(0, round - startRound);
        return {
            hidden: false,
            isActive: false,
            round,
            nextRound,
            roundsUntilArrival: Math.max(0, nextRound - round),
            progress: Math.max(0, Math.min(1, elapsed / total)),
        };
    },

    /**
     * @method sys_maybeOfferRunShopBeforeRoundStart
     * @description Updates scheduled merchant visits before the round banner; the bottom status UI opens the shop.
     */
    /**
     * @method combat_clearSlowMotion
     * @description [v12.0] 强制清理慢动作与爆发采样状态（切换阶段/开新局/跳过演出时防残留）
     */
    combat_clearSlowMotion() {
        this.slowMotionTimer = 0;
        this.isSlowMotion = false;
        this._slowMotionLabel = '';
        this._lastDamageContext = null;
        if (Array.isArray(this._burstDamageSamples)) this._burstDamageSamples.length = 0;
        if (Number.isFinite(this.baseTimeScale)) this.timeScale = this.baseTimeScale;
    },

    /**
     * @method combat_triggerBigDamageSlowMo
     * @description [v10.1/v12.0] 触发「大额伤害 / 首领破绽击破」子弹时间慢动作特效：
     *   - 严格接入 CONFIG.balance.v12Funnel.slowMotion 与 evaluateSlowMotionGate：
     *     1) 单次实际伤害 >= Math.max(12, Math.round(roundBaseHp * 0.65))（1–5 滴血严禁触发）；
     *     2) 被击中目标有效血量 maxHp >= 10（低血杂兵不触发普通伤害慢动作）；
     *     3) 两次慢动作冷却间隔 >= 2.2s（2200ms）；
     *     4) 首领破绽击破（attrType === 'break' / options.isBossBreak）可豁免普通伤害与血量门槛，仍受冷却保护。
     * @returns {boolean} 是否成功触发慢动作
     */
    combat_triggerBigDamageSlowMo(burstDamage = 0, attrType = 'damage', customLabel = null, options = null) {
        if (this.suppressCombatEffects || this.isShowcaseSandbox || this.trainingGround?.active) return false;
        if (this.phase && this.phase !== 'combat') return false;

        const opts = options && typeof options === 'object' ? options : {};
        const smCfg = CONFIG?.balance?.v12Funnel?.slowMotion || CONFIG?.mechanics?.slow_motion || {};
        const now = Number.isFinite(opts.now)
            ? opts.now
            : (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const cooldownMs = Math.max(2200, Number(smCfg.cooldownMs ?? 2200));
        const hasPriorSlowMo = Number.isFinite(this._lastBigSlowMoAt) && this._lastBigSlowMoAt > 0;

        const refineFormationBypass = opts.refineFormationBypass === true;

        // 1. 严格冷却门槛：两次慢动作间隔 >= 2.2s（Ver 13.1 精炼成阵/Ⅲ阶高光独立放行，不占普通冷却）
        if (!opts.bypassCooldown && !refineFormationBypass && hasPriorSlowMo && (now - this._lastBigSlowMoAt) < cooldownMs) {
            return false;
        }

        const isBreakOrSpecial = attrType === 'break' || !!opts.isBossBreak || !!opts.isBreakOrSpecial;
        const freshCtx = (this._lastDamageContext && Math.abs(now - (this._lastDamageContext.at || 0)) <= 60)
            ? this._lastDamageContext
            : null;
        const target = opts.target || freshCtx?.target || null;
        let targetMaxHp = Number.isFinite(opts.targetMaxHp)
            ? opts.targetMaxHp
            : (Number.isFinite(target?.maxHp)
                ? target.maxHp
                : (Number.isFinite(freshCtx?.targetMaxHp) ? freshCtx.targetMaxHp : null));

        if (targetMaxHp === null && !isBreakOrSpecial && Array.isArray(this.enemies) && this.enemies.length > 0) {
            const activeList = this.enemies.filter(e => e && e.active && Number(e.maxHp) > 0);
            if (activeList.length > 0) {
                targetMaxHp = activeList.reduce((maxHp, e) => Math.max(maxHp, Number(e.maxHp) || 0), 0);
            }
        }

        const singleHitDamage = Number.isFinite(opts.singleHitDamage)
            ? opts.singleHitDamage
            : (Number.isFinite(freshCtx?.singleHitDamage) ? freshCtx.singleHitDamage : (Number(burstDamage) || 0));

        const gate = evaluateSlowMotionGate({
            damage: singleHitDamage,
            burstDamage: Number(burstDamage) || singleHitDamage,
            targetMaxHp,
            round: this.round || 1,
            now,
            lastSlowMoAt: hasPriorSlowMo ? this._lastBigSlowMoAt : (now - cooldownMs),
            isBreakOrSpecial,
            isBurstWindow: false,
            refineFormationBypass,
            configOverride: smCfg,
        });
        this.slowMotionThreshold = gate.minDamageThreshold;
        if (!gate.allowed) {
            return false;
        }

        if (!refineFormationBypass) {
            this._lastBigSlowMoAt = now;
        }
        const frames = Math.max(6, Math.round(Number(smCfg.durationFrames) || 18)); // ~300ms 真实帧
        const targetScale = Math.max(0.1, Math.min(0.5, Number(smCfg.timeScale) || 0.22));
        this._slowMotionTargetScale = targetScale;
        this.slowMotionTimer = Math.max(this.slowMotionTimer || 0, frames);
        this.timeScale = Math.min(this.timeScale || 1, targetScale);
        this.isSlowMotion = true;
        const displayDmg = Math.max(singleHitDamage, Number(burstDamage) || 0);
        this._slowMotionLabel = customLabel || `⚡ 重击爆发 · ${Math.ceil(displayDmg)}`;
        if (typeof this.triggerScreenShake === 'function') {
            this.triggerScreenShake(Math.min(14, 7 + Math.floor(displayDmg / 25)));
        }
        try {
            if (audio && typeof audio.playTone === 'function') {
                audio.playTone(115, 'sine', 0.16, 0.18);
            }
        } catch { /* ignore */ }
        return true;
    },

    sys_maybeOfferRunShopBeforeRoundStart() {
        this.sys_updateRunShopScheduleForRound();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        return false;
    },

    /**
     * @method sys_getUpcomingBossIntel
     * @description [v9.1] 返回当前章节、回合与下一个首领及其破绽情报，供移动端顶部情报条与工坊调度复用。
     */
    sys_getUpcomingBossIntel() {
        const round = Math.max(1, Number(this.round) || 1);
        const chapter = Math.floor((round - 1) / 5) + 1;
        const preview = getBossPreviewInfo(this, ENEMY_CURVE_CONFIG, CONFIG?.balance?.bossRounds);
        const bossId = preview?.bossId || predictBossIdFromHistory(this.bossHistory, (this._bossSpawnCount || 0) >= 4, ENEMY_CURVE_CONFIG) || 'ignis';
        const bossCfg = CONFIG?.balance?.bossConfigs?.[bossId] || null;
        const bossName = getBossShortName(bossId, CONFIG?.balance?.bossConfigs, BOSS_DB) || bossId;
        const rawVuln = bossCfg?.vulnerability || {};
        const vulnAttrs = Array.isArray(rawVuln.attrs) && rawVuln.attrs.length > 0
            ? rawVuln.attrs
            : (Array.isArray(rawVuln.rotationAttrs?.[0]) ? rawVuln.rotationAttrs[0] : ['pierce', 'pyro']);
        const attrDisplay = CONFIG?.ui?.attributeDisplay || {};
        const vulnLabel = vulnAttrs.map(attr => attrDisplay[attr]?.name || attr).join('/');
        const roundsUntilBoss = preview?.activeBoss ? 0
            : (Number.isFinite(preview?.turnsUntil) ? Math.max(0, preview.turnsUntil) : Math.max(0, chapter * 5 - round));
        // [Ver 17.0 B3] 目标回合数统一走 SSOT（见 resolveRunTargetRounds）
        const targetRounds = resolveRunTargetRounds(this, null);
        return {
            round,
            chapter,
            targetRounds,
            bossId,
            bossName,
            roundsUntilBoss,
            isBossActive: !!preview?.activeBoss,
            vulnAttrs,
            vulnLabel,
            vulnTag: rawVuln.label || '',
        };
    },

    /**
     * @method sys_pickCounterRuneForBoss
     * @description [v9.1] 按当前章节首领破绽属性筛选 1 枚克制符文。
     */
    sys_pickCounterRuneForBoss(intel = null) {
        const info = intel || this.sys_getUpcomingBossIntel();
        const attrs = Array.isArray(info?.vulnAttrs) ? info.vulnAttrs : [];
        const all = (RUNE_DB || []).filter(r => r && r.id);
        const matched = all.filter(r => attrs.includes(r.element) && r.rarity !== 'legendary');
        const pool = matched.length > 0 ? matched : all.filter(r => r.rarity === 'common' || r.rarity === 'rare');
        const safePool = pool.length > 0 ? pool : all;
        if (!safePool.length) return null;
        // 同一回合内按回合数确定性挑选，避免重复打开界面时跳变
        const idx = ((info?.round || 1) + (this._runLifecycleEpoch || 0)) % safePool.length;
        return safePool[idx];
    },

    /**
     * @method sys_grantCounterRuneForUpcomingBoss
     * @description [v9.1] 发放克制当前章节首领破绽的符文，并优先自动装入炼金盘空格使其即刻生效。
     */
    sys_grantCounterRuneForUpcomingBoss(preferredRune = null) {
        const intel = this.sys_getUpcomingBossIntel();
        const runeDef = preferredRune || this.sys_pickCounterRuneForBoss(intel);
        if (!runeDef) return { runeDef: null, autoEquipped: false, intel };
        const runeObj = { id: runeDef.id, level: 1 };
        let autoEquipped = false;
        if (Array.isArray(this.runeGrid)) {
            const emptyIdx = this.runeGrid.findIndex(slot => !slot);
            if (emptyIdx >= 0) {
                this.runeGrid[emptyIdx] = runeObj;
                autoEquipped = true;
            }
        }
        if (!autoEquipped) {
            if (!Array.isArray(this.runeInventory)) this.runeInventory = [];
            this.runeInventory.push(runeObj);
        }
        if (typeof this.ui_updateRuneGrid === 'function') this.ui_updateRuneGrid();
        if (typeof this._ui_updateRuneInventoryDisplay === 'function') this._ui_updateRuneInventoryDisplay();
        if (typeof this.combat_recomputeActiveSkills === 'function') this.combat_recomputeActiveSkills();
        return { runeDef, autoEquipped, intel };
    },

    sys_getStandaloneAmmoFusionContext() {
        return getAmmoFusionContext(this, { standalone: true });
    },

    sys_openStandaloneAmmoFusion(options = {}) {
        return openAmmoFusion(this, null, { ...options, standalone: true });
    },

    /**
     * @method sys_checkGrantFirstRefineTicket
     * @description [Ver 13.1] R3 战斗结算通过时发放免费首炼券（100% 免费精炼 1 枚超凡Ⅰ阶弹，每局仅 1 次）。
     */
    sys_checkGrantFirstRefineTicket(completedRound = null) {
        if (isCampaign100fMode(this)) return false;
        if (this.gameOver || this._runStateRestoreActive || this._firstRefineTicketGranted) return false;
        const passedR3 = Number.isFinite(completedRound)
            ? completedRound >= 3
            : (Number(this.round) || 1) >= 4;
        if (!passedR3) return false;
        this.firstRefineTicket = true;
        this._firstRefineTicketGranted = true;
        try {
            showToast('✨ 获得首炼券！可免费 100% 精炼 1 枚超凡Ⅰ阶弹');
        } catch { /* headless env */ }
        return true;
    },

    /**
     * @method sys_startRoundStartResolver
     * @description 在回合开始前统一结算遗物/精华，再决定是否进入选择阶段。
     */
    sys_startRoundStartResolver() {

        // @section:resolver_preflight - 重入守卫与队列清理
        if (this._roundStartResolverActive) return false;
        if (this._roundStartResolverCurrentRewardId && this._relicOverlaySession?.active) return false;
        if (this.round === 1 && this.starterLoadoutChosen === false
            && this.workshop_chooseStarter?.(() => this.sys_startRoundStartResolver())) return true;
        // [Ver 13.1] R3 战斗结算通过进入 R4 时发放首炼券并立即落盘
        const guide = this.onboardingRun;
        if (guide && guide.runId === this._runId && this.round >= 2 && !guide.r2RelicEnqueued) {
            // A skip during R1 must not lose the deferred starting relic.
            this.sys_queueRoundStartReward({
                id: this._runId + ':run_start', type: 'relic', source: 'run_start', round: this.round,
                ...(guide.active ? { choiceLimit: 3 } : {}),
            });
            guide.r2RelicEnqueued = true;
            this.sys_saveRunState?.();
        }
        if (guide?.active && this.round === 3 && !guide.r3GiftGranted) {
            const id = ONBOARDING_GIFT_RUNES_BY_STARTER[this.starterLoadoutId];
            if (id) {
                guide.r3GiftGranted = true;
                guide.r3GiftRuneId = id;
                this.sys_saveRunState?.({ economyPurchase: ['onboardingRun'] });
            }
        }
        if (this.sys_checkGrantFirstRefineTicket?.()) {
            try { this.sys_saveRunState?.(); } catch { /* ignore */ }
        }
        if (!Array.isArray(this.pendingRoundStartRewards)) this.pendingRoundStartRewards = [];
        if (!(this._resolvedRoundStartRewardIds instanceof Set)) this._resolvedRoundStartRewardIds = new Set();

        while (this.pendingRoundStartRewards[0]
            && this._resolvedRoundStartRewardIds.has(this.pendingRoundStartRewards[0].id)) {
            this.pendingRoundStartRewards.shift();
        }

        // @section:resolver_terminal_route - 空队列终点与横幅
        const terminalKey = `${this._runLifecycleEpoch || 0}:${this.round || 1}`;
        if (this.pendingRoundStartRewards.length === 0) {
            if (this._roundStartTerminalKey === terminalKey) return false;
            this._roundStartResolverActive = false;
            this._roundStartResolverCurrentRewardId = null;
            this._roundStartResolverTotalCount = 0;
            eventBus.emit(EVENT_TYPES.ROUND_START_RESOLUTION_FINISHED, {
                round: this.round || 1,
                pendingCount: 0,
                totalCount: 0,
                resolvedCount: 0,
            });
            if (this.sys_maybeOfferRunShopBeforeRoundStart()) return true;
            const workshopResult = typeof this.workshop_handleSafeBoundary === 'function'
                ? this.workshop_handleSafeBoundary() : false;
            // The waiting pack owns this route while the draft needs a writable checkpoint.
            if (workshopResult === 'potion-deferred') return false;
            if (workshopResult) {
                this._roundStartTerminalKey = terminalKey;
                this._roundStartCheckpointReady = false;
                return true;
            }
            // [v9.1] 普通局 R2+ 回合整备：耦合【钉板研磨 / 原生子弹合成 / 首领破绽符文】三选一
            if (!this._isTutorialRun
                && !this.gameOver
                && (this.round || 1) >= 2
                && this._lastNormalDispatchRound !== this.round
                && typeof this.ui_showNormalWorkshopDispatch === 'function') {
                const shown = this.ui_showNormalWorkshopDispatch(terminalKey);
                if (shown) return true;
            }
            // [v13.0] 仅在首次充能觉醒后，每回合开局稳定补给 +1 SP；R1 觉醒前保持零技能/0 SP 起手
            const roundNow = this.round || 1;
            if (this.firstSkillChargeUnlocked && this._lastSpGrantRound !== roundNow) {
                this._lastSpGrantRound = roundNow;
                const spCap = relicSkillCap(this, isCampaign100fMode(this)
                    ? 3 + getCampaignModifier(this, 'sp_capacity')
                    : CONFIG?.gameplay?.maxSkillPoints || 3);
                this.skillPoints = Math.min(spCap, (this.skillPoints || 0) + 1);
            }
            if (typeof this.combat_recomputeActiveSkills === 'function') {
                this.combat_recomputeActiveSkills({ allowEditorPopup: false });
            }
            if (typeof this.ui_updateChapterIntel === 'function') this.ui_updateChapterIntel();
            const bannerStarted = this.sys_showRoundStartBanner({
                flowId: terminalKey,
                retryOwner: () => this.sys_startRoundStartResolver(),
            });
            if (bannerStarted) {
                this._roundStartTerminalKey = terminalKey;
                this._roundStartCheckpointReady = false;
            }
            return bannerStarted;
        }

        if (!this._roundStartResolverTotalCount
            || this._roundStartResolverTotalCount < this.pendingRoundStartRewards.length) {
            this._roundStartResolverTotalCount = this.pendingRoundStartRewards.length;
        }

        // @section:resolver_reward_identity - 奖励身份与进度上下文
        const reward = this.pendingRoundStartRewards[0];
        if (!reward.id) {
            if (!Number.isInteger(this._roundStartRewardSequence)) this._roundStartRewardSequence = 0;
            reward.id = `run-${this._runLifecycleEpoch || 0}-round-${reward.round || this.round || 1}-reward-${++this._roundStartRewardSequence}`;
        }
        const rewardType = reward.type === 'essence' ? 'marble_pack' : reward.type;
        const totalRewards = this._roundStartResolverTotalCount || this.pendingRoundStartRewards.length;
        const currentRewardIndex = Math.max(1, totalRewards - this.pendingRoundStartRewards.length + 1);

        this.selectionMode = 'standard';
        this.fateMomentContext = null;
        if ((rewardType === 'chaos_essence' || rewardType === 'pure_essence') && this.phase !== 'selection') {
            const earlyGrid = document.getElementById('marble-selection-grid');
            if (earlyGrid) {
                earlyGrid.style.cssText = '';
                earlyGrid.innerHTML = '';
            }
            this.phase_switchPhase('selection');
        }

        // @section:resolver_atomic_commit - 生命周期守卫与原子消费
        this._roundStartResolverActive = true;
        this._roundStartResolverCurrentRewardId = reward.id;
        this._roundStartTerminalKey = null;
        const lifecycleToken = this.sys_captureLifecycleToken();
        const isCurrent = () => this.sys_isLifecycleTokenCurrent(lifecycleToken)
            && this._roundStartResolverCurrentRewardId === reward.id
            && !this._resolvedRoundStartRewardIds.has(reward.id);
        const finishReward = () => {
            if (!isCurrent() || !this.sys_completeRoundStartReward(reward.id)) return false;
            this._roundStartResolverActive = false;
            eventBus.emit(EVENT_TYPES.ROUND_START_RESOLUTION_FINISHED, {
                round: this.round || 1,
                pendingCount: this.pendingRoundStartRewards.length,
                totalCount: totalRewards,
                resolvedCount: currentRewardIndex,
                currentRewardType: rewardType,
                rewardId: reward.id,
            });
            return true;
        };

        eventBus.emit(EVENT_TYPES.ROUND_START_RESOLUTION_STARTED, {
            round: this.round || 1,
            pendingCount: this.pendingRoundStartRewards.length,
            totalCount: totalRewards,
            rewardId: reward.id,
        });

        const rewardLabel = rewardType === 'relic' ? '遗物线索'
            : rewardType === 'boss_marble_pack_choice' ? '首领稀有弹珠包(三选一)'
                : rewardType === 'marble_pack' ? '待研磨的弹珠'
                    : rewardType === 'run_resource_pack' ? '局内资源包'
                        : rewardType === 'pure_essence' ? '纯净精华' : '混沌精华';
        if (totalRewards > 1) showToast(`回合奖励 ${currentRewardIndex}/${totalRewards}：${rewardLabel}`);

        // @section:resolver_reward_animation - 奖励动画与延迟续接
        const deactivateFieldLoot = () => {
            const item = (this.fieldLootItems || []).find(entry => entry.id === reward.lootItemId);
            if (item) item.active = false;
        };
        const playRewardAnimation = (callback) => {
            if (reward.dropX !== undefined && reward.dropY !== undefined) deactivateFieldLoot();
            if (typeof this.ui_playLootToCardAnimation !== 'function') return callback();
            const x = reward.dropX !== undefined ? reward.dropX : (this.width || 400) / 2;
            const y = reward.dropY !== undefined ? reward.dropY : Math.max(90, (this.height || 700) * 0.34);
            const animationPhase = this.phase;
            const cancelRewardContinuation = () => {
                if (this._roundStartResolverCurrentRewardId !== reward.id
                    || this._resolvedRoundStartRewardIds.has(reward.id)) return false;
                this._roundStartResolverActive = false;
                this._roundStartResolverCurrentRewardId = null;
                return true;
            };
            const continueAfterAnimation = () => {
                if (!isCurrent()) return false;
                if (typeof this.sys_runOrDeferLifecycleContinuation === 'function') {
                    return this.sys_runOrDeferLifecycleContinuation(
                        `round-reward:${reward.id}:animation`,
                        callback,
                        {
                            token: lifecycleToken,
                            expectedPhase: animationPhase,
                            onCancel: cancelRewardContinuation,
                        }
                    );
                }
                if (this.phase !== animationPhase) return cancelRewardContinuation();
                return callback();
            };
            return this.ui_playLootToCardAnimation(x, y, rewardType, continueAfterAnimation, reward);
        };

        // @section:resolver_reward_routes - 各奖励类型提交路由
        if (rewardType === 'relic') {
            const showRelic = () => {
                if (!isCurrent()) return false;
                this._roundStartResolverActive = false;
                if (typeof this.ui_showRelicSelection === 'function') {
                    const options = {
                        resumeTarget: 'round_start_resolver',
                        source: reward.source || 'unknown',
                        rewardId: reward.id,
                    };
                    if (reward.choiceLimit === 3) {
                        options.choiceLimit = 3;
                        const cached = this.relicOverlayReturnState;
                        if (cached?.rewardId !== reward.id || !cached.choiceIds?.length) {
                            // The shop accepts preselected cards through its paidChoices input.
                            options.paidChoices = drawRelicChoices(this, options).slice(0, options.choiceLimit);
                        }
                    }
                    this.ui_showRelicSelection(options);
                }
                return true;
            };
            if (reward.dropX !== undefined && reward.dropY !== undefined) {
                return playRewardAnimation(showRelic);
            }
            return showRelic();
        }

        if (rewardType === 'boss_marble_pack_choice') {
            return playRewardAnimation(() => {
                if (!isCurrent()) return false;
                if (typeof this.ui_showBossPackSelection === 'function') {
                    return this.ui_showBossPackSelection(reward);
                }
                if (!finishReward()) return false;
                return this.sys_startMarblePackGrind({ ...reward, type: 'marble_pack', packId: 'mixed', rewardId: `${reward.id}:fallback` });
            });
        }

        if (rewardType === 'marble_pack') {
            return playRewardAnimation(() => {
                if (!finishReward()) return false;
                this._roundStartResolverTotalCount = 0;
                return this.sys_startMarblePackGrind({ ...reward, rewardId: reward.id });
            });
        }

        if (rewardType === 'run_resource_pack') {
            return playRewardAnimation(() => {
                if (!finishReward()) return false;
                this.sys_grantRunResourcePack(reward);
                return this.sys_startRoundStartResolver();
            });
        }

        if (rewardType === 'chaos_essence' || rewardType === 'pure_essence') {
            return playRewardAnimation(() => {
                if (!finishReward()) return false;
                this.pendingSelectionMode = {
                    mode: rewardType,
                    requiredCount: rewardType === 'pure_essence' ? 1 : (CONFIG.gameplay.selectionReq || 3),
                    sourceRewardType: rewardType,
                    source: reward.source || 'unknown',
                    round: reward.round || this.round || 1,
                    enemyType: reward.enemyType || null,
                };
                this.fateMomentContext = { active: true, ...this.pendingSelectionMode, type: rewardType };
                if (Array.isArray(this._lastFiredAmmoSnapshot) && this._lastFiredAmmoSnapshot.length > 0) {
                    this._chargedAmmoQueue = workshopCloneRecipes(this._lastFiredAmmoSnapshot.filter(r => !r._isMirrorPhantom)).map(recipe => ({
                        ...recipe,
                        finalHits: 0,
                        multicast: recipe.multicast || 0,
                    }));
                } else if (Array.isArray(this.marbleQueue) && this.marbleQueue.length > 0) {
                    this._chargedAmmoQueue = this.marbleQueue.map(marbleDef => {
                        const collected = Array.isArray(marbleDef.collected) ? marbleDef.collected : [];
                        const recipe = this.calc_compileCollectionToRecipe(marbleDef, collected, (marbleDef.multicast || 0) > 0);
                        return { ...recipe, finalHits: 0, multicast: marbleDef.multicast || 0, _marbleType: marbleDef.type };
                    });
                } else {
                    this._chargedAmmoQueue = null;
                }
                this._roundStartResolverTotalCount = 0;
                const progressPrefix = totalRewards > 1 ? `(${currentRewardIndex}/${totalRewards}) ` : '';
                showToast(progressPrefix + (rewardType === 'pure_essence' ? '🕊️ 命运时刻：纯净精华' : '🎡 命运时刻：混沌精华'));
                this._roundStartCheckpointReady = false;
                this.sys_initSelectionPhase();
                return true;
            });
        }

        if (finishReward()) return this.sys_startRoundStartResolver();
        return false;
    },

    /**
     * @method sys_continueRoundStartResolver
     * @description 遗物选择关闭后继续处理剩余的下一回合开始奖励。
     */
    sys_continueRoundStartResolver(rewardId = null) {
        if (this._roundStartResolverActive) return false;
        const currentRewardId = rewardId || this._roundStartResolverCurrentRewardId;
        if (currentRewardId) {
            if (!this.sys_completeRoundStartReward(currentRewardId)) return false;
            this._roundStartResolverActive = false;
            eventBus.emit(EVENT_TYPES.ROUND_START_RESOLUTION_FINISHED, {
                round: this.round || 1,
                pendingCount: (this.pendingRoundStartRewards || []).length,
                rewardId: currentRewardId,
            });
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        }
        return this.sys_startRoundStartResolver();
    },

    /**
     * @method sys_showRoundStartBanner
     * @description 无弹珠包研磨入口时，在直接进入战斗前显示「第 X 回合开始」大字提示（约 2.2 秒），
     * 同时触发左侧子弹属性面板充能特效。特效等级接入 CONFIG.performance 三档预算。
     * 横幅结束后直接进入战斗阶段（跳过研磨）。
     * 有弹珠包时由 sys_startMarblePackGrind 直接调用 phase_startGatheringPhase。
     * @perf-impact: CSS keyframe 动画（无 Canvas 开销），low 档降级为简单淡入
     */
    sys_showRoundStartBanner() {
        const options = arguments[0] || {};
        if (this.workshopState?.active
            && ['choice', 'ready', 'launched', 'settled'].includes(this.workshopState.status)) {
            if (typeof this.workshop_renderHud === 'function') this.workshop_renderHud();
            return false;
        }
        const enterCombat = options.enterCombat !== false;
        const protectCombat = options.protectCombat !== false && enterCombat;
        const round = this.round || 1;
        const flowId = String(options.flowId || `round-banner:${this._runLifecycleEpoch || 0}:${round}:${enterCombat ? 'combat' : 'display'}`);
        if (this._roundStartBannerFlowKey === flowId) return false;
        const banner = document.getElementById('round-start-banner');
        const bannerText = document.getElementById('round-start-banner-text');
        const threatEl = document.getElementById('round-start-threat');
        const threatKickerEl = document.getElementById('round-start-threat-kicker');
        const threatLabelEl = document.getElementById('round-start-threat-label');
        const threatMetaEl = document.getElementById('round-start-threat-meta');
        const threatIconEl = document.getElementById('round-start-threat-icon');
        const bossThreat = _getRoundStartBossThreat(this);
        const isBossRound = (bossThreat?.stateClass === 'is-now')
            || !!this._pendingBossSpawn
            || (Array.isArray(this.enemies) && this.enemies.some(e => e && e.active && e.type === 'boss'));
        const defaultDurationMs = isBossRound ? 900 : 750;
        const durationMs = options.durationMs != null
            ? Math.max(300, Number(options.durationMs) || defaultDurationMs)
            : defaultDurationMs;

        if (enterCombat && typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt('enter_combat')) {
            if (typeof this.sys_deferPotionBlockedContinuation === 'function') {
                const retryOwner = typeof options.retryOwner === 'function'
                    ? options.retryOwner
                    : () => this.sys_showRoundStartBanner(options);
                this.sys_deferPotionBlockedContinuation(
                    `round-banner-blocked:${flowId}`,
                    retryOwner,
                    { expectedPhase: this.phase }
                );
            }
            return false;
        }
        this._roundStartBannerFlowKey = flowId;

        // [BUGFIX] 切换到 combat 阶段前，显式重置敌人回合状态。
        // 根因：phase_switchPhase('combat') 会让主循环 sys_loop 立即开始执行
        // phase_combat_update()；若 isEnemyTurn/enemyWaveActive 未清零，
        // combat_update 中的 playerTurnFinished 条件（弹药为空）在横幅期间仍然
        // 满足，会再次调用 phase_enemy_startLogic()，导致敌人在回合开始时
        // 重复行动（与上一回合结束时的行动重复）。
        // [BUGFIX 2] 设置横幅保护标志，阻止 phase_combat_update 在横幅期间触发敌人行动。
        // 该标志在 setTimeout 回调结束、phase_startCombatPhase() 调用前清除。
        if (protectCombat) {
            this._roundStartBannerActive = true;
            this.isEnemyTurn = false;
            this.enemyWaveActive = false;
            this.enemyTurnTimer = 0;
            this._runeClaimPending = false;
        }

        // 切换到 combat 阶段作为横幅背景，避免残留 selection 界面。
        // Round-start banner is only a transition into the next combat phase when no essence is active.
        // Do not rebuild ammoQueue here from stale fired snapshots or marbleQueue.
        if (enterCombat && this.phase !== 'combat') {
            this.phase_switchPhase('combat');
        }

        // 更新文本
        if (bannerText) bannerText.textContent = `第 ${round} 回合`;
        if (threatEl) {
            threatEl.classList.remove('is-hidden', 'is-known', 'is-unknown', 'is-now', 'is-soon', 'is-countdown');
            if (bossThreat) {
                threatEl.classList.add(bossThreat.known ? 'is-known' : 'is-unknown', bossThreat.stateClass);
                threatEl.title = bossThreat.title;
                threatEl.setAttribute('aria-label', bossThreat.title);
            } else {
                threatEl.classList.add('is-hidden');
                threatEl.title = '';
                threatEl.removeAttribute('aria-label');
            }
        }
        if (threatKickerEl) threatKickerEl.textContent = bossThreat?.kicker || '';
        if (threatLabelEl) threatLabelEl.textContent = bossThreat?.label || '';
        if (threatMetaEl) threatMetaEl.textContent = bossThreat?.meta || '';
        if (threatIconEl) {
            threatIconEl.classList.toggle('is-silhouette', !!bossThreat && !bossThreat.known);
            if (bossThreat?.iconSrc) {
                threatIconEl.style.setProperty('--boss-preview-icon', `url("${bossThreat.iconSrc}")`);
            } else {
                threatIconEl.style.removeProperty('--boss-preview-icon');
            }
        }

        // 根据性能档位选择特效级别
        const perfLevel = this.perfQualityLevel || 'high';
        const perfBudget = CONFIG.performance[perfLevel] || CONFIG.performance.high;
        const useGlow = perfBudget.roundStartBannerGlow !== false; // low 档为 false

        // 显示横幅
        if (banner) {
            banner.classList.remove('round-banner-hide');
            banner.classList.add('round-banner-show');
            banner.classList.toggle('round-banner-has-threat', !!bossThreat);
            if (useGlow) {
                banner.classList.add('round-banner-glow');
            } else {
                banner.classList.remove('round-banner-glow');
            }
        }

        // 触发左侧面板充能特效
        const leftSidebar = document.getElementById('pc-left-sidebar');
        if (leftSidebar) {
            leftSidebar.classList.remove('ammo-panel-charging');
            // 强制重排以重新触发动画
            void leftSidebar.offsetWidth;
            if (useGlow) {
                leftSidebar.classList.add('ammo-panel-charging');
            } else {
                leftSidebar.classList.add('ammo-panel-charging-simple');
            }
        }

        try {
            audio.playRoundBanner?.(isBossRound);
        } catch { /* ignore */ }

        const startedAt = Date.now();
        let bannerSettled = false;
        let earlySkipHandler = null;

        const cleanupBanner = () => {
            if (earlySkipHandler && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
                document.removeEventListener('pointerdown', earlySkipHandler, true);
                earlySkipHandler = null;
            }
            if (banner) {
                banner.classList.remove('round-banner-show', 'round-banner-glow');
                banner.classList.remove('round-banner-has-threat');
                banner.classList.add('round-banner-hide');
            }
            if (leftSidebar) {
                leftSidebar.classList.remove('ammo-panel-charging', 'ammo-panel-charging-simple');
            }
            if (protectCombat) this._roundStartBannerActive = false;
        };
        const cancelBanner = () => {
            bannerSettled = true;
            cleanupBanner();
            if (this._roundStartBannerFlowKey === flowId) this._roundStartBannerFlowKey = null;
            if (this._roundStartTerminalKey === flowId) this._roundStartTerminalKey = null;
        };

        // 横幅结束后隐藏；默认路径直接进入战斗阶段（无精华时跳过研磨）
        const finishBanner = () => {
            cleanupBanner();
            // Normal round start goes to combat; essence-triggered grinding is handled by ui_confirmSelection.
            // [BUGFIX 2] 横幅结束，清除保护标志，再进入战斗阶段
            if (typeof options.onComplete === 'function') {
                options.onComplete();
            } else if (enterCombat) {
                this.phase_startCombatPhase();
            }
        };
        const lifecycleToken = typeof this.sys_captureLifecycleToken === 'function'
            ? this.sys_captureLifecycleToken()
            : null;
        const expectedPhase = enterCombat ? 'combat' : this.phase;
        const runFinishBanner = () => {
            if (bannerSettled) return null;
            bannerSettled = true;
            if (typeof this.sys_runOrDeferLifecycleContinuation === 'function') {
                const result = this.sys_runOrDeferLifecycleContinuation(
                    `round-banner:${flowId}`,
                    finishBanner,
                    {
                        token: lifecycleToken,
                        expectedPhase,
                        onCancel: cancelBanner,
                    }
                );
                if (result === 'deferred') cleanupBanner();
                return result;
            }
            return finishBanner();
        };

        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            earlySkipHandler = () => {
                if (bannerSettled) return;
                if (Date.now() - startedAt < 120) return;
                runFinishBanner();
            };
            document.addEventListener('pointerdown', earlySkipHandler, true);
        }
        if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
            this.sys_scheduleLifecycleTimeout(runFinishBanner, durationMs, {
                token: lifecycleToken,
                onCancel: cancelBanner,
            });
        } else {
            setTimeout(runFinishBanner, durationMs);
        }
        return true;
    },

    /**
     * @method sys_toggleMarbleSelection
     * @description 切换指定索引弹珠的选中状态（最多 3 个）。
     * @param {number} idx - 弹珠在 marblesPool 中的索引。
     * @param {HTMLElement} cardEl - 弹珠对应的 UI 元素。
     */
    sys_toggleMarbleSelection(idx, cardEl) {
        const required = Math.max(1, this.selectionRequiredCount || CONFIG.gameplay.selectionReq || 3);
        if (this.selectedMarbles.includes(idx)) {
            const marble = this.marblesPool?.[idx];
            if (marble && Array.isArray(marble.runeSlots) && marble.runeSlots.length > 0) {
                showToast('已融合符文的弹珠在本次充能中不能取消');
                return;
            }
            this.selectedMarbles = this.selectedMarbles.filter(i => i !== idx);
            if (cardEl) cardEl.classList.remove('selected');
            if (this.selectionInjectedRune && this.selectionInjectedRune.marbleIndex === idx) {
                this.selectionInjectedRune = null;
            }
        } else {
            if (required === 1) {
                const lockedSelected = (this.selectedMarbles || []).find(i => {
                    const marble = this.marblesPool?.[i];
                    return marble && Array.isArray(marble.runeSlots) && marble.runeSlots.length > 0;
                });
                if (lockedSelected !== undefined && lockedSelected !== idx) {
                    showToast('已融合符文的弹珠在本次充能中不能取消');
                    return;
                }
                document.querySelectorAll('#marble-selection-grid .select-card.selected').forEach(el => el.classList.remove('selected'));
                this.selectedMarbles = [idx];
                if (cardEl) cardEl.classList.add('selected');
                if (this.selectionInjectedRune && this.selectionInjectedRune.marbleIndex !== idx) {
                    this.selectionInjectedRune = null;
                }
            } else if (this.selectedMarbles.length < required) {
                this.selectedMarbles.push(idx);
                if (cardEl) cardEl.classList.add('selected');
            }
        }
        const count = this.selectedMarbles.length;
        const countEl = document.getElementById('selected-count');
        const confirmBtn = document.getElementById('confirm-selection-btn');
        if (countEl) countEl.innerText = count;
        if (typeof this.ui_refreshSelectionModeUI === 'function') this.ui_refreshSelectionModeUI();
        else if (confirmBtn) confirmBtn.disabled = count !== required;
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        // 通知教程系统：已选中足够弹珠
        if (count === required) eventBus.emit('tutorial:marbles_ready');
    },

    /**
     * @method sys_resetMultiplier
     * @description 重置分数乘数为 1.0。
     */
    sys_resetMultiplier() {
        this.scoreMultiplier = 1.0;
        this.ui_updateMultiplierUI(); // 内部已有 null 检查，安全
        const display = document.getElementById('multiplier-display');
        if (display) {
            display.classList.remove('opacity-100');
            display.classList.add('opacity-0');
        }
    },

    /**
     * @method sys_initRecipeHUD
     * @description 初始化配方 HUD（隐藏状态）。
     */
    sys_initRecipeHUD() {
        this.ui_renderRecipeHUD();
        const container = document.getElementById('recipe-hud-container');
        if (container) container.classList.add('hidden');
    },

    /**
     * @method sys_toggleHud
     * @description 切换 HUD 展开/折叠状态。
     */
    sys_toggleHud() {
        this.hudExpanded = !this.hudExpanded;
        this.ui_renderRecipeHUD();
    },

    /**
     * @method data_clearProjectiles
     * @description 清除所有现存的投射物和爆发队列。
     */
    data_clearProjectiles() {
        // [拖尾/特效残留修复] 清空数组前释放各自的 PixiJS GPU 资源，
        // 否则子弹拖尾、火焰波、贪婪转盘等 Sprite 会孤立残留在场上不消失。
        if (Array.isArray(this.projectiles)) {
            for (const p of this.projectiles) {
                if (!p) continue;
                if (typeof p.releasePixiResources === 'function') p.releasePixiResources();
                // [击杀清场拖尾残留修复] 本方法常在「击杀最后一个敌人」时由 combat_damageEnemy
                // 在子弹自身 update() 内部触发（见 combat_system.js activeCount===0 分支）。
                // 届时主循环仍持有该击杀子弹的局部引用，紧接着会调用它的 draw()。若只释放资源而
                // 不标记 destroyed/失活，draw() 守卫会放行并重新创建拖尾/光晕 Sprite，而该子弹已不在
                // 任何数组中 → 永久孤立残留。故此处标记销毁，令后续 draw() 早退。
                p.active = false;
                p.destroyed = true;
            }
        }
        if (Array.isArray(this.fireWaves)) {
            for (const fw of this.fireWaves) {
                if (fw && fw._pixi) { fireWave_pixiDestroy(fw._pixi); fw._pixi = null; }
            }
        }
        if (Array.isArray(this.greedyWheelEffects)) {
            for (const gw of this.greedyWheelEffects) {
                if (gw && gw._pixi) { greedyWheelEffect_pixiDestroy(gw._pixi); gw._pixi = null; }
            }
        }
        if (Array.isArray(this.doomsdayClockEffects)) {
            for (const dce of this.doomsdayClockEffects) {
                if (dce && dce._pixi) { doomsdayClock_pixiDestroy(dce._pixi); dce._pixi = null; }
            }
        }
        this.sonSwords = [];
        this.projectiles = [];
        this.burstQueue = [];
        this.spores = [];
        this.fireWaves = [];
        this.greedyWheelEffects = [];
        this.doomsdayClockEffects = [];
    },

    /**
     * @method triggerScreenShake
     * @description 触发屏幕震动。
     * @param {number} amount - 震动强度。
     */
    triggerScreenShake(amount) {
        // 取最大值，避免小震动覆盖大震动
        this.screenShake = Math.max(this.screenShake, amount);
    },

    /**
     * @method combat_triggerHitstop
     * @description 触发高伤/暴击命中顿帧（2~4 帧），独立于 slowMotionTimer，仅作用于本帧 effectiveTimeScale。
     * @param {number} [frames=3]
     * @returns {boolean}
     */
    combat_triggerHitstop(frames = 3) {
        if (this.phase !== 'combat' && this.phase !== 'training') return false;
        if (this._hitstopCooldown > 0 || this.slowMotionTimer > 0) return false;
        const clamped = Math.max(2, Math.min(4, Math.round(Number(frames) || 3)));
        this._hitstopFrames = Math.max(this._hitstopFrames || 0, clamped);
        this._hitstopTotalFrames = this._hitstopFrames;
        this._hitstopCooldown = clamped + 2;
        return true;
    },

    /**
     * @method triggerScreenShakeAdvanced
     * @description 触发高频持续屏幕震动（适用于穿透类效果）。
     *   震动幅度随持续时间线性衰减，与 screenShake 叠加。
     * @param {number} amplitude - 初始震动幅度（像素）
     * @param {number} duration  - 持续帧数
     */
    triggerScreenShakeAdvanced(amplitude, duration) {
        if (!this._shakeHighFreq || amplitude > this._shakeHighFreq.amplitude) {
            this._shakeHighFreq = { amplitude, duration, totalDuration: duration };
        }
    },

    /**
     * @method drawWindTunnelFlow
     * @description 绘制风道流速底色。
     */
    drawWindTunnelFlow(rect, isHorizontal) {
        const offset = (Date.now() / 15) % 80;
        this.ctx.save();
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        this.ctx.lineWidth = 2;
        const canvasW = this.width;
        const canvasH = this.height;
        if (isHorizontal) {
            for (let x = -80; x < canvasW + 80; x += 40) {
                this.ctx.beginPath();
                this.ctx.moveTo(x + offset, rect.y);
                this.ctx.lineTo(x + offset - 30, rect.y + rect.h);
                this.ctx.stroke();
            }
        } else {
            for (let y = -80; y < canvasH + 80; y += 40) {
                this.ctx.beginPath();
                this.ctx.moveTo(rect.x, y + offset);
                this.ctx.lineTo(rect.x + rect.w, y + offset - 30);
                this.ctx.stroke();
            }
        }
        this.ctx.restore();
    },

    /**
     * @method checkLineIntersection
     * @description 检测线段 AB 和 CD 是否相交。
     */
    checkLineIntersection(a, b, c, d) {
        const cross = (x, y, z) => (y.x - x.x) * (z.y - x.y) - (y.y - x.y) * (z.x - x.x);
        if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
            Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) {
            return false;
        }
        return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
    },

    /**
     * @method isBowtieShape
     * @description 检测四边形是否自相交（蝴蝶形/沙漏形）。
     */
    isBowtieShape(anchors) {
        if (anchors.length < 4) return false;
        const p = anchors;
        return this.checkLineIntersection(p[0], p[1], p[2], p[3]) ||
               this.checkLineIntersection(p[1], p[2], p[3], p[0]);
    },

    /**
     * @method getLineIntersectionPoint
     * @description 获取两线段的交点坐标。
     */
    getLineIntersectionPoint(a, b, c, d) {
        const denom = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
        if (Math.abs(denom) < 0.001) return null;
        const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / denom;
        return new Vec2(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y));
    },

    /**
     * @method input_getTiltOffset
     * @description 获取当前视差偏移量（用于修正鼠标点击坐标）。
     */
    input_getTiltOffset() {
        if (this.phase === 'combat') {
            const tilt = this.boardTilt.current;
            return new Vec2(tilt.x * -15, tilt.y * -10);
        }
        return new Vec2(0, 0);
    },

    /**
     * @method input_handleOrientation
     * @description 处理设备陀螺仪输入（同步驱动研磨钉盘手动倾台轨迹与全局 boardTilt）。
     */
    input_handleOrientation(e) {
        if (!this.boardTilt.enabled) return;
        if (this.isTiltingGrip || this._pegboardManualTiltActive) return;
        const rawGamma = Number(e.gamma);
        const rawBeta = Number(e.beta);
        if (!Number.isFinite(rawGamma)) return;
        // [v11.0-M1] 陀螺仪手持零点自适应校准：首次读数记录舒适持机角，后续计算相对倾角
        if (this._gyroBaselineGamma == null) {
            this._gyroBaselineGamma = Math.max(-25, Math.min(25, rawGamma));
            this._gyroBaselineBeta = Number.isFinite(rawBeta) ? rawBeta : CONFIG.gameplay.deviceTiltBaseAngle;
        }
        const maxTilt = 24;
        let x = rawGamma - this._gyroBaselineGamma;
        let y = (Number.isFinite(rawBeta) ? rawBeta : this._gyroBaselineBeta) - this._gyroBaselineBeta;
        x = Math.max(-maxTilt, Math.min(maxTilt, x));
        y = Math.max(-maxTilt, Math.min(maxTilt, y));
        const nx = Math.abs(x) < 2.2 ? 0 : x / maxTilt;
        const ny = Math.abs(y) < 3.0 ? 0 : y / maxTilt;
        if (this.phase === 'gathering' && this.workshop_setManualTiltTarget?.(nx, ny)) {
            return;
        }
        this.boardTilt.target.x = nx;
        this.boardTilt.target.y = ny;
    },

    /**
     * @method sys_syncPegboard3DTilt
     * @description [v10.3] 研磨钉盘 3D 透视倾台效果 + 底部触控/陀螺仪水平仪条同步（离开钉盘自动归零）。
     */
    sys_syncPegboard3DTilt() {
        if (typeof document === 'undefined' || !this.canvas) return;
        const container = document.getElementById('game-container');
        if (!container) return;

        let dock = document.getElementById('pegboard-tilt-dock');
        if (!dock) {
            dock = document.createElement('div');
            dock.id = 'pegboard-tilt-dock';
            dock.className = 'pf-tilt-dock';
            dock.innerHTML = `
                <button type="button" class="pf-tilt-btn" data-peg-tilt="-1" aria-label="向左倾斜钉盘">◀</button>
                <div class="pf-tilt-track" data-peg-track role="slider" aria-label="钉盘左右倾斜操控" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
                    <div class="pf-tilt-center-mark"></div>
                    <div class="pf-tilt-fill" data-peg-fill></div>
                    <div class="pf-tilt-bubble" data-peg-bubble></div>
                    <span class="pf-tilt-readout" data-peg-readout>左右滑动/倾斜钉盘 · 0°</span>
                </div>
                <button type="button" class="pf-tilt-btn" data-peg-tilt="1" aria-label="向右倾斜钉盘">▶</button>
                <button type="button" class="pf-gyro-btn" data-peg-gyro title="开启/关闭重力感应倾台">📱体感</button>
            `;
            // G3 门禁：彻底阻断事件冒泡，不误触画布发射
            const stopDockLeak = (e) => { e.stopPropagation(); };
            ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'].forEach(evt => {
                dock.addEventListener(evt, stopDockLeak, { passive: true });
            });

            const setManualTilt = (nx) => {
                const val = Math.max(-1, Math.min(1, Number(nx) || 0));
                if (!this.workshop_setManualTiltTarget?.(val, 0)) {
                    this.boardTilt.target.x = val;
                    this.boardTilt.target.y = 0;
                }
            };

            const track = dock.querySelector('[data-peg-track]');
            let pId = null;
            const updateFromClientX = (cx) => {
                const r = track.getBoundingClientRect();
                if (!r.width) return;
                const norm = ((cx - r.left) / r.width) * 2 - 1;
                this._pegboardManualTiltActive = true;
                setManualTilt(norm);
            };
            track.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                pId = e.pointerId;
                track.setPointerCapture?.(e.pointerId);
                updateFromClientX(e.clientX);
            });
            track.addEventListener('pointermove', (e) => {
                if (pId !== e.pointerId) return;
                updateFromClientX(e.clientX);
            });
            const endTrack = (e) => {
                if (pId !== null && e.pointerId !== undefined && e.pointerId !== pId) return;
                pId = null;
                this._pegboardManualTiltActive = false;
                setManualTilt(0);
            };
            track.addEventListener('pointerup', endTrack);
            track.addEventListener('pointercancel', endTrack);

            dock.querySelectorAll('[data-peg-tilt]').forEach(btn => {
                const dir = Number(btn.dataset.pegTilt) || 0;
                const down = (e) => {
                    e.preventDefault();
                    this._pegboardManualTiltActive = true;
                    btn.classList.add('is-held');
                    setManualTilt(dir);
                };
                const up = () => {
                    this._pegboardManualTiltActive = false;
                    btn.classList.remove('is-held');
                    setManualTilt(0);
                };
                btn.addEventListener('pointerdown', down);
                btn.addEventListener('pointerup', up);
                btn.addEventListener('pointerleave', up);
                btn.addEventListener('pointercancel', up);
            });

            const gyroBtn = dock.querySelector('[data-peg-gyro]');
            gyroBtn.addEventListener('click', async () => {
                if (this.boardTilt.enabled) {
                    this.boardTilt.enabled = false;
                    this._gyroBaselineGamma = null;
                    this._gyroBaselineBeta = null;
                    setManualTilt(0);
                    gyroBtn.classList.remove('is-active');
                    showToast('已关闭重力感应（可拖动底部水平仪倾台）');
                    return;
                }
                this._gyroBaselineGamma = null;
                this._gyroBaselineBeta = null;
                if (typeof this._enableGyroExplicit === 'function') {
                    await this._enableGyroExplicit();
                } else {
                    this.boardTilt.enabled = true;
                }
                if (this.boardTilt.enabled) {
                    gyroBtn.classList.add('is-active');
                    showToast('📱 陀螺仪零点已校准：左右倾斜手机即可强力操控钉盘！');
                } else {
                    showToast('未获得陀螺仪权限，请拖动底部水平仪倾台');
                }
            });

            container.appendChild(dock);
        }

        const hasBlockingModal = !!(
            document.getElementById('plinko-fusion-overlay')
            || document.getElementById('normal-workshop-dispatch-overlay')
            || document.getElementById('mobile-skill-guide-overlay')
            || document.getElementById('bullet-anatomy-overlay')
            || document.getElementById('gacha-draw-overlay')
            || document.getElementById('bullet-showcase-overlay')
            || document.getElementById('ammo-vault-overlay')
        );
        const wsStatus = this.workshopState?.status;
        const inActivePegboard = this.phase === 'gathering'
            && !hasBlockingModal
            && !this.isPaused
            && (!this.workshopState?.active || wsStatus === 'launched' || wsStatus === 'ready')
            && ((this.dropBalls && this.dropBalls.length > 0) || wsStatus === 'launched');

        if (!inActivePegboard) {
            if (dock.classList.contains('is-visible')) dock.classList.remove('is-visible');
            if (this.canvas.style.transform) this.canvas.style.transform = '';
            return;
        }

        if (!dock.classList.contains('is-visible')) dock.classList.add('is-visible');
        const gyroBtn = dock.querySelector('[data-peg-gyro]');
        if (gyroBtn) gyroBtn.classList.toggle('is-active', !!this.boardTilt.enabled);

        const tx = Math.max(-1, Math.min(1, this.boardTilt?.current?.x || 0));
        const ty = Math.max(-1, Math.min(1, this.boardTilt?.current?.y || 0));

        // 3D 透视倾斜画布（收敛至 ±7.5° 精致微倾，既有体感又不夸张甩飞）
        if (Math.abs(tx) > 0.008 || Math.abs(ty) > 0.008) {
            const rotY = (tx * 7.5).toFixed(2);
            const rotX = (-ty * 3.2).toFixed(2);
            const rotZ = (tx * 1.4).toFixed(2);
            this.canvas.style.transform = `perspective(960px) rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`;
        } else if (this.canvas.style.transform) {
            this.canvas.style.transform = '';
        }

        const bubble = dock.querySelector('[data-peg-bubble]');
        const fill = dock.querySelector('[data-peg-fill]');
        const readout = dock.querySelector('[data-peg-readout]');
        const track = dock.querySelector('[data-peg-track]');
        if (bubble && fill && readout) {
            const pct = 50 + tx * 44;
            bubble.style.left = `${pct.toFixed(1)}%`;
            track?.setAttribute('aria-valuenow', String(Math.round(tx * 100)));
            if (tx >= 0) {
                fill.style.left = '50%';
                fill.style.width = `${(tx * 44).toFixed(1)}%`;
            } else {
                fill.style.left = `${(50 + tx * 44).toFixed(1)}%`;
                fill.style.width = `${(-tx * 44).toFixed(1)}%`;
            }
            const deg = Math.round(Math.abs(tx) * 14);
            readout.textContent = deg <= 1
                ? (this.boardTilt.enabled ? '📱 体感水平 · 0°' : '左右滑/按住倾斜钉盘 · 0°')
                : (tx < 0 ? `◀ 钉盘左倾 ${deg}°` : `钉盘右倾 ${deg}° ▶`);
        }
    },

    /**
     * @method _isRuneLauncherOpen
     * @description 判断符文发射器面板当前是否处于「全屏遮罩」状态（即移动端打开浮层）。
     * 兼容两种模式：
     * - 移动端模式：面板为 .ui-overlay 全屏浮层，打开时 style.display = 'flex'，关闭时 = 'none'
     * - PC 模式：面板已被 _ui_migrateRuneLauncherToSidebar 迁入 #pc-right-sidebar 常驻显示，
     *   位于 canvas 之外的独立容器，不会遮挡 canvas，必须返回 false。
     * @returns {boolean} 发射器是否处于全屏遮罩状态
     */
    _isRuneLauncherOpen() {
        const panel = document.getElementById('phase-rune-launcher');
        if (!panel) return false;
        // [BUGFIX tsk-pc-click-block] 通过 DOM 父级直接判断 PC 迁移状态。
        // 旧实现依赖 panel.dataset.pcMigrated === 'true'，但 _ui_movePanelTo 从未写入该标记，
        // 导致 PC 模式下函数永远 fallback 到 style.display 检查。而 _ui_migrateRuneLauncherToSidebar
        // 在迁入侧边栏后会把 style.display 强制设为 'flex'（让发射器常驻），
        // 综合作用使本函数在 PC 模式下永远返回 true，连锁导致：
        //   1) input_handleInputStart/Move/End 全部提前 return —— 主屏幕点击全部被吞；
        //   2) ui_updateUI 中 `if (!launcherVisible)` 分支被跳过 —— 当前阶段的 .ui-overlay
        //      永远不会被重新激活，主屏幕显示为空。
        if (panel.closest('#pc-right-sidebar')) return false;
        // 移动端模式：面板为全屏浮层，通过 style.display 判断
        return panel.style.display !== '' && panel.style.display !== 'none';
    },

    input_getEventIdentity(e) {
        const touch = (e?.changedTouches && e.changedTouches.length > 0)
            ? e.changedTouches[0]
            : ((e?.touches && e.touches.length > 0) ? e.touches[0] : null);
        if (touch && touch.identifier !== undefined) return `touch:${touch.identifier}`;
        if (e && e.pointerId !== undefined) return `pointer:${e.pointerId}`;
        return 'mouse';
    },

    input_isMatchingActiveInteraction(e) {
        if (!this._activeInputIdentity) return true;
        return this._activeInputIdentity === this.input_getEventIdentity(e);
    },

    /**
     * Shared, idempotent end/cancel cleanup. Only the normal end path may commit
     * a shot; cancellation always drops every pointer/drag/charge transient.
     */
    input_finishActiveInteraction(pos, e, options = {}) {
        const commit = options.commit === true;
        const wasDragging = !!this.isDragging;
        const wasTiltingGrip = !!this.isTiltingGrip;
        const targetPos = this.dragCurrent || this.lastMousePos || pos;

        this.isDragging = false;
        this.dragStart = null;
        this.dragCurrent = null;
        this.isTiltingGrip = false;
        this.gripStartPos = null;
        this.isWorkshopAiming = false;
        this._activeInputIdentity = null;
        this._activeInputType = null;
        this._dismissEnemyDrawerInput = false;

        if (wasTiltingGrip && this.boardTilt && !this.workshop_setManualTiltTarget?.(0, 0)) {
            this.boardTilt.target = { x: 0, y: 0 };
        }

        if (!commit) {
            this.pendingFireVelocity = null;
            this.pendingFireOrigin = null;
            this.isChargingShot = false;
            this.chargeProgress = 0;
            return wasDragging || wasTiltingGrip;
        }

        if (wasDragging && targetPos) {
            const launcherGeometry = calcCombatLauncherGeometryToTarget(this.width, this.height, targetPos);
            const aimVector = targetPos.sub(launcherGeometry.port);
            if (aimVector.y < -20) {
                this.sys_resetMultiplier();
                this.pendingFireVelocity = aimVector.norm().mult(12);
                this.pendingFireOrigin = launcherGeometry.muzzle;
                this.isChargingShot = true;
                this.chargeProgress = 0;
                audio.playTone(800, 'sine', 0.1, 0.1);
            } else {
                this.pendingFireVelocity = null;
                this.pendingFireOrigin = null;
                this.isChargingShot = false;
                this.chargeProgress = 0;
                // [v9] 无效瞄准方向松手不再静默失败，给出明确提示（直接调用模块导入的 showToast）
                if (audio && typeof audio.playTone === 'function') audio.playTone(220, 'triangle', 0.08, 0.08);
                showToast('请将准星拖向炮口上方敌阵区域再松手', 'aim-invalid');
            }
        }
        return wasDragging || wasTiltingGrip;
    },

    input_cancelActiveInteraction(e, options = {}) {
        if (e?.cancelable && typeof e.preventDefault === 'function') e.preventDefault();
        return this.input_finishActiveInteraction(this.lastMousePos || null, e, {
            commit: false,
            reason: options.reason || 'cancel',
        });
    },

    /**
     * @method input_handleInputStart
     * @description 处理输入开始（鼠标按下/触摸开始）。
     */
    input_handleInputStart(pos, e) {
        // [Ver 15.1] 严禁任何非 canvas 节点点击或阻塞浮层打开期间的事件穿透到底层战场/敌人
        if (e?.target && this.canvas && e.target !== this.canvas) return;
        // [BUGFIX] 符文发射器或任一全屏/弹窗浮层打开时，屏蔽所有 canvas 输入事件
        if (this._isRuneLauncherOpen()) return;
        if (this.phase === 'combat' && hasBlockingOverlayOpen(this)) return;

        const offset = this.input_getTiltOffset();
        const logicPos = pos.sub(offset);
        this.lastMousePos = logicPos;

        // [v2 重构] 钉板编辑模式：点击画布命中可编辑区域则弹出更换模块浮层，
        // 不触发弹珠发射 / 倾斜。
        if (this._moduleEditorActive) {
            if (typeof this._moduleEditor_handleClick === 'function') {
                this._moduleEditor_handleClick(logicPos);
            }
            return;
        }

        if (this.phase === 'meta') {
            // [fix] 移除幽灵调用 this.meta_handleClick(pos)
            // meta 阶段的 UI 是基于 HTML DOM 的（#phase-meta z-index:200 pointer-events:auto）
            // DOM 层会拦截所有点击，canvas 的 mousedown 在此阶段不会被触发
            // meta_handleClick 从未在任何历史版本中实现，是 AI 重构时引入的幽灵调用
            return;
        }

        if (this.phase === 'selection') {
            // [fix] 移除幽灵调用 this.ui_handleSelectionClick(pos)
            // selection 阶段的弹珠选择通过 DOM 事件处理（card.onclick -> sys_toggleMarbleSelection）
            // ui_handleSelectionClick 从未在任何历史版本中实现，是 AI 重构时引入的幽灵调用
            return;
        }

        if (this._activeInputIdentity && !this.input_isMatchingActiveInteraction(e)) {
            this.input_cancelActiveInteraction(null, { reason: 'superseded_input' });
        }
        this._activeInputIdentity = this.input_getEventIdentity(e);
        this._activeInputType = e?.type || 'unknown';

        if (this.phase === 'gathering') {
            if (this.fortuneWheel.active && this.fortuneWheel.isPointInside(logicPos)) {
                this.fortuneWheel.spin();
                return;
            }
            const manualFlight = this.workshopState?.status === 'launched'
                && this.workshopState?.physics?.mode === 'manual';
            if (this.workshopState?.active && this.workshopState.status !== 'ready' && !manualFlight) return;
            const gripPos = new Vec2(this.width / 2, this.height - 40);
            const gripRadius = CONFIG.physics.tiltGripRadius || 40;
            if (pos.dist(gripPos) < gripRadius) {
                this.isTiltingGrip = true;
                this.gripStartPos = pos;
                return;
            }
            if (manualFlight) return;
            // [BUGFIX] 将点击事件转发给 phase_handleInputStart 以触发球的发射
            this.phase_handleInputStart(logicPos);
            return;
        }

        if (this.phase === 'combat') {
            this.phase_handleInputStart(logicPos);
        }
    },

    /**
     * @method input_handleInputMove
     * @description 处理输入移动（鼠标移动/触摸移动）。
     */
    input_handleInputMove(pos, e) {
        if (this._dismissEnemyDrawerInput) return;
        // [BUGFIX] 符文发射器打开时，屏蔽 canvas 活动输入，防止鼠标移动导致倒斜或甄准逻辑干扰。
        if (this._isRuneLauncherOpen()) return;
        // [Ver 15.1] 任一阻塞浮层打开且非主动拖拽中时，立即屏蔽全局 window 指针移动对底层战场的影响
        if (!this.isDragging && !this.isTiltingGrip && !this.isWorkshopAiming && this.phase === 'combat' && hasBlockingOverlayOpen(this)) {
            return;
        }
        // [v2 重构] 编辑模式下冻结悬停倾斜，使虚框与指针对齐。
        if (this._moduleEditorActive) return;

        const offset = this.input_getTiltOffset();
        const logicPos = pos.sub(offset);
        this.lastMousePos = logicPos;

        // 战斗拖拽瞄准
        if (this.isDragging) {
            this.dragCurrent = logicPos;
            this.lastMousePos = logicPos;
            e.preventDefault();
            return;
        }

        // 收集阶段 - 手动拖拽倾斜
        if (this.phase === 'gathering' && this.isTiltingGrip) {
            e.preventDefault();
            const deltaX = pos.x - this.gripStartPos.x;
            const deltaY = pos.y - this.gripStartPos.y;
            const sensitivity = CONFIG.physics.tiltDragSensitivity || 0.005;
            const x = Math.max(-1, Math.min(1, deltaX * sensitivity));
            const y = Math.max(-1, Math.min(1, deltaY * sensitivity));
            if (!this.workshop_setManualTiltTarget?.(x, y)) {
                this.boardTilt.target.x = x;
                this.boardTilt.target.y = y;
            }
            return;
        }

        if (this.phase === 'gathering' && this.isWorkshopAiming) {
            e.preventDefault();
            if (typeof this.workshop_selectLaunchX === 'function') {
                this.workshop_selectLaunchX(logicPos.x);
            }
            return;
        }

        if (this.phase === 'gathering' && this.workshopState?.active
            && this.workshopState.status !== 'ready') {
            return;
        }

        // 鼠标悬停倾斜（PC 端体验优化）
        if ((this.phase === 'gathering' || this.phase === 'combat') && !this.isTiltingGrip && !this.boardTilt.enabled) {
            const centerX = this.width / 2;
            const centerY = this.height / 2;
            const hoverInfluence = this.phase === 'gathering' ? (CONFIG.physics.tiltHoverInfluence || 0.3) : 0.3;
            this.boardTilt.target.x = ((pos.x - centerX) / centerX) * hoverInfluence;
            this.boardTilt.target.y = ((pos.y - centerY) / centerY) * hoverInfluence;
        }

        // 战斗阶段悬浮检测（仅允许真实落在 canvas 且无任何阻塞浮层打开时检测敌人，彻底杜绝叠层误触）
        if (this.phase === 'combat' && !this.ui?.isOpen) {
            if ((!e?.target || e.target === this.canvas) && !hasBlockingOverlayOpen(this)) {
                this.input_checkEnemyHover(logicPos, e);
            }
        }
    },

    /**
     * @method input_handleInputEnd
     * @description 处理输入结束（松手发射）。
     */
    input_handleInputEnd(pos, e) {
        // Native buttons receive their click after touchend. Only a gesture that started on
        // the canvas may be cancelled here when the rune configuration or editor is open.
        if (!this._activeInputIdentity && !this.isDragging && !this.isTiltingGrip
            && !this.isWorkshopAiming && e?.target && e.target !== this.canvas) return false;
        if (!this.input_isMatchingActiveInteraction(e)) return false;
        if (this._dismissEnemyDrawerInput) return this.input_cancelActiveInteraction(e, { reason: 'dismiss_enemy_drawer' });
        // Overlay/editor can appear between pointer-down and pointer-up. The end
        // event must still clean the old gesture, but it must never fire through.
        if (this._isRuneLauncherOpen() || this._moduleEditorActive) {
            return this.input_cancelActiveInteraction(e, { reason: 'overlay_opened' });
        }
        if (this.phase === 'gathering' && this.isWorkshopAiming) {
            const offset = this.input_getTiltOffset();
            const logicPos = pos.sub(offset);
            if (typeof this.workshop_selectLaunchX === 'function') {
                this.workshop_selectLaunchX(logicPos.x);
            }
            this._activeInputIdentity = null;
            this._activeInputType = null;
            return typeof this.workshop_finishAimSelection === 'function'
                ? this.workshop_finishAimSelection()
                : false;
        }
        return this.input_finishActiveInteraction(pos, e, { commit: true });
    },

    input_handleInputCancel(e) {
        return this.input_cancelActiveInteraction(e, { reason: e?.type || 'input_cancel' });
    },

    /**
     * @method input_checkDefeat
     * @description 检查是否有敌人越过失败线。
     * @returns {boolean} 是否失败。
     */
    input_checkDefeat() {
        return Boolean(this.input_findBreachingEnemy());
    },

    // Return the actual crossing enemy so the result can identify it before the next frame.
    input_findBreachingEnemy() {
        const viewShiftY = this.boardTilt.current.y * -20;
        for (let e of this.enemies) {
            if (e.active && (e.pos.y + viewShiftY) > this.defeatLineY) {
                if ((this.playerShield || 0) > 0) {
                    const barrierY = this.defeatLineY - e.height / 2;
                    e.dropTargetY = Math.min(e.dropTargetY, barrierY);
                    e.pos.y = Math.min(e.pos.y, barrierY);
                    e.bumpOffsetY = -10;
                    if (typeof this.spawn_createFloatingText === 'function') {
                        this.spawn_createFloatingText(e.pos.x, barrierY - e.height / 2, '屏障拦截', '#93c5fd');
                    }
                    return null;
                }
                return e;
            }
        }
        return null;
    },

    // The run ends before another floor-loot pickup. Grant only this boss reward.
    _triggerPityDrop(bossEnemy) {
        if (bossEnemy._breachRewardClaimed || bossEnemy._bossDeathLootDispatched) return null;
        const drop = loot_calcDefeatRuneDrop(this);
        if (!drop?.runeId) return null;
        this.runeInventory.push({ id: drop.runeId, level: drop.level });
        bossEnemy._breachRewardClaimed = true;
        return drop.runeId;
    },

    // ==================== [局内存档] ====================

    _sys_hasRunSaveBlockers() {
        if (this.gameOver || ['shop', 'truth_book', 'gameover', 'training'].includes(this.phase)) return true;
        if (this._roundStartResolverActive || this._roundStartBannerActive || this._roundStartRelicHookDelayActive) return true;
        if (this._relicOverlaySession?.active || this._runShopSession?.active) return true;
        if (this._chaosSlotMachineActive || this._inWallClearLotteryActive) return true;

        const hasLiveProjectiles = (this.projectiles || []).some(projectile => projectile && projectile.active !== false);
        const hasPendingBursts = (this.burstQueue || []).length > 0 || (this.pendingShots || []).length > 0;
        if (hasLiveProjectiles || hasPendingBursts || !!this.pendingFireVelocity || this.isChargingShot) return true;

        // [v15.4 · 05 §A.7] 晶石弹幕 / 格挡 / 技能管线 / 机构扣留 的存在性门禁
        const shots = Array.isArray(this.enemyProjectiles) ? this.enemyProjectiles : [];
        if (shots.some(shot => shot && (shot.state === 'flight' || shot.state === 'reflected'))) return true;
        if (Array.isArray(this.crystalShards) && this.crystalShards.some(shard => shard && shard.active !== false)) return true;
        if ((Number(this.crystalParryFrames) || 0) > 0 && (Number(this.slowMotionTimer) || 0) > 0) return true;
        if (this._skillSynergyLock === true) return true;
        if (this.resonanceBurst?.active === true) return true;
        if ((this.dropBalls || []).some(ball => ball && ball._mechHold)) return true;
        if ((this._pinballRuntime?.targets || []).some(target => target && target.pendingRaise === true)) return true;
        return false;
    },

    sys_getRunSavePoint({ pauseMenu = false, resumeWorkshopCombat = false } = {}) {
        const savePhase = resumeWorkshopCombat ? 'combat' : this.phase;
        if (pauseMenu && (!this.isPaused || !this._pauseLeases?.has(this._pauseMenuLeaseToken)
            || this._pauseLeases.size !== 1 || this._pauseTruthBookOpen
            || !['combat', 'gathering'].includes(this.phase)
            || this._moduleEditorActive || this._skillEditorForced
            || this._potionBlockedContinuation || this._workshopActionInFlight
            || this._workshopLaunchInFlight || this.workshopState?.status === 'launched')) return null;
        if (this._sys_hasRunSaveBlockers()) return null;

        if (this._roundStartCheckpointReady && !this._roundStartResolverCurrentRewardId) {
            return 'round_start';
        }
        if (savePhase === 'meta') return null;
        if (savePhase === 'selection') {
            if (this._recoveringEmptyAmmo && !(this.marblesPool?.filter(marble => marble?.type).length
                >= Math.max(1, this.selectionRequiredCount || 1))) return null;
            return 'selection';
        }
        if (savePhase === 'gathering') {
            const hasActiveOrbs = (this.energyOrbs || []).some(orb => orb && orb.active !== false);
            const hasActiveSessions = (this.gatheringSessions || []).some(session => session && !session.isFinished);
            const hasSpinningWheel = !!this.isWheelSpinning
                || (this.triangleSideWheels || []).some(wheel => wheel && wheel.spinning);
            const hasSettledAmmo = (this.ammoQueue || []).length > 0;
            const workshopIdle = !!this.workshopState?.active
                && (['choice', 'ready', 'settled'].includes(this.workshopState.status)
                    || isWorkshopLockedThrow(this.workshopState))
                && !this._workshopActionInFlight
                && !this._workshopLaunchInFlight;
            if ((this.dropBalls || []).length > 0 || hasActiveOrbs || hasActiveSessions
                || hasSpinningWheel || (hasSettledAmmo && !workshopIdle)) return null;
            return 'gathering_idle';
        }
        if (savePhase === 'combat') {
            if (this.isEnemyTurn || this.enemyWaveActive || this._runeClaimPending
                || this.runeLootItems?.some(item => item?.active)) return null;
            if (this._combatCheckpointReady) return this.ammoQueue?.some(isUsableAmmo) ? 'combat_idle' : null;
            // Explicit exits may also serialize a settled player turn. In-flight
            // effects and unresolved outcomes are not part of the save payload.
            if (!pauseMenu || !this.ammoQueue?.length || this.isReloading
                || this.isVisualEffectActive || this._continuousLaserFiring || this._laserFadeOutFrames > 0 || this.slowMotionTimer > 0
                || this._inWallClearTriggered || this._chargeUpgradeApplied
                || this.sonSwordQueue?.length || this.swordQis?.length || this.activeWindMatrices?.length
                || this.fieldLootItems?.some(item => item?.active)
                || this.enemies?.some(enemy => enemy?.active && (enemy._pendingEntrance || enemy.entranceTimer > 0))) return null;
            return 'combat_idle';
        }
        return null;
    },

    /**
     * Restore a checkpoint captured after combat round initialization without
     * running that initialization a second time. The saved ammo/enemy state is
     * already authoritative; this path only reactivates the phase and its UI.
     */
    sys_resumeCombatCheckpoint() {
        this._combatCheckpointReady = false;
        this._combatAmmoRound = this.round;
        if (!Array.isArray(this.ammoQueue)) this.ammoQueue = [];
        else if (!this.ammoQueue.every(isUsableAmmo)) this.ammoQueue = this.ammoQueue.filter(isUsableAmmo);
        if (this.ammoQueue.length) this._ammoFailureRound = null;
        recordAmmo(this, 'resume', 'restore-unspent-chambers', 'combat-checkpoint');
        if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('combat');
        else this.phase = 'combat';
        if (!this.ammoQueue.length && hasUnexpectedEmptyOpening(this)
            && !recoverEmptyMagazine(this, 'restore-empty-opening')) return false;
        if (typeof this.ui_updateUICache === 'function') this.ui_updateUICache();
        if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
        if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();
        this.workshop_publishAvailability?.();
        return true;
    },

    sys_validateRunStatePayload(state) {
        if (!state || typeof state !== 'object' || Array.isArray(state)) return { valid: false, reason: 'not_object' };
        if (state.schema !== RUN_STATE_SCHEMA) return { valid: false, reason: 'schema' };
        if (state.version !== RUN_STATE_VERSION) return { valid: false, reason: 'version' };
        if (!RUN_SAVE_POINTS.has(state.resumePoint)) return { valid: false, reason: 'resume_point' };
        if (!Number.isInteger(state.round) || state.round < 1) return { valid: false, reason: 'round' };
        if (!['meta', 'selection', 'gathering', 'combat'].includes(state.phase)
            || (state.phase === 'meta' && state.resumePoint !== 'round_start')) {
            return { valid: false, reason: 'phase' };
        }
        const validPhaseForResumePoint = {
            round_start: new Set(['meta', 'combat']),
            selection: new Set(['selection']),
            gathering_idle: new Set(['gathering']),
            combat_idle: new Set(['combat']),
        };
        if (!validPhaseForResumePoint[state.resumePoint]?.has(state.phase)) {
            return { valid: false, reason: 'phase_resume_mismatch' };
        }
        const requiredArrayFields = [
            'ammoQueue', 'marbleQueue', 'marblesPool', 'selectedMarbles',
            'pendingRoundStartRewards', 'enemies', 'pegs', 'specialSlots',
            'bottomRewardZones', 'projectiles',
            'ownedRelics', 'unlockedSlots', 'purchasedSkillIds', 'equippedSkillIds',
            'seenSkillIds', 'activeRunewordIds', 'knownPotionSpellIds',
            'potionRecipeHistory', 'runeInventory', 'runeGrid', 'guaranteedNextRound',
            'bossHistory', 'directorSeenAffixes', 'resolvedRoundStartRewardIds',
            'unlockedModuleTypes', 'ownedModuleComponents', 'pendingFusions',
            'runShopInventory', 'activeSkills', 'windAnchors', 'stormCores',
            'bossDefeatedLog', 'roundDamageHistory',
        ];
        const optionalArrayFields = [
            '_chargedAmmoQueue',
            '_lastFiredAmmoSnapshot',
            '_carryOverAmmo',
            'currentModuleLayout',
            'pendingWorkshopPacks',
            'appliedWorkshopPurchaseIds',
            // [v15.4 · 05 §A.7] 晶石弹幕与晶片（只存 telegraph；晶片永不为正）
            'enemyProjectiles',
            'crystalShards',
        ];
        if (requiredArrayFields.some(field => !Array.isArray(state[field]))
            || optionalArrayFields.some(field => state[field] != null && !Array.isArray(state[field]))
            || state.projectiles.length > 0
            || state.runeGrid.length !== 9) {
            return { valid: false, reason: 'queues' };
        }
        const maxSelection = Math.max(1, CONFIG.gameplay.selectionReq || 3);
        const validSelectionModes = new Set(['standard', 'chaos_essence', 'pure_essence']);
        const selectedMarblesValid = state.selectedMarbles.every(index => Number.isInteger(index)
            && index >= 0 && index < state.marblesPool.length)
            && new Set(state.selectedMarbles).size === state.selectedMarbles.length;
        const replaceContext = state.replaceAmmoContext;
        const replaceRecipes = replaceContext && typeof replaceContext === 'object' && !Array.isArray(replaceContext)
            ? [...(Array.isArray(replaceContext.newRecipes) ? replaceContext.newRecipes : []),
                ...(Array.isArray(replaceContext.chargedRecipes) ? replaceContext.chargedRecipes : [])]
            : [];
        const replaceContextValid = replaceContext == null || (
            typeof replaceContext === 'object' && !Array.isArray(replaceContext)
            && replaceContext.active === true
            && Array.isArray(replaceContext.newRecipes)
            && Array.isArray(replaceContext.chargedRecipes)
            && Array.isArray(replaceContext.selectedIndices)
            && replaceRecipes.length > 0
            && replaceContext.selectedIndices.every(index => Number.isInteger(index)
                && index >= 0 && index < replaceRecipes.length)
            && new Set(replaceContext.selectedIndices).size === replaceContext.selectedIndices.length
            && replaceContext.selectedIndices.length <= Math.min(maxSelection, replaceRecipes.length)
            && replaceRecipes.every(recipe => recipe && typeof recipe === 'object' && !Array.isArray(recipe))
        );
        if (!Number.isInteger(state.selectionRequiredCount)
            || state.selectionRequiredCount < 1
            || state.selectionRequiredCount > maxSelection
            || !validSelectionModes.has(state.selectionMode)
            || !selectedMarblesValid
            || !replaceContextValid
            || !_isValidRoundBoostMap(state.assimilationBoostRounds)
            || !_isValidRoundBoostMap(state.doubleAssimilationBoostRounds)) {
            return { valid: false, reason: 'selection_shape' };
        }
        const malformedRecipe = state.ammoQueue.some(recipe => !recipe || typeof recipe !== 'object' || Array.isArray(recipe));
        const malformedMarble = [...state.marbleQueue, ...state.marblesPool]
            .some(marble => !marble || typeof marble !== 'object' || typeof marble.type !== 'string'
                || (marble.collected != null && !Array.isArray(marble.collected))
                || (marble.runeSlots != null && !Array.isArray(marble.runeSlots)));
        const pendingWorkshopValid = (state.pendingWorkshopPacks || []).every(pack =>
            pack && typeof pack === 'object' && !Array.isArray(pack)
            && typeof pack.id === 'string' && pack.id
            && Array.isArray(pack.marbleTypes)
            && pack.marbleTypes.length > 0
            && pack.marbleTypes.every(type => typeof type === 'string' && type)
        );
        const workshopState = state.workshopState;
        const workshopStateValid = workshopState == null || (
            typeof workshopState === 'object' && !Array.isArray(workshopState)
            && workshopState.active === true
            && ['choice', 'ready', 'launched', 'settled'].includes(workshopState.status)
            && Array.isArray(workshopState.marbleTypes)
            && (workshopState.marbleTypes.length > 0
                || (workshopState.source === 'regrind' && workshopState.status === 'choice'))
            && workshopState.marbleTypes.every(type => typeof type === 'string' && type)
            && Array.isArray(workshopState.recipes)
            && Array.isArray(workshopState.chargedRecipes)
            && workshopState.recipes.every(recipe => recipe && typeof recipe === 'object' && !Array.isArray(recipe))
            && workshopState.chargedRecipes.every(recipe => recipe && typeof recipe === 'object' && !Array.isArray(recipe))
        );
        const regrind = workshopState?.regrind;
        const battle = normalizeWorkshopBattle(state.workshopBattleReturn, state.round);
        const validRegrind = workshopState?.source !== 'regrind' || (regrind && battle
            && (workshopState.status === 'choice' || (Number.isInteger(regrind.slot)
                && regrind.slot >= 0 && regrind.slot < battle.ammo.length
                && regrind.origin?.id === battle.ammo[regrind.slot]._workshopOrigin?.id
                && regrind.origin?.type === workshopState.marbleTypes[0]
                && workshopState.marbleTypes.length === 1))
            );
        const physics = workshopState?.physics;
        const validPhysics = !physics || (Number.isInteger(physics.seed) && physics.seed >= 0 && physics.seed < 0x100000000
            && Number.isFinite(physics.width) && physics.width > 0
            && Number.isFinite(physics.height) && physics.height > 0);
        if (!pendingWorkshopValid || !workshopStateValid || !validRegrind || !validPhysics
            || (state.workshopBattleReturn && !battle)) {
            return { valid: false, reason: 'workshop_shape' };
        }
        if ((state.appliedWorkshopPurchaseIds || []).some(id => typeof id !== 'string' || !id)) {
            return { valid: false, reason: 'workshop_purchase_ids' };
        }
        const malformedEnemy = state.enemies.some(enemy => {
            if (!enemy || typeof enemy !== 'object' || Array.isArray(enemy)
                || !['x', 'y', 'width', 'height', 'hp', 'maxHp'].every(field => Number.isFinite(enemy[field]))
                || typeof enemy.type !== 'string'
                || (enemy.affixes != null && !Array.isArray(enemy.affixes))
                // Carriers store their occupied cell count; older saves can carry an array.
                || (enemy.footprintCells != null && !Array.isArray(enemy.footprintCells)
                    && !(Number.isInteger(enemy.footprintCells) && enemy.footprintCells > 0))
                || (enemy.footprintMask != null && (!Array.isArray(enemy.footprintMask)
                    || !enemy.footprintMask.every(row => Array.isArray(row))))
                || (enemy.dropTargetY != null && !Number.isFinite(enemy.dropTargetY))
                || (enemy.entranceTimer != null && !Number.isFinite(enemy.entranceTimer))
                || (enemy._entranceStartY != null && !Number.isFinite(enemy._entranceStartY))
                || (enemy.rewardType != null && typeof enemy.rewardType !== 'string')
                || (enemy._pendingRewardType != null && typeof enemy._pendingRewardType !== 'string')) return true;
            if (enemy.collisionShape === 'polygon') {
                return !enemy.collisionData || typeof enemy.collisionData !== 'object'
                    || !Array.isArray(enemy.collisionData.vertices)
                    || enemy.collisionData.vertices.length < 3
                    || enemy.collisionData.vertices.some(vertex => !vertex
                        || !Number.isFinite(vertex.x) || !Number.isFinite(vertex.y));
            }
            if (enemy.collisionShape === 'arc') {
                return !enemy.collisionData || typeof enemy.collisionData !== 'object'
                    || !['radius', 'startAngle', 'endAngle', 'thickness']
                        .every(field => Number.isFinite(enemy.collisionData[field]));
            }
            return enemy.collisionShape != null && enemy.collisionShape !== 'aabb';
        });
        const malformedPeg = state.pegs.some(peg =>
            !peg || typeof peg !== 'object' || Array.isArray(peg)
            || typeof peg.type !== 'string' || !Number.isFinite(peg.x) || !Number.isFinite(peg.y)
            || (peg.segment != null && (typeof peg.segment !== 'object'
                || !['x1', 'y1', 'x2', 'y2'].every(field => Number.isFinite(peg.segment[field])))));
        const malformedSpecialSlot = state.specialSlots.some(slot =>
            !slot || typeof slot !== 'object' || Array.isArray(slot)
            || typeof slot.type !== 'string'
            || !['x', 'y', 'x2', 'y2'].every(field => Number.isFinite(slot[field]))
            || (slot.pegIndex != null && (!Number.isInteger(slot.pegIndex)
                || slot.pegIndex < 0 || slot.pegIndex >= state.pegs.length))
            || (slot.pegIndex2 != null && (!Number.isInteger(slot.pegIndex2)
                || slot.pegIndex2 < 0 || slot.pegIndex2 >= state.pegs.length)));
        const malformedRewardZone = state.bottomRewardZones.some(zone =>
            !zone || typeof zone !== 'object' || Array.isArray(zone)
            || typeof zone.id !== 'string' || typeof zone.type !== 'string'
            || !['x', 'y', 'w', 'h', 'entryX1', 'entryX2'].every(field => Number.isFinite(zone[field])));
        const malformedWindAnchor = state.windAnchors.some(anchor =>
            !anchor || typeof anchor !== 'object' || Array.isArray(anchor)
            || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y));
        const malformedStormCore = state.stormCores.some(core =>
            !core || typeof core !== 'object' || Array.isArray(core)
            || !core.pos || !Number.isFinite(core.pos.x) || !Number.isFinite(core.pos.y)
            || !Number.isFinite(core.radius) || !Number.isFinite(core.energy)
            || !Number.isFinite(core.energyRequired));
        const malformedReward = state.pendingRoundStartRewards.some(reward =>
            !reward || typeof reward !== 'object' || typeof reward.id !== 'string' || !reward.id
            || !['relic', 'marble_pack', 'run_resource_pack', 'chaos_essence', 'pure_essence', 'essence'].includes(reward.type));
        const malformedRelic = state.ownedRelics.some(relicId => typeof relicId !== 'string');
        const malformedSkillCharge = !Number.isFinite(state.skillChargeActualValue)
            || !Number.isFinite(state.skillChargeLevel);
        if (malformedRecipe || malformedMarble || malformedEnemy || malformedPeg
            || malformedSpecialSlot || malformedRewardZone
            || malformedWindAnchor || malformedStormCore
            || malformedReward || malformedRelic || malformedSkillCharge) {
            return { valid: false, reason: 'payload_shape' };
        }
        if (!state.activeRunewordEffects || typeof state.activeRunewordEffects !== 'object'
            || Array.isArray(state.activeRunewordEffects)
            || !Number.isInteger(state.runewordKillCount) || state.runewordKillCount < 0
            || typeof state.prevRoundCleared !== 'boolean') {
            return { valid: false, reason: 'runeword_state' };
        }
        const rewardIds = state.pendingRoundStartRewards.map(reward => reward?.id).filter(Boolean);
        if (rewardIds.length !== state.pendingRoundStartRewards.length || new Set(rewardIds).size !== rewardIds.length) {
            return { valid: false, reason: 'reward_ids' };
        }
        // A finished batch saves its compiled queue and an exact copy on the review bench.
        const gatheringAmmoValid = workshopState?.status === 'settled'
            ? state.ammoQueue.length > 0 && JSON.stringify(state.ammoQueue) === JSON.stringify(workshopState.recipes)
            : (workshopState?.status !== 'launched' || isWorkshopLockedThrow(workshopState))
                && state.ammoQueue.length === 0;
        const routeInvalid = (state.resumePoint === 'selection'
            && !(replaceContext?.active || state.marblesPool.length > 0))
            || (state.resumePoint === 'gathering_idle'
                && (!gatheringAmmoValid || (state.marbleQueue.length === 0
                    && !(regrind && workshopState.status === 'choice'))));
        if (routeInvalid) return { valid: false, reason: 'resume_invariant' };
        return { valid: true, reason: null };
    },

    sys_getRunStateSummary(options = {}) {
        const raw = localStorage.getItem('echo_alchemist_run_state');
        if (!raw) return { valid: false, reason: 'missing', round: null, phase: null };
        try {
            const state = JSON.parse(raw);
            const validation = this.sys_validateRunStatePayload(state);
            if (!validation.valid) {
                if (options.discardInvalid !== false) localStorage.removeItem('echo_alchemist_run_state');
                return { ...validation, round: null, phase: null };
            }
            if (this.saveData?.elementRuneSettlements?.[getSavedRunId(state)]) {
                if (options.discardInvalid !== false) localStorage.removeItem('echo_alchemist_run_state');
                return { valid: false, reason: 'settled', round: null, phase: null };
            }
            return {
                valid: true,
                reason: null,
                round: state.round,
                phase: state.phase,
                resumePoint: state.resumePoint,
                savedAt: state.savedAt || null,
                state,
            };
        } catch (error) {
            if (options.discardInvalid !== false) localStorage.removeItem('echo_alchemist_run_state');
            return { valid: false, reason: 'parse', round: null, phase: null };
        }
    },

    sys_commitFirstShotCharge(retainedBonus) {
        if (!this._shopChargeCheckpoint || !Number.isFinite(retainedBonus) || retainedBonus < 0) return 'failed';
        try {
            const { valid, state } = this.sys_getRunStateSummary({ discardInvalid: false });
            if (!valid || state.resumePoint !== 'combat_idle' || state.round !== this.round
                || (state.runId ?? null) !== this._shopChargeCheckpoint.runId
                || !workshopCheckpointBindingsMatch(this._shopChargeCheckpoint.binding, workshopGetCheckpointBinding(state))) {
                return 'failed';
            }
            if (state.shopChargeUsedRound === this.round) return 'already_applied';
            // Update only the durable benefit on the existing safe snapshot. The
            // current shot, its damage and the temporary bar still roll back on reload.
            state.skillChargeActualValue = Math.min(1, state.skillChargeActualValue + retainedBonus);
            state.shopChargeUsedRound = this.round;
            localStorage.setItem('echo_alchemist_run_state', JSON.stringify(state));
            return 'applied';
        } catch (error) {
            console.error('[RunSave] 雷光充能写入失败:', error);
            return 'failed';
        }
    },

    /**
     * Persist one already-committed shop purchase as a replayable delta against
     * the last safe checkpoint. The live combat/gathering snapshot itself is
     * never serialized from a possible unsafe boundary.
     */
    sys_commitWorkshopPurchase(operation = {}) {
        const summary = this.sys_getRunStateSummary({ discardInvalid: false });
        if (!summary.valid) {
            return { ok: false, reason: summary.reason || 'checkpoint_missing' };
        }
        const rawJournal = localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        let existingJournal = null;
        if (rawJournal) {
            existingJournal = workshopNormalizePurchaseJournal((() => {
                try {
                    return JSON.parse(rawJournal);
                } catch {
                    return null;
                }
            })());
            const currentBinding = workshopGetCheckpointBinding(summary.state);
            if (existingJournal && !workshopCheckpointBindingsMatch(existingJournal.base, currentBinding)) {
                localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
                return { ok: false, reason: 'checkpoint_mismatch' };
            }
            if (!existingJournal) {
                localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            }
        }

        const journal = workshopCreatePurchaseJournal(
            summary.state,
            existingJournal,
            { ...operation, createdAt: Date.now() }
        );
        if (!journal) return { ok: false, reason: 'journal_shape' };
        if (['run_shop_starter_boost', 'run_shop_rune_purchase', 'marble_shop_pack_purchase'].includes(operation.type)) {
            if (summary.state.round !== this.round || (this._runId && getSavedRunId(summary.state) !== this._runId)) {
                return { ok: false, reason: 'checkpoint_mismatch' };
            }
            if (existingJournal?.operations.some(entry => entry.id === operation.id)) {
                return { ok: false, reason: 'already_applied' };
            }
            const preview = workshopApplyPurchaseJournal(summary.state, journal);
            if (!preview.ok) return { ok: false, reason: preview.reason };
            if (!preview.appliedIds.includes(operation.id)) return { ok: false, reason: 'already_applied' };
            if (!this.sys_validateRunStatePayload(preview.state).valid) {
                return { ok: false, reason: 'journal_shape' };
            }
        }
        try {
            localStorage.setItem(WORKSHOP_PURCHASE_JOURNAL_KEY, JSON.stringify(journal));
        } catch (error) {
            console.error('[RunSave] 商店购买日志写入失败:', error);
            return { ok: false, reason: 'storage_failed' };
        }
        if (!(this._appliedWorkshopPurchaseIds instanceof Set)) {
            this._appliedWorkshopPurchaseIds = new Set();
        }
        this._appliedWorkshopPurchaseIds.add(String(operation.id || ''));
        return { ok: true, journal };
    },

    sys_discardWorkshopPurchase(operationId) {
        const normalizedId = String(operationId || '');
        if (this._appliedWorkshopPurchaseIds instanceof Set) {
            this._appliedWorkshopPurchaseIds.delete(normalizedId);
        }
        if (!normalizedId) return false;
        const raw = localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        if (!raw) return false;
        try {
            const journal = workshopNormalizePurchaseJournal(JSON.parse(raw));
            if (!journal) {
                localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
                return true;
            }
            const operations = journal.operations.filter(entry => entry.id !== normalizedId);
            if (operations.length === 0) {
                localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            } else {
                localStorage.setItem(WORKSHOP_PURCHASE_JOURNAL_KEY, JSON.stringify({
                    ...journal,
                    operations,
                }));
            }
            return true;
        } catch {
            localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            return true;
        }
    },

    /**
     * Merge a purchase delta into a validated checkpoint exactly once. The
     * merged payload is written back before restore so a second refresh cannot
     * apply the fee or fixed pack again.
     */
    sys_applyWorkshopPurchaseJournal(checkpointState) {
        const rawJournal = localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        if (!rawJournal) return { ok: false, applied: false, reason: 'missing', state: checkpointState };
        let parsed = null;
        try {
            parsed = JSON.parse(rawJournal);
        } catch {
            localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            return { ok: false, applied: false, reason: 'parse', state: checkpointState };
        }
        const result = workshopApplyPurchaseJournal(checkpointState, parsed);
        if (!result.ok) {
            localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            return { ...result, applied: false, state: checkpointState };
        }
        const mergedValidation = this.sys_validateRunStatePayload(result.state);
        if (!mergedValidation.valid) {
            localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            return {
                ok: false,
                applied: false,
                reason: `merged_${mergedValidation.reason || 'invalid'}`,
                state: checkpointState,
            };
        }
        try {
            localStorage.setItem('echo_alchemist_run_state', JSON.stringify(result.state));
            localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            return {
                ok: true,
                applied: result.appliedIds.length > 0,
                appliedCount: result.appliedIds.length,
                state: result.state,
            };
        } catch (error) {
            console.error('[RunSave] 商店购买恢复写回失败:', error);
            return {
                ok: true,
                applied: result.appliedIds.length > 0,
                appliedCount: result.appliedIds.length,
                persistenceWarning: true,
                state: result.state,
            };
        }
    },

    /**
     * Write just the launcher change to the active, unspent combat checkpoint.
     * Ammo, enemies and the checkpoint timestamp retain their existing resume boundary.
     */
    _sys_saveLauncherAtCombatCheckpoint({ runeLoadoutBefore, potionAlchemyBefore, equippedSkillsBefore }) {
        if (this.phase !== 'combat' || this._combatCheckpointSavedAt == null
            || this._sys_hasRunSaveBlockers() || this.isEnemyTurn || this.enemyWaveActive
            || this._runeClaimPending || this._moduleEditorActive) return false;
        if (this.isPaused && (this._pauseLeases?.size !== 1
            || this._pauseLeases.get(this._runeLauncherPauseToken) !== 'rune_launcher'
            || this._pausedFromPhase !== 'combat' || !this._isRuneLauncherOpen())) return false;

        const summary = this.sys_getRunStateSummary({ discardInvalid: false });
        if (!summary.valid || summary.resumePoint !== 'combat_idle' || summary.round !== this.round
            || summary.savedAt !== this._combatCheckpointSavedAt) return false;

        const state = summary.state;
        if (JSON.stringify([state.runeGrid, state.runeInventory]) !== runeLoadoutBefore
            || JSON.stringify(state.ammoQueue) !== JSON.stringify(this.ammoQueue)) return false;

        if (potionAlchemyBefore && _potionAlchemyFingerprint(state) !== _potionAlchemyFingerprint(potionAlchemyBefore)) return false;
        if (equippedSkillsBefore && JSON.stringify(state.equippedSkillIds) !== JSON.stringify(equippedSkillsBefore)) return false;

        const updated = potionAlchemyBefore ? {
            ...state,
            runeInventory: this.runeInventory,
            preparedPotionSpell: this.preparedPotionSpell ?? null,
            knownPotionSpellIds: this.knownPotionSpellIds || [],
            potionRecipeHistory: this.potionRecipeHistory || [],
            potionAlchemyDraft: this._potionAlchemyDraft ?? null,
            runFragments: this.runFragments || 0,
        } : {
            ...state,
            runeGrid: this.runeGrid,
            runeInventory: this.runeInventory,
            activeRunewordEffects: this.activeRunewordEffects || {},
            activeRunewordIds: Array.from(this._activeRunewordIds || []),
            seenSkillIds: Array.from(this._seenSkillIds || []),
            equippedSkillIds: (this.equippedSkillIds || []).slice(),
            activeSkills: (this.activeSkills || []).map(skill => skill.id || skill),
        };
        if (!this.sys_validateRunStatePayload(updated).valid) return false;
        localStorage.setItem('echo_alchemist_run_state', JSON.stringify(updated));
        return true;
    },

    /**
     * @method sys_saveRunState
     * @description 将当前局内关键状态序列化到 localStorage，供刷新后恢复。
     * 应在每回合结算完毕（phase_finalizeRound 末尾）调用。
     */
    sys_saveRunState(options = {}) {
        if (isReplay(this)) return false;
        const { runeLoadoutBefore, potionAlchemyBefore, resumeWorkshopCombat = false } = options;

        // @section:save_checkpoint_guard - 安全点与恢复写守卫
        if (this._runStateRestoreActive) return false;
        // An alchemy action may roll back. Its continuation runs only after its write succeeds.
        if (!options.pauseMenu && !potionAlchemyBefore && !resumeWorkshopCombat && !this._retryingPotionBlockedContinuation
            && typeof this.sys_retryPotionBlockedContinuation === 'function') {
            this.sys_retryPotionBlockedContinuation();
        }
        const resumePoint = this.sys_getRunSavePoint(options);
        if (!resumePoint || (resumeWorkshopCombat && resumePoint !== 'combat_idle')) {
            // Modal purchases patch only their durable fields. Never snapshot live combat
            // or advance the resume boundary while a reward animation owns the screen.
            if (Array.isArray(options.economyPurchase)) {
                const summary = this.sys_getRunStateSummary({ discardInvalid: false });
                if (!summary.valid || summary.round !== this.round || !this._runId
                    || summary.state.runId !== this._runId) return false;
                // Fold in earlier journaled rune/pack purchases before replacing the
                // balance. Otherwise a reload could debit the earlier purchase twice.
                const journal = localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
                const replay = journal && workshopApplyPurchaseJournal(summary.state, JSON.parse(journal));
                if (journal && !replay.ok) return false;
                const economy = readRunEconomy(this);
                const updated = { ...(replay?.state || summary.state), ...economy };
                const allowed = new Set(['onboardingRun', 'runFragments', 'runShopInventory', '_runShopInventoryGeneratedForRound',
                    '_runShopItemSequence', 'runShopLastArrivalRound', 'ownedRelics', 'flatDamageBonus', 'playerShield',
                    'wallHp', 'wallMaxHp', 'pinkPegCount', 'marbleSizeBonus', 'pendingWorkshopPacks',
                    'boardLayout', 'ownedBoardLayouts', 'unlockedModuleSlots', 'unlockedSlots', 'slotCount',
                    '_lastUnlockedSlotType', 'purchasedSkillIds', 'ownedModuleComponents',
                    'pendingGrindMaterialPacks', 'relicOverlayReturnState', 'plinkoFever', 'ammoVault', 'ammoQueue', '_chargedAmmoQueue',
                    'currentModuleLayout', 'pendingRoundStartRewards', 'runeInventory', 'plinkoMutationPity',
                    'workshopRun', 'workshopState', 'replaceAmmoContext', 'runRefineCount', 'runCondenseCount']);
                for (const key of options.economyPurchase) {
                    if (allowed.has(key)) updated[key] = this[key];
                    else if (!Object.hasOwn(economy, key)) return false;
                }
                updated.runShopLastArrivalRound = this.runShopLastArrivalRound;
                updated._runShopItemSequence = this._runShopItemSequence || 0;
                if (!this.sys_validateRunStatePayload(updated).valid) return false;
                localStorage.setItem('echo_alchemist_run_state', JSON.stringify(updated));
                if (journal) {
                    // Receipt IDs on the checkpoint also protect against a failed cleanup.
                    try { localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY); } catch { /* already applied */ }
                }
                return true;
            }
            if (!resumeWorkshopCombat && typeof runeLoadoutBefore === 'string') {
                try {
                    if (this._sys_saveLauncherAtCombatCheckpoint(options)) return true;
                } catch (error) {
                    console.error('[RunSave] 炼金台检查点写入失败:', error);
                }
            }
            if (CONFIG.debug) console.info('[RunSave] 跳过非安全点存档', this.phase);
            return false;
        }
        try {
            // @section:save_enemy_snapshot - 敌人与碰撞状态快照
            // --- 序列化 enemies ---
            const march = isCampaign100fMode(this);
            const worldMarch = march ? saveCampaignMarchCheckpoint(this) : null;
            const enemiesData = (this.enemies || []).map(e => {
                const d = {
                    x: e.pos.x, y: e.pos.y,
                    width: e.width, height: e.height,
                    hp: e.hp, maxHp: e.maxHp,
                    type: e.type, affixes: e.affixes ? [...e.affixes] : [],
                    active: e.active !== false,
                    dropTargetY: Number.isFinite(e.dropTargetY) ? e.dropTargetY : e.pos.y,
                    entranceTimer: Number.isFinite(e.entranceTimer) ? e.entranceTimer : 0,
                    _entranceStartY: Number.isFinite(e._entranceStartY) ? e._entranceStartY : null,
                    _pendingEntrance: !!e._pendingEntrance,
                    _spawnedThisTurn: !!e._spawnedThisTurn,
                    hasActedThisTurn: !!e.hasActedThisTurn,
                    rewardType: e.rewardType,
                    _pendingRewardType: e._pendingRewardType,
                    _roundStartRewardQueued: !!e._roundStartRewardQueued,
                    _bossDeathLootDispatched: !!e._bossDeathLootDispatched,
                    _breachRewardClaimed: !!e._breachRewardClaimed,
                    ...(march ? {
                        marchEnemyId: e.marchEnemyId, marchTemplateId: e.marchTemplateId,
                        marchEnemyElement: e.marchEnemyElement, ringId: e.ringId,
                    } : {}),
                    isClone: !!e.isClone,
                    baseArchetype: e.baseArchetype || null,
                    gridCols: e.gridCols || 1,
                    gridRows: e.gridRows || 1,
                    footprintCells: e.footprintCells || null,
                    footprintMask: Array.isArray(e.footprintMask) ? e.footprintMask.map(row => [...row]) : null,
                    isWideEnemy: e.isWideEnemy || false,
                    shieldCharges: e.shieldCharges || 0,
                    radiantAegis: e.radiantAegis || 0,
                    radiantAegisMax: e.radiantAegisMax || 0,
                    radiantAegisBroken: e.radiantAegisBroken || false,
                    aegisTutorialMode: e.aegisTutorialMode || false,
                    energyArmorShield: e.energyArmorShield || 0,
                    livingArmorHp: e.livingArmorHp || 0,
                    livingArmorMax: e.livingArmorMax || 0,
                    livingArmorBaseMax: e.livingArmorBaseMax || 0,
                    livingArmorStacked: e.livingArmorStacked || false,
                    livingArmorBroken: e.livingArmorBroken || false,
                    phaseShieldTurn: e._phaseShieldTurn || 0,
                    phaseShieldInitialApplied: e._phaseShieldInitialApplied || false,
                    overloadDamageThisTurn: e._overloadDamageThisTurn || 0,
                    overloadBonusThisTurn: e._overloadBonusThisTurn || 0,
                    carrierCooldown: e._carrierCooldown || 0,
                    temp: e.temp || 0,
                    frozenCount: e.frozenCount || 0,
                    venomStacks: e.venomStacks || 0,
                    wasFrozenLastTurn: !!e._wasFrozenLastTurn,
                    berserked: e.berserked || false,
                    rotationIndex: e.rotationIndex || 0,
                    rotationTurnCount: e.rotationTurnCount || 0,
                    ouroborosOrbitStates: Array.isArray(e.ouroborosOrbitStates)
                        ? e.ouroborosOrbitStates.map(state => ({ ...state }))
                        : [],
                    ouroborosOrbitDisruptions: e.ouroborosOrbitDisruptions || 0,
                    ouroborosOrbitInitialized: e._ouroborosOrbitInitialized || false,
                    ouroborosDamageGateProgress: e._ouroborosDamageGateProgress || 0,
                    ouroborosDamageGateSeq: e._ouroborosDamageGateSeq || 0,
                    swordMarks: e.swordMarks || 0,
                    markTimer: e.markTimer || 0,
                    collisionShape: e.collisionShape || 'aabb',
                    collisionData: null,
                    // Boss 专属
                    bossType: e.bossType,
                    bossName: e.bossName,
                    isBigBoss: e.isBigBoss || false,
                    bossOwnerId: e.bossOwnerId,
                    bossMinionRole: e.bossMinionRole,
                    bossMechanicTags: Array.isArray(e.bossMechanicTags) ? [...e.bossMechanicTags] : [],
                    furnacePressure: e.furnacePressure || 0,
                    furnacePressureThreshold: e.furnacePressureThreshold || 0,
                    viridisSporeBloom: e.viridisSporeBloom || 0,
                    viridisSporeCorrodedTurns: e._viridisSporeCorrodedTurns || 0,
                    teslaFieldPower: e.teslaFieldPower || 0,
                    teslaFieldPowerMax: e.teslaFieldPowerMax || 0,
                    teslaSummonCharge: e._teslaSummonCharge || 0,
                    teslaGroundedTurns: e._teslaGroundedTurns || 0,
                    teslaChargedTurns: e._teslaChargedTurns || 0,
                    teslaGrantedHaste: e._teslaGrantedHaste || false,
                    frostSeamTurns: e.frostSeamTurns || 0,
                    glaciesFrostSeamReduction: e._glaciesFrostSeamReduction || 0,
                    glaciesSeamSkipTurns: e._glaciesSeamSkipTurns || 0,
                    devourerFeedStacks: e.devourerFeedStacks || 0,
                    devourerDigestCooldown: e._devourerDigestCooldown || 0,
                    devourerSummonCooldown: e._devourerSummonCooldown || 0,
                    chimeraFeedStacks: e.chimeraFeedStacks || 0,
                    chimeraInheritedStatusCount: e.chimeraInheritedStatusCount || 0,
                    chimeraHeatStacks: e.chimeraHeatStacks || 0,
                    chimeraFrostStacks: e.chimeraFrostStacks || 0,
                    chimeraRadiantConversions: e.chimeraRadiantConversions || 0,
                    chimeraDigestCooldown: e._chimeraDigestCooldown || 0,
                    chimeraSummonCooldown: e._chimeraSummonCooldown || 0,
                    devourState: e.devourState,
                    devourTimer: e.devourTimer,
                    gapAngle: e.gapAngle,
                    _moveInterval: e._moveInterval,
                    _moveCooldown: e._moveCooldown,
                    _bossVulnerabilityProgress: e._bossVulnerabilityProgress || 0,
                    _bossVulnerabilityVisualRatio: e._bossVulnerabilityVisualRatio || 0,
                    _bossVulnerabilityVisualAttrs: Array.isArray(e._bossVulnerabilityVisualAttrs) ? [...e._bossVulnerabilityVisualAttrs] : [],
                    _bossVulnerabilityExposedTurns: e._bossVulnerabilityExposedTurns || 0,
                    _bossVulnerabilityExposedHits: e._bossVulnerabilityExposedHits || 0,
                    _bossVulnerabilityExposedPart: e._bossVulnerabilityExposedPart || null,
                    _bossVulnerabilitySuppressedEnrage: e._bossVulnerabilitySuppressedEnrage || false,
                    _bossVulnerabilityMode: e._bossVulnerabilityMode,
                    _bossVulnerabilityThreshold: e._bossVulnerabilityThreshold || 0,
                    _bossVulnerabilityThresholdMult: e._bossVulnerabilityThresholdMult || 1,
                    _bossVulnerabilityPendingThresholdGrowth: e._bossVulnerabilityPendingThresholdGrowth || false,
                    _bossVulnerabilityBreakTimer: e._bossVulnerabilityBreakTimer || 0,
                    _bossVulnerabilityRecoverTimer: e._bossVulnerabilityRecoverTimer || 0,
                    // [v15.4 · 05 §A.7] 活体晶石 / rxn 记账（`_rxn*` 敌方回合清零）
                    v154Living: {
                        archetype: typeof e._livingArchetype === 'string' ? e._livingArchetype : null,
                        id: typeof e._livingId === 'string' ? e._livingId : null,
                        cooldown: _v154SaveInt(e._livingCooldown, 0, 0, 99),
                        shotsFired: _v154SaveInt(e._livingShotsFired, 0, 0, 999),
                        spireCharge: _v154SaveInt(e._spireCharge, 0, 0, 9),
                        rxnEscalation: _v154SaveInt(e._rxnEscalation, 0, 0, 8),
                        rxnIds: Array.isArray(e._rxnIds) ? e._rxnIds.filter(id => typeof id === 'string').slice(0, 8) : [],
                        cblDotMult: _v154SaveNum(e._cblDotMult, 1, 0, 1e6),
                        ledgerMult: _v154SaveNum(e._cblLedgerMult, 1, 1, 1e6),
                        crystalFractureTurns: _v154SaveInt(e.crystalFractureTurns, 0, 0, 9),
                    },
                };
                // 序列化 collisionData（将 Vec2 转为 {x,y}）
                if (e.collisionData) {
                    if (e.collisionShape === 'polygon') {
                        d.collisionData = {
                            vertices: (e.collisionData.vertices || []).map(v => ({ x: v.x, y: v.y }))
                        };
                    } else if (e.collisionShape === 'arc') {
                        d.collisionData = {
                            radius: e.collisionData.radius,
                            startAngle: e.collisionData.startAngle,
                            endAngle: e.collisionData.endAngle,
                            thickness: e.collisionData.thickness,
                        };
                    }
                }
                return d;
            });

            // @section:save_board_snapshot - 确定性钉盘几何快照
            // A gathering checkpoint owns the exact generated board. Persist
            // geometry as well as type state so reload cannot reroll pink pegs,
            // reward lanes, barriers or random special-slot placement.
            const pegsData = (this.pegs || []).map(p => ({
                x: p.pos?.x,
                y: p.pos?.y,
                type: p.type,
                level: p.level || 1,
                frozenTurns: p.frozenTurns || 0,
                row: p.row,
                col: p.col,
                mirrorIdx: Number.isInteger(p.mirrorIdx) ? p.mirrorIdx : -1,
                shape: p.shape || 'circle',
                segment: p.segment ? { ...p.segment } : null,
                thickness: Number.isFinite(p.thickness) ? p.thickness : null,
                radius: Number.isFinite(p.radius) ? p.radius : null,
                layoutRole: p.layoutRole || null,
                rewardLaneType: p.rewardLaneType || null,
                moduleSlotIdx: Number.isInteger(p.moduleSlotIdx) ? p.moduleSlotIdx : null,
                modulePegIdx: Number.isInteger(p.modulePegIdx) ? p.modulePegIdx : null,
                infusedRuneId: p.infusedRuneId || null,
                fusionSourceLevel: Number.isFinite(p.fusionSourceLevel) ? p.fusionSourceLevel : null,
            }));
            const specialSlotsData = (this.specialSlots || []).map(slot => ({
                x: slot.x,
                y: slot.y,
                x2: slot.x2,
                y2: slot.y2,
                type: slot.type,
                persistent: !!slot.persistent,
                activationCooldown: slot.activationCooldown || 0,
                maxSessionCharges: slot.maxSessionCharges || 1,
                layoutRole: slot.layoutRole || null,
                launchSpeed: slot.launchSpeed || 13,
                launchDirection: slot.launchDirection && typeof slot.launchDirection === 'object'
                    ? { ...slot.launchDirection }
                    : slot.launchDirection,
                rotationSpeed: slot.rotationSpeed || 0,
                rodCount: slot.rodCount || 5,
                spinRadius: slot.spinRadius || 18,
                spinVisual: slot.spinVisual !== false,
                initialSpin: slot._spinAngle || 0,
                pegIndex: Number.isInteger(slot.pegIndex) ? slot.pegIndex : null,
                pegIndex2: Number.isInteger(slot.pegIndex2) ? slot.pegIndex2 : null,
                moduleSlotIdx: Number.isInteger(slot.moduleSlotIdx) ? slot.moduleSlotIdx : null,
                hit: !!slot.hit,
            }));
            const bottomRewardZonesData = (this.bottomRewardZones || []).map(zone => ({ ...zone }));

            // @section:save_queue_snapshot - 弹珠与弹药队列快照
            // --- 序列化 marbleQueue（MarbleDefinition 对象）---
            const marbleQueueData = (this.marbleQueue || []).map(m => ({
                type: m.type,
                collected: m.collected ? [...m.collected] : [],
                runeSlots: Array.isArray(m.runeSlots) ? m.runeSlots.map(slot => ({ ...slot })) : [],
                maxRuneSlots: m.maxRuneSlots || 3,
                compiled: m.compiled || false,
                recipe: m.recipe ? { ...m.recipe } : null,
                multicast: m.multicast || 0,
                finalHits: m.finalHits || 0,
            }));
            const marblesPoolData = (this.marblesPool || []).map(m => ({
                type: m.type,
                collected: m.collected ? [...m.collected] : [],
                runeSlots: Array.isArray(m.runeSlots) ? m.runeSlots.map(slot => ({ ...slot })) : [],
                maxRuneSlots: m.maxRuneSlots || 3,
                compiled: m.compiled || false,
                recipe: m.recipe ? { ...m.recipe } : null,
                multicast: m.multicast || 0,
                finalHits: m.finalHits || 0,
            }));
            const ammoQueueData = (this.ammoQueue || []).map(recipe => JSON.parse(JSON.stringify(recipe)));

            // @section:save_state_payload - 版本化运行态载荷
            const state = {
                schema: RUN_STATE_SCHEMA,
                version: RUN_STATE_VERSION,
                resumePoint,
                onboardingRun: this.onboardingRun ? { ...this.onboardingRun } : null,
                runId: this._runId ?? null,
                worldViewport: this._runViewport || captureRunViewport(this),
                temporaryGrant: this._runTemporaryGrant || null,
                isTutorialRun: this._isTutorialRun === true,
                // 基础
                phase: this.phase || 'meta',
                round: this.round,
                score: this.score,
                scoreMultiplier: this.scoreMultiplier || 1.0,
                _roundFirstShotId: this._roundFirstShotId ?? null,
                _mirrorMagazineRound: this._mirrorMagazineRound ?? null,
                _skillCastDamageBuffRound: this._skillCastDamageBuffRound ?? null,
                _potionCastDamageBuffRound: this._potionCastDamageBuffRound ?? null,
                _potionNextShotAttrBoost: this._potionNextShotAttrBoost || 0,
                shotIdCounter: this.shotIdCounter ?? 0,
                // 实体
                enemies: enemiesData,
                projectiles: [],
                pegs: pegsData,
                specialSlots: specialSlotsData,
                bottomRewardZones: bottomRewardZonesData,
                boardBottomY: Number.isFinite(this.boardBottomY) ? this.boardBottomY : 0,
                ammoQueue: ammoQueueData,
                starterLoadoutChosen: this.starterLoadoutChosen !== false,
                starterLoadoutId: this.starterLoadoutId || null,
                ammoHistory: this._ammoHistory || [],
                marbleQueue: marbleQueueData,
                marblesPool: marblesPoolData,
                selectedMarbles: (this.selectedMarbles || []).slice(),
                activeMarbleIndex: this.activeMarbleIndex || 0,
                persistentThreshold: Number.isFinite(this.persistentThreshold)
                    ? this.persistentThreshold
                    : (CONFIG.gameplay.initTriggerThreshold || 1),
                // 遗物
                ownedRelics: (this.ownedRelics || []).slice(),
                pinkPegCount: this.pinkPegCount || 0,
                hasCombatWall: this.hasCombatWall || false,
                unlockedSlots: (this.unlockedSlots || []).slice(),
                slotCount: this.slotCount || 1,
                purchasedSkillIds: (this.purchasedSkillIds || []).slice(), // [技能来源扩展] 持久化商店购买的技能
                equippedSkillIds: (this.equippedSkillIds || []).slice(), // [技能装配] 持久化装备的技能
                seenSkillIds: Array.from(this._seenSkillIds || []), // [技能装配] 持久化池快照，避免读档误判新解锁
                activeRunewordIds: Array.from(this._activeRunewordIds || []), // [技能装配] 持久化激活词条，保证读档后技能池正确
                marbleSizeBonus: this.marbleSizeBonus || 0,
                flatDamageBonus: this.flatDamageBonus || 0,
                playerShield: this.playerShield || 0,
                doomsdayTimerTriggerCount: this._doomsdayTimerTriggerCount || 0,
                // [v2 即时感重塑] 混沌契约伤害倍率（持久化避免存档读档后丢失）
                chaosPactDamageMult: this.chaosPactDamageMult || 1,
                // 药剂炼成（Ver 13.0 默认常驻，贤者药匣改为强化遗物）
                potionAlchemyUnlocked: this.potionAlchemyUnlocked !== false,
                preparedPotionSpell: this.preparedPotionSpell ? JSON.parse(JSON.stringify(this.preparedPotionSpell)) : null,
                knownPotionSpellIds: (this.knownPotionSpellIds || []).slice(),
                potionRecipeHistory: (this.potionRecipeHistory || []).map(item => ({ ...item })).slice(-10),
                potionAlchemyDraft: this._potionAlchemyDraft ? JSON.parse(JSON.stringify(this._potionAlchemyDraft)) : null,
                // 符文
                runeInventory: (this.runeInventory || []).slice(),
                runeGrid: (this.runeGrid || Array(9).fill(null)).slice(),
                activeRunewordEffects: JSON.parse(JSON.stringify(this.activeRunewordEffects || {})),
                // 弹珠解锁
                unlockedWeights: { ...(this.unlockedWeights || {}) },
                guaranteedNextRound: (this.guaranteedNextRound || []).slice(),
                assimilationBoostRounds: _encodeRoundBoostMap(this.assimilationBoostRounds),
                doubleAssimilationBoostRounds: _encodeRoundBoostMap(this.doubleAssimilationBoostRounds),
                pendingSelectionMode: this.pendingSelectionMode ? { ...this.pendingSelectionMode } : null,
                selectionMode: this.selectionMode || 'standard',
                selectionRequiredCount: this.selectionRequiredCount || (CONFIG.gameplay.selectionReq || 3),
                bulletCapBonus: this.bulletCapBonus || 0,
                selectionInjectedRune: this.selectionInjectedRune ? { ...this.selectionInjectedRune } : null,
                selectionPreviewState: this.selectionPreviewState ? { ...this.selectionPreviewState } : null,
                selectionRerollUsed: this.selectionRerollUsed || false,
                relicRerollUsed: this.relicRerollUsed || false,
                relicOverlayReturnState: this.relicOverlayReturnState ? { ...this.relicOverlayReturnState } : null,
                fateMomentContext: this.fateMomentContext ? { ...this.fateMomentContext } : null,
                wavePresetUsage: this._wavePresetUsage ? JSON.parse(JSON.stringify(this._wavePresetUsage)) : {},
                wavePresetIntroShown: this._wavePresetIntroShown ? { ...this._wavePresetIntroShown } : {},
                wavePresetRoundUsed: this._wavePresetRoundUsed || null,
                directorScriptUsage: this._directorScriptUsage ? JSON.parse(JSON.stringify(this._directorScriptUsage)) : {},
                directorLastScriptId: this._directorLastScriptId || null,
                replaceAmmoContext: this.replaceAmmoContext ? JSON.parse(JSON.stringify(this.replaceAmmoContext)) : null, // [ammo-replace]
                ammoVault: ensureAmmoVault(this).map(r => JSON.parse(JSON.stringify(r))), // [v11.0-M2 弹药库存]
                _chargedAmmoQueue: this._chargedAmmoQueue ? this._chargedAmmoQueue.map(r => JSON.parse(JSON.stringify(r))) : null, // [ammo-replace]
                _lastFiredAmmoSnapshot: this._lastFiredAmmoSnapshot ? this._lastFiredAmmoSnapshot.map(r => JSON.parse(JSON.stringify(r))) : null, // [bullet-charge-fix]
                _carryOverAmmo: this._carryOverAmmo ? this._carryOverAmmo.map(r => JSON.parse(JSON.stringify(r))) : null,
                // [Ver 13.1/13.3] 概率淬火、R3 首炼券与已觉醒超凡形态持久化
                runRefineCount: Number.isFinite(this.runRefineCount) ? Math.max(0, Math.floor(this.runRefineCount)) : 0,
                firstRefineTicket: !!this.firstRefineTicket,
                firstRefineTicketGranted: !!this._firstRefineTicketGranted,
                discoveredRefinementForms: Array.isArray(this.discoveredRefinementForms) ? [...this.discoveredRefinementForms] : [],
                scorchedCells: Array.isArray(this.scorchedCells) ? JSON.parse(JSON.stringify(this.scorchedCells)) : [],
                icePillars: Array.isArray(this.icePillars) ? JSON.parse(JSON.stringify(this.icePillars)) : [],
                // Boss 系统
                bossHistory: (this.bossHistory || []).slice(),
                _pendingBossSpawn: this._pendingBossSpawn ? { ...this._pendingBossSpawn } : null,
                _nextBossRound: this._nextBossRound || null,
                _lastBossSpawnRound: this._lastBossSpawnRound || null,
                _bossSpawnCount: this._bossSpawnCount || 0,
                directorSeenAffixes: this.directorSeenAffixes ? [...this.directorSeenAffixes] : [],
                _pendingBossRelic: this._pendingBossRelic || false,
                _pendingRelicEvent: this._pendingRelicEvent || false,
                pendingRoundStartRewards: (this.pendingRoundStartRewards || []).map(item => ({ ...item })),
                resolvedRoundStartRewardIds: Array.from(this._resolvedRoundStartRewardIds || []),
                roundStartRewardSequence: this._roundStartRewardSequence || 0,
                roundStartResolver: {
                    active: false,
                    currentRewardId: null,
                    totalCount: this._roundStartResolverTotalCount || 0,
                },
                overlayState: null,
                marblePackGrindActive: !!this._marblePackGrindActive,
                marblePackGrindKey: this._marblePackGrindKey || null,
                pendingWorkshopPacks: this.pendingWorkshopPacks
                    ? JSON.parse(JSON.stringify(this.pendingWorkshopPacks))
                    : [],
                workshopState: this.workshopState
                    ? JSON.parse(JSON.stringify(this.workshopState))
                    : null,
                workshopRun: this.workshopRun || null,
                workshopBattleReturn: this._workshopBattleReturn || null,
                appliedWorkshopPurchaseIds: Array.from(this._appliedWorkshopPurchaseIds || []),
                // 难度
                postBossMultiplier: this.postBossMultiplier || 1.0,
                postBossSurgeRoundsLeft: this.postBossSurgeRoundsLeft || 0,
                postBossRoundsLeft: this.postBossRoundsLeft || 0,
                nextRoundHpMultiplier: this.nextRoundHpMultiplier || 1,
                difficultyGrowthFactor: this.difficultyGrowthFactor || 1.0,
                variantLevels: { ...(this.variantLevels || {}) },
                // 钉盘形态
                currentRows: this.currentRows || 0,
                boardLayout: this.boardLayout || 'default',
                ownedBoardLayouts: this.ownedBoardLayouts || [],
                _lastUnlockedSlotType: this._lastUnlockedSlotType || null,
                unlockedModuleTypes: (this.unlockedModuleTypes || []).slice(),
                unlockedModuleSlots: this.unlockedModuleSlots || CONFIG.gameplay.moduleDefaultSlots || 3,
                currentModuleLayout: this.currentModuleLayout ? JSON.parse(JSON.stringify(this.currentModuleLayout)) : null,
                ownedModuleComponents: this.ownedModuleComponents ? JSON.parse(JSON.stringify(this.ownedModuleComponents)) : [],
                pinboardCollectionVersion: this.pinboardCollectionVersion || 1,
                pinboardPacks: (this.pinboardPacks || []).map(pack => ({ ...pack })),
                pinboardCleaners: this.pinboardCleaners || 0,
                pinboardStarterSeeded: this.pinboardStarterSeeded === true,
                pinboardBonusStage: this.pinboardBonusStage || null,
                pinboardStartUpgradesApplied: this.pinboardStartUpgradesApplied === true,
                pendingFusions: (this.pendingFusions || []).map(f => ({ ...f })),
                campaignMode: march ? 'campaign_100f' : (this.campaignMode || 'standard_20f'),
                pendingGrindMaterialPacks: Array.isArray(this.pendingGrindMaterialPacks) ? JSON.parse(JSON.stringify(this.pendingGrindMaterialPacks)) : [],
                narrativeProgress: ensureNarrativeProgress(this),
                // 局内商店经济
                runFragments: this.runFragments || 0,
                runShopInventory: this.runShopInventory ? JSON.parse(JSON.stringify(this.runShopInventory)) : [],
                ...readRunEconomy(this),
                plinkoFever: this.plinkoFever || null,
                wallHp: this.wallHp, wallMaxHp: this.wallMaxHp,
                _runShopOpenedRound: this._runShopOpenedRound || -1,
                runShopNextOfferRound: this.runShopNextOfferRound || null,
                runShopActiveUntilRound: this.runShopActiveUntilRound || 0,
                runShopLastArrivalRound: this.runShopLastArrivalRound || 0,
                runShopScheduleStartRound: this.runShopScheduleStartRound || 1,
                runShopScheduleGap: this.runShopScheduleGap || 0,
                runShopStarterBoostClaimed: !!this.runShopStarterBoostClaimed,
                runShopStarterBoostDamageAmount: this.runShopStarterBoostDamageAmount || 0,
                runShopStarterBoostDamageRounds: this.runShopStarterBoostDamageRounds || 0,
                _runShopInventoryGeneratedForRound: this._runShopInventoryGeneratedForRound || 0,
                _runShopItemSequence: this._runShopItemSequence || 0,
                // 技能
                skillPoints: this.skillPoints || 0,
                firstSkillChargeUnlocked: !!this.firstSkillChargeUnlocked,
                ...(march ? { campaignLastSpGrantRound: this._lastSpGrantRound || 0 } : {}),
                skillLevels: (this.skillLevels && typeof this.skillLevels === 'object') ? { ...this.skillLevels } : {},
                activeSkills: (this.activeSkills || []).map(sk => sk.id || sk),
                skillChargeActualValue: Number.isFinite(this.skillChargeActualValue) ? this.skillChargeActualValue : 0,
                skillChargeTempValue: Number.isFinite(this.skillChargeTempValue) ? this.skillChargeTempValue : 0,
                skillChargeLevel: Number.isFinite(this.skillChargeLevel) ? this.skillChargeLevel : 0,
                // [v15.4 · 05 §A.7] CBL 五层 / 技能联动 / 晶石（唯一持久化字段表）
                pinboardComboMult: _v154SaveNum(this.pinboardComboMult, 1, 1, 4),
                pinboardSpChargeBank: _v154SaveNum(this.pinboardSpChargeBank, 0, 0, 2),
                pinballCrystalBank: _v154SaveInt(this.pinballCrystalBank, 0, 0, 2),
                cblBuildTier: _v154SaveInt(this.cblBuildTier, 0, 0, 3),
                pinboardResonanceSnapshot: _v154SaveNum(this.pinboardResonanceSnapshot, 1, 1, 4),
                crystalResonance: _v154SaveInt(this.crystalResonance, 0, 0, 12),
                crystalResonancePinBank: _v154SaveInt(this.crystalResonancePinBank, 0, 0, 2),
                crystalSilt: _v154SaveInt(this.crystalSilt, 0, 0, 3),
                crystalResonanceShots: _v154SaveInt(this.crystalResonanceShots, 0, 0, 9999),
                skillOverclock: {
                    charges: _v154SaveInt(this.skillOverclock?.charges, 0, 0, 3),
                    gainedThisRound: _v154SaveInt(this.skillOverclock?.gainedThisRound, 0, 0, 2),
                    lastGainRound: _v154SaveInt(this.skillOverclock?.lastGainRound, 0, 0, 9999),
                    jackpotRound: _v154SaveInt(this.skillOverclock?.jackpotRound, 0, 0, 9999),
                },
                skillSynergyTierPeak: _v154SaveInt(this.skillSynergyTierPeak, 0, 0, 3),
                catalystStacks: _v154SaveInt(this.catalystStacks, 0, 0, 10),
                resonanceBurst: {
                    active: this.resonanceBurst?.active === true,
                    shotsLeft: _v154SaveInt(this.resonanceBurst?.shotsLeft, 0, 0, 8),
                    bonus: _v154SaveNum(this.resonanceBurst?.bonus, 0, 0, 8),
                    openedTurn: _v154SaveInt(this.resonanceBurst?.openedTurn, 0, 0, 9999),
                },
                skillTurnState: {
                    turnId: _v154SaveInt(this.skillTurnState?.turnId, 0, 0, 99999),
                    overclockedCasts: _v154SaveInt(this.skillTurnState?.overclockedCasts, 0, 0, 99),
                    reflectsThisTurn: _v154SaveInt(this.skillTurnState?.reflectsThisTurn, 0, 0, 2),
                    burstOpened: this.skillTurnState?.burstOpened === true,
                },
                parryWindow: (this.parryWindow && Number(this.parryWindow.remaining) > 0)
                    ? {
                        remaining: _v154SaveInt(this.parryWindow.remaining, 0, 0, 9),
                        expiresAtEnemyTurnEnd: this.parryWindow.expiresAtEnemyTurnEnd !== false,
                    }
                    : null,
                // §A.7：`enemyProjectiles` 只存 `telegraph` 态（flight/reflected 被门禁拦下）
                enemyProjectiles: (Array.isArray(this.enemyProjectiles) ? this.enemyProjectiles : [])
                    .filter(shot => shot && shot.state === 'telegraph')
                    .map(shot => ({
                        archetype: typeof shot.archetype === 'string' ? shot.archetype : null,
                        ownerId: typeof shot.ownerId === 'string' ? shot.ownerId : null,
                        lane: Number.isFinite(shot.lane) ? shot.lane : null,
                        hp: _v154SaveInt(shot.hp, 1, 1, 99),
                        damage: _v154SaveInt(shot.damage, 1, 1, 99),
                        crystalCharge: _v154SaveInt(shot.crystalCharge, 1, 1, 9),
                        state: 'telegraph',
                        telegraphFrames: _v154SaveInt(shot.telegraphFrames, 0, 0, 600),
                        x: _v154SaveNum(shot.x, 0),
                        y: _v154SaveNum(shot.y, 0),
                        vx: _v154SaveNum(shot.vx, 0),
                        vy: _v154SaveNum(shot.vy, 0),
                        speed: _v154SaveNum(shot.speed, 2, 0.2, 40),
                        radius: _v154SaveNum(shot.radius, 9, 1, 60),
                        lifeFrames: _v154SaveInt(shot.lifeFrames, 600, 60, 600),
                        age: 0,
                        shape: typeof shot.shape === 'string' ? shot.shape : 'diamond',
                        color: typeof shot.color === 'string' ? shot.color : '#e879f9',
                        splitOnIntercept: _v154SaveInt(shot.splitOnIntercept, 0, 0, 8),
                        splitOnParry: _v154SaveInt(shot.splitOnParry, 0, 0, 8),
                        filled: 0,
                    })),
                shopChargeUsedRound: this._shopChargeUsedRound === this.round ? this.round : null,
                windAnchors: (this.windAnchors || []).map(anchor => ({
                    ...anchor,
                    bulletConfig: anchor.bulletConfig ? { ...anchor.bulletConfig } : null,
                })),
                stormCores: (this.stormCores || []).map(core => ({
                    ...core,
                    pos: { x: core.pos?.x, y: core.pos?.y },
                    bulletConfig: core.bulletConfig ? { ...core.bulletConfig } : null,
                })),
                // 统计
                runKillCount: this.runKillCount || 0,
                runDamageTotal: this.runDamageTotal || 0,
                runDamagePartial: this.runDamagePartial === true,
                runewordKillCount: this.runewordKillCount || 0,
                prevRoundCleared: !!this._prevRoundCleared,
                runRuneFragmentsGained: this.runRuneFragmentsGained || 0,
                bossDefeatedLog: (this.bossDefeatedLog || []).slice(),
                roundDamageHistory: (this.roundDamageHistory || []).slice(),
                shotDamageHistory: (this.shotDamageHistory || []).slice(),
                prevRoundDamage: this.prevRoundDamage || 0,
                // 遗物选择计数
                relicSelectionCount: this.relicSelectionCount || 0,
                // [动态掉落与保底系统 V2] 存档计数器
                essenceSpawnMissCount: this.essenceSpawnMissCount || 0,
                relicSpawnMissCount: this.relicSpawnMissCount || 0,
                emergencyCooldown: this.emergencyCooldown || 0,
                // [V3 动态遗物保底] 存档动态阈值
                nextRelicPityThreshold: this.nextRelicPityThreshold || 15,
                // 时间戳
                savedAt: Date.now(),
            };
            if (march) state.worldMarch = worldMarch;
            if (resumeWorkshopCombat) state.phase = 'combat';
            if (options?.pauseMenu && !this.sys_validateRunStatePayload(state).valid) return false;
            // @section:save_atomic_commit - 原子写入与结果反馈
            localStorage.setItem('echo_alchemist_run_state', JSON.stringify(state));
            // The checkpoint is durable. Cleanup cannot turn a committed gift into a failed claim.
            try {
                if (resumePoint === 'combat_idle') {
                    this._shopChargeCheckpoint = { runId: state.runId, binding: workshopGetCheckpointBinding(state) };
                }
                this._combatCheckpointSavedAt = resumePoint === 'combat_idle' ? state.savedAt : null;
                if (consumeTemporaryGrant(this.saveData, state.temporaryGrant)) this.sys_saveData();
                localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            } catch (error) {
                console.warn('[RunSave] 存档成功，检查点清理未完成', error);
            }
            console.log(`[RunSave] 回合 ${this.round} 存档成功`);
            return true;
        } catch (e) {
            console.error('[RunSave] 存档失败:', e);
            return false;
        }
    },

    /**
     * @method sys_clearRunState
     * @description 清除局内存档（游戏结束或新开一局时调用）。
     */
    sys_clearRunState() {
        if (isReplay(this)) return false;
        this.sys_invalidateRunLifecycle('clear_run_state');
        if (!clearCampaignMarchRuntime(this)) localStorage.removeItem('echo_alchemist_run_state');
        this._shopChargeCheckpoint = null;
        this._runTemporaryGrant = undefined;
        this.meta_applyUpgrades();
        localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        this._appliedWorkshopPurchaseIds = new Set();
        console.log('[RunSave] 局内存档已清除');
    },

    /**
     * @method sys_hasRunState
     * @description 检查是否存在可恢复的局内存档。
     * @returns {boolean}
     */
    sys_hasRunState() {
        return this.sys_getRunStateSummary({ discardInvalid: true }).valid;
    },

    /**
     * @method sys_loadRunState
     * @description 从 localStorage 读取局内存档并恢复游戏状态，然后进入选牌阶段。
     * 由 meta_continueRun() 调用。
     */
    sys_loadRunState() {
        if (isReplay(this)) return false;

        // @section:load_preflight_reset - 校验与安全重置
        const summary = this.sys_getRunStateSummary({ discardInvalid: true });
        if (!summary.valid) return false;
        this._runStateRestoreActive = true;
        try {
            let state = summary.state;
            let workshopRecoveryNotice = null;
            if (typeof this.sys_applyWorkshopPurchaseJournal === 'function') {
                const journalRestore = this.sys_applyWorkshopPurchaseJournal(state);
                if (journalRestore.applied) {
                    state = journalRestore.state;
                    workshopRecoveryNotice = `商店购买已恢复到上一个安全检查点（${journalRestore.appliedCount || 1} 笔）`;
                    if (journalRestore.persistenceWarning) {
                        workshopRecoveryNotice += '，但写回存档失败';
                    }
                } else if (journalRestore.reason && journalRestore.reason !== 'missing') {
                    workshopRecoveryNotice = journalRestore.reason === 'checkpoint_mismatch'
                        ? '商店购买记录属于另一份战局，已忽略并回到当前安全检查点'
                        : '商店购买记录失效，已使用上一个安全检查点';
                }
            }
            const savedPhase = state.phase || null;
            const resumePoint = state.resumePoint;

            // --- 先重置游戏（清空实体、重置 UI）---
            this.sys_resetGame();
            this._runId = getSavedRunId(state);
            if (this.canvas) {
                this.sys_resize();
                this._runViewport = restoreRunViewport(state, captureRunViewport(this), CONFIG.gameplay);
                this.sys_resize();
            }
            // 注入局外升级（确保 CONFIG 参数正确）
            // v2 saves predating this field keep their actual saved pegs and no new grant.
            this._runTemporaryGrant = state.temporaryGrant || null;
            this.meta_applyUpgrades();
            // Only the tutorial scheduler can put the first boss at round 2.
            const legacyTutorialSchedule = state.isTutorialRun === undefined && state.round <= 5
                && ((state._bossSpawnCount === 0 && state._nextBossRound === 2 && state.round <= 2)
                    || (state._bossSpawnCount === 1 && state._lastBossSpawnRound === 2));
            this._isTutorialRun = state.isTutorialRun === true || legacyTutorialSchedule;
            if (this._isTutorialRun) {
                this._tutorialInitWindPegs = TUTORIAL_START_PEGS_PER_TYPE;
                this._tutorialInitSwordPegs = TUTORIAL_START_PEGS_PER_TYPE;
            }

            // @section:load_core_progression - 基础遗物符文选择态
            // --- 恢复基础字段 ---
            this.round = state.round || 1;
            this.score = state.score || 0;
            this.scoreMultiplier = state.scoreMultiplier || 1.0;
            this._mirrorMagazineRound = state._mirrorMagazineRound ?? null;
            this._skillCastDamageBuffRound = state._skillCastDamageBuffRound ?? null;
            this._potionCastDamageBuffRound = state._potionCastDamageBuffRound ?? null;
            this._potionNextShotAttrBoost = state._potionNextShotAttrBoost === 2 ? 2 : 0;
            this._roundFirstShotId = Number.isSafeInteger(state._roundFirstShotId)
                && state._roundFirstShotId >= 0 ? state._roundFirstShotId : null;
            const savedShotCounter = Number.isSafeInteger(state.shotIdCounter) ? state.shotIdCounter : 0;
            this.shotIdCounter = Math.max(savedShotCounter, (this._roundFirstShotId ?? -1) + 1);
            this.ammoQueue = (state.ammoQueue || []).map(recipe => JSON.parse(JSON.stringify(recipe)));
            this.ammoVault = Array.isArray(state.ammoVault) ? state.ammoVault.map(recipe => JSON.parse(JSON.stringify(recipe))) : [];
            // Legacy saves already have a live build. Never grant a second starter over it.
            this.starterLoadoutChosen = state.starterLoadoutChosen !== false || state.round > 1;
            this.starterLoadoutId = state.starterLoadoutId || null;
            const excess = state.workshopRun?.baseMagazine?.slice(3) || [];
            if (excess.length) this.ammoVault.push(...workshopCloneRecipes(excess));
            if (state.resumePoint === 'combat_idle') {
                const spare = this.ammoQueue.splice(3);
                if (!excess.length) this.ammoVault.push(...spare);
            }
            // [Ver 13.1/13.3] 恢复概率淬火计数、R3 首炼券、已觉醒超凡形态与战场持续网格实体
            this.runRefineCount = Number.isFinite(state.runRefineCount) ? Math.max(0, Math.floor(state.runRefineCount)) : 0;
            this.firstRefineTicket = !!state.firstRefineTicket;
            this._firstRefineTicketGranted = typeof state.firstRefineTicketGranted === 'boolean'
                ? state.firstRefineTicketGranted
                : (this.firstRefineTicket || (Number(state.round) || 1) >= 4);
            this.discoveredRefinementForms = Array.isArray(state.discoveredRefinementForms)
                ? state.discoveredRefinementForms.filter(k => typeof k === 'string')
                : [];
            this.scorchedCells = Array.isArray(state.scorchedCells) ? JSON.parse(JSON.stringify(state.scorchedCells)) : [];
            this.icePillars = Array.isArray(state.icePillars) ? JSON.parse(JSON.stringify(state.icePillars)) : [];
            this.swordWalls = [];
            this.lightningRods = [];

            // --- 恢复遗物 ---
            this.ownedRelics = (state.ownedRelics || []).slice();
            this.pinkPegCount = state.pinkPegCount || 0;
            this.hasCombatWall = state.hasCombatWall || false;
            this.unlockedSlots = Array.from(new Set(['multicast', 'skill_point', ...((state.unlockedSlots || []).filter(Boolean))]));
            this.slotCount = Math.max(2, Number(state.slotCount) || 2);
            this.purchasedSkillIds = (state.purchasedSkillIds || []).slice(); // [技能来源扩展] 恢复商店购买的技能
            this.equippedSkillIds = (state.equippedSkillIds || []).slice(); // [技能装配] 恢复装备的技能
            this._seenSkillIds = new Set(state.seenSkillIds || []); // [技能装配] 恢复池快照
            this._activeRunewordIds = new Set(state.activeRunewordIds || []); // [技能装配] 恢复激活词条，保证首次重算技能池正确
            // [v13.0] 恢复渐进解锁与技能等级；旧存档若已有 round>=2 或 skillPoints>0 平滑视为已觉醒
            if (typeof state.firstSkillChargeUnlocked === 'boolean') {
                this.firstSkillChargeUnlocked = state.firstSkillChargeUnlocked;
            } else {
                this.firstSkillChargeUnlocked = (Number(state.round) || 1) >= 2
                    || (Number(state.skillPoints) || 0) > 0
                    || (Number(state.skillChargeLevel) || 0) > 0;
            }
            this.skillLevels = (state.skillLevels && typeof state.skillLevels === 'object' && !Array.isArray(state.skillLevels))
                ? { ...state.skillLevels }
                : {};
            // [技能装配] 读档后重算技能池/装配（不弹编辑器），保持 activeSkills 与 UI 一致
            if (typeof this.combat_recomputeActiveSkills === 'function') {
                this.combat_recomputeActiveSkills({ allowEditorPopup: false });
            }
            this.marbleSizeBonus = state.marbleSizeBonus || 0;
            this.flatDamageBonus = state.flatDamageBonus || 0;
            this.playerShield = state.playerShield || 0;
            this._doomsdayTimerTriggerCount = state.doomsdayTimerTriggerCount || 0;
            this.chaosPactDamageMult = state.chaosPactDamageMult || 1;
            this.potionAlchemyUnlocked = true; // [v13.0] 符文炼药默认常驻开放（旧存档亦平滑开启）
            this.preparedPotionSpell = state.preparedPotionSpell ? JSON.parse(JSON.stringify(state.preparedPotionSpell)) : null;
            this.knownPotionSpellIds = (state.knownPotionSpellIds || []).slice();
            this.potionRecipeHistory = (state.potionRecipeHistory || []).slice();
            this._potionAlchemyDraft = state.potionAlchemyDraft ? JSON.parse(JSON.stringify(state.potionAlchemyDraft)) : null;
            if (this._potionAlchemyDraft && Array.isArray(this._potionAlchemyDraft.consumedRunes)
                && this._potionAlchemyDraft.consumedRunes.length > 0) {
                this._potionAlchemyDraft.restoredFromSave = true;
            }
            this._selectedPotionRuneIndices = new Set();

            // --- 恢复符文 ---
            this.runeInventory = (state.runeInventory || []).slice();
            this.runeGrid = (state.runeGrid || Array(9).fill(null)).slice();
            this.activeRunewordEffects = JSON.parse(JSON.stringify(state.activeRunewordEffects || {}));

            // --- 恢复弹珠解锁 ---
            this.unlockedWeights = { ...(state.unlockedWeights || {}) };
            this.guaranteedNextRound = (state.guaranteedNextRound || []).slice();
            this.assimilationBoostRounds = _decodeRoundBoostMap(state.assimilationBoostRounds);
            this.doubleAssimilationBoostRounds = _decodeRoundBoostMap(
                state.doubleAssimilationBoostRounds || state.assimilationBoostRounds
            );
            this.pendingSelectionMode = state.pendingSelectionMode ? { ...state.pendingSelectionMode } : null;
            this.selectionMode = state.selectionMode || 'standard';
            this.bulletCapBonus = state.bulletCapBonus || 0;
            this.selectionRequiredCount = Math.min(CONFIG.gameplay.selectionReq || 3, state.selectionRequiredCount || (CONFIG.gameplay.selectionReq || 3));
            this.selectionInjectedRune = state.selectionInjectedRune ? { ...state.selectionInjectedRune } : null;
            this.selectionPreviewState = state.selectionPreviewState ? { ...state.selectionPreviewState } : null;
            this.selectionRerollUsed = state.selectionRerollUsed || false;
            this.relicRerollUsed = state.relicRerollUsed || false;
            this.relicOverlayReturnState = state.relicOverlayReturnState ? { ...state.relicOverlayReturnState } : null;
            this.fateMomentContext = state.fateMomentContext ? { ...state.fateMomentContext } : null;
            this._wavePresetUsage = state.wavePresetUsage ? JSON.parse(JSON.stringify(state.wavePresetUsage)) : {};
            this._wavePresetIntroShown = state.wavePresetIntroShown ? { ...state.wavePresetIntroShown } : {};
            this._wavePresetRoundUsed = state.wavePresetRoundUsed || null;
            this._directorScriptUsage = state.directorScriptUsage ? JSON.parse(JSON.stringify(state.directorScriptUsage)) : {};
            this._directorLastScriptId = state.directorLastScriptId || null;
            this.replaceAmmoContext = state.replaceAmmoContext ? JSON.parse(JSON.stringify(state.replaceAmmoContext)) : null; // [ammo-replace]
            this._chargedAmmoQueue = state._chargedAmmoQueue ? state._chargedAmmoQueue.map(r => JSON.parse(JSON.stringify(r))) : null; // [ammo-replace]
            if (this.replaceAmmoContext && this.replaceAmmoContext.active) {
                const newRecipes = this.replaceAmmoContext.newRecipes || [];
                const chargedRecipes = this.replaceAmmoContext.chargedRecipes || [];
                const allRecipes = newRecipes.concat(chargedRecipes);
                const bulletCap = (CONFIG.gameplay.selectionReq || 3);
                const maxSelect = Math.min(bulletCap, allRecipes.length);
                const hasSavedSelection = Array.isArray(this.replaceAmmoContext.selectedIndices);
                let selected = hasSavedSelection
                    ? this.replaceAmmoContext.selectedIndices.slice()
                    : [];
                if (!hasSavedSelection && Number.isInteger(this.replaceAmmoContext.selectedIndex)) {
                    selected = [this.replaceAmmoContext.selectedIndex];
                }
                selected = [...new Set(selected.filter(i => i >= 0 && i < allRecipes.length))].slice(0, maxSelect);
                if (!hasSavedSelection) {
                    for (let i = newRecipes.length; i < allRecipes.length && selected.length < maxSelect; i++) {
                        if (!selected.includes(i)) selected.push(i);
                    }
                    for (let i = 0; i < allRecipes.length && selected.length < maxSelect; i++) {
                        if (!selected.includes(i)) selected.push(i);
                    }
                }
                this.replaceAmmoContext.selectedIndices = selected;
                delete this.replaceAmmoContext.selectedIndex;
            }
            this._lastFiredAmmoSnapshot = state._lastFiredAmmoSnapshot ? state._lastFiredAmmoSnapshot.map(r => JSON.parse(JSON.stringify(r))) : null; // [bullet-charge-fix]
            this._carryOverAmmo = state._carryOverAmmo ? state._carryOverAmmo.map(r => JSON.parse(JSON.stringify(r))) : null;
            this._appliedWorkshopPurchaseIds = new Set(state.appliedWorkshopPurchaseIds || []);
            restoreAmmoHistory(this, state.ammoHistory);
            if (typeof this.workshop_restorePersistedState === 'function') {
                this.workshop_restorePersistedState(
                    state.pendingWorkshopPacks || [],
                    state.workshopState || null
                );
            } else {
                this.pendingWorkshopPacks = [];
                this.workshopState = null;
            }
            this.workshop_restoreRun?.(state.workshopRun, state.workshopBattleReturn, state.savedAt, state);

            // @section:load_reward_director - 奖励队列与导演状态
            // --- 恢复 Boss 系统 ---
            this.bossHistory = (state.bossHistory || []).slice();
            this._pendingBossSpawn = state._pendingBossSpawn ? { ...state._pendingBossSpawn } : null;
            this._bossSpawnCount = readSavedBossCount(state);
            this._nextBossRound = resolveBossScheduleOnLoad(
                {
                    round: this.round,
                    _bossSpawnCount: this._bossSpawnCount,
                    _pendingBossSpawn: this._pendingBossSpawn,
                    isTutorialRun: this._isTutorialRun,
                },
                ENEMY_CURVE_CONFIG,
                CONFIG.balance?.bossRounds
            );
            this._lastBossSpawnRound = state._lastBossSpawnRound || null;
            this.directorSeenAffixes = new Set(state.directorSeenAffixes || []);
            this._pendingBossRelic = state._pendingBossRelic || false;
            this._pendingRelicEvent = state._pendingRelicEvent || false;
            this.pendingRoundStartRewards = (state.pendingRoundStartRewards || []).map(item => ({
                ...item,
                type: item && item.type === 'essence' ? 'marble_pack' : item.type,
                packId: item && item.packId ? item.packId : 'mixed',
            }));
            this._resolvedRoundStartRewardIds = new Set(state.resolvedRoundStartRewardIds || []);
            this._roundStartRewardSequence = state.roundStartRewardSequence || 0;
            this._roundStartResolverTotalCount = state.roundStartResolver?.totalCount || this.pendingRoundStartRewards.length;
            this._roundStartResolverActive = false;
            this._roundStartResolverCurrentRewardId = null;
            this._roundStartCheckpointReady = state.resumePoint === 'round_start';
            this._marblePackGrindActive = !!state.marblePackGrindActive && state.resumePoint === 'gathering_idle';
            this._marblePackGrindKey = state.marblePackGrindKey || null;
            if ((state._pendingRelicEvent || state._pendingBossRelic) && !this.pendingRoundStartRewards.some(item => item && item.type === 'relic')) {
                this.pendingRoundStartRewards.push({ type: 'relic', amount: 0, source: 'legacy_save', round: state.round || 1, enemyType: null, enemyMaxHp: 0 });
            }

            // --- 恢复难度 ---
            this.postBossMultiplier = state.postBossMultiplier || 1.0;
            this.postBossSurgeRoundsLeft = state.postBossSurgeRoundsLeft || 0;
            this.postBossRoundsLeft = state.postBossRoundsLeft || 0;
            this.nextRoundHpMultiplier = state.nextRoundHpMultiplier || 1;
            this.difficultyGrowthFactor = state.difficultyGrowthFactor || 1.0;
            this.variantLevels = { ...(state.variantLevels || { flying_sword: 1 }) };

            // @section:load_modules_economy - 模块商店技能与统计
            // --- 恢复钉盘形态 ---
            this.currentRows = state.currentRows || 0;
            this.boardLayout = state.boardLayout || 'default';
            this.ownedBoardLayouts = Array.isArray(state.ownedBoardLayouts) ? state.ownedBoardLayouts : [];
            this._lastUnlockedSlotType = state._lastUnlockedSlotType || null;
            this.unlockedModuleTypes = Array.isArray(state.unlockedModuleTypes)
                ? state.unlockedModuleTypes.slice()
                : [];
            {
                const totalSlots = (CONFIG.gameplay.moduleCols || 4) * (CONFIG.gameplay.moduleRows || 3);
                const defaultSlots = CONFIG.gameplay.moduleDefaultSlots || 3;
                const savedSlots = Number.isFinite(state.unlockedModuleSlots) ? state.unlockedModuleSlots : 0;
                // 旧存档可能停留在 3/6 槽初始盘；低于当前默认值时自动抬到新版 2x5。
                this.unlockedModuleSlots = Math.min(totalSlots, Math.max(
                    defaultSlots,
                    savedSlots,
                    this.unlockedModuleSlots || 0
                ));
                this.currentModuleLayout = ensureModuleLayoutInstances(
                    state.currentModuleLayout || this.currentModuleLayout,
                    totalSlots,
                    this.unlockedModuleSlots
                );
            }
            this.ownedModuleComponents = normalizeModuleInventory(state.ownedModuleComponents || []);
            this.pinboardPacks = Array.isArray(state.pinboardPacks) ? state.pinboardPacks.map(pack => ({ ...pack })) : [];
            this.pinboardCleaners = Number.isSafeInteger(state.pinboardCleaners) && state.pinboardCleaners > 0 ? state.pinboardCleaners : 0;
            // Earlier checkpoints already contain their physical board. Preserve its attributes on resume.
            this.pinboardStarterSeeded = state.pinboardCollectionVersion == null || state.pinboardStarterSeeded === true;
            this.pinboardBonusStage = state.pinboardBonusStage || state.workshopState?.packageId || null;
            this.pinboardStartUpgradesApplied = state.pinboardCollectionVersion == null || state.pinboardStartUpgradesApplied === true;
            if (!Object.prototype.hasOwnProperty.call(state, 'ownedModuleComponents') && Array.isArray(state.unlockedModuleTypes)) {
                const starterTypes = new Set(['std_stagger', 'dense_stagger', 'rune_lattice', 'bouncer', 'funnel']);
                for (const moduleId of state.unlockedModuleTypes) {
                    if (!starterTypes.has(moduleId)) {
                        this.ownedModuleComponents = addModuleComponentToInventory(this.ownedModuleComponents, moduleId);
                    }
                }
            }
            this.ownedModuleComponents = collectModuleLayoutOverflow(this.currentModuleLayout, this.ownedModuleComponents);
            this.pendingFusions = (state.pendingFusions || []).map(f => ({ ...f }));
            this.campaignMode = state.campaignMode || 'standard_20f';
            const savedGuide = state.onboardingRun;
            if (savedGuide && savedGuide.runId === this._runId && !this._isTutorialRun
                && this.campaignMode === 'standard_20f') {
                this.onboardingRun = { ...savedGuide, active: savedGuide.active === true && guidedStandard(this) };
                if (this.onboardingRun.active) {
                    this._tutorialActive = false;
                    attachGuidedGrind(this);
                }
            }
            this.pendingGrindMaterialPacks = Array.isArray(state.pendingGrindMaterialPacks)
                ? state.pendingGrindMaterialPacks.filter(pack => !containsTranscendent(pack)) : [];
            if (state.narrativeProgress && typeof state.narrativeProgress === 'object') {
                this.saveData = this.saveData || {};
                this.saveData.narrativeProgress = state.narrativeProgress;
            }
            this.meta_setCampaignMode?.(this.campaignMode);
            const march = isCampaign100fMode(this);
            if (march) {
                restoreCampaignMarchCheckpoint(this, state.worldMarch);
                this.meta_applyUpgrades();
            }
            this.runFragments = state.runFragments || 0;
            const stock = state.runShopInventory || [];
            const receipt = stock.find(item => item?.kind === 'campaign_market_receipt');
            this.runShopInventory = stock.filter(item => isShelfItemUnlocked(this, item))
                .slice(0, runShelfCapacity(this.round));
            if (receipt) this.runShopInventory.push(receipt);
            Object.assign(this, readRunEconomy(state));
            this.plinkoFever = state.plinkoFever || null;
            this._plinkoFeverEpoch = this._runLifecycleEpoch;
            this.plinkoMutationPity = Math.floor(this.plinkoFever?.persistentFever || 0);
            if (Number.isFinite(state.wallHp)) this.wallHp = state.wallHp;
            if (Number.isFinite(state.wallMaxHp)) this.wallMaxHp = state.wallMaxHp;
            this._runShopOpenedRound = state._runShopOpenedRound || -1;
            this.runShopNextOfferRound = Object.prototype.hasOwnProperty.call(state, 'runShopNextOfferRound')
                ? state.runShopNextOfferRound
                : ((CONFIG.gameplay || {}).runShopFirstOfferRound || 3);
            this.runShopActiveUntilRound = state.runShopActiveUntilRound || 0;
            this.runShopLastArrivalRound = state.runShopLastArrivalRound || 0;
            this.runShopScheduleStartRound = state.runShopScheduleStartRound || 1;
            this.runShopScheduleGap = state.runShopScheduleGap || Math.max(1, ((this.runShopNextOfferRound || 3) - (this.runShopScheduleStartRound || 1)));
            this.runShopStarterBoostClaimed = !!state.runShopStarterBoostClaimed;
            this.runShopStarterBoostDamageAmount = state.runShopStarterBoostDamageAmount || 0;
            this.runShopStarterBoostDamageRounds = state.runShopStarterBoostDamageRounds || 0;
            this._runShopInventoryGeneratedForRound = state._runShopInventoryGeneratedForRound || 0;
            this._runShopItemSequence = state._runShopItemSequence || 0;
            if (typeof this.sys_updateRunShopScheduleForRound === 'function') this.sys_updateRunShopScheduleForRound();

            // --- 恢复技能 ---
            this.skillPoints = state.skillPoints || 0;
            if (march) {
                this._lastSpGrantRound = Number.isInteger(state.campaignLastSpGrantRound)
                    ? state.campaignLastSpGrantRound
                    : (this.firstSkillChargeUnlocked ? this.round : 0);
            }
            this.skillChargeActualValue = Number.isFinite(state.skillChargeActualValue) ? state.skillChargeActualValue : 0;
            this.skillChargeLevel = Number.isFinite(state.skillChargeLevel) ? state.skillChargeLevel : 0;
            this.skillChargeTempValue = Number.isFinite(state.skillChargeTempValue) ? state.skillChargeTempValue : 0;
            this._shopChargeUsedRound = state.shopChargeUsedRound === this.round ? this.round : null;
            // [v15.4 · 05 §A.7] CBL 五层 / 技能联动 / 晶石（旧档缺字段 → 默认值，行为逐位兼容）
            this.pinboardComboMult = _v154SaveNum(state.pinboardComboMult, 1, 1, 4);
            this.pinboardSpChargeBank = _v154SaveNum(state.pinboardSpChargeBank, 0, 0, 2);
            this.pinballCrystalBank = _v154SaveInt(state.pinballCrystalBank, 0, 0, 2);
            this.cblBuildTier = _v154SaveInt(state.cblBuildTier, 0, 0, 3);
            this.pinboardResonanceSnapshot = _v154SaveNum(state.pinboardResonanceSnapshot, 1, 1, 4);
            this.crystalResonance = _v154SaveInt(state.crystalResonance, 0, 0, 12);
            this.crystalResonancePinBank = _v154SaveInt(state.crystalResonancePinBank, 0, 0, 2);
            this.crystalSilt = _v154SaveInt(state.crystalSilt, 0, 0, 3);
            this.crystalResonanceShots = _v154SaveInt(state.crystalResonanceShots, 0, 0, 9999);
            {
                const oc = (state.skillOverclock && typeof state.skillOverclock === 'object') ? state.skillOverclock : {};
                this.skillOverclock = {
                    charges: _v154SaveInt(oc.charges, 0, 0, 3),
                    gainedThisRound: _v154SaveInt(oc.gainedThisRound, 0, 0, 2),
                    lastGainRound: _v154SaveInt(oc.lastGainRound, 0, 0, 9999),
                    jackpotRound: _v154SaveInt(oc.jackpotRound, 0, 0, 9999),
                };
                const st = (state.skillTurnState && typeof state.skillTurnState === 'object') ? state.skillTurnState : {};
                this.skillTurnState = {
                    turnId: _v154SaveInt(st.turnId, 0, 0, 99999),
                    overclockedCasts: _v154SaveInt(st.overclockedCasts, 0, 0, 99),
                    reflectsThisTurn: _v154SaveInt(st.reflectsThisTurn, 0, 0, 2),
                    burstOpened: st.burstOpened === true,
                };
                const burst = (state.resonanceBurst && typeof state.resonanceBurst === 'object') ? state.resonanceBurst : {};
                this.resonanceBurst = {
                    active: burst.active === true,
                    shotsLeft: _v154SaveInt(burst.shotsLeft, 0, 0, 8),
                    bonus: _v154SaveNum(burst.bonus, 0, 0, 8),
                    openedTurn: _v154SaveInt(burst.openedTurn, 0, 0, 9999),
                };
                if (this.resonanceBurst.active !== true) this.resonanceBurst.shotsLeft = 0;
                const pw = state.parryWindow;
                this.parryWindow = (pw && typeof pw === 'object' && Number(pw.remaining) > 0)
                    ? {
                        remaining: _v154SaveInt(pw.remaining, 0, 0, 9),
                        expiresAtEnemyTurnEnd: pw.expiresAtEnemyTurnEnd !== false,
                    }
                    : null;
            }
            // 旧档按 `round` / `bossDefeatedLog` 重派生阶位峰值（§A.7 读档校验）
            if (state.skillSynergyTierPeak == null) {
                const derivedRound = (Number(state.round) || 1) >= 20 ? 3 : (Number(state.round) || 1) >= 10 ? 2 : (Number(state.round) || 1) >= 6 ? 1 : 0;
                const derivedBoss = Math.min(3, Math.max(0, (state.bossDefeatedLog || []).length));
                this.skillSynergyTierPeak = Math.max(derivedRound, derivedBoss);
            } else {
                this.skillSynergyTierPeak = _v154SaveInt(state.skillSynergyTierPeak, 0, 0, 3);
            }
            {
                const stackCap = Number(CONFIG.skillSynergy?.catalyst?.stackCapByTier?.[this.skillSynergyTierPeak] ?? 10);
                this.catalystStacks = _v154SaveInt(state.catalystStacks, 0, 0, Math.max(0, stackCap));
            }
            // `enemyProjectiles`：只接受 `telegraph` 态（flight/reflected 不可能落存档）
            this.enemyProjectiles = Array.isArray(state.enemyProjectiles)
                ? state.enemyProjectiles.filter(shot => shot && shot.state === 'telegraph').map(shot => ({
                    archetype: typeof shot.archetype === 'string' ? shot.archetype : null,
                    ownerId: typeof shot.ownerId === 'string' ? shot.ownerId : null,
                    lane: Number.isFinite(shot.lane) ? shot.lane : null,
                    hp: _v154SaveInt(shot.hp, 1, 1, 99),
                    damage: _v154SaveInt(shot.damage, 1, 1, 99),
                    crystalCharge: _v154SaveInt(shot.crystalCharge, 1, 1, 9),
                    state: 'telegraph',
                    telegraphFrames: _v154SaveInt(shot.telegraphFrames, 0, 0, 600),
                    x: _v154SaveNum(shot.x, 0),
                    y: _v154SaveNum(shot.y, 0),
                    vx: _v154SaveNum(shot.vx, 0),
                    vy: _v154SaveNum(shot.vy, 0),
                    speed: _v154SaveNum(shot.speed, 2, 0.2, 40),
                    radius: _v154SaveNum(shot.radius, 9, 1, 60),
                    lifeFrames: _v154SaveInt(shot.lifeFrames, 600, 60, 600),
                    age: 0,
                    shape: typeof shot.shape === 'string' ? shot.shape : 'diamond',
                    color: typeof shot.color === 'string' ? shot.color : '#e879f9',
                    splitOnIntercept: _v154SaveInt(shot.splitOnIntercept, 0, 0, 8),
                    splitOnParry: _v154SaveInt(shot.splitOnParry, 0, 0, 8),
                    filled: 0,
                }))
                : [];
            this.crystalShards = [];
            // `cat` 层上游值 = 层数 × 阶位 / Upc 硬钳（读档后首次出膛即用正确值）
            this.skillCatalystMult = computeSkillCatalystMult(this);
            if (resumePoint === 'combat_idle') {
                this._shopChargeCheckpoint = { runId: state.runId ?? null, binding: workshopGetCheckpointBinding(state) };
            }
            if (typeof this.combat_skillCharge_syncLegacyState === 'function') {
                this.combat_skillCharge_syncLegacyState();
            }
            if (typeof this.combat_skillCharge_initUI === 'function') this.combat_skillCharge_initUI();
            // [v13.0] 在符文盘/弹匣/SP 全部恢复后再重算一次技能池，确保槽 2 共鸣与觉醒态精准一致
            if (typeof this.combat_recomputeActiveSkills === 'function') {
                this.combat_recomputeActiveSkills({ allowEditorPopup: false });
            }
            this.ui.updateSkillPoints(this.skillPoints);
            this.ui?.updateSkillBar?.(this.skillPoints || 0, this.activeSkills || []);
            this.windAnchors = state.windAnchors.map(anchor => ({
                ...anchor,
                bulletConfig: anchor.bulletConfig ? { ...anchor.bulletConfig } : null,
            }));
            this.stormCores = state.stormCores.map(core => ({
                ...core,
                pos: new Vec2(core.pos.x, core.pos.y),
                bulletConfig: core.bulletConfig ? { ...core.bulletConfig } : null,
            }));

            // --- 恢复统计 ---
            this.runKillCount = state.runKillCount || 0;
            this.runewordKillCount = state.runewordKillCount || 0;
            this._prevRoundCleared = !!state.prevRoundCleared;
            this.runRuneFragmentsGained = state.runRuneFragmentsGained || 0;
            this.bossDefeatedLog = (state.bossDefeatedLog || []).slice();
            this.roundDamageHistory = (state.roundDamageHistory || []).slice();
            this.shotDamageHistory = Array.isArray(state.shotDamageHistory) ? state.shotDamageHistory : [];
            // Older checkpoints stored recent shots, which can omit whole rounds.
            const hasDamageTotal = Number.isFinite(state.runDamageTotal) && state.runDamageTotal >= 0;
            this.runDamagePartial = !hasDamageTotal || state.runDamagePartial === true;
            this.runDamageTotal = hasDamageTotal ? state.runDamageTotal : 0;
            if (!hasDamageTotal) {
                for (const rec of this.roundDamageHistory) {
                    if (!Array.isArray(rec?.shots)) continue;
                    for (const shot of rec.shots) {
                        if (Number.isFinite(shot?.total) && shot.total > 0) this.runDamageTotal += shot.total;
                    }
                }
            }
            this.prevRoundDamage = state.prevRoundDamage || 0;
            this.relicSelectionCount = state.relicSelectionCount || 0;
            // [动态掉落与保底系统 V2] 恢复计数器
            this.essenceSpawnMissCount = state.essenceSpawnMissCount || 0;
            this.relicSpawnMissCount = state.relicSpawnMissCount || 0;
            this.emergencyCooldown = state.emergencyCooldown || 0;
            // [V3 动态遗物保底] 恢复动态阈值，旧存档没有则随机生成一个
            this.nextRelicPityThreshold = state.nextRelicPityThreshold || (2 + Math.floor(Math.random() * 3));

            // @section:load_enemy_hydration - 敌人与碰撞对象重建
            // --- 恢复 enemies ---
            this.enemies = (state.enemies || []).map(d => {
                const e = new Enemy(d.x, d.y, d.width, d.height, d.hp, d.maxHp, d.type, d.affixes || [], march ? this : undefined);
                e.active = d.active !== false;
                if (march) {
                    e.marchEnemyId = d.marchEnemyId;
                    e.marchTemplateId = d.marchTemplateId;
                    e.marchEnemyElement = d.marchEnemyElement;
                    e.ringId = d.ringId;
                }
                e.dropTargetY = Number.isFinite(d.dropTargetY) ? d.dropTargetY : d.y;
                e.entranceTimer = Number.isFinite(d.entranceTimer) ? d.entranceTimer : 0;
                e._entranceStartY = Number.isFinite(d._entranceStartY) ? d._entranceStartY : e.pos.y;
                e._pendingEntrance = !!d._pendingEntrance;
                e._spawnedThisTurn = !!d._spawnedThisTurn;
                e.hasActedThisTurn = !!d.hasActedThisTurn;
                if (Object.prototype.hasOwnProperty.call(d, 'rewardType')) e.rewardType = d.rewardType;
                if (Object.prototype.hasOwnProperty.call(d, '_pendingRewardType')) e._pendingRewardType = d._pendingRewardType;
                e._roundStartRewardQueued = !!d._roundStartRewardQueued;
                e._bossDeathLootDispatched = !!d._bossDeathLootDispatched;
                e._breachRewardClaimed = !!d._breachRewardClaimed;
                e.isClone = !!d.isClone;
                e.shieldCharges = d.shieldCharges || 0;
                e.radiantAegis = d.radiantAegis || 0;
                e.radiantAegisMax = d.radiantAegisMax || 0;
                e.radiantAegisBroken = d.radiantAegisBroken || false;
                e.aegisTutorialMode = d.aegisTutorialMode || false;
                e.energyArmorShield = d.energyArmorShield || 0;
                e.livingArmorHp = d.livingArmorHp || 0;
                e.livingArmorMax = d.livingArmorMax || 0;
                e.livingArmorBaseMax = d.livingArmorBaseMax || 0;
                e.livingArmorStacked = d.livingArmorStacked || false;
                e.livingArmorBroken = d.livingArmorBroken || false;
                e._phaseShieldTurn = d.phaseShieldTurn || 0;
                e._phaseShieldInitialApplied = d.phaseShieldInitialApplied || false;
                e._overloadDamageThisTurn = d.overloadDamageThisTurn || 0;
                e._overloadBonusThisTurn = d.overloadBonusThisTurn || 0;
                e.baseArchetype = d.baseArchetype || null;
                e.gridCols = d.gridCols || 1;
                e.gridRows = d.gridRows || 1;
                e.footprintCells = d.footprintCells || null;
                e.footprintMask = Array.isArray(d.footprintMask) ? d.footprintMask.map(row => [...row]) : null;
                e.isWideEnemy = d.isWideEnemy || false;
                e._carrierCooldown = d.carrierCooldown || 0;
                e.temp = d.temp || 0;
                e.frozenCount = d.frozenCount || 0;
                e.venomStacks = d.venomStacks || 0;
                e._wasFrozenLastTurn = !!d.wasFrozenLastTurn;
                e.berserked = d.berserked || false;
                e.rotationIndex = d.rotationIndex || 0;
                e.rotationTurnCount = d.rotationTurnCount || 0;
                e.ouroborosOrbitStates = Array.isArray(d.ouroborosOrbitStates)
                    ? d.ouroborosOrbitStates.map(state => ({ ...state }))
                    : [];
                e.ouroborosOrbitDisruptions = d.ouroborosOrbitDisruptions || 0;
                e._ouroborosOrbitInitialized = d.ouroborosOrbitInitialized || false;
                e._ouroborosDamageGateProgress = d.ouroborosDamageGateProgress || 0;
                e._ouroborosDamageGateSeq = d.ouroborosDamageGateSeq || 0;
                e.swordMarks = d.swordMarks || 0;
                e.markTimer = d.markTimer || 0;
                // [v15.4 · 05 §A.7] 活体晶石 / rxn 记账恢复（旧档无此字段 → 普通敌人）
                const v154Living = (d.v154Living && typeof d.v154Living === 'object') ? d.v154Living : null;
                if (v154Living) {
                    e._livingArchetype = typeof v154Living.archetype === 'string' ? v154Living.archetype : null;
                    e._livingId = typeof v154Living.id === 'string' ? v154Living.id : null;
                    e._livingCooldown = _v154SaveInt(v154Living.cooldown, 0, 0, 99);
                    e._livingShotsFired = _v154SaveInt(v154Living.shotsFired, 0, 0, 999);
                    e._spireCharge = _v154SaveInt(v154Living.spireCharge, 0, 0, 9);
                    e._rxnEscalation = _v154SaveInt(v154Living.rxnEscalation, 0, 0, 8);
                    e._rxnIds = Array.isArray(v154Living.rxnIds) ? v154Living.rxnIds.filter(id => typeof id === 'string').slice(0, 8) : [];
                    e._cblDotMult = _v154SaveNum(v154Living.cblDotMult, 1, 0, 1e6);
                    e._cblLedgerMult = _v154SaveNum(v154Living.ledgerMult, 1, 1, 1e6);
                    e.crystalFractureTurns = _v154SaveInt(v154Living.crystalFractureTurns, 0, 0, 9);
                }
                e.collisionShape = d.collisionShape || 'aabb';
                // 恢复 collisionData（将 {x,y} 还原为 Vec2）
                if (d.collisionData) {
                    if (d.collisionShape === 'polygon') {
                        e.collisionData = {
                            vertices: (d.collisionData.vertices || []).map(v => new Vec2(v.x, v.y))
                        };
                    } else if (d.collisionShape === 'arc') {
                        e.collisionData = { ...d.collisionData };
                    }
                }
                // Boss 专属
                if (d.bossType) {
                    e.bossType = d.bossType;
                    e.bossName = d.bossName;
                    e.isBigBoss = d.isBigBoss || false;
                    if (e.bossType === 'devourer') e._ensureDevourerBodyCollisionShape();
                }
                e.bossOwnerId = d.bossOwnerId;
                e.bossMinionRole = d.bossMinionRole;
                e.bossMechanicTags = Array.isArray(d.bossMechanicTags) ? [...d.bossMechanicTags] : [];
                e.furnacePressure = d.furnacePressure || 0;
                e.furnacePressureThreshold = d.furnacePressureThreshold || 0;
                e.viridisSporeBloom = d.viridisSporeBloom || 0;
                e._viridisSporeCorrodedTurns = d.viridisSporeCorrodedTurns || 0;
                e.teslaFieldPower = d.teslaFieldPower || 0;
                e.teslaFieldPowerMax = d.teslaFieldPowerMax || 0;
                e._teslaSummonCharge = d.teslaSummonCharge || 0;
                e._teslaGroundedTurns = d.teslaGroundedTurns || 0;
                e._teslaChargedTurns = d.teslaChargedTurns || 0;
                e._teslaGrantedHaste = d.teslaGrantedHaste || false;
                e.frostSeamTurns = d.frostSeamTurns || 0;
                e._glaciesFrostSeamReduction = d.glaciesFrostSeamReduction || 0;
                e._glaciesSeamSkipTurns = d.glaciesSeamSkipTurns || 0;
                if (e.frostSeamTurns > 0 && !e.bossMechanicTags.includes('frostSeam')) {
                    e.bossMechanicTags.push('frostSeam');
                }
                e.devourerFeedStacks = d.devourerFeedStacks || 0;
                e._devourerDigestCooldown = d.devourerDigestCooldown || 0;
                e._devourerSummonCooldown = d.devourerSummonCooldown || 0;
                e.chimeraFeedStacks = d.chimeraFeedStacks || 0;
                e.chimeraInheritedStatusCount = d.chimeraInheritedStatusCount || 0;
                e.chimeraHeatStacks = d.chimeraHeatStacks || 0;
                e.chimeraFrostStacks = d.chimeraFrostStacks || 0;
                e.chimeraRadiantConversions = d.chimeraRadiantConversions || 0;
                e._chimeraDigestCooldown = d.chimeraDigestCooldown || 0;
                e._chimeraSummonCooldown = d.chimeraSummonCooldown || 0;
                if (d.devourState !== undefined) e.devourState = d.devourState;
                if (d.devourTimer !== undefined) e.devourTimer = d.devourTimer;
                if (d.gapAngle !== undefined) e.gapAngle = d.gapAngle;
                if (d._moveInterval !== undefined) e._moveInterval = d._moveInterval;
                if (d._moveCooldown !== undefined) e._moveCooldown = d._moveCooldown;
                e._bossVulnerabilityProgress = d._bossVulnerabilityProgress || 0;
                e._bossVulnerabilityVisualRatio = d._bossVulnerabilityVisualRatio || 0;
                e._bossVulnerabilityVisualAttrs = Array.isArray(d._bossVulnerabilityVisualAttrs) ? [...d._bossVulnerabilityVisualAttrs] : [];
                e._bossVulnerabilityExposedTurns = d._bossVulnerabilityExposedTurns || ((d._bossVulnerabilityExposedHits || 0) > 0 ? 1 : 0);
                e._bossVulnerabilityExposedHits = 0;
                e._bossVulnerabilityExposedPart = d._bossVulnerabilityExposedPart || null;
                e._bossVulnerabilitySuppressedEnrage = d._bossVulnerabilitySuppressedEnrage || false;
                e._bossVulnerabilityMode = d._bossVulnerabilityMode;
                e._bossVulnerabilityThreshold = d._bossVulnerabilityThreshold || 0;
                e._bossVulnerabilityThresholdMult = d._bossVulnerabilityThresholdMult || 1;
                e._bossVulnerabilityPendingThresholdGrowth = d._bossVulnerabilityPendingThresholdGrowth || false;
                e._bossVulnerabilityBreakTimer = d._bossVulnerabilityBreakTimer || 0;
                e._bossVulnerabilityRecoverTimer = d._bossVulnerabilityRecoverTimer || 0;
                e.justSpawned = false; // 恢复时不播放入场动画
                return e;
            });

            // @section:load_board_hydration - 弹珠与确定性钉盘重建
            // --- 恢复 marbleQueue（重建 MarbleDefinition 对象）---
            // [ammo-replace 修复] 必须从存档恢复 marbleQueue，否则精华触发时
            // _chargedAmmoQueue 无法从 marbleQueue 编译（因为 marbleQueue 为空），
            // 导致研磨完成后子弹分配卡片不显示。
            if (state.marbleQueue && state.marbleQueue.length > 0) {
                this.marbleQueue = state.marbleQueue.map(m => {
                    const marbleDef = new MarbleDefinition(m.type || 'bounce');
                    marbleDef.collected = Array.isArray(m.collected) ? [...m.collected] : [];
                    marbleDef.runeSlots = Array.isArray(m.runeSlots) ? m.runeSlots.map(slot => ({ ...slot })) : [];
                    marbleDef.maxRuneSlots = m.maxRuneSlots || 3;
                    if (typeof marbleDef.normalizeRuneSlots === 'function') marbleDef.normalizeRuneSlots();
                    marbleDef.compiled = m.compiled || false;
                    marbleDef.recipe = m.recipe ? { ...m.recipe } : null;
                    marbleDef.multicast = m.multicast || 0;
                    marbleDef.finalHits = m.finalHits || 0;
                    return marbleDef;
                });
            } else {
                this.marbleQueue = [];
            }
            if (state.marblesPool && state.marblesPool.length > 0) {
                this.marblesPool = state.marblesPool.map(m => {
                    const marbleDef = new MarbleDefinition(m.type || 'bounce');
                    marbleDef.collected = Array.isArray(m.collected) ? [...m.collected] : [];
                    marbleDef.runeSlots = Array.isArray(m.runeSlots) ? m.runeSlots.map(slot => ({ ...slot })) : [];
                    marbleDef.maxRuneSlots = m.maxRuneSlots || 3;
                    if (typeof marbleDef.normalizeRuneSlots === 'function') marbleDef.normalizeRuneSlots();
                    marbleDef.compiled = m.compiled || false;
                    marbleDef.recipe = m.recipe ? { ...m.recipe } : null;
                    marbleDef.multicast = m.multicast || 0;
                    marbleDef.finalHits = m.finalHits || 0;
                    return marbleDef;
                });
            } else {
                this.marblesPool = [];
            }
            this.selectedMarbles = Array.isArray(state.selectedMarbles)
                ? state.selectedMarbles.filter(i => Number.isInteger(i) && i >= 0 && i < this.marblesPool.length)
                : [];
            this.activeMarbleIndex = state.activeMarbleIndex || 0;
            this.persistentThreshold = Number.isFinite(state.persistentThreshold)
                ? state.persistentThreshold
                : (CONFIG.gameplay.initTriggerThreshold || 1);
            this.gatheringSessions = [];
            this.currentSession = null;

            // Rebuild module-owned auxiliaries, then replace every randomized
            // board entity with the validated checkpoint snapshot.
            this.phase_gathering_initPachinko(false);
            const builtPositions = new Map(this.pegs.filter(peg => Number.isInteger(peg.moduleSlotIdx))
                .map(peg => [peg.moduleSlotIdx + '/' + peg.modulePegIdx, peg.moduleNormalizedPosition]));
            const nextPegIndexByModule = new Map();
            this.pegs = state.pegs.map(saved => {
                const peg = new Peg(saved.x, saved.y, saved.type || 'normal');
                peg.level = saved.level || 1;
                peg.frozenTurns = saved.frozenTurns || 0;
                peg.row = Number.isInteger(saved.row) ? saved.row : -1;
                peg.col = Number.isInteger(saved.col) ? saved.col : -1;
                peg.mirrorIdx = Number.isInteger(saved.mirrorIdx) ? saved.mirrorIdx : -1;
                peg.shape = saved.shape || 'circle';
                peg.segment = saved.segment ? { ...saved.segment } : null;
                if (Number.isFinite(saved.thickness)) peg.thickness = saved.thickness;
                if (Number.isFinite(saved.radius)) peg.radius = saved.radius;
                peg.layoutRole = saved.layoutRole || null;
                peg.rewardLaneType = saved.rewardLaneType || null;
                if (Number.isInteger(saved.moduleSlotIdx)) {
                    peg.moduleSlotIdx = saved.moduleSlotIdx;
                    // Older saves stored the same per-module generation order, without the local index.
                    peg.modulePegIdx = Number.isInteger(saved.modulePegIdx) ? saved.modulePegIdx : (nextPegIndexByModule.get(saved.moduleSlotIdx) || 0);
                    nextPegIndexByModule.set(saved.moduleSlotIdx, peg.modulePegIdx + 1);
                    peg.moduleNormalizedPosition = builtPositions.get(peg.moduleSlotIdx + '/' + peg.modulePegIdx);
                }
                peg.infusedRuneId = saved.infusedRuneId || null;
                if (Number.isFinite(saved.fusionSourceLevel)) peg.fusionSourceLevel = saved.fusionSourceLevel;
                if (state.pinboardCollectionVersion == null && Number.isInteger(peg.moduleSlotIdx) && peg.shape !== 'barrier') {
                    setModulePegState(this.currentModuleLayout[peg.moduleSlotIdx], peg, {
                        type: peg.type, level: peg.level, source: 'restored',
                        infusedRuneId: peg.infusedRuneId, fusionSourceLevel: peg.fusionSourceLevel,
                    });
                }
                return peg;
            });
            this.specialSlots = state.specialSlots.map(saved => {
                const slot = new SpecialSlot(saved.x, saved.y, saved.x2, saved.y2, saved.type, {
                    persistent: saved.persistent,
                    activationCooldown: saved.activationCooldown,
                    maxSessionCharges: saved.maxSessionCharges,
                    launchSpeed: saved.launchSpeed,
                    launchDirection: saved.launchDirection && typeof saved.launchDirection === 'object'
                        ? { ...saved.launchDirection }
                        : saved.launchDirection,
                    rotationSpeed: saved.rotationSpeed,
                    rodCount: saved.rodCount,
                    spinRadius: saved.spinRadius,
                    spinVisual: saved.spinVisual,
                    initialSpin: saved.initialSpin,
                });
                if (Number.isInteger(saved.pegIndex)) slot.pegIndex = saved.pegIndex;
                if (Number.isInteger(saved.pegIndex2)) slot.pegIndex2 = saved.pegIndex2;
                if (Number.isInteger(saved.moduleSlotIdx)) slot.moduleSlotIdx = saved.moduleSlotIdx;
                slot.hit = !!saved.hit;
                slot.layoutRole = saved.layoutRole || null;
                return slot;
            });
            this.bottomRewardZones = state.bottomRewardZones.map(zone => ({ ...zone }));
            this.boardBottomY = Number.isFinite(state.boardBottomY)
                ? state.boardBottomY
                : this.pegs.reduce((maxY, peg) => Math.max(maxY, peg.segment?.y2 || peg.pos.y), 0);

            // --- 更新 UI ---
            document.getElementById('round-num').innerText = this.round;
            this.ui_updateRuneCountDisplay();
            this.ui_updateMetaCurrency();

            // --- 恢复符文词条效果（activeRunewordStats / activeRunewordEffects / activeSkills）---
            // ui_updateRuneGrid 需要 DOM 中的 rune-cell-* 元素存在
            // 这些元素在 ui_openRuneLauncher 时才会创建，此处用 setTimeout 延迟执行
            const restoreRuneGrid = () => {
                if (typeof this.ui_initRuneGrid === 'function') this.ui_initRuneGrid();
                if (typeof this.ui_updateRuneGrid === 'function') this.ui_updateRuneGrid({ announceUnlocks: false });
            };
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                this.sys_scheduleLifecycleTimeout(restoreRuneGrid, 100);
            } else {
                setTimeout(restoreRuneGrid, 100);
            }

            // @section:load_resume_route - 安全点分流与界面恢复
            // --- 下一回合开始统一结算（包括遗物/精华） ---
            // [tsk-668f3dba] 如果存档时正处于替换阶段，恢复替换 UI
            const restoredMarblesPool = (this.marblesPool || []).slice();
            const restoredMarbleTypes = restoredMarblesPool.map(m => m.type).filter(Boolean);
            const restoredSelectedMarbles = (this.selectedMarbles || []).slice();
            const restoredSelectionInjectedRune = this.selectionInjectedRune ? { ...this.selectionInjectedRune } : null;
            const restoredSelectionPreviewState = this.selectionPreviewState ? { ...this.selectionPreviewState } : null;
            const shouldRestoreSelection = savedPhase === 'selection'
                || !!(this.fateMomentContext && this.fateMomentContext.active)
                || (this.selectionMode && this.selectionMode !== 'standard');
            if (shouldRestoreSelection && this.replaceAmmoContext && this.replaceAmmoContext.active) {
                this.phase_switchPhase('selection');
                if (typeof this.ui_renderReplaceAmmoUI === 'function') {
                    this.ui_renderReplaceAmmoUI();
                }
            } else if (shouldRestoreSelection) {
                this.phase_switchPhase('selection');
                if (restoredMarbleTypes.length > 0 && typeof this.spawn_generateMarbleOptions === 'function') {
                    const savedGuaranteedNextRound = (this.guaranteedNextRound || []).slice();
                    this.guaranteedNextRound = restoredMarbleTypes.slice();
                    this.spawn_generateMarbleOptions();
                    this.guaranteedNextRound = savedGuaranteedNextRound;
                    // spawn_generateMarbleOptions owns DOM construction but also
                    // creates fresh definitions. Put the validated saved objects
                    // back and rebind cards so fused runeSlots/collected state is
                    // not silently replaced by type-only candidates.
                    this.marblesPool = restoredMarblesPool;
                    document.querySelectorAll('#marble-selection-grid .select-card').forEach(card => {
                        const marbleIndex = Number(card.dataset?.marbleIndex);
                        const marble = this.marblesPool[marbleIndex];
                        if (!marble) return;
                        card.onclick = () => {
                            this.sys_toggleMarbleSelection(marbleIndex, card);
                            if (typeof this.spawn_showMarblePreview === 'function') {
                                this.spawn_showMarblePreview(marble, null, {});
                            }
                        };
                    });
                    this.selectedMarbles = restoredSelectedMarbles.filter(i => Number.isInteger(i) && i >= 0 && i < this.marblesPool.length);
                    this.selectionInjectedRune = restoredSelectionInjectedRune;
                    this.selectionPreviewState = restoredSelectionPreviewState;
                    document.querySelectorAll('#marble-selection-grid .select-card.selected').forEach(card => card.classList.remove('selected'));
                    this.selectedMarbles.forEach(i => {
                        const card = document.querySelector(`#marble-selection-grid .select-card[data-marble-index="${i}"]`);
                        if (card) card.classList.add('selected');
                    });
                } else if (typeof this.spawn_generateMarbleOptions === 'function') {
                    this.spawn_generateMarbleOptions();
                }
                if (typeof this.ui_refreshSelectionModeUI === 'function') {
                    this.ui_refreshSelectionModeUI();
                }
                const previewIndex = (this.selectedMarbles || [])[0] ?? 0;
                const previewMarble = (this.marblesPool || [])[previewIndex] || (this.marblesPool || [])[0];
                if (previewMarble && typeof this.spawn_showMarblePreview === 'function') {
                    this.spawn_showMarblePreview(previewMarble, null, {});
                }
            } else if (resumePoint === 'gathering_idle') {
                this.phase_switchPhase('gathering');
                if (typeof this.ui_updateUICache === 'function') this.ui_updateUICache();
                if (typeof this.ui_updateGatheringQueueUI === 'function') this.ui_updateGatheringQueueUI();
                if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();
                if (typeof this.combat_updateHitProgress === 'function') {
                    this.combat_updateHitProgress(0, this.persistentThreshold);
                }
                if (typeof this.workshop_ensureActiveForGathering === 'function') {
                    this.workshop_ensureActiveForGathering('legacy_save');
                }
                if (typeof this.workshop_renderHud === 'function') {
                    this.workshop_renderHud();
                }
            } else if (resumePoint === 'combat_idle') {
                this._combatCheckpointSavedAt = state.savedAt ?? null;
                this.sys_resumeCombatCheckpoint();
            } else {
                this._runStateRestoreActive = false;
                this.sys_startRoundStartResolver();
            }

            this._runStateRestoreActive = false;
            this.tutorial_resumeRun?.(resumePoint);
            if (isWorkshopLockedThrow(this.workshopState)) {
                this.workshop_resumeRegrindThrow?.({ restored: true });
            } else if (resumePoint === 'selection' || resumePoint === 'gathering_idle') {
                this.sys_saveRunState();
            }
            if (workshopRecoveryNotice) {
                showToast(workshopRecoveryNotice);
            } else {
                showToast('已恢复第 ' + this.round + ' 回合的进度', 'resume');
            }
            console.log(`[RunSave] 成功恢复回合 ${this.round} 的存档`);
            return true;
        } catch (e) {
            // @section:load_failure_recovery - 失败后二次重置清档
            console.error('[RunSave] 恢复存档失败:', e);
            this._runStateRestoreActive = true;
            try {
                if (typeof this.sys_resetGame === 'function') this.sys_resetGame();
                if (typeof this.meta_applyUpgrades === 'function') this.meta_applyUpgrades();
                if (typeof this.phase_switchPhase === 'function') this.phase_switchPhase('meta');
                else this.phase = 'meta';
            } catch (resetError) {
                console.error('[RunSave] 恢复失败后的安全重置也失败:', resetError);
                this.phase = 'meta';
            }
            localStorage.removeItem('echo_alchemist_run_state');
            if (typeof this.meta_updateContinueButton === 'function') this.meta_updateContinueButton();
            return false;
        } finally {
            this._runStateRestoreActive = false;
        }
    },

    input_checkEnemyHover(pos, e = null) {
        if (this.phase !== 'combat' || this.isEnemyTurn) return null;
        if (hasBlockingOverlayOpen(this)) return null;
        if (e && e.target && this.canvas && e.target !== this.canvas) return null;
        let hit = null;
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const eItem = this.enemies[i];
            if (!eItem.active) continue;
            const halfW = eItem.width / 2;
            const halfH = eItem.height / 2;
            if (pos.x >= eItem.pos.x - halfW && pos.x <= eItem.pos.x + halfW &&
                pos.y >= eItem.pos.y - halfH && pos.y <= eItem.pos.y + halfH) {
                hit = eItem;
                break;
            }
        }
        if (hit && !hasBlockingOverlayOpen(this)) {
            this.ui?.showEnemyInfo?.(hit);
        }
        return hit;
    },

    /**
     * @method _calcDesperationMult
     * @description [绝境之刃] 计算当前最近敌人距离失败线的格数，返回伤害倍率。
     * @returns {number} 伤害倍率（最小为 1.0）
     */
    _calcDesperationMult() {
        if (!this.enemies || this.enemies.length === 0) return 1.0;
        const viewShiftY = this.boardTilt ? this.boardTilt.current.y * -20 : 0;
        const defeatY = this.defeatLineY || (this.height - 120);
        const enemyH = this.enemyHeight || 50;

        // 找到最靠近失败线的活跃敌人
        let minDist = Infinity;
        for (const e of this.enemies) {
            if (!e.active) continue;
            const ey = e.pos.y + viewShiftY;
            const dist = defeatY - ey; // 距离失败线的像素距离
            if (dist < minDist) minDist = dist;
        }

        // 将像素距离转换为格数（以 enemyHeight 为一格）
        return calcDesperationMultiplier(minDist / enemyH);
    },
};
