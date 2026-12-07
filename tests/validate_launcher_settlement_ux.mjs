/**
 * validate_launcher_settlement_ux.mjs - Goal D launcher / codex / settlement UX contracts.
 *
 * Usage:
 *   node tests/validate_launcher_settlement_ux.mjs
 */

import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { CONFIG } from '../src/config.js';
import { RUNE_DB, RUNEWORD_DB } from '../src/rune_config.js';
import { audio } from '../src/audio.js';

class FakeElement {
    constructor(id = '', tagName = 'div') {
        this.id = id;
        this.tagName = String(tagName || 'div').toUpperCase();
        this.children = [];
        this.parentElement = null;
        this.dataset = {};
        this.style = {};
        this.attributes = new Map();
        this.listeners = new Map();
        this.disabled = false;
        this.hidden = false;
        this.isConnected = true;
        this._innerHTML = '';
        this._className = '';
        this._classes = new Set();
        this.classList = {
            add: (...names) => names.forEach(name => this._classes.add(name)),
            remove: (...names) => names.forEach(name => this._classes.delete(name)),
            contains: name => this._classes.has(name),
            [Symbol.iterator]: () => this._classes.values(),
        };
    }

    set className(value) {
        this._className = String(value || '');
        this._classes = new Set(this._className.split(/\s+/).filter(Boolean));
    }

    get className() {
        return [...this._classes].join(' ');
    }

    set innerHTML(value) {
        this._innerHTML = String(value || '');
        if (this._innerHTML === '') this.children = [];
    }

    get innerHTML() { return this._innerHTML; }
    set textContent(value) { this._textContent = String(value ?? ''); }
    get textContent() { return this._textContent || ''; }

    appendChild(child) {
        child.parentElement = this;
        child.isConnected = true;
        this.children.push(child);
        return child;
    }

    insertBefore(child, before) {
        child.parentElement = this;
        child.isConnected = true;
        const index = this.children.indexOf(before);
        if (index < 0) this.children.push(child);
        else this.children.splice(index, 0, child);
        return child;
    }

    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
    removeAttribute(name) { this.attributes.delete(name); }

    addEventListener(type, listener) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(listener);
    }

    dispatch(type, init = {}) {
        const event = {
            type,
            target: this,
            currentTarget: this,
            key: '',
            shiftKey: false,
            pointerType: '',
            defaultPrevented: false,
            propagationStopped: false,
            preventDefault() { this.defaultPrevented = true; },
            stopPropagation() { this.propagationStopped = true; },
            ...init,
        };
        for (const listener of this.listeners.get(type) || []) listener(event);
        return event;
    }

    _descendants() {
        return this.children.flatMap(child => [child, ...child._descendants()]);
    }

    querySelectorAll(selector) {
        const nodes = this._descendants();
        if (selector === '.rune-picker-option-active') {
            return nodes.filter(node => node.classList.contains('rune-picker-option-active'));
        }
        if (selector.startsWith('#')) return nodes.filter(node => node.id === selector.slice(1));
        if (selector.startsWith('.')) return nodes.filter(node => node.classList.contains(selector.slice(1)));
        if (selector.includes('button')) return nodes.filter(node => node.tagName === 'BUTTON' && !node.disabled);
        return [];
    }

    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    contains(node) { return node === this || this._descendants().includes(node); }
    closest(selector) {
        if (selector === '.hidden' && this.classList.contains('hidden')) return this;
        return this.parentElement ? this.parentElement.closest(selector) : null;
    }
    focus() { globalThis.document.activeElement = this; this.focused = true; }
    scrollIntoView() { this.scrolledIntoView = true; }
    getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 40 }; }
    remove() {
        this.isConnected = false;
        if (this.parentElement) {
            this.parentElement.children = this.parentElement.children.filter(child => child !== this);
        }
    }
}

const elements = new Map();
const body = new FakeElement('body', 'body');
const windowListeners = new Map();

globalThis.document = {
    body,
    activeElement: body,
    getElementById(id) { return elements.get(id) || null; },
    createElement(tag) { return new FakeElement('', tag); },
};
globalThis.window = {
    getComputedStyle() {
        return { display: 'flex', visibility: 'visible', opacity: '1', zIndex: '300' };
    },
    confirm: () => true,
    showToast: true,
    innerWidth: 390,
    addEventListener(type, listener) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(listener);
    },
    dispatch(type, init = {}) {
        const event = { type, ...init };
        for (const listener of windowListeners.get(type) || []) listener(event);
        return event;
    },
};

let nextTimerId = 1;
const timers = new Map();
globalThis.setTimeout = callback => {
    const id = nextTimerId++;
    timers.set(id, callback);
    return id;
};
globalThis.clearTimeout = id => timers.delete(id);

function flushTimers() {
    const callbacks = [...timers.values()];
    timers.clear();
    callbacks.forEach(callback => callback());
}

audio.muted = true;

const { rune_launcher_system } = await import('../src/ui/rune_launcher.js');
const { game_over_mixin } = await import('../src/ui/game_over.js');
const { game_system } = await import('../src/game_system.js');
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcherSource = fs.readFileSync(path.join(repoRoot, 'src/ui/rune_launcher.js'), 'utf8');
const gameoverSource = fs.readFileSync(path.join(repoRoot, 'src/ui/game_over.js'), 'utf8');

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, message) {
    if (condition) {
        passed += 1;
        return;
    }
    failed += 1;
    failures.push(message);
    console.log(`  x ${message}`);
}

function resetDom() {
    elements.clear();
    body.children = [];
    body.classList.remove('pc-mode');
    document.activeElement = body;
    window.innerWidth = 390;
    windowListeners.clear();
    timers.clear();
}

function register(element) {
    if (element.id) elements.set(element.id, element);
    return element;
}

function attachMethods(target, source) {
    Object.entries(source).forEach(([name, value]) => {
        if (typeof value === 'function') target[name] = value;
    });
    return target;
}

