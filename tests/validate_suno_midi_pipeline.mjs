#!/usr/bin/env node
/**
 * tests/validate_suno_midi_pipeline.mjs — Suno 音频/分轨/MIDI 本地全自动流水线端到端验证
 *
 * 覆盖核心契约：
 *   1. 程序合成标准 D 小调（D2=73.42Hz + A2=110.00Hz + F3=174.61Hz + 96 BPM 节拍脉冲，后半段加密）测试 WAV；
 *   2. 实跑 scripts/audio_to_midi_local.py：自动探测能力并降级至 local_stft_hpss，拆出 bass/harmony/percussion 三轨 SMF Type-1，
 *      同时验证不兼容压缩格式缺失 ffmpeg 时的明确提示；
 *   3. 实跑 scripts/midi_mine.py：校验 0 截断、BPM/拍号/时长/小节、D 小调音阶直方图（1/b3/5）、音域/力度/时值、
 *      16 分栅格 onset 密度向量、前半段 vs 后半段能量递进、SHA1 去重及截断文件拦截（--strict exit 2）；
 *   4. 实跑 scripts/process_suno_delivery.mjs 两条闭环路径（仅音频自动转 MIDI 入库 sanctuary；已有 Suno MIDI 直接挖掘入库 boss_ignis），
 *      全部指向临时目录，严禁污染仓库真实 assets/audio/manifest.json；
 *   5. 仓库真实 assets/audio/manifest.json 零污染守卫 + sync_audio_manifest.mjs --check 回归验证。
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MIDI_MINE = path.join(ROOT, 'scripts', 'midi_mine.py');
const AUDIO_TO_MIDI = path.join(ROOT, 'scripts', 'audio_to_midi_local.py');
const PROCESS_DELIVERY = path.join(ROOT, 'scripts', 'process_suno_delivery.mjs');
const SYNC_MANIFEST = path.join(ROOT, 'scripts', 'sync_audio_manifest.mjs');
const REAL_MANIFEST = path.join(ROOT, 'assets', 'audio', 'manifest.json');
const REAL_STEMS_DIR = path.join(ROOT, 'assets', 'audio', 'stems');

function sha1File(p) {
    return crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');
}

function detectPython() {
    const candidates = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
    for (const cmd of candidates) {
        const res = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
        if (res.status === 0) return cmd;
    }
    throw new Error('No Python 3 executable found in PATH');
}

/**
 * 确定性伪随机数生成器（Mulberry32），用于合成可复现的高频打击乐瞬态噪声
 */
function makePrng(seed = 0x51a1c4e9) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * 合成标准 D 小调（D2=73.42Hz + A2=110.00Hz + F3=174.61Hz + 96 BPM 节拍脉冲）16-bit PCM WAV
 * 4 小节 × 4 拍 @ 96 BPM = 10.000s（前 2 小节稀疏 calm，后 2 小节加密 rage，用于验证前半/后半能量对比）
 */
