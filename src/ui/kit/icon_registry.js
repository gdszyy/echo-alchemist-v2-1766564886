/**
 * src/ui/kit/icon_registry.js — L1 全站唯一 Icon & Glyph 注册表与零文字宝石点数渲染器
 *
 * 严格遵循 docs/ui_architecture/03_ui_icon_component_catalog.md：
 * - 补齐 8 个缺失的 v13 核心技能字形映射（全量 27 技能 100% 覆盖）
 * - 扩展 6 个缺失像素字形（anvil / hammer / ticket / magnet / tilt / close）
 * - 导出 renderGameIcon(id, opts) 与 renderRuneTierPipsHtml(level, rarity)
 * - 彻底禁止在符文/技能图形上硬贴 "L1" / "Lv.1" 文字，统一用稀有度框 + 1–3 颗微光宝石点表达
 * @module ui/kit/icon_registry
 */
import { RAMPS, INK } from '../../pixel/palette.js';
import { ICON_ROWS, ATTRIBUTE_STYLE, AFFIX_STYLE } from '../../pixel/icons.js';
import { Raster } from '../../pixel/raster.js';
import { RUNE_DB } from '../../rune_config.js';
import { RARITY_TOKENS, SEMANTIC_ATTR_COLORS } from './tokens.js';

/** 扩展 7×7 像素字形（补齐 03_ui_icon_component_catalog.md 缺失项） */
export const EXTRA_ICON_ROWS = Object.freeze({
    anvil: [
        '.......',
        'cccccc.',
        'cddddcc',
        '..ccc..',
        '..cbc..',
        '.ccccc.',
        'bbbbbbb',
    ],
    hammer: [
        '..ccc..',
        '.cdddc.',
        '.cbbbc.',
        '...c...',
        '...c...',
        '...b...',
        '...b...',
    ],
    ticket: [
        '.......',
        'ccccccc',
        'cd.d.dc',
        '.cdddc.',
        'cd.d.dc',
        'ccccccc',
        '.......',
    ],
    magnet: [
        '.d...d.',
        '.c...c.',
        '.c...c.',
        '.c...c.',
        '.cc.cc.',
        '..ccc..',
        '.......',
    ],
    tilt: [
        '.......',
        '....cc.',
        '..ccdc.',
        'ccdc...',
        'bc.....',
        '..ccc..',
        '.......',
    ],
    close: [
        '.......',
        '.c...c.',
        '..c.c..',
        '...d...',
        '..c.c..',
        '.c...c.',
        '.......',
    ],
});

