/**
 * sw.js — Echo Alchemist V2 Service Worker · 内容寻址增量热更新
 *
 * 设计目标（Ver 17.0 PWA 专项）：
 *   1. 可安装：配合 manifest.webmanifest + Apple meta 标签，装到桌面后全屏沉浸、无地址栏。
 *   2. 增量：pwa_asset_manifest.json 记录每个文件的 sha256（前 16 位），
 *      客户端把「本地已装哈希索引」与远端清单做 diff —— 只有 sha256 变化的文件才会下载，
 *      未变化的资源 0 流量、0 重复写入。改 1 张图就只下 1 张图，而不是整库重下 400MB。
 *   3. 预下载：首次安装 / 版本升级时按 core → assets 的顺序并发 6 路预取，
 *      并向页面广播精确字节进度（已完成 / 总量 / 百分比 / 复用缓存数）。
 *   4. 持久：跨版本**不整库清空**。资源存活在 echo-alchemist-persistent-v1，
 *      已装哈希索引存活在 echo-alchemist-manifest-meta，只有「远端已移除」的路径才被删除。
 *
 * 缓存策略：
 *   - pwa_asset_manifest.json / manifest.webmanifest → network-first（每次启动都能探测新版本）
 *   - assets/ 资源                                  → persistent cache-first（毫秒级、离线可用），未命中回源并回填
 *   - 导航 / src/*.js / src/*.css                    → network-first，失败回退 persistent（离线可玩）
 *   - assets/audio/manifest.json                    → network-first（新放入的分轨/拟音需即时可见）
 *   - 跨域请求（CDN/字体）                           → 不拦截
 *
 * 契约（门禁强校验，勿删勿改格式）：
 *   const CACHE_VERSION = 'v20261208-v174';
 *   —— 必须与 index.html 的 ?v=20261208-v173 缓存戳一致（ui_adversarial_gate G8 / validate_v169 C7）。
 *
 * 调试：URL 加 ?nosw 可注销 SW；DevTools → Application → Service Workers 可 Unregister。
 */

const CACHE_VERSION = 'v20261208-v174';

/** 当前发布版本的可读缓存标识（与 CACHE_VERSION 同源，不做整库清理，仅供命名/诊断） */
const CACHE_NAME = 'echo-alchemist-v2-v20261208-v174';

/** 持久内容寻址缓存：跨版本永远保留，只有「远端已删除的路径」会被逐条剔除 */
const PERSISTENT_CACHE = 'echo-alchemist-persistent-v1';
/** 元数据缓存：保存 /.pwa-installed-manifest.json（本地已装 path → sha256 索引） */
const META_CACHE = 'echo-alchemist-manifest-meta';

/** 旧时代的整库版本缓存前缀：activate 时清理，永久保留上面两个 */
const LEGACY_CACHE_PREFIXES = ['echo-alchemist-assets-', 'echo-alchemist-core-'];

const MANIFEST_PATH = 'pwa_asset_manifest.json';
const INSTALLED_MANIFEST_KEY = './.pwa-installed-manifest.json';
const DOWNLOAD_CONCURRENCY = 6;
const PROGRESS_THROTTLE_MS = 80;
const MANIFEST_TIMEOUT_MS = 8000;

/* ────────────────────────────────────────────────────────────────────────────
 * 基础设施：作用域 URL / 缓存句柄
 * ──────────────────────────────────────────────────────────────────────────── */

