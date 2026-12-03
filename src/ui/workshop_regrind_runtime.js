import { CONFIG } from '../config.js';
import { MarbleDefinition, Peg, SpecialSlot } from '../entities.js';
import { workshopCloneRecipes } from '../workshop_flow.js';
import {
    getWorkshopAvailability,
    getWorkshopOrigin,
    getWorkshopRegrindSlotReason,
    getWorkshopStableBase,
    newWorkshopRunId,
    normalizeWorkshopRun,
    readWorkshopProgress,
    recordWorkshopGrind,
    recordWorkshopOpportunity,
    setWorkshopOrigin,
    workshopAllowsRegrind,
    workshopBaseRecipes,
    workshopCanSuspendCombat,
    workshopEffectiveRecipes,
    workshopEndOverlay,
    workshopInstallRegrind,
    workshopSeedRandom,
    writeWorkshopProgress,
} from '../workshop_regrind.js';

const TILT_JOURNAL_KEY = 'echo_alchemist_workshop_tilt';
const TRACE_STEP_LIMIT = 3600;
const NEUTRAL_TILT = Object.freeze({ x: 0, y: 0 });

const BOARD_FIELDS = [
    'pegs', 'specialSlots', 'bottomRewardZones', 'boardBottomY',
    'triangleSideWheels', 'ghostPegs', 'currentLayout',
    'persistentThreshold', '_dropDistribution', '_heatmapData',
];

function workshopCheckpointStore() {
    try {
        return globalThis.localStorage;
    } catch {
        return null;
    }
}

function readWorkshopTiltTrace(identity) {
    try {
        const trace = JSON.parse(workshopCheckpointStore()?.getItem(TILT_JOURNAL_KEY) || 'null');
        if (trace?.identity === identity && Number.isInteger(trace.step)
            && Array.isArray(trace.changes) && trace.changes.length <= TRACE_STEP_LIMIT) return trace;
    } catch {
        // A missing or malformed trace never changes the locked launch point.
    }
    return { identity, step: 0, changes: [], current: NEUTRAL_TILT, target: NEUTRAL_TILT };
}

function saveWorkshopTiltTrace(trace) {
    try {
        workshopCheckpointStore().setItem(TILT_JOURNAL_KEY, JSON.stringify(trace));
        return true;
    } catch {
        return false;
    }
}

function saveOriginalPegs(pegs) {
    return pegs.map(peg => {
        const { pos, type, level, shape, segment, radius, thickness, row, col, mirrorIdx,
            layoutRole, moduleSlotIdx, infusedRuneId, fusionSourceLevel, frozenTurns, cooldownTimer } = peg;
        return { x: pos.x, y: pos.y, type, level, shape, segment, radius, thickness, row, col, mirrorIdx,
            layoutRole, moduleSlotIdx, infusedRuneId, fusionSourceLevel, frozenTurns, cooldownTimer };
    });
}

function restoreOriginalPegs(saved) {
    return saved.map(({ x, y, ...data }) => Object.assign(new Peg(x, y, data.type), data));
}


function serializeMarble(marble) {
    return {
        type: marble.type,
        collected: marble.collected,
        runeSlots: marble.runeSlots,
        maxRuneSlots: marble.maxRuneSlots,
        multicast: marble.multicast,
        finalHits: marble.finalHits,
    };
}

function hydrateMarble(raw) {
    return Object.assign(new MarbleDefinition(raw.type), raw);
}

function migrateLegacyStarter(state) {
    const recipes = state?.ammoQueue;
    const marbles = state?.marbleQueue;
    const snapshot = state?._lastFiredAmmoSnapshot;
    if (state?.round !== 1 || state.resumePoint !== 'combat_idle' || state._carryOverAmmo?.length
        || recipes?.length !== 3 || marbles?.length !== recipes.length || snapshot?.length !== recipes.length) return [];
    const source = { packageId: `legacy-starter:${state.savedAt}` };
    const candidates = workshopCloneRecipes(recipes).map((recipe, slot) => {
        const index = recipe._marbleIndex;
        const marble = marbles[index];
        const verified = index === slot
            && JSON.stringify(recipe) === JSON.stringify(snapshot[slot])
            && !recipe._workshopCarry && !recipe._workshopTemporary
            && (!recipe._marbleType || recipe._marbleType === marble?.type);
        const supplied = getWorkshopOrigin(recipe);
        if (!verified || (supplied && (supplied.type !== marble?.type
            || JSON.stringify(supplied.runeSlots) !== JSON.stringify(marble?.runeSlots || [])))) {
            delete recipe._workshopOrigin;
            return recipe;
        }
        return setWorkshopOrigin(recipe, source, marble, index);
    });
    return candidates.some(recipe => getWorkshopOrigin(recipe)) ? candidates : [];
}

