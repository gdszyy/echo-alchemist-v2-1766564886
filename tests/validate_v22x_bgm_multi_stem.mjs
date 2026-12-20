import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MULTI_STEM_MANIFEST_URL, MULTI_STEM_NAMES, resolveMultiStemMix } from '../src/audio/bgm_multi_stem.js';
import { rig } from './bgm_node_rig.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = path.join(ROOT, 'assets', 'audio', 'astra_ost', 'manifest.json');

function sha256(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

// 1. Asset & Manifest Integrity (16/16 OGG files, OggS magic, SHA-256 match)
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
assert.equal(MULTI_STEM_MANIFEST_URL, 'assets/audio/astra_ost/manifest.json');
assert.equal(manifest.defaultLayout, 'four_masters');
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.totalFiles, 16);
assert.deepEqual(manifest.stemNames, [...MULTI_STEM_NAMES]);
let sumBytes = 0;
for (const scene of ['sanctuary', 'combat', 'boss_calm', 'boss_rage']) {
    const t = manifest.tracks[scene];
    assert.ok(t, `missing track ${scene}`);
    assert.equal(t.bars, 32);
    assert.ok(t.bpm >= 90 && t.bpm <= 150, `invalid bpm for ${scene}`);
    assert.ok(t.durationSec >= 55 && t.durationSec <= 68, `invalid duration for ${scene}`);
    for (const s of MULTI_STEM_NAMES) {
        const entry = t.stems[s];
        assert.equal(entry?.url, `assets/audio/astra_ost/${scene}/${s}.ogg`);
        const abs = path.join(ROOT, entry.url);
        assert.ok(fs.existsSync(abs), `missing file ${entry.url}`);
        const buf = fs.readFileSync(abs);
        assert.equal(buf.subarray(0, 4).toString('ascii'), 'OggS', `invalid OggS header ${entry.url}`);
        assert.equal(buf.length, entry.bytes, `byte mismatch ${entry.url}`);
        assert.equal(sha256(buf), entry.sha256, `sha256 mismatch ${entry.url}`);
        sumBytes += buf.length;
    }
}
assert.equal(sumBytes, manifest.totalBytes, 'manifest totalBytes mismatch');
console.log(`PASS assets 16/16 OggS verified (${(sumBytes / 1024 / 1024).toFixed(2)} MB)`);

assert.equal(manifest.tracks.sanctuary.frames, manifest.tracks.combat.frames);
execFileSync('python', ['-B', '-X', 'utf8', 'tests/astra_ost_metrics.py'], { cwd: ROOT, stdio: 'inherit' });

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

const prodManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/manifest.json'), 'utf8'));
const legacy = rig('high', async () => ({ok:false}));
await legacy.music.loadManifest(prodManifest);
assert.equal(legacy.music.getMultiStemStatus().loaded, false);
await legacy.cleanup();

// Deliberately hold the last decode. Even after 8 seconds no other music may play.
const requests = [];
const gate = Promise.withResolvers();
const r = rig('high', async url => {
    requests.push(url);
    if (url.endsWith('sanctuary/other.ogg')) await gate.promise;
    return mockFetch(url);
});
const { music, synth, ctx } = r;
let starts = 0;
const start = synth.start.bind(synth);
synth.start = () => { starts++; start(); };
r.sm._appliedPackSource = prodManifest;
const pending = music.loadManifest(prodManifest, { multiStems: true });
music.start();
await new Promise(resolve => setImmediate(resolve));
r.advance(8);
assert.equal(music.getStatus().activeSource, 'loading');
assert.equal(starts, 0);
assert.equal(ctx.sources.size, 0);
gate.resolve();
await pending;
await music.loadManifest(prodManifest); // A late shared pack cannot replace the native source.
assert.deepEqual(requests, [MULTI_STEM_MANIFEST_URL,
    ...MULTI_STEM_NAMES.map(k => `assets/audio/astra_ost/sanctuary/${k}.ogg`)]);
const engine = music.stems.multiStem;
const status = () => music.getMultiStemStatus();
assert.equal(status().trackKey, 'sanctuary');
assert.equal(ctx.sources.size, 4);
assert.equal(starts, 0);
r.advance(3);

async function settle(key) {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(status().trackKey, key);
    const nodes = Object.values(engine.activeGroup.stems).map(x => x.source);
    assert.equal(new Set(nodes.map(x => x.startAt)).size, 1);
    assert.equal(new Set(nodes.map(x => x.offset)).size, 1);
    r.advance(2.4);
    assert.equal(ctx.sources.size, 4);
    assert.equal(status().fadingCount, 0);
    assert.equal(music.stems.sceneFilter.frequency.value, 18000);
    assert.equal(music.stems.reverbSend.gain.value, 0);
    assert.equal(starts, 0);
}

