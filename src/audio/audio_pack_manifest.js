/**
 * src/audio/audio_pack_manifest.js — Ver 13.7 方案 C 暗黑炼金音频包清单规范与运行时加载器
 *
 * 职责：
 * - 定义 4 大场景 BGM 分轨（sanctuary / combat / boss_calm / boss_rage）+ 可选 Boss 专属分轨槽位；
 * - 定义 18 类暗黑炼金 Foley 拟音单发槽位（支持多变体 round-robin + 叠层/替换混合策略）；
 * - 严格保证「零 404 静默护航」：manifest 中未配置实体的槽位（url=null / urls=[]）绝不发起任何网络请求，
 *   自动回退到 Ver 13.5 暗黑炼金哥特室内乐合成引擎与 SoundManager v6 DSP 合成；
 * - 管理玩家/QA 音源模式偏好（'hybrid' 方案 C 混合 | 'synth' 纯合成对照），持久化至 localStorage。
 */

export const DEFAULT_AUDIO_MANIFEST_URL = 'assets/audio/manifest.json';
export const AUDIO_MODE_STORAGE_KEY = 'ea_audio_pack_mode';

export const SUPPORTED_AUDIO_EXTENSIONS = ['.ogg', '.opus', '.mp3', '.m4a', '.webm', '.wav'];

export const DARK_ALCHEMY_STEM_SLOTS = Object.freeze({
    sanctuary: Object.freeze({
        key: 'sanctuary',
        bpm: 96,
        gain: 0.72,
        expectedFile: 'assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg',
        fallback: 'synth:sanctuary',
        label: '圣所/工坊/炼金分馏仪（管风琴+羽管键琴+玻璃琴，0 底鼓）',
    }),
    combat: Object.freeze({
        key: 'combat',
        bpm: 118,
        gain: 0.78,
        expectedFile: 'assets/audio/stems/bgm_combat_dmin_118bpm.ogg',
        fallback: 'synth:combat',
        label: '常规战斗/试炼场（弓弦大提琴+仪式战鼓+羽管键琴）',
    }),
    boss_calm: Object.freeze({
        key: 'boss_calm',
        bpm: 132,
        gain: 0.82,
        expectedFile: 'assets/audio/stems/bgm_boss_calm_dmin_132bpm.ogg',
        fallback: 'synth:boss',
        label: 'Boss 一阶段决战（暗黑管弦+修道院圣咏+大教堂丧钟）',
    }),
    boss_rage: Object.freeze({
        key: 'boss_rage',
        bpm: 144,
        gain: 0.86,
        expectedFile: 'assets/audio/stems/bgm_boss_rage_dmin_144bpm.ogg',
        fallback: 'synth:boss_rage',
        label: 'Boss 狂暴阶段（疾速哥特快板+铁砧战鼓+强圣咏）',
    }),
});

