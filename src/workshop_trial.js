import { CONFIG } from './config.js';
import { combat_system } from './combat_system.js';
import { CollisionSystem } from './combat/collision.js';
import { DamageCalc } from './combat/damage_calc.js';
import { readQueuedShot } from './combat/emplacement_load.js';
import { Enemy } from './entities/enemy.js';
import { game_phase } from './game_phase.js';
import { spawn_system } from './spawn_system.js';
import { Vec2 } from './utils/math_utils.js';

export const TRIAL_WIDTH = 360;
export const TRIAL_HEIGHT = 640;
export const TRIAL_CANNONS = Object.freeze([72, 180, 288]);
export const TRIAL_CANNON_Y = 548;
export const TRIAL_SCAN_FRAMES = 25;
const MUZZLE_LENGTH = 31;
const AIM_RISE = 20;
const PROJECTILE_SPEED = 12;
const VOLLEY_INTERVAL = 20;
const DECK_LIMIT = 3;
const MIDDLE_CANNON = 1;
const TARGET_HP = 150;
const SWORD_OBSERVATION_FRAMES = 60 * 30;
const TARGET_SIZE = 44;
const TARGET_POSITIONS = [[94, 228], [171, 152], [261, 268]];
const TRIAL_SEED = 0x6a35c089;

const silent = () => {};
const copy = value => JSON.parse(JSON.stringify(value));
const rounded = value => Math.round(value * 10) / 10;
const zeroStats = () => ({ damage: 0, hits: 0, blocked: 0 });

function createRandom() {
    let seed = TRIAL_SEED;
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0x100000000;
    };
}

function copyCombatSettings(game) {
    const ownedRelics = copy(game.ownedRelics || []);
    const desperationMult = ownedRelics.includes('desperation_blade')
        ? game._calcDesperationMult?.() ?? 1
        : 1;
    return {
        round: game.round || 1,
        flatDamageBonus: game.flatDamageBonus || 0,
        chaosPactDamageMult: game.chaosPactDamageMult || 1,
        _calcDesperationMult: () => desperationMult,
        ownedRelics,
        activeRunewordEffects: copy(game.activeRunewordEffects || {}),
        activeElementResonances: copy(game.activeElementResonances || {}),
        runewordKillCount: game.runewordKillCount || 0,
        perfQualityLevel: CONFIG.performance[game.perfQualityLevel] ? game.perfQualityLevel : 'high',
        hasCombatWall: !!game.hasCombatWall,
    };
}

/** Computes a single direction for the barrel, aiming line and actual projectile. */
export function trialAim(slot, target) {
    if (TRIAL_CANNONS[slot] == null || !Number.isFinite(target?.x) || !Number.isFinite(target?.y)) return null;
    const port = new Vec2(TRIAL_CANNONS[slot], TRIAL_CANNON_Y);
    const delta = new Vec2(target.x - port.x, target.y - port.y);
    if (delta.y >= -AIM_RISE) return null;
    const unit = delta.norm();
    return { port, muzzle: port.add(unit.mult(MUZZLE_LENGTH)), velocity: unit.mult(PROJECTILE_SPEED) };
}

function recipeSlots(queue, game, sourceSlot) {
    const entries = Array.from({ length: DECK_LIMIT }, () => null);
    const lastSource = Math.min(queue.length - 1, sourceSlot ?? DECK_LIMIT - 1);
    for (let triggerSlot = 0; triggerSlot <= lastSource;) {
        const shot = readQueuedShot(game, queue, triggerSlot, triggerSlot === 0);
        const next = shot?.end ?? triggerSlot + 1;
        if (shot) {
            for (let index = triggerSlot; index < next && index <= lastSource; index++) {
                if (sourceSlot != null && index !== sourceSlot) continue;
                const cannon = index < DECK_LIMIT ? index : MIDDLE_CANNON;
                entries[cannon] = index === triggerSlot
                    ? { ...shot, sourceSlot: index }
                    : { raw: queue[index], sourceSlot: index, releasesWith: triggerSlot };
            }
        }
        triggerSlot = next;
    }
    return entries;
}

