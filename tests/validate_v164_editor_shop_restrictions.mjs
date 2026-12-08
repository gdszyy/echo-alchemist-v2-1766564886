import assert from 'node:assert/strict';

globalThis.window = globalThis.window || {};
globalThis.document = globalThis.document || {
    getElementById: () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {} } }),
};
globalThis.localStorage = globalThis.localStorage || {
    _data: new Map(),
    getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
    setItem(k, v) { this._data.set(k, String(v)); },
    removeItem(k) { this._data.delete(k); },
};

const {
    RUNE_DB,
    NON_INFUSABLE_PEG_ELEMENTS,
    getPegInfusionBlockReason,
    isPegInfusableElement,
} = await import('../src/rune_config.js');
const { fuseRuneIntoBoard } = await import('../src/rune_system.js');
const { previewPinboardInfusion } = await import('../src/pinboard_collection.js');
const {
    DISSOLVE_ATTR_KEYS,
    NON_EXTRACTABLE_SPECIAL_ATTRS,
    dissolveDonorToMarbles,
    finalizePlinkoFusion,
    getNonExtractableSpecialAttrs,
    getDonorsNonExtractableSummary,
} = await import('../src/plinko_fusion.js');
const { calcStarScaledPlinkoGains } = await import('../src/combat/damage_calc.js');
const { run_shop } = await import('../src/ui/run_shop.js');

let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
}

console.log('[validate_v164_editor_shop_restrictions] Running...');

test('1. Rune-to-peg ban blocks overcharge/laser/lightning/echo/specials & allows core elements', () => {
    for (const blocked of ['overcharge', 'laser', 'lightning', 'echo', 'flying_sword', 'wind', 'explosive', 'rainbow']) {
        assert.equal(isPegInfusableElement(blocked), false, `${blocked} should be blocked`);
        assert.ok(getPegInfusionBlockReason(blocked).length > 0, `${blocked} needs non-empty reason`);
        assert.ok(NON_INFUSABLE_PEG_ELEMENTS.has(blocked), `${blocked} should be in NON_INFUSABLE_PEG_ELEMENTS`);
    }
    for (const allowed of ['pyro', 'cryo', 'venom', 'bounce', 'pierce', 'scatter']) {
        assert.equal(isPegInfusableElement(allowed), true, `${allowed} should be allowed`);
        assert.equal(getPegInfusionBlockReason(allowed), '', `${allowed} should have no block reason`);
    }
});

test('2. fuseRuneIntoBoard and previewPinboardInfusion reject overcharge & laser runes without consuming inventory', () => {
    const overchargeRune = { id: 'rune_overcharge_1', level: 1, uid: 'oc-1' };
    const laserRune = { id: 'rune_laser_1', level: 1, uid: 'ls-1' };
    const mockGame = {
        _runId: 'test-run',
        round: 3,
        unlockedModuleSlots: 3,
        currentModuleLayout: [null, null, null],
        pegs: [{ pos: { x: 100, y: 100 }, type: 'normal', shape: 'circle', moduleSlotIdx: 0, modulePegIdx: 0 }],
        runeInventory: [overchargeRune, laserRune],
        pendingFusions: [],
        sys_getRunSavePoint: () => 'gathering_idle',
    };

    const f1 = fuseRuneIntoBoard(mockGame, overchargeRune, RUNE_DB, { deferSave: true });
    assert.equal(f1.ok, false);
    assert.match(f1.message, /超载/);
    assert.equal(mockGame.runeInventory.length, 2);

    const f2 = fuseRuneIntoBoard(mockGame, laserRune, RUNE_DB, { deferSave: true });
    assert.equal(f2.ok, false);
    assert.match(f2.message, /激光/);
    assert.equal(mockGame.runeInventory.length, 2);

    const p1 = previewPinboardInfusion(mockGame, 0, { x: 100, y: 100 });
    assert.equal(p1.ok, false);
    assert.match(p1.reason, /超载/);

    const p2 = previewPinboardInfusion(mockGame, 1, { x: 100, y: 100 });
    assert.equal(p2.ok, false);
    assert.match(p2.reason, /激光/);
});

