// node tests/validate_ui_clarity_system.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RARITY_TOKENS, TEXT_COLORS } from '../src/ui/kit/tokens.js';
import { RUNE_RARITY_FRAME_TOKENS } from '../src/ui/rune_anvil_ui.js';
import { resolveMarbleTier } from '../src/render/marble_craft_renderer.js';
import {
    buildAmmoPlateModel, buildBulletAnatomyModel, buildCompactBulletAttrChips,
    getStarThresholds, scoreToExactStars, renderAttrSvgIcon, renderBulletAnatomyHtml, renderBulletCardHtml,
} from '../src/ui/bullet_card.js';
import { EMOJI_ICON } from '../src/pixel/art_registry_data.js';
import { buildPixelAmmoCard, renderAmmoPlateHtml } from '../src/pixel/dom_cards.js';

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const kit = stripComments(read('ui/kit/tokens.css'));
const root = kit.match(/:root\s*\{([^}]+)\}/)[1];
const sheets = ['diegetic_tokens', 'pixel_theme', 'bitmap_ui', 'plinko_fusion', 'workshop_hall_diegetic', 'marble_shop'];
const css = sheets.map(name => stripComments(read('styles/' + name + '.css'))).join('\n');
const expected = {
    'surface-0': '#0f1218', 'surface-1': '#151a23', 'surface-2': '#1c222e', 'surface-3': '#293142',
    'border-subtle': '#46536e', 'border-default': '#7e8a9e', 'border-strong': '#b5c2d5', 'border-selected': '#fde9a6',
    'text-primary': '#f0f3f5', 'text-secondary': '#cbd3dc', 'text-muted': '#b8c4d4',
    'rarity-common': '#828d9a', 'rarity-rare': '#38bdf8', 'rarity-epic': '#c084fc',
    'rarity-legendary': '#efc75a', 'rarity-transcendent': '#efc75a',
    'cta-primary-bg': '#4ec796', 'cta-primary-text': '#07060c', 'cta-primary-border': '#b6f5db',
    danger: '#fecaca', success: '#c8f7d4', warning: '#ffd69b',
};
for (const [name, hex] of Object.entries(expected)) {
    const declaration = new RegExp('--ea-' + name + '\\s*:\\s*([^;]+);', 'g');
    assert.deepEqual([...root.matchAll(declaration)].map(m => m[1].trim()), [hex], name);
    assert.equal([...(kit + css).matchAll(declaration)].length, 1, name + ' cannot be redefined');
}
assert.match(root, /--ea-brass-cta:/);
assert.match(root, /--ea-line-quiet:/);

function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
        const x = parseInt(pair, 16) / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b, minimum) {
    const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    const ratio = (hi + 0.05) / (lo + 0.05);
    assert.ok(ratio >= minimum, [a, b, ratio]);
    return ratio;
}

const text = ['text-primary', 'text-secondary', 'text-muted'];
assert.deepEqual([TEXT_COLORS.main, TEXT_COLORS.sub, TEXT_COLORS.muted], text.map(key => expected[key]));
const ratios = [];
for (let i = 0; i <= 3; i++) {
    const bg = expected['surface-' + i];
    for (const key of [...text, 'danger', 'success', 'warning']) ratios.push(contrast(expected[key], bg, 7));
    for (const key of ['border-default', 'border-strong', 'border-selected']) contrast(expected[key], bg, 3);
}
const cta = contrast(expected['cta-primary-text'], expected['cta-primary-bg'], 7);
for (const key of ['common', 'rare', 'epic', 'legendary', 'transcendent']) {
    const hex = expected['rarity-' + key];
    const token = RARITY_TOKENS[key];
    assert.equal(token.border, hex);
    assert.equal(token.pip, hex);
    contrast(token.hi, token.bg, 7);
    assert.ok(root.includes('--alch-rarity-' + key + ': var(--ea-rarity-' + key + ')'));
    assert.ok(css.includes('--shop-rarity: var(--ea-rarity-' + key + ')'));
    if (key !== 'transcendent') {
        assert.equal(RUNE_RARITY_FRAME_TOKENS[key].border, hex);
        assert.equal(RUNE_RARITY_FRAME_TOKENS[key].pipFill, hex);
    }
}
assert.ok(RARITY_TOKENS.cursed);
console.log('PASS 22 tokens, CSS/JS/rune colors, min text ' + Math.min(...ratios).toFixed(2) + ':1, CTA ' + cta.toFixed(2) + ':1');

