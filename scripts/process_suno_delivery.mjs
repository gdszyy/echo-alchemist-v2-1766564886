#!/usr/bin/env node
/**
 * scripts/process_suno_delivery.mjs — 一键端到端 Suno 音频/分轨/MIDI 交付物本地后处理与入库 CLI
 *
 * 严格本地合规流水线：只处理用户本地已下载的 Suno 音频与 MIDI 文件，绝不访问网络或抓取账号凭据。
 *
 * 功能链路：
 *   1. 扫描 --input 目录中的音频（.wav/.ogg/.opus/.mp3/.m4a/.webm）与 .mid/.midi 文件，计算 SHA1 查重（MUS-VALID-02）；
 *   2. MIDI 分支：
 *      - 若输入目录已有 Suno Studio 导出的 .mid 分轨，直接调用 scripts/midi_mine.py 全量深挖；
 *      - 若只有音频无 .mid，自动调用 scripts/audio_to_midi_local.py 拆轨生成 3 轨 SMF Type-1 (.mid) 后再调用 scripts/midi_mine.py；
 *   3. 规格核验与落盘：
 *      - 按 --scene 映射至方案 C 标准槽位文件名，将主音频复制到 assets/audio/stems/（独立子分轨归档至 stems/_suno_stems/<scene>/）；
 *      - 输出母版分析报告 JSON 至 --out-report（默认 docs/architecture/music_processing/reports/<scene>_suno_delivery_report.json）；
 *      - 自动调用 scripts/sync_audio_manifest.mjs 刷新并校验 assets/audio/manifest.json（零悬空 URL 门禁）。
 *
 * 用法：
 *   node scripts/process_suno_delivery.mjs --input D:\downloads\suno_sanctuary --scene sanctuary
 *   node scripts/process_suno_delivery.mjs --input ./drop --scene boss_ignis --out-report ./report.json
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
    SUPPORTED_AUDIO_EXTENSIONS,
} from '../src/audio/audio_pack_manifest.js';
import {
    buildManifestFromDisk,
    matchStemSlot,
    validateManifestOnDisk,
} from './sync_audio_manifest.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_AUDIO_DIR = path.join(DEFAULT_REPO_ROOT, 'assets', 'audio');
const DEFAULT_REPORTS_DIR = path.join(DEFAULT_REPO_ROOT, 'docs', 'architecture', 'music_processing', 'reports');
const MIDI_MINE_SCRIPT = path.join(__dirname, 'midi_mine.py');
const AUDIO_TO_MIDI_SCRIPT = path.join(__dirname, 'audio_to_midi_local.py');
const SYNC_MANIFEST_SCRIPT = path.join(__dirname, 'sync_audio_manifest.mjs');

const AUDIO_EXT_SET = new Set([...SUPPORTED_AUDIO_EXTENSIONS, '.flac']);
const MIDI_EXT_SET = new Set(['.mid', '.midi']);
const WEB_FORMAT_PRIORITY = new Map(SUPPORTED_AUDIO_EXTENSIONS.map((ext, idx) => [ext, idx]));
const TRANSCRIBE_FORMAT_PRIORITY = new Map(['.wav', '.flac', '.ogg', '.mp3', '.opus', '.m4a', '.webm'].map((e, i) => [e, i]));
const MAX_RECOMMENDED_STEM_BYTES = 2.6 * 1024 * 1024;

const CORE_SCENE_SPECS = Object.freeze({
    sanctuary: {
        scene: 'sanctuary',
        kind: 'stem',
        manifestKey: 'sanctuary',
        targetBase: 'bgm_sanctuary_dmin_96bpm',
        expectedBpm: 96,
        expectedRoot: 'D',
        label: '圣所/工坊/炼金分馏仪',
    },
    combat: {
        scene: 'combat',
        kind: 'stem',
        manifestKey: 'combat',
        targetBase: 'bgm_combat_dmin_118bpm',
        expectedBpm: 118,
        expectedRoot: 'D',
        label: '常规战斗/试炼场',
    },
    boss_calm: {
        scene: 'boss_calm',
        kind: 'stem',
        manifestKey: 'boss_calm',
        targetBase: 'bgm_boss_calm_dmin_132bpm',
        expectedBpm: 132,
        expectedRoot: 'D',
        label: 'Boss 一阶段决战',
    },
    boss_rage: {
        scene: 'boss_rage',
        kind: 'stem',
        manifestKey: 'boss_rage',
        targetBase: 'bgm_boss_rage_dmin_144bpm',
        expectedBpm: 144,
        expectedRoot: 'D',
        label: 'Boss 狂暴二阶段',
    },
});

const BOSS_BPM_HINTS = Object.freeze({
    ignis: { bpm: 136, root: 'D' },
    glacies: { bpm: 124, root: 'D' },
    tesla: { bpm: 140, root: 'D' },
    ouroboros: { bpm: 144, root: 'D' },
    mikro: { bpm: 138, root: 'D' },
    devourer: { bpm: 132, root: 'D' },
    viridis: { bpm: 134, root: 'D' },
    chimera: { bpm: 142, root: 'D' },
});

/**
 * 解析 --scene 参数到方案 C 规范槽位与期望乐理指标
 */
