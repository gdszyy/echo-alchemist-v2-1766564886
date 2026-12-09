/**
 * src/ui/merchant_ceremony.js — [Ver 15.1] 神秘炼金商半身立绘、到访周期判定与工坊到访演出
 *
 * 职责：
 *  1. drawMerchantPortrait(ctx, size, opts) / renderMerchantPortraitDataUrl(size) / renderMerchantPortraitHtml(opts)
 *     程序化暗黑炼金风格「神秘炼金商」半身立绘（兜帽长袍暗影 + 琥珀微光双瞳 + 发光黄铜炼金提灯
 *     + 胸前多色发光弹珠瓶 + 暗金铆钉纹饰边），同时支持 Canvas 2D 与无头环境 SVG 零报错降级。
 *  2. isMerchantVisitingThisRound(game) / getMerchantVisitSummary(game)
 *     按回合/商店周期判定神秘炼金商是否造访工坊第 4 席位（R2 起自然可遇，每 2 回合或局内商店到访期必现）。
 *  3. playMerchantArrivalCeremony(game, options)
 *     进入工坊且本回合首次到访时播放 ~1.4s L8 轻覆层暗黑炼金到访演出（暖金提灯光束扫过石门 +
 *     立绘淡入 + 提灯轻响音效 + 氛围字幕），任意点击/按键立即可跳过，零阻塞、不锁死。
 *  4. dismissMerchantArrivalCeremony(game)
 *     供阶段切换 / ui_clearTransientOverlays 清理残留演出覆层。
 */

import { audio } from '../audio.js';
import { getStageShopProfile } from '../data/stage_shop_catalog.js';
import { Z_INDEX } from './kit/tokens.js';

const PORTRAIT_CACHE = new Map();
const CEREMONY_OVERLAY_ID = 'merchant-arrival-overlay';
const CEREMONY_STYLE_ID = 'alch-merchant-ceremony-styles';
const DEFAULT_CEREMONY_DURATION_MS = 1400;
const REDUCED_MOTION_DURATION_MS = 450;

const activeCeremonySessions = new WeakMap();

