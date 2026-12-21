import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

// The home panel contains nested divs. Stop at its own closing tag, not the
// first child's closing tag or the start of an unrelated game phase.
function homePanel() {
    const start = markup.search(/<div\b[^>]*\sid=["']phase-meta["']/i);
    assert.notEqual(start, -1, 'Missing #phase-meta');
    const panel = markup.slice(start);
    let depth = 0;
    for (const tag of panel.matchAll(/<\/?div\b[^>]*>/gi)) {
        depth += tag[0].startsWith('</') ? -1 : 1;
        if (depth === 0) return panel.slice(0, tag.index);
    }
    assert.fail('Unclosed #phase-meta');
}

test('master stylesheet loads after the pinned instrument stylesheet', () => {
    const sheets = [...markup.matchAll(/<link\b[^>]*>/gi)]
        .map(([tag]) => tag)
        .filter(tag => /\srel=["']stylesheet["']/i.test(tag))
        .map(tag => tag.match(/\shref=["']([^"']+)["']/i)?.[1]);
    const instruments = sheets.indexOf('src/styles/diegetic_instruments.css?v=20261208-v174');
    assert.ok(instruments >= 0, 'Missing pinned instrument stylesheet');
    const master = sheets.findIndex(url => url?.split('?')[0] === 'src/styles/alch_ui_master.css');
    assert.ok(master > instruments, 'Master stylesheet missing or loaded too early');
    assert.ok(read('src/styles/alch_ui_master.css').trim(), 'Empty master stylesheet');
});

test('CRT starts off unless the saved preference is explicitly true', () => {
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
        .map(match => match[1].replace(/\/\*[\s\S]*?\*\//g, ''));
    const optIn = /^\s*(?:let|const|var)\s+isCrtOn\s*=\s*localStorage\.getItem\(\s*['"]ea_crt_enabled['"]\s*\)\s*===\s*['"]true['"]\s*;/m;
    assert.ok(scripts.some(script => optIn.test(script)), 'CRT must be opt-in');
});

test('document title and home footer both show Ver 17.7', () => {
    assert.match(markup, /<title>[^<]*\bVer 17\.7(?![\d.])[^<]*<\/title>/i);
    assert.match(homePanel(), /<div\b[^>]*\sid=["']meta-version-footer["'][^>]*>\s*Ver 17\.7\s*<\/div>/);
});

test('primary CTA tokens use brass and dark ink across declarations', () => {
    const css = read('src/ui/kit/tokens.css').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [token, expected] of [['--ea-cta-primary-bg', '#d4a644'], ['--ea-cta-primary-text', '#140d05']]) {
        const declarations = [...css.matchAll(new RegExp(token + '\\s*:\\s*([^;}]+)', 'g'))];
        assert.ok(declarations.length, 'Missing ' + token);
        for (const [, value] of declarations) assert.equal(value.trim().toLowerCase(), expected, token);
    }
});

for (const path of ['src/styles/workshop_hall_diegetic.css', 'src/ui/workshop_hall_ui.js']) {
    test(path + ' has no legacy mint CTA color', () => {
        assert.doesNotMatch(read(path), /#4ec796/i);
    });
}

test('home panel contains no raw emoji', () => {
    const home = homePanel();
    assert.match(home, /\sid=["']meta-start-button["']/);
    assert.doesNotMatch(home, /\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3/u);
});
