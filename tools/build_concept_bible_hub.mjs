#!/usr/bin/env node
/**
 * tools/build_concept_bible_hub.mjs
 * ---------------------------------------------------------------------------
 * 回响炼金师 · 世界观与视觉概念总手册 —— 格式化、零 404 的可交互总览站
 *
 * 目标（对齐 `00_*` §3.6 AC-17）：
 *   ① 全部图片走统一路径解析器，三入口（file://、无尾斜杠、有尾斜杠）均 0 破图 0 404
 *   ② 9 卷 Markdown 全部编译为结构化 HTML（GFM 表格、标题层级、引用、列表、
 *      行内代码、代码块、加粗/删除线），页面内 **0 个 .md 链接**
 *   ③ 四大图集：bp01–bp07 / st01–st05（含一键压测工具条）/ p01–p08（L⇄H 滑动对照）/ v3_01–v3_09（V3 升级与四态）
 *   ④ 暗黑实用主义炼金视觉：零 border-radius、零模糊外发光、390 px 零横向溢出
 *   ⑤ 构建自检：EXIT=0、0 .md 链接、图片数与 plates/ 完全对应
 *
 * 用法： node tools/build_concept_bible_hub.mjs [--check]
 * 输出： docs/design/concept_bible/index.html
 * ---------------------------------------------------------------------------
 */

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DIR = join(ROOT, 'docs', 'design', 'concept_bible');
const OUT = join(DIR, 'index.html');
const PLATES_DIR = join(DIR, 'plates');

/* ==========================================================================
   0. 卷与图版清单
   ========================================================================== */

const VOLS = [
  { key: 'v00', file: '00_expert_methodology_and_ac_charter.md', no: '00', group: 'canon',
    short: '宪章', title: '专家方法论与验收宪章', sub: 'METHODOLOGY & ACCEPTANCE CHARTER' },
  { key: 'v01', file: '01_culture_history_and_tech_tiers.md', no: '01', group: 'archive',
    short: '文化层级', title: '文化、历史与科技层级', sub: 'CULTURE · HISTORY · TECH TIERS' },
  { key: 'v02', file: '02_three_tier_devices_and_characters.md', no: '02', group: 'archive',
    short: '装置角色', title: '装置结构与人物设定', sub: 'THREE-TIER DEVICES & CAST' },
  { key: 'v03', file: '03_marbles_scenes_ui_and_prompts.md', no: '03', group: 'archive',
    short: '弹珠生图', title: '弹珠画风与生图规约', sub: 'MARBLES · SCENES · PROMPTS' },
  { key: 'v04', file: '04_engineering_principles_and_hybrid_devices.md', no: '04', group: 'canon',
    short: '工程原理', title: '60 分工程原理与混装装置', sub: 'ENGINEERING PRINCIPLES' },
  { key: 'v05', file: '05_society_ecology_daily_life_and_characters.md', no: '05', group: 'canon',
    short: '社会生态', title: '社会生态与人物生活志', sub: 'SOCIETY · ECOLOGY · DAILY LIFE' },
  { key: 'v06', file: '06_redteam_adversarial_audit.md', no: '06', group: 'canon',
    short: '红队终审', title: '红队对抗审查与终审签字', sub: 'RED-TEAM AUDIT & SIGN-OFF' },
  { key: 'v07', file: '07_unified_art_direction_and_readability_stress_test.md', no: '07', group: 'canon',
    short: '统一画风', title: '统一画风与可读性压测', sub: 'ART DIRECTION & READABILITY' },
  { key: 'v08', file: '08_world_entities_upgrades_and_lifecycle_atlas.md', no: '08', group: 'canon',
    short: '全谱系与四态', title: '全谱系升级与设施四态', sub: 'ENTITIES · UPGRADES · 4-STATE LIFECYCLE' },
];

const PLATES = {
  // ---- 图集 A：工程原理与拆解蓝图（无画风） ----
  'bp01_fractionator_cutaway.jpg': {
    t: '便携黑箱分馏仪（9.5 kg）', d: '远征车尾便携黑箱 · 内部不可拆微晶/声学共振核心封入硬木与铸铁箍，外部仅留同轴手摇曲柄、熏黑窄缝视窗与黄金直通管（全机零齿轮，严禁玩法抽象直译祛媚）',
    g: 'A', tag: 'BP 01' },
  'bp02_furnace_cutaway.jpg': {
    t: '便携黑箱坩埚蒸馏器（14.0 kg）', d: '远征车尾便携黑箱 · 28 mm 耐火黏土隔热垫 + 铁灰盘 + 闭合铁盖坩埚（仅缝露暗橙火）+ 斜出排烟管，下接密封铜瓷共振分配底座（严禁裸露 Plinko 钉盘祛媚）',
    g: 'A', tag: 'BP 02' },
  'bp03_anvil_and_pinboard_blueprint.jpg': {
    t: '便携台面角砧与密封石板（12.3 kg）', d: '远征车尾便携黑箱 · 单角铁墩硬木座 + 4 只方牙 C 形夹 + 母模中央 Ø8 mm 钢制传力销（1.36 GPa），右配折叠黑色微晶共振石板（严禁玩法抽象直译祛媚）',
    g: 'A', tag: 'BP 03' },
  'bp04_launcher_cutaway.jpg': {
    t: '发射器剖面', d: '膛口 / 打火器 / 弹仓 / 上弦棘轮，能量路径与机械路径分离',
    g: 'A', tag: 'BP 04' },
  'bp05_everyday_crystal_items_sheet.jpg': {
    t: '日用晶石器物表', d: '灯、量杯、药碾、暖手匣——晶石在日常用品里的九种用法',
    g: 'A', tag: 'BP 05' },
  'bp06_character_4layer_costume_breakdown.jpg': {
    t: '角色四层服装分解', d: '内衣 / 工装 / 防护 / 身份件，四层各自有磨损逻辑',
    g: 'A', tag: 'BP 06' },
  'bp07_settlement_ecology_cross_section.jpg': {
    t: '聚落生态剖面', d: '水从哪来、柴从哪来、灰往哪去——一个边镇的物质循环断面',
    g: 'A', tag: 'BP 07' },

  // ---- 图集 B：统一画风与玩法可读性压测 ----
  'st01_roundtable_unified_benchmark.jpg': {
    t: '远征车尾黑箱基准（v4）', d: '工坊帧 · 蜡帆布车棚手推车尾工作台 + 三件黑箱密封核心便携仪器 + 敞开雨夜与未点亮双股音叉塔（严禁城堡石拱与玩法抽象直译祛媚）',
    g: 'B', tag: 'ST 01' },
  'st02_combat_readability_stresstest.jpg': {
    t: '竖屏战斗可读性压测', d: '战斗帧 · 三体 + 四个空心元素环 + 5 颗弹珠 + 卡尺血条（v2）',
    g: 'B', tag: 'ST 02' },
  'st03_settlement_architecture_benchmark.jpg': {
    t: '外环聚落街道', d: '外景图 · 天光楔承担最亮块，建筑靠剪影读',
    g: 'B', tag: 'ST 03' },
  'st04_ui_controls_and_vfx_states.jpg': {
    t: 'UI 控件与特效状态', d: 'UI 规格板 · 按钮四态 / 卡尺量表 / 羊皮纸 / G1–G5 珠',
    g: 'B', tag: 'ST 04' },
  'st05_readability_stresstest_proof.jpg': {
    t: '可读性压测实证拼图', d: 'PIL 实测 4 行 × 4 列：原图 / 灰阶 / 20% 低亮 / 10% 缩略',
    g: 'B', tag: 'ST 05' },

  // ---- 图集 C：L/H 对照与 V1 归档 ----
  'p01_home_island.jpg': { t: '首页全景', d: '孤岛地质断面 + 晶石高塔 + 本地风车与锻炉烟囱', g: 'C', tag: 'P 01' },
  'p02_selection1_case.jpg': { t: '筛选 1 · 开局遗物匣', d: '本地工匠木案 + 铜扣考古盒 + 三枚实体弹珠', g: 'C', tag: 'P 02' },
  'p03_workbench_local_l.jpg': { t: '三仪殿 · L 档纯本地自造', d: '手工吹制绿玻璃 + 脚踏皮风箱 + 粗锻铁砧', g: 'C', tag: 'P 03' },
  'p04_workbench_relic_h.jpg': { t: '三仪殿 · H 档旧时代遗物', d: '同一套装置在晶冕纪的原始形态', g: 'C', tag: 'P 04' },
  'p05_vesper_merchant.jpg': { t: '神秘行商 · 维斯帕', d: '磨损粗麻斗篷 + 黄铜防尘护目镜 + 晶石采样管背架', g: 'C', tag: 'P 05' },
  'p06_caspar_artisan.jpg': { t: '老工匠 · 卡斯帕', d: '锻铁皮围裙 + 火星暖光 + 沉稳老匠', g: 'C', tag: 'P 06' },
  'p07_marbles_5tier_materials.jpg': { t: '弹珠五档封装材质板', d: '本地粗铁箍 → 黄铜铆环 → 旧时代压电晶核', g: 'C', tag: 'P 07' },
  'p08_ui_physical_artefacts.jpg': { t: 'UI 实体控件板', d: '锻铜按钮 / 做旧羊皮纸 / 黄铜进度条 / 石刻铭牌', g: 'C', tag: 'P 08' },

  // ---- 图集 D：V3 升级谱系、全生物聚落与晶冕纪四态生命周期（9 张） ----
  'v3_01_devices_lmh_upgrade_tiers.jpg': {
    t: '便携三仪黑箱升级 L / M / H',
    d: 'BP-01 分馏箱（9.5→11.8→13.5 kg）/ BP-02M 坩埚蒸馏器（14.0→16.2→18.5 kg）/ BP-03M 台面角砧与共振板（12.3→14.2→15.8 kg），全三档严守 P-7 黑箱封装',
    g: 'D', tag: 'V3 01' },
  'v3_02_launcher_lmh_and_folding.jpg': {
    t: '发射器 L / M / H 与折叠驮运',
    d: 'L 档木框折叠弩轨（58 kg）→ M 档铸铁滑架+双液压缸+380 Hz 音叉（66–70 kg）→ H 档暗色瓷金电磁晶轨+喇叭膛口（78–82 kg），行军折叠态 vs 架设展开态，绝不可手持',
    g: 'D', tag: 'V3 02' },
  'v3_03_vesper_merchant_caravan_tiers.jpg': {
    t: '神秘行商维斯帕升级 L / M / H',
    d: 'L 步行木背架+火漆采样管+裂纹护目镜 → M 两轮篷车铅铜防震抽屉+天平（110–160 kg）→ H 四轮锻铁裙甲遗物货车+18 mm 钛瓷防泄保险舱+黄铜刺刀锁（280–420 kg）',
    g: 'D', tag: 'V3 03' },
  'v3_04_enemies_and_nonhuman_symbionts.jpg': {
    t: '敌人与硅-碳共生异种四谱系',
    d: '① 活性 Alpha 矿簇畸变体 → ② ring_beta 硅-碳共生异种（哑光灰甲壳+微光颌冠，零奇幻套路）→ ③ 城邦魔石人（蜂窝晶砖+法拉第护领）→ ④ ring_core 素雅白瓷守卫',
    g: 'D', tag: 'V3 04' },
  'v3_05_runes_tiers_and_alchemy_board.jpg': {
    t: '符文微电路 T0–T4+超锻爆胚与九位主板',
    d: 'T0 粗切晶片 → T1/T2 黑曜石-铜芯片 → T3 铜丝多层 → T4 瓷金原厂核 → 超锻爆胚（放射裂纹与灰白粉渣），底部 3×3 页岩主板配骨楔铜桥与悬浊琉璃药瓶',
    g: 'D', tag: 'V3 05' },
  'v3_06_settlements_tribe_town_city.jpg': {
    t: '三级聚落建筑谱系（部落 / 边镇 / 城邦）',
    d: 'ring_beta 峡谷半地穴部落（T3 零明火）vs ring_outer 184 人外围边镇（夯土砖基+高架明渠）vs 避开裂隙选址的 1,450 人厚 Beta 砖墙孤立城邦（警钟塔+投石机，100% 零火器）',
    g: 'D', tag: 'V3 06' },
  'v3_07_crystal_era_tower_4states.jpg': {
    t: '音叉双股中继塔 · 四态全生命周期',
    d: '1. Factory-New（16 m 双叉原厂）→ 2. Worn（风蚀微渗）→ 3. Damaged（单臂斜断+惨白钙化）→ 4. Retrofitted（抱箍+木脚手架+悬挂铜钟报警哨塔）',
    g: 'D', tag: 'V3 07' },
  'v3_08_crystal_era_siphon_4states.jpg': {
    t: '地幔吸能井 · 四态全生命周期',
    d: 'Ø11.5 m 六角井台 6 叶瓣：1. Factory-New → 2. Worn（水垢滞涩）→ 3. Damaged（错位裂开长 collector 寄生晶簇）→ 4. Retrofitted（外圈砌砖防爆墙+木绞盘，主井未钻穿）',
    g: 'D', tag: 'V3 08' },
  'v3_09_crystal_era_sanctum_gate_4states.jpg': {
    t: '永恒核心精炼殿与权限门 · 四态',
    d: '1. Factory-New（无把手无缝六角白瓷门）→ 2. Worn（低照度钙化）→ 3. Damaged（外梁垮塌积沙而主门完好紧锁）→ 4. Retrofitted（门外加筑 T2 砖垛木龙门架与铜钟）',
    g: 'D', tag: 'V3 09' },
};

