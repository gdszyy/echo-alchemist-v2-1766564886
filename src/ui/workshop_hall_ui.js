/**
 * src/ui/workshop_hall_ui.js — [Ver 15.1] 暗黑炼金「工坊三仪殿」独立 UI 模块
 *
 * 三大常驻炼金工坊仪器场景（+ 可选第 4 席位「神秘炼金商」2×2 工坊网格）：
 *   1. grind       — 分馏研磨 · 炼金分馏仪（实时 Canvas 微景：黄铜曲颈瓶 + 气泡蒸馏管 + 旋转分馏轮）
 *   2. fusion      — 熔炉合成 · 炼金倍率熔炉（实时 Canvas 微景：熔金坩埚 + 铁链吊钩 + 炉火 + Fever X/10）
 *                    （早回合未解锁熔炉时为 regrind_or_pack 熔炉精炼态，同景展示状态）
 *   3. rune_forge  — 符文打造 · 炼金锻铁砧（实时 Canvas 微景：石砌炉火 + 发光符文铁砧 + 悬锤星火）
 *   4. merchant_shop (可选) — 神秘炼金商到访摊位（支持立绘与商品摘要，4 席自动切换 2×2 紧凑工坊网格）
 *
 * 严格遵循 Ver 15.1 规范：
 *   - 固定视口壳（#normal-workshop-dispatch-overlay, height: 100dvh; overflow: hidden;），375×667 零整页竖滚
 *   - 全套 G3 指针与滚轮止泡护盾 + WCAG 2.1 AAA 对比度（≥7.0:1，禁用态 opacity: 1）
 *   - 独立 <style id="alch-workshop-hall-styles"> 注入且自动适配 html.art-pixel / px-kit-ready
 *   - 卸载/选中后彻底 cancelAnimationFrame 清理微景与背景动画循环（零泄漏）
 */

import { audio } from '../audio.js';
import { Z_INDEX } from './kit/tokens.js';
import { ensureAmmoVault, openAmmoVaultModal } from '../combat/ammo_vault.js';
import { ensurePlinkoFeverState, PLINKO_FEVER_THRESHOLD } from '../plinko_fusion.js';
import { WORKSHOP_NPC_WHISPERS, getActForRound } from '../data/narrative_fragments.js';
import { ecaEmit } from '../campaign/eca_companion.js';
import {
    DISCLOSURE_KEYS,
    shouldShowAmmoVault,
    shouldShowPlinkoFusion,
    triggerFeatureTip,
} from './progressive_disclosure.js';

const ALLOWED_STATION_IDS = new Set([
    'grind',
    'fusion',
    'regrind_or_pack',
    'rune_forge',
    'merchant_shop',
]);

const activeHallSessions = new WeakMap();

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function readFeverSummary(game) {
    try {
        const st = ensurePlinkoFeverState(game);
        const persistent = Math.max(0, Number(st?.persistentFever) || 0);
        const temp = Math.max(0, Number(st?.temporaryFever) || 0);
        const total = Math.round((persistent + temp) * 10) / 10;
        const threshold = PLINKO_FEVER_THRESHOLD || 10;
        const active = Boolean(st?.active || total >= threshold);
        const displayVal = Number.isInteger(total) ? String(total) : total.toFixed(1);
        return {
            total,
            threshold,
            active,
            ratio: Math.min(1, total / Math.max(1, threshold)),
            label: active ? `🔥 狂热满溢` : `🔥 ${displayVal}/${threshold}`,
        };
    } catch {
        return {
            total: 0,
            threshold: PLINKO_FEVER_THRESHOLD || 10,
            active: false,
            ratio: 0,
            label: `🔥 0/${PLINKO_FEVER_THRESHOLD || 10}`,
        };
    }
}

