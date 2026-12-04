import assert from 'node:assert/strict';
import {
    attachPinboardReveal,
    empowermentSummary,
    orderPegsZigzag,
    pegsReachedByWave,
    resolveAffectedPegs,
    scanTrailCount,
    validateInitialReveal,
} from '../src/ui/pinboard_reveal.js';
import { eventBus } from '../src/event_bus.js';

const results = [];
function check(name, fn) {
    try {
        fn();
        results.push({ name, ok: true });
    } catch (error) {
        results.push({ name, ok: false, error });
    }
}

function peg(id, x, y, type = 'normal', extras = {}) {
    return {
        id,
        pos: { x, y },
        type,
        level: extras.level ?? 1,
        lit: true,
        litTimer: 9,
        cooldownTimer: 4,
        active: true,
        shape: 'circle',
        physics: { id, solid: true },
        update() { return 'update'; },
        resetLight() { return 'reset'; },
    };
}

function board() {
    const pegs = [
        peg('a', 10, 10), peg('b', 20, 10), peg('c', 30, 10.5),
        peg('d', 30, 20), peg('e', 20, 20), peg('f', 10, 20),
        peg('bounce', 20, 10, 'bounce', { level: 2 }),
        peg('damage', 20, 20, 'damage', { level: 3 }),
        peg('pierce', 10, 30, 'pierce', { level: 2 }),
        { id: 'rail', pos: { x: 5, y: 5 }, shape: 'barrier', type: 'normal' },
    ];
    pegs[6].row = 99;
    pegs[7].row = -99;
    pegs[8].row = 0;
    return pegs;
}

function fakeRaf() {
    let queue = new Map();
    let nextId = 1;
    let now = 0;
    return {
        now: () => now,
        request: callback => {
            const id = nextId++;
            queue.set(id, callback);
            return id;
        },
        cancel: id => queue.delete(id),
        advance(ms) {
            now += ms;
            const pending = [...queue.values()];
            queue = new Map();
            pending.forEach(callback => callback(now));
        },
        pending: () => queue.size,
    };
}

function fakeDocument() {
    const classes = new Set();
    const controls = new Map();
    let section = null;
    const makeControl = () => ({
        hidden: false, disabled: false, textContent: '', dataset: {},
        focus() { controls.get('focus').count++; },
    });
    controls.set('focus', { count: 0 });
    const host = {
        nodeType: 1, isConnected: true,
        classList: { add: value => classes.add(value), remove: value => classes.delete(value) },
        appendChild(child) { child.parentNode = this; child.isConnected = true; section = child; },
    };
    const element = name => {
        const children = new Map();
        return {
            nodeType: 1, isConnected: false, parentNode: null, dataset: {}, className: '',
            classList: { add() {}, remove() {} },
            set innerHTML(_value) {
                for (const key of ['title', 'text', 'continue', 'motion', 'skip']) children.set(key, makeControl());
            },
            querySelector(selector) {
                if (selector === '[data-reveal-title]') return children.get('title');
                if (selector === '[data-reveal-text]') return children.get('text');
                const action = selector.match?.(/data-action="([^"]+)"/)?.[1];
                return action ? children.get(action) : null;
            },
            setAttribute() {}, addEventListener() {},
            remove() { this.isConnected = false; this.parentNode = null; if (section === this) section = null; },
            id: name,
        };
    };
    const previousFocus = { isConnected: true, focus: () => { controls.get('focus').count++; } };
    return {
        head: { appendChild(link) { link.isConnected = true; } },
        body: {},
        activeElement: previousFocus,
        querySelector: selector => selector === '#phase-gathering #workshop-hud .workshop-main' ? host : null,
        querySelectorAll: () => [],
        createElement: element,
        getElementById: () => null,
        defaultView: { matchMedia: () => ({ matches: false }) },
        controls,
        host,
        section: () => section,
        classes,
    };
}

check('zigzag uses global rows and alternates direction despite local row fields', () => {
    const order = orderPegsZigzag(board(), 4).map(item => item.id);
    assert.deepEqual(order, ['a', 'b', 'bounce', 'c', 'd', 'e', 'damage', 'f', 'pierce']);
});

check('wave reveals only supplied affected pegs, never closer bystanders', () => {
    const closeBystander = peg('near-unaffected', 1, 0);
    const affected = [peg('far', 20, 0), peg('near', 4, 0)];
    assert.deepEqual(pegsReachedByWave(affected, { x: 0, y: 0 }, 6).map(item => item.id), ['near']);
    assert.equal(pegsReachedByWave([...affected, closeBystander], { x: 0, y: 0 }, 1).length, 1);
    assert.deepEqual(pegsReachedByWave(affected, { x: 0, y: 0 }, 25).map(item => item.id), ['far', 'near']);
});