/* ==========================================================================
   1. JPEG 尺寸（自己读 SOF，不依赖任何库）
   ========================================================================== */

function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSOF) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

/* ==========================================================================
   2. Markdown → HTML（零依赖，够用且可预测）
   ========================================================================== */

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escAttr = (s) => esc(s).replace(/'/g, '&#39;');

const CJK = /[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/;
function joinSoft(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x = a[a.length - 1], y = b[0];
  if (CJK.test(x) || CJK.test(y)) return a + b;
  if (/[（「『【《]/.test(y) || /[，。、；：！？）》」』】]/.test(x)) return a + b;
  return a + ' ' + b;
}

function slugify(s) {
  return s.toLowerCase().replace(/[`*_~\[\]()（）]/g, '').replace(/[^\w\u4e00-\u9fff-]+/g, '-')
    .replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'sec';
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '', inCode = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (ch === '`') { inCode = !inCode; cur += ch; continue; }
    if (ch === '|' && !inCode) { cells.push(cur); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

const isTableSep = (line) => /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(line) && line.includes('-') && line.includes('|');

function inline(text, ctx) {
  let s = esc(String(text));
  const store = [];
  const PH = (i) => '\u0001' + i + '\u0002';

  // 1) 行内代码：先抽出，避免其中的 * _ [ ] 干扰后续规则
  s = s.replace(/(`+)([\s\S]*?)\1/g, (m, f, code) => {
    store.push('<code>' + code.replace(/^ +| +$/g, '') + '</code>');
    return PH(store.length - 1);
  });
  // 2) 转义字符：\* \_ \| … 一律按字面量处理（正典里 ΔL\* 的写法靠这条）
  s = s.replace(/\\([\\`*_{}\[\]()#+\-.!|~>&])/g, (m, ch) => {
    store.push(ch);
    return PH(store.length - 1);
  });
  // 3) 图片 / 4) 链接
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => {
    store.push(ctx.image(alt, src));
    return PH(store.length - 1);
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    store.push(ctx.link(label, url));
    return PH(store.length - 1);
  });
  // 5) 强调：此时串里已无代码/转义带来的 * ，可以用非贪婪匹配
  s = emph(s);
  // 6) 还原占位符
  s = s.replace(/\u0001(\d+)\u0002/g, (m, i) => store[+i]);
  return s.replace(/&lt;br\s*\/?&gt;/g, '<br>');
}

function emph(s) {
  s = s.replace(/\*\*([\s\S]+?)\*\*/g, (m, i) => '<strong>' + emph(i) + '</strong>');
  s = s.replace(/__([\s\S]+?)__/g, (m, i) => '<strong>' + emph(i) + '</strong>');
  s = s.replace(/~~([\s\S]+?)~~/g, (m, i) => '<del>' + emph(i) + '</del>');
  s = s.replace(/(^|[^*])\*([^*\n]+?)\*/g, (m, pre, i) => pre + '<em>' + emph(i) + '</em>');
  return s;
}

function makeCtx(vol, onPlate) {
  return {
    image(alt, src) {
      const f = src.split('/').pop();
      if (onPlate[f]) {
        const p = onPlate[f];
        return `<img class="inline-plate" data-plate="${escAttr(f)}" src="/docs/design/concept_bible/plates/${escAttr(f)}" width="${p.w}" height="${p.h}" alt="${escAttr(alt || p.t)}" loading="lazy" decoding="async" onerror="__plateErr(this)">`;
      }
      return `<span class="xref-off">[图：${alt || esc(f)}]</span>`;
    },
    link(label, url) {
      const base = url.split('/').pop().split('#')[0];
      const hit = VOLS.find((v) => v.file === base);
      if (hit) {
        return `<a class="xref" href="#tab-${hit.key}" data-goto="${hit.key}">${emph(label)}<span class="xref-no">卷 ${hit.no}</span></a>`;
      }
      if (url.endsWith('.md')) {
        return `<span class="xref-off" title="未收录于本站：${escAttr(base)}">${emph(label.replace(/\.md$/, ''))}</span>`;
      }
      if (url.startsWith('#')) return `<a class="anchor" href="${escAttr(url)}">${emph(label)}</a>`;
      return `<span class="xref-off">${emph(label)}</span>`;
    },
  };
}

function mdToHtml(md, vol, onPlate) {
  const ctx = makeCtx(vol, onPlate);
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const toc = [];
  let h2 = 0, h3 = 0, idN = 0;
  let title = null;
  const newId = () => `${vol.key}-h${++idN}`;

  const renderBlocks = (raw) => {
    const buf = [];
    let i = 0;
    let para = [];
    const flushPara = () => {
      if (!para.length) return;
      buf.push(`<p>${inline(para.reduce(joinSoft, ''), ctx)}</p>`);
      para = [];
    };
    while (i < raw.length) {
      const line = raw[i];

      if (/^\s*$/.test(line)) { flushPara(); i++; continue; }

      // fence
      const fm = /^\s*(```+|~~~+)\s*([\w-]*)\s*$/.exec(line);
      if (fm) {
        flushPara();
        const fence = fm[1][0].repeat(3);
        const lang = fm[2] || '';
        const body = [];
        i++;
        while (i < raw.length && !new RegExp('^\\s*' + fm[1][0] + '{3,}\\s*$').test(raw[i])) { body.push(raw[i]); i++; }
        i++;
        buf.push(`<pre class="code${lang ? ' lang-' + escAttr(lang) : ''}"><code>${esc(body.join('\n'))}</code></pre>`);
        continue;
      }

      // heading
      const hm = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (hm) {
        flushPara();
        const lvl = hm[1].length;
        const text = hm[2];
        if (lvl === 1) { if (!title) title = text; i++; continue; }
        const id = newId();
        const tag = lvl === 2 ? 'h2' : lvl === 3 ? 'h3' : 'h4';
        buf.push(`<${tag} id="${id}">${inline(text, ctx)}</${tag}>`);
        if (lvl === 2) { h2++; toc.push({ lvl: 2, id, text: text.replace(/[*`~]/g, ''), no: `${h2}` }); }
        else if (lvl === 3) { h3++; toc.push({ lvl: 3, id, text: text.replace(/[*`~]/g, ''), no: `${h2}.${h3}` }); }
        i++;
        continue;
      }

      // hr
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flushPara(); buf.push('<hr>'); i++; continue; }

      // table
      if (line.includes('|') && i + 1 < raw.length && isTableSep(raw[i + 1])) {
        flushPara();
        const head = splitRow(line);
        const aligns = splitRow(raw[i + 1]).map((c) => {
          const l = c.startsWith(':'), r = c.endsWith(':');
          return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
        });
        i += 2;
        const rows = [];
        while (i < raw.length && raw[i].includes('|') && !/^\s*$/.test(raw[i])) { rows.push(splitRow(raw[i])); i++; }
        const th = head.map((c, k) => `<th${aligns[k] ? ` class="ta-${aligns[k]}"` : ''}>${inline(c, ctx)}</th>`).join('');
        const tb = rows.map((r) => '<tr>' + head.map((_, k) => {
          const c = r[k] === undefined ? '' : r[k];
          return `<td${aligns[k] ? ` class="ta-${aligns[k]}"` : ''}>${inline(c, ctx)}</td>`;
        }).join('') + '</tr>').join('');
        buf.push(`<div class="tbl-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
        continue;
      }

      // blockquote
      if (/^\s*>/.test(line)) {
        flushPara();
        const q = [];
        while (i < raw.length && /^\s*>/.test(raw[i])) { q.push(raw[i].replace(/^\s*>\s?/, '')); i++; }
        buf.push('<blockquote>' + renderBlocks(q) + '</blockquote>');
        continue;
      }

      // list
      const lm = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
      if (lm) {
        flushPara();
        const ordered = /\d/.test(lm[2]);
        const items = [];
        while (i < raw.length) {
          const m2 = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(raw[i]);
          if (m2) { items.push({ indent: m2[1].replace(/\t/g, '  ').length, text: m2[3], ordered: /\d/.test(m2[2]) }); i++; continue; }
          if (/^\s*$/.test(raw[i])) {
            // 允许列表项之间空行，但下一行不是列表项就结束
            let j = i + 1;
            while (j < raw.length && /^\s*$/.test(raw[j])) j++;
            if (j < raw.length && /^(\s*)([-*+]|\d+[.)])\s+/.test(raw[j])) { i = j; continue; }
            break;
          }
          if (/^\s{2,}\S/.test(raw[i]) && items.length) { items[items.length - 1].text += '\n' + raw[i].trim(); i++; continue; }
          break;
        }
        // 依缩进建树（最多 3 层）
        const build = (arr, start, indent) => {
          const tag = arr[start].ordered ? 'ol' : 'ul';
          let html = `<${tag}>`, k = start;
          while (k < arr.length && arr[k].indent >= indent) {
            if (arr[k].indent > indent) {
              const sub = build(arr, k, arr[k].indent);
              html = html.replace(/<\/li>$/, sub.html + '</li>');
              k = sub.next;
              continue;
            }
            html += `<li>${inline(arr[k].text.replace(/\n/g, ' '), ctx)}</li>`;
            k++;
          }
          return { html: html + `</${tag}>`, next: k };
        };
        buf.push(build(items, 0, items[0].indent).html);
        continue;
      }

      para.push(line.replace(/^\s+/, ''));
      i++;
    }
    flushPara();
    return buf.join('\n');
  };

  const body = renderBlocks(lines);
  return { html: body, toc, title };
}

/* ==========================================================================
   3. 样式（与旧总览同一套 token；零圆角、零模糊外发光）
   ========================================================================== */

const CSS = String.raw`
:root{
  --stone-0:#06070e; --stone-1:#0b0d17; --stone-2:#141a2b; --stone-3:#1e2336;
  --stone-4:#2b3348; --stone-rim:#46536e;
  --iron-1:#12151e; --iron-2:#1b2029; --iron-3:#2a3140; --iron-4:#3d4657; --iron-5:#55617a;
  --walnut-1:#160e0b; --walnut-2:#241711; --walnut-3:#341f16; --walnut-4:#4e3122;
  --brass-0:#3a2611; --brass-1:#6e4f22; --brass-2:#9a7433; --brass-3:#c8a04a; --brass-gleam:#eed58c;
  --verdigris:#3f6b58;
  --parch-1:#efe0bd; --parch-2:#e8d9b5; --parch-3:#dcc79c; --parch-edge:#a98a5c;
  --ink:#2a1c10; --wax:#7a1f1c; --wax-hi:#b33a2e;
  --ember:#ff5c10; --ember-hi:#fff0a8; --elixir:#28c948;
  --text:#e6edf7; --text-dim:#9fadc0; --text-brass:#fbe7b8;
  --font-display:"Cinzel","Noto Serif SC","Source Han Serif SC","Songti SC",serif;
  --font-ui:"Noto Sans SC","Microsoft YaHei",system-ui,sans-serif;
  --font-num:"Consolas","SFMono-Regular",ui-monospace,monospace;
  --maxw:1240px;
}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;}
html{-webkit-text-size-adjust:100%;}
body{
  background:var(--stone-0);color:var(--text);font-family:var(--font-ui);
  font-size:15px;line-height:1.68;
  background-image:linear-gradient(180deg,#0a0c14 0%,#06070e 38%,#05060b 100%);
  background-attachment:fixed;
}
body::before{
  content:"";position:fixed;inset:0;pointer-events:none;z-index:0;
  background-image:
    repeating-linear-gradient(90deg,rgba(0,0,0,.34) 0 1px,transparent 1px 118px),
    repeating-linear-gradient(0deg,rgba(255,255,255,.014) 0 1px,transparent 1px 68px);
  opacity:.9;
}
img{display:block;max-width:100%;}
a{color:var(--brass-gleam);text-decoration:none;}
a:hover{color:#fff2c4;}

/* ---------- 顶栏 ---------- */
.bar{position:sticky;top:0;z-index:60;background:linear-gradient(180deg,#20262f 0%,#12161d 46%,#0c1015 100%);
  border-bottom:2px solid var(--brass-1);box-shadow:0 2px 0 #050302,0 4px 0 #050302;}
.bar-inner{max-width:var(--maxw);margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;}
.brand{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 260px;}
.seal{width:32px;height:32px;flex:0 0 32px;
  clip-path:polygon(50% 0,86% 12%,100% 50%,86% 88%,50% 100%,14% 88%,0 50%,14% 12%);
  background:linear-gradient(180deg,var(--brass-3) 0%,var(--brass-2) 52%,var(--brass-1) 100%);
  box-shadow:inset 0 1px 0 var(--brass-gleam),inset 0 -1px 0 #2b1a06;position:relative;}
.seal::after{content:"";position:absolute;inset:8px;
  clip-path:polygon(50% 0,86% 12%,100% 50%,86% 88%,50% 100%,14% 88%,0 50%,14% 12%);background:#2b1a06;}
.brand h1{margin:0;font-family:var(--font-display);font-size:15px;letter-spacing:.05em;color:var(--text-brass);
  text-shadow:0 1px 0 #2b1a06,0 -1px 0 #ffe9a8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.brand small{display:block;font-size:10px;color:var(--text-dim);letter-spacing:.13em;}

/* ---------- 卷页签 ---------- */
.anchor{display:block;height:0;overflow:hidden;line-height:0;}
.tabs{display:flex;gap:6px;overflow-x:auto;padding:2px 0 4px;flex:1 1 100%;scrollbar-width:thin;}
.tab{font-family:var(--font-ui);font-size:12px;letter-spacing:.03em;cursor:pointer;white-space:nowrap;
  padding:7px 10px;color:var(--text-brass);background:linear-gradient(180deg,#242c37 0%,#151b24 100%);
  border:2px solid var(--brass-1);box-shadow:inset 0 1px 0 rgba(238,213,140,.22),0 2px 0 #050302;}
.tab .no{font-family:var(--font-num);font-size:10px;color:var(--brass-2);margin-right:5px;}
.tab[aria-selected="true"]{border-color:var(--brass-3);background:linear-gradient(180deg,#3a2611 0%,#241708 100%);color:#fff2c4;}
.tab[data-group="archive"]{opacity:.82;}
.tab:hover{border-color:var(--brass-2);}

/* ---------- 检索 ---------- */
.searchwrap{display:flex;align-items:center;gap:6px;flex:0 0 auto;}
.searchwrap input{font-family:var(--font-ui);font-size:12px;padding:6px 8px;width:170px;color:var(--text);
  background:#0a0d13;border:2px solid var(--stone-4);box-shadow:inset 0 2px 0 #050302;outline:none;}
.searchwrap input:focus{border-color:var(--brass-1);}
.searchwrap button{font-family:var(--font-num);font-size:11px;cursor:pointer;padding:6px 7px;color:var(--brass-3);
  background:linear-gradient(180deg,#1c232e,#10151d);border:2px solid var(--stone-4);}
.searchwrap button:hover{border-color:var(--brass-2);}
#hitCount{font-family:var(--font-num);font-size:11px;color:var(--text-dim);min-width:52px;text-align:right;}
::highlight(kw){background:var(--brass-3);color:#1a1208;}

/* ---------- 布局 ---------- */
.hub{position:relative;z-index:1;max-width:var(--maxw);margin:0 auto;padding:18px 16px 72px;
  display:grid;grid-template-columns:236px minmax(0,1fr);gap:22px;align-items:start;}
.toc-side{position:sticky;top:96px;max-height:calc(100vh - 120px);overflow:auto;
  border:2px solid var(--iron-4);background:linear-gradient(180deg,#12161f,#0a0d13);padding:12px 10px;}
.toc-side h4{margin:0 0 8px;font-family:var(--font-num);font-size:10px;letter-spacing:.16em;color:var(--brass-2);}
.toc-side a{display:block;font-size:12px;line-height:1.42;color:var(--text-dim);padding:4px 6px;border-left:2px solid transparent;}
.toc-side a.lvl3{padding-left:16px;font-size:11.5px;}
.toc-side a:hover{color:var(--text-brass);background:#12161f;border-left-color:var(--brass-1);}
.toc-side a.hit{color:#fff2c4;border-left-color:var(--brass-3);}
.toc-side .n{font-family:var(--font-num);font-size:10px;color:var(--brass-2);margin-right:5px;}
main.reader{min-width:0;}
.vol[hidden]{display:none;}

/* ---------- 卷头 ---------- */
.vol-head{border:2px solid var(--iron-4);border-bottom:none;background:linear-gradient(180deg,#171d28,#0c1016);
  padding:14px 16px;margin-bottom:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.05);}
.vol-head .kicker{font-family:var(--font-num);font-size:10px;letter-spacing:.2em;color:var(--brass-2);}
.vol-head h2{margin:4px 0 2px;font-family:var(--font-display);font-size:20px;color:var(--text-brass);
  text-shadow:0 1px 0 #2b1a06,0 -1px 0 #ffe9a8;}
.vol-head .sub{font-size:10.5px;letter-spacing:.14em;color:var(--text-dim);font-family:var(--font-num);}
.vol-head .stat{margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;}
.chip{font-family:var(--font-num);font-size:10px;letter-spacing:.06em;padding:2px 6px;color:#f5d98b;
  background:#1a1208;border:1px solid var(--brass-0);}
.vol-scroll{border:2px solid var(--iron-4);background:#0a0d13;padding:16px 18px 26px;}

/* ---------- Markdown 排版 ---------- */
.md{font-size:14.5px;line-height:1.72;overflow-wrap:anywhere;}
.md h2{margin:34px 0 12px;font-family:var(--font-display);font-size:18px;color:var(--text-brass);
  padding-bottom:6px;border-bottom:2px solid var(--brass-0);text-shadow:0 1px 0 #2b1a06;}
.md h2:first-child{margin-top:6px;}
.md h3{margin:24px 0 8px;font-size:15.5px;color:#f0d9a4;letter-spacing:.02em;}
.md h4{margin:18px 0 6px;font-size:14px;color:#dcc79c;}
.md p{margin:9px 0;}
.md ul,.md ol{margin:8px 0 12px;padding-left:22px;}
.md li{margin:3px 0;}
.md li>ul,.md li>ol{margin:3px 0 3px;}
.md strong{color:#fff6dc;}
.md em{color:#ffe9a8;font-style:normal;border-bottom:1px dashed var(--brass-1);}
.md del{color:#8d99ab;}
.md code{font-family:var(--font-num);font-size:12.5px;padding:1px 4px;background:#12161f;
  border:1px solid #232b38;color:#ffdf9e;}
.md pre.code{margin:12px 0;padding:12px 14px;background:#080b11;border:2px solid var(--iron-4);
  box-shadow:inset 0 0 0 1px #05070b;overflow-x:auto;}
.md pre.code code{background:none;border:0;padding:0;font-size:12.5px;color:#c7d3e3;line-height:1.6;white-space:pre;}
.md blockquote{margin:12px 0;padding:8px 14px;background:#101520;border-left:3px solid var(--brass-1);
  color:#cfd8e6;}
.md blockquote p{margin:5px 0;}
.md hr{border:0;border-top:2px solid var(--iron-3);margin:22px 0;}
.md a.xref{color:#ffe9a8;border-bottom:1px solid var(--brass-1);}
.md a.xref .xref-no{font-family:var(--font-num);font-size:10px;color:var(--brass-2);margin-left:5px;
  border:1px solid var(--brass-0);padding:0 3px;}
.md .xref-off{color:#a9b6c8;border-bottom:1px dotted #46536e;}

/* 表格：一律套横向滚动壳，390 px 不撑破页面 */
.tbl-wrap{margin:12px 0;overflow-x:auto;border:2px solid var(--iron-4);background:#080b11;
  box-shadow:0 3px 0 #050302;max-width:100%;}
.tbl-wrap table{border-collapse:collapse;width:100%;min-width:520px;font-size:12.8px;}
.tbl-wrap th,.tbl-wrap td{border:1px solid #232b38;padding:6px 9px;vertical-align:top;text-align:left;}
.tbl-wrap thead th{background:linear-gradient(180deg,#1b2431,#121821);color:#f7e3b4;font-weight:600;
  position:sticky;top:0;white-space:nowrap;}
.tbl-wrap tbody tr:nth-child(even){background:#0c1018;}
.tbl-wrap tbody tr:hover{background:#111826;}
.tbl-wrap .ta-center{text-align:center;}
.tbl-wrap .ta-right{text-align:right;}
.tbl-wrap code{white-space:nowrap;}
.inline-plate{margin:10px 0;border:2px solid var(--iron-4);}

/* ---------- 图集 ---------- */
.plate-title{margin:30px 0 12px;display:flex;align-items:center;gap:12px;}
.plate-title .chain{width:14px;height:24px;flex:0 0 14px;
  background:repeating-linear-gradient(180deg,var(--iron-4) 0 4px,var(--iron-2) 4px 7px);
  box-shadow:inset 1px 0 0 var(--iron-5),inset -1px 0 0 #050609;}
.plate-title h2{margin:0;font-family:var(--font-display);font-size:17px;color:var(--text-brass);
  text-shadow:0 1px 0 #2b1a06,0 -1px 0 #ffe9a8;}
.plate-title .idx{font-family:var(--font-num);font-size:10px;letter-spacing:.16em;color:var(--brass-2);
  padding:2px 7px;border:2px solid var(--brass-0);background:#1a1208;}
.lede{font-size:13px;color:#c3cddc;margin:0 0 14px;max-width:78ch;}
.gallery{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));}
.card{border:2px solid var(--iron-4);background:linear-gradient(180deg,#12161f,#0a0d13);box-shadow:0 3px 0 #050302;}
.shot{position:relative;display:block;width:100%;padding:0;border:0;background:#06070e;cursor:zoom-in;line-height:0;}
.shot img{width:100%;height:auto;}
.shot .zoom{position:absolute;right:6px;top:6px;font-family:var(--font-num);font-size:10px;letter-spacing:.1em;
  padding:2px 6px;background:#0b0d17;border:1px solid var(--brass-1);color:var(--brass-3);line-height:1.5;}
.card .cap{padding:9px 11px 12px;}
.card .cap .tag{font-family:var(--font-num);font-size:10px;letter-spacing:.14em;color:var(--brass-2);}
.card .cap h3{margin:3px 0 4px;font-size:13.5px;color:var(--text-brass);}
.card .cap p{margin:0;font-size:11.5px;color:var(--text-dim);line-height:1.5;}

/* 压测工具条 */
.vfx-bar{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px;align-items:center;}
.vfx-bar .lab{font-family:var(--font-num);font-size:10px;letter-spacing:.14em;color:var(--brass-2);margin-right:4px;}
.vfx-btn{font-family:var(--font-ui);font-size:12px;cursor:pointer;padding:6px 10px;color:var(--text-brass);
  background:linear-gradient(180deg,#242c37,#151b24);border:2px solid var(--brass-1);box-shadow:0 2px 0 #050302;}
.vfx-btn[aria-pressed="true"]{border-color:var(--brass-3);background:linear-gradient(180deg,#3a2611,#241708);color:#fff2c4;}
.vfx-stage{border:2px solid var(--iron-4);background:#06070e;padding:8px;box-shadow:inset 0 0 0 1px #05070b;}
.vfx-stage .shot{cursor:zoom-in;}
.vfx-stage[data-vfx="gray"] img{filter:grayscale(1);}
.vfx-stage[data-vfx="dim"] img{filter:brightness(.25) contrast(1.05);}
.vfx-stage[data-vfx="thumb"] img{width:10%;image-rendering:pixelated;margin:0 auto;}
.vfx-stage[data-vfx="thumb"]{padding:26px 8px;background:#0a0d13;}
.thumbs{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;}
.thumbs button{padding:0;border:2px solid var(--stone-4);background:#06070e;cursor:pointer;width:74px;}
.thumbs button[aria-pressed="true"]{border-color:var(--brass-3);}
.thumbs img{width:100%;height:auto;}

/* L⇄H 滑动对照 */
.cmp-wrap{background:linear-gradient(180deg,#151a23,#0d1118);border:2px solid var(--iron-4);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 4px 0 #050302;padding:12px;}
.cmp-stage{position:relative;width:100%;aspect-ratio:1376/768;background:#06070e;border:2px solid #05060b;
  box-shadow:inset 0 0 0 1px #2b3348;touch-action:pan-y;cursor:ew-resize;overflow:hidden;}
.cmp-stage img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;-webkit-user-drag:none;user-select:none;}
.cmp-divider{position:absolute;top:0;bottom:0;left:var(--x,50%);width:2px;
  background:linear-gradient(180deg,var(--brass-gleam),var(--brass-2) 46%,var(--brass-0));
  box-shadow:1px 0 0 #050302;pointer-events:none;}
.cmp-knob{position:absolute;top:50%;left:var(--x,50%);width:36px;height:36px;transform:translate(-50%,-50%);
  clip-path:polygon(50% 0,86% 12%,100% 50%,86% 88%,50% 100%,14% 88%,0 50%,14% 12%);
  background:linear-gradient(180deg,var(--brass-3),var(--brass-1));box-shadow:inset 0 1px 0 var(--brass-gleam);}
.cmp-knob::after{content:"";position:absolute;inset:13px;background:#2b1a06;
  clip-path:polygon(50% 0,86% 12%,100% 50%,86% 88%,50% 100%,14% 88%,0 50%,14% 12%);}
.cmp-slider{margin:12px 0 2px;width:100%;accent-color:var(--brass-3);}
.cmp-tag{position:absolute;top:8px;font-family:var(--font-num);font-size:10px;letter-spacing:.1em;
  padding:2px 6px;background:#0b0d17;border:1px solid var(--brass-1);color:var(--brass-3);}
.cmp-tag.l{left:8px;} .cmp-tag.r{right:8px;}

/* ---------- Lightbox ---------- */
.lb{position:fixed;inset:0;z-index:200;display:none;background:rgba(4,5,9,.96);padding:18px;}
.lb[data-open="1"]{display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;}
.lb img{max-width:min(1400px,96vw);max-height:82vh;width:auto;height:auto;border:2px solid var(--brass-1);
  box-shadow:0 6px 0 #050302;background:#06070e;}
.lb-bar{display:flex;gap:10px;width:100%;max-width:min(1200px,96vw);align-items:center;}
.lb-bar .sp{flex:1;}
.lb-bar .t{font-family:var(--font-num);font-size:11px;color:var(--brass-3);letter-spacing:.1em;}
.lb-bar button{font-family:var(--font-ui);font-size:12px;cursor:pointer;padding:6px 10px;color:var(--text-brass);
  background:linear-gradient(180deg,#242c37,#151b24);border:2px solid var(--brass-1);}

footer{position:relative;z-index:1;max-width:var(--maxw);margin:0 auto;padding:0 16px 40px;color:#6d7889;
  font-family:var(--font-num);font-size:10.5px;letter-spacing:.08em;}

@media (max-width:960px){
  .hub{grid-template-columns:minmax(0,1fr);}
  .toc-side{position:static;max-height:200px;order:-1;}
}
@media (max-width:560px){
  .brand h1{font-size:13px;}
  .searchwrap input{width:128px;}
  .vol-scroll{padding:12px 11px 20px;}
  .md{font-size:14px;}
  .md h2{font-size:16.5px;}
  .plate-title h2{font-size:15px;}
}
`;

/* ==========================================================================
   4. 页面组装
   ========================================================================== */

function plateList() {
  return readdirSync(PLATES_DIR).filter((f) => f.toLowerCase().endsWith('.jpg')).sort();
}

function buildCheck() {
  const problems = [];
  const files = plateList();
  for (const f of files) if (!PLATES[f]) problems.push(`plates/${f} 未在清单里登记标题`);
  for (const f of Object.keys(PLATES)) if (!files.includes(f)) problems.push(`清单登记了不存在的图：${f}`);
  for (const v of VOLS) if (!existsSync(join(DIR, v.file))) problems.push(`缺卷：${v.file}`);
  return problems;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const problems = buildCheck();
  if (problems.length) {
    console.error('构建前置检查失败：');
    for (const p of problems) console.error('  - ' + p);
    return 1;
  }

  const files = plateList();
  const meta = {};
  for (const f of files) {
    const buf = readFileSync(join(PLATES_DIR, f));
    const size = jpegSize(buf) || { w: 0, h: 0 };
    meta[f] = { ...PLATES[f], w: size.w, h: size.h, bytes: buf.length };
  }

  // ---- 编译 9 卷 ----
  let totalTables = 0, totalHeadings = 0;
  const compiled = [];
  for (const vol of VOLS) {
    const md = readFileSync(join(DIR, vol.file), 'utf8');
    const r = mdToHtml(md, vol, meta);
    totalTables += (r.html.match(/<table>/g) || []).length;
    totalHeadings += r.toc.length;
    compiled.push({ vol, ...r, mdBytes: Buffer.byteLength(md) });
  }

  const tabHtml = (v) =>
    `<button class="tab" role="tab" id="tabbtn-${v.key}" data-goto="${v.key}" data-group="${v.group}" aria-selected="false" aria-controls="pane-${v.key}">` +
    `<span class="no">${v.no}</span>${esc(v.short)}</button>`;

  const panesHtml = compiled.map(({ vol, html, toc, mdBytes }) => {
    const tocHtml = toc.map((t) =>
      `<a class="lvl${t.lvl}" href="#${t.id}" data-toc="${t.id}"><span class="n">${t.no}</span>${esc(t.text)}</a>`).join('\n');
    return `<section class="vol" id="pane-${vol.key}" data-vol="${vol.key}" hidden>
  <div class="vol-head">
    <div class="kicker">VOL ${vol.no} · ${vol.group === 'canon' ? 'V2 正典' : 'V1 归档'}</div>
    <h2>${esc(vol.title)}</h2>
    <div class="sub">${esc(vol.sub)}</div>
    <div class="stat">
      <span class="chip">${(mdBytes / 1024).toFixed(0)} KB 源文</span>
      <span class="chip">${toc.length} 节</span>
      <span class="chip">${(html.match(/<table>/g) || []).length} 表</span>
      <span class="chip">${vol.file}</span>
    </div>
  </div>
  <div class="vol-scroll"><article class="md" data-md="${vol.key}">
${html}
  </article></div>
  <aside class="toc-side" data-toc-for="${vol.key}" hidden>${tocHtml}</aside>
</section>`;
  }).join('\n');

  // ---- 图集 ----
  const card = (f) => {
    const p = meta[f];
    return `<article class="card">
  <button class="shot" type="button" data-lightbox="${escAttr(f)}" aria-label="放大：${escAttr(p.t)}">
    <img data-plate="${escAttr(f)}" src="/docs/design/concept_bible/plates/${escAttr(f)}" width="${p.w}" height="${p.h}" alt="${escAttr(p.t)}：${escAttr(p.d)}" loading="lazy" decoding="async" onerror="__plateErr(this)">
    <span class="zoom">ZOOM</span>
  </button>
  <div class="cap"><div class="tag">${p.tag}</div><h3>${esc(p.t)}</h3><p>${esc(p.d)}</p></div>
</article>`;
  };
  const byGroup = (g) => files.filter((f) => meta[f].g === g);

  const galleryA = byGroup('A').map(card).join('\n');
  const galleryC = byGroup('C').map(card).join('\n');
  const galleryD = byGroup('D').map(card).join('\n');

  const stFiles = byGroup('B');
  const stThumbs = stFiles.map((f, i) =>
    `<button type="button" class="vfx-thumb" data-vfx-src="${escAttr(f)}" aria-pressed="${i === 0 ? 'true' : 'false'}" title="${escAttr(meta[f].t)}">
      <img data-plate="${escAttr(f)}" src="/docs/design/concept_bible/plates/${escAttr(f)}" width="${meta[f].w}" height="${meta[f].h}" alt="${escAttr(meta[f].t)}" loading="lazy" decoding="async" onerror="__plateErr(this)">
    </button>`).join('\n    ');

  const st0 = stFiles[0];

  const galleriesHtml = `<section class="vol" id="pane-plates" data-vol="plates" hidden>
  <div class="vol-head">
    <div class="kicker">PLATES · ${files.length} 张</div>
    <h2>图集 · 四大类</h2>
    <div class="sub">BLUEPRINTS · READABILITY · ARCHIVE · V3 ENTITIES & LIFECYCLE</div>
    <div class="stat">
      <span class="chip">A 工程蓝图 ${byGroup('A').length}</span><span class="chip">B 可读性压测 ${byGroup('B').length}</span><span class="chip">C 归档与对照 ${byGroup('C').length}</span><span class="chip">D V3 全谱系与四态 ${byGroup('D').length}</span>
    </div>
  </div>
  <div class="vol-scroll">

    <div class="plate-title" id="gal-a"><span class="chain"></span><h2>图集 A · 工程原理与拆解蓝图</h2><span class="idx">BP 01–07</span></div>
    <p class="lede">七张<strong>无画风</strong>的结构图：只回答"这东西怎么造、坏在哪、能量走哪条路"。图上没有一个发光装饰，所有线条都能落到零件。</p>
    <div class="gallery">
${galleryA}
    </div>

    <div class="plate-title" id="gal-b"><span class="chain"></span><h2>图集 B · 统一画风与玩法可读性压测</h2><span class="idx">ST 01–05</span></div>
    <p class="lede">四张压测板 + 一张 PIL 实测拼图。下面的工具条直接把 <code>00_*</code> AC-15 的四项仪器侧压测搬到屏幕上：<strong>原图 / 纯灰阶 / 20% 低亮 / 10% 缩略</strong>——点一下就能看见"缩小后还剩什么"。</p>
    <div class="vfx-bar" role="group" aria-label="可读性压测工具条">
      <span class="lab">READABILITY</span>
      <button class="vfx-btn" type="button" data-vfx="orig" aria-pressed="true">原图</button>
      <button class="vfx-btn" type="button" data-vfx="gray" aria-pressed="false">纯灰阶</button>
      <button class="vfx-btn" type="button" data-vfx="dim" aria-pressed="false">20% 低亮</button>
      <button class="vfx-btn" type="button" data-vfx="thumb" aria-pressed="false">10% 缩略</button>
      <span class="chip" id="vfxName">${esc(meta[st0].t)}</span>
    </div>
    <div class="vfx-stage" id="vfxStage" data-vfx="orig">
      <button class="shot" type="button" data-lightbox="${escAttr(st0)}" aria-label="放大当前压测图">
        <img id="vfxImg" data-plate="${escAttr(st0)}" src="/docs/design/concept_bible/plates/${escAttr(st0)}" width="${meta[st0].w}" height="${meta[st0].h}" alt="${escAttr(meta[st0].t)}" loading="lazy" decoding="async" onerror="__plateErr(this)">
      </button>
    </div>
    <div class="thumbs" role="group" aria-label="切换压测板">
    ${stThumbs}
    </div>

    <div class="plate-title" id="gal-c"><span class="chain"></span><h2>图集 C · L⇄H 同机位对照 与 V1 归档（已废止旧版警告）</h2><span class="idx">P 01–08</span></div>
    <div style="border:2px solid #b33a2e;background:#221014;color:#f7d7d4;padding:12px 14px;margin:0 0 14px;font-size:13px;line-height:1.6">
      <strong>M0 历史归档警示：</strong>本图集中的 <code>p03_workbench_local_l.jpg</code>（大型玻璃蒸馏瓶+开放圆砖炉）、<code>p04_workbench_relic_h.jpg</code>（悬空环体）、<code>p07_marbles_5tier_materials.jpg</code> 与 <code>p08_ui_physical_artefacts.jpg</code> 属早期 V1 探索稿，<strong>已被 V2.2 黑箱反祛媚与 V3 全谱系（图集 A/B/D）取代，严禁作为当前 UI 重置与实机美术生产依据</strong>。
    </div>
    <p class="lede">左滑看 L 档（本地工匠一锤一铆），右滑看 H 档（晶冕纪遗物）。两张图<strong>同机位、同台面、同光向</strong>，唯一变量是工艺出身——这就是"科技层级"最省字的说法。</p>
    <div class="cmp-wrap" id="cmpWrap">
      <div class="cmp-stage" id="cmpStage">
        <img id="cmpL" data-plate="p03_workbench_local_l.jpg" src="/docs/design/concept_bible/plates/p03_workbench_local_l.jpg" width="${meta['p03_workbench_local_l.jpg'].w}" height="${meta['p03_workbench_local_l.jpg'].h}" alt="L 档：纯本地工匠手工自造的三仪殿" loading="lazy" decoding="async" onerror="__plateErr(this)">
        <img id="cmpH" data-plate="p04_workbench_relic_h.jpg" src="/docs/design/concept_bible/plates/p04_workbench_relic_h.jpg" width="${meta['p04_workbench_relic_h.jpg'].w}" height="${meta['p04_workbench_relic_h.jpg'].h}" alt="H 档：旧时代精密遗物版的同一套三仪殿" loading="lazy" decoding="async" onerror="__plateErr(this)">
        <div class="cmp-divider" aria-hidden="true"></div>
        <div class="cmp-knob" aria-hidden="true"></div>
        <span class="cmp-tag l">L · LOCAL</span>
        <span class="cmp-tag r">H · HERITAGE</span>
      </div>
      <input class="cmp-slider" id="cmpRange" type="range" min="0" max="100" value="50" step="0.5" aria-label="左右擦看：L 档与 H 档">
    </div>
    <div class="plate-title" style="margin-top:26px"><span class="chain"></span><h2>V1 八图归档</h2><span class="idx">P 01–08</span></div>
    <div class="gallery">
${galleryC}
    </div>

    <div class="plate-title" id="gal-d" style="margin-top:26px"><span class="chain"></span><h2>图集 D · V3 升级谱系、全生物聚落与晶冕纪四态生命周期</h2><span class="idx">V3 01–09</span></div>
    <p class="lede">对应 <code>08_*</code> 全谱系升级与设施四态正典：严守 <code>P-7</code> 黑箱封装、绝不可手持（<code>R-05</code>）、硅-碳异种非奇幻哥布林、内环零火器与 <strong>Factory-New → Worn → Damaged → Retrofitted</strong> 四态演进。</p>
    <div class="gallery">
${galleryD}
    </div>
  </div>
</section>`;

  const tocAll = compiled.map(({ vol, toc }) => {
    const items = toc.map((t) =>
      `<a class="lvl${t.lvl}" href="#${t.id}" data-toc="${t.id}"><span class="n">${t.no}</span>${esc(t.text)}</a>`).join('\n');
    return `<div class="toc-group" data-toc-group="${vol.key}" hidden>${items}</div>`;
  }).join('\n');

  const cjk = (s) => esc(s);

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>回响炼金师 · 世界观与视觉概念总手册 · 总览</title>
<style>${CSS}</style>
<script>
/* 零 404 路径解析器：head 内同步执行，先算出唯一的 plates 基址。
   - file://           → ./plates/                （本地双击直接看）
   - http(s) 任意挂载点 → <站点根到 concept_bible>/plates/
     无尾斜杠 /docs/design/concept_bible 与有尾斜杠版本解析结果完全一致，不再出现
     "相对 ./plates 被当成 /docs/design/plates" 的 404。 */
(function () {
  var HERE = '/docs/design/concept_bible';
  function computeBase() {
    if (location.protocol === 'file:') return './plates/';
    var p = location.pathname || '/';
    var i = p.indexOf(HERE);
    if (i >= 0) return p.slice(0, i) + HERE + '/plates/';
    return HERE + '/plates/';
  }
  window.__PLATE_BASE__ = computeBase();
  var seen = {}, cand = [];
  function addCand(c) { if (c && !seen[c]) { seen[c] = 1; cand.push(c); } }
  addCand(window.__PLATE_BASE__);
  addCand('./plates/');
  addCand('/docs/design/concept_bible/plates/');
  var dir = location.href.replace(/[?#].*$/, '').replace(/[^\/]*$/, '');
  addCand(dir + 'plates/');
  window.__PLATE_CANDIDATES__ = cand;
  window.__plateErr = function (el) {
    var f = el.getAttribute('data-plate');
    if (!f) { el.setAttribute('data-broken', '1'); return; }
    var n = el.__candTry || 0;
    while (n < cand.length) {
      var c = cand[n++];
      el.__candTry = n;
      if (c + f !== el.getAttribute('src')) { el.setAttribute('src', c + f); return; }
    }
    el.setAttribute('data-broken', '1');
  };
  window.__fixPlates__ = function () {
    var imgs = document.querySelectorAll('img[data-plate]');
    for (var i = 0; i < imgs.length; i++) {
      var f = imgs[i].getAttribute('data-plate');
      if (!f) continue;
      var want = window.__PLATE_BASE__ + f;
      if (imgs[i].getAttribute('src') !== want) imgs[i].setAttribute('src', want);
    }
  };
})();
</script>
</head>
<body>
${VOLS.map((v) => `<span class="anchor" id="tab-${v.key}"></span>`).join('')}<span class="anchor" id="tab-plates"></span>
<header class="bar">
  <div class="bar-inner">
    <div class="brand">
      <span class="seal" aria-hidden="true"></span>
      <div>
        <h1>回响炼金师 · 世界观与视觉概念总手册</h1>
        <small>ECHO ALCHEMIST · CONCEPT BIBLE · ${VOLS.length} VOLUMES + ${files.length} PLATES</small>
      </div>
    </div>
    <div class="searchwrap">
      <input id="q" type="search" placeholder="检索当前卷…" aria-label="在当前卷内检索关键词" autocomplete="off">
      <button type="button" id="qPrev" title="上一处">◀</button>
      <button type="button" id="qNext" title="下一处">▶</button>
      <span id="hitCount"></span>
    </div>
    <div class="tabs" role="tablist" aria-label="卷与图集">
${VOLS.map(tabHtml).join('\n      ')}
      <button class="tab" role="tab" id="tabbtn-plates" data-goto="plates" aria-selected="false" aria-controls="pane-plates"><span class="no">◆</span>图集</button>
      <a class="tab" href="decisions.html" style="text-decoration:none;border-color:#c8a04a;color:#fbe7b8"><span class="no">⚖</span>待裁决图文页 (5 项)</a>
    </div>
  </div>
</header>

<div class="hub">
  <aside class="toc-side" aria-label="本卷目录">
    <h4>CONTENTS · 目录</h4>
${tocAll}
    <div class="toc-group" data-toc-group="plates" hidden>
      <a class="lvl2" href="#gal-a">图集 A · 工程蓝图</a>
      <a class="lvl2" href="#gal-b">图集 B · 可读性压测</a>
      <a class="lvl2" href="#gal-c">图集 C · L⇄H 与归档</a>
      <a class="lvl2" href="#gal-d">图集 D · V3 谱系与四态</a>
    </div>
    <noscript><p style="font-size:11px;color:#9fadc0">启用脚本后：卷页签、目录跳点、压测工具条与放大镜可用；正文与表格无需脚本即可阅读。</p></noscript>
  </aside>

  <main class="reader" id="reader">
${panesHtml}
${galleriesHtml}
  </main>
</div>

<div class="lb" id="lb" data-open="0" role="dialog" aria-modal="true" aria-label="放大查看">
  <div class="lb-bar">
    <span class="t" id="lbName"></span>
    <span class="sp"></span>
    <button type="button" id="lbOpen">原图</button>
    <button type="button" id="lbClose">关闭 ✕</button>
  </div>
  <img id="lbImg" alt="">
</div>

<footer>
  <div>CONCEPT BIBLE HUB · built by <code>tools/build_concept_bible_hub.mjs</code> · 零外部依赖 / 零 .md 链接 / 单一路径解析器</div>
</footer>

<script>
(function () {
  'use strict';
  var first = true;
  /* 检索状态变量先声明：show() 首次调用即会走到 runSearch() → clearHl()，
     若 hitEl 尚未赋值会抛 TypeError 并中断后续工具栏/滑杆/灯箱绑定。 */
  var q = document.getElementById('q');
  var hitEl = document.getElementById('hitCount');
  var ranges = [], cursor = -1, timer = null;

  /* ---- 1. 图片路径统一修正（body 解析后立刻跑，早于懒加载请求） ---- */
  window.__fixPlates__();

  /* ---- 2. 卷页签 ---- */
  var tabs = [].slice.call(document.querySelectorAll('.tab'));
  var panes = [].slice.call(document.querySelectorAll('.vol'));
  var tocGroups = [].slice.call(document.querySelectorAll('.toc-group'));
  var active = null;

  function show(key) {
    active = key;
    tabs.forEach(function (t) { t.setAttribute('aria-selected', t.getAttribute('data-goto') === key ? 'true' : 'false'); });
    panes.forEach(function (p) { p.hidden = p.getAttribute('data-vol') !== key; });
    tocGroups.forEach(function (g) { g.hidden = g.getAttribute('data-toc-group') !== key; });
    try { history.replaceState(null, '', '#tab-' + key); } catch (e) {}
    /* replaceState 写入 fragment 时 Chrome 会滚动到锚点（#tab-* 在吸顶栏内），
       会把手卷标题推出视口；切卷后无条件回顶，避免首屏被顶掉 128px。 */
    window.scrollTo({ top: 0, behavior: 'auto' });
    /* 兜底：Chrome 在 replaceState 之后才执行 fragment 滚动（#tab-* 命中吸顶栏里的
       页签按钮，会把首屏标题顶出视口 128px），所以在下一轮任务里再回顶一次。 */
    setTimeout(function () { window.scrollTo(0, 0); }, 0);
    first = false;
    window.__fixPlates__();
    runSearch();
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-goto')); }); });

  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('[data-goto]') : null;
    if (!a || a.classList.contains('tab')) return;
    if (a.tagName === 'A') { e.preventDefault(); show(a.getAttribute('data-goto')); }
  });

  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('.toc-side a[href^="#"]') : null;
    if (!a) return;
    var el = document.getElementById(a.getAttribute('href').slice(1));
    if (el) { e.preventDefault(); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  });

  var initial = (location.hash || '').replace('#tab-', '');
  show(document.getElementById('pane-' + initial) ? initial : 'v00');

  /* ---- 3. 检索（当前卷）：CSS Custom Highlight API，无 DOM 改写 ---- */
  var q = document.getElementById('q');
  var hitEl = document.getElementById('hitCount');
  var ranges = [], cursor = -1, timer = null;

  function clearHl() {
    if (window.CSS && CSS.highlights) CSS.highlights.delete('kw');
    ranges = []; cursor = -1; hitEl.textContent = '';
  }

  function runSearch() {
    clearHl();
    var term = (q.value || '').trim();
    var pane = document.getElementById('pane-' + active);
    if (!term || !pane) return;
    var art = pane.querySelector('.md') || pane;
    var walker = document.createTreeWalker(art, NodeFilter.SHOW_TEXT, null);
    var low = term.toLowerCase(), node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || node.parentNode.nodeName === 'SCRIPT') continue;
      var s = node.nodeValue.toLowerCase(), idx = 0;
      while ((idx = s.indexOf(low, idx)) >= 0) {
        var r = document.createRange();
        r.setStart(node, idx); r.setEnd(node, idx + term.length);
        ranges.push(r); idx += term.length;
      }
    }
    if (window.CSS && CSS.highlights && window.Highlight) {
      try { CSS.highlights.set('kw', new Highlight(...ranges)); } catch (e) {}
    }
    hitEl.textContent = ranges.length ? ranges.length + ' 处' : '0 处';
    document.querySelectorAll('.toc-side a[data-toc]').forEach(function (a) {
      a.classList.toggle('hit', a.textContent.toLowerCase().indexOf(low) >= 0);
    });
    if (ranges.length) { cursor = 0; jump(); }
  }

  function jump() {
    if (!ranges.length) return;
    var r = ranges[(cursor + ranges.length) % ranges.length];
    var el = r.startContainer.parentElement;
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(runSearch, 160); });
  document.getElementById('qNext').addEventListener('click', function () { if (ranges.length) { cursor++; jump(); } });
  document.getElementById('qPrev').addEventListener('click', function () { if (ranges.length) { cursor--; jump(); } });

  /* ---- 4. 压测工具条 ---- */
  var stage = document.getElementById('vfxStage');
  var imgEl = document.getElementById('vfxImg');
  var vfxName = document.getElementById('vfxName');
  var vfxBtns = [].slice.call(document.querySelectorAll('.vfx-btn'));
  vfxBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      stage.setAttribute('data-vfx', b.getAttribute('data-vfx'));
      vfxBtns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    });
  });
  [].slice.call(document.querySelectorAll('.vfx-thumb')).forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-vfx-src');
      imgEl.setAttribute('data-plate', f);
      imgEl.setAttribute('src', window.__PLATE_BASE__ + f);
      imgEl.setAttribute('alt', b.getAttribute('title'));
      vfxName.textContent = b.getAttribute('title');
      document.querySelectorAll('.vfx-thumb').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      /* 灯箱目标跟随当前压测板：否则换图后放大仍是 st01。 */
      var shotBtn = document.querySelector('#vfxStage .shot');
      if (shotBtn) shotBtn.setAttribute('data-lightbox', f);
    });
  });

  /* ---- 5. L⇄H 滑动 ---- */
  var wrap = document.getElementById('cmpWrap');
  var stageC = document.getElementById('cmpStage');
  var range = document.getElementById('cmpRange');
  function setX(v) {
    v = Math.max(0, Math.min(100, v));
    stageC.style.setProperty('--x', v + '%');
    range.value = v;
  }
  setX(50);
  range.addEventListener('input', function () { setX(parseFloat(range.value)); });
  var dragging = false;
  function fromEvent(e) {
    var r = stageC.getBoundingClientRect();
    var x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    setX((x / r.width) * 100);
  }
  stageC.addEventListener('pointerdown', function (e) { dragging = true; fromEvent(e); });
  window.addEventListener('pointermove', function (e) { if (dragging) fromEvent(e); });
  window.addEventListener('pointerup', function () { dragging = false; });

  /* ---- 6. Lightbox ---- */
  var lb = document.getElementById('lb');
  var lbImg = document.getElementById('lbImg');
  var lbName = document.getElementById('lbName');
  var lbOpen = document.getElementById('lbOpen');
  var current = '';

  function openLb(f, label) {
    current = f;
    lbImg.setAttribute('src', window.__PLATE_BASE__ + f);
    lbImg.setAttribute('alt', label || f);
    lbName.textContent = label || f;
    lb.setAttribute('data-open', '1');
  }
  function closeLb() { lb.setAttribute('data-open', '0'); lbImg.removeAttribute('src'); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-lightbox]') : null;
    if (t) {
      var f = t.getAttribute('data-lightbox');
      var im = t.querySelector('img');
      openLb(f, im ? im.getAttribute('alt') : f);
      return;
    }
    if (e.target === lb) closeLb();
  });
  document.getElementById('lbClose').addEventListener('click', closeLb);
  lbOpen.addEventListener('click', function () { window.open(window.__PLATE_BASE__ + current, '_blank'); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && lb.getAttribute('data-open') === '1') closeLb();
  });

  /* ---- 7. 构建期探针（给无头 Chrome 用；正常浏览不触发） ---- */
  if (location.search.indexOf('probe=1') >= 0) {
    window.addEventListener('load', function () {
      var imgs = [].slice.call(document.querySelectorAll('img[data-plate]'));
      var bad = imgs.filter(function (i) { return !i.naturalWidth; }).map(function (i) { return i.getAttribute('data-plate'); });
      var pre = document.createElement('pre');
      pre.id = 'probe';
      /* 探针 pre 不得影响版面：定位于视口外 1px 裁剪盒，否则无换行的长串会把
         scrollWidth 撑到 6000px+，把 AC-17⑤ 的横向溢出测量污染成假阳性。 */
      pre.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;white-space:pre;opacity:0;pointer-events:none;';
      pre.textContent = 'IMGS=' + imgs.length + ' BAD=' + bad.length + ' LIST=' + bad.join(',') +
        ' SW=' + document.documentElement.scrollWidth + ' CW=' + document.documentElement.clientWidth +
        ' PANES=' + document.querySelectorAll('.vol').length +
        ' VIS=' + [].slice.call(document.querySelectorAll('.vol')).filter(function (p) { return !p.hidden; }).length +
        ' MDHREF=' + document.querySelectorAll('a[href$=".md"]').length +
        ' BASE=' + window.__PLATE_BASE__;
      document.body.appendChild(pre);
    });
  }
})();
</script>
</body>
</html>
`;

  if (checkOnly) {
    console.log('check-only：前置检查通过，未写文件。');
    return 0;
  }

  writeFileSync(OUT, html, 'utf8');

  /* ---- 自检 ---- */
  const mdLinks = (html.match(/href="[^"]*\.md[^"]*"/g) || []).length;
  const dataPlates = (html.match(/data-plate="/g) || []).length;
  const imgTags = (html.match(/<img /g) || []).length;
  const lbImg = (html.match(/<img id="lbImg"/g) || []).length;
  const ext = (html.match(/(src|href)="https?:\/\//g) || []).length;
  const rounded = (CSS.match(/border-radius/g) || []).length;
  const stripCode = (s) => s.replace(/<pre[\s\S]*?<\/pre>/g, '').replace(/<code>[\s\S]*?<\/code>/g, '');
  const mdMarkers = (stripCode(html).match(/\*\*|(^|\n)##\s/g) || []).length;
  const quotedInCode = (html.match(/<code>[^<]*(?:\*\*|##|\| --- \|)[^<]*<\/code>/g) || []).length;
  const distinctPlates = new Set((html.match(/data-plate="([^"]+)"/g) || []).map((s) => s.slice(12, -1)));

  console.log('-------------------------------------------------------------------');
  console.log('OUT      : ' + OUT);
  console.log('BYTES    : ' + Buffer.byteLength(html).toLocaleString('en-US') + '  (' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB)');
  console.log('VOLUMES  : ' + VOLS.length + '   (canon ' + VOLS.filter(v => v.group === 'canon').length + ' / archive ' + VOLS.filter(v => v.group === 'archive').length + ')');
  console.log('PLATES   : ' + files.length + ' on disk   A=' + byGroup('A').length + ' B=' + byGroup('B').length + ' C=' + byGroup('C').length + ' D=' + byGroup('D').length);
  console.log('TABLES   : ' + totalTables + '   HEADINGS(toc) : ' + totalHeadings);
  console.log('IMG TAGS : ' + imgTags + '   data-plate : ' + dataPlates + '   distinct : ' + distinctPlates.size);
  console.log('MD LINKS : ' + mdLinks + '   EXTERNAL src/href : ' + ext + '   border-radius(css) : ' + rounded);
  console.log('BARE md  : ' + mdMarkers + '   QUOTED_IN_CODE : ' + quotedInCode + '（宪章自述“0 命中 ** / ## / | --- |”，原文以代码形式引用，见构建报告）');
  console.log('-------------------------------------------------------------------');

  const fail = [];
  if (mdLinks !== 0) fail.push('.md 链接 ' + mdLinks + ' 个');
  if (dataPlates !== imgTags - lbImg) fail.push('有 ' + (imgTags - lbImg - dataPlates) + ' 张图没有 data-plate');
  if (ext !== 0) fail.push('外部资源 ' + ext + ' 处');
  if (rounded !== 0) fail.push('border-radius ' + rounded + ' 处');
  if (distinctPlates.size !== files.length) fail.push('图片覆盖 ' + distinctPlates.size + '/' + files.length);
  if (mdMarkers !== 0) fail.push('裸 Markdown 标记 ' + mdMarkers + ' 处');
  if (fail.length) { console.error('SELF-CHECK FAIL：' + fail.join('；')); return 1; }
  console.log('SELF-CHECK OK');
  return 0;
}

process.exit(main());
