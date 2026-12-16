import assert from 'node:assert/strict';
import { createCampaignWorldSession, computeAlphaNetworkSnapshot } from '../src/world_sim/campaign/campaign_world_session.js';
import { evaluateCampaignTalentEffects } from '../src/campaign/campaign_meta_talents.js';
import { CELL_TYPE } from '../src/world_sim/cell.js';
import { ContinuousMarchEngine } from '../src/world_march/continuous_march_engine.js';

globalThis.window = globalThis;
const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
const { WorldMapController, renderWorldMapOverlay } = await import('../src/ui/world_map_controller.js');
const { initializeCampaignMarchRuntime, stepCampaignMarchTurn, saveCampaignMarchCheckpoint,
    restoreCampaignMarchCheckpoint } = await import('../src/campaign/world_march_runtime.js');
const { renderSettlementTownView } = await import('../src/ui/settlement_town_controller.js');
const { game_over_mixin } = await import('../src/ui/game_over.js');
const { hud_system } = await import('../src/ui/hud.js');

// Capture only controls actually emitted by the renderer. Setting innerHTML
// replaces old controls/listeners, just as it does when paging in the browser.
function host() {
    let html = '';
    const nodes = new Map();
    const attrs = new Map();
    const listeners = new Map();
    return {
        classList: { add() {}, remove() {}, contains() { return false; } }, style: {},
        get innerHTML() { return html; },
        set innerHTML(value) { html = value; nodes.clear(); },
        setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k),
        addEventListener: (k, fn) => listeners.set(k, fn), removeEventListener: k => listeners.delete(k),
        click() { listeners.get('click')?.({ target: this, stopPropagation() {} }); },
        querySelectorAll() { return []; }, focus() {}, remove() {},
        querySelector(selector) {
            const token = selector.startsWith('[') ? selector.slice(1, -1) : '<' + selector;
            if (!html.includes(token)) return null;
            if (!nodes.has(selector)) nodes.set(selector, host());
            return nodes.get(selector);
        },
    };
}
const content = host();
globalThis.document = { createElement: host, getElementById: id => id === 'gameover-content' ? content : null };
const world = createCampaignWorldSession({ seed: 'wp5c' });
const game = { campaignMode: 'campaign_100f', campaignWorldSession: world, round: 1,
    campaignMeta: { metaPhaseImprints: 0, ownedLevels: {} }, phase: 'combat', suppressCombatEffects: true };
const start = { ...world.playerCoord };
const same = (a, b) => a.gx === b.gx && a.gy === b.gy;