export function isTrialTrigger(slot) {
    return !!slot && slot.releasesWith == null;
}

function queuedRecipe(shot) {
    const recipe = copy(shot.fired);
    for (let node = recipe, index = 0; node.isMatryoshka && index < shot.payloads.length; index++) {
        node.nestedPayload = copy(shot.payloads[index]);
        node = node.nestedPayload;
    }
    return recipe;
}

export function trialRecipeLimit(shot, game) {
    if (!isTrialTrigger(shot)) return '';
    const rounds = [shot.fired, ...shot.payloads];
    if (rounds.some(recipe => recipe.wind)) return '可试风弹直击。风阵在正式战斗中结算。';
    if (rounds.some(recipe => recipe._greedyWheelEnabled)) return '可试首发。概率续射在正式战斗中结算。';
    return '';
}

export class WorkshopTrial {
    constructor(game, { recipes = [], oldRecipes = [], slot = null } = {}) {
        this.width = TRIAL_WIDTH;
        this.height = TRIAL_HEIGHT;
        this.suppressCombatEffects = true;
        Object.assign(this, copyCombatSettings(game));
        const queues = { new: copy(recipes), old: copy(oldRecipes) };
        this.slots = {
            new: recipeSlots(queues.new, this, slot),
            old: recipeSlots(queues.old, this, slot),
        };
        this.result = { new: null, old: null };
        this.side = this.slots.new.some(Boolean) ? 'new' : 'old';
        this.slot = this.slots[this.side].findIndex(isTrialTrigger);
        this.reset();
    }

    get busy() { return this.activity !== 'ready'; }
    get currentSlots() { return this.slots[this.side]; }
    get available() { return this.slots[this.side].some(Boolean); }

    get comparison() {
        const selected = this.currentSlots[this.slot];
        if (!selected) return null;
        const side = this.side === 'new' ? 'old' : 'new';
        const result = this.result[side];
        if (this.result[this.side]?.sourceSlot !== selected.sourceSlot
            || result?.sourceSlot !== selected.sourceSlot) return null;
        return { side, result };
    }

    reset(demo = false) {
        this.combatRandom = createRandom();
        this.frames = 0;
        this.activity = 'ready';
        this.stats = zeroStats();
        this.lastWave = null;
        this.autoWave = false;
        this.wave = null;
        this.waveTarget = null;
        this.projectiles = [];
        this.burstQueue = [];
        this.sonSwords = [];
        this.sonSwordQueue = [];
        this.sonSwordTimer = 0;
        this.swordQis = [];
        this.windAnchors = [];
        this.scheduled = [];
        this.shotDamageMap = new Map();
        this.shotDamageHistory = [];
        this.effects = [];
        this._waveHpLoss = 0;
        this._continuousLaserFiring = false;
        this._continuousLaserState = null;
        this._laserFadeOutFrames = 0;
        this._lightningVenomProcCounter = 0;
        this.enemies = TARGET_POSITIONS.map(([x, y], index) => this.createTarget(x, y, index));
        if (demo) {
            this.enemies[0].applyVenom(5);
            this.enemies[0].demoLabel = '预置中毒';
            this.enemies[1].applyTemp(108);
            this.enemies[1].demoLabel = '预置过热';
            this.enemies[2].applyVenom(5);
            this.enemies[2].applyTemp(-90);
            this.enemies[2].demoLabel = '预置冰冻毒';
        }
    }

    createTarget(x, y, index) {
        const enemy = new Enemy(x, y, TARGET_SIZE, TARGET_SIZE, TARGET_HP, TARGET_HP, 'normal', [], this);
        enemy.trialId = index + 1;
        enemy.startTurnAction = silent;
        const takeDamage = enemy.takeDamage.bind(enemy);
        enemy.takeDamage = (amount, source, bypassShield) => {
            const before = Math.max(0, enemy.hp);
            const result = takeDamage(amount, source, bypassShield);
            const lost = Math.max(0, before - Math.max(0, enemy.hp));
            const blocked = result.blockedDamage || 0;
            if (this.activity === 'wave') this._waveHpLoss = lost;
            if (this.activity === 'shot' && (lost > 0 || blocked > 0)) {
                this.stats.hits++;
                this.stats.damage += lost;
                this.stats.blocked += blocked;
                this.addEffect({ type: 'hit', x: enemy.pos.x, y: enemy.pos.y, damage: lost, blocked, life: 42 });
            }
            return result;
        };
        return enemy;
    }

