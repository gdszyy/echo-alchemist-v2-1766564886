/**
 * src/ui/truth_book_formatter.js — Ver 15.2 真理之书规则格式化与伤害语义染色引擎
 *
 * 职责：
 *  1. 彻底消除大段密密麻麻纯文本：把所有词条规则拆分为清晰的「换行 + 序号」条目（1. / 2. / 3.）；
 *  2. 数值按伤害/机制属性精准染色（火焰橙、冰霜青、闪电黄、剧毒绿、疾风碧、穿透紫、弹射粉、散射琥珀、激光蓝、护盾靛、危红、金标）；
 *  3. 自动剥离内部测试/试炼场入口 ID 等技术调试字段；
 *  4. 注入高对比度 `.tb-*` 样式与演示轮播条 `.truth-demo-step-bar` 样式。
 */

export const COLOR_BY_DAMAGE_TYPE = Object.freeze({
    pyro: '#fb923c',
    cryo: '#67e8f9',
    lightning: '#facc15',
    venom: '#4ade80',
    wind: '#2dd4bf',
    pierce: '#c084fc',
    bounce: '#f472b6',
    scatter: '#f59e0b',
    laser: '#38bdf8',
    shield: '#93c5fd',
    danger: '#f87171',
    gold: '#fde047',
});

const TONE_CONTEXT_RULES = [
    { tone: 'pyro', re: /(?:火|焰|灼|焦土|过热|热浪|熔核|燃爆|°C|温度|温压|炉)/ },
    { tone: 'cryo', re: /(?:冰|霜|冻|寒|减速|冰柱|冰棱|霜缝|冷)/ },
    { tone: 'lightning', re: /(?:雷|电|磁暴|导弧|超载|充能|场强|导体|感电)/ },
    { tone: 'venom', re: /(?:毒|瘟疫|毒囊|蚀|孢|传染)/ },
    { tone: 'wind', re: /(?:风|锚|飓风|聚怪|风刃|青翠)/ },
    { tone: 'pierce', re: /(?:穿|飞剑|母剑|子剑|剑痕|剑气|万剑|破甲)/ },
    { tone: 'bounce', re: /(?:弹|跳|回响|镜像|虚影)/ },
    { tone: 'scatter', re: /(?:散|破片|裂变|陨星|爆破|轰爆)/ },
    { tone: 'laser', re: /(?:激光|光束|折射|棱镜|全谱|SP|充能)/ },
    { tone: 'shield', re: /(?:盾|护甲|减伤|防|活甲|流彩)/ },
    { tone: 'danger', re: /(?:斩杀|狂暴|损|毁|吞噬|秒杀|血|扣血|微裂)/ },
];

const ENTRY_TONE_HINTS = [
    { tone: 'wind', keys: ['wind', '疾风'] },
    { tone: 'pierce', keys: ['sword', 'pierce', '飞剑', '穿透'] },
    { tone: 'scatter', keys: ['cluster', 'explosive', 'scatter', '集束', '爆破', '散射'] },
    { tone: 'pyro', keys: ['solar', 'pyro', 'ignis', '熔核', '火焰', '伊格尼斯', '狂暴'] },
    { tone: 'cryo', keys: ['permafrost', 'cryo', 'glacies', '冰棺', '冰霜', '格拉西斯'] },
    { tone: 'lightning', keys: ['tesla', 'lightning', 'overcharge', '磁暴', '闪电', '超载', '特斯拉', '极速'] },
    { tone: 'venom', keys: ['plague', 'venom', 'viridis', '瘟疫', '剧毒', '维里迪斯'] },
    { tone: 'laser', keys: ['prism', 'laser', '棱镜', '激光'] },
    { tone: 'bounce', keys: ['bounce', 'echo', 'matryoshka', 'resonance', '弹性', '回响', '套娃', '共鸣'] },
    { tone: 'shield', keys: ['shield', '护盾'] },
];

