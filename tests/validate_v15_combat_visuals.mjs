import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawCompositeAmmo } from '../src/render/composite_ammo_visuals.js';
import { Vec2 } from '../src/utils/math_utils.js';

globalThis.window ??= {};
const { Projectile } = await import('../src/entities/projectile.js');
const { drawAmmoColumnBadges } = await import('../src/pixel/hud_combat.js');

// Record actual paint calls, not just control points or the radius of a clipping path.
// Only unmasked geometry counts towards the exterior. The clipped core is bounded by its radius.
function tracePaint() {
    let state = { x: 0, y: 0, angle: 0, scale: 1, clipped: false, globalAlpha: 1 };
    const stack = [];
    let path = [];
    const trace = { commands: 0, paths: 0, strokes: 0, maxBlur: 0, litStrokeArea: 0, colors: new Set(), exterior: [] };
    function point(x, y) {
        const c = Math.cos(state.angle) * state.scale;
        const s = Math.sin(state.angle) * state.scale;
        return [state.x + x * c - y * s, state.y + x * s + y * c];
    }
    function paint(color, points) {
        trace.commands++;
        if (state.clipped || state.globalAlpha <= 0) return;
        trace.colors.add(color);
        trace.exterior.push(...points);
    }
    const methods = {
        save() { stack.push({ ...state }); },
        restore() { state = stack.pop(); },
        translate(x, y) { [state.x, state.y] = point(x, y); },
        rotate(a) { state.angle += a; },
        scale(x, y) {
            if (!state.clipped) assert.equal(x, y, 'exterior uses isotropic flight coordinates');
            state.scale *= x;
        },
        beginPath() { trace.paths++; path = []; },
        clip() { state.clipped = true; },
        moveTo(x, y) { path.push(point(x, y)); },
        lineTo(x, y) { path.push(point(x, y)); },
        quadraticCurveTo(cx, cy, x, y) { path.push(point(x, y)); },
        arc(x, y, r, a, b) {
            if (state.clipped) return;
            for (let i = 0; i <= 24; i++) {
                const t = a + (b - a) * i / 24;
                path.push(point(x + r * Math.cos(t), y + r * Math.sin(t)));
            }
        },
        stroke() {
            trace.strokes++;
            paint(state.strokeStyle, path);
            if (state.clipped || !/^#[0-9a-f]{6}$/i.test(state.strokeStyle)) return;
            // Approximate bright rim coverage in pixel units; include effective opacity and stroke width.
            const [red, green, blue] = state.strokeStyle.slice(1).match(/../g).map(v => parseInt(v, 16));
            const light = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
            for (let i = 1; i < path.length; i++) {
                const length = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
                trace.litStrokeArea += length * state.lineWidth * state.scale * state.globalAlpha * light;
            }
        },
        fill() { paint(state.fillStyle, path); },
        fillRect(x, y, w, h) { paint(state.fillStyle, [point(x, y), point(x + w, y + h)]); },
        getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
    };
    const ctx = new Proxy(methods, {
        get(obj, key) { return obj[key] ?? state[key] ?? (() => {}); },
        set(obj, key, value) {
            if (key === 'shadowBlur') trace.maxBlur = Math.max(trace.maxBlur, value);
            state[key] = value;
            return true;
        },
    });
    return { trace, ctx, stack };
}

function measure(recipe, quality, angle = 0, time = 0.3) {
    const { trace, ctx, stack } = tracePaint();
    const { visualRadius: radius, radius: collision } = Projectile.calculateVisualParams(recipe, false);
    assert.ok(radius <= 11.5 && collision <= 10);
    drawCompositeAmmo(ctx, recipe, { combat: true, radius, perfQualityLevel: quality, angle, time });
    assert.equal(stack.length, 0);
    if (quality === 'low') assert.equal(trace.maxBlur, 0);
    const xs = trace.exterior.map(([x]) => x);
    const ys = trace.exterior.map(([, y]) => y);
    const rear = -Math.min(-radius, ...xs);
    const front = Math.max(radius, ...xs);
    const height = Math.max(radius, ...ys) - Math.min(-radius, ...ys);
    return { ...trace, radius, rear, front, width: rear + front, height };
}

const form = name => ({ _refine: { forms: { [name]: { rank: 1 } } } });
for (const quality of ['low', 'medium', 'high']) {
    test(`1:1 combat silhouettes and uncropped Solar I highlights (${quality})`, () => {
        const low = measure({ pyro: 9 }, quality);
        const mid = measure({ pyro: 10 }, quality);
        const high = measure({ pyro: 35, cryo: 1 }, quality);
        // Minimum-radius Solar I must stand out without help from stacked attributes.
        const solar = measure(form('solar'), quality);
        const tiers = [low, mid, high, solar];
        for (const key of ['commands', 'strokes', 'paths']) {
            assert.equal(new Set(tiers.map(t => t[key])).size, 4, key);
            assert.ok(solar[key] > mid[key] && mid[key] > low[key], key);
        }
        assert.equal(low.exterior.length, 0);
        assert.ok(mid.rear > mid.radius * 2 && high.rear > mid.rear);
        assert.ok(solar.width > high.width && solar.height > high.height);
        assert.ok(solar.litStrokeArea > Math.PI * low.radius ** 2, 'Solar rim alone must outshine a low orb');
        assert.ok(solar.litStrokeArea > high.litStrokeArea);
        for (const t of [0, 0.2, 0.7, 1.5]) {
            const rotated = measure(form('solar'), quality, -Math.PI / 2, t);
            assert.ok(rotated.width > high.height && rotated.height > high.width);
        }
        console.log(quality, 'low/mid/high/solar draws, strokes, paths, envelope:',
            tiers.map(t => [t.commands, t.strokes, t.paths, Math.round(t.width), Math.round(t.height)]));
    });
}

test('seven distinct elemental wakes follow the flight axis; all eight crowns extend past the core clip', () => {
    const elements = ['pierce', 'pyro', 'cryo', 'lightning', 'venom', 'bounce', 'scatter'];
    const palettes = new Set();
    for (const key of elements) {
        const shot = measure({ [key]: 10 }, 'low');
        assert.ok(shot.exterior.some(([x, y]) => Math.hypot(x, y) > 1.6 * shot.radius), key);
        palettes.add([...shot.colors].sort().join(','));
        if (key === 'pierce') assert.ok(shot.front > 2 * shot.radius && shot.rear > 2 * shot.radius);
    }
    assert.equal(palettes.size, elements.length);
    const reversed = measure({ pyro: 10 }, 'high', Math.PI);
    assert.ok(reversed.front > reversed.rear * 2);
    for (const key of ['solar', 'permafrost', 'tesla', 'wind', 'sword', 'cluster', 'plague', 'prism']) {
        const shot = measure(form(key), 'low');
        assert.ok(shot.height > shot.radius * 4 && shot.width > shot.radius * 4, key);
    }
    const bullet = new Projectile(0, 0, new Vec2(8, 0), { pyro: 9 }, false, 1, false,
        { isolatedCanvas: true, perfQualityLevel: 'low' });
    assert.ok(bullet.maxTrailLength <= 2);
    const { ctx, trace } = tracePaint();
    bullet.draw(ctx);
    assert.equal(trace.maxBlur, 0);
});

test('chamber and reserve cards show 1/2/3, keep column identity on swap, and relight on affinity changes', async () => {
    const nodes = new Map();
    const glyphs = [];
    function canvas() {
        const ctx = {
            fillRect() {},
            drawImage(image) { glyphs.push(image); },
        };
        return { dataset: {}, style: {}, getContext: () => ctx, setAttribute() {} };
    }
    const doc = { createElement: canvas };
    const dock = { ownerDocument: doc, firstElementChild: { querySelector(selector) {
        return { appendChild(badge) { nodes.set(selector, badge); } };
    } } };
    const game = {
        ammoQueue: [{ slotIndex: 0, pyro: 1 }, { slotIndex: 1, cryo: 1 }, { slotIndex: 2, scatter: 1 }],
        runeGrid: ['rune_pyro_1', 'rune_pyro_1', 'rune_scatter_1', ...Array(6).fill(null)],
    };
    const chamber = { x: 14, y: 22, w: 60, h: 60 };
    const ctx = canvas().getContext();
    const previous = globalThis.document;
    globalThis.document = doc;
    try {
        const { getPixelTextCanvas } = await import('../src/pixel/pixel_font.js');
        const { RAMPS } = await import('../src/pixel/palette.js');
        const numeral = (n, lit) => getPixelTextCanvas(String(n), {
            font: '3x5', color: lit ? RAMPS.brass[6] : RAMPS.slate[9], outline: null,
        });
        const draw = () => drawAmmoColumnBadges(game, ctx, chamber, dock);
        draw();
        const [left, right] = nodes.values();
        assert.equal(glyphs[0], numeral(1, true));
        assert.equal(glyphs[1], numeral(2, false));
        assert.equal(glyphs[2], numeral(3, true));
        assert.equal(left.dataset.resonance, 'false');
        assert.equal(right.dataset.resonance, 'true');
        game.ammoQueue.reverse();
        draw();
        assert.equal(glyphs[3], numeral(3, true));
        assert.equal(right.dataset.column, '1');
        game.runeGrid[1] = 'rune_cryo_1';
        draw();
        assert.equal(left.dataset.resonance, 'true');
        game.ammoQueue[1].cryo = 0;
        draw();
        assert.equal(left.dataset.resonance, 'false');
        game.ammoQueue.pop();
        draw();
        assert.ok(right.hidden);
        assert.equal(nodes.size, 2);
    } finally {
        if (previous === undefined) delete globalThis.document;
        else globalThis.document = previous;
    }
});
