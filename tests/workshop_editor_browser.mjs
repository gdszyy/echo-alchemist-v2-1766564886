import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 9226);
const listUrl = `http://127.0.0.1:${port}/json/list`;
const targets = await (await fetch(listUrl)).json();
const target = targets.find(item => item.type === 'page' && item.url.includes('127.0.0.1:3002'));
if (!target) throw new Error(`No game page on CDP port ${port}`);

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
});

let sequence = 0;
const pending = new Map();
const runtimeErrors = [];
socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(message.params.exceptionDetails?.text || 'Runtime exception');
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        runtimeErrors.push(message.params.entry.text);
    }
});

function send(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
    });
}

async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
    });
    if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result?.value;
}

async function verifyAttachedHeadlessGpu() {
    const version = await (await fetch(new URL('/json/version', listUrl))).json();
    if (!/HeadlessChrome/i.test(version['User-Agent'])) return;
    const browserSocket = new WebSocket(version.webSocketDebuggerUrl);
    try {
        const gpu = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Chrome GPU query timed out')), 30000);
            const finish = callback => value => { clearTimeout(timeout); callback(value); };
            browserSocket.addEventListener('error', finish(reject), { once: true });
            browserSocket.addEventListener('open', () => {
                browserSocket.send(JSON.stringify({ id: 1, method: 'SystemInfo.getInfo' }));
            }, { once: true });
            browserSocket.addEventListener('message', event => {
                const response = JSON.parse(event.data);
                if (response.id !== 1) return;
                if (response.error) finish(reject)(new Error(response.error.message));
                else finish(resolve)(response.result.gpu);
            });
        });
        const probe = fs.readFileSync(new URL('chrome_gpu_probe.js', import.meta.url), 'utf8');
        console.log('[Chrome GPU]', JSON.stringify(await evaluate(`(${probe})(${JSON.stringify(gpu)})`)));
    } finally {
        browserSocket.close();
    }
}