    selectSide(side) {
        if (!this.slots[side]?.some(Boolean) || side === this.side || this.busy) return false;
        this.side = side;
        if (!isTrialTrigger(this.currentSlots[this.slot])) this.slot = this.currentSlots.findIndex(isTrialTrigger);
        this.effects = [];
        this.sonSwords = [];
        return true;
    }

    selectSlot(slot) {
        if (!isTrialTrigger(this.currentSlots[slot])) return false;
        this.slot = slot;
        return true;
    }

    aimPoint(slot = this.slot, manualPoint = null) {
        if (trialAim(slot, manualPoint)) return manualPoint;
        const target = this.enemies[slot];
        const point = target?.active ? target.pos : TARGET_POSITIONS[slot] && { x: TARGET_POSITIONS[slot][0], y: TARGET_POSITIONS[slot][1] };
        return point ? { x: point.x, y: point.y } : null;
    }

    fireFromSlot(slot, manualPoint = null) {
        if (!this.selectSlot(slot)) return null;
        const point = this.aimPoint(slot, manualPoint);
        return { point, fired: this.fire(point) };
    }

    fire(target) {
        const aim = trialAim(this.slot, target);
        const shot = this.currentSlots[this.slot];
        if (this.busy || !isTrialTrigger(shot) || !aim) return false;
        // Only a new player shot replaces destroyed targets; the shot/scan never replenishes them.
        this.enemies = this.enemies.map((enemy, index) => enemy.active ? enemy
            : this.createTarget(...TARGET_POSITIONS[index], index));
        const recipe = queuedRecipe(shot);
        this.stats = zeroStats();
        this.lastWave = null;
        this.autoWave = false;
        this.activity = 'shot';
        this.shotStartedFrame = this.frames;
        this.firedSide = this.side;
        this.firedSlot = this.slot;
        this.firedSourceSlot = shot.sourceSlot;
        this.shotId = (this.shotId || 0) + 1;
        const count = recipe._replaceWithSonSword || recipe.type === 'flying_sword' || recipe.wind
            ? 1 : 1 + Math.max(0, Math.floor(recipe.multicast || 0));
        for (let index = 0; index < count; index++) {
            this.burstQueue.push({
                delay: index * VOLLEY_INTERVAL,
                x: aim.muzzle.x, y: aim.muzzle.y, vel: aim.velocity,
                recipe: copy(recipe), shotId: this.shotId, isLast: index === count - 1,
            });
        }
        this.addEffect({ type: 'fire', x: aim.muzzle.x, y: aim.muzzle.y, life: 12 });
        return true;
    }

    startWave(automatic = false) {
        if (this.busy || !automatic && !this.enemies.some(enemy => enemy.active)) return false;
        this.activity = 'wave';
        this.autoWave = automatic;
        this.lastWave = null;
        this.wave = { elapsed: 0, results: [], seen: new Set() };
        for (const enemy of this.enemies) enemy.hasActedThisTurn = false;
        return true;
    }

    get waveY() {
        return this.wave ? 103 + (this.wave.elapsed / TRIAL_SCAN_FRAMES) * 236 : null;
    }

    step() {
        this.frames++;
        this.effects = this.effects.filter(effect => --effect.life > 0);
        if (this.activity === 'wave') return this.stepWave();
        if (this.activity !== 'shot') return;
        this.stepShot();
    }

