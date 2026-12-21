import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGrowthPreviewModel, getAttrMeta, renderBulletCardHtml, renderBulletPentagon } from '../src/ui/bullet_card.js';
import { applyMaterialEssenceToBullet, grindEssenceGains, smeltBaseMarbleToEssence,
    reforgeMainBulletSlot } from '../src/workshop_flow.js';
import { workshop_presentation_system } from '../src/ui/workshop_presentation.js';

globalThis.window = globalThis;
globalThis.Image = class {};
const { workshop_system } = await import('../src/ui/workshop_hud.js');

function preview(before, gains) {
    return buildGrowthPreviewModel(before, applyMaterialEssenceToBullet(before, gains), gains);
}

test('progress uses the current segment, including unequal last two intervals', () => {
    for (const [lo, hi, start] of [[0, 10, 1], [10, 20, 10], [20, 35, 20], [35, 50, 35]]) {
        const [row] = preview({ bounce: start }, { bounce: 3 }).rows;
        assert.deepEqual([row.prevStop, row.nextStop], [lo, hi]);
        assert.equal(row.beforePct, (start - lo) * 100 / (hi - lo));
        assert.equal(row.afterPct, (start + 3 - lo) * 100 / (hi - lo));
        assert.equal(row.tierUp, false);
        assert.equal(row.tierUpLabel, '');
        assert.equal(row.capped, false);
    }
});

test('every mastery boundary fills the bar and names the destination tier', () => {
    for (const [level, name] of [[1, '凡阶'], [10, '精阶'], [20, '极阶'], [35, '宗阶'], [50, '满阶']]) {
        const [row] = preview({ bounce: level - 1 }, { bounce: 1 }).rows;
        assert.ok(row.tierUp);
        assert.equal(row.afterPct, 100);
        assert.equal(row.tierUpLabel, '升至' + name + '!');
        assert.equal(row.capped, level === 50);
        assert.ok(row.beforePct >= 0 && row.beforePct < row.afterPct);
    }
});

test('at cap the preview neither invents a gain nor repeats the promotion', () => {
    const partial = preview({ bounce: 49 }, { bounce: 8 });
    assert.equal(partial.rows[0].delta, 1);
    const full = preview({ bounce: 50 }, { bounce: 8 });
    const [row] = full.rows;
    assert.deepEqual([row.after, row.afterPct, row.delta, row.capped, row.tierUp], [50, 100, 0, true, false]);
    assert.equal(full.ctaGainSummary, '');
});

test('tier promotion beats thermal conversion, thermal beats matching, damage alone is neutral', () => {
    const promote = preview({ pyro: 8, bounce: 2 }, { cryo: 2, bounce: 1 });
    assert.equal(promote.thermalEvent.kind, 'absorb');
    assert.equal(promote.affinity.tone, 'tierup');
    const thermal = preview({ pyro: 4, bounce: 2 }, { cryo: 2, bounce: 1 });
    assert.equal(thermal.affinity.text, '冰火转化');
    assert.equal(thermal.thermalEvent.toKey, 'pyro');
    assert.equal(preview({ pyro: 2 }, { cryo: 4 }).thermalEvent.kind, 'flip');
    assert.equal(preview({ bounce: 2 }, { bounce: 1 }).affinity.tone, 'match');
    assert.equal(preview({ damage: 4 }, { damage: 1 }).affinity, null);
});

test('source titles and CTA favor the largest positive attribute plus damage', () => {
    const model = preview({ damage: 5, pyro: 1 }, { damage: 8, pyro: 4, bounce: 2 });
    assert.equal(model.essenceTitle, '烈焰精粹');
    assert.equal(model.ctaGainSummary, '+4' + getAttrMeta('pyro').short + ' +8' + getAttrMeta('damage').short);
    assert.equal(preview({}, { lightning: 2 }).essenceTitle, '雷电精粹');
    assert.equal(preview({}, { damage: 2 }).essenceTitle, '增幅精粹');
    assert.equal(preview({}, { pyro: 2, bounce: 2 }).essenceTitle, '复合精粹');
});

const before = Object.freeze({ damage: 12, bounce: 9, cryo: 4, explosive: true });
const input = Object.freeze({ damage: 7, pierce: 5, pyro: 6 });
const smelt = smeltBaseMarbleToEssence(input);
const routes = [
    ['inject', input, applyMaterialEssenceToBullet(before, input), { damage: 19, bounce: 9, cryo: 0, pyro: 10, pierce: 5 }],
    ['smelt', smelt, applyMaterialEssenceToBullet(before, smelt), { damage: 16, bounce: 9, cryo: 7, pyro: 0, pierce: 3 }],
    ['reforge', grindEssenceGains(input), reforgeMainBulletSlot(before, input), { damage: 13, bounce: 4, cryo: 0, pyro: 8, pierce: 5 }],
];
for (const [mode, gains, result, expected] of routes) {
    test(mode + ' rows exactly reconstruct the committed recipe, including thermal losses', () => {
        if (mode === 'smelt') assert.deepEqual(gains, { damage: 4, pierce: 3, pyro: 3 });
        const model = buildGrowthPreviewModel(before, result, gains);
        const values = { ...before };
        for (const row of model.rows) {
            assert.equal(row.before, before[row.key] ?? 0);
            assert.equal(row.after, result[row.key] ?? 0);
            values[row.key] = row.before + row.delta;
        }
        for (const [key, amount] of Object.entries(expected)) {
            assert.equal(values[key] ?? 0, amount, key);
            assert.equal(result[key] ?? 0, amount, key);
        }
        assert.deepEqual(model.lostSpecials.map(s => s.key), mode === 'reforge' ? ['explosive'] : []);
    });
}

