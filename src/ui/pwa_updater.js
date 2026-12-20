/**
 * src/ui/pwa_updater.js — Echo Alchemist V2 · PWA 安装入口 + 增量热更新进度条
 *
 * 两件事：
 *   1. 增量同步：注册 Service Worker 后，让它把远端 pwa_asset_manifest.json 与本地已装哈希索引做 diff，
 *      只下载 sha256 变化的文件。全部一致时**完全静默**（绝不弹窗挡玩家），只暴露 window.__pwaUpdater 供暂停页/测试查看。
 *   2. 优雅呈现：有下载任务时在屏幕顶部浮现暗黑炼金黄铜进度条浮卡（可「后台继续」收成小徽标）；
 *      代码/样式有热更时切换成「新版本已就绪 · 点击热更新」，资源预载完成则 2.5s 后自动淡出。
 *   另外接管 beforeinstallprompt，提供「安装到桌面（全屏沉浸模式）」入口。
 *
 * 纯函数 diffAssetManifest(localMap, remoteManifest, cachedPaths) 不碰 DOM，可在 Node 里直接单测：
 *   - 未改文件 → 0 重复下载
 *   - 仅改文件 → 只入下载队列
 *   - 远端删除 → 入清理队列
 *   - 字节进度 → skippedBytes / bytesToDownload / totalBytes 精确可算
 *
 * @module ui/pwa_updater
 */

import { Z_INDEX } from './kit/tokens.js';

const SW_URL = './sw.js';
const MANIFEST_URL = './pwa_asset_manifest.json';
const INSTALL_DISMISS_KEY = 'ea_pwa_install_dismissed_at';
const INSTALL_HINT_DELAY_MS = 6000;
const READY_FADE_MS = 2500;
const STYLE_ID = 'pwa-hotupdate-style';
const BAR_ID = 'pwa-hotupdate-bar';
const BADGE_ID = 'pwa-hotupdate-badge';
const INSTALL_PILL_ID = 'pwa-install-pill';

/* ════════════════════════════════════════════════════════════════════════════
 * 1. 纯函数：清单 diff（可单测，零 DOM 依赖）
 * ════════════════════════════════════════════════════════════════════════════ */

/**
 * 计算本地已装资源与远端清单的差异。
 *
 * @param {Object|null} localMap        本地已装索引 { [path]: sha256 }
 * @param {Object|null} remoteManifest  远端清单 { version, files: [{ path, sha256, bytes, group }] }
 * @param {Set<string>|Object|null} cachedPaths 缓存里**实际存在**的路径集合（可选）。
 *        传入时：哈希相同但缓存已丢失的文件也会重新下载（自愈能力）。
 * @returns {{
 *   version: string, totalFiles: number, totalBytes: number,
 *   skippedFiles: number, skippedBytes: number,
 *   downloadFiles: number, bytesToDownload: number,
 *   unchanged: Array, toDownload: Array, toDelete: string[],
 *   coreUpdated: boolean, percent: number
 * }}
 */
