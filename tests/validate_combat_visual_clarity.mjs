// Run from the repository root with node tests/validate_combat_visual_clarity.mjs
import assert from 'node:assert/strict';

const noop = () => {};
globalThis.window = globalThis;
Object.assign(globalThis, {
    innerWidth: 375, innerHeight: 667, devicePixelRatio: 1,
    addEventListener: noop, removeEventListener: noop,
    matchMedia: () => ({ matches: false, addListener: noop, addEventListener: noop }),
});
Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: () => null, setItem: noop, removeItem: noop },
});

// Record actual canvas commands, including state isolation, rather than matching source text.
globalThis.ImageData = class {
    constructor(data, width, height) { Object.assign(this, { data, width, height }); }
};
function canvas(width = 1, height = 1) {
    const stack = [];
    const events = [];
    const surface = { width, height, style: {} };
    let pixels;
    const gradient = () => ({ addColorStop: (offset, color) => events.push({ op: 'stop', offset, color }) });
    const g = {
        canvas: surface, globalAlpha: 1, shadowBlur: 0, events, stack,
        save() {
            const { globalAlpha, fillStyle, strokeStyle, shadowBlur, lineWidth } = this;
            stack.push({ globalAlpha, fillStyle, strokeStyle, shadowBlur, lineWidth });
        },
        restore() {
            assert.ok(stack.length, 'unbalanced canvas restore');
            Object.assign(this, stack.pop());
        },
        getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        createRadialGradient: gradient, createLinearGradient: gradient,
        createImageData: (w, h) => new ImageData(new Uint8ClampedArray(w * h * 4), w, h),
        getImageData(x, y, w, h) { return pixels || this.createImageData(w, h); },
        putImageData(image) { pixels = image; },
        measureText: text => ({ width: String(text).length * 6 }),
    };
    for (const op of ['fillRect', 'drawImage', 'arc', 'clip', 'stroke', 'lineTo', 'fillText']) {
        g[op] = (...args) => events.push({
            op, args, color: op === 'stroke' ? g.strokeStyle : g.fillStyle, alpha: g.globalAlpha, blur: g.shadowBlur,
        });
    }
    // Offscreen armor grafts use nearest-neighbor blits. Keep their real alpha for silhouette tests.
    const recordImage = g.drawImage;
    g.drawImage = (...args) => {
        recordImage(...args);
        const [src, x, y, w = src.width, h = src.height] = args;
        if (!surface.raster || !src.getContext) return;
        const data = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
        pixels ??= g.createImageData(surface.width, surface.height);
        for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
            if (x + u < 0 || y + v < 0 || x + u >= surface.width || y + v >= surface.height) continue;
            const i = (Math.floor((v + 0.5) * src.height / h) * src.width + Math.floor((u + 0.5) * src.width / w)) * 4;
            const j = ((y + v) * surface.width + x + u) * 4;
            if (g.globalCompositeOperation === 'destination-in') pixels.data[j + 3] *= data[i + 3] / 255;
            else if (data[i + 3]) pixels.data.set(data.subarray(i, i + 4), j);
        }
    };
    for (const op of ['beginPath', 'closePath', 'moveTo', 'translate', 'rotate', 'scale', 'setTransform', 'roundRect',
        'resetTransform', 'clearRect', 'fill', 'rect', 'ellipse', 'strokeRect', 'quadraticCurveTo',
        'bezierCurveTo', 'setLineDash', 'strokeText', 'transform']) g[op] = noop;
    surface.getContext = () => g;
    return surface;
}