export const DARK_ALCHEMY_SFX_SLOTS = Object.freeze({
    gacha_shaker_clink: Object.freeze({ bus: 'peg', gain: 0.28, rateRange: [0.94, 1.08], mixMode: 'replace', label: '混汞摇球釜玻璃珠与黄铜碰撞' }),
    gacha_gate_open: Object.freeze({ bus: 'peg', gain: 0.36, rateRange: [0.96, 1.04], mixMode: 'replace', label: '分馏仪黄铜总闸开启' }),
    gacha_wheel_open: Object.freeze({ bus: 'peg', gain: 0.30, rateRange: [0.96, 1.06], mixMode: 'replace', label: '十二曜黄铜分馏轮绿金通行棘轮' }),
    gacha_wheel_locked: Object.freeze({ bus: 'peg', gain: 0.36, rateRange: [0.94, 1.04], mixMode: 'replace', label: '暗铁死格重锁落栓' }),
    gacha_rare_slowmo: Object.freeze({ bus: 'hall', gain: 0.44, rateRange: [0.98, 1.02], mixMode: 'replace', label: '高稀有度金光时间膨胀与大教堂圣钟' }),
    gacha_golden_reveal: Object.freeze({ bus: 'hall', gain: 0.48, rateRange: [0.99, 1.01], mixMode: 'replace', label: '高稀有/奇迹珠凯旋出货钟鸣' }),
    forge_peg_hit: Object.freeze({ bus: 'peg', gain: 0.26, rateRange: [0.92, 1.12], mixMode: 'replace', label: '炼金倍率熔炉秘银钉盘撞击' }),
    forge_orb_showcase: Object.freeze({ bus: 'hall', gain: 0.38, rateRange: [0.96, 1.06], mixMode: 'replace', label: '3D 元素珠慢动作特写悬停折射' }),
    forge_evolve_burst: Object.freeze({ bus: 'hall', gain: 0.50, rateRange: [0.98, 1.02], mixMode: 'replace', label: '齐心融核进化淬火光爆' }),
    refine_quench_ok: Object.freeze({ bus: 'hall', gain: 0.48, rateRange: [0.98, 1.03], mixMode: 'replace', label: '超凡淬火成功（赤铁入油蒸汽+古铜圣钟）' }),
    refine_crack: Object.freeze({ bus: 'peg', gain: 0.42, rateRange: [0.95, 1.06], mixMode: 'replace', label: '超凡淬火微裂（黑曜石与玻璃脆裂）' }),
    combat_shoot: Object.freeze({ bus: 'master', gain: 0.32, rateRange: [0.94, 1.08], mixMode: 'layer', label: '黄铜炼金机匣弹珠击发' }),
    combat_hit_pyro: Object.freeze({ bus: 'hall', gain: 0.36, rateRange: [0.92, 1.06], mixMode: 'layer', label: '烈焰炼金油点燃轰鸣' }),
    combat_hit_cryo: Object.freeze({ bus: 'hall', gain: 0.36, rateRange: [0.96, 1.10], mixMode: 'layer', label: '寒冰水晶结霜脆裂' }),
    combat_hit_lightning: Object.freeze({ bus: 'hall', gain: 0.38, rateRange: [0.94, 1.10], mixMode: 'layer', label: '特斯拉炼金线圈电弧击穿' }),
    combat_hit_venom: Object.freeze({ bus: 'master', gain: 0.34, rateRange: [0.92, 1.06], mixMode: 'layer', label: '剧毒酸液烧杯沸腾腐蚀' }),
    combat_explosion: Object.freeze({ bus: 'hall', gain: 0.46, rateRange: [0.90, 1.06], mixMode: 'layer', label: '炼金爆破药瓶深沉轰鸣' }),
    ui_brass_click: Object.freeze({ bus: 'peg', gain: 0.26, rateRange: [0.96, 1.06], mixMode: 'replace', label: '黄铜旋钮与黑曜石板触觉点击' }),
});

export const EXTENDED_ALCHEMY_SFX_SLOTS = Object.freeze({
    anvil_strike: Object.freeze({ bus: 'hall', gain: 0.48, rateRange: [0.94, 1.06], mixMode: 'replace', label: '符文锻铁台真实打铁重锤' }),
    forge_slot_land: Object.freeze({ bus: 'hall', gain: 0.38, rateRange: [0.94, 1.08], mixMode: 'replace', label: '炼金倍率槽落袋撞击与水晶确认' }),
    forge_fever_start: Object.freeze({ bus: 'hall', gain: 0.48, rateRange: [0.98, 1.02], mixMode: 'replace', label: '炼金倍率熔炉狂热点火涌动' }),
    fusion_charge: Object.freeze({ bus: 'hall', gain: 0.42, rateRange: [0.96, 1.04], mixMode: 'replace', label: '融核蓄力环绕共振' }),
    peg_hit_normal: Object.freeze({ bus: 'peg', gain: 0.158489319, rateRange: [0.933032992, 1.071773463], mixMode: 'layer', label: '普通碰钉' }),
    peg_hit_bounce: Object.freeze({ bus: 'peg', gain: 0.199526231, rateRange: [0.943874313, 1.059463094], mixMode: 'layer', label: '强弹跳碰钉' }),
    combat_hit_normal: Object.freeze({ bus: 'master', gain: 0.251188643, rateRange: [0.943874313, 1.059463094], mixMode: 'layer', label: '普攻击中' }),
    combat_hit_critical: Object.freeze({ bus: 'master', gain: 0.354813389, rateRange: [0.960372945, 1.041262153], mixMode: 'layer', label: '暴击重击' }),
    combat_slash: Object.freeze({ bus: 'master', gain: 0.281838293, rateRange: [0.949342121, 1.053361036], mixMode: 'layer', label: '斩击与切风' }),
    combat_split: Object.freeze({ bus: 'peg', gain: 0.251188643, rateRange: [0.954841604, 1.047294123], mixMode: 'layer', label: '弹体分裂' }),
    combat_shatter: Object.freeze({ bus: 'hall', gain: 0.316227766, rateRange: [0.938437997, 1.065600502], mixMode: 'layer', label: '冰碎与破裂' }),
    pickup_collect: Object.freeze({ bus: 'peg', gain: 0.199526231, rateRange: [0.965936329, 1.035264924], mixMode: 'layer', label: '收集与入袋' }),
    pickup_powerup: Object.freeze({ bus: 'hall', gain: 0.281838293, rateRange: [0.971531941, 1.029302237], mixMode: 'layer', label: '强化获得' }),
    boss_entrance: Object.freeze({ bus: 'hall', gain: 0.421696503, rateRange: [0.977159968, 1.023373892], mixMode: 'layer', label: '首领登场' }),
    boss_break: Object.freeze({ bus: 'hall', gain: 0.398107171, rateRange: [0.960372945, 1.041262153], mixMode: 'layer', label: '首领破防' }),
    boss_enrage: Object.freeze({ bus: 'hall', gain: 0.398107171, rateRange: [0.977159968, 1.023373892], mixMode: 'layer', label: '狂暴转段' }),
    boss_defeat: Object.freeze({ bus: 'hall', gain: 0.446683592, rateRange: [0.977159968, 1.023373892], mixMode: 'layer', label: '首领击杀' }),
    boss_warning: Object.freeze({ bus: 'hall', gain: 0.375837404, rateRange: [0.991373087, 1.008701984], mixMode: 'layer', label: '首领动作预警' }),
    shop_merchant_arrival: Object.freeze({ bus: 'hall', gain: 0.281838293, rateRange: [0.977159968, 1.023373892], mixMode: 'layer', label: '商人抵达' }),
    shop_purchase: Object.freeze({ bus: 'peg', gain: 0.223872114, rateRange: [0.971531941, 1.029302237], mixMode: 'layer', label: '交易确认' }),
    crystal_parry: Object.freeze({ bus: 'hall', gain: 0.354813389, rateRange: [0.965936329, 1.035264924], mixMode: 'layer', label: '水晶弹反' }),
    danger_heartbeat: Object.freeze({ bus: 'master', gain: 0.158489319, rateRange: [0.982820599, 1.017479692], mixMode: 'layer', label: '危险心跳' }),
});