function makePickerDom() {
    const overlay = register(new FakeElement('rune-picker-overlay'));
    overlay.classList.add('hidden');
    const detail = register(new FakeElement('rune-picker-detail'));
    const list = register(new FakeElement('rune-picker-list'));
    const tooltip = register(new FakeElement('runeword-preview-tooltip'));
    tooltip.classList.add('hidden');
    const tooltipContent = register(new FakeElement('runeword-preview-content'));
    overlay.appendChild(detail);
    overlay.appendChild(list);
    overlay.appendChild(tooltip);
    tooltip.appendChild(tooltipContent);
    body.appendChild(overlay);
    return { overlay, detail, list, tooltip, tooltipContent };
}

function makePickerGame() {
    const game = attachMethods({
        runeInventory: [{ id: 'rune_pyro_1', level: 1 }],
        runeGrid: [
            null, null, null,
            null, { id: 'rune_pyro_2', level: 1 }, { id: 'rune_pyro_1', level: 1 },
            null, null, null,
        ],
    }, rune_launcher_system);
    game.ui_updateRuneGrid = () => {};
    return game;
}

console.log('Launcher and settlement UX validation');

// Touch short-press / long-press / cancel are tested against real registered handlers.
resetDom();
let pickerDom = makePickerDom();
let pickerGame = makePickerGame();
pickerGame.ui_openRunePicker(3);
let option = pickerDom.list.children[0];
option.dispatch('touchstart');
flushTimers();
check(!pickerDom.tooltip.classList.contains('hidden'), 'long press exposes a visible description');
option.dispatch('touchend');
check(pickerGame.runeInventory.length === 1 && pickerGame.runeGrid[3] == null, 'long-press touchend does not select a rune');

resetDom();
pickerDom = makePickerDom();
pickerGame = makePickerGame();
pickerGame.ui_openRunePicker(3);
option = pickerDom.list.children[0];
option.dispatch('touchstart');
option.dispatch('touchend');
check(pickerGame.runeInventory.length === 0 && pickerGame.runeGrid[3]?.id === 'rune_pyro_1', 'short touch selects exactly one rune');

resetDom();
pickerDom = makePickerDom();
pickerGame = makePickerGame();
pickerGame.ui_openRunePicker(3);
option = pickerDom.list.children[0];
option.dispatch('touchstart');
option.dispatch('touchcancel');
flushTimers();
check(pickerGame.runeInventory.length === 1 && pickerGame.runeGrid[3] == null, 'touchcancel clears press state without selecting');

resetDom();
pickerDom = makePickerDom();
pickerGame = makePickerGame();
pickerGame.ui_openRunePicker(3);
option = pickerDom.list.children[0];
const dragStart = option.dispatch('touchstart', { touches: [{ clientX: 20, clientY: 20 }] });
option.dispatch('touchmove', { touches: [{ clientX: 20, clientY: 42 }] });
option.dispatch('touchend', { changedTouches: [{ clientX: 20, clientY: 42 }] });
flushTimers();
check(!dragStart.defaultPrevented && pickerGame.runeInventory.length === 1 && pickerGame.runeGrid[3] == null, 'touch movement remains scrollable and cancels rune selection');

resetDom();
const pickerOpener = new FakeElement('picker-opener', 'button');
body.appendChild(pickerOpener);
pickerOpener.focus();
pickerDom = makePickerDom();
pickerGame = makePickerGame();
pickerGame.ui_openRunePicker(3);
option = pickerDom.list.children[0];
check(pickerDom.overlay.getAttribute('role') === 'dialog' && !!pickerDom.overlay.getAttribute('aria-label'), 'rune picker has a named dialog contract');
check(document.activeElement === option, 'rune picker moves focus to its first option');
const pickerTab = pickerDom.overlay.dispatch('keydown', { key: 'Tab' });
check(pickerTab.defaultPrevented && document.activeElement === option, 'rune picker traps Tab focus');
pickerDom.overlay.dispatch('keydown', { key: 'Escape' });
check(pickerDom.overlay.classList.contains('hidden') && document.activeElement === pickerOpener, 'picker Escape closes the top dialog and restores its opener');

// Launcher lease, dialog semantics, focus loop, Escape, and focus restoration.
resetDom();
const opener = new FakeElement('launcher-opener', 'button');
body.appendChild(opener);
opener.focus();
const panel = register(new FakeElement('phase-rune-launcher'));
panel.style.display = 'none';
const closeButton = new FakeElement('launcher-close', 'button');
closeButton.classList.add('rune-launcher-close-btn');
const lastButton = new FakeElement('launcher-last', 'button');
panel.appendChild(closeButton);
panel.appendChild(lastButton);
body.appendChild(panel);
const pickerOverlay = register(new FakeElement('rune-picker-overlay'));
pickerOverlay.classList.add('hidden');
const leaseToken = { owner: 'rune_launcher' };
const acquired = [];
const released = [];
const launcherGame = attachMethods({
    phase: 'gathering',
    saveData: {},
    sys_acquirePauseLease(ownerId) { acquired.push(ownerId); return leaseToken; },
    sys_releasePauseLease(token) { released.push(token); },
}, rune_launcher_system);
Object.assign(launcherGame, {
    ui_switchRuneTab() {},
    _ui_updateLauncherShardCount() {},
    ui_updatePotionAlchemyPanel() {},
    ui_initRuneGrid() {},
    ui_updateRuneGrid() {},
    _ui_hideRunewordBubble() {},
    ui_handlePotionAlchemyInterrupt() { return true; },
});
launcherGame.ui_openRuneLauncher();
check(acquired.length === 1 && acquired[0] === 'rune_launcher', 'launcher acquires exactly its own pause lease');
check(panel.getAttribute('role') === 'dialog' && !!(panel.getAttribute('aria-label') || panel.getAttribute('aria-labelledby')), 'launcher has a named dialog contract');
lastButton.focus();
const tabEvent = panel.dispatch('keydown', { key: 'Tab' });
check(tabEvent.defaultPrevented && document.activeElement === closeButton, 'Tab wraps focus inside the launcher dialog');
panel.dispatch('keydown', { key: 'Escape' });
check(released.length === 1 && released[0] === leaseToken, 'launcher releases the same opaque pause token once');
check(document.activeElement === opener, 'closing launcher restores focus to its opener');
launcherGame.ui_closeRuneLauncher();
check(released.length === 1, 'repeated launcher close does not release another owner token');
check(!/\bisPaused\s*=/.test(launcherSource), 'launcher never writes the shared isPaused flag directly');

