import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, appendChild() {} }),
        body: { classList: { contains: () => false } },
    };
}

const ROOT = path.resolve('D:/_project/echo-alchemist-v2-1766564886');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('[validate_v168_p0_diegetic_hitstop_cannon] Running...');

// 1. index.html 与 workshop_hall_diegetic.css 引用的所有本地 CSS / 图片均存在于磁盘，且缓存戳 >= v20261208-v168
{
    const html = read('index.html');
    const sw = read('sw.js');
    const swVer = sw.match(/CACHE_VERSION\s*=\s*'v20261208-v(\d+)'/);
    assert.ok(swVer && Number(swVer[1]) >= 168, `sw.js CACHE_VERSION 必须 >= v20261208-v168（实得 ${swVer?.[0]}）`);

    const htmlRefs = [...html.matchAll(/(?:src|href)="((?!http|#|data:|mailto:)[^"$?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
    assert.ok(htmlRefs.includes('src/styles/diegetic_tokens.css'), 'index.html 必须引用 diegetic_tokens.css');
    assert.ok(htmlRefs.includes('src/styles/workshop_hall_diegetic.css'), 'index.html 必须引用 workshop_hall_diegetic.css');
    for (const ref of new Set(htmlRefs)) {
        const clean = ref.replace(/^\.\//, '');
        assert.ok(fs.existsSync(path.join(ROOT, clean)), `index.html 引用的本地资源必须存在: ${clean}`);
    }

    const diegeticCss = read('src/styles/workshop_hall_diegetic.css');
    const cssUrls = [...diegeticCss.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(m => m[1]);
    assert.ok(cssUrls.some(u => u.includes('workshop_roundtable_hero_9x16.png')), 'workshop_hall_diegetic.css 必须引用 hero 底图');
    for (const u of cssUrls) {
        if (/^(https?:|data:)/.test(u)) continue;
        const resolved = path.resolve(ROOT, 'src/styles', u);
        assert.ok(fs.existsSync(resolved), `workshop_hall_diegetic.css 引用的资源必须存在: ${u}`);
    }
}

// 2. 工坊圆桌（Ver 17.0 B3 重做）：中心席 z-index >= 4、保留透明热区契约、
//    单击即进（.is-selected-glow + 240ms .is-transitioning）、顶栏不可点碎片徽章、
//    3–4 字 3D 悬浮短名；旧的铭牌条 / 两段确认条 / 假抽屉 / 旅商空席已彻底删除
{
    const hallSrc = read('src/ui/workshop_hall_ui.js');
    assert.ok(hallSrc.includes('awh-prop-btn') && hallSrc.includes('background: transparent !important'),
        '必须保留 .awh-prop-btn 透明热区契约');

    const centerMatch = hallSrc.match(/\.awh-prop-btn\.is-seat-center\s*\{[^}]*z-index:\s*(\d+)/);
    assert.ok(centerMatch && Number(centerMatch[1]) >= 4,
        `.is-seat-center z-index 必须 >= 4（实得 ${centerMatch?.[1]}）`);

    // 单击即进：选中高光 + 推进转场 + 240ms 后 chooseStation（合成事件 / 低动态 0ms 直达）
    assert.ok(/classList\??\.add\('is-selected-glow'\)/.test(hallSrc) && /classList\??\.add\('is-transitioning'\)/.test(hallSrc)
        && hallSrc.includes('}, 240);'),
        'workshop_hall_ui.js 必须实现 .is-selected-glow + .is-transitioning + 240ms 推进转场');
    assert.ok(hallSrc.includes('ev?.isTrusted !== true') && hallSrc.includes('prefers-reduced-motion: reduce'),
        '合成事件与 prefers-reduced-motion 必须 0ms 直达 chooseStation（保证全部单测不受延迟影响）');

    // 旧交互必须彻底删除：两段确认条 / 桌子底下三块铭牌 / 左下角假碎片抽屉 / 旅商空席
    for (const dead of ['.awh-armed-bar', 'awh-card-badge', 'awh-drawer-bank', 'awh-empty-seat', 'is-seat-front']) {
        assert.equal(hallSrc.includes(dead), false, `旧结构 ${dead} 必须彻底删除`);
    }

    // 碎片读数徽章上顶栏（不可点 span.awh-frag-pill，绝不再是左下角按钮）
    assert.ok(hallSrc.includes('class="awh-frag-pill"') && hallSrc.includes('<b class="awh-frag-read">'),
        '局内碎片必须以顶栏 .awh-frag-pill 徽章呈现');

    const diegeticCss = read('src/styles/workshop_hall_diegetic.css');
    // 3D 透视悬浮短名：perspective + rotateX(18deg) + 多层挤出硬阴影
    assert.ok(hallSrc.includes('.awh-prop-name') && diegeticCss.includes('perspective: 420px')
        && diegeticCss.includes('rotateX(18deg)') && diegeticCss.includes('@keyframes awhFloat3d'),
        '3D 悬浮短名必须包含 perspective(420px) + rotateX(18deg) + awhFloat3d 浮游动效');
    assert.ok(diegeticCss.includes('0 1px 0 #8a5f1f') && diegeticCss.includes('0 3px 0 #2a1804'),
        '3D 短名必须保留多层挤出硬阴影（0 1px/2px/3px 链）');

    // NPC 羊皮纸便签字号放大到 13.5px / 行高 1.45
    const whisperBlock = diegeticCss.match(/\.awh-whisper-strip\s*\{([\s\S]*?)\}/);
    assert.ok(whisperBlock && /font-size:\s*13\.5px/.test(whisperBlock[1]) && /line-height:\s*1\.45/.test(whisperBlock[1]),
        '.awh-whisper-strip 必须 font-size: 13.5px / line-height: 1.45');

    // 标题框不得再有导致文字上偏的 padding-bottom: 22px
    const titleBlock = diegeticCss.match(/\.awh-title\s*\{([\s\S]*?)\}/);
    assert.ok(titleBlock && /padding-bottom:\s*22px/.test(titleBlock[1]) === false,
        '.awh-title 严禁保留 padding-bottom: 22px（会把标题顶偏）');

    // 黑底彻底拔除：overlay 只能有一层由下至上的渐变暗纱
    assert.ok(!/background:\s*#05060a/.test(hallSrc) && !/background:\s*#05060a/.test(diegeticCss),
        '严禁残留 background: #05060a 实色暗石壁底');
    assert.ok(/linear-gradient\(to top, rgba\(4, 3, 7, 0\.9[0-9]+\) 0%/.test(hallSrc),
        '舞台必须是「由下至上由更黑到更不黑」的渐透蒙层');

    // 真正全宽流式布局：废除 390x844 固定宽高 + transform: scale
    assert.ok(hallSrc.includes('max-width: 540px') && hallSrc.includes('height: 100dvh'),
        '舞台必须 max-width: 540px + height: 100dvh 全宽流式布局');
    assert.equal(/transform:\s*scale\(var\(--awh-s\)\)/.test(hallSrc), false,
        '严禁再用 transform: scale(var(--awh-s)) 缩放 390x844 固定盒子');
}

// 3. 打击时序耦合：combat_triggerHitstop 2~4 帧、冷却门控、不碰 slowMotionTimer；震屏权重 暴击 > 弹射 > 普通
{
    const gameSysSrc = read('src/game_system.js');
    assert.ok(gameSysSrc.includes('combat_triggerHitstop(frames = 3)'), 'game_system.js 必须实现 combat_triggerHitstop');
    assert.ok(gameSysSrc.includes('this._hitstopFrames') && gameSysSrc.includes('effectiveTimeScale'),
        'sys_loop 必须通过 effectiveTimeScale 驱动顿帧恢复');

    const combatSrc = read('src/combat_system.js');
    assert.ok(combatSrc.includes('combat_triggerHitstop('), 'combat_system.js 命中链路必须触发 combat_triggerHitstop');
    assert.ok(combatSrc.includes('if (isCrit)') && combatSrc.includes('4 + dmgRatio * 2') && combatSrc.includes('1.2 + dmgRatio * 2.8') && combatSrc.includes('1.2 + dmgRatio * 1.3'),
        'combat_system.js 必须按 暴击(4~6) > 弹射(1.2~4) > 普通(1.2~2.5) 重排震屏权重');
    assert.ok(combatSrc.includes("delay: 0.012"), 'playEnemyHit 必须传入 12ms 音画延迟偏移');

    const audioSrc = read('src/audio.js');
    assert.ok(audioSrc.includes('Math.min(0.03, Number(opts?.delay)') && audioSrc.includes('freq: 1600') && audioSrc.includes('filterFreq: 2600'),
        'audio.js playEnemyHit 必须支持 delay 偏移与暴击金属 screech 瞬态');

    // 纯逻辑验证：模拟 combat_triggerHitstop 的触发与冷却
    const { game_system } = await import('../src/game_system.js');
    const mockGame = {
        phase: 'combat',
        slowMotionTimer: 0,
        _hitstopFrames: 0,
        _hitstopTotalFrames: 0,
        _hitstopCooldown: 0,
        combat_triggerHitstop: game_system.combat_triggerHitstop,
    };
    assert.equal(mockGame.combat_triggerHitstop(3), true);
    assert.equal(mockGame._hitstopFrames, 3);
    assert.equal(mockGame.slowMotionTimer, 0, 'hitstop 绝不能修改 slowMotionTimer');
    assert.equal(mockGame.combat_triggerHitstop(3), false, '冷却期间应拒绝重复触发 hitstop');
}

// 4. 暴击粒子预算豁免 + 省电模式 venomLimit >= 6
{
    const { CONFIG } = await import('../src/config.js');
    assert.ok(CONFIG.performance.low.venomLimit >= 6,
        `省电模式 venomLimit 必须 >= 6（实得 ${CONFIG.performance.low.venomLimit}）`);

    const spawnSrc = read('src/spawn_system.js');
    assert.ok(spawnSrc.includes('bypassBudget') && spawnSrc.includes('_bypassParticlesThisFrame'),
        'spawn_createParticle 必须支持 bypassBudget 与每帧上限 30 保护');

    const { spawn_system } = await import('../src/spawn_system.js');
    const dummyPool = [];
    const mockSpawn = {
        perfQualityLevel: 'low',
        particles: Array.from({ length: CONFIG.performance.low.maxParticles }, () => ({})),
        particleCounts: {
            wind_slash: 0, line: 0, ember: 0, mist: 0, shard: 0,
            spark: CONFIG.performance.low.sparkLimit, smoke: 0, venom: 0,
        },
        _particlePool: dummyPool,
        _bypassParticlesThisFrame: 0,
        spawn_createParticle: spawn_system.spawn_createParticle,
    };
    assert.equal(mockSpawn.spawn_createParticle(10, 10, '#fff', 'spark'), null, '无豁免时满额应被拦截');
    const critP = mockSpawn.spawn_createParticle(10, 10, '#FFD700', 'spark', { bypassBudget: true });
    assert.ok(critP !== null, 'bypassBudget: true 时应允许暴击 spark 穿透预算');
    assert.equal(mockSpawn._bypassParticlesThisFrame, 1);
}

// 5. 炮台可见性双保险：切战斗强关移动端符文面板并清理恢复钩子 + render_combat_launcherEmitterBase try/catch 兜底
{
    const phaseSrc = read('src/game_phase.js');
    assert.ok(phaseSrc.includes("newPhase === 'combat'") && phaseSrc.includes('_onRuneLauncherClosedRestoreWorkshop = null')
        && phaseSrc.includes('ui_closeRuneLauncher?.({ force: true'),
        'phase_switchPhase 切入 combat 时必须强关移动端符文面板并清理工坊恢复钩子');

    const renderSrc = read('src/render_system.js');
    assert.ok(renderSrc.includes('try {') && renderSrc.includes('pxDrawLauncher(') && renderSrc.includes('_pxLauncherDrawErrorLogged'),
        'render_combat_launcherEmitterBase 必须用 try/catch 包裹 pxDrawLauncher 并绘制兜底炮台');
}

// 6. [Ver 16.8 hotfix] 色阶越界崩溃防线：普通护盾敌人出盾时不得整帧抛错（炮台消失真因）
{
    const { hexToRgb, rgba, RAMPS } = await import('../src/pixel/palette.js');
    assert.doesNotThrow(() => hexToRgb(undefined), 'hexToRgb(undefined) 不得抛错（否则整帧渲染崩溃）');
    assert.doesNotThrow(() => hexToRgb(null), 'hexToRgb(null) 不得抛错');
    assert.doesNotThrow(() => hexToRgb(''), "hexToRgb('') 不得抛错");
    assert.doesNotThrow(() => rgba(undefined, 0.5), 'rgba(undefined, a) 不得抛错');
    assert.deepEqual(hexToRgb('#ffffff'), [255, 255, 255], '合法色值解析结果不能被兜底逻辑改变');
    assert.deepEqual(hexToRgb('#f99b2a'), [249, 155, 42], '合法色值解析结果不能被兜底逻辑改变');

    const materialsSrc = read('src/pixel/enemy_materials.js');
    assert.ok(!/rgba\(\s*ramp\[6\]/.test(materialsSrc), 'enemy_materials.js 不得再写 ramp[6]（ice/volt 等色阶只有 6 级，越界即崩）');
    assert.ok(materialsSrc.includes('rgba(ramp[ramp.length - 1]'), 'enemy_materials.js 护盾高光必须取 ramp[ramp.length - 1]');
    assert.ok(!/RAMPS\.arcane\[6\]/.test(materialsSrc), 'enemy_materials.js 不得硬编码 RAMPS.arcane[6]');

    const lifecycleSrc = read('src/pixel/lifecycle_effects.js');
    assert.ok(!/RAMPS\.volt\[6\]/.test(lifecycleSrc), 'lifecycle_effects.js 不得再写 RAMPS.volt[6]（volt 只有 0..5）');
    assert.ok(lifecycleSrc.includes('RAMPS.volt[RAMPS.volt.length - 1]'), 'lifecycle_effects.js 必须取 RAMPS.volt[RAMPS.volt.length - 1]');

    for (const [name, ramp] of Object.entries(RAMPS)) {
        assert.ok(Array.isArray(ramp) && ramp.length >= 1, `RAMPS.${name} 必须是色阶级数组`);
    }
}

console.log('[validate_v168_p0_diegetic_hitstop_cannon] ALL 6 CHECKS PASSED');
