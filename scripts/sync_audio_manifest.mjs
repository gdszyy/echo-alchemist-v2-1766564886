/**
 * scripts/sync_audio_manifest.mjs — Ver 13.7 方案 C 暗黑炼金音频清单扫描、导入与校验 CLI
 *
 * 用法：
 *   node scripts/sync_audio_manifest.mjs                          # 扫描 assets/audio/{stems,sfx} 并重写 assets/audio/manifest.json
 *   node scripts/sync_audio_manifest.mjs --import <外部下载目录>   # 自动识别散落音频并归类复制到 assets/audio/ 后刷新清单
 *   node scripts/sync_audio_manifest.mjs --check                  # CI 校验模式：检查 manifest.json 合法且无悬空 URL
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DARK_ALCHEMY_STEM_SLOTS,
    DARK_ALCHEMY_SFX_SLOTS,
    SUPPORTED_AUDIO_EXTENSIONS,
} from '../src/audio/audio_pack_manifest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_AUDIO_DIR = path.join(REPO_ROOT, 'assets', 'audio');

const EXT_PRIORITY = new Map(SUPPORTED_AUDIO_EXTENSIONS.map((ext, idx) => [ext, idx]));
const MAX_RECOMMENDED_STEM_BYTES = 2.6 * 1024 * 1024;
const MAX_RECOMMENDED_SFX_BYTES = 260 * 1024;

function isSupportedAudioFile(filename) {
    const ext = path.extname(filename).toLowerCase();
    return EXT_PRIORITY.has(ext);
}

function sortByFormatPreference(files) {
    return [...files].sort((a, b) => {
        const ea = EXT_PRIORITY.get(path.extname(a).toLowerCase()) ?? 99;
        const eb = EXT_PRIORITY.get(path.extname(b).toLowerCase()) ?? 99;
        if (ea !== eb) return ea - eb;
        return a.localeCompare(b);
    });
}

function toWebPath(repoRoot, absFile) {
    return path.relative(repoRoot, absFile).split(path.sep).join('/');
}

/**
 * 判断一个文件名归属于哪一个 BGM 分轨槽位（或 Boss 专属主题）
 */
export function matchStemSlot(filename) {
    const base = path.basename(filename, path.extname(filename)).toLowerCase();
    if (/^(?:bgm_)?sanctuary(?:[_-].*)?$/.test(base)) return { kind: 'stem', key: 'sanctuary' };
    if (/^(?:bgm_)?combat(?:[_-].*)?$/.test(base)) return { kind: 'stem', key: 'combat' };
    if (/^(?:bgm_)?boss[_-]?rage(?:[_-].*)?$/.test(base)) return { kind: 'stem', key: 'boss_rage' };
    if (/^(?:bgm_)?boss[_-]?calm(?:[_-].*)?$/.test(base)) return { kind: 'stem', key: 'boss_calm' };
    const bossMatch = base.match(/^(?:bgm_)?boss[_-]([a-z0-9]+)(?:[_-](rage))?(?:[_-].*)?$/);
    if (bossMatch) {
        const bossId = bossMatch[1];
        if (bossId !== 'calm' && bossId !== 'rage') {
            return { kind: 'bossTheme', key: bossMatch[2] ? `${bossId}_rage` : bossId };
        }
    }
    return null;
}

/**
 * 判断一个文件名归属于哪一个 Foley SFX 槽位
 */
export function matchSfxSlot(filename) {
    const base = path.basename(filename, path.extname(filename)).toLowerCase();
    const slotIds = Object.keys(DARK_ALCHEMY_SFX_SLOTS).sort((a, b) => b.length - a.length);
    for (const slotId of slotIds) {
        if (base === slotId || base.startsWith(`${slotId}_`) || base.startsWith(`${slotId}-`)) {
            return slotId;
        }
    }
    return null;
}

/**
 * 从外部下载目录自动归类复制音频文件到 assets/audio/{stems,sfx}
 */
export function importFromDirectory(externalDir, audioDir = DEFAULT_AUDIO_DIR) {
    if (!fs.existsSync(externalDir)) {
        throw new Error(`导入目录不存在: ${externalDir}`);
    }
    const stemsDir = path.join(audioDir, 'stems');
    const sfxDir = path.join(audioDir, 'sfx');
    fs.mkdirSync(stemsDir, { recursive: true });
    fs.mkdirSync(sfxDir, { recursive: true });

    const imported = { stems: [], sfx: [], skipped: [] };
    const entries = fs.readdirSync(externalDir, { withFileTypes: true });
    for (const entry of entries) {
        if (!entry.isFile() || !isSupportedAudioFile(entry.name)) continue;
        const srcPath = path.join(externalDir, entry.name);
        const stemHit = matchStemSlot(entry.name);
        if (stemHit) {
            const dst = path.join(stemsDir, entry.name);
            fs.copyFileSync(srcPath, dst);
            imported.stems.push({ file: entry.name, target: stemHit.key });
            continue;
        }
        const sfxHit = matchSfxSlot(entry.name);
        if (sfxHit) {
            const dst = path.join(sfxDir, entry.name);
            fs.copyFileSync(srcPath, dst);
            imported.sfx.push({ file: entry.name, target: sfxHit });
            continue;
        }
        imported.skipped.push(entry.name);
    }
    return imported;
}