function synthesizeDMinorTestWav(outPath, { sampleRate = 44100, bpm = 96, bars = 4 } = {}) {
    const beatSec = 60.0 / bpm;       // 0.625s
    const stepSec = beatSec / 4.0;    // 0.15625s
    const barSec = beatSec * 4.0;     // 2.500s
    const totalSec = bars * barSec;   // 10.000s
    const nSamples = Math.round(totalSec * sampleRate);
    const buf = new Float64Array(nSamples);
    const rand = makePrng(20261207);

    const addTone = (startSec, durSec, freqHz, amp, harmonic2 = 0.0) => {
        const i0 = Math.max(0, Math.floor(startSec * sampleRate));
        const i1 = Math.min(nSamples, Math.floor((startSec + durSec) * sampleRate));
        const attackS = 0.014;
        const releaseS = Math.min(0.06, durSec * 0.25);
        for (let i = i0; i < i1; i++) {
            const t = (i - i0) / sampleRate;
            const remain = (i1 - i) / sampleRate;
            let env = 1.0;
            if (t < attackS) env *= t / attackS;
            if (remain < releaseS) env *= remain / releaseS;
            env *= Math.exp(-t * 1.4);
            const phase = 2 * Math.PI * freqHz * t;
            let val = Math.sin(phase);
            if (harmonic2 > 0) val += harmonic2 * Math.sin(2 * phase);
            buf[i] += amp * env * val;
        }
    };

    const addKickPulse = (startSec, amp = 0.58) => {
        const durSec = 0.095;
        const i0 = Math.max(0, Math.floor(startSec * sampleRate));
        const i1 = Math.min(nSamples, Math.floor((startSec + durSec) * sampleRate));
        let phase = 0;
        for (let i = i0; i < i1; i++) {
            const t = (i - i0) / sampleRate;
            // Pitch drop 155Hz -> 48Hz for tight percussive beat pulse
            const freq = 48.0 + 107.0 * Math.exp(-t * 38.0);
            phase += (2 * Math.PI * freq) / sampleRate;
            const env = Math.exp(-t * 28.0);
            const click = t < 0.008 ? (rand() * 2 - 1) * 0.45 * (1 - t / 0.008) : 0;
            buf[i] += amp * (env * Math.sin(phase) + click);
        }
    };

    const addHiHatTick = (startSec, amp = 0.28) => {
        const durSec = 0.032;
        const i0 = Math.max(0, Math.floor(startSec * sampleRate));
        const i1 = Math.min(nSamples, Math.floor((startSec + durSec) * sampleRate));
        let prev = 0;
        for (let i = i0; i < i1; i++) {
            const t = (i - i0) / sampleRate;
            const white = rand() * 2 - 1;
            // Simple 1st-order high-pass differentiator to push energy into 4kHz..10kHz band
            const hp = white - 0.85 * prev;
            prev = white;
            const env = Math.exp(-t * 95.0);
            buf[i] += amp * env * hp;
        }
    };

    const F_D2 = 73.42;   // MIDI 38 (D2)
    const F_A2 = 110.00;  // MIDI 45 (A2, +7 semitones = 5th)
    const F_F3 = 174.61;  // MIDI 53 (F3, +15 semitones = b3)

    for (let bar = 0; bar < bars; bar++) {
        const barT = bar * barSec;
        const isSecondHalf = bar >= Math.floor(bars / 2);

        // 1) 96 BPM 节拍脉冲：每拍（step 0, 4, 8, 12）
        for (const step of [0, 4, 8, 12]) {
            addKickPulse(barT + step * stepSec, isSecondHalf ? 0.62 : 0.48);
        }

        // 2) Bass (D2=73.42Hz)：前半段二分脉冲（step 0, 8），后半段四分脉冲加密（step 0, 4, 8, 12）
        const bassSteps = isSecondHalf ? [0, 4, 8, 12] : [0, 8];
        const bassDur = isSecondHalf ? stepSec * 3.1 : stepSec * 5.8;
        const bassAmp = isSecondHalf ? 0.44 : 0.34;
        for (const s of bassSteps) {
            addTone(barT + s * stepSec, bassDur, F_D2, bassAmp, 0.22);
        }

        // 3) Harmony (A2 + F3)：前半段稀疏重拍（step 0, 8），后半段 8 分/切分加密（step 0, 4, 6, 8, 12, 14）
        const harmSteps = isSecondHalf ? [0, 4, 6, 8, 12, 14] : [0, 8];
        const harmDur = isSecondHalf ? stepSec * 1.65 : stepSec * 3.2;
        const harmAmp = isSecondHalf ? 0.30 : 0.22;
        for (const s of harmSteps) {
            addTone(barT + s * stepSec, harmDur, F_A2, harmAmp, 0.14);
            addTone(barT + s * stepSec, harmDur, F_F3, harmAmp * 0.92, 0.12);
        }

        // 4) 后半段额外加入反拍钟表高频打击乐（step 2, 6, 10, 14）
        if (isSecondHalf) {
            for (const s of [2, 6, 10, 14]) {
                addHiHatTick(barT + s * stepSec, 0.30);
            }
        }
    }

    // Peak normalize to -1 dBFS (~0.89)
    let peak = 0;
    for (let i = 0; i < nSamples; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak) peak = a;
    }
    const scale = peak > 0 ? 0.89 / peak : 1.0;

    // Encode RIFF/WAVE PCM 16-bit mono
    const dataBytes = nSamples * 2;
    const wav = Buffer.alloc(44 + dataBytes);
    wav.write('RIFF', 0, 'ascii');
    wav.writeUInt32LE(36 + dataBytes, 4);
    wav.write('WAVE', 8, 'ascii');
    wav.write('fmt ', 12, 'ascii');
    wav.writeUInt32LE(16, 16);        // PCM chunk size
    wav.writeUInt16LE(1, 20);         // PCM format
    wav.writeUInt16LE(1, 22);         // Mono
    wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(sampleRate * 2, 28);
    wav.writeUInt16LE(2, 32);         // Block align
    wav.writeUInt16LE(16, 34);        // Bits per sample
    wav.write('data', 36, 'ascii');
    wav.writeUInt32LE(dataBytes, 40);

    for (let i = 0; i < nSamples; i++) {
        const clamped = Math.max(-1, Math.min(1, buf[i] * scale));
        wav.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, wav);
    return { outPath, sampleRate, bpm, bars, totalSec, bytes: wav.length };
}

