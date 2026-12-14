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
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function normalizeGain(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0.02, Math.min(2.0, n)) : fallback;
}

function normalizeRateRange(value, fallback) {
    if (Array.isArray(value) && value.length >= 2) {
        const lo = Number(value[0]);
        const hi = Number(value[1]);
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
        stems[key] = {
            key,
            url: normalizeUrl(entry.url),
            bpm: Number(entry.bpm)>=40 && Number(entry.bpm)<=240 ? Number(entry.bpm) : def.bpm,
            profileId: typeof entry.profileId==='string' ? entry.profileId : key,
            firstBeat: Number(entry.firstBeat)>=0 && Number.isFinite(Number(entry.firstBeat)) ? Number(entry.firstBeat) : null,
            loopStart: Number.isFinite(Number(entry.loopStart)) && Number(entry.loopStart) >= 0 ? Number(entry.loopStart) : 0,
            loopEnd: Number.isFinite(Number(entry.loopEnd)) && Number(entry.loopEnd) > 0 ? Number(entry.loopEnd) : null,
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
                    bossThemes[bossKey] = {
                        url: u,
                        bpm: Number(entry.bpm)>=40 && Number(entry.bpm)<=240 ? Number(entry.bpm) : null,
                        gain: normalizeGain(entry.gain, 0.84),
                        loopStart: Number.isFinite(Number(entry.loopStart)) && Number(entry.loopStart) >= 0 ? Number(entry.loopStart) : 0,
                        loopEnd: Number.isFinite(Number(entry.loopEnd)) && Number(entry.loopEnd) > 0 ? Number(entry.loopEnd) : null,
                    };
                }
            }
        }
    }

    const sfx = {};
    for (const [slotId, def] of Object.entries(DARK_ALCHEMY_SFX_SLOTS)) {
        const entry = src.sfx && typeof src.sfx[slotId] === 'object' ? src.sfx[slotId] : {};
        const rawUrls = Array.isArray(entry.urls)
            ? entry.urls
            : (typeof entry.url === 'string' ? [entry.url] : []);
        const urls = rawUrls.map(normalizeUrl).filter(Boolean);
        sfx[slotId] = {
            slotId,
            urls,
            bus: entry.bus === 'master' || entry.bus === 'peg' || entry.bus === 'hall' ? entry.bus : def.bus,
            gain: normalizeGain(entry.gain, def.gain),
            rateRange: normalizeRateRange(entry.rateRange, def.rateRange),
            mixMode: entry.mixMode === 'replace' || entry.mixMode === 'layer' ? entry.mixMode : def.mixMode,
            label: entry.label || def.label,
        };
    }

    // 也支持清单中扩展自定义 SFX 槽位（优先继承 EXTENDED_ALCHEMY_SFX_SLOTS 预设）
    if (src.sfx && typeof src.sfx === 'object') {
        for (const [slotId, entry] of Object.entries(src.sfx)) {
            if (sfx[slotId] || !entry || typeof entry !== 'object') continue;
            const extDef = EXTENDED_ALCHEMY_SFX_SLOTS[slotId] || null;
            const urls = (Array.isArray(entry.urls) ? entry.urls : [entry.url]).map(normalizeUrl).filter(Boolean);
            if (urls.length === 0) continue;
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
        schemaVersion: Number(src.schemaVersion) || 1,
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