// Lease release may synchronously flush a continuation. The closing surface
// must clear its old token first and must not steal focus from the new owner.
resetDom();
const staleLauncherOpener = new FakeElement('stale-launcher-opener', 'button');
body.appendChild(staleLauncherOpener);
staleLauncherOpener.focus();
const reentrantPanel = register(new FakeElement('phase-rune-launcher'));
reentrantPanel.style.display = 'flex';
const reentrantClose = new FakeElement('reentrant-launcher-close', 'button');
reentrantClose.classList.add('rune-launcher-close-btn');
reentrantPanel.appendChild(reentrantClose);
body.appendChild(reentrantPanel);
const reentrantPicker = register(new FakeElement('rune-picker-overlay'));
reentrantPicker.classList.add('hidden');
const replacementModal = new FakeElement('replacement-modal', 'button');
body.appendChild(replacementModal);
const staleLauncherToken = { owner: 'stale-launcher' };
const replacementLauncherToken = { owner: 'replacement-launcher' };
let releaseObservedClearedToken = false;
let forcedInterruptOptions = null;
const reentrantLauncherGame = attachMethods({
    phase: 'gathering',
    _runeLauncherPauseToken: staleLauncherToken,
    _runeLauncherReturnFocus: staleLauncherOpener,
    _runeLauncherReturnPhase: 'gathering',
    sys_releasePauseLease(token) {
        releaseObservedClearedToken = token === staleLauncherToken
            && this._runeLauncherPauseToken == null;
        this._runeLauncherPauseToken = replacementLauncherToken;
        reentrantPanel.style.display = 'flex';
        replacementModal.focus();
        return true;
    },
}, rune_launcher_system);
reentrantLauncherGame.ui_handlePotionAlchemyInterrupt = (context, options) => {
    forcedInterruptOptions = { context, ...options };
    return true;
};
reentrantLauncherGame.ui_closeRuneLauncher({
    force: true,
    restoreFocus: false,
    interruptContext: 'terminal:gameover',
});
check(releaseObservedClearedToken, 'launcher clears its local pause token before releasing the shared lease');
check(reentrantLauncherGame._runeLauncherPauseToken === replacementLauncherToken, 'synchronous lease continuation keeps its replacement launcher token');
check(document.activeElement === replacementModal && document.activeElement !== staleLauncherOpener, 'closing launcher never steals focus from a synchronously opened modal');
check(forcedInterruptOptions?.context === 'terminal:gameover' && forcedInterruptOptions?.confirm === false, 'terminal launcher cleanup force-aborts an unfinished potion draft without a veto dialog');

// PC uses a persistent non-modal region: opening it must not create a pause lease or steal focus.
resetDom();
body.classList.add('pc-mode');
window.innerWidth = 1280;
const pcOpener = new FakeElement('pc-launcher-opener', 'button');
body.appendChild(pcOpener);
pcOpener.focus();
const pcPanel = register(new FakeElement('phase-rune-launcher'));
pcPanel.style.display = 'flex';
const pcCloseButton = new FakeElement('pc-launcher-close', 'button');
pcCloseButton.classList.add('rune-launcher-close-btn');
pcPanel.appendChild(pcCloseButton);
body.appendChild(pcPanel);
const pcPickerOverlay = register(new FakeElement('rune-picker-overlay'));
pcPickerOverlay.classList.add('hidden');
const pcAcquired = [];
const pcReleased = [];
const pcLauncherGame = attachMethods({
    phase: 'gathering',
    saveData: {},
    sys_acquirePauseLease(ownerId) { pcAcquired.push(ownerId); return { ownerId }; },
    sys_releasePauseLease(token) { pcReleased.push(token); },
}, rune_launcher_system);
Object.assign(pcLauncherGame, {
    ui_switchRuneTab() {},
    _ui_updateLauncherShardCount() {},
    ui_updatePotionAlchemyPanel() {},
    ui_initRuneGrid() {},
    ui_updateRuneGrid() {},
    _ui_hideRunewordBubble() {},
    ui_handlePotionAlchemyInterrupt() { return true; },
});
pcLauncherGame.ui_openRuneLauncher();
check(pcAcquired.length === 0 && pcReleased.length === 0, 'PC persistent launcher does not acquire or release a pause lease');
check(pcPanel.getAttribute('role') === 'region' && pcPanel.getAttribute('aria-modal') == null, 'PC persistent launcher is a named non-modal region');
check(document.activeElement === pcOpener, 'PC persistent launcher does not focus its CSS-hidden close control');
window.innerWidth = 390;
window.dispatch('resize');
check(pcPanel.style.display === 'none' && pcPanel.getAttribute('aria-hidden') === 'true' && pcAcquired.length === 0, 'PC-to-mobile transition closes the persistent region until an explicit modal open');
body.classList.remove('pc-mode');

// A mobile modal that becomes the PC sidebar relinquishes only its own lease immediately.
resetDom();
const resizeOpener = new FakeElement('resize-launcher-opener', 'button');
body.appendChild(resizeOpener);
resizeOpener.focus();
const resizePanel = register(new FakeElement('phase-rune-launcher'));
resizePanel.style.display = 'none';
const resizeCloseButton = new FakeElement('resize-launcher-close', 'button');
resizeCloseButton.classList.add('rune-launcher-close-btn');
resizePanel.appendChild(resizeCloseButton);
body.appendChild(resizePanel);
const resizePickerOverlay = register(new FakeElement('rune-picker-overlay'));
resizePickerOverlay.classList.add('hidden');
const resizeToken = { owner: 'rune_launcher' };
const resizeReleased = [];
const resizeLauncherGame = attachMethods({
    phase: 'gathering',
    saveData: {},
    sys_acquirePauseLease() { return resizeToken; },
    sys_releasePauseLease(token) { resizeReleased.push(token); },
}, rune_launcher_system);
Object.assign(resizeLauncherGame, {
    ui_switchRuneTab() {},
    _ui_updateLauncherShardCount() {},
    ui_updatePotionAlchemyPanel() {},
    ui_initRuneGrid() {},
    ui_updateRuneGrid() {},
    _ui_hideRunewordBubble() {},
    ui_handlePotionAlchemyInterrupt() { return true; },
});
resizeLauncherGame.ui_openRuneLauncher();
window.innerWidth = 1280;
window.dispatch('resize');
check(resizeReleased.length === 1 && resizeReleased[0] === resizeToken && resizeLauncherGame._runeLauncherPauseToken == null, 'mobile-to-PC transition releases the launcher opaque token exactly once');
check(resizePanel.getAttribute('role') === 'region' && resizePanel.getAttribute('aria-modal') == null && document.activeElement === resizeOpener, 'mobile-to-PC transition ends modal semantics and restores the opener');

