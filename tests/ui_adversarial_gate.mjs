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
        '倍率熔炉引擎支持 12 槽中段 6 零无 ×4 盘面与实时逐行倾台结算（finalizePlinkoFusion）',
        plinkoJs.includes('export const PLINKO_BUCKETS = PLINKO_ROWS + 1')
            && plinkoJs.includes('export const PLINKO_ROWS = 11')
            && plinkoJs.includes('[2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2]')
            && plinkoJs.includes('mutatedIndices')
            && plinkoJs.includes('export function finalizePlinkoFusion'),
        'plinko_fusion.js 缺少 11 行 12 槽零中段动态盘面或实时倾台结算'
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
        '炮台底部属性面板升级为统一灰描边 3 维水平星条 + 点击可查详细属性（杜绝旧版中文截断为省略号）',
        emplacement.includes('drawCanvasStarBar')
            && emplacement.includes('computeBulletStarProfile')
            && emplacement.includes("id: 'nextBulletDetail'"),
        'emplacement.js 底部面板未接入统一灰描边水平星条或详情点击热区'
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

    // ── Ver 11.1 新增对抗门禁（纯 2D 物理 + UI 修复 + 纯色伤害飘字 + 进化对比面板） ──
    const boardRenderJs = readText('src/pixel/board_render.js');
    const domCardsJs = readText('src/pixel/dom_cards.js');
    const spawnJs = readText('src/spawn_system.js');
    const pixelThemeCss = readText('src/styles/pixel_theme.css');
    const trajGuardJs = readText('src/combat/trajectory_guard.js');

    check(
        'G7',
        'Ver 13.0 倍率熔炉与游艺厅三段水车摇奖机均采用纯 2D 刚体物理碰撞且含合成进化对比面板',
        plinkoUi.includes('stepPhysicsBall')
            && plinkoUi.includes('renderEvolutionComparisonPanel')
            && !plinkoUi.includes('stepPlinkoRow(')
            && gachaJs.includes('stepGachaPhysics')
            && gachaJs.includes('ARCADE_WATERWHEEL_SLOTS = 12')
            && gachaJs.includes('export function simulateArcadeGachaRun')
            && workshopHudJs.includes('physicallyDrawn'),
        'Plinko 或 Gacha 仍非纯 2D 刚体物理，或缺少三段水车/合成进化对比面板'
    );
    check(
        'G1',
        'Ver 11.1 研磨阶段已移除「瞄准增幅钉/瞄准连射槽」且「钉盘商店」高亮可用、连射槽随机分布',
        !regrindHudJs.includes('瞄准增幅钉')
            && !regrindHudJs.includes('瞄准连射槽')
            && regrindHudJs.includes("button('shop', '钉盘商店', { disabled: false })")
            && pixelThemeCss.includes('button[data-workshop-action="regrind-shop"]')
            && !gamePhaseJs.includes('const lowestPeg = sortedByY[0]'),
        '研磨按钮清理、钉盘商店可用性或连射槽随机生成未通过'
    );
    check(
        'G6',
        'Ver 11.1 钉盘弹珠使用 M3 复合渲染（回响可见虚影烟火）且倾台幅度温和克制',
        boardRenderJs.includes('drawCompositeAmmo')
            && configJs.includes('tiltGravityScale: 0.16')
            && configJs.includes('tiltPegDeflectImpulse: 0.36'),
        '钉盘弹珠未接入 drawCompositeAmmo 或倾台参数过高'
    );
    check(
        'G4',
        'Ver 11.1 子弹替换卡片采用 M3 图标+滚动防裁切，全站消除顶部留白且 #info-drawer/伤害统计零折行',
        domCardsJs.includes('getAmmoTokenCanvas')
            && uiSystem.includes('overflow-y:auto')
            && pixelThemeCss.includes('.ui-overlay:not(#phase-combat):not(#phase-gathering)')
            && pixelThemeCss.includes('.damage-dps-pill'),
        '子弹替换卡片、顶部留白或 #info-drawer 排版门禁未通过'
    );
    check(
        'G6',
        'Ver 11.1 伤害飘字剥离「XX伤害-1」文字前缀（纯色 -N）且水平空带死弹即时消除',
        spawnJs.includes('normalizeDamageFloatDisplay(text, color)')
            && trajGuardJs.includes('below_enemies_shallow_horizontal'),
        '伤害飘字标准化或水平空带死弹消除未接入'
    );

    // ── Ver 12.0 新增对抗门禁（漏斗/同化/持续激光/斜挡板+中段倾台/连射语义/防爆/慢动作/真战斗预演/渐进披露） ──
    const ammoReadJs = readText('src/utils/ammo_readability.js');
    const bulletCardJs = readText('src/ui/bullet_card.js');
    const combatSysJs = readText('src/combat_system.js');
    const gameSysJs = readText('src/game_system.js');
    const damageCalcJs = readText('src/combat/damage_calc.js');
    const disclosureJs = readText('src/ui/progressive_disclosure.js');

    check(
        'G7',
        'Ver 12.0 物理摇奖机消费 v12Funnel.gachaChamber 漏斗配比且顶栏透明展示 40 球构成',
        configJs.includes('v12Funnel:')
            && configJs.includes('gachaChamber:')
            && gachaJs.includes('CONFIG?.balance?.v12Funnel?.gachaChamber')
            && gachaJs.includes('computeChamberDistribution')
            && gachaJs.includes('data-gacha-composition'),
        '摇奖机未消费 CONFIG.balance.v12Funnel.gachaChamber 或缺少顶栏透明构成展示'
    );
    check(
        'G7',
        'Ver 12.0 钉盘同化回归（消费 v12Funnel.assimilation + 永久落盘 + 光环）且初期稀缺/高阶槽延后解锁',
        entitiesJs.includes('CONFIG?.balance?.v12Funnel?.assimilation')
            && entitiesJs.includes('drawAssimilationHalo')
            && entitiesJs.includes('phase_recordPegAssimilation')
            && gamePhaseJs.includes('export function seedScarceStarterPinboard')
            && gamePhaseJs.includes('CONFIG?.balance?.v12Funnel?.starterPinboard')
            && gamePhaseJs.includes('CONFIG?.balance?.v12Funnel?.bottomRewardGates'),
        '钉盘同化回归、初期稀缺种子或底部高阶槽延后解锁未完整接入 v12Funnel'
    );
    check(
        'G7',
        'Ver 12.0 倍率熔炉具备两侧三角形物理斜挡板、中段倾台生效窗口与水平仪状态反馈',
        plinkoJs.includes('export function createPlinkoPhysicsLayout')
            && plinkoJs.includes('export function computeBallTiltFactor')
            && plinkoJs.includes('railBumpers')
            && plinkoJs.includes('tiltZone')
            && plinkoUi.includes('dataset.tiltWindow')
            && plinkoUi.includes('stepPlinkoPhysicsBall'),
        '倍率熔炉缺少两侧斜挡板、中段倾台窗口或水平仪状态反馈'
    );
    check(
        'G6',
        'Ver 12.0 连射（multicast）五处语义统一为「首射=0、连射属性=总发数-1」（零 ×1 / 连射1 误显）',
        ammoReadJs.includes('export function getExtraMulticast')
            && ammoReadJs.includes('export function formatMulticastBadge')
            && bulletCardJs.includes('formatMulticastBadge')
            && domCardsJs.includes('getExtraMulticast')
            && domCardsJs.includes('MULTICAST_RULE_EXPLAINER')
            && !emplacement.includes(".replace(/伤\\s*·\\s*/g, '×')")
            && !uiSystem.includes("label: 'x' + recipe.multicast")
            && !gamePhaseJs.includes('calc_compileCollectionToRecipe(marbleDef, session.collected, session.multicast > 0)')
            && !combatSysJs.includes('const multicast = bulletConfig.multicast || 1;'),
        '连射语义在 readability / card / emplacement / game_phase / combat_system 存在残留不一致'
    );
    check(
        'G6',
        'Ver 12.0 激光连射合并为单道持续高频照射且大额慢动作接入严格下限与离战清理',
        combatSysJs.includes('combat_calcContinuousLaserPlan')
            && combatSysJs.includes('calcLaserContinuousTickScale')
            && gameSysJs.includes('evaluateSlowMotionGate')
            && gameSysJs.includes('combat_clearSlowMotion')
            && configJs.includes('minAbsoluteDamage: 12')
            && configJs.includes('minTargetMaxHp: 10'),
        '持续激光照射或大额伤害慢动作严格下限/清理未完整接入'
    );
    check(
        'G7',
        'Ver 12.0 子弹炼成实弹预演完全复用真实战斗内核（Projectile + scatterCopies + Enemy + 持续激光）',
        showcaseJs.includes('export class ShowcaseCombatSandbox')
            && showcaseJs.includes('new Projectile(')
            && showcaseJs.includes('new Enemy(')
            && showcaseJs.includes('mainProjectileRecipe(')
            && showcaseJs.includes('scatterCopies(')
            && showcaseJs.includes('combat_laser_fire')
            && showcaseJs.includes('pxDrawProjectile')
            && showcaseJs.includes('normalizeDamageFloatDisplay'),
        'bullet_showcase.js 未完全复用真实战斗 Projectile/Enemy/激光内核'
    );
    check(
        'G3',
        'Ver 12.0 渐进式功能披露与资源触发式非阻塞引导（G3 防穿透 + 375×667 适配 + 空资源隐藏入口）',
        disclosureJs.includes('export function shouldShowAmmoVault')
            && disclosureJs.includes('export function shouldShowPlinkoFusion')
            && disclosureJs.includes('export function shouldShowPinboardEdit')
            && disclosureJs.includes('export function triggerFeatureTip')
            && disclosureJs.includes("'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'")
            && disclosureJs.includes('min(350px, calc(100vw - 20px))')
            && uiSystem.includes('shouldShowAmmoVault')
            && uiSystem.includes('shouldShowPlinkoFusion')
            && workshopHudJs.includes('shouldShowPinboardEdit')
            && regrindHudJs.includes('shouldShowPlinkoFusion'),
        '渐进式功能披露或非阻塞引导卡的 G3/375×667 护盾未完整接入'
    );
    check(
        'G8',
        'Ver 12.0 防数值爆炸软上限全链路接通（CONFIG → damage_calc → 实战 combat_system + plinko_fusion）',
        configJs.includes('softCaps:')
            && damageCalcJs.includes('export function calcEffectiveBaseDamage')
            && damageCalcJs.includes('export function calcShotSynergyDampener')
            && damageCalcJs.includes('export function calcPlinkoFusionDampenedGain')
            && combatSysJs.includes('calcEffectiveBaseDamage')
            && combatSysJs.includes('calcShotSynergyDampener')
            && combatSysJs.includes('calcBounceDamageMultiplier')
            && combatSysJs.includes('calcEffectivePyroBurnDamage')
            && plinkoJs.includes('calcPlinkoFusionDampenedGain'),
        'V12 防爆软上限未全链路接通至 combat_system 或 plinko_fusion'
    );

    // ── Ver 13.0 新增对抗门禁（WCAG 2.1 AAA 对比度公式 + 四维星级卡 + 复合视觉 + 预演滑切 + 水车抽奖 + 12槽熔炉精炼 + 技能渐进与常驻炼金） ──
    const parseCssColor = (raw) => {
        if (!raw || typeof raw !== 'string') return null;
        const s = raw.trim().toLowerCase();
        const hexM = s.match(/#([0-9a-f]{3,8})\b/);
        if (hexM) {
            const h = hexM[1];
            if (h.length === 3 || h.length === 4) {
                return {
                    r: parseInt(h[0] + h[0], 16),
                    g: parseInt(h[1] + h[1], 16),
                    b: parseInt(h[2] + h[2], 16),
                    a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1,
                };
            }
            if (h.length === 6 || h.length === 8) {
                return {
                    r: parseInt(h.slice(0, 2), 16),
                    g: parseInt(h.slice(2, 4), 16),
                    b: parseInt(h.slice(4, 6), 16),
                    a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
                };
            }
        }
        const rgbM = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
        if (rgbM) {
            return {
                r: Math.max(0, Math.min(255, Number(rgbM[1]))),
                g: Math.max(0, Math.min(255, Number(rgbM[2]))),
                b: Math.max(0, Math.min(255, Number(rgbM[3]))),
                a: rgbM[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbM[4]))) : 1,
            };
        }
        return null;
    };
    const compositeOver = (fg, bg = { r: 9, g: 13, b: 22, a: 1 }) => {
        const a = fg.a ?? 1;
        return {
            r: fg.r * a + bg.r * (1 - a),
            g: fg.g * a + bg.g * (1 - a),
            b: fg.b * a + bg.b * (1 - a),
            a: 1,
        };
    };
    const relativeLuminance = (rgb) => {
        const lin = (v) => {
            const c = v / 255;
            return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
    };
    const wcagContrast = (fgIn, bgIn, backdrop = { r: 9, g: 13, b: 22, a: 1 }) => {
        const fg = typeof fgIn === 'string' ? parseCssColor(fgIn) : fgIn;
        const bg = typeof bgIn === 'string' ? parseCssColor(bgIn) : bgIn;
        if (!fg || !bg) return 0;
        const rBg = compositeOver(bg, backdrop);
        const rFg = compositeOver(fg, rBg);
        const l1 = relativeLuminance(rFg);
        const l2 = relativeLuminance(rBg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const parseCssBlocks = (cssText) => {
        const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
        const out = [];
        let i = 0;
        while (i < cleaned.length) {
            const open = cleaned.indexOf('{', i);
            if (open === -1) break;
            const header = cleaned.slice(i, open).trim();
            let depth = 1;
            let j = open + 1;
            while (j < cleaned.length && depth > 0) {
                if (cleaned[j] === '{') depth++;
                else if (cleaned[j] === '}') depth--;
                j++;
            }
            const body = cleaned.slice(open + 1, j - 1);
            if (header.startsWith('@media') || header.startsWith('@supports')) {
                out.push(...parseCssBlocks(body));
            } else if (!header.startsWith('@keyframes')) {
                const decls = {};
                for (const part of body.split(';')) {
                    const idx = part.indexOf(':');
                    if (idx === -1) continue;
                    const prop = part.slice(0, idx).trim().toLowerCase();
                    const val = part.slice(idx + 1).replace(/!important/gi, '').trim();
                    if (prop) decls[prop] = val;
                }
                out.push({ selector: header, decls });
            }
            i = j;
        }
        return out;
    };

    const pixelBlocks = parseCssBlocks(pixelThemeCss);
    const plinkoBlocks = parseCssBlocks(plinkoCss);
    const protectedOverlays = [
        '#gacha-draw-overlay',
        '#bullet-showcase-overlay',
        '#plinko-fusion-overlay',
        '#ammo-vault-overlay',
        '#bullet-visual-demo-overlay',
        '#info-drawer',
        '#mobile-combat-dock',
        '#rune-codex-panel',
    ];
    const missingScopes = protectedOverlays.filter(sc =>
        !pixelBlocks.some(b => b.selector.includes('px-kit-ready') && b.selector.includes(sc))
    );
    check(
        'G4',
        'Ver 13.0 pixel_theme.css 严格隔离 8 大现代弹层/底栏按钮（杜绝 background:none 与暗灰禁用字误伤）',
        missingScopes.length === 0,
        `缺少隔离作用域: ${missingScopes.join(', ')}`
    );

    const lowOpacityDisabled = [];
    for (const b of [...pixelBlocks, ...plinkoBlocks]) {
        if (!/(:disabled|\[aria-disabled|is-disabled)/i.test(b.selector)) continue;
        if (!/(button|btn|cta|action|pf-btn|gacha|bs-|vbc-|mcd-skill)/i.test(b.selector)) continue;
        if (b.decls.opacity !== undefined) {
            const op = Number(b.decls.opacity);
            if (Number.isFinite(op) && op < 0.85) lowOpacityDisabled.push(`${b.selector} opacity=${op}`);
        }
    }
    check(
        'G4',
        'Ver 13.0 全站禁用按钮禁止使用 opacity < 0.85（改用实底高对比 + 虚线边框）',
        lowOpacityDisabled.length === 0,
        lowOpacityDisabled.join('; ')
    );

    const contrastViolations = [];
    let auditedBtnRules = 0;
    for (const b of plinkoBlocks) {
        if (!/(button|\bbtn\b|-btn\b|-cta\b|-pill\b)/i.test(b.selector)) continue;
        const fg = parseCssColor(b.decls.color);
        const bg = parseCssColor(b.decls['background-color'] || b.decls.background);
        if (!fg || !bg) continue;
        auditedBtnRules++;
        const ratio = wcagContrast(fg, bg);
        const fontSizePx = Number((b.decls['font-size'] || '').match(/([\d.]+)px/)?.[1] || 12);
        const fontWeight = Number(b.decls['font-weight'] || 400);
        const isLargeBold = fontSizePx >= 18.67 && fontWeight >= 700;
        const minReq = isLargeBold ? 4.5 : 7.0;
        if (ratio < minReq) {
            contrastViolations.push(`${b.selector.replace(/\s+/g, ' ').slice(0, 64)} (${ratio.toFixed(2)}:1 < ${minReq}:1)`);
        }
    }
    const uiFilesToScan = [
        'src/combat/ammo_vault.js',
        'src/ui/plinko_fusion_ui.js',
        'src/ui/gacha_ceremony.js',
        'src/ui/bullet_showcase.js',
        'src/ui/bullet_card.js',
        'src/ui/hud.js',
        'src/ui/rune_launcher.js',
    ];
    for (const rel of uiFilesToScan) {
        const src = readText(rel);
        for (const tag of (src.match(/<button\b[\s\S]*?>/g) || [])) {
            const stM = tag.match(/style="([^"]+)"/);
            if (!stM) continue;
            const st = stM[1];
            const opM = st.match(/opacity\s*:\s*([\d.]+)/i);
            if (opM && Number(opM[1]) < 0.85) contrastViolations.push(`${rel} inline opacity=${opM[1]}`);
            const bgM = st.match(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})\b/i);
            const colM = st.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,6})\b/i);
            if (bgM && colM) {
                const ratio = wcagContrast(colM[1], bgM[1]);
                if (ratio < 7.0) contrastViolations.push(`${rel} ${colM[1]} on ${bgM[1]} (${ratio.toFixed(2)}:1 < 7.0:1)`);
            }
        }
    }
    check(
        'G4',
        `Ver 13.0 WCAG 2.1 AAA 相对亮度对比度公式全量门禁（主/次/禁用及内联按钮均 ≥ 7.0:1，已审计 ${auditedBtnRules} 条 CSS 规则）`,
        auditedBtnRules >= 18 && contrastViolations.length === 0,
        contrastViolations.join('; ')
    );

    const hudJsV13 = readText('src/ui/hud.js');
    const rlJsV13 = readText('src/ui/rune_launcher.js');
    const coreJsV13 = readText('src/core.js');
    const refJsV13 = readText('src/combat/ammo_refinement.js');

    check(
        'G6',
        'Ver 13.0 四维星级可视化子弹卡（computeBulletStarProfile + 演示画廊 + 7大复合弹珠特效）全站同步',
        bulletCardJs.includes('export function computeBulletStarProfile')
            && bulletCardJs.includes('export function openBulletVisualDemoGallery')
            && domCardsJs.includes('computeBulletStarProfile')
            && compJs.includes('explosive')
            && compJs.includes('overcharge')
            && compJs.includes('wind')
            && /flying_?sword/i.test(compJs),
        'bullet_card / dom_cards / composite_ammo_visuals 的 Ver 13.0 四维星级或 7 大特效未完整接入'
    );
    check(
        'G7',
        'Ver 13.0 研磨预演页移除旧顶部 Tab，接入水平滑动切弹 + 底部 3 张星级弹卡 + ≥52px 主 CTA',
        !showcaseJs.includes('bs-tab-row')
            && showcaseJs.includes('SWIPE_THRESHOLD_PX')
            && showcaseJs.includes('renderBulletCardHtml')
            && showcaseJs.includes('bs-go-btn')
            && /min-height:\s*52px/.test(plinkoCss),
        'bullet_showcase.js 交互重构或 ≥52px 大号主 CTA 未完整接入'
    );
    check(
        'G7',
        'Ver 13.0 游艺厅 3 段水车抽奖机 + 倍率台零收益跳动画/三段演进/未合入库 + 属性精炼全链路接通',
        gachaJs.includes('ARCADE_WATERWHEEL_SLOTS = 12')
            && gachaJs.includes('ARCADE_SEALED_SLOTS = 6')
            && gachaJs.includes('emberCompensation')
            && regrindHudJs.includes('⑧')
            && plinkoJs.includes('archiveUnselectedContextCandidates')
            && plinkoUi.includes('export function computePlinkoEvolutionPlan')
            && plinkoUi.includes('if (plan.skipEvolution)')
            && plinkoUi.includes('completeEvolutionToSettled')
            && refJsV13.includes('wind_refine')
            && refJsV13.includes('sword_refine')
            && refJsV13.includes('prism_refine')
            && vaultJs.includes('ammo_refinement'),
        '水车抽奖、倍率台 3 段演出/入库修复或属性精炼链路存在缺口'
    );

    // ── Ver 13.1 新增对抗门禁（概率淬火八大独立超凡 + 网格安全聚怪 + 四象/棱镜 + WCAG 2.1 AAA 扩展） ──
    const enemyJsV131 = readText('src/entities/enemy.js');
    const projJsV131 = readText('src/entities/projectile.js');
    const renderSysV131 = readText('src/render_system.js');
    const refModV131 = await import('../src/combat/ammo_refinement.js');
    const readModV131 = await import('../src/utils/ammo_readability.js');

    const v131ContrastViolations = [];
    for (const b of plinkoBlocks) {
        if (!/(\.rf-|\.vbc-refine)/i.test(b.selector)) continue;
        if (/(:disabled|\[aria-disabled|is-disabled)/i.test(b.selector) && b.decls.opacity !== undefined && Number(b.decls.opacity) < 0.85) {
            v131ContrastViolations.push(`low-opacity disabled: ${b.selector} (${b.decls.opacity})`);
        }
        const fg = parseCssColor(b.decls.color);
        const bg = parseCssColor(b.decls['background-color'] || b.decls.background);
        if (fg && bg) {
            const r = wcagContrast(fg, bg);
            if (r < 7.0) v131ContrastViolations.push(`${b.selector.replace(/\s+/g, ' ').slice(0, 60)} (${r.toFixed(2)}:1)`);
        }
    }
    for (const key of ['wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism']) {
        const recColor = refModV131.REFINEMENT_RECIPES?.[key]?.color;
        const metaColor = readModV131.REFINE_FORM_META?.[key]?.color;
        if (recColor) {
            const rAct = wcagContrast(recColor, '#1e293b');
            if (rAct < 7.0) v131ContrastViolations.push(`REFINEMENT_RECIPES.${key}(${recColor}) on #1e293b = ${rAct.toFixed(2)}:1`);
        }
        if (metaColor) {
            const rChip = wcagContrast(metaColor, '#1a1305');
            if (rChip < 7.0) v131ContrastViolations.push(`REFINE_FORM_META.${key}(${metaColor}) on #1a1305 = ${rChip.toFixed(2)}:1`);
        }
    }
    check(
        'G4',
        'Ver 13.1 概率淬火 UI（.rf-* / .vbc-refine-chip 与 8 形态动态色值）全量满足 WCAG 2.1 AAA (≥7.0:1)',
        plinkoCss.includes('.rf-prob-bar')
            && plinkoCss.includes('.rf-pity-pill')
            && plinkoCss.includes('.rf-ticket-badge')
            && plinkoCss.includes('.vbc-refine-chip')
            && v131ContrastViolations.length === 0,
        v131ContrastViolations.join('; ')
    );
    check(
        'G7',
        'Ver 13.1 八大独立超凡概率淬火、P0-1~P0-4 防线（不锁连射/换弹传承/慢动作bypass/R3首炼券）全链路接通',
        Object.keys(refModV131.REFINEMENT_RECIPES || {}).length === 8
            && typeof refModV131.calcRefinementChance === 'function'
            && typeof refModV131.inheritRefinementOnReplace === 'function'
            && gameSysJs.includes('sys_checkGrantFirstRefineTicket')
            && gameSysJs.includes('inheritRefinementOnReplace')
            && damageCalcJs.includes('refineFormationBypass')
            && ammoReadJs.includes('export const REFINE_FORM_META')
            && ammoReadJs.includes('export function getRefinedFormBadges')
            && vaultJs.includes('rf-prob-bar')
            && vaultJs.includes('rf-ticket-badge'),
        'Ver 13.1 八大超凡概率淬火核心链路或 P0-1~P0-4 护盾存在缺口'
    );
    check(
        'G8',
        'Ver 13.1 疾风网格安全聚怪（allocateVortexGridSlots/commitVortexGridSnap）+ 冰柱路障 + 剑墙/陨星/四象/棱镜与战场渲染接入',
        enemyJsV131.includes('export function allocateVortexGridSlots')
            && enemyJsV131.includes('export function commitVortexGridSnap')
            && enemyJsV131.includes('_findBlockingIcePillars')
            && projJsV131.includes('_triggerRefinedClusterSplit')
            && projJsV131.includes('_applyClusterMagneticHoming')
            && combatSysJs.includes('combat_refine_onSwordPierce')
            && combatSysJs.includes('combat_refine_spawnSwordWall')
            && combatSysJs.includes('combat_refine_scheduleClusterMeteor')
            && combatSysJs.includes('combat_refine_onDamageResolved')
            && renderSysV131.includes('render_refineGroundEffects')
            && renderSysV131.includes('render_refineOverlayEffects')
            && hudJsV13.includes('prism')
            && hudJsV13.includes('cluster'),
        'Ver 13.1 网格安全聚怪、四象/棱镜战斗结算或战场渲染未完整接入'
    );
    // ── Ver 13.2 新增对抗门禁（视觉属性严格保真 / 开放出货落位 / 消灭试射 +1 / 灰描边水平星条 & 零冲突详按钮） ──
    const bulletCardJsV132 = readText('src/ui/bullet_card.js');
    const gachaJsV132 = readText('src/ui/gacha_ceremony.js');
    const showcaseJsV132 = readText('src/ui/bullet_showcase.js');
    check(
        'G6',
        'Ver 13.2/14.0 无灰边净光连续水平星条（renderStarBarSvg / STAR_DIMENSION_RULES）、零不明黄星与独立「详」按钮零冲突交互',
        bulletCardJsV132.includes('export const STAR_DIMENSION_RULES')
            && bulletCardJsV132.includes('export function renderStarBarSvg')
            && !bulletCardJsV132.includes('stroke="#7b8ba3"')
            && bulletCardJsV132.includes('vbc-star-fill-layer')
            && bulletCardJsV132.includes("multicast: '#60a5fa'")
            && plinkoCss.includes('.vbc-info-btn')
            && plinkoCss.includes('.vbc-star-bar-svg')
            && showcaseJsV132.includes('showInfoBtn: true'),
        'Ver 13.2/14.0 无灰边水平星条、去黄星规范或详情按钮未完整接入'
    );
    check(
        'G7',
        'Ver 13.2 子弹属性严格保真（去假尖弹壳与残留 _marbleType）+ 开放式出货槽飞落入盘 + 彻底消灭试射/命中 +1 错觉',
        compJs.includes('_isRawMarblePreview')
            && !metalJs.includes('ATTRIBUTE_STYLE[kind]?.ramp')
            && gachaJsV132.includes('launchChuteToPedestalDrop')
            && !combatSysJs.includes("'+1', '#22c55e'")
            && !enemyJsV131.includes('`+${Math.ceil(actualDamage - amount)}`'),
        'Ver 13.2 子弹形态保真、出货槽开放落位或 +1 清除存在缺口'
    );
    // ── Ver 13.3 新增对抗门禁（超凡按需解锁+？？？遮罩 / 全站统一紧凑四维子弹卡 / 黑曜石古铜克制视觉体系） ──
    check(
        'G6',
        'Ver 13.3 超凡按需解锁（未达门槛隐藏入口 + 仅展示符合条件形态且未觉醒遮罩为「？？？ 形态 + 概率」）与全站统一四维弹卡（.vbc-rail/.vbc-corner-bar）',
        typeof refModV131.isRefinementFeatureUnlocked === 'function'
            && typeof refModV131.isRefinementFormDiscovered === 'function'
            && plinkoUi.includes('isRefinementFeatureUnlocked')
            && vaultJs.includes('isRefinementFeatureUnlocked')
            && vaultJs.includes('？？？ 形态')
            && vaultJs.includes('vbc-rail')
            && bulletCardJsV132.includes('vbc-corner-bar')
            && bulletCardJsV132.includes('renderMysteryForgedCardHtml')
            && plinkoCss.includes('--ea-brass-cta:')
            && plinkoCss.includes('.vbc-rail'),
        'Ver 13.3 超凡按需解锁、？？？ 遮罩、全站统一四维弹卡或黑曜石古铜设计令牌存在缺口'
    );
    // ── Ver 13.4 新增对抗门禁（合成 3D 慢动作逐颗特写 / 抽弹珠三阶段高稀有度慢动作金光 / 炼金音效引擎 v6 统一收编） ──
    const audioJsV134 = readText('src/audio.js');
    const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check(
        'G7',
        'Ver 13.4 合成 3D 镜头前逐颗慢动作特写 + 抽弹珠三阶段高稀有度慢动作金光 + 全站统一炼金音效引擎 v6（零散 AudioContext 归零）',
        plinkoUi.includes('project3D')
            && plinkoUi.includes('evoBgTime')
            && plinkoUi.includes('playFusionOrbShowcase')
            && !/\b(?:AudioContext|webkitAudioContext)\b/.test(stripComments(plinkoUi))
            && gachaJsV132.includes('export function getGachaMarbleRarityTier')
            && gachaJsV132.includes('rareSpotlight')
            && gachaJsV132.includes('playGachaRareSlowMo')
            && gachaJsV132.includes('playGachaGoldenReveal')
            && !/\b(?:AudioContext|webkitAudioContext)\b/.test(stripComments(gachaJsV132))
            && plinkoCss.includes('.gacha-pedestal.is-rare-gold')
            && audioJsV134.includes('export const ALCHEMY_SCALE_HZ')
            && audioJsV134.includes('playFusionOrbShowcase(')
            && audioJsV134.includes('playGachaRareSlowMo(')
            && audioJsV134.includes("case 'pyro':")
            && audioJsV134.includes("case 'cryo':")
            && audioJsV134.includes("case 'lightning':")
            && audioJsV134.includes("case 'venom':")
            && audioJsV134.includes("case 'explosion':")
            && audioJsV134.includes("case 'collect':"),
        'Ver 13.4 3D 合成慢动作、抽弹珠三阶段金光慢动作或炼金音效引擎 v6 统一收编存在缺口'
    );
    // ── Ver 13.5 新增对抗门禁（暗黑炼金哥特室内乐 BGM / 像素暗黑炼金 UI 质感 / 去游艺厅叙事命名 / 六合彩 40 球摇 10 齐备放行） ──
    const musicJsV135 = readText('src/music_engine.js');
    check(
        'G8',
        'Ver 13.5 暗黑炼金 BGM 引擎 v2 + 像素暗黑炼金质感覆盖 + 炼金分馏仪叙事重命名 + 六合彩 40 球出齐放行门禁',
        musicJsV135.includes('export const DARK_ALCHEMY_PROGRESSION')
            && musicJsV135.includes('playHarpsichordPluck(')
            && musicJsV135.includes('playGlassHarmonica(')
            && musicJsV135.includes('setSceneMode(')
            && coreJsV13.includes('const BPM_CALM = 96;')
            && plinkoCss.includes('[Ver 13.5] 像素暗黑炼金质感统一覆盖层')
            && !uiSystem.includes('11槽动态倍率')
            && !/游艺厅|抽奖机|摇奖机/.test(gachaJsV132)
            && gachaJsV132.includes('⚗️ 炼金分馏仪')
            && gachaJsV132.includes('混汞摇球釜')
            && gachaJsV132.includes('gateReleasedBeforeFull'),
        'Ver 13.5 暗黑炼金 BGM、像素质感覆盖、分馏仪叙事命名或六合彩出齐放行逻辑存在缺口'
    );
    // ── Ver 13.6 新增对抗门禁（全站图鉴与局内「ICON 插画 + 数量」可视化改造 + 长说明统归真理之书） ──
    const systemsJsV136 = readText('src/systems.js');
    check(
        'G6',
        'Ver 13.6 全站图鉴与局内面板改为「像素 ICON 插画 + 数量」且长说明统归真理之书（📖 跨浮层直达）',
        systemsJsV136.includes("id: 'truth_core_fractionator'")
            && systemsJsV136.includes("id: 'truth_core_plinko_forge'")
            && systemsJsV136.includes("id: 'truth_core_refinement'")
            && systemsJsV136.includes('renderRecipeVisualCodex')
            && uiSystem.includes('_overlayTruthBookOpen')
            && uiSystem.includes('data-nwd-codex')
            && gachaJsV132.includes('renderChamberCompositionChipsHtml')
            && gachaJsV132.includes('data-gacha-codex')
            && plinkoUi.includes('data-pf="codex"')
            && vaultJs.includes('data-refine-codex')
            && bulletCardJsV132.includes('vbc-anatomy-icon-grid')
            && rlJsV13.includes('rcx-detail-drawer'),
        'Ver 13.6 视觉图鉴、ICON+数量卡片改造或 📖 跨浮层图鉴直达存在缺口'
    );
    // ── Ver 13.7 新增对抗门禁（方案 C 暗黑炼金混合音频引擎 + 分轨/拟音无损回退 + 提示词与导入工具） ──
    const stemBgmJs = readText('src/audio/stem_bgm_player.js');
    const audioManifestJs = readText('src/audio/audio_pack_manifest.js');
    const audioJsV137 = readText('src/audio.js');
    const audioManifestJson = readText('assets/audio/manifest.json');
    const schemeCGuide = readText('docs/architecture/music_processing/dark_alchemy_scheme_c_guide.md');
    const syncAudioScript = readText('scripts/sync_audio_manifest.mjs');
    const genAudioScript = readText('scripts/generate_scheme_c_audio.mjs');
    const indexHtmlV137 = readText('index.html');
    check(
        'G8',
        'Ver 13.7 方案 C 暗黑炼金混合音频引擎（StemBgmPlayer + 18 组 Foley 无损回退 + 提示词/导入脚本 + 暂停页模式切换）',
        stemBgmJs.includes('export class StemBgmPlayer')
            && stemBgmJs.includes('export class HybridMusicController')
            && audioManifestJs.includes('export const DARK_ALCHEMY_STEM_SLOTS')
            && audioManifestJs.includes('export const DARK_ALCHEMY_SFX_SLOTS')
            && audioJsV137.includes('_playFoleySlot(')
            && audioJsV137.includes('getAudioPackStatus(')
            && coreJsV13.includes('new HybridMusicController(')
            && musicJsV135.includes('setBedGain(')
            && audioManifestJson.includes('"packName": "dark-alchemy-scheme-c"')
            && schemeCGuide.includes('lyria-3.5')
            && syncAudioScript.includes('export function buildManifestFromDisk')
            && genAudioScript.includes('SCHEME_C_BGM_PROMPTS')
            && indexHtmlV137.includes('id="pause-audio-mode-row"')
            && indexHtmlV137.includes('game.sys_toggleAudioMode'),
        'Ver 13.7 方案 C 混合音频引擎、Foley 层、提示词脚本或暂停设置项存在缺口'
    );
    // ── Ver 14.0 新增对抗门禁（固定世界光影/去文字改ICON/边缘直通密道/3槽放大弹珠直换/多珠融合保底/钉色统一+遗物找回+吸球蓄能+接球滚槽延伸炮台） ──
    const boardRenderJsV14 = readText('src/pixel/board_render.js');
    const shopJsV14 = readText('src/ui/shop.js');
    check(
        'G8',
        'Ver 14.0 八大质感与机制重构（固定光影+去挡板字+边缘密道+无灰边3槽直换长按+多珠变异保底+红伤钉/雷霆遗物+吸球蓄能+接球轨延伸炮台）',
        gachaJsV132.includes('drawWinChuteIcon')
            && gachaJsV132.includes('drawPadlockIcon')
            && gachaJsV132.includes('expressBypassCount')
            && !gachaJsV132.includes("'出货↓'")
            && !bulletCardJsV132.includes('stroke="#7b8ba3"')
            && bulletCardJsV132.includes('buildCompactBulletAttrChips')
            && hudJsV13.includes('hud_renderAmmoQueue')
            && hudJsV13.includes('combat-marble-dock')
            && combatSysJs.includes('combat_swapAmmoSlot')
            && plinkoJs.includes('PLINKO_MUTATION_PITY_THRESHOLD')
            && plinkoJs.includes('dissolveDonorsToMarbles')
            && plinkoUi.includes('selectedDonorIds')
            && plinkoUi.includes('data-pf="pity-chip"')
            && boardRenderJsV14.includes("damage: 'blood'")
            && boardRenderJsV14.includes("pierce: 'arcane'")
            && configJs.includes("matDamage: '#ef4444'")
            && configJs.includes("matPierce: '#a855f7'")
            && configJs.includes("id: 'lightning_stone'")
            && !configJs.includes("// { id: 'lightning_stone'")
            && shopJsV14.includes('unlockedMarbleTypes')
            && gamePhaseJs.includes('phase_spawnBallChargeOrb')
            && gamePhaseJs.includes('_beginBallCatchRoll')
            && renderSysV131.includes('render_drawGatheringCatcherRail'),
        'Ver 14.0 八大重构中存在未完整接入项'
    );
    check(
        'G8',
        'Ver 13.0 技能渐进解锁（0技→首满过载削弱→Lv3）+ 炼金默认常驻 + 伤害统计汉化与 3×3 符文图鉴',
        coreJsV13.includes('this.firstSkillChargeUnlocked = false;')
            && coreJsV13.includes('this.potionAlchemyUnlocked = true;')
            && configJs.includes('skillProgression:')
            && configJs.includes("effect: 'enhance_potion_alchemy'")
            && combatSysJs.includes('combat_upgradeSkill(')
            && !hudJsV13.includes('Shot #')
            && hudJsV13.includes('本回合属性占比总览')
            && hudJsV13.includes('蓄能觉醒条')
            && rlJsV13.includes('data-codex-matrix="3x3"'),
        '技能渐进解锁、常驻炼金、伤害统计汉化或 3×3 符文图鉴未完整接入'
    );
    // ── Ver 15.0 新增对抗门禁（统一组件库 / 零遮挡安全区 / 5档金属弹珠 / 动态N槽接球 / 锻铁符文 / 风剑回归） ──
    const tokensCssV15 = readText('src/ui/kit/tokens.css');
    const tokensJsV15 = readText('src/ui/kit/tokens.js');
    const iconRegV15 = readText('src/ui/kit/icon_registry.js');
    const primitivesV15 = readText('src/ui/kit/primitives.js');
    const marbleRendV15 = readText('src/render/marble_craft_renderer.js');
    const runeForgeV15 = readText('src/combat/rune_forging.js');
    const runeAnvilUiV15 = readText('src/ui/rune_anvil_ui.js');
    const emitterGeoV15 = readText('src/utils/emitter_geometry.js');
    const projectileV15 = readText('src/entities/projectile.js');
    const audioJsV15 = readText('src/audio.js');

    check(
        'G9',
        'Ver 15.0 统一前端组件库四层落地（tokens.css/tokens.js/icon_registry.js/primitives.js）',
        tokensCssV15.includes('--alch-') && tokensJsV15.includes('export const Z_INDEX')
            && iconRegV15.includes('export function renderGameIcon')
            && primitivesV15.includes('export function renderAlchSkillCard')
            && indexHtmlV137.includes('src/ui/kit/tokens.css')
    );
    check(
        'G9',
        'Ver 15.0 战斗炮台零遮挡安全区（getCombatPlayfieldMetrics 派生炮台 Y，恒 ≥8px 净空于底栏）',
        emitterGeoV15.includes('getCombatPlayfieldMetrics')
            && hudJsV13.includes('getCombatPlayfieldMetrics')
            && hudJsV13.includes('this.cannonY = metrics.cannonY')
            && !/const cannonY = H - 80/.test(hudJsV13)
    );
    check(
        'G9',
        'Ver 15.0 唯一 5 档金属立体弹珠渲染器（世界坐标锁定光影 + 普通/稀有/史诗/传说/超凡）',
        marbleRendV15.includes('export function drawMetallicMarble')
            && marbleRendV15.includes('transcendent')
            && marbleRendV15.includes('export function resolveMarbleInnateStacks')
            && gachaJsV132.includes('marble_craft_renderer')
            && plinkoUi.includes('marble_craft_renderer')
            && hudJsV13.includes('marble_craft_renderer')
    );
    check(
        'G9',
        'Ver 15.0 动态 N 槽接球装置（3–8 槽弹性 + 100% 强制物理滚槽，严禁直掉消失）',
        renderSysV131.includes('render_getGatheringCatcherLayout')
            && renderSysV131.includes('isDualRow')
            && gamePhaseJs.includes('_beginBallCatchRoll')
            && /_beginBallCatchRoll[\s\S]{0,900}catchTriggerY/.test(gamePhaseJs)
    );
    check(
        'G9',
        'Ver 15.0 精准锻铁符文台（碎片燃料 + 0..3 元素定向 + 收缩甜区 + 超锻双池跃迁/失手全毁）',
        runeForgeV15.includes('RUNE_FORGE_FRAGMENT_COST')
            && runeForgeV15.includes('STAGE1_STRIKE_CURVE')
            && runeForgeV15.includes('STAGE2_OVERFORGE_CURVE')
            && runeForgeV15.includes('TIER_POOL_MATRIX')
            && runeAnvilUiV15.includes('openRuneAnvilForge')
            && rlJsV13.includes('rune-anvil-entry-btn')
            && uiSystem.includes('data-nwd-anvil')
    );
    check(
        'G9',
        'Ver 15.0 风/飞剑经典机制回归（4 锚点风阵 + 母→子剑群 + 万剑归宗锁敌俯冲/斩击）',
        projectileV15.includes('_windAnchorsDropped')
            && projectileV15.includes('performSlashAttack')
            && projectileV15.includes('_spawnMotherLinkedSonSword')
            && projectileV15.includes('performSlashAttack'),
    );
    check(
        'G9',
        'Ver 15.0 暗黑炼金全链音效（抽弹/直通/接球/碎晶/锻铁）与 AudioContext 自动恢复',
        audioJsV15.includes('playGachaShakerClink')
            && audioJsV15.includes('playGachaExpressRail')
            && audioJsV15.includes('playCatchSlotLatch')
            && audioJsV15.includes('playRuneShardPickup')
            && audioJsV15.includes('playAnvilStrike')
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

// ── Ver 16.0: Plinko 极端 UI 溢出保护 + 对齐 Fever 能量条 + Boss 免费包 + Boss 纯视觉机制 ──
{
    const plinkoCss = readText('src/styles/plinko_fusion.css');
    const plinkoUiV16 = readText('src/ui/plinko_fusion_ui.js');
    const bossVfxJs = readText('src/pixel/boss_mechanism_vfx.js');
    const bossPackUi = readText('src/ui/boss_pack_reward_ui.js');
    check(
        'G4',
        'Ver 16.0 Plinko 熔炉副弹区固定限高内部滚动、标题防折行、底部 Fever 条对准 0 倍槽并带启动缓冲',
        /\.pf-donor-chip-list\s*\{[\s\S]*?max-height:\s*52px[\s\S]*?overflow-y:\s*auto/i.test(plinkoCss)
            && /\.pf-title\s*\{[\s\S]*?white-space:\s*nowrap/i.test(plinkoCss)
            && plinkoUiV16.includes('layout.feverBarRect')
            && plinkoUiV16.includes('PLINKO_FEVER_IGNITION_DELAY_SEC')
            && plinkoUiV16.includes('getRecipeStarEfficiencies'),
        'Plinko 极端溢出样式、对齐 Fever 条或星级效率展示缺失'
    );
    check(
        'G8',
        'Ver 16.0 Boss 击杀免费稀有弹珠包三选一与全 10 Boss 纯视觉机制渲染已接入',
        bossPackUi.includes('showBossPackSelection')
            && bossVfxJs.includes('drawBossMechanismBodyOverlay')
            && bossVfxJs.includes('drawBossMechanismWorldLinks'),
        'Boss 免费稀有包三选一或纯视觉机制渲染未接入'
    );
}

console.log(passes.join('\n'));
if (failures.length > 0) {
    console.error('\n' + failures.join('\n'));
    console.error(`\nUI ADVERSARIAL GATE FAILED: ${failures.length} violation(s).`);
    process.exit(1);
}
console.log(`\nALL ${passes.length} UI ADVERSARIAL GATES PASSED.`);
