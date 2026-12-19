import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const entities = read('src/entities.js');
const modules = read('src/pinboard_modules.js');
const { MODULE_DEFS } = await import('../src/pinboard_modules.js');
const { openPinboardPack } = await import('../src/pinboard_collection.js');
const { buyPinboardShopItem, PINBOARD_SHOP_PRICE } = await import('../src/ui/marble_shop_pinboards.js');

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

console.log('Pinboard mechanism contract validation');

check(/slot\.type\s*===\s*['"]launcher['"]/.test(entities), 'DropBall slot handling supports launcher slots');
check(/slot\.type\s*===\s*['"]energy_wheel['"]/.test(entities), 'DropBall slot handling supports energy wheel slots');
check(/tryActivate\(this\.session,\s*game,\s*this\)/.test(entities), 'SpecialSlot activation gate is used by DropBall');
check(/persistent:\s*true[\s\S]{1,220}['"]launcher['"]/.test(modules) || /['"]launcher['"][\s\S]{1,220}persistent:\s*true/.test(modules), 'At least one launcher module creates a persistent launcher slot');
check(/persistent:\s*true[\s\S]{1,240}['"]energy_wheel['"]/.test(modules) || /['"]energy_wheel['"][\s\S]{1,240}persistent:\s*true/.test(modules), 'At least one energy wheel module creates a persistent energy slot');

const expectedModules = [
    'launcher_gate_module',
    'pinwheel_capacitor_module',
    'turbine_loop_module',
    'swerve_cannon_module',
];
for (const id of expectedModules) {
    check(new RegExp(`MODULE_DEFS\\.${id}\\s*=`).test(modules), `${id} is registered in MODULE_DEFS`);
    check(new RegExp(`id:\\s*['"]${id}['"][\\s\\S]{1,260}price:\\s*[1-9]`).test(modules), `${id} has a non-zero shop price`);
}

// Exercise the same drawer and voucher used by the dedicated shop.
const game = { _runId: 'mechanism-shop', runFragments: 24, currentModuleLayout: [],
    sys_getRunSavePoint: () => 'gathering_idle', sys_saveRunState: () => true };
const purchase = buyPinboardShopItem(game, 'pack', { rng: () => 0.93 });
check(purchase.ok && game.runFragments === 24 - PINBOARD_SHOP_PRICE.pack && purchase.pack.rarity === 'epic',
    'the pinboard counter deducts the configured pack price for a rarity-bound voucher');
const opened = openPinboardPack(game, purchase.pack.uid);
check(opened.ok && MODULE_DEFS[opened.module.id]?.rarity === 'epic'
    && game.ownedModuleComponents.length === 1 && !openPinboardPack(game, purchase.pack.uid).ok,
    'opening gives one real module of the voucher tier and cannot award it twice');

const total = passed + failed;
console.log(`Result: ${passed}/${total} passed`);
if (failed > 0) {
    console.log('Failures:');
    failures.forEach(item => console.log(`  - ${item}`));
    process.exit(1);
}