// Codex state derives activation from the current grid, ignoring a stale active-id cache.
resetDom();
const codexList = register(new FakeElement('rune-codex-list'));
register(new FakeElement('rune-codex-discovered-count'));
register(new FakeElement('rune-codex-total-count'));
const codexGame = attachMethods({
    saveData: {
        discoveredRunewords: ['runeword_meltdown', 'runeword_absolute_zero', 'runeword_thunderstorm'],
    },
    runeGrid: [
        { id: 'rune_pyro_1', level: 1 }, null, null,
        null, { id: 'rune_pyro_2', level: 1 }, null,
        null, null, { id: 'rune_pyro_1', level: 1 },
    ],
    runeInventory: [
        { id: 'rune_cryo_1', level: 1 },
        { id: 'rune_cryo_2', level: 1 },
        { id: 'rune_cryo_1', level: 1 },
    ],
    _activeRunewordIds: new Set(['runeword_thunderstorm']),
    _ui_renderCodexFilterBar() {},
    _ui_calcRunewordDynamicDesc() { return '动态说明'; },
}, rune_launcher_system);
codexGame.ui_renderRuneCodex();
const cardById = id => codexList.children.find(card => card.dataset.runewordId === id);
check(cardById('runeword_meltdown')?.dataset.codexState === 'active', 'codex marks the current grid parse as active even when the cache is stale');
check(cardById('runeword_absolute_zero')?.dataset.codexState === 'activatable', 'codex marks a discovered formula with enough materials as activatable');
check(cardById('runeword_thunderstorm')?.dataset.codexState === 'insufficient', 'codex marks a discovered formula with missing materials as insufficient');
check(codexList.children.some(card => card.dataset.codexState === 'undiscovered'), 'codex keeps undiscovered entries distinct');
check(!codexList.children.some(card => card.innerHTML.replace(/<[^>]+>/g, ' ').includes('runeword_')), 'codex visible copy does not leak internal runeword ids');

// Level preview displays parsed equipment, leaves the real grid intact, and hides undiscovered entries.
resetDom();
const focusedId = 'runeword_focused_fire';
const focusedGrid = Array(9).fill('rune_cryo_1');
focusedGrid[4] = 'rune_pierce_1';
const focused = attachMethods({
    runeGrid: focusedGrid,
    runeInventory: [],
    saveData: { discoveredRunewords: [focusedId, 'runeword_meltdown'] },
}, rune_launcher_system);
const focusedCodex = register(new FakeElement('rune-codex-list'));
const getCard = id => focusedCodex.children.find(card => card.dataset.runewordId === id);
const hasLv4 = copy => copy.includes('50% 暴击率') && copy.includes('350% 伤害');
const hasLv1 = copy => copy.includes('20% 暴击率') && copy.includes('200% 伤害');
const codexTabs = copy => [...copy.matchAll(/data-level="(\d+)"\s+aria-pressed="(true|false)"/g)];
focused.ui_renderRuneCodex();
const focusedCard = getCard(focusedId);
const tabs = codexTabs(focusedCard.innerHTML);
check(tabs.map(match => match[1]).join(',') === '1,2,3,4' && tabs.filter(match => match[2] === 'true').map(match => match[1]).join(',') === '4'
    && hasLv4(focusedCard.innerHTML) && focusedCard.innerHTML.includes('Lv.1 基础效果'),
'active codex card renders all four formal levels, actual Lv.4 stats and labelled Lv.1 copy');
check(codexTabs(getCard('runeword_meltdown').innerHTML).filter(match => match[2] === 'true').map(match => match[1]).join(',') === '1'
    && focusedCodex.children.filter(card => card.dataset.codexState === 'undiscovered').every(card => !card.innerHTML.includes('data-level=')),
'discovered inactive codex card defaults to Lv.1 while undiscovered cards hide preview buttons');

const dynamic = register(new FakeElement('codex-desc-' + focusedId));
const tabElements = tabs.map(([, level, selected]) => {
    const tab = new FakeElement('', 'button');
    tab.dataset.level = level;
    tab.setAttribute('aria-pressed', selected);
    return tab;
});
const savedQueryAll = document.querySelectorAll;
document.querySelectorAll = () => tabElements;
focused.ui_switchRunewordCodexLevel(focusedId, 1);
check(hasLv1(dynamic.textContent) && tabElements.filter(btn => btn.getAttribute('aria-pressed') === 'true').map(btn => btn.dataset.level).join(',') === '1',
'codex switching to Lv.1 updates only one pressed tab and the dynamic effect');
focused.ui_switchRunewordCodexLevel(focusedId, 4);
check(hasLv4(dynamic.textContent) && tabElements.filter(btn => btn.getAttribute('aria-pressed') === 'true').map(btn => btn.dataset.level).join(',') === '4',
'codex switching back to Lv.4 restores the formal stats and one selected tab');
document.querySelectorAll = savedQueryAll;