/** 全量 27 项主动技能统一像素字形注册表（含补齐的 8 个 v13 核心技） */
export const SKILL_ICON_REGISTRY = Object.freeze({
    // ── 补齐 8 个 v13 核心在役技能 ──
    skill_overload_chamber: Object.freeze({ glyph: 'battery', ramp: 'brass', name: '过载填装' }),
    skill_res_volley: Object.freeze({ glyph: 'arrow', ramp: 'blood', name: '幻影齐射' }),
    skill_res_pyro: Object.freeze({ glyph: 'flame', ramp: 'fire', name: '焦土引爆' }),
    skill_res_cryo: Object.freeze({ glyph: 'snow', ramp: 'cyan', name: '绝对零度' }),
    skill_res_lightning: Object.freeze({ glyph: 'bolt', ramp: 'volt', name: '超导链雷' }),
    skill_res_echo: Object.freeze({ glyph: 'rings', ramp: 'mint', name: '回声增幅' }),
    skill_res_venom: Object.freeze({ glyph: 'spores', ramp: 'venom', name: '瘟疫爆裂' }),
    skill_alchemy_aegis: Object.freeze({ glyph: 'shield', ramp: 'ice', name: '炼金屏障' }),
    // ── 词条 / 遗物 / 商店 / 兼容技能（19 项） ──
    skill_frost_prison: Object.freeze({ glyph: 'snow', ramp: 'cyan', name: '冰牢封印' }),
    skill_thunder_call: Object.freeze({ glyph: 'bolt', ramp: 'volt', name: '雷神降临' }),
    skill_kinetic_burst: Object.freeze({ glyph: 'bounce', ramp: 'rose', name: '动能爆发' }),
    skill_meltdown_nova: Object.freeze({ glyph: 'burst', ramp: 'fire', name: '熔毁新星' }),
    skill_blade_rain: Object.freeze({ glyph: 'flysword', ramp: 'cyan', name: '剑刃雨' }),
    skill_prismatic_shot: Object.freeze({ glyph: 'beam', ramp: 'arcane', name: '棱光炮' }),
    skill_frost_nova_burst: Object.freeze({ glyph: 'burst', ramp: 'cyan', name: '冰霜新星' }),
    skill_irradiate_field: Object.freeze({ glyph: 'beam', ramp: 'venom', name: '辐照领域' }),
    skill_flame_sword_dance: Object.freeze({ glyph: 'flysword', ramp: 'fire', name: '炎光剑舞' }),
    skill_static_field: Object.freeze({ glyph: 'rings', ramp: 'volt', name: '静电力场' }),
    skill_precision_volley: Object.freeze({ glyph: 'target', ramp: 'blood', name: '精准齐射' }),
    skill_gravity_well: Object.freeze({ glyph: 'nested', ramp: 'arcane', name: '引力坍缩' }),
    skill_chrono_freeze: Object.freeze({ glyph: 'hourglass', ramp: 'mint', name: '时滞冻结' }),
    skill_phoenix_blessing: Object.freeze({ glyph: 'shield', ramp: 'fire', name: '不死鸟祝福' }),
    skill_meteor_strike: Object.freeze({ glyph: 'down', ramp: 'fire', name: '陨石轰击' }),
    skill_prism_overload: Object.freeze({ glyph: 'star', ramp: 'arcane', name: '棱镜超载' }),
    skill_fortune_strike: Object.freeze({ glyph: 'coin', ramp: 'brass', name: '财富打击' }),
    skill_arcane_missiles: Object.freeze({ glyph: 'star', ramp: 'arcane', name: '奥术飞弹' }),
    skill_kinetic_charge: Object.freeze({ glyph: 'battery', ramp: 'volt', name: '蓄能填装' }),
});

/** 货币、资源与状态图标注册表 */
export const CURRENCY_ICON_REGISTRY = Object.freeze({
    run_fragment: Object.freeze({ glyph: 'shard', ramp: 'fire', name: '局内碎片' }),
    meta_shard: Object.freeze({ glyph: 'runestone', ramp: 'arcane', name: '局外符文碎片' }),
    alchemy_essence: Object.freeze({ glyph: 'flask', ramp: 'brass', name: '炼金精华' }),
    refine_ticket: Object.freeze({ glyph: 'ticket', ramp: 'brass', name: '首炼券' }),
    sp_full: Object.freeze({ glyph: 'gem', ramp: 'cyan', name: '技能点' }),
    sp_empty: Object.freeze({ glyph: 'gemEmpty', ramp: 'slate', name: '空技能点' }),
    barrier: Object.freeze({ glyph: 'shield', ramp: 'ice', name: '防线屏障' }),
    boss_crown: Object.freeze({ glyph: 'crown', ramp: 'brass', name: '首领' }),
    boss_crown_danger: Object.freeze({ glyph: 'crown', ramp: 'blood', name: '首领压阵' }),
});

/** UI 机关与导航操作图标注册表 */
export const UI_ICON_REGISTRY = Object.freeze({
    anvil: Object.freeze({ glyph: 'anvil', ramp: 'brass', name: '符文锻铁台' }),
    hammer: Object.freeze({ glyph: 'hammer', ramp: 'fire', name: '挥锤锻打' }),
    fractionator: Object.freeze({ glyph: 'flask', ramp: 'brass', name: '炼金分馏仪' }),
    plinko_forge: Object.freeze({ glyph: 'dice', ramp: 'fire', name: '炼金倍率熔炉' }),
    codex: Object.freeze({ glyph: 'book', ramp: 'brass', name: '真理之书' }),
    pause: Object.freeze({ glyph: 'pause', ramp: 'slate', name: '暂停' }),
    speed: Object.freeze({ glyph: 'speed', ramp: 'brass', name: '倍速' }),
    stats: Object.freeze({ glyph: 'chart', ramp: 'cyan', name: '伤害统计' }),
    sound: Object.freeze({ glyph: 'sound', ramp: 'ice', name: '音效' }),
    mute: Object.freeze({ glyph: 'mute', ramp: 'slate', name: '静音' }),
    audio_hybrid: Object.freeze({ glyph: 'sound', ramp: 'brass', name: '音源模式' }),
    magnet: Object.freeze({ glyph: 'magnet', ramp: 'arcane', name: '偏折磁铁' }),
    salvage: Object.freeze({ glyph: 'loop', ramp: 'venom', name: '熔渣回收' }),
    tilt: Object.freeze({ glyph: 'tilt', ramp: 'brass', name: '倾台操控' }),
    lock: Object.freeze({ glyph: 'key', ramp: 'slate', name: '锁定' }),
    check: Object.freeze({ glyph: 'check', ramp: 'venom', name: '确认' }),
    info: Object.freeze({ glyph: 'question', ramp: 'brass', name: '详情' }),
    close: Object.freeze({ glyph: 'close', ramp: 'slate', name: '关闭' }),
    rune: Object.freeze({ glyph: 'runestone', ramp: 'arcane', name: '符文' }),
    skill: Object.freeze({ glyph: 'bolt', ramp: 'brass', name: '技能' }),
});