const first = engine.activeGroup;
music.setSceneMode('combat');
await settle('combat');
assert.ok(Math.abs(first.startedAt-engine.activeGroup.startedAt) < 1e-6, 'lost shared beat');
assert.ok(!music.stems.reverbSend.gain.targets.some(t => t.value > 0));
for (let lv = 0; lv <= 5; lv++) {
    music.setIntensityLevel(lv);
    assert.equal(status().stems.drums.gain, resolveMultiStemMix('combat',lv).gains.drums);
    assert.equal(music.stems.sceneFilter.frequency.value, 18000);
}
music.setPlayerDanger(.9);
assert.ok(music.stems.sceneFilter.frequency.value < 6000);
music.pauseVeil(true);
assert.equal(music.stems.sceneFilter.frequency.value, 680);
assert.ok(status().stems.drums.gain < .35);
music.setPlayerDanger(0);
assert.equal(music.stems.sceneFilter.frequency.value, 680);
music.pauseVeil(false);
assert.equal(music.stems.sceneFilter.frequency.value, 18000);
for (const name of MULTI_STEM_NAMES) {
    music.setMultiStemSolo(name);
    assert.deepEqual(Object.keys(status().stems).filter(k => status().stems[k].gain > 0), [name]);
    music.setMultiStemMute(name, true);
    assert.equal(status().stems[name].gain, 0);
    music.resetMultiStemOverrides();
}

assert.ok(music.setBossProfile('mikro'));
await settle('boss_calm');
assert.ok(music.stems.reverbSend.gain.targets.some(t => t.value >= .18 && t.value <= .28));
music.setRage(true);
await settle('boss_rage');
for (const from of Object.keys(manifest.tracks)) {
    for (const to of Object.keys(manifest.tracks)) {
        if (from === to) continue;
        music.requestMusicalScene(from);
        await settle(from);
        music.requestMusicalScene(to);
        await settle(to);
    }
}
assert.equal(requests.length, 17);
assert.ok(requests.every(url => url.startsWith('assets/audio/astra_ost/')));
music.setMultiStemLayout('unified');
music.setSceneMode('sanctuary');
const shared = engine.activeGroup;
assert.equal(status().stems.drums.gain, 0);
music.setSceneMode('combat');
assert.equal(engine.activeGroup, shared);
music.setAudioMode('synth', { persist:false });
assert.equal(starts, 1);
music.setAudioMode('hybrid', { persist:false });
assert.equal(synth.isPlaying(), false);
await r.cleanup();
assert.equal(engine.fadingGroups.size, 0);
assert.equal(engine.trackBuffers.size, 0);

// Late requests may populate the cache but may not steal the current group.
const delayed = Promise.withResolvers();
const rapid = rig('high', url => url.includes('/combat/') ? delayed.promise.then(() => mockFetch(url)) : mockFetch(url));
await rapid.music.loadManifest(null, { multiStems:true });
rapid.music.start();
rapid.music.requestMusicalScene('combat');
rapid.music.requestMusicalScene('boss_rage');
await new Promise(resolve => setImmediate(resolve));
delayed.resolve();
await new Promise(resolve => setImmediate(resolve));
assert.equal(rapid.music.getMultiStemStatus().trackKey, 'boss_rage');
rapid.advance(3);
assert.equal(rapid.ctx.sources.size, 4);
await rapid.cleanup();

// A source can throw after two siblings already started. Neither may survive.
const partial = rig('high', mockFetch);
const create = partial.ctx.createBufferSource;
let created = 0;
partial.ctx.createBufferSource = () => {
    const source = create();
    if (++created === 3) source.start = () => { throw Error('third source failed'); };
    return source;
};
await partial.music.loadManifest(null, { multiStems:true });
partial.music.start();
await new Promise(resolve => setImmediate(resolve));
partial.advance(.5);
assert.equal(partial.music.getMultiStemStatus().trackKey, 'combat');
assert.equal(partial.synth.isPlaying(), false);
assert.equal(partial.ctx.sources.size, 4);
await partial.cleanup();

const failed = rig('high', async () => ({ok:false}));
const failJob = failed.music.loadManifest(null, { multiStems:manifest });
failed.music.start();
assert.equal(failed.synth.isPlaying(), false);
await failJob;
assert.equal(failed.music.stems.multiStem.failedTracks.size, 4);
assert.equal(failed.synth.isPlaying(), true);
await failed.cleanup();
console.log('PASS native cold start, 12 transitions, Boss ID, L0–5, veil, solo/mute, stale loads, fallback and disposal');
execFileSync('python', ['-B', '-X', 'utf8', 'tests/astra_ost_browser.py'], { cwd: ROOT, stdio: 'inherit' });