check('initial validation rejects missing, duplicate, foreign, barrier, and wrong-type pegs', () => {
    const pegs = board();
    const valid = [pegs[6], pegs[7], pegs[8]];
    assert.equal(validateInitialReveal({ id: 'run:starter', pegs, specialPegs: valid }).ok, true);
    assert.equal(validateInitialReveal({ id: 'run:starter', pegs, specialPegs: valid.slice(0, 2) }).ok, false);
    assert.equal(validateInitialReveal({ id: 'run:starter', pegs, specialPegs: [valid[0], valid[0], valid[1]] }).ok, false);
    assert.equal(validateInitialReveal({ id: 'run:starter', pegs, specialPegs: [...valid.slice(0, 2), peg('x', 1, 1, 'pierce')] }).ok, false);
    assert.equal(validateInitialReveal({ id: 'run:starter', pegs, specialPegs: [...valid.slice(0, 2), pegs[9]] }).ok, false);
    assert.equal(validateInitialReveal({ id: 'run:starter', pegs, specialPegs: [valid[0], valid[1], peg('wrong', 1, 1, 'wind')] }).ok, false);
});

check('affected resolver accepts peg refs/wrappers and rejects counts or foreign refs', () => {
    const pegs = board();
    assert.deepEqual(resolveAffectedPegs([pegs[0], { peg: pegs[1] }, pegs[0]], pegs).pegs, [pegs[0], pegs[1]]);
    assert.deepEqual(resolveAffectedPegs(0, pegs), { ok: true, pegs: [] });
    assert.equal(resolveAffectedPegs(2, pegs).ok, false);
    assert.equal(resolveAffectedPegs(undefined, pegs).ok, false);
    assert.equal(resolveAffectedPegs(false, pegs).ok, false);
    assert.equal(resolveAffectedPegs([peg('foreign', 0, 0)], pegs).ok, false);
});

check('visualPeg is a cached read-only white view and never mutates physics', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const clock = fakeRaf();
    const controller = attachPinboardReveal(game, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    const specials = [pegs[6], pegs[7], pegs[8]];
    const before = specials.map(item => ({
        type: item.type, level: item.level, lit: item.lit,
        physics: { ...item.physics }, update: item.update, resetLight: item.resetLight,
    }));
    assert.equal(controller.showInitial({ id: 'run:starter', pegs, specialPegs: specials }).ok, true);
    const views = specials.map(item => controller.visualPeg(item));
    assert.ok(views.every((view, index) => view !== specials[index]));
    assert.ok(views.every(view => view.type === 'normal' && view.level === 1 && view.lit === false));
    assert.equal(controller.visualPeg(specials[0]), views[0]);
    specials.forEach((item, index) => {
        assert.deepEqual({ type: item.type, level: item.level, lit: item.lit, physics: item.physics, update: item.update, resetLight: item.resetLight }, before[index]);
    });
    controller.destroy();
});

check('bad initial and duplicate/repeated binding do not start or replay', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const clock = fakeRaf();
    const controller = attachPinboardReveal(game, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    assert.equal(attachPinboardReveal(game), controller);
    assert.equal(game.pinboardReveal, controller);
    assert.equal(controller.showInitial({ id: 'bad', pegs, specialPegs: [pegs[0], pegs[1], pegs[2]] }).ok, false);
    assert.equal(controller.active, false);
    const specials = [pegs[6], pegs[7], pegs[8]];
    assert.equal(controller.showInitial({ id: 'seen', pegs, specialPegs: specials }).ok, true);
    assert.equal(controller.active, true);
    controller.cancel('test');
    assert.equal(controller.showInitial({ id: 'seen', pegs, specialPegs: specials }).skipped, true);
    controller.destroy();
});

check('restored initial and existing moving marble are skipped/rejected without playback', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const controller = attachPinboardReveal(game, fakeRaf());
    const specials = [pegs[6], pegs[7], pegs[8]];
    const restored = controller.showInitial({ id: 'restored', pegs, specialPegs: specials, restored: true });
    assert.equal(restored.restored, true);
    assert.equal(controller.active, false);
    game.dropBalls = [{ active: true, destroyed: false }];
    assert.equal(controller.showInitial({ id: 'moving', pegs, specialPegs: specials }).ok, false);
    game.dropBalls = [];
    game.phase = 'combat';
    assert.equal(controller.showInitial({ id: 'combat', pegs, specialPegs: specials }).ok, false);
    assert.equal(controller.showInitial({ id: 'restored', pegs, specialPegs: specials }).ok, false);
    game.phase = 'gathering';
    game._moduleEditorActive = true;
    assert.equal(controller.showInitial({ id: 'editor', pegs, specialPegs: specials }).ok, false);
    controller.destroy();
});