// Map picking queues real march slices. Neither picking nor repeated rendering is a battle turn.
{
    const standard = { campaignMode: 'standard_20f' };
    assert.ok(!renderWorldMapOverlay(standard));
    assert.equal(standard.campaignWorldSession, undefined);
    const march = initializeCampaignMarchRuntime(game, { session: world });
    const map = new WorldMapController(game);
    assert.equal(world.engine.grid.length, 60);
    assert.ok(world.engine.grid.every(row => row.length === 60));
    assert.equal(map.selectCoord({ gx: 60, gy: 0 }).ok, false);
    assert.equal(world.tuningKeyNoiseField.size, 0);
    assert.equal(map.scan().ok, true);
    assert.equal(world.tuningKeyNoiseField.get(`${start.gx},${start.gy}`).remainingTicks, 4);
    const target = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => ({ gx: start.gx + x, gy: start.gy + y }))
        .find(c => world.engine.grid[c.gy][c.gx].exists && !world.settlements.some(s => same(s.coord, c)));
    assert.ok(target);
    assert.equal(map.selectCoord(target).ok, true);
    assert.deepEqual(map.commitRoute().routeCoords, [target]);
    assert.equal(game.campaignMarchEngine, march);
    assert.ok(march instanceof ContinuousMarchEngine);
    assert.ok(march.forwardSliceBuffer.some(slice => same(slice.worldCoord, target)));
    assert.deepEqual(world.playerCoord, start);
    assert.equal(march.turnCount, 0);
    const saved = JSON.parse(JSON.stringify(saveCampaignMarchCheckpoint(game)));
    const restoredGame = { campaignMode: 'campaign_100f', round: game.round };
    const restored = restoreCampaignMarchCheckpoint(restoredGame, saved);
    assert.deepEqual(restored.forwardSliceBuffer, march.forwardSliceBuffer, 'manual route survives a save and reload');
    assert.equal(restoredGame._campaignMarchRuntime.autoRoute, false, 'a manual endpoint must not be overwritten by automatic exploration');
    assert.equal(new WorldMapController(restoredGame).resumeAutoRoute().ok, true);
    assert.equal(restoredGame._campaignMarchRuntime.autoRoute, true);
    stepCampaignMarchTurn(game, { round: ++game.round });
    assert.equal(march.turnCount, 1);
    assert.equal(stepCampaignMarchTurn(game, { round: game.round }), null);
    assert.equal(march.turnCount, 1, 'replaying the same round must not advance twice');

    const cy = world.engine.grid.findIndex(row => row.some(c => c.exists && c.crystalState === CELL_TYPE.ALPHA));
    const cx = world.engine.grid[cy].findIndex(c => c.exists && c.crystalState === CELL_TYPE.ALPHA);
    world.fogGrid[cy][cx] = 'scouted';
    map.selectCoord({ gx: cx, gy: cy });
    const before = JSON.stringify(world.engine.grid);
    const { impact } = map.previewCut();
    assert.deepEqual(impact.cutCoords, [{ gx: cx, gy: cy }]);
    assert.equal(impact.factorBefore, computeAlphaNetworkSnapshot(world).alphaNetworkFactor);
    assert.ok(Number.isFinite(impact.factorAfter) && Array.isArray(impact.newlyDormantCoords));
    assert.equal(JSON.stringify(world.engine.grid), before, 'preview modified live grid');
    console.log('PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction');
}

// Use a real settlement, the real prep engine and the WP-2 account writer.
{
    const town = world.settlements.find(s => s.isActive && same(s.coord, start));
    const engine = new ContinuousMarchEngine({ session: world });
    const local = { ...game, campaignMarchEngine: engine, enemies: [], runFragments: 9, runVolatileAlphaExtract: 20 };
    world.playerCoord = { ...start };
    engine.workshopCoord = { ...start };
    engine.mode = 'settlement_town';
    engine.activeSettlement = town;
    engine.momentumPrepBonus = 3;
    const view = renderSettlementTownView(local, town.settlementId);
    assert.match(view.innerHTML, /热情接待/);
    local.enemies.push({ hp: 10 });
    assert.equal(view.controller.perform('prep:anvilHeatBonus').ok, false, 'active combat blocks town services before the next march update');
    local.enemies.length = 0;
    const inquiry = view.controller.perform('inquire_ruin');
    assert.equal(inquiry.ok, true);
    assert.equal(world.facilities.find(f => f.uid === inquiry.facilityUid).ruinRevealState, 'identified');
    assert.equal(view.controller.perform('prep:anvilHeatBonus').ok, true);
    assert.equal(engine.campPrepEffects.anvilHeatBonus, 1);
    assert.equal(engine.momentumPrepBonus, 2);
    assert.equal(local.runFragments, 9);
    assert.equal(local.campaignMeta.metaPhaseImprints, 0);
    assert.equal(local.runVolatileAlphaExtract, 20);
    const rumor = { id: 'wp5c-hostility', state: 'living_oral', causalValence: 'hostile_breach', associatedWithTuningKey: true };
    world.legends.push(rumor);
    town.knownLegendIds.push(rumor.id);
    view.controller.render();
    assert.match(view.innerHTML, /戒备盘查/);
    rumor.distortedToMyth = true;
    view.controller.render();
    assert.match(view.innerHTML, /拒门敌对/);
    assert.equal(view.controller.perform('prep:feverPreHeat').ok, false);
    const relay = world.facilities.find(f => f.uid === 'Y0-RELAY-11');
    const tower = renderSettlementTownView(local, null, { relayId: relay.uid });
    assert.equal(tower.controller.perform('inject').ok, false, 'no remote injection');
    world.playerCoord = { ...relay.coord };
    engine.workshopCoord = { ...relay.coord };
    engine.activeSettlement = null;
    engine.mode = 'march_combat';
    engine.workshopCampType = 'key_landmark';
    tower.controller.render();
    const injection = tower.controller.perform('inject');
    assert.equal(injection.ok, true);
    assert.equal(injection.imprints, 12);
    assert.equal(local.runVolatileAlphaExtract, 8);
    assert.equal(local.campaignMeta.metaPhaseImprints, 12);
    relay.isSuperseded = true;
    assert.equal(tower.controller.perform('inject').ok, false);
    assert.equal(local.runVolatileAlphaExtract, 8);
    console.log('PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click');
}

