import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');

// Include the root's own classes and all nested children, but not adjacent overlays.
function section(id) {
    const opening = new RegExp(`<div\\b[^>]*\\sid=["']${id}["']`, 'i').exec(html);
    assert.ok(opening, 'Missing #' + id);
    const tags = /<\/?div\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    tags.lastIndex = opening.index;
    let depth = 0;
    for (const tag of html.matchAll(tags)) {
        depth += tag[0].startsWith('</') ? -1 : 1;
        if (depth === 0) return html.slice(opening.index, tag.index + tag[0].length);
    }
    assert.fail('Unclosed #' + id);
}

function method(file, name) {
    const source = read(file);
    const start = source.search(new RegExp('^    ' + name + '\\s*\\(', 'm'));
    assert.notEqual(start, -1, file + ' missing ' + name);
    const body = source.slice(start).match(/^[\s\S]*?^    \},?\s*$/m);
    assert.ok(body, 'Missing end of ' + name);
    return body[0].replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
}

function forbid(source, pattern, scope) {
    const hit = source.match(pattern);
    if (hit) assert.fail(scope + ' contains ' + hit[0]);
}

const checks = [
    ['G-DIEG-W11-1', () => {
        const nativeConfirm = /\bwindow\s*\.\s*confirm\s*\(/;
        forbid(read('src/ui/rune_launcher.js'), nativeConfirm, 'rune_launcher.js');
        forbid(section('phase-pause'), nativeConfirm, '#phase-pause');
        const modal = method('src/ui_system.js', 'ui_showConfirmModal');
        assert.match(modal, /\bonCancel\b/);
        assert.match(modal, /\bonCancel\s*(?:\?\.)?\s*\(|\b\w+\(\s*onCancel\s*\)/,
            'onCancel must be invoked or passed to the completion handler');
    }],
    ['G-DIEG-W11-2', () => {
        const workshop = read('src/styles/workshop_flow.css');
        assert.match(workshop, /#phase-gathering\s+\.workshop-hud\s*\{/);
        forbid(workshop, /--ws-cyan|#(?:67e8f9|06162c|0d1e2d)|rgba\(\s*6,\s*16,\s*28,/i, 'workshop_flow.css');
    }],
    ['G-DIEG-W11-3', () => {
        const stats = method('src/ui/hud.js', 'ui_updateDamageStats');
        forbid(stats, /\brounded\b|bg-slate-9[05]0|border-slate-700\/80/, 'ui_updateDamageStats');
        const classLists = [...stats.matchAll(/\.className\s*=\s*["']([^"']+)["']/g)]
            .map(([, value]) => value.split(/\s+/));
        for (const required of [
            ['damage-dps-pill', 'alch-lcd'],
            ['alch-tube'],
            ['damage-round-overview', 'alch-riveted-panel'],
            ['damage-shot-card'],
            ['damage-nav-btn'],
        ]) {
            assert.ok(classLists.some(classes => required.every(token => classes.includes(token))),
                'Missing .' + required.join('.'));
        }
        assert.match(stats, /dataset\.damageOverview\s*=/);
        assert.match(stats, /dataset\.shotIndex\s*=/);
    }],
    ['G-DIEG-W11-4', () => {
        for (const id of ['phase-truth-book', 'rune-picker-overlay']) {
            const content = section(id);
            for (const [, classes] of content.matchAll(/\sclass\s*=\s*["']([^"']*)["']/gi)) {
                forbid(classes, /\b(?:backdrop-blur-sm|rounded-t-2xl|rounded-2xl)\b/, '#' + id);
                if (/\btext-cyan-400\b/.test(classes)) forbid(classes, /\bdrop-shadow\b/, '#' + id);
            }
        }
    }],
    ['G-DIEG-W11-5', () => {
        const path = 'src/styles/diegetic_instruments.css';
        const css = read(path).replace(/\/\*[\s\S]*?\*\//g, '');
        const links = html.match(/<link\b[^>]*>/gi) || [];
        const linked = links.some(tag => /\srel=["']stylesheet["']/i.test(tag)
            && /\shref=["'](?:\.\/|\/)?src\/styles\/diegetic_instruments\.css\?v=20261208-v174["']/.test(tag));
        assert.ok(linked, 'Missing versioned instrument stylesheet');
        const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)];
        for (const name of ['lcd', 'tube', 'toggle', 'slider', 'riveted-panel']) {
            const token = new RegExp('\\.alch-' + name + '(?![\\w-])');
            assert.ok(rules.some(([, selector, body]) => token.test(selector) && body.includes(':')),
                'Missing .alch-' + name);
        }
        const reset = rules.some(([, selector, body]) => /\.pause-volume-slider\s*(?:,|$)/.test(selector)
            && /(?:^|;)\s*appearance\s*:\s*none\s*(?:!important\s*)?(?:;|$)/i.test(body));
        assert.ok(reset, 'Missing .pause-volume-slider appearance reset');
        assert.match(css, /@media[^{]*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/);
    }],
];

let passed = 0;
for (const [id, run] of checks) {
    try {
        run();
        console.log('PASS', id);
        passed++;
    } catch (error) {
        console.error('FAIL', id, error.message.slice(0, 250));
        process.exitCode = 1;
    }
}
console.log('G-DIEG Wave 11: ' + passed + '/' + checks.length + ' passed');