const scaling = await import('../src/combat/attribute_scaling.js');
const visuals = await import('../src/render/composite_ammo_visuals.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { Enemy } = await import('../src/entities/enemy.js');
const { _setArtModeForTest } = await import('../src/render/art_mode.js');
const gacha = await import('../src/ui/gacha_ceremony.js');
const { pxDrawEnemy, tickEnemyHpReveal, getEnemyContactFrame } = await import('../src/pixel/enemy_render.js');
const { getSilhouetteInteriorSpans } = await import('../src/pixel/enemy_sprites.js');
const { spawn_system } = await import('../src/spawn_system.js');
const { render_system } = await import('../src/render_system.js');
const { computePixelLayout } = await import('../src/render/pixel_canvas.js');
globalThis.document = { createElement: tag => tag === 'canvas' ? Object.assign(canvas(), { raster: true }) : { style: {} } };

function deliver(rarity, express = false, skipSpot = false) {
    const engine = gacha.createArcadeGachaEngine({ round: 10, ownedRelics: [] }, { candidateCount: 1, rng: () => 0.42 });
    const slot = gacha.getFinalChuteGeometries().find(chute => chute.kind === 'win');
    engine.phase = 'pinboard';
    if (skipSpot) engine._stage3RareSpotCount = 3;
    Object.assign(engine.balls[0], {
        type: 'lightning', name: '雷', rarity, miracle: rarity === 'miracle',
        transcendentForm: rarity === 'transcendent' ? 'tesla' : null,
        state: express ? 'express_rail' : 'pinboard', expressRail: express, expressDist: 9999,
        x: slot.cx, y: slot.floorY - 1, vx: 0, vy: 15,
    });
    engine.stepGachaPhysics(1 / 60, true);
    assert.equal(engine.balls[0].state, 'won');
    return engine;
}

const palettes = gacha.GACHA_SPOTLIGHT_PALETTES;
for (const [rarity, main, second, banner] of [
    ['rare', '#38bdf8', '#60a5fa', '✦ 稀有蓝光出货!'],
    ['epic', '#c084fc', '#a855f7', '✦ 史诗紫光出货!'],
    ['legendary', '#fde047', '#f59e0b', '✦ 传说金光出货!'],
    ['transcendent', '#fde047', '#fff7cc', '✦✦ 超凡珠现世!'],
]) {
    for (const express of [false, true]) {
        const { rareSpotlight, sparks, shockwaves } = deliver(rarity, express);
        assert.equal(rareSpotlight.bannerText, banner);
        assert.deepEqual(shockwaves.map(w => w.color), [main, second]);
        assert.ok(sparks.length && sparks.every(s => [main, second].includes(s.color)), rarity);
    }
}
for (const express of [false, true]) {
    const engine = deliver('rare', express, true);
    assert.equal(engine.rareSpotlight.active, false);
    const effects = [...engine.sparks, ...engine.shockwaves];
    assert.ok(effects.length && effects.every(e => ['#38bdf8', '#60a5fa'].includes(e.color)));
}
assert.equal(palettes.miracle.primary, '#fde047');
assert.equal(palettes.ultra.primary, '#fde047');
assert.equal(palettes.rare.halo, '#0284c7');
assert.ok(palettes.rare.rays < palettes.legendary.rays);
assert.ok(palettes.rare.durations.every((d, i) => d < palettes.legendary.durations[i]));
console.log('PASS gacha: blue rare, violet epic, gold legendary/miracle, gold-white transcendent; both exits and fallback');

const size = scaling.computeProjectileSizeProfile;
assert.equal(size({}).visualRadius, 5.8);
const forms = { wind: 'bounce', sword: 'pierce', cluster: 'scatter', solar: 'pyro',
    permafrost: 'cryo', tesla: 'lightning', plague: 'venom', prism: 'damage' };
const allForms = { forms: Object.fromEntries(Object.keys(forms).map(key => [key, { rank: 3 }])) };
assert.equal(size({ _refine: allForms, _condensed: { pyro: { rank: 4 } } }).visualRadius, 5.8);
for (const key of scaling.STACKABLE_ATTR_KEYS) {
    let lastIntensity = 0;
    for (let n = 1; n <= 50; n++) {
        const p = size({ [key]: n, _refine: allForms });
        assert.ok(p.visualRadius <= 11.5 && p.collisionRadius <= 10);
        const vfx = scaling.getAttrVfxProfile(key, n, 4);
        assert.ok(vfx.intensity > lastIntensity);
        lastIntensity = vfx.intensity;
        if (n < 10) assert.ok(vfx.tier === 1 && !vfx.ringLayers && !vfx.hasOverdrive);
    }
}
const max = Projectile.calculateVisualParams({ damage: 50, pyro: 50 }, false);
assert.equal(max.visualRadius, 11.5);
assert.equal(max.radius, 10);
const partial = Projectile.calculateVisualParams({ damage: 50, _scatterRole: 'partial', _scatterPartialShare: 0.2 }, true);
assert.ok(Math.abs(partial.visualRadius / max.visualRadius - 0.628) < 0.001);
console.log('PASS size: 5.8 / 11.5 / 10 px, single scatter scale, 9 attributes x 50 layers, no empty-rank inflation');

for (const [form, key] of Object.entries(forms)) {
    const ranks = { forms: { [form]: { rank: 3 } } };
    const factors = [0, 9, 10, 19, 20, 34, 35, 50].map(n => visuals.transcendentStackFactor({ [key]: n }, form));
    assert.deepEqual(factors, [0.2, 0.35, 0.5, 0.5, 0.72, 0.72, 1, 1]);
    for (const quality of ['high', 'medium', 'low']) {
        for (const n of [1, 9, 10, 20, 35, 50]) {
            const recipe = { [key]: n, _refine: ranks };
            const ctx = canvas().getContext();
            const radius = size(recipe).visualRadius;
            visuals.drawCompositeAmmo(ctx, recipe, { radius, combat: true, quality, time: 0.7 });
            assert.equal(ctx.stack.length, 0);
            assert.ok(ctx.events.every(e => !e.blur));
            assert.equal(ctx.events[0].op, 'arc');
            assert.equal(ctx.events[0].args[2], radius * 1.35);
            assert.equal(ctx.events[1].op, 'clip');
            const outer = ctx.events.slice(2).filter(e => e.op === 'arc' && e.args[2] > radius);
            assert.equal(outer.length > 0, n >= 10, form + ' ' + n);
            assert.ok(outer.every(e => e.args[2] <= radius * 1.35 && e.alpha <= 0.6));
        }
    }
}
assert.equal(visuals.transcendentStackFactor({ pyro: 50, cryo: 2 }, 'permafrost'), 0.2 + 2 / 60);
console.log('PASS VFX: 8 forms x 3 quality tiers, real stack thresholds, no low-stack outer ring, 1.35r clip');

function drawEnemy(overrides) {
    const enemy = {
        active: true, type: 'normal', width: 42, height: 42, pos: { x: 60, y: 60 },
        hp: 50, displayHp: 50, delayedHp: 50, greenHp: 50, maxHp: 100,
        affixes: [], visualSeed: 0.25, ...overrides,
    };
    const ctx = canvas().getContext();
    pxDrawEnemy(ctx, enemy);
    assert.equal(ctx.stack.length, 0);
    assert.equal(ctx.globalAlpha, 1);
    const first = ctx.events.findIndex(e => e.op === 'drawImage');
    assert.ok(first > 0, 'missing sprite or background');
    const bars = ctx.events.slice(0, first);
    checkSlotCommands(bars);
    const images = ctx.events.filter(e => e.op === 'drawImage');
    assert.ok(images.length >= 2);
    assert.equal(images.at(-1).alpha, 1, 'HP text must be opaque');
    const frame = getEnemyContactFrame(enemy);
    return { enemy, frame, bars, body: images[0], images };
}

function checkSlotCommands(bars) {
    assert.ok(bars.length > 0);
    for (const e of bars) {
        assert.equal(e.op, 'fillRect');
        assert.ok(e.args.every(Number.isInteger) && e.args[2] > 0 && e.args[3] > 0);
        assert.equal(e.alpha, 1);
        assert.equal(e.blur, 0);
        assert.ok(!['#ffe3dc', '#7d6975', '#ce403e'].includes(e.color));
    }
}

// Resolve overdraw, so a bevel or delayed band hidden by a later fill cannot pass.
function colorAt(bars, x, y) {
    return bars.findLast(({ args: [u, v, w, h] }) => x >= u && x < u + w && y >= v && y < v + h)?.color;
}

// Validate every painted pixel against the original material, not the renderer's own span list.
function checkInterior({ enemy, frame, bars, body }) {
    const [sprite, bx, by] = body.args;
    const { w, h, material } = frame;
    assert.equal(frame.inset, 0);
    assert.equal(sprite.width, w);
    assert.equal(sprite.height, h);
    assert.equal(frame.interior, getSilhouetteInteriorSpans(material));
    const read = c => c.getContext('2d').getImageData(0, 0, w, h).data;
    const solid = read(material), carved = read(sprite);
    const pixels = new Array(w * h);
    for (const { color, args: [x, y, width, height] } of bars) {
        assert.ok(x >= enemy.pos.x - enemy.width / 2 && x + width <= enemy.pos.x + enemy.width / 2);
        assert.ok(y >= enemy.pos.y - enemy.height / 2 && y + height <= enemy.pos.y + enemy.height / 2);
        assert.ok(x > bx && y > by && x + width < bx + w && y + height < by + h);
        for (let v = y - by; v < y - by + height; v++) {
            pixels.fill(color, v * w + x - bx, v * w + x - bx + width);
        }
    }
    const holes = [];
    let shadow = 0, bevel = 0;
    for (let p = 0; p < pixels.length; p++) {
        const i = p * 4;
        if (pixels[p]) {
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                assert.ok(solid[(p + dy * w + dx) * 4 + 3] >= 200, 'HP crossed the original silhouette or ink outline');
            }
        }
        if (solid[i + 3] && !carved[i + 3]) {
            assert.ok(pixels[p], 'cutout reveals the battlefield instead of the HP cavity');
            holes.push(p);
        }
        if (!solid[i + 3]) assert.equal(carved[i + 3], 0, 'rim extended beyond armor');
        if (carved[i] === 9 && carved[i + 1] === 11 && carved[i + 2] === 18) shadow++;
        if (carved[i] === 75 && carved[i + 1] === 80 && carved[i + 2] === 99) bevel++;
    }
    assert.ok(holes.length && shadow && bevel, 'missing open glass or stone bevel');
    return { pixels, holes, solid, carved };
}

