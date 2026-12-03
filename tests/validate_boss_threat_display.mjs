import assert from 'node:assert/strict';
import { getBossPreviewInfo } from '../src/utils/boss_schedule_utils.js';

const sequence = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis'];
const approaching = {
    round: 39, _nextBossRound: 40, _lastBossSpawnRound: 33, _bossSpawnCount: 5,
    bossHistory: sequence, enemies: [],
};
const tesla = { type: 'boss', active: true, hp: 90, maxHp: 100, bossType: 'tesla', isBigBoss: true };
const encounter = {
    ...approaching, round: 40, _bossSpawnCount: 6, _lastBossSpawnRound: 40,
    bossHistory: [...sequence, 'tesla'],
};

const unknown = getBossPreviewInfo(approaching);
assert.equal(unknown.bossId, 'tesla');
assert.equal(unknown.known, false);
assert.equal(unknown.turnsUntil, 1);
const delayed = getBossPreviewInfo({ ...approaching, _nextBossRound: 43, round: 41 });
assert.equal(delayed.nextRound, 43);
assert.equal(delayed.turnsUntil, 2);

const known = getBossPreviewInfo({
    ...approaching, bossDefeatedLog: [{ bossId: 'boss_tesla' }],
});
assert.equal(known.bossId, 'tesla');
assert.equal(known.known, true);

for (const pending of [
    { _pendingBossSpawn: { bossId: 'tesla', isBigBoss: true } },
    { enemies: [{ ...tesla, _pendingEntrance: true }] },
]) {
    const state = getBossPreviewInfo({ ...encounter, ...pending });
    assert.equal(state.bossId, 'tesla');
    assert.equal(state.isPending, true);
    assert.equal(state.known, false);
    assert.equal(state.turnsUntil, 0);
    assert.ok(!state.activeBoss);
}
for (const round of [40, 41]) {
    const state = getBossPreviewInfo({ ...encounter, round, enemies: [tesla] });
    assert.equal(state.bossId, 'tesla');
    assert.equal(state.activeBoss, tesla);
    assert.equal(state.known, true);
    assert.equal(state.nextRound, null);
}

for (const gone of [{ active: false }, { isDead: true }, { hp: 0 }]) {
    const enemies = [{ ...tesla, ...gone }];
    assert.equal(getBossPreviewInfo({ ...encounter, enemies }), null);
    assert.equal(getBossPreviewInfo({ ...encounter, round: 41, enemies }), null);
    const next = getBossPreviewInfo({ ...encounter, round: 41, enemies, _nextBossRound: 47 });
    assert.equal(next.bossId, 'chimera');
    assert.equal(next.turnsUntil, 6);
    assert.equal(next.known, false);
}
const tutorial = { _isTutorialRun: true, _bossSpawnCount: 0, round: 1 };
assert.equal(getBossPreviewInfo(tutorial).nextRound, 2);
const singleBoss = { ...tesla, bossType: 'ouroboros' };
const finished = { ...tutorial, _bossSpawnCount: 1, _nextBossRound: 9999, round: 3 };
assert.equal(getBossPreviewInfo({ ...finished, enemies: [singleBoss] }).bossId, 'ouroboros');
assert.equal(getBossPreviewInfo(finished), null);
console.log('Boss threat display matches encounter, countdown and tutorial states.');