/** 把清单里的相对 path 解析成绝对 URL（兼容部署在子路径下的情况） */
function resolveUrl(relPath) {
    return new URL(relPath.replace(/^\.?\//, ''), self.registration.scope).href;
}

function installedManifestUrl() {
    return new URL(INSTALLED_MANIFEST_KEY, self.registration.scope).href;
}

function openCache(name) {
    return caches.open(name);
}

/** 读取本地已装索引：{ version, files: { 'assets/xx.png': 'sha16', ... } } */
async function readInstalledIndex() {
    try {
        const cache = await openCache(META_CACHE);
        const response = await cache.match(installedManifestUrl());
        if (!response) return { version: null, files: {} };
        const data = await response.json();
        return {
            version: typeof data.version === 'string' ? data.version : null,
            files: data && typeof data.files === 'object' && data.files ? data.files : {},
        };
    } catch (err) {
        return { version: null, files: {} };
    }
}

/** 持久化本地已装索引（全部下载成功后才调用，避免半途中断把状态写脏） */
async function writeInstalledIndex(version, files) {
    try {
        const cache = await openCache(META_CACHE);
        const body = JSON.stringify({ version: version, updatedAt: Date.now(), files: files });
        await cache.put(
            installedManifestUrl(),
            new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
        );
    } catch (err) {
        /* 元数据写失败不影响资源可用性，只是下次会重新校验 */
    }
}

/** 当前 persistent 缓存里实际存在哪些路径（Set<相对路径>） */
async function readCachedPaths() {
    const present = new Set();
    try {
        const cache = await openCache(PERSISTENT_CACHE);
        const requests = await cache.keys();
        const scope = self.registration.scope;
        for (const request of requests) {
            const href = request.url;
            if (href.indexOf(scope) !== 0) continue;
            present.add(href.slice(scope.length));
        }
    } catch (err) {
        /* 读不到就当作空缓存，全部按需要下载处理（安全侧） */
    }
    return present;
}

/* ────────────────────────────────────────────────────────────────────────────
 * 安装 / 激活
 * ──────────────────────────────────────────────────────────────────────────── */

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        try {
            const cache = await openCache(PERSISTENT_CACHE);
            const seeds = ['./', './index.html'];
            await Promise.all(seeds.map(async (rel) => {
                try {
                    const response = await fetch(rel, { cache: 'no-store' });
                    if (response && response.ok) await cache.put(resolveUrl(rel), response);
                } catch (err) { /* 首装离线也不阻塞 SW 就绪 */ }
            }));
        } catch (err) {
            /* 缓存不可用时仍让 SW 完成安装 */
        }
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        try {
            const names = await caches.keys();
            await Promise.all(names.map((name) => {
                if (name === PERSISTENT_CACHE || name === META_CACHE) return null; // 永久保留
                const isLegacy = LEGACY_CACHE_PREFIXES.some((prefix) => name.indexOf(prefix) === 0);
                if (!isLegacy) return null;
                return caches.delete(name);
            }));
        } catch (err) {
            /* 清理失败不影响激活 */
        }
        await self.clients.claim();
    })());
});

/* ────────────────────────────────────────────────────────────────────────────
 * 同步调度：manifest diff → 精准下载 → 广播进度
 * ──────────────────────────────────────────────────────────────────────────── */

/** 同一时刻只允许一个同步在跑，避免并发写索引互相覆盖 */
let syncInFlight = null;
let lastProgressAt = 0;

function now() {
    return (self.performance && self.performance.now) ? self.performance.now() : Date.now();
}

async function broadcast(payload) {
    try {
        const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
        for (const client of clients) client.postMessage(payload);
    } catch (err) {
        /* 页面已关闭等情况忽略 */
    }
}