const designs = [
    {}, { type: 'elite' }, { baseArchetype: 'bastion', width: 78 }, { baseArchetype: 'eliteGolem' },
    { baseArchetype: 'prism', width: 26, height: 64 }, { baseArchetype: 'echoSpire', width: 18, height: 56 },
    { width: 22, height: 20 }, { baseArchetype: 'prism', width: 26, height: 26 },
    { baseArchetype: 'gravityWell', width: 86, height: 86 },
    { width: 19, height: 48 }, { type: 'boss', bossType: 'ignis', width: 84, height: 64 },
    { type: 'boss', bossType: 'ouroboros', width: 98, height: 72, collisionData: { radius: 40, thickness: 16 } },
];
for (const perfQualityLevel of ['high', 'medium', 'low']) {
    const combatHost = { perfQualityLevel };
    for (const design of designs) {
        const sample = hp => drawEnemy({ combatHost, ...design, hp, displayHp: hp, delayedHp: hp, greenHp: hp });
        const full = sample(100), half = sample(50);
        const { w, h } = full.frame;
        assert.deepEqual([w, h], [full.enemy.width - 2, full.enemy.height - 2]);
        assert.equal(full.body.alpha, 1);
        const filled = checkInterior(full);
        const drained = checkInterior(half);
        assert.deepEqual(drained.holes, filled.holes, 'livingPlate moved or filled windows');
        assert.ok(filled.holes.some(p => ['#6e1925', '#a62637', '#cf3848', '#561840', '#8a2460', '#b8387d',
            '#5c1125', '#961a3b', '#c72e55'].includes(filled.pixels[p])), 'full liquid not visible');
        const low = checkInterior(sample(10));
        assert.ok(low.holes.some(p => low.pixels[p] === '#11131d'));
        if (design.bossType === 'ouroboros') {
            const center = Math.floor(h / 2) * w + Math.floor(w / 2);
            assert.equal(filled.pixels[center], undefined);
            assert.equal(filled.carved[center * 4 + 3], 0);
            assert.ok(filled.holes.some(p => p < center) && filled.holes.some(p => p > center));
            // At gapAngle=0 the sprite has turned clockwise by 90 degrees.
            const hubs = [[0, -0.375], [0.33, -0.2], [0.32, 0.14], [0, 0.295], [-0.32, 0.14], [-0.33, -0.2]];
            for (const p of filled.holes) {
                const u = (Math.floor(p / w) + 0.5 - h / 2) / h;
                const v = (w / 2 - (p % w) - 0.5) / h;
                assert.ok(hubs.every(([x, y]) => Math.hypot(u - x, v - y) > 0.075));
            }
        } else {
            const single = w < 20 || ['prism', 'echoSpire'].includes(design.baseArchetype);
            const row = Math.floor(filled.holes[0] / w);
            const channels = filled.holes.filter(p => Math.floor(p / w) === row).map(p => p % w);
            assert.ok(single ? [2, 3].includes(channels.length) : [6, 8].includes(channels.length));
            for (const x of channels) assert.ok(channels.includes(w - x - 1), 'asymmetric armor window');
            for (const x of [channels[0] - 2, channels[0] - 1, channels.at(-1) + 1, channels.at(-1) + 2]) {
                assert.equal(filled.carved[(row * w + x) * 4 + 3], 255);
            }
        }
    }
    const regular = drawEnemy({ combatHost });
    const { holes, pixels } = checkInterior(regular);
    assert.deepEqual(regular.body.args.slice(1), [40, 40]);
    for (const color of ['#11131d', '#ff9c8a', '#cf3848', '#a62637']) {
        assert.ok(holes.some(p => pixels[p] === color), 'missing exposed ' + color);
    }
    for (const [type, colors] of [
        ['normal', ['#ff9c8a', '#cf3848', '#a62637', '#6e1925', '#4d1019']],
        ['elite', ['#f3a6d4', '#b8387d', '#8a2460', '#561840']],
        ['boss', ['#f5d98a', '#c72e55', '#961a3b', '#5c1125']],
    ]) {
        const slot = checkInterior(drawEnemy({ combatHost, type })).pixels;
        for (const color of colors) assert.ok(slot.includes(color), color);
    }
    const empty = drawEnemy({ combatHost, hp: 0, displayHp: 0, delayedHp: 0, greenHp: 0 });
    const ticks = empty.bars.filter(b => b.color === '#1d2132');
    assert.deepEqual(ticks.map(b => b.args[1]), [51, 51, 60, 60, 69, 69]);
    const sliver = drawEnemy({ combatHost, displayHp: 1, hp: 1, greenHp: 1, delayedHp: 5 });
    assert.deepEqual([76, 77, 78, 79].map(y => colorAt(sliver.bars, 60, y)), ['#11131d', '#ffd89b', '#ff9c8a', undefined]);
    const hit = drawEnemy({
        combatHost, hp: 30, delayedHp: 100, greenHp: 75, shieldCharges: 2, temp: 27,
        actionPhase: 'telegraphing', telegraphIntent: { key: 'heal' },
    });
    const damage = checkInterior(hit);
    assert.deepEqual([42, 43, 50, 51, 58, 59, 60].map(y => colorAt(hit.bars, 60, y)),
        ['#ffd89b', '#c86d35', '#c86d35', '#51df90', '#51df90', '#090b12', '#ff9c8a']);
    assert.ok(damage.pixels.includes('#8a411c'));
    assert.ok(Math.abs(hit.body.alpha - 0.42) < 1e-6);
    assert.ok(hit.images.length >= 5 && hit.images.slice(-5).every(e => e.alpha === 1));
    for (const condition of [{ hitTimer: 7 }, { _hitImpact: 0.1 }, { delayedHp: 51 }, { hp: 49 }]) {
        const alpha = drawEnemy({ combatHost, ...condition }).body.alpha;
        assert.ok(alpha >= 0.38 && alpha <= 0.48);
    }
}
_setArtModeForTest('bitmap');
try {
    const fallback = new Enemy(60, 60, 44, 44, 50, 100);
    fallback.delayedHp = 90;
    fallback.initSprite = noop;
    const ctx = canvas().getContext();
    fallback.draw(ctx);
    const start = ctx.events.findIndex(e => e.op === 'clip') + 1;
    assert.ok(start > 0);
    const bars = [];
    for (const event of ctx.events.slice(start)) {
        if (event.op !== 'fillRect') break;
        bars.push(event);
    }
    checkSlotCommands(bars);
    assert.equal(colorAt(bars, 0, 0), '#ff9c8a');
    assert.equal(colorAt(bars, 0, -10), '#c86d35');
    for (const { args: [x, y, w, h] } of bars) assert.ok(x >= -20 && x + w <= 20 && y >= -20 && y + h <= 20);
    Object.assign(fallback, { width: 98, height: 62, type: 'boss', bossType: 'ouroboros', collisionShape: 'arc',
        collisionData: { radius: 32, thickness: 16 } });
    ctx.events.length = 0;
    fallback._drawHpBackground(ctx, 95.5, 59.5);
    checkSlotCommands(ctx.events);
    for (const { args: [x, y, w, h] } of ctx.events) assert.ok(x >= -47 && x + w <= 47 && y >= -29 && y + h <= 29);
    assert.equal(colorAt(ctx.events, 0, 0), undefined);
    assert.equal(colorAt(ctx.events, 30, 0), '#f5d98a');
} finally {
    _setArtModeForTest('pixel');
}
console.log(`PASS HP: ${designs.length} designs x 3 tiers x 3 HP states, zero silhouette/bounds overflow, transparent windows, intact ring, Canvas bounds`);
const fading = { hitTimer: 3, _hpReveal: 0 };
tickEnemyHpReveal(fading, 1);
assert.ok(fading._hpReveal > 0 && fading._hpReveal < 1);
tickEnemyHpReveal(fading, 2);
fading.hitTimer = 0;
fading.delayedHp = 80;
fading.displayHp = 50;
tickEnemyHpReveal(fading, 30);
assert.equal(fading._hpReveal, 1);
fading.delayedHp = 50;
tickEnemyHpReveal(fading, 12);
assert.equal(drawEnemy(fading).body.alpha, 0.71);
tickEnemyHpReveal(fading, 12);
assert.equal(drawEnemy(fading).body.alpha, 1);
console.log('PASS enemy: background before sprite, delayed/heal/current heights, clear wheel center, 42% body, opaque readouts, 400 ms recovery');

