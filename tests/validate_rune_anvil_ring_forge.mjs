import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    STAGE1_STRIKE_CURVE, STAGE2_OVERFORGE_CURVE, RUNE_FORGE_COYOTE_TOLERANCE,
    computeForgeRingNorm, getForgeRingRadii, createRuneForgeSession, igniteRuneForge, strikeRuneAnvil,
} from '../src/combat/rune_forging.js';
import { drawAnvilScene, RUNE_RARITY_FRAME_TOKENS } from '../src/ui/rune_anvil_ui.js';
import { getRuneIconSrc } from '../src/bitmap_icons.js';

const rng = () => 0.99;
const newSession = () => {
    const session = createRuneForgeSession();
    assert.ok(igniteRuneForge(session, null, { fuelPaid: session.fuelCost }).ok);
    return session;
};
const raw = newSession();
const shaped = newSession();
assert.ok(strikeRuneAnvil(shaped, 0.5, { rng }).hit);
assert.equal(shaped.phase, 'stage2');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
let previous = -1;
for (let i = 0; i < 2000; i++) {
    const phase = i / 2000;
    const norm = computeForgeRingNorm(phase);
    assert.ok(norm > previous && norm >= 0 && norm < 1);
    near(norm, computeForgeRingNorm(phase - 1));
    near(norm, computeForgeRingNorm(phase + 2));
    previous = norm;
}
assert.equal(computeForgeRingNorm(1), 0);
near(computeForgeRingNorm(0.5), 0.5);
console.log('PASS 单拍单向收缩、跨周期复位与负相位');

let checked = 0;
function checkWindow(template, spot) {
    const rings = getForgeRingRadii(spot, 62, 154);
    const { center, width, coreRatio } = spot;
    const good = width / 2 + RUNE_FORGE_COYOTE_TOLERANCE;
    const perfect = width * coreRatio / 2 + RUNE_FORGE_COYOTE_TOLERANCE / 2;
    const radius = pos => 154 - 92 * Math.max(0, Math.min(1, pos));
    near(rings.targetRadius, radius(center));
    near(rings.goodOuterRadius, radius(center - good));
    near(rings.goodInnerRadius, radius(center + good));
    near(rings.perfectOuterRadius, radius(center - perfect));
    near(rings.perfectInnerRadius, radius(center + perfect));

    const checkStrike = pos => {
        const r = rings.approachRadius(pos);
        near(r, radius(pos));
        let visual = 'miss';
        if (r >= rings.goodInnerRadius && r <= rings.goodOuterRadius) visual = 'good';
        if (r >= rings.perfectInnerRadius && r <= rings.perfectOuterRadius) visual = 'perfect';
        const session = { ...template, sweetSpot: spot, history: [], strikeRecords: [] };
        const result = strikeRuneAnvil(session, pos, { rng });
        assert.ok(result.ok);
        assert.equal(session.strikeRecords[0].zone, visual, JSON.stringify({ spot, pos, r }));
        assert.equal(result.hit, visual !== 'miss');
        assert.equal(result.isCritical, visual === 'perfect');
        if (template === shaped && visual === 'miss') assert.equal(result.outcome, 'shattered');
        checked++;
    };
    for (let i = 0; i < 1000; i++) checkStrike(computeForgeRingNorm(i / 1000));
    for (const edge of [0, center - good, center - perfect, center, center + perfect, center + good, 1]) {
        for (const delta of [-1e-8, 0, 1e-8]) {
            const pos = edge + delta;
            if (pos >= 0 && pos <= 1) checkStrike(pos);
        }
    }
}
for (const [template, curves] of [[raw, STAGE1_STRIKE_CURVE], [shaped, STAGE2_OVERFORGE_CURVE]]) {
    for (const curve of curves) {
        for (const center of [0.16 + curve.width / 2, 0.5, 0.84 - curve.width / 2]) {
            checkWindow(template, { ...curve, center });
        }
    }
}
for (const center of [0.01, 0.99]) checkWindow(raw, { center, width: 0.35, coreRatio: 0.4 });
console.log(`PASS ${checked} 次真实落锤，覆盖两阶段 7 档曲线、偏心、容错边界及两侧、截断环带`);