export function diffAssetManifest(localMap, remoteManifest, cachedPaths = null) {
    const local = (localMap && typeof localMap === 'object') ? localMap : {};
    const files = Array.isArray(remoteManifest && remoteManifest.files) ? remoteManifest.files : [];

    const hasCached = (path) => {
        if (!cachedPaths) return true; // 未提供实缓存索引：信任已装哈希索引
        if (typeof cachedPaths.has === 'function') return cachedPaths.has(path);
        return Object.prototype.hasOwnProperty.call(cachedPaths, path);
    };

    const unchanged = [];
    const toDownload = [];
    const remotePaths = Object.create(null);
    let totalFiles = 0;
    let totalBytes = 0;
    let skippedBytes = 0;

    for (const entry of files) {
        if (!entry || typeof entry.path !== 'string' || !entry.path) continue;
        totalFiles += 1;
        const bytes = Number(entry.bytes) || 0;
        totalBytes += bytes;
        remotePaths[entry.path] = true;

        const localHash = local[entry.path];
        const sameHash = !!localHash && localHash === entry.sha256;
        if (sameHash && hasCached(entry.path)) {
            unchanged.push(entry);
            skippedBytes += bytes;
        } else {
            toDownload.push(entry);
        }
    }

    // core 优先（代码/样式先落盘），组内保持清单原序（稳定排序）
    const rank = (entry) => (entry.group === 'core' ? 0 : 1);
    toDownload.sort((a, b) => rank(a) - rank(b));

    const toDelete = [];
    for (const path of Object.keys(local)) {
        if (!remotePaths[path]) toDelete.push(path);
    }

    const bytesToDownload = toDownload.reduce((sum, entry) => sum + (Number(entry.bytes) || 0), 0);

    return {
        version: (remoteManifest && remoteManifest.version) || '',
        totalFiles: totalFiles,
        totalBytes: totalBytes,
        skippedFiles: unchanged.length,
        skippedBytes: skippedBytes,
        downloadFiles: toDownload.length,
        bytesToDownload: bytesToDownload,
        unchanged: unchanged,
        toDownload: toDownload,
        toDelete: toDelete,
        coreUpdated: toDownload.some((entry) => entry.group === 'core'),
        percent: totalBytes > 0 ? Math.round((skippedBytes / totalBytes) * 100) : 100,
    };
}

/** 人类可读字节数：1023 B / 3.2 KB / 8.6 MB */
export function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 进度条主文案（纯函数，便于断言） */
export function formatProgressText(progress) {
    const p = progress || {};
    const loaded = Number(p.loadedBytes) || 0;
    const total = Number(p.totalBytes) || 0;
    const percent = Number.isFinite(p.percent) ? Math.round(p.percent) : 0;
    const skipped = Number(p.skippedFiles) || 0;
    const base = `${formatBytes(loaded)} / ${formatBytes(total)}（${percent}%）`;
    return skipped > 0 ? `${base}· 已复用 ${skipped} 项本地缓存` : base;
}

/* ════════════════════════════════════════════════════════════════════════════
 * 2. 样式（内联注入：零新 CSS 文件，避免与工坊/炼丹房样式表抢层）
 * ════════════════════════════════════════════════════════════════════════════ */