const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3]/u;
const polygons = html => (html.match(/<polygon\b/g) ?? []).length;

test('baseline and preview pentagons remain eight and nine polygons respectively', () => {
    const recipe = { damage: 8, bounce: 3 };
    const previewRecipe = applyMaterialEssenceToBullet(recipe, { damage: 3, bounce: 2 });
    const options = { previewRecipe, justInfused: true, cardStatusTag: preview(recipe, { bounce: 2 }).affinity };
    for (const render of [renderBulletPentagon, renderBulletCardHtml]) {
        const baseline = render(recipe);
        assert.equal(polygons(baseline), 8);
        assert.doesNotMatch(baseline, /vbc-pentagon-preview|vbc-inline-delta|vbc-affinity-pill|data-just-infused/);
        const html = render(recipe, options);
        assert.equal(polygons(html), 9);
        assert.match(html, /<polygon class="vbc-pentagon-preview"/);
        assert.doesNotMatch(html, emoji);
    }
    const card = renderBulletCardHtml(recipe, options);
    assert.match(card, /vbc-inline-delta[^>]*>\+3</);
    assert.match(card, /vbc-affinity-pill is-match">同系契合/);
    assert.match(card, /data-just-infused="true"/);
});

test('real growth overlay markup is emoji-free for material, smelt and reforge', t => {
    // Capture the actual workbench HTML. Only its DOM host and focus target are simulated.
    let root;
    const noop = () => {};
    globalThis.document = {
        body: { appendChild(element) { root = element; } },
        getElementById: () => null,
        createElement: () => ({
            dataset: {}, setAttribute: noop, addEventListener: noop, isConnected: true,
            querySelector: selector => selector.startsWith('[data-onboard') ? null : { focus: noop },
        }),
    };
    t.after(() => { delete globalThis.document; });
    for (const [mode, , expected] of routes) {
        const kind = mode === 'inject' ? 'material_essence' : 'base_marble';
        let submitted;
        const game = {
            round: 3, runFragments: 20,
            workshopRun: { baseMagazine: [before, { damage: 7 }, { damage: 8, pyro: 3 }] },
            workshopState: { active: true, status: 'settled', recipes: [input], growthOutcomes: [kind] },
            workshop_commitWeaponGrowth(state, magazine) { submitted = magazine[0]; },
        };
        function click(selector, dataset) {
            root.onclick({ stopPropagation: noop, target: {
                closest: key => key === selector ? { dataset } : null,
            } });
        }
        assert.ok(workshop_system.workshop_confirmEmplace.call(game));
        assert.match(root.innerHTML, /weapon-xp-row/);
        assert.match(root.innerHTML, /weapon-queue-strip/);
        assert.doesNotMatch(root.innerHTML, emoji);
        if (kind === 'material_essence') {
            assert.match(root.innerHTML, /注入经验/);
        } else {
            assert.match(root.innerHTML, /熔炼经验\s*60%/);
            assert.match(root.innerHTML, /重铸基底\s*55%/);
            if (mode === 'reforge') {
                click('[data-preview-mode]', { previewMode: 'reforge' });
                assert.match(root.innerHTML, /重铸预览/);
                assert.doesNotMatch(root.innerHTML, emoji);
            }
        }
        click('[data-step]', { step: mode === 'smelt' ? 'smelt' : 'apply' });
        assert.deepEqual(submitted, expected, mode);
    }
});

test('live totals combine session strings and leveled hits before sorting and limiting', () => {
    const summary = workshop_presentation_system.workshop_liveEssenceSummary;
    assert.deepEqual(summary.call({ gatheringSessions: [] }), []);
    const game = { gatheringSessions: [
        { collected: ['white', 'normal', 'bounce', { type: 'pyro', level: 4 }, 'venom'] },
        { collected: [{ type: 'white', level: 99 }, { type: 'normal', level: 90 },
            { type: 'bounce', level: 5 }, { type: 'scatter', level: 3 }, 'pierce', 'pierce'] },
    ] };
    assert.deepEqual(summary.call(game).map(({ key, amount }) => [key, amount]),
        [['bounce', 6], ['pyro', 4], ['scatter', 3], ['pierce', 2]]);
    game.gatheringSessions[0].collected.push({ type: 'venom', level: 8 });
    assert.equal(summary.call(game)[0].key, 'venom');
});