async function waitFor(expression, timeout = 60000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        try {
            if (await evaluate(expression)) return;
        } catch {
            // Page may still be navigating or initializing.
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for: ${expression}`);
}

async function click(selector) {
    const point = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    assert.ok(point, `missing click target ${selector}`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
}

async function pressEscape() {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
}

let passed = 0;
function pass(message) {
    passed++;
    console.log(`  PASS ${message}`);
}

await send('Runtime.enable');
await verifyAttachedHeadlessGpu();
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
});
await send('Page.reload', { ignoreCache: true });
await waitFor('document.readyState === "complete" && !!window.game');

await evaluate(`(() => {
    document.getElementById('module-editor-layer')?.remove();
    document.getElementById('module-editor-entry-layer')?.remove();
    game.sys_resetGame();
    game.phase_startGatheringPhase();
    const rects = game._moduleEditor_getSlotRects();
    const target = rects.find(item => !item.moduleId) || rects[0];
    if (!target) throw new Error('no editable slot');
    game.currentModuleLayout[target.idx] = null;
    game.ownedModuleComponents = [{
        id: 'dense_stagger',
        uid: 'browser-component',
        pegStates: {},
        pluginStates: {},
    }];
    game.runeInventory = [{ id: 'rune_pyro_1', level: 1, uid: 'browser-rune' }];
    game.pendingFusions = [];
    game.ui_showModuleEditorEntry();
    window.__weSlot = target.idx;
    window.__weBefore = JSON.stringify({
        layout: game.currentModuleLayout,
        inventory: game.ownedModuleComponents,
        runes: game.runeInventory,
        pending: game.pendingFusions,
        pegs: game.pegs.map(peg => ({ x: peg.pos.x, y: peg.pos.y, type: peg.type, level: peg.level })),
        rewards: game.bottomRewardZones,
        selectedMarbles: game.selectedMarbles,
        marbleQueue: game.marbleQueue,
        marblesPool: game.marblesPool,
        ammoQueue: game.ammoQueue,
        chargedAmmo: game._chargedAmmoQueue,
        dropBalls: game.dropBalls,
    });
    return true;
})()`);
await waitFor('!!document.getElementById("me-edit-entry-btn")');

await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive && !!document.getElementById("module-editor-layer")');
assert.equal(await evaluate('document.activeElement?.closest("#module-editor-layer") !== null'), true);
assert.equal(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
assert.equal(await evaluate(`(() => {
    const panel = document.querySelector('.we-panel');
    return !!panel && panel.scrollWidth <= panel.clientWidth;
})()`), true);
const screenshot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
const screenshotDir = path.resolve(import.meta.dirname, '../tmp/codex/REQ-20261203-workshop-and-emplacement');
fs.mkdirSync(screenshotDir, { recursive: true });
fs.writeFileSync(path.join(screenshotDir, 'workshop-editor-mobile.png'), Buffer.from(screenshot.data, 'base64'));
pass('editor opens at the settled checkpoint with keyboard focus and no horizontal page scroll');

await click(`[data-we-slot="${await evaluate('window.__weSlot')}"]`);
assert.equal(await evaluate('document.querySelectorAll("[data-we-component]").length'), 1);
assert.equal(await evaluate(`JSON.stringify({
    layout: game.currentModuleLayout,
    inventory: game.ownedModuleComponents,
    runes: game.runeInventory,
    pending: game.pendingFusions,
    pegs: game.pegs.map(peg => ({ x: peg.pos.x, y: peg.pos.y, type: peg.type, level: peg.level })),
    rewards: game.bottomRewardZones,
    selectedMarbles: game.selectedMarbles,
    marbleQueue: game.marbleQueue,
    marblesPool: game.marblesPool,
    ammoQueue: game.ammoQueue,
    chargedAmmo: game._chargedAmmoQueue,
    dropBalls: game.dropBalls,
}) === window.__weBefore`), true);
pass('slot selection filters inventory and leaves formal state untouched');

await click('[data-we-component="browser-component"]');
assert.equal(await evaluate('document.querySelector(".we-preview")?.textContent.includes("装入空槽")'), true);
assert.equal(await evaluate(`JSON.stringify({
    layout: game.currentModuleLayout,
    inventory: game.ownedModuleComponents,
    runes: game.runeInventory,
    pending: game.pendingFusions,
    pegs: game.pegs.map(peg => ({ x: peg.pos.x, y: peg.pos.y, type: peg.type, level: peg.level })),
    rewards: game.bottomRewardZones,
    selectedMarbles: game.selectedMarbles,
    marbleQueue: game.marbleQueue,
    marblesPool: game.marblesPool,
    ammoQueue: game.ammoQueue,
    chargedAmmo: game._chargedAmmoQueue,
    dropBalls: game.dropBalls,
}) === window.__weBefore`), true);
const previewScreenshot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
fs.writeFileSync(
    path.join(screenshotDir, 'workshop-editor-mobile-preview.png'),
    Buffer.from(previewScreenshot.data, 'base64')
);
pass('component selection is a preview only');

const savedBeforeCancel = await evaluate('localStorage.getItem("echo_alchemist_run_state")');
await pressEscape();
await waitFor('!game._moduleEditorActive && !document.getElementById("module-editor-layer")');
const cancelResult = await evaluate(`({
    same: JSON.stringify({
        layout: game.currentModuleLayout,
        inventory: game.ownedModuleComponents,
        runes: game.runeInventory,
        pending: game.pendingFusions,
        pegs: game.pegs.map(peg => ({ x: peg.pos.x, y: peg.pos.y, type: peg.type, level: peg.level })),
        rewards: game.bottomRewardZones,
        selectedMarbles: game.selectedMarbles,
        marbleQueue: game.marbleQueue,
        marblesPool: game.marblesPool,
        ammoQueue: game.ammoQueue,
        chargedAmmo: game._chargedAmmoQueue,
        dropBalls: game.dropBalls,
    }) === window.__weBefore,
    sameSave: localStorage.getItem('echo_alchemist_run_state') === ${JSON.stringify(savedBeforeCancel)},
})`);
assert.equal(cancelResult.same, true);
assert.equal(cancelResult.sameSave, true);
assert.equal(await evaluate('document.activeElement?.id'), 'me-edit-entry-btn');
pass('Escape cancel preserves board, UID inventory, runes, and saved state');

await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive');
await click(`[data-we-slot="${await evaluate('window.__weSlot')}"]`);
await click('[data-we-component="browser-component"]');
await click('#me-start-btn');
await waitFor('!game._moduleEditorActive');
const equipResult = await evaluate(`(() => {
    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    return {
        current: game.currentModuleLayout[window.__weSlot]?.uid,
        saved: saved.currentModuleLayout[window.__weSlot]?.uid,
        inventory: game.ownedModuleComponents.length,
        duplicate: game._moduleEditor_commitChanges(),
    };
})()`);
assert.equal(equipResult.current, 'browser-component');
assert.equal(equipResult.saved, 'browser-component');
assert.equal(equipResult.inventory, 0);
assert.equal(equipResult.duplicate, false);
pass('apply equips once and persists the same component UID');

await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive');
await click(`[data-we-slot="${await evaluate('window.__weSlot')}"]`);
await click('[data-we-remove]');
await click('#we-cancel-btn');
await waitFor('!game._moduleEditorActive');
assert.equal(await evaluate(`game.currentModuleLayout[window.__weSlot]?.uid`), 'browser-component');
pass('removal preview can be cancelled without changing the board');

await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive');
await click(`[data-we-slot="${await evaluate('window.__weSlot')}"]`);
await click('[data-we-remove]');
await click('#me-start-btn');
await waitFor('!game._moduleEditorActive');
const removeResult = await evaluate(`(() => {
    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    return {
        currentEmpty: game.currentModuleLayout[window.__weSlot] == null,
        savedEmpty: saved.currentModuleLayout[window.__weSlot] == null,
        inventoryUid: game.ownedModuleComponents[0]?.uid,
    };
})()`);
assert.equal(removeResult.currentEmpty, true);
assert.equal(removeResult.savedEmpty, true);
assert.equal(removeResult.inventoryUid, 'browser-component');
pass('a legal empty slot applies and persists');

await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive');
await click(`[data-we-slot="${await evaluate('window.__weSlot')}"]`);
await click('[data-we-mode="runes"]');
await click('[data-we-rune-index="0"]');
assert.equal(await evaluate('game.runeInventory.length'), 1);
assert.equal(await evaluate('game.pendingFusions.length'), 0);
assert.equal(await evaluate('document.querySelector(".we-preview.is-rune")?.textContent.includes("确认前不会消耗符文")'), true);
pass('rune fusion previews without consuming the permanent rune');

await click('#we-cancel-btn');
await waitFor('!game._moduleEditorActive');
assert.equal(await evaluate('game.runeInventory[0]?.uid'), 'browser-rune');
assert.equal(await evaluate('game.pendingFusions.length'), 0);
pass('cancelling fusion preserves the rune and pending queue');

await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive');
await click(`[data-we-slot="${await evaluate('window.__weSlot')}"]`);
await click('[data-we-mode="runes"]');
await click('[data-we-rune-index="0"]');
await click('#me-start-btn');
await waitFor('!game._moduleEditorActive');
const fusionResult = await evaluate(`(() => {
    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    return {
        currentRunes: game.runeInventory.length,
        savedRunes: saved.runeInventory.length,
        pending: game.pendingFusions.length,
        fusedPegs: (game.pegs || []).filter(peg => peg.infusedRuneId === 'rune_pyro_1').length,
    };
})()`);
assert.equal(fusionResult.currentRunes, 0);
assert.equal(fusionResult.savedRunes, 0);
assert.equal(fusionResult.pending, 0);
assert.ok(fusionResult.fusedPegs > 0);
pass('apply consumes the rune once and persists the fused board');

await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
});
await send('Page.reload', { ignoreCache: true });
await waitFor('document.readyState === "complete" && !!window.game');
await evaluate(`(() => {
    game.sys_resetGame();
    game.phase_startGatheringPhase();
    game.runeInventory = [{ id: 'rune_pyro_1', level: 1, uid: 'browser-desktop-rune' }];
    game.ui_showModuleEditorEntry();
    return true;
})()`);
await waitFor('!!document.getElementById("me-edit-entry-btn")');
await click('#me-edit-entry-btn');
await waitFor('game._moduleEditorActive && !!document.getElementById("module-editor-layer")');
assert.equal(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
const desktopScreenshot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
fs.writeFileSync(
    path.join(screenshotDir, 'workshop-editor-desktop.png'),
    Buffer.from(desktopScreenshot.data, 'base64')
);
pass('desktop layout keeps the editor within the viewport');

assert.deepEqual(runtimeErrors, []);
pass('no runtime exceptions were recorded during editor flows');

console.log(`Result: ${passed}/${passed} passed`);
socket.close();