function ensureWorkshopHallStyles() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    if (document.getElementById('alch-workshop-hall-styles')) return;
    const style = document.createElement('style');
    style.id = 'alch-workshop-hall-styles';
    style.textContent = `
        #normal-workshop-dispatch-overlay {
            position: fixed;
            inset: 0;
            width: 100vw;
            height: 100dvh;
            max-height: 100dvh;
            z-index: ${Z_INDEX.OVERLAY_DISPATCH};
            background: radial-gradient(circle at 50% 48%, rgba(10, 11, 20, 0.54) 0%, rgba(5, 7, 13, 0.80) 72%, rgba(4, 5, 10, 0.90) 100%);
            backdrop-filter: blur(2.5px);
            -webkit-backdrop-filter: blur(2.5px);
            color: #f0e8d4;
            font-family: var(--font-pixel, "Microsoft YaHei", "PingFang SC", sans-serif);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            overflow: hidden !important;
            box-sizing: border-box;
            user-select: none;
            -webkit-user-select: none;
            touch-action: manipulation;
        }
        #normal-workshop-dispatch-overlay *,
        #normal-workshop-dispatch-overlay *::before,
        #normal-workshop-dispatch-overlay *::after {
            box-sizing: border-box;
            border-radius: 0 !important;
        }
        #normal-workshop-dispatch-overlay .awh-backdrop-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            display: block;
            pointer-events: none;
            z-index: 0;
        }
        #normal-workshop-dispatch-overlay .awh-shell {
            position: relative;
            z-index: 1;
            width: 100%;
            max-width: 440px;
            height: 100dvh;
            max-height: 100dvh;
            padding: 8px 10px 8px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            overflow: hidden;
            background: transparent;
        }
        body.pc-mode #normal-workshop-dispatch-overlay .awh-shell {
            max-width: 680px;
            height: min(92dvh, 640px);
            max-height: min(92dvh, 640px);
            padding: 12px 16px;
            gap: 8px;
            background: rgba(8, 10, 18, 0.72);
            border: 2px solid #a6823c;
            box-shadow: 0 0 0 2px #07060c, 8px 8px 0 rgba(4, 5, 10, 0.88);
        }
        #normal-workshop-dispatch-overlay .awh-header {
            flex: 0 0 auto;
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 7px 9px;
            background: rgba(12, 15, 25, 0.94);
            border: 2px solid #6e5529;
            box-shadow: inset 1px 1px 0 #2d3547, inset -1px -1px 0 #07060c, 0 2px 0 #07060c;
        }
        #normal-workshop-dispatch-overlay .awh-head-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            min-width: 0;
        }
        #normal-workshop-dispatch-overlay .awh-title {
            font-size: 14px;
            font-weight: 900;
            color: #fef3c7;
            letter-spacing: 0.03em;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.2;
        }
        #normal-workshop-dispatch-overlay .awh-head-actions {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
        }
        #normal-workshop-dispatch-overlay .awh-boss-strip {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            padding: 3px 7px;
            background: #17121b;
            border: 1px solid #6e454b;
            font-size: 10.5px;
            font-weight: 800;
            color: #fde68a;
            line-height: 1.25;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        #normal-workshop-dispatch-overlay .awh-boss-strip.is-imminent {
            background: #2b1217;
            border-color: #e8685c;
            color: #fecaca;
        }
        #normal-workshop-dispatch-overlay .awh-boss-text {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            min-width: 0;
        }
        #normal-workshop-dispatch-overlay .awh-stations {
            position: relative;
            flex: 1 1 0;
            min-height: 0;
            width: min(352px, 94vw);
            max-height: min(352px, 60dvh);
            aspect-ratio: 1 / 1;
            margin: auto;
            display: block;
            overflow: visible;
        }
        #normal-workshop-dispatch-overlay .awh-table-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            display: block;
            pointer-events: none;
            z-index: 0;
        }
        #normal-workshop-dispatch-overlay .awh-table-hub {
            position: absolute;
            left: 50%;
            top: 50%;
            transform: translate(-50%, -50%);
            width: 84px;
            padding: 5px 4px;
            background: rgba(11, 14, 24, 0.92);
            border: 1.5px solid #a6823c;
            box-shadow: 0 0 0 2px #07060c;
            text-align: center;
            pointer-events: none;
            z-index: 1;
        }
        #normal-workshop-dispatch-overlay .awh-table-hub-title {
            font-size: 10px;
            font-weight: 900;
            color: #fef3c7;
            line-height: 1.2;
        }
        #normal-workshop-dispatch-overlay .awh-table-hub-sub {
            font-size: 9px;
            font-weight: 700;
            color: #fde68a;
            margin-top: 2px;
        }
        /* G4 / Pixel-Kit 护盾：所有工坊按钮免疫 pixel_theme.css 通用九宫格覆写 */
        #normal-workshop-dispatch-overlay button.awh-mini-btn,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-mini-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            min-height: 28px;
            padding: 0 8px;
            border-style: solid !important;
            border-width: 1.5px !important;
            border-image: none !important;
            background: #182032 !important;
            border-color: #5b6b84 !important;
            color: #f1f5f9 !important;
            font-size: 11px;
            font-weight: 800;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            white-space: nowrap;
            text-shadow: none !important;
            opacity: 1 !important;
            box-shadow: inset 1px 1px 0 rgba(255, 255, 255, 0.08), 0 2px 0 #07060c;
        }
        #normal-workshop-dispatch-overlay button.awh-mini-btn.is-gold,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-mini-btn.is-gold:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            background: #261a08 !important;
            border-color: #d4a644 !important;
            color: #fef3c7 !important;
        }
        #normal-workshop-dispatch-overlay button.awh-mini-btn:active,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-mini-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card):active {
            transform: translateY(1px) !important;
        }
        #normal-workshop-dispatch-overlay button.awh-card {
            position: relative;
            width: 100%;
            height: 100%;
            min-height: 0;
            padding: 7px 8px;
            text-align: left;
            cursor: pointer;
            display: flex;
            flex-direction: row;
            align-items: stretch;
            gap: 9px;
            overflow: hidden;
            box-shadow: inset 1px 1px 0 rgba(254, 243, 199, 0.10), inset -2px -2px 0 #07060c, 0 3px 0 #07060c;
            transition: transform 0.08s ease, border-color 0.12s ease;
        }
        #normal-workshop-dispatch-overlay button.awh-card,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-card:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            border-style: solid !important;
            border-width: 2px !important;
            border-image: none !important;
            background: linear-gradient(165deg, #131827 0%, #0d111c 100%) !important;
            border-color: var(--awh-accent, #6e5529) !important;
            color: #f0e8d4 !important;
            text-shadow: none !important;
            opacity: 1 !important;
        }
        #normal-workshop-dispatch-overlay button.awh-card:hover:not(:disabled),
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-card:not(.px-hotspot):not(.tab-btn):not(.relic-card):hover:not(:disabled) {
            border-color: #fde9a6 !important;
            background: linear-gradient(165deg, #1a2135 0%, #111626 100%) !important;
        }
        #normal-workshop-dispatch-overlay button.awh-card:active:not(:disabled),
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-card:not(.px-hotspot):not(.tab-btn):not(.relic-card):active:not(:disabled) {
            transform: translateY(1px) !important;
        }
        #normal-workshop-dispatch-overlay button.awh-card:disabled,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-card:not(.px-hotspot):not(.tab-btn):not(.relic-card):disabled {
            opacity: 1 !important;
            background: #161b24 !important;
            border-style: dashed !important;
            border-color: #526077 !important;
            color: #e2e8f0 !important;
            cursor: not-allowed;
        }
        /* 圆形炼金桌四方位物件卡（上分馏 / 右熔炉 / 左铁砧 / 下商人） */
        #normal-workshop-dispatch-overlay .awh-stations button.awh-card,
        #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card,
        body.pc-mode #normal-workshop-dispatch-overlay .awh-stations button.awh-card,
        html.art-pixel.px-kit-ready body.pc-mode #normal-workshop-dispatch-overlay .awh-stations button.awh-card {
            position: absolute !important;
            z-index: 2;
            width: 112px !important;
            height: 102px !important;
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            justify-content: space-between !important;
            gap: 3px !important;
            padding: 5px 5px !important;
            text-align: center !important;
        }
        #normal-workshop-dispatch-overlay .awh-orbit-node.is-seat-top {
            left: 50%;
            top: 2%;
            transform: translateX(-50%);
        }
        #normal-workshop-dispatch-overlay .awh-orbit-node.is-seat-right {
            right: 2%;
            top: 50%;
            transform: translateY(-50%);
        }
        #normal-workshop-dispatch-overlay .awh-orbit-node.is-seat-left {
            left: 2%;
            top: 50%;
            transform: translateY(-50%);
        }
        #normal-workshop-dispatch-overlay .awh-orbit-node.is-seat-bottom {
            left: 50%;
            bottom: 2%;
            transform: translateX(-50%);
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat {
            position: absolute;
            z-index: 2;
            width: 112px;
            height: 82px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
            padding: 6px;
            background: rgba(12, 15, 24, 0.78);
            border: 1.5px dashed #3f4a5e;
            color: #94a3b8;
            font-size: 10.5px;
            font-weight: 800;
            text-align: center;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat.is-seat-bottom {
            left: 50%;
            bottom: 2%;
            transform: translateX(-50%);
        }
        #normal-workshop-dispatch-overlay .awh-stage-frame {
            flex: 0 0 46px !important;
            width: 64px !important;
            height: 46px !important;
            min-height: 46px !important;
            position: relative;
            background: #080a12;
            border: 1.5px solid var(--awh-accent, #6e5529);
            box-shadow: inset 0 0 0 1px #05060b;
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        #normal-workshop-dispatch-overlay .awh-stage-frame canvas {
            width: 100%;
            height: 100%;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap {
            position: relative;
            z-index: 1;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1px;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap img,
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap svg,
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap canvas {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-card-info {
            flex: 0 0 auto !important;
            width: 100% !important;
            min-width: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 2px;
        }
        #normal-workshop-dispatch-overlay .awh-card-head {
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            width: 100%;
            min-width: 0;
        }
        #normal-workshop-dispatch-overlay .awh-card-title {
            flex-shrink: 1;
            font-size: 11px;
            font-weight: 900;
            color: #fef3c7;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.2;
        }
        #normal-workshop-dispatch-overlay .awh-card-badge {
            flex-shrink: 0;
            padding: 1px 4px;
            font-size: 8.5px;
            font-weight: 900;
            border: 1px solid var(--awh-accent, #6e5529);
            background: var(--awh-tag-bg, #161c2c);
            color: var(--awh-tag-fg, #fef3c7);
            white-space: nowrap;
            line-height: 1.25;
        }
        #normal-workshop-dispatch-overlay .awh-card-sub {
            display: none;
        }
        #normal-workshop-dispatch-overlay .awh-chip-row {
            flex-shrink: 0;
            display: flex;
            flex-wrap: nowrap;
            align-items: center;
            justify-content: center;
            gap: 3px;
            max-width: 100%;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-chip {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            padding: 1.5px 5px;
            background: #101522;
            border: 1px solid #3c485e;
            color: #f1f5f9;
            font-size: 10px;
            font-weight: 800;
            line-height: 1.2;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay .awh-chip.is-gold {
            background: #261a08;
            border-color: #c49a45;
            color: #fef3c7;
        }
        #normal-workshop-dispatch-overlay .awh-chip.is-jade {
            background: #0b2a20;
            border-color: #4ec796;
            color: #d1fae5;
        }
        #normal-workshop-dispatch-overlay .awh-chip.is-cyan {
            background: #0c2438;
            border-color: #38bdf8;
            color: #e0f2fe;
        }
        #normal-workshop-dispatch-overlay .awh-chip.is-arcane {
            background: #221236;
            border-color: #a768dc;
            color: #f3e8ff;
        }
        #normal-workshop-dispatch-overlay .awh-footer {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 5px 8px;
            background: rgba(12, 15, 25, 0.94);
            border: 2px solid #394357;
            box-shadow: inset 1px 1px 0 #262e40, 0 2px 0 #07060c;
        }
        #normal-workshop-dispatch-overlay .awh-footer-hint {
            font-size: 11px;
            font-weight: 800;
            color: #fde68a;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        #normal-workshop-dispatch-overlay button.awh-vault-btn,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-vault-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            flex-shrink: 0;
            min-height: 32px;
            padding: 0 11px;
            border-style: solid !important;
            border-width: 2px !important;
            border-image: none !important;
            background: #1c2232 !important;
            border-color: #c49a45 !important;
            color: #fef3c7 !important;
            font-size: 11.5px;
            font-weight: 900;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            text-shadow: none !important;
            opacity: 1 !important;
            box-shadow: inset 1px 1px 0 rgba(254, 243, 199, 0.14), 0 2px 0 #07060c;
        }
        #normal-workshop-dispatch-overlay button.awh-vault-btn:active,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-vault-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card):active {
            transform: translateY(1px) !important;
        }
        #normal-workshop-dispatch-overlay button.awh-skip-combat-btn,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-skip-combat-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            flex-shrink: 0;
            min-height: 36px;
            padding: 0 12px;
            border-style: solid !important;
            border-width: 2px !important;
            border-image: none !important;
            background: linear-gradient(180deg, #1b4332 0%, #0d2b1f 100%) !important;
            border-color: #4ec796 !important;
            color: #ecfdf5 !important;
            font-size: 11.5px;
            font-weight: 900;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            white-space: nowrap;
            text-shadow: none !important;
            opacity: 1 !important;
            box-shadow: inset 1px 1px 0 rgba(167, 243, 208, 0.24), 0 2px 0 #07060c;
        }
        @media (max-height: 680px) {
            #normal-workshop-dispatch-overlay .awh-shell {
                padding: 5px 8px;
                gap: 4px;
            }
            #normal-workshop-dispatch-overlay .awh-header {
                padding: 5px 7px;
                gap: 3px;
            }
            #normal-workshop-dispatch-overlay .awh-stations {
                width: min(326px, 92vw);
                max-height: min(326px, 56dvh);
            }
            #normal-workshop-dispatch-overlay .awh-stations button.awh-card,
            #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card,
            html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card {
                width: 102px !important;
                height: 92px !important;
            }
            #normal-workshop-dispatch-overlay .awh-stage-frame {
                flex-basis: 40px !important;
                height: 40px !important;
                min-height: 40px !important;
            }
        }
    `;
    document.head?.appendChild(style);
}

