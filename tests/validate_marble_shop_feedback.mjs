import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const load = path => import(new URL(path, root));

class ElementStub {
    constructor(tag) {
        this.tag = tag;
        this.children = [];
        this.dataset = {};
        this.events = new Map();
        this.textContent = '';
    }
    setAttribute(key, value) { this[key] = value; }
    append(...children) {
        this.children.push(...children);
        for (const child of children) child.parent = this;
    }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    addEventListener(type, listener) { this.events.set(type, listener); }
    focus(options) { document.activeElement = this; this.focusOptions = options; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
    flatten() { return [this, ...this.children.flatMap(child => child.flatten())]; }
    querySelector(selector) {
        const [value, pseudo] = selector.split(':');
        return this.flatten().find(node => (value.startsWith('#') ? node.id === value.slice(1) : node.tag === value)
            && (!pseudo || !node.disabled));
    }
    click(detail = 1) { if (!this.disabled) this.events.get('click')?.({ detail }); }
    getContext() { return { createLinearGradient: () => ({ addColorStop() {} }) }; }
}
globalThis.document = {
    body: new ElementStub('body'),
    createElement: tag => new ElementStub(tag),
    getElementById: id => document.body.querySelector('#' + id),
};
globalThis.window = globalThis;
globalThis.Image = class {};
globalThis.ImageData = class {};
const [
    { marble_shop_system }, { workshop_system }, { createModuleInstance }, { _setArtModeForTest },
] = await Promise.all([
    'src/ui/marble_shop.js', 'src/ui/workshop_hud.js', 'src/pinboard_modules.js', 'src/render/art_mode.js',
].map(load));
_setArtModeForTest('bitmap');

const click = id => {
    const node = document.getElementById(id);
    assert.ok(node, id);
    assert.ok(!node.disabled, id + ' is disabled');
    node.click();
};
const fixture = options => ({
    _runId: 'shop-feedback', phase: 'combat', round: 4, width: 800, height: 920,
    runFragments: 70, ownedRelics: [], ammoQueue: [], pegs: [],
    pendingWorkshopPacks: [], currentModuleLayout: [], ownedModuleComponents: [],
    pinboardPacks: [], pinboardCleaners: 0, _pauseLeases: new Map(),
    sys_acquirePauseLease: () => 1, sys_releasePauseLease() {},
    sys_getRunSavePoint: () => 'combat_idle', sys_saveRunState: () => true,
    sys_commitWorkshopPurchase: () => ({ ok: true }),
    workshop_enqueuePack: workshop_system.workshop_enqueuePack,
    ...marble_shop_system, ...options,
});

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const queue = new Map();
let nextId = 0;
globalThis.setTimeout = callback => { queue.set(++nextId, callback); return nextId; };
globalThis.clearTimeout = id => queue.delete(id);
try {
    const reveal = fixture();
    assert.equal(reveal.ui_openMarbleShop(), true);
    const purchaseBefore = document.getElementById('marble-shop-buy');
    const rowBefore = purchaseBefore.parent.parent.children.indexOf(purchaseBefore.parent);
    purchaseBefore.click();
    const purchaseAfter = document.getElementById('marble-shop-buy');
    const skip = document.getElementById('marble-shop-reveal-skip');
    const { revealed } = reveal._marbleShopSession;
    assert.equal(revealed, 1);
    assert.equal(purchaseAfter.disabled, true);
    assert.equal(purchaseAfter.parent.parent.children.indexOf(purchaseAfter.parent), rowBefore);
    assert.equal(skip.parent, purchaseAfter.parent.parent);
    assert.ok(skip.parent.children.indexOf(skip) > rowBefore);
    assert.equal(document.activeElement, reveal._marbleShopSession.resultPanel);
    assert.deepEqual(document.activeElement.focusOptions, { preventScroll: true });
    assert.equal(document.activeElement.events.has('click'), false, 'continued keyboard press cannot execute skip');
    purchaseAfter.click(2);
    skip.click(2);
    assert.equal(reveal._marbleShopSession.revealed, 1);
    assert.equal(reveal.runFragments, 70 - 12);
    const [timerId, nextReveal] = queue.entries().next().value;
    queue.delete(timerId);
    nextReveal();
    assert.equal(reveal._marbleShopSession.revealed, 2);
    skip.click();
    assert.equal(reveal._marbleShopSession.revealed, 3);
    assert.equal(queue.size, 0);
    reveal.ui_closeMarbleShop({ restoreFocus: false });
    console.log('PASS purchase remains in its row, a repeated click cannot skip, and the distinct skip works');

    for (const saved of [true, false]) {
        const game = fixture({ sys_saveRunState: () => saved });
        assert.equal(game.ui_openMarbleShop(), true);
        click('marble-shop-buy');
        assert.equal(game._marbleShopSession.revealed, 1);
        click('marble-shop-tab-pinboards');
        click('marble-shop-buy-cleaner');
        const { status } = game._marbleShopSession;
        const receipt = status.textContent;
        assert.match(receipt, saved ? /已购买 1 个清洗工具/ : /购买未保存/);
        assert.equal(game.pinboardCleaners, saved ? 1 : 0);
        assert.equal(game.runFragments, saved ? 50 : 58);
        for (let i = 0; i < 2; i++) {
            const [id, callback] = queue.entries().next().value;
            queue.delete(id);
            callback();
            assert.equal(status.textContent, receipt, 'background reveal leaves the front page receipt intact');
        }
        assert.equal(game._marbleShopSession.revealed, 3);
        click('marble-shop-tab-marbles');
        assert.equal(game._marbleShopSession.resultPanel.flatten().filter(node => node.tag === 'li' && node.dataset.rarity).length, 3);
        game.ui_closeMarbleShop({ restoreFocus: false });
        console.log('PASS', saved ? 'successful cleaner receipt survives background reveal' : 'failed cleaner receipt survives background reveal');
    }
} finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
}