// T0 基础双变体，T1 新高频与危险提示各一条。其余在槽位首次使用时补齐。
export const SFX_PRELOAD = Object.freeze({
    fetchLimit: 4,
    decodeLimit: 2,
    baseVariants: 2,
    firstUse: Object.freeze([
        'peg_hit_normal', 'peg_hit_bounce', 'combat_hit_normal', 'combat_hit_critical',
        'combat_slash', 'combat_split', 'combat_shatter', 'pickup_collect', 'pickup_powerup',
        'boss_warning', 'crystal_parry', 'danger_heartbeat',
    ]),
});


/**
 * 读取当前音源模式（优先 URL ?audioMode=synth|hybrid，其次 localStorage，默认 'hybrid'）
 * @param {string} [search]
 * @returns {'hybrid'|'synth'}
 */
export function getAudioPackMode(search) {
    try {
        const qs = typeof search === 'string'
            ? search
            : (typeof window !== 'undefined' && window.location ? window.location.search : '');
        if (qs) {
            const param = new URLSearchParams(qs).get('audioMode');
            if (param === 'synth' || param === 'hybrid') return param;
        }
    } catch { /* ignore */ }
    try {
        if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem(AUDIO_MODE_STORAGE_KEY);
            if (saved === 'synth' || saved === 'hybrid') return saved;
        }
    } catch { /* ignore */ }
    return 'hybrid';
}

/**
 * 持久化音源模式偏好
 * @param {'hybrid'|'synth'} mode
 * @returns {'hybrid'|'synth'}
 */
export function setAudioPackModeStorage(mode) {
    const normalized = mode === 'synth' ? 'synth' : 'hybrid';
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(AUDIO_MODE_STORAGE_KEY, normalized);
        }
    } catch { /* ignore */ }
    return normalized;
}

function normalizeUrl(value) {
    // URL() strips tabs and newlines. Reject them before trimming or parsing.
    if (typeof value !== 'string' || /[\u0000-\u001f\u007f-\u009f]/.test(value)) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
        // Validate only. Keep the relative path used by the game's asset resolver.
        const url = new URL(trimmed, 'https://audio.invalid/');
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
        return trimmed;
    } catch {
        return null;
    }
}