/**
 * 跳过工坊直接开战时获赠的碎片奖励
 */
export function calcWorkshopSkipFragmentReward(round = 2) {
    const r = Math.max(1, Math.floor(Number(round) || 2));
    return Math.min(18, 6 + Math.floor(r / 3) * 2);
}

/**
 * 绘制工坊透明战斗背景蒙版层（清透战斗画布 + 顶部悬链提灯 + 暖金炼金浮尘）
 */
export function drawWorkshopHallBackdrop(ctx, W, H, t, isLowPerf = false, dustMotes = null) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const drawHangingLantern = (lx, phaseOffset) => {
        const sway = isLowPerf ? 0 : Math.sin(t * 1.45 + phaseOffset) * 0.08;
        ctx.save();
        ctx.translate(lx, 8);
        ctx.rotate(sway);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 1.4;
        for (let cy = 0; cy < 20; cy += 6) {
            ctx.strokeRect(-1.5, cy, 3, 5);
        }
        const ly = 20;
        ctx.fillStyle = '#252d3e';
        ctx.fillRect(-5, ly, 10, 3);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-3.5, ly + 3, 7, 9);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-1.5, ly + 5, 3, 5);
        ctx.restore();
    };
    drawHangingLantern(Math.max(16, W * 0.05), 0);
    drawHangingLantern(W - Math.max(16, W * 0.05), 1.9);

    if (!isLowPerf && Array.isArray(dustMotes)) {
        for (const m of dustMotes) {
            const mx = (m.x * W + Math.sin(t * m.speed + m.phase) * 14 + W) % W;
            const my = ((m.y - t * m.rise) % 1 + 1) % 1 * H;
            const alpha = 0.22 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2.2 + m.phase));
            ctx.fillStyle = m.gold ? '#fde9a6' : '#f59e0b';
            ctx.globalAlpha = alpha;
            ctx.fillRect(Math.round(mx), Math.round(my), m.size, m.size);
        }
        ctx.globalAlpha = 1;
    }
}

/**
 * 绘制居中圆形炼金桌与四方位黄铜符文阵（12/3/6/9 点钟）
 */
