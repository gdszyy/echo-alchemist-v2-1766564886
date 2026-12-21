/**
 * src/ui/rune_anvil_ui.js — [Ver 14.0] 暗黑炼金「锻铁精准锤击」符文打造台 UI（L3 Composite Widget）
 *
 * 严格遵循 docs/ui_architecture/04_rune_forging_anvil_spec.md：
 *  - 挂载于 document.body L4 层（#rune-anvil-forge-overlay, z-index: 3350）
 *  - 全套 G3 指针穿透护盾 + Pause Lease + 真理之书打开时冻结收缩环 (dt = 0)
 *  - 375×667 零纵向滚动精确适配 + body.pc-mode 760×620 双栏桌面工作台
 *  - 底部 64px 触控双大钮：挥锤锻打走 pointerdown + Space/Enter 零延迟触发 + 240ms 防双击自杀锁
 *  - 符文预览彻底消灭 "L1"/"Lv.1" 贴字：统一采用 4 档稀有度金属边框 + 底部 1–3 颗微光宝石点
 */

import {
    RUNE_FORGE_PRICE_CAP, getRuneForgePrice, getRuneForgeCount, clearRuneForgeOffer, rollRuneReplacement,
    onboardingGiftRune, reservesOnboardingFuel,
    RUNE_FORGE_MAX_CATALYSTS,
    RUNE_FORGE_MAX_STRIKES,
    RUNE_FORGE_LOCK_MS,
    RUNE_ELEMENTS,
    STAGE1_STRIKE_CURVE,
    computeElementBiasWeights,
    computeForgeRingNorm,
    getForgeRingRadii,
    evaluateAnvilHit,
    extractCatalystsFromRecipe,
    createRuneForgeSession,
    setSessionCatalysts,
    igniteRuneForge,
    beginRuneOverforge,
    strikeRuneAnvil,
    claimForgedRune,
    abandonRuneForge,
    getNextTierPreviewChips,
    getElementDisplayMeta,
    evaluateCatalystMarblePower,
    feedForgeCatalystMarble,
} from '../combat/rune_forging.js';
import { RUNE_DB, RUNEWORD_DB, STAT_DISPLAY } from '../rune_config.js';
import { ONBOARDING_COPY } from '../data/progression_manifest.js';
import { commitFragmentSpend } from '../data/run_economy_config.js';
import { getUnifiedPoolOdds, formatDisclosedOddsRows } from '../data/unified_loot_pool.js';
import { CONFIG } from '../config.js';
import { getNewRunewordsOnPlacement } from '../rune_system.js';
import { ensureAmmoVault } from '../combat/ammo_vault.js';
import { getCampaignWorkshopLocation, markWorkshopAnvilFuelUsed } from '../world_march/facility_workshop_bridge.js';
import { getRuneIconSrc } from '../bitmap_icons.js';
import { audio } from '../audio.js';
import { RARITY_TOKENS } from './kit/tokens.js';
import { showToast } from '../entities.js';

export const RUNE_RARITY_FRAME_TOKENS = Object.freeze({
    common: Object.freeze({
        name: '普通',
        border: RARITY_TOKENS.common.border,
        borderInner: '#313a46',
        bg: '#161a24',
        pipFill: RARITY_TOKENS.common.pip,
        pipGlow: RARITY_TOKENS.common.border,
        text: '#e2e8f0',
    }),
    rare: Object.freeze({
        name: '稀有',
        border: RARITY_TOKENS.rare.border,
        borderInner: '#24478a',
        bg: '#101d32',
        pipFill: RARITY_TOKENS.rare.pip,
        pipGlow: RARITY_TOKENS.rare.border,
        text: '#bae6fd',
    }),
    epic: Object.freeze({
        name: '史诗',
        border: RARITY_TOKENS.epic.border,
        borderInner: '#7c41bb',
        bg: '#211334',
        pipFill: RARITY_TOKENS.epic.pip,
        pipGlow: RARITY_TOKENS.epic.border,
        text: '#f3e8ff',
    }),
    legendary: Object.freeze({
        name: '传说',
        border: RARITY_TOKENS.legendary.border,
        borderInner: '#9a6814',
        bg: '#2c1e0a',
        pipFill: RARITY_TOKENS.legendary.pip,
        pipGlow: RARITY_TOKENS.legendary.border,
        text: '#fef3c7',
    }),
});

const ELEMENT_COLORS = Object.freeze({
    pyro:       '#fb923c',
    cryo:       '#67e8f9',
    lightning:  '#facc15',
    bounce:     '#f472b6',
    pierce:     '#c084fc',
    scatter:    '#f59e0b',
    venom:      '#4ade80',
    overcharge: '#f0abfc',
    echo:       '#cbd5e1',
    laser:      '#38bdf8',
    explosive:  '#f97316',
    wind:       '#5eead4',
    flying_sword: '#7dd3fc',
    rainbow:    '#fde047',
    white:      '#e2e8f0',
    damage:     '#f87171',
    multicast:  '#60a5fa',
    resonance:  '#fde68a',
    matryoshka: '#fb7185',
});

const activeAnvilSessions = new WeakMap();

/**
 * 渲染零文字 1–3 颗微光菱形宝石点数 HTML（替代旧版 "L1"/"Lv.1" 硬贴文字）
 * @param {number} level - 1 | 2 | 3
 * @param {string} [rarity='common']
 */
export function renderRuneGemPipsHtml(level = 1, rarity = 'common') {
    const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
    const tok = RUNE_RARITY_FRAME_TOKENS[rarity] || RUNE_RARITY_FRAME_TOKENS.common;
    const pipColor = lv >= 3 ? '#fff3c8' : (lv === 2 ? '#fde9a6' : tok.pipFill);
    const pipBorder = lv >= 3 ? '#efc75a' : '#07060c';
    const pips = [];
    for (let i = 0; i < lv; i++) {
        const crownLift = (lv === 3 && i === 1) ? 'transform:translateY(-1.5px) rotate(45deg);' : 'transform:rotate(45deg);';
        pips.push(
            `<span class="alch-gem-pip" aria-hidden="true" style="display:inline-block;width:5px;height:5px;background:${pipColor};border:1px solid ${pipBorder};box-shadow:0 0 0 1px #07060c;${crownLift}"></span>`
        );
    }
    return `<span class="alch-gem-pip-row is-lv-${lv}" aria-hidden="true" style="position:absolute;left:50%;bottom:2px;transform:translateX(-50%);display:inline-flex;align-items:center;justify-content:center;gap:3px;padding:1px 3px;background:rgba(7,6,12,0.82);pointer-events:none;line-height:1;">${pips.join('')}</span>`;
}

/**
 * 在 Canvas 上绘制 1–3 颗微光菱形宝石点数（与 DOM 同源，严禁绘制 "L1" 文字）
 */
export function drawRuneGemPipsCanvas(ctx, cx, bottomY, level = 1, rarity = 'common') {
    if (!ctx) return;
    const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
    const tok = RUNE_RARITY_FRAME_TOKENS[rarity] || RUNE_RARITY_FRAME_TOKENS.common;
    const fill = lv >= 3 ? '#fff3c8' : (lv === 2 ? '#fde9a6' : tok.pipFill);
    const spacing = 9;
    const r = 3.2;

    ctx.save();
    ctx.shadowBlur = 0;
    const stripW = lv * spacing + 6;
    ctx.fillStyle = 'rgba(7, 6, 12, 0.86)';
    ctx.fillRect(Math.round(cx - stripW / 2), Math.round(bottomY - 5), stripW, 10);

    for (let i = 0; i < lv; i++) {
        const px = cx + (i - (lv - 1) / 2) * spacing;
        const py = bottomY + (lv === 3 && i === 1 ? -1.5 : 0);
        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.lineTo(px + r, py);
        ctx.lineTo(px, py + r);
        ctx.lineTo(px - r, py);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = lv >= 3 ? '#efc75a' : '#07060c';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    }
    ctx.restore();
}

function ensureAnvilStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('rune-anvil-forge-styles')) return;
    const style = document.createElement('style');
    style.id = 'rune-anvil-forge-styles';
    style.textContent = `
        #rune-anvil-forge-overlay {
            position: fixed;
            inset: 0;
            width: 100vw;
            height: 100dvh;
            max-height: 100dvh;
            z-index: 3350;
            background: rgba(6, 8, 14, 0.94);
            color: #f1f5f9;
            font-weight: 700 !important;
            display: flex;
            align-items: center;
            justify-content: center;
            padding-top: var(--pwa-safe-top, env(safe-area-inset-top, 0px));
            overflow: hidden;
            box-sizing: border-box;
            user-select: none;
            -webkit-user-select: none;
            touch-action: manipulation;
        }
        /* 像素主题也给每个 span 指定了字体和字重，按钮文案必须继承本地层级。 */
        #rune-anvil-forge-overlay,
        #rune-anvil-forge-overlay *,
        #rune-anvil-forge-overlay .raf-shell button[class] {
            font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, sans-serif !important;
            -webkit-font-smoothing: antialiased;
            text-shadow: var(--raf-text-shadow, 0 1px 1px rgba(0, 0, 0, 0.8)) !important;
        }
        #rune-anvil-forge-overlay * {
            font-weight: inherit !important;
        }
        #rune-anvil-forge-overlay :is(.raf-title, .raf-btn-strike, .raf-btn-claim) {
            font-weight: 900 !important;
        }
        #rune-anvil-forge-overlay :is(.raf-icon-btn, .raf-pool-chip, .raf-frag-pill, .raf-mat-btn, .raf-fuel-chip) {
            font-weight: 800 !important;
        }
        #rune-anvil-forge-overlay *,
        #rune-anvil-forge-overlay *::before,
        #rune-anvil-forge-overlay *::after {
            box-sizing: border-box;
            border-radius: 0 !important;
        }
        #rune-anvil-forge-overlay .raf-shell {
            position: relative;
            width: 100%;
            max-width: 420px;
            height: 100%;
            max-height: 100%;
            background: linear-gradient(180deg, #242a36 0%, #151924 42%, #090b11 100%);
            border-left: 2px solid #3a4254;
            border-right: 2px solid #3a4254;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        #rune-anvil-forge-overlay .raf-shell::after {
            content: "";
            position: absolute;
            inset: 0;
            pointer-events: none;
            box-shadow: inset 0 1px 0 rgba(255, 237, 195, 0.26), inset 0 0 0 1px rgba(181, 193, 212, 0.1);
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-shell {
            width: 760px;
            max-width: 100vw;
            height: 620px;
            max-height: 100dvh;
            border: 2px solid #c49a45;
            box-shadow: 0 0 0 2px #07060c, 6px 6px 0 #05060a !important;
        }
        .raf-topbar {
            flex: 0 0 44px;
            height: 44px;
            padding: 0 8px;
            background: var(--ea-surface-1);
            color: var(--ea-text-primary);
            border-bottom: 2px solid var(--ea-border-subtle);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .raf-title {
            font-size: 15px;
            color: #fef3c7;
            letter-spacing: 0.04em;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        #rune-anvil-forge-overlay .raf-configure {
            min-height: 40px;
            padding: 0 7px !important;
            white-space: nowrap;
            font-size: 12px !important;
            border: 1px solid #ba9250 !important;
            background: linear-gradient(#393126, #211c16) !important;
            color: #ffe8ac !important;
        }
        @media (max-width: 480px) {
            #rune-anvil-forge-overlay :is(.raf-topbar, .raf-top-right) { gap: 4px; }
            #rune-anvil-forge-overlay .raf-topbar { padding: 0 4px; }
            #rune-anvil-forge-overlay .raf-title { font-size: 13px; letter-spacing: 0; }
            #rune-anvil-forge-overlay .raf-frag-pill { padding: 3px 4px; }
        }
        .raf-top-right {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            flex-shrink: 0;
        }
        .raf-frag-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 3px 8px;
            background: #1a1526;
            border: 1px solid var(--ea-border-default);
            color: #fde9a6;
            font-size: 12px;
            font-weight: 900;
            font-variant-numeric: tabular-nums;
        }
        #rune-anvil-forge-overlay .raf-icon-btn {
            min-width: 34px;
            height: 32px;
            padding: 0 8px;
            background: linear-gradient(180deg, #343e50, #19202f);
            border: 2px solid var(--ea-border-default);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -2px 0 #10141e !important;
            color: #f8fafc;
            font-size: 13px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 1;
        }
        #rune-anvil-forge-overlay .raf-icon-btn:hover:enabled {
            border-color: #e8cf8e;
            background: linear-gradient(180deg, #424e63, #222b3d);
        }
        .raf-body {
            flex: 1 1 0;
            min-height: 0;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-body {
            flex-direction: row;
        }
        .raf-main-col {
            flex: 1 1 0;
            min-height: 0;
            min-width: 0;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-main-col {
            flex: 0 0 448px;
            border-right: 2px solid #2b3344;
        }
        .raf-side-col {
            flex: 0 0 auto;
            display: flex;
            flex-direction: column;
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-side-col {
            flex: 1 1 0;
            min-width: 0;
            padding: 8px;
            gap: 8px;
            background: #0e121c;
            overflow-y: auto;
        }
        .raf-formula-bar {
            flex: 0 0 auto;
            padding: 5px 8px;
            background: #101420;
            border-bottom: 1px solid #2a3244;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            min-height: 58px;
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-formula-bar {
            flex-direction: column;
            align-items: stretch;
            border: 1px solid #3a4254;
            padding: 8px;
        }
        .raf-slots-group {
            display: flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
        }
        .raf-formula-bar > :only-child {
            margin-inline: auto;
        }
        .raf-fuel-chip {
            height: 36px;
            padding: 0 7px;
            background: #24190d;
            border: 2px solid #c49a45;
            color: #fef3c7;
            font-size: 11px;
            font-weight: 900;
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            line-height: 1.1;
        }
        .raf-fuel-chip.is-lack {
            background: #28131a;
            border-color: #f87171;
            border-style: dashed;
            color: #fecaca;
        }
        .raf-fuel-chip.is-free {
            background: #0d3326;
            border-color: #6ee7b7;
            color: #ecfdf5;
        }
        .raf-cat-slot {
            width: 36px;
            height: 36px;
            padding: 0;
            background: #161c2a;
            border: 2px dashed #526077;
            color: #e2e8f0;
            font-size: 15px;
            font-weight: 900;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 1;
        }
        .raf-cat-slot.is-filled {
            border-style: solid;
            border-color: #c49a45;
            background: #1e2436;
        }
        .raf-cat-slot:disabled {
            opacity: 1;
            cursor: default;
        }
        .raf-bias-box {
            flex: 1 1 0;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .raf-bias-row {
            display: flex;
            align-items: center;
            gap: 5px;
            font-size: 11px;
            font-weight: 800;
            color: #f1f5f9;
            line-height: 1.15;
        }
        .raf-bias-track {
            flex: 1 1 0;
            height: 7px;
            background: #1a2130;
            border: 1px solid #334155;
            overflow: hidden;
        }
        .raf-bias-fill {
            height: 100%;
        }
        .raf-canvas-wrap {
            flex: 1 1 0;
            min-height: 168px;
            position: relative;
            background: #080a10;
            border-bottom: 2px solid #2b3344;
            overflow: hidden;
            cursor: pointer;
        }
        .raf-canvas-wrap canvas {
            position: absolute;
            inset: 0;
            display: block;
            width: 100%;
            height: 100%;
        }
        .raf-strike-status {
            flex: 0 0 30px;
            display: flex;
            justify-content: center;
            align-items: center;
            gap: 10px;
            font-size: 12px;
            font-weight: 800;
            color: #cbd5e1;
            background: #0b0e17;
        }
        .raf-strike-status.is-danger {
            color: #fca5a5;
        }
        .raf-strike-dot {
            width: 9px;
            height: 9px;
            transform: rotate(45deg);
            background: #171d2c;
            border: 1px solid #59657a;
        }
        .raf-strike-dot.is-next {
            border-color: #fde68a;
            box-shadow: 0 0 0 2px #795923;
        }
        .raf-strike-dot.is-miss {
            background: #7f1d1d;
            border-color: #ef4444;
        }
        .raf-armed-cat {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 4px 8px;
            min-height: 34px;
            background: #161c2a;
            border: 1.5px dashed #526077;
            color: #cbd5e1;
            font-size: 11px;
            font-weight: 800;
        }
        .raf-armed-cat.is-armed {
            border-style: solid;
            border-color: #efc75a;
            background: #2c1e0a;
            color: #fef3c7;
        }
        .raf-armed-unload {
            padding: 1px 5px;
            background: #3b1720;
            border: 1px solid #fca5a5;
            color: #fecaca;
            font-size: 10px;
            font-weight: 900;
            cursor: pointer;
        }
        .raf-strip {
            flex: 0 0 auto;
            min-height: 50px;
            max-height: 66px;
            padding: 5px 8px;
            background: #0f131f;
            border-bottom: 1px solid #283042;
            display: flex;
            align-items: center;
            gap: 6px;
            overflow-x: auto;
            overflow-y: hidden;
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-strip {
            max-height: none;
            flex-wrap: wrap;
            overflow-x: hidden;
            border: 1px solid #3a4254;
            padding: 8px;
        }
        .raf-strip:empty {
            display: none;
        }
        .raf-mat-btn {
            flex: 0 0 auto;
            height: 38px;
            padding: 0 10px;
            background: #192030;
            border: 1.5px solid #64748b;
            color: #f8fafc;
            font-size: 11.5px;
            font-weight: 800;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            white-space: nowrap;
            opacity: 1;
        }
        .raf-mat-btn:hover:not(:disabled) {
            border-color: #efc75a;
            background: #262f45;
        }
        .raf-mat-btn:disabled {
            opacity: 1;
            background: #131823;
            border-color: #475569;
            border-style: dashed;
            color: #cbd5e1;
            cursor: not-allowed;
        }
        .raf-pool-chip {
            flex: 0 0 auto;
            padding: 3px 7px;
            background: #171d2c;
            border: 1px solid #475569;
            color: #f8fafc;
            font-size: 12px;
            white-space: nowrap;
        }
        .raf-footer {
            flex: 0 0 74px;
            height: 74px;
            padding: 5px 8px;
            background: linear-gradient(180deg, rgba(75, 83, 101, 0.32), rgba(14, 17, 26, 0.6));
            display: flex;
            align-items: stretch;
            gap: 8px;
        }
        #rune-anvil-forge-overlay :is(.raf-icon-btn, .raf-btn-strike, .raf-btn-claim) {
            border-image: none !important;
            opacity: 1 !important;
        }
        #rune-anvil-forge-overlay :is(.raf-btn-strike, .raf-btn-claim) {
            min-width: 0;
            min-height: 64px;
            padding: 4px 6px 6px;
            border: 2px solid #edbd72;
            font-size: 15px;
            line-height: 1.25;
            letter-spacing: 0.03em;
            cursor: pointer;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
        }
        #rune-anvil-forge-overlay .raf-footer :is(.raf-btn-strike, .raf-btn-claim)::before,
        #rune-anvil-forge-overlay .raf-footer :is(.raf-btn-strike, .raf-btn-claim)::after {
            content: none !important;
        }
        .raf-btn-strike { flex: 1 1 56%; }
        .raf-btn-claim { flex: 1 1 42%; }
        #rune-anvil-forge-overlay .raf-btn-sub {
            font-size: 12px;
            font-weight: 700 !important;
            line-height: 1.25;
            letter-spacing: normal;
            color: inherit;
        }

        /* Claim takes precedence when available. Risky overforging stays red. */
        #rune-anvil-forge-overlay .raf-btn-strike:enabled {
            background: var(--alch-iron-face);
            color: #eef2f7;
            border-color: #6e562d;
        }
        #rune-anvil-forge-overlay .raf-btn-strike.is-danger:enabled {
            background-color: #661f1b;
            background-image: linear-gradient(#903128, #461315) !important;
            border-color: var(--ea-danger) !important;
            color: #fff1e6;
            box-shadow: inset 0 1px 0 rgba(255, 200, 167, 0.38),
                        inset 0 -3px 0 rgba(38, 5, 5, 0.78),
                        0 2px 3px rgba(0, 0, 0, 0.48) !important;
        }
        #rune-anvil-forge-overlay .raf-btn-claim:enabled,
        #rune-anvil-forge-overlay .raf-btn-strike:enabled:not(.is-danger):not(:has(~ .raf-btn-claim:enabled:not([hidden]))) {
            --raf-text-shadow: none;
            color: var(--ea-cta-primary-text) !important;
            background-color: var(--ea-cta-primary-bg) !important;
            background-image: var(--alch-rivets), var(--alch-gold-face) !important;
            border-color: var(--ea-cta-primary-border) !important;
            box-shadow: inset 0 1px #fff1bd, inset 0 -3px #795017 !important;
        }
        #rune-anvil-forge-overlay :is(.raf-btn-strike, .raf-btn-claim):enabled:active {
            transform: translateY(1px);
            filter: brightness(0.92);
        }
        #rune-anvil-forge-overlay :is(.raf-btn-strike, .raf-btn-claim, .raf-icon-btn):disabled {
            background: linear-gradient(180deg, #2b303b, #1c202a 52%, #191c24);
            border: 2px solid rgba(126, 138, 158, 0.42) !important;
            box-shadow: inset 0 1px 0 rgba(205, 216, 234, 0.09),
                        inset 0 -2px 0 rgba(7, 9, 15, 0.64) !important;
            color: var(--ea-text-disabled, #d4dae0) !important;
            cursor: not-allowed;
        }
        #rune-anvil-forge-overlay .raf-shell * { border-radius: 0 !important; }
        #rune-anvil-forge-overlay .raf-odds {
            flex: none;
            padding: 5px 10px 7px;
            background: #10131c;
            border-block: 1px solid #80612f;
            box-shadow: inset 0 1px #423725;
            color: #f3dfaa;
            font-size: 12px;
            line-height: 1.4;
            font-variant-numeric: tabular-nums;
        }
        .raf-odds > div { display: flex; justify-content: space-between; gap: 4px; flex-wrap: wrap; }
        .raf-odds .raf-chances { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); }
        .raf-chances span {
            background: #090d14;
            box-shadow: inset 0 0 0 1px #3c4657;
            color: #f0f3f5;
            text-align: center;
            padding: 4px 0;
        }
        .raf-chances b { color: #ffde8a; }
        .raf-odds .raf-modifiers { color: #9ee8cd; }
        #rune-anvil-forge-overlay .forge-spend:not([hidden]) {
            flex: none;
            min-height: 44px;
            color: #f3dfaa;
            background: #181d25;
            border: 1px solid #80612f;
        }
    `;
    document.head.appendChild(style);
}

