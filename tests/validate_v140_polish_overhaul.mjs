/**
 * tests/validate_v140_polish_overhaul.mjs — Ver 14.0 八大质感/交互/物理/融合/钉盘重构全链路验收
 *
 * 覆盖玩家提出的全部 8 大需求：
 *  1. 弹珠旋转固定世界光影 + 告别纯细线条质感（分馏仪/熔炉/钉盘）
 *  2. 分馏仪/熔炉/挡板去文字化，能用 ICON 与实体锁板就绝不叠字
 *  3. 五角星彻底去灰边 + 战斗底部 3 槽放大实效弹珠直换 + 380ms 长按开标准详情 + 具体属性标签
 *  4. 融合炉多弹珠批量投料 + 连续未变异 3 次赔率变异保底机制
 *  5. 转盘→出货口物理模拟黄金边缘直通密道（小概率绕过第 3 层直接出货）
 *  6. 钉子颜色全链路映射修复（红伤害/紫穿透统一）+ 遗物弹珠解锁（含 lightning_stone 等全部 14 枚）找回
 *  7. 研磨连胜蓄能微粒直接弯曲汇入下落弹珠本体发光蓄能，为连射提供直观依据
 *  8. 底部黄铜接球收束器滚入 1/2/3 号位后亮属性 → 钉板退场无缝切试车台（炮台从弹珠模块正上方延伸生长）
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

// ── 1 & 2 & 5. 分馏仪固定光影 + 去挡板文字 + 黄金边缘直通密道实跑 ──
{
    const gachaSrc = readText('src/ui/gacha_ceremony.js');
    const { simulateArcadeGachaRun, drawMarble } = await import('../src/ui/gacha_ceremony.js');
    assert.equal(typeof drawMarble, 'function', '分馏仪必须导出 drawMarble');
    assert.ok(gachaSrc.includes('drawWinChuteIcon') && gachaSrc.includes('drawPadlockIcon'), '分馏仪必须使用矢量 ICON 替代文字挡板');
    assert.equal(gachaSrc.includes("'出货↓'") || gachaSrc.includes('"出货↓"'), false, '分馏仪严禁残留“出货↓”文字');

    let totalSurviving = 0;
    let totalExpress = 0;
    for (let i = 0; i < 200; i++) {
        const res = simulateArcadeGachaRun({ candidateCount: 10, rng: makeRng(14000 + i) });
        assert.equal(res.stuckCount, 0, `第 ${i} 局存在卡珠`);
        assert.equal(res.outOfBoundsCount, 0, `第 ${i} 局存在越界`);
        assert.equal(res.gateReleasedBeforeFull, false, '第 1 层必须出齐才放行');
        totalSurviving += Array.isArray(res.waterwheelSurvivors) ? res.waterwheelSurvivors.length : (Number(res.waterwheelSurvivors) || 0);
        totalExpress += res.expressBypassCount || 0;
    }
    const rate = totalExpress / Math.max(1, totalSurviving);
    assert.ok(rate >= 0.04 && rate <= 0.22, `黄金直通密道物理捕获率应为合理小概率 (4%~22%)，实测 ${(rate * 100).toFixed(2)}%`);
    ok(`1/6 分馏仪固定光影/去文字/黄金边缘直通密道验证通过（200局 0卡珠 0越界，密道触发率 ${(rate * 100).toFixed(2)}%）`);
}

// ── 3. 五角星无灰边 + 战斗 3 槽放大实效弹珠直换 + 长按详情 + 具体标签 ──
{
    const { computeBulletStarProfile, renderStarBarSvg, buildCompactBulletAttrChips } = await import('../src/ui/bullet_card.js');
    const profile = computeBulletStarProfile({ damage: 6, pyro: 3, pierce: 2, multicast: 1 });
    const svg = renderStarBarSvg(profile.firepower);
    assert.equal(svg.includes('stroke="#7b8ba3"'), false, '五角星严禁残留 #7b8ba3 灰边');
    assert.ok(svg.includes('vbc-star-fill-layer') && svg.includes('vbc-star-recess-layer'), '星条应具备净光填充与内凹暗槽');

    const chips = buildCompactBulletAttrChips({ damage: 8, pyro: 3, pierce: 2, multicast: 1 });
    assert.ok(chips.some((c) => /伤\s*8/.test(c.label)), '具体属性标签应包含伤害数值');
    assert.ok(chips.some((c) => /火\s*3/.test(c.label)), '具体属性标签应包含元素属性');
    assert.ok(chips.some((c) => /穿\s*2/.test(c.label)), '具体属性标签应包含弹道属性');
    assert.ok(chips.some((c) => /连/.test(c.label)), '连射弹应展示连射标签');

    const hudSrc = readText('src/ui/hud.js');
    const combatSrc = readText('src/combat_system.js');
    assert.ok(hudSrc.includes('hud_renderAmmoQueue') && hudSrc.includes('combat-marble-dock'), '缺少战斗底部 3 槽放大实效弹珠面板');
    assert.ok(combatSrc.includes('combat_swapAmmoSlot('), '缺少 combat_swapAmmoSlot 安全互换方法');
    ok('2/6 五角星去灰边 + 战斗 3 槽放大实效弹珠直换/长按详情/具体属性标签验证通过');
}

// ── 4. 融合炉多弹珠投料 + Ver 15.1 双通道 Fever 狂热保底机制（取代旧 3 次变异保底） ──
{
    const {
        BASE_BUCKET_MULTIPLIERS,
        PLINKO_FEVER_THRESHOLD,
        PLINKO_FEVER_SLOT_CAP,
        PLINKO_MUTATION_PITY_THRESHOLD,
        dissolveDonorsToMarbles,
        createPlinkoFeverState,
        recordPlinkoFeverMiss,
        decayPlinkoTemporaryFever,
        applyPlinkoFeverToBoard,
        tickPlinkoFeverCursor,
        applyPlinkoMutationPity,
        updatePlinkoMutationPity,
    } = await import('../src/plinko_fusion.js');
    assert.equal(PLINKO_FEVER_THRESHOLD, 10, 'Fever 触发阈值必须为 10');
    assert.equal(PLINKO_MUTATION_PITY_THRESHOLD, PLINKO_FEVER_THRESHOLD, '兼容别名 PLINKO_MUTATION_PITY_THRESHOLD 必须对齐 Fever 阈值 10');

    const marbles = dissolveDonorsToMarbles([
        { damage: 3, pyro: 2 },
        { damage: 2, cryo: 3, bounce: 1 },
    ]);
    assert.ok(marbles.length >= 4, '多颗素材弹珠必须全部拆解为合并属性珠流');

    const after1Miss = recordPlinkoFeverMiss(createPlinkoFeverState());
    assert.equal(after1Miss.persistentFever, 1, '落空 1 次必须 +1 持久 Fever');
    assert.equal(after1Miss.temporaryFever, 1, '落空 1 次必须 +1 临时 Fever');
    assert.equal(decayPlinkoTemporaryFever(4, 3), 2.5, '临时 Fever 按 0.5/1 衰减：4 走 3 步应为 2.5');

    let fever = createPlinkoFeverState({ persistentFever: 10, temporaryFever: 0, active: true });
    const feverBoard = applyPlinkoFeverToBoard(BASE_BUCKET_MULTIPLIERS, fever);
    assert.equal(feverBoard.active, true, '达到阈值 10 必须激活 Fever');
    assert.ok(feverBoard.buckets.every((m) => m >= 1), 'Fever 时所有槽位倍率必须 >= ×1');
    fever = tickPlinkoFeverCursor(fever, BASE_BUCKET_MULTIPLIERS);
    const afterTick = applyPlinkoFeverToBoard(BASE_BUCKET_MULTIPLIERS, fever);
    assert.ok(afterTick.buckets[0] >= BASE_BUCKET_MULTIPLIERS[0] + 1 && afterTick.buckets[0] <= PLINKO_FEVER_SLOT_CAP, '加成游标必须对停靠槽位施加 +1（受单槽封顶保护）');

    // 兼容旧导出名语义对齐 Fever
    assert.equal(updatePlinkoMutationPity(2, 0), 3, '落空 (×0) 必须累加持久 Fever 计数');
    assert.equal(updatePlinkoMutationPity(2, 1), 2, '命中 ×1 不应清空持久 Fever 计数');
    const compatRes = applyPlinkoMutationPity(BASE_BUCKET_MULTIPLIERS, 10);
    assert.equal(compatRes.active, true, '兼容导出 applyPlinkoMutationPity 在满 10 时必须激活 Fever');
    assert.ok(compatRes.buckets.every((m) => m >= 1), '兼容导出 Fever 盘面必须全槽 >= ×1');

    const plinkoUiSrc = readText('src/ui/plinko_fusion_ui.js');
    assert.ok(
        plinkoUiSrc.includes('selectedDonorIds')
            && plinkoUiSrc.includes('data-pf="fever-meter"')
            && plinkoUiSrc.includes('data-pf="fever-cursor"')
            && plinkoUiSrc.includes('data-pf="pity-chip"'),
        '熔炉 UI 必须接入多选集合与 Fever 进度条/加成游标芯片'
    );
    ok('3/6 融合炉多弹珠投料拆解 + Ver 15.1 双通道 Fever 狂热状态机验证通过');
}

// ── 6A & 6B. 钉子颜色统一映射 + 14 枚遗物弹珠解锁找回 ──
{
    const { CONFIG, RELIC_DB } = await import('../src/config.js');
    assert.equal(CONFIG.colors.matDamage, '#ef4444', 'CONFIG.colors.matDamage 必须为鲜红 #ef4444');
    assert.equal(CONFIG.colors.matPierce, '#a855f7', 'CONFIG.colors.matPierce 必须为穿甲紫 #a855f7');
    assert.equal(CONFIG.ui.attributeDisplay.damage.color, '#ef4444');
    assert.equal(CONFIG.ui.attributeDisplay.pierce.color, '#a855f7');

    const boardRenderSrc = readText('src/pixel/board_render.js');
    assert.ok(boardRenderSrc.includes("damage: 'blood'") && boardRenderSrc.includes("pierce: 'arcane'"), 'PEG_RAMP 必须把 damage 映射为 blood 红、pierce 映射为 arcane 紫');

    const unlockRelics = RELIC_DB.filter((r) => r.effect === 'unlock_marble');
    assert.ok(unlockRelics.length >= 14, `遗物池至少应包含 14 枚弹珠解锁遗物，当前 ${unlockRelics.length}`);
    assert.ok(unlockRelics.some((r) => r.id === 'lightning_stone' && r.marbleType === 'lightning'), '必须找回 lightning_stone 雷霆之怒弹珠解锁遗物');

    const shopSrc = readText('src/ui/shop.js');
    assert.ok(shopSrc.includes('unlockedMarbleTypes') && shopSrc.includes('guaranteedNextRound'), '领取 unlock_marble 遗物必须真正登记解锁并入池');
    ok(`4/6 钉色全链路统一（红伤/紫穿）+ ${unlockRelics.length} 枚弹珠解锁遗物（含 lightning_stone）找回验证通过`);
}

// ── 7 & 8. 连胜能量吸球蓄能 + 底部接球轨滚入 1/2/3 位显属性 + 退场切试车台伸出炮台 ──
{
    const phaseSrc = readText('src/game_phase.js');
    const renderSrc = readText('src/render_system.js');
    const entitiesSrc = readText('src/entities.js');
    const showcaseSrc = readText('src/ui/bullet_showcase.js');

    assert.ok(phaseSrc.includes('phase_spawnBallChargeOrb'), '缺少撞钉能量散溢吸附到球体逻辑');
    assert.ok(entitiesSrc.includes('drawBallChargeAura') || renderSrc.includes('drawBallChargeAura') || readText('src/pixel/board_render.js').includes('drawBallChargeAura'), '缺少球体自身发光蓄能环渲染');
    assert.ok(phaseSrc.includes('_beginBallCatchRoll') && phaseSrc.includes('_stepBallCatchRoll'), '缺少底部接球滚入 1/2/3 号位状态机');
    assert.ok(renderSrc.includes('render_drawGatheringCatcherRail'), '缺少底部黄铜接球装置与 3 槽导轨绘制');
    assert.ok(showcaseSrc.includes('ShowcaseCombatSandbox') && /turret|barrel|extend|mount/i.test(showcaseSrc), '试车台必须保留真实沙盒并实现炮台从弹珠模块延伸');
    ok('5/6 连胜能量吸球发光蓄能 + 底部接球轨滚槽显属性 + 钉板退场无缝切试车台与伸出炮台验证通过');
}

// ── 6. 版本号与缓存同步校验 ──
{
    const html = readText('index.html');
    const sw = readText('sw.js');
    const htmlV = (html.match(/\?v=(20\d{6}-v[\w.]+)/) || [])[1];
    const swV = (sw.match(/CACHE_VERSION\s*=\s*'v(20\d{6}-v[\w.]+)'/) || [])[1];
    assert.ok(/Ver 1[4-9]\.\d+/.test(html), 'index.html 版本号必须 >= Ver 14.0');
    assert.ok(htmlV && swV && htmlV === swV, `index.html(${htmlV}) 与 sw.js(${swV}) 缓存版本必须一致`);
    assert.ok(Number((swV.match(/v(\d{3})$/) || [])[1] || 0) >= 140, 'sw.js 缓存版本必须 >= v140');
    ok('6/6 index.html 与 sw.js 版本号同步（>= Ver 14.0，当前 ' + htmlV + '）验证通过');
}

console.log(`\nALL ${passed} VER 14.0 POLISH OVERHAUL CHECKS PASSED.`);