/** 计算 diff：只有哈希变化 / 本地缺文件才进下载队列，远端已移除的进清理队列 */
function planSync(installedFiles, remoteManifest, cachedPaths) {
    const remoteFiles = (remoteManifest && Array.isArray(remoteManifest.files)) ? remoteManifest.files : [];
    const unchanged = [];
    const toDownload = [];
    const remotePaths = Object.create(null);
    let totalBytes = 0;
    let skippedBytes = 0;

    for (const entry of remoteFiles) {
        if (!entry || typeof entry.path !== 'string' || !entry.path) continue;
        const bytes = Number(entry.bytes) || 0;
        remotePaths[entry.path] = true;
        totalBytes += bytes;
        const localHash = installedFiles[entry.path];
        const cachedLocally = cachedPaths.has(entry.path);
        if (localHash && localHash === entry.sha256 && cachedLocally) {
            unchanged.push(entry);
            skippedBytes += bytes;
        } else {
            toDownload.push(entry);
        }
    }

    // core 优先：先让代码/样式落盘，玩家尽早具备可运行的新版本
    const rank = (entry) => (entry.group === 'core' ? 0 : 1);
    toDownload.sort((a, b) => rank(a) - rank(b));

    const toDelete = [];
    for (const path of Object.keys(installedFiles)) {
        if (!remotePaths[path]) toDelete.push(path);
    }

    return {
        version: (remoteManifest && remoteManifest.version) || CACHE_VERSION,
        totalFiles: remoteFiles.length,
        totalBytes: totalBytes,
        skippedBytes: skippedBytes,
        unchanged: unchanged,
        toDownload: toDownload,
        toDelete: toDelete,
        coreUpdated: toDownload.some((entry) => entry.group === 'core'),
    };
}