const STYLE_TEXT = `
#${BAR_ID} {
    position: fixed;
    top: calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 10px);
    left: 50%;
    transform: translate(-50%, -12px);
    width: min(560px, calc(100vw - 20px));
    box-sizing: border-box;
    z-index: ${Z_INDEX.TOAST};
    padding: 8px 10px 9px;
    /* [Ver 17.3] 铆钉氧化黄铜硬边外框：四角黄铜铆钉 + 除锈铁皮渐层（零模糊半径） */
    background:
        radial-gradient(circle at 9px 9px, #e8c273 0 1.7px, rgba(0, 0, 0, 0) 2.2px),
        radial-gradient(circle at calc(100% - 9px) 9px, #d8b063 0 1.7px, rgba(0, 0, 0, 0) 2.2px),
        radial-gradient(circle at 9px calc(100% - 9px), #d8b063 0 1.5px, rgba(0, 0, 0, 0) 2px),
        radial-gradient(circle at calc(100% - 9px) calc(100% - 9px), #c49a4e 0 1.5px, rgba(0, 0, 0, 0) 2px),
        linear-gradient(180deg, #2b3340 0%, #1b212b 46%, #10141b 100%);
    border: 2px solid var(--alch-brass-lit, #c8a04a);
    border-top-color: #e8c273;
    border-bottom-color: #4a3418;
    box-shadow:
        0 3px 0 #050302,
        inset 0 1px 0 rgba(238, 213, 140, 0.32),
        inset 0 -2px 0 #070502;
    border-radius: 0;
    opacity: 0;
    pointer-events: none;
    transition: opacity 180ms ease, transform 180ms ease;
    font-family: 'Noto Serif TC', serif;
    color: var(--ea-brass-gleam, #fde9a6);
}
#${BAR_ID}.is-visible { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
#${BAR_ID}.is-leaving { opacity: 0; transform: translate(-50%, -10px); pointer-events: none; }

#${BAR_ID} .pwa-hd {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
}
#${BAR_ID} .pwa-title {
    font-size: 11px;
    letter-spacing: 0.08em;
    color: var(--alch-brass-hi, #efc75a);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
#${BAR_ID} .pwa-title .pwa-dot {
    display: inline-block;
    width: 6px; height: 6px;
    margin-right: 6px;
    background: var(--alch-brass-hi, #efc75a);
    /* 硬边铜钉，不发散光 */
    box-shadow: 0 0 0 1px #050302, inset 0 1px 0 #fff0a8;
    vertical-align: 1px;
}
#${BAR_ID} .pwa-actions { display: flex; gap: 6px; flex: 0 0 auto; }
#${BAR_ID} button {
    font: inherit;
    font-size: 10px;
    line-height: 1;
    padding: 4px 8px;
    min-height: 22px;
    color: var(--ea-brass-gleam, #fde9a6);
    background: linear-gradient(180deg, #232a34 0%, #141923 100%);
    border: 1px solid var(--ea-brass-dim, #6e5529);
    border-radius: 0;
    cursor: pointer;
    white-space: nowrap;
}
#${BAR_ID} button:hover { border-color: var(--alch-brass-hi, #efc75a); color: #fff6d8; }
#${BAR_ID} button:focus-visible { outline: 1px solid var(--alch-brass-hi, #efc75a); outline-offset: 1px; }

#${BAR_ID} .pwa-track {
    position: relative;
    height: 10px;
    /* 游标卡尺量槽：除锈铁皮内凹 + 每 1/20 一格黄铜刻尺 */
    background:
        repeating-linear-gradient(90deg,
            rgba(238, 213, 140, 0.20) 0 1px,
            rgba(0, 0, 0, 0) 1px 9px),
        repeating-linear-gradient(90deg,
            rgba(238, 213, 140, 0.46) 0 1px,
            rgba(0, 0, 0, 0) 1px 45px),
        linear-gradient(180deg, #050307 0%, #0b0a10 100%);
    border: 1px solid #3a3226;
    border-top-color: #14110c;
    box-shadow:
        inset 0 2px 0 rgba(0, 0, 0, 0.92),
        inset 0 -1px 0 rgba(238, 213, 140, 0.18),
        0 1px 0 rgba(238, 213, 140, 0.14);
    overflow: hidden;
}
#${BAR_ID} .pwa-fill {
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, #6d4d16 0%, #a97b22 38%, #d8a83a 74%, #efc75a 100%);
    /* 前端 = 黄铜游标指针：亮棱 + 硬边倒角，无霓虹外发光 */
    border-right: 2px solid #fff0a8;
    box-shadow: inset 0 1px 0 rgba(255, 246, 208, 0.55), inset 0 -1px 0 #3b2708;
    transition: width 140ms linear;
}
#${BAR_ID} .pwa-meta {
    margin-top: 5px;
    font-size: 10px;
    letter-spacing: 0.02em;
    color: #cbb894;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
}
#${BAR_ID}[data-phase="ready"] { border-color: var(--alch-brass-hi, #efc75a); box-shadow: 0 3px 0 #050302, inset 0 1px 0 #fff0a8, inset 0 -2px 0 #070502; }
#${BAR_ID}[data-phase="ready"] .pwa-title { color: var(--ea-brass-hi, #f4c856); }
#${BAR_ID}[data-phase="error"] { border-color: var(--alch-danger, #e8685c); }
#${BAR_ID}[data-phase="error"] .pwa-title { color: #f2b3ab; }
#${BAR_ID}[data-phase="error"] .pwa-fill { background: linear-gradient(90deg, #6b2320 0%, #e8685c 100%); }

#${BADGE_ID} {
    position: fixed;
    top: calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 10px);
    right: 10px;
    z-index: ${Z_INDEX.TOAST};
    display: none;
    align-items: center;
    gap: 6px;
    padding: 5px 9px;
    font-family: 'Noto Serif TC', serif;
    font-size: 10px;
    color: var(--ea-brass-gleam, #fde9a6);
    background: linear-gradient(180deg, #1d232c 0%, #0d1117 100%);
    border: 2px solid var(--alch-brass-lit, #c8a04a);
    border-radius: 0;
    cursor: pointer;
    box-shadow: 0 3px 0 #050302, inset 0 1px 0 rgba(238, 213, 140, 0.32);
}
#${BADGE_ID}.is-visible { display: inline-flex; }
#${BADGE_ID} .pwa-badge-num { color: var(--alch-brass-hi, #efc75a); font-variant-numeric: tabular-nums; }
#${BADGE_ID}[data-phase="ready"] { border-color: var(--alch-brass-hi, #efc75a); }

#${INSTALL_PILL_ID} {
    position: fixed;
    top: calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 44px);
    left: 50%;
    transform: translate(-50%, -6px);
    z-index: ${Z_INDEX.DOCK};
    display: none;
    align-items: center;
    gap: 7px;
    max-width: calc(100vw - 20px);
    padding: 6px 10px;
    font-family: 'Noto Serif TC', serif;
    font-size: 10px;
    letter-spacing: 0.04em;
    color: #f2e3bd;
    background: linear-gradient(180deg, #1d232c 0%, #0d1117 100%);
    border: 1px solid #6b5a33;
    border-top-color: var(--alch-brass-lit, #c8a04a);
    border-radius: 0;
    box-shadow: 0 3px 0 #050302, inset 0 1px 0 rgba(238, 213, 140, 0.26);
    opacity: 0;
    pointer-events: none;
    transition: opacity 220ms ease, transform 220ms ease;
}
#${INSTALL_PILL_ID}.is-visible { display: inline-flex; opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
#${INSTALL_PILL_ID} .pwa-install-cta {
    font: inherit;
    font-size: 10px;
    color: var(--ea-brass-gleam, #fde9a6);
    background: transparent;
    border: none;
    border-bottom: 1px solid var(--ea-brass-dim, #6e5529);
    padding: 0 0 1px;
    cursor: pointer;
}
#${INSTALL_PILL_ID} .pwa-install-close {
    font: inherit;
    font-size: 12px;
    line-height: 1;
    color: #8d8577;
    background: transparent;
    border: none;
    padding: 0 0 0 2px;
    cursor: pointer;
}
#${INSTALL_PILL_ID} .pwa-install-close:hover { color: #e8dcc2; }

@media (prefers-reduced-motion: reduce) {
    #${BAR_ID}, #${BADGE_ID}, #${INSTALL_PILL_ID} { transition: none; }
    #${BAR_ID} .pwa-fill { transition: none; }
}
`;