// R1: measure the actual raster commands, including the opaque backing and both poison icons.
function rect({ op, args }) {
    if (op === 'fillRect') return args;
    const [image, x, y] = args;
    return [x, y, image.width, image.height];
}

function overlap([x, y, w, h], [u, v, a, b]) {
    return Math.max(0, Math.min(x + w, u + a) - Math.max(x, u))
        * Math.max(0, Math.min(y + h, v + b) - Math.max(y, v));
}

function readoutRects(ctx, enemy) {
    ctx.events.length = 0;
    pxDrawEnemy(ctx, enemy);
    const images = ctx.events.filter(e => e.op === 'drawImage');
    const hp = images.at(enemy.venomDamage ? -2 : -1);
    assert.equal(hp.args[0].height, 9, 'missing 5x7 outlined HP');
    const rows = ctx.events.slice(ctx.events.indexOf(hp)).filter(e => e.op === 'drawImage' || e.op === 'fillRect');
    if (enemy.venomDamage) assert.ok(rows.length > 3, 'missing poison number or icons');
    return rows.map(rect);
}

function spawnHit(game, enemy, crit = false) {
    return spawn_system.spawn_createFloatingText.call(game, enemy.pos.x, enemy.pos.y + enemy.height / 2 + 4 - (crit ? 10 : 0),
        crit ? '-123' : '-3', '#FF3333', crit ? 18 : 13, null, { kind: 'damage', owner: enemy });
}

