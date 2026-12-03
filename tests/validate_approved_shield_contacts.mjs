import assert from 'node:assert/strict';

function installBrowserStubs() {
    const makeContext = () => {
        const gradient = { addColorStop() {} };
        return new Proxy({
            canvas: null,
            globalAlpha: 1,
            globalCompositeOperation: 'source-over',
            imageSmoothingEnabled: true,
            fillStyle: '#000000',
            strokeStyle: '#000000',
            lineWidth: 1,
            lineCap: 'butt',
            lineJoin: 'miter',
            font: '10px sans-serif',
            textAlign: 'start',
            textBaseline: 'alphabetic',
            shadowBlur: 0,
            shadowColor: 'transparent',
            createLinearGradient: () => gradient,
            createRadialGradient: () => gradient,
            measureText: (text) => ({ width: String(text || '').length * 8 }),
            getImageData: (x, y, w, h) => ({
                data: new Uint8ClampedArray(Math.max(1, w | 0) * Math.max(1, h | 0) * 4),
                width: w,
                height: h,
            }),
        }, {
            get(target, key) {
                if (key in target) return target[key];
                return () => {};
            },
            set(target, key, value) {
                target[key] = value;
                return true;
            },
        });
    };
    const makeCanvas = () => {
        const context = makeContext();
        const canvas = {
            width: 1,
            height: 1,
            getContext: () => context,
            toDataURL: () => 'data:image/png;base64,',
        };
        context.canvas = canvas;
        return canvas;
    };

    globalThis.HTMLCanvasElement = class {};
    globalThis.OffscreenCanvas = class {
        constructor(width, height) {
            this.width = width;
            this.height = height;
        }
        getContext() {
            return makeContext();
        }
    };
    globalThis.Image = class {
        set src(value) {
            this._src = value;
            if (typeof this.onload === 'function') queueMicrotask(() => this.onload());
        }
        get src() {
            return this._src;
        }
    };
    globalThis.document = {
        createElement(tagName) {
            return tagName === 'canvas'
                ? makeCanvas()
                : {
                    style: {},
                    classList: { add() {}, remove() {}, toggle() {} },
                    appendChild() {},
                    remove() {},
                    setAttribute() {},
                    getContext: () => makeContext(),
                };
        },
        getElementById() {
            return {
                innerText: '',
                textContent: '',
                style: {},
                classList: { add() {}, remove() {}, toggle() {} },
                appendChild() {},
                remove() {},
            };
        },
        body: { appendChild() {} },
    };
    globalThis.window = globalThis;
    globalThis.localStorage = {
        getItem(key) {
            return key === 'ea_art_mode' ? 'pixel' : null;
        },
        setItem() {},
        removeItem() {},
    };
}

installBrowserStubs();