export function drawAlchemyRoundTableCanvas(ctx, W, H, t, isLowPerf = false, opts = {}) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const cx = W * 0.5;
    const cy = H * 0.5;
    const outerR = Math.max(80, Math.min(W, H) * 0.43);

    ctx.save();
    // 桌面外框暗影
    ctx.fillStyle = 'rgba(4, 5, 10, 0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy + 5, outerR + 6, 0, Math.PI * 2);
    ctx.fill();

    // 圆形暗黑胡桃木炼金桌面
    const woodGrad = ctx.createRadialGradient(cx, cy - outerR * 0.15, outerR * 0.1, cx, cy, outerR);
    woodGrad.addColorStop(0, '#2a1d17');
    woodGrad.addColorStop(0.68, '#1a1210');
    woodGrad.addColorStop(1, '#0e0a0b');
    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // 外圈古铜包边与铆钉
    ctx.strokeStyle = opts.feverActive ? '#c084fc' : '#a6823c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(239, 199, 90, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    // 缓慢旋转的内嵌金色炼金星阵
    const rot = isLowPerf ? 0 : t * 0.22;
    ctx.strokeStyle = 'rgba(212, 166, 68, 0.28)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        for (let v = 0; v < 3; v++) {
            const a = rot + k * Math.PI + (v * Math.PI * 2) / 3;
            const vx = cx + Math.cos(a) * outerR * 0.62;
            const vy = cy + Math.sin(a) * outerR * 0.62;
            if (v === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.stroke();
    }

    // 四方位物件连接线（12/3/6/9 点钟）
    const seats = [
        { ang: -Math.PI / 2, lit: true, col: '#38bdf8' },
        { ang: 0, lit: true, col: '#34d399' },
        { ang: Math.PI / 2, lit: Boolean(opts.hasMerchant), col: '#a768dc' },
        { ang: Math.PI, lit: true, col: '#efc75a' },
    ];
    for (const s of seats) {
        const px = cx + Math.cos(s.ang) * outerR * 0.78;
        const py = cy + Math.sin(s.ang) * outerR * 0.78;
        ctx.strokeStyle = s.lit ? s.col : 'rgba(100, 116, 139, 0.32)';
        ctx.globalAlpha = s.lit ? 0.45 : 0.25;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = s.lit ? s.col : '#475569';
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * 场景微景 1：分馏研磨 · 炼金分馏仪（暗金黄铜曲颈瓶 + 气泡升腾蒸馏管 + 旋转分馏轮）
 */
export function drawFractionatorMiniScene(ctx, W, H, t, isLowPerf = false) {
    if (!ctx) return;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a1220');
    bg.addColorStop(1, '#070a12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 石壁拱框背景
    ctx.strokeStyle = 'rgba(74, 107, 138, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const floorY = Math.round(H * 0.84);
    ctx.fillStyle = '#141c2c';
    ctx.fillRect(4, floorY, W - 8, H - floorY - 4);

    // 左侧：暗金黄铜曲颈瓶 + 幽青炼金药液与升腾气泡
    const flaskX = Math.round(W * 0.28);
    const flaskY = Math.round(H * 0.58);
    const flaskR = Math.max(12, Math.min(18, Math.min(W, H) * 0.20));

    // 酒精炉微焰
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(flaskX - 5, floorY - 5, 10, 5);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(flaskX - 2, floorY - 4, 4, 3);

    // 曲颈瓶黄铜底座与球体
    ctx.strokeStyle = '#c49a45';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(flaskX, flaskY, flaskR, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1a2a';
    ctx.fill();
    ctx.stroke();

    // 瓶内发光炼金药液
    ctx.save();
    ctx.beginPath();
    ctx.arc(flaskX, flaskY, flaskR - 2, 0, Math.PI * 2);
    ctx.clip();
    const liqY = flaskY + 1 + (isLowPerf ? 0 : Math.sin(t * 3.2) * 1.5);
    ctx.fillStyle = '#0ea5e9';
    ctx.globalAlpha = 0.72;
    ctx.fillRect(flaskX - flaskR, liqY, flaskR * 2, flaskR * 2);
    ctx.fillStyle = '#67e8f9';
    ctx.globalAlpha = 0.85;
    ctx.fillRect(flaskX - flaskR, liqY, flaskR * 2, 3);
    // 瓶内上升气泡
    if (!isLowPerf) {
        for (let b = 0; b < 3; b++) {
            const p = (t * 0.9 + b * 0.33) % 1;
            const bx = flaskX - 5 + b * 5 + Math.sin(t * 4 + b) * 1.5;
            const by = flaskY + flaskR - 3 - p * (flaskR * 1.15);
            ctx.fillStyle = '#e0f2fe';
            ctx.fillRect(Math.round(bx), Math.round(by), 2, 2);
        }
    }
    ctx.restore();

    // 蒸馏弯曲玻璃管（连接曲颈瓶顶 → 右侧分馏轮）
    const wheelX = Math.round(W * 0.72);
    const wheelY = Math.round(H * 0.52);
    const wheelR = Math.max(14, Math.min(22, Math.min(W, H) * 0.24));
    ctx.strokeStyle = '#a6823c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(flaskX, flaskY - flaskR);
    ctx.quadraticCurveTo(W * 0.48, H * 0.12, wheelX - wheelR * 0.55, wheelY - wheelR * 0.65);
    ctx.stroke();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 管内流动光珠气泡
    if (!isLowPerf) {
        const u = (t * 0.75) % 1;
        const p0x = flaskX;
        const p0y = flaskY - flaskR;
        const p1x = W * 0.48;
        const p1y = H * 0.12;
        const p2x = wheelX - wheelR * 0.55;
        const p2y = wheelY - wheelR * 0.65;
        const bx = (1 - u) * (1 - u) * p0x + 2 * (1 - u) * u * p1x + u * u * p2x;
        const by = (1 - u) * (1 - u) * p0y + 2 * (1 - u) * u * p1y + u * u * p2y;
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(Math.round(bx - 1.5), Math.round(by - 1.5), 3, 3);
    }

    // 右侧：旋转黄铜分馏轮 + 3 枚金属弹珠
    const rot = isLowPerf ? 0.35 : t * 1.15;
    ctx.save();
    ctx.translate(wheelX, wheelY);
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#6e5529';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
        const a = rot + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * wheelR, Math.sin(a) * wheelR);
        ctx.stroke();
    }
    const orbCols = ['#38bdf8', '#fb923c', '#c084fc'];
    for (let k = 0; k < 3; k++) {
        const a = rot + (k * Math.PI * 2) / 3;
        const ox = Math.cos(a) * (wheelR * 0.68);
        const oy = Math.sin(a) * (wheelR * 0.68);
        ctx.fillStyle = orbCols[k];
        ctx.beginPath();
        ctx.arc(ox, oy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(ox - 1.5), Math.round(oy - 1.5), 1.5, 1.5);
    }
    ctx.fillStyle = '#fde9a6';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/**
 * 场景微景 2：熔炉合成 · 炼金倍率熔炉（炽热熔金坩埚 + 铁链吊钩 + 跳动炉火 + Fever 进度辉光）
 */
export function drawFurnaceMiniScene(ctx, W, H, t, isLowPerf = false, feverInfo = null) {
    if (!ctx) return;
    const isFever = Boolean(feverInfo?.active);
    const feverRatio = Math.max(0, Math.min(1, Number(feverInfo?.ratio) || 0));

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, isFever ? '#1b0f26' : '#180e14');
    bg.addColorStop(1, '#09070d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 炉膛热光晕
    const cx = W * 0.5;
    const glow = ctx.createRadialGradient(cx, H * 0.65, 4, cx, H * 0.65, Math.max(W, H) * 0.62);
    glow.addColorStop(0, isFever ? 'rgba(232, 121, 249, 0.36)' : 'rgba(249, 115, 22, 0.32)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 顶部铁链与吊钩
    const sway = isLowPerf ? 0 : Math.sin(t * 2.1) * 2.2;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    for (let cy = 3; cy < H * 0.30; cy += 6) {
        ctx.strokeRect(Math.round(cx + sway * 0.3 - 2), cy, 4, 5);
    }
    // 吊钩横梁
    const potX = cx + sway;
    const potY = Math.round(H * 0.47);
    const potW = Math.max(26, Math.min(38, W * 0.36));
    const potH = Math.max(18, Math.min(24, H * 0.28));
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + sway * 0.3, H * 0.30);
    ctx.lineTo(potX - potW * 0.42, potY - potH * 0.45);
    ctx.moveTo(cx + sway * 0.3, H * 0.30);
    ctx.lineTo(potX + potW * 0.42, potY - potH * 0.45);
    ctx.stroke();

    // 炽热熔金坩埚
    ctx.fillStyle = '#272f42';
    ctx.beginPath();
    ctx.moveTo(potX - potW * 0.5, potY - potH * 0.45);
    ctx.lineTo(potX + potW * 0.5, potY - potH * 0.45);
    ctx.lineTo(potX + potW * 0.36, potY + potH * 0.52);
    ctx.lineTo(potX - potW * 0.36, potY + potH * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 坩埚内炽热熔金液面
    ctx.fillStyle = isFever ? '#f0abfc' : '#f59e0b';
    ctx.fillRect(potX - potW * 0.44, potY - potH * 0.46, potW * 0.88, 5);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(potX - potW * 0.28, potY - potH * 0.45, potW * 0.56, 2.5);

    // 下方跳动炉火舌
    const baseY = Math.round(H * 0.84);
    for (let i = 0; i < 5; i++) {
        const fx = cx - 22 + i * 11;
        const wave = isLowPerf ? 0.5 : (0.5 + 0.5 * Math.sin(t * (7 + i * 1.2) + i));
        const fh = 10 + wave * (isFever ? 14 : 9);
        ctx.beginPath();
        ctx.moveTo(fx - 6, baseY);
        ctx.lineTo(fx, baseY - fh);
        ctx.lineTo(fx + 6, baseY);
        ctx.closePath();
        ctx.fillStyle = isFever ? (i % 2 === 0 ? '#d946ef' : '#f59e0b') : '#ea580c';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(fx - 3, baseY);
        ctx.lineTo(fx, baseY - fh * 0.58);
        ctx.lineTo(fx + 3, baseY);
        ctx.closePath();
        ctx.fillStyle = '#fef08a';
        ctx.fill();
    }

    // 底部 Fever 蓄能微条
    const barW = W - 16;
    const barY = H - 10;
    ctx.fillStyle = '#141824';
    ctx.fillRect(8, barY, barW, 5);
    ctx.fillStyle = isFever ? '#e879f9' : '#f59e0b';
    ctx.fillRect(9, barY + 1, Math.max(0, Math.round((barW - 2) * feverRatio)), 3);
    ctx.strokeStyle = isFever ? '#f5d0fe' : '#6e5529';
    ctx.lineWidth = 1;
    ctx.strokeRect(8, barY, barW, 5);
}

/**
 * 场景微景 3：符文打造 · 炼金锻铁砧（石砌炉火 + 发光符文铁砧 + 悬锤星火）
 */
export function drawAnvilMiniScene(ctx, W, H, t, isLowPerf = false) {
    if (!ctx) return;
    const cx = W * 0.5;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#120e18');
    bg.addColorStop(1, '#08090f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 背后微型石砌炉膛 + 炉火
    const hw = Math.min(48, W * 0.44);
    const hTop = Math.round(H * 0.14);
    const floorY = Math.round(H * 0.82);
    ctx.fillStyle = '#1b2030';
    ctx.fillRect(cx - hw * 0.55, hTop, hw * 1.1, floorY - hTop);
    ctx.fillStyle = '#090508';
    ctx.fillRect(cx - hw * 0.42, hTop + 5, hw * 0.84, floorY - hTop - 5);

    const flamePulse = isLowPerf ? 0.5 : (0.5 + 0.5 * Math.sin(t * 8.4));
    ctx.fillStyle = '#c2410c';
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.34, floorY - 2);
    ctx.lineTo(cx, hTop + 10 + (1 - flamePulse) * 6);
    ctx.lineTo(cx + hw * 0.34, floorY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.16, floorY - 2);
    ctx.lineTo(cx, hTop + 18 + (1 - flamePulse) * 4);
    ctx.lineTo(cx + hw * 0.16, floorY - 2);
    ctx.closePath();
    ctx.fill();

    // 地面金光炼金圆阵
    ctx.strokeStyle = 'rgba(239, 199, 90, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.save();
    ctx.translate(cx, floorY + 2);
    ctx.scale(1, 0.28);
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(34, W * 0.34), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 发光符文黑曜石铁砧
    const ay = Math.round(H * 0.69);
    const aw = Math.min(54, W * 0.50);
    ctx.fillStyle = '#1f2636';
    ctx.fillRect(cx - aw * 0.36, ay + 6, aw * 0.72, 9);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(cx - aw * 0.52, ay - 3);
    ctx.lineTo(cx + aw * 0.50, ay - 3);
    ctx.lineTo(cx + aw * 0.60, ay + 2);
    ctx.lineTo(cx + aw * 0.32, ay + 6);
    ctx.lineTo(cx - aw * 0.32, ay + 6);
    ctx.lineTo(cx - aw * 0.44, ay + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 铁砧上方发光符文晶石
    const ry = ay - 15 + (isLowPerf ? 0 : Math.sin(t * 4) * 1.4);
    ctx.fillStyle = '#24183a';
    ctx.fillRect(cx - 8, ry - 8, 16, 16);
    ctx.strokeStyle = '#efc75a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 8, ry - 8, 16, 16);
    ctx.fillStyle = '#fde9a6';
    ctx.beginPath();
    ctx.moveTo(cx, ry - 5);
    ctx.lineTo(cx + 4, ry);
    ctx.lineTo(cx, ry + 5);
    ctx.lineTo(cx - 4, ry);
    ctx.closePath();
    ctx.fill();

    // 悬停锻铁大锤 + 锤击星火
    const strikeCycle = isLowPerf ? 0.3 : (t * 1.45) % 1;
    const hitImpulse = strikeCycle > 0.78 ? Math.sin(((strikeCycle - 0.78) / 0.22) * Math.PI) : 0;
    const hAng = -0.58 + hitImpulse * 0.62;
    ctx.save();
    ctx.translate(cx + 22, ay - 22);
    ctx.rotate(hAng);
    ctx.fillStyle = '#785028';
    ctx.fillRect(-2, -2, 20, 4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-9, -8, 12, 16);
    ctx.fillStyle = '#d4a644';
    ctx.fillRect(-9, -8, 12, 2.5);
    ctx.restore();

    if (!isLowPerf && strikeCycle > 0.80) {
        const spProg = (strikeCycle - 0.80) / 0.20;
        for (let k = 0; k < 5; k++) {
            const ang = -Math.PI + (k + 0.5) * (Math.PI / 5);
            const dist = 6 + spProg * 16;
            const sx = cx + Math.cos(ang) * dist;
            const sy = (ay - 6) + Math.sin(ang) * dist;
            ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#fb923c';
            ctx.globalAlpha = 1 - spProg;
            ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
        }
        ctx.globalAlpha = 1;
    }
}

/**
 * 场景微景 4（可选神秘炼金商摊位，兜底无立绘 HTML 时使用）
 */
export function drawMerchantMiniScene(ctx, W, H, t, isLowPerf = false) {
    if (!ctx) return;
    const cx = W * 0.5;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#191026');
    bg.addColorStop(1, '#090710');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 提灯暖光
    const lanternX = Math.round(W * 0.76);
    const lanternY = Math.round(H * 0.34);
    const glow = ctx.createRadialGradient(lanternX, lanternY, 2, lanternX, lanternY, Math.max(W, H) * 0.55);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
    glow.addColorStop(0.6, 'rgba(167, 104, 220, 0.14)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 神秘炼金商兜帽剪影
    ctx.fillStyle = '#151020';
    ctx.beginPath();
    ctx.moveTo(cx - 22, H - 10);
    ctx.quadraticCurveTo(cx - 16, H * 0.34, cx - 2, H * 0.20);
    ctx.quadraticCurveTo(cx + 14, H * 0.34, cx + 20, H - 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#a768dc';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 兜帽下微发光的琥珀双瞳
    const eyePulse = isLowPerf ? 0.9 : (0.7 + 0.3 * Math.sin(t * 3));
    ctx.fillStyle = '#fde047';
    ctx.globalAlpha = eyePulse;
    ctx.fillRect(Math.round(cx - 6), Math.round(H * 0.40), 3, 2);
    ctx.fillRect(Math.round(cx + 2), Math.round(H * 0.40), 3, 2);
    ctx.globalAlpha = 1;

    // 提灯
    const sway = isLowPerf ? 0 : Math.sin(t * 2) * 1.5;
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(lanternX - 4 + sway, lanternY - 5, 8, 10);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(lanternX - 2 + sway, lanternY - 3, 4, 6);
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1;
    ctx.strokeRect(lanternX - 4 + sway, lanternY - 5, 8, 10);

    // 柜台奇珍弹珠瓶
    ctx.fillStyle = '#241a32';
    ctx.fillRect(6, H - 13, W - 12, 9);
    const vialCols = ['#38bdf8', '#fb923c', '#4ade80'];
    for (let i = 0; i < 3; i++) {
        ctx.fillStyle = vialCols[i];
        ctx.fillRect(14 + i * 12, H - 20, 6, 7);
    }
}

/**
 * 构建工坊三仪殿（+ 可选第 4 席位神秘炼金商）站点清单（纯数据构造，便于无头测试验证）
 */
export function buildWorkshopHallStations(game, options = {}) {
    const fusionCtx = options.fusionCtx !== undefined
        ? options.fusionCtx
        : (typeof game?.sys_getStandaloneAmmoFusionContext === 'function'
            ? game.sys_getStandaloneAmmoFusionContext()
            : null);
    const canFuse = options.canFuse !== undefined
        ? Boolean(options.canFuse)
        : Boolean(fusionCtx && !fusionCtx.reason);
    const showFusion = options.showPlinkoFusion !== undefined
        ? Boolean(options.showPlinkoFusion)
        : shouldShowPlinkoFusion(game, { canFuse });

    const ownedModulesCount = Array.isArray(game?.ownedModuleComponents) ? game.ownedModuleComponents.length : 0;
    const ownedRunesCount = Array.isArray(game?.runeInventory) ? game.runeInventory.length : 0;
    const vaultCount = ensureAmmoVault(game).length;
    const runFragments = Math.max(0, Math.floor(Number(game?.runFragments) || 0));
    const fever = readFeverSummary(game);

    const grindStation = {
        id: 'grind',
        scene: 'fractionator',
        icon: '⚗️',
        title: '分馏研磨',
        deviceName: '炼金分馏仪',
        badge: '析出 ×3',
        subtitle: '析出 ×3 弹珠 · 钉盘研磨',
        accent: '#4a88b5',
        tagBg: '#0c2438',
        tagFg: '#e0f2fe',
        chips: [
            { text: '⚗️ ×3 弹珠', tone: 'is-cyan' },
            ...(ownedModulesCount > 0 ? [{ text: `🧩 ×${ownedModulesCount}`, tone: '' }] : []),
            ...(ownedRunesCount > 0 ? [{ text: `🔮 ×${ownedRunesCount}`, tone: 'is-arcane' }] : []),
        ],
    };

    const fusionStation = showFusion ? {
        id: 'fusion',
        scene: 'furnace',
        icon: '🔥',
        title: '熔炉合成',
        deviceName: '炼金倍率熔炉',
        badge: fever.active ? '狂热中' : '12槽倍率',
        subtitle: '12槽倍率 · ×0~×4 + 狂热',
        accent: fever.active ? '#c084fc' : '#3d9978',
        tagBg: fever.active ? '#221236' : '#0b2a20',
        tagFg: fever.active ? '#f3e8ff' : '#d1fae5',
        chips: [
            { text: fever.label, tone: fever.active ? 'is-arcane' : 'is-gold' },
            { text: '×0~×4', tone: 'is-jade' },
            ...(vaultCount > 0 ? [{ text: `📦 ×${vaultCount}`, tone: '' }] : []),
        ],
    } : {
        id: 'regrind_or_pack',
        scene: 'furnace',
        icon: '🔥',
        title: '熔炉精炼',
        deviceName: '胚珠蓄能炉',
        badge: '蓄能 ×3',
        subtitle: '熔炉预热 · 补发 ×3 胚珠储备',
        accent: '#b5893d',
        tagBg: '#261a08',
        tagFg: '#fef3c7',
        chips: [
            { text: fever.label, tone: 'is-gold' },
            { text: '📦 储备+3', tone: '' },
        ],
    };

    const anvilStation = {
        id: 'rune_forge',
        scene: 'anvil',
        icon: '⚒️',
        title: '符文打造',
        deviceName: '炼金锻铁砧',
        badge: '赠1炉火',
        subtitle: `工坊赠1炉火 · 精准锻打`,
        accent: '#d4a644',
        tagBg: '#331c0a',
        tagFg: '#fef3c7',
        chips: [
            { text: '🔥 免费起炉', tone: 'is-jade' },
            { text: `💎 ${runFragments}`, tone: 'is-gold' },
        ],
    };

    const stations = [grindStation, fusionStation, anvilStation];

    // 可选第 4 席位：神秘炼金商到访摊位（4 席位自动切 2×2 紧凑工坊网格）
    if (options.merchantStation) {
        const ms = typeof options.merchantStation === 'object' ? options.merchantStation : {};
        stations.push({
            id: 'merchant_shop',
            scene: 'merchant',
            icon: ms.icon || '🕯️',
            title: ms.title || '神秘炼金商',
            deviceName: ms.deviceName || '旅商秘摊',
            badge: ms.badge || '限时到访',
            subtitle: ms.stockSummary || ms.subtitle || '奇珍弹珠 · 炼金秘药',
            accent: ms.accent || '#a768dc',
            tagBg: '#221236',
            tagFg: '#f3e8ff',
            merchantPortraitHtml: ms.merchantPortraitHtml || ms.portraitHtml || '',
            portraitSrc: ms.portraitSrc || '',
            chips: Array.isArray(ms.chips) && ms.chips.length > 0
                ? ms.chips
                : [
                    { text: ms.stockBadge || '🕯️ 奇珍摊位', tone: 'is-arcane' },
                    { text: `💎 ${runFragments}`, tone: 'is-gold' },
                ],
        });
    }

    return {
        stations: stations.filter((s) => ALLOWED_STATION_IDS.has(s.id)),
        showFusion,
        vaultCount,
        runFragments,
        fever,
    };
}

/**
 * 卸载并彻底清理炼金工坊三仪殿（停止全部 requestAnimationFrame 动画循环）
 */
export function closeAlchemistWorkshopHall(game) {
    const ctx = activeHallSessions.get(game);
    if (ctx) {
        activeHallSessions.delete(game);
        ctx.disposed = true;
        if (ctx.rafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(ctx.rafId);
        }
        ctx.rafId = null;
        ctx.overlay?.remove?.();
        if (game && typeof game === 'object') {
            game._normalDispatchActive = false;
        }
        if (typeof ctx.onCleanup === 'function') {
            ctx.onCleanup();
        }
        return true;
    }
    if (typeof document !== 'undefined') {
        const stale = document.getElementById('normal-workshop-dispatch-overlay');
        if (stale) stale.remove();
    }
    if (game && typeof game === 'object') {
        game._normalDispatchActive = false;
    }
    return false;
}

/**
 * 展示「炼金工坊三仪殿」（分馏研磨 / 熔炉合成 / 符文打造 + 可选第 4 席神秘炼金商）
 *
 * @param {object} game - Game 实例
 * @param {object} [options] - {
 *   onChoice?: (choiceId) => void,
 *   onSelect?: (choiceId) => void,
 *   intel?: object,
 *   canFuse?: boolean,
 *   showPlinkoFusion?: boolean,
 *   showAmmoVault?: boolean,
 *   merchantStation?: boolean | { title?, badge?, stockSummary?, merchantPortraitHtml?, portraitSrc?, chips?, accent? },
 *   onOpenVault?: () => void,
 *   onOpenTranscendentCodex?: () => void,
 *   onOpenCodex?: () => void,
 *   onCleanup?: () => void,
 * }
 */
export function showAlchemistWorkshopHall(game, options = {}) {
    if (!game || typeof document === 'undefined') return false;
    const container = document.body || document.getElementById('game-container');
    if (!container) return false;

    // 清理可能残留的旧工坊实例与动画帧
    closeAlchemistWorkshopHall(game);
    ensureWorkshopHallStyles();

    const intel = options.intel || (typeof game.sys_getUpcomingBossIntel === 'function'
        ? game.sys_getUpcomingBossIntel()
        : {
            round: game.round || 2,
            chapter: game.chapter || 1,
            targetRounds: 20,
            bossName: '伊格尼斯',
            roundsUntilBoss: 3,
            vulnLabel: '穿刺/火焰',
        });

    const { stations, showFusion, vaultCount, runFragments, fever } = buildWorkshopHallStations(game, options);
    const showVault = options.showAmmoVault !== undefined
        ? Boolean(options.showAmmoVault)
        : shouldShowAmmoVault(game);

    const onChoice = typeof options.onChoice === 'function'
        ? options.onChoice
        : (typeof options.onSelect === 'function' ? options.onSelect : null);

    game._normalDispatchActive = true;

    const overlay = document.createElement('div');
    overlay.id = 'normal-workshop-dispatch-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '炼金工坊三仪殿');
    overlay.dataset.stationCount = String(stations.length);

    // G3 全套指针与滚轮止泡护盾
    const stopDispatchBleed = (ev) => { ev.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel'].forEach((evt) => {
        overlay.addEventListener(evt, stopDispatchBleed, { passive: true });
    });

    const isImminent = (intel.roundsUntilBoss ?? 1) <= 0;
    const bossBannerText = isImminent
        ? `⚠️ 本回合首领：${intel.bossName} · 破绽：${intel.vulnLabel}`
        : `⚔️ ${intel.roundsUntilBoss}回合后首领：${intel.bossName} · 破绽：${intel.vulnLabel}`;

    const isGrid4 = stations.length >= 4;
    const seatClassForId = (id) => {
        if (id === 'grind') return 'is-seat-top';
        if (id === 'fusion' || id === 'regrind_or_pack') return 'is-seat-right';
        if (id === 'rune_forge') return 'is-seat-left';
        return 'is-seat-bottom';
    };
    const cardsHtml = stations.map((st) => {
        let stageInner = `<canvas class="awh-mini-canvas" data-awh-scene="${escapeHtml(st.scene)}"></canvas>`;
        if (st.id === 'merchant_shop' && st.merchantPortraitHtml) {
            stageInner = `<div class="awh-merchant-portrait-wrap">${st.merchantPortraitHtml}</div>`;
        } else if (st.id === 'merchant_shop' && st.portraitSrc) {
            stageInner = `<div class="awh-merchant-portrait-wrap"><img src="${escapeHtml(st.portraitSrc)}" alt="神秘炼金商" /></div>`;
        }
        const seatCls = seatClassForId(st.id);
        return `
            <button type="button"
                class="awh-card awh-orbit-node ${seatCls} alch-btn"
                data-dispatch-choice="${escapeHtml(st.id)}"
                style="--awh-accent:${escapeHtml(st.accent)};--awh-tag-bg:${escapeHtml(st.tagBg)};--awh-tag-fg:${escapeHtml(st.tagFg)};">
                <div class="awh-stage-frame" aria-hidden="true">${stageInner}</div>
                <div class="awh-card-info">
                    <div class="awh-card-head">
                        <span class="awh-card-title">${escapeHtml(st.title)}</span>
                    </div>
                    <div class="awh-chip-row"><span class="awh-card-badge">${escapeHtml(st.badge)}</span></div>
                </div>
            </button>
        `;
    }).join('');
    const emptyMerchantHtml = !isGrid4
        ? `<div class="awh-empty-seat is-seat-bottom" aria-disabled="true"><span>🕯️ 旅商未至</span><span style="font-size:9px;color:#64748b;">本回合空席</span></div>`
        : '';

    const skipReward = calcWorkshopSkipFragmentReward(intel.round);
    const footerHtml = `
        <div class="awh-footer">
            <span class="awh-footer-hint">💎 ${runFragments}</span>
            <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                ${showVault ? `<button type="button" data-nwd-vault class="awh-vault-btn alch-btn v12-disclosed-highlight">📦 弹药库 (${vaultCount})</button>` : ''}
                <button type="button" data-dispatch-skip-combat="true" data-skip-fragments="${skipReward}" class="awh-skip-combat-btn alch-btn">⚔️ 直接开战 +${skipReward}💎</button>
            </div>
        </div>
    `;

    overlay.innerHTML = `
        <canvas class="awh-backdrop-canvas" aria-hidden="true"></canvas>
        <div class="awh-shell">
            <div class="awh-header">
                <div class="awh-head-row">
                    <div class="awh-title">第 ${escapeHtml(intel.chapter)} 章 · R${escapeHtml(intel.round)}/${escapeHtml(intel.targetRounds)} 炼金圆桌</div>
                    <div class="awh-head-actions">
                        <button type="button" data-nwd-transcendent-codex class="awh-mini-btn is-gold alch-btn" aria-label="查看超凡子弹与特殊弹珠图鉴" title="超凡子弹全图鉴">✦ 超凡图鉴</button>
                        <button type="button" data-nwd-codex class="awh-mini-btn alch-btn" aria-label="查看工坊整备图鉴说明" title="图鉴说明">📖 图鉴</button>
                    </div>
                </div>
                <div class="awh-boss-strip ${isImminent ? 'is-imminent' : ''}">
                    <span class="awh-boss-text">${escapeHtml(bossBannerText)}</span>
                </div>
                <div class="awh-whisper-strip" style="font-size:11px;color:#f3dfaa;padding:2px 6px;background:rgba(20,25,35,0.85);border-left:2px solid #d4a644;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${escapeHtml((options.merchantStation ? WORKSHOP_NPC_WHISPERS.vesper : WORKSHOP_NPC_WHISPERS.caspar)[getActForRound(intel.round).act] || WORKSHOP_NPC_WHISPERS.caspar[1])}
                </div>
            </div>
            <div class="awh-stations ${isGrid4 ? 'is-grid-4' : ''} awh-round-table-stage">
                <canvas class="awh-table-canvas" aria-hidden="true"></canvas>
                <div class="awh-table-hub">
                    <div class="awh-table-hub-title">炼金圆桌</div>
                    <div class="awh-table-hub-sub">${isGrid4 ? '商可退回' : '择一开工'}</div>
                </div>
                ${cardsHtml}
                ${emptyMerchantHtml}
            </div>
            ${footerHtml}
        </div>
    `;

    const dustMotes = Array.from({ length: 16 }, (_, idx) => ({
        x: ((idx * 37 + 13) % 100) / 100,
        y: ((idx * 53 + 7) % 100) / 100,
        speed: 0.4 + (idx % 5) * 0.16,
        rise: 0.015 + (idx % 4) * 0.006,
        phase: idx * 1.1,
        size: idx % 3 === 0 ? 2 : 1.5,
        gold: idx % 2 === 0,
    }));

    const hallState = {
        overlay,
        rafId: null,
        disposed: false,
        resolved: false,
        onCleanup: options.onCleanup || null,
    };
    activeHallSessions.set(game, hallState);
    ecaEmit(game, 'workshop_enter', { round: intel.round });

    const chooseStation = (choiceId) => {
        if (hallState.resolved || hallState.disposed) return;
        if (!ALLOWED_STATION_IDS.has(choiceId)) return;
        hallState.resolved = true;
        audio.playUiClick?.('confirm');
        closeAlchemistWorkshopHall(game);
        if (onChoice) {
            onChoice(choiceId);
        }
    };

    overlay.querySelector('[data-nwd-transcendent-codex]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick?.('tap');
        if (typeof options.onOpenTranscendentCodex === 'function') {
            options.onOpenTranscendentCodex();
        } else {
            game.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent', returnLabel: '返回工坊' });
        }
    });

    overlay.querySelector('[data-nwd-codex]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick?.('tap');
        if (typeof options.onOpenCodex === 'function') {
            options.onOpenCodex();
        } else {
            game.ui_openTruthBook?.({ fromOverlay: true, entryId: 'truth_core_workshop_dispatch' });
        }
    });

    if (showVault) {
        overlay.querySelector('[data-nwd-vault]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            audio.playUiClick?.('tap');
            if (typeof options.onOpenVault === 'function') {
                options.onOpenVault();
            } else {
                openAmmoVaultModal(game, {
                    onOpenFusion: showFusion ? () => chooseStation('fusion') : null,
                });
            }
        });
        triggerFeatureTip(game, DISCLOSURE_KEYS.AMMO_VAULT);
    }
    if (showFusion) {
        triggerFeatureTip(game, DISCLOSURE_KEYS.PLINKO_FUSION);
    }

    overlay.querySelectorAll('[data-dispatch-choice]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const choiceId = btn.dataset.dispatchChoice;
            chooseStation(choiceId);
        });
    });

    overlay.querySelector('[data-dispatch-skip-combat]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (hallState.resolved || hallState.disposed) return;
        hallState.resolved = true;
        audio.playUiClick?.('confirm');
        audio.stopWorkshopAmbience?.();
        closeAlchemistWorkshopHall(game);
        if (typeof options.onSkipCombat === 'function') {
            options.onSkipCombat(skipReward);
        }
    });

    container.appendChild(overlay);
    audio.startWorkshopAmbience?.('table');

    // 启动工坊大厅背景 + 圆形炼金桌 + 3/4 座炼金仪器微景实时动画循环（卸载或离树自动停止）
    const bgCanvas = overlay.querySelector('.awh-backdrop-canvas');
    const tableCanvas = overlay.querySelector('.awh-table-canvas');
    const miniCanvases = Array.from(overlay.querySelectorAll('.awh-mini-canvas'));

    const syncCanvasSize = (canvas, fallbackW, fallbackH) => {
        if (!canvas) return null;
        const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
        const W = Math.max(48, Math.round(canvas.clientWidth || fallbackW));
        const H = Math.max(48, Math.round(canvas.clientHeight || fallbackH));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }
        const ctx = canvas.getContext?.('2d');
        if (!ctx) return null;
        return { ctx, W, H, dpr };
    };

    const tick = (ts) => {
        if (hallState.disposed || activeHallSessions.get(game) !== hallState) return;
        // 若外部直接 overlay.remove() 移除了节点，立刻终止动画循环防止泄漏
        if ('isConnected' in overlay && overlay.isConnected === false) {
            closeAlchemistWorkshopHall(game);
            return;
        }
        const t = (ts || 0) * 0.001;
        const isLowPerf = game?.perfQualityLevel === 'low';

        const bgInfo = syncCanvasSize(
            bgCanvas,
            (typeof window !== 'undefined' && window.innerWidth) || 375,
            (typeof window !== 'undefined' && window.innerHeight) || 667
        );
        if (bgInfo) {
            bgInfo.ctx.save();
            bgInfo.ctx.scale(bgInfo.dpr, bgInfo.dpr);
            drawWorkshopHallBackdrop(bgInfo.ctx, bgInfo.W, bgInfo.H, t, isLowPerf, dustMotes);
            bgInfo.ctx.restore();
        }

        const tableInfo = syncCanvasSize(tableCanvas, 340, 340);
        if (tableInfo) {
            tableInfo.ctx.save();
            tableInfo.ctx.scale(tableInfo.dpr, tableInfo.dpr);
            drawAlchemyRoundTableCanvas(tableInfo.ctx, tableInfo.W, tableInfo.H, t, isLowPerf, {
                hasMerchant: isGrid4,
                feverActive: fever.active,
            });
            tableInfo.ctx.restore();
        }

        for (const cv of miniCanvases) {
            const info = syncCanvasSize(cv, 112, 112);
            if (!info) continue;
            const kind = cv.dataset.awhScene;
            info.ctx.save();
            info.ctx.scale(info.dpr, info.dpr);
            if (kind === 'fractionator') {
                drawFractionatorMiniScene(info.ctx, info.W, info.H, t, isLowPerf);
            } else if (kind === 'furnace') {
                drawFurnaceMiniScene(info.ctx, info.W, info.H, t, isLowPerf, fever);
            } else if (kind === 'anvil') {
                drawAnvilMiniScene(info.ctx, info.W, info.H, t, isLowPerf);
            } else if (kind === 'merchant') {
                drawMerchantMiniScene(info.ctx, info.W, info.H, t, isLowPerf);
            }
            info.ctx.restore();
        }

        if (typeof requestAnimationFrame === 'function') {
            hallState.rafId = requestAnimationFrame(tick);
        }
    };

    if (typeof requestAnimationFrame === 'function') {
        hallState.rafId = requestAnimationFrame(tick);
    }

    return true;
}