const detailOverlay = register(new FakeElement('runeword-detail-overlay'));
const savedCreate = document.createElement;
const currentDetail = () => detailOverlay.children[0];
let detailBtns;
document.createElement = tag => {
    const node = savedCreate(tag);
    node.querySelector = () => new FakeElement('runeword-detail-close', 'button');
    node.querySelectorAll = () => {
        detailBtns = [...node.innerHTML.matchAll(/data-lv="(\d+)" aria-pressed="(true|false)"/g)].map(([, level, selected]) => ({
            dataset: { lv: level },
            selected,
        }));
        return detailBtns;
    };
    return node;
};
const selectedDetail = () => detailBtns.filter(btn => btn.selected === 'true').map(btn => btn.dataset.lv).join(',');
focused.ui_showRunewordDetail(focusedId);
check(detailBtns.map(btn => btn.dataset.lv).join(',') === '1,2,3,4' && selectedDetail() === '4'
    && hasLv4(currentDetail().innerHTML) && currentDetail().innerHTML.includes('Lv.1 基础效果'),
'detail opens with the real grid level, four selectable levels and a distinct base description');
detailBtns[0]?.onclick();
check(selectedDetail() === '1' && hasLv1(currentDetail().innerHTML), 'detail button switches to the Lv.1 preview');
detailBtns[3]?.onclick();
check(selectedDetail() === '4' && hasLv4(currentDetail().innerHTML), 'detail button switches back to the Lv.4 preview');
check(focused.runeGrid.join(',') === ['rune_cryo_1','rune_cryo_1','rune_cryo_1','rune_cryo_1','rune_pierce_1','rune_cryo_1','rune_cryo_1','rune_cryo_1','rune_cryo_1'].join(','),
'preview interactions leave the original loadout intact');
document.createElement = savedCreate;

const potionCurrent = register(new FakeElement('potion-current-card'));
const potionNotes = register(new FakeElement('potion-alchemy-notes'));
focused.preparedPotionSpell = { potionId: 'potion_frost_seal', charges: 3, maxCharges: 3 };
focused.knownPotionSpellIds = ['potion_frost_seal'];
focused._ui_renderPotionCurrent();
focused._ui_renderAlchemyNotes();
const frostSealCopy = '药瓶对全场敌人造成少量冰伤并使其降温。温度够低的敌人可能冻结，跳过行动。';
check([potionCurrent, potionNotes].every(node => node.innerHTML.includes(frostSealCopy) && !node.innerHTML.includes('冻结全场并造成少量冰属性伤害。')),
'frost-seal current card and notes show the same conditional description');

const arrangeToast = register(new FakeElement('toast'));
focused.runeGrid = Array(9).fill(null);
focused._ui_commitRuneLoadoutChange = commit => commit();
focused.runeInventory = ['rune_cryo_1', 'rune_pierce_1', 'rune_cryo_1'];
focused.ui_autoArrangeRunes();
check(arrangeToast.dataset.placement === 'rune-arrange' && arrangeToast.innerText === '已排布，激活 1 种词条',
'positive arrange feedback uses its dedicated placement');
focused.runeGrid = Array(9).fill(null);
focused.runeInventory = ['rune_cryo_1'];
focused.ui_autoArrangeRunes();
check(arrangeToast.dataset.placement === 'rune-arrange' && arrangeToast.innerText === '已排布，当前组合未激活词条',
'zero-word arrange feedback replaces the positive message with the same placement');
focused.ui_autoArrangeRunes();
check(arrangeToast.dataset.placement === 'rune-arrange' && arrangeToast.innerText === '库存中没有符文' && timers.size === 1,
'empty inventory replaces the earlier arrangement message and timer');
flushTimers();
check(!arrangeToast.classList.contains('toast-visible'), 'arrange feedback still dismisses through the existing timer');
const { showToast: showExistingToast } = await import('../src/utils/math_utils.js');
showExistingToast('其他操作');
check(arrangeToast.dataset.placement === '' && arrangeToast.innerText === '其他操作',
'other operations clear the arrange placement on the shared toast node');
const page = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
check(/body:not\(\.pc-mode\) #toast\.toast-visible\[data-placement="rune-arrange"\]\s*\{\s*z-index:\s*301;\s*\}/.test(page)
    && /#toast\s*\{[^}]*pointer-events:\s*none;[^}]*z-index:\s*200;/.test(page),
'only visible mobile arrangement feedback raises its layer and the general toast keeps its input behavior');
check(focusedCard.classList.contains('rune-codex-card') && getCard('runeword_meltdown').classList.contains('rune-codex-card')
    && focusedCodex.children.filter(card => card.dataset.codexState === 'undiscovered').every(card => !card.classList.contains('rune-codex-card'))
    && /#rune-codex-list \.rune-codex-card \{ flex-direction: column; align-items: stretch; \}/.test(page)
    && /#rune-codex-list \.rune-codex-card \.rune-codex-levels \{ flex-wrap: wrap; \}/.test(page)
    && /#rune-codex-list \.rune-codex-card \.codex-lv-tab \{ flex: 0 0 auto; white-space: nowrap; \}/.test(page),
'only discovered codex cards opt into stacked text and a wrapping level group');

