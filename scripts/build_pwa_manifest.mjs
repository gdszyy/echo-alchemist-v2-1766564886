#!/usr/bin/env node
/**
 * scripts/build_pwa_manifest.mjs — Echo Alchemist V2 PWA 内容哈希清单与图标生成器
 *
 * 职责（单一事实源）：
 *   1. 扫描全部「运行时真实需要」的文件（core 代码 + assets 美术/音频/字体），
 *      对每个文件计算 sha256（取前 16 位十六进制）与真实字节数 bytes。
 *   2. 生成 pwa_asset_manifest.json，供 sw.js 做内容寻址增量热更新：
 *      客户端只下载 sha256 变化的文件，未变化文件 0 流量。
 *   3. 从仓库既有高精美术居中裁切生成 PWA 图标（192×192 / 512×512）。
 *
 * 为什么用内容哈希而不是版本号：
 *   CACHE_VERSION 只能判断「整库是否换了一代」，无法回答「这 400MB 里到底哪 3 个文件变了」。
 *   内容哈希让 SW 能算出精确 diff，从而把热更新从「全量重下」压到「只下变化的几 MB」。
 *
 * 用法：
 *   node scripts/build_pwa_manifest.mjs             # 复用已有图标，缺失时生成
 *   node scripts/build_pwa_manifest.mjs --check     # 只校验清单是否与磁盘一致（不写盘）
 *   node scripts/build_pwa_manifest.mjs --no-icons  # 跳过图标生成（美术未变时省时间）
 *   node scripts/build_pwa_manifest.mjs --icons     # 显式重新生成图标
 *
 * 退出码：0 = 成功（--check 时表示清单已是最新）；1 = 失败或清单过期。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPT_DIR, '..');

const MANIFEST_FILE = 'pwa_asset_manifest.json';
const ICON_DIR = 'assets/icons';
const ICON_192 = `${ICON_DIR}/pwa_icon_192.png`;
const ICON_512 = `${ICON_DIR}/pwa_icon_512.png`;

const ARGS = new Set(process.argv.slice(2));
const CHECK_ONLY = ARGS.has('--check');
const SKIP_ICONS = ARGS.has('--no-icons');
const REBUILD_ICONS = ARGS.has('--icons');

/* ────────────────────────────────────────────────────────────────────────────
 * 分组规则（core = 代码与骨架，assets = 美术音频字体）
 * ──────────────────────────────────────────────────────────────────────────── */

/** core 组：包含全部 src 运行时代码，覆盖战役世界模拟及其传递依赖。 */
const CORE_FILES = ['index.html', 'manifest.webmanifest'];
const CORE_EXTS = new Set(['.js', '.css']);

const ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.json', '.ogg', '.mp3', '.wav', '.woff2', '.ttf', '.js']);

/**
 * assets 组排除规则：体积庞大、且运行时从不按路径引用（或仅为作者留档）的原图/草稿/本地音频。
 * 这些文件若进入清单，会让首装预下载与热更新凭空多出上百 MB。
 */
const ASSET_EXCLUDE_DIRS = [
    'assets/ui/archive/',
    'assets/sprites/bosses/redraw_drafts/',
    'assets/audio-local/',
];
const isExcludedAssetName = (name) => /_raw\.(png|jpe?g|webp)$/i.test(name);

/* ────────────────────────────────────────────────────────────────────────────
 * 工具
 * ──────────────────────────────────────────────────────────────────────────── */

const toPosix = (p) => p.split(path.sep).join('/');
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/** 递归收集文件（返回相对 ROOT 的 posix 路径） */
function walk(dirRel, out = []) {
    const abs = path.join(ROOT, dirRel);
    if (!fs.existsSync(abs)) return out;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        const rel = `${dirRel}/${entry.name}`;
        if (entry.isDirectory()) walk(rel, out);
        else if (entry.isFile()) out.push(rel);
    }
    return out;
}

/** 流式哈希：不把整张 3MB 原图读进堆，内存恒定在 64KB 窗口 */
async function sha256Stream(absPath) {
    const hash = crypto.createHash('sha256');
    await pipeline(fs.createReadStream(absPath, { highWaterMark: 64 * 1024 }), hash);
    return { hex: hash.digest('hex'), bytes: fs.statSync(absPath).size };
}

/** 从 sw.js 读 CACHE_VERSION，保证清单与 SW 同代（清单版本号是审计线索，不是缓存键） */
function readCacheVersion() {
    const swPath = path.join(ROOT, 'sw.js');
    if (!fs.existsSync(swPath)) return 'unknown';
    const src = fs.readFileSync(swPath, 'utf8');
    const m = src.match(/const\s+CACHE_VERSION\s*=\s*'([^']+)'/);
    return m ? m[1] : 'unknown';
}

/* ────────────────────────────────────────────────────────────────────────────
 * 1. 扫描
 * ──────────────────────────────────────────────────────────────────────────── */