export function resolveSceneSpec(rawScene) {
    if (!rawScene || typeof rawScene !== 'string') {
        throw new Error('必须指定 --scene（如 sanctuary / combat / boss_calm / boss_rage / boss_ignis）');
    }
    const norm = rawScene.trim().toLowerCase().replace(/-/g, '_');
    if (CORE_SCENE_SPECS[norm]) {
        return { ...CORE_SCENE_SPECS[norm] };
    }

    // boss_<id> 或 boss_<id>_rage，或直接传已知 boss id（如 ignis / glacies）
    let bossMatch = norm.match(/^boss_([a-z0-9]+)(?:_(rage))?$/);
    if (!bossMatch && BOSS_BPM_HINTS[norm]) {
        bossMatch = [norm, norm, undefined];
    }
    if (bossMatch) {
        const bossId = bossMatch[1];
        const isRage = Boolean(bossMatch[2]);
        if (bossId === 'calm') return { ...CORE_SCENE_SPECS.boss_calm };
        if (bossId === 'rage') return { ...CORE_SCENE_SPECS.boss_rage };
        const hint = BOSS_BPM_HINTS[bossId] || { bpm: isRage ? 144 : 132, root: 'D' };
        const manifestKey = isRage ? `${bossId}_rage` : bossId;
        const targetBase = isRage ? `bgm_boss_${bossId}_rage` : `bgm_boss_${bossId}`;
        return {
            scene: norm,
            kind: 'bossTheme',
            manifestKey,
            targetBase,
            expectedBpm: isRage ? Math.max(144, hint.bpm) : hint.bpm,
            expectedRoot: hint.root,
            label: `Boss 专属主题 (${manifestKey})`,
        };
    }

    throw new Error(
        `无法识别的 --scene="${rawScene}"。支持：sanctuary, combat, boss_calm, boss_rage, boss_<id> (如 boss_ignis, boss_glacies, boss_tesla, boss_ouroboros)`
    );
}

function sha1File(filePath) {
    const hash = crypto.createHash('sha1');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
}

function walkFiles(dirPath) {
    const results = [];
    const stack = [dirPath];
    while (stack.length > 0) {
        const current = stack.pop();
        const entries = fs.readdirSync(current, { withFileTypes: true })
            .sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
            if (entry.name.startsWith('.')) continue;
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) {
                stack.push(full);
            } else if (entry.isFile()) {
                results.push(full);
            }
        }
    }
    return results.sort((a, b) => a.localeCompare(b));
}

/**
 * 判断一个音频文件名是否像 Suno 拆出的单项子分轨（而非全曲/主轨）
 */
function isLikelySubStem(filename) {
    const base = path.basename(filename, path.extname(filename)).toLowerCase();
    // Suno Studio 常见格式："Track Name (Bass).wav", "Track Name (Drums).wav", "track_percussion.wav"
    if (/\((?:bass|drums?|vocals?|backing\s*vocals?|other|synth|guitar|keyboard|piano|percussion|fx|woodwinds?|strings?|brass|instrumental)\)\s*$/.test(base)) {
        return true;
    }
    if (/(?:^|[_\-\s])(bass|drums?|vocals?|percussion|synth|guitar|keyboard|woodwinds?|fx|harmony)(?:$|[_\-\s](?:stem|track))/.test(base)) {
        return true;
    }
    return false;
}

