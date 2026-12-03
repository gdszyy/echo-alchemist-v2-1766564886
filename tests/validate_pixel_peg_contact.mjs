import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let canvasCreations = 0;
const qualityTotals = {};
class FakeImageData {
    constructor(data, width, height) {
        this.data = data;
        this.width = width;
        this.height = height;
    }
}

class FakeOffscreenCanvas {
    constructor(width, height) {
        canvasCreations++;
        this.width = width;
        this.height = height;
        this.alphaPixels = 0;
        this._ctx = {
            putImageData: (image) => {
                const data = image && image.data ? image.data : [];
                let alphaPixels = 0;
                for (let i = 3; i < data.length; i += 4) {
                    if (data[i] > 0) alphaPixels++;
                }
                this.alphaPixels = alphaPixels;
            },
        };
    }

    getContext() {
        return this._ctx;
    }
}

globalThis.OffscreenCanvas = FakeOffscreenCanvas;
globalThis.ImageData = FakeImageData;
globalThis.window = { game: { perfQualityLevel: 'high' } };

const {
    PEG_CONTACT_FRAME_COUNT,
    currentPegContactQuality,
    observePegContact,
    pegContactPixelPlan,
} = await import('../src/pixel/peg_contact.js');
const { pxDrawPeg } = await import('../src/pixel/board_render.js');

function makePeg(type = 'normal') {
    return {
        shape: 'circle',
        pos: { x: 37, y: 29 },
        type,
        level: 1,
        lit: false,
        litTimer: 0,
        cooldownTimer: 0,
        frozenTurns: 0,
    };
}

function makeContext() {
    const calls = [];
    const ctx = {
        calls,
        imageSmoothingEnabled: true,
        globalAlpha: 1,
        fillStyle: '',
        getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        setTransform: () => {},
        save: () => {},
        restore: () => {},
        fillRect: () => {},
        drawImage: (image) => calls.push({ image, smoothing: ctx.imageSmoothingEnabled }),
    };
    return ctx;
}

function draw(ctx, peg) {
    ctx.calls.length = 0;
    assert.equal(pxDrawPeg(ctx, peg, 5), true);
    return ctx.calls;
}

function contactPixels(ctx, peg) {
    const calls = draw(ctx, peg);
    assert.equal(calls.length, 2, 'hit frame must draw peg plus one local contact sprite');
    const effect = calls[1];
    assert.equal(effect.smoothing, false, 'contact pixels must be blitted without smoothing');
    assert.ok(effect.image.alphaPixels > 0, 'contact sprite must contain visible pixels');
    return effect.image.alphaPixels;
}

// 基线：未命中不产生第二张接触精灵。
{
    const ctx = makeContext();
    const peg = makePeg();
    assert.equal(draw(ctx, peg).length, 1);
    for (let i = 0; i < 8; i++) assert.equal(draw(ctx, peg).length, 1);
}

// 碰撞倒计时直接决定帧；同一帧重复绘制复用同一贴图。
{
    const ctx = makeContext();
    const peg = makePeg();
    draw(ctx, peg);
    assert.equal(observePegContact(peg, 'high'), null, 'saved/initial state must not replay an event');

    peg.lit = true;
    peg.lightSource = 'contact';
    peg.litTimer = 8;
    peg.cooldownTimer = 12;
    assert.equal(contactPixels(ctx, peg), 13, 'high phase 0 shape count');
    const before = canvasCreations;
    assert.equal(contactPixels(ctx, peg), 13);
    assert.equal(contactPixels(ctx, peg), 13);
    assert.equal(canvasCreations, before, 'same discrete frame must reuse cached sprite, not create canvases');

    const expected = [29, 17, 13];
    for (const [i, alphaPixels] of expected.entries()) {
        peg.litTimer = 7 - i;
        assert.equal(contactPixels(ctx, peg), alphaPixels, `high phase ${i + 1} shape count`);
    }

    peg.litTimer = 4;
    assert.equal(draw(ctx, peg).length, 1, 'four discrete frames end at litTimer=4');
    peg.litTimer = 3;
    assert.equal(draw(ctx, peg).length, 1, 'terminal state has no residual contact sprite');
    peg.lit = false;
    peg.litTimer = 0;
    peg.cooldownTimer = 0;
    assert.equal(draw(ctx, peg).length, 1);
}

// Upgrade glow and old saves have the same timer values, but no impact cause.
for (const reason of ['upgrade', undefined]) {
    const peg = { ...makePeg(), lit: true, litTimer: 8, cooldownTimer: 12, lightSource: reason };
    assert.equal(draw(makeContext(), peg).length, 1);
}

// 三档行为：高/中保持更完整的径向形状，低档保留中心接触核心。
{
    for (const quality of ['high', 'medium', 'low']) {
        window.game.perfQualityLevel = quality;
        assert.equal(currentPegContactQuality(), quality);
        const ctx = makeContext();
        const peg = makePeg('pyro');
        draw(ctx, peg);
        peg.lit = true;
        peg.lightSource = 'contact';
        peg.litTimer = 8;
        peg.cooldownTimer = 12;
        let total = contactPixels(ctx, peg);
        for (let i = 1; i < PEG_CONTACT_FRAME_COUNT; i++) {
            peg.litTimer = 8 - i;
            total += contactPixels(ctx, peg);
        }
        qualityTotals[quality] = total;
        assert.ok(total >= PEG_CONTACT_FRAME_COUNT, `${quality} must keep visible contact pixels in every active frame`);
    }
    assert.ok(qualityTotals.high > qualityTotals.medium, 'high must carry more readable impact pixels than medium');
    assert.ok(qualityTotals.medium > qualityTotals.low, 'medium must carry more readable impact pixels than low');
}

// 纯计划边界：第 4 帧起没有形状，全部像素落在整数缓冲边界内。
{
    for (const quality of ['high', 'medium', 'low']) {
        for (let phase = 0; phase < PEG_CONTACT_FRAME_COUNT; phase++) {
            const plan = pegContactPixelPlan(quality, 5, phase);
            assert.ok(plan.pixels.length > 0);
            for (const [x, y] of plan.pixels) {
                assert.ok(Number.isInteger(x) && Number.isInteger(y));
                assert.ok(x >= 0 && x < plan.size && y >= 0 && y < plan.size);
            }
        }
        assert.equal(pegContactPixelPlan(quality, 5, PEG_CONTACT_FRAME_COUNT), null);
    }
}

// 接线与预算负例：像素入口消费接触反馈，且不走全局粒子/特效创建路径。
{
    const boardSource = await readFile(new URL('../src/pixel/board_render.js', import.meta.url), 'utf8');
    const contactSource = await readFile(new URL('../src/pixel/peg_contact.js', import.meta.url), 'utf8');
    assert.match(boardSource, /drawPegContact\(ctx, peg, rad/);
    assert.doesNotMatch(contactSource, /spawn_create(?:Particle|Shockwave)|new\s+Particle/);
    assert.doesNotMatch(contactSource, /requestAnimationFrame/);
}

console.log(
    'PASS pixel peg contact: no-hit baseline, onset/expiry, 4-frame phases, '
    + `cached hard-edge sprites ${JSON.stringify(qualityTotals)}, terminal cleanup`,
);
