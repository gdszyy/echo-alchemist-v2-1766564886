import assert from 'node:assert/strict';
import { workshop_presentation_system as api, workshopSettlementStage } from '../src/ui/workshop_presentation.js';

let indicator = { textContent: '' };
globalThis.document = { querySelector: () => indicator };
const physics = {};
const session = { marbleIndex: 0, collected: [{ type: 'pyro', level: 3 }], multicast: 0 };
const game = { ...api, _workshopUsesGuides: true, _workshopPhysicsFrame: 1,
    workshopState: { active: true, status: 'launched', physics }, gatheringSessions: [session] };
game.workshop_beginPresentationStep();
game.workshop_updatePresentation();
assert.equal(game._workshopGainFeedback, null, 'material/rune grants are not reported as new collision gains');
session.collected.push({ type: 'pyro', level: 2 });
game.workshop_updatePresentation();
assert.match(indicator.textContent, /\+2/);
assert.doesNotMatch(indicator.textContent, /\+5/);
session.multicast = 2;
game.workshop_finalizePresentation([session]);
assert.deepEqual(game.workshopState.presentation.gains, [{ attributes: { pyro: 2 }, multicast: 2 }]);
game._workshopGainFeedback = { text: '① 获得 火焰+2', step: 1, index: 0 };
game.workshopState.contacts = [{ index: 1, step: 1, combo: 9, type: 'normal' }];
assert.doesNotMatch(game.workshop_contactFeedback(), /9 连击/, 'other bead cannot donate its combo to this gain');

let ordinaryUpdates = 0;
const ball = { pos: { x: 100, y: 200 }, vel: { x: 1, y: 5 }, session,
    update() { ordinaryUpdates++; } };
game.bottomRewardZones = [{ id: 'real-laser-zone', type: 'laser', x: 90, y: 190, w: 40, h: 45 }];
game.workshop_captureReward(ball, 'laser');
assert.equal(ball._workshopCapture.zoneId, 'real-laser-zone');
const before = JSON.stringify(session.collected);
for (let frame = 0; frame < 42; frame++) ball.update();
assert.equal(ordinaryUpdates, 0);
assert.equal(ball._workshopCapture.remaining, 0);
assert.deepEqual(ball.pos, { x: 110, y: 212.5 });
ball.update();
assert.equal(ordinaryUpdates, 1);
game.workshop_captureReward(ball, 'laser');
assert.equal(ball._workshopCapture.remaining, 0, 're-entry does not run capture twice');
assert.equal(JSON.stringify(session.collected), before, 'presentation cannot issue materials');
game.bottomRewardZones.push({ id: 'second-blast-zone', type: 'explosive', x: 90, y: 190, w: 40, h: 45 });
game.workshop_captureReward(ball, 'explosive');
assert.equal(ball._workshopCapture.zoneId, 'second-blast-zone');
assert.equal(ball._workshopCapture.remaining, 42, 'a different real zone owns a separate capture');
for (let frame = 0; frame < 43; frame++) ball.update();
const missing = { pos: { x: 3, y: 4 }, vel: { x: 0, y: 1 } };
game.workshop_captureReward(missing, 'laser');
assert.equal(missing._workshopCapture, undefined, 'outside aperture does not fabricate capture');
assert.equal(workshopSettlementStage({ recipes: [{}, {}, {}], presentation: { reveal: 99 } }), 3);
let resumed = 0;
const tutorial = { ...api, workshopState: { active: true, status: 'ready', packageId: 'tutorial-once' },
    width: 480, height: 853, marbleQueue: [{}], pegs: [], workshopRun: { lastActualRound: 1 },
    sys_saveRunState: () => true, workshop_resumeRegrindThrow: () => { resumed++; return true; } };
const opportunity = JSON.stringify(tutorial.workshopRun);
assert.equal(tutorial.workshop_startPresentationThrow(), true);
assert.equal(tutorial.workshopState.status, 'launched');
assert.equal(tutorial.workshopState.physics.mode, 'manual');
assert.equal(JSON.stringify(tutorial.workshopRun), opportunity, 'tutorial scheduler does not issue or claim ordinary opportunities');
assert.equal(tutorial.workshop_startPresentationThrow(), false);
assert.equal(resumed, 1, 'repeated tutorial activation cannot restart the launch');
const failed = { ...tutorial, workshopState: { active: true, status: 'ready' }, sys_saveRunState: () => false };
assert.equal(failed.workshop_startPresentationThrow(), false);
assert.equal(failed.workshopState.status, 'ready');
assert.equal(failed.workshopState.physics, undefined);
console.log('Presentation: initial attribution, exact 42-step hold/release, zone identity, no fabricated or repeated grant and bounded reveal passed.');