/**
 * 扫描磁盘上的 assets/audio/stems 与 assets/audio/sfx，生成完整 manifest 对象及预算告警
 */
export function buildManifestFromDisk({ repoRoot = REPO_ROOT, audioDir = DEFAULT_AUDIO_DIR, existingManifest = null } = {}) {
    const stemsDir = path.join(audioDir, 'stems');
    const sfxDir = path.join(audioDir, 'sfx');
    const warnings = [];

    const stemCandidates = new Map();
    const bossCandidates = new Map();
    if (fs.existsSync(stemsDir)) {
        const files = fs.readdirSync(stemsDir).filter(isSupportedAudioFile);
        for (const file of files) {
            const abs = path.join(stemsDir, file);
            const stat = fs.statSync(abs);
            if (stat.size === 0) {
                warnings.push(`空文件已忽略: ${toWebPath(repoRoot, abs)}`);
                continue;
            }
            if (stat.size > MAX_RECOMMENDED_STEM_BYTES) {
                warnings.push(`BGM 分轨体积偏大 (${(stat.size / 1024 / 1024).toFixed(2)} MB > 2.6 MB 建议转 Opus 96kbps): ${file}`);
            }
            const hit = matchStemSlot(file);
            if (!hit) continue;
            if (hit.kind === 'stem') {
                if (!stemCandidates.has(hit.key)) stemCandidates.set(hit.key, []);
                stemCandidates.get(hit.key).push(file);
            } else {
                if (!bossCandidates.has(hit.key)) bossCandidates.set(hit.key, []);
                bossCandidates.get(hit.key).push(file);
            }
        }
    }

    const stems = {};
    for (const [key, def] of Object.entries(DARK_ALCHEMY_STEM_SLOTS)) {
        const prev = existingManifest?.stems?.[key] || {};
        const picked = sortByFormatPreference(stemCandidates.get(key) || [])[0] || null;
        stems[key] = {
            url: picked ? toWebPath(repoRoot, path.join(stemsDir, picked)) : null,
            bpm: def.bpm,
            loopStart: Number.isFinite(Number(prev.loopStart)) ? Number(prev.loopStart) : 0,
            loopEnd: Number.isFinite(Number(prev.loopEnd)) ? Number(prev.loopEnd) : null,
            gain: Number.isFinite(Number(prev.gain)) ? Number(prev.gain) : def.gain,
            expectedFile: def.expectedFile,
            fallback: def.fallback,
            label: def.label,
        };
    }

    const bossThemes = {};
    for (const [bossKey, files] of [...bossCandidates.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const picked = sortByFormatPreference(files)[0];
        if (!picked) continue;
        const prev = existingManifest?.bossThemes?.[bossKey] || {};
        bossThemes[bossKey] = {
            url: toWebPath(repoRoot, path.join(stemsDir, picked)),
            gain: Number.isFinite(Number(prev.gain)) ? Number(prev.gain) : 0.84,
            loopStart: Number.isFinite(Number(prev.loopStart)) ? Number(prev.loopStart) : 0,
            loopEnd: Number.isFinite(Number(prev.loopEnd)) ? Number(prev.loopEnd) : null,
        };
    }

    const sfxCandidates = new Map();
    if (fs.existsSync(sfxDir)) {
        const files = fs.readdirSync(sfxDir).filter(isSupportedAudioFile);
        for (const file of files) {
            const abs = path.join(sfxDir, file);
            const stat = fs.statSync(abs);
            if (stat.size === 0) {
                warnings.push(`空文件已忽略: ${toWebPath(repoRoot, abs)}`);
                continue;
            }
            if (stat.size > MAX_RECOMMENDED_SFX_BYTES) {
                warnings.push(`SFX 体积偏大 (${(stat.size / 1024).toFixed(0)} KB > 260 KB): ${file}`);
            }
            const slotId = matchSfxSlot(file);
            if (!slotId) continue;
            if (!sfxCandidates.has(slotId)) sfxCandidates.set(slotId, []);
            sfxCandidates.get(slotId).push(file);
        }
    }

    const sfx = {};
    for (const [slotId, def] of Object.entries(DARK_ALCHEMY_SFX_SLOTS)) {
        const prev = existingManifest?.sfx?.[slotId] || {};
        const files = sortByFormatPreference(sfxCandidates.get(slotId) || []);
        sfx[slotId] = {
            urls: files.map((f) => toWebPath(repoRoot, path.join(sfxDir, f))),
            bus: prev.bus || def.bus,
            gain: Number.isFinite(Number(prev.gain)) ? Number(prev.gain) : def.gain,
            rateRange: Array.isArray(prev.rateRange) ? prev.rateRange : def.rateRange,
            mixMode: prev.mixMode || def.mixMode,
            expectedPattern: `assets/audio/sfx/${slotId}_*.ogg`,
            label: def.label,
        };
    }

    const manifest = {
        schemaVersion: 1,
        packName: 'dark-alchemy-scheme-c',
        version: '13.7.0',
        generatedAt: new Date().toISOString(),
        musicalSpec: {
            key: 'D Harmonic Minor / D Phrygian Dominant',
            rootNote: 'D2',
            rootHz: 73.42,
            loudnessTargetLufs: { bgm: -14, sfx: -10 },
            bpms: { sanctuary: 96, combat: 118, boss_calm: 132, boss_rage: 144 },
        },
        stems,
        bossThemes,
        sfx,
    };

    const summary = {
        stemsReady: Object.values(stems).filter((s) => !!s.url).length,
        stemsTotal: Object.keys(stems).length,
        bossThemesReady: Object.keys(bossThemes).length,
        sfxSlotsReady: Object.values(sfx).filter((s) => s.urls.length > 0).length,
        sfxSlotsTotal: Object.keys(sfx).length,
        sfxFilesTotal: Object.values(sfx).reduce((acc, s) => acc + s.urls.length, 0),
    };

    return { manifest, summary, warnings };
}

/**
 * 校验已有 manifest.json：格式正确且所有非空 URL 均真实存在于磁盘（零 404 门禁）
 */
export function validateManifestOnDisk({ repoRoot = REPO_ROOT, manifestPath = path.join(DEFAULT_AUDIO_DIR, 'manifest.json') } = {}) {
    if (!fs.existsSync(manifestPath)) {
        return { ok: false, errors: [`manifest 不存在: ${manifestPath}`] };
    }
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const errors = [];
    if (raw.schemaVersion !== 1) errors.push(`不支持的 schemaVersion: ${raw.schemaVersion}`);
    for (const [k, v] of Object.entries(raw.stems || {})) {
        if (v?.url) {
            const abs = path.join(repoRoot, v.url);
            if (!fs.existsSync(abs)) errors.push(`分轨文件缺失 (${k}): ${v.url}`);
        }
    }
    for (const [k, v] of Object.entries(raw.bossThemes || {})) {
        if (v?.url) {
            const abs = path.join(repoRoot, v.url);
            if (!fs.existsSync(abs)) errors.push(`Boss 分轨文件缺失 (${k}): ${v.url}`);
        }
    }
    for (const [k, v] of Object.entries(raw.sfx || {})) {
        for (const u of (v?.urls || [])) {
            const abs = path.join(repoRoot, u);
            if (!fs.existsSync(abs)) errors.push(`拟音文件缺失 (${k}): ${u}`);
        }
    }
    return { ok: errors.length === 0, errors, raw };
}

async function runCli() {
    const args = process.argv.slice(2);
    const checkOnly = args.includes('--check');
    const importIdx = args.indexOf('--import');
    const importDir = importIdx >= 0 ? args[importIdx + 1] : null;
    const manifestPath = path.join(DEFAULT_AUDIO_DIR, 'manifest.json');

    if (checkOnly) {
        const res = validateManifestOnDisk({ repoRoot: REPO_ROOT, manifestPath });
        if (!res.ok) {
            console.error('[sync_audio_manifest] 校验失败:\n - ' + res.errors.join('\n - '));
            process.exit(1);
        }
        console.log('[sync_audio_manifest] OK — assets/audio/manifest.json 合法且零悬空 URL');
        return;
    }

    if (importDir) {
        const imported = importFromDirectory(path.resolve(importDir), DEFAULT_AUDIO_DIR);
        console.log(`[sync_audio_manifest] 已从 ${importDir} 导入: BGM 分轨 ${imported.stems.length} 个, SFX 拟音 ${imported.sfx.length} 个, 未匹配跳过 ${imported.skipped.length} 个`);
        if (imported.skipped.length > 0) {
            console.log('  未匹配文件（请按指南命名后重试）:', imported.skipped.join(', '));
        }
    }

    let existing = null;
    if (fs.existsSync(manifestPath)) {
        try { existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { existing = null; }
    }

    fs.mkdirSync(path.join(DEFAULT_AUDIO_DIR, 'stems'), { recursive: true });
    fs.mkdirSync(path.join(DEFAULT_AUDIO_DIR, 'sfx'), { recursive: true });

    const { manifest, summary, warnings } = buildManifestFromDisk({
        repoRoot: REPO_ROOT,
        audioDir: DEFAULT_AUDIO_DIR,
        existingManifest: existing,
    });
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

    console.log(`[sync_audio_manifest] 已更新 ${path.relative(REPO_ROOT, manifestPath)}`);
    console.log(`  BGM 分轨: ${summary.stemsReady}/${summary.stemsTotal} 就绪` + (summary.bossThemesReady ? ` (+${summary.bossThemesReady} 专属 Boss 主题)` : ''));
    console.log(`  炼金拟音: ${summary.sfxSlotsReady}/${summary.sfxSlotsTotal} 槽位就绪（共 ${summary.sfxFilesTotal} 个采样文件）`);
    if (warnings.length > 0) {
        console.warn('  提示:\n   - ' + warnings.join('\n   - '));
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    runCli().catch((err) => {
        console.error('[sync_audio_manifest] Error:', err.message || err);
        process.exit(1);
    });
}