function ensureStyle(doc) {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE_TEXT;
    doc.head.appendChild(style);
}

/* ════════════════════════════════════════════════════════════════════════════
 * 3. 运行时状态与 UI
 * ════════════════════════════════════════════════════════════════════════════ */

const EMPTY_PROGRESS = Object.freeze({
    phase: 'idle',
    totalFiles: 0,
    completedFiles: 0,
    skippedFiles: 0,
    totalBytes: 0,
    loadedBytes: 0,
    percent: 0,
    coreUpdated: false,
    version: '',
    message: '',
});

const runtime = {
    started: false,
    supported: false,
    state: Object.assign({}, EMPTY_PROGRESS),
    elements: null,
    deferredPrompt: null,
    readyTimer: 0,
    installTimer: 0,
    bound: false,
    api: null,
};

function isStandalone() {
    try {
        if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
        if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) return true;
        return window.navigator.standalone === true; // iOS Safari
    } catch (err) {
        return false;
    }
}

function isIos() {
    const ua = (window.navigator && window.navigator.userAgent) || '';
    return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document);
}

function buildElements(doc) {
    const bar = doc.createElement('div');
    bar.id = BAR_ID;
    bar.dataset.phase = 'idle';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');

    const head = doc.createElement('div');
    head.className = 'pwa-hd';

    const title = doc.createElement('div');
    title.className = 'pwa-title';
    const dot = doc.createElement('span');
    dot.className = 'pwa-dot';
    const titleText = doc.createElement('span');
    titleText.className = 'pwa-title-text';
    title.append(dot, titleText);

    const actions = doc.createElement('div');
    actions.className = 'pwa-actions';
    const actionBtn = doc.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'pwa-primary';
    actionBtn.textContent = '后台继续';
    actions.appendChild(actionBtn);

    head.append(title, actions);

    const track = doc.createElement('div');
    track.className = 'pwa-track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', '0');
    const fill = doc.createElement('div');
    fill.className = 'pwa-fill';
    track.appendChild(fill);

    const meta = doc.createElement('div');
    meta.className = 'pwa-meta';

    bar.append(head, track, meta);

    const badge = doc.createElement('div');
    badge.id = BADGE_ID;
    badge.setAttribute('role', 'button');
    badge.setAttribute('tabindex', '0');
    badge.dataset.phase = 'idle';
    const badgeLabel = doc.createElement('span');
    badgeLabel.textContent = '资源同步';
    const badgeNum = doc.createElement('span');
    badgeNum.className = 'pwa-badge-num';
    badge.append(badgeLabel, badgeNum);

    const pill = doc.createElement('div');
    pill.id = INSTALL_PILL_ID;
    pill.setAttribute('role', 'status');
    const installText = doc.createElement('span');
    const installCta = doc.createElement('button');
    installCta.type = 'button';
    installCta.className = 'pwa-install-cta';
    installCta.textContent = '安装到桌面';
    const installHint = doc.createElement('span');
    installHint.textContent = '（全屏沉浸模式）';
    const installClose = doc.createElement('button');
    installClose.type = 'button';
    installClose.className = 'pwa-install-close';
    installClose.setAttribute('aria-label', '不再提示安装');
    installClose.textContent = '×';
    pill.append(installText, installCta, installHint, installClose);

    doc.body.append(bar, badge, pill);

    return {
        bar: bar,
        titleText: titleText,
        actionBtn: actionBtn,
        track: track,
        fill: fill,
        meta: meta,
        badge: badge,
        badgeNum: badgeNum,
        pill: pill,
        installText: installText,
        installCta: installCta,
        installHint: installHint,
        installClose: installClose,
    };
}

