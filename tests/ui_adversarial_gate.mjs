/**
 * tests/ui_adversarial_gate.mjs — Echo Alchemist 移动端 UI 对抗验收自动化门禁
 *
 * 对应规范：docs/qa/mobile_ui_adversarial_gate.md（G1–G8 静态与核心逻辑硬门禁）
 * 运行方式：node tests/ui_adversarial_gate.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readText(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const failures = [];
const passes = [];

function check(gate, name, condition, detail = '') {
    if (condition) {
        passes.push(`[PASS][${gate}] ${name}`);
    } else {
        failures.push(`[FAIL][${gate}] ${name}${detail ? ` — ${detail}` : ''}`);
    }
}

// ── G1: 沉浸式像素炮台不被 DOM 遮挡 ──
{
    const hudJs = readText('src/ui/hud.js');
    const pixelCss = readText('src/styles/pixel_theme.css');
    check(
        'G1',
        '#mobile-combat-dock 不覆盖战斗黄铜炮台',
        !hudJs.includes("dock.classList.add('is-visible')"),
        '发现 dock.classList.add("is-visible")，会遮挡底部像素炮台'
    );
    check(
        'G1',
        '浮空章节条与左侧统计按钮保持隐藏',
        pixelCss.includes('.mobile-chapter-intel') && pixelCss.includes('display: none !important'),
        'pixel_theme.css 缺少隐藏浮空战场条的保护规则'
    );
}

// ── G2: 底部抽屉贴底且单行排布 ──
{
    const pixelCss = readText('src/styles/pixel_theme.css');
    const hudJs = readText('src/ui/hud.js');
    check(
        'G2',
        '#info-drawer 展开时贴底（bottom: 0）且高度受控',
        /#info-drawer:not\(\.translate-y-full\)\s*\{[^}]*bottom:\s*0\s*!important/s.test(pixelCss),
        '#info-drawer 未强制贴底，可能在移动端悬空居中'
    );
    check(
        'G2',
        '伤害分析头部防竖排折行（whitespace-nowrap）',
        hudJs.includes('whitespace-nowrap'),
        'hud.js 伤害分析头部缺少 whitespace-nowrap 保护'
    );
}

// ── G3: 弹窗输入隔离与防穿透 ──
{
    const hudJs = readText('src/ui/hud.js');
    const skillGuideBlock = hudJs.slice(hudJs.indexOf('ui_openMobileSkillGuide'), hudJs.indexOf('ui_renderMobileCombatDock'));
    check(
        'G3',
        '技能图鉴浮层阻断 mouseup / touchend / pointerup 冒泡',
        skillGuideBlock.includes("'mouseup'") && skillGuideBlock.includes("'touchend'") && skillGuideBlock.includes("'pointerup'"),
        '未阻断 mouseup/touchend 冒泡，关闭时会触发 window 全局抬起导致误选底层敌人'
    );
}

// ── G4: Pixel-Kit 按钮 CSS 优先级护盾 ──
{
    const plinkoCss = readText('src/styles/plinko_fusion.css');
    check(
        'G4',
        '倍率熔炉主按钮匹配 html.art-pixel.px-kit-ready 高优先级护盾',
        plinkoCss.includes('html.art-pixel.px-kit-ready #plinko-fusion-overlay button.pf-btn-primary:not(.px-hotspot):not(.tab-btn):not(.relic-card)'),
        '主按钮可能被 pixel_theme.css:180 通用规则覆写变暗'
    );
}

// ── G5: 禁止对 OffscreenCanvas 直接调用 ammoSprite(...).toDataURL() ──
{
    const plinkoUi = readText('src/ui/plinko_fusion_ui.js');
    check(
        'G5',
        '倍率熔炉使用 getAmmoTokenCanvas() 而非直接 ammoSprite().toDataURL()',
        plinkoUi.includes('getAmmoTokenCanvas(') && !/ammoSprite\([^)]*\)\.toDataURL/.test(plinkoUi),
        'OffscreenCanvas 不支持 toDataURL()，会导致 DOM <img> 破图'
    );
}

// ── G6: 敌人 1 位半透明小数血量 + 禁止最近邻压碎 3x5 位图 + 弹珠零汉字 ──
{
    const { battleNumber } = await import('../src/render/enemy_status_readout.js');
    const samples = [
        [0.37, '0', '.4'],
        [0.5, '0', '.5'],
        [0.02, '0', '.1'],
        [3.0, '3', ''],
        [2.96, '3', ''],
        [12.34, '12', '.3'],
    ];
    let hpOk = true;
    let badSample = '';
    for (const [val, expInt, expDec] of samples) {
        const r = battleNumber(val);
        if (r.intPart !== expInt || r.decPart !== expDec || r.approximate) {
            hpOk = false;
            badSample = `${val} => ${JSON.stringify(r)}`;
            break;
        }
    }
    check('G6', 'battleNumber() 最多保留 1 位小数且整数不带 .0', hpOk, badSample);

    const enemyReadouts = readText('src/pixel/enemy_readouts.js');
    check(
        'G6',
        '像素血量小数位采用原生 1:1 3x5 绘制（禁止 <1.0 缩放抹字）且半透明',
        !enemyReadouts.includes('decScale = 0.6') && enemyReadouts.includes("font: '3x5'") && enemyReadouts.includes('g.globalAlpha = prevAlpha * 0.5'),
        '3x5 小数位不能被最近邻缩小，且必须保持半透明'
    );

    const plinkoUi = readText('src/ui/plinko_fusion_ui.js');
    check(
        'G6',
        '倍率弹珠台掉落弹珠以像素纹章精灵渲染（无汉字贴片）',
        plinkoUi.includes('getElementalMarbleCanvas(') && !plinkoUi.includes("ctx.fillText(meta.short"),
        '倍率弹珠不得用中文字贴在弹珠上'
    );
}

// ── G7: 钉盘与倍率弹珠台 3D 倾斜操控与物理联动 ──
{
    const plinkoJs = readText('src/plinko_fusion.js');
    const plinkoUi = readText('src/ui/plinko_fusion_ui.js');
    const plinkoCss = readText('src/styles/plinko_fusion.css');
    const workshopRuntime = readText('src/ui/workshop_regrind_runtime.js');
    const uiSystem = readText('src/ui_system.js');
    const emplacement = readText('src/pixel/emplacement.js');
    const configJs = readText('src/config.js');
    const entitiesJs = readText('src/entities.js');
    const gamePhaseJs = readText('src/game_phase.js');
    const regrindHudJs = readText('src/ui/workshop_regrind_hud.js');

    check(
        'G7',
        '倍率熔炉引擎支持 11 槽动态随机突变盘面与实时逐行倾台结算（finalizePlinkoFusion）',
        plinkoJs.includes('export const PLINKO_BUCKETS = PLINKO_ROWS + 1')
            && plinkoJs.includes('export const PLINKO_ROWS = 10')
            && plinkoJs.includes('mutatedIndices')
            && plinkoJs.includes('export function finalizePlinkoFusion'),
        'plinko_fusion.js 缺少 10 行 11 槽动态随机盘面或实时倾台结算'
    );
    const vaultJs = readText('src/combat/ammo_vault.js');
    check(
        'G5',
        '持久化弹药库存系统已接入（换下不消失 + 熔炉库存优先）',
        vaultJs.includes('export function storeBulletsInVault')
            && vaultJs.includes('export function openAmmoVaultModal')
            && plinkoUi.includes('data-pf-tab="vault"'),
        '弹药库存系统或熔炉库存优先标签未接入'
    );
    check(
        'G7',
        '倍率熔炉界面含 3D 透视倾台与陀螺仪/滑条双控，且挂载 document.body 适配 375×667 零裁切',
        plinkoUi.includes('rotateY(') && plinkoUi.includes('deviceorientation')
            && plinkoUi.includes('const container = document.body;')
            && plinkoCss.includes('@media (max-height: 700px)'),
        'plinko_fusion_ui.js / css 缺少 3D 倾台或 375×667 防裁切适配'
    );
    check(
        'G7',
        '水平仪采用文字与底轨分层排布（0° 气泡绝不遮挡文字）',
        plinkoCss.includes('.pf-tilt-track::after') && /\.pf-tilt-readout\s*\{[^}]*top:\s*2px/s.test(plinkoCss),
        '水平仪滑块与文字可能重叠'
    );
    check(
        'G7',
        '普通局研磨钉盘（含重磨）开启实时倾台操控且具真实碰钉偏转冲量',
        /mode:\s*state\.aimGuide\s*\?\s*'fixed'\s*:\s*'manual'/.test(workshopRuntime)
            && configJs.includes('tiltPegDeflectImpulse')
            && entitiesJs.includes('tiltPegDeflectImpulse'),
        '钉盘倾台缺少真实碰钉偏转物理冲量或仍锁定为 fixed'
    );
    check(
        'G1',
        '钉盘已移除冗余正态分布热力图与历史轨迹回放UI',
        !gamePhaseJs.includes('this._drawDropHeatmap(this.ctx)')
            && !gamePhaseJs.includes('this.workshop_drawReviewTrajectory(this.ctx)')
            && !regrindHudJs.includes('重播轨迹'),
        '钉盘仍残留 _drawDropHeatmap 或历史轨迹回放按钮'
    );
    check(
        'G3',
        '桌面拉窄切回移动端时显式隐藏非当前阶段的 #phase-rune-launcher',
        uiSystem.includes("!toSidebar && this.phase !== 'rune_launcher'"),
        'ui_system.js 在 PC→移动端缩放时可能残留 #phase-rune-launcher 暗色背板'
    );
    check(
        'G6',
        '炮台右侧窄槽改用像素属性纹章 + 紧凑层数（避免中文截断为省略号）',
        emplacement.includes('if (w < 54 && entry)') && emplacement.includes('getAttributeIcon(entry.key)'),
        'emplacement.js 窄槽仍可能截断中文属性名'
    );
    const compJs = readText('src/render/composite_ammo_visuals.js');
    const metalJs = readText('src/pixel/emplacement_metal.js');
    const launcherJs = readText('src/pixel/launcher_render.js');
    check(
        'G6',
        '10大属性复合分层视觉渲染器已接入战斗弹体、炮台散射堆叠与UI弹药卡',
        compJs.includes("damage: '#ef4444'")
            && compJs.includes("pierce: '#a855f7'")
            && compJs.includes("bounce: '#f472b6'")
            && compJs.includes("lightning: '#facc15'")
            && compJs.includes('drawDamageFissures')
            && metalJs.includes('getScatterStackOffsets')
            && launcherJs.includes('drawCompositeAmmo'),
        'M3 复合视觉规范未完整接入'
    );
    const gachaJs = readText('src/ui/gacha_ceremony.js');
    const showcaseJs = readText('src/ui/bullet_showcase.js');
    const workshopHudJs = readText('src/ui/workshop_hud.js');
    check(
        'G8',
        'M4 遗物解锁扭蛋机三选一（2.5%奇迹出货+向下运镜）与炼成实弹预演已接入',
        gachaJs.includes('MIRACLE_UNLOCK_CHANCE = 0.025')
            && gachaJs.includes('is-panning-down')
            && showcaseJs.includes('openBulletShowcaseCeremony')
            && workshopHudJs.includes('openGachaDrawCeremony')
            && workshopHudJs.includes('openBulletShowcaseCeremony'),
        'M4 扭蛋演出或炼成实弹预演未完整接入'
    );
}

// ── G8: index.html 与 sw.js 缓存版本号同步 ──
{
    const indexHtml = readText('index.html');
    const swJs = readText('sw.js');
    const htmlMatch = indexHtml.match(/\?v=(20\d{6}-v[\w.]+)/);
    const swMatch = swJs.match(/CACHE_VERSION\s*=\s*'v(20\d{6}-v[\w.]+)'/);
    check(
        'G8',
        'index.html 与 sw.js 版本缓存标识一致',
        !!htmlMatch && !!swMatch && htmlMatch[1] === swMatch[1],
        `index.html=${htmlMatch?.[1] || 'none'}, sw.js=${swMatch?.[1] || 'none'}`
    );
}

console.log(passes.join('\n'));
if (failures.length > 0) {
    console.error('\n' + failures.join('\n'));
    console.error(`\nUI ADVERSARIAL GATE FAILED: ${failures.length} violation(s).`);
    process.exit(1);
}
console.log(`\nALL ${passes.length} UI ADVERSARIAL GATES PASSED.`);