function isSlot(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function slotUrls(entry) {
    return (Array.isArray(entry.urls) ? entry.urls : [entry.url]).map(normalizeUrl).filter(Boolean);
}

export function safeFiniteNumber(value) {
    // Never invoke coercion hooks on untrusted objects from a pack.
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return NaN;
    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
}

export const SAMPLE_COUNTS = Object.freeze({
    bass:12, cello:16, strings:22, pluck:11, bell:10, brass:18, choir:19, perc:16,
});
export const SAMPLE_COUNTS_V2 = Object.freeze({...SAMPLE_COUNTS,perc:36});
export const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function normalizeInstruments(value) {
    if (!isSlot(value) || value.entry !== 'assets/audio/bgm_samples/bgm_samples_manifest.json' ||
        !validHash(value.packHash) || !validHash(value.manifestSha256)) return null;
    const version = safeFiniteNumber(value.version);
    const fileCount = safeFiniteNumber(value.fileCount);
    const counts = version===2 ? SAMPLE_COUNTS_V2 : SAMPLE_COUNTS;
    if (![1,2].includes(version) || fileCount !== 108 + counts.perc) return null;
    const audioBytes = safeFiniteNumber(value.audioBytes);
    const totalBytes = safeFiniteNumber(value.totalBytes);
    if (!Number.isInteger(audioBytes) || !Number.isInteger(totalBytes) || audioBytes <= 0 ||
        audioBytes >= totalBytes || totalBytes > 6500000 || !isSlot(value.roles)) return null;
    const roles = {};
    if (Object.keys(value.roles).some(role => !Object.hasOwn(counts,role))) return null;
    for (const [role,n] of Object.entries(counts)) {
        // Missing metadata isolates a role. A contradictory count is a
        // different pack layout, not a recoverable missing role.
        const count = safeFiniteNumber(value.roles[role]);
        if (Number.isFinite(count) && count !== n) return null;
        if (count === n) roles[role] = n;
    }
    if (!Object.keys(roles).length) return null;
    return { entry:value.entry, packHash:value.packHash, manifestSha256:value.manifestSha256,
        version, fileCount, roles, audioBytes, totalBytes };
}

function normalizeGain(value, fallback) {
    const n = safeFiniteNumber(value);
    return Number.isFinite(n) ? Math.max(0.02, Math.min(2.0, n)) : fallback;
}

function normalizeRateRange(value, fallback) {
    if (Array.isArray(value) && value.length >= 2) {
        const lo = safeFiniteNumber(value[0]);
        const hi = safeFiniteNumber(value[1]);
        if (Number.isFinite(lo) && Number.isFinite(hi) && lo > 0 && hi >= lo) {
            return [Math.max(0.5, lo), Math.min(2.0, hi)];
        }
    }
    return fallback;
}

/**
 * 将原始 JSON（或缺失/部分对象）规范化为结构完备的方案 C 音频清单
 */
export function normalizeAudioPackManifest(raw = null, loaded = false) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const stems = {};
    for (const [key, def] of Object.entries(DARK_ALCHEMY_STEM_SLOTS)) {
        const entry = src.stems?.[key] ?? {};
        const bpm = safeFiniteNumber(entry.bpm);
        const firstBeat = safeFiniteNumber(entry.firstBeat);
        const loopStart = safeFiniteNumber(entry.loopStart);
        const loopEnd = safeFiniteNumber(entry.loopEnd);
        stems[key] = {
            key,
            url: normalizeUrl(entry.url),
            bpm: bpm >= 40 && bpm <= 240 ? bpm : def.bpm,
            profileId: typeof entry.profileId==='string' ? entry.profileId : key,
            firstBeat: firstBeat >= 0 ? firstBeat : null,
            loopStart: loopStart >= 0 ? loopStart : 0,
            loopEnd: loopEnd > 0 ? loopEnd : null,
            gain: normalizeGain(entry.gain, def.gain),
            expectedFile: entry.expectedFile || def.expectedFile,
            fallback: entry.fallback || def.fallback,
            label: entry.label || def.label,
        };
    }

    const bossThemes = {};
    if (src.bossThemes && typeof src.bossThemes === 'object') {
        for (const [bossKey, entry] of Object.entries(src.bossThemes)) {
            if (!bossKey || !entry) continue;
            if (typeof entry === 'string') {
                const u = normalizeUrl(entry);
                if (u) bossThemes[bossKey] = { url: u, gain: 0.84, loopStart: 0, loopEnd: null };
            } else if (typeof entry === 'object') {
                const u = normalizeUrl(entry.url);
                if (u) {
                    const bpm = safeFiniteNumber(entry.bpm);
                    const loopStart = safeFiniteNumber(entry.loopStart);
                    const loopEnd = safeFiniteNumber(entry.loopEnd);
                    bossThemes[bossKey] = {
                        url: u,
                        bpm: bpm >= 40 && bpm <= 240 ? bpm : null,
                        gain: normalizeGain(entry.gain, 0.84),
                        loopStart: loopStart >= 0 ? loopStart : 0,
                        loopEnd: loopEnd > 0 ? loopEnd : null,
                    };
                }
            }
        }
    }

    const sfx = {};
    for (const [slotId, def] of Object.entries(DARK_ALCHEMY_SFX_SLOTS)) {
        const entry = isSlot(src.sfx?.[slotId]) ? src.sfx[slotId] : {};
        sfx[slotId] = {
            slotId,
            urls: slotUrls(entry),
            bus: entry.bus === 'master' || entry.bus === 'peg' || entry.bus === 'hall' ? entry.bus : def.bus,
            gain: normalizeGain(entry.gain, def.gain),
            rateRange: normalizeRateRange(entry.rateRange, def.rateRange),
            mixMode: entry.mixMode === 'replace' || entry.mixMode === 'layer' ? entry.mixMode : def.mixMode,
            label: entry.label || def.label,
        };
    }

    // 也支持清单中扩展自定义 SFX 槽位（优先继承 EXTENDED_ALCHEMY_SFX_SLOTS 预设）
    if (src.sfx && typeof src.sfx === 'object') {
        for (const [slotId, rawEntry] of Object.entries(src.sfx)) {
            if (sfx[slotId]) continue;
            const extDef = EXTENDED_ALCHEMY_SFX_SLOTS[slotId] || null;
            const entry = isSlot(rawEntry) ? rawEntry : {};
            const urls = slotUrls(entry);
            // Keep declared extensions addressable even when their assets are unavailable.
            if (!extDef && urls.length === 0) continue;
            sfx[slotId] = {
                slotId,
                urls,
                bus: entry.bus === 'master' || entry.bus === 'peg' || entry.bus === 'hall' ? entry.bus : (extDef?.bus || 'master'),
                gain: normalizeGain(entry.gain, extDef?.gain ?? 0.34),
                rateRange: normalizeRateRange(entry.rateRange, extDef?.rateRange || [0.95, 1.05]),
                mixMode: entry.mixMode === 'replace' || entry.mixMode === 'layer' ? entry.mixMode : (extDef?.mixMode || 'layer'),
                label: entry.label || extDef?.label || slotId,
            };
        }
    }

    return {
        loaded: !!loaded,
        musicalSpec: { ...src.musicalSpec, bpms:Object.fromEntries(Object.entries(stems).map(([key,s])=>[key,s.bpm])) },
        schemaVersion: safeFiniteNumber(src.schemaVersion) || 1,
        instruments: normalizeInstruments(src.instruments),
        packName: typeof src.packName === 'string' && src.packName ? src.packName : 'dark-alchemy-scheme-c',
        version: typeof src.version === 'string' ? src.version : '13.7.0',
        stems,
        bossThemes,
        sfx,
    };
}