function render() {
    const el = runtime.elements;
    if (!el) return;
    const s = runtime.state;
    const phase = s.phase || 'idle';

    el.bar.dataset.phase = phase;
    el.badge.dataset.phase = phase;
    el.track.setAttribute('aria-valuenow', String(Math.round(Number(s.percent) || 0)));
    el.fill.style.width = `${Math.max(0, Math.min(100, Number(s.percent) || 0))}%`;

    if (phase === 'checking') {
        el.titleText.textContent = '正在核对资源版本';
        el.meta.textContent = s.skippedFiles > 0
            ? `已复用 ${s.skippedFiles} 项本地缓存 · 只补齐变化的部分`
            : '正在读取资源清单…';
        el.actionBtn.textContent = '后台继续';
        showBar();
    } else if (phase === 'downloading') {
        el.titleText.textContent = '正在热更新资源';
        el.meta.textContent = formatProgressText(s);
        el.actionBtn.textContent = '后台继续';
        showBar();
    } else if (phase === 'ready') {
        el.titleText.textContent = s.coreUpdated ? '新版本已就绪 · 点击热更新' : '资源已就绪（离线可玩）';
        el.meta.textContent = s.coreUpdated
            ? `${formatBytes(s.totalBytes)} 资源已落盘 · 点此立即切换新版本`
            : `${formatBytes(s.totalBytes)} 已全部预热 · 断网也能继续玩`;
        el.actionBtn.textContent = s.coreUpdated ? '立即热更新' : '知道了';
        showBar();
    } else if (phase === 'error') {
        el.titleText.textContent = '资源同步未完成';
        el.meta.textContent = s.message || '网络不稳定，将在下次启动自动重试';
        el.actionBtn.textContent = '重试';
        showBar();
    } else if (phase === 'up_to_date' || phase === 'idle' || phase === 'unsupported') {
        hideBar();
    }

    if (phase === 'downloading' || phase === 'checking' || phase === 'error') {
        el.badgeNum.textContent = phase === 'error' ? '!' : `${Math.min(100, Math.round(Number(s.percent) || 0))}%`;
    } else if (phase === 'ready') {
        el.badgeNum.textContent = s.coreUpdated ? '新' : '✓';
    }
}