// Real receipt and game-over dispatcher. Live gate can already be open after
// settlement, so pages must obey the snapshot taken at death.
{
    const dying = { ...game_over_mixin, campaignMode: 'campaign_100f', campaignWorldSession: createCampaignWorldSession({ seed: 'wp5c-death' }),
        campaignMeta: game.campaignMeta, _runId: 'wp5c-cutscene', phase: 'combat', round: 4,
        runVolatileAlphaExtract: 7, runFragments: 12, sys_clearRunState() {},
        phase_switchPhase(phase) { this.phase = phase; }, gameover_playAgain() { this.awakenings++; }, awakenings: 0 };
    dying._gameover_triggerPhase(4);
    const receipt = dying._gameoverSettlementSnapshot;
    const settlement = receipt.crossEraSettlement;
    assert.equal(settlement.ok, true, settlement.error?.stack);
    assert.ok(settlement.yearsDelta >= 70 && settlement.yearsDelta <= 150);
    const year = dying.campaignWorldSession.worldYear;
    const steps = ['step1_unbankedLoss', 'step2_eraDrift', 'step3_alphaNetworkShift', 'step4_imprintArchive', 'step5_nextAwakening'];
    const alpha = { alphaRatio: 0.19, alphaNetworkFactor: 0.19 };
    const lowSignal = { ...settlement, step3: { ...settlement.step3, alpha, modifiers: evaluateCampaignTalentEffects({}, alpha) } };
    for (const gate of ['locked', 'cognitive_only', 'carrier_touched', 'unlocked']) {
        const snap = { ...receipt, metaGateState: gate, crossEraSettlement: lowSignal };
        const subject = { ...dying, _gameoverSettlementSnapshot: snap };
        subject.gameover_show(snap);
        for (const step of steps.filter(s => gate === 'unlocked' || s !== steps[2])) {
            assert.match(content.innerHTML, new RegExp(`data-cross-step="${step}"`));
            assert.doesNotMatch(content.innerHTML, /gameover_goToShop|前往商店/);
            assert.match(content.innerHTML, /100dvh/);
            if (step === steps[1]) assert.ok(content.querySelector('h2').textContent.includes(String(settlement.yearsDelta)));
            if (step === steps[2]) assert.match(content.innerHTML, /A1[^]*A2[^]*50%[^]*B ·[^]*19%/);
            if (step === steps[4]) {
                const awaken = content.querySelector('[data-cross-next]');
                awaken.click();
                awaken.click();
                subject.gameover_show(snap);
                content.querySelector('[data-cross-next]').click();
            } else {
                content.querySelector('[data-cross-next]').click();
            }
        }
        assert.equal(subject.awakenings, 1, 'repeat click or redraw must not start two lives');
    }
    assert.equal(dying.campaignWorldSession.worldYear, year);
    assert.match(game_over_mixin._gameover_renderButtons.call({ campaignMode: 'standard_20f' }), /gameover_goToShop/);
    console.log('PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening');
}