    stepWave() {
        this.wave.elapsed++;
        for (const enemy of this.enemies) {
            if (!enemy.active || enemy.pos.y > this.waveY || this.wave.seen.has(enemy)) continue;
            this.wave.seen.add(enemy);
            this.waveTarget = { target: enemy.trialId, poison: 0, burn: 0 };
            this._waveHpLoss = 0;
            this.phase_enemy_processTurn(enemy);
            this.wave.results.push(this.waveTarget);
            this.waveTarget = null;
        }
        if (this.wave.elapsed >= TRIAL_SCAN_FRAMES) {
            this.lastWave = this.wave.results;
            this.wave = null;
            this.activity = 'ready';
        }
    }

    stepShot() {
        // Match the production dynamic child queue, including cancellation after mother destruction.
        if (this.sonSwordQueue.length && --this.sonSwordTimer <= 0) {
            const request = this.sonSwordQueue.shift();
            if (request.mother.active || !request.mother.destroyed) {
                this.combat_flyingSword_addSon(request.x, request.y, request.mother, request.level, request.config, 0);
            }
            const settings = CONFIG.mechanics.flying_sword;
            this.sonSwordTimer = Math.max(settings.sonSwordDelayMin, settings.sonSwordDelayBase - this.sonSwordQueue.length * 2);
        }
        this.swordQis.forEach(qi => qi.update(1, this.enemies, this));
        this.swordQis = this.swordQis.filter(qi => qi.active);
        const ready = this.burstQueue.filter(shot => --shot.delay <= 0);
        this.burstQueue = this.burstQueue.filter(shot => shot.delay > 0);
        for (const shot of ready) this.spawn_spawnBullet(shot.x, shot.y, shot.vel, shot.recipe, shot.shotId, shot.isLast);
        for (const projectile of [...this.projectiles]) {
            projectile.update(this.width, this.height, this.enemies, shot =>
                this.spawn_spawnBullet(shot.x, shot.y, shot.vel, shot.config, projectile.shotId, projectile.isLast), 1);
        }
        this.projectiles = this.projectiles.filter(projectile => projectile.active);
        this.sonSwords.forEach(sword => sword.update(1, this.enemies, this));
        this.sonSwords = this.sonSwords.filter(sword => sword.active);
        this.combat_continuousLaser_update(1);
        const due = this.scheduled.filter(task => task.frame <= this.frames);
        this.scheduled = this.scheduled.filter(task => task.frame > this.frames);
        due.forEach(task => task.action());
        const hasPending = this.projectiles.length || this.burstQueue.length || this.sonSwordQueue.length || this.scheduled.length || this.swordQis.length
            || this._continuousLaserFiring || this.sonSwords.some(sword => sword.active && sword.state !== 'stuck'
                && (sword.state === 'recalling' || sword.attacksLeft > 0 && (sword.passingThroughEnemy
                    || sword.currentTarget || sword.targetQueue.length
                    || sword.isAutoHunting && this.enemies.some(enemy => enemy.active))));
        const observedFrames = this.frames - this.shotStartedFrame;
        const incomplete = !!hasPending && observedFrames >= SWORD_OBSERVATION_FRAMES
            && this.sonSwords.some(sword => sword.active && sword.state !== 'stuck');
        if (hasPending && !incomplete) return;
        if (incomplete) {
            this.sonSwords = this.sonSwords.filter(sword => sword.state === 'stuck');
            this.sonSwordQueue = [];
            this.projectiles = [];
            this.burstQueue = [];
            this.swordQis = [];
            this.scheduled = [];
        }
        this.result[this.side] = { ...this.stats, slot: this.firedSlot, sourceSlot: this.firedSourceSlot,
            ...(incomplete ? { incomplete: true, observedFrames } : {}) };
        this.activity = 'ready';
        if (!incomplete && this.stats.hits > 0) this.startWave(true);
    }

    addEffect(effect) {
        this.effects.push({ ...effect, duration: effect.life });
        const budget = CONFIG.performance[this.perfQualityLevel];
        const capacity = Math.min(8, budget.shockwaveLimit);
        if (this.effects.length > capacity) this.effects.shift();
    }

