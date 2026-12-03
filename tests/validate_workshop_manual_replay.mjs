import assert from 'node:assert/strict';

globalThis.window ??= {};
globalThis.document ??= { getElementById: () => null };
const values = new Map();
globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
};
const { workshop_regrind_system } = await import('../src/ui/workshop_regrind_runtime.js');
const { game_system } = await import('../src/game_system.js');
const { Vec2 } = await import('../src/entities.js');

const tiltKey = 'echo_alchemist_workshop_tilt';
const event = { type: 'mousedown', preventDefault() {} };
const createManualFlight = () => ({
    ...workshop_regrind_system,
    phase: 'gathering', width:480, height:853, round:4,
    workshopRun: { id:'tilt-run' },
    workshopState: { status:'launched', packageId:'tilt-pack', launchX:354, physics:{ mode:'manual',seed:593012804 } },
    boardTilt: { current:{x:-0.2,y:0.3}, target:{x:0,y:-0.07} },
    _workshopPhysicsFrame:0, dropBalls:[], marbleQueue:[{}, {}, {}],
    fortuneWheel: { active:false }, phase_gathering_launchMarbleBatch() { return true; },
    input_getEventIdentity:game_system.input_getEventIdentity,
    input_getTiltOffset:() => new Vec2(0,0),
    _isRuneLauncherOpen:() => false, workshop_renderHud() {},
});

function sampleTilt(game, through, visualNoise) {
    const samples = [];
    while (game._workshopPhysicsFrame < through) {
        game._workshopPhysicsFrame++;
        game.boardTilt.current = { x:visualNoise, y:-visualNoise };
        game.boardTilt.target = { x:0, y:visualNoise };
        samples.push(game.workshop_simulationTilt());
    }
    return samples;
}

for (const release of [false, true]) {
    values.delete(tiltKey);
    const direct = createManualFlight();
    assert.equal(direct.workshop_resumeRegrindThrow(), true);
    game_system.input_handleInputStart.call(direct,new Vec2(240,813),event);
    assert.equal(direct.isTiltingGrip,true);
    game_system.input_handleInputMove.call(direct,new Vec2(316,790),event);
    const prefix = sampleTilt(direct,32,0.72);
    assert.ok(prefix.at(-1).x > 0.5);
    if (release) game_system.input_finishActiveInteraction.call(direct,null,event);
    const checkpointTrace = values.get(tiltKey);
    const trace = JSON.parse(checkpointTrace);
    assert.equal(trace.step,32);
    assert.deepEqual(trace.target,release ? {x:0,y:0} : {x:0.608,y:-0.184});
    const directSuffix = sampleTilt(direct,78,-0.27);
    if (release) assert.deepEqual(directSuffix.at(-1),{x:0,y:0});
    const finalTrace = values.get(tiltKey);
    values.set(tiltKey,checkpointTrace);
    const restored = createManualFlight();
    assert.equal(restored.workshop_resumeRegrindThrow({ restored:true }), true);
    assert.deepEqual(sampleTilt(restored,32,-0.53),prefix);
    assert.deepEqual(sampleTilt(restored,78,-0.17),directSuffix);
    assert.equal(values.get(tiltKey),finalTrace);
}
console.log('Manual tilt matches every uninterrupted and resumed physics step, both with the last drag held and released');

// A checkpoint produced by the earlier journal format, before current/target existed.
values.set(tiltKey, JSON.stringify({
    identity: JSON.stringify(['tilt-run', 'tilt-pack', 593012804]),
    step: 3,
    changes: [[1, 0.2, -0.12], [3, 0.26, -0.16]],
}));
const legacy = createManualFlight();
assert.equal(legacy.workshop_resumeRegrindThrow({ restored:true }), true);
assert.deepEqual(sampleTilt(legacy, 3, -0.61), [
    { x:0.2,y:-0.12 }, { x:0.2,y:-0.12 }, { x:0.26,y:-0.16 },
]);
assert.deepEqual(sampleTilt(legacy, 4, -0.19), [{ x:0.23,y:-0.14 }]);
assert.deepEqual(sampleTilt(legacy, 78, 0.88).at(-1), { x:0,y:0 });
const upgraded = JSON.parse(values.get(tiltKey));
assert.equal(upgraded.step, 78);
assert.deepEqual(upgraded.changes.slice(0, 2), [[1, 0.2, -0.12], [3, 0.26, -0.16]]);
assert.ok(upgraded.current && upgraded.target);
assert.deepEqual(upgraded.target, { x:0,y:0 });
console.log('A legacy quantized-only journal keeps its recorded input and resumes from the final recorded tilt');