const RUNE_BY_ID = new Map(
    (Array.isArray(RUNE_DB) ? RUNE_DB : []).map(r => [r.id, r])
);

function getGlyphRows(glyphName) {
    return ICON_ROWS[glyphName] || EXTRA_ICON_ROWS[glyphName] || ICON_ROWS.hollow;
}

function rampIndexForChar(len, ch, dim = false) {
    let idx;
    if (ch === 'b') idx = Math.max(0, Math.floor(len * 0.3));
    else if (ch === 'c') idx = Math.min(len - 2, Math.floor(len * 0.62));
    else idx = len - 1;
    if (dim) idx = Math.max(0, idx - 2);
    return idx;
}

/**
 * 解析任意规范 ID 为 `{ glyph, ramp, rarity?, element?, name }`。
 * 支持命名空间：`attr:` / `skill:` / `rune:` / `currency:` / `status:` / `ui:` / `affix:` / `refine:` 或裸键回退。
 */
export function resolveIconSpec(id) {
    const raw = String(id || '').trim();
    if (!raw) return { glyph: 'hollow', ramp: 'slate', name: '' };

    const sep = raw.indexOf(':');
    const ns = sep > 0 ? raw.slice(0, sep) : '';
    const key = sep > 0 ? raw.slice(sep + 1) : raw;

    if (ns === 'skill' || (!ns && SKILL_ICON_REGISTRY[key])) {
        const hit = SKILL_ICON_REGISTRY[key];
        if (hit) return { ...hit };
        // 安全兜底（不再用脆弱颜色解析猜测）
        if (key.includes('pyro') || key.includes('flame') || key.includes('meltdown')) return { glyph: 'flame', ramp: 'fire', name: key };
        if (key.includes('cryo') || key.includes('frost')) return { glyph: 'snow', ramp: 'cyan', name: key };
        if (key.includes('lightning') || key.includes('thunder') || key.includes('static')) return { glyph: 'bolt', ramp: 'volt', name: key };
        if (key.includes('venom')) return { glyph: 'spores', ramp: 'venom', name: key };
        if (key.includes('shield') || key.includes('aegis')) return { glyph: 'shield', ramp: 'ice', name: key };
        return { glyph: 'star', ramp: 'brass', name: key };
    }

    if (ns === 'attr' || (!ns && (SEMANTIC_ATTR_COLORS[key] || ATTRIBUTE_STYLE[key]))) {
        const sem = SEMANTIC_ATTR_COLORS[key];
        if (sem) return { glyph: sem.glyph, ramp: sem.ramp, name: sem.name };
        const st = ATTRIBUTE_STYLE[key];
        if (st) return { glyph: st.icon, ramp: st.ramp, name: st.name };
    }

    if (ns === 'rune' || (!ns && RUNE_BY_ID.has(key))) {
        const def = RUNE_BY_ID.get(key);
        const elem = def?.element || key.replace(/^rune_/, '').replace(/_\d+$/, '');
        const sem = SEMANTIC_ATTR_COLORS[elem] || SEMANTIC_ATTR_COLORS.white;
        return {
            glyph: sem.glyph,
            ramp: sem.ramp,
            rarity: def?.rarity || 'common',
            element: elem,
            name: def?.name || key,
        };
    }

    if (ns === 'currency' || ns === 'status') {
        const hit = CURRENCY_ICON_REGISTRY[key];
        if (hit) return { ...hit };
    }

    if (ns === 'ui') {
        const hit = UI_ICON_REGISTRY[key];
        if (hit) return { ...hit };
    }

    if (ns === 'affix') {
        const af = AFFIX_STYLE[key];
        if (af) return { glyph: af.icon, ramp: af.ramp, name: af.name };
    }

    if (ns === 'refine') {
        const map = {
            wind: { glyph: 'tornado', ramp: 'mint', name: '疾风' },
            sword: { glyph: 'flysword', ramp: 'cyan', name: '飞剑' },
            cluster: { glyph: 'trident', ramp: 'brass', name: '星雨' },
            solar: { glyph: 'flame', ramp: 'fire', name: '熔核' },
            permafrost: { glyph: 'snow', ramp: 'cyan', name: '冰棺' },
            tesla: { glyph: 'bolt', ramp: 'volt', name: '磁暴' },
            plague: { glyph: 'spores', ramp: 'venom', name: '瘟疫' },
            prism: { glyph: 'star', ramp: 'arcane', name: '棱镜' },
        };
        if (map[key]) return map[key];
    }

    if (ICON_ROWS[key] || EXTRA_ICON_ROWS[key]) {
        return { glyph: key, ramp: 'brass', name: key };
    }
    return { glyph: 'star', ramp: 'brass', name: key };
}