function showBar() {
    const el = runtime.elements;
    if (!el) return;
    window.clearTimeout(runtime.readyTimer);
    el.bar.classList.remove('is-leaving');
    el.bar.classList.add('is-visible');
    el.badge.classList.remove('is-visible');
    el.pill.classList.remove('is-visible');
}

function hideBar(options = {}) {
    const el = runtime.elements;
    if (!el) return;
    const fade = options.fade !== false;
    const delay = Number(options.delay) || 0;
    window.clearTimeout(runtime.readyTimer);
    runtime.readyTimer = window.setTimeout(() => {
        el.bar.classList.toggle('is-leaving', fade);
        el.bar.classList.remove('is-visible');
        if (fade) {
            window.setTimeout(() => {
                el.bar.classList.remove('is-leaving');
                maybeShowInstallPill();
            }, 200);
        } else {
            maybeShowInstallPill();
        }
    }, delay);
}

function collapseToBadge() {
    const el = runtime.elements;
    if (!el) return;
    el.bar.classList.remove('is-visible');
    el.bar.classList.add('is-leaving');
    window.setTimeout(() => el.bar.classList.remove('is-leaving'), 200);
    el.badge.classList.add('is-visible');
}

function expandFromBadge() {
    const el = runtime.elements;
    if (!el) return;
    el.badge.classList.remove('is-visible');
    el.bar.classList.add('is-visible');
}

/* ── 安装入口 ─────────────────────────────────────────────────────────────── */

function installDismissed() {
    try {
        const raw = window.localStorage.getItem(INSTALL_DISMISS_KEY);
        if (!raw) return false;
        const at = Number(raw);
        return Number.isFinite(at) && Date.now() - at < 1000 * 60 * 60 * 24 * 30;
    } catch (err) {
        return false;
    }
}

function maybeShowInstallPill() {
    const el = runtime.elements;
    if (!el || !runtime.started) return;
    if (isStandalone() || installDismissed()) return;
    if (el.bar.classList.contains('is-visible')) return;
    const canPrompt = !!runtime.deferredPrompt;
    const iosHint = isIos() && !isStandalone();
    if (!canPrompt && !iosHint) return;

    if (iosHint && !canPrompt) {
        el.installText.textContent = '分享 → 添加到主屏幕';
        el.installCta.style.display = 'none';
        el.installHint.textContent = '可全屏沉浸游玩';
    } else {
        el.installText.textContent = '';
        el.installCta.style.display = '';
        el.installHint.textContent = '（全屏沉浸模式）';
    }
    el.pill.classList.add('is-visible');
    window.clearTimeout(runtime.installTimer);
    runtime.installTimer = window.setTimeout(() => el.pill.classList.remove('is-visible'), 15000);
}

async function requestInstall() {
    const el = runtime.elements;
    const prompt = runtime.deferredPrompt;
    if (!prompt) {
        if (el) el.pill.classList.remove('is-visible');
        return false;
    }
    runtime.deferredPrompt = null;
    try {
        prompt.prompt();
        const choice = await prompt.userChoice;
        if (el) el.pill.classList.remove('is-visible');
        return !!(choice && choice.outcome === 'accepted');
    } catch (err) {
        return false;
    }
}

function dismissInstall() {
    try {
        window.localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    } catch (err) { /* 隐私模式下写不了，忽略 */ }
    const el = runtime.elements;
    if (el) el.pill.classList.remove('is-visible');
}

/* ── 与 SW 通信 ───────────────────────────────────────────────────────────── */