let _cachedManifestPromise = null;
let _cachedManifestUrl = null;

/**
 * 一次性静默拉取方案 C 音频清单（缓存单例，避免 SoundManager 与 StemBgmPlayer 重复请求）
 */
export function fetchAudioPackManifest(url = DEFAULT_AUDIO_MANIFEST_URL, { force = false } = {}) {
    if (!force && _cachedManifestPromise && _cachedManifestUrl === url) {
        return _cachedManifestPromise;
    }
    if (typeof fetch !== 'function' || (typeof window === 'undefined' && typeof globalThis.fetch !== 'function')) {
        return Promise.resolve(normalizeAudioPackManifest(null, false));
    }
    // 浏览器 file:// 或无头非 HTTP 环境下如果 fetch 失败则静默回退
    _cachedManifestUrl = url;
    _cachedManifestPromise = Promise.resolve()
        .then(() => fetch(url, { cache: 'no-cache' }))
        .then((res) => {
            if (!res || !res.ok) return normalizeAudioPackManifest(null, false);
            return res.json().then((json) => normalizeAudioPackManifest(json, true));
        })
        .catch(() => normalizeAudioPackManifest(null, false));
    return _cachedManifestPromise;
}

export function _resetManifestCacheForTests() {
    _cachedManifestPromise = null;
    _cachedManifestUrl = null;
}
