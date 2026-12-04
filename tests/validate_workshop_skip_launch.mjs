import assert from 'node:assert/strict';

globalThis.window ??= {};
globalThis.document ??= { getElementById: () => null };
const { workshop_system: api } = await import('../src/ui/workshop_hud.js');

function fixture() {
    let skips = 0, starts = 0, saves = 0;
    const game = {
        ...api, phase: 'gathering', _isTutorialRun: true,
        width: 480, height: 853, pegs: [], dropBalls: [], energyOrbs: [], gatheringSessions: [],
        workshopState: { active: true, status: 'ready', marbleTypes: ['normal', 'normal', 'normal'] },
        marbleQueue: [{ type: 'normal' }, { type: 'normal' }, { type: 'normal' }],
        workshopRun: { lastActualRound: 1 }, workshop_trialActive: () => false,
        sys_saveRunState() { saves++; return true; },
        workshop_resumeRegrindThrow() { starts++; return true; },
    };
    const board = game.pegs;
    game.pinboardReveal = { active: true, kind: 'initial', skip() {
        skips++;
        this.active = false;
        assert.equal(game.workshop_requestLaunch(), false, 'synchronous reveal listener cannot launch');
        return true;
    } };
    return { game, board, counts: () => ({ skips, starts, saves }) };
}

const first = fixture();
const original = JSON.stringify([first.game.marbleQueue, first.game.workshopRun]);
assert.equal(first.game.workshop_requestLaunch(), false, 'ordinary launch still respects active reveal');
assert.equal(first.game.workshop_handleAction('skip-launch'), true);
assert.equal(first.game.workshopState.status, 'launched');
assert.equal(first.game.pegs, first.board, 'skip never regenerates the board');
assert.equal(JSON.stringify([first.game.marbleQueue, first.game.workshopRun]), original);
assert.deepEqual(first.counts(), { skips: 1, starts: 1, saves: 1 });
for (let i = 0; i < 3; i++) assert.equal(first.game.workshop_skipInitialRevealAndLaunch(), false);
assert.deepEqual(first.counts(), { skips: 1, starts: 1, saves: 1 });

const blocked = [
    ['dropBalls', [{}]], ['energyOrbs', [{ active: true }]],
    ['gatheringSessions', [{ isFinished: false }]], ['isPaused', true],
    ['_moduleEditorActive', true], ['_roundStartBannerActive', true],
    ['_roundStartResolverActive', true], ['_relicOverlaySession', { active: true }],
    ['_runShopSession', { active: true }], ['_workshopLaunchInFlight', true],
    ['_workshopSkipLaunchInFlight', true], ['phase', 'combat'],
];
for (const [field, value] of blocked) {
    const f = fixture();
    f.game[field] = value;
    assert.equal(f.game.workshop_skipInitialRevealAndLaunch(), false, field);
    assert.equal(f.game.pinboardReveal.active, true, `${field} must not even skip`);
    assert.deepEqual(f.counts(), { skips: 0, starts: 0, saves: 0 });
}
const trial = fixture();
trial.game.workshop_trialActive = () => true;
assert.equal(trial.game.workshop_skipInitialRevealAndLaunch(), false);
const empowerment = fixture();
empowerment.game.pinboardReveal.kind = 'empowerment';
assert.equal(empowerment.game.workshop_skipInitialRevealAndLaunch(), false);
const stale = fixture();
stale.game.pinboardReveal.active = false;
assert.equal(stale.game.workshop_skipInitialRevealAndLaunch(), false, 'stale combined action never launches');
const incomplete = fixture();
incomplete.game.pinboardReveal.skip = () => true;
assert.equal(incomplete.game.workshop_skipInitialRevealAndLaunch(), false);
assert.equal(incomplete.game._workshopLaunchInFlight, false);
assert.equal(incomplete.game._workshopSkipLaunchInFlight, false);
const failure = fixture();
failure.game.sys_saveRunState = () => false;
assert.equal(failure.game.workshop_skipInitialRevealAndLaunch(), false);
assert.equal(failure.game.workshopState.status, 'ready');
assert.equal(failure.counts().starts, 0);
assert.equal(failure.game._workshopLaunchInFlight, false);
assert.equal(failure.game._workshopSkipLaunchInFlight, false);
console.log('Skip-and-launch: one explicit gesture, no redraw/grant, stale/repeated/busy/overlay gates and save failure passed.');