function runPyJson(pythonBin, scriptPath, args) {
    const res = spawnSync(pythonBin, [scriptPath, ...args], {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });
    assert.equal(res.status, 0, `${path.basename(scriptPath)} failed (exit ${res.status}):\n${res.stderr}\n${res.stdout}`);
    return JSON.parse(res.stdout);
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

const pythonBin = detectPython();
const realManifestBeforeSha1 = sha1File(REAL_MANIFEST);
const realStemsBefore = fs.readdirSync(REAL_STEMS_DIR).sort();

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-suno-midi-pipe-'));
try {
    // ── 1. 合成标准 D 小调 96 BPM 测试 WAV ──
    const wavPath = path.join(tmpBase, 'synth_dmin_96bpm.wav');
    const wavInfo = synthesizeDMinorTestWav(wavPath, { sampleRate: 44100, bpm: 96, bars: 4 });
    assert.ok(fs.existsSync(wavPath) && wavInfo.bytes > 44, '测试 WAV 必须写入成功');
    ok(`1/7 合成 D 小调测试 WAV (D2=73.42Hz + A2 + F3 + 96 BPM 脉冲, ${wavInfo.totalSec}s, ${(wavInfo.bytes / 1024).toFixed(1)} KB)`);

    // ── 2. 实跑 audio_to_midi_local.py（三轨拆解 + 音频分轨导出 + 无效格式诊断） ──
    const generatedMidPath = path.join(tmpBase, 'transcribed_dmin_96bpm.mid');
    const exportedStemsDir = path.join(tmpBase, 'exported_stems');
    const a2m = runPyJson(pythonBin, AUDIO_TO_MIDI, [
        wavPath,
        '--out', generatedMidPath,
        '--export-stems', exportedStemsDir,
        '--json',
    ]);
    assert.ok(fs.existsSync(generatedMidPath) && a2m.output_midi_bytes > 64, '生成的 .mid 文件必须存在且非空');
    assert.equal(a2m.smf.format, 1, '输出必须为 SMF Type-1');
    assert.equal(a2m.smf.ppq, 480, 'PPQ 必须为 480');
    assert.equal(a2m.smf.self_check_zero_truncation, true, 'audio_to_midi_local 必须通过 0 截断自检');
    assert.ok(
        Math.abs(a2m.estimated_bpm - 96) <= 2.5,
        `自动估速应接近 96 BPM，实测为 ${a2m.estimated_bpm}`
    );
    assert.ok(a2m.tracks.bass.note_count >= 4, `bass 轨应检出 >= 4 个音符，实测 ${a2m.tracks.bass.note_count}`);
    assert.ok(a2m.tracks.harmony.note_count >= 6, `harmony 轨应检出 >= 6 个音符，实测 ${a2m.tracks.harmony.note_count}`);
    assert.ok(a2m.tracks.percussion.note_count >= 8, `percussion 轨应检出 >= 8 个击打，实测 ${a2m.tracks.percussion.note_count}`);
    assert.ok(fs.existsSync(a2m.exported_stems.bass) && fs.existsSync(a2m.exported_stems.harmony) && fs.existsSync(a2m.exported_stems.percussion));

    // 校验无法直接解码且无 ffmpeg 时的友好报错提示（若环境未装 ffmpeg）
    if (!a2m.capabilities.ffmpeg) {
        const fakeMp3 = path.join(tmpBase, 'corrupt_compressed.m4a');
        fs.writeFileSync(fakeMp3, 'NOT_A_VALID_AUDIO_STREAM');
        const badRes = spawnSync(pythonBin, [AUDIO_TO_MIDI, fakeMp3, '--out', path.join(tmpBase, 'bad.mid')], {
            encoding: 'utf8',
            env: { ...process.env, PYTHONUTF8: '1' },
        });
        assert.notEqual(badRes.status, 0, '损坏/未支持压缩音频无 ffmpeg 时应返回非零退出码');
        assert.ok(badRes.stderr.includes('ffmpeg') && badRes.stderr.includes('.wav'), `报错应提示安装 ffmpeg 或转 .wav，实际: ${badRes.stderr}`);
    }
    ok(
        `2/7 audio_to_midi_local.py 实跑通过 (backend=${a2m.backend}, bpm=${a2m.estimated_bpm}, ` +
        `bass=${a2m.tracks.bass.note_count}, harmony=${a2m.tracks.harmony.note_count}, perc=${a2m.tracks.percussion.note_count})`
    );

    // ── 3. 实跑 midi_mine.py（零截断、BPM、D 小调音阶、16 分栅格、前半/后半对比） ──
    const mineJsonPath = path.join(tmpBase, 'mine_report.json');
    const mine = runPyJson(pythonBin, MIDI_MINE, [
        generatedMidPath,
        '--root', 'D',
        '--out', mineJsonPath,
        '--strict',
        '--json',
    ]);
    assert.ok(fs.existsSync(mineJsonPath), '--out 必须落盘 JSON 文件');
    assert.equal(mine.summary.all_integrity_ok, true, 'midi_mine 必须确认 100% 完整性通过');
    assert.equal(mine.summary.truncated_count, 0, 'midi_mine 必须报告 0 截断');
    assert.equal(mine.summary.time_signature, '4/4');
    assert.ok(Math.abs(mine.summary.bpm_median - 96) <= 2.5, `挖掘 BPM 应接近 96，实测 ${mine.summary.bpm_median}`);
    assert.ok(mine.summary.duration_sec_max >= 8.0 && mine.summary.total_bars_max >= 3.5);

    const f0 = mine.files[0];
    assert.equal(f0.root.note, 'D');
    assert.equal(f0.root.detected_note, 'D', `自动判根应命中 D，实测 ${f0.root.detected_note}`);

    // 校验 D 小调核心三音（0=D, 3=F/b3, 7=A/5）均被检出
    assert.ok(f0.overall.deg['0'].count > 0, '必须检出根音 D (offset 0)');
    assert.ok(f0.overall.deg['3'].count > 0, '必须检出小三度 F (offset 3 / b3)');
    assert.ok(f0.overall.deg['7'].count > 0, '必须检出纯五度 A (offset 7 / 5)');

    // 校验音域、力度、中位时值
    assert.ok(f0.overall.reg.min_midi <= 40, `音域下限应包含 D2(38)，实测 ${f0.overall.reg.min_midi}`);
    assert.ok(f0.overall.vmin >= 1 && f0.overall.vmin <= f0.overall.vmed && f0.overall.vmed <= f0.overall.vmax && f0.overall.vmax <= 127);
    assert.ok(f0.overall.meddur > 0, '中位时值必须大于 0');

    // 校验 16 分栅格 onset 密度向量（step 0..15）
    assert.equal(f0.overall.grid.counts.length, 16);
    assert.equal(f0.overall.grid.density.length, 16);
    const beatStepsSum = [0, 4, 8, 12].reduce((acc, s) => acc + f0.overall.grid.counts[s], 0);
    assert.ok(beatStepsSum >= 12, `正拍栅格 (0/4/8/12) 应聚集核心脉冲，实测总计 ${beatStepsSum}`);

    // 校验前半段 vs 后半段能量与密度递进
    const halves = f0.overall.halves;
    assert.ok(
        halves.second_half.note_count > halves.first_half.note_count,
        `后半段音符数应高于前半段 (${halves.second_half.note_count} vs ${halves.first_half.note_count})`
    );
    assert.ok(
        halves.comparison.energy_ratio > 1.15,
        `后半段能量比应显著抬升 (>1.15)，实测 ${halves.comparison.energy_ratio}`
    );
    ok(
        `3/7 midi_mine.py 特征挖掘通过 (0 截断, root=${f0.root.detected_note}, bpm=${mine.summary.bpm_median}, ` +
        `deg=[1:${f0.overall.deg['0'].count}, b3:${f0.overall.deg['3'].count}, 5:${f0.overall.deg['7'].count}], ` +
        `grid=${f0.overall.grid.ascii}, arc=${halves.comparison.arc_type} x${halves.comparison.energy_ratio})`
    );

    // ── 4. midi_mine.py SHA1 去重 + 截断防护拦截测试 ──
    const dedupDir = path.join(tmpBase, 'midi_dedup');
    fs.mkdirSync(dedupDir, { recursive: true });
    fs.copyFileSync(generatedMidPath, path.join(dedupDir, 'track_a.mid'));
    fs.copyFileSync(generatedMidPath, path.join(dedupDir, 'track_a_copy.mid'));
    const dedupMine = runPyJson(pythonBin, MIDI_MINE, [dedupDir, '--root', 'D', '--json']);
    assert.equal(dedupMine.summary.total_files, 2);
    assert.equal(dedupMine.summary.unique_files_count, 1, '相同 SHA1 必须去重为 1 份唯一素材');
    assert.equal(dedupMine.summary.duplicate_files_count, 1);

    const truncPath = path.join(tmpBase, 'corrupt_truncated.mid');
    const rawMid = fs.readFileSync(generatedMidPath);
    fs.writeFileSync(truncPath, rawMid.subarray(0, rawMid.length - 24));
    const truncRes = spawnSync(pythonBin, [MIDI_MINE, truncPath, '--strict', '--json'], {
        encoding: 'utf8',
        env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(truncRes.status, 2, '截断 .mid 在 --strict 模式下必须返回 exit code 2');
    const truncJson = JSON.parse(truncRes.stdout);
    assert.equal(truncJson.files[0].integrity.truncated, true, '必须准确标记 truncated=true');
    assert.equal(truncJson.files[0].integrity.ok, false);
    assert.equal(truncJson.summary.truncated_count, 1);

    // 校验 SMF Format-0 + Running Status + 多段 Tempo Map + CC 解析
    const fmt0Path = path.join(tmpBase, 'format0_running_status.mid');
    const fmt0Track = Buffer.from([
        0x00, 0xFF, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08, // 4/4
        0x00, 0xFF, 0x51, 0x03, 0x09, 0x89, 0x68,       // 96 BPM (625000 us)
        0x00, 0xB0, 0x40, 0x7F,                         // CC64 sustain on
        0x00, 0x90, 0x26, 0x64,                         // NoteOn D2 (38) vel 100 (sets running status 0x90)
        0x83, 0x60, 0x26, 0x00,                         // Running-status NoteOff D2 (vel=0) after 480 ticks (VLQ 0x83 0x60)
        0x00, 0x2D, 0x5A,                               // Running-status NoteOn A2 (45) vel 90
        0x83, 0x60, 0x2D, 0x00,                         // Running-status NoteOff A2 after 480 ticks
        0x00, 0xFF, 0x51, 0x03, 0x06, 0xEF, 0x49,       // Tempo change -> ~132 BPM (454473 us)
        0x00, 0x90, 0x35, 0x6E,                         // NoteOn F3 (53) vel 110
        0x83, 0x60, 0x35, 0x00,                         // Running-status NoteOff F3
        0x00, 0xFF, 0x2F, 0x00,                         // End of Track
    ]);
    const fmt0Hdr = Buffer.from([
        0x4D, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, // MThd len=6
        0x00, 0x00, 0x00, 0x01, 0x01, 0xE0,             // Format 0, 1 track, PPQ=480
    ]);
    const fmt0TrkHdr = Buffer.alloc(8);
    fmt0TrkHdr.write('MTrk', 0, 'ascii');
    fmt0TrkHdr.writeUInt32BE(fmt0Track.length, 4);
    fs.writeFileSync(fmt0Path, Buffer.concat([fmt0Hdr, fmt0TrkHdr, fmt0Track]));

    const fmt0Mine = runPyJson(pythonBin, MIDI_MINE, [fmt0Path, '--strict', '--json']);
    assert.equal(fmt0Mine.files[0].integrity.ok, true);
    assert.equal(fmt0Mine.files[0].integrity.format, 0, '必须正确识别 SMF Format-0');
    assert.equal(fmt0Mine.files[0].overall.note_count, 3, 'Running Status 3 音符必须完整解析');
    assert.equal(fmt0Mine.files[0].tempo.tempo_map.length, 2, '多段 Tempo Map 必须完整提取');
    assert.equal(fmt0Mine.files[0].overall.cc.total_events, 1, 'CC64 控制事件必须计入');
    ok('4/7 midi_mine.py SHA1 查重、截断拦截（--strict exit 2）及 SMF Format-0/Running-Status/多速图解析通过');

    // ── 5. 实跑 process_suno_delivery.mjs 路径 A：仅音频（含重复 WAV + 子分轨）→ 自动转 MIDI → 挖掘 → 沙箱入库 ──
    const sandboxRoot = path.join(tmpBase, 'sandbox_repo');
    const sandboxAudioDir = path.join(sandboxRoot, 'assets', 'audio');
    const sandboxReportsDir = path.join(sandboxRoot, 'docs', 'architecture', 'music_processing', 'reports');
    const inputDirA = path.join(tmpBase, 'suno_drop_sanctuary');
    fs.mkdirSync(inputDirA, { recursive: true });
    fs.copyFileSync(wavPath, path.join(inputDirA, 'Alchemy_Sanctuary_Master.wav'));
    fs.copyFileSync(wavPath, path.join(inputDirA, 'Alchemy_Sanctuary_Master_Redownload.wav')); // 同 SHA1 重复
    // 附带一个不同内容的独立 Bass 子分轨，验证归档至 _suno_stems 而不干扰主槽位匹配
    synthesizeDMinorTestWav(path.join(inputDirA, 'Alchemy_Sanctuary (Bass).wav'), { sampleRate: 22050, bpm: 96, bars: 2 });

    const reportPathA = path.join(sandboxReportsDir, 'sanctuary_delivery.json');
    const outA = execFileSync(process.execPath, [
        PROCESS_DELIVERY,
        '--input', inputDirA,
        '--scene', 'sanctuary',
        '--audio-dir', sandboxAudioDir,
        '--repo-root', sandboxRoot,
        '--reports-dir', sandboxReportsDir,
        '--out-report', reportPathA,
    ], { encoding: 'utf8' });
    assert.ok(outA.includes('[process_suno_delivery] OK'), '路径 A CLI 必须成功输出');
    assert.ok(fs.existsSync(reportPathA), '路径 A 分析报告 JSON 必须落盘');

    const repA = JSON.parse(fs.readFileSync(reportPathA, 'utf8'));
    assert.equal(repA.inventory.duplicateCount, 1, '路径 A 必须检出 1 个重复 WAV');
    assert.equal(repA.midiPipeline.source, 'local_audio_to_midi', '无 .mid 时必须自动走 audio_to_midi_local.py');
    assert.equal(repA.specAudit.truncationFree, true);
    assert.equal(repA.ingestion.manifestValidation.ok, true);
    assert.equal(repA.ingestion.archivedSubStems.length, 1, '子分轨 (Bass) 必须归档至 _suno_stems');

    const sandboxManifestA = JSON.parse(fs.readFileSync(path.join(sandboxAudioDir, 'manifest.json'), 'utf8'));
    assert.equal(
        sandboxManifestA.stems.sanctuary.url,
        'assets/audio/stems/bgm_sanctuary_dmin_96bpm.wav',
        '沙箱 manifest.json 必须正确注册 sanctuary 主分轨 URL'
    );
    assert.ok(fs.existsSync(path.join(sandboxRoot, sandboxManifestA.stems.sanctuary.url)));
    ok('5/7 process_suno_delivery.mjs 路径 A（仅音频 → 自动转 MIDI → 挖掘 → 入库 + 刷新沙箱 manifest）通过');

    // ── 6. 实跑 process_suno_delivery.mjs 路径 B：已有 Suno MIDI + 音频 → 直接挖掘 → boss_ignis 专属主题入库 ──
    const inputDirB = path.join(tmpBase, 'suno_drop_ignis');
    fs.mkdirSync(inputDirB, { recursive: true });
    fs.copyFileSync(wavPath, path.join(inputDirB, 'Ignis_Furnace_Theme.wav'));
    fs.copyFileSync(generatedMidPath, path.join(inputDirB, 'Ignis_Furnace_Stems.mid'));

    const reportPathB = path.join(sandboxReportsDir, 'boss_ignis_delivery.json');
    const outB = execFileSync(process.execPath, [
        PROCESS_DELIVERY,
        '--input', inputDirB,
        '--scene', 'boss_ignis',
        '--audio-dir', sandboxAudioDir,
        '--repo-root', sandboxRoot,
        '--reports-dir', sandboxReportsDir,
        '--out-report', reportPathB,
    ], { encoding: 'utf8' });
    assert.ok(outB.includes('[process_suno_delivery] OK'));
    const repB = JSON.parse(fs.readFileSync(reportPathB, 'utf8'));
    assert.equal(repB.midiPipeline.source, 'suno_native_midi', '目录已有 .mid 时必须直接挖掘而不重复转译');
    assert.equal(repB.midiPipeline.transcription, null);
    assert.equal(repB.specAudit.truncationFree, true);
    assert.equal(repB.ingestion.manifestValidation.ok, true);

    const sandboxManifestB = JSON.parse(fs.readFileSync(path.join(sandboxAudioDir, 'manifest.json'), 'utf8'));
    assert.equal(sandboxManifestB.stems.sanctuary.url, 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.wav', '既有 sanctuary 槽位应保留');
    assert.equal(sandboxManifestB.bossThemes.ignis.url, 'assets/audio/stems/bgm_boss_ignis.wav', 'boss_ignis 必须注册至 bossThemes.ignis');
    assert.ok(fs.existsSync(path.join(sandboxRoot, sandboxManifestB.bossThemes.ignis.url)));
    ok('6/7 process_suno_delivery.mjs 路径 B（原生 Suno MIDI 直接挖掘 + boss_ignis 主题入库）通过');

    // ── 7. 仓库真实 assets/audio/manifest.json 零污染守卫 + sync_audio_manifest --check ──
    const realManifestAfterSha1 = sha1File(REAL_MANIFEST);
    const realStemsAfter = fs.readdirSync(REAL_STEMS_DIR).sort();
    assert.equal(realManifestAfterSha1, realManifestBeforeSha1, '严禁污染仓库真实 assets/audio/manifest.json');
    assert.deepEqual(realStemsAfter, realStemsBefore, '严禁污染仓库真实 assets/audio/stems/');
    const syncCheck = execFileSync(process.execPath, [SYNC_MANIFEST, '--check'], { encoding: 'utf8' });
    assert.ok(syncCheck.includes('OK'), '仓库真实 sync_audio_manifest.mjs --check 必须保持 OK');
    ok('7/7 仓库真实 assets/audio/manifest.json 与 stems/ 零污染守卫 + sync_audio_manifest --check 通过');
} finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
}

console.log(`\nALL ${passed} SUNO AUDIO/MIDI PIPELINE E2E TESTS PASSED.`);