const { Enemy } = await import('../src/entities/enemy.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { defenseContacts } = await import('../src/pixel/enemy_defenses.js');
const { _setArtModeForTest } = await import('../src/render/art_mode.js');

function noOp() {}

const game = {
    width: 320,
    height: 320,
    enemyWidth: 20,
    enemyHeight: 20,
    combatGridTopY: 100,
    hasCombatWall: false,
    isDemo: false,
    ownedRelics: [],
    enemies: [],
    particles: [],
    perfQualityLevel: 'high',
    combat_damageEnemy(enemy, projectile, damageOverride = null) {
        const amount = damageOverride ?? projectile.config.damage;
        return enemy.takeDamage(amount, projectile);
    },
    combat_reportDamage: noOp,
    spawn_createFloatingText: noOp,
    spawn_createParticle: noOp,
    spawn_createShockwave: noOp,
    spawn_pushParticleWithLimit: noOp,
    spawn_createExplosionHitGust: noOp,
    sys_getCombatBounds() {
        return { left: 0, right: 320 };
    },
    triggerScreenShake: noOp,
};
globalThis.game = game;

function makeEnemy(affixes, options = {}) {
    const type = options.type || 'normal';
    const enemy = new Enemy(100, 100, 20, 20, 100, 100, type, [...affixes]);
    Object.assign(enemy, options.stats || {});
    enemy.active = true;
    return enemy;
}

function leftSource(enemy, config = {}) {
    return {
        pos: { x: enemy.pos.x - 60, y: enemy.pos.y },
        vel: { x: 10, y: 0 },
        config,
    };
}

function assertNear(actual, expected, label) {
    assert(Math.abs(actual - expected) < 1e-9, `${label}: expected ${expected}, got ${actual}`);
}

function assertDirectionalContact(enemy, kind, timing, source) {
    const fx = enemy._defenseImpactFx?.[kind];
    assert(fx, `${kind}: snapshot exists`);
    assert.equal(fx.mode, 'directional', `${kind}: source side is directional`);
    assertNear(fx.sideAngle, Math.PI, `${kind}: contact faces the left-side source`);
    assert.equal(fx.duration, timing, `${kind}: approved duration is in the snapshot`);
    assert.equal(fx.break, false, `${kind}: held contact is not a fracture`);
    assert.equal(fx.membraneStack, null, `${kind}: pixel mode does not allocate legacy membrane layers`);
    assert(source && Number.isFinite(source.pos.x), `${kind}: directional source is explicit`);
    const contact = defenseContacts(enemy).find((item) => item.kind === kind);
    assert(contact, `${kind}: pixel contact reads the existing snapshot`);
    assert.equal(contact.breaking, false, `${kind}: held contact remains intact`);
    assert.equal(contact.remaining, timing, `${kind}: pixel contact uses the real visual timer`);
}

const shield = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
const shieldSource = leftSource(shield);
const shieldResult = shield.takeDamage(10, shieldSource);
assert.equal(shield.hp, 95, 'standard shield still takes its existing 50% damage');
assert.equal(shield.shieldCharges, 1, 'standard shield holds after consuming exactly one layer');
assert(shield.affixes.includes('shield'), 'held standard shield keeps its affix');
assert.equal(shieldResult.blockedBy, 'shield', 'standard shield preserves damage-result attribution');
assert.equal(shield.shieldHitTimer, 26, 'standard shield uses the approved 26-frame block clock');
assertDirectionalContact(shield, 'shield', 26, shieldSource);

const phase = makeEnemy(['phaseShield', 'shield']);
phase._applyPhaseShieldInitialBonus();
phase.shieldCharges = 2;
phase.phaseShieldDisabledThisTurn = false;
const phaseSource = leftSource(phase);
assert.equal(phase.takeDamage(10, phaseSource).blockedBy, 'phaseShield');
assert.equal(phase.shieldCharges, 1, 'phase shield holds after consuming exactly one layer');
assert(phase.affixes.includes('shield'), 'held phase shield keeps shield semantics');
assert.equal(phase._phaseShieldBlockTimer, 26, 'phase shield uses the approved 26-frame block clock');
assertDirectionalContact(phase, 'phaseShield', 26, phaseSource);

const ward = makeEnemy(['deflectionWard'], { stats: { wardBarrier: 10 } });
const wardSource = leftSource(ward, { pierce: 1 });
const wardResult = ward.takeDamage(2, wardSource);
assert.equal(ward.wardBarrier, 8, 'deflection ward holds after absorbing exactly the incoming damage');
assert.equal(wardResult.blockedBy, 'ward', 'deflection ward preserves its damage result');
assert.equal(ward._wardBlockTimer, 18, 'deflection ward uses the approved 18-frame block clock');
assertDirectionalContact(ward, 'ward', 18, wardSource);

const living = makeEnemy(['livingArmor'], {
    stats: { livingArmorHp: 10, livingArmorMax: 10, livingArmorBaseMax: 10 },
});
const livingSource = leftSource(living);
const livingResult = living.takeDamage(2, livingSource);
assert.equal(living.livingArmorHp, 8, 'living armor holds after absorbing the physical hit');
assert.equal(living.hp, 100, 'living armor still prevents body damage');
assert.equal(livingResult.blockedBy, 'livingArmor', 'living armor preserves its damage result');
assert.equal(living._livingArmorHitTimer, 28, 'living armor uses the approved 28-frame block clock');
assertDirectionalContact(living, 'livingArmor', 28, livingSource);

const energy = makeEnemy(['energyArmor'], { stats: { energyArmorShield: 10 } });
const energySource = leftSource(energy);
const energyResult = energy.takeDamage(2, energySource);
assert.equal(energy.energyArmorShield, 8, 'charged energy armor holds after absorbing the hit');
assert.equal(energy.hp, 100, 'charged energy armor still prevents body damage');
assert.equal(energyResult.blockedBy, 'energyArmor', 'charged energy armor preserves its damage result');
assert.equal(energy._energyArmorBlockTimer, 16, 'energy armor uses the approved 16-frame clock');
assertDirectionalContact(energy, 'energyArmor', 16, energySource);

const radiant = makeEnemy(['radiantAegis'], {
    type: 'elite',
    stats: { radiantAegis: 5, radiantAegisMax: 5, radiantAegisBroken: false },
});
const radiantSource = leftSource(radiant);
const radiantResult = radiant.takeDamage(2, radiantSource);
assert.equal(radiant.radiantAegis, 3, 'radiant aegis holds after absorbing the hit');
assert.equal(radiant.hp, 100, 'radiant aegis still prevents body damage');
assert.equal(radiantResult.blockedBy, 'radiantAegis', 'radiant aegis preserves its damage result');
assert.equal(radiant._radiantAegisPulseTimer, 26, 'radiant aegis uses the approved 26-frame block clock');
assertDirectionalContact(radiant, 'radiantAegis', 26, radiantSource);

const low = makeEnemy(['lowDamageImmune']);
const lowSource = leftSource(low);
const lowResult = low.takeDamage(2, lowSource);
assert.equal(low.hp, 100, 'low-damage immunity still stops sub-threshold body damage');
assert.equal(lowResult.blockedBy, 'lowDamageImmune', 'low-damage immunity preserves its damage result');
assert.equal(low._lowDamageImmuneBlockTimer, 14, 'low-damage immunity uses the approved 14-frame clock');
assertDirectionalContact(low, 'lowDamageImmune', 14, lowSource);

const front = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
front.takeDamage(2, null);
const frontFx = front._defenseImpactFx.shield;
assert.equal(frontFx.mode, 'front', 'a non-projectile resolution has no invented direction');
assertNear(frontFx.sideAngle, -Math.PI / 2, 'a non-projectile resolution uses the approved front angle');
assert.equal(frontFx.duration, 26, 'a non-projectile resolution keeps the approved visual clock');
assert.equal(defenseContacts(front)[0].front, true, 'pixel mode receives the full-front contact');

const overflow = makeEnemy(['energyArmor']);
const overflowSource = leftSource(overflow);
const overflowResult = overflow.takeDamage(50, overflowSource);
assert.equal(overflow.hp, 80, 'energyArmor overflow still applies exactly the approved damage threshold');
assert.equal(overflow.energyArmorShield, 30, 'energyArmor overflow is stored as shield without changing its amount');
assert.equal(overflowResult.blockedBy, 'energyArmor', 'energyArmor overflow remains attributed to the defense layer');
assert.equal(overflow._energyArmorBlockTimer, 16, 'energyArmor overflow lights the approved 16-frame clock');
assertDirectionalContact(overflow, 'energyArmor', 16, overflowSource);
assert.equal(overflow._defenseImpactFx.energyArmor.absorbed, 30, 'energyArmor overflow reports the absorbed amount');

function assertBreak(kind, enemy, amount, source, timerKey, timing) {
    enemy.takeDamage(amount, source);
    const fx = enemy._defenseImpactFx?.[kind];
    assert(fx, `${kind}: fracture snapshot exists`);
    assert.equal(fx.break, true, `${kind}: final layer reports a fracture`);
    assert.equal(fx.duration, timing, `${kind}: fracture uses the approved duration`);
    assert.equal(enemy[timerKey], timing, `${kind}: fracture timer uses the approved duration`);
    const contact = defenseContacts(enemy).find((item) => item.kind === kind);
    assert(contact?.breaking, `${kind}: pixel mode receives the fracture state`);
    assert.equal(contact.remaining, timing, `${kind}: pixel fracture uses the real timer`);
}

const shieldBreak = makeEnemy(['shield'], { stats: { shieldCharges: 1 } });
assertBreak('shield', shieldBreak, 40, leftSource(shieldBreak), '_shieldBreakTimer', 28);

const phaseBreak = makeEnemy(['phaseShield', 'shield'], {
    stats: { shieldCharges: 1, _phaseShieldInitialApplied: true, phaseShieldDisabledThisTurn: false },
});
assertBreak('phaseShield', phaseBreak, 40, leftSource(phaseBreak), '_phaseShieldBreakTimer', 28);

const wardBreak = makeEnemy(['deflectionWard'], { stats: { wardBarrier: 1 } });
assertBreak('ward', wardBreak, 10, leftSource(wardBreak, { pierce: 1 }), '_wardBreakTimer', 20);

const livingBreak = makeEnemy(['livingArmor'], { stats: { livingArmorHp: 1 } });
assertBreak('livingArmor', livingBreak, 10, leftSource(livingBreak), '_livingArmorBreakTimer', 30);

const radiantBreak = makeEnemy(['radiantAegis'], {
    type: 'elite',
    stats: { radiantAegis: 1, radiantAegisMax: 1, radiantAegisBroken: false },
});
assertBreak('radiantAegis', radiantBreak, 10, leftSource(radiantBreak), '_radiantAegisBreakTimer', 30);

const ticked = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
ticked.takeDamage(2, leftSource(ticked));
ticked._tickVisualFxTimers(1);
assert.equal(ticked.shieldHitTimer, 25, 'visual clock advances by one frame');
assert.equal(ticked.shieldCharges, 1, 'visual clock advance cannot restore or consume shield layers');

const noRandomEnemy = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
const originalRandom = Math.random;
let randomCalls = 0;
Math.random = () => {
    randomCalls++;
    return 0.5;
};
try {
    noRandomEnemy._triggerDefenseImpactFx('shield', leftSource(noRandomEnemy), 26, { absorbed: 1 });
} finally {
    Math.random = originalRandom;
}
assert.equal(randomCalls, 0, 'pixel contact snapshot does not request legacy membrane layers or consume RNG');

_setArtModeForTest('bitmap');
try {
    const bitmap = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
    bitmap._triggerDefenseImpactFx('shield', leftSource(bitmap), 26, { absorbed: 8 });
    assert.equal(bitmap._defenseImpactFx.shield.membraneStack?.length, 3, 'bitmap mode keeps its existing three-layer membrane branch');
} finally {
    _setArtModeForTest('pixel');
}

function projectile(config, shotId) {
    return new Projectile(100, 100, { x: 0, y: 0 }, {
        damage: 40,
        bounce: 0,
        pierce: 1,
        scatter: 0,
        cryo: 0,
        pyro: 0,
        lightning: 0,
        wind: 0,
        venom: 0,
        ...config,
    }, false, shotId);
}

const realProjectileEnemy = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
game.enemies = [realProjectileEnemy];
const firstShot = projectile({}, 'identity-shot-1');
firstShot.update(320, 320, game.enemies, noOp, 1);
assert.equal(realProjectileEnemy.shieldCharges, 1, 'first identified projectile consumes exactly one shield layer');
assert.equal(realProjectileEnemy.hp, 80, 'first identified projectile preserves the existing 40-damage shield outcome');
assert.equal(realProjectileEnemy.shieldHitTimer, 26, 'first projectile starts the approved visual clock');

for (let frame = 0; frame < 16; frame++) {
    firstShot.update(320, 320, game.enemies, noOp, 1);
}
assert.equal(realProjectileEnemy.shieldCharges, 1, 'the same projectile inside its original pursuit window cannot double-consume');
assert.equal(realProjectileEnemy.hp, 80, 'the same projectile inside its pursuit window cannot double-damage');
assert.equal(realProjectileEnemy.shieldHitTimer, 26, 'mechanical pursuit cooldown cannot shorten the visual clock');

const secondShot = projectile({}, 'identity-shot-2');
secondShot.update(320, 320, game.enemies, noOp, 1);
assert.equal(realProjectileEnemy.shieldCharges, 0, 'a second projectile with a distinct identity can consume in the same visual window');
assert.equal(realProjectileEnemy.hp, 60, 'the second identified projectile applies the existing shield damage rule');
assert.equal(realProjectileEnemy.affixes.includes('shield'), false, 'the second identified projectile breaks the final layer');
assert.equal(realProjectileEnemy._shieldBreakTimer, 28, 'the second identified projectile starts the approved 28-frame fracture clock');

const directEnemy = makeEnemy(['shield'], { stats: { shieldCharges: 2 } });
directEnemy.takeDamage(10, null);
directEnemy.takeDamage(10, null);
assert.equal(directEnemy.shieldCharges, 0, 'source-less calls are not deduplicated by the presentation clock');
assert.equal(directEnemy.hp, 90, 'source-less calls preserve the existing per-call shield damage rules');

console.log('PASS: seven approved shield materials, direction/front snapshots, held/break clocks, pixel RNG isolation, and projectile identity semantics.');
