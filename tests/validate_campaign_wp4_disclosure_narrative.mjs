import assert from 'node:assert/strict';
import { FIRST_LIFE_FORBIDDEN_SPOILER_TERMS, FIRST_LIFE_ZERO_SPOILER_COPY, BOSS_PRE_BATTLE_QUOTES, NARRATIVE_ACTS, NARRATIVE_NPCS,
    createDefaultNarrativeProgress, formatObservationLog, isFirstLifeZeroSpoilerContext } from '../src/data/narrative_fragments.js';
import { DISCLOSURE_KEYS, getFeatureDisclosureState, shouldShowMetaProgression } from '../src/ui/progressive_disclosure.js';
import { ecaEmit } from '../src/campaign/eca_companion.js';
import { injectVolatileExtractToImprints, buyCampaignTalent } from '../src/campaign/campaign_meta_economy.js';
import { SimulationEngine } from '../src/world_sim/engine.js';
import { CELL_TYPE } from '../src/world_sim/cell.js';
import { CAMPAIGN_STEADY_STATE_PARAMS } from '../src/world_sim/campaign/island_canon_init.js';
import { previewVeinCutImpact } from '../src/world_sim/campaign/alpha_network_telemetry.js';

const campaign = (fields = {}) => ({ campaignMode: 'campaign_100f', ...fields });
const emit = (game, event, context) => ecaEmit(game, event, { silent: true, ...context });