async function fetchRemoteManifest() {
    const url = resolveUrl(MANIFEST_PATH);
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), MANIFEST_TIMEOUT_MS) : null;
    try {
        const response = await fetch(url, {
            cache: 'no-store',
            signal: controller ? controller.signal : undefined,
        });
        if (!response || !response.ok) throw new Error('manifest HTTP ' + (response ? response.status : 'n/a'));
        const manifest = await response.json();
        // 顺手回填，断网时可从缓存读到上一次的清单
        try {
            const cache = await openCache(PERSISTENT_CACHE);
            await cache.put(url, new Response(JSON.stringify(manifest), {
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
            }));
        } catch (err) { /* 回填失败不影响本次同步 */ }
        return manifest;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function readCachedManifest() {
    try {
        const cache = await openCache(PERSISTENT_CACHE);
        const response = await cache.match(resolveUrl(MANIFEST_PATH));
        if (!response) return null;
        return await response.json();
    } catch (err) {
        return null;
    }
}

/** 按并发度跑任务池 */
async function runPool(items, concurrency, worker) {
    const queue = items.slice();
    const runners = [];
    const size = Math.max(1, Math.min(concurrency, queue.length));
    for (let i = 0; i < size; i += 1) {
        runners.push((async () => {
            while (queue.length) {
                const item = queue.shift();
                await worker(item);
            }
        })());
    }
    await Promise.all(runners);
}

async function downloadOne(entry, cache) {
    const url = resolveUrl(entry.path);
    const response = await fetch(url, { cache: 'no-store' });
    if (!response || !response.ok) throw new Error(entry.path + ' HTTP ' + (response ? response.status : 'n/a'));
    await cache.put(url, response);
    if (Number(entry.bytes) > 0) return Number(entry.bytes);
    return Number(response.headers.get('content-length')) || 0;
}

async function runSync() {
    const started = now();
    const base = {
        type: 'PWA_SYNC_PROGRESS',
        totalFiles: 0,
        completedFiles: 0,
        skippedFiles: 0,
        totalBytes: 0,
        loadedBytes: 0,
        percent: 0,
        coreUpdated: false,
        version: CACHE_VERSION,
    };

    await broadcast(Object.assign({}, base, { phase: 'checking' }));

    let remoteManifest = null;
    try {
        remoteManifest = await fetchRemoteManifest();
    } catch (err) {
        const cached = await readCachedManifest();
        if (!cached) {
            await broadcast(Object.assign({}, base, {
                phase: 'error',
                message: '离线且本地没有资源清单，无法检查更新',
            }));
            return { phase: 'error', reason: 'manifest-unreachable' };
        }
        remoteManifest = cached;
    }

    const both = await Promise.all([readInstalledIndex(), readCachedPaths()]);
    const installed = both[0];
    const cachedPaths = both[1];
    const plan = planSync(installed.files, remoteManifest, cachedPaths);

    const state = {
        type: 'PWA_SYNC_PROGRESS',
        phase: 'downloading',
        totalFiles: plan.totalFiles,
        completedFiles: plan.unchanged.length,
        skippedFiles: plan.unchanged.length,
        totalBytes: plan.totalBytes,
        loadedBytes: plan.skippedBytes,
        percent: plan.totalBytes > 0 ? Math.round((plan.skippedBytes / plan.totalBytes) * 100) : 100,
        coreUpdated: plan.coreUpdated,
        version: plan.version,
    };

    if (plan.toDownload.length === 0 && plan.toDelete.length === 0) {
        state.phase = 'up_to_date';
        state.percent = 100;
        await writeInstalledIndex(plan.version, installed.files);
        await broadcast(state);
        return { phase: 'up_to_date', skippedFiles: plan.unchanged.length, totalFiles: plan.totalFiles };
    }

    await broadcast(state);

    const cache = await openCache(PERSISTENT_CACHE);
    const installedFiles = Object.assign({}, installed.files);
    let loadedBytes = state.loadedBytes;
    let completedFiles = state.completedFiles;
    let failures = 0;
    lastProgressAt = now();

    const report = async (force) => {
        const ts = now();
        if (!force && ts - lastProgressAt < PROGRESS_THROTTLE_MS) return;
        lastProgressAt = ts;
        state.loadedBytes = Math.min(loadedBytes, plan.totalBytes || loadedBytes);
        state.completedFiles = completedFiles;
        state.percent = plan.totalBytes > 0
            ? Math.min(100, Math.round((state.loadedBytes / plan.totalBytes) * 100))
            : 100;
        await broadcast(state);
    };

    await runPool(plan.toDownload, DOWNLOAD_CONCURRENCY, async (entry) => {
        try {
            const bytes = await downloadOne(entry, cache);
            loadedBytes += bytes;
            installedFiles[entry.path] = entry.sha256;
            completedFiles += 1;
        } catch (err) {
            failures += 1;
            // 失败的条目保持旧哈希（或缺失），下次同步会自动重试
            if (!installedFiles[entry.path]) delete installedFiles[entry.path];
        }
        await report(false);
    });

    // 清理远端已删除的路径（逐条删除，绝不整库清空）
    if (plan.toDelete.length > 0) {
        await runPool(plan.toDelete, DOWNLOAD_CONCURRENCY, async (relPath) => {
            try {
                await cache.delete(resolveUrl(relPath));
                delete installedFiles[relPath];
            } catch (err) {
                /* 单条删除失败不影响整体 */
            }
        });
    }

    state.completedFiles = plan.totalFiles;

    if (failures === 0) {
        // 全部成功：进度条老实走到 100%，不因清理阶段而停在 9x%
        loadedBytes = plan.totalBytes;
        await writeInstalledIndex(plan.version, installedFiles);
        state.phase = plan.toDownload.length > 0 ? 'ready' : 'up_to_date';
        await report(true);
    } else {
        await writeInstalledIndex(installed.version, installedFiles);
        state.phase = 'error';
        state.message = failures + ' 个资源下载失败，将在下次启动重试';
        await report(true);
    }

    return {
        phase: state.phase,
        downloaded: plan.toDownload.length - failures,
        deleted: plan.toDelete.length,
        skippedFiles: plan.unchanged.length,
        failures: failures,
        elapsedMs: Math.round(now() - started),
        coreUpdated: plan.coreUpdated,
    };
}

function requestSync() {
    if (syncInFlight) return syncInFlight;
    syncInFlight = runSync()
        .catch(async (err) => {
            await broadcast({
                type: 'PWA_SYNC_PROGRESS',
                phase: 'error',
                totalFiles: 0,
                completedFiles: 0,
                skippedFiles: 0,
                totalBytes: 0,
                loadedBytes: 0,
                percent: 0,
                coreUpdated: false,
                version: CACHE_VERSION,
                message: String(err && err.message ? err.message : err),
            });
            return { phase: 'error' };
        })
        .then((result) => {
            syncInFlight = null;
            return result;
        });
    return syncInFlight;
}

/* ────────────────────────────────────────────────────────────────────────────
 * 消息通道：页面 ↔ SW
 * ──────────────────────────────────────────────────────────────────────────── */

self.addEventListener('message', (event) => {
    const data = event.data || {};
    const reply = (payload) => {
        if (event.source && event.source.postMessage) event.source.postMessage(payload);
        else broadcast(payload);
    };

    if (data.type === 'PWA_SYNC_MANIFEST') {
        const task = requestSync().then((result) => {
            reply({ type: 'PWA_SYNC_DONE', result: result || { phase: 'unknown' }, version: CACHE_VERSION });
        });
        if (typeof event.waitUntil === 'function') event.waitUntil(task);
        return;
    }

    if (data.type === 'PWA_QUERY_STATUS') {
        reply({ type: 'PWA_STATUS', version: CACHE_VERSION, syncInFlight: !!syncInFlight });
        return;
    }

    if (data.type === 'PWA_SKIP_WAITING') {
        self.skipWaiting();
    }
});

/* ────────────────────────────────────────────────────────────────────────────
 * fetch 拦截
 * ──────────────────────────────────────────────────────────────────────────── */

/** persistent cache-first：命中即返回（毫秒级、离线可用），未命中回源并回填 */
async function cacheFirstPersistent(request) {
    const cache = await openCache(PERSISTENT_CACHE);
    let cached = null;
    try {
        cached = await cache.match(request);
    } catch (err) {
        cached = null;
    }
    if (cached) return cached;

    const response = await fetch(request);
    if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => {});
    }
    return response;
}

