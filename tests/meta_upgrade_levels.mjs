import assert from 'node:assert/strict';
import { CONFIG, META_SHOP_CONFIG } from '../src/config.js';
import { applyMetaUpgradeLevels, consumeTemporaryGrant, pendingTemporaryGrant } from '../src/meta_upgrades.js';

const paid = META_SHOP_CONFIG.upgrades.filter(u => u.effect.path);
const before = structuredClone(CONFIG);
const at = (config, path) => path.split('.').reduce((obj, name) => obj[name], config);
const permanent = Object.fromEntries(paid.filter(u => !u.temporary).map(u => [u.id, 2]));
const temporary = Object.fromEntries(paid.filter(u => u.temporary).map(u => [u.id, 1]));
const assimilation = CONFIG.gameplay.assimilationChance;
for (let replay = 0; replay < 3; replay++) {
    applyMetaUpgradeLevels(permanent, temporary);
    for (const { effect, maxLevel, temporary: isTemporary } of paid) {
        const base = at(before, effect.path);
        const value = at(CONFIG, effect.path);
        const gain = Math.min(maxLevel, isTemporary ? 1 : 2) * effect.valuePerLevel;
        if (effect.type === 'add_all') {
            assert.equal(value, assimilation, 'retain the object read by the game');
            for (const [key, n] of Object.entries(base)) assert.equal(value[key], n + gain, key);
        } else {
            assert.equal(value, (base ?? 0) + gain, effect.path);
        }
    }
}
applyMetaUpgradeLevels({}, {});
assert.deepEqual(CONFIG, before, 'no upgrades restores even originally absent properties');
applyMetaUpgradeLevels({ defense_line: 9999, base_damage_up: -7 }, { init_wind_peg: '1' });
assert.equal(CONFIG.gameplay.startRows, 1);
assert.equal(CONFIG.gameplay.baseDamage, before.gameplay.baseDamage);
assert.equal(CONFIG.gameplay.initWindPegs, 1);

const account = { temporaryUpgrades: { init_wind_peg: 1 } };
const legacyPaid = pendingTemporaryGrant(account);
assert.deepEqual(legacyPaid, { batch: 0, levels: { init_wind_peg: 1 } });
assert.equal(consumeTemporaryGrant(account, null), false, 'old v2 checkpoint owns no pending goods');
assert.equal(consumeTemporaryGrant(account, legacyPaid), true);
assert.equal(consumeTemporaryGrant(account, legacyPaid), false);
account.temporaryUpgradeBatch = 1;
account.temporaryUpgrades = { init_wind_peg: 1 };
assert.equal(consumeTemporaryGrant(account, legacyPaid), false, 'an earlier copy cannot consume a later purchase');
assert.deepEqual(account.temporaryUpgrades, { init_wind_peg: 1 });
console.log(`PASS: ${paid.length} configured upgrades, 3 replays, defaults, limits and receipt ownership`);