export function isWorkshopLockedThrow(state) {
    return !!state?.physics && state.status === 'launched';
}

export function normalizeWorkshopBattle(raw, round) {
    if (!raw || raw.round !== round || !Array.isArray(raw.ammo) || !raw.ammo.length
        || raw.ammo.some(recipe => !recipe || typeof recipe !== 'object' || Array.isArray(recipe))
        || !Array.isArray(raw.marbles) || !Array.isArray(raw.pool) || !Array.isArray(raw.selected)
        || [...raw.marbles, ...raw.pool].some(marble => !marble || typeof marble.type !== 'string')) return null;
    return JSON.parse(JSON.stringify(raw));
}

export const workshop_regrind_system = {
    workshop_resetRegrindState() {
        this.workshopRun = normalizeWorkshopRun({ id: newWorkshopRunId() }, 1);
        this._workshopBattleReturn = null;
        this._workshopReturnBoard = null;
        this._workshopRegrindRandom = null;
        this._workshopRegrindFastForward = false;
        this._workshopPlayback = null;
        this._workshopReviewContacts = false;
        this._workshopGuidePulse = null;
        this._workshopSlowSkip = false;
        this._workshopPhysicsFrame = 0;
    },

    workshop_restoreRun(raw, rawBattle, savedAt, checkpoint) {
        this.workshopRun = normalizeWorkshopRun(raw, this.round, `legacy-workshop:${savedAt}`);
        if (!this.workshopRun.baseMagazine.length) {
            const starter = migrateLegacyStarter(checkpoint);
            if (starter.length) {
                this.workshopRun.baseMagazine = starter;
                this.ammoQueue = workshopCloneRecipes(starter);
                this._lastFiredAmmoSnapshot = workshopCloneRecipes(starter);
            }
        }
        const journal = readWorkshopProgress(workshopCheckpointStore(), this.workshopRun.id);
        if (journal?.shotRound === this.round) this.workshopRun.shotRound = this.round;
        if (journal) this.workshopRun.reservedForRound = Number.isInteger(journal.reservedForRound)
            && journal.reservedForRound <= this.round + 1 ? journal.reservedForRound : null;
        this._workshopBattleReturn = normalizeWorkshopBattle(rawBattle, this.round);
    },

    workshop_publishAvailability() {
        this.eventBus?.emit?.('workshop:availability', this.workshop_getRegrindAvailability());
    },

    workshop_getRegrindAvailability() {
        return getWorkshopAvailability(this);
    },

    workshop_markRoundShot() {
        if (!this.workshopRun || !workshopAllowsRegrind(this) || this.workshopRun.shotRound === this.round) return;
        this.workshopRun.shotRound = this.round;
        writeWorkshopProgress(workshopCheckpointStore(), this.workshopRun);
        this.workshop_publishAvailability();
    },

    workshop_reserveRegrind() {
        if (!this.workshopRun || !this.workshop_getRegrindAvailability().canReserve) return false;
        const next = this.round + 1;
        if (this.workshopRun.reservedForRound === next) return true;
        const before = this.workshopRun.reservedForRound;
        this.workshopRun.reservedForRound = next;
        if (!writeWorkshopProgress(workshopCheckpointStore(), this.workshopRun)) {
            this.workshopRun.reservedForRound = before;
            return false;
        }
        this.workshop_publishAvailability();
        return true;
    },

    workshop_cancelRegrindReservation() {
        if (!this.workshopRun) return false;
        const round = this.workshopRun.reservedForRound;
        if (round == null) return true;
        this.workshopRun.reservedForRound = null;
        if (!writeWorkshopProgress(workshopCheckpointStore(), this.workshopRun)) {
            this.workshopRun.reservedForRound = round;
            return false;
        }
        this.workshop_publishAvailability();
        return true;
    },

    workshop_rechargeOldAmmo() {
        const run = this.workshopRun;
        if (!run || !workshopAllowsRegrind(this)) return;
        if (run.overlay && this.round > run.overlay.round + 1) workshopEndOverlay(this);
        recordWorkshopOpportunity(run, this.round);
        if (this.ammoQueue.length === 0 && run.baseMagazine?.length) {
            this.ammoQueue = workshopCloneRecipes(run.baseMagazine);
        }
    },

    workshop_applyRegrindToMagazine() {
        const run = this.workshopRun;
        if (run?.overlay) {
            this.ammoQueue = workshopEffectiveRecipes(run, this.ammoQueue, this.round);
        }
    },

    workshop_recordPackGrind() {
        if (!this.workshopRun || !workshopAllowsRegrind(this)) return;
        if (this.workshopRun.lastActualRound === this.round || this.round < 1) return;
        recordWorkshopOpportunity(this.workshopRun, this.round);
        recordWorkshopGrind(this.workshopRun, this.round, true);
        writeWorkshopProgress(workshopCheckpointStore(), this.workshopRun);
    },

    workshop_finishPackOverlay(ammo = this.ammoQueue) {
        if (!this.workshopRun || !workshopAllowsRegrind(this)) return;
        workshopEndOverlay(this);
        this.workshopRun.baseMagazine = workshopCloneRecipes(ammo)
            .filter(recipe => !recipe._workshopCarry && !recipe._workshopTemporary);
    },

    workshop_getBaseMagazineForPack() {
        return workshopCloneRecipes(this.workshopRun?.baseMagazine);
    },

    workshop_returnAfterPack(ammo) {
        if (!this._workshopBattleReturn) return false;
        const boardAmmo = this._workshopBattleReturn.ammo;
        const carry = boardAmmo.filter(recipe => recipe._workshopCarry);
        const baseMagazine = workshopBaseRecipes(this.workshopRun, ammo)
            .filter(recipe => !recipe._workshopCarry && !recipe._workshopTemporary);
        const selected = [...carry, ...baseMagazine].slice(0, CONFIG.gameplay.selectionReq || 3);
        return this.workshop_returnToBattle(selected, { ...this.workshopRun, baseMagazine, overlay: null });
    },

    workshop_keepLegacyAmmoAfterPack() {
        const state = this.workshopState;
        if (!state?.active || state.regrind || state.status !== 'settled'
            || this.workshopRun?.baseMagazine?.length || !this._workshopBattleReturn?.ammo?.length) return false;
        const ammo = workshopBaseRecipes(this.workshopRun, this._workshopBattleReturn.ammo);
        return this.workshop_returnToBattle(ammo, { ...this.workshopRun, overlay: null });
    },

    workshop_getDurableAmmo(recipes) {
        return workshopBaseRecipes(this.workshopRun, recipes);
    },

    workshop_captureBattle() {
        if (this._workshopBattleReturn || !workshopCanSuspendCombat(this)) return false;
        if (this._ui_getPotionAlchemyLedgerRunes?.().length) return false;
        this._workshopBattleReturn = {
            round: this.round,
            ammo: workshopCloneRecipes(this.ammoQueue),
            marbles: (this.marbleQueue || []).map(serializeMarble),
            pool: (this.marblesPool || []).map(serializeMarble),
            selected: (this.selectedMarbles || []).slice(),
            pegs: saveOriginalPegs(this.pegs || []),
            bottomRewardZones: (this.bottomRewardZones || []).map(zone => ({ ...zone })),
            boardBottomY: this.boardBottomY,
        };
        this._workshopReturnBoard = Object.fromEntries(BOARD_FIELDS.map(key => [key, this[key]]));
        return true;
    },

    workshop_returnToBattle(ammo = this._workshopBattleReturn?.ammo, confirmedRun = this.workshopRun) {
        const battle = this._workshopBattleReturn;
        if (!battle || battle.round !== this.round || !ammo?.length) return false;
        const bench = this.workshopState;
        const previousAmmo = this.ammoQueue;
        const previousRun = this.workshopRun;
        const previousComparison = this.replaceAmmoContext;
        const previousCharged = this._chargedAmmoQueue;
        const previousGrind = this._marblePackGrindActive;
        const previousGrindKey = this._marblePackGrindKey;
        const previousSnapshot = this._lastFiredAmmoSnapshot;
        const previousMarbles = this.marbleQueue;
        const previousPool = this.marblesPool;
        const previousSelected = this.selectedMarbles;
        const previousReview = this._workshopReviewContacts;
        const previousBoard = Object.fromEntries(BOARD_FIELDS.map(key => [key, this[key]]));
        const returnBoard = this._workshopReturnBoard;
        this.ammoQueue = workshopCloneRecipes(ammo);
        this._lastFiredAmmoSnapshot = workshopCloneRecipes(this.ammoQueue);
        this.marbleQueue = battle.marbles.map(hydrateMarble);
        this.marblesPool = battle.pool.map(hydrateMarble);
        this.selectedMarbles = battle.selected.slice();
        for (const [key, value] of Object.entries(this._workshopReturnBoard || {})) this[key] = value;
        if (!returnBoard && Array.isArray(battle.pegs)) {
            this.pegs = restoreOriginalPegs(battle.pegs);
            this.specialSlots = [];
            this.bottomRewardZones = battle.bottomRewardZones || [];
            this.boardBottomY = battle.boardBottomY || 0;
        }
        this.workshopRun = confirmedRun;
        this.replaceAmmoContext = null;
        this._chargedAmmoQueue = null;
        this.workshopState = null;
        this._workshopBattleReturn = null;
        this._workshopReturnBoard = null;
        this._workshopRegrindFastForward = false;
        this._workshopPlayback = null;
        this._workshopReviewContacts = false;
        this._workshopGuidePulse = null;
        this._workshopSlowSkip = false;
        this._workshopPhysicsFrame = 0;
        this._workshopRegrindRandom = null;
        this._marblePackGrindActive = false;
        this._marblePackGrindKey = null;
        this.isWorkshopAiming = false;
        this._combatCheckpointReady = true;
        let saved;
        try {
            saved = this.sys_saveRunState({ resumeWorkshopCombat: true });
        } finally {
            this._combatCheckpointReady = false;
        }
        if (!saved) {
            this.workshopRun = previousRun;
            this.replaceAmmoContext = previousComparison;
            this._chargedAmmoQueue = previousCharged;
            this.workshopState = bench;
            this._workshopBattleReturn = battle;
            this._workshopReturnBoard = returnBoard;
            this._marblePackGrindActive = previousGrind;
            this._marblePackGrindKey = previousGrindKey;
            this._workshopSaveFailed = true;
            this.ammoQueue = previousAmmo;
            this._lastFiredAmmoSnapshot = previousSnapshot;
            this.marbleQueue = previousMarbles;
            this.marblesPool = previousPool;
            this.selectedMarbles = previousSelected;
            this._workshopReviewContacts = previousReview;
            for (const [key, value] of Object.entries(previousBoard)) this[key] = value;
            if (bench) this.workshop_renderHud?.();
            else globalThis.window?.showToast?.('未能保存装填，请重试。');
            return false;
        }
        this._workshopSaveFailed = false;
        this.sys_resumeCombatCheckpoint();
        return true;
    },

    workshop_openRegrind() {
        if (!this.workshop_getRegrindAvailability().canOpen || !this.workshop_captureBattle()) return false;
        const run = this.workshopRun;
        this.workshopState = {
            version: 1, active: true, status: 'choice',
            packageId: `${run.id}:regrind:${this.round}`, source: 'regrind',
            round: this.round, marbleTypes: [], recipes: [], chargedRecipes: [],
            launchX: this.width / 2, regrind: { slot: null, origin: null, seed: null },
        };
        this.marbleQueue = [];
        this.marblesPool = [];
        this.selectedMarbles = [];
        this.phase_startGatheringPhase();
        return this.phase === 'gathering';
    },

    workshop_selectRegrindSlot(index) {
        const state = this.workshopState;
        if (!state?.regrind || !['choice', 'ready'].includes(state.status)
            || !Number.isInteger(index) || this.phase !== 'gathering') return false;
        const recipe = this._workshopBattleReturn?.ammo[index];
        if (getWorkshopRegrindSlotReason(recipe, this._workshopBattleReturn?.ammo[index - 1], this.workshopRun?.baseMagazine)) return false;
        const origin = getWorkshopOrigin(recipe);
        const marble = new MarbleDefinition(origin.type);
        marble.runeSlots = origin.runeSlots.map(slot => ({ ...slot }));
        marble.normalizeRuneSlots();
        state.regrind.slot = index;
        state.regrind.origin = origin;
        state.marbleTypes = [marble.type];
        state.status = 'ready';
        this.marbleQueue = [marble];
        this.marblesPool = [marble];
        this.selectedMarbles = [0];
        this.ui_updateGatheringQueueUI();
        this.ui_renderRecipeHUD();
        this.workshop_renderHud();
        this.sys_saveRunState();
        return true;
    },

    workshop_cancelRegrind() {
        const state = this.workshopState;
        if (!state?.regrind || !['choice', 'ready'].includes(state.status)) return false;
        return this.workshop_returnToBattle();
    },

    workshop_finishRegrind(useNew) {
        const state = this.workshopState;
        const battle = this._workshopBattleReturn;
        if (!state?.regrind || state.status !== 'settled' || !battle
            || this.workshopRun?.lastActualRound !== this.round) return false;
        const ammo = workshopCloneRecipes(battle.ammo);
        const slot = state.regrind.slot;
        const confirmedRun = { ...this.workshopRun };
        if (useNew) {
            const base = getWorkshopStableBase(confirmedRun.baseMagazine, ammo[slot]);
            if (!workshopInstallRegrind(confirmedRun, this.round, base, state.recipes[0])) return false;
            ammo[slot] = { ...state.recipes[0], _workshopTemporary: confirmedRun.overlay.id };
        }
        return this.workshop_returnToBattle(ammo, confirmedRun);
    },

    workshop_openPendingPack() {
        if (!this.workshop_getRegrindAvailability().canOpenPack || !this.workshop_captureBattle()) return false;
        const started = this.workshop_startNextPack({ boundary: true, status: 'ready',
            chargedRecipes: this.workshop_getBaseMagazineForPack() });
        if (!started) this.workshop_returnToBattle();
        return started;
    },

    workshop_addsPackGuidance() {
        return workshopAllowsRegrind(this) && !!this.workshopState?.active
            && this.workshopState.source !== 'legacy_save';
    },

    // @perf-impact: Two inlet devices share the existing peg and slot budgets.
    workshop_buildRegrindBoard() {
        const width = this.width || 480;
        const heavyX = width * 126 / 480;
        const volleyX = width * 354 / 480;
        const guide = new Peg(heavyX + 4, 44, 'damage');
        guide.level = 3;
        guide.layoutRole = 'workshop_guide_damage';
        this.pegs.push(guide);
        if (this.workshopState?.regrind) {
            this.specialSlots = this.specialSlots.filter(slot => !['relic', 'skill_point', 'wheel'].includes(slot.type));
            this.triangleSideWheels = [];
            // The borrowed material has no entitlement to a package reward lane.
            this.bottomRewardZones = [];
        }
        const slot = new SpecialSlot(volleyX - 33, 72, volleyX + 33, 72, 'multicast');
        slot.layoutRole = 'workshop_guide_volley';
        this.specialSlots.push(slot);
    },

    workshop_regrindLaunches() {
        return { heavy: this.width * 126 / 480, volley: this.width * 354 / 480 };
    },

    workshop_startLockedThrow() {
        const state = this.workshopState;
        if (!state || state.status !== 'ready' || !(this.marbleQueue || []).length
            || (state.regrind && (!state.regrind.origin || !this._workshopBattleReturn))) return false;
        const run = this.workshopRun;
        const previous = { ...run };
        if (!state.regrind) recordWorkshopOpportunity(run, this.round);
        if (!recordWorkshopGrind(run, this.round, !state.regrind)) return false;
        this.pegs?.forEach(peg => peg.resetCooldown());
        state.status = 'launched';
        state.contacts = [];
        state.trajectory = [];
        this._workshopTiltTrace = null;
        this._workshopPlayback = null;
        this._workshopReviewContacts = false;
        this._workshopGuidePulse = null;
        this._workshopSlowSkip = false;
        this._workshopPhysicsFrame = 0;
        state.physics = {
            seed: Math.floor(Math.random() * 0x100000000),
            width: this.width,
            height: this.height,
            mode: state.regrind || state.aimGuide ? 'fixed' : 'manual',
        };
        // Claim and lock the exact launch point before running the real physics.
        if (!this.sys_saveRunState()) {
            this.workshopRun = previous;
            state.status = 'ready';
            delete state.physics;
            return false;
        }
        writeWorkshopProgress(workshopCheckpointStore(), run);
        return this.workshop_resumeRegrindThrow();
    },

    workshop_resumeRegrindThrow({ restored = false } = {}) {
        const state = this.workshopState;
        if (!isWorkshopLockedThrow(state) || !Number.isInteger(state.physics.seed)
            || (this.dropBalls || []).length > 0) return false;
        this._workshopRegrindRandom = workshopSeedRandom(state.physics.seed);
        if (state.physics.mode === 'manual') {
            const identity = JSON.stringify([this.workshopRun.id, state.packageId, state.physics.seed]);
            const trace = readWorkshopTiltTrace(identity);
            const last = trace.changes.at(-1);
            // Older in-flight saves contain only the quantized tilt used by the ball.
            trace.current ??= last ? { x: last[1], y: last[2] } : NEUTRAL_TILT;
            trace.target ??= NEUTRAL_TILT;
            this._workshopTiltTrace = { trace, replayUntil: trace.step, cursor: 0, tilt: NEUTRAL_TILT };
            this.boardTilt.current = { ...NEUTRAL_TILT };
            this.boardTilt.target = { ...trace.target };
        }
        const started = this.phase_gathering_launchMarbleBatch({ x: state.launchX, y: 24 });
        if (!started) return false;
        this.isWorkshopAiming = false;
        this.workshop_renderHud();
        this.eventBus?.emit?.(restored ? 'workshop:throw-resumed' : 'workshop:launched', {
            round: this.round, packageId: state.packageId, count: this.marbleQueue.length, launchX: state.launchX,
        });
        return true;
    },

    workshop_setManualTiltTarget(x, y) {
        const active = this._workshopTiltTrace;
        if (!active || !isWorkshopLockedThrow(this.workshopState)
            || this.workshopState.physics.mode !== 'manual') return false;
        const trace = active.trace;
        if (trace.target.x === x && trace.target.y === y) return true;
        const target = trace.target;
        trace.target = { x, y };
        if (!saveWorkshopTiltTrace(trace)) trace.target = target;
        this.boardTilt.target = { ...trace.target };
        return true;
    },

    workshop_simulationTilt() {
        const active = this._workshopTiltTrace;
        const step = this._workshopPhysicsFrame;
        if (!active || this.workshopState?.physics?.mode !== 'manual') return NEUTRAL_TILT;
        const { trace } = active;
        if (step <= active.replayUntil) {
            const record = trace.changes[active.cursor];
            if (record?.[0] === step) {
                active.tilt = { x: record[1], y: record[2] };
                active.cursor++;
            }
            this.boardTilt.current = { ...active.tilt };
            return active.tilt;
        }
        const smooth = Math.min(1, CONFIG.physics.tiltSmoothing || 0.05);
        const current = trace.current;
        const next = {
            x: current.x + (trace.target.x - current.x) * smooth,
            y: current.y + (trace.target.y - current.y) * smooth,
        };
        const x = Math.round(next.x * 100) / 100 || 0;
        const y = Math.round(next.y * 100) / 100 || 0;
        const changed = (x !== active.tilt.x || y !== active.tilt.y) && trace.changes.length < TRACE_STEP_LIMIT;
        const before = trace.step;
        trace.step = step;
        trace.current = next;
        if (changed) trace.changes.push([step, x, y]);
        if (!saveWorkshopTiltTrace(trace)) {
            if (changed) trace.changes.pop();
            trace.step = before;
            trace.current = current;
            return active.tilt;
        }
        if (changed) active.tilt = { x, y };
        this.boardTilt.current = { ...active.tilt };
        return active.tilt;
    },

    workshop_fastForwardRegrind() {
        if (!isWorkshopLockedThrow(this.workshopState)) return false;
        this._workshopRegrindFastForward = true;
        this.workshop_renderHud();
        return true;
    },
};