const STYLE_ID = 'alch-truth-book-formatter-styles';

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function stripDebugLeaks(rawText) {
    return String(rawText ?? '')
        .replace(/试炼场入口\s*[:：]\s*[A-Za-z0-9_]+\s*[。；.;]?/g, '')
        .replace(/附体槽美术验收入口\s*[:：]\s*[A-Za-z0-9_]+\s*[。；.;]?/g, '')
        // [P1 #12] 只清理真正的英文调试前缀/内部标签（[DEBUG] / [DEV] / [TODO] / [V12] / [BUGFIX] …），
        // 中文分组标题（【基础机制】/【触发条件】/【联动规则】/【门槛】/【获取方式】）是合法词条结构，必须保留。
        .replace(/[[【]\s*(?:DEBUG|DEV|TODO|FIXME|HACK|WIP|BUGFIX|INTERNAL|QA|TEMP|TEST|V\d{1,3})\s*[\]】]\s*[:：]?\s*/gi, '')
        .trim();
}

export function resolveEntryDefaultTone(entry) {
    if (!entry) return 'gold';
    const bag = [
        entry.formKey,
        entry.marbleKey,
        entry.id,
        entry.title,
        entry.name,
        ...(Array.isArray(entry.tags) ? entry.tags : []),
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    for (const hint of ENTRY_TONE_HINTS) {
        if (hint.keys.some((k) => bag.includes(k.toLowerCase()))) {
            return hint.tone;
        }
    }
    return 'gold';
}

const TONE_CONTEXT_RULES_G = TONE_CONTEXT_RULES.map((rule) => ({
    tone: rule.tone,
    re: new RegExp(rule.re.source, 'g'),
}));

// [P1 #12] 数值着色只在同一个「小句」内判定（。；！，、：为界），跨句不借用语义；
// 且同一小句只出一种颜色（取该小句里命中次数最多的语义词；平局取规则表优先级），
// 避免旧版 ±14 字滑窗把邻句的火/冰/雷借过来，同一条目里同一个语义被猜成五颜六色。
const CLAUSE_BREAK_RE = /[。；;！!，,、：:\n]/;

function _clauseSpan(text, idx, len) {
    let start = idx;
    while (start > 0 && !CLAUSE_BREAK_RE.test(text[start - 1])) start--;
    let end = idx + len;
    while (end < text.length && !CLAUSE_BREAK_RE.test(text[end])) end++;
    return [start, end];
}

function _resolveClauseTone(clause, fallback) {
    if (!clause) return fallback;
    const hits = new Array(TONE_CONTEXT_RULES_G.length).fill(0);
    let any = false;
    for (let i = 0; i < TONE_CONTEXT_RULES_G.length; i++) {
        const re = TONE_CONTEXT_RULES_G[i].re;
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(clause)) !== null) {
            if (!m[0]) { re.lastIndex += 1; continue; }
            hits[i] += 1;
            any = true;
        }
    }
    if (!any) return fallback;
    let bestIdx = -1;
    let bestHits = 0;
    for (let i = 0; i < hits.length; i++) {
        if (hits[i] > bestHits) {
            bestHits = hits[i];
            bestIdx = i;
        }
    }
    return bestIdx >= 0 ? TONE_CONTEXT_RULES[bestIdx].tone : fallback;
}

function inferNumericTone(text, idx, len, defaultTone, toneCache = null) {
    const fallback = defaultTone && COLOR_BY_DAMAGE_TYPE[defaultTone] ? defaultTone : 'gold';
    const [start, end] = _clauseSpan(text, idx, len);
    if (end <= start) return fallback;
    if (toneCache) {
        const hit = toneCache.get(start);
        if (hit) return hit;
    }
    const tone = _resolveClauseTone(text.slice(start, end), fallback);
    if (toneCache) toneCache.set(start, tone);
    return tone;
}

/**
 * 把文本中所有数值/倍数/层数/阶位按其前后语义自动标上对应伤害类型颜色
 */
export function highlightDamageNumbersHtml(rawText, defaultTone = 'gold') {
    const clean = stripDebugLeaks(rawText);
    if (!clean) return '';
    const tokenRe = /([±≥≤><+]?\d+(?:[./~–-]\d+)*(?:\s*(?:°C|%|倍|×|x|s|秒|层|阶|回合|发|枚|名|格|道|次|点|颗|锚|行|SP|碎片|护盾))?|×\s*\d+(?:[./~–-]\d+)*|Lv\.\d+|[ⅠⅡⅢⅣ]\s*阶)/g;
    const toneCache = new Map();
    let out = '';
    let lastIndex = 0;
    let match;
    while ((match = tokenRe.exec(clean)) !== null) {
        if (match.index > lastIndex) {
            out += escapeHtml(clean.slice(lastIndex, match.index));
        }
        const token = match[0];
        const tone = inferNumericTone(clean, match.index, token.length, defaultTone, toneCache);
        out += `<span class="tb-num is-${tone}">${escapeHtml(token)}</span>`;
        lastIndex = tokenRe.lastIndex;
    }
    if (lastIndex < clean.length) {
        out += escapeHtml(clean.slice(lastIndex));
    }
    return out;
}