function escapeAttr(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildFallbackPortraitSvgDataUrl(size = 96) {
    const s = Math.max(48, Math.round(Number(size) || 96));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 96 96">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#151024"/><stop offset="100%" stop-color="#080910"/></linearGradient>
<radialGradient id="lg" cx="76%" cy="46%" r="52%"><stop offset="0%" stop-color="#fde047" stop-opacity="0.48"/><stop offset="55%" stop-color="#f59e0b" stop-opacity="0.16"/><stop offset="100%" stop-color="#080910" stop-opacity="0"/></radialGradient>
</defs>
<rect width="96" height="96" fill="url(#bg)"/>
<rect width="96" height="96" fill="url(#lg)"/>
<path d="M10 92 L10 34 Q48 6 86 34 L86 92 Z" fill="none" stroke="#5c4524" stroke-width="2"/>
<path d="M16 94 Q20 56 34 46 Q46 38 58 46 Q72 56 76 94 Z" fill="#141826" stroke="#c89b3c" stroke-width="2"/>
<path d="M27 52 Q28 20 46 16 Q64 20 65 52 Q56 58 46 58 Q36 58 27 52 Z" fill="#181b2c" stroke="#d4a644" stroke-width="1.8"/>
<ellipse cx="46" cy="39" rx="13" ry="14" fill="#05060b"/>
<rect x="38" y="37" width="5" height="3" fill="#fde047"/>
<rect x="49" y="37" width="5" height="3" fill="#fde047"/>
<line x1="25" y1="60" x2="66" y2="86" stroke="#8a6328" stroke-width="4"/>
<circle cx="34" cy="67" r="5" fill="#f97316" stroke="#fde68a" stroke-width="1.2"/>
<circle cx="46" cy="74" r="5" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.2"/>
<circle cx="58" cy="81" r="5" fill="#c084fc" stroke="#f3e8ff" stroke-width="1.2"/>
<rect x="69" y="38" width="14" height="19" fill="#f59e0b" stroke="#6e4b16" stroke-width="2"/>
<rect x="73" y="42" width="6" height="11" fill="#fef08a"/>
<rect x="2" y="2" width="92" height="92" fill="none" stroke="#a6823c" stroke-width="2"/>
</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * 在 Canvas 2D 上绘制高质感暗黑炼金「神秘炼金商」半身立绘
 * - 兜帽长袍暗影 + 暗金滚边
 * - 兜帽阴影下微发光的琥珀双瞳
 * - 右手高提发光黄铜炼金提灯与暖金光束
 * - 胸前斜挂多色发光弹珠瓶（烈焰红 / 冰霜青 / 奥术紫）
 * - 暗金铆钉纹饰框
 */
export function drawMerchantPortrait(ctx, size = 96, options = {}) {
    if (!ctx) return false;
    const S = Math.max(48, Math.round(Number(size) || 96));
    const u = S / 96;
    const glowPhase = Number.isFinite(options.glowPhase) ? options.glowPhase : 0.8;

    ctx.save();
    ctx.scale(u, u);

    // 1. 暗黑炼金石拱壁龛背景
    const bg = ctx.createLinearGradient(0, 0, 0, 96);
    bg.addColorStop(0, '#161124');
    bg.addColorStop(0.55, '#0d0e1a');
    bg.addColorStop(1, '#07080f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 96, 96);

    // 石壁淡刻炼金星环
    ctx.strokeStyle = 'rgba(212, 166, 68, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(46, 40, 29, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(46, 40, 22, 0, Math.PI * 2);
    ctx.stroke();

    // 拱门轮廓
    ctx.strokeStyle = 'rgba(110, 85, 41, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 92);
    ctx.lineTo(8, 34);
    ctx.quadraticCurveTo(48, 4, 88, 34);
    ctx.lineTo(88, 92);
    ctx.stroke();

    // 2. 暖金炼金提灯环境光晕
    const lanternX = 75;
    const lanternY = 47;
    const halo = ctx.createRadialGradient(lanternX, lanternY, 3, lanternX, lanternY, 54);
    halo.addColorStop(0, `rgba(254, 240, 138, ${0.42 + glowPhase * 0.14})`);
    halo.addColorStop(0.35, `rgba(245, 158, 11, ${0.22 + glowPhase * 0.08})`);
    halo.addColorStop(0.7, 'rgba(168, 85, 247, 0.09)');
    halo.addColorStop(1, 'rgba(7, 8, 15, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 96, 96);

    // 3. 长袍肩披与躯干暗影
    const cloakGrad = ctx.createLinearGradient(14, 44, 78, 94);
    cloakGrad.addColorStop(0, '#121524');
    cloakGrad.addColorStop(0.6, '#1c1830');
    cloakGrad.addColorStop(1, '#2a1f28');
    ctx.fillStyle = cloakGrad;
    ctx.beginPath();
    ctx.moveTo(11, 94);
    ctx.quadraticCurveTo(16, 58, 32, 49);
    ctx.lineTo(60, 49);
    ctx.quadraticCurveTo(75, 58, 80, 94);
    ctx.closePath();
    ctx.fill();

    // 长袍披肩暗金滚边
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(15, 92);
    ctx.quadraticCurveTo(21, 62, 34, 53);
    ctx.lineTo(58, 53);
    ctx.quadraticCurveTo(70, 62, 74, 92);
    ctx.stroke();

    // 内襟暗纹褶皱
    ctx.fillStyle = '#090b13';
    ctx.beginPath();
    ctx.moveTo(35, 53);
    ctx.lineTo(56, 53);
    ctx.lineTo(52, 94);
    ctx.lineTo(39, 94);
    ctx.closePath();
    ctx.fill();

    // 4. 宽大兜帽外廓与暗金刺绣边
    const hoodGrad = ctx.createLinearGradient(24, 14, 68, 56);
    hoodGrad.addColorStop(0, '#18192b');
    hoodGrad.addColorStop(0.65, '#251e38');
    hoodGrad.addColorStop(1, '#3b2b28');
    ctx.fillStyle = hoodGrad;
    ctx.beginPath();
    ctx.moveTo(24, 52);
    ctx.quadraticCurveTo(22, 22, 46, 13);
    ctx.quadraticCurveTo(68, 22, 67, 52);
    ctx.quadraticCurveTo(56, 58, 46, 57);
    ctx.quadraticCurveTo(35, 58, 24, 52);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 兜帽右侧受提灯暖光照亮边缘
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(52, 16);
    ctx.quadraticCurveTo(66, 25, 65, 50);
    ctx.stroke();

    // 兜帽深渊脸影
    ctx.fillStyle = '#05060b';
    ctx.beginPath();
    ctx.ellipse(45.5, 39, 13.5, 14.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 5. 兜帽阴影下微发光的琥珀双瞳
    const drawEye = (ex, ey) => {
        const eg = ctx.createRadialGradient(ex, ey, 0.5, ex, ey, 6.5);
        eg.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
        eg.addColorStop(0.45, 'rgba(245, 158, 11, 0.55)');
        eg.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(ex, ey, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(ex - 3.2, ey);
        ctx.lineTo(ex, ey - 1.7);
        ctx.lineTo(ex + 3.2, ey);
        ctx.lineTo(ex, ey + 1.7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ex - 0.8, ey - 0.8, 1.6, 1.6);
    };
    drawEye(39.5, 38.5);
    drawEye(51.5, 38.5);

    // 6. 胸前斜挂革带 + 3 枚多色发光弹珠瓶
    ctx.strokeStyle = '#5c411f';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(22, 60);
    ctx.lineTo(66, 86);
    ctx.stroke();
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(22, 58.2);
    ctx.lineTo(66, 84.2);
    ctx.stroke();

    const vials = [
        { x: 31, y: 66, core: '#fb923c', rim: '#fde68a', glow: 'rgba(249, 115, 22, 0.55)' },
        { x: 44, y: 74, core: '#38bdf8', rim: '#e0f2fe', glow: 'rgba(56, 189, 248, 0.55)' },
        { x: 57, y: 81, core: '#c084fc', rim: '#f3e8ff', glow: 'rgba(192, 132, 252, 0.55)' },
    ];
    for (const v of vials) {
        // 瓶塞与黄铜瓶颈
        ctx.fillStyle = '#a6823c';
        ctx.fillRect(v.x - 2, v.y - 7.5, 4, 2.5);
        // 微光外晕
        const vg = ctx.createRadialGradient(v.x, v.y, 1, v.x, v.y, 8.5);
        vg.addColorStop(0, v.glow);
        vg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(v.x, v.y, 8.5, 0, Math.PI * 2);
        ctx.fill();
        // 弹珠球瓶
        ctx.fillStyle = v.core;
        ctx.beginPath();
        ctx.arc(v.x, v.y, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = v.rim;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        // 左上固定世界高光
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(v.x - 2.3, v.y - 2.3, 1.8, 1.8);
    }

    // 7. 右侧提灯挂钩与发光黄铜炼金提灯
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(64, 56);
    ctx.quadraticCurveTo(73, 44, lanternX, 34);
    ctx.stroke();
    // 提灯顶盖与底座
    ctx.fillStyle = '#8f6928';
    ctx.beginPath();
    ctx.moveTo(lanternX - 8, 38);
    ctx.lineTo(lanternX, 32);
    ctx.lineTo(lanternX + 8, 38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6e4e1a';
    ctx.fillRect(lanternX - 7, 56, 14, 4);
    // 提灯琉璃内焰
    const flameGrad = ctx.createLinearGradient(lanternX, 38, lanternX, 56);
    flameGrad.addColorStop(0, '#fef9c3');
    flameGrad.addColorStop(0.45, '#fde047');
    flameGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = flameGrad;
    ctx.fillRect(lanternX - 5.5, 38, 11, 18);
    // 提灯黄铜肋框
    ctx.strokeStyle = '#5c4119';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(lanternX - 6, 38, 12, 18);
    ctx.beginPath();
    ctx.moveTo(lanternX, 38);
    ctx.lineTo(lanternX, 56);
    ctx.stroke();
    // 提灯白热灯芯
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(lanternX - 1.5, 44, 3, 6);

    // 8. 暗金纹饰外框与四角黄铜铆钉
    ctx.strokeStyle = '#6e5529';
    ctx.lineWidth = 2;
    ctx.strokeRect(1.5, 1.5, 93, 93);
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 1;
    ctx.strokeRect(3.5, 3.5, 89, 89);
    ctx.fillStyle = '#fde68a';
    for (const [rx, ry] of [[5, 5], [89, 5], [5, 89], [89, 89]]) {
        ctx.fillRect(rx - 1, ry - 1, 2.5, 2.5);
    }

    ctx.restore();
    return true;
}

/**
 * 渲染神秘炼金商立绘为 DataURL（优先真实 Canvas 2D 绘制，无头/异常时降级内置暗黑炼金 SVG DataURL）
 */
export function renderMerchantPortraitDataUrl(size = 96) {
    const px = Math.max(48, Math.min(256, Math.round(Number(size) || 96)));
    if (PORTRAIT_CACHE.has(px)) {
        return PORTRAIT_CACHE.get(px);
    }
    try {
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            const canvas = document.createElement('canvas');
            canvas.width = px;
            canvas.height = px;
            const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
            if (ctx) {
                drawMerchantPortrait(ctx, px);
                if (typeof canvas.toDataURL === 'function') {
                    const url = canvas.toDataURL('image/png');
                    if (typeof url === 'string' && url.startsWith('data:image/')) {
                        PORTRAIT_CACHE.set(px, url);
                        return url;
                    }
                }
            }
        }
    } catch {
        // 无头环境安全降级到 SVG DataURL
    }
    const fallback = buildFallbackPortraitSvgDataUrl(px);
    PORTRAIT_CACHE.set(px, fallback);
    return fallback;
}

/** 官方维斯帕高清立绘路径（Concept Bible P05 正版立绘） */
export const OFFICIAL_VESPER_PORTRAIT_SRC = 'assets/pixel-production/rooms/merchant.png';

/**
 * 生成神秘炼金商半身立绘 HTML 片段（用于工坊第 4 席位、到访演出、商店页头）
 */
export function renderMerchantPortraitHtml(opts = {}) {
    const size = Math.max(40, Math.min(180, Math.round(Number(opts.size) || 88)));
    const variant = opts.variant || 'card';
    const alt = escapeAttr(opts.alt || '神秘炼金商');
    const extraClass = opts.className ? ` ${escapeAttr(opts.className)}` : '';
    const src = renderMerchantPortraitDataUrl(Math.max(96, size * 2));
    const badgeHtml = opts.showBadge
        ? `<span class="merchant-portrait-badge" style="position:absolute;left:50%;bottom:2px;transform:translateX(-50%);padding:1px 5px;background:rgba(12,10,20,0.92);border:1px solid #d4a644;color:#fef3c7;font-size:9px;font-weight:900;white-space:nowrap;line-height:1.2;">🕯️ 到访</span>`
        : '';
    return `<div class="merchant-portrait-frame merchant-portrait--${escapeAttr(variant)}${extraClass}" style="position:relative;width:${size}px;height:${size}px;max-width:100%;max-height:100%;display:inline-flex;align-items:center;justify-content:center;background:#090b13;border:1.5px solid #a6823c;box-shadow:inset 0 0 12px rgba(245,158,11,0.18), 0 2px 0 #07060c;overflow:hidden;flex-shrink:0;">`
        + `<img class="merchant-portrait-img" src="${OFFICIAL_VESPER_PORTRAIT_SRC}" data-fallback-src="${src}" onerror="this.onerror=null;this.src=this.dataset.fallbackSrc" alt="${alt}" width="${size}" height="${size}" style="width:100%;height:100%;object-fit:cover;display:block;image-rendering:auto;" />`
        + badgeHtml
        + `</div>`;
}

/**
 * 判定本回合神秘炼金商是否造访炼金工坊（成为工坊第 4 席位）
 * - R1 或教程局 / 结束局不触发；
 * - R2 起自然可遇：每 2 回合（R2/R4/R6...）固定造访，或局内商店周期处于激活态（isActive）时造访；
 * - 支持 _forceMerchantVisitRound / _suppressMerchantVisitRound 测试与事件覆盖。
 */
export function isMerchantVisitingThisRound(game) {
    if (!game || game.gameOver || game._isTutorialRun) return false;
    const round = Math.max(1, Math.floor(Number(game.round) || 1));
    if (round < 2) return false;
    if (game._forceMerchantVisitRound === round) return true;
    if (game._suppressMerchantVisitRound === round) return false;
    const schedule = typeof game.sys_getRunShopScheduleState === 'function'
        ? game.sys_getRunShopScheduleState()
        : null;
    if (schedule?.isActive) return true;
    return false;
}

/**
 * 获取本回合提灯拾荒商的摊位摘要（供工坊三仪殿第 4 席位展示）
 */
export function getMerchantVisitSummary(game) {
    const visiting = isMerchantVisitingThisRound(game);
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const fragments = Math.max(0, Math.floor(Number(game?.runFragments) || 0));
    const schedule = typeof game?.sys_getRunShopScheduleState === 'function'
        ? game.sys_getRunShopScheduleState()
        : null;
    const hasRunShopStock = Boolean(schedule?.isActive || (Array.isArray(game?.runShopInventory) && game.runShopInventory.length > 0));
    const profile = getStageShopProfile(round, game?.chapter);
    return {
        visiting,
        round,
        fragments,
        hasRunShopStock,
        stallName: profile.stallName,
        loreQuote: profile.loreQuote,
        badge: schedule?.isActive ? '秘摊营业' : '限时到访',
        stockSummary: '阵型直购 · 阶段奇珍 · 符文秘宝',
    };
}

function ensureCeremonyStyles() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    if (document.getElementById(CEREMONY_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = CEREMONY_STYLE_ID;
    style.textContent = `
        #${CEREMONY_OVERLAY_ID} {
            position: fixed;
            inset: 0;
            width: 100vw;
            height: 100dvh;
            max-height: 100dvh;
            z-index: ${Math.max(7250, (Z_INDEX.ROUND_BANNER || 7200) + 50)};
            background: radial-gradient(circle at 50% 42%, rgba(28, 19, 40, 0.84) 0%, rgba(6, 7, 13, 0.90) 72%);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            box-sizing: border-box;
            overflow: hidden !important;
            cursor: pointer;
            user-select: none;
            -webkit-user-select: none;
            animation: alchMerchantOverlayIn 0.24s ease-out forwards;
        }
        #${CEREMONY_OVERLAY_ID}.is-leaving {
            animation: alchMerchantOverlayOut 0.26s ease-in forwards;
        }
        #${CEREMONY_OVERLAY_ID} .mac-beam {
            position: absolute;
            inset: -20% -30%;
            background: linear-gradient(108deg, transparent 34%, rgba(254, 240, 138, 0.08) 44%, rgba(245, 158, 11, 0.24) 50%, rgba(254, 240, 138, 0.08) 56%, transparent 66%);
            pointer-events: none;
            animation: alchMerchantBeamSweep 1.25s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        #${CEREMONY_OVERLAY_ID} .mac-card {
            position: relative;
            z-index: 1;
            width: min(calc(100vw - 32px), 360px);
            padding: 16px 18px 14px;
            background: linear-gradient(180deg, rgba(18, 16, 30, 0.96) 0%, rgba(10, 11, 20, 0.97) 100%);
            border: 2px solid #d4a644;
            box-shadow: inset 1px 1px 0 rgba(254, 243, 199, 0.2), inset -2px -2px 0 #07060c, 0 10px 32px rgba(0, 0, 0, 0.78);
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            gap: 10px;
            animation: alchMerchantCardIn 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        #${CEREMONY_OVERLAY_ID} .mac-kicker {
            font-size: 10.5px;
            font-weight: 800;
            letter-spacing: 0.14em;
            color: #d4a644;
        }
        #${CEREMONY_OVERLAY_ID} .mac-title {
            font-size: 14px;
            font-weight: 900;
            color: #fef3c7;
            line-height: 1.45;
            letter-spacing: 0.02em;
        }
        #${CEREMONY_OVERLAY_ID} .mac-sub {
            font-size: 11px;
            font-weight: 700;
            color: #cbd5e1;
            line-height: 1.3;
        }
        #${CEREMONY_OVERLAY_ID} .mac-skip-hint {
            margin-top: 2px;
            font-size: 10px;
            color: #a6823c;
            letter-spacing: 0.06em;
        }
        @keyframes alchMerchantOverlayIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        @keyframes alchMerchantOverlayOut {
            from { opacity: 1; }
            to { opacity: 0; }
        }
        @keyframes alchMerchantBeamSweep {
            0% { transform: translateX(-42%); opacity: 0; }
            25% { opacity: 1; }
            100% { transform: translateX(42%); opacity: 0; }
        }
        @keyframes alchMerchantCardIn {
            from { opacity: 0; transform: translateY(14px) scale(0.94); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
    `;
    document.head?.appendChild(style);
}

function playLanternChimeSfx() {
    try {
        if (typeof audio?.playTone === 'function') {
            audio.playTone(587.33, 'triangle', 0.16, 0.07);
            setTimeout(() => {
                try { audio.playTone?.(880, 'sine', 0.22, 0.055); } catch { /* ignore */ }
            }, 95);
        }
    } catch {
        // 无音频上下文环境静默忽略
    }
}

/**
 * 主动关闭/清理正在播放的神秘炼金商到访演出（供切阶段 / 异常中断清理）
 */
export function dismissMerchantArrivalCeremony(game, reason = 'dismissed') {
    const session = game ? activeCeremonySessions.get(game) : null;
    if (session && typeof session.finish === 'function') {
        session.finish(true, reason);
        return true;
    }
    if (typeof document !== 'undefined') {
        const stale = document.getElementById(CEREMONY_OVERLAY_ID);
        if (stale) stale.remove();
    }
    if (game && typeof game === 'object') {
        game._merchantArrivalActive = false;
    }
    return false;
}

/**
 * 播放 ~1.4s 神秘炼金商暗黑炼金到访演出（L8 轻覆层，随时轻点跳过，零阻塞、不锁死）
 *
 * @param {object} game
 * @param {object} [options] - { force?: boolean, durationMs?: number, onDone?: (info) => void }
 * @returns {Promise<{ played: boolean, skipped: boolean, durationMs: number }>}
 */
export function playMerchantArrivalCeremony(game, options = {}) {
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const force = options.force === true;
    const visiting = force || isMerchantVisitingThisRound(game);
    const alreadyPlayed = !force && game?._merchantCeremonyPlayedRound === round;

    if (!visiting || alreadyPlayed || typeof document === 'undefined' || !document.body) {
        const info = { played: false, skipped: true, durationMs: 0 };
        if (typeof options.onDone === 'function') options.onDone(info);
        return Promise.resolve(info);
    }

    dismissMerchantArrivalCeremony(game, 'replaced');
    ensureCeremonyStyles();

    if (game && typeof game === 'object') {
        game._merchantCeremonyPlayedRound = round;
        game._merchantArrivalActive = true;
    }

    const reducedMotion = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const isLowPerf = game?.perfQualityLevel === 'low';
    const skipBeamSweep = reducedMotion || isLowPerf;
    const profile = getStageShopProfile(round, game?.chapter);
    const durationMs = Math.max(
        180,
        Number.isFinite(options.durationMs)
            ? Number(options.durationMs)
            : (reducedMotion ? REDUCED_MOTION_DURATION_MS : DEFAULT_CEREMONY_DURATION_MS)
    );

    const overlay = document.createElement('div');
    overlay.id = CEREMONY_OVERLAY_ID;
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', `${profile.stallName} 提灯拾荒商造访`);
    overlay.dataset.merchantRound = String(round);
    overlay.innerHTML = `
        ${skipBeamSweep ? '' : '<div class="mac-beam" aria-hidden="true"></div>'}
        <div class="mac-card">
            <div class="mac-kicker">✦ 提灯拾荒商 · 摊位开启 ✦</div>
            ${renderMerchantPortraitHtml({ size: 112, variant: 'ceremony' })}
            <div class="mac-title">🕯️ ${escapeAttr(profile.stallName)}</div>
            <div class="mac-sub">${escapeAttr(profile.loreQuote)}</div>
            <div class="mac-skip-hint">轻触任意处跳过</div>
        </div>
    `;

    if (typeof audio?.playMerchantArrival === 'function') {
        try { audio.playMerchantArrival(); } catch { /* ignore */ }
    } else {
        playLanternChimeSfx();
    }

    return new Promise((resolve) => {
        let finished = false;
        let autoTimer = null;
        let leaveTimer = null;

        const onKeyDown = (ev) => {
            if (ev.key === 'Escape' || ev.key === ' ' || ev.key === 'Enter') {
                ev.preventDefault?.();
                ev.stopPropagation?.();
                finish(true, 'keyboard_skip');
            }
        };

        const finish = (skipped = false, reason = 'completed') => {
            if (finished) return;
            finished = true;
            if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
            if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('keydown', onKeyDown, true);
            }
            if (game && typeof game === 'object') {
                if (activeCeremonySessions.get(game)?.overlay === overlay) {
                    activeCeremonySessions.delete(game);
                }
                game._merchantArrivalActive = false;
            }
            overlay.remove();
            const info = { played: true, skipped, reason, durationMs };
            if (typeof options.onDone === 'function') {
                try { options.onDone(info); } catch { /* ignore */ }
            }
            resolve(info);
        };

        // G3 指针止泡护盾 + 轻触任意处即时跳过
        const handleSkipPointer = (ev) => {
            ev.stopPropagation?.();
            if (ev.type === 'click' || ev.type === 'pointerdown') {
                finish(true, 'tap_skip');
            }
        };
        ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'].forEach((evt) => {
            overlay.addEventListener(evt, handleSkipPointer);
        });
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('keydown', onKeyDown, true);
        }

        if (game && typeof game === 'object') {
            activeCeremonySessions.set(game, { overlay, finish });
        }

        document.body.appendChild(overlay);

        const fadeLead = Math.min(220, Math.floor(durationMs * 0.2));
        autoTimer = setTimeout(() => {
            overlay.classList?.add?.('is-leaving');
            leaveTimer = setTimeout(() => finish(false, 'timeout'), fadeLead);
        }, Math.max(60, durationMs - fadeLead));
    });
}