function changeShape(from, to, savedState = {}) {
    const board = createModuleInstance(from, savedState);
    const game = fixture({
        phase: 'gathering', sys_getRunSavePoint: () => 'gathering_idle', ownedModuleComponents: [board],
    });
    assert.equal(game.ui_openMarbleShop({ tab: 'pinboards' }), true);
    click('marble-shop-shape-0');
    const { main, status } = game._marbleShopSession;
    main.querySelector('select').value = to;
    main.flatten().find(node => node.textContent === '确认切换').click();
    const receipt = status.textContent;
    const updated = game.ownedModuleComponents[0];
    assert.equal(updated.id, to);
    assert.equal(updated.uid, board.uid);
    game.ui_closeMarbleShop({ restoreFocus: false });
    return { updated, receipt };
}

const white = changeShape('std_stagger', 'dense_stagger');
assert.ok(Object.values(white.updated.pegStates).length > 0);
assert.match(white.receipt, /继承 0 处属性，其中暂存 0 处/);
console.log('PASS all-white geometry changes inherit zero attributes');

const pegStates = Object.fromEntries(Array.from({ length: 24 }, (_, i) =>
    [i, { type: i === 23 ? 'normal' : 'pyro', level: 1, nx: ((i % 6) + 1) / 7, ny: (Math.floor(i / 6) + 1) / 5 }]));
const colored = changeShape('dense_stagger', 'std_stagger', {
    pegStates, pegStateOverflow: [{ type: 'damage', level: 1, nx: .4, ny: .4 }],
});
const ready = Object.values(colored.updated.pegStates).filter(state => ['pyro', 'damage'].includes(state.type)).length;
const overflow = colored.updated.pegStateOverflow.filter(state => ['pyro', 'damage'].includes(state.type)).length;
assert.ok(ready > 0 && overflow > 0, 'fixture includes visible and off-board attributes');
assert.equal(ready + overflow, 24);
assert.match(colored.receipt, new RegExp(`继承 24 处属性，其中暂存 ${overflow} 处`));
console.log(`PASS 24 real attributes retained on shape change, including ${overflow} stored off-board`);