// 记录场景真正画出的圆、线宽与图标，而非只确认源码中有函数名。
function paint(session, phase, quality = 'low') {
    const strokes = [];
    const labels = [];
    const images = [];
    const colors = new Set();
    let arc;
    const ctx = new Proxy({
        beginPath() { arc = null; },
        arc(x, y, r) { arc = { x, y, r }; },
        stroke() {
            colors.add(this.strokeStyle);
            if (arc) strokes.push({ ...arc, width: this.lineWidth, color: this.strokeStyle, alpha: this.globalAlpha });
        },
        fillText(label) { labels.push(label); },
        drawImage(img, x, y, w, h) { images.push({ src: img.src, x, y, w, h }); },
    }, {
        get: (target, key) => target[key] ?? (() => ({ addColorStop() {} })),
    });
    drawAnvilScene(ctx, 375, 360, {
        dt: 0, game: { perfQualityLevel: quality },
        forgeSession: { ...session, pendulumPhase: phase },
        uiState: { particles: [], shockwaves: [], floatTexts: [], ashPieces: [] },
        getRuneImg: id => ({ src: getRuneIconSrc(id), complete: true, naturalWidth: 64 }),
    });
    return { labels, colors, images, strokes, cursor: strokes.find(s => s.color === '#ffffff') };
}

for (const quality of ['high', 'medium', 'low']) {
    for (const session of [raw, shaped]) {
        const frame = paint(session, 0.5, quality);
        const good = frame.strokes.find(s => s.color === (session === raw ? '#2dd4bf' : '#f59e0b'));
        const core = frame.strokes.find(s => s.color === '#fef08a');
        const { cursor } = frame;
        assert.ok(good && core && cursor);
        assert.equal(cursor.x, 375 / 2);
        assert.ok(Math.abs(cursor.y - 180) < 20);
        const rings = getForgeRingRadii(session.sweetSpot, 0, 1);
        const span = good.width / (rings.goodOuterRadius - rings.goodInnerRadius);
        near(core.width, span * (rings.perfectOuterRadius - rings.perfectInnerRadius));
        // 不限于正中帧，否则把绘制改为匀速、落锤仍走缓动也能误过。
        for (const phase of [0.13, 0.31, 0.69, 0.87]) {
            const sample = paint(session, phase, quality).cursor;
            near(sample.r, cursor.r + span * (0.5 - computeForgeRingNorm(phase)));
        }
        for (const band of [good, core]) {
            assert.equal(band.x, cursor.x);
            assert.equal(band.y, cursor.y);
            near(band.r - cursor.r, (0.5 - session.sweetSpot.center) * span);
        }
        if (session === raw) {
            assert.equal(frame.images.length, 0);
            assert.ok(frame.labels.some(label => label.includes('完美·连跃')));
        } else {
            const rune = session.currentRune;
            assert.ok(frame.colors.has('#ef4444'));
            assert.ok(frame.colors.has(RUNE_RARITY_FRAME_TOKENS[rune.rarity].border));
            assert.equal(frame.images[0].src, getRuneIconSrc(rune.id));
            assert.ok(frame.images[0].src && frame.images[0].w > 36);
            assert.ok(frame.labels.includes(rune.name));
            assert.ok(frame.labels.some(label => label.includes(`T${session.overforgeTier + 1}`)));
        }
    }
}
const early = paint(raw, 0.03).cursor;
const mid = paint(raw, 0.5).cursor;
const late = paint(raw, 0.97).cursor;
assert.ok(early.r > mid.r && mid.r > late.r);
assert.ok(early.alpha > 0 && late.alpha > 0 && Math.max(early.alpha, late.alpha) < mid.alpha);
assert.equal(paint(raw, 1).cursor.alpha, 0);
assert.equal(paint({ ...shaped, phase: 'forged_ready' }, 0.5).cursor, undefined);
for (const [rarity, token] of Object.entries(RUNE_RARITY_FRAME_TOKENS)) {
    const currentRune = { ...shaped.currentRune, rarity };
    const frame = paint({ ...shaped, currentRune }, 0.5);
    assert.ok(frame.colors.has(token.border), rarity);
}
console.log('PASS 三档画质实绘同心环、首尾渐隐、原胚成符、稀有度边框、下阶预览与超锻警戒');

const source = readFileSync(new URL('../src/ui/rune_anvil_ui.js', import.meta.url), 'utf8');
assert.doesNotMatch(source, /\b(?:railY|railAreaH|railPadX|needleX|computePendulumPosition|pendulumDir)\b/);
assert.match(source, /const cursorPos = computeForgeRingNorm\(forgeSession\.pendulumPhase\);\s*const res = strikeRuneAnvil\(forgeSession, cursorPos\)/);
assert.match(source, /getRuneIconSrc\(runeId\)/);
assert.match(source, /drawRuneGemPipsCanvas\(ctx, 0, [^\n]*rune\.level, rune\.rarity\)/);
console.log('PASS 无横条导槽，画面与落锤使用同一相位，接入真实图标及宝石点数');