    connectCombat() {
        // Only the production simulation functions listed here have access to this host.
        Object.assign(this, {
            spawn_spawnBullet: spawn_system.spawn_spawnBullet,
            combat_damageEnemy: combat_system.combat_damageEnemy,
            combat_getBossVulnerabilityProfile: combat_system.combat_getBossVulnerabilityProfile,
            combat_applyBossVulnerability: combat_system.combat_applyBossVulnerability,
            combat_updateBossVulnerabilityProgress: combat_system.combat_updateBossVulnerabilityProgress,
            combat_getHitFeedbackLabel: silent,
            combat_applyExplosionKnockback: combat_system.combat_applyExplosionKnockback,
            combat_spreadVenomStacks: combat_system.combat_spreadVenomStacks,
            combat_laser_fire: combat_system.combat_laser_fire,
            combat_continuousLaser_update: combat_system.combat_continuousLaser_update,
            _laser_blendRefractionColor: combat_system._laser_blendRefractionColor,
            combat_laser_castRay: CollisionSystem.combat_laser_castRay,
            combat_laser_processPenetration: CollisionSystem.combat_laser_processPenetration,
            combat_lightningVenom_createProcKey: DamageCalc.combat_lightningVenom_createProcKey,
            combat_lightningVenom_trigger: DamageCalc.combat_lightningVenom_trigger,
            combat_lightning_triggerChain: DamageCalc.combat_lightning_triggerChain,
            combat_runeword_absoluteZero_calcAmp: DamageCalc.combat_runeword_absoluteZero_calcAmp,
            combat_runeword_elementalFusion_check: DamageCalc.combat_runeword_elementalFusion_check,
            phase_enemy_processTurn: game_phase.phase_enemy_processTurn,
            phase_calcVenomEffectiveStacks: game_phase.phase_calcVenomEffectiveStacks,
            combat_flyingSword_assignTarget: combat_system.combat_flyingSword_assignTarget,
            combat_flyingSword_addSon: combat_system.combat_flyingSword_addSon,
            combat_finalizeEnemyKill: silent,
            combat_reportDamage: silent,
            combat_triggerChromaticAberration: silent,
            spawn_createFloatingText: silent,
            spawn_createParticle: silent,
            spawn_createSkillIgnition: silent,
            spawn_pushParticleWithLimit: silent,
            spawn_createShockwave: silent,
            spawn_createImpactBlast: silent,
            spawn_addScore: silent,
            ui_updateDamageStats: silent,
        });
        return this;
    }

    combatSchedule = (action, delay) => {
        this.scheduled.push({ action, frame: this.frames + Math.max(1, Math.round(delay * 0.06)) });
    };

    combat_recordDamage(amount, attribute) {
        if (!this.waveTarget || amount <= 0) return;
        const key = attribute === 'venom' ? 'poison' : 'burn';
        const hpLoss = Math.min(this._waveHpLoss, amount);
        if (hpLoss <= 0) return;
        this.waveTarget[key] += hpLoss;
        const enemy = this.enemies[this.waveTarget.target - 1];
        this.addEffect({ type: key, x: enemy.pos.x, y: enemy.pos.y, damage: hpLoss, life: 52 });
    }

    combat_onLaserBeam(points, width, color) {
        this.addEffect({ type: 'beam', points, width, color, life: 20 });
    }

    combat_wind_addAnchor(x, y) {
        this.addEffect({ type: 'wind', x, y, life: 40 });
    }

    spawn_createProjectileExplosion(x, y, theme, { radius = 60 } = {}) {
        this.addEffect({ type: 'explosion', x, y, radius, color: theme.waveColor, life: 22 });
    }

    targetStatus(enemy) {
        return {
            id: enemy.trialId, life: rounded(Math.max(0, enemy.hp)), max: enemy.maxHp,
            temp: rounded(enemy.temp), poison: enemy.venomStacks, demoLabel: enemy.demoLabel,
        };
    }
}

export function createWorkshopTrial(game, options) {
    return new WorkshopTrial(game, options).connectCombat();
}