const _svgCache = new Map();
const _canvasCache = new Map();

function escapeAttr(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * 生成 9×9（含 1px #07060c 像素外描边）精确点阵内联 SVG 字符串。
 * 浏览器与 Node 环境均可零依赖无损渲染，绝不模糊、绝不泄漏系统 Emoji。
 */
function buildPixelGlyphSvg(glyphName, rampName, { outline = true, dim = false } = {}) {
    const key = `${glyphName}|${rampName}|${outline ? 1 : 0}|${dim ? 1 : 0}`;
    const cached = _svgCache.get(key);
    if (cached) return cached;

    const rows = getGlyphRows(glyphName);
    const h = rows.length;
    const w = rows[0]?.length || 7;
    const pad = outline ? 1 : 0;
    const gw = w + pad * 2;
    const gh = h + pad * 2;
    const R = RAMPS[rampName] || RAMPS.slate;
    const n = R.length;

    const solid = Array.from({ length: gh }, () => new Uint8Array(gw));
    const fgRects = [];

    for (let y = 0; y < h; y++) {
        const line = rows[y];
        for (let x = 0; x < w; x++) {
            const ch = line[x];
            if (ch === '.' || !ch) continue;
            const gx = x + pad;
            const gy = y + pad;
            solid[gy][gx] = 1;
            const color = R[rampIndexForChar(n, ch, dim)];
            fgRects.push(`<rect x="${gx}" y="${gy}" width="1" height="1" fill="${color}"/>`);
        }
    }

    const outlineRects = [];
    if (outline) {
        for (let y = 0; y < gh; y++) {
            for (let x = 0; x < gw; x++) {
                if (solid[y][x]) continue;
                const near = (y > 0 && solid[y - 1][x])
                    || (y + 1 < gh && solid[y + 1][x])
                    || (x > 0 && solid[y][x - 1])
                    || (x + 1 < gw && solid[y][x + 1]);
                if (near) {
                    outlineRects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${INK}"/>`);
                }
            }
        }
    }

    const svg = `<svg viewBox="0 0 ${gw} ${gh}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${outlineRects.join('')}${fgRects.join('')}</svg>`;
    _svgCache.set(key, svg);
    return svg;
}

/**
 * 渲染符文 1–3 颗微光宝石点数（彻底消灭 "L1" / "Lv.1" 硬贴字）。
 * - Lv.1：1 颗居中菱形微光宝石点
 * - Lv.2：2 颗对称微光宝石点
 * - Lv.3：3 颗冠冕式宝石点（中颗上抬 1px 泛白金高光）
 *
 * @param {number} level - 1 | 2 | 3
 * @param {string} [rarity='common'] - 'common' | 'rare' | 'epic' | 'legendary' | 'cursed'
 * @param {object} [opts]
 * @returns {string} HTML 字符串
 */
export function renderRuneTierPipsHtml(level = 1, rarity = 'common', opts = {}) {
    const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
    const token = RARITY_TOKENS[rarity] || RARITY_TOKENS.common;
    const pipColor = opts.color || token.pip || '#efc75a';
    const className = opts.className ? ` ${escapeAttr(opts.className)}` : '';
    const ariaLabel = escapeAttr(opts.ariaLabel || `${token.label} ${lv}阶`);
    const pips = [];
    for (let i = 0; i < lv; i++) {
        const isCrown = lv === 3 && i === 1;
        pips.push(`<i class="alch-pip is-lit${isCrown ? ' is-crown' : ''}" style="--pip-color:${pipColor};" aria-hidden="true"></i>`);
    }
    return `<span class="alch-rune-pips rarity-${escapeAttr(rarity)} lv-${lv}${className}" data-rune-level="${lv}" data-rune-rarity="${escapeAttr(rarity)}" role="img" aria-label="${ariaLabel}">${pips.join('')}</span>`;
}

/**
 * 渲染 3 格技能/强化等级宝石点（●○○ / ●●○ / ●●●，彻底取代 "Lv.1" 文本胶囊）。
 */
export function renderLevelPipsHtml(level = 1, maxLevel = 3, opts = {}) {
    const max = Math.max(1, Math.min(5, Math.floor(Number(maxLevel) || 3)));
    const cur = Math.max(0, Math.min(max, Math.floor(Number(level) || 0)));
    const pipColor = opts.color || (cur >= max ? '#fde9a6' : '#efc75a');
    const ariaLabel = escapeAttr(opts.ariaLabel || `${cur}/${max}阶`);
    const items = [];
    for (let i = 0; i < max; i++) {
        const lit = i < cur;
        const crown = lit && cur >= max && i === Math.floor(max / 2);
        items.push(`<i class="alch-pip${lit ? ' is-lit' : ''}${crown ? ' is-crown' : ''}"${lit ? ` style="--pip-color:${pipColor};"` : ''} aria-hidden="true"></i>`);
    }
    return `<span class="alch-tier-pips" data-level="${cur}" data-max-level="${max}" role="img" aria-label="${ariaLabel}">${items.join('')}</span>`;
}

/**
 * 渲染 SP 技能晶消耗点（青色菱晶点，取代 "(2 SP)" 冗余括注）。
 */
export function renderSpPipsHtml(cost = 1, opts = {}) {
    const count = Math.max(0, Math.min(5, Math.floor(Number(cost) || 0)));
    const ariaLabel = escapeAttr(opts.ariaLabel || `消耗 ${count} SP`);
    const pips = Array.from({ length: count }, () => '<i class="alch-sp-pip" aria-hidden="true"></i>').join('');
    return `<span class="alch-sp-pips" data-sp-cost="${count}" role="img" aria-label="${ariaLabel}">${pips}</span>`;
}

/**
 * L1 DOM 单一图标导出：始终返回精确像素点阵图标容器，零系统 Emoji 泄漏，零 "L1"/"Lv.1" 贴字。
 *
 * @param {string} id - 规范命名空间 ID（如 'attr:pyro' / 'skill:skill_res_volley' / 'rune:rune_pyro_2' / 'currency:run_fragment' / 'ui:codex'）
 * @param {object} [opts]
 * @param {number} [opts.size=16]
 * @param {'glyph'|'badge'|'object'} [opts.variant='glyph']
 * @param {string} [opts.rarity]
 * @param {number} [opts.level]
 * @param {'normal'|'active'|'dim'|'disabled'} [opts.state='normal']
 * @param {string} [opts.ariaLabel='']
 * @param {string} [opts.className='']
 * @param {'html'|'node'} [opts.as='html']
 * @returns {string|HTMLElement}
 */
export function renderGameIcon(id, opts = {}) {
    const spec = resolveIconSpec(id);
    const size = Math.max(10, Math.round(Number(opts.size) || 16));
    const dim = opts.state === 'dim' || opts.state === 'disabled';
    const ramp = opts.ramp || (dim ? 'slate' : spec.ramp);
    const svg = buildPixelGlyphSvg(spec.glyph, ramp, { outline: opts.outline !== false, dim });
    const extraCls = opts.className ? ` ${escapeAttr(opts.className)}` : '';
    const aria = opts.ariaLabel
        ? `role="img" aria-label="${escapeAttr(opts.ariaLabel)}"`
        : 'aria-hidden="true"';

    let html;
    const isRune = String(id || '').startsWith('rune:');
    if (isRune && (opts.level || opts.variant === 'object')) {
        const rarity = opts.rarity || spec.rarity || 'common';
        const lv = Math.max(1, Math.min(3, Math.floor(Number(opts.level) || 1)));
        const glyphSize = Math.max(12, Math.round(size * 0.62));
        const tileAria = escapeAttr(opts.ariaLabel || `${spec.name || '符文'} · ${(RARITY_TOKENS[rarity] || RARITY_TOKENS.common).label} · ${lv}阶`);
        html = `<span class="alch-rune-tile rarity-${escapeAttr(rarity)} lv-${lv}${extraCls}" style="width:${size}px;min-height:${size}px;" data-icon-id="${escapeAttr(id)}" role="img" aria-label="${tileAria}">`
            + `<span class="alch-icon" style="width:${glyphSize}px;height:${glyphSize}px;" aria-hidden="true">${svg}</span>`
            + renderRuneTierPipsHtml(lv, rarity)
            + `</span>`;
    } else {
        html = `<span class="alch-icon${extraCls}" style="width:${size}px;height:${size}px;" data-icon-id="${escapeAttr(id)}" ${aria}>${svg}</span>`;
    }

    if (opts.as === 'node' && typeof document !== 'undefined') {
        const host = document.createElement('span');
        host.innerHTML = html;
        return host.firstElementChild || host;
    }
    return html;
}

/**
 * 取像素画布对象供 Canvas 绘制使用（整像素缓存，绝不调用 OffscreenCanvas.toDataURL）
 */
export function getRegistryIconCanvas(id, opts = {}) {
    const spec = resolveIconSpec(id);
    const dim = opts.state === 'dim' || opts.state === 'disabled';
    const outline = opts.outline !== false;
    const rampName = opts.ramp || (dim ? 'slate' : spec.ramp);
    const key = `${spec.glyph}|${rampName}|${outline ? 1 : 0}|${dim ? 1 : 0}`;
    const hit = _canvasCache.get(key);
    if (hit) return hit;

    const rows = getGlyphRows(spec.glyph);
    const R = RAMPS[rampName] || RAMPS.slate;
    const pad = outline ? 1 : 0;
    const r = new Raster((rows[0]?.length || 7) + pad * 2, rows.length + pad * 2);
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            const ch = rows[y][x];
            if (ch === '.' || !ch) continue;
            r.set(x + pad, y + pad, R[rampIndexForChar(R.length, ch, dim)]);
        }
    }
    if (outline) r.outline();
    const canvas = r.toCanvas();
    _canvasCache.set(key, canvas);
    return canvas;
}