const plateHtml = model => renderAmmoPlateHtml(model, { sprite: 'fixture.png' });
const plainText = html => html.replace(/<[^>]+>/g, '').replace(/\s/g, '');
const systemEmoji = /[\p{Extended_Pictographic}\uFE0F]/u;
for (const recipe of [
    { damage: 0 },
    { damage: 8, wind: 1, multicast: 8 },
    { damage: 10, type: 'flying_sword', multicast: 50 },
]) {
    const model = buildAmmoPlateModel(recipe);
    assert.equal(model.dmg, recipe.damage);
    assert.equal(model.hits, 1);
    assert.equal(model.axes[1].value, 0);
    assert.equal(model.statsBadge, '伤' + recipe.damage);
    assert.ok(plateHtml(model).includes('<strong>' + recipe.damage + '</strong>'));
    assert.doesNotMatch(plateHtml(model), /×1|连射/);
}
const fire = { damage: 42, multicast: 2, _marbleRarity: 'rare' };
const many = { ...fire, pyro: 8, cryo: 4, venom: 1, bounce: 5, pierce: 3, scatter: 6 };
for (const depth of [1, 20, 100]) {
    const model = buildAmmoPlateModel(many, 0, { depth });
    assert.equal(model.rarity, resolveMarbleTier(many));
    assert.equal(model.rarity, 'rare');
    assert.deepEqual(model.axes.map(axis => axis.key), ['damage', 'multicast', 'bounce', 'pierce', 'scatter', 'elements']);
    assert.deepEqual(model.axes.map(axis => axis.color), ['#ef4444', '#60a5fa', '#f472b6', '#a855f7', '#f59e0b', '#fb923c']);
    const fp = getStarThresholds('firepower', depth);
    const path = getStarThresholds('ballistics', depth);
    assert.deepEqual(model.axes.map(axis => axis.stars), [
        scoreToExactStars(42, fp), scoreToExactStars(2 * 3.5, fp),
        scoreToExactStars(5, path), scoreToExactStars(3 * 2, path), scoreToExactStars(6 * 2.6, path),
        model.starProfile.elements.exactStars,
    ]);
    const html = plateHtml(model);
    assert.equal(plainText(html), '×342');
    assert.match(html, /ea-plate-head[\s\S]*<b class="ea-atk-multi">×3<\/b>\s*<svg[^>]*data-icon="damage"[^>]*color="#ef4444"[\s\S]*<strong>42<\/strong>/);
    assert.equal((html.match(/<polygon /g) || []).length, 3);
    assert.match(html, /class="ea-radar-dial"[^>]*fill="rgba\(7, 10, 18, 0.78\)"/);
    assert.match(html, /class="ea-radar-midline"[^>]*stroke-dasharray="2 2"/);
    assert.equal((html.match(/<line /g) || []).length, 6);
    assert.match(html, /<g stroke="rgba\(148, 163, 184, 0.09\)" stroke-width="0.6">/);
    assert.doesNotMatch(html, /ea-radar-ring|<path d="M54 48L/);
    assert.match(html, /class="ea-radar-profile"[^>]*fill-opacity="0.28"[^>]*stroke-width="1.5"/);
    assert.equal((html.match(/class="ea-radar-point"[^>]*r="2.5"/g) || []).length, 6);
    assert.equal((html.match(/class="ea-radar-axis is-active"/g) || []).length, 6);
    assert.match(html, /class="ea-radar-profile" points="(?:[\d.]+,[\d.]+ ){5}[\d.]+,[\d.]+"/);
    assert.doesNotMatch(html, /ea-rarity|ea-plate-shape|<text|NaN|undefined|候选|已选/);
    for (const axis of model.axes) {
        assert.ok(html.includes('data-axis="' + axis.key + '" data-stars="' + axis.stars + '"'));
        assert.ok(html.includes(renderAttrSvgIcon(axis.icon, { size: 13, color: axis.color })));
    }
    assert.deepEqual(model.allChips, []);
}
const empty = buildAmmoPlateModel({ damage: 0 });
assert.equal(empty.axes[5].color, '#64748b');
function radarGeometry(model, activeCount) {
    const radar = plateHtml(model).split('<svg class="ea-radar"')[1].split('<div class="ea-plate-chips">')[0];
    assert.equal((radar.match(/class="ea-attr-icon"/g) || []).length, activeCount);
    assert.equal((radar.match(/class="ea-radar-point"/g) || []).length, activeCount);
    assert.equal((radar.match(/r="2" fill="rgba\(100, 116, 139, 0.30\)"/g) || []).length, 6 - activeCount);
    const points = radar.match(/class="ea-radar-profile" points="([^"]+)"/)[1].split(' ');
    assert.equal(points.length, 6);
    points.forEach((point, i) => {
        const [x, y] = point.split(',').map(Number);
        const axis = model.axes[i];
        const expectedRadius = axis.value > 0 ? Math.max(8, 34 * axis.stars / 5) : 3.4;
        assert.ok(Math.abs(Math.hypot(x - 54, y - 48) - expectedRadius) < 0.01, axis.key);
    });
}
assert.doesNotMatch(plateHtml(empty), /is-active/);
radarGeometry(empty, 0);
radarGeometry(buildAmmoPlateModel({ damage: 1 }, 0, { depth: 100 }), 1);
radarGeometry(buildAmmoPlateModel({ damage: 50, bounce: 1 }), 2);
radarGeometry(buildAmmoPlateModel(many), 6);
assert.match(plateHtml(empty), /ea-plate-check" aria-hidden="true"><\/span>/);
for (const [key, color] of Object.entries({ pyro: '#fb923c', cryo: '#67e8f9', lightning: '#facc15', venom: '#4ade80' })) {
    const axis = buildAmmoPlateModel({ damage: 12, pyro: 1, [key]: 12 }).axes[5];
    assert.equal(axis.icon, key);
    assert.equal(axis.color, color);
}
const cap = { damage: 50, multicast: 50, scatter: 50 };
assert.equal(buildAmmoPlateModel(cap).statsBadge, '伤50 ×51');
assert.equal(plainText(plateHtml(buildAmmoPlateModel(cap))), '×5150');
console.log('PASS damage=0, locked single, 50×51, six axes, one guide, inactive dots, depth 1/20/100 and dominant element');

const forms = { solar: 2, permafrost: 1, tesla: 1, plague: 1, cluster: 1, sword: 1, wind: 1, prism: 1 };
for (const [i, rank] of ['Ⅰ', 'Ⅱ', 'Ⅲ'].entries()) {
    const fused = buildAmmoPlateModel({ damage: 1, _ammoFusion: { tier: i + 1 } });
    assert.equal(plainText(plateHtml(fused)), '1融合' + rank);
}
const rich = { ...many, _ammoFusion: { tier: 2 }, _refine: { forms }, _refinementMastery: { pyro: { level: 2 } },
    overcharge: 1, laser: 1, echo: 1, matryoshka: 1, explosive: 1 };
const plate = buildAmmoPlateModel(rich);
assert.deepEqual(plate.chips, plate.allChips.slice(0, 3));
assert.equal(plate.chips.length, 3);
assert.deepEqual(plate.allChips.map(c => c.text).sort(), [
    '融合Ⅱ', '熔核Ⅱ', '冰棺Ⅰ', '磁暴Ⅰ', '瘟疫Ⅰ', '星雨Ⅰ', '飞剑Ⅰ', '疾风Ⅰ', '棱镜Ⅰ',
    '超载', '激光', '回响', '套娃', '爆破', '余烬Ⅱ',
].sort());
assert.equal(plainText(plateHtml(plate)), '×342' + plate.chips.map(c => c.text).join(''));
const special = buildAmmoPlateModel({ rainbow: true, wind: 1, flying_sword: 1 });
assert.deepEqual(special.chips.map(c => c.text).sort(), ['疾风', '飞剑', '棱镜'].sort());
const summary = renderAmmoPlateHtml(plate, { status: '第 1 槽', sprite: '', readOnly: true });
for (const chip of plate.allChips) assert.ok(summary.includes(chip.label));
assert.doesNotMatch(summary, /<button|tabindex/);
const legacy = renderBulletCardHtml(many);
assert.ok(legacy.includes('vbc-card') && legacy.includes('vbc-star-fill-layer'));
assert.ok(!plainText(legacy).includes(buildAmmoPlateModel(many).shapeLabel));
assert.ok(!plainText(summary).includes(plate.shapeLabel));
const oldSummary = renderAmmoPlateHtml({ dmg: 0, extraMulticast: 0, allChips: [{ label: '火焰 3' }] },
    { status: '第 1 槽', sprite: '', readOnly: true });
assert.equal(plainText(oldSummary), '第1槽0火焰3');
const detail = buildBulletAnatomyModel(rich);
assert.ok(detail.dimensions.some(group => group.chips.some(chip => chip.key === 'venom')));
const anatomy = renderBulletAnatomyHtml(detail);
assert.match(anatomy, /vbc-star-fill-layer/);
assert.match(anatomy, /data-icon="pierce"[^>]*color="#a855f7"/);
assert.match(anatomy, /data-icon="bounce"[^>]*color="#f472b6"/);
assert.match(anatomy, /熔核Ⅱ/);
const glyphs = new Set();
for (const [key, ink] of Object.entries({
    damage: '#ef4444', multicast: '#60a5fa', bounce: '#f472b6', pierce: '#a855f7', scatter: '#f59e0b',
    pyro: '#fb923c', cryo: '#67e8f9', lightning: '#facc15', venom: '#4ade80', laser: '#38bdf8',
    overcharge: '#22d3ee', explosive: '#fb683c', echo: '#e2e8f0', fusion: '#efc75a', anvil: '#efc75a',
})) {
    const icon = renderAttrSvgIcon(key);
    assert.ok(icon.includes('color="' + ink + '"'), key);
    const drawing = icon.match(/^<svg[^>]*>(.+)<\/svg>$/)[1];
    assert.match(drawing, /<path|<circle/);
    assert.ok(!glyphs.has(drawing), 'duplicate icon: ' + key);
    glyphs.add(drawing);
}
for (const html of [plateHtml(plate), legacy, summary, anatomy, read('ui/bullet_card.js'), read('pixel/dom_cards.js')]) {
    assert.ok(!systemEmoji.test(html), 'unexpected system emoji: ' + html.match(systemEmoji)?.[0]);
}
for (const chip of buildCompactBulletAttrChips(rich, { maxChips: 32 })) {
    if (chip.key === 'more') continue;
    assert.match(chip.iconSrc, /^data:image\/svg\+xml/);
    assert.ok(decodeURIComponent(chip.iconSrc).includes('data-icon="' + chip.key + '"'));
}
assert.deepEqual(EMOJI_ICON['\u2197'], ['arrow', 'arcane']);
assert.deepEqual(EMOJI_ICON['\u{1F504}'], ['bounce', 'rose']);
assert.deepEqual(EMOJI_ICON['\u23E9'], ['speed', 'ice']);
console.log('PASS mechanism-only tags, refinement names, SVG icons, emoji-free anatomy and read-only details');

// 用真实构卡函数注册事件，分别派发按键与浏览器随后生成的原生 click。
function element(tag) {
    return {
        tag, children: [], dataset: {}, attributes: {}, listeners: {},
        appendChild(child) { this.children.push(child); },
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(type, handler) { this.listeners[type] = handler; },
        closest() { return tag === 'button' ? this : null; },
        getContext() { return null; },
        toDataURL() { return 'data:image/png;base64,AA=='; },
    };
}

const originalDocument = globalThis.document;
try {
    globalThis.document = { createElement: element };
    for (const [recipe, effects] of [
        [{ damage: 1, explosive: false, overcharge: 0 }, []],
        [{ explosive: true }, ['explosive']],
        [{ overcharge: '1' }, ['overcharge']],
        [{ refinedForm: 'solar' }, ['transcendent']],
        [{ _refine: { forms: { solar: 1 } }, explosive: 2 }, ['transcendent', 'explosive']],
        [{ refinedForm: 'tesla', overcharge: 1 }, ['transcendent', 'overcharge']],
        [{ overcharge: 1, explosive: true }, ['explosive', 'overcharge']],
        [rich, ['transcendent', 'overcharge', 'explosive']],
    ]) {
        for (const selected of [false, true]) {
            const card = buildPixelAmmoCard({ recipe, selected });
            assert.equal(card.className.split(' ').includes('is-selected'), selected);
            assert.doesNotMatch(card.className, /is-fx-/);
            assert.ok(!Object.keys(card.dataset).some(key => key.startsWith('fx')));
            const html = card.children[0].innerHTML;
            const [, socket, content] = html.match(/(<span class="ea-marble-socket[^>]*>)([\s\S]*?)<\/span>/);
            const rings = content.match(/<svg class="ea-socket-ring-fx" viewBox="0 0 64 64" aria-hidden="true">[\s\S]*?<\/svg>/g) || [];
            assert.equal(rings.length, effects.length ? 1 : 0);
            assert.equal((html.match(/ea-socket-ring-fx/g) || []).length, rings.length);
            const layers = [...(rings[0] || '').matchAll(/<g data-socket-fx="([^"]+)">/g)].map(match => match[1]);
            assert.deepEqual(layers.sort(), [...effects].sort());
            for (const name of ['transcendent', 'overcharge', 'explosive']) {
                assert.equal(socket.includes(' is-fx-' + name), effects.includes(name));
                assert.equal(socket.includes('data-fx-' + name + '="true"'), effects.includes(name));
            }
        }
    }
    const fromProfile = { ...plate, recipe: {}, starProfile: { specials: [{ isRefine: true }] } };
    assert.match(plateHtml(fromProfile), /class="ea-marble-socket is-fx-transcendent"/);
    for (const key of ['explosive', 'overcharge', 'laser', 'echo', 'matryoshka']) {
        assert.ok(plateHtml(buildAmmoPlateModel({ [key]: 1 })).includes('data-mechanism="' + key + '"'));
    }
    assert.match(plateHtml(plate), /data-mechanism="refine"/);
    assert.match(plateHtml(plate), /data-mechanism="fusion"/);
    console.log('PASS all 8 socket ring combinations in both selection states, neutral outer frames and mechanism chips');
    for (const pixel of [true, false]) {
        let toggles = 0;
        let views = 0;
        const card = buildPixelAmmoCard({
            recipe: fire, globalIdx: 4, selected: true, order: 2, pixel,
            onToggle() { toggles++; },
            onInspect(recipe) { assert.equal(recipe, fire); views++; },
        });
        const [body, info] = card.children;
        assert.equal(card.dataset.rarity, 'rare');
        assert.ok(card.dataset.tier);
        assert.equal(body.attributes.role, 'button');
        assert.equal(body.attributes['aria-pressed'], 'true');
        assert.match(body.attributes['aria-label'], /第2个装填/);
        assert.match(body.innerHTML, /ea-plate-check" aria-hidden="true"><svg/);
        assert.equal(plainText(body.innerHTML), '×342');
        assert.match(body.innerHTML, /ea-plate-head[\s\S]*ea-plate-readout[\s\S]*ea-plate-chips/);
        assert.doesNotMatch(body.innerHTML, /<button|vbc-rail|ea-rarity|候选|已选|font-size:\s*[89]px/);
        assert.equal(info.tag, 'button');
        assert.equal(info.dataset.vbcInfoBtn, 'true');
        assert.equal(info.textContent, '详');
        for (const key of ['Enter', ' ']) {
            let stopped = 0;
            const event = { target: info, key, stopPropagation() { stopped++; } };
            info.listeners.keydown(event);
            info.listeners.keyup(event);
            info.onclick(event);
            assert.equal(stopped, 3);
            body.onkeydown(event);
            body.onclick(event);
        }
        assert.equal(views, 2);
        assert.equal(toggles, 0);
        body.onclick({ target: body });
        body.onkeydown({ target: body, key: 'Enter', preventDefault() {} });
        body.onkeydown({ target: body, key: ' ', preventDefault() {} });
        assert.equal(toggles, 3);
    }
} finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
}
console.log('PASS three zones, two independent controls, click/Enter/Space isolation in both themes');

const selection = read('ui_system.js');
assert.match(selection, /newRecipes\.concat\(chargedRecipes\)/);
assert.match(selection, /selectedIndices\.indexOf\(globalIdx\)\s*\+\s*1/);
assert.match(css, /\.replace-ammo-scroll-wrap\s*\{[^}]*grid-template-columns:\s*repeat\(2,/);
assert.match(css, /\.ea-plate\.is-selected\s*\{[^}]*border-color:\s*var\(--ea-border-selected\)/);
assert.doesNotMatch(css, /\.ea-plate\b[^{}]*(?:is-fx-|data-fx-|data-socket-fx)|--fx-(?:metal|corner|inset)/);
assert.match(css, /\.ea-marble-socket\s*\{[^}]*overflow:\s*visible/);
assert.match(css, /\.ea-socket-ring-fx\s*\{[^}]*inset:\s*-6px;[^}]*pointer-events:\s*none;[^}]*overflow:\s*visible/);
assert.match(css, /\.ea-rarity::before\s*\{[^}]*width:\s*3px/);
assert.match(css, /#confirm-selection-btn:enabled\s*\{[^}]*var\(--ea-cta-primary-bg\)/);
assert.match(css, /\.ea-plate-check\s*\{[^}]*width:\s*22px;[^}]*height:\s*22px/);
assert.match(css, /\.ea-plate \.vbc-stats-inline strong\s*\{[^}]*#ef4444/);
assert.match(css, /\.ea-plate \.ea-atk-multi\s*\{[^}]*#60a5fa[^}]*800 12px/);
assert.match(css, /\.ea-plate-head \.ea-atk-badge\s*\{[^}]*justify-content:\s*flex-end/);
assert.match(css, /\.ea-plate \.vbc-info-btn\s*\{[^}]*top:\s*auto !important;[^}]*bottom:\s*0 !important;[^}]*right:\s*0 !important;[^}]*width:\s*44px;[^}]*height:\s*44px;[^}]*align-items:\s*flex-end/);
assert.match(css, /\.ea-plate-body \.ea-plate-chips\s*\{[^}]*justify-content:\s*flex-start;[^}]*padding-right:\s*44px/);
const replaceUI = selection.slice(selection.indexOf('    ui_renderReplaceAmmoUI() {'), selection.indexOf('    ui_toggleReplaceAmmoCard('));
assert.match(replaceUI, /还差 .* 枚.*装填出战/);
assert.match(replaceUI, /selection-rune-entry.*anvil/);
assert.doesNotMatch(replaceUI, /跳过替换|按选择顺序装填|跳过保留现役/);
for (const selector of ['#selection-mode-label', '#selection-mode-subtitle', '.selection-choice-strip', '#selection-action-hint', '#replace-ammo-skip-btn']) {
    assert.ok(css.split('}').some(rule => rule.includes('#phase-selection.is-replace-ammo') && rule.includes(selector)
        && /display:\s*none\s*!important/.test(rule)), selector);
}
assert.match(css, /\.ea-plate-head\s*\{[^}]*grid-template-columns:\s*24px minmax\(0, 1fr\);/);
assert.match(css, /#bullet-anatomy-overlay \.vbc-anatomy-list\s*\{[^}]*padding-bottom:\s*12px/);
const microText = /(?:font-size:\s*|font:\s*(?:\d+\s+)?|text-\[)[89](?:\.\d+)?px/;
assert.doesNotMatch(kit + css, microText);
for (const name of ['boss_pack_reward_ui', 'hud', 'workshop_hall_ui', 'rune_launcher', 'rune_anvil_ui', 'run_shop', 'shop', 'game_over']) {
    const source = read('ui/' + name + '.js');
    assert.match(source, /var\(--ea-|RARITY_TOKENS/, name);
    assert.doesNotMatch(source, microText, name);
}
console.log('PASS selection layout and shared semantics across 8 UI modules');