// The player can distinguish identical boards by slot, and the receipt matches the owner transaction.
{
    const deployed = Array.from({ length: 5 }, (_, index) =>
        createModuleInstance('std_stagger', { uid: `equipped-${index + 1}`, rarity: 'common' }));
    const stored = createModuleInstance('std_stagger', { uid: 'stored-1', rarity: 'common' });
    const checkpointWrites = [];
    const game = fixture({
        phase: 'gathering', unlockedModuleSlots: 12,
        currentModuleLayout: [...deployed, ...Array(7).fill(null)], ownedModuleComponents: [stored],
        sys_getRunSavePoint: () => 'gathering_idle',
        sys_saveRunState() {
            checkpointWrites.push({
                installed: this.currentModuleLayout.filter(board => board?.uid).map(board => board.uid),
                inventory: this.ownedModuleComponents.map(board => board.uid),
                tiers: this.pinboardPacks.map(pack => pack.rarity),
            });
            return true;
        },
    });
    const toggle = index => {
        const check = document.getElementById(`marble-shop-module-${index}`);
        assert.equal(check.disabled, false);
        check.checked = !check.checked;
        check.events.get('change')();
    };
    const materials = () => document.getElementById('marble-shop-fuse-materials').children;
    const forecast = () => document.getElementById('marble-shop-fuse-installed');
    assert.equal(game.ui_openMarbleShop({ tab: 'pinboards' }), true);
    assert.equal(document.getElementById('marble-shop-fuse').disabled, true);
    [0, 2, 4].forEach(toggle);
    assert.deepEqual(materials().map(node => node['data-module-uid']), ['equipped-1', 'equipped-3', 'equipped-5']);
    assert.deepEqual(materials().map(node => node.textContent.match(/已装 · 第 (\d+) 槽/)?.[1]), ['1', '3', '5']);
    assert.equal(new Set(materials().map(node => node.textContent)).size, 3);
    assert.equal(forecast().textContent, '实装 5 → 2 块');
    assert.equal(document.getElementById('marble-shop-fuse-reward')['data-rarity'], 'rare');
    assert.equal(document.getElementById('marble-shop-fuse').textContent, '确认消耗 3 块，合成稀有钉盘券');
    toggle(4);
    toggle(5);
    assert.match(materials()[2].textContent, /收纳 · 第 1 件/);
    assert.equal(forecast().textContent, '实装 5 → 3 块');
    toggle(5);
    toggle(4);
    assert.equal(forecast().textContent, '实装 5 → 2 块');
    assert.equal(checkpointWrites.length, 0, 'choosing materials makes no changes');
    click('marble-shop-fuse');
    assert.deepEqual(checkpointWrites, [{
        installed: ['equipped-2', 'equipped-4'], inventory: ['stored-1'], tiers: ['rare'],
    }]);
    assert.deepEqual(game.currentModuleLayout.filter(board => board?.uid).map(board => board.uid),
        ['equipped-2', 'equipped-4']);
    assert.equal(game.pinboardPacks.length, 1);
    assert.equal(game.pinboardPacks[0].rarity, 'rare');
    assert.match(game._marbleShopSession.status.textContent, /已合成 1?\s*稀有钉盘券/);
    game.ui_closeMarbleShop({ restoreFocus: false });
    console.log('PASS selecting identical installed boards previews their exact slots, changes five to two, and awards one rare ticket');
}

const css = readFileSync(new URL('src/styles/marble_shop.css', root), 'utf8');
const override = css.match(/html\.art-pixel\.px-kit-ready #marble-shop-dialog \.marble-shop-primary:not\(:disabled\) \{([^}]+)\}/)?.[1];
assert.match(override ?? '', /color: var\(--shop-ink\) !important/);
assert.match(override ?? '', /background: var\(--shop-amber\) !important/);
assert.match(override ?? '', /border-image: none !important/);

function luminance(hex) {
    const rgb = hex.match(/../g).map(channel => parseInt(channel, 16) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
const ink = css.match(/--shop-ink: #([\da-f]{6});/)[1];
const amber = css.match(/--shop-amber: #([\da-f]{6});/)[1];
const contrast = (luminance(amber) + 0.05) / (luminance(ink) + 0.05);
assert.ok(contrast >= 7);
console.log(`PASS scoped pixel primary face overrides the shared fill; palette contrast ${contrast.toFixed(2)}:1`);