/**
 * L1 Canvas 单一图标绘制入口（整像素对齐 + 零平滑 + 可选符文底部微光宝石点数）
 */
export function drawGameIcon(ctx, id, opts = {}) {
    if (!ctx) return;
    const sprite = getRegistryIconCanvas(id, opts);
    if (!sprite) return;
    const size = Math.max(7, Math.round(Number(opts.size) || sprite.width));
    const anchor = opts.anchor || 'center';
    const x = Math.round(anchor === 'center' ? (opts.x || 0) - size / 2 : (opts.x || 0));
    const y = Math.round(anchor === 'center' ? (opts.y || 0) - size / 2 : (opts.y || 0));
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, x, y, size, size);
    if (opts.level && String(id || '').startsWith('rune:')) {
        const spec = resolveIconSpec(id);
        const rarity = opts.rarity || spec.rarity || 'common';
        const token = RARITY_TOKENS[rarity] || RARITY_TOKENS.common;
        const lv = Math.max(1, Math.min(3, Math.floor(Number(opts.level) || 1)));
        const spacing = 5;
        const startX = Math.round(x + size / 2 - ((lv - 1) * spacing) / 2);
        const pipY = Math.round(y + size - 2);
        for (let i = 0; i < lv; i++) {
            const px = startX + i * spacing;
            const py = (lv === 3 && i === 1) ? pipY - 1 : pipY;
            ctx.fillStyle = INK;
            ctx.fillRect(px - 2, py - 2, 4, 4);
            ctx.fillStyle = (lv === 3 && i === 1) ? '#fff3c8' : token.pip;
            ctx.fillRect(px - 1, py - 1, 2, 2);
        }
    }
    ctx.restore();
}