// Same refresh path as phase changes, including removal of last mode's controls.
{
    const mounts = new Map();
    const nav = { insertBefore(button) { mounts.set(button.id, button); button.remove = () => mounts.delete(button.id); } };
    mounts.set('pc-left-combat', nav);
    mounts.set('pause-truth-book-button', { parentElement: nav });
    const badge = host();
    badge.hasAttribute = key => key === 'data-meta-gate-state' && badge.style.display === 'none';
    badge.style.removeProperty = key => { delete badge.style[key]; };
    mounts.set('meta-currency-display', { closest: () => badge });
    document.getElementById = id => mounts.get(id);
    const hud = { phase: 'meta', campaignMode: 'campaign_100f',
        campaignMeta: { metaPhaseImprints: 0, ownedLevels: {} }, ui_renderMobileCombatDock() {} };
    const sync = () => hud_system.ui_updateChapterIntel.call(hud);
    sync();
    assert.equal(badge.style.display, 'none');
    hud.phase = 'combat';
    for (const [cognitiveGateUnlocked, carrierGateUnlocked] of [[false, false], [true, false], [false, true], [true, true]]) {
        Object.assign(hud, { cognitiveGateUnlocked, carrierGateUnlocked });
        sync();
        for (const slot of ['hud', 'pause']) {
            assert.ok(mounts.has(`campaign-${slot}-map`));
            assert.equal(mounts.has(`campaign-${slot}-telemetry`), cognitiveGateUnlocked && carrierGateUnlocked);
        }
    }
    hud.campaignMode = 'standard_20f';
    hud.phase = 'meta';
    sync();
    assert.equal(badge.style.display, undefined);
    assert.equal([...mounts.keys()].some(id => id.startsWith('campaign-')), false);
    console.log('PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration');
}