check('the complete white frame lasts 160ms before any scan drawing', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const clock = fakeRaf();
    const controller = attachPinboardReveal(game, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    const ctx = {
        save() {}, restore() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
        fillStyle: '', strokeStyle: '', lineWidth: 0, globalAlpha: 1, shadowBlur: 0,
    };
    controller.showInitial({ id: 'white', pegs, specialPegs: [pegs[6], pegs[7], pegs[8]] });
    clock.advance(100);
    assert.equal(controller.draw(ctx), false);
    clock.advance(70);
    assert.equal(controller.draw(ctx), true);
    controller.destroy();
});

check('skip and cancel release active state and restore original peg types immediately', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const clock = fakeRaf();
    const doc = fakeDocument();
    const controller = attachPinboardReveal(game, {
        document: doc, now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    const specials = [pegs[6], pegs[7], pegs[8]];
    controller.showInitial({ id: 'skip', pegs, specialPegs: specials });
    assert.notEqual(controller.visualPeg(specials[0]), specials[0]);
    controller.skip();
    assert.equal(controller.active, false);
    specials.forEach(item => assert.equal(controller.visualPeg(item), item));
    controller.showInitial({ id: 'cancel', pegs, specialPegs: specials });
    assert.ok(doc.section());
    assert.ok(doc.classes.has('pinboard-reveal-active'));
    controller.cancel('test');
    assert.equal(controller.active, false);
    assert.equal(clock.pending(), 0);
    assert.equal(doc.section(), null);
    assert.equal(doc.classes.has('pinboard-reveal-active'), false);
    assert.equal(doc.controls.get('focus').count > 0, true);
    specials.forEach(item => assert.equal(controller.visualPeg(item), item));
    controller.destroy();
});

check('zero-hit empowerment shows the true zero result and affected count is never inferred', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const controller = attachPinboardReveal(game, fakeRaf());
    assert.equal(empowermentSummary('pyro', 0), '这次没有白钉改变，已消耗 1 枚符文。');
    assert.equal(controller.showEmpowerment({
        id: 'zero', center: { x: 20, y: 20 }, radius: 80, element: 'pyro', affected: [], pegs,
    }).ok, true);
    assert.equal(controller.active, true);
    assert.equal(controller.skip(), true);
    assert.equal(controller.continue(), true);
    assert.equal(controller.active, false);
    assert.equal(controller.showEmpowerment({
        id: 'bad-count', center: { x: 20, y: 20 }, radius: 80, element: 'pyro', affected: 2, pegs,
    }).ok, false);
    controller.destroy();
});

check('low motion has no automatic scan or wave and keeps manual stops', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'low' };
    const clock = fakeRaf();
    const controller = attachPinboardReveal(game, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    const specials = [pegs[6], pegs[7], pegs[8]];
    controller.showInitial({ id: 'low', pegs, specialPegs: specials });
    assert.equal(controller._phase, 'white');
    clock.advance(160);
    assert.equal(clock.pending(), 0);
    clock.advance(5000);
    assert.equal(controller.active, true);
    assert.equal(controller.continue(), true);
    assert.equal(controller.continue(), true);
    assert.equal(controller.continue(), true);
    assert.equal(controller.active, false);
    assert.equal(scanTrailCount('high'), 3);
    assert.equal(scanTrailCount('medium'), 1);
    assert.equal(scanTrailCount('low'), 0);
    controller.destroy();
});

check('empowerment reveal is distance ordered and discloses the exact affected set', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const clock = fakeRaf();
    const controller = attachPinboardReveal(game, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    const near = peg('near', 30, 30, 'normal');
    const far = peg('far', 90, 30, 'normal');
    pegs.push(near, far);
    controller.showEmpowerment({
        id: 'wave', center: { x: 20, y: 20 }, radius: 80, element: 'pyro',
        affected: [{ peg: near }, { peg: far }], pegs,
    });
    assert.notEqual(controller.visualPeg(near), near);
    assert.notEqual(controller.visualPeg(far), far);
    clock.advance(100);
    assert.equal(controller.visualPeg(near), near);
    assert.notEqual(controller.visualPeg(far), far);
    clock.advance(400);
    assert.equal(controller.visualPeg(far), far);
    controller.continue();
    controller.destroy();
});

