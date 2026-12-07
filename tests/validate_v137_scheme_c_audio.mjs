/**
 * tests/validate_v137_scheme_c_audio.mjs — Ver 13.7 方案 C 暗黑炼金混合音频引擎全链路回归验收
 *
 * 覆盖六项核心契约：
 *  1. assets/audio/manifest.json 结构完整且通过 sync_audio_manifest.mjs --check 零悬空 URL 门禁；
 *  2. 零 404 护航验证：所有分轨/拟音槽位为空时，HybridMusicController 与 SoundManager 发起 0 次额外音频请求，
 *     无缝回退至 Ver 13.5 暗黑炼金哥特室内乐合成引擎；
 *  3. 单轨级渐进装入与无缝降级：仅安装 sanctuary 分轨时，圣所自动切入 AI 分轨并将合成乐床淡出（fxBus 转场仍保留），
 *     切入 combat 时自动平滑唤醒合成引擎接管，切入 boss / boss_rage 与专属 Boss 主题（ignis）路由精确；
 *  4. 混合 / 纯合成模式实时 A/B 切换（setAudioMode / toggleAudioMode），实时联动 BGM 与 18 组 Foley 层；
 *  5. SoundManager 生产级 Foley 多变体 round-robin、replace vs layer 混音策略及缺失槽位无损回退合成；
 *  6. sync_audio_manifest.mjs 扫描/格式优先级（.ogg > .mp3）/外部目录归类导入 + generate_scheme_c_audio.mjs --dry-run 实测。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeParam(initial = 0) {
    return {
        value: initial,
        setValueAtTime(v) { this.value = v; return this; },
        linearRampToValueAtTime(v) { this.value = v; return this; },
        exponentialRampToValueAtTime(v) { this.value = v; return this; },
        setTargetAtTime(v) { this.value = v; return this; },
        cancelScheduledValues() { return this; },
    };
}

function makeMockAudioContext() {
    const startedBuffers = [];
    const startedOscs = [];
    const nodeBase = () => ({
        connect() { return this; },
        disconnect() {},
    });
    return {
        currentTime: 12.0,
        state: 'running',
        sampleRate: 44100,
        destination: nodeBase(),
        _startedBuffers: startedBuffers,
        _startedOscs: startedOscs,
        resume() { return Promise.resolve(); },
        suspend() { return Promise.resolve(); },
        createGain() { return { ...nodeBase(), gain: makeParam(1) }; },
        createOscillator() {
            const osc = {
                ...nodeBase(),
                type: 'sine',
                frequency: makeParam(440),
                detune: makeParam(0),
                start() { startedOscs.push(osc); },
                stop() {},
            };
            return osc;
        },
        createBiquadFilter() {
            return {
                ...nodeBase(),
                type: 'lowpass',
                frequency: makeParam(1000),
                Q: makeParam(1),
                gain: makeParam(0),
            };
        },
        createWaveShaper() { return { ...nodeBase(), curve: null, oversample: 'none' }; },
        createDelay() { return { ...nodeBase(), delayTime: makeParam(0.2) }; },
        createStereoPanner() { return { ...nodeBase(), pan: makeParam(0) }; },
        createDynamicsCompressor() {
            return {
                ...nodeBase(),
                threshold: makeParam(-16),
                knee: makeParam(6),
                ratio: makeParam(2.4),
                attack: makeParam(0.01),
                release: makeParam(0.2),
            };
        },
        createBufferSource() {
            const src = {
                ...nodeBase(),
                buffer: null,
                loop: false,
                loopStart: 0,
                loopEnd: 0,
                playbackRate: makeParam(1),
                stopped: false,
                start() { startedBuffers.push(src); },
                stop() { src.stopped = true; },
            };
            return src;
        },
        createConvolver() { return { ...nodeBase(), buffer: null }; },
        createBuffer(ch, len) {
            return {
                numberOfChannels: ch,
                length: len,
                duration: len / 44100,
                getChannelData() { return new Float32Array(len); },
            };
        },
        decodeAudioData(ab) {
            const tag = new TextDecoder().decode(new Uint8Array(ab));
            return Promise.resolve({
                duration: 60.0,
                numberOfChannels: 2,
                length: 44100 * 60,
                _tag: tag,
            });
        },
    };
}

function makeMockFetch(filesMap) {
    const requestedUrls = [];
    const fetchImpl = async (url) => {
        requestedUrls.push(url);
        if (!Object.prototype.hasOwnProperty.call(filesMap, url)) {
            return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
        }
        const payload = filesMap[url];
        const bytes = new TextEncoder().encode(String(payload));
        return {
            ok: true,
            status: 200,
            arrayBuffer: async () => bytes.buffer,
        };
    };
    fetchImpl.requestedUrls = requestedUrls;
    return fetchImpl;
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

const { DARK_ALCHEMY_STEM_SLOTS, DARK_ALCHEMY_SFX_SLOTS, normalizeAudioPackManifest } = await import('../src/audio/audio_pack_manifest.js');
const { StemBgmPlayer, HybridMusicController } = await import('../src/audio/stem_bgm_player.js');
const { MusicEngine } = await import('../src/music_engine.js');
const { SoundManager } = await import('../src/audio.js');
const {
    matchStemSlot,
    matchSfxSlot,
    importFromDirectory,
    buildManifestFromDisk,
    validateManifestOnDisk,
} = await import('../scripts/sync_audio_manifest.mjs');

// ── 1. 仓库真实 assets/audio/manifest.json 完整性与零悬空门禁 ──
{
    const check = validateManifestOnDisk({ repoRoot: ROOT });
    assert.equal(check.ok, true, `assets/audio/manifest.json 校验失败: ${check.errors.join('; ')}`);
    assert.equal(check.raw.schemaVersion, 1);
    assert.equal(check.raw.musicalSpec.rootHz, 73.42, '音频清单根音必须锁定 D2 (73.42Hz)');
    assert.equal(Object.keys(DARK_ALCHEMY_STEM_SLOTS).length, 4);
    assert.equal(Object.keys(DARK_ALCHEMY_SFX_SLOTS).length, 18);
    for (const k of Object.keys(DARK_ALCHEMY_STEM_SLOTS)) {
        assert.ok(check.raw.stems[k], `manifest.json 缺少分轨槽位: ${k}`);
    }
    for (const k of Object.keys(DARK_ALCHEMY_SFX_SLOTS)) {
        assert.ok(check.raw.sfx[k], `manifest.json 缺少 Foley 槽位: ${k}`);
    }
    ok('1/7 assets/audio/manifest.json 结构完备（4 分轨 + 18 Foley 槽位，D2=73.42Hz，零悬空 URL）');
}

// ── 2. 零 404 护航验证：空清单状态下发起 0 次音频文件请求并自动由 Ver 13.5 合成引擎接管 ──
{
    const ctx = makeMockAudioContext();
    const fetchImpl = makeMockFetch({});
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    const synth = new MusicEngine(sm);
    const music = new HybridMusicController(sm, synth, { fetchImpl, initialMode: 'hybrid' });

    const emptyManifest = normalizeAudioPackManifest(
        JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/manifest.json'), 'utf8')),
        true
    );
    await sm.applyProductionAudioPack(emptyManifest);
    await music.loadManifest(emptyManifest);

    music.start();
    assert.equal(fetchImpl.requestedUrls.length, 0, '空槽位清单必须发起 0 次音频文件网络请求（严禁 404 刷屏）');
    assert.equal(music.isPlaying(), true);
    assert.equal(synth.isPlaying(), true, '未装入分轨时必须自动由 Ver 13.5 合成引擎接管');
    assert.equal(music.getStatus().activeSource, 'synth-fallback');

    music.stop();
    ok('2/7 空清单状态下发起 0 次音频请求，自动平滑回退 Ver 13.5 暗黑炼金合成引擎');
}

// ── 3. 单轨级渐进装入与无缝降级 + Boss 专属主题覆写 + fxBus 独立转场保留 ──
{
    const ctx = makeMockAudioContext();
    const fetchImpl = makeMockFetch({
        'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg': 'STEM_SANCTUARY',
        'assets/audio/stems/bgm_boss_calm_dmin_132bpm.ogg': 'STEM_BOSS_CALM',
        'assets/audio/stems/bgm_boss_ignis.ogg': 'STEM_BOSS_IGNIS',
    });
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    const synth = new MusicEngine(sm);
    const music = new HybridMusicController(sm, synth, { fetchImpl, initialMode: 'hybrid' });

    const partialManifest = normalizeAudioPackManifest({
        schemaVersion: 1,
        stems: {
            sanctuary: { url: 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg', gain: 0.72 },
            combat: { url: null }, // 故意空缺，验证单轨无缝回退合成！
            boss_calm: { url: 'assets/audio/stems/bgm_boss_calm_dmin_132bpm.ogg', gain: 0.82 },
            boss_rage: { url: null },
        },
        bossThemes: {
            ignis: { url: 'assets/audio/stems/bgm_boss_ignis.ogg', gain: 0.86 },
        },
    }, true);

    await music.loadManifest(partialManifest);
    assert.equal(fetchImpl.requestedUrls.length, 3, '只预加载非空分轨（3 条）');

    // (a) 圣所：命中 AI 分轨，合成乐床 bedGain 淡出至 0.0001
    music.start();
    assert.equal(music.getStatus().activeSource, 'stem');
    assert.equal(music.getStatus().stems.activeStemUrl, 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg');
    assert.ok(synth.bedGain.gain.value <= 0.001, 'AI 分轨接管时必须将合成乐床静音');

    // 转场 riser / impact 在分轨播放时仍可调用不报错
    music.riser(0.6);
    music.impact();

    // (b) 切入战斗（combat 分轨缺失）：自动淡出圣所分轨并无缝唤醒合成引擎（combat 模式）
    music.setSceneMode('combat');
    assert.equal(music.getStatus().activeSource, 'synth-fallback', 'combat 缺轨必须无缝回退合成引擎');
    assert.equal(synth.sceneMode, 'combat');
    assert.equal(synth.isPlaying(), true);
    assert.ok(synth.bedGain.gain.value >= 0.99, '回退合成引擎时必须恢复合成乐床增益');

    // (c) 切入 Ignis Boss：优先命中专属 ignis 主题分轨
    music.setBossProfile('ignis');
    music.setSceneMode('boss');
    assert.equal(music.getStatus().activeSource, 'stem');
    assert.equal(music.getStatus().stems.activeStemUrl, 'assets/audio/stems/bgm_boss_ignis.ogg');

    // (d) 切入普通 Boss（无专属主题）：回落至通用 boss_calm 分轨
    music.clearBossProfile();
    music.setSceneMode('boss');
    assert.equal(music.getStatus().stems.activeStemUrl, 'assets/audio/stems/bgm_boss_calm_dmin_132bpm.ogg');

    // (e) Boss 狂暴（boss_rage 缺失）：自动无缝回退合成引擎 boss rage 模式
    music.setRage(true);
    assert.equal(music.getStatus().canonicalStemKey, 'boss_rage');
    assert.equal(music.getStatus().activeSource, 'synth-fallback');

    music.stop();
    ok('3/7 单轨级渐进装入 + 缺失轨无缝回退合成 + Boss 专属主题覆写 + 狂暴切换验证通过');
}

// ── 4. 混合 / 纯合成模式实时 A/B 切换 ──
{
    const ctx = makeMockAudioContext();
    const fetchImpl = makeMockFetch({
        'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg': 'STEM_SANCTUARY',
    });
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    const synth = new MusicEngine(sm);
    const music = new HybridMusicController(sm, synth, { fetchImpl, initialMode: 'hybrid' });
    await music.loadManifest(normalizeAudioPackManifest({
        stems: { sanctuary: { url: 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg' } },
    }, true));

    music.start();
    assert.equal(music.getStatus().activeSource, 'stem');

    music.setAudioMode('synth', { persist: false });
    assert.equal(music.getAudioMode(), 'synth');
    assert.equal(sm.getAudioPackMode(), 'synth', '切换模式需同步更新 SoundManager 拟音包模式');
    assert.equal(music.getStatus().activeSource, 'synth');
    assert.equal(synth.isPlaying(), true);

    music.toggleAudioMode(); // -> hybrid
    assert.equal(music.getAudioMode(), 'hybrid');
    assert.equal(music.getStatus().activeSource, 'stem');
    music.stop();
    ok('4/7 混合 / 纯合成实时 A/B 切换联动 BGM 与 SoundManager 通过');
}

// ── 5. SoundManager 生产级 Foley 多变体轮播、replace/layer 策略与缺失回退 ──
{
    const ctx = makeMockAudioContext();
    const fetchImpl = makeMockFetch({
        'assets/audio/sfx/refine_quench_ok_01.ogg': 'FOLEY_QUENCH_1',
        'assets/audio/sfx/refine_quench_ok_02.ogg': 'FOLEY_QUENCH_2',
        'assets/audio/sfx/combat_shoot_01.ogg': 'FOLEY_SHOOT_1',
    });
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    await sm.applyProductionAudioPack(normalizeAudioPackManifest({
        sfx: {
            refine_quench_ok: {
                urls: [
                    'assets/audio/sfx/refine_quench_ok_01.ogg',
                    'assets/audio/sfx/refine_quench_ok_02.ogg',
                ],
                mixMode: 'replace',
                bus: 'hall',
            },
            combat_shoot: {
                urls: ['assets/audio/sfx/combat_shoot_01.ogg'],
                mixMode: 'layer',
                bus: 'master',
            },
        },
    }, true));

    const status = sm.getAudioPackStatus();
    assert.equal(status.sfx.loadedSlots, 2);
    assert.equal(status.sfx.loadedFiles, 3);

    // replace 模式：触发 refine_quench_ok 两次应轮播 01 -> 02 且跳过纯合成振荡器
    const oscBefore = ctx._startedOscs.length;
    const bufBefore = ctx._startedBuffers.length;
    sm.playRefineOutcome(true, false);
    sm.playRefineOutcome(true, false);
    assert.equal(ctx._startedBuffers.length - bufBefore, 2, 'refine_quench_ok 应触发 2 次 Foley BufferSource');
    assert.equal(ctx._startedBuffers[bufBefore].buffer._tag, 'FOLEY_QUENCH_1');
    assert.equal(ctx._startedBuffers[bufBefore + 1].buffer._tag, 'FOLEY_QUENCH_2');
    assert.equal(ctx._startedOscs.length, oscBefore, 'mixMode=replace 时不应叠加冗余合成振荡器');

    // layer 模式：触发 combat_shoot 同时播放 Foley 与低频合成击发胶水
    const oscBeforeShoot = ctx._startedOscs.length;
    const bufBeforeShoot = ctx._startedBuffers.length;
    sm.playShoot();
    assert.ok(ctx._startedBuffers.length > bufBeforeShoot, 'layer 模式应播放 Foley 采样');
    assert.ok(ctx._startedOscs.length > oscBeforeShoot, 'layer 模式应叠加合成谐波/低频层');

    // 缺失槽位：refine_crack 未装采样，自动回退纯合成
    const oscBeforeCrack = ctx._startedOscs.length;
    sm.playRefineOutcome(false, false);
    assert.ok(ctx._startedOscs.length > oscBeforeCrack, '未装采样的槽位必须自动回退 Ver 13.5 合成');

    // 切到纯合成模式：已装采样也不触发 BufferSource
    sm.setAudioPackMode('synth', { persist: false });
    const oscBeforeSynth = ctx._startedOscs.length;
    const bufBeforeSynth = ctx._startedBuffers.length;
    sm.playRefineOutcome(true, false);
    assert.equal(ctx._startedBuffers.length - bufBeforeSynth, 1, '纯合成模式下仅有 1 个 noiseBuffer 蒸汽层，不播 Foley 采样');
    assert.notEqual(ctx._startedBuffers[bufBeforeSynth].buffer._tag, 'FOLEY_QUENCH_1');
    assert.ok(ctx._startedOscs.length > oscBeforeSynth, '纯合成模式必须恢复合成和弦');
    ok('5/7 SoundManager Foley 多变体轮播、replace/layer 策略与纯合成切换验证通过');
}

// ── 6. sync_audio_manifest.mjs 识别、格式优先级与外部导入归类验证 ──
{
    assert.deepEqual(matchStemSlot('bgm_sanctuary_dmin_96bpm.ogg'), { kind: 'stem', key: 'sanctuary' });
    assert.deepEqual(matchStemSlot('combat.mp3'), { kind: 'stem', key: 'combat' });
    assert.deepEqual(matchStemSlot('bgm_boss_rage_144.ogg'), { kind: 'stem', key: 'boss_rage' });
    assert.deepEqual(matchStemSlot('bgm_boss_ignis.ogg'), { kind: 'bossTheme', key: 'ignis' });
    assert.equal(matchSfxSlot('refine_quench_ok_02.ogg'), 'refine_quench_ok');
    assert.equal(matchSfxSlot('gacha_rare_slowmo_01.mp3'), 'gacha_rare_slowmo');
    assert.equal(matchSfxSlot('random_file.mp3'), null);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-audio-sync-'));
    try {
        const dropDir = path.join(tmpRoot, 'downloads');
        const audioDir = path.join(tmpRoot, 'assets', 'audio');
        fs.mkdirSync(dropDir, { recursive: true });
        fs.writeFileSync(path.join(dropDir, 'bgm_sanctuary_dmin_96bpm.mp3'), 'MP3_FALLBACK');
        fs.writeFileSync(path.join(dropDir, 'bgm_sanctuary_dmin_96bpm.ogg'), 'OGG_PREFERRED');
        fs.writeFileSync(path.join(dropDir, 'bgm_boss_glacies.ogg'), 'GLACIES');
        fs.writeFileSync(path.join(dropDir, 'refine_quench_ok_01.ogg'), 'QUENCH1');
        fs.writeFileSync(path.join(dropDir, 'refine_quench_ok_02.mp3'), 'QUENCH2');
        fs.writeFileSync(path.join(dropDir, 'unrecognized_demo.mp3'), 'IGNORE');

        const imported = importFromDirectory(dropDir, audioDir);
        assert.equal(imported.stems.length, 3);
        assert.equal(imported.sfx.length, 2);
        assert.deepEqual(imported.skipped, ['unrecognized_demo.mp3']);

        const { manifest, summary } = buildManifestFromDisk({ repoRoot: tmpRoot, audioDir });
        assert.equal(manifest.stems.sanctuary.url, 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg', '同槽位多格式时必须优先选用 .ogg');
        assert.equal(manifest.bossThemes.glacies.url, 'assets/audio/stems/bgm_boss_glacies.ogg');
        assert.equal(manifest.sfx.refine_quench_ok.urls.length, 2);
        assert.equal(summary.stemsReady, 1);
        assert.equal(summary.bossThemesReady, 1);
        assert.equal(summary.sfxSlotsReady, 1);
    } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
    ok('6/7 sync_audio_manifest.mjs 文件识别、.ogg 优先与外部目录归类导入验证通过');
}

// ── 7. CLI 实跑验证（sync_audio_manifest --check 与 generate_scheme_c_audio --dry-run + sw.js 策略） ──
{
    const syncOut = execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync_audio_manifest.mjs'), '--check'], { encoding: 'utf8' });
    assert.ok(syncOut.includes('OK'), 'sync_audio_manifest.mjs --check 必须通过');

    const dryOut = execFileSync(process.execPath, [path.join(ROOT, 'scripts/generate_scheme_c_audio.mjs'), '--dry-run'], { encoding: 'utf8' });
    assert.ok(dryOut.includes('lyria-3.5') && dryOut.includes('bgm_sanctuary_dmin_96bpm.mp3') && dryOut.includes('refine_quench_ok'), 'generate_scheme_c_audio --dry-run 必须输出全部提示词');

    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swJs.includes('/assets/audio/manifest.json') && /CACHE_VERSION\s*=\s*'v20\d{6}-v[\w.]+'/.test(swJs), 'sw.js 必须对 manifest.json 走 network-first 并具备规范缓存版本');
    ok('7/7 CLI 实跑（--check / --dry-run）与 Service Worker manifest 刷新策略验证通过');
}

console.log(`\nALL ${passed} VER 13.7 SCHEME C HYBRID AUDIO TESTS PASSED.`);