// Optional real-layout replay using the project's hardware Chrome runner.
// Serve the production shell and styles to an isolated page, without booting
// another game, touching a player save, or starting a development server.
if (process.argv.includes('--browser')) {
    const { readFile } = await import('node:fs/promises');
    const { createBrowserSession } = (await import('./browser_automation.js')).default;
    const session = await createBrowserSession({ headless: true, defaultViewport: { width: 375, height: 667 } });
    try {
        const { page } = session;
        const root = new URL('../', import.meta.url);
        const origin = 'http://wp5c.test';
        async function resource(url) {
            const { origin: requestOrigin, pathname } = new URL(url);
            if (requestOrigin !== origin) return { status: 204 };
            if (pathname === '/') {
                const index = await readFile(new URL('index.html', root), 'utf8');
                const shell = index.slice(0, index.indexOf('<body>')) + index.slice(index.indexOf('<body>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
                return { contentType: 'text/html; charset=utf-8', body: shell };
            }
            if (!/^\/(src|assets)\//.test(pathname)) return { status: 404 };
            const type = { js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml' };
            try { return { contentType: type[pathname.split('.').pop()] || 'application/octet-stream', body: await readFile(new URL('.' + pathname, root)) }; }
            catch { return { status: 404 }; }
        }
        if (session.driverName === 'playwright') {
            await page.route('**/*', async route => route.fulfill(await resource(route.request().url())));
        } else {
            await page.setRequestInterception(true);
            page.on('request', async request => request.respond(await resource(request.url())));
        }
        await page.goto(origin);
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));
        await page.evaluate(async () => {
            const { createCampaignWorldSession } = await import('/src/world_sim/campaign/campaign_world_session.js');
            const { hud_system } = await import('/src/ui/hud.js');
            const { game_over_mixin } = await import('/src/ui/game_over.js');
            const world = createCampaignWorldSession({ seed: 'wp5c' });
            window.game = { ...game_over_mixin, phase: 'combat', campaignMode: 'campaign_100f', campaignWorldSession: world,
                campaignMeta: { metaPhaseImprints: 0, ownedLevels: {} }, ui_renderMobileCombatDock() {},
                refreshHud() { hud_system.ui_updateChapterIntel.call(this); } };
            document.getElementById('phase-meta').style.display = 'none';
            const pause = document.getElementById('phase-pause');
            pause.classList.remove('hidden-phase');
            pause.classList.add('active-phase');
            pause.style.display = 'flex';
            game.refreshHud();
        });
        await page.click('#campaign-pause-map');
        const telemetry = '[data-map-telemetry]';
        assert.equal(await page.$eval(telemetry, el => el.textContent.trim()), '');
        await page.click('[data-map-action="town"]');
        assert.ok(await page.$('[data-town-action="inquire_ruin"]'));
        await page.click('[data-town-action="back"]');
        await page.click('[data-map-action="scan"]');
        assert.match(await page.$eval('.wm-warning', el => el.innerText), /敌|怪/);
        assert.equal(await page.evaluate(() => game.campaignWorldSession.tuningKeyNoiseField.size), 0);
        await page.click('[data-map-action="scan-confirm"]');
        assert.ok(await page.evaluate(() => game.campaignWorldSession.tuningKeyNoiseField.size > 0));
        await page.click('[data-map-action="close"]');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'campaign-pause-map');
        await page.evaluate(() => { Object.assign(game, { cognitiveGateUnlocked: true, carrierGateUnlocked: true }); game.refreshHud(); });
        await page.click('#campaign-pause-telemetry');
        assert.match(await page.$eval(telemetry, el => el.textContent), /\d+%/);
        await page.click('[data-map-action="close"]');
        await page.evaluate(async () => {
            const { buildCampaignCrossEraSettlement } = await import('/src/campaign/campaign_meta_economy.js');
            game.receipt = { crossEraSettlement: buildCampaignCrossEraSettlement(game, { yearsDelta: 91 }), metaGateState: 'unlocked' };
            if (!game.receipt.crossEraSettlement.ok) throw game.receipt.crossEraSettlement.error;
            game.phase = 'gameover';
            document.getElementById('phase-pause').style.display = 'none';
            const panel = document.getElementById('phase-gameover');
            panel.classList.remove('hidden-phase');
            panel.classList.add('active-phase');
            panel.style.display = 'flex';
        });
        for (const [width, height] of [[375, 667], [390, 844], [844, 390], [1280, 800]]) {
            await page.setViewport({ width, height });
            await page.evaluate(() => { game._crossEraStep = 0; game.gameover_show(game.receipt); });
            for (let step = 0; step < 5; step++) {
                const view = await page.$eval('[data-cross-era-cutscene]', scene => {
                    const footer = scene.querySelector('.cross-era-cutscene__footer').getBoundingClientRect();
                    const body = scene.querySelector('.cross-era-cutscene__body');
                    const bounds = scene.getBoundingClientRect();
                    return { step: scene.dataset.crossStep, height: bounds.height, bottom: footer.bottom,
                        viewport: innerHeight, overflow: scene.scrollHeight - scene.clientHeight,
                        bodyOverflow: body.scrollHeight - body.clientHeight,
                        shop: Boolean(scene.querySelector('[onclick*="gameover_goToShop"]')) };
                });
                assert.equal(view.step.slice(0, 5), 'step' + (step + 1));
                assert.ok(Math.abs(view.height - height) <= 1 && view.bottom <= view.viewport + 1
                    && view.overflow <= 1 && view.bodyOverflow <= 1 && !view.shop, JSON.stringify({ width, height, ...view }));
                if (step < 4) await page.click('[data-cross-next]');
            }
            console.log(`PASS Chrome ${width}×${height}: all five steps fit, action buttons in viewport`);
        }
        assert.deepEqual(pageErrors, []);
        console.log('PASS Chrome HUD → map → town → map, confirmed scan, gated telemetry and focus restoration');
    } finally {
        await session.close();
    }
}