// Pin the blacklist independently: deleting a term must not make the regression test easier.
const forbidden = ['死过一次', '前世', '上辈子', '第 1 世', '第1世', '轮回', '30% 稳态', '30%'];
for (const term of forbidden) assert.ok(FIRST_LIFE_FORBIDDEN_SPOILER_TERMS.includes(term), term);
function assertSpoilerFree(value) {
    assert.ok(value);
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    for (const term of FIRST_LIFE_FORBIDDEN_SPOILER_TERMS) assert.ok(!text.includes(term), text);
    assert.doesNotMatch(text, /观测\s*#|第\s*\d+\s*世/);
}

for (const key of ['META_FIRST_DEATH_AWAKENED', 'META_FIRST_IMPRINT_UNLOCKED', 'CARRIER_CUT_WARNING', 'SIGNAL_LOW_20_WARNING']) {
    assert.equal(DISCLOSURE_KEYS[key], key.toLowerCase());
}
for (const [cognitive, carrier, state] of [
    [false, false, 'locked'], [true, false, 'cognitive_only'],
    [false, true, 'carrier_touched'], [true, true, 'unlocked'],
]) {
    const game = campaign({ campaignWorldSession: { eraIndex: 1,
        metaGateState: { cognitiveGateUnlocked: cognitive, carrierGateUnlocked: carrier } } });
    const view = getFeatureDisclosureState(game);
    assert.equal(view.metaGate1Cognitive, cognitive);
    assert.equal(view.metaGate2Carrier, carrier);
    assert.equal(view.metaGateState, state);
    assert.equal(view.metaProgression, cognitive && carrier);
    assert.equal(shouldShowMetaProgression(game), cognitive && carrier);
    assert.equal(isFirstLifeZeroSpoilerContext(game), !cognitive);
}
for (const knowledge of [{ firstDeathOccurred: true }, { campaignWorldSession: { eraIndex: 2 } },
    { campaignMeta: { worldSave: { eraIndex: 2 } } }, { cognitiveGateUnlocked: true }]) {
    for (const carrier of [{ totalImprintsEarned: 1 }, { hasInjectedAtRelay: true }]) {
        assert.equal(shouldShowMetaProgression(campaign({ ...knowledge, ...carrier })), true);
    }
}
for (const evidence of [{ metaPhaseImprints: 3 }, { metaPhaseImprints: 0, ownedLevels: { defense_line: 1 } }]) {
    assert.equal(shouldShowMetaProgression(campaign({ eraIndex: 2, campaignMeta: evidence })), true);
}
assert.equal(shouldShowMetaProgression(campaign({ cognitiveGateUnlocked: 'true', carrierGateUnlocked: true })), false);
assert.equal(shouldShowMetaProgression(campaign({ eraIndex: 2,
    campaignMeta: { ownedLevels: { core_protocol_anchor_slot: 1 } } })), false);
assert.equal(shouldShowMetaProgression(campaign({ firstDeathOccurred: true, carrierNodeTouched: true, totalImprintsEarned: 0 })), false);
for (const [cognitiveGateUnlocked, state] of [[false, 'carrier_touched'], [true, 'cognitive_only']]) {
    const touched = campaign({ campaignWorldSession: { eraIndex: 1, metaGateState: { carrierNodeTouched: true, cognitiveGateUnlocked } } });
    const view = getFeatureDisclosureState(touched);
    assert.equal(view.metaGateState, state);
    assert.equal(view.metaGate2Carrier, false, 'contact alone is not a successful tuning');
    assert.equal(view.metaProgression, false);
    assert.equal(isFirstLifeZeroSpoilerContext(touched), !cognitiveGateUnlocked);
}
assert.equal(shouldShowMetaProgression({ saveData: { campaignMode: 'campaign_100f' } }), false);

assertSpoilerFree(FIRST_LIFE_ZERO_SPOILER_COPY);
const priorStandard = { ...createDefaultNarrativeProgress(), runCount: 8, highestActCleared: 5,
    unlockedEndings: ['ending_b_watcher'], defeatedBosses: Object.keys(BOSS_PRE_BATTLE_QUOTES) };
const blind = () => campaign({ hasInjectedAtRelay: true, saveData: { narrativeProgress: structuredClone(priorStandard) } });
const first = emit(blind(), 'run_start');
assertSpoilerFree(first);
assert.match(first.line, /二十四岁/);
for (const victory of [false, true]) assertSpoilerFree(emit(blind(), 'run_over', { victory }));
for (const round of [1, 21, 41, 61, 81]) {
    const act = 1 + Math.floor(round / 20);
    if (act > 1) assertSpoilerFree(emit(blind(), 'act_enter', { act, round }));
    assertSpoilerFree(emit(blind(), 'merchant_visit', { round }));
    assertSpoilerFree(emit(blind(), 'workshop_enter', { round }));
    assertSpoilerFree(formatObservationLog(priorStandard, { round }, blind()));
}
for (const bossKey of Object.keys(BOSS_PRE_BATTLE_QUOTES)) {
    assertSpoilerFree(emit(blind(), 'boss_encounter', { bossKey }));
    assertSpoilerFree(emit(blind(), 'boss_defeated', { bossKey }));
}
assertSpoilerFree(emit(blind(), 'r100_phase_shift', { phase: 3 }));
assertSpoilerFree(formatObservationLog(priorStandard, { endingId: 'ending_b_watcher' }, blind()));
const earlyEvidence = campaign({ eraIndex: 1, cognitiveGateUnlocked: true });
assert.match(emit(earlyEvidence, 'run_start').line, /前代同型复制体/);
assert.equal(earlyEvidence.eraIndex, 1);
assert.doesNotMatch(emit(earlyEvidence, 'run_over').line, /30%/);
const nextRun = blind();
nextRun._runId = 'before';
assertSpoilerFree(emit(nextRun, 'run_start'));
assert.equal(emit(nextRun, 'run_start'), null);
Object.assign(nextRun, { _runId: 'after', campaignWorldSession: { eraIndex: 2 } });
assert.match(emit(nextRun, 'run_start').line, /镇子换了模样/);
for (const game of [{}, { campaignMode: 'standard_20f', saveData: { campaignMode: 'campaign_100f' } }]) {
    assert.equal(shouldShowMetaProgression(game), true);
    assert.equal(isFirstLifeZeroSpoilerContext(game), false);
    assert.deepEqual(emit(game, 'run_start'), { speakerId: 'lira', badge: '观测 #001',
        line: '二十四岁生日夜，胸前音叉突然发烫——你记起自己死过一次。', durationMs: 2400 });
    assert.match(emit(game, 'run_over').line, /第 1 世观测结束，30% 稳态碎片/);
    assert.match(formatObservationLog({}, { round: 14 }, game), /观测 #001 · R14.*30% 稳态/);
}

// Exercise the same shop/footer renderers used in play, including stale content on mode switches.
globalThis.window = globalThis;
const { shop_system } = await import('../src/ui/shop.js');
const { game_over_mixin } = await import('../src/ui/game_over.js');
const { hud_system } = await import('../src/ui/hud.js');
const { TruthBook } = await import('../src/systems.js');
function element() {
    const attrs = new Map();
    return { textContent: '旧商店内容', children: [], style: { removeProperty(k) { delete this[k]; } },
        setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k),
        hasAttribute: k => attrs.has(k), removeAttribute: k => attrs.delete(k),
        addEventListener() {}, appendChild(child) { this.children.push(child); } };
}
const nodes = new Map(['phase-shop', 'alch-shop-relic-v153-styles', 'shop-category-tabs', 'shop-items-container',
    'shop-currency-display', 'shop-resource-overview', 'shop-upgrade-preview'].map(id => [id, element()]));
const shortcut = element();
globalThis.document = { getElementById: id => nodes.get(id), createElement: element,
    querySelectorAll: () => [],
    querySelector: selector => selector.includes('meta_openShop') ? shortcut : null };

// Probe C: inspect everything the player can search, then pass a stale entry to the real detail renderer.
const book = Object.assign(Object.create(TruthBook.prototype), {
    mainGame: { campaignMode: 'standard_20f' }, startDemo() {},
});
const truthName = { innerText: '' }, truthDesc = { innerHTML: '' };
nodes.set('truth-item-name', truthName);
nodes.set('truth-item-desc', truthDesc);
const fullBook = TruthBook.prototype.getEntries.call(book);
const fullById = new Map(fullBook.map(entry => [entry.id, entry]));
const storyIds = [...NARRATIVE_ACTS.map(act => `truth_act_${act.act}`), ...NARRATIVE_NPCS.map(npc => `truth_npc_${npc.id}`)];
assert.match(fullById.get('truth_act_1').content, /24 岁觉醒前世操作记忆/);
assert.match(fullById.get('truth_npc_vesper').content, /上辈子造的军规货仓/);
for (const [cognitiveGateUnlocked, carrierGateUnlocked, state] of [
    [false, false, 'locked'], [false, true, 'carrier_touched'], [true, false, 'cognitive_only'], [true, true, 'unlocked'],
]) {
    book.mainGame = campaign({ campaignWorldSession: { eraIndex: 1, metaGateState: { cognitiveGateUnlocked, carrierGateUnlocked } } });
    const entries = TruthBook.prototype.getEntries.call(book);
    assert.equal(getFeatureDisclosureState(book.mainGame).metaGateState, state);
    assert.equal(shouldShowMetaProgression(book.mainGame), state === 'unlocked');
    if (cognitiveGateUnlocked) {
        assert.deepEqual(entries, fullBook, state);
        continue;
    }
    assert.deepEqual(entries.map(e => e.id), fullBook.map(e => e.id), 'no entry may disappear to pass the scan');
    for (const { title, content, name, desc, tags } of entries) {
        assertSpoilerFree(title);
        assertSpoilerFree(content || title); // some non-narrative entries use only a short description
        assertSpoilerFree([name, desc, tags]);
    }
    for (const id of storyIds) {
        const original = fullById.get(id);
        book.showEntry(original, null); // deliberately use the full-truth entry cached before switching modes
        assert.equal(book.currentEntry.id, id);
        assert.notEqual(book.currentEntry.content, original.content, id);
        assert.ok(truthDesc.innerHTML.includes('tb-rule-text'), id);
        assertSpoilerFree([truthName.innerText, truthDesc.innerHTML.replace(/<[^>]+>/g, '')]);
        assert.doesNotMatch(truthDesc.innerHTML, /晶冕纪原职|实验体|反复播种|胚体铸床|人格覆盖/);
    }
    assert.match(book.getEntryById('truth_act_1').content, /二十四岁/);
    assert.match(book.getEntryById('truth_skill_skill_frost_prison').content, /伤害提升\s*三成/);
    assert.match(book.getEntryById('truth_transcendent_wind').transcendentCard.tiers[1].detail, /三成\s*减速/);
}
const cachedFirstLife = book.currentEntry;
book.mainGame = campaign({ campaignWorldSession: { eraIndex: 2 } });
book.showEntry(cachedFirstLife, null);
assert.equal(book.currentEntry, fullById.get(cachedFirstLife.id), 'awakening restores canonical detail');
assert.match(truthDesc.innerHTML, /晶冕纪原职/);
book.mainGame = { campaignMode: 'standard_20f' };
assert.equal(TruthBook.prototype.getEntries.call(book), fullBook);
console.log(`PASS Probe C: ${fullBook.length} entries in each first-life state, zero forbidden terms, ${storyIds.length} narrative details checked per state`);
const menu = campaign({ phase: 'meta', campaignMeta: { metaPhaseImprints: 0, ownedLevels: {} },
    ui_renderMobileCombatDock() {}, phase_switchPhase(phase) { this.phase = phase; } });
hud_system.ui_updateChapterIntel.call(menu);
assert.equal(shortcut.style.display, 'none');
assert.equal(shortcut.getAttribute('data-meta-gate-state'), 'locked');
menu.phase = 'shop';
shop_system.ui_renderShop.call(menu);
assert.equal(menu.phase, 'meta');
assert.equal(nodes.get('phase-shop').getAttribute('data-meta-gate-state'), 'locked');
for (const [id, node] of nodes) if (id.startsWith('shop-')) assert.equal(node.textContent, '', id);
assert.doesNotMatch(game_over_mixin._gameover_renderButtons.call(menu), /gameover_goToShop/);
const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
Object.assign(menu, { cognitiveGateUnlocked: true, runVolatileAlphaExtract: 25 });
assert.equal(injectVolatileExtractToImprints(menu, 25, 'intact_relay').imprints, 25);
assert.equal(shouldShowMetaProgression(menu), true);
assert.equal(buyCampaignTalent(menu, 'init_wind_peg').ok, true);
assert.equal(menu.campaignMeta.metaPhaseImprints, 0, 'spending the last imprint must not relock the shop');
hud_system.ui_updateChapterIntel.call(menu);
assert.equal(shortcut.style.display, undefined);
shop_system.ui_renderShop.call(menu);
assert.equal(nodes.get('phase-shop').hasAttribute('data-meta-gate-state'), false);
assert.ok(nodes.get('shop-items-container').children.length > 0);
assert.match(game_over_mixin._gameover_renderButtons.call(menu), /gameover_goToShop/);
menu.campaignMode = 'standard_20f';
assert.match(game_over_mixin._gameover_renderButtons.call(menu), /gameover_goToShop/);

// The settlement advances the live world before render: use the gate at death for all pages.
const dying = campaign({ ...game_over_mixin, _runId: 'wp4-first-death', round: 3, hasInjectedAtRelay: true,
    campaignMeta: { metaPhaseImprints: 1, ownedLevels: {} }, sys_clearRunState() {},
    phase_switchPhase(phase) { this.phase = phase; }, gameover_show(snapshot) { this.receipt = snapshot; } });
dying._gameover_triggerPhase(3);
assert.equal(dying.receipt.crossEraSettlement.ok, true);
assert.equal(dying.receipt.metaGateState, 'carrier_touched');
assert.equal(shouldShowMetaProgression(dying), true, 'the new life is already awake');
const content = element();
const parts = new Map();
content.querySelector = selector => {
    if (!parts.has(selector)) parts.set(selector, element());
    return parts.get(selector);
};
nodes.set('gameover-content', content);
for (let i = 0; i < 4; i++) {
    dying._crossEraStep = i;
    dying._gameover_render(dying.receipt);
    assert.equal(content.getAttribute('data-meta-gate-state'), 'carrier_touched');
    assert.ok(content.innerHTML.includes(`${i + 1} / 4`));
    const lines = ['h2', '[data-cross-line="1"]', '[data-cross-line="2"]'].map(s => parts.get(s).textContent).join(' ');
    assertSpoilerFree(lines);
    assert.doesNotMatch(lines, /载波|A2|印记|蓝图|记忆信道回传/);
}
dying._crossEraStep = 2;
dying._gameover_render({ ...dying.receipt, metaGateState: 'unlocked' });
assert.equal(content.hasAttribute('data-meta-gate-state'), false);
assert.ok(content.innerHTML.includes('3 / 5'));
assert.equal(parts.get('h2').textContent, '记忆信道回传');
console.log('PASS AC-10: four gate states, both awakening paths, first-life copy, legacy modes and gated UI');

// Nineteen independent cells, plus a charged conduit feeding three low-energy neighbours.
const params = { ...CAMPAIGN_STEADY_STATE_PARAMS, mantleAbsorption: 0, thunderstormEnergy: 0,
    expansionCost: 1000, alphaEnergyDemand: 1 };
const engine = new SimulationEngine(20, 20, params, { seed: 'wp4' });
function seedAlpha(x, y, storedEnergy) {
    Object.assign(engine.grid[y][x], { exists: true, crystalState: CELL_TYPE.ALPHA, storedEnergy });
}
for (let i = 0; i < 19; i++) seedAlpha(5 + i % 5, 6 + Math.floor(i / 5), 40);
seedAlpha(13, 11, 80);
for (const [x, y] of [[13, 10], [14, 11], [13, 12]]) seedAlpha(x, y, 3.5);
const session = { engine, alphaNetworkRef: { refAlphaCells: 100 } };
const gridBefore = structuredClone(engine.grid);
const coords = [{ gx: 13, gy: 11 }];
const control = previewVeinCutImpact(session, []);
assert.equal(control.alphaRatioAfter, 0.23);
const preview = previewVeinCutImpact(session, coords);
assert.equal(preview.alphaRatioBefore, 0.23);
assert.equal(preview.alphaRatioAfter, 0.19);
assert.equal(preview.triggersLowSignalWarning, true);
const game = campaign({ campaignWorldSession: session });
for (const [event, ctx, rule] of [
    ['carrier_cut_preview', { coords }, 'eca_carrier_cut_warning'],
    ['alpha_signal_low', { preview }, 'eca_signal_low_20'],
]) {
    const warning = emit(game, event, ctx);
    assert.equal(game._ecaState.history.at(-1).ruleId, rule);
    assert.equal(warning.newlyDormantCount, 3);
    assert.equal(warning.factorAfter, 0.19);
    assert.equal(warning.triggersLowSignalWarning, true);
    assert.match(warning.line, /3 格休眠.*19%/);
    assert.match(warning.subline, /低于 20%.*A2.*减半.*50%/);
    assert.deepEqual(engine.grid, gridBefore, 'preview and ECA must leave every cell unchanged');
    assert.equal(emit({ campaignMode: 'standard_20f' }, event, ctx), null);
}
const normal = emit(game, 'carrier_cut_preview', control);
assert.equal(normal.triggersLowSignalWarning, false);
assert.equal(normal.subline, '');
assert.equal(emit(game, 'alpha_signal_low', { alphaRatio: 0.20, alphaNetworkFactor: 0.2 }), null);
assert.match(emit(game, 'alpha_signal_low', { alphaRatio: 0, alphaNetworkFactor: 0 }).subline, /A2 效能为 0%/);
console.log('PASS AC-11: 23% -> 19%, three dormant cells, A2 at 50%, full grid unchanged');
