/**
 * REQ-20260717-first-run-tutorial T1 contract tests.
 *
 * Covers the tutorial-owned lifecycle only. The production phase/resolver
 * implementation is locked separately by validate_phase_contracts.mjs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { eventBus, EVENT_TYPES } from '../src/event_bus.js';
import { tutorial_system } from '../src/tutorial_system.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tutorialSource = fs.readFileSync(path.join(repoRoot, 'src/tutorial_system.js'), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, label) {
    if (condition) {
        passed += 1;
        console.log(`  ✓ ${label}`);
        return;
    }
    failed += 1;
    failures.push(label);
    console.log(`  ✗ ${label}`);
}

function createTutorialGame(overrides = {}) {
    const game = {
        phase: 'meta',
        saveData: { tutorialCompleted: false },
        saveCalls: 0,
        removedDom: 0,
        sys_saveData() { this.saveCalls += 1; },
        sys_clearRunState() {},
        phase_switchPhase(nextPhase) { this.phase = nextPhase; },
    };

    for (const [key, value] of Object.entries(tutorial_system)) {
        if (typeof value === 'function') game[key] = value.bind(game);
        else if (Array.isArray(value)) game[key] = [...value];
        else game[key] = value;
    }

    game._tutorial_createDOM = () => {};
    game._tutorial_removeDOM = () => { game.removedDom += 1; };
    Object.assign(game, overrides);
    return game;
}

function withFakeSchedulers(run) {
    const original = {
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
        requestAnimationFrame: globalThis.requestAnimationFrame,
        cancelAnimationFrame: globalThis.cancelAnimationFrame,
    };
    let nextId = 1;
    const tasks = new Map();
    const schedule = (callback) => {
        const id = nextId++;
        tasks.set(id, callback);
        return id;
    };
    const cancel = id => tasks.delete(id);

    globalThis.setTimeout = schedule;
    globalThis.clearTimeout = cancel;
    globalThis.requestAnimationFrame = schedule;
    globalThis.cancelAnimationFrame = cancel;

    const controls = {
        pending: () => tasks.size,
        runAll() {
            while (tasks.size > 0) {
                const batch = [...tasks.entries()];
                tasks.clear();
                batch.forEach(([, callback]) => callback());
            }
        },
    };

    try {
        run(controls);
    } finally {
        globalThis.setTimeout = original.setTimeout;
        globalThis.clearTimeout = original.clearTimeout;
        if (original.requestAnimationFrame === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = original.requestAnimationFrame;
        if (original.cancelAnimationFrame === undefined) delete globalThis.cancelAnimationFrame;
        else globalThis.cancelAnimationFrame = original.cancelAnimationFrame;
    }
}

function getStepBlock(id) {
    const marker = `id: '${id}'`;
    const start = tutorialSource.indexOf(marker);
    if (start < 0) return '';
    const next = tutorialSource.indexOf("\n    {\n        id: '", start + marker.length);
    return tutorialSource.slice(start, next < 0 ? tutorialSource.length : next);
}

console.log('===================================================');
console.log('  First-run tutorial flow contract validation');
console.log('===================================================');

const stepIds = [...tutorialSource.matchAll(/^\s{8}id:\s*'([^']+)'/gm)].map(match => match[1]);
check(
    JSON.stringify(stepIds) === JSON.stringify([
        'welcome',
        'start_run',
        'relic_selection',
        'gathering_intro',
        'combat_intro',
    ]),
    'tutorial steps match the real relic -> marble_pack -> gathering -> combat flow'
);

const relicStep = getStepBlock('relic_selection');
const startRunStep = getStepBlock('start_run');
const welcomeStep = getStepBlock('welcome');
check([welcomeStep, startRunStep].every(step => step.includes('homeHint: true') && step.includes('noOverlay: true')),
    'both home steps use the inline card without a mask or highlight');
check(startRunStep.includes('开始炼成') && !/上方高亮|开始练成/.test(startRunStep), 'start-run copy uses the real button label without a fixed direction');
check(/phase:\s*null/.test(relicStep), 'relic overlay does not invent a non-existent relic phase');
check(/data\.to\s*===\s*['"]gathering['"]/.test(relicStep), 'relic step waits for the real gathering transition');
check(!/data\.to\s*===\s*['"]selection['"]/.test(relicStep), 'relic step never waits for ordinary selection');
check(/coarsePointer/.test(relicStep) && /再次/.test(relicStep) && /单击/.test(relicStep), 'relic copy distinguishes coarse-pointer confirmation from desktop single click');

const gatheringStep = getStepBlock('gathering_intro');
check(gatheringStep.includes('落点') && gatheringStep.includes('投下 3 枚'), 'the grinding lesson names the aim and launch controls separately');
check(!tutorialSource.includes('guideH = rect.height *') && !tutorialSource.includes('this._tutorial_createLaunchGuide()'), 'the lesson leaves the interactive pinboard and its buttons exposed');
check(!/setTimeout\s*\(\s*\(\)\s*=>\s*this\.tutorial_start\(\)\s*,\s*800\s*\)/.test(tutorialSource), 'uncancellable fixed 800ms startup is removed');

const completionWrites = tutorialSource.match(/tutorialCompleted\s*=\s*true/g) || [];
check(completionWrites.length === 1, 'tutorial completion has one persisted write owner');
check(/tutorial_complete\s*\([^)]*\)\s*\{[\s\S]{0,500}tutorialCompleted\s*=\s*true/.test(tutorialSource), 'the persisted completion write belongs to tutorial_complete');
check(!/tutorial_end\s*\(\s*(?:true|false)\s*\)/.test(tutorialSource), 'tutorial_end is teardown-only and has no boolean completion call sites');

{
    const before = eventBus.listenerCount(EVENT_TYPES.UI_AMMO_FIRED);
    const game = createTutorialGame({ phase: 'combat', _tutorialActive: true, _isTutorialRun: true });
    const originalDocument = globalThis.document;
    try {
        globalThis.document = { getElementById: () => null };
        game._tutorial_showStep(stepIds.indexOf('combat_intro'));
        check(game._tutorialActive && !game.saveData.tutorialCompleted, 'the shot lesson stays active until actual fire');
        eventBus.emit(EVENT_TYPES.UI_AMMO_FIRED, {});
        check(!game._tutorialActive && game.removedDom === 1 && game.saveData.tutorialCompleted,
            'the firing event removes the lesson immediately and persists completion');
        eventBus.emit(EVENT_TYPES.UI_AMMO_FIRED, {});
        check(game.saveCalls === 1 && game._isTutorialRun && eventBus.listenerCount(EVENT_TYPES.UI_AMMO_FIRED) === before,
            'later shots do not save twice and the five-round tutorial expedition continues');
    } finally {
        if (originalDocument === undefined) delete globalThis.document;
        else globalThis.document = originalDocument;
    }
}

withFakeSchedulers(({ pending, runAll }) => {
    const phaseListenerBaseline = eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED);
    let starts = 0;
    const game = createTutorialGame({ tutorial_start() { starts += 1; } });

    game.tutorial_checkAndStart();
    check(pending() === 1, 'initial tutorial start is scheduled exactly once');
    check(eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED) === phaseListenerBaseline + 1, 'pending start owns one phase invalidation listener');

    eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from: 'meta', to: 'gathering' });
    check(pending() === 0, 'phase invalidation cancels the pending start');
    runAll();
    check(starts === 0, 'a cancelled start cannot create a stale tutorial');
    check(eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED) === phaseListenerBaseline, 'phase invalidation listener is cleaned after cancellation');

    game.phase = 'meta';
    game.saveData.tutorialCompleted = false;
    game.tutorial_checkAndStart();
    game.tutorial_checkAndStart();
    check(pending() === 1, 'rescheduling replaces the previous pending start');
    runAll();
    check(starts === 1, 'the latest valid pending start runs once');
    check(eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED) === phaseListenerBaseline, 'successful start also cleans its phase listener');

    game.phase = 'meta';
    game.saveData.tutorialCompleted = false;
    game.tutorial_checkAndStart();
    game.tutorial_skipAll();
    check(pending() === 0, 'skip cancels a pending start');
    runAll();
    check(starts === 1, 'skip prevents the cancelled start from reviving the tutorial');
    if (typeof game._tutorial_cancelPendingStart === 'function') game._tutorial_cancelPendingStart();
});

withFakeSchedulers(({ pending, runAll }) => {
    const phaseListenerBaseline = eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED);
    let nextCalls = 0;
    const game = createTutorialGame({
        _tutorialActive: true,
        _tutorialStepIndex: 2,
        tutorial_nextStep() { nextCalls += 1; },
    });
    const step = {
        waitForEvent: EVENT_TYPES.PHASE_CHANGED,
        waitForEventFilter: data => data?.to === 'gathering',
        autoAdvance: true,
    };

    game._tutorial_registerWaitEvent(step);
    eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from: 'meta', to: 'selection' });
    check(pending() === 0 && nextCalls === 0, 'non-matching phase events do not advance the tutorial');

    eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from: 'meta', to: 'gathering' });
    check(pending() === 0 && nextCalls === 1, 'matching phase event advances synchronously without a missable delay');
    eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from: 'meta', to: 'gathering' });
    check(nextCalls === 1, 'a consumed step event cannot advance twice');
    check(eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED) === phaseListenerBaseline, 'successful auto-advance leaves no listener behind');

    game._tutorial_registerWaitEvent(step);
    game._tutorial_cleanupListeners();
    check(pending() === 0, 'step cleanup leaves no scheduled work');
    eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from: 'meta', to: 'gathering' });
    runAll();
    check(nextCalls === 1, 'cleaned listener cannot move a later tutorial session');
    check(eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED) === phaseListenerBaseline, 'step cleanup removes its EventBus listener');
});

withFakeSchedulers(({ pending, runAll }) => {
    let starts = 0;
    const game = createTutorialGame({ tutorial_start() { starts += 1; } });
    game.tutorial_restartFromHome();
    game.tutorial_restartFromHome();
    check(pending() === 1, 'restarting from home replaces its previous pending start');
    runAll();
    check(starts === 1, 'the latest home restart starts once');
    if (typeof game._tutorial_cancelPendingStart === 'function') game._tutorial_cancelPendingStart();
});

{
    const game = createTutorialGame({ _tutorialActive: true });
    check(typeof game.tutorial_complete === 'function', 'tutorial_complete is the single completion API');
    if (typeof game.tutorial_complete === 'function') {
        game.tutorial_complete('flow');
        game.tutorial_complete('duplicate');
        check(game.saveData.tutorialCompleted === true, 'completion persists the tutorial flag');
        check(game.saveCalls === 1, 'duplicate completion is persistence-idempotent');
    }

    const teardownOnly = createTutorialGame({ _tutorialActive: true });
    teardownOnly.tutorial_end();
    check(teardownOnly.saveData.tutorialCompleted === false && teardownOnly.saveCalls === 0, 'tutorial_end only tears down and does not complete');

    const skipped = createTutorialGame({ _tutorialActive: true });
    skipped.tutorial_skipAll();
    check(skipped.saveData.tutorialCompleted === true && skipped.saveCalls === 1, 'skip uses the same persisted completion owner');
}


function homeFixture() {
    function element(parentElement = null) {
        const classes = new Set();
        return {
            parentElement,
            nextElementSibling: null,
            style: {},
            classList: {
                contains: name => classes.has(name),
                toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
            },
            append(child) { child.parentElement = this; child.nextElementSibling = null; },
            before(sibling) { sibling.parentElement = this.parentElement; sibling.nextElementSibling = this; },
            remove() { this.parentElement = null; },
            focus() { document.activeElement = this; },
        };
    }
    const body = element();
    const home = element(body);
    const start = element(element(home));
    const card = element(body);
    const overlay = element(body);
    const highlight = element(body);
    const caption = element(card);
    const next = element(element(card));
    const skip = element(caption);
    const content = element(card);
    const elements = new Map([
        ['tutorial-overlay', overlay], ['tutorial-highlight', highlight], ['tutorial-card', card],
        ['tutorial-step-indicator', element(caption)], ['tutorial-next-btn', next],
        ['tutorial-skip-btn', skip], ['tutorial-content', content],
    ]);
    const doc = {
        body,
        getElementById: id => elements.get(id) || null,
        querySelector: selector => selector === '#phase-meta .meta-content > button[onclick="game.meta_startRun()"]' ? start : null,
    };
    const visible = el => {
        for (let node = el; node; node = node.parentElement) {
            if (node.style.display === 'none') return false;
            if (node === body) return true;
        }
        return false;
    };
    const game = createTutorialGame({
        _tutorialCardEl: card,
        _tutorialHighlightEl: highlight,
        _tutorialOverlayEl: overlay,
        _tutorial_positionCard() {},
        phase_switchPhase(to) {
            const from = this.phase;
            this.phase = to;
            eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from, to });
            // The production phase renderer displays only the current container.
            home.style.display = to === 'meta' ? 'flex' : 'none';
        },
    });
    game._tutorial_removeDOM = tutorial_system._tutorial_removeDOM.bind(game);
    return { doc, game, body, card, content, highlight, next, overlay, skip, start, visible };
}

for (const viewStartHint of [false, true]) {
    const { doc, game, body, card, content, highlight, next, overlay, skip, start, visible } = homeFixture();
    const priorDocument = globalThis.document;
    const phaseListeners = eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED);
    const relicListeners = eventBus.listenerCount('tutorial:relic_shown');
    const updateCard = game._tutorial_updateCard;
    let relicRenders = 0;
    game._tutorial_updateCard = (step, index) => {
        if (step.id === 'relic_selection') relicRenders += 1;
        if (step.homeHint) updateCard(step, index);
    };

    try {
        globalThis.document = doc;
        game.tutorial_start();
        check(card.nextElementSibling === start && card.classList.contains('is-home-hint') && visible(card),
            'welcome mounts before the real start button in the home content flow');
        if (viewStartHint) {
            next.onclick();
            check(doc.activeElement === start && !visible(next) && game._tutorialStepIndex === 1,
                'viewing the start hint moves focus to real start and clears the view action');
        }
        const expectedStep = viewStartHint ? 1 : 0;
        const expectedCopy = content.innerHTML;
        game._lastRelicSelectionOptions = { source: 'debug_pick_any_relic' };
        eventBus.emit('tutorial:relic_shown');
        check(game._tutorialStepIndex === expectedStep && relicRenders === 0,
            'a non-opening relic source cannot advance the home lesson');

        for (const phase of ['truth_book', 'shop', 'training']) {
            game.phase_switchPhase(phase);
            check(![card, next, skip, overlay, highlight].some(visible),
                phase + ' hides the home card, its controls, the mask and the highlight');
            game._lastRelicSelectionOptions = { source: 'run_start' };
            eventBus.emit('tutorial:relic_shown');
            check(game._tutorialStepIndex === expectedStep, phase + ' cannot advance with a stale run_start source');
            game.phase_switchPhase('meta');
            check(game._tutorialCardEl === card && card.nextElementSibling === start && visible(card)
                && game._tutorialStepIndex === expectedStep && content.innerHTML === expectedCopy,
                phase + ' return restores the same card and step');
        }

        eventBus.emit('tutorial:relic_shown');
        eventBus.emit('tutorial:relic_shown');
        check(game._tutorialStepIndex === 2 && relicRenders === 1 && card.parentElement === body
            && !card.classList.contains('is-home-hint') && visible(card),
            'opening relic advances either home step once and moves the original card to body');
        check(eventBus.listenerCount('tutorial:relic_shown') === relicListeners,
            'the opening relic listener is removed when either home step ends');

        game.phase_switchPhase('gathering');
        check(game._tutorialStepIndex === 3, 'the relic lesson advances immediately to gathering');
        eventBus.emit('workshop:launched');
        check(visible(card) && content.innerHTML.includes('元素钉'), 'launch switches the card to the observation hint');
        eventBus.emit('workshop:settled');
        check(!visible(card), 'workshop settlement clears the hint for the result controls');

        game.tutorial_skipAll();
        game.tutorial_skipAll();
        check(game.saveCalls === 1 && game.saveData.tutorialCompleted && !visible(card)
            && eventBus.listenerCount(EVENT_TYPES.PHASE_CHANGED) === phaseListeners
            && eventBus.listenerCount('workshop:launched') === 0
            && eventBus.listenerCount('workshop:settled') === 0,
            'skip removes the card and the step listeners and persists once');
    } finally {
        game.tutorial_end();
        if (priorDocument === undefined) delete globalThis.document;
        else globalThis.document = priorDocument;
    }
}

{
    const { doc, game, card, visible } = homeFixture();
    const priorDocument = globalThis.document;
    const listeners = eventBus.listenerCount('tutorial:relic_shown');
    try {
        globalThis.document = doc;
        game.tutorial_start();
        game.tutorial_skipAll();
        check(!game._tutorialActive && !visible(card) && eventBus.listenerCount('tutorial:relic_shown') === listeners,
            'skipping directly from welcome unregisters the opening relic wait');
    } finally {
        game.tutorial_end();
        if (priorDocument === undefined) delete globalThis.document;
        else globalThis.document = priorDocument;
    }
}

console.log('');
console.log('===================================================');
console.log(`  Result: ${passed}/${passed + failed} passed`);
if (failed > 0) {
    console.log('');
    console.log('  Failed checks:');
    failures.forEach(label => console.log(`    - ${label}`));
}
console.log('===================================================');

if (failed > 0) process.exit(1);