/**
 * 将大段规则文本拆分为清晰可读的短条清单
 */
export function splitRuleClauses(rawText) {
    const cleaned = stripDebugLeaks(rawText);
    if (!cleaned) return [];

    // 先按换行、•、①②③④、Ⅰ阶/Ⅱ阶/Ⅲ阶、【小节】切分
    const normalized = cleaned
        .replace(/\r\n/g, '\n')
        .replace(/\s*([①②③④⑤])\s*/g, '\n$1 ')
        .replace(/\s*([•])\s*/g, '\n')
        .replace(/\s*(【[^】]{1,12}】)\s*/g, '\n$1 ')
        .replace(/\s+([ⅠⅡⅢ]\s*阶\s*[:：])/g, '\n$1');

    const rawLines = normalized
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean);

    const clauses = [];
    let pendingHeading = '';
    for (const line of rawLines) {
        // [P1 #12] 行首【…】是分组标题，向下合并到第一条正文，绝不当作调试泄漏删除，也不追加到上一条尾部
        const headingMatch = line.match(/^【[^】]{1,14}】\s*/);
        if (headingMatch) pendingHeading = `${pendingHeading}${headingMatch[0].trim()} `;
        const bodyLine = headingMatch ? line.slice(headingMatch[0].length) : line;
        const parts = bodyLine
            .split(/(?<=[。；;！!])\s*/)
            .map((p) => p.replace(/^[①②③④⑤•\-\s]+/, '').trim())
            .filter(Boolean);
        for (const part of parts) {
            let stripped = part.replace(/[；;]+$/, '').trim();
            if (!stripped) continue;
            if (pendingHeading) {
                stripped = `${pendingHeading}${stripped}`;
                pendingHeading = '';
            }
            // [P1 #12] 短句合并不再粗暴：带独立数值/属性关键词的短条（「穿透 +1。」「弹射 +2。」「暴击 +15%。」）
            // 本身就是可读条目，必须独立成行；只有纯衔接碎片才并入上一条。
            const hasStandaloneStat = /[0-9０-９]/.test(stripped)
                && /(?:穿透|弹射|散射|连射|暴击|暴伤|攻速|吸血|护盾|冷却|回响|分裂|反弹|燃烧|冰缓|感电|中毒|破甲|斩杀|伤害|射程|半径|倍率|充能)/.test(stripped);
            if (clauses.length > 0 && stripped.length < 10 && !hasStandaloneStat) {
                clauses[clauses.length - 1] = `${clauses[clauses.length - 1]} ${stripped}`;
            } else {
                clauses.push(stripped);
            }
        }
    }
    // 只有分组标题、没有正文的尾巴也要保留为独立条目
    if (pendingHeading.trim()) clauses.push(pendingHeading.trim());
    return clauses.length > 0 ? clauses : [cleaned];
}

/**
 * 生成真理之书详情区格式化 HTML：
 * - 超凡词条（含 transcendentCard）：顶部仅展示 1 行高浓缩导语（详细分阶已在下方 1/2/3 卡呈现）
 * - 常规词条（Boss / 词缀 / 属性 / 技能 / 核心机制）：渲染带序号列表 <ol class="tb-rule-list">，数值全部按伤害类型着色
 */