/** network-first：拿到最新代码/清单，失败回退 persistent cache（离线可玩） */
async function networkFirstPersistent(request, options) {
    const fallbackToIndex = !!(options && options.fallbackToIndex);
    const cache = await openCache(PERSISTENT_CACHE);
    try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => {});
        }
        return response;
    } catch (err) {
        let cached = null;
        try {
            cached = await cache.match(request);
        } catch (matchErr) {
            cached = null;
        }
        if (cached) return cached;

        if (fallbackToIndex) {
            try {
                const shell = await cache.match(resolveUrl('index.html'));
                if (shell) return shell;
            } catch (shellErr) { /* 继续走下面的 503 */ }
        }

        return new Response('Service Worker network request failed and no cached response is available.', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
    }
}

self.addEventListener('fetch', (event) => {
    const request = event.request;

    // 只处理 GET
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // 跨域请求（Tailwind CDN、Google Fonts 等）直接放行，不拦截
    if (url.origin !== self.location.origin) return;

    const path = url.pathname;

    // 内部元数据（本地已装索引）永不拦截，避免被缓存层返回旧索引
    if (path.endsWith('/.pwa-installed-manifest.json')) return;

    // 同步清单 / 应用清单：network-first，保证每次启动都能探测热更新
    if (path.endsWith('/' + MANIFEST_PATH) || path.endsWith('/manifest.webmanifest')) {
        event.respondWith(networkFirstPersistent(request));
        return;
    }

    // 方案 C 音频清单需随时感知新放入的分轨/拟音，走 network-first
    if (path.endsWith('/assets/audio/manifest.json')) {
        event.respondWith(networkFirstPersistent(request));
        return;
    }

    // 美术/音频/字体等静态资源：persistent cache-first（命中即返回，离线可用）
    if (path.indexOf('/assets/') !== -1) {
        event.respondWith(cacheFirstPersistent(request));
        return;
    }

    // 导航请求、JS、CSS、HTML → network-first，失败回退持久缓存（离线可玩）
    if (request.mode === 'navigate' || /\.(?:js|css|html)$/.test(path)) {
        event.respondWith(networkFirstPersistent(request, { fallbackToIndex: request.mode === 'navigate' }));
        return;
    }

    // 其余 same-origin 资源（如 favicon）→ cache-first 兜底，减少重复请求
    event.respondWith(cacheFirstPersistent(request));
});