function collectCore() {
    const files = [];
    for (const rel of CORE_FILES) {
        if (fs.existsSync(path.join(ROOT, rel))) files.push(rel);
    }
    for (const rel of walk('src')) {
        const ext = path.extname(rel).toLowerCase();
        if (!CORE_EXTS.has(ext)) continue;
        files.push(rel);
    }
    return files;
}

function collectAssets() {
    const files = [];
    const excluded = { count: 0, bytes: 0 };
    for (const rel of walk('assets')) {
        const name = path.posix.basename(rel);
        const ext = path.extname(name).toLowerCase();
        if (!ASSET_EXTS.has(ext)) continue;
        const excludedByDir = ASSET_EXCLUDE_DIRS.some((dir) => rel.startsWith(dir));
        if (excludedByDir || isExcludedAssetName(name)) {
            excluded.count += 1;
            excluded.bytes += fs.statSync(path.join(ROOT, rel)).size;
            continue;
        }
        files.push(rel);
    }
    return { files, excluded };
}

async function buildEntries(files, group) {
    const entries = new Array(files.length);
    let nextIndex = 0;
    // Bounded parallel streams avoid one slow file blocking all other hashes.
    const workers = Array.from({ length: Math.min(12, files.length) }, async () => {
        while (nextIndex < files.length) {
            const index = nextIndex++;
            const rel = files[index];
            const { hex, bytes } = await sha256Stream(path.join(ROOT, rel));
            entries[index] = { path: rel, sha256: hex.slice(0, 16), bytes, group };
        }
    });
    await Promise.all(workers);
    return entries;
}

/* ────────────────────────────────────────────────────────────────────────────
 * 2. 图标：从既有高精美术居中裁切（Python + PIL，仓库已装）
 * ──────────────────────────────────────────────────────────────────────────── */

/** 候选源图：按「分辨率与主题契合度」降序，取第一个存在的 */
const ICON_SOURCES = [
    { rel: 'assets/pixel-production/workshop_roundtable_hero_9x16.png', focusY: 0.585, note: '工坊圆桌 hero 高精底图（780×1688）' },
    { rel: 'assets/pixel-production/workshop.png', focusY: 0.5, note: '工坊像素场景（256×384）' },
    { rel: 'assets/ui/banners/round_title_panel_9s.png', focusY: 0.5, note: '回合标题铜牌（备用）' },
];

const ICON_PY = String.raw`
import sys
from PIL import Image, ImageFilter, ImageDraw

src_path, out192, out512, focus_y = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
SIZE = 512

src = Image.open(src_path).convert('RGBA')
W, H = src.size

# 正方形居中裁切：短边定边长，纵向按主题焦点偏移（美术主体在画面中下部）
side = min(W, H)
left = max(0, (W - side) // 2)
top = int(round(H * focus_y - side / 2))
top = max(0, min(H - side, top))
crop = src.crop((left, top, left + side, top + side))

art = crop.resize((SIZE, SIZE), Image.LANCZOS)
art = art.filter(ImageFilter.UnsharpMask(radius=1.2, percent=110, threshold=2))

# 图标底：与 manifest background_color 同源的墨黑，避免透明区在部分启动器上变白
icon = Image.new('RGBA', (SIZE, SIZE), (11, 9, 18, 255))
icon.alpha_composite(art)

# 四角轻微压暗，让主体（炼金台/炉火）在小尺寸下更聚焦
vignette = Image.new('L', (SIZE, SIZE), 0)
d = ImageDraw.Draw(vignette)
d.ellipse((-SIZE * 0.12, -SIZE * 0.12, SIZE * 1.12, SIZE * 1.12), fill=255)
vignette = vignette.filter(ImageFilter.GaussianBlur(SIZE * 0.06))
dark = Image.new('RGBA', (SIZE, SIZE), (4, 4, 7, 255))
icon = Image.composite(icon, dark, vignette)

# 黄铜细框（暗黑炼金身份标识，非圆角）
frame = ImageDraw.Draw(icon)
inset = 14
frame.rectangle((inset, inset, SIZE - inset - 1, SIZE - inset - 1), outline=(212, 166, 68, 210), width=3)
frame.rectangle((inset + 5, inset + 5, SIZE - inset - 6, SIZE - inset - 6), outline=(84, 67, 38, 190), width=1)

icon.convert('RGB').save(out512, 'PNG', optimize=True)
icon.convert('RGB').resize((192, 192), Image.LANCZOS).filter(
    ImageFilter.UnsharpMask(radius=0.7, percent=90, threshold=2)
).save(out192, 'PNG', optimize=True)
print('ICON_OK %s %s' % (out192, out512))
`;

function findPython() {
    for (const cmd of ['python', 'python3', 'py']) {
        const probe = spawnSync(cmd, ['-c', 'import PIL, sys; sys.stdout.write("ok")'], { encoding: 'utf8' });
        if (probe.status === 0 && (probe.stdout || '').includes('ok')) return cmd;
    }
    return null;
}