function detectPythonExecutable(explicitBin = null) {
    if (explicitBin) return explicitBin;
    const candidates = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
    for (const cmd of candidates) {
        const probe = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
        if (probe.status === 0) return cmd;
    }
    throw new Error('未找到可用的 Python 3 可执行文件（已尝试 python / python3），请通过 --python 指定路径。');
}

function runPythonJson(pythonBin, scriptPath, scriptArgs) {
    const proc = spawnSync(pythonBin, [scriptPath, ...scriptArgs], {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });
    if (proc.status !== 0) {
        const detail = (proc.stderr || proc.stdout || `exit code ${proc.status}`).trim();
        throw new Error(`${path.basename(scriptPath)} 执行失败 (exit ${proc.status}): ${detail}`);
    }
    const raw = (proc.stdout || '').trim();
    if (!raw) {
        throw new Error(`${path.basename(scriptPath)} 未返回 JSON 输出`);
    }
    return JSON.parse(raw);
}

function pickPrimaryAudio(uniqueAudioEntries, priorityMap) {
    if (uniqueAudioEntries.length === 0) return null;
    const scored = [...uniqueAudioEntries].sort((a, b) => {
        // 1. Prefer full mix (non-sub-stem) over isolated sub-stems
        if (a.isSubStem !== b.isSubStem) return a.isSubStem ? 1 : -1;
        // 2. Format priority
        const pa = priorityMap.get(a.ext) ?? 99;
        const pb = priorityMap.get(b.ext) ?? 99;
        if (pa !== pb) return pa - pb;
        // 3. Larger non-empty file tends to be full-length master
        if (a.size !== b.size) return b.size - a.size;
        return a.basename.localeCompare(b.basename);
    });
    return scored[0];
}

function toPosixRel(rootDir, absPath) {
    return path.relative(rootDir, absPath).split(path.sep).join('/');
}

/**
 * 执行完整的 Suno 交付物本地处理与入库流水线
 */
