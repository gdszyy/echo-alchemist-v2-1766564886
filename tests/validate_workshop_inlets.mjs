import assert from 'node:assert/strict';

const { workshop_regrind_hud } = await import('../src/ui/workshop_regrind_hud.js');

function draw(launchX, count, status = 'ready') {
    const arrows = [];
    const labels = [];
    let path;
    const ctx = {
        save() {},
        restore() {},
        beginPath() { path = []; },
        moveTo(x, y) { path.push([x, y]); },
        lineTo(x, y) { path.push([x, y]); },
        closePath() {},
        stroke() {},
        fill() { arrows.push(path.at(-1)); },
        measureText(text) { return { width: text.length * 13 }; },
        fillText(text, x, y) { labels.push({ text, x, y, align: this.textAlign }); },
    };
    const game = {
        width: 375,
        workshopState: { status, launchX, marbleTypes: Array(count).fill('white') },
        _workshopUsesGuides: true,
        workshop_regrindLaunches: () => ({ heavy: 98.4375, volley: 276.5625 }),
    };
    assert.equal(workshop_regrind_hud.workshop_drawGuidedInlets.call(game, ctx), true);
    return { arrows, labels };
}

const spread = 375 / 18;
const left = draw(20, 3);
assert.deepEqual(left.arrows, [[20, 28], [20 + spread, 28]]);
assert.deepEqual(left.labels, [
    { text: '①②', x: 23, y: 39, align: 'left' },
    { text: '③', x: 20 + spread, y: 17, align: 'center' },
]);

const center = draw(187.5, 3);
assert.deepEqual(center.arrows, [[187.5 - spread, 28], [187.5, 28], [187.5 + spread, 28]]);
assert.deepEqual(center.labels.map(({ text, y }) => ({ text, y })), [
    { text: '①', y: 17 }, { text: '②', y: 17 }, { text: '③', y: 17 },
]);

const right = draw(355, 3, 'launched');
assert.deepEqual(right.arrows, [[355 - spread, 28], [355, 28]]);
assert.deepEqual(right.labels, [
    { text: '①', x: 355 - spread, y: 17, align: 'center' },
    { text: '②③', x: 352, y: 39, align: 'right' },
]);

const nearRight = draw(354, 3);
assert.deepEqual(nearRight.arrows, [[354 - spread, 28], [354, 28], [355, 28]]);
assert.deepEqual(nearRight.labels, [
    { text: '①', x: 354 - spread, y: 17, align: 'center' },
    { text: '②', x: 354, y: 17, align: 'center' },
    { text: '③', x: 352, y: 39, align: 'right' },
]);

const nearLeft = draw(21, 3, 'launched');
assert.deepEqual(nearLeft.arrows, [[20, 28], [21, 28], [21 + spread, 28]]);
assert.deepEqual(nearLeft.labels.map(({ text, y }) => ({ text, y })), [
    { text: '①', y: 17 }, { text: '②', y: 39 }, { text: '③', y: 39 },
]);

for (const x of [20, 187.5, 355]) {
    const single = draw(x, 1);
    assert.deepEqual(single.arrows, [[x, 28]]);
    assert.equal(single.labels.length, 1);
    assert.equal(single.labels[0].text, '①');
    assert.equal(single.labels[0].y, 17);
}

console.log('375-wide real inlet x: endpoints merge only identical positions, x354/x21 retain three arrows and avoid text overlap, a single bead has one arrow.');
