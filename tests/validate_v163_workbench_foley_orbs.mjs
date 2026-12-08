#!/usr/bin/env node
/**
 * tests/validate_v163_workbench_foley_orbs.mjs — Ver 16.3 三大升级专项验收
 *
 * 覆盖验收项：
 *  1. 3/4 弧形深木炼金长桌 + 4 套透明像素风桌面物件（无卡片框、无石墙遮挡、真实机制对应造型）；
 *  2. 22 组 CC0 实录 Ogg Vorbis 拟音库（44 文件）+ hybrid 模式去 MIDI 振荡器叠加；
 *  3. 研磨阶段能量球独立物理拦截飞行（零拉丝导引线、零硬瞬移、精准命中移动弹珠）；
 *  4. 全站缓存版本号单调对齐至 v20261208-v163。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 390,
        innerHeight: 844,
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
}

function makeRichAudioCtx() {
    const startedOscs = [];
    const startedBuffers = [];
    const mkParam = (v = 0) => ({
        value: v,
        setValueAtTime(val) { this.value = val; return this; },
        linearRampToValueAtTime(val) { this.value = val; return this; },
        exponentialRampToValueAtTime(val) { this.value = val; return this; },
        setTargetAtTime(val) { this.value = val; return this; },
        setValueCurveAtTime(c) { this.value = c[c.length - 1]; return this; },
        cancelScheduledValues() { return this; },
    });
    const reg = (kind, extra = {}) => ({
        _kind: kind,
        connect(d) { return d || this; },
        disconnect() {},
        ...extra,
    });
    return {
        currentTime: 10.0,
        state: 'running',
        sampleRate: 44100,
        destination: reg('Destination'),
        _startedOscs: startedOscs,
        _startedBuffers: startedBuffers,
        resume: () => Promise.resolve(),
        suspend: () => Promise.resolve(),
        createGain: () => reg('Gain', { gain: mkParam(1) }),
        createOscillator: () => {
            const o = reg('Oscillator', {
                type: 'sine',
                frequency: mkParam(440),
                detune: mkParam(0),
                onended: null,
                start() { startedOscs.push(o); },
                stop() {},
            });
            return o;
        },
        createBiquadFilter: () => reg('BiquadFilter', { type: 'lowpass', frequency: mkParam(1000), Q: mkParam(1), gain: mkParam(0) }),
        createWaveShaper: () => reg('WaveShaper', { curve: null, oversample: 'none' }),
        createDelay: () => reg('Delay', { delayTime: mkParam(0.2) }),
        createStereoPanner: () => reg('StereoPanner', { pan: mkParam(0) }),
        createDynamicsCompressor: () => reg('DynamicsCompressor', {
            threshold: mkParam(-18), knee: mkParam(12), ratio: mkParam(2.8), attack: mkParam(0.01), release: mkParam(0.2),
        }),
        createBufferSource: () => {
            const s = reg('BufferSource', {
                buffer: null,
                loop: false,
                playbackRate: mkParam(1),
                onended: null,
                start() { startedBuffers.push(s); },
                stop() {},
            });
            return s;
        },
        createConvolver: () => reg('Convolver', { buffer: null }),
        createBuffer: (ch, len, sr = 44100) => ({
            numberOfChannels: ch, length: len, duration: len / sr, getChannelData: () => new Float32Array(len),
        }),
        decodeAudioData: (ab) => Promise.resolve({ duration: 0.4, numberOfChannels: 1, length: ab?.byteLength || 4000 }),
    };
}

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS][V16.3] ${msg}`); };

// ── 1. 弧形深木长桌 & 4 透明像素风桌面物件 ──
{
    const spriteFiles = [
        'assets/pixel-production/workshop_table/table_counter.png',
        'assets/pixel-production/workshop_table/prop_fractionator.png',
        'assets/pixel-production/workshop_table/prop_furnace.png',
        'assets/pixel-production/workshop_table/prop_anvil.png',
        'assets/pixel-production/workshop_table/prop_merchant.png',
    ];
    for (const rel of spriteFiles) {
        const abs = path.join(ROOT, rel);
        assert.ok(fs.existsSync(abs), `缺少桌面像素图: ${rel}`);
        const buf = fs.readFileSync(abs);
        assert.ok(buf.length > 400 && buf.length < 80 * 1024, `${rel} 体积异常: ${buf.length}B`);
        // PNG 魔数 + IHDR RGBA colorType=6
        assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${rel} 非合法 PNG`);
        assert.equal(buf[25], 6, `${rel} 必须为 RGBA 真透明 (colorType=6)`);
        // 解压首个 IDAT scanline 验证左上角首像素 alpha === 0（确认背景透明而非实底）
        let pos = 8;
        const idats = [];
        while (pos < buf.length) {
            const len = buf.readUInt32BE(pos);
            const typ = buf.subarray(pos + 4, pos + 8).toString('ascii');
            if (typ === 'IDAT') idats.push(buf.subarray(pos + 8, pos + 8 + len));
            pos += 12 + len;
            if (typ === 'IEND') break;
        }
        const raw = zlib.inflateSync(Buffer.concat(idats));
        assert.equal(raw[4], 0, `${rel} 左上角背景像素必须为完全透明 (alpha=0)`);
    }

    const hallSrc = readText('src/ui/workshop_hall_ui.js');
    assert.ok(hallSrc.includes('table_counter.png') && hallSrc.includes('prop_fractionator.png') && hallSrc.includes('prop_furnace.png') && hallSrc.includes('prop_anvil.png') && hallSrc.includes('prop_merchant.png'));
    assert.ok(hallSrc.includes('awh-prop-btn') && hallSrc.includes('background: transparent !important'));
    assert.equal(hallSrc.includes('linear-gradient(165deg, #131827'), false, '严禁残留旧版深色卡片底框 CSS 覆盖 3 席位桌面物件');
    assert.ok(hallSrc.includes('backdrop-filter: blur'));
    ok('1/4 弧形深木长桌与 5 张 RGBA 真透明桌面像素图 & 无框布局契约通过');
}

// ── 2. CC0 实录 Ogg Vorbis 拟音库（22 槽 × 2 = 44 文件）& 去 MIDI 验证 ──
{
    const { validateManifestOnDisk } = await import('../scripts/sync_audio_manifest.mjs');
    const { SoundManager } = await import('../src/audio.js');
    const { DARK_ALCHEMY_SFX_SLOTS, EXTENDED_ALCHEMY_SFX_SLOTS, normalizeAudioPackManifest } = await import('../src/audio/audio_pack_manifest.js');

    const disk = validateManifestOnDisk({ repoRoot: ROOT });
    assert.equal(disk.ok, true, `manifest 校验失败: ${disk.errors.join('; ')}`);

    const allSlots = [...Object.keys(DARK_ALCHEMY_SFX_SLOTS), ...Object.keys(EXTENDED_ALCHEMY_SFX_SLOTS)];
    assert.equal(allSlots.length, 22);
    let totalBytes = 0;
    let totalFiles = 0;
    for (const slotId of allSlots) {
        const entry = disk.raw.sfx?.[slotId];
        assert.ok(entry && Array.isArray(entry.urls) && entry.urls.length >= 2, `${slotId} 缺少 >=2 变体`);
        for (const rel of entry.urls) {
            const buf = fs.readFileSync(path.join(ROOT, rel));
            assert.equal(buf.subarray(0, 4).toString('ascii'), 'OggS', `${rel} 必须为真实 Ogg Vorbis 文件`);
            totalBytes += buf.length;
            totalFiles++;
        }
    }
    assert.equal(totalFiles, 44);
    assert.ok(totalBytes < 1024 * 1024, `44 个 OGG 拟音包总体积应 < 1MB，实测 ${(totalBytes / 1024).toFixed(1)}KB`);

    const ctx = makeRichAudioCtx();
    const fetchImpl = async (url) => {
        const buf = fs.readFileSync(path.join(ROOT, url));
        return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    };
    const sm = new SoundManager({ ctx, fetchImpl, autoLoadManifest: false, audioPackMode: 'hybrid' });
    await sm.applyProductionAudioPack(normalizeAudioPackManifest(disk.raw, true));

    const osc0 = ctx._startedOscs.length;
    const buf0 = ctx._startedBuffers.length;
    sm.playFusionPeg(2, 1, 0);
    sm.playFusionSlotLand(2, 0.1);
    sm.playFusionCharge();
    sm.playPlinkoFeverStart();
    sm.playAnvilStrike(1, false);
    sm.playUiClick('tap');
    assert.equal(ctx._startedBuffers.length - buf0, 6, '6 项合成/锻造/UI 交互必须全部触发真实 CC0 Foley BufferSource');
    assert.equal(ctx._startedOscs.length - osc0, 0, 'hybrid 模式下合成/锻造/UI 槽位必须纯走 Foley 替换，零 MIDI 振荡器叠加');
    ok(`2/4 22 槽位 44 个 CC0 实录 OGG (${(totalBytes / 1024).toFixed(1)}KB) 与去 MIDI 纯 Foley 替换通过`);
}

// ── 3. 研磨阶段能量球独立计算飞行（零拉丝、零瞬移） ──
{
    const phaseSrc = readText('src/game_phase.js');
    assert.equal(phaseSrc.includes('quadraticCurveTo(ctrlX, ctrlY, tx, ty)'), false, '严禁保留能量球向弹珠弯曲拉丝代码');
    assert.equal(phaseSrc.includes('orb.pos.x += dx * pull'), false, '严禁保留硬位移瞬移拉回逻辑');

    const { EnergyOrb } = await import('../src/effects/particles.js');
    const { Vec2 } = await import('../src/utils/math_utils.js');
    let arrived = false;
    const targetBall = { pos: new Vec2(210, 320), vel: new Vec2(2.6, 3.8), _catchState: null };
    const orb = new EnergyOrb(100, 180, targetBall.pos.x, targetBall.pos.y, '#fbbf24', new Vec2(-2.2, -1.8), () => {
        arrived = true;
    }, {
        independentFlight: true,
        hoverTime: 18,
        arriveRadius: 16,
        maxTrailLen: 7,
    });

    for (let f = 0; f < 18; f++) {
        targetBall.pos.x += targetBall.vel.x;
        targetBall.pos.y += targetBall.vel.y;
        orb.updateIndependentIntercept(targetBall, 1);
    }
    assert.equal(arrived, false, '悬停阶段结束前不得提前命中');

    for (let f = 0; f < 90 && orb.active; f++) {
        targetBall.pos.x += targetBall.vel.x;
        targetBall.pos.y += targetBall.vel.y;
        const px = orb.pos.x;
        const py = orb.pos.y;
        orb.updateIndependentIntercept(targetBall, 1);
        if (orb.active) {
            assert.ok(Math.abs((orb.pos.x - px) - orb.vel.x) < 1e-6, '位置增量必须严格等于独立计算速度');
            assert.ok(Math.abs((orb.pos.y - py) - orb.vel.y) < 1e-6, '位置增量必须严格等于独立计算速度');
        }
    }
    assert.equal(arrived, true, '独立预测拦截飞行必须精准飞入移动中的目标弹珠');
    ok('3/4 研磨能量球零拉丝、纯速度积分独立预测拦截移动弹珠验证通过');
}

// ── 4. 缓存版本戳对齐 v20261208-v163 ──
{
    const swJs = readText('sw.js');
    const indexHtml = readText('index.html');
    assert.match(swJs, /CACHE_VERSION\s*=\s*'v20261208-v(?:1[6-9]\d)'/);
    const cnt = (indexHtml.match(/20261208-v(?:1[6-9]\d)/g) || []).length;
    assert.ok(cnt >= 13);
    assert.equal(indexHtml.includes('20261208-v162'), false);
    ok(`4/4 全站缓存版本戳对齐 >= v20261208-v163 (${cnt} 处) 通过`);
}

console.log(`\nALL ${passed}/4 VER 16.3 WORKBENCH, FOLEY & ORB FLIGHT TESTS PASSED.`);