const target = {
    active: true, type: 'normal', width: 42, height: 42, pos: { x: 187, y: 222 },
    hp: 7, displayHp: 7, delayedHp: 10, greenHp: 7, maxHp: 10, hitTimer: 2, affixes: [],
};
// Reproduce the original collision without the floating layer's placement step.
const control = canvas(375, 667).getContext();
const [seven] = readoutRects(control, target);
assert.deepEqual([seven[1], seven[3]], [232, 9]);
const unplaced = spawnHit({ floatingTexts: [] }, target);
let collisions = 0, maxCovered = 0;
while (unplaced.life > 0) {
    control.events.length = 0;
    unplaced.update(1);
    unplaced.draw(control);
    if (!control.events.length) continue;
    const glyph = rect(control.events.find(e => e.op === 'drawImage'));
    const area = overlap(seven, glyph);
    if (area > 0) collisions++;
    maxCovered = Math.max(maxCovered, area / (seven[2] * seven[3]));
}
assert.deepEqual([collisions, maxCovered], [18, 1], 'control must reproduce the reported 100% occlusion');

let visibleFrames = 0;
for (const { enemies, dpr, step, repeat } of [
    { enemies: [target], dpr: 1, step: 1 },
    { enemies: [target, { ...target, pos: { x: 187, y: 138 } }, { ...target, pos: { x: 187, y: 180 }, venomDamage: 5 }], dpr: 1, step: 1 },
    { enemies: [{ ...target, width: 30, height: 30, venomDamage: 12345 }], dpr: 2, step: 0.5, repeat: true },
]) {
    const { sx, sy, bufW, bufH } = computePixelLayout(375, 667, dpr);
    const ctx = canvas(bufW, bufH).getContext();
    const game = { enemies, ctx, floatingTexts: [] };
    const matrix = { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 };
    ctx.getTransform = () => matrix;
    for (const enemy of enemies) spawnHit(game, enemy);
    let frames = 0;
    const firstY = new Map();
    const lastY = new Map();
    while (game.floatingTexts.length) {
        assert.ok(frames++ < 150, 'damage numbers must expire');
        if (repeat) {
            if (frames === 12) spawnHit(game, enemies[0], true);
            enemies[0]._jumpFxDuration = 32;
            enemies[0]._jumpFxTimer = Math.max(0, 32 - frames);
            matrix.f = -2.5;
        }
        const readouts = enemies.flatMap(enemy => readoutRects(ctx, enemy));
        matrix.f = 0;
        ctx.events.length = 0;
        render_system.render_floatingTexts.call(game, step);
        const glyphs = ctx.events.filter(e => e.op === 'drawImage');
        assert.equal(glyphs.length, game.floatingTexts.length);
        assert.equal(ctx.events.filter(e => e.op === 'fillRect').length, glyphs.length);
        if (!glyphs.length) continue;
        visibleFrames++;
        // render_floatingTexts draws newest first, including an older hit during accelerated exit.
        glyphs.forEach((glyph, index) => {
            const text = game.floatingTexts.at(-1 - index);
            const y = rect(glyph)[1];
            if (!firstY.has(text)) {
                assert.ok(y + 6 < text._floatingDamageOwner.pos.y * sy, 'must spawn in the upper half');
                firstY.set(text, y);
            }
            lastY.set(text, y);
        });
        for (const event of ctx.events) {
            const ink = rect(event);
            assert.ok(event.alpha > 0 && ink[1] >= 0 && ink[1] + ink[3] <= bufH);
            for (const label of readouts) assert.equal(overlap(ink, label), 0,
                `frame ${frames}: damage ${ink} obscures readout ${label}`);
        }
    }
    assert.equal(firstY.size, enemies.length + Number(!!repeat));
    for (const [text, y] of firstY) assert.ok(lastY.get(text) < y, 'each hit must rise');
    assert.ok(frames >= 49 / step && game._floatingDamageTextsByEnemy.size === 0);
}
console.log(`PASS R1: 375x667, control 18 overlapping frames / 100%, fixed 0 of ${visibleFrames} visible frames (HP, poison, dense column, repeat crit)`);