function buildIcons({ quiet = false } = {}) {
    const source = ICON_SOURCES.find((s) => fs.existsSync(path.join(ROOT, s.rel)));
    if (!source) throw new Error('找不到任何可用于生成 PWA 图标的源美术（见 ICON_SOURCES）');

    const python = findPython();
    if (!python) throw new Error('未找到可用的 Python + Pillow（PIL），无法生成 PWA 图标');

    const outDir = path.join(ROOT, ICON_DIR);
    fs.mkdirSync(outDir, { recursive: true });

    const result = spawnSync(
        python,
        ['-c', ICON_PY, path.join(ROOT, source.rel), path.join(ROOT, ICON_192), path.join(ROOT, ICON_512), String(source.focusY)],
        { encoding: 'utf8' }
    );
    if (result.status !== 0 || !(result.stdout || '').includes('ICON_OK')) {
        throw new Error(`图标生成失败：${(result.stderr || result.stdout || '').trim() || `exit ${result.status}`}`);
    }
    if (!quiet) {
        const a = fs.statSync(path.join(ROOT, ICON_192)).size;
        const b = fs.statSync(path.join(ROOT, ICON_512)).size;
        console.log(`  图标源：${source.rel}（${source.note}）`);
        console.log(`  写出：${ICON_192} ${kb(a)} · ${ICON_512} ${kb(b)}`);
    }
    return source.rel;
}

/* ────────────────────────────────────────────────────────────────────────────
 * 3. 主流程
 * ──────────────────────────────────────────────────────────────────────────── */

async function main() {
    const version = readCacheVersion();
    console.log(`[build_pwa_manifest] root=${ROOT}`);
    console.log(`[build_pwa_manifest] CACHE_VERSION=${version}`);

    // 首次缺少图标时先生成，再扫描。现有图标仅在显式要求时重建。
    const iconsMissing = [ICON_192, ICON_512].some((rel) => !fs.existsSync(path.join(ROOT, rel)));
    if (!SKIP_ICONS && !CHECK_ONLY && (REBUILD_ICONS || iconsMissing)) {
        console.log('');
        buildIcons();
    }

    const coreFiles = collectCore();
    const { files: assetFiles, excluded } = collectAssets();

    const entries = [
        ...await buildEntries(coreFiles, 'core'),
        ...await buildEntries(assetFiles, 'assets'),
    ].sort((a, b) => (a.group === b.group ? a.path.localeCompare(b.path) : a.group === 'core' ? -1 : 1));

    const totalBytes = entries.reduce((sum, e) => sum + e.bytes, 0);
    const coreBytes = entries.filter((e) => e.group === 'core').reduce((sum, e) => sum + e.bytes, 0);
    const coreHash = crypto
        .createHash('sha256')
        .update(entries.filter((e) => e.group === 'core').map((e) => `${e.path}:${e.sha256}`).join('\n'))
        .digest('hex')
        .slice(0, 16);

    const manifest = {
        version,
        generatedAt: new Date().toISOString(),
        totalFiles: entries.length,
        totalBytes,
        coreHash,
        files: entries,
    };
    const json = `${JSON.stringify(manifest, null, 2)}\n`;

    console.log('');
    console.log(`  核心 core   ：${coreFiles.length} 个文件，${mb(coreBytes)}（coreHash=${coreHash}）`);
    console.log(`  资源 assets ：${assetFiles.length} 个文件，${mb(totalBytes - coreBytes)}`);
    console.log(`  合计        ：${entries.length} 个文件，${mb(totalBytes)}`);
    console.log(`  已排除原图/留档/本地音频：${excluded.count} 个文件，省下 ${mb(excluded.bytes)}`);

    if (CHECK_ONLY) {
        const abs = path.join(ROOT, MANIFEST_FILE);
        const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
        const currentManifest = current ? JSON.parse(current) : null;
        const currentFiles = currentManifest?.files || [];
        const same = currentManifest?.version === manifest.version
            && currentManifest.totalFiles === manifest.totalFiles
            && currentManifest.totalBytes === manifest.totalBytes
            && currentManifest.coreHash === manifest.coreHash
            && currentFiles.length === entries.length
            && currentFiles.every((file, i) => file.path === entries[i].path
                && file.sha256 === entries[i].sha256 && file.bytes === entries[i].bytes
                && file.group === entries[i].group);
        console.log(same ? '  --check：清单与磁盘一致。' : '  --check：清单已过期，请重跑 npm run build:pwa-manifest。');
        process.exit(same ? 0 : 1);
    }

    fs.writeFileSync(path.join(ROOT, MANIFEST_FILE), json, 'utf8');
    console.log(`  写出清单：${MANIFEST_FILE}（${kb(Buffer.byteLength(json))}）`);
    console.log('');
    console.log('[build_pwa_manifest] DONE');
}

main().catch((err) => {
    console.error(`[build_pwa_manifest] FAILED: ${err && err.message ? err.message : err}`);
    process.exit(1);
});