/**
 * 汇总玩家可用于铁砧催化的局内素材池（元素催化珠 + 闲置备弹库）
 */
function readAvailableCatalystPool(game) {
    const ownedMap = (game && game.elementalCatalysts && typeof game.elementalCatalysts === 'object')
        ? game.elementalCatalysts
        : {};
    const beads = [];
    for (const key of Object.keys(ownedMap)) {
        const cnt = Math.max(0, Math.floor(Number(ownedMap[key]) || 0));
        if (cnt > 0) beads.push({ key, count: cnt });
    }
    // 也允许从闲置备弹库拆解催化珠（严格排除现役出战弹匣与 _refine 超凡形态）
    const vault = ensureAmmoVault(game);
    const vaultItems = [];
    vault.forEach((recipe, idx) => {
        if (!recipe || recipe._refine || recipe.refinedForm) return;
        const cats = extractCatalystsFromRecipe(recipe, RUNE_FORGE_MAX_CATALYSTS);
        if (cats.length > 0) {
            vaultItems.push({ vaultIdx: idx, recipe, catalysts: cats });
        }
    });
    return { beads, vaultItems };
}

function getPotentialNewRunewords(game, rune) {
    if (!game || !rune || !Array.isArray(game.runeGrid)) return [];
    const seen = new Set();
    const hits = [];
    for (let i = 0; i < 9; i++) {
        if (game.runeGrid[i]) continue;
        try {
            const list = getNewRunewordsOnPlacement(game.runeGrid, i, { id: rune.id, level: rune.level }, RUNEWORD_DB);
            for (const rw of (list || [])) {
                if (rw && !seen.has(rw.id)) {
                    seen.add(rw.id);
                    hits.push(rw);
                }
            }
        } catch { /* ignore */ }
    }
    return hits;
}

function getForgeLayout(width, height) {
    // 顶端留给属性与升阶预览，外沿再留 10px 警戒刻度和震动余量。
    const cy = Math.round(height / 2 + 14);
    const outerRadius = Math.min(width * 0.415, height - cy - 12, 180);
    const baseRadius = Math.min(74, outerRadius * 0.48);
    return { cy, baseRadius, outerRadius };
}

function drawRingStroke(ctx, cx, cy, radius, width, color, alpha) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.stroke();
}

// @perf-impact: 三档均保留判定几何；只用实色描边，不用模糊或额外粒子。
function drawForgeRing(ctx, cx, cy, baseRadius, outerRadius, session) {
    const overforge = session.phase === 'stage2';
    const spot = session.sweetSpot || STAGE1_STRIKE_CURVE[0];
    const norm = computeForgeRingNorm(session.pendulumPhase);
    const rings = getForgeRingRadii(spot, baseRadius, outerRadius);
    const color = overforge ? '#f59e0b' : '#2dd4bf';
    const gold = '#fef08a';
    ctx.save();

    // 用真实内外径描边，不能把窄窗强制拓宽至某个像素下限。
    const drawBand = (inner, outer, tint, alpha) => {
        drawRingStroke(ctx, cx, cy, (inner + outer) / 2, outer - inner, tint, alpha);
    };
    drawBand(rings.goodInnerRadius, rings.goodOuterRadius, color, 0.42);
    drawBand(rings.perfectInnerRadius, rings.perfectOuterRadius, gold, 0.74);
    const lineWidth = Math.min(1.25, rings.perfectOuterRadius - rings.perfectInnerRadius);
    drawRingStroke(ctx, cx, cy, rings.targetRadius, lineWidth, gold, 1);

    if (overforge) {
        ctx.beginPath();
        for (let i = 0; i < 32; i++) {
            const angle = i * Math.PI / 16;
            const x = Math.cos(angle);
            const y = Math.sin(angle);
            const tip = outerRadius + (i % 4 === 0 ? 9 : 5);
            ctx.moveTo(cx + x * (outerRadius + 2), cy + y * (outerRadius + 2));
            ctx.lineTo(cx + x * tip, cy + y * tip);
        }
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    // 所有实战窗口距端点至少 0.152。只在窗外渐隐，重生帧的透明度为零。
    const edge = Math.min(1, norm / 0.12, (1 - norm) / 0.12);
    const fade = edge * edge * (3 - 2 * edge);
    const radius = rings.approachRadius(norm);
    const hit = evaluateAnvilHit(norm, spot);
    const approach = Math.max(0, 1 - hit.dist / 0.3);
    const ink = hit.isCritical ? gold : (hit.hit ? color : '#ffffff');
    drawRingStroke(ctx, cx, cy, radius, 2, '#ffffff', fade * (0.74 + 0.26 * approach));

    // 指针尖端恰落在判定圆的中心线上，只有实际命中才变色。
    ctx.translate(cx, cy);
    ctx.globalAlpha = fade;
    ctx.fillStyle = ink;
    ctx.strokeStyle = '#080b14';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, -radius);
        ctx.lineTo(-5, -radius - 7);
        ctx.lineTo(5, -radius - 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
}

function drawForgeHammer(ctx, cx, cy, outerRadius, uiState, idle) {
    // 落锤当帧锤面中心即为符文中心。三档力度只改变回弹时长，不改变触点。
    const duration = 0.1 + uiState.hammerSwing * 0.1;
    const age = uiState.hammerAge || 0;
    const travel = uiState.hammerSwing > 0 ? Math.min(1, age / duration) : 1;
    const lift = 1 - (1 - travel) ** 3;
    const distance = (outerRadius + 16) * lift;
    ctx.save();
    ctx.translate(cx + distance * 0.73, cy - distance * 0.68);
    ctx.rotate(-0.65 * lift + idle);
    const scale = Math.min(1.18, outerRadius / 126);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#854a27';
    ctx.fillRect(10, -22, 55, 9);
    ctx.strokeRect(10, -22, 55, 9);
    ctx.fillStyle = '#cd8944';
    ctx.fillRect(11, -21, 52, 2);
    ctx.fillStyle = '#d3a04c';
    ctx.fillRect(59, -23, 5, 11);
    ctx.fillStyle = '#465368';
    ctx.fillRect(-14, -35, 28, 35);
    ctx.strokeRect(-14, -35, 28, 35);
    ctx.fillStyle = '#97a8b9';
    ctx.fillRect(-13, -34, 5, 28);
    ctx.fillStyle = '#252938';
    ctx.fillRect(8, -34, 5, 28);
    ctx.fillStyle = '#d79f44';
    ctx.fillRect(-15, -32, 30, 5);
    ctx.fillRect(-15, -7, 30, 6);
    ctx.fillStyle = '#ffe2a1';
    ctx.fillRect(-15, -3, 30, 3);
    ctx.fillRect(-3, -20, 6, 6);
    ctx.restore();
}

function traceRuneBezel(ctx, radius) {
    const half = radius * 0.8;
    const corner = radius * 0.44;
    ctx.beginPath();
    ctx.moveTo(-corner, -half);
    ctx.lineTo(corner, -half);
    ctx.lineTo(half, -corner);
    ctx.lineTo(half, corner);
    ctx.lineTo(corner, half);
    ctx.lineTo(-corner, half);
    ctx.lineTo(-half, corner);
    ctx.lineTo(-half, -corner);
    ctx.closePath();
}

function drawForgePiece(ctx, cx, cy, radius, forgeSession, uiState, getRuneImg) {
    const rune = forgeSession.currentRune || forgeSession.claimedOutput;
    const tok = RUNE_RARITY_FRAME_TOKENS[rune?.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
    const element = rune?.element || forgeSession.nextStrikeCatalyst?.primaryElement || forgeSession.bias?.activeElements?.[0];
    const tint = ELEMENT_COLORS[element] || '#ffd069';
    // 成品由命中时的真实抽取决定，原胚只显催化纹路，不预抽或虚构符文。
    const shaping = Math.min(1, (forgeSession.qualityScore || 0) / 30);
    const reveal = rune && uiState.hammerSwing > 0 ? Math.min(1, (uiState.hammerAge || 0) / 0.16) : 1;
    ctx.save();
    ctx.translate(cx, cy);
    traceRuneBezel(ctx, radius);
    ctx.fillStyle = rune ? tok.bg : '#9d2e10';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = rune ? tok.border : '#ffac42';
    ctx.stroke();
    traceRuneBezel(ctx, radius - 6);
    ctx.lineWidth = 2;
    ctx.strokeStyle = rune ? tok.borderInner : '#f86417';
    ctx.stroke();
    ctx.fillStyle = rune ? tok.pipFill : '#ffeb9b';
    ctx.fillRect(-0.4 * radius, -0.82 * radius, 0.8 * radius, 2);
    for (const side of [-1, 1]) {
        ctx.fillRect(side * radius * 0.71 - 2, -2, 4, 4);
    }

    if (!rune || reveal < 1) {
        ctx.globalAlpha = rune ? 1 - reveal : 1;
        traceRuneBezel(ctx, radius - 9);
        ctx.fillStyle = shaping > 0.5 ? '#ff9e27' : '#e74b16';
        ctx.fill();
        ctx.fillStyle = '#ffd886';
        ctx.fillRect(-radius * 0.35, -radius * 0.58, radius * 0.7, 4);
        ctx.fillStyle = '#8c250f';
        ctx.fillRect(-radius * 0.35, radius * 0.52, radius * 0.7, 5);
        // 锤痕由中心向两侧延伸，催化元素在炽热金属上留下对应色的刻纹。
        const reach = radius * (0.25 + shaping * 0.25);
        const mark = radius * 0.24;
        ctx.strokeStyle = '#942805';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(0, -mark * 1.3);
        ctx.lineTo(mark, 0);
        ctx.lineTo(0, mark * 1.3);
        ctx.lineTo(-mark, 0);
        ctx.closePath();
        for (const side of [-1, 1]) {
            ctx.moveTo(side * mark, 0);
            ctx.lineTo(side * reach, -mark);
            ctx.lineTo(side * reach, mark);
        }
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = tint;
        ctx.stroke();
        ctx.fillStyle = '#fff4af';
        ctx.fillRect(-4, -4, 8, 8);
    }

    if (rune) {
        ctx.globalAlpha = reveal;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const img = getRuneImg?.(rune.id);
        const iconSize = Math.round(radius * 0.94);
        if (img?.complete && img.naturalWidth > 0) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, -iconSize / 2, -radius * 0.69, iconSize, iconSize);
        } else {
            ctx.font = Math.round(iconSize * 0.75) + 'px sans-serif';
            ctx.fillStyle = tint;
            ctx.fillText(rune.name?.[0] || '符', 0, -radius * 0.21);
        }
        ctx.fillStyle = tok.text;
        ctx.font = '900 ' + Math.min(16, Math.max(11, Math.round(radius * 0.22))) + 'px "Microsoft YaHei", sans-serif';
        ctx.fillText(rune.name, 0, radius * 0.39, radius * 1.27);
        drawRuneGemPipsCanvas(ctx, 0, radius * 0.66, rune.level, rune.rarity);
    }
    ctx.restore();
}