check('infused event uses real refs, de-duplicates one payload, and keeps distinct transactions', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const controller = attachPinboardReveal(game, { ...fakeRaf(), queueMicrotask: fn => fn() });
    const payload = {
        center: { x: 20, y: 20 }, radius: 80, element: 'pyro',
        affected: [{ peg: pegs[0] }, { peg: pegs[1] }],
    };
    eventBus.emit('pinboard:infused', payload);
    assert.equal(controller.active, true);
    controller.cancel('test');
    eventBus.emit('pinboard:infused', payload);
    assert.equal(controller.active, false);
    eventBus.emit('pinboard:infused', { ...payload, id: 'tx:2', affected: [pegs[2]] });
    assert.equal(controller.active, true);
    controller.cancel('test');
    eventBus.emit('pinboard:infused', { ...payload, id: 'tx:2', affected: [pegs[4]] });
    assert.equal(controller.active, false);
    eventBus.emit('pinboard:infused', { ...payload, id: 'tx:3', affected: [pegs[3]] });
    assert.equal(controller.active, true);
    controller.cancel('test');
    controller.destroy();
});

check('reduced-motion empowerment reveals static results without a wave', () => {
    const pegs = board();
    const game = { phase: 'gathering', pegs, perfQualityLevel: 'high' };
    const clock = fakeRaf();
    const controller = attachPinboardReveal(game, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
        matchMedia: () => ({ matches: true }),
    });
    assert.equal(controller.showEmpowerment({
        id: 'reduced', center: { x: 20, y: 20 }, radius: 80, element: 'pyro', affected: [pegs[0]], pegs,
    }).ok, true);
    assert.equal(clock.pending(), 0);
    assert.equal(controller.visualPeg(pegs[0]), pegs[0]);
    assert.equal(controller.continue(), true);
    controller.destroy();
});

check('starter transaction descriptors resolve exact live entities and reject stale positions', () => {
    const pegs = ['bounce', 'damage', 'pierce'].map((type, i) => peg(type, 10 + i * 20, 10 + i * 20, type));
    pegs.forEach((p, i) => Object.assign(p, { moduleSlotIdx: 0, modulePegIdx: i }));
    const receipt = pegs.map(p => ({ type: p.type, level: p.level, x: p.pos.x, y: p.pos.y,
        moduleSlotIdx: p.moduleSlotIdx, modulePegIdx: p.modulePegIdx }));
    const valid = validateInitialReveal({ id: 'actual-receipt', pegs, specialPegs: receipt });
    assert.equal(valid.ok, true);
    assert.deepEqual(valid.specialPegs, pegs);
    assert.equal(validateInitialReveal({ id: 'stale', pegs,
        specialPegs: receipt.map((r, i) => i ? r : { ...r, x: r.x + 5 }) }).ok, false);
});