export function processSunoDelivery({
    inputDir,
    scene,
    outReport = null,
    audioDir = DEFAULT_AUDIO_DIR,
    repoRoot = DEFAULT_REPO_ROOT,
    reportsDir = DEFAULT_REPORTS_DIR,
    rootOverride = null,
    bpmOverride = null,
    backend = 'auto',
    pythonBin = null,
    dryRun = false,
} = {}) {
    const absInputDir = path.resolve(inputDir);
    if (!fs.existsSync(absInputDir) || !fs.statSync(absInputDir).isDirectory()) {
        throw new Error(`输入目录不存在或不是目录: ${absInputDir}`);
    }

    const sceneSpec = resolveSceneSpec(scene);
    const absAudioDir = path.resolve(audioDir);
    const absRepoRoot = path.resolve(repoRoot);
    const absReportsDir = path.resolve(reportsDir);
    const absReportPath = outReport
        ? path.resolve(outReport)
        : path.join(absReportsDir, `${sceneSpec.scene}_suno_delivery_report.json`);

    const py = detectPythonExecutable(pythonBin);

    // ── Step 1: 扫描音频与 MIDI 并执行 SHA1 查重 ──
    const allFiles = walkFiles(absInputDir);
    const seenSha1 = new Map();
    const audioFiles = [];
    const midiFiles = [];
    const duplicates = [];
    const ignoredFiles = [];

    for (const absFile of allFiles) {
        const ext = path.extname(absFile).toLowerCase();
        const isAudio = AUDIO_EXT_SET.has(ext);
        const isMidi = MIDI_EXT_SET.has(ext);
        if (!isAudio && !isMidi) {
            ignoredFiles.push(path.relative(absInputDir, absFile));
            continue;
        }
        const stat = fs.statSync(absFile);
        const sha1 = sha1File(absFile);
        const entry = {
            path: absFile,
            relPath: toPosixRel(absInputDir, absFile),
            basename: path.basename(absFile),
            ext,
            size: stat.size,
            sha1,
            kind: isMidi ? 'midi' : 'audio',
            isSubStem: isAudio ? isLikelySubStem(absFile) : false,
            isDuplicate: false,
            duplicateOf: null,
        };

        if (seenSha1.has(sha1)) {
            entry.isDuplicate = true;
            entry.duplicateOf = seenSha1.get(sha1);
            duplicates.push({
                file: entry.relPath,
                kind: entry.kind,
                sha1,
                duplicateOf: entry.duplicateOf,
                policy: 'MUS-VALID-02: provenance kept, excluded from duplicate ingestion',
            });
        } else {
            seenSha1.set(sha1, entry.relPath);
        }

        if (isMidi) {
            midiFiles.push(entry);
        } else {
            audioFiles.push(entry);
        }
    }

    const uniqueAudio = audioFiles.filter((f) => !f.isDuplicate && f.size > 0);
    const uniqueMidi = midiFiles.filter((f) => !f.isDuplicate && f.size > 0);

    if (uniqueAudio.length === 0 && uniqueMidi.length === 0) {
        throw new Error(`输入目录中未找到有效音频或 MIDI 文件: ${absInputDir}`);
    }

    // ── Step 2: MIDI 分支（已有 Suno .mid 直接挖掘；否则 audio_to_midi_local.py 拆轨转译再挖掘） ──
    const mineRoot = rootOverride || sceneSpec.expectedRoot;
    let midiSource = 'none';
    let transcriptionResult = null;
    let miningTargets = [];

    if (midiFiles.length > 0) {
        midiSource = 'suno_native_midi';
        // 传入全部扫描到的 .mid（含重复项），让 midi_mine.py 也完整记录去重溯源
        miningTargets = midiFiles.map((m) => m.path);
    } else if (uniqueAudio.length > 0) {
        midiSource = 'local_audio_to_midi';
        const transcribeAudio = pickPrimaryAudio(uniqueAudio, TRANSCRIBE_FORMAT_PRIORITY);
        const generatedMidiDir = path.join(path.dirname(absReportPath), 'midi');
        fs.mkdirSync(generatedMidiDir, { recursive: true });
        const generatedMidiPath = path.join(generatedMidiDir, `${sceneSpec.scene}_local_transcribed.mid`);

        const a2mArgs = [
            transcribeAudio.path,
            '--out',
            generatedMidiPath,
            '--backend',
            backend,
            '--json',
        ];
        if (bpmOverride !== null && Number.isFinite(Number(bpmOverride))) {
            a2mArgs.push('--bpm', String(bpmOverride));
        }

        transcriptionResult = runPythonJson(py, AUDIO_TO_MIDI_SCRIPT, a2mArgs);
        miningTargets = [generatedMidiPath];
    }

    let miningReport = null;
    if (miningTargets.length > 0) {
        const mineArgs = [...miningTargets, '--json'];
        if (mineRoot) {
            mineArgs.push('--root', mineRoot);
        }
        miningReport = runPythonJson(py, MIDI_MINE_SCRIPT, mineArgs);
    }

    // ── Step 3: 规格核验（零截断 / BPM / 调性 / 体积预算） ──
    const warnings = [];
    const recommendations = [];
    const truncationFree = miningReport ? Boolean(miningReport.summary?.all_integrity_ok) : false;
    if (miningReport && !truncationFree) {
        warnings.push(
            `MIDI 完整性告警：检测到 ${miningReport.summary.truncated_count} 个截断/损坏文件 (${(miningReport.summary.truncated_files || []).join(', ')})`
        );
    }

    const bpmDetected = miningReport?.summary?.bpm_median ?? transcriptionResult?.estimated_bpm ?? null;
    const bpmDelta = bpmDetected !== null ? Number((bpmDetected - sceneSpec.expectedBpm).toFixed(2)) : null;
    if (bpmDelta !== null && Math.abs(bpmDelta) > 4.0) {
        warnings.push(
            `BPM 偏差提示：实测 ${bpmDetected} BPM，场景 ${sceneSpec.scene} 目标为 ${sceneSpec.expectedBpm} BPM（差值 ${bpmDelta > 0 ? '+' : ''}${bpmDelta}）`
        );
    }

    const rootDetected = miningReport?.files?.find((f) => !f.is_duplicate)?.root?.detected_note
        ?? miningReport?.summary?.root_note
        ?? null;

    // ── Step 4: 复制符合规格的主音轨/分轨到 assets/audio/stems/ 并刷新 manifest.json ──
    const copiedStems = [];
    const archivedSubStems = [];
    const primaryPlayable = pickPrimaryAudio(
        uniqueAudio.filter((f) => WEB_FORMAT_PRIORITY.has(f.ext)),
        WEB_FORMAT_PRIORITY
    );

    if (!primaryPlayable && uniqueAudio.length > 0) {
        warnings.push(
            `发现音频但扩展名不在 Web 交付白名单 (${SUPPORTED_AUDIO_EXTENSIONS.join(', ')})；请转为 .ogg (Opus 96kbps) 或 .wav/.mp3`
        );
    }

    let manifestPath = path.join(absAudioDir, 'manifest.json');
    let manifestSummary = null;
    let manifestValidation = null;
    let manifestSyncMode = dryRun ? 'dry_run_skipped' : 'none';

    if (primaryPlayable) {
        if (primaryPlayable.size > MAX_RECOMMENDED_STEM_BYTES) {
            warnings.push(
                `主音轨体积偏大 (${(primaryPlayable.size / 1024 / 1024).toFixed(2)} MB > 2.6 MB)：建议发布前压缩为 .ogg (Opus 96kbps)`
            );
            recommendations.push('使用 ffmpeg -i input.wav -c:a libopus -b:a 96k output.ogg 压缩至 Web 包体预算内');
        }
        if (primaryPlayable.ext === '.wav') {
            recommendations.push('当前入库为无损母版 .wav，运行期/上线前建议补充同槽位 .ogg（manifest 自动优先 .ogg）');
        }

        const targetFileName = `${sceneSpec.targetBase}${primaryPlayable.ext}`;
        const slotVerify = matchStemSlot(targetFileName);
        if (!slotVerify) {
            throw new Error(`内部命名映射异常：${targetFileName} 未被 sync_audio_manifest.matchStemSlot 识别`);
        }

        const stemsDir = path.join(absAudioDir, 'stems');
        const dstMain = path.join(stemsDir, targetFileName);

        if (!dryRun) {
            fs.mkdirSync(stemsDir, { recursive: true });
            fs.copyFileSync(primaryPlayable.path, dstMain);
        }
        copiedStems.push({
            source: primaryPlayable.relPath,
            target: toPosixRel(absRepoRoot, dstMain),
            targetAbs: dstMain,
            slot: slotVerify,
            sha1: primaryPlayable.sha1,
            sizeBytes: primaryPlayable.size,
            copied: !dryRun,
        });

        // 将其余独立分轨音频归档至 stems/_suno_stems/<scene>/（不干扰 sync_audio_manifest 顶层主轨扫描）
        const subStems = uniqueAudio.filter((f) => f.path !== primaryPlayable.path && f.isSubStem);
        if (subStems.length > 0) {
            const subDir = path.join(stemsDir, '_suno_stems', sceneSpec.scene);
            if (!dryRun) {
                fs.mkdirSync(subDir, { recursive: true });
            }
            for (const sub of subStems) {
                const subDst = path.join(subDir, sub.basename);
                if (!dryRun) {
                    fs.copyFileSync(sub.path, subDst);
                }
                archivedSubStems.push({
                    source: sub.relPath,
                    target: toPosixRel(absRepoRoot, subDst),
                    sha1: sub.sha1,
                    sizeBytes: sub.size,
                    copied: !dryRun,
                });
            }
        }
    }

    // 同步 assets/audio/manifest.json
    if (!dryRun) {
        const isDefaultRepoTarget =
            path.resolve(absAudioDir) === path.resolve(DEFAULT_AUDIO_DIR) &&
            path.resolve(absRepoRoot) === path.resolve(DEFAULT_REPO_ROOT);

        if (isDefaultRepoTarget) {
            manifestSyncMode = 'cli_sync_audio_manifest';
            execFileSync(process.execPath, [SYNC_MANIFEST_SCRIPT], { encoding: 'utf8' });
            execFileSync(process.execPath, [SYNC_MANIFEST_SCRIPT, '--check'], { encoding: 'utf8' });
            const checked = validateManifestOnDisk({ repoRoot: absRepoRoot, manifestPath });
            manifestValidation = { ok: checked.ok, errors: checked.errors };
            manifestSummary = {
                stemsReady: Object.values(checked.raw.stems || {}).filter((s) => !!s.url).length,
                stemsTotal: Object.keys(checked.raw.stems || {}).length,
                bossThemesReady: Object.keys(checked.raw.bossThemes || {}).length,
            };
        } else {
            // 隔离目录模式（供自动化测试或沙箱预演使用，绝不污染仓库真实 assets/audio/manifest.json）
            manifestSyncMode = 'module_buildManifestFromDisk';
            let existing = null;
            if (fs.existsSync(manifestPath)) {
                try {
                    existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
                } catch {
                    existing = null;
                }
            }
            fs.mkdirSync(path.join(absAudioDir, 'stems'), { recursive: true });
            fs.mkdirSync(path.join(absAudioDir, 'sfx'), { recursive: true });
            const built = buildManifestFromDisk({
                repoRoot: absRepoRoot,
                audioDir: absAudioDir,
                existingManifest: existing,
            });
            fs.writeFileSync(manifestPath, JSON.stringify(built.manifest, null, 2) + '\n', 'utf8');
            const checked = validateManifestOnDisk({ repoRoot: absRepoRoot, manifestPath });
            manifestSummary = built.summary;
            manifestValidation = { ok: checked.ok, errors: checked.errors };
            for (const w of built.warnings) {
                if (!warnings.includes(w)) warnings.push(w);
            }
        }

        if (!manifestValidation.ok) {
            throw new Error(`manifest 校验失败: ${manifestValidation.errors.join('; ')}`);
        }
    }

    // ── Step 5: 汇总并写入结构化分析报告 JSON ──
    const report = {
        schemaVersion: 1,
        tool: 'scripts/process_suno_delivery.mjs',
        generatedAt: new Date().toISOString(),
        scene: sceneSpec.scene,
        sceneSpec,
        inputDir: absInputDir,
        dryRun,
        inventory: {
            audioFilesCount: audioFiles.length,
            uniqueAudioCount: uniqueAudio.length,
            midiFilesCount: midiFiles.length,
            uniqueMidiCount: uniqueMidi.length,
            duplicateCount: duplicates.length,
            ignoredCount: ignoredFiles.length,
            duplicates,
            audioFiles: audioFiles.map(({ path: _p, ...rest }) => rest),
            midiFiles: midiFiles.map(({ path: _p, ...rest }) => rest),
        },
        midiPipeline: {
            source: midiSource,
            transcription: transcriptionResult,
            miningReport,
        },
        specAudit: {
            truncationFree,
            bpmDetected,
            bpmExpected: sceneSpec.expectedBpm,
            bpmDelta,
            rootDetected,
            rootExpected: sceneSpec.expectedRoot,
            warnings,
            recommendations,
        },
        ingestion: {
            audioDir: absAudioDir,
            copiedStems,
            archivedSubStems,
            manifestPath,
            manifestSyncMode,
            manifestSummary,
            manifestValidation,
        },
    };

    fs.mkdirSync(path.dirname(absReportPath), { recursive: true });
    fs.writeFileSync(absReportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

    return { report, reportPath: absReportPath };
}

function parseCliArgs(argv) {
    const opts = {
        inputDir: null,
        scene: null,
        outReport: null,
        audioDir: DEFAULT_AUDIO_DIR,
        repoRoot: DEFAULT_REPO_ROOT,
        reportsDir: DEFAULT_REPORTS_DIR,
        rootOverride: null,
        bpmOverride: null,
        backend: 'auto',
        pythonBin: null,
        dryRun: false,
        asJson: false,
        help: false,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const next = () => {
            if (i + 1 >= argv.length) throw new Error(`参数 ${arg} 缺少取值`);
            return argv[++i];
        };
        if (arg === '--help' || arg === '-h') opts.help = true;
        else if (arg === '--input' || arg === '-i') opts.inputDir = next();
        else if (arg === '--scene' || arg === '-s') opts.scene = next();
        else if (arg === '--out-report' || arg === '-o') opts.outReport = next();
        else if (arg === '--audio-dir') opts.audioDir = next();
        else if (arg === '--repo-root') opts.repoRoot = next();
        else if (arg === '--reports-dir') opts.reportsDir = next();
        else if (arg === '--root') opts.rootOverride = next();
        else if (arg === '--bpm') opts.bpmOverride = Number(next());
        else if (arg === '--backend') opts.backend = next();
        else if (arg === '--python') opts.pythonBin = next();
        else if (arg === '--dry-run') opts.dryRun = true;
        else if (arg === '--json') opts.asJson = true;
        else throw new Error(`未知参数: ${arg}`);
    }
    return opts;
}

function printUsage() {
    console.log(`用法:
  node scripts/process_suno_delivery.mjs --input <目录> --scene <场景> [选项]

必需参数:
  --input <dir>        Suno 本地导出目录（包含 .wav/.ogg/.mp3 及可选 .mid）
  --scene <name>       场景名：sanctuary | combat | boss_calm | boss_rage | boss_ignis | boss_glacies | boss_tesla | boss_ouroboros 等

可选参数:
  --out-report <json>  分析报告 JSON 输出路径（默认 docs/architecture/music_processing/reports/<scene>_suno_delivery_report.json）
  --root <note>        锁定乐理根音（默认 D）
  --bpm <num>          本地音频转 MIDI 时手动覆盖 BPM（默认自动估速）
  --backend <mode>     audio_to_midi_local 后端：auto | local | ai（默认 auto）
  --audio-dir <dir>    自定义音频资产目录（默认 assets/audio；测试隔离用）
  --repo-root <dir>    自定义相对路径根（与 --audio-dir 搭配用于沙箱测试）
  --reports-dir <dir>  自定义默认报告目录
  --dry-run            仅扫描/转译/挖掘与写报告，不修改 assets/audio/ 与 manifest.json
  --json               将完整报告 JSON 打印到标准输出
`);
}

async function runCli() {
    const opts = parseCliArgs(process.argv.slice(2));
    if (opts.help || (!opts.inputDir && !opts.scene)) {
        printUsage();
        process.exit(opts.help ? 0 : 1);
    }
    if (!opts.inputDir) throw new Error('缺少必需参数 --input <目录>');
    if (!opts.scene) throw new Error('缺少必需参数 --scene <场景>');

    const { report, reportPath } = processSunoDelivery(opts);
    if (opts.asJson) {
        console.log(JSON.stringify(report, null, 2));
        return;
    }

    const inv = report.inventory;
    const audit = report.specAudit;
    console.log(`[process_suno_delivery] OK — scene=${report.scene} (${report.sceneSpec.label})`);
    console.log(
        `  扫描: audio=${inv.audioFilesCount} (unique=${inv.uniqueAudioCount}), midi=${inv.midiFilesCount} (unique=${inv.uniqueMidiCount}), dup=${inv.duplicateCount}`
    );
    console.log(
        `  MIDI 管线: ${report.midiPipeline.source} | 完整性=${audit.truncationFree ? 'OK (0 截断)' : 'WARN'} | ` +
        `BPM=${audit.bpmDetected ?? 'N/A'} (目标 ${audit.bpmExpected}) | 根音=${audit.rootDetected ?? 'N/A'}`
    );
    if (report.ingestion.copiedStems.length > 0) {
        for (const s of report.ingestion.copiedStems) {
            console.log(`  主轨入库: ${s.source} -> ${s.target} (${(s.sizeBytes / 1024).toFixed(1)} KB, sha1=${s.sha1.slice(0, 10)})`);
        }
    }
    if (report.ingestion.manifestSummary) {
        const ms = report.ingestion.manifestSummary;
        console.log(
            `  Manifest: ${report.ingestion.manifestSyncMode} | BGM ${ms.stemsReady}/${ms.stemsTotal}` +
            (ms.bossThemesReady ? ` (+${ms.bossThemesReady} Boss 主题)` : '') +
            ` | 校验=${report.ingestion.manifestValidation?.ok ? 'PASS' : 'FAIL'}`
        );
    }
    console.log(`  报告输出: ${reportPath}`);
    if (audit.warnings.length > 0) {
        console.warn('  告警:\n   - ' + audit.warnings.join('\n   - '));
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    runCli().catch((err) => {
        console.error('[process_suno_delivery] Error:', err.message || err);
        process.exit(1);
    });
}