// Stable alchemy renders and executes two real actions while preserving the black-box preview.
resetDom();
register(new FakeElement('toast'));
const potionPreview = register(new FakeElement('potion-preview-card'));
const potionActions = new FakeElement('potion-actions');
const potionConfirm = register(new FakeElement('potion-confirm-btn', 'button'));
potionActions.appendChild(potionConfirm);
body.appendChild(potionPreview);
body.appendChild(potionActions);
const potionInventory = register(new FakeElement('potion-rune-inventory'));
const nextPotionRune = new FakeElement('next-potion-rune', 'button');
potionInventory.appendChild(nextPotionRune);
body.appendChild(potionInventory);
const stableDraft = {
    root: { id: 'secret-root-id' },
    consumedRunes: [{ id: 'rune_cryo_1' }, { id: 'rune_cryo_2' }, { id: 'rune_cryo_1' }],
    pendingRunes: [],
    state: 'form_ready',
};
const potionGame = attachMethods({ preparedPotionSpell: null, runeInventory: [] }, rune_launcher_system);
let potionDraftReset = false;
let potionSaveCount = 0;
Object.assign(potionGame, {
    _ui_isPotionAlchemyUnlocked() { return true; },
    _ui_getPotionDraftRunes() { return []; },
    _ui_getPotionAlchemyDraft() { return stableDraft; },
    _ui_buildPotionResultFromSpellTree() {
        return {
            success: true,
            nodeCount: 1,
            potion: { id: 'secret-potion-id', name: '秘密药剂' },
            potionId: 'secret-potion-id',
            spellContentId: 'secret-spell-content-id',
            spellType: 'secret-beam-type',
            charges: 99,
            maxCharges: 99,
            quality: 1,
            sourceRunes: ['rune_cryo_1', 'rune_cryo_2', 'rune_cryo_1'],
            levelSum: 3,
            effect: { damage: 9999 },
            form: { formId: 'bottle', nestingMode: 'shatter', slotType: null },
            spellTree: { root: stableDraft.root },
        };
    },
    _ui_countPotionSpellNodes() { return 1; },
    _ui_renderPotionFormControls() {},
    _ui_renderPotionDraftRunes() {},
    _ui_resetPotionAlchemyDraft() { potionDraftReset = true; },
    _ui_updateRuneInventoryDisplay() {},
    ui_updateRuneGrid() {},
    ui_updatePotionAlchemyPanel() {},
    _ui_showPotionActionResult(message, type) { this.lastPotionAction = { message, type }; },
    sys_saveRunState() { potionSaveCount += 1; return true; },
});
potionGame._ui_updatePotionAlchemyPreview();
const potionContinue = potionActions.children.find(child => child.id === 'potion-continue-btn');
check(!potionConfirm.disabled && potionConfirm.textContent === '手动接触封装' && potionContinue && !potionContinue.disabled && !potionContinue.classList.contains('hidden'), 'stable potion node renders enabled seal and continue CTAs');
const blackBoxCopy = potionPreview.innerHTML;
check(['secret-root-id', 'secret-potion-id', 'secret-spell-content-id', 'secret-beam-type', '99', '9999'].every(secret => !blackBoxCopy.includes(secret)), 'stable potion preview hides identity, type, charges, and effect values at runtime');
const stableDraftBeforeContinue = JSON.stringify(stableDraft);
potionContinue.dispatch('click');
check(document.activeElement === nextPotionRune && nextPotionRune.scrolledIntoView, 'continue-feeding CTA executes by moving focus to the next available rune');
check(JSON.stringify(stableDraft) === stableDraftBeforeContinue, 'continue-feeding CTA does not auto-consume or mutate the stable node');
check(potionGame.preparedPotionSpell == null, 'stable preview keeps potion identity unavailable before sealing');
potionGame.ui_confirmPotionAlchemy();
check(potionGame.preparedPotionSpell?.potionId === 'secret-potion-id' && potionGame.lastPotionAction?.type === 'success', 'seal action executes and reveals the prepared potion only after confirmation');
check(potionDraftReset && potionSaveCount === 1, 'successful seal resets the draft and persists run state once');
check(launcherSource.includes('局外符文碎片') && launcherSource.includes('局内碎片（仅本局）'), 'launcher copy distinguishes meta and in-run fragments');

// Settlement captures terminal values before runFragments is reset and renders the actual write.
const settlementGame = attachMethods({
    round: 6,
    runFragments: 11,
    runRuneFragmentsGained: 20,
    runKillCount: 0,
    roundDamageHistory: [],
    roundDamage: 0,
    bossDefeatedLog: [],
    ownedRelics: [],
    runeInventory: [],
    saveData: { resources: { rune_fragments: 40 }, runeFragments: 40, currency: 40 },
    meta_getResourceCount() { return this.saveData.resources.rune_fragments; },
    meta_addCurrency(amount) {
        this.saveData.resources.rune_fragments += amount;
        this.saveData.runeFragments = this.saveData.resources.rune_fragments;
        this.saveData.currency = this.saveData.resources.rune_fragments;
    },
    sys_clearRunState() {},
    ui_clearTransientOverlays() {},
    phase_switchPhase() {},
}, game_over_mixin);
settlementGame.gameover_show = function captureGameoverSnapshot(snapshot) {
    this.deliveredGameoverSnapshot = snapshot;
};
settlementGame._gameover_triggerPhase();
flushTimers();
const settlementSnapshot = settlementGame.deliveredGameoverSnapshot;
check(settlementGame.runFragments === 0 && settlementGame.saveData.resources.rune_fragments === 51, 'existing 100% settlement writes floor(11 * 1.0) = 11');
check(settlementSnapshot?.runeFragmentsGained === 20, 'settlement snapshot keeps total fragments gained this run');
check(settlementSnapshot?.runFragmentsRemaining === 11, 'settlement snapshot keeps the terminal in-run remainder');
check(settlementSnapshot?.carryOutEligible === 11, 'settlement snapshot exposes the configured carry-out amount');
check(settlementSnapshot?.settledRuneFragments === 11, 'settlement snapshot exposes the actual meta-resource write');

Object.assign(settlementGame, {
    round: 8, combatGridLeftX: 10, enemyWidth: 40,
    runDamageTotal: 73.75, runDamagePartial: true, roundDamage: 4,
    runeGrid: ['rune_cryo_1'], runeInventory: [{ id: 'rune_pierce_1', level: 2 }],
});
const breachSnapshot = settlementGame._gameover_collectSnapshot(7, { type: 'elite', pos: { x: 234 } });
check(breachSnapshot.totalDamage === 73.75 && breachSnapshot.damagePartial
    && settlementGame._gameover_renderHeader(breachSnapshot).includes('第 7 回合，从左数第 6 列的精英魔像'),
    'a terminal snapshot preserves the real breach, column, round and cumulative damage');
check(breachSnapshot.runesGained.map(r => [r.id, r.level, r.location].join('/')).join(',') ===
    'rune_cryo_1/1/已装备,rune_pierce_1/2/背包', 'settlement includes equipped and stored runes in both save formats');
settlementGame._isTutorialRunCleared = true;
const victory = settlementGame._gameover_collectSnapshot(5);
check(victory.totalRounds === 5 && settlementGame._gameover_renderRoundTimeline(victory).includes('通关回合')
    && !settlementGame._gameover_renderRoundTimeline(victory).includes('失守回合'),
    'the tutorial victory marks its fifth round as won');
const finalBossRound = { ...victory, bossLog: [{ round: 5, bossId: 'viridis' }] };
check(settlementGame._gameover_renderRoundTimeline(finalBossRound).includes('aria-label="第 5 回合 · 通关回合"'),
    'a boss defeated in the final round keeps both its icon and its outcome marker');