export function formatTruthBookRulesHtml(entry) {
    if (!entry) return '';
    const tone = resolveEntryDefaultTone(entry);
    const raw = entry.content || entry.desc || '';

    if (entry.transcendentCard) {
        const clauses = splitRuleClauses(raw);
        const lead = entry.shortLead || clauses[0] || raw;
        return `<div class="tb-lead-summary">${highlightDamageNumbersHtml(lead, tone)}</div>`;
    }

    const clauses = splitRuleClauses(raw);
    const itemsHtml = clauses
        .map((clause, idx) => (
            `<li class="tb-rule-item">`
            + `<span class="tb-rule-idx">${idx + 1}</span>`
            + `<span class="tb-rule-text">${highlightDamageNumbersHtml(clause, tone)}</span>`
            + `</li>`
        ))
        .join('');
    return `<ol class="tb-rule-list">${itemsHtml}</ol>`;
}

export function ensureTruthFormatterStyles() {
    if (typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') return;
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .tb-lead-summary {
            padding: 7px 10px;
            background: rgba(16, 22, 36, 0.92);
            border-left: 3px solid #d4a644;
            color: #e2e8f0;
            font-size: 12px;
            line-height: 1.55;
            margin-bottom: 4px;
        }
        .tb-rule-list {
            list-style: none !important;
            margin: 0 !important;
            padding: 0 !important;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .tb-rule-item {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            padding: 6px 8px;
            background: rgba(15, 22, 36, 0.88);
            border: 1px solid #263144;
        }
        .tb-rule-idx {
            flex: 0 0 18px;
            height: 18px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            margin-top: 1px;
            background: #2b210d;
            border: 1px solid #a6823c;
            color: #fde68a;
            font-size: 10.5px;
            font-weight: 900;
            line-height: 1;
            font-variant-numeric: tabular-nums;
        }
        .tb-rule-text {
            flex: 1 1 auto;
            min-width: 0;
            color: #e2e8f0;
            font-size: 12px;
            line-height: 1.55;
            word-break: break-word;
        }
        .tb-num {
            display: inline;
            font-weight: 900;
            font-variant-numeric: tabular-nums;
            padding: 0 3px;
            background: rgba(7, 10, 18, 0.72);
            border-bottom: 1.5px solid currentColor;
        }
        .tb-num.is-pyro { color: ${COLOR_BY_DAMAGE_TYPE.pyro}; }
        .tb-num.is-cryo { color: ${COLOR_BY_DAMAGE_TYPE.cryo}; }
        .tb-num.is-lightning { color: ${COLOR_BY_DAMAGE_TYPE.lightning}; }
        .tb-num.is-venom { color: ${COLOR_BY_DAMAGE_TYPE.venom}; }
        .tb-num.is-wind { color: ${COLOR_BY_DAMAGE_TYPE.wind}; }
        .tb-num.is-pierce { color: ${COLOR_BY_DAMAGE_TYPE.pierce}; }
        .tb-num.is-bounce { color: ${COLOR_BY_DAMAGE_TYPE.bounce}; }
        .tb-num.is-scatter { color: ${COLOR_BY_DAMAGE_TYPE.scatter}; }
        .tb-num.is-laser { color: ${COLOR_BY_DAMAGE_TYPE.laser}; }
        .tb-num.is-shield { color: ${COLOR_BY_DAMAGE_TYPE.shield}; }
        .tb-num.is-danger { color: ${COLOR_BY_DAMAGE_TYPE.danger}; }
        .tb-num.is-gold { color: ${COLOR_BY_DAMAGE_TYPE.gold}; }

        /* 演示舞台顶部多效果轮播切换条 */
        .truth-demo-step-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: center;
            gap: 4px;
            flex: 1 1 auto;
            min-width: 0;
        }
        .truth-demo-step-bar.hidden {
            display: none !important;
        }
        .truth-demo-step-btn,
        html.art-pixel.px-kit-ready #phase-truth-book .truth-demo-step-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            min-height: 24px !important;
            padding: 2px 7px !important;
            border: 1.5px solid #475569 !important;
            border-image: none !important;
            background: rgba(12, 16, 28, 0.92) !important;
            color: #cbd5e1 !important;
            font-size: 10px !important;
            font-weight: 800;
            line-height: 1.25 !important;
            white-space: nowrap;
            cursor: pointer;
            text-shadow: none !important;
        }
        .truth-demo-step-btn.is-active,
        html.art-pixel.px-kit-ready #phase-truth-book .truth-demo-step-btn.is-active:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            border-color: #f4c856 !important;
            background: #2f2209 !important;
            color: #fef3c7 !important;
        }
    `;
    document.head.appendChild(style);
}
