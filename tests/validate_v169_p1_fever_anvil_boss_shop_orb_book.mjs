#!/usr/bin/env node
/**
 * tests/validate_v169_p1_fever_anvil_boss_shop_orb_book.mjs
 * Ver 16.9 P1 独立验收门禁（由独立验收官 @v169-verifier 编写，只读 src/，不改任何业务代码）
 *
 * 覆盖 7 项 P1 债：
 *  1. #4  Plinko Fever 条复原可见 + 满条断帧 + 文案统一（狂热 FEVER / 狂热激活）
 *  2. #5  6 锤锻铁台：单锤塑形进度真实累计（甜区 28 / 普通 17 / 脱靶 5）+ 三态分级锤击手感
 *  3. #6  魂系 Boss 血条：11px + 1px 描边、去除 .bsb-trail CSS transition、260ms 停留→急坠、全 10 Boss notch、name title 兜底
 *  4. #8  活体晶石预警音效真实调用点（combat_system + crystal_terrain_system）
 *  5. #9  行商稀有度徽标 + 买不起态只换线型不覆盖稀有度色
 *  6. #13 研磨球微特效门槛 r >= 4.5（4.5–6 简化档）+ 能量球真实消费 targetBall
 *  7. #12 真理之书清理规则 / #11 图鉴卡三级字号 / 复合弹缩略图 isMicro / 缓存戳 v20261208-v169
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as runeForging from '../src/combat/rune_forging.js';
import * as truthBook from '../src/ui/truth_book_formatter.js';
import * as marbleRenderer from '../src/render/marble_craft_renderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const stripJsComments = (js) => js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
const countOf = (hay, needle) => hay.split(needle).length - 1;

const results = [];
function check(name, fn) {
    try {
        fn();
        results.push({ name, ok: true });
        console.log(`  PASS  ${name}`);
    } catch (err) {
        results.push({ name, ok: false, err });
        console.log(`  FAIL  ${name}`);
        console.log(`        ${String(err && err.message || err).split('\n')[0]}`);
    }
}

function walkJs(dirRel, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dirRel), { withFileTypes: true })) {
        const rel = `${dirRel}/${entry.name}`;
        if (entry.isDirectory()) walkJs(rel, out);
        else if (/\.(m?js)$/.test(entry.name)) out.push(rel);
    }
    return out;
}

/** 抽取 boss_souls_bar.js 内的纯逻辑块（避免 DOM 依赖），注入 CONFIG 桩做行为测试 */
function buildBossBarLogic() {
    const src = read('src/ui/boss_souls_bar.js');
    const start = src.indexOf('const BOSS_PHASE_NOTCH_TABLE');
    const end = src.indexOf('export function hideBossSoulsBar');
    assert.ok(start > 0 && end > start, 'boss_souls_bar.js 必须同时定义 BOSS_PHASE_NOTCH_TABLE 与 hideBossSoulsBar');
    const chunk = src.slice(start, end);
    const config = {
        balance: {
            bossEnrageHpRatio: 0.2,
            bossConfigs: {
                arche: { phases: [{ hpThreshold: 0.65, label: '二阶段·脉网失控' }, { hpThreshold: 0.3, label: '三阶段·记忆奇点' }] },
            },
        },
    };
    const factory = new Function('CONFIG', `${chunk}\nreturn { BOSS_PHASE_NOTCH_TABLE, stepBossTrail, getPhaseNotches, TRAIL_HOLD_MS };`);
    return { api: factory(config), src };
}

/** 极简 canvas ctx 桩：统计非 setter 的绘制指令数（用于 Layer 9 微特效行为取证） */
function makeCountingCtx() {
    const calls = { n: 0 };
    const gradient = { addColorStop() {} };
    const target = { globalAlpha: 1, lineWidth: 1, canvas: { width: 100, height: 100 } };
    const ctx = new Proxy(target, {
        get(t, key) {
            if (key in t) return t[key];
            return (..._args) => {
                calls.n += 1;
                return String(key).startsWith('create') ? gradient : undefined;
            };
        },
        set(t, key, value) { t[key] = value; return true; },
    });
    return { ctx, calls };
}

console.log('[validate_v169_p1_fever_anvil_boss_shop_orb_book] Running Ver 16.9 P1 independent gates...');

/* ────────────────────────────────────────────────────────────────────────────
 * Check 1 — #4 Plinko Fever 条
 * ──────────────────────────────────────────────────────────────────────────── */