settlementGame._isTutorialRunCleared = false;
const boss = { type: 'boss', bossType: 'tesla', pos: { x: 155, y: 300 }, active: true };
Object.assign(settlementGame, {
    enemies: [boss], defeatLineY: 290, boardTilt: { current: { y: 0 } }, playerShield: 0,
    runeInventory: [], runeLootItems: [{ active: true, runeId: 'rune_pierce_2' }],
    roundDamageHistory: [null, { shots: [null, { byAttr: { cryo: { main: 13 } } }] }],
    input_findBreachingEnemy: game_system.input_findBreachingEnemy,
    _triggerPityDrop: game_system._triggerPityDrop,
});
check(settlementGame.input_findBreachingEnemy() === boss && !settlementGame.runeInventory.length,
    'checking a crossing alone cannot award a rune');
settlementGame._gameover_triggerPhase(8, boss);
flushTimers();
const bossLoss = settlementGame.deliveredGameoverSnapshot;
check(bossLoss.pityRuneName && bossLoss.runesGained.some(r => r.name === bossLoss.pityRuneName && r.location === '背包')
    && settlementGame._gameover_renderHeader(bossLoss).includes(bossLoss.pityRuneName), 'the boss compensation names the rune actually received');
settlementGame._triggerPityDrop(boss);
check(settlementGame.runeInventory.length === 1 && settlementGame.runeLootItems[0].active,
    'a terminal boss grants one rune, preserving unrelated uncollected loot');

const settlementWrites = [];
const ratioLockGame = attachMethods({
    round: 6,
    runFragments: 100,
    runRuneFragmentsGained: 100,
    runKillCount: 0,
    roundDamageHistory: [],
    roundDamage: 0,
    bossDefeatedLog: [],
    ownedRelics: [],
    runeInventory: [],
    saveData: { resources: { rune_fragments: 40 }, runeFragments: 40, currency: 40 },
    meta_getResourceCount() { return this.saveData.resources.rune_fragments; },
    meta_addCurrency(amount) {
        settlementWrites.push(amount);
        this.saveData.resources.rune_fragments += amount;
        this.saveData.runeFragments = this.saveData.resources.rune_fragments;
        this.saveData.currency = this.saveData.resources.rune_fragments;
    },
    sys_clearRunState() {},
    ui_clearTransientOverlays() {},
    phase_switchPhase() {},
}, game_over_mixin);
ratioLockGame.gameover_show = function captureRatioLockSnapshot(snapshot) {
    this.deliveredGameoverSnapshot = snapshot;
};
ratioLockGame._gameover_triggerPhase();
flushTimers();
const ratioLockSnapshot = ratioLockGame.deliveredGameoverSnapshot;
check(CONFIG.gameplay.runShopEndOfRunFragmentSettle === 1.0, 'end-of-run carry-out ratio remains exactly 100%');
check(settlementWrites.length === 1 && settlementWrites[0] === 100, 'settlement writes floor(100 * 1.0) exactly once through meta_addCurrency');
check(ratioLockSnapshot?.carryOutEligible === 100 && ratioLockSnapshot?.settledRuneFragments === 100, 'settlement snapshot records both eligible and actual 100-fragment write');
check(ratioLockSnapshot?.metaRuneFragmentsAfter === 140 && ratioLockGame.saveData.resources.rune_fragments === 140, 'settlement snapshot and saved meta balance agree after the unified write');