function drawForgeCaption(ctx, width, y, session, uiState) {
    const rune = session.currentRune || session.claimedOutput;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    if (rune) {
        const tok = RUNE_RARITY_FRAME_TOKENS[rune.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
        const stat = STAT_DISPLAY[rune.element]?.name || rune.element;
        const layers = (rune.baseStatPerLevel || 1) * rune.level;
        const tier = session.overforgeTier;
        let detail = uiState.runewordHint || '';
        if (session.phase === 'stage2' || session.phase === 'forged_ready') {
            const target = uiState.nextTarget || getNextTierPreviewChips(session)[1];
            detail = `T${tier + 1} 可出${target.name}${'◆'.repeat(target.maxLevel)}`;
        }
        ctx.fillStyle = tok.text;
        const label = `T${tier} ${tok.name} · ${stat}+${layers}`;
        ctx.fillText(detail ? `${label}    →    ${detail}` : label, width / 2, y, width - 20);
    } else {
        ctx.fillStyle = '#b1fff4';
        if (session.isOnboardingGift) {
            ctx.fillText('白圈进入青环时敲击，命中即成符', width / 2, y);
        } else {
            ctx.fillText('白圈进入青环时敲击', width / 2 - 55, y);
            ctx.fillStyle = '#fef08a';
            ctx.fillText('金线  完美·连跃', width / 2 + 70, y);
        }
    }
    ctx.restore();
}

/**
 * 渲染暗黑炼金石砌符文铁匠工坊完整画布场景（Ver 15.1）：
 *  - 背景砖石拱墙 + 深邃石砌炉膛（实时跳动暖金/暗红炉火 + 热浪晕染）
 *  - 左侧挂架（铁匠夹钳、符文凿刀、摇曳悬挂链灯）
 *  - 右侧石台与淬火水槽（微光蓝青淬火液 + 待锻碎晶与符文石坯）
 *  - 铁砧底座下方地面暗金/奥术炼金圆阵（随塑形进度与超锻 T1→T4 逐层点亮）
 *  - 黑曜石铁砧中央的符文、锻锤与同心判定环
 *  - 兼容 game?.perfQualityLevel === 'low' 性能降级（跳过浮尘火星与水雾粒子）
 */
export function drawAnvilScene(ctx, W, H, sceneCtx) {
    if (!ctx || !sceneCtx) return;
    const {
        ts = 0,
        dt = 0.016,
        forgeSession,
        uiState,
        game,
        getRuneImg,
    } = sceneCtx;
    if (!forgeSession || !uiState) return;

    const isLowPerf = game?.perfQualityLevel === 'low';
    const t = ts * 0.001;
    const cx = W * 0.5;
    const chamberH = H;
    const { cy: pieceCy, baseRadius, outerRadius } = getForgeLayout(W, H);
    const anvilY = Math.round(pieceCy + baseRadius * 0.8 + 8);
    const floorY = Math.min(chamberH - 12, anvilY + 14);
    const phase = forgeSession.phase || 'prepare';
    const isShattered = phase === 'shattered';
    const isOverforge = phase === 'stage2' || phase === 'masterwork';
    const isStriking = phase === 'stage1' || phase === 'stage2';
    const isClaimed = phase === 'claimed';
    const isFreeReady = phase === 'prepare' && (uiState.gift || (uiState.freeFuelAvailable && !forgeSession.usedFreeWorkshopFuel));
    const forgePrice = getRuneForgePrice(getRuneForgeCount(game));
    const canIgniteNow = isFreeReady || ((Number(game?.runFragments) || 0) >= forgePrice);

    // 1) 背景深邃石室底色 + 砖石砌墙
    const bgGrad = ctx.createLinearGradient(0, 0, 0, chamberH);
    bgGrad.addColorStop(0, '#090b13');
    bgGrad.addColorStop(0.52, isOverforge ? '#19101a' : '#121521');
    bgGrad.addColorStop(1, '#08090f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, chamberH);

    // 砖石错缝石壁纹理（低画质 perfQualityLevel === 'low' 退化为轻量石缝线）
    const brickW = Math.max(24, Math.round(W / 13));
    const brickH = 14;
    const wallBottom = floorY + 2;
    if (isLowPerf) {
        ctx.strokeStyle = 'rgba(42, 51, 70, 0.32)';
        ctx.lineWidth = 1;
        for (let by = brickH; by < wallBottom; by += brickH * 2) {
            ctx.beginPath();
            ctx.moveTo(0, by);
            ctx.lineTo(W, by);
            ctx.stroke();
        }
    } else {
        for (let row = 0; row * brickH < wallBottom; row++) {
            const by = row * brickH;
            const offset = (row % 2) * Math.floor(brickW * 0.5);
            for (let bx = -offset; bx < W; bx += brickW) {
                const hash = ((row * 31 + Math.floor(bx / brickW) * 17) & 7);
                const distFromCenter = Math.abs((bx + brickW * 0.5) - cx) / Math.max(1, W * 0.5);
                const warmTint = !isShattered && distFromCenter < 0.58;
                if (warmTint) {
                    ctx.fillStyle = hash < 2 ? '#1c1822' : (hash < 5 ? '#181621' : '#151520');
                } else {
                    ctx.fillStyle = hash < 2 ? '#131724' : (hash < 5 ? '#101420' : '#0d111b');
                }
                ctx.fillRect(bx + 1, by + 1, brickW - 2, brickH - 2);
                if (hash === 0 || hash === 4) {
                    ctx.fillStyle = 'rgba(148, 163, 184, 0.045)';
                    ctx.fillRect(bx + 2, by + 2, brickW - 4, 2);
                }
            }
        }
    }

    // 石板地面（透视分块）
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, chamberH);
    floorGrad.addColorStop(0, '#141824');
    floorGrad.addColorStop(0.45, '#0e111b');
    floorGrad.addColorStop(1, '#07080e');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, W, chamberH - floorY);
    ctx.fillStyle = '#252d3e';
    ctx.fillRect(0, floorY, W, 2);
    ctx.strokeStyle = '#07080e';
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
        const topX = cx + i * (W * 0.14);
        const botX = cx + i * (W * 0.22);
        ctx.beginPath();
        ctx.moveTo(topX, floorY + 2);
        ctx.lineTo(botX, chamberH);
        ctx.stroke();
    }

    // 左右砖石承重拱柱与顶部穹拱石檐
    const pillarW = Math.max(16, Math.min(26, Math.round(W * 0.068)));
    ctx.fillStyle = '#191f2e';
    ctx.fillRect(0, 0, pillarW, floorY);
    ctx.fillRect(W - pillarW, 0, pillarW, floorY);
    ctx.fillStyle = '#273046';
    ctx.fillRect(pillarW - 3, 0, 2, floorY);
    ctx.fillRect(W - pillarW + 1, 0, 2, floorY);
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1.5;
    for (let py = 18; py < floorY; py += 22) {
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(pillarW, py);
        ctx.moveTo(W - pillarW, py);
        ctx.lineTo(W, py);
        ctx.stroke();
    }
    // 顶部暗石拱檐角饰
    ctx.fillStyle = '#121623';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 24);
    ctx.quadraticCurveTo(W - pillarW * 2.2, 6, cx, 5);
    ctx.quadraticCurveTo(pillarW * 2.2, 6, 0, 24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b3346';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pillarW, 22);
    ctx.quadraticCurveTo(cx, -2, W - pillarW, 22);
    ctx.stroke();

    // 2) 深邃石砌炉膛 + 实时跳动暖金/暗红炉火 + 柔和热浪晕染
    const hearthW = Math.min(168, Math.max(114, Math.round(W * 0.44)));
    const hearthTop = Math.max(36, Math.round(chamberH * 0.19));
    const hearthBase = floorY + 2;
    const hearthLeft = Math.round(cx - hearthW * 0.5);
    const hearthRight = Math.round(cx + hearthW * 0.5);
    const archSpringY = hearthTop + Math.min(44, Math.round((hearthBase - hearthTop) * 0.34));

    // 外圈石砌炉膛拱框
    ctx.save();
    ctx.fillStyle = '#1b2030';
    ctx.beginPath();
    ctx.moveTo(hearthLeft - 11, hearthBase);
    ctx.lineTo(hearthLeft - 11, archSpringY);
    ctx.quadraticCurveTo(cx, hearthTop - 22, hearthRight + 11, archSpringY);
    ctx.lineTo(hearthRight + 11, hearthBase);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 拱顶楔石分割线 + 暗铜铆钉
    ctx.strokeStyle = '#2d364c';
    ctx.lineWidth = 1.2;
    for (let k = 0; k <= 6; k++) {
        const u = k / 6;
        const ax = (hearthLeft - 9) + (hearthW + 18) * u;
        const ay = archSpringY - Math.sin(u * Math.PI) * (archSpringY - hearthTop + 8);
        const ix = hearthLeft + hearthW * u;
        const iy = archSpringY - Math.sin(u * Math.PI) * (archSpringY - hearthTop - 2);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ix, iy);
        ctx.stroke();
    }
    ctx.fillStyle = '#a6823c';
    ctx.fillRect(cx - 5, hearthTop - 9, 10, 5);
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 5, hearthTop - 9, 10, 5);

    // 炉膛深邃内腔（裁剪区）
    ctx.beginPath();
    ctx.moveTo(hearthLeft, hearthBase);
    ctx.lineTo(hearthLeft, archSpringY + 2);
    ctx.quadraticCurveTo(cx, hearthTop - 6, hearthRight, archSpringY + 2);
    ctx.lineTo(hearthRight, hearthBase);
    ctx.closePath();
    ctx.fillStyle = '#090508';
    ctx.fill();
    ctx.clip();

    // 炉膛内壁热光梯度
    const stage1Prog = Math.min(1, (forgeSession.qualityScore || 0) / Math.max(1, forgeSession.qualifyTarget || 100));
    const tierBoost = isOverforge ? (0.88 + (forgeSession.overforgeTier || 0) * 0.08) : 0;
    const firePower = isShattered
        ? 0.22
        : (phase === 'prepare'
            ? (canIgniteNow ? 0.56 : 0.30)
            : (phase === 'stage1' ? 0.65 + stage1Prog * 0.35 : (isClaimed ? 0.58 : Math.min(1.25, tierBoost))));
    const flicker = isLowPerf ? 0.5 : (0.5 + 0.5 * Math.sin(t * 9.5) * 0.65 + 0.35 * Math.cos(t * 15.2));

    const hearthInnerGrad = ctx.createRadialGradient(
        cx, hearthBase - 14, 6,
        cx, hearthBase - 22, hearthW * 0.72
    );
    if (isShattered) {
        hearthInnerGrad.addColorStop(0, 'rgba(153, 27, 27, 0.55)');
        hearthInnerGrad.addColorStop(0.6, 'rgba(69, 10, 10, 0.25)');
        hearthInnerGrad.addColorStop(1, 'rgba(9, 5, 8, 0)');
    } else if (isOverforge && (forgeSession.overforgeTier || 0) >= 2) {
        hearthInnerGrad.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
        hearthInnerGrad.addColorStop(0.42, 'rgba(234, 88, 12, 0.52)');
        hearthInnerGrad.addColorStop(0.75, 'rgba(167, 104, 220, 0.22)');
        hearthInnerGrad.addColorStop(1, 'rgba(9, 5, 8, 0)');
    } else {
        hearthInnerGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.36 + firePower * 0.28).toFixed(2)})`);
        hearthInnerGrad.addColorStop(0.48, `rgba(234, 88, 12, ${(0.28 + firePower * 0.26).toFixed(2)})`);
        hearthInnerGrad.addColorStop(1, 'rgba(9, 5, 8, 0)');
    }
    ctx.fillStyle = hearthInnerGrad;
    ctx.fillRect(hearthLeft, hearthTop, hearthW, hearthBase - hearthTop);

    // 炽热炭床
    const coalY = hearthBase - 12;
    for (let i = 0; i < 9; i++) {
        const u = (i + 0.5) / 9;
        const ex = hearthLeft + u * hearthW;
        const ew = Math.max(8, hearthW / 8.5);
        const eh = 5 + ((i * 3) % 4);
        ctx.fillStyle = isShattered ? '#450a0a' : (i % 2 === 0 ? '#b91c1c' : '#ea580c');
        ctx.fillRect(Math.round(ex - ew * 0.5), Math.round(coalY - eh * 0.4), Math.round(ew), eh);
        if (!isShattered && (i % 3 === 1 || firePower > 0.7)) {
            ctx.fillStyle = '#fde047';
            ctx.globalAlpha = 0.4 + 0.35 * flicker;
            ctx.fillRect(Math.round(ex - ew * 0.25), Math.round(coalY - eh * 0.3), Math.max(3, Math.round(ew * 0.5)), 3);
            ctx.globalAlpha = 1;
        }
    }

    // 跳动的暗红 / 暖金炉火舌（多层硬朗火焰轮廓）
    const flameCount = 5;
    const maxFlameH = Math.max(24, (hearthBase - hearthTop) * (0.34 + firePower * 0.28));
    for (let f = 0; f < flameCount; f++) {
        const fu = (f + 0.5) / flameCount;
        const fx = hearthLeft + 10 + fu * (hearthW - 20);
        const edgeWeight = 1 - Math.abs(fu - 0.5) * 1.15;
        const wave = isLowPerf ? 0 : Math.sin(t * (7.2 + f * 1.4) + f * 1.7);
        const sway = isLowPerf ? 0 : Math.cos(t * (5.4 + f * 0.9) + f * 2.1) * 5;
        const fh = Math.max(12, maxFlameH * (0.58 + edgeWeight * 0.42) * (0.86 + wave * 0.16));
        const fw = Math.max(10, hearthW * 0.16);

        // 外焰暗红橙
        ctx.beginPath();
        ctx.moveTo(fx - fw, coalY + 4);
        ctx.quadraticCurveTo(fx - fw * 0.55 + sway * 0.4, coalY - fh * 0.55, fx + sway, coalY - fh);
        ctx.quadraticCurveTo(fx + fw * 0.55 + sway * 0.4, coalY - fh * 0.55, fx + fw, coalY + 4);
        ctx.closePath();
        ctx.fillStyle = isShattered ? '#7f1d1d' : '#c2410c';
        ctx.globalAlpha = isShattered ? 0.42 : 0.78;
        ctx.fill();

        // 中焰暖金
        if (!isShattered) {
            ctx.beginPath();
            ctx.moveTo(fx - fw * 0.58, coalY + 2);
            ctx.quadraticCurveTo(fx - fw * 0.25 + sway * 0.3, coalY - fh * 0.42, fx + sway * 0.7, coalY - fh * 0.72);
            ctx.quadraticCurveTo(fx + fw * 0.25 + sway * 0.3, coalY - fh * 0.42, fx + fw * 0.58, coalY + 2);
            ctx.closePath();
            ctx.fillStyle = '#f59e0b';
            ctx.globalAlpha = 0.85;
            ctx.fill();

            // 炽白金焰芯
            ctx.beginPath();
            ctx.moveTo(fx - fw * 0.28, coalY + 1);
            ctx.lineTo(fx + sway * 0.4, coalY - fh * 0.42);
            ctx.lineTo(fx + fw * 0.28, coalY + 1);
            ctx.closePath();
            ctx.fillStyle = '#fef3c7';
            ctx.globalAlpha = 0.82;
            ctx.fill();
        }
    }
    ctx.globalAlpha = 1;

    // 炉膛铁栅栏横杠
    ctx.fillStyle = '#181c26';
    for (let gx = hearthLeft + 14; gx < hearthRight - 10; gx += 18) {
        ctx.fillRect(gx, coalY - 2, 3, 14);
    }
    ctx.fillRect(hearthLeft, coalY + 2, hearthW, 3);
    ctx.restore();

    // 柔和热浪环境晕染
    const heatRadius = Math.max(90, chamberH * 0.74);
    const heatGlowColor = isShattered
        ? 'rgba(127, 29, 29, 0.20)'
        : (isOverforge
            ? `rgba(239, 199, 90, ${(0.18 + flicker * 0.06).toFixed(3)})`
            : `rgba(251, 146, 60, ${(0.15 + flicker * 0.05).toFixed(3)})`);
    const aura = ctx.createRadialGradient(cx, anvilY - 18, 10, cx, anvilY - 18, heatRadius);
    aura.addColorStop(0, heatGlowColor);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, W, chamberH);

    // 3) 左侧挂架（铁匠夹钳、符文凿刀）+ 摇曳悬挂链灯
    const leftWallX = pillarW + 6;
    const leftSpaceW = Math.max(36, hearthLeft - 14 - leftWallX);
    if (leftSpaceW >= 24) {
        // 3a) 悬挂链灯（自顶部石拱垂落，微光摇曳）
        const lanternAnchorX = Math.round(leftWallX + leftSpaceW * 0.44);
        const lanternAnchorY = 10;
        const chainLen = Math.max(24, Math.min(54, Math.round(chamberH * 0.20)));
        const swayAng = isLowPerf ? 0.02 : Math.sin(t * 1.55) * 0.085;
        ctx.save();
        ctx.translate(lanternAnchorX, lanternAnchorY);
        ctx.rotate(swayAng);
        // 铁链节
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.6;
        for (let cy = 0; cy < chainLen; cy += 6) {
            ctx.strokeRect(-1.5, cy, 3, 5);
        }
        // 灯顶盖与底托
        const ly = chainLen;
        ctx.fillStyle = '#273046';
        ctx.fillRect(-7, ly, 14, 3);
        ctx.fillRect(-5, ly - 3, 10, 3);
        ctx.fillRect(-6, ly + 15, 12, 3);
        // 暖黄灯芯微光晕
        if (!isLowPerf) {
            const lg = ctx.createRadialGradient(0, ly + 9, 2, 0, ly + 9, 32);
            lg.addColorStop(0, `rgba(253, 224, 71, ${(0.30 + flicker * 0.12).toFixed(2)})`);
            lg.addColorStop(0.55, 'rgba(245, 158, 11, 0.10)');
            lg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = lg;
            ctx.fillRect(-32, ly - 22, 64, 64);
        }
        // 灯笼玻璃框
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-4.5, ly + 3, 9, 12);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-2.5, ly + 5, 5, 8);
        ctx.strokeStyle = '#07060c';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-5, ly + 3, 10, 12);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-0.5, ly + 3, 1, 12);
        ctx.restore();

        // 3b) 锻铁工具壁挂架（铁匠夹钳 + 符文凿刀）
        const rackY = Math.round(Math.max(lanternAnchorY + chainLen + 26, chamberH * 0.44));
        if (rackY + 38 < floorY) {
            const rackW = Math.min(62, Math.max(34, leftSpaceW - 4));
            const rackX = Math.round(leftWallX + (leftSpaceW - rackW) * 0.42);
            // 横梁铁架与铆钉
            ctx.fillStyle = '#262e40';
            ctx.fillRect(rackX, rackY, rackW, 5);
            ctx.strokeStyle = '#07060c';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(rackX, rackY, rackW, 5);
            ctx.fillStyle = '#a6823c';
            ctx.fillRect(rackX + 3, rackY + 1, 2, 2);
            ctx.fillRect(rackX + rackW - 5, rackY + 1, 2, 2);

            // 铁匠夹钳（交叉长钳口 + 双钳柄）
            const tongsX = rackX + Math.round(rackW * 0.28);
            const tongsY = rackY + 5;
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(tongsX - 4, tongsY + 2);
            ctx.lineTo(tongsX + 3, tongsY + 11);
            ctx.lineTo(tongsX - 3, tongsY + 32);
            ctx.moveTo(tongsX + 4, tongsY + 2);
            ctx.lineTo(tongsX - 3, tongsY + 11);
            ctx.lineTo(tongsX + 3, tongsY + 32);
            ctx.stroke();
            ctx.fillStyle = '#efc75a';
            ctx.fillRect(tongsX - 1, tongsY + 10, 3, 3);

            // 符文凿刀（黄铜箍柄 + 蓝光棱刃）
            const chiselX = rackX + Math.round(rackW * 0.72);
            const chiselY = rackY + 5;
            ctx.fillStyle = '#6b4423';
            ctx.fillRect(chiselX - 2, chiselY + 2, 4, 12);
            ctx.fillStyle = '#d4a644';
            ctx.fillRect(chiselX - 2.5, chiselY + 13, 5, 3);
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(chiselX - 1.5, chiselY + 16, 3, 12);
            ctx.fillStyle = '#67e8f9';
            ctx.fillRect(chiselX - 1.5, chiselY + 27, 3, 3);
            ctx.strokeStyle = '#07060c';
            ctx.lineWidth = 1;
            ctx.strokeRect(chiselX - 2, chiselY + 2, 4, 28);
        }
    }

    // 4) 右侧石台（待锻碎晶 + 符文石坯）与淬火水槽（微光蓝青淬火液）
    const rightStartX = hearthRight + 14;
    const rightEndX = W - pillarW - 4;
    const rightSpaceW = Math.max(0, rightEndX - rightStartX);
    if (rightSpaceW >= 24) {
        // 4a) 右侧石架（待锻碎晶 + 符文石坯）
        const shelfW = Math.min(68, Math.max(34, rightSpaceW - 4));
        const shelfX = Math.round(rightStartX + (rightSpaceW - shelfW) * 0.55);
        const shelfY = Math.round(chamberH * 0.44);
        if (shelfY + 18 < floorY) {
            // 石台托架与石板
            ctx.fillStyle = '#252d3e';
            ctx.fillRect(shelfX, shelfY, shelfW, 6);
            ctx.fillStyle = '#181e2c';
            ctx.fillRect(shelfX + 5, shelfY + 6, 5, 8);
            ctx.fillRect(shelfX + shelfW - 10, shelfY + 6, 5, 8);
            ctx.strokeStyle = '#07060c';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(shelfX, shelfY, shelfW, 6);

            // 几枚待锻碎晶（紫晶 / 橙晶 / 冰晶）
            const drawCrystal = (bx, by, h, color, hi) => {
                ctx.beginPath();
                ctx.moveTo(bx, by);
                ctx.lineTo(bx - 3.5, by - h * 0.65);
                ctx.lineTo(bx, by - h);
                ctx.lineTo(bx + 3.5, by - h * 0.65);
                ctx.closePath();
                ctx.fillStyle = color;
                ctx.fill();
                ctx.fillStyle = hi;
                ctx.fillRect(bx - 1, by - h * 0.78, 1.5, h * 0.45);
                ctx.strokeStyle = '#07060c';
                ctx.lineWidth = 1;
                ctx.stroke();
            };
            drawCrystal(shelfX + 10, shelfY, 13, '#a768dc', '#f3e8ff');
            drawCrystal(shelfX + 18, shelfY, 10, '#fb923c', '#fef3c7');
            if (shelfW >= 46) {
                drawCrystal(shelfX + 25, shelfY, 8, '#38bdf8', '#e0f2fe');
            }

            // 符文石坯（未雕琢暗石坯 + 微弱金线槽）
            const blankX = shelfX + shelfW - 22;
            ctx.fillStyle = '#202636';
            ctx.fillRect(blankX, shelfY - 14, 10, 14);
            ctx.strokeStyle = '#606b79';
            ctx.lineWidth = 1;
            ctx.strokeRect(blankX + 2, shelfY - 12, 6, 10);
            ctx.fillStyle = '#161b28';
            ctx.fillRect(blankX + 9, shelfY - 11, 9, 11);
            ctx.strokeStyle = '#a6823c';
            ctx.strokeRect(blankX + 11, shelfY - 9, 5, 7);
        }

        // 4b) 右侧石砌淬火水槽（盛装微光蓝青淬火液）
        const troughW = Math.min(72, Math.max(36, rightSpaceW - 2));
        const troughH = Math.min(28, Math.max(18, Math.round(chamberH * 0.11)));
        const troughX = Math.round(rightStartX + (rightSpaceW - troughW) * 0.55);
        const troughY = Math.min(chamberH - troughH - 4, floorY - 6);
        const quenchGlow = isClaimed ? 0.95 : (isOverforge ? 0.75 : 0.55);

        // 淬火水槽外光晕
        if (!isLowPerf) {
            const qg = ctx.createRadialGradient(
                troughX + troughW * 0.5, troughY + 4, 4,
                troughX + troughW * 0.5, troughY + 4, troughW * 0.78
            );
            qg.addColorStop(0, `rgba(56, 189, 248, ${(0.24 * quenchGlow).toFixed(2)})`);
            qg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = qg;
            ctx.fillRect(troughX - 18, troughY - 22, troughW + 36, troughH + 34);
        }

        // 槽内蓝青淬火液面
        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(troughX + 3, troughY + 2, troughW - 6, 8);
        ctx.fillStyle = '#22d3ee';
        ctx.globalAlpha = 0.65 + (isLowPerf ? 0.1 : Math.sin(t * 3.1) * 0.18);
        ctx.fillRect(troughX + 4, troughY + 2, troughW - 8, 4);
        ctx.fillStyle = '#cffafe';
        const rippleShift = isLowPerf ? 0 : Math.sin(t * 2.6) * 4;
        ctx.fillRect(Math.round(troughX + 8 + rippleShift), troughY + 3, Math.max(8, Math.round(troughW * 0.34)), 1.5);
        ctx.globalAlpha = 1;

        // 石槽外壁与锻铁箍带
        ctx.fillStyle = '#1f2636';
        ctx.fillRect(troughX, troughY + 7, troughW, troughH - 7);
        ctx.fillStyle = '#2d364c';
        ctx.fillRect(troughX - 2, troughY + 5, troughW + 4, 4);
        ctx.fillStyle = '#141925';
        ctx.fillRect(troughX + 3, troughY + 12, troughW - 6, 3);
        ctx.strokeStyle = '#07060c';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(troughX, troughY + 5, troughW, troughH - 5);

        // 淬火水面微弱升腾冷雾（低画质跳过）
        if (!isLowPerf) {
            ctx.strokeStyle = 'rgba(165, 243, 252, 0.32)';
            ctx.lineWidth = 1.2;
            for (let s = 0; s < 2; s++) {
                const syPhase = (t * 0.7 + s * 0.5) % 1;
                const sx = troughX + troughW * (0.34 + s * 0.32) + Math.sin(t * 2.5 + s * 3) * 3;
                const sy = troughY - 2 - syPhase * 16;
                ctx.globalAlpha = (1 - syPhase) * 0.55;
                ctx.beginPath();
                ctx.moveTo(sx, sy + 5);
                ctx.quadraticCurveTo(sx + 3, sy + 2, sx - 1, sy - 3);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }
    }

    // 5) 铁砧底座下方地面暗金/奥术微光炼金圆阵（随塑形进度与超锻 T1→T4 逐层点亮）
    const circleY = Math.min(chamberH - 8, anvilY + 24);
    const circleRx = Math.min(116, Math.max(66, W * 0.33));
    const circleRy = Math.max(10, Math.min(22, (chamberH - anvilY) * 0.34));
    const overforgeLv = isOverforge ? (forgeSession.overforgeTier || 0) : (isClaimed ? Math.max(1, forgeSession.overforgeTier || 0) : 0);
    // 计算点亮层级：prepare=0.15~0.3，stage1=0.3~1.0，T0=1，T1=2，T2=3，T3=4，T4/masterwork=5
    const circleLevel = isShattered
        ? -1
        : (phase === 'prepare'
            ? (canIgniteNow ? 0.28 : 0.12)
            : (phase === 'stage1'
                ? 0.32 + stage1Prog * 0.68
                : (phase === 'masterwork' ? 5 : 1 + overforgeLv)));

    const traceEllipse = (ex, ey, rx, ry, start = 0, end = Math.PI * 2) => {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.scale(1, ry / Math.max(1, rx));
        ctx.beginPath();
        ctx.arc(0, 0, rx, start, end);
        ctx.restore();
    };

    ctx.save();
    // 地面圆阵基础刻槽
    traceEllipse(cx, circleY, circleRx, circleRy);
    ctx.strokeStyle = isShattered ? 'rgba(127, 29, 29, 0.55)' : 'rgba(166, 130, 60, 0.26)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    traceEllipse(cx, circleY, circleRx * 0.72, circleRy * 0.72);
    ctx.strokeStyle = isShattered ? 'rgba(127, 29, 29, 0.35)' : 'rgba(166, 130, 60, 0.20)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (circleLevel > 0.15) {
        const pulseA = isLowPerf ? 0.85 : (0.72 + 0.28 * Math.sin(t * (2.8 + circleLevel * 0.8)));
        const primaryStroke = circleLevel >= 3
            ? '#cf9cf2'
            : (circleLevel >= 2 ? '#67e8f9' : '#efc75a');
        const secondaryStroke = circleLevel >= 4 ? '#fde9a6' : '#fb923c';

        // 地面阵光底晕
        if (!isLowPerf) {
            const cg = ctx.createRadialGradient(cx, circleY, 4, cx, circleY, circleRx * 1.05);
            const glowRgba = circleLevel >= 3
                ? `rgba(167, 104, 220, ${(0.18 + Math.min(0.22, (circleLevel - 2) * 0.08)).toFixed(2)})`
                : `rgba(239, 199, 90, ${(0.10 + Math.min(0.22, circleLevel * 0.11)).toFixed(2)})`;
            cg.addColorStop(0, glowRgba);
            cg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = cg;
            ctx.fillRect(cx - circleRx - 8, circleY - circleRy - 10, (circleRx + 8) * 2, (circleRy + 10) * 2);
        }

        // Layer A: 内环进度弧（stage1 按塑形进度扫亮，T0+ 全亮）
        const sweep = circleLevel < 1 ? Math.PI * 2 * Math.max(0.18, stage1Prog) : Math.PI * 2;
        traceEllipse(cx, circleY, circleRx * 0.72, circleRy * 0.72, -Math.PI * 0.5, -Math.PI * 0.5 + sweep);
        ctx.strokeStyle = secondaryStroke;
        ctx.globalAlpha = Math.min(1, (0.35 + circleLevel * 0.22) * pulseA);
        ctx.lineWidth = circleLevel >= 1 ? 2 : 1.6;
        ctx.stroke();

        // Layer B: T0+ 点亮声学共振同心刻环与正交准星（替代六芒星）
        if (circleLevel >= 1) {
            const rot = isLowPerf ? 0 : t * (0.28 + Math.max(0, circleLevel - 1) * 0.14);
            ctx.strokeStyle = primaryStroke;
            ctx.globalAlpha = 0.58 * pulseA;
            ctx.lineWidth = 1.2;
            traceEllipse(cx, circleY, circleRx * 0.56, circleRy * 0.56);
            ctx.stroke();
            const ticks = circleLevel >= 2 ? 4 : 2;
            for (let v = 0; v < ticks; v++) {
                const a = rot + (v * Math.PI * 2) / ticks;
                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(a) * circleRx * 0.42, circleY + Math.sin(a) * circleRy * 0.42);
                ctx.lineTo(cx + Math.cos(a) * circleRx * 0.72, circleY + Math.sin(a) * circleRy * 0.72);
                ctx.stroke();
            }
        }

        // Layer C: T1→T4 逐层点亮外环与环绕符文节点
        if (circleLevel >= 2) {
            traceEllipse(cx, circleY, circleRx, circleRy);
            ctx.strokeStyle = primaryStroke;
            ctx.globalAlpha = 0.76 * pulseA;
            ctx.lineWidth = circleLevel >= 4 ? 2.2 : 1.6;
            ctx.stroke();
        }
        const litNodes = circleLevel >= 5 ? 8 : (circleLevel >= 4 ? 6 : (circleLevel >= 3 ? 6 : (circleLevel >= 2 ? 4 : (circleLevel >= 1 ? 4 : Math.floor(stage1Prog * 4)))));
        const nodeRot = isLowPerf ? 0 : -t * 0.35;
        for (let n = 0; n < litNodes; n++) {
            const a = nodeRot + (n * Math.PI * 2) / Math.max(4, litNodes);
            const nx = cx + Math.cos(a) * circleRx * 0.96;
            const ny = circleY + Math.sin(a) * circleRy * 0.96;
            ctx.globalAlpha = pulseA;
            ctx.fillStyle = (circleLevel >= 4 && n % 2 === 0) ? '#fff3c8' : primaryStroke;
            ctx.fillRect(Math.round(nx - 2), Math.round(ny - 2), 4, 4);
        }
        // T3/T4 顶阶外扩奥术金环
        if (circleLevel >= 4) {
            traceEllipse(cx, circleY, circleRx * 1.12, circleRy * 1.12);
            ctx.strokeStyle = '#fde9a6';
            ctx.globalAlpha = 0.55 * pulseA;
            ctx.lineWidth = 1.2;
            ctx.stroke();
        }
    }
    ctx.restore();

    // 6) 空中缓慢升腾的炉火星点（低画质 perfQualityLevel === 'low' 跳过）
    if (!isLowPerf) {
        if (!Array.isArray(uiState.ambientEmbers)) uiState.ambientEmbers = [];
        const targetEmbers = isShattered ? 4 : (isOverforge ? 20 : 14);
        while (uiState.ambientEmbers.length < targetEmbers) {
            uiState.ambientEmbers.push({
                x: cx + (Math.random() - 0.5) * hearthW * 0.85,
                y: floorY - Math.random() * (floorY - hearthTop),
                vy: 14 + Math.random() * 24,
                driftPhase: Math.random() * Math.PI * 2,
                driftAmp: 5 + Math.random() * 10,
                size: Math.random() < 0.35 ? 2.5 : 1.5,
                life: 0.4 + Math.random() * 0.6,
                gold: Math.random() < 0.45,
            });
        }
        if (uiState.ambientEmbers.length > targetEmbers) {
            uiState.ambientEmbers.length = targetEmbers;
        }
        for (const em of uiState.ambientEmbers) {
            em.y -= em.vy * dt;
            em.driftPhase += dt * 2.2;
            if (em.y < 8) {
                em.x = cx + (Math.random() - 0.5) * hearthW * 0.78;
                em.y = floorY - 6 - Math.random() * 16;
                em.gold = Math.random() < (isOverforge ? 0.7 : 0.45);
            }
            const ex = em.x + Math.sin(em.driftPhase) * em.driftAmp;
            const fadeTop = Math.min(1, Math.max(0, (em.y - 8) / 48));
            ctx.fillStyle = isShattered ? '#ef4444' : (em.gold ? '#fde9a6' : '#fb923c');
            ctx.globalAlpha = fadeTop * (isShattered ? 0.35 : 0.72);
            ctx.fillRect(Math.round(ex), Math.round(em.y), Math.ceil(em.size), Math.ceil(em.size));
        }
        ctx.globalAlpha = 1;
    }

    const shakeX = uiState.anvilShake > 0 ? (Math.random() - 0.5) * 6 * uiState.anvilShake : 0;
    const shakeY = uiState.anvilShake > 0 ? (Math.random() - 0.5) * 4 * uiState.anvilShake : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    if (isStriking || forgeSession.currentRune || forgeSession.claimedOutput) {
        // 压暗炉焰与地面装饰，铁砧留在前景。
        ctx.fillStyle = 'rgba(5, 8, 16, 0.46)';
        ctx.fillRect(-4, -4, W + 8, H + 8);
        ctx.beginPath();
        ctx.arc(cx, pieceCy, outerRadius + 1, 0, 2 * Math.PI);
        ctx.fill();
        ctx.globalAlpha = 0.6;
    }

    // 7) 暗黑炼金黑曜石铁砧本体（硬边倒角阶梯 + 炉火反光边棱 + 古铜铆钉）
    const aw = Math.min(170, W * 0.46);
    // 铁砧底座阴影
    ctx.fillStyle = '#040509';
    ctx.fillRect(cx - aw * 0.50, anvilY + 26, aw, 8);
    // 铁砧脚座
    ctx.fillStyle = '#1b202d';
    ctx.fillRect(cx - aw * 0.43, anvilY + 13, aw * 0.86, 15);
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - aw * 0.43, anvilY + 13, aw * 0.86, 15);
    // 脚座古铜铆钉
    ctx.fillStyle = '#a6823c';
    ctx.fillRect(cx - aw * 0.36, anvilY + 18, 3, 3);
    ctx.fillRect(cx + aw * 0.36 - 3, anvilY + 18, 3, 3);
    // 铁砧腰身（带炉火暖边反光）
    ctx.fillStyle = '#252c3d';
    ctx.fillRect(cx - aw * 0.27, anvilY, aw * 0.54, 15);
    ctx.fillStyle = isShattered ? '#451a1a' : 'rgba(251, 146, 60, 0.24)';
    ctx.fillRect(cx - aw * 0.27, anvilY + 2, 3, 11);
    ctx.fillRect(cx + aw * 0.27 - 3, anvilY + 2, 3, 11);
    // 铁砧顶面（带左右尖角与古铜边线）
    ctx.beginPath();
    ctx.moveTo(cx - aw * 0.54, anvilY - 6);
    ctx.lineTo(cx + aw * 0.52, anvilY - 6);
    ctx.lineTo(cx + aw * 0.62, anvilY + 2);
    ctx.lineTo(cx + aw * 0.36, anvilY + 8);
    ctx.lineTo(cx - aw * 0.36, anvilY + 8);
    ctx.lineTo(cx - aw * 0.48, anvilY + 2);
    ctx.closePath();
    ctx.fillStyle = '#313a4e';
    ctx.fill();
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 铁砧顶面受光高光棱（略映炉火暖金）
    ctx.fillStyle = isShattered ? '#64748b' : '#94a3b8';
    ctx.fillRect(cx - aw * 0.48, anvilY - 5, aw * 0.96, 2);
    if (!isShattered) {
        ctx.fillStyle = 'rgba(253, 233, 166, 0.38)';
        ctx.fillRect(cx - aw * 0.26, anvilY - 5, aw * 0.52, 2);
    }

    ctx.globalAlpha = 1;

    // @section:forge_focus - 铁砧中央锻件与判定环
    if (phase === 'prepare') {
        ctx.fillStyle = 'rgba(9, 12, 20, 0.85)';
        ctx.fillRect(cx - 67, pieceCy - 26, 134, 52);
        ctx.strokeStyle = isFreeReady ? '#d4a644' : (canIgniteNow ? '#efc75a' : '#606b79');
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 67, pieceCy - 26, 134, 52);
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isFreeReady ? '工坊炉火就绪' : (canIgniteNow ? '待点火塑胚' : `需 ${forgePrice} 碎片`), cx, pieceCy);
    } else if (isStriking || forgeSession.currentRune || forgeSession.claimedOutput) {
        const captionY = Math.max(17, pieceCy - outerRadius - 42);
        drawForgeCaption(ctx, W, captionY, forgeSession, uiState);
        if (isStriking) {
            drawForgeRing(ctx, cx, pieceCy, baseRadius, outerRadius, forgeSession);
        }
        drawForgePiece(ctx, cx, pieceCy, baseRadius, forgeSession, uiState, getRuneImg);
    } else if (phase === 'shattered') {
        for (const p of uiState.ashPieces) {
            p.vy += 420 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.vRot * dt;
            p.life = Math.max(0, p.life - dt);
            if (p.life > 0) {
                ctx.save();
                ctx.globalAlpha = Math.min(1, p.life * 1.4);
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
                ctx.restore();
            }
        }
        const bannerW = Math.min(250, W - 28);
        const bannerY = Math.max(22, pieceCy - 18);
        ctx.fillStyle = '#2b0d12';
        ctx.fillRect(cx - bannerW / 2, bannerY, bannerW, 38);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - bannerW / 2, bannerY, bannerW, 38);
        ctx.fillStyle = '#fecaca';
        ctx.font = '900 14px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('锻毁 · 化为冷灰', cx, bannerY + 19);
    }

    // 终锤即使进入成型、封炉或碎裂态，也要走完落锤和回弹。
    if (isStriking || phase === 'prepare' || uiState.hammerSwing > 0) {
        const idle = isLowPerf || uiState.hammerSwing > 0 ? 0 : Math.sin(t * 4) * 0.045;
        drawForgeHammer(ctx, cx, pieceCy, outerRadius, uiState, idle);
    }

    // 10) 锤击火星、冲击波与飘字反馈
    for (let i = uiState.shockwaves.length - 1; i >= 0; i--) {
        const sw = uiState.shockwaves[i];
        // 冲击波在防连击锁内消散，不与下一拍的判定环混淆。
        sw.life -= dt * 5;
        if (sw.life <= 0) { uiState.shockwaves.splice(i, 1); continue; }
        const r = sw.r + (sw.maxR - sw.r) * (1 - sw.life);
        ctx.save();
        ctx.globalAlpha = sw.life;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
    for (let i = uiState.particles.length - 1; i >= 0; i--) {
        const p = uiState.particles[i];
        p.life -= dt;
        if (p.life <= 0) { uiState.particles.splice(i, 1); continue; }
        p.vy += 460 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.ceil(p.size), Math.ceil(p.size));
        ctx.restore();
    }
    for (let i = uiState.floatTexts.length - 1; i >= 0; i--) {
        const ft = uiState.floatTexts[i];
        ft.life -= dt;
        if (ft.life <= 0) { uiState.floatTexts.splice(i, 1); continue; }
        const prog = 1 - ft.life / ft.maxLife;
        ctx.save();
        ctx.globalAlpha = ft.life < 0.25 ? ft.life / 0.25 : 1;
        ctx.font = '900 16px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#07060c';
        ctx.strokeText(ft.text, ft.x, ft.y - prog * 22);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y - prog * 22);
        ctx.restore();
    }

    ctx.restore(); // end shake

    if (uiState.flashAlpha > 0.01) {
        ctx.fillStyle = uiState.flashColor;
        ctx.globalAlpha = uiState.flashAlpha * 0.32;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
    }
}

// Borrow the live grid (including its bindings) rather than cloning a second
// launcher or closing a paid forge. The PC sidebar normally owns this node.
export function resumeRuneAnvilForge(game) {
    const session = activeAnvilSessions.get(game);
    if (!session?.restoreGrid) return false;
    session.restoreGrid();
    return true;
}

function configureAnvilGrid(game, session, trigger) {
    const panel = document.getElementById('phase-rune-launcher');
    if (!panel || session.restoreGrid || !game.ui_openRuneLauncher) return;
    const marker = document.createComment('rune-launcher');
    const attributes = ['role', 'aria-modal', 'aria-hidden'].map(key => [key, panel.getAttribute(key)]);
    const onKey = event => {
        if (event.key === 'Tab') game._ui_trapDialogFocus?.(panel, event);
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        const picker = document.getElementById('rune-picker-overlay');
        if (picker && !picker.classList.contains('hidden')) game.ui_closeRunePicker();
        else game.ui_closeRuneLauncher();
    };
    session.restoreGrid = () => {
        session.restoreGrid = null;
        panel.removeEventListener('keydown', onKey, true);
        panel.classList.remove('is-anvil-config');
        marker.replaceWith(panel);
        for (const [key, value] of attributes) {
            if (value === null) panel.removeAttribute(key);
            else panel.setAttribute(key, value);
        }
        session.root.style.removeProperty('display');
        session.lastTs = performance.now();
        trigger.focus({ preventScroll: true });
    };
    panel.before(marker);
    document.body.appendChild(panel);
    session.root.style.setProperty('display', 'none', 'important');
    panel.classList.add('is-anvil-config');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-hidden', 'false');
    panel.addEventListener('keydown', onKey, true);
    try {
        game.ui_openRuneLauncher({ fromAnvil: true });
    } catch (error) {
        session.restoreGrid();
        throw error;
    }
}

export function closeRuneAnvilForge(game) {
    const ctx = activeAnvilSessions.get(game);
    if (!ctx) return false;
    ctx.restoreGrid?.();
    activeAnvilSessions.delete(game);
    if (ctx.rafId) cancelAnimationFrame(ctx.rafId);
    if (ctx.onKeyDown && typeof window !== 'undefined') {
        window.removeEventListener('keydown', ctx.onKeyDown);
    }
    ctx.root?.remove?.();
    if (ctx.pauseToken != null && typeof game?.sys_releasePauseLease === 'function') {
        game.sys_releasePauseLease(ctx.pauseToken);
    }
    return true;
}

export function renderAnvilOverforgeRisk(forgeSession) {
    if (forgeSession.phase !== 'stage2') return '';
    return forgeSession.requiresOverforgeConfirmation
        ? '<span class="raf-btn-sub" data-raf-stage2-warn>零容错 · 脱靶即碎裂，成品全毁</span>'
        : '<span class="raf-btn-sub">命中升阶或同阶重塑 · 脱靶碎裂</span>';
}

function renderForgeOdds(game) {
    const rows = formatDisclosedOddsRows(game);
    const { relicModifiers } = getUnifiedPoolOdds(game);
    const changes = rows.filter(row => row.bonusText).map(row => row.label + row.bonusText);
    const affinities = relicModifiers.filter(mod => mod.attr && RUNE_ELEMENTS.includes(mod.attr));
    if (affinities.length) changes.push(`属性亲和 ×${affinities.length}`);
    const summary = changes.length ? '遗物 ' + changes.join(' / ') : '无遗物加成';
    return `<div class="raf-odds" aria-label="概率公示">
        <div><strong>概率公示 · 初铸</strong><span>同轮翻倍 · 最高 ${RUNE_FORGE_PRICE_CAP} 碎片</span></div>
        <div class="raf-chances">${rows.map(row => `<span>${row.label} <b>${row.pctText}</b></span>`).join('')}</div>
        <div class="raf-modifiers">${summary}</div>
    </div>`;
}

function canRerollRune(session) {
    if (session.isOnboardingGift) return false;
    return session.canClaim && !!session.currentRune && ['forged_ready', 'finalized', 'masterwork'].includes(session.phase);
}

export function rerollForgedRune(game, session, rng = Math.random) {
    if (!canRerollRune(session)) return false;
    const n = session.paidRerolls || 0;
    const count = getRuneForgeCount(game);
    const price = getRuneForgePrice(count);
    if (!(game.runFragments >= price)) return false;
    const currentRune = rollRuneReplacement(game, session.currentRune, rng);
    if (!currentRune) return false;
    const offer = { round: game.round, forgesThisRound: count + 1, phase: session.phase, currentRune, paidRerolls: n + 1,
        fuelPaid: session.fuelPaid, fuelCost: session.fuelCost, usedFreeWorkshopFuel: session.usedFreeWorkshopFuel,
        overforgeTier: session.overforgeTier, totalStrikes: session.totalStrikes, catalysts: session.catalysts.slice() };
    if (!commitFragmentSpend(game, price, { _paidRuneOffer: offer, ammoVault: game.ammoVault || [] })) return false;
    session.currentRune = currentRune;
    session.paidRerolls = n + 1;
    game.ui_updateRunFragments?.({ delta: -price });
    return true;
}

/**
 * 打开暗黑炼金「锻铁精准锤击」符文打造台（#rune-anvil-forge-overlay, L4 z-index: 3350）
 *
 * @param {object} game - Game 实例
 * @param {object} [options] - { onComplete?, onCancel?, workshopMode?, freeWorkshopFuel?, grantSupply?: { fragments?: number, catalyst?: string } }
 */
export function openRuneAnvilForge(game, options = {}) {
    if (!game || typeof document === 'undefined') return false;
    if (activeAnvilSessions.has(game)) {
        resumeRuneAnvilForge(game);
        return true;
    }

    const isWorkshopMode = options.workshopMode === true;
    const campaign = (game.campaignMode || game.saveData?.campaignMode) === 'campaign_100f';
    const location = getCampaignWorkshopLocation(game, options);
    if (location?.access.rune_forge.locked) return false;
    ensureAnvilStyles();

    // 1) 进入铁砧前立即追平在途碎晶，保证碎片余额 100% 精准
    if (typeof game.flushPendingShardDrops === 'function') {
        game.flushPendingShardDrops();
    }

    // 兼容旧补贴券入参（仅显式传入 grantSupply 时生效；工坊默认走 freeWorkshopFuel 零碎片直燃，取消不赠碎片）
    if (options.grantSupply && !reservesOnboardingFuel(game)) {
        const bonusFrags = Math.max(0, Math.floor(Number(options.grantSupply.fragments) || 0));
        if (bonusFrags > 0) {
            game.runFragments = Math.max(0, Math.floor(Number(game.runFragments) || 0)) + bonusFrags;
            game._displayedRunFragments = game.runFragments;
            game.ui_updateRunFragments?.({ pulse: true, delta: bonusFrags });
        }
        if (options.grantSupply.catalyst) {
            if (!game.elementalCatalysts || typeof game.elementalCatalysts !== 'object') {
                game.elementalCatalysts = {};
            }
            const ck = String(options.grantSupply.catalyst);
            game.elementalCatalysts[ck] = (Number(game.elementalCatalysts[ck]) || 0) + 1;
        }
    }

    const pauseToken = typeof game.sys_acquirePauseLease === 'function'
        ? game.sys_acquirePauseLease('rune_anvil_forge')
        : null;

    const root = document.createElement('div');
    root.id = 'rune-anvil-forge-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', isWorkshopMode ? '炼金工坊 · 符文锻铁台' : '炼金符文铁砧');
    audio.startWorkshopAmbience?.('anvil');
    if (isWorkshopMode) root.dataset.workshopMode = 'true';

    // G3 全套指针与滚轮止泡护盾
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel'].forEach((evt) => {
        root.addEventListener(evt, stopLeak, { passive: true });
    });

    const isPC = document.body.classList.contains('pc-mode');

    root.innerHTML = `
        <div class="raf-shell">
            <div class="raf-topbar">
                <button type="button" class="raf-icon-btn" data-raf="close" aria-label="返回">←</button>
                <div class="raf-title">${isWorkshopMode ? '工坊 · 符文锻铁台' : '炼金符文铁砧'}</div>
                <div class="raf-top-right">
                    <div class="raf-frag-pill" title="局内碎片余额">
                        <span aria-hidden="true">碎片</span>
                        <span id="rune-anvil-frag-balance">${Math.max(0, Math.floor(Number(game.runFragments) || 0))}</span>
                    </div>
                    <button type="button" class="raf-configure" data-raf="configure">配置法阵</button>
                    <button type="button" class="raf-icon-btn" data-raf="codex" aria-label="查看符文铁砧图鉴" title="真理之书">书</button>
                </div>
            </div>
            ${renderForgeOdds(game)}
            <div class="raf-body">
                <div class="raf-main-col">
                    ${isPC ? '' : '<div class="raf-formula-bar" data-raf="formula"></div>'}
                    ${isPC ? '' : '<div class="raf-strip" data-raf="strip"></div>'}
                    <div class="raf-canvas-wrap" data-raf="stage">
                        <canvas id="rune-anvil-canvas"></canvas>
                    </div>
                    <div class="raf-strike-status" data-raf="tiers" aria-live="polite"></div>
                    <button type="button" class="forge-spend" data-raf="reroll" hidden></button>
                    <div class="raf-footer" data-raf="footer">
                        <button type="button" class="raf-btn-strike" data-raf="strike"></button>
                        <button type="button" class="raf-btn-claim" data-raf="claim" hidden></button>
                    </div>
                </div>
                ${isPC ? '<div class="raf-side-col"><div class="raf-formula-bar" data-raf="formula"></div><div class="raf-strip" data-raf="strip"></div></div>' : ''}
            </div>
        </div>
    `;

    document.body.appendChild(root);

    const els = {
        close: root.querySelector('[data-raf="close"]'),
        codex: root.querySelector('[data-raf="codex"]'),
        balance: root.querySelector('#rune-anvil-frag-balance'),
        formula: root.querySelector('[data-raf="formula"]'),
        stage: root.querySelector('[data-raf="stage"]'),
        canvas: root.querySelector('#rune-anvil-canvas'),
        tiers: root.querySelector('[data-raf="tiers"]'),
        strip: root.querySelector('[data-raf="strip"]'),
        footer: root.querySelector('[data-raf="footer"]'),
        reroll: root.querySelector('[data-raf="reroll"]'),
        strike: root.querySelector('[data-raf="strike"]'),
        claim: root.querySelector('[data-raf="claim"]'),
    };

    const forgeSession = createRuneForgeSession({ maxCatalysts: RUNE_FORGE_MAX_CATALYSTS, game });
    const savedOffer = game._paidRuneOffer;
    const savedDef = RUNE_DB.find(def => def.id === savedOffer?.currentRune?.id);
    if (savedOffer?.round === game.round && savedDef && savedDef.rarity === savedOffer.currentRune.rarity) {
        Object.assign(forgeSession, structuredClone(savedOffer), { canClaim: true });
    }
    // 待消耗记录（在点击点燃锻炉时才真实扣除，准备期可随意放入/卸下无损）
    const stagedItems = []; // { source: 'bead'|'vault', key?: string, vaultIdx?: number, elements: string[] }
    const runeImgCache = new Map();

    const uiState = {
        game,
        root,
        pauseToken,
        rafId: null,
        lastTs: 0,
        lockUntilMs: 0,
        hammerSwing: 0,      // 0..1 本次挥锤力度
        hammerAge: 0,
        anvilShake: 0,       // 0..1 铁砧受击震动
        flashAlpha: 0,
        flashColor: '#fde9a6',
        shatterTimer: 0,
        particles: [],
        ashPieces: [],
        shockwaves: [],
        floatTexts: [],
        ambientEmbers: [],
        didCompleteAnyForge: false,
        committedWork: false,
        armedCatalystSource: null,
        workshopMode: isWorkshopMode,
        freeFuelAvailable: !reservesOnboardingFuel(game) && options.freeWorkshopFuel === true
            && getRuneForgeCount(game) === 0 && (!campaign || Boolean(location?.access.rune_forge.freeWorkshopFuel)),
        onKeyDown: null,
        abandonConfirmUntil: 0,
    };

    const refundArmedCatalyst = () => {
        const src = uiState.armedCatalystSource;
        uiState.armedCatalystSource = null;
        forgeSession.nextStrikeCatalyst = null;
        if (!src) return;
        if (src.source === 'bead' && src.key) {
            if (!game.elementalCatalysts || typeof game.elementalCatalysts !== 'object') {
                game.elementalCatalysts = {};
            }
            game.elementalCatalysts[src.key] = (Number(game.elementalCatalysts[src.key]) || 0) + 1;
        } else if (src.source === 'vault' && src.recipe) {
            const vault = ensureAmmoVault(game);
            vault.push(src.recipe);
        }
    };

    const hasFreeFuelNow = () => Boolean(
        uiState.freeFuelAvailable
        && !forgeSession.usedFreeWorkshopFuel
        && forgeSession.phase === 'prepare'
    );

    activeAnvilSessions.set(game, uiState);

    const getRuneImg = (runeId) => {
        if (!runeId) return null;
        if (runeImgCache.has(runeId)) return runeImgCache.get(runeId);
        const src = getRuneIconSrc(runeId);
        if (!src || typeof Image === 'undefined') {
            runeImgCache.set(runeId, null);
            return null;
        }
        const img = new Image();
        img.src = src;
        runeImgCache.set(runeId, img);
        return img;
    };

    const rebuildStagedCatalysts = () => {
        const flat = [];
        for (const item of stagedItems) {
            for (const el of item.elements) {
                if (flat.length < forgeSession.maxCatalysts) flat.push(el);
            }
        }
        setSessionCatalysts(forgeSession, flat);
    };

    const consumeStagedCatalysts = () => {
        // 先收集待删 vault 索引（降序删防偏移）
        const vault = ensureAmmoVault(game);
        const vaultIndices = stagedItems
            .filter((it) => it.source === 'vault' && Number.isInteger(it.vaultIdx))
            .map((it) => it.vaultIdx)
            .sort((a, b) => b - a);
        for (const vIdx of vaultIndices) {
            if (vIdx >= 0 && vIdx < vault.length) vault.splice(vIdx, 1);
        }
        for (const it of stagedItems) {
            if (it.source === 'bead' && it.key && game.elementalCatalysts) {
                const cur = Math.max(0, Math.floor(Number(game.elementalCatalysts[it.key]) || 0));
                game.elementalCatalysts[it.key] = Math.max(0, cur - 1);
            }
        }
        stagedItems.length = 0;
    };

    // @perf-impact: 使用各档火星预算限制叠加爆发，判定和锤击时序不随画质改变。
    const spawnAnvilSparks = (cx, cy, color, count = 16, power = 180) => {
        const budget = CONFIG.performance[game.perfQualityLevel] || CONFIG.performance.high;
        const available = budget.emberLimit - uiState.particles.length;
        const burst = Math.min(available, Math.ceil(count * budget.emberLimit / CONFIG.performance.high.emberLimit));
        for (let i = 0; i < burst; i++) {
            const ang = -Math.PI + Math.random() * Math.PI * 1.15 - 0.08;
            const spd = power * (0.35 + Math.random() * 0.85);
            uiState.particles.push({
                x: cx + (Math.random() - 0.5) * 18,
                y: cy + (Math.random() - 0.5) * 10,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 40,
                life: 0.45 + Math.random() * 0.35,
                maxLife: 0.8,
                size: 2 + Math.random() * 2.5,
                color,
            });
        }
    };

    const spawnShatterAsh = (cx, cy) => {
        uiState.ashPieces = [];
        for (let i = 0; i < 24; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 60 + Math.random() * 190;
            uiState.ashPieces.push({
                x: cx + (Math.random() - 0.5) * 28,
                y: cy + (Math.random() - 0.5) * 24,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 65,
                size: 3 + Math.random() * 5,
                rot: Math.random() * Math.PI,
                vRot: (Math.random() - 0.5) * 10,
                color: i % 3 === 0 ? '#7f1d1d' : (i % 2 === 0 ? '#64748b' : '#334155'),
                life: 0.75 + Math.random() * 0.45,
            });
        }
    };

    const pushFloat = (x, y, text, color = '#fef3c7') => {
        uiState.floatTexts.push({ x, y, text, color, life: 0.95, maxLife: 0.95 });
    };

    const odds = root.querySelector('.raf-odds');
    const renderDom = () => {
        const gift = onboardingGiftRune(game);
        uiState.gift = gift;
        if (odds) odds.style.display = gift ? 'none' : '';
        const frags = Math.max(0, Math.floor(Number(game.runFragments) || 0));
        if (els.balance) els.balance.textContent = String(frags);
        const forgePrice = getRuneForgePrice(getRuneForgeCount(game));
        els.reroll.hidden = !canRerollRune(forgeSession);
        els.reroll.disabled = frags < forgePrice;
        els.reroll.textContent = `同稀有度重掷 · ${forgePrice} 碎片`;

        const isStriking = forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2';
        const isForging = isStriking || forgeSession.phase === 'forged_ready';
        const pool = isStriking ? readAvailableCatalystPool(game) : null;
        if (els.close) {
            els.close.textContent = isForging ? '弃' : '←';
            els.close.title = isForging ? '锻打进行中（再点一次确认弃胚离炉）' : '返回';
        }

        // 1) 燃料 + 催化槽 / 锻中下锤投珠投入槽
        const bias = forgeSession.bias || computeElementBiasWeights(forgeSession.catalysts);
        const hasEnoughFuel = frags >= forgePrice;
        const freeFuelNow = hasFreeFuelNow();
        const canIgniteNow = !!gift || freeFuelNow || hasEnoughFuel;
        const maxStrikes = Math.max(1, Number(forgeSession.maxStrikes) || RUNE_FORGE_MAX_STRIKES);
        const totalStrikes = Math.max(0, Number(forgeSession.totalStrikes) || 0);

        if (gift) {
            els.formula.textContent = `卡斯帕赠礼 · ${gift.name} · 免付碎片`;
        } else if (forgeSession.phase === 'prepare') {
            const slotsHtml = [];
            for (let i = 0; i < forgeSession.maxCatalysts; i++) {
                const elKey = forgeSession.catalysts[i];
                if (elKey) {
                    const meta = getElementDisplayMeta(elKey);
                    const col = ELEMENT_COLORS[elKey] || '#e8cf8e';
                    slotsHtml.push(
                        `<button type="button" class="raf-cat-slot is-filled" data-raf-rm-cat="${i}" style="border-color:${col};" title="${meta.name}催化（点击卸下）">${meta.name[0]}</button>`
                    );
                } else {
                    slotsHtml.push(
                        `<button type="button" class="raf-cat-slot" disabled aria-label="空催化槽">＋</button>`
                    );
                }
            }

            const weights = forgeSession.poolOdds.attrWeights;
            const sortedBiases = RUNE_ELEMENTS.map(e => ({ e, weight: bias.weights[e] * weights[e] }))
                .sort((a, b) => b.weight - a.weight);
            const total = sortedBiases.reduce((sum, item) => sum + item.weight, 0);
            const topBiased = sortedBiases.filter(item => item.weight > sortedBiases.at(-1).weight).slice(0, 2)
                .map(item => ({ ...item, prob: item.weight / total }));
            let biasRowsHtml = '';
            if (topBiased.length === 0) {
                biasRowsHtml = `
                    <div class="raf-bias-row">
                        <span style="color:#fde9a6;">✦ 同档等权</span>
                        <div class="raf-bias-track"><div class="raf-bias-fill" style="width:100%;background:#606b79;"></div></div>
                        <span>均等</span>
                    </div>
                `;
            } else {
                biasRowsHtml = topBiased.map((item) => {
                    const barWidth = Math.round(item.prob * 100);
                    const tierLabel = item.prob >= 0.45 ? '极高' : (item.prob >= 0.30 ? '高' : (item.prob >= 0.18 ? '中' : '微'));
                    const meta = getElementDisplayMeta(item.e);
                    const col = ELEMENT_COLORS[item.e] || '#efc75a';
                    return `
                        <div class="raf-bias-row">
                            <span style="color:${col};white-space:nowrap;">${meta.name}${tierLabel}</span>
                            <div class="raf-bias-track"><div class="raf-bias-fill" style="width:${Math.min(100, barWidth)}%;background:${col};"></div></div>
                        </div>
                    `;
                }).join('');
                biasRowsHtml += `
                    <div class="raf-bias-row" style="font-size:10px;color:#cbd5e1;">
                        <span>✦余微弱</span>
                        ${bias.startProgressBonus > 0 ? `<span style="color:#a7f3d0;">· 起温+${bias.startProgressBonus}</span>` : ''}
                    </div>
                `;
            }

            const fuelChipClass = freeFuelNow ? 'is-free' : (!hasEnoughFuel ? 'is-lack' : '');
            const fuelTopText = freeFuelNow ? '赠炉火' : `${forgePrice} 碎片`;
            const fuelSubText = freeFuelNow ? '免付' : (hasEnoughFuel ? '就绪' : '不足');

            els.formula.innerHTML = `
                <div class="raf-slots-group">
                    <div class="raf-fuel-chip ${fuelChipClass}">
                        <span>${fuelTopText}</span>
                        <span style="font-size:12px;">${fuelSubText}</span>
                    </div>
                    ${slotsHtml.join('')}
                </div>
                <div class="raf-bias-box">${biasRowsHtml}</div>
            `;

            els.formula.querySelectorAll('[data-raf-rm-cat]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.dataset.rafRmCat);
                    let cursor = 0;
                    for (let si = 0; si < stagedItems.length; si++) {
                        const len = stagedItems[si].elements.length;
                        if (idx >= cursor && idx < cursor + len) {
                            stagedItems.splice(si, 1);
                            break;
                        }
                        cursor += len;
                    }
                    rebuildStagedCatalysts();
                    audio.playUiClick('tap');
                    renderDom();
                });
            });
        } else if (!isStriking) {
            uiState.nextTarget = getNextTierPreviewChips(forgeSession)[1];
            els.formula.innerHTML = `<span class="raf-pool-chip">${totalStrikes}/${maxStrikes}</span>`;
        } else {
            const nextCat = forgeSession.nextStrikeCatalyst;
            const armedIcon = nextCat?.primaryElement ? (getElementDisplayMeta(nextCat.primaryElement).name) : '催化';
            const hasMaterials = pool.beads.length > 0 || pool.vaultItems.length > 0;
            const armedSlotHtml = nextCat
                ? `<div class="raf-armed-cat is-armed" data-raf="armed-catalyst">
                        <span>下锤已投 [${nextCat.grade}级 ${armedIcon}]</span>
                        <button type="button" class="raf-armed-unload" data-raf="unload-cat" title="取回催化珠">✕ 卸下</button>
                   </div>`
                : `<div class="raf-armed-cat" data-raf="armed-catalyst">
                        <span>＋ 可选催化 · 下锤生效</span>
                   </div>`;
            const previewChips = getNextTierPreviewChips(forgeSession);
            uiState.nextTarget = previewChips[1];
            const resChip = previewChips[0] || { label: '微弱共鸣', rarity: 'common' };
            const resTok = RUNE_RARITY_FRAME_TOKENS[resChip.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
            els.formula.innerHTML = `
                ${nextCat || hasMaterials ? armedSlotHtml : ''}
                <div class="raf-slots-group">
                    <span class="raf-pool-chip" style="border-color:${resTok.border};color:${resTok.text};">${resChip.label}</span>
                    <span class="raf-pool-chip" style="border-color:#c49a45;color:#fef3c7;">${totalStrikes}/${maxStrikes}</span>
                </div>
            `;
            els.formula.querySelector('[data-raf="unload-cat"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                refundArmedCatalyst();
                audio.playUiClick('tap');
                renderDom();
            });
        }

        // 六锤记录只占一行，完整结果随锤次点保留在悬停和读屏说明中。
        const phaseLabel = {
            prepare: '待起炉',
            stage1: '原胚塑形',
            forged_ready: '已成形',
            stage2: '警戒 · 脱靶碎裂',
            finalized: gift ? '赠礼已成形' : '锤次已尽',
            masterwork: '神匠绝品',
            claimed: '已收锤',
            shattered: '已碎裂',
        }[forgeSession.phase];
        const slots = [];
        for (let k = 1; k <= maxStrikes; k++) {
            const rec = forgeSession.strikeRecords[k - 1];
            let state = '';
            let detail = '未使用';
            let style = '';
            if (rec?.hit) {
                const tok = RUNE_RARITY_FRAME_TOKENS[rec.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
                const lv = rec.level;
                style = `background:${tok.pipFill};border-color:${tok.border}`;
                detail = `${rec.runeName} T${rec.tier} · ${lv}级`;
            } else if (rec) {
                state = 'is-miss';
                detail = rec.outcome === 'shattered' ? '碎裂' : '冷却';
            } else if (isForging && k === totalStrikes + 1) {
                state = 'is-next';
                detail = '下一锤';
            }
            const label = `第${k}锤 · ${detail}`;
            slots.push(`<span class="raf-strike-dot ${state}" data-strike-slot="${k}" style="${style}" role="img" aria-label="${label}" title="${label}"></span>`);
        }
        els.tiers.classList.toggle('is-danger', forgeSession.phase === 'stage2');
        els.tiers.innerHTML = `<span>${phaseLabel}</span>${slots.join('')}`;
        uiState.runewordHint = '';
        if (forgeSession.currentRune && forgeSession.phase !== 'stage2' && forgeSession.phase !== 'forged_ready') {
            const [match] = getPotentialNewRunewords(game, forgeSession.currentRune);
            if (match) uiState.runewordHint = `可激活 ${match.name}`;
        }

        // 3) 催化材料和收锤结果
        if (gift) {
            if (forgeSession.phase === 'shattered') els.strip.textContent = '炉火未熄，可免费再试';
            else if (forgeSession.canClaim) els.strip.textContent = `${gift.name}已成形，收锤后入库`;
            else els.strip.textContent = `命中即成符，普通锻造仍为 ${forgePrice} 碎片`;
        } else if (forgeSession.phase === 'prepare') {
            const { beads, vaultItems } = readAvailableCatalystPool(game);
            const usedBeadCounts = {};
            const usedVaultSet = new Set();
            for (const it of stagedItems) {
                if (it.source === 'bead') usedBeadCounts[it.key] = (usedBeadCounts[it.key] || 0) + 1;
                if (it.source === 'vault') usedVaultSet.add(it.vaultIdx);
            }
            const remainingSlots = forgeSession.maxCatalysts - forgeSession.catalysts.length;

            const beadBtns = beads.map(({ key, count }) => {
                const avail = Math.max(0, count - (usedBeadCounts[key] || 0));
                const meta = getElementDisplayMeta(key);
                const col = ELEMENT_COLORS[key] || '#e2e8f0';
                return `<button type="button" class="raf-mat-btn" data-raf-add-bead="${key}" ${avail <= 0 || remainingSlots <= 0 ? 'disabled' : ''} style="border-color:${col};"><span></span><span>${meta.name}</span><span>×${avail}</span></button>`;
            }).join('');

            const vaultBtns = vaultItems
                .filter((vi) => !usedVaultSet.has(vi.vaultIdx))
                .slice(0, 6)
                .map((vi) => {
                    const icons = vi.catalysts.map((k) => getElementDisplayMeta(k).name[0]).join('');
                    return `<button type="button" class="raf-mat-btn" data-raf-add-vault="${vi.vaultIdx}" ${remainingSlots <= 0 ? 'disabled' : ''} title="拆解闲置备弹为元素催化珠"><span>拆弹</span><span>${icons}</span></button>`;
                }).join('');

            if (beadBtns || vaultBtns) {
                els.strip.innerHTML = `${beadBtns}${vaultBtns}`;
            } else if (freeFuelNow) {
                els.strip.innerHTML = `<span style="font-size:11px;font-weight:700;color:#a7f3d0;">工坊赠 1 次免费炉火 · 本轮下一炉 ${getRuneForgePrice(1)} 碎片</span>`;
            } else {
                els.strip.innerHTML = `<span style="font-size:11px;font-weight:700;color:#cbd5e1;">无催化珠 · 投入 ${forgePrice} 碎片即可起炉</span>`;
            }

            els.strip.querySelectorAll('[data-raf-add-bead]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    if (forgeSession.catalysts.length >= forgeSession.maxCatalysts) return;
                    const key = btn.dataset.rafAddBead;
                    stagedItems.push({ source: 'bead', key, elements: [key] });
                    rebuildStagedCatalysts();
                    audio.playUiClick('select');
                    renderDom();
                });
            });
            els.strip.querySelectorAll('[data-raf-add-vault]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const remain = forgeSession.maxCatalysts - forgeSession.catalysts.length;
                    if (remain <= 0) return;
                    const vIdx = Number(btn.dataset.rafAddVault);
                    const vault = ensureAmmoVault(game);
                    const rec = vault[vIdx];
                    if (!rec || rec._refine || rec.refinedForm) return;
                    const cats = extractCatalystsFromRecipe(rec, remain);
                    if (cats.length === 0) return;
                    stagedItems.push({ source: 'vault', vaultIdx: vIdx, elements: cats });
                    rebuildStagedCatalysts();
                    audio.playUiClick('select');
                    renderDom();
                });
            });
        } else if (isStriking) {
            const { beads, vaultItems } = pool;

            const feedVaultBtns = vaultItems.slice(0, 5).map((vi) => {
                const power = evaluateCatalystMarblePower(vi.recipe);
                const icons = vi.catalysts.map((k) => getElementDisplayMeta(k).name[0]).join('');
                return `<button type="button" class="raf-mat-btn" data-raf-feed-vault="${vi.vaultIdx}" title="投入备弹催化下一锤（击锤后消耗）" style="border-color:#efc75a;"><span>[${power.grade}级]</span><span>${icons}</span></button>`;
            }).join('');

            const feedBeadBtns = beads.slice(0, 6).map(({ key, count }) => {
                const meta = getElementDisplayMeta(key);
                const col = ELEMENT_COLORS[key] || '#e2e8f0';
                const power = evaluateCatalystMarblePower({ element: key, count: 1 });
                return `<button type="button" class="raf-mat-btn" data-raf-feed-bead="${key}" title="投入${meta.name}催化珠（下一锤生效）" style="border-color:${col};"><span>[${power.grade}]</span><span>${meta.name}</span><span>×${count}</span></button>`;
            }).join('');

            els.strip.innerHTML = feedVaultBtns + feedBeadBtns;

            els.strip.querySelectorAll('[data-raf-feed-vault]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const vIdx = Number(btn.dataset.rafFeedVault);
                    const vault = ensureAmmoVault(game);
                    const rec = vault[vIdx];
                    if (!rec || rec._refine || rec.refinedForm) return;
                    if (uiState.armedCatalystSource) refundArmedCatalyst();
                    const res = feedForgeCatalystMarble(forgeSession, rec);
                    if (!res.ok) return;
                    vault.splice(vIdx, 1);
                    uiState.armedCatalystSource = { source: 'vault', recipe: rec };
                    audio.playUiClick('select');
                    const W = els.canvas.clientWidth || 340;
                    const H = els.canvas.clientHeight || 220;
                    spawnAnvilSparks(W * 0.5, H * 0.45, '#efc75a', 12, 130);
                    showToast(`已投入 [${res.catalyst.grade}级] 弹珠，下一锤命中生效`);
                    renderDom();
                });
            });

            els.strip.querySelectorAll('[data-raf-feed-bead]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const key = btn.dataset.rafFeedBead;
                    const cur = Math.max(0, Math.floor(Number(game.elementalCatalysts?.[key]) || 0));
                    if (cur <= 0) return;
                    if (uiState.armedCatalystSource) refundArmedCatalyst();
                    const res = feedForgeCatalystMarble(forgeSession, { element: key, count: 1 });
                    if (!res.ok) return;
                    game.elementalCatalysts[key] = cur - 1;
                    uiState.armedCatalystSource = { source: 'bead', key };
                    audio.playUiClick('select');
                    const meta = getElementDisplayMeta(key);
                    const W = els.canvas.clientWidth || 340;
                    const H = els.canvas.clientHeight || 220;
                    spawnAnvilSparks(W * 0.5, H * 0.45, ELEMENT_COLORS[key] || '#efc75a', 12, 130);
                    showToast(`已投入 [${res.catalyst.grade}级 ${meta.name}] 催化，下一锤命中生效`);
                    renderDom();
                });
            });
        } else if (forgeSession.phase === 'forged_ready') {
            els.strip.textContent = '符文已成形，可安全取出。';
        } else if (forgeSession.phase === 'finalized') {
            const r = forgeSession.currentRune;
            const tok = RUNE_RARITY_FRAME_TOKENS[r?.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
            els.strip.innerHTML = `<span style="font-size:11.5px;font-weight:900;color:${tok.text};">6/6 锤次已尽 · 当前成品：${r?.name || '符文'}（${r?.level || 1}级）</span>`;
        } else if (forgeSession.phase === 'shattered') {
            const loss = forgeSession.shatteredLoss || { fragments: forgeSession.fuelCost, catalysts: [] };
            const lostCats = (loss.catalysts || []).map((k) => getElementDisplayMeta(k).name[0]).join('');
            const fuelLossLabel = forgeSession.freeWorkshopFuelActive ? '工坊赠火' : `碎片 -${loss.fragments}`;
            els.strip.innerHTML = `<span style="font-size:11.5px;font-weight:900;color:#fecaca;">本炉损失：${fuelLossLabel}${lostCats ? ` · 催化 ${lostCats}` : ''}</span>`;
        } else {
            const out = forgeSession.claimedOutput || forgeSession.currentRune;
            const tok = RUNE_RARITY_FRAME_TOKENS[out?.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
            const hasEmptySlot = Array.isArray(game?.runeGrid) ? game.runeGrid.some(c => !c) : true;
            const equipCta = (forgeSession.phase === 'claimed' && typeof game?.ui_openRuneLauncher === 'function')
                ? `<button type="button" data-raf="equip-runes" style="margin-left:8px;padding:3px 9px;border-radius:0;border:1px solid #fbbf24;background:linear-gradient(180deg,#b45309,#78350f);color:#fef3c7;font-size:11px;font-weight:800;cursor:pointer;">立即镶嵌${hasEmptySlot ? '' : '配置'}</button>`
                : '';
            els.strip.innerHTML = `<span style="font-size:11.5px;font-weight:900;color:${tok.text};">已入符文仓库：${out?.name || '符文'}（${tok.name}）</span>${equipCta}`;
            const equipBtn = els.strip.querySelector('[data-raf="equip-runes"]');
            if (equipBtn) {
                equipBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    audio.playUiClick('confirm');
                    closeRuneAnvilForge(game);
                    if (typeof options.onComplete === 'function' && (uiState.didCompleteAnyForge || uiState.committedWork)) {
                        options.onComplete(forgeSession.claimedOutput || null);
                    }
                    setTimeout(() => { game.ui_openRuneLauncher?.(); }, 40);
                });
            }
        }

        // 4) 底部 64px 触控双大按钮
        els.strike.classList.remove('is-danger', 'is-free-fuel');
        if (forgeSession.phase === 'prepare') {
            els.claim.hidden = true;
            els.claim.style.display = 'none';
            els.strike.disabled = !canIgniteNow;
            if (gift) {
                els.strike.classList.add('is-free-fuel');
                els.strike.textContent = ONBOARDING_COPY.r3_anvil_gift;
            } else if (freeFuelNow) {
                const catTag = forgeSession.catalysts.length > 0 ? ` · ${forgeSession.catalysts.length} 催化` : ' · 按公示抽取';
                els.strike.classList.add('is-free-fuel');
                els.strike.innerHTML = `<span>免费炉火起炉（工坊供给）</span><span class="raf-btn-sub">命中成符 · 最多${maxStrikes}锤${catTag}</span>`;
            } else if (!hasEnoughFuel) {
                els.strike.innerHTML = `<span>空炉无法成符 · 需 ${forgePrice} 碎片</span><span class="raf-btn-sub">当前仅持有 ${frags} 局内碎片</span>`;
            } else {
                const catTag = forgeSession.catalysts.length > 0 ? ` · ${forgeSession.catalysts.length} 催化` : ' · 按公示抽取';
                els.strike.innerHTML = `<span>投入 ${forgePrice} 碎片 点燃锻炉</span><span class="raf-btn-sub">命中成符 · 最多${maxStrikes}锤${catTag}</span>`;
            }
        } else if (forgeSession.phase === 'stage1') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = false;
            const goal = gift ? '命中即成符' : `进度 ${forgeSession.qualityScore}/100`;
            els.strike.innerHTML = `<span>挥锤锻打</span><span class="raf-btn-sub">${goal} · 炉温 ${forgeSession.furnaceHeat}</span>`;
            els.claim.disabled = true;
            els.claim.innerHTML = `<span>收锤落袋</span><span class="raf-btn-sub">命中成符后解锁</span>`;
        } else if (forgeSession.phase === 'forged_ready') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.claim.disabled = false;
            els.claim.innerHTML = '<span>安全收锤</span><span class="raf-btn-sub">零风险落袋</span>';
            els.strike.disabled = false;
            els.strike.classList.add('is-danger');
            const windowPct = Math.round(forgeSession.sweetSpot.width * 1000) / 10;
            els.strike.innerHTML = `<span>解除限位 · 开启超锻</span><span class="raf-btn-sub">窗口 ${windowPct}% · 脱靶即全毁</span>`;
        } else if (forgeSession.phase === 'stage2') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = false;
            els.strike.classList.add('is-danger');
            const tierLabels = ['原胚', '一阶', '二阶', '三阶', '神匠'];
            const nextTierLabel = tierLabels[Math.min(4, (forgeSession.overforgeTier || 0) + 1)] || '神匠';
            els.strike.innerHTML = `<span>超锻冲击 · 冲${nextTierLabel}</span>${renderAnvilOverforgeRisk(forgeSession)}`;
            els.claim.disabled = !forgeSession.canClaim;
            const r = forgeSession.currentRune;
            const dots = '◆'.repeat(Math.max(1, Math.min(3, r?.level || 1)));
            els.claim.innerHTML = `<span>收锤落袋</span><span class="raf-btn-sub">${r?.name || '符文'} ${dots}</span>`;
        } else if (forgeSession.phase === 'finalized') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = true;
            els.strike.innerHTML = gift ? '赠礼已成形' :
                `<span>${maxStrikes}/${maxStrikes} 锤次已尽</span><span class="raf-btn-sub">请点击右侧收锤落袋</span>`;
            els.claim.disabled = false;
            const r = forgeSession.currentRune;
            const dots = '◆'.repeat(Math.max(1, Math.min(3, r?.level || 1)));
            els.claim.innerHTML = `<span>收锤落袋</span><span class="raf-btn-sub">${r?.name || '符文'} ${dots}</span>`;
        } else if (forgeSession.phase === 'masterwork') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = true;
            els.strike.innerHTML = `<span>神匠绝品已成</span><span class="raf-btn-sub">T4 封顶淬火</span>`;
            els.claim.disabled = false;
            const r = forgeSession.currentRune;
            const dots = '◆'.repeat(Math.max(1, Math.min(3, r?.level || 1)));
            els.claim.innerHTML = `<span>荣耀封炉落袋</span><span class="raf-btn-sub">${r?.name || '符文'} ${dots}</span>`;
        } else {
            // shattered | claimed
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = !gift && !hasEnoughFuel;
            els.strike.innerHTML = gift ? '免费再试' : hasEnoughFuel
                ? `<span>再起一炉 (${forgePrice}碎片)</span><span class="raf-btn-sub">当前余 ${frags} 碎片</span>`
                : `<span>碎片不足 · 需 ${forgePrice} 碎片</span><span class="raf-btn-sub">当前余 ${frags} 碎片</span>`;
            els.claim.disabled = false;
            els.claim.innerHTML = isWorkshopMode
                ? `<span>结束整备</span><span class="raf-btn-sub">完成本回合工坊</span>`
                : `<span>返回</span><span class="raf-btn-sub">离开锻铁台</span>`;
        }
    };

    const doResetForAnotherForge = () => {
        // 续锻时严格锁定免费炉火已消耗，必须使用真实碎片起炉
        const fresh = createRuneForgeSession({
            maxCatalysts: RUNE_FORGE_MAX_CATALYSTS,
            usedFreeWorkshopFuel: Boolean(forgeSession.usedFreeWorkshopFuel || !uiState.freeFuelAvailable),
            game,
        });
        Object.assign(forgeSession, fresh, { paidRerolls: 0 });
        stagedItems.length = 0;
        uiState.shatterTimer = 0;
        uiState.ashPieces = [];
        audio.playUiClick('tap');
        renderDom();
    };

    const doIgnite = () => {
        if (forgeSession.phase !== 'prepare') return;
        const useFree = hasFreeFuelNow();
        const prep = location?.marchEngine?.campPrepEffects;
        const res = igniteRuneForge(forgeSession, game, {
            isOnboardingGift: !!uiState.gift, freeWorkshopFuel: useFree, anvilHeatBonus: prep?.anvilHeatBonus,
        });
        if (!res.ok) {
            audio.playUiClick('cancel');
            if (res.reason === 'gift_unavailable') showToast('赠礼状态已更新，请重新确认');
            else showToast(res.reason === 'save_failed' ? '存档失败，未扣碎片' : `需要 ${res.required} 局内碎片方可点燃锻炉`);
            renderDom();
            return;
        }
        if (res.freeWorkshopFuel || forgeSession.usedFreeWorkshopFuel) {
            uiState.freeFuelAvailable = false;
            if (campaign && location) markWorkshopAnvilFuelUsed(location);
        }
        if (prep?.anvilHeatBonus) prep.anvilHeatBonus = 0;
        if (!res.isOnboardingGift) {
            uiState.committedWork = true;
            consumeStagedCatalysts();
        }
        uiState.lockUntilMs = performance.now() + RUNE_FORGE_LOCK_MS;
        forgeSession.pendulumPhase = 0;
        uiState.flashAlpha = 0.55;
        uiState.flashColor = res.freeWorkshopFuel ? '#6ee7b7' : '#fb923c';
        audio.playAnvilIgnite(forgeSession.catalysts.length);
        game.ui_updateRunFragments?.({ pulse: false, delta: 0 });
        renderDom();
    };

    const doClaim = () => {
        if (forgeSession.phase === 'shattered' || forgeSession.phase === 'claimed') {
            refundArmedCatalyst();
            closeRuneAnvilForge(game);
            if ((uiState.didCompleteAnyForge || uiState.committedWork) && typeof options.onComplete === 'function') {
                options.onComplete(forgeSession.claimedOutput || null);
            } else if (typeof options.onCancel === 'function') {
                options.onCancel();
            }
            return;
        }
        // Gift claims commit inventory and receipt inside claimForgedRune, before any success UI.
        const res = claimForgedRune(forgeSession, game);
        if (!res.ok) {
            if (res.reason === 'save_failed') showToast('保存失败，赠礼未领取，请重试');
            return;
        }
        if (!forgeSession.isOnboardingGift) clearRuneForgeOffer(game);
        refundArmedCatalyst();
        uiState.didCompleteAnyForge = true;
        uiState.committedWork = true;
        audio.playAnvilQuenchUpgrade(forgeSession.overforgeTier);
        uiState.flashAlpha = 0.72;
        uiState.flashColor = '#6ee7b7';
        renderDom();
        const W = els.canvas.clientWidth || 340;
        const H = els.canvas.clientHeight || 220;
        spawnAnvilSparks(W * 0.5, getForgeLayout(W, H).cy, '#6ee7b7', 24, 210);
        pushFloat(W * 0.5, H * 0.28, `落袋：${res.output.name}`, '#a7f3d0');
        game.ui_updateRuneGrid?.({ announceUnlocks: false });
        if (!forgeSession.isOnboardingGift) {
            game.sys_saveRunState?.({ economyPurchase: ['runeInventory', '_paidRuneOffer', 'runFragments'] });
        }
    };

    const confirmOverforge = () => {
        const now = performance.now();
        if (now < uiState.lockUntilMs || !beginRuneOverforge(forgeSession).ok) return;
        // 开启超锻与挥下下一锤分开处理，连点不会一口气触发两次。
        uiState.lockUntilMs = now + RUNE_FORGE_LOCK_MS;
        audio.playUiClick('confirm');
        renderDom();
    };

    const isClockFrozen = () => Boolean(
        uiState.restoreGrid || game._overlayTruthBookOpen
        || document.querySelector('#phase-truth-book.active-phase')
        || document.getElementById('bullet-anatomy-overlay')
    );

    const doStrike = () => {
        const now = performance.now();
        if (isClockFrozen() || now < uiState.lockUntilMs) return;
        if (forgeSession.phase === 'prepare') {
            doIgnite();
            return;
        }
        if (forgeSession.phase === 'shattered' || forgeSession.phase === 'claimed') {
            doResetForAnotherForge();
            return;
        }
        if (forgeSession.phase === 'forged_ready') {
            confirmOverforge();
            return;
        }
        if (forgeSession.phase !== 'stage1' && forgeSession.phase !== 'stage2') return;

        // 240ms 防双击自杀锁
        // 直接取上一帧可见的落点，不按事件时间外推，避免临界帧看着重合却判偏。
        const cursorPos = computeForgeRingNorm(forgeSession.pendulumPhase);
        const res = strikeRuneAnvil(forgeSession, cursorPos);
        if (!res.ok) return;
        uiState.lockUntilMs = now + RUNE_FORGE_LOCK_MS;
        forgeSession.pendulumPhase = 0;
        uiState.hammerAge = 0;
        if (res.rune) getRuneImg(res.rune.id);
        if (!forgeSession.nextStrikeCatalyst) {
            uiState.armedCatalystSource = null;
        }

        // 成型或碎裂会换掉催化栏，先完成布局再采样锤面和火星共用的触点。
        renderDom();
        const W = els.canvas.clientWidth || 340;
        const H = els.canvas.clientHeight || 220;
        const cx = W * 0.5;
        const { cy, outerRadius } = getForgeLayout(W, H);
        const feedbackX = Math.round(W * 0.15);
        const feedbackY = Math.max(54, cy - outerRadius * 0.9);
        uiState.floatTexts.length = 0;
        // 评级只取实际落点。普通命中封顶也有神匠演出，但不能报成完美。
        const grade = !res.hit ? '偏了!' : (res.isCritical ? '完美!' : '精准!');
        const tint = !res.hit ? '#fca5a5' : (res.isCritical ? '#fef08a' : '#99f6e4');
        pushFloat(feedbackX, feedbackY, grade, tint);

        // [Ver 16.9] 落锤三态分级反馈：脱靶/过冷轻钝（0.35/0.25）· 普通命中（0.75/0.60）· 甜区神匠满幅（1.0/1.0）
        // 旧版在 outcome 分支前无条件写 1.0，导致脱靶与神匠的锤摆/砧震完全一样。
        const isSweetSpotHit = res.hit === true
            && (res.isPerfectCenter === true || res.zone === 'perfect' || res.outcome === 'masterwork' || res.doubleJump === true);
        const strikeTier = !res.hit ? 0 : (isSweetSpotHit ? 2 : 1);
        if (strikeTier === 0) {
            uiState.hammerSwing = 0.35;
            uiState.anvilShake = 0.25;
        } else if (strikeTier === 1) {
            uiState.hammerSwing = 0.75;
            uiState.anvilShake = 0.60;
        } else {
            uiState.hammerSwing = 1.0;
            uiState.anvilShake = 1.0;
        }

        if (res.outcome === 'shattered') {
            if (!forgeSession.isOnboardingGift) uiState.didCompleteAnyForge = true;
            uiState.shatterTimer = 0.01;
            uiState.flashAlpha = 0.75;
            uiState.flashColor = '#ef4444';
            audio.playAnvilShatter();
            spawnShatterAsh(cx, cy);
            spawnAnvilSparks(cx, cy, '#f87171', 12, 120);
            if (!forgeSession.isOnboardingGift) {
                clearRuneForgeOffer(game);
                game.sys_saveRunState?.({ economyPurchase: ['_paidRuneOffer', 'runFragments'] });
            }
        } else if (res.outcome === 'cooled') {
            uiState.flashAlpha = 0.35;
            uiState.flashColor = '#94a3b8';
            audio.playAnvilStage1Cool();
            spawnAnvilSparks(cx, cy, '#94a3b8', 8, 95);
            pushFloat(feedbackX, feedbackY + 20, '炉温 -1', '#cbd5e1');
        } else if (res.outcome === 'transmuted') {
            audio.playAnvilStrike(1, res.isCritical);
            audio.playAnvilQuenchUpgrade(0);
            const tok = RUNE_RARITY_FRAME_TOKENS[res.rune.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
            uiState.flashAlpha = 0.56;
            uiState.flashColor = '#67e8f9';
            spawnAnvilSparks(cx, cy, '#67e8f9', 20, 195);
            uiState.shockwaves.push({ x: cx, y: cy, r: 10, maxR: 84, color: '#67e8f9', life: 1 });
            pushFloat(feedbackX, feedbackY + 20, res.fromRaw ? '成形' : '同阶重塑', tok.text);
        } else if (res.outcome === 'double_upgraded') {
            audio.playAnvilStrike(2 + res.tier, true);
            audio.playAnvilQuenchUpgrade(res.tier);
            const tok = RUNE_RARITY_FRAME_TOKENS[res.rune.rarity] || RUNE_RARITY_FRAME_TOKENS.epic;
            uiState.flashAlpha = 0.86;
            uiState.flashColor = '#fef08a';
            spawnAnvilSparks(cx, cy, '#fef08a', 34, 260);
            uiState.shockwaves.push({ x: cx, y: cy, r: 14, maxR: 120, color: '#fef08a', life: 1 });
            pushFloat(feedbackX, feedbackY + 20, '连升两阶', '#fef08a');
        } else if (res.outcome === 'upgraded' || res.outcome === 'overforged' || res.outcome === 'qualified') {
            audio.playAnvilStrike(2 + (res.tier || 0), res.isCritical);
            audio.playAnvilQuenchUpgrade(res.tier || 0);
            const tok = RUNE_RARITY_FRAME_TOKENS[res.rune.rarity] || RUNE_RARITY_FRAME_TOKENS.rare;
            uiState.flashAlpha = 0.72;
            uiState.flashColor = tok.border;
            spawnAnvilSparks(cx, cy, tok.border, 24 + (res.tier || 0) * 4, 240);
            uiState.shockwaves.push({ x: cx, y: cy, r: 12, maxR: 95 + (res.tier || 0) * 10, color: tok.border, life: 1 });
            pushFloat(feedbackX, feedbackY + 20, '升阶成功', tok.text);
        } else if (res.outcome === 'masterwork') {
            audio.playAnvilStrike(7, true);
            audio.playAnvilQuenchUpgrade(4);
            uiState.flashAlpha = 0.92;
            uiState.flashColor = '#fff3c8';
            spawnAnvilSparks(cx, cy, '#efc75a', 40, 270);
            uiState.shockwaves.push({ x: cx, y: cy, r: 14, maxR: 135, color: '#efc75a', life: 1 });
            pushFloat(feedbackX, feedbackY + 20, '神匠绝品', '#fff3c8');
            // T4 自动荣耀封炉落袋（留 380ms 沉浸展示后若未手动点则自动落袋）
            setTimeout(() => {
                if (activeAnvilSessions.get(game) === uiState && forgeSession.phase === 'masterwork') {
                    doClaim();
                }
            }, 420);
        }

        // [Ver 16.9] 甜区神匠额外火花 + 硬高亮断帧，与非甜区的轻/中反馈拉开手感差距
        if (isSweetSpotHit) {
            spawnAnvilSparks(cx, cy, '#fff3c8', 12, 320);
            uiState.shockwaves.push({ x: cx, y: cy, r: 8, maxR: 150, color: '#fde047', life: 1 });
            uiState.flashAlpha = Math.max(uiState.flashAlpha || 0, 0.88);
            uiState.flashColor = '#fff3c8';
        }
    };

    // 零延迟输入绑定：pointerdown（严禁使用 click 避免 60-120ms 抬手延迟！）
    els.strike.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (els.strike.disabled) return;
        doStrike();
    });
    els.stage.addEventListener('pointerdown', (e) => {
        if (forgeSession.phase !== 'stage1' && forgeSession.phase !== 'stage2') return;
        e.preventDefault();
        e.stopPropagation();
        doStrike();
    });
    els.reroll.addEventListener('click', event => {
        event.stopPropagation();
        if (event.detail > 1 || !canRerollRune(forgeSession)) return;
        if (rerollForgedRune(game, forgeSession)) renderDom();
    });
    els.claim.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (els.claim.disabled) return;
        doClaim();
    });
    // 只有聚焦对应按钮并激活它才能用键盘在安全停驻态做选择。
    els.strike.addEventListener('click', (e) => {
        if (e.detail === 0 && forgeSession.phase === 'forged_ready') confirmOverforge();
    });
    els.claim.addEventListener('click', (e) => {
        if (e.detail === 0 && forgeSession.phase === 'forged_ready') doClaim();
    });

    root.querySelector('[data-raf="configure"]').addEventListener('click', event => {
        event.stopPropagation();
        configureAnvilGrid(game, uiState, event.currentTarget);
    });
    els.codex.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick('tap');
        game.ui_openTruthBook?.({ fromOverlay: true, entryId: 'truth_core_rune_anvil' });
    });

    els.close.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!forgeSession.isOnboardingGift && (forgeSession.phase === 'stage1'
            || forgeSession.phase === 'forged_ready' || forgeSession.phase === 'stage2')) {
            const now = performance.now();
            if (now > uiState.abandonConfirmUntil) {
                uiState.abandonConfirmUntil = now + 2600;
                audio.playUiClick('cancel');
                showToast(forgeSession.canClaim
                    ? '锻打进行中！建议点「收锤落袋」，再点左上角将弃胚归零'
                    : '锻打进行中！再点一次左上角将弃胚离炉（不退碎片）');
                return;
            }
            abandonRuneForge(forgeSession);
            uiState.didCompleteAnyForge = true;
            uiState.committedWork = true;
            clearRuneForgeOffer(game);
            game.sys_saveRunState?.({ economyPurchase: ['_paidRuneOffer', 'runFragments'] });
        }
        refundArmedCatalyst();
        audio.playUiClick('cancel');
        closeRuneAnvilForge(game);
        if ((uiState.didCompleteAnyForge || uiState.committedWork) && typeof options.onComplete === 'function') {
            options.onComplete(forgeSession.claimedOutput || null);
        } else if (typeof options.onCancel === 'function') {
            options.onCancel();
        }
    });

    // 键盘零延迟绑定（Space / Enter 挥锤并拦截 e.repeat，E 键收锤）
    uiState.onKeyDown = (e) => {
        if (activeAnvilSessions.get(game) !== uiState) return;
        if (isClockFrozen()) return;
        if (e.code === 'Space' || e.code === 'Enter') {
            if (e.repeat) { e.preventDefault(); return; }
            if (forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2') {
                e.preventDefault();
                doStrike();
            }
        } else if (e.code === 'KeyE' && forgeSession.canClaim && ['forged_ready', 'stage2', 'finalized', 'masterwork'].includes(forgeSession.phase)) {
            e.preventDefault();
            doClaim();
        } else if (e.code === 'Escape') {
            if (forgeSession.phase === 'prepare' || forgeSession.phase === 'claimed' || forgeSession.phase === 'shattered') {
                e.preventDefault();
                els.close.click();
            }
        }
    };
    window.addEventListener('keydown', uiState.onKeyDown);

    // @section:forge_clock - 每拍一次单向收缩
    const drawFrame = (ts) => {
        if (activeAnvilSessions.get(game) !== uiState) return;
        if (uiState.restoreGrid) {
            uiState.rafId = requestAnimationFrame(drawFrame);
            return;
        }
        const rawDt = uiState.lastTs ? Math.min(0.05, (ts - uiState.lastTs) / 1000) : 0.016;
        uiState.lastTs = ts;

        const dt = isClockFrozen() ? 0 : rawDt;
        // 等锁释放才开始下一拍，不能让靠外的窄窗口在玩家尚不能落锤时掠过。
        const activeBeat = forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2';
        if (dt > 0 && activeBeat && ts >= uiState.lockUntilMs) {
            const speed = forgeSession.sweetSpot?.speed || STAGE1_STRIKE_CURVE[0].speed;
            const phase = forgeSession.pendulumPhase + dt * speed;
            forgeSession.pendulumPhase = phase % 1;
            if (phase >= 1) audio.playAnvilPendulumTick(1);
        }

        if (uiState.anvilShake > 0) uiState.anvilShake = Math.max(0, uiState.anvilShake - dt * 6.5);
        if (uiState.flashAlpha > 0) uiState.flashAlpha = Math.max(0, uiState.flashAlpha - dt * 2.6);
        if (forgeSession.phase === 'shattered') uiState.shatterTimer += dt;

        // 同步画布高清尺寸
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(260, Math.round(els.stage.clientWidth || 360));
        const H = Math.max(168, Math.round(els.stage.clientHeight || 260));
        if (els.canvas.width !== Math.round(W * dpr) || els.canvas.height !== Math.round(H * dpr)) {
            els.canvas.width = Math.round(W * dpr);
            els.canvas.height = Math.round(H * dpr);
        }

        const ctx = els.canvas.getContext('2d');
        if (!ctx) {
            uiState.rafId = requestAnimationFrame(drawFrame);
            return;
        }
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.shadowBlur = 0;

        drawAnvilScene(ctx, W, H, {
            ts,
            dt,
            forgeSession,
            uiState,
            game,
            getRuneImg,
        });

        ctx.restore();
        if (uiState.hammerSwing > 0) {
            uiState.hammerAge += dt;
            if (uiState.hammerAge >= 0.2) uiState.hammerSwing = 0;
        }
        uiState.rafId = requestAnimationFrame(drawFrame);
    };

    renderDom();
    uiState.rafId = requestAnimationFrame(drawFrame);
    return true;
}