test('3. Plinko fusion NEVER extracts flying_sword/wind/overcharge/explosive/echo from donors', () => {
    const extractableSet = new Set(DISSOLVE_ATTR_KEYS);
    for (const key of NON_EXTRACTABLE_SPECIAL_ATTRS) {
        assert.equal(extractableSet.has(key), false, `${key} must not be in DISSOLVE_ATTR_KEYS`);
    }

    const specialDonor = {
        damage: 1,
        flying_sword: 2,
        wind: 3,
        overcharge: 2,
        explosive: true,
        echo: 2,
        pyro_refine: true,
        pyro: 1,
        _marbleType: 'flying_sword',
    };
    const detected = getNonExtractableSpecialAttrs(specialDonor);
    const keys = detected.map(d => d.key);
    assert.ok(keys.includes('flying_sword'));
    assert.ok(keys.includes('wind'));
    assert.ok(keys.includes('overcharge'));
    assert.ok(keys.includes('explosive'));
    assert.ok(keys.includes('echo'));
    assert.ok(keys.includes('pyro_refine'));

    const summary = getDonorsNonExtractableSummary([specialDonor]);
    assert.ok(summary.length >= 6);

    const marbles = dissolveDonorToMarbles(specialDonor, { essenceClone: 2 });
    const marbleKeys = new Set(marbles.map(m => m.key));
    for (const forbidden of NON_EXTRACTABLE_SPECIAL_ATTRS) {
        assert.equal(marbleKeys.has(forbidden), false, `dissolveDonorToMarbles emitted forbidden ${forbidden}`);
    }
    assert.equal(marbleKeys.has('pyro_refine'), false);
    assert.ok(marbleKeys.has('pyro'), 'extractable pyro should still dissolve');

    // Pure special donor without extractable attrs still produces >=1 base damage marble so Plinko never stalls
    const pureSpecial = { damage: 1, wind: 2, overcharge: 1, explosive: true, type: 'wind' };
    const pureMarbles = dissolveDonorToMarbles(pureSpecial, {});
    assert.ok(pureMarbles.length >= 1);
    assert.equal(pureMarbles.every(m => m.key === 'damage'), true);

    // finalizePlinkoFusion defensive guard blocks non-extractable keys even if injected in gains
    const primary = { damage: 2, pyro: 1, _workshopOrigin: { id: 'm1', type: 'pyro', runeSlots: [] } };
    const forged = finalizePlinkoFusion({
        primaryRecipe: primary,
        donorRecipe: specialDonor,
        board: { bucketCount: 12, talents: {} },
        marbles,
        drops: [
            { key: 'wind', weight: 1, multiplier: 3, gain: 3, bucket: 0 },
            { key: 'overcharge', weight: 1, multiplier: 3, gain: 3, bucket: 0 },
            { key: 'pyro', weight: 1, multiplier: 2, gain: 2, bucket: 0 },
        ],
    });
    // [Ver 17.1] clampSingleLayerSpecials 会把 laser/overcharge/echo 规范成显式的 0，
    // 所以「未携带」现在表现为 falsy 的 0，而不是 key 缺失；业务契约仍是「绝不出货」。
    assert.equal(forged.product.wind, undefined);
    assert.ok(!forged.product.overcharge, `non-extractable overcharge must never reach the product (got ${forged.product.overcharge})`);
    assert.ok(!forged.product.laser, 'non-extractable laser must never reach the product');
    assert.ok(!forged.product.echo, 'non-extractable echo must never reach the product');
    assert.equal(forged.product.explosive, undefined);
    assert.ok((forged.product.pyro || 0) >= 2);
});

test('4. calcStarScaledPlinkoGains enforces maxSingleAttrGainPerFusion cap (8)', () => {
    const primary = { damage: 1, pyro: 0 };
    const res = calcStarScaledPlinkoGains(primary, { pyro: 25 }, { round: 5 });
    assert.ok((res.effectiveGains.pyro || 0) <= 8, `Expected pyro gain <= 8, got ${res.effectiveGains.pyro}`);
    assert.ok((res.effectiveGains.pyro || 0) >= 1);
});

test('5. run_shop._ui_buyRunShopResource succeeds with non-checkpoint fallback when run is active', () => {
    const originalToast = globalThis.window?.showToast;
    globalThis.window = globalThis.window || {};
    globalThis.window.showToast = () => {};
    try {
        const inventory = [{
            itemId: 'shop-rune-1',
            kind: 'rune',
            runeId: 'rune_pyro_1',
            name: '烈焰符文',
            price: 15,
        }];
        let metaCurrencyUpdated = 0;
        let savedCalls = 0;
        const game = {
            ...run_shop,
            _runId: 'run-test-1',
            round: 4,
            runFragments: 30,
            runShopInventory: inventory,
            runeGrid: Array(9).fill(null),
            runeInventory: [],
            _runShopSession: { id: 's1', active: true },
            sys_commitWorkshopPurchase: () => ({ ok: false, reason: 'checkpoint_missing' }),
            sys_getRunSavePoint: () => null,
            sys_saveRunState: () => { savedCalls++; return true; },
            ui_updateMetaCurrency: () => { metaCurrencyUpdated++; },
            ui_updateRuneCountDisplay: () => {},
            ui_updateShieldPill: () => {},
            ui_updateRuneGrid: () => {},
            _ui_updateRuneInventoryDisplay: () => {},
            ui_renderRunShop: () => {},
        };
        const ok = game._ui_buyRunShopResource(inventory[0], 0, inventory);
        assert.equal(ok, true);
        assert.equal(game.runFragments, 15);
        assert.equal(game.runeGrid[0]?.id, 'rune_pyro_1');
        assert.equal(savedCalls, 1);
        assert.equal(metaCurrencyUpdated, 1);
    } finally {
        if (originalToast !== undefined) globalThis.window.showToast = originalToast;
    }
});

console.log(`\n[validate_v164_editor_shop_restrictions] ALL ${passed} TESTS PASSED.`);