check('continue resumes the physical route before the next actual stop and names each stop', () => {
    const pegs = [peg('n', 10, 10), peg('b', 30, 10, 'bounce'), peg('d', 10, 40, 'damage'),
        peg('n2', 30, 40), peg('p', 30, 70, 'pierce')];
    const clock = fakeRaf();
    const c = attachPinboardReveal({ phase: 'gathering', pegs, perfQualityLevel: 'high' }, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    c.showInitial({ id: 'route', pegs, specialPegs: [pegs[1], pegs[2], pegs[4]] });
    const names = [];
    for (let stop = 0; stop < 3; stop++) {
        for (let frame = 0; frame < 300 && c._phase !== 'stop'; frame++) clock.advance(16);
        assert.equal(c._phase, 'stop');
        names.push(c._text().title);
        const position = c._initial.travel;
        c.continue();
        if (stop < 2) {
            assert.equal(c._phase, 'travel');
            assert.equal(c._initial.travel, position, 'no teleport on continue');
        }
    }
    assert.deepEqual(names, ['弹性钉', '增幅钉', '穿透钉']);
    for (let frame = 0; frame < 300 && c.active; frame++) clock.advance(16);
    assert.equal(c.active, false);
    c.destroy();
});

check('extra attributes turn on at their own zigzag positions with just three teaching pauses', () => {
    const pegs = ['bounce', 'bounce', 'damage', 'pierce', 'bounce', 'normal'].map((type, i) =>
        peg(String(i), (i % 3) * 40, Math.floor(i / 3) * 40, type));
    const clock = fakeRaf();
    const c = attachPinboardReveal({ phase: 'gathering', pegs, perfQualityLevel: 'high' }, {
        now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
    });
    c.showInitial({ id: 'additional-bounces', pegs, specialPegs: pegs.slice(0, 5), bounceChance: 0.15 });
    assert.match(c._text().text, /15%/);
    let pauses = 0;
    for (let frame = 0; frame < 450 && c.active; frame++) {
        clock.advance(16);
        if (!c.active) break;
        for (const [i, p] of c._initial.order.entries()) {
            const passed = c._phase !== 'white' && c._initial.distanceAt[i] <= c._initial.travel + 1e-6;
            assert.equal(c.visualPeg(p).type, passed ? p.type : 'normal');
        }
        if (c._phase === 'stop') { pauses++; c.continue(); }
    }
    assert.equal(pauses, 3);
    assert.equal(c.active, false);
    assert.deepEqual(pegs.map(p => c.visualPeg(p).type), ['bounce', 'bounce', 'damage', 'pierce', 'bounce', 'normal']);
    c.destroy();
});

check('actual count plus affected descriptors starts only after the successful UI callback', () => {
    const target = peg('hit', 20, 20, 'pyro', { level: 1 });
    Object.assign(target, { moduleSlotIdx: 2, modulePegIdx: 3 });
    const game = { phase: 'gathering', pegs: [target], _moduleEditorActive: true };
    const tasks = [];
    const c = attachPinboardReveal(game, { queueMicrotask: task => tasks.push(task) });
    const payload = { center: { x: 20, y: 20 }, radius: 80, element: 'pyro', affected: 1,
        affectedPegs: [{ moduleSlotIdx: 2, modulePegIdx: 3, x: 20, y: 20, type: 'pyro', level: 1 }] };
    eventBus.emit('pinboard:infused', payload);
    assert.equal(c.active, false);
    assert.equal(tasks.length, 1);
    game._moduleEditorActive = false;
    tasks.shift()();
    assert.equal(c.active, true);
    assert.deepEqual(c._empowerment.affected, [target]);
    c.cancel();
    assert.equal(c.showEmpowerment({ ...payload, affected: 2 }).ok, false);
    c.destroy();
});

check('settlement, choice and live trial refuse both reveal entry points', () => {
    for (const status of ['launched', 'settled', 'choice', 'ready']) {
        const pegs = board();
        const game = { phase: 'gathering', pegs, workshopState: { status }, workshop_trialActive: () => status === 'ready' };
        const c = attachPinboardReveal(game);
        assert.equal(c.showInitial({ id: `busy-${status}`, pegs, specialPegs: pegs.slice(6, 9) }).ok, false);
        assert.equal(c.showEmpowerment({ center: { x: 20, y: 20 }, radius: 80, element: 'pyro', affected: 0, affectedPegs: [] }).ok, false);
        assert.equal(c.active, false);
        c.destroy();
    }
});

check('draw emits finite tier tails and a finite 180ms local unfold with static fallback', () => {
    for (const quality of ['high', 'medium', 'low']) {
        const pegs = board();
        const clock = fakeRaf();
        const c = attachPinboardReveal({ phase: 'gathering', pegs, perfQualityLevel: quality }, {
            now: clock.now, requestAnimationFrame: clock.request, cancelAnimationFrame: clock.cancel,
        });
        const arcs = [], scales = [];
        const ctx = { save() {}, restore() {}, beginPath() {}, fill() {}, stroke() {},
            moveTo() {}, lineTo() {}, translate() {}, scale: (x, y) => scales.push([x, y]),
            arc: (...args) => { assert.ok(args.every(Number.isFinite)); arcs.push(args); } };
        c.showInitial({ id: `draw-${quality}`, pegs, specialPegs: pegs.slice(6, 9) });
        clock.advance(170);
        if (quality !== 'low') {
            c._phase = 'travel'; c._initial.travel = 5;
            c.draw(ctx);
            assert.equal(arcs.length, scanTrailCount(quality) + 1);
        }
        c._showInitialStop();
        scales.length = 0; c.draw(ctx);
        if (quality === 'low') assert.equal(scales.length, 0);
        else {
            assert.deepEqual(scales.at(-1), [0.4, 0.4]);
            clock.advance(90); c.draw(ctx);
            assert.deepEqual(scales.at(-1), [0.7, 0.7]);
            clock.advance(90); scales.length = 0; c.draw(ctx);
            assert.equal(scales.length, 0);
        }
        c.destroy();
    }
});

for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.name}`);
    if (!result.ok) console.error(result.error);
}

const failures = results.filter(result => !result.ok);
console.log(`\n${results.length - failures.length}/${results.length} checks passed`);
if (failures.length) process.exitCode = 1;