function applyProgress(payload) {
    if (!payload || payload.type !== 'PWA_SYNC_PROGRESS') return;
    runtime.state = {
        phase: payload.phase || 'idle',
        totalFiles: Number(payload.totalFiles) || 0,
        completedFiles: Number(payload.completedFiles) || 0,
        skippedFiles: Number(payload.skippedFiles) || 0,
        totalBytes: Number(payload.totalBytes) || 0,
        loadedBytes: Number(payload.loadedBytes) || 0,
        percent: Number.isFinite(payload.percent) ? payload.percent : 0,
        coreUpdated: !!payload.coreUpdated,
        version: payload.version || '',
        message: payload.message || '',
    };
    render();
    if (runtime.state.phase === 'ready' && !runtime.state.coreUpdated) {
        hideBar({ delay: READY_FADE_MS, fade: true });
    }
}

function handleServiceWorkerMessage(event) {
    const data = event && event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'PWA_SYNC_PROGRESS') applyProgress(data);
    else if (data.type === 'PWA_SYNC_DONE') {
        // SW 侧返回的最终结论（可能是 up_to_date，无需任何 UI）
        if (data.result && data.result.phase === 'up_to_date' && runtime.state.phase !== 'ready') {
            runtime.state = Object.assign({}, runtime.state, { phase: 'up_to_date', percent: 100 });
            render();
        }
    }
}

function requestSync() {
    const sw = window.navigator.serviceWorker;
    if (!sw) return false;
    const send = (worker) => {
        if (!worker) return false;
        try {
            worker.postMessage({ type: 'PWA_SYNC_MANIFEST' });
            return true;
        } catch (err) {
            return false;
        }
    };
    if (send(sw.controller)) return true;
    if (sw.ready && typeof sw.ready.then === 'function') {
        // 还没接管本页（首次安装）：先把消息投给已激活的 worker；
        // 即使投递失败，SW 的 broadcast 也会用 includeUncontrolled 推到本页。
        sw.ready.then((reg) => {
            const worker = reg.active || reg.waiting || reg.installing;
            send(worker);
        }).catch(() => {});
    }
    return false;
}

/* ════════════════════════════════════════════════════════════════════════════
 * 4. 启动
 * ════════════════════════════════════════════════════════════════════════════ */

/**
 * 启动 PWA 热更新器：注册 SW、触发增量同步、按需浮现进度条。
 * 幂等：重复调用直接返回同一个 API。
 *
 * @param {Object} [options]
 * @param {boolean} [options.autoSync=true]  是否在启动时立即检查更新
 * @param {boolean} [options.register=true]  是否注册 SW（index.html 已有注册逻辑时为幂等操作）
 * @returns {Object} window.__pwaUpdater API
 */
export function initPwaHotUpdater(options = {}) {
    if (runtime.started) return getApi();
    if (typeof window === 'undefined' || typeof document === 'undefined') return getApi();

    runtime.started = true;
    ensureStyle(document);
    runtime.elements = buildElements(document);
    bindUiEvents();

    const params = new URLSearchParams(window.location.search);
    if (params.has('nosw')) {
        runtime.state = Object.assign({}, EMPTY_PROGRESS, { phase: 'unsupported', message: '?nosw 调试模式：已跳过 SW' });
        render();
        return getApi();
    }

    const sw = window.navigator.serviceWorker;
    runtime.supported = !!sw;
    if (!sw) {
        runtime.state = Object.assign({}, EMPTY_PROGRESS, { phase: 'unsupported' });
        render();
        return getApi();
    }

    sw.addEventListener('message', handleServiceWorkerMessage);
    sw.addEventListener('controllerchange', () => {
        // 新 SW 接管（首装或热更新后）：再核对一次，已是最新则完全静默
        requestSync();
    });

    if (options.register !== false) {
        const register = () => {
            sw.register(SW_URL).catch((err) => {
                runtime.state = Object.assign({}, EMPTY_PROGRESS, {
                    phase: 'error',
                    message: `SW 注册失败：${err && err.message ? err.message : '未知原因'}`,
                });
                render();
            });
        };
        if (document.readyState === 'complete') register();
        else window.addEventListener('load', register, { once: true });
    }

    bindInstallPrompt();

    if (options.autoSync !== false) {
        const kick = () => requestSync();
        if (document.readyState === 'complete') window.setTimeout(kick, 400);
        else window.addEventListener('load', () => window.setTimeout(kick, 400), { once: true });
    }

    return getApi();
}

