/**
 * tests/validate_v150_master_redesign.mjs — Ver 15.0 统一组件库 / 零遮挡安全区 / 5 档金属弹珠 /
 * 1–5 层自带属性 / 动态 N 槽接球 / 风剑回归 / 精准锻铁符文台 全链路验收
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// 无头环境最小 DOM 桩（部分模块在 import 时即挂载 window/document 全局）
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: (fn) => setTimeout(fn, 16),
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
}
if (typeof globalThis.document === 'undefined') {
    const el = () => ({
        style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild() {}, removeChild() {}, remove() {}, insertBefore() {}, setAttribute() {}, getAttribute() { return null; },
        addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
        getBoundingClientRect() { return { left: 0, top: 0, right: 375, bottom: 667, width: 375, height: 667 }; },
        getContext() { return null; },
    });
    globalThis.document = {
        documentElement: el(),
        head: el(),
        body: el(),
        getElementById() { return null; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        createElement() { return el(); },
        addEventListener() {},
        removeEventListener() {},
    };
}

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

// ── 1. 战斗炮台零遮挡安全区（四视口数学恒成立） ──
{
    const { getCombatPlayfieldMetrics } = await import('../src/utils/emitter_geometry.js');
    const viewports = [[375, 667], [390, 844], [480, 853], [405, 720], [320, 568], [768, 1024]];
    for (const [w, h] of viewports) {
        const m = getCombatPlayfieldMetrics(w, h);
        assert.ok(
            m.cannonRect.bottom <= m.dockRect.top - 8,
            `${w}×${h}: 炮台底 ${m.cannonRect.bottom} 必须 <= 底栏顶 ${m.dockRect.top} - 8`
        );
        assert.ok(m.defeatLineY < m.cannonY, `${w}×${h}: 防线必须在炮台上方`);
        assert.ok(m.dockHeight === 96 || m.dockHeight === 108, `${w}×${h}: 底栏必须锁 96/108px`);
        assert.ok(m.cannonRect.bottom <= h - 96, `${w}×${h}: 炮台不得侵入底栏`);
    }
    // 反例：旧的硬编码 H-80 在 375×667 必然侵入 ≤571 的底栏顶
    assert.ok((667 - 80) + 16 > 667 - 96, '旧硬编码 cannonY=H-80 必然侵入底栏（回归对照）');
    ok('1/9 战斗炮台零遮挡安全区：6 视口 100% 满足 cannonRect.bottom <= dockRect.top - 8');
}

// ── 2. 统一 5 档金属立体弹珠渲染器 ──
{
    const {
        MARBLE_TIER_ORDER, MARBLE_TIER_SPEC, drawMetallicMarble, resolveMarbleTier,
        getMetallicMarbleCanvas,
    } = await import('../src/render/marble_craft_renderer.js');
    assert.deepEqual([...MARBLE_TIER_ORDER], ['common', 'rare', 'epic', 'legendary', 'transcendent']);
    assert.equal(MARBLE_TIER_SPEC.common.label, '普通');
    assert.equal(MARBLE_TIER_SPEC.rare.label, '稀有');
    assert.equal(MARBLE_TIER_SPEC.epic.label, '史诗');
    assert.equal(MARBLE_TIER_SPEC.legendary.label, '传说');
    assert.equal(MARBLE_TIER_SPEC.transcendent.label, '超凡');
    // 世界坐标固定光影：仅内核实心纹理随 rot 转动，高光/阴影层在被 restore 之后绘制
    const src = readText('src/render/marble_craft_renderer.js');
    const rotCalls = (src.match(/ctx\.rotate\(rot\)/g) || []).length;
    assert.equal(rotCalls, 1, '自转只允许作用于内核纹理一次（严禁旋转整个世界光影）');
    const rotIdx = src.indexOf('ctx.rotate(rot)');
    const hiIdx = src.indexOf('Layer 7');
    assert.ok(hiIdx > rotIdx, '左上主高光必须在自转 restore 之后绘制');
    assert.ok(/ctx\.rotate\(rot\)[\s\S]{0,1400}?ctx\.restore\(\)/.test(src), '自转必须被 restore 收口，不得污染高光');

    // 5 档 tier 解析
    assert.equal(resolveMarbleTier('common'), 'common');
    assert.equal(resolveMarbleTier('legendary'), 'legendary');
    assert.equal(resolveMarbleTier({ miracle: true }), 'transcendent');
    assert.equal(resolveMarbleTier({ innateStacks: 2 }), 'rare');
    assert.equal(resolveMarbleTier({ innateStacks: 5 }), 'transcendent');

    // 无头 Canvas mock 跑通 5 档绘制
    let drawCalls = 0;
    const mkGrad = () => ({ addColorStop() {} });
    const ctx = new Proxy({}, {
        get(_t, prop) {
            if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return mkGrad;
            if (prop === 'canvas') return { width: 64, height: 64 };
            if (typeof prop === 'string') return () => { drawCalls++; };
            return undefined;
        },
        set() { return true; },
    });
    for (const tier of MARBLE_TIER_ORDER) {
        drawMetallicMarble(ctx, { x: 32, y: 32, radius: 24, type: 'damage', tier, rot: 1.2, time: 0.4 });
    }
    assert.ok(drawCalls > 200, `5 档金属弹珠必须产生足量真实绘制调用（实测 ${drawCalls}）`);
    assert.equal(typeof getMetallicMarbleCanvas, 'function');
    ok('2/9 统一 5 档金属立体弹珠渲染器（普通/稀有/史诗/传说/超凡 + 世界坐标锁光）验证通过');
}

// ── 3. 全弹珠（含传奇/超凡）自带 1–5 层对应属性 ──
{
    const { resolveMarbleInnateStacks, getMarbleInnateCollected, resolveMarbleTier } = await import('../src/render/marble_craft_renderer.js');
    const types = ['pyro', 'cryo', 'lightning', 'bounce', 'pierce', 'scatter', 'venom', 'overcharge', 'echo', 'laser', 'wind', 'flying_sword', 'rainbow', 'matryoshka', 'explosive', 'resonance'];
    // [Ver 17.1] laser / overcharge / echo 是不可堆叠的单层特殊属性：任何稀有度都只落 1 层
    const SINGLE_LAYER_TYPES = new Set(['laser', 'overcharge', 'echo']);
    for (const type of types) {
        for (let n = 1; n <= 5; n++) {
            const tier = ['common', 'rare', 'epic', 'legendary', 'transcendent'][n - 1];
            const stacks = resolveMarbleInnateStacks({ type, rarity: tier });
            if (SINGLE_LAYER_TYPES.has(type)) {
                assert.equal(stacks, 1, `${type} @${tier} 是单层特殊属性，自带层数必须为 1（实测 ${stacks}）`);
            } else {
                assert.equal(stacks, n, `${type} @${tier} 自带层数应为 ${n}`);
            }
            const collected = getMarbleInnateCollected(type, n);
            assert.ok(Array.isArray(collected), `${type} 自带层必须可编译为 collected 列表`);
            if (type === 'white' || type === 'normal') {
                assert.equal(collected.length, 0);
            } else if (SINGLE_LAYER_TYPES.has(type)) {
                assert.equal(collected.length, 1, `${type} 单层特殊属性必须恰好写入 1 层（实测 ${collected.length}）`);
            } else if (type !== 'rainbow' && type !== 'matryoshka' && type !== 'explosive' && type !== 'resonance' && type !== 'flying_sword') {
                assert.equal(collected.length, n, `${type} 必须写入 ${n} 层`);
            }
        }
    }
    assert.equal(resolveMarbleInnateStacks('white', { rarity: 'common' }), 1);
    const entitiesSrc = readText('src/entities.js');
    assert.ok(entitiesSrc.includes('innateStacks'), 'MarbleDefinition 必须携带 innateStacks 字段');
    ok('3/9 全弹珠（含传说/超凡）1–5 层自带属性 100% 准确编译（16 类型 × 5 档 = 80 组合）');
}

// ── 4. 动态 N 槽接球装置（3–8 槽弹性 + 100% 强制滚槽） ──
{
    const { render_system } = await import('../src/render_system.js');
    for (const n of [3, 4, 5, 6, 7, 8]) {
        const fakeGame = {
            width: 375, height: 667, boardBottomY: 400,
            marbleQueue: Array.from({ length: n }, () => ({ damage: 1 })),
            gatheringSessions: [], _gatheringCatcherSlots: [], bottomRewardZones: [],
        };
        const layout = render_system.render_getGatheringCatcherLayout.call(fakeGame);
        assert.ok(Array.isArray(layout.slots), `N=${n} 必须返回槽位数组`);
        assert.equal(layout.slots.length, n, `N=${n} 槽位数量必须动态等于 ${n}（严禁硬编码 3）`);
        assert.ok(layout.catchTriggerY > 0 && layout.catchTriggerY < 667, `N=${n} 必须有有效接球线`);
        const xs = layout.slots.map(s => s.x);
        assert.equal(new Set(xs).size, n, `N=${n} 槽位横向不得重叠`);
        assert.ok(xs.every(x => x > 0 && x < 375), `N=${n} 槽位必须全部在舞台内`);
    }
    const phaseSrc = readText('src/game_phase.js');
    assert.ok(phaseSrc.includes('_beginBallCatchRoll'), '必须存在物理滚槽实现');
    // 关键回归：不再以 result 真假作为是否接球的闸门
    assert.equal(/if\s*\(\s*!result\s*\)\s*\{?[\s\S]{0,200}_beginBallCatchRoll/.test(phaseSrc), false,
        '严禁 result 为空时跳过接球滚槽');
    assert.ok(/result\s*===\s*'finished'\)?\s*\|[\s\S]{0,140}catchTriggerY/.test(phaseSrc),
        '触达接球线或 finished 都必须 100% 强制截获滚槽');
    ok('4/9 动态 N 槽接球装置（3–8 槽零重叠）与 100% 强制物理滚槽验证通过');
}

// ── 5. 精准锻铁符文台（12 碎片起炉 + 元素偏置 + 收缩甜区 + 超锻双池 + 失手全毁） ──
{
    const F = await import('../src/combat/rune_forging.js');
    assert.equal(F.RUNE_FORGE_FRAGMENT_COST, 12);
    // 空炉/不足严格拒绝
    const poor = F.createRuneForgeSession();
    const refused = F.igniteRuneForge(poor, { runFragments: 11 });
    assert.equal(refused.ok, false, '11 碎片必须拒绝起炉');
    assert.equal(refused.reason, 'empty_furnace');
    assert.equal(poor.phase, 'prepare', '拒绝起炉后必须保持准备态（零产出）');

    // 足燃料起炉 + 扣费
    const game = { runFragments: 30 };
    const session = F.createRuneForgeSession({ catalysts: [{ type: 'pyro' }, { type: 'pyro' }, { type: 'cryo' }] });
    const ignited = F.igniteRuneForge(session, game);
    assert.equal(ignited.ok, true);
    assert.equal(game.runFragments, 18, '起炉必须精确扣除 12 碎片');

    // 元素定向偏置超线性单调
    const w0 = F.computeElementBiasWeights([]).weights || F.computeElementBiasWeights([]);
    const w1 = F.computeElementBiasWeights([{ type: 'pyro' }]);
    const w2 = F.computeElementBiasWeights([{ type: 'pyro' }, { type: 'pyro' }]);
    const pickWeight = (b) => {
        const weights = b.weights || b;
        return Number(weights.pyro ?? weights['pyro'] ?? 0);
    };
    assert.ok(pickWeight(w1) > pickWeight(w0), '放入 1 颗火弹珠必须提升火元素权重');
    assert.ok(pickWeight(w2) > pickWeight(w1), '放入 2 颗火弹珠必须继续超线性提升');

    // 收缩甜区：48% → 38% → 30%
    assert.deepEqual(F.STAGE1_STRIKE_CURVE.map(c => c.width), [0.48, 0.38, 0.30]);
    // 超锻：22% → 15% → 10% → 6.5%
    assert.deepEqual(F.STAGE2_OVERFORGE_CURVE.map(c => Math.round(c.width * 1000) / 1000), [0.22, 0.15, 0.10, 0.065]);

    // 阶段一：连续 3 次极淬达标 → 成型 T0 可收锤
    let guard = 0;
    while (session.phase === 'stage1' && guard++ < 8) {
        F.strikeRuneAnvil(session, session.sweetSpot.center, { rng: () => 0.5 });
    }
    assert.equal(session.phase, 'stage2', '阶段一必须能通过精准锤击达标进入阶段二');
    assert.ok(session.canClaim === true);
    assert.ok(session.currentRune && session.currentRune.rarity, '成型符文必须带稀有度');

    // 阶段二：砸偏即全毁归零
    const before = session.phase;
    const shattered = F.strikeRuneAnvil(session, 0.001, { rng: () => 0.5 });
    assert.equal(before, 'stage2');
    assert.equal(session.phase, 'shattered', '超锻失手必须全毁');
    assert.equal(shattered.outcome, 'shattered');
    assert.ok(session.shatteredLoss && session.shatteredLoss.fragments === 12, '全毁必须记录 12 碎片损失');
    assert.equal(session.currentRune, null);

    // 双池严格单调不降级（稀有度 × 等级 复合价值随 T0→T4 单调）
    const matrix = F.TIER_POOL_MATRIX;
    const value = (row) => F.RUNE_VALUE_TABLE[row.rarity][row.level];
    const minValue = (tier) => Math.min(...matrix[tier].map(value));
    const tiers = ['T0', 'T1', 'T2', 'T3', 'T4'];
    for (let i = 1; i < tiers.length; i++) {
        assert.ok(minValue(tiers[i]) >= minValue(tiers[i - 1]),
            `${tiers[i]} 池最低价值 ${minValue(tiers[i])} 不得低于 ${tiers[i - 1]} 池 ${minValue(tiers[i - 1])}`);
    }
    assert.ok(matrix.T4.some(r => r.rarity === 'legendary' && r.level === 3), 'T4 必须可命中传说 Lv3 神匠绝品');

    const uiSrc = readText('src/ui/rune_anvil_ui.js');
    assert.ok(uiSrc.includes('openRuneAnvilForge') && uiSrc.includes('3350'), '锻铁台必须挂载 L4 z-index:3350 覆层');
    const stripLineComments = stripComments;
    assert.ok(!/["'`]L1["'`]/.test(stripLineComments(uiSrc)), '锻铁台严禁渲染 "L1" 贴字');
    const launcherSrc = readText('src/ui/rune_launcher.js');
    assert.ok(launcherSrc.includes('rune-anvil-entry-btn') && launcherSrc.includes('⚒️ 符文锻铁台'));
    assert.ok(!/["'`]L1["'`]/.test(stripLineComments(launcherSrc)), '炼金台严禁 "L1" 贴字');
    ok('5/9 精准锻铁符文台（12 碎片燃料/元素超线性偏置/48→38→30% 收缩/22→15→10→6.5% 超锻/失手全毁/双池单调）验证通过');
}

// ── 6. 风 4 锚点风阵 + 飞剑母→子剑群 + 万剑归宗 ──
{
    const projectileSrc = readText('src/entities/projectile.js');
    assert.ok(projectileSrc.includes('_windAnchorsDropped'), '疾风必须保留 4 锚点风阵投放');
    assert.ok(/_getEffectiveWindRank\s*\(/.test(projectileSrc));
    assert.ok(projectileSrc.includes('_spawnMotherLinkedSonSword'), '飞剑必须保留母→子剑群');
    assert.ok(projectileSrc.includes('performSlashAttack'), '飞剑必须保留斩击/俯冲');
    assert.ok(!/instantPop\s*=\s*true/.test(projectileSrc) || projectileSrc.includes('maxPerShot'), '不得回退为 Rank1 秒爆无风阵');
    const cfgSrc = readText('src/config.js');
    assert.ok(cfgSrc.includes('specialMutationMult'), '必须保留特殊形态变异倍率配置');
    const ammoRefinement = readText('src/combat/ammo_refinement.js');
    assert.ok(ammoRefinement.includes('wind'), '精炼形态必须保留 wind');
    ok('6/9 疾风 4 锚点风阵 + 飞剑母子剑群/万剑归宗斩击回归验证通过');
}

// ── 7. 真理之书 / 技能页 / 零 "L1" ──
{
    const { Z_INDEX } = await import('../src/ui/kit/tokens.js');
    assert.ok(Z_INDEX.TRUTH_BOOK_OVERLAY > Z_INDEX.BULLET_ANATOMY, '真理之书跨浮层必须高于弹药解剖');
    assert.ok(Z_INDEX.TOAST > Z_INDEX.TRUTH_BOOK_OVERLAY, 'Toast 必须高于真理之书');
    assert.equal(Z_INDEX.ANVIL_FORGE, 3350);

    const primitives = readText('src/ui/kit/primitives.js');
    const tokensCss = readText('src/ui/kit/tokens.css');
    const cardRule = tokensCss.match(/^\.alch-skill-card-main\s*\{[\s\S]*?\n\}/m);
    assert.ok(cardRule, '必须提供 .alch-skill-card-main 统一技能卡样式');
    const minH = Number((cardRule[0].match(/min-height:\s*([\d.]+)px/) || [])[1] || 999);
    assert.ok(minH <= 64, `技能卡主行必须收敛为 ≤64px 紧凑卡（实测 ${minH}px）`);

    const uiSystem = readText('src/ui_system.js');
    assert.ok(uiSystem.includes('_overlayTruthBookOpen') || uiSystem.includes('ui_openTruthBook'), '真理之书必须可从浮层直开');
    assert.ok(uiSystem.includes('data-nwd-anvil'), '工坊整备必须提供锻铁台直达入口');

    const entitiesSrc = readText('src/entities.js');
    const runeLootMatch = entitiesSrc.match(/class RuneLoot \{[\s\S]*?\n\}/);
    assert.ok(runeLootMatch, '必须存在 RuneLoot');
    assert.ok(!/["'`]L1["'`]/.test(stripComments(runeLootMatch[0])), '掉落符文严禁绘制 "L1" 文字');
    assert.ok(!/fillText\(\s*['"`]Lv\.?\d/.test(stripComments(runeLootMatch[0])), '掉落符文严禁绘制 Lv.N 文字');
    ok('7/9 真理之书 ≥ 弹药解剖 Z 序、技能卡 ≤64px 瘦身、掉落符文零 "L1"/"Lv.N" 文字验证通过');
}

// ── 8. 暗黑炼金全链音效 + AudioContext 自动恢复 ──
{
    const { audio } = await import('../src/audio.js');
    const required = [
        'playGachaShakerClink', 'playGachaExpressRail', 'playCatchSlotLatch',
        'playRuneShardPickup', 'playAnvilIgnite', 'playAnvilStrike',
        'playAnvilQuenchUpgrade', 'playAnvilShatter',
    ];
    for (const fn of required) {
        assert.equal(typeof audio[fn], 'function', `缺少音效方法 ${fn}`);
    }
    // 调用不得抛错（无 AudioContext 环境需静默降级）
    audio.playGachaShakerClink(0.8);
    audio.playGachaExpressRail(1);
    audio.playCatchSlotLatch(0, -0.4);
    audio.playRuneShardPickup(2, 'elite');
    audio.playAnvilIgnite(1);
    audio.playAnvilStrike(0, true);
    audio.playAnvilShatter();

    const audioSrc = readText('src/audio.js');
    assert.ok(/state\s*===\s*'suspended'/.test(audioSrc), '必须检测 suspended 状态');
    assert.ok(/\.resume\(\)/.test(audioSrc), '必须在用户手势后自动 resume AudioContext');
    ok('8/9 全链暗黑炼金音效（抽弹/直通/接球/碎晶/锻铁/全毁）与 AudioContext 自动恢复验证通过');
}

// ── 9. 版本号 / 缓存一致性 / 音频分轨就绪 ──
{
    const indexHtml = readText('index.html');
    const swJs = readText('sw.js');
    assert.ok(/Ver 1[5-9]\.\d+/.test(indexHtml), 'index.html 必须 >= Ver 15.0');
    const htmlV = indexHtml.match(/\?v=(20\d{6}-v[\w.]+)/);
    const swV = swJs.match(/CACHE_VERSION\s*=\s*'v(20\d{6}-v[\w.]+)'/);
    assert.ok(htmlV && swV && htmlV[1] === swV[1], `index.html(${htmlV?.[1]}) 与 sw.js(${swV?.[1]}) 版本必须一致`);
    assert.ok(Number((swV[1].match(/v(\d{3})$/) || [])[1] || 0) >= 150, `sw.js 缓存版本必须 >= v150 (实测 ${swV[1]})`);

    const manifest = JSON.parse(readText('assets/audio/manifest.json'));
    const stems = manifest.stems || {};
    const bgmStems = ['sanctuary', 'combat', 'boss_calm', 'boss_rage'].filter(k => stems[k] && (stems[k].url || stems[k].path));
    assert.equal(bgmStems.length, 4, `4 条 Suno v6 BGM 分轨必须就绪（实测 ${bgmStems.length}/4）`);
    for (const key of bgmStems) {
        const url = stems[key].url || stems[key].path;
        assert.ok(fs.existsSync(path.join(ROOT, url.replace(/^\.?\//, ''))), `分轨文件必须存在：${url}`);
    }

    const kitFiles = ['src/ui/kit/tokens.css', 'src/ui/kit/tokens.js', 'src/ui/kit/icon_registry.js', 'src/ui/kit/primitives.js'];
    for (const f of kitFiles) assert.ok(fs.existsSync(path.join(ROOT, f)), `缺少统一组件库文件 ${f}`);
    ok('9/9 Ver 15.0 版本号一致 + 4/4 BGM 分轨实体存在 + 组件库四层文件齐备验证通过');
}

console.log(`\nALL ${passed}/9 VER 15.0 MASTER REDESIGN CHECKS PASSED.`);
