import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MULTI_STEM_NAMES, resolveMultiStemMix } from '../src/audio/bgm_multi_stem.js';
import { rig } from './bgm_node_rig.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = path.join(ROOT, 'assets', 'audio', 'multi_stems', 'manifest.json');

function sha16(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
}

// 1. Asset & Manifest Integrity (16/16 OGG files, OggS magic, SHA-256 match)
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.totalFiles, 16);
assert.deepEqual(manifest.stemNames, [...MULTI_STEM_NAMES]);
let sumBytes = 0;
for (const scene of ['sanctuary', 'combat', 'boss_calm', 'boss_rage']) {
    const t = manifest.tracks[scene];
    assert.ok(t, `missing track ${scene}`);
    assert.ok(t.bpm >= 90 && t.bpm <= 150, `invalid bpm for ${scene}`);
    assert.ok(t.durationSec >= 40 && t.durationSec <= 70, `invalid duration for ${scene}`);
    for (const s of MULTI_STEM_NAMES) {
        const entry = t.stems[s];
        assert.ok(entry?.url, `missing url ${scene}/${s}`);
        const abs = path.join(ROOT, entry.url);
        assert.ok(fs.existsSync(abs), `missing file ${entry.url}`);
        const buf = fs.readFileSync(abs);
        assert.equal(buf.subarray(0, 4).toString('ascii'), 'OggS', `invalid OggS header ${entry.url}`);
        assert.equal(buf.length, entry.bytes, `byte mismatch ${entry.url}`);
        assert.equal(sha16(buf), entry.sha256, `sha256 mismatch ${entry.url}`);
        sumBytes += buf.length;
    }
}
assert.equal(sumBytes, manifest.totalBytes, 'manifest totalBytes mismatch');
console.log(`PASS assets 16/16 OggS verified (${(sumBytes / 1024 / 1024).toFixed(2)} MB)`);

// 2. Pure vertical mix curves
const sUnified = resolveMultiStemMix('sanctuary', 3, 'unified');
assert.equal(sUnified.trackKey, 'combat');
assert.equal(sUnified.gains.drums, 0);
const sFour = resolveMultiStemMix('sanctuary', 3, 'four_masters');
assert.equal(sFour.trackKey, 'sanctuary');
let prevDrum = -1;
for (let lv = 0; lv <= 5; lv++) {
    const c = resolveMultiStemMix('combat', lv, 'unified');
    assert.ok(c.gains.drums >= prevDrum, `non-monotonic combat drums at L${lv}`);
    prevDrum = c.gains.drums;
}
assert.ok(resolveMultiStemMix('combat', 0).gains.drums === 0);
assert.ok(resolveMultiStemMix('combat', 3).gains.drums === 1.0);
assert.ok(resolveMultiStemMix('combat', 5).gains.drums > 1.1);
console.log('PASS vertical mix curves');

// 3. Full HybridMusicController + MultiStemLayerEngine runtime lifecycle
const mockFetch = async (url) => {
    const clean = String(url).replace(/^\/+/, '');
    const abs = path.join(ROOT, clean);
    if (!fs.existsSync(abs)) return { ok: false, status: 404 };
    const buf = fs.readFileSync(abs);
    return {
        ok: true,
        status: 200,
        json: async () => JSON.parse(buf.toString('utf8')),
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
};

const r = rig('high', mockFetch);
const { music } = r;
const prodManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'audio', 'manifest.json'), 'utf8'));

// 3a. Legacy default loadManifest(manifest) does NOT auto-activate multiStems (100% backward compatible)
await music.loadManifest(prodManifest, { samples: false });
assert.equal(music.getMultiStemStatus().loaded, false, 'legacy loadManifest must not force multiStems');

// 3b. Production opt-in loadManifest(manifest, { multiStems: true }) activates 4-stem studio engine
await music.loadManifest(prodManifest, { samples: false, multiStems: true });
// Allow background preload of remaining 3 tracks to settle
await new Promise((r) => setTimeout(r, 80));
const st0 = music.getMultiStemStatus();
assert.equal(st0.loaded, true);
assert.equal(st0.readyTracks.length, 4, `expected 4 ready tracks, got ${st0.readyTracks}`);

// Start in Sanctuary (unified -> combat track, drums = 0)
music.setSceneMode('sanctuary');
music.start();
r.advance(0.2);
let st = music.getMultiStemStatus();
assert.equal(st.active, true);
assert.equal(st.trackKey, 'combat', 'unified Sanctuary must run on combat 4-stem master');
assert.equal(st.stems.drums.gain, 0, 'unified Sanctuary must mute drums');
const sanctuaryGroup = music.stems.multiStem.activeGroup;

// Transition Sanctuary -> Combat (unified -> ZERO song switch, SAME activeGroup, drums drop in!)
music.setIntensityLevel(3);
music.setSceneMode('combat');
r.advance(0.6);
st = music.getMultiStemStatus();
assert.strictEqual(music.stems.multiStem.activeGroup, sanctuaryGroup, 'Sanctuary -> Combat must NOT restart track in unified layout');
assert.equal(st.trackKey, 'combat');
assert.equal(st.stems.drums.gain, 1.0, 'Combat L3 must bring drums to 1.0');
assert.equal(st.disconnectedGroups, 0);

// Intensity L0 -> L5 vertical sweep
music.setIntensityLevel(0);
assert.equal(music.getMultiStemStatus().stems.drums.gain, 0);
music.setIntensityLevel(5);
assert.ok(music.getMultiStemStatus().stems.drums.gain > 1.1);

// Pause Veil
music.pauseVeil(true);
assert.equal(music.getMultiStemStatus().pauseVeil, true);
assert.ok(music.getMultiStemStatus().stems.drums.gain < 0.35);
music.pauseVeil(false);
assert.equal(music.getMultiStemStatus().pauseVeil, false);

// Solo / Mute / Override
music.setMultiStemSolo('drums');
assert.equal(music.getMultiStemStatus().stems.other.gain, 0);
assert.ok(music.getMultiStemStatus().stems.drums.gain > 0.5);
music.resetMultiStemOverrides();
assert.ok(music.getMultiStemStatus().stems.other.gain > 0.8);

// Horizontal staggered transition: Combat -> Boss Calm -> Boss Rage
music.setSceneMode('boss');
r.advance(2.0);
st = music.getMultiStemStatus();
assert.equal(st.trackKey, 'boss_calm');
assert.ok(st.disconnectedGroups >= 1, 'old combat group must cleanly disconnect');

music.setRage(true);
r.advance(2.5);
st = music.getMultiStemStatus();
assert.equal(st.trackKey, 'boss_rage');
assert.ok(st.disconnectedGroups >= 2, 'old boss_calm group must cleanly disconnect');

// Switch to four_masters layout -> Sanctuary uses dedicated 96 BPM master
music.setMultiStemLayout('four_masters');
music.setSceneMode('sanctuary');
r.advance(2.0);
st = music.getMultiStemStatus();
assert.equal(st.trackKey, 'sanctuary');
assert.equal(st.bpm, 96);

// Clean dispose -> 0 active, 0 fading, 0 leaked WebAudio nodes!
await r.cleanup();
assert.equal(music.stems.multiStem.isActive(), false);
assert.equal(music.stems.multiStem.fadingGroups.size, 0);
console.log('PASS v22x 4-stem AI master engine lifecycle, unified & 4-master transitions, pauseVeil, solo/mute, and zero leaks');
