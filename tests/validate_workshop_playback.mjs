import assert from 'node:assert/strict';
import { workshopPlaybackSteps } from '../src/workshop_playback.js';

function sample(hz, rate = 0.7) {
    const clock = {}, identity = {};
    let steps = workshopPlaybackSteps(clock, 0, { identity, rate });
    for (let frame = 1; frame <= hz * 10; frame++) steps += workshopPlaybackSteps(clock, frame * 1000 / hz, { identity, rate });
    return steps;
}
for (const hz of [30, 60, 120, 144]) {
    assert.equal(sample(hz), 420, `0.7× at ${hz}Hz`);
    assert.equal(sample(hz, 3), 1800, `3× at ${hz}Hz`);
}
const identity = {}, clock = {};
workshopPlaybackSteps(clock, 0, { identity });
assert.equal(workshopPlaybackSteps(clock, 100, { identity, paused: true }), 0);
assert.equal(workshopPlaybackSteps(clock, 200, { identity, paused: true, skip: true }), 0);
assert.equal(workshopPlaybackSteps(clock, 217, { identity, skip: true }), 24);
assert.equal(workshopPlaybackSteps(clock, 90000, { identity }), 0, 'tab suspension does not run elapsed physics');
assert.equal(workshopPlaybackSteps(clock, 90017, { identity: {} }), 0, 'new throw has no prior credit');
console.log('Playback: 0.7×/3× real seconds agree at 30/60/120/144Hz; pause, bounded skip and lifecycle reset passed.');