check('C1 #4 Fever 条：CSS 无 clip 隐藏套路、meter 可见、断帧关键帧、文案统一', () => {
    const rawCss = read('src/styles/plinko_fusion.css');
    const css = stripCssComments(rawCss);

    // 1) 真实声明里绝不能再出现 clip: rect(0,…) 的 1×1 屏幕阅读器隐藏套路
    assert.equal(/clip\s*:\s*rect\s*\(/.test(css), false,
        'plinko_fusion.css 的有效 CSS 声明中不得再出现 clip: rect(…)（注释里的历史说明不算）');

    // 2) .pf-fever-meter 主规则必须是真实可见的块级贴条
    const blocks = [...css.matchAll(/\.pf-fever-meter\s*\{([^}]*)\}/g)].map((m) => m[1]);
    assert.ok(blocks.length > 0, '必须存在 .pf-fever-meter 主规则');
    // 主规则取含 position 的那一块（@media 小屏复压块只覆盖高度，不含定位声明）
    const meter = blocks.find((b) => /position\s*:/.test(b));
    assert.ok(meter, '.pf-fever-meter 主规则必须显式声明 position');
    assert.match(meter, /position\s*:\s*relative/, '.pf-fever-meter 必须 position: relative（旧版 absolute + 1×1 隐藏）');
    assert.match(meter, /display\s*:\s*flex/, '.pf-fever-meter 必须 display: flex');
    assert.match(meter, /width\s*:\s*100%/, '.pf-fever-meter 必须 width: 100%');
    assert.match(meter, /max-width\s*:\s*100%/, '.pf-fever-meter 必须 max-width: 100%（防 375 宽横向溢出）');
    assert.match(meter, /height\s*:\s*(\d+)px/, '.pf-fever-meter 必须有像素高度（不再 1px）');
    const meterHeight = Number(meter.match(/height\s*:\s*(\d+)px/)[1]);
    assert.ok(meterHeight >= 18, `.pf-fever-meter 高度必须 >= 18px（实测 ${meterHeight}px）`);
    for (const block of blocks) {
        assert.equal(/(?:^|;)\s*(?:width|height)\s*:\s*1px\s*;/.test(block), false,
            '.pf-fever-meter 任何规则块都不得再有 1px 宽高的屏读隐藏尺寸');
        assert.equal(/clip\s*:/.test(block), false, '.pf-fever-meter 任何规则块都不得使用 clip 隐藏');
    }
    assert.match(meter, /overflow\s*:\s*hidden/, '.pf-fever-meter 必须 overflow: hidden');

    // 3) 满条断帧关键帧：.is-fever-burst + 220ms steps(1, …) 硬阶梯 >= 6 段
    const burstRule = css.match(/\.pf-fever-meter\.is-fever-burst\s*\{([^}]*)\}/);
    assert.ok(burstRule, 'plinko_fusion.css 必须定义 .pf-fever-meter.is-fever-burst');
    assert.match(burstRule[1], /animation\s*:\s*pfFeverBurst\s+\d+ms\s+steps\(1/,
        '.is-fever-burst 必须使用 steps(1,…) 硬阶梯断帧动画');
    const kf = css.match(/@keyframes\s+pfFeverBurst\s*\{([\s\S]*?)\n\}/);
    assert.ok(kf, '必须定义 @keyframes pfFeverBurst');
    const stops = [...kf[1].matchAll(/(\d+)%\s*[,{]?/g)].map((m) => Number(m[1]));
    assert.ok(stops.length >= 6, `pfFeverBurst 至少 6 段硬闪阶梯（实测 ${stops.length} 段：${stops.join('/')}）`);
    assert.ok(kf[1].includes('border-color') && kf[1].includes('box-shadow'),
        'pfFeverBurst 必须只靠 border-color / box-shadow 硬闪（不得用模糊过渡糊平）');
    assert.ok(css.includes('@keyframes pfFeverBurstFill'), '必须存在填充层断帧关键帧 pfFeverBurstFill');

    // 4) JS 文案口径统一
    const js = stripJsComments(read('src/ui/plinko_fusion_ui.js'));
    assert.ok(js.includes('狂热 FEVER'), 'plinko_fusion_ui.js 必须使用统一口径「狂热 FEVER」');
    assert.ok(js.includes('狂热激活'), 'plinko_fusion_ui.js 必须使用满条口径「狂热激活」');
    assert.equal(js.includes('×0蓄能'), false, 'plinko_fusion_ui.js 不得再残留旧口径「×0蓄能」');
    assert.equal(js.includes('FEVER 就绪'), false, 'plinko_fusion_ui.js 不得再残留第三套说法「FEVER 就绪」');
    assert.match(js, /active\s*\?\s*['"`][^'"`]*狂热激活[\s\S]{0,80}?:\s*['"`][^'"`]*狂热 FEVER/,
        'label 必须按 active 三态二选一下发「狂热激活 / 狂热 FEVER」');

    // 5) 满条断帧由 JS 真实触发（不是只写 CSS）
    assert.match(js, /is-fever-burst/, 'plinko_fusion_ui.js 必须真实切换 .is-fever-burst');
    const burstToggles = countOf(js, 'is-fever-burst');
    assert.ok(burstToggles >= 2, `Fever 破发必须真实挂载并移除 .is-fever-burst（实测出现 ${burstToggles} 次）`);
});

/* ────────────────────────────────────────────────────────────────────────────
 * Check 2 — #5 6 锤铁砧
 * ──────────────────────────────────────────────────────────────────────────── */
check('C2 #5 铁砧：RUNE_FORGE_SHAPING_GAIN 导出 + 单锤塑形真实累计（首锤不假满）', () => {
    const gain = runeForging.RUNE_FORGE_SHAPING_GAIN;
    assert.ok(gain && typeof gain === 'object', 'rune_forging.js 必须导出 RUNE_FORGE_SHAPING_GAIN');
    assert.equal(gain.perfect, 28, `甜区单锤塑形 +28（实测 ${gain.perfect}）`);
    assert.equal(gain.good, 17, `普通命中单锤塑形 +17（实测 ${gain.good}）`);
    assert.equal(gain.miss, 5, `脱靶单锤塑形 +5（实测 ${gain.miss}）`);
    assert.ok(gain.perfect > gain.good && gain.good > gain.miss, '塑形收益必须 甜区 > 普通 > 脱靶');
    assert.equal(runeForging.RUNE_FORGE_MAX_STRIKES, 6, '锻铁台必须是 6 锤上限');
    assert.ok(gain.perfect * 3 < 100, '任何单锤/两锤都不能直接堆满 100');

    // 行为取证 A：甜区单锤 +28，逐锤累计（首锤绝不假满 100）
    const s = runeForging.createRuneForgeSession({});
    const ignited = runeForging.igniteRuneForge(s, null, { fuelPaid: 12 });
    assert.equal(ignited.ok, true, `起炉必须成功（实得 ${ignited.reason || 'ok'}）`);
    const startQuality = s.qualityScore;
    assert.ok(startQuality < 100, '起炉初始塑形进度必须 < 100');
    const deltas = [];
    let guaranteedStrikes = 0;
    while (guaranteedStrikes < 3) {
        const before = s.qualityScore;
        // 每一锤的甜区都会随摆锤重新定位，必须实时取当前 center 才是真实甜区命中
        const res = runeForging.strikeRuneAnvil(s, s.sweetSpot.center, { rng: () => 0, zone: 'perfect' });
        if (!res.ok) break;
        guaranteedStrikes += 1;
        deltas.push(s.qualityScore - before);
        assert.equal(s.qualityScore, Math.min(100, before + 28),
            `第 ${guaranteedStrikes} 锤甜区塑形必须 +28（实测 +${s.qualityScore - before}，累计 ${s.qualityScore}）`);
        assert.ok(s.qualityScore < 100 || deltas.length > 1,
            '首锤甜区塑形绝不能直接假满 100（旧版根因）');
    }
    assert.ok(guaranteedStrikes >= 1, '至少必须完成 1 次甜区命中');
    assert.equal(deltas[0], 28, `首锤甜区塑形必须是 +28（实测 +${deltas[0]}，累计 ${startQuality + deltas[0]}）`);
    assert.ok(s.qualityScore < 100 || guaranteedStrikes > 1, '甜区塑形必须逐锤累计而不是一锤写满');

    // 行为取证 A2：塑形进度封顶 100（不会因 min() 缺失溢出）
    const capSession = runeForging.createRuneForgeSession({});
    runeForging.igniteRuneForge(capSession, null, { fuelPaid: 12 });
    capSession.qualityScore = 96;
    runeForging.strikeRuneAnvil(capSession, 0.0, { rng: () => 0.5 });
    assert.equal(capSession.qualityScore, 100, `塑形进度必须封顶 100（实测 ${capSession.qualityScore}）`);

    // 行为取证 B：普通命中 +17
    const goodSession = runeForging.createRuneForgeSession({});
    runeForging.igniteRuneForge(goodSession, null, { fuelPaid: 12 });
    const goodStart = goodSession.qualityScore;
    const goodRes = runeForging.strikeRuneAnvil(goodSession, goodSession.sweetSpot.center + 0.1, { rng: () => 0.999 });
    assert.equal(goodRes.ok, true, '普通命中必须结算成功');
    assert.equal(goodSession.qualityScore, goodStart + 17,
        `普通命中单锤塑形必须 +17（实测 ${goodSession.qualityScore - goodStart}）`);

    // 行为取证 C：脱靶只 +5，两锤炉温耗尽即碎裂（不能靠乱锤把进度堆满）
    const missSession = runeForging.createRuneForgeSession({});
    runeForging.igniteRuneForge(missSession, null, { fuelPaid: 12 });
    const missStart = missSession.qualityScore;
    runeForging.strikeRuneAnvil(missSession, 0.0, { rng: () => 0.999 });
    assert.equal(missSession.qualityScore, missStart + 5,
        `脱靶单锤塑形必须 +5（实测 ${missSession.qualityScore - missStart}）`);
    runeForging.strikeRuneAnvil(missSession, 0.0, { rng: () => 0.999 });
    assert.ok(missSession.qualityScore <= 11, `连续脱靶也不能堆高塑形（实测 ${missSession.qualityScore}）`);
    assert.equal(missSession.phase, 'shattered', '第二次脱靶炉温耗尽必须碎裂');
    assert.ok(missSession.qualityScore < 100, '脱靶链路绝不允许假满 100');
});

check('C2 #5 铁砧：hammerSwing / anvilShake 三态分级（脱靶 < 普通 < 甜区）', () => {
    const src = stripJsComments(read('src/ui/rune_anvil_ui.js'));
    const swings = [...src.matchAll(/uiState\.hammerSwing\s*=\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    const shakes = [...src.matchAll(/uiState\.anvilShake\s*=\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    assert.ok(swings.length >= 3, `必须存在至少 3 档 hammerSwing 赋值（实测 ${swings.join('/')}）`);
    assert.ok(shakes.length >= 3, `必须存在至少 3 档 anvilShake 赋值（实测 ${shakes.join('/')}）`);
    const s3 = swings.slice(0, 3);
    const k3 = shakes.slice(0, 3);
    assert.deepEqual(s3, [0.35, 0.75, 1.0], `hammerSwing 三态必须 0.35 / 0.75 / 1.0（实测 ${s3.join('/')}）`);
    assert.deepEqual(k3, [0.25, 0.60, 1.0], `anvilShake 三态必须 0.25 / 0.60 / 1.0（实测 ${k3.join('/')}）`);
    assert.ok(s3[0] < s3[1] && s3[1] < s3[2], 'hammerSwing 必须 脱靶 < 普通 < 甜区');
    assert.ok(k3[0] < k3[1] && k3[1] < k3[2], 'anvilShake 必须 脱靶 < 普通 < 甜区');

    // 甜区判定必须由真实 outcome 驱动，且赋值必须落在判定之后（不再无条件下发 1.0）
    const guardIdx = src.indexOf("res.isPerfectCenter === true || res.zone === 'perfect'");
    assert.ok(guardIdx > 0, '必须存在甜区判定（isPerfectCenter / zone === perfect / masterwork / doubleJump）');
    assert.ok(src.includes("res.outcome === 'masterwork'") && src.includes('res.doubleJump === true'),
        '甜区判定必须覆盖 masterwork 与 doubleJump');
    const firstSwingIdx = src.search(/uiState\.hammerSwing\s*=/);
    assert.ok(firstSwingIdx > guardIdx, 'hammerSwing 赋值必须在三态判定之后（防止旧版无条件 1.0 回归）');
    assert.match(src, /const strikeTier = !res\.hit \? 0 : \(isSweetSpotHit \? 2 : 1\);/,
        '必须把落锤结果收敛成 0/1/2 三档 strikeTier（脱靶 0 · 普通 1 · 甜区 2）');
    assert.match(src, /if\s*\(strikeTier === 0\)\s*\{[\s\S]{0,120}?uiState\.hammerSwing\s*=\s*0\.35[\s\S]{0,80}?uiState\.anvilShake\s*=\s*0\.25/,
        '脱靶分支（strikeTier === 0）必须下发 0.35 / 0.25');
    assert.match(src, /else if\s*\(strikeTier === 1\)\s*\{[\s\S]{0,120}?uiState\.hammerSwing\s*=\s*0\.75[\s\S]{0,80}?uiState\.anvilShake\s*=\s*0\.60/,
        '普通命中分支（strikeTier === 1）必须下发 0.75 / 0.60');
    assert.match(src, /else\s*\{[\s\S]{0,120}?uiState\.hammerSwing\s*=\s*1\.0[\s\S]{0,80}?uiState\.anvilShake\s*=\s*1\.0/,
        '甜区分支必须下发 1.0 / 1.0');
});

/* ────────────────────────────────────────────────────────────────────────────
 * Check 3 — #6 魂系 Boss 血条
 * ──────────────────────────────────────────────────────────────────────────── */
check('C3 #6 Boss 血条：11px 主条 + 1px 描边 + .bsb-trail 无 CSS transition（无 .45s）', () => {
    const css = stripCssComments(read('src/ui/boss_souls_bar.js'));
    const wrap = css.match(/\.bsb-track-wrap\s*\{([^}]*)\}/);
    assert.ok(wrap, 'boss_souls_bar.js 必须定义 .bsb-track-wrap');
    const heightMatch = wrap[1].match(/height\s*:\s*(\d+)px/);
    assert.ok(heightMatch, '.bsb-track-wrap 必须声明像素高度');
    assert.equal(Number(heightMatch[1]), 11, `.bsb-track-wrap 高度必须 11px（实测 ${heightMatch[1]}px）`);
    assert.match(wrap[1], /border\s*:\s*1px\s+solid/, '.bsb-track-wrap 必须是 1px 实线描边');
    assert.match(wrap[1], /box-sizing\s*:\s*border-box/, '.bsb-track-wrap 必须 border-box（11px 含 1px 描边）');

    const trail = css.match(/\.bsb-trail\s*\{([^}]*)\}/);
    assert.ok(trail, 'boss_souls_bar.js 必须定义 .bsb-trail');
    assert.equal(/transition\s*:/.test(trail[1]), false, '.bsb-trail 不得再有任何 CSS transition（旧版 .45s 必须删除）');
    assert.equal(css.includes('.45s'), false, 'boss_souls_bar.js 全文不得残留 .45s');
    assert.match(trail[1], /background\s*:\s*linear-gradient/, '.bsb-trail 必须保留琥珀金延迟条渐变');
});

check('C3 #6 Boss 血条：260ms 停留→急坠状态机行为取证', () => {
    const { api } = buildBossBarLogic();
    assert.equal(api.TRAIL_HOLD_MS, 260, `停留窗必须 260ms（实测 ${api.TRAIL_HOLD_MS}）`);

    const t0 = 5000;
    assert.equal(api.stepBossTrail('arche', 100, t0), 100, '首次采样延迟条 = 当前血量');
    assert.equal(api.stepBossTrail('arche', 70, t0 + 16), 100, '掉血瞬间延迟条必须停在受伤前 100%');
    assert.equal(api.stepBossTrail('arche', 70, t0 + 16 + 120), 100, '120ms 时仍在停留窗内（必须 100%）');
    assert.equal(api.stepBossTrail('arche', 70, t0 + 16 + 258), 100, '258ms 时仍在停留窗内（必须 100%）');
    const falling = api.stepBossTrail('arche', 70, t0 + 16 + 300);
    assert.ok(falling < 100 && falling > 70, `260ms 后必须急坠（应落在 70~100 之间，实测 ${falling}）`);
    assert.ok(falling <= 95, `急坠必须干脆（单帧不宜只掉 <5%，实测 ${falling}）`);

    let pct = falling;
    let frames = 0;
    while (pct > 70.5 && frames < 60) {
        frames += 1;
        pct = api.stepBossTrail('arche', 70, t0 + 16 + 300 + frames * 16);
    }
    assert.ok(frames <= 20, `延迟条必须在 <=20 帧内收敛到当前血量（实测 ${frames} 帧）`);
    assert.ok(Math.abs(pct - 70) < 1, `延迟条最终必须贴合当前血量 70%（实测 ${pct}）`);

    // 连续命中：每一次新掉血都重新计时 260ms
    assert.equal(api.stepBossTrail('arche', 40, t0 + 5000), pct, '第二次掉血同样必须停在受伤前宽度');
    assert.equal(api.stepBossTrail('arche', 40, t0 + 5000 + 200), pct, '第二次掉血的 260ms 停留窗内不得下滑');
});

check('C3 #6 Boss 血条：全 10 Boss notch（arche / custos / 半血 / 狂暴）+ name title 兜底', () => {
    const { api, src } = buildBossBarLogic();
    const table = api.BOSS_PHASE_NOTCH_TABLE;
    const bosses = Object.keys(table);
    assert.equal(bosses.length, 10, `notch 表必须覆盖全部 10 位 Boss（实测 ${bosses.length}: ${bosses.join(',')}）`);
    for (const key of ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'ouroboros', 'custos', 'arche']) {
        assert.ok(bosses.includes(key), `notch 表缺少 Boss: ${key}`);
    }
    assert.equal(table.arche.some((n) => n.pct === 65), true, 'arche 必须有三阶段 65% notch');
    assert.equal(table.arche.some((n) => n.pct === 30), true, 'arche 必须有二阶段 30% notch');
    assert.equal(table.custos.some((n) => n.pct === 50), true, 'custos 必须有 50% 封印轮换 notch');

    // 行为取证：所有 Boss 都有 狂暴 20%；除 arche（65/30 自有阶段表）外都有半血 50%
    for (const key of bosses) {
        const notches = api.getPhaseNotches(key);
        const pcts = notches.map((n) => n.pct);
        if (key !== 'arche') {
            assert.ok(pcts.includes(50), `${key} 必须解析出半血 50% notch（实测 ${pcts.join('/')}）`);
        }
        assert.ok(pcts.includes(20), `${key} 必须解析出狂暴 20% notch（实测 ${pcts.join('/')}）`);
        assert.ok(notches.every((n) => n.pct > 0 && n.pct < 100), `${key} notch 阈值必须落在 (0,100) 开区间`);
        assert.deepEqual(pcts, [...pcts].sort((a, b) => b - a), `${key} notch 必须由高到低排序`);
    }
    const archePcts = api.getPhaseNotches('arche').map((n) => n.pct);
    assert.deepEqual(archePcts, [65, 30, 20], `arche notch 必须是自有阶段 65/30 + 狂暴 20（实测 ${archePcts.join('/')}）`);
    assert.ok(api.getPhaseNotches('custos').map((n) => n.pct).includes(50), 'custos 必须解析出 50% 封印轮换 notch');
    assert.match(src, /bossEnrageHpRatio/, 'notch 解析必须合并 CONFIG.balance.bossEnrageHpRatio 真实狂暴线');

    // .bsb-name 有 title 兜底
    assert.match(src, /bsb-name/, '必须存在 .bsb-name 名称元素');
    assert.match(src, /nameEl\.setAttribute\?\.\('title',\s*bossName\)/, '.bsb-name 必须 setAttribute title 兜底完整称号');
    assert.match(src, /nameEl\.title\s*=\s*bossName/, '.bsb-name 必须直接赋 title 兜底');
    assert.match(src, /ellipsis|text-overflow/, '名称被截断时必须有 ellipsis 视觉配合 title 兜底');
});

/* ────────────────────────────────────────────────────────────────────────────
 * Check 4 — #8 活体晶石预警音效
 * ──────────────────────────────────────────────────────────────────────────── */
check('C4 #8 晶石预警音效：playCrystalTelegraph 真实调用点 > 0 且覆盖两个战斗文件', () => {
    const files = walkJs('src');
    const callRe = /(?:audio|audioMixer|AudioEngine|this\.audio|[A-Za-z_$][\w$]*)\.playCrystalTelegraph\?\.\(/g;
    const hits = [];
    for (const rel of files) {
        const src = stripJsComments(read(rel));
        const n = (src.match(callRe) || []).length;
        if (n > 0) hits.push({ rel, n });
    }
    const total = hits.reduce((a, b) => a + b.n, 0);
    assert.ok(total > 0, `全仓 src/ 必须存在 playCrystalTelegraph 的真实调用点（实测 ${total}）`);
    const byRel = Object.fromEntries(hits.map((h) => [h.rel.replace(/\\/g, '/'), h.n]));
    assert.ok((byRel['src/combat_system.js'] || 0) >= 1,
        `src/combat_system.js 必须调用 playCrystalTelegraph（实测 ${byRel['src/combat_system.js'] || 0}）`);
    assert.ok((byRel['src/combat/crystal_terrain_system.js'] || 0) >= 1,
        `src/combat/crystal_terrain_system.js 必须调用 playCrystalTelegraph（实测 ${byRel['src/combat/crystal_terrain_system.js'] || 0}）`);
    const audioSrc = stripJsComments(read('src/audio.js'));
    assert.match(audioSrc, /playCrystalTelegraph\s*\(\)\s*\{/, 'audio.js 必须真实实现 playCrystalTelegraph()');
});

/* ────────────────────────────────────────────────────────────────────────────
 * Check 5 — #9 行商稀有度
 * ──────────────────────────────────────────────────────────────────────────── */
check('C5 #9 行商：.rs-rarity-tag 显式文案 + 买不起态只 dashed 不改稀有度色', () => {
    const src = read('src/ui/run_shop.js');
    const css = stripCssComments(src);

    // 1) 稀有度徽标真实渲染
    const tagRule = css.match(/\.rs-rarity-tag\s*\{([^}]*)\}/);
    assert.ok(tagRule, 'run_shop.js 必须定义 .rs-rarity-tag 样式');
    assert.match(tagRule[1], /font-size\s*:\s*(\d+(?:\.\d+)?)px/, '.rs-rarity-tag 必须有明确字号');
    assert.ok(Number(tagRule[1].match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/)[1]) >= 9,
        '.rs-rarity-tag 字号必须 >= 9px 保证可读');
    assert.match(src, /class=\\?"rs-rarity-tag\\?"/, '必须真实渲染 .rs-rarity-tag 元素');
    assert.match(src, /const rarityLabel = it\.rarityLabel \|\| rarityTok\.label/,
        '稀有度文案必须来自 rarityLabel / RARITY_TOKENS.label，不能是空标签');
    assert.match(src, /<span class="rs-rarity-tag"[^>]*>\$\{escapeHtml\(rarityLabel\)\}<\/span>/,
        '.rs-rarity-tag 必须显式展示稀有度文案');
    for (const rarity of ['common', 'rare', 'epic', 'legendary']) {
        assert.ok(src.includes(`RARITY_TOKENS[it.rarity]`) || src.includes('RARITY_TOKENS[it.rarity]'),
            '稀有度必须按 RARITY_TOKENS 映射');
        assert.ok(fs.readFileSync(path.join(ROOT, 'src/ui/kit/tokens.js'), 'utf8').includes(rarity),
            `RARITY_TOKENS 必须包含 ${rarity}`);
    }

    // 2) 买不起态只改线型，不覆盖 --rs-rarity-border 颜色
    const unaffordable = css.match(/\.run-shop-item\.is-unaffordable\s*,\s*\.run-shop-item:disabled\s*\{([^}]*)\}/);
    assert.ok(unaffordable, '必须存在 .run-shop-item.is-unaffordable / :disabled 规则');
    assert.match(unaffordable[1], /border-style\s*:\s*dashed/, '买不起态必须使用 border-style: dashed');
    assert.equal(/border-color\s*:/.test(unaffordable[1]), false,
        '买不起态绝不能覆盖 border-color（会擦掉 --rs-rarity-border 稀有度色）');
    assert.equal(/--rs-rarity-border\s*:/.test(unaffordable[1]), false,
        '买不起态绝不能重写 --rs-rarity-border 变量');
    const itemRule = css.match(/\.run-shop-item\s*\{([^}]*)\}/);
    assert.ok(itemRule && /border-color\s*:\s*var\(--rs-rarity-border/.test(itemRule[1]),
        '.run-shop-item 必须用 var(--rs-rarity-border) 承载稀有度边框色');
    assert.ok(/style="\$\{borderStyle\}"/.test(src) || /style="\$\{borderStyle\}"/.test(src),
        '卡片必须把 --rs-rarity-border 以行内变量下发');
    assert.match(src, /const borderStyle = `--rs-rarity-border:\$\{rarityTok\.border\};`/,
        '行内 borderStyle 必须只设置 --rs-rarity-border 颜色变量');
    assert.ok(css.includes('.run-shop-item::before') && /background\s*:\s*var\(--rs-rarity-border/.test(css),
        '左侧 3px 稀有度色条必须保留并读取 --rs-rarity-border');
});

/* ────────────────────────────────────────────────────────────────────────────
 * Check 6 — #13 研磨球微特效 + 能量球
 * ──────────────────────────────────────────────────────────────────────────── */
check('C6 #13 研磨球：Layer 9 门槛 r >= 4.5 且 4.5<=r<6 走 compact 简化档', () => {
    const src = stripJsComments(read('src/render/marble_craft_renderer.js'));
    assert.match(src, /if\s*\(!dimmed\s*&&\s*opts\.vfx\s*!==\s*false\s*&&\s*r\s*>=\s*4\.5\)/,
        'Layer 9 门槛必须放宽到 r >= 4.5');
    assert.equal(/r\s*>=\s*6\s*&&\s*opts\.vfx\s*!==\s*false/.test(src), false, '不得残留旧的 r >= 6 Layer 9 门槛');
    assert.match(src, /const compact = r < 6;/, '微特效必须按 r < 6 切 compact 简化档');
    const compactUses = countOf(src, 'compact ?');
    assert.ok(compactUses >= 15, `compact 简化档必须覆盖绝大多数元素分支（实测 ${compactUses} 处）`);

    // 行为取证：用计数 ctx 对比 vfx 开关差量 = Layer 9 微特效指令数
    const measure = (radius, vfx) => {
        const { ctx, calls } = makeCountingCtx();
        marbleRenderer.drawUnifiedOrb(ctx, { radius, elements: ['pyro'], ts: 1000, vfx });
        return calls.n;
    };
    const microSmall = measure(4.6, true) - measure(4.6, false);
    const microMid = measure(5.5, true) - measure(5.5, false);
    const microFull = measure(9, true) - measure(9, false);
    assert.ok(microSmall > 0, `r=4.6 必须真实绘制微特效（旧门槛下为 0，实测 ${microSmall}）`);
    assert.ok(microMid > 0, `r=5.5 必须真实绘制微特效（实测 ${microMid}）`);
    assert.ok(microFull > microSmall, `r=9 完整表现必须比 compact 更重（实测 compact=${microSmall} / full=${microFull}）`);
    assert.ok(microSmall <= microFull * 0.6, `4.5<=r<6 必须显著简化（实测 compact=${microSmall} / full=${microFull}）`);
});

check('C6 #13 能量球：void targetBall 归零且 _drawBallAbsorbOrbStream 真实消费 targetBall', () => {
    const src = read('src/game_phase.js');
    const code = stripJsComments(src);
    assert.equal(/void\s+targetBall/.test(code), false, 'game_phase.js 不得再有 void targetBall 空转丢弃');
    const start = code.indexOf('_drawBallAbsorbOrbStream(ctx, orb, targetBall)');
    assert.ok(start > 0, '必须存在 _drawBallAbsorbOrbStream(ctx, orb, targetBall)');
    const body = code.slice(start, start + 3200);
    assert.match(body, /hasTarget/, '必须声明 hasTarget 目标可用性守卫');
    assert.match(body, /targetBall\.pos\.x/, '必须真实读取 targetBall.pos.x');
    assert.match(body, /targetBall\.pos\.y/, '必须真实读取 targetBall.pos.y');
    assert.match(body, /Math\.hypot|Number\.isFinite|targetR/, '必须以 targetBall 计算充能距离/半径');
    assert.match(body, /charge01/, '必须有随距离变化的充能强度（charge01）');
    assert.match(body, /ctx\.arc\(targetBall\.pos\.x,\s*targetBall\.pos\.y/, '必须在目标弹珠上绘制充能脉冲环（端点因果）');
    // 零拉丝：不得重新引入导引丝/吸附拉扯
    assert.equal(/quadraticCurveTo/.test(body), false, '不得用 quadraticCurveTo 拉丝导引');
    assert.equal(/orb\.pos\.x\s*\+=/.test(body), false, '不得用直接位移拉扯能量球（必须纯速度积分）');
});

/* ────────────────────────────────────────────────────────────────────────────
 * Check 7 — #12 真理之书 & #11 图鉴卡 + 缓存戳
 * ──────────────────────────────────────────────────────────────────────────── */
check('C7 #12 真理之书：保留【基础机制】、清除 [DEBUG]、保留短句「穿透 +1。」', () => {
    const keepChinese = truthBook.stripDebugLeaks('【基础机制】穿透 +1。');
    assert.equal(keepChinese, '【基础机制】穿透 +1。', `中文分组标题【基础机制】必须保留（实测 "${keepChinese}"）`);
    const dropEn = truthBook.stripDebugLeaks('[DEBUG] 穿透 +1。');
    assert.equal(dropEn, '穿透 +1。', `[DEBUG] 必须被清除（实测 "${dropEn}"）`);
    const dropCjk = truthBook.stripDebugLeaks('【DEBUG】穿透 +1。');
    assert.equal(dropCjk, '穿透 +1。', `【DEBUG】必须被清除（实测 "${dropCjk}"）`);
    for (const tag of ['[DEV]', '[TODO]', '[FIXME]', '[HACK]', '[WIP]', '[BUGFIX]', '[INTERNAL]', '[QA]', '[TEMP]', '[TEST]', '[V12]']) {
        const out = truthBook.stripDebugLeaks(`${tag} 词条正文。`);
        assert.equal(out, '词条正文。', `${tag} 必须被清除（实测 "${out}"）`);
    }
    for (const heading of ['【基础机制】', '【门槛】', '【获取方式】', '【触发条件】', '【联动规则】']) {
        const out = truthBook.stripDebugLeaks(`${heading}正文。`);
        assert.ok(out.includes(heading), `${heading} 是合法词条结构，必须保留（实测 "${out}"）`);
    }

    const plain = truthBook.splitRuleClauses('穿透 +1。弹射 +2。暴击 +15%。');
    assert.ok(plain.includes('穿透 +1。'), `splitRuleClauses 必须保留短句「穿透 +1。」独立成条（实测 ${JSON.stringify(plain)}）`);
    assert.ok(plain.includes('弹射 +2。'), `splitRuleClauses 必须保留短句「弹射 +2。」独立成条（实测 ${JSON.stringify(plain)}）`);
    assert.ok(plain.includes('暴击 +15%。'), `splitRuleClauses 必须保留短句「暴击 +15%。」独立成条（实测 ${JSON.stringify(plain)}）`);
    assert.equal(plain.length, 3, `三条独立数值条不得被并成一条（实测 ${JSON.stringify(plain)}）`);

    const headed = truthBook.splitRuleClauses('【基础机制】穿透 +1。命中后追加 1 次弹射。');
    assert.ok(headed[0].includes('【基础机制】'), `分组标题必须向下并入首条正文（实测 ${JSON.stringify(headed)}）`);
    assert.ok(headed.some((c) => c.includes('穿透 +1。')), `标题并入后仍必须保留「穿透 +1。」（实测 ${JSON.stringify(headed)}）`);

    const html = truthBook.formatTruthBookRulesHtml({
        title: '测试词条',
        content: '【基础机制】穿透 +1。命中后追加 1 次弹射。',
        tags: ['基础机制'],
    });
    assert.ok(html.includes('【基础机制】'), `最终 HTML 必须保留【基础机制】分组标题（实测 ${html.slice(0, 120)}）`);
    assert.equal(html.includes('[DEBUG]'), false, '最终 HTML 不得泄漏 [DEBUG]');
});

check('C7 #11 图鉴卡：BULLET_CARD_TYPE_SCALE 三级字号（11/10/9）且无 8px', () => {
    const src = read('src/ui/bullet_card.js');
    const code = stripJsComments(src);
    assert.match(code, /export const BULLET_CARD_TYPE_SCALE = Object\.freeze\(\{/,
        'bullet_card.js 必须导出 BULLET_CARD_TYPE_SCALE');
    const scaleBlock = code.match(/export const BULLET_CARD_TYPE_SCALE = Object\.freeze\(\{([\s\S]*?)\}\)/);
    assert.ok(scaleBlock, '必须能解析 BULLET_CARD_TYPE_SCALE 定义');
    const sizes = [...scaleBlock[1].matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    assert.deepEqual(sizes, [11, 10, 9], `三级字号必须严格 11 / 10 / 9px（实测 ${sizes.join('/')}）`);
    assert.equal(/font-size:\s*8(?:\.5)?px/.test(scaleBlock[1]), false, '三级字号里不得出现 8px / 8.5px');
    assert.equal(/font-size:\s*8(?:\.5)?px/.test(code), false,
        'bullet_card.js 不得再残留 8px / 8.5px 字号（旧版 8px 小数不可读）');
    for (const token of ['primary', 'secondary', 'tertiary']) {
        assert.ok(scaleBlock[1].includes(`${token}:`), `BULLET_CARD_TYPE_SCALE 必须包含 ${token} 层级`);
    }
    const uses = countOf(code, 'BULLET_CARD_TYPE_SCALE.');
    assert.ok(uses >= 8, `三级字号必须真实下发到模板（实测引用 ${uses} 处）`);
    assert.match(code, /vbc-name[^`]*\$\{BULLET_CARD_TYPE_SCALE\.primary\}/, '.vbc-name 必须使用 primary 11px');
    assert.match(code, /vbc-tier"[^`]*\$\{BULLET_CARD_TYPE_SCALE\.tertiary\}/, '.vbc-tier 必须使用 tertiary 9px');
    assert.match(code, /vbc-special-tag[^`]*\$\{BULLET_CARD_TYPE_SCALE\.secondary\}/, '.vbc-special-tag 必须使用 secondary 10px');
    assert.match(code, /vbc-tier-score"[^`]*\$\{BULLET_CARD_TYPE_SCALE\.tertiary\}/, '.vbc-tier-score 综合分必须用 tertiary 9px');
});

check('C7 #11 复合弹缩略图：isMicro 守卫在位且保留 1.92/0.44 穿透长矛轮廓', () => {
    const code = stripJsComments(read('src/render/composite_ammo_visuals.js'));
    assert.match(code, /const isMicro = r <= 13\.7;/, 'drawCompositeAmmo 必须声明 isMicro 半径守卫');
    const guards = countOf(code, '!isMicro');
    assert.ok(guards >= 8, `装饰层必须由 isMicro 真实门控（实测 !isMicro 出现 ${guards} 次）`);
    assert.match(code, /if\s*\(rf\.solar > 0 && !isMicro\)/, '太阳冕必须被 isMicro 跳过');
    assert.match(code, /if\s*\(rf\.permafrost > 0 && !isMicro\)/, '超凡徽记必须被 isMicro 跳过');
    assert.ok(countOf(code, 'isMicro ?') >= 5, `isMicro 必须有简化分支（实测 ${countOf(code, 'isMicro ?')} 处）`);

    // 穿透长矛 arrow 分支参数不得被缩略图优化顺手改掉
    const longCount = countOf(code, 'r * 1.92');
    const wingCount = countOf(code, 'r * 0.44');
    assert.ok(longCount >= 6, `穿透长矛 r*1.92 枪尖参数必须保留（实测 ${longCount} 处）`);
    assert.ok(wingCount >= 3, `穿透长矛 r*0.44 破风斜翼参数必须保留（实测 ${wingCount} 处）`);
    assert.match(code, /ctx\.moveTo\(r \* 1\.92, 0\)/, '穿透长矛必须仍以 r*1.92 为枪尖');
});

check('C7 缓存戳：sw.js >= v20261208-v169 且 index.html 15 处与之对齐', () => {
    const sw = read('sw.js');
    const ver = sw.match(/const CACHE_VERSION = '([^']+)'/);
    assert.ok(ver, 'sw.js 必须声明 CACHE_VERSION');
    // 与 v167 / v168 同口径：只锁下限，避免升 v170/v171 时误报（版本戳仍由发布流程负责升位）
    const m = ver[1].match(/^v(\d{8})-v(\d+)$/);
    assert.ok(m, `CACHE_VERSION 必须形如 vYYYYMMDD-vN（实测 ${ver[1]}）`);
    assert.ok(Number(m[2]) >= 169, `sw.js CACHE_VERSION 版本号必须 >= 169（实测 ${ver[1]}）`);
    const stamp = `${m[1]}-v${m[2]}`;

    const html = read('index.html');
    const aligned = countOf(html, `?v=${stamp}`);
    assert.equal(aligned, 15, `index.html 必须有 15 处 ?v=${stamp}（实测 ${aligned}）`);
    const stale = [...html.matchAll(/\?v=(\d{8}-v\d+)/g)].map((x) => x[1]).filter((v) => v !== stamp);
    assert.deepEqual(stale, [], `index.html 不得残留与 sw.js 不一致的缓存戳（实测异常 ${stale.join(',')}）`);
});

/* ──────────────────────────────────────────────────────────────────────────── */
const failed = results.filter((r) => !r.ok);
console.log('');
console.log(`[validate_v169_p1_fever_anvil_boss_shop_orb_book] ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) {
    console.error(`[validate_v169_p1_fever_anvil_boss_shop_orb_book] FAILED: ${failed.map((f) => f.name).join(' | ')}`);
    process.exit(1);
}
console.log('ALL 7 VER 16.9 P1 CHECKS PASSED.');