function bindUiEvents() {
    if (runtime.bound) return;
    runtime.bound = true;
    const el = runtime.elements;
    if (!el) return;

    el.actionBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const phase = runtime.state.phase;
        if (phase === 'ready' && runtime.state.coreUpdated) {
            applyUpdate();
            return;
        }
        if (phase === 'error') {
            requestSync();
            return;
        }
        if (phase === 'ready') {
            hideBar({ fade: true });
            return;
        }
        collapseToBadge();
    });

    // 整条卡片在「新版本已就绪」时也可点（大热区，手机上好按）
    el.bar.addEventListener('click', () => {
        if (runtime.state.phase === 'ready' && runtime.state.coreUpdated) applyUpdate();
    });

    el.badge.addEventListener('click', expandFromBadge);
    el.badge.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            expandFromBadge();
        }
    });

    el.installCta.addEventListener('click', (event) => {
        event.stopPropagation();
        requestInstall();
    });
    el.installClose.addEventListener('click', (event) => {
        event.stopPropagation();
        dismissInstall();
    });
}

function bindInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        runtime.deferredPrompt = event;
        window.setTimeout(maybeShowInstallPill, INSTALL_HINT_DELAY_MS);
    });
    window.addEventListener('appinstalled', () => {
        runtime.deferredPrompt = null;
        const el = runtime.elements;
        if (el) el.pill.classList.remove('is-visible');
    });
    // iOS 没有 beforeinstallprompt：非独立模式给一句轻提示
    if (isIos() && !isStandalone()) window.setTimeout(maybeShowInstallPill, INSTALL_HINT_DELAY_MS + 2000);
}

/** 立即热更新（仅在 coreUpdated 时安全，但任何时刻 reload 都不会丢存档） */
export function applyUpdate() {
    try {
        window.location.reload();
    } catch (err) {
        window.location.href = window.location.href;
    }
}

/** 手动触发一次增量检查（暂停页「检查更新」/ 自动化测试用） */
export function checkForUpdates() {
    requestSync();
    return getApi().getState();
}

/**
 * 用给定的进度快照直接渲染浮卡（QA 截图 / 暂停页演示用，不触发任何网络）。
 * 例：window.__pwaUpdater.previewProgress({ phase: 'downloading', completedFiles: 142, totalFiles: 220,
 *   skippedFiles: 963, loadedBytes: 48*1024*1024, totalBytes: 72*1024*1024, percent: 67 })
 */
export function previewProgress(payload) {
    if (typeof document === 'undefined') return Object.assign({}, EMPTY_PROGRESS);
    if (!runtime.started) initPwaHotUpdater({ autoSync: false, register: false });
    applyProgress(Object.assign({ phase: 'downloading' }, payload, { type: 'PWA_SYNC_PROGRESS' }));
    return Object.assign({}, runtime.state);
}

function getApi() {
    if (!runtime.api) {
        runtime.api = {
            getState: () => Object.assign({}, runtime.state),
            getProgress: () => Object.assign({}, runtime.state),
            checkForUpdates: checkForUpdates,
            previewProgress: previewProgress,
            applyUpdate: applyUpdate,
            install: requestInstall,
            isInstallable: () => !!runtime.deferredPrompt,
            isStandalone: isStandalone,
            canInstall: () => !!runtime.deferredPrompt || (isIos() && !isStandalone()),
            dismiss: () => hideBar({ fade: true }),
            manifestUrl: MANIFEST_URL,
            swUrl: SW_URL,
        };
    }
    return runtime.api;
}

// 暂停页/测试入口：即便暂未启用自动同步，也能通过 window.__pwaUpdater 手动检查
if (typeof window !== 'undefined') {
    window.__pwaUpdater = window.__pwaUpdater || getApi();
}
