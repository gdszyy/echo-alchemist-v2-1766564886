import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STARTER_LOADOUTS } from '../src/data/starter_loadouts.js';
import { RUNEWORD_DB } from '../src/rune_config.js';
import { renderBulletCardHtml } from '../src/ui/bullet_card.js';
import { applyMaterialEssenceToBullet, reforgeMainBulletSlot, smeltBaseMarbleToEssence } from '../src/workshop_flow.js';

globalThis.window = globalThis;
globalThis.Image = class {};
const { rune_launcher_system: launcher } = await import('../src/ui/rune_launcher.js');
const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
const css = read('styles/pixel_theme.css');
const hud = read('ui/workshop_hud.js');
const shop = read('ui/run_shop.js');
const forge = read('ui/rune_anvil_ui.js');

test('smelting floors 60% of positive layers, never the base mechanics', () => {
    const base = Object.freeze({ damage: 11, pyro: 1, pierce: 4, cryo: 0, scatter: -1, bounce: 50,
        laser: 1, isLaser: true, explosive: true, overcharge: 1, echo: 1 });
    const gains = smeltBaseMarbleToEssence(base);
    assert.deepEqual(gains, { damage: 6, pyro: 1, pierce: 2, bounce: 30 });
    assert.deepEqual(smeltBaseMarbleToEssence({ echo: 1 }), {});
    const target = { damage: 8, explosive: true };
    assert.deepEqual(applyMaterialEssenceToBullet(target, gains), { ...gains, damage: 14, explosive: true });
    assert.deepEqual(target, { damage: 8, explosive: true });
});

test('reforge keeps all new base mechanics and inherits 55% of old layers only', () => {
    const old = Object.freeze({ damage: 20, bounce: 9, pyro: 11, echo: 1 });
    const base = Object.freeze({ damage: 5, pierce: 3, laser: 1, isLaser: true, explosive: true, overcharge: 1 });
    assert.deepEqual(reforgeMainBulletSlot(old, base), { ...base, damage: 16, bounce: 4, pyro: 6 });
    assert.deepEqual(reforgeMainBulletSlot(old, base, 0), base);
    assert.match(hud, /重铸替换（继承55%）/);
    assert.match(shop, /继承旧弹 55%/);
});

function polygonArea(points) {
    return Math.abs(points.reduce((sum, [x, y], index) => {
        const [nx, ny] = points[(index + 1) % points.length];
        return sum + x * ny - nx * y;
    }, 0)) / 2;
}

test('nine starters render readable scaled pentagons and two or three actual layer chips', () => {
    const bullets = STARTER_LOADOUTS.flatMap(pack => pack.bullets);
    assert.equal(bullets.length, 9);
    for (const recipe of bullets) {
        const card = renderBulletCardHtml(recipe, { showCoreTraits: true, showInfoBtn: true, round: 1 });
        const chart = card.match(/<svg class="vbc-pentagon".*?<\/svg>/s)[0];
        assert.deepEqual([...chart.matchAll(/<text [^>]*>(.)<\/text>/g)].map(m => m[1]), [...'伤弹穿散元']);
        const [outer, data] = [...chart.matchAll(/<polygon points="([^"]+)"/g)].map(m =>
            m[1].split(' ').map(pair => pair.split(',').map(Number)));
        assert.equal(data.length, 5);
        const area = polygonArea(data) / polygonArea(outer);
        assert.ok(area >= 0.35 && area <= 0.75, 'starter fill ratio ' + area);
        const center = [0, 1].map(k => outer.reduce((sum, point) => sum + point[k], 0) / 5);
        const radius = ([x, y]) => Math.hypot(x - center[0], y - center[1]);
        assert.ok(data.every((point, i) => radius(point) >= 0.30 * radius(outer[i])));
        const traits = card.match(/<div class="vbc-core-traits">(.*?)<\/div>/s)[1];
        const chips = [...traits.matchAll(/data-trait="(\w+)"[^>]*><svg .*?<\/svg>(\d+)<\/span>/gs)];
        assert.ok(chips.length >= 2 && chips.length <= 3);
        for (const [, key, count] of chips) assert.equal(Number(count), recipe[key]);
        assert.doesNotMatch(traits, /\p{Extended_Pictographic}/u);
    }
    assert.match(hud, /showCoreTraits: true/);
    assert.match(read('styles/alch_ui_master.css'), /--alch-gold-face:\s*linear-gradient\([^)]*#e5be67[^)]*#c6963a[^)]*#9a6e22[^)]*\)[\s\S]*button\.weapon-primary\s*\{[^}]*#140d05[^}]*var\(--alch-gold-face\)/);
});

test('two non-central frost rows populate both the strip and the activated list, then clear together', t => {
    const word = RUNEWORD_DB.find(w => w.id === 'runeword_frost_nova');
    const strip = {}, heads = {};
    const board = { classList: { contains: name => name === 'rune-column-board' },
        querySelector: selector => selector === '.rune-column-heads' ? heads : strip };
    const grid = { parentElement: board };
    globalThis.document = { getElementById: id => id === 'rune-grid-container' ? grid : null };
    t.after(() => { delete globalThis.document; });
    const game = { runeGrid: [...word.pattern, null, null, null, ...word.pattern.slice().reverse()],
        _ui_updateActivatedRunewordsDisplay(words) { this.shown = words; } };
    launcher._ui_renderRuneColumns.call(game);
    assert.match(strip.textContent, /冰霜新星 ×2/);
    assert.deepEqual(game.shown.map(w => [w.id, w.level]), [[word.id, 2]]);
    assert.equal(heads.innerHTML.match(/class="rune-column"/g).length, 3);
    game.runeGrid.fill(null);
    launcher._ui_renderRuneColumns.call(game);
    assert.deepEqual(game.shown, []);
    assert.match(strip.textContent, /未激活/);
    assert.match(css, /:is\(\.rune-column-heads, #rune-grid-container\)\s*\{[^}]*repeat\(3, minmax\(0, 1fr\)\)[^}]*gap: 6px/);
});

test('inventory jump uses existing forge and configuration suspends rather than abandons it', () => {
    const source = read('ui/rune_launcher.js');
    assert.match(source, /前往铁砧打造[^;]*;\s*jump.onclick = .*ui_openRuneAnvilForge\(/);
    assert.match(forge, /data-raf="configure">配置法阵/);
    assert.match(forge, /game.ui_openRuneLauncher\(\{ fromAnvil: true \}\)/);
    assert.match(forge, /if \(uiState.restoreGrid\).*?return;/s);
    assert.match(source, /if \(resumeRuneAnvilForge\(this\)\) return true/);
    assert.doesNotMatch(forge, /repeating-linear-gradient/);
});

test('shop opens without focusing close, keeps keyboard focus brass and exit square', () => {
    assert.match(shop, /overlay\.focus\?\.\(\{ preventScroll: true \}\)/);
    assert.match(shop, /#run-shop-close-x:focus-visible\s*\{[^}]*outline: 2px solid #efc75a/);
    assert.match(shop, /#run-shop-close-btn\s*\{[^}]*border-radius: 0 !important/);
    assert.doesNotMatch(shop, /id="run-shop-close-btn"[^>]*rs-btn-jade/);
    assert.match(shop, /\.rs-lore\s*\{[^}]*white-space: nowrap/);
});