// A gameover callback captured by the old run must remain stale even if a fake
// clock forces the cancelled native callback to execute after a new run starts.
timers.clear();
const staleGameover = attachMethods(attachMethods({
    phase: 'combat',
    round: 3,
    runFragments: 0,
    runRuneFragmentsGained: 0,
    saveData: { resources: { rune_fragments: 0 }, runeFragments: 0, currency: 0 },
    meta_getResourceCount() { return 0; },
    meta_addCurrency() {},
    ui_clearTransientOverlays() {},
    phase_switchPhase(phase) { this.phase = phase; },
}, game_system), game_over_mixin);
staleGameover._gameover_collectSnapshot = () => ({ runFragmentsRemaining: 0 });
staleGameover.sys_clearRunState = function clearWithoutStorage() {
    this.sys_invalidateRunLifecycle('clear_run_state');
};
let staleGameoverShows = 0;
staleGameover.gameover_show = () => { staleGameoverShows += 1; };
staleGameover._gameover_triggerPhase();
const forcedStaleGameoverCallbacks = [...timers.values()];
check(forcedStaleGameoverCallbacks.length === 1, 'gameover transition is registered through the lifecycle scheduler');
staleGameover.sys_invalidateRunLifecycle('new_run_started');
staleGameover.phase = 'gathering';
forcedStaleGameoverCallbacks.forEach(callback => callback());
check(staleGameover.phase === 'gathering' && staleGameoverShows === 0, 'forced stale gameover callback cannot overwrite a new run');
check(!/\bsetTimeout\s*\(/.test(gameoverSource), 'gameover transition contains no unguarded native timeout');

const harvestHtml = game_over_mixin._gameover_renderHarvest.call(settlementGame, settlementSnapshot || {
    runeFragmentsGained: 20,
    runFragmentsRemaining: 0,
    carryOutRatio: 1.0,
    carryOutEligible: 0,
    settledRuneFragments: 0,
    runesGained: [],
});
check(['本局获得', '结算前剩余', '100% 可带出', '局外符文碎片'].every(label => harvestHtml.includes(label)), 'game-over harvest distinguishes all four settlement values');
check(harvestHtml.includes('局内碎片') && harvestHtml.includes('局外符文碎片'), 'game-over harvest names in-run and meta fragments separately');
check(gameoverSource.includes('Math.floor(leftover * ratio)'), 'settlement formula remains the existing floor(leftover * ratio) contract');

const confirmedHarvest = game_over_mixin._gameover_renderHarvest({
    elementRuneSettlement: {
        fragmentsCredited: 7,
        fragmentBalanceAfter: 12,
        credited: [
            { resourceId: 'rune_pyro', count: 1 },
            { resourceId: 'rune_cryo', count: 1 },
            { resourceId: 'rune_pierce', count: 0 },
        ],
    },
});
check(confirmedHarvest.includes('火焰符文 +1') && confirmedHarvest.includes('冰霜符文 +1')
    && !confirmedHarvest.includes('穿透符文'), 'harvest shows only positive element credits from the receipt');
check(confirmedHarvest.includes('+7</span>') && confirmedHarvest.includes('结算后持有 12'),
    'harvest shows the actual fragment credit and post-credit balance from the receipt');
const zeroHarvest = game_over_mixin._gameover_renderHarvest({
    elementRuneSettlement: { fragmentsCredited: 0, credited: [] },
});
check(zeroHarvest.includes('到账 0 份') && zeroHarvest.includes('+0</span>'),
    'harvest shows zero only when the receipt confirms it');
const legacyHarvest = game_over_mixin._gameover_renderHarvest({ settledRuneFragments: 7 });
check(legacyHarvest.includes('缺少元素材料到账记录') && legacyHarvest.includes('缺少记录')
    && !legacyHarvest.includes('+7</span>'), 'a legacy snapshot without a receipt cannot report confirmed credits');

const pendingSnapshot = { elementRuneSettlement: null };
const pendingHarvest = game_over_mixin._gameover_renderHarvest(pendingSnapshot);
check(pendingHarvest.includes('待结算') && !pendingHarvest.includes('已结算')
    && !pendingHarvest.includes('实际到账') && !pendingHarvest.includes('缺少记录'),
    'a failed write is distinct from success, zero, and a missing historical receipt');
const pendingActions = game_over_mixin._gameover_renderButtons(pendingSnapshot);
check(pendingActions.includes('重试结算') && !pendingActions.includes('再来一局')
    && !pendingActions.includes('返回首页') && !pendingActions.includes('前往商店'),
    'a pending report offers retry and protects the current run from leaving');

const total = passed + failed;
console.log(`Result: ${passed}/${total} passed`);
if (failed > 0) {
    console.log('Failures:');
    failures.forEach(item => console.log(`  - ${item}`));
    process.exit(1);
}

if (process.argv.includes('--serve-browser')) {
    const portArg = process.argv[process.argv.indexOf('--serve-browser') + 1];
    const port = Number(portArg) || 3004;
    const harnessHtml = `<!doctype html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Launcher Settlement UX Browser Harness</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="/src/styles/bitmap_ui.css">
    <style>
        html, body { min-height: 100%; margin: 0; background: #020617; color: #e2e8f0; }
        #phase-gameover { display: block; min-height: 100vh; overflow-y: auto; }
        #gameover-content { max-width: 420px; margin: 0 auto; }
    </style>
</head>
<body>
    <section id="browser-touch-fixture" hidden>
        <button id="rune-cell-0" aria-label="符文配置格 1"></button>
        <div id="rune-picker-overlay" class="hidden">
            <div id="rune-picker-list"></div>
            <div id="rune-picker-detail"></div>
            <div id="runeword-preview-tooltip" class="hidden">
                <div id="runeword-preview-content"></div>
            </div>
        </div>
    </section>
    <main id="phase-gameover" aria-label="终局结算">
        <div id="gameover-content"></div>
    </main>
    <script type="module">
        import { game_over_mixin } from '/src/ui/game_over.js';
        import { rune_launcher_system } from '/src/ui/rune_launcher.js';
        const touchGame = Object.assign({
            runeInventory: [{ id: 'rune_pyro_1', level: 1 }],
            runeGrid: Array(9).fill(null),
            ui_updateRuneGrid() {},
        }, rune_launcher_system);
        touchGame.ui_openRunePicker(0);
        const touchOption = document.querySelector('#rune-picker-list button');
        const dispatchTouch = type => {
            const event = new TouchEvent(type, { bubbles: true, cancelable: true });
            touchOption.dispatchEvent(event);
            return event.constructor.name;
        };
        const touchCtor = dispatchTouch('touchstart');
        await new Promise(resolve => setTimeout(resolve, 560));
        dispatchTouch('touchend');
        document.body.dataset.touchLongPress = touchGame.runeGrid[0] == null && touchGame.runeInventory.length === 1 ? 'pass' : 'fail';
        dispatchTouch('touchstart');
        dispatchTouch('touchcancel');
        dispatchTouch('touchend');
        document.body.dataset.touchCancel = touchGame.runeGrid[0] == null && touchGame.runeInventory.length === 1 ? 'pass' : 'fail';
        document.body.dataset.touchEventConstructor = touchCtor;
        const game = Object.assign({
            _isTutorialRunCleared: false,
            sys_goToShop() {},
            sys_restartGame() {},
            sys_returnToMeta() {},
        }, game_over_mixin);
        window.game = game;
        game.gameover_show({
            totalRounds: 5,
            bossLog: [{ bossId: 'ignis', bossName: '炎核', round: 5, isBigBoss: false }],
            totalDamage: 1280,
            killCount: 18,
            relics: [],
            runeFragmentsGained: 20,
            runFragmentsRemaining: 11,
            carryOutRatio: 0.3,
            carryOutEligible: 3,
            settledRuneFragments: 3,
            metaRuneFragmentsAfter: 43,
            runesGained: [],
        });
        document.body.dataset.browserHarnessReady = 'true';
    </script>
</body>
</html>`;
    const mimeByExt = {
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
    };
    const server = http.createServer((request, response) => {
        const pathname = decodeURIComponent(new URL(request.url, `http://127.0.0.1:${port}`).pathname);
        if (pathname === '/' || pathname === '/__launcher_settlement_harness__') {
            response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            response.end(harnessHtml);
            return;
        }
        const resolved = path.resolve(repoRoot, pathname.replace(/^\/+/, ''));
        if (!resolved.startsWith(`${repoRoot}${path.sep}`) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
            response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            response.end('Not found');
            return;
        }
        response.writeHead(200, { 'Content-Type': mimeByExt[path.extname(resolved).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(resolved).pipe(response);
    });
    server.listen(port, '127.0.0.1', () => {
        console.log(`Browser harness: http://127.0.0.1:${port}/__launcher_settlement_harness__`);
    });
}
