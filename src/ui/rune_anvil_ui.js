/**
 * src/ui/rune_anvil_ui.js — [Ver 14.0] 暗黑炼金「锻铁精准锤击」符文打造台 UI（L3 Composite Widget）
 *
 * 严格遵循 docs/ui_architecture/04_rune_forging_anvil_spec.md：
 *  - 挂载于 document.body L4 层（#rune-anvil-forge-overlay, z-index: 3350）
 *  - 全套 G3 指针穿透护盾 + Pause Lease + 真理之书（L7 6100）打开时自动冻结摆锤时钟 (dt = 0)
 *  - 375×667 零纵向滚动精确适配 + body.pc-mode 760×620 双栏桌面工作台
 *  - 底部 64px 触控双大钮：挥锤锻打走 pointerdown + Space/Enter 零延迟触发 + 240ms 防双击自杀锁
 *  - 符文预览彻底消灭 "L1"/"Lv.1" 贴字：统一采用 4 档稀有度金属边框 + 底部 1–3 颗微光宝石点
 */

import {
    RUNE_FORGE_FRAGMENT_COST,
    RUNE_FORGE_MAX_CATALYSTS,
    RUNE_FORGE_LOCK_MS,
    RUNE_ELEMENTS,
    STAGE1_STRIKE_CURVE,
    STAGE2_OVERFORGE_CURVE,
    computeElementBiasWeights,
    computePendulumPosition,
    extractCatalystsFromRecipe,
    createRuneForgeSession,
    setSessionCatalysts,
    igniteRuneForge,
    strikeRuneAnvil,
    claimForgedRune,
    abandonRuneForge,
    getNextTierPreviewChips,
    getElementDisplayMeta,
} from '../combat/rune_forging.js';
import { RUNE_DB, RUNEWORD_DB, RARITY_DISPLAY, STAT_DISPLAY } from '../rune_config.js';
import { getNewRunewordsOnPlacement } from '../rune_system.js';
import { ensureAmmoVault } from '../combat/ammo_vault.js';
import { getRuneIconSrc } from '../bitmap_icons.js';
import { audio } from '../audio.js';
import { showToast } from '../entities.js';

export const RUNE_RARITY_FRAME_TOKENS = Object.freeze({
    common: Object.freeze({
        name: '普通',
        border: '#606b79',
        borderInner: '#313a46',
        bg: '#161a24',
        pipFill: '#d8dee9',
        pipGlow: '#9aa7b8',
        text: '#e2e8f0',
    }),
    rare: Object.freeze({
        name: '稀有',
        border: '#509fec',
        borderInner: '#24478a',
        bg: '#101d32',
        pipFill: '#a6e1ff',
        pipGlow: '#509fec',
        text: '#bae6fd',
    }),
    epic: Object.freeze({
        name: '史诗',
        border: '#cf9cf2',
        borderInner: '#7c41bb',
        bg: '#211334',
        pipFill: '#f1d4ff',
        pipGlow: '#cf9cf2',
        text: '#f3e8ff',
    }),
    legendary: Object.freeze({
        name: '传说',
        border: '#efc75a',
        borderInner: '#9a6814',
        bg: '#2c1e0a',
        pipFill: '#fff3c8',
        pipGlow: '#efc75a',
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
            z-index: 3350;
            background: rgba(6, 8, 14, 0.94);
            color: #f1f5f9;
            font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            box-sizing: border-box;
            user-select: none;
            -webkit-user-select: none;
            touch-action: manipulation;
        }
        #rune-anvil-forge-overlay *,
        #rune-anvil-forge-overlay *::before,
        #rune-anvil-forge-overlay *::after {
            box-sizing: border-box;
            border-radius: 0 !important;
        }
        .raf-shell {
            width: 100%;
            max-width: 420px;
            height: 100dvh;
            max-height: 100dvh;
            background: #0b0d14;
            border-left: 2px solid #3a4254;
            border-right: 2px solid #3a4254;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        body.pc-mode #rune-anvil-forge-overlay .raf-shell {
            width: 760px;
            max-width: 96vw;
            height: 620px;
            max-height: 94vh;
            border: 2px solid #c49a45;
            box-shadow: 0 0 0 2px #07060c, 6px 6px 0 #05060a;
        }
        .raf-topbar {
            flex: 0 0 44px;
            height: 44px;
            padding: 0 8px;
            background: #121622;
            border-bottom: 2px solid #3a4254;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .raf-title {
            font-size: 14px;
            font-weight: 900;
            color: #fef3c7;
            letter-spacing: 0.04em;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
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
            border: 1px solid #a768dc;
            color: #fde9a6;
            font-size: 12px;
            font-weight: 900;
            font-variant-numeric: tabular-nums;
        }
        .raf-icon-btn {
            min-width: 34px;
            height: 32px;
            padding: 0 8px;
            background: #1b2232;
            border: 2px solid #64748b;
            color: #f8fafc;
            font-size: 13px;
            font-weight: 800;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 1;
        }
        .raf-icon-btn:hover:not(:disabled) {
            border-color: #e8cf8e;
            background: #273046;
        }
        .raf-icon-btn:disabled {
            opacity: 1;
            background: #141925;
            border-color: #475569;
            border-style: dashed;
            color: #e2e8f0;
            cursor: not-allowed;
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
            display: block;
            width: 100%;
            height: 100%;
        }
        .raf-tier-rail {
            flex: 0 0 26px;
            height: 26px;
            padding: 0 8px;
            background: #111521;
            border-bottom: 1px solid #2a3244;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 4px;
            font-size: 10px;
            font-weight: 800;
        }
        .raf-tier-node {
            flex: 1 1 0;
            text-align: center;
            padding: 2px 2px;
            background: #161b28;
            border: 1px solid #334155;
            color: #e2e8f0;
            white-space: nowrap;
        }
        .raf-tier-node.is-done {
            background: #0c2b22;
            border-color: #34d399;
            color: #a7f3d0;
        }
        .raf-tier-node.is-next {
            background: #33220a;
            border-color: #efc75a;
            color: #fef3c7;
        }
        .raf-strip {
            flex: 0 0 auto;
            min-height: 46px;
            max-height: 62px;
            padding: 5px 8px;
            background: #0f131f;
            border-bottom: 1px solid #283042;
            display: flex;
            align-items: center;
            gap: 5px;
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
        .raf-mat-btn {
            flex: 0 0 auto;
            height: 32px;
            padding: 0 8px;
            background: #192030;
            border: 1px solid #64748b;
            color: #f8fafc;
            font-size: 11px;
            font-weight: 800;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 4px;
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
            font-size: 11px;
            font-weight: 800;
            white-space: nowrap;
        }
        .raf-footer {
            flex: 0 0 74px;
            height: 74px;
            padding: 5px 8px;
            background: #121622;
            display: flex;
            align-items: stretch;
            gap: 8px;
        }
        .raf-btn-strike {
            flex: 1 1 56%;
            min-height: 64px;
            padding: 6px 10px;
            background: #9a6614;
            border: 2px solid #fde9a6;
            color: #fffbeb;
            font-size: 14px;
            font-weight: 900;
            cursor: pointer;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            opacity: 1;
            box-shadow: inset 0 2px 0 rgba(255, 243, 200, 0.35), inset 0 -3px 0 rgba(40, 22, 4, 0.65);
        }
        .raf-btn-strike:active:not(:disabled) {
            transform: translateY(1px);
            background: #b57a1c;
        }
        .raf-btn-strike.is-danger {
            background: #7f1d1d;
            border-color: #fca5a5;
            color: #fff1f2;
        }
        .raf-btn-strike:disabled {
            opacity: 1;
            background: #1c2230;
            border: 2px dashed #606b79;
            color: #e2e8f0;
            box-shadow: none;
            cursor: not-allowed;
        }
        .raf-btn-claim {
            flex: 1 1 42%;
            min-height: 64px;
            padding: 6px 8px;
            background: #0d4a35;
            border: 2px solid #6ee7b7;
            color: #ecfdf5;
            font-size: 13px;
            font-weight: 900;
            cursor: pointer;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            opacity: 1;
            box-shadow: inset 0 2px 0 rgba(167, 243, 208, 0.25), inset 0 -3px 0 rgba(4, 30, 20, 0.7);
        }
        .raf-btn-claim:active:not(:disabled) {
            transform: translateY(1px);
        }
        .raf-btn-claim:disabled {
            opacity: 1;
            background: #1c2230;
            border: 2px dashed #606b79;
            color: #e2e8f0;
            box-shadow: none;
            cursor: not-allowed;
        }
        .raf-btn-sub {
            font-size: 10.5px;
            font-weight: 800;
            color: #fef3c7;
            line-height: 1.1;
        }
        .raf-btn-claim:disabled .raf-btn-sub,
        .raf-btn-strike:disabled .raf-btn-sub {
            color: #cbd5e1;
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

export function closeRuneAnvilForge(game) {
    const ctx = activeAnvilSessions.get(game);
    if (!ctx) return false;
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

/**
 * 打开暗黑炼金「锻铁精准锤击」符文打造台（#rune-anvil-forge-overlay, L4 z-index: 3350）
 *
 * @param {object} game - Game 实例
 * @param {object} [options] - { onComplete?, onCancel?, grantSupply?: { fragments?: number, catalyst?: string } }
 */
export function openRuneAnvilForge(game, options = {}) {
    if (!game || typeof document === 'undefined') return false;
    if (activeAnvilSessions.has(game)) return true;

    ensureAnvilStyles();

    // 1) 进入铁砧前立即追平在途碎晶，保证碎片余额 100% 精准
    if (typeof game.flushPendingShardDrops === 'function') {
        game.flushPendingShardDrops();
    }

    // 工坊三选一补贴券支持（若传入 grantSupply，自动发放碎片与破绽催化珠，但玩家仍须亲手投料起炉）
    if (options.grantSupply) {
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
    root.setAttribute('aria-label', '炼金符文铁砧');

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
                <div class="raf-title">⚒️ 炼金符文铁砧</div>
                <div class="raf-top-right">
                    <div class="raf-frag-pill" title="局内碎片余额">
                        <span aria-hidden="true">💎</span>
                        <span id="rune-anvil-frag-balance">${Math.max(0, Math.floor(Number(game.runFragments) || 0))}</span>
                    </div>
                    <button type="button" class="raf-icon-btn" data-raf="codex" aria-label="查看符文铁砧图鉴" title="真理之书">📖</button>
                </div>
            </div>
            <div class="raf-body">
                <div class="raf-main-col">
                    ${isPC ? '' : '<div class="raf-formula-bar" data-raf="formula"></div>'}
                    <div class="raf-canvas-wrap" data-raf="stage">
                        <canvas id="rune-anvil-canvas"></canvas>
                    </div>
                    <div class="raf-tier-rail" data-raf="tiers"></div>
                    ${isPC ? '' : '<div class="raf-strip" data-raf="strip"></div>'}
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
        strike: root.querySelector('[data-raf="strike"]'),
        claim: root.querySelector('[data-raf="claim"]'),
    };

    const forgeSession = createRuneForgeSession({ maxCatalysts: RUNE_FORGE_MAX_CATALYSTS });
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
        hammerSwing: 0,      // 0..1 挥锤下落弹性动画
        anvilShake: 0,       // 0..1 铁砧受击震动
        flashAlpha: 0,
        flashColor: '#fde9a6',
        shatterTimer: 0,
        particles: [],
        ashPieces: [],
        shockwaves: [],
        floatTexts: [],
        prevEdgeSign: 0,
        didCompleteAnyForge: false,
        onKeyDown: null,
        abandonConfirmUntil: 0,
    };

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

    const spawnAnvilSparks = (cx, cy, color, count = 16, power = 180) => {
        for (let i = 0; i < count; i++) {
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

    const renderDom = () => {
        const frags = Math.max(0, Math.floor(Number(game.runFragments) || 0));
        if (els.balance) els.balance.textContent = String(frags);

        const isForging = forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2';
        if (els.close) {
            els.close.textContent = isForging ? '🔒' : '←';
            els.close.title = isForging ? '锻打进行中（再点一次确认弃胚离炉）' : '返回';
        }

        // 1) 燃料 + 催化槽 + 实时元素偏置条
        const bias = forgeSession.bias || computeElementBiasWeights(forgeSession.catalysts);
        const hasEnoughFuel = frags >= RUNE_FORGE_FRAGMENT_COST;
        const slotsHtml = [];
        for (let i = 0; i < forgeSession.maxCatalysts; i++) {
            const elKey = forgeSession.catalysts[i];
            if (elKey) {
                const meta = getElementDisplayMeta(elKey);
                const col = ELEMENT_COLORS[elKey] || '#e8cf8e';
                slotsHtml.push(
                    `<button type="button" class="raf-cat-slot is-filled" data-raf-rm-cat="${i}" ${forgeSession.phase !== 'prepare' ? 'disabled' : ''} style="border-color:${col};" title="${meta.name}催化（点击卸下）">${meta.icon || '✦'}</button>`
                );
            } else {
                slotsHtml.push(
                    `<button type="button" class="raf-cat-slot" disabled aria-label="空催化槽">＋</button>`
                );
            }
        }

        const sortedBiases = RUNE_ELEMENTS
            .map((e) => ({ e, prob: bias.probabilities[e] || 0.1, count: bias.counts[e] || 0 }))
            .sort((a, b) => b.prob - a.prob);
        const topBiased = sortedBiases.filter((x) => x.count > 0).slice(0, 2);
        let biasRowsHtml = '';
        if (topBiased.length === 0) {
            biasRowsHtml = `
                <div class="raf-bias-row">
                    <span style="color:#fde9a6;">✦ 10元素等权</span>
                    <div class="raf-bias-track"><div class="raf-bias-fill" style="width:100%;background:#606b79;"></div></div>
                    <span>各10%</span>
                </div>
            `;
        } else {
            let sumPct = 0;
            biasRowsHtml = topBiased.map((item) => {
                const pct = Math.round(item.prob * 100);
                sumPct += pct;
                const meta = getElementDisplayMeta(item.e);
                const col = ELEMENT_COLORS[item.e] || '#efc75a';
                return `
                    <div class="raf-bias-row">
                        <span style="color:${col};white-space:nowrap;">${meta.icon}${pct}%</span>
                        <div class="raf-bias-track"><div class="raf-bias-fill" style="width:${Math.min(100, pct)}%;background:${col};"></div></div>
                    </div>
                `;
            }).join('');
            const remPct = Math.max(0, 100 - sumPct);
            biasRowsHtml += `
                <div class="raf-bias-row" style="font-size:10px;color:#cbd5e1;">
                    <span>✦余 ${remPct}%</span>
                    ${bias.startProgressBonus > 0 ? `<span style="color:#a7f3d0;">· 起温+${bias.startProgressBonus}</span>` : ''}
                </div>
            `;
        }

        els.formula.innerHTML = `
            <div class="raf-slots-group">
                <div class="raf-fuel-chip ${forgeSession.phase === 'prepare' && !hasEnoughFuel ? 'is-lack' : ''}">
                    <span>💎${RUNE_FORGE_FRAGMENT_COST}</span>
                    <span style="font-size:9px;">${forgeSession.phase !== 'prepare' ? '已燃' : (hasEnoughFuel ? '✓就绪' : '不足')}</span>
                </div>
                ${slotsHtml.join('')}
            </div>
            <div class="raf-bias-box">${biasRowsHtml}</div>
        `;

        if (forgeSession.phase === 'prepare') {
            els.formula.querySelectorAll('[data-raf-rm-cat]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.dataset.rafRmCat);
                    // 查找包含第 idx 颗元素的 stagedItem 并整组卸下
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
        }

        // 2) T0..T4 阶位进度轨
        const tierNodes = [
            { t: 0, label: 'T0 合格' },
            { t: 1, label: 'T1 22%' },
            { t: 2, label: 'T2 15%' },
            { t: 3, label: 'T3 10%' },
            { t: 4, label: 'T4 6.5%' },
        ];
        els.tiers.innerHTML = tierNodes.map((n) => {
            let cls = 'raf-tier-node';
            if (forgeSession.phase === 'stage2' || forgeSession.phase === 'masterwork' || forgeSession.phase === 'claimed') {
                if (n.t <= forgeSession.overforgeTier) cls += ' is-done';
                else if (n.t === forgeSession.overforgeTier + 1 && forgeSession.phase === 'stage2') cls += ' is-next';
            } else if (forgeSession.phase === 'stage1' && n.t === 0) {
                cls += ' is-next';
            }
            const prefix = cls.includes('is-done') ? '✓' : (cls.includes('is-next') ? '★' : '');
            return `<span class="${cls}">${prefix}${n.label}</span>`;
        }).join('');

        // 3) 催化素材栏（prepare 态）或 下一阶奖池芯片（forging 态）
        if (forgeSession.phase === 'prepare') {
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
                return `<button type="button" class="raf-mat-btn" data-raf-add-bead="${key}" ${avail <= 0 || remainingSlots <= 0 ? 'disabled' : ''} style="border-color:${col};"><span>${meta.icon || '✦'}</span><span>${meta.name}</span><span>×${avail}</span></button>`;
            }).join('');

            const vaultBtns = vaultItems
                .filter((vi) => !usedVaultSet.has(vi.vaultIdx))
                .slice(0, 6)
                .map((vi) => {
                    const icons = vi.catalysts.map((k) => getElementDisplayMeta(k).icon || '✦').join('');
                    return `<button type="button" class="raf-mat-btn" data-raf-add-vault="${vi.vaultIdx}" ${remainingSlots <= 0 ? 'disabled' : ''} title="拆解闲置备弹为元素催化珠"><span>📦拆弹</span><span>${icons}</span></button>`;
                }).join('');

            if (beadBtns || vaultBtns) {
                els.strip.innerHTML = `${beadBtns}${vaultBtns}`;
            } else {
                els.strip.innerHTML = `<span style="font-size:11px;font-weight:700;color:#cbd5e1;">无催化珠 · 投入 12💎 即可 10元素等权起炉</span>`;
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
        } else if (forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2') {
            const chips = getNextTierPreviewChips(forgeSession);
            els.strip.innerHTML = `
                <span style="font-size:10.5px;font-weight:900;color:#fde9a6;white-space:nowrap;">下锤奖池:</span>
                ${chips.map((c) => {
                    const tok = RUNE_RARITY_FRAME_TOKENS[c.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
                    return `<span class="raf-pool-chip" style="border-color:${tok.border};color:${tok.text};">${c.label}</span>`;
                }).join('')}
            `;
        } else if (forgeSession.phase === 'shattered') {
            const loss = forgeSession.shatteredLoss || { fragments: RUNE_FORGE_FRAGMENT_COST, catalysts: [] };
            const lostCats = (loss.catalysts || []).map((k) => getElementDisplayMeta(k).icon || '✦').join('');
            els.strip.innerHTML = `<span style="font-size:11.5px;font-weight:900;color:#fecaca;">💥 本炉损失：💎-${loss.fragments}${lostCats ? ` · 催化 ${lostCats}` : ''}</span>`;
        } else {
            const out = forgeSession.claimedOutput || forgeSession.currentRune;
            const tok = RUNE_RARITY_FRAME_TOKENS[out?.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
            els.strip.innerHTML = `<span style="font-size:11.5px;font-weight:900;color:${tok.text};">✨ 已入符文仓库：${out?.icon || '🔮'} ${out?.name || '符文'}（${tok.name}）</span>`;
        }

        // 4) 底部 64px 触控双大按钮
        els.strike.classList.remove('is-danger');
        if (forgeSession.phase === 'prepare') {
            els.claim.hidden = true;
            els.claim.style.display = 'none';
            els.strike.disabled = !hasEnoughFuel;
            if (!hasEnoughFuel) {
                els.strike.innerHTML = `<span>空炉无法成符 · 需 ${RUNE_FORGE_FRAGMENT_COST} 💎</span><span class="raf-btn-sub">当前仅持有 ${frags} 局内碎片</span>`;
            } else {
                const catTag = forgeSession.catalysts.length > 0 ? ` · ${forgeSession.catalysts.length} 催化` : ' · 等权随机';
                els.strike.innerHTML = `<span>🔥 投入 ${RUNE_FORGE_FRAGMENT_COST} 💎 点燃锻炉</span><span class="raf-btn-sub">2–3锤塑形成符${catTag}</span>`;
            }
        } else if (forgeSession.phase === 'stage1') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = false;
            els.strike.innerHTML = `<span>⚒️ 挥锤锻打</span><span class="raf-btn-sub">进度 ${forgeSession.qualityScore}/100 · 炉温 ${'🔥'.repeat(Math.max(0, forgeSession.furnaceHeat))}</span>`;
            els.claim.disabled = true;
            els.claim.innerHTML = `<span>✅ 收锤落袋</span><span class="raf-btn-sub">达 100 分解锁</span>`;
        } else if (forgeSession.phase === 'stage2') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = false;
            els.strike.classList.add('is-danger');
            const nextT = forgeSession.overforgeTier + 1;
            const nextCfg = STAGE2_OVERFORGE_CURVE[nextT - 1];
            const pctStr = nextCfg ? `${(nextCfg.width * 100).toFixed(nextT === 4 ? 1 : 0)}%` : '';
            els.strike.innerHTML = `<span>⚒️ 超锻 +${nextT} (${pctStr})</span><span class="raf-btn-sub">命中蜕变 · 砸偏全毁!</span>`;
            els.claim.disabled = !forgeSession.canClaim;
            const r = forgeSession.currentRune;
            const dots = '◆'.repeat(Math.max(1, Math.min(3, r?.level || 1)));
            els.claim.innerHTML = `<span>✅ 收锤落袋</span><span class="raf-btn-sub">${r?.icon || '🔮'} ${r?.name || '符文'} ${dots}</span>`;
        } else if (forgeSession.phase === 'masterwork') {
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = true;
            els.strike.innerHTML = `<span>👑 神匠绝品已成</span><span class="raf-btn-sub">T4 封顶淬火</span>`;
            els.claim.disabled = false;
            const r = forgeSession.currentRune;
            const dots = '◆'.repeat(Math.max(1, Math.min(3, r?.level || 1)));
            els.claim.innerHTML = `<span>✅ 荣耀封炉落袋</span><span class="raf-btn-sub">${r?.icon || '🔮'} ${r?.name || '符文'} ${dots}</span>`;
        } else {
            // shattered | claimed
            els.claim.hidden = false;
            els.claim.style.display = 'flex';
            els.strike.disabled = !hasEnoughFuel;
            els.strike.innerHTML = hasEnoughFuel
                ? `<span>🔥 再起一炉 (${RUNE_FORGE_FRAGMENT_COST}💎)</span><span class="raf-btn-sub">当前余 ${frags} 💎</span>`
                : `<span>碎片不足 · 需 ${RUNE_FORGE_FRAGMENT_COST} 💎</span><span class="raf-btn-sub">当前余 ${frags} 💎</span>`;
            els.claim.disabled = false;
            els.claim.innerHTML = `<span>返回</span><span class="raf-btn-sub">离开锻铁台</span>`;
        }
    };

    const doResetForAnotherForge = () => {
        const fresh = createRuneForgeSession({ maxCatalysts: RUNE_FORGE_MAX_CATALYSTS });
        Object.assign(forgeSession, fresh);
        stagedItems.length = 0;
        uiState.shatterTimer = 0;
        uiState.ashPieces = [];
        audio.playUiClick('tap');
        renderDom();
    };

    const doIgnite = () => {
        if (forgeSession.phase !== 'prepare') return;
        const res = igniteRuneForge(forgeSession, game);
        if (!res.ok) {
            audio.playUiClick('cancel');
            showToast(`需要 ${RUNE_FORGE_FRAGMENT_COST} 局内碎片方可点燃锻炉`);
            renderDom();
            return;
        }
        consumeStagedCatalysts();
        uiState.lockUntilMs = performance.now() + 260;
        uiState.flashAlpha = 0.55;
        uiState.flashColor = '#fb923c';
        audio.playAnvilIgnite(forgeSession.catalysts.length);
        game.ui_updateRunFragments?.({ pulse: false, delta: 0 });
        renderDom();
    };

    const doClaim = () => {
        if (forgeSession.phase === 'shattered' || forgeSession.phase === 'claimed') {
            closeRuneAnvilForge(game);
            if (uiState.didCompleteAnyForge && typeof options.onComplete === 'function') {
                options.onComplete(forgeSession.claimedOutput || null);
            } else if (typeof options.onCancel === 'function') {
                options.onCancel();
            }
            return;
        }
        const res = claimForgedRune(forgeSession, game);
        if (!res.ok) return;
        uiState.didCompleteAnyForge = true;
        audio.playAnvilQuenchUpgrade(forgeSession.overforgeTier);
        uiState.flashAlpha = 0.72;
        uiState.flashColor = '#6ee7b7';
        const W = els.canvas.clientWidth || 340;
        const H = els.canvas.clientHeight || 220;
        spawnAnvilSparks(W * 0.5, H * 0.44, '#6ee7b7', 24, 210);
        pushFloat(W * 0.5, H * 0.28, `✨ 落袋：${res.output.name}`, '#a7f3d0');
        game.ui_updateRuneGrid?.({ announceUnlocks: false });
        game.sys_saveRunState?.();
        renderDom();
    };

    const doStrike = () => {
        if (forgeSession.phase === 'prepare') {
            doIgnite();
            return;
        }
        if (forgeSession.phase === 'shattered' || forgeSession.phase === 'claimed') {
            doResetForAnotherForge();
            return;
        }
        if (forgeSession.phase !== 'stage1' && forgeSession.phase !== 'stage2') return;

        // 240ms 防双击自杀锁
        const now = performance.now();
        if (now < uiState.lockUntilMs) return;
        uiState.lockUntilMs = now + RUNE_FORGE_LOCK_MS;

        const cursorPos = computePendulumPosition(forgeSession.pendulumPhase);
        const res = strikeRuneAnvil(forgeSession, cursorPos);
        if (!res.ok) return;

        const W = els.canvas.clientWidth || 340;
        const H = els.canvas.clientHeight || 220;
        const cx = W * 0.5;
        const cy = H * 0.46;

        uiState.hammerSwing = 1.0;
        uiState.anvilShake = 1.0;

        if (res.outcome === 'shattered') {
            uiState.didCompleteAnyForge = true;
            uiState.shatterTimer = 0.01;
            uiState.flashAlpha = 0.75;
            uiState.flashColor = '#ef4444';
            audio.playAnvilShatter();
            spawnShatterAsh(cx, cy);
            pushFloat(cx, cy - 30, '💥 锻毁！化为冷灰', '#fca5a5');
            game.sys_saveRunState?.();
        } else if (res.outcome === 'cooled') {
            uiState.flashAlpha = 0.35;
            uiState.flashColor = '#94a3b8';
            audio.playAnvilStage1Cool();
            spawnAnvilSparks(cx, cy, '#94a3b8', 8, 95);
            pushFloat(cx, cy - 26, `炉温 -1（余 ${res.heatLeft}）`, '#cbd5e1');
        } else if (res.outcome === 'shaping_hit') {
            const strikeIdx = Math.max(0, forgeSession.stage1Strikes - 1);
            audio.playAnvilStrike(strikeIdx, res.isCritical);
            uiState.flashAlpha = res.isCritical ? 0.55 : 0.34;
            uiState.flashColor = res.isCritical ? '#fde9a6' : '#fb923c';
            spawnAnvilSparks(cx, cy, res.isCritical ? '#fff3c8' : '#fb923c', res.isCritical ? 22 : 14, 200);
            uiState.shockwaves.push({ x: cx, y: cy, r: 10, maxR: res.isCritical ? 78 : 54, color: res.isCritical ? '#fde9a6' : '#fb923c', life: 1 });
            pushFloat(cx, cy - 30, res.isCritical ? `✨ 极淬 +${res.gained}` : `⚒️ 精准 +${res.gained}`, res.isCritical ? '#fff3c8' : '#fde9a6');
        } else if (res.outcome === 'qualified') {
            audio.playAnvilStrike(2, res.isCritical);
            audio.playAnvilQuenchUpgrade(0);
            uiState.flashAlpha = 0.68;
            uiState.flashColor = '#efc75a';
            spawnAnvilSparks(cx, cy, '#efc75a', 26, 220);
            uiState.shockwaves.push({ x: cx, y: cy, r: 12, maxR: 92, color: '#efc75a', life: 1 });
            pushFloat(cx, cy - 36, `✨ 塑形达成 · ${res.rune.name}`, '#fef3c7');
        } else if (res.outcome === 'overforged') {
            audio.playAnvilStrike(2 + res.tier, res.isCritical);
            audio.playAnvilQuenchUpgrade(res.tier);
            const tok = RUNE_RARITY_FRAME_TOKENS[res.rune.rarity] || RUNE_RARITY_FRAME_TOKENS.rare;
            uiState.flashAlpha = 0.72;
            uiState.flashColor = tok.border;
            spawnAnvilSparks(cx, cy, tok.border, 24 + res.tier * 4, 240);
            uiState.shockwaves.push({ x: cx, y: cy, r: 12, maxR: 95 + res.tier * 10, color: tok.border, life: 1 });
            pushFloat(cx, cy - 36, `${res.isCritical ? '✦ 极淬蜕变！' : '⚒️ 蜕变跃升！'} ${res.rune.name}`, tok.text);
        } else if (res.outcome === 'masterwork') {
            audio.playAnvilStrike(7, true);
            audio.playAnvilQuenchUpgrade(4);
            uiState.flashAlpha = 0.92;
            uiState.flashColor = '#fff3c8';
            spawnAnvilSparks(cx, cy, '#efc75a', 40, 270);
            uiState.shockwaves.push({ x: cx, y: cy, r: 14, maxR: 135, color: '#efc75a', life: 1 });
            pushFloat(cx, cy - 36, `👑 神匠绝品 · ${res.rune.name}`, '#fff3c8');
            // T4 自动荣耀封炉落袋（留 380ms 沉浸展示后若未手动点则自动落袋）
            setTimeout(() => {
                if (activeAnvilSessions.get(game) === uiState && forgeSession.phase === 'masterwork') {
                    doClaim();
                }
            }, 420);
        }

        renderDom();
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
    els.claim.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (els.claim.disabled) return;
        doClaim();
    });

    els.codex.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick('tap');
        game.ui_openTruthBook?.({ fromOverlay: true, entryId: 'truth_core_rune_anvil' });
    });

    els.close.addEventListener('click', (e) => {
        e.stopPropagation();
        if (forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2') {
            const now = performance.now();
            if (now > uiState.abandonConfirmUntil) {
                uiState.abandonConfirmUntil = now + 2600;
                audio.playUiClick('cancel');
                showToast(forgeSession.canClaim
                    ? '锻打进行中！建议点「✅ 收锤落袋」，再点左上角将弃胚归零'
                    : '锻打进行中！再点一次左上角将弃胚离炉（不退碎片）');
                return;
            }
            abandonRuneForge(forgeSession);
            uiState.didCompleteAnyForge = true;
            game.sys_saveRunState?.();
        }
        audio.playUiClick('cancel');
        closeRuneAnvilForge(game);
        if (uiState.didCompleteAnyForge && typeof options.onComplete === 'function') {
            options.onComplete(forgeSession.claimedOutput || null);
        } else if (typeof options.onCancel === 'function') {
            options.onCancel();
        }
    });

    // 键盘零延迟绑定（Space / Enter 挥锤并拦截 e.repeat，E 键收锤）
    uiState.onKeyDown = (e) => {
        if (activeAnvilSessions.get(game) !== uiState) return;
        const truthOpen = !!(game._overlayTruthBookOpen || document.querySelector('#phase-truth-book.active-phase'));
        if (truthOpen) return;
        if (e.code === 'Space' || e.code === 'Enter') {
            if (e.repeat) { e.preventDefault(); return; }
            if (forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2') {
                e.preventDefault();
                doStrike();
            }
        } else if (e.code === 'KeyE' && forgeSession.canClaim && (forgeSession.phase === 'stage2' || forgeSession.phase === 'masterwork')) {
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

    // ==================== 60fps 黑曜石铁砧与黄铜摆锤导槽画布渲染 ====================
    const drawFrame = (ts) => {
        if (activeAnvilSessions.get(game) !== uiState) return;
        const rawDt = uiState.lastTs ? Math.min(0.05, (ts - uiState.lastTs) / 1000) : 0.016;
        uiState.lastTs = ts;

        // 跨浮层真理之书或解剖窗开启时严格冻结摆锤时钟 (dt = 0)
        const clockFrozen = !!(
            game._overlayTruthBookOpen
            || document.querySelector('#phase-truth-book.active-phase')
            || document.getElementById('bullet-anatomy-overlay')
        );
        const dt = clockFrozen ? 0 : rawDt;

        // 更新摆锤相位
        if (dt > 0 && (forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2')) {
            const spd = forgeSession.sweetSpot?.speed || 0.72;
            const prevPos = computePendulumPosition(forgeSession.pendulumPhase);
            forgeSession.pendulumPhase = (forgeSession.pendulumPhase + dt * spd * (forgeSession.pendulumDir >= 0 ? 1 : -1) + 2) % 2;
            const curPos = computePendulumPosition(forgeSession.pendulumPhase);
            // 端点折返黄铜节拍器轻“嗒”
            const edgeSign = curPos <= 0.02 ? -1 : (curPos >= 0.98 ? 1 : 0);
            if (edgeSign !== 0 && edgeSign !== uiState.prevEdgeSign) {
                uiState.prevEdgeSign = edgeSign;
                audio.playAnvilPendulumTick(edgeSign);
            } else if (curPos > 0.15 && curPos < 0.85 && Math.abs(curPos - prevPos) > 0.0001) {
                uiState.prevEdgeSign = 0;
            }
        }

        if (uiState.hammerSwing > 0) uiState.hammerSwing = Math.max(0, uiState.hammerSwing - dt * 5.2);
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

        // 背景石室炉膛
        const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
        bgGrad.addColorStop(0, '#0a0c14');
        bgGrad.addColorStop(0.55, forgeSession.phase === 'stage2' ? '#1c1018' : '#131522');
        bgGrad.addColorStop(1, '#08090e');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        // 顶部炉火微晕
        const cx = W * 0.5;
        const railAreaH = 56;
        const chamberH = Math.max(112, H - railAreaH);
        const anvilY = chamberH * 0.68;
        const shakeX = uiState.anvilShake > 0 ? (Math.random() - 0.5) * 6 * uiState.anvilShake : 0;
        const shakeY = uiState.anvilShake > 0 ? (Math.random() - 0.5) * 4 * uiState.anvilShake : 0;

        const heatGlowColor = forgeSession.phase === 'shattered'
            ? 'rgba(127, 29, 29, 0.24)'
            : (forgeSession.phase === 'stage2' ? 'rgba(239, 199, 90, 0.22)' : 'rgba(251, 146, 60, 0.18)');
        const aura = ctx.createRadialGradient(cx, anvilY - 12, 8, cx, anvilY - 12, chamberH * 0.72);
        aura.addColorStop(0, heatGlowColor);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, W, chamberH);

        ctx.save();
        ctx.translate(shakeX, shakeY);

        // 1) 绘制暗黑炼金黑曜石铁砧本体（硬边倒角阶梯，0 柔光塑料感）
        const aw = Math.min(176, W * 0.48);
        // 铁砧底座阴影
        ctx.fillStyle = '#040509';
        ctx.fillRect(cx - aw * 0.52, anvilY + 28, aw * 1.04, 8);
        // 铁砧脚座
        ctx.fillStyle = '#1b202d';
        ctx.fillRect(cx - aw * 0.44, anvilY + 14, aw * 0.88, 16);
        ctx.strokeStyle = '#07060c';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - aw * 0.44, anvilY + 14, aw * 0.88, 16);
        // 铁砧腰身
        ctx.fillStyle = '#252c3d';
        ctx.fillRect(cx - aw * 0.28, anvilY, aw * 0.56, 16);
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
        // 铁砧顶面受光高光棱
        ctx.fillStyle = '#64748b';
        ctx.fillRect(cx - aw * 0.48, anvilY - 5, aw * 0.96, 2);

        // 2) 铁砧中央锻件状态绘制
        const pieceCy = anvilY - 38;
        if (forgeSession.phase === 'prepare') {
            const canIgnite = (Number(game.runFragments) || 0) >= RUNE_FORGE_FRAGMENT_COST;
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = canIgnite ? '#efc75a' : '#606b79';
            ctx.lineWidth = 2;
            ctx.strokeRect(cx - 26, pieceCy - 26, 52, 52);
            ctx.setLineDash([]);
            ctx.fillStyle = canIgnite ? '#fef3c7' : '#e2e8f0';
            ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(canIgnite ? '待点火塑胚' : '空炉 · 需12💎', cx, pieceCy);
            ctx.restore();
        } else if (forgeSession.phase === 'stage1') {
            // 炙热红铁胚（随进度由暗红 → 亮橙 → 炽金）
            const prog = Math.min(1, forgeSession.qualityScore / forgeSession.qualifyTarget);
            const pulse = 0.5 + 0.5 * Math.sin(ts * 0.008);
            const billetW = 54 - prog * 6;
            const billetH = 34 + prog * 14;
            const bx = cx - billetW / 2;
            const by = anvilY - 8 - billetH;

            ctx.fillStyle = prog > 0.65 ? '#f59e0b' : (prog > 0.3 ? '#ea580c' : '#b91c1c');
            ctx.fillRect(bx, by, billetW, billetH);
            ctx.fillStyle = prog > 0.65 ? '#fff3c8' : '#fdba74';
            ctx.globalAlpha = 0.45 + pulse * 0.35;
            ctx.fillRect(bx + 4, by + 4, billetW - 8, billetH * 0.42);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = '#07060c';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, by, billetW, billetH);

            // 顶部进度与炉温状态行
            ctx.fillStyle = '#fef3c7';
            ctx.font = '900 12px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`塑形进度 ${forgeSession.qualityScore} / ${forgeSession.qualifyTarget}`, cx, 18);

            // 进度条
            const barW = Math.min(180, W * 0.52);
            ctx.fillStyle = '#161b28';
            ctx.fillRect(cx - barW / 2, 26, barW, 8);
            ctx.fillStyle = prog >= 0.7 ? '#efc75a' : '#fb923c';
            ctx.fillRect(cx - barW / 2 + 1, 27, Math.max(0, (barW - 2) * prog), 6);
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx - barW / 2, 26, barW, 8);
        } else if (forgeSession.phase === 'stage2' || forgeSession.phase === 'masterwork' || forgeSession.phase === 'claimed') {
            const rune = forgeSession.currentRune || forgeSession.claimedOutput;
            if (rune) {
                const tok = RUNE_RARITY_FRAME_TOKENS[rune.rarity] || RUNE_RARITY_FRAME_TOKENS.common;
                const tileS = 58;
                const tx = Math.round(cx - tileS / 2);
                const ty = Math.round(anvilY - 12 - tileS);
                const breath = Math.sin(ts * 0.006);

                // 外环稀有度辉光（传说/史诗环绕微光点）
                if (rune.rarity === 'epic' || rune.rarity === 'legendary') {
                    const orbCount = rune.rarity === 'legendary' ? 6 : 4;
                    for (let k = 0; k < orbCount; k++) {
                        const ang = ts * 0.0022 + (Math.PI * 2 * k) / orbCount;
                        const ox = cx + Math.cos(ang) * (tileS * 0.68);
                        const oy = (ty + tileS * 0.5) + Math.sin(ang) * (tileS * 0.58);
                        ctx.fillStyle = tok.pipFill;
                        ctx.fillRect(Math.round(ox - 1.5), Math.round(oy - 1.5), 3, 3);
                    }
                }

                // 符文金属底框（严格零 "L1" 贴字！）
                ctx.fillStyle = tok.bg;
                ctx.fillRect(tx, ty, tileS, tileS);
                ctx.strokeStyle = tok.border;
                ctx.lineWidth = rune.rarity === 'legendary' ? 3 : 2;
                ctx.strokeRect(tx, ty, tileS, tileS);
                ctx.strokeStyle = tok.borderInner;
                ctx.lineWidth = 1;
                ctx.strokeRect(tx + 3, ty + 3, tileS - 6, tileS - 6);

                // 传说皇冠缺口与稀有四角铆钉
                if (rune.rarity !== 'common') {
                    const rv = [[tx + 4, ty + 4], [tx + tileS - 6, ty + 4], [tx + 4, ty + tileS - 6], [tx + tileS - 6, ty + tileS - 6]];
                    ctx.fillStyle = tok.border;
                    for (const [rx, ry] of rv) ctx.fillRect(rx, ry, 2, 2);
                }

                // 符文位图或图标
                const img = getRuneImg(rune.id);
                if (img && img.complete && img.naturalWidth > 0) {
                    ctx.imageSmoothingEnabled = false;
                    ctx.drawImage(img, tx + 11, ty + 7, tileS - 22, tileS - 22);
                } else {
                    ctx.font = '26px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(rune.icon || '🔮', cx, ty + tileS * 0.44 + breath * 1.2);
                }

                // 底部内嵌 1–3 颗微光宝石点数（零文字！）
                drawRuneGemPipsCanvas(ctx, cx, ty + tileS - 6, rune.level, rune.rarity);

                // 顶部符文名称 + 属性层数芯片 + 可激活词条提醒
                const statMeta = STAT_DISPLAY[rune.element] || { name: rune.element, icon: '' };
                const totalLayers = (rune.baseStatPerLevel || 1) * (rune.level || 1);
                ctx.fillStyle = tok.text;
                ctx.font = '900 12.5px "Microsoft YaHei", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillText(`${rune.name} · ${statMeta.icon}${statMeta.name}+${totalLayers}`, cx, 8);

                if (forgeSession.phase === 'stage2') {
                    ctx.fillStyle = '#fca5a5';
                    ctx.font = '800 10.5px "Microsoft YaHei", sans-serif';
                    ctx.fillText(`下锤 T${forgeSession.overforgeTier + 1} · ⚠ 失手全毁归零`, cx, 25);
                } else {
                    const matchRws = getPotentialNewRunewords(game, rune);
                    if (matchRws.length > 0) {
                        ctx.fillStyle = '#a7f3d0';
                        ctx.font = '800 10.5px "Microsoft YaHei", sans-serif';
                        ctx.fillText(`✨ 可激活词条：${matchRws[0].name}`, cx, 25);
                    }
                }
            }
        } else if (forgeSession.phase === 'shattered') {
            // 锻毁冷灰废渣 + 硬朗红金横幅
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
            ctx.fillText('💥 锻毁 · 化为冷灰', cx, bannerY + 19);
        }

        // 3) 悬停锻铁大锤（落锤瞬间砸下回弹）
        if (forgeSession.phase === 'stage1' || forgeSession.phase === 'stage2') {
            const swingAng = uiState.hammerSwing > 0
                ? -0.85 + Math.sin(uiState.hammerSwing * Math.PI) * 1.15
                : -0.45 + Math.sin(ts * 0.005) * 0.08;
            ctx.save();
            ctx.translate(cx + 58, anvilY - 46);
            ctx.rotate(swingAng);
            // 锤柄
            ctx.fillStyle = '#785028';
            ctx.fillRect(-4, -4, 42, 7);
            ctx.strokeStyle = '#07060c';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-4, -4, 42, 7);
            // 锻铁锤头
            ctx.fillStyle = '#475569';
            ctx.fillRect(-16, -15, 22, 30);
            ctx.fillStyle = '#c49a45';
            ctx.fillRect(-16, -15, 22, 4);
            ctx.strokeRect(-16, -15, 22, 30);
            ctx.restore();
        }

        // 4) 火花与冲击波
        for (let i = uiState.shockwaves.length - 1; i >= 0; i--) {
            const sw = uiState.shockwaves[i];
            sw.life -= dt * 2.8;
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
            ctx.font = '900 13px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#07060c';
            ctx.strokeText(ft.text, ft.x, ft.y - prog * 22);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, ft.x, ft.y - prog * 22);
            ctx.restore();
        }

        ctx.restore(); // end shake

        // 5) 底部精准锻打摆锤导槽（60fps 零抖动）
        const railPadX = 14;
        const railW = Math.max(120, W - railPadX * 2);
        const railY = chamberH + 18;
        const railH = 22;

        // 分隔背景
        ctx.fillStyle = '#0e121d';
        ctx.fillRect(0, chamberH, W, railAreaH);
        ctx.fillStyle = '#2b3344';
        ctx.fillRect(0, chamberH, W, 2);

        // 导槽标题提示
        const sp = forgeSession.sweetSpot || STAGE1_STRIKE_CURVE[0];
        const wPct = ((sp.width || 0.48) * 100).toFixed(sp.width < 0.1 ? 1 : 0);
        ctx.fillStyle = forgeSession.phase === 'stage2' ? '#fecaca' : '#fde9a6';
        ctx.font = '800 10.5px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const headerLeft = forgeSession.phase === 'prepare'
            ? '精准槽预览 (第1锤 48%)'
            : (forgeSession.phase === 'stage1'
                ? `阶段一塑形 · 第 ${forgeSession.stage1Strikes + 1} 锤`
                : (forgeSession.phase === 'stage2'
                    ? `超锻 +${forgeSession.overforgeTier + 1} · ⚠ 砸偏即全毁`
                    : (forgeSession.phase === 'shattered' ? '锻炉已碎裂' : '淬火封炉完成')));
        ctx.fillText(headerLeft, railPadX, chamberH + 4);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`精准 ${wPct}% · ${(sp.speed || 0.72).toFixed(2)}×`, W - railPadX, chamberH + 4);

        // 导槽底色（阶段二区域外为暗红碎裂危险底）
        ctx.fillStyle = forgeSession.phase === 'stage2' ? '#2c1015' : '#141926';
        ctx.fillRect(railPadX, railY, railW, railH);

        // 阶段二危险斜纹
        if (forgeSession.phase === 'stage2') {
            ctx.save();
            ctx.beginPath();
            ctx.rect(railPadX, railY, railW, railH);
            ctx.clip();
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.25)';
            ctx.lineWidth = 2;
            for (let hx = railPadX - railH; hx < railPadX + railW + railH; hx += 10) {
                ctx.beginPath();
                ctx.moveTo(hx, railY + railH);
                ctx.lineTo(hx + railH, railY);
                ctx.stroke();
            }
            ctx.restore();
        }

        // 高亮收缩精准区间 (Sweet Spot) + 中央 25% 极淬核心 (Perfect Core)
        const swCenter = sp.center ?? 0.5;
        const swW = sp.width ?? 0.48;
        const swLeft = railPadX + Math.max(0, swCenter - swW * 0.5) * railW;
        const swRight = railPadX + Math.min(1, swCenter + swW * 0.5) * railW;
        ctx.fillStyle = forgeSession.phase === 'stage2' ? '#b45309' : '#0f766e';
        ctx.fillRect(swLeft, railY + 1, Math.max(2, swRight - swLeft), railH - 2);
        ctx.strokeStyle = forgeSession.phase === 'stage2' ? '#fde047' : '#5eead4';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(swLeft, railY + 1, Math.max(2, swRight - swLeft), railH - 2);

        const coreW = swW * (sp.coreRatio || 0.25);
        const coreLeft = railPadX + Math.max(0, swCenter - coreW * 0.5) * railW;
        const coreRight = railPadX + Math.min(1, swCenter + coreW * 0.5) * railW;
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(coreLeft, railY + 1, Math.max(2, coreRight - coreLeft), railH - 2);

        // 导槽锻铁外框
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2;
        ctx.strokeRect(railPadX, railY, railW, railH);

        // 黄铜摆锤游标指针（60fps）
        const curNorm = computePendulumPosition(forgeSession.pendulumPhase);
        const needleX = railPadX + curNorm * railW;
        ctx.fillStyle = '#07060c';
        ctx.fillRect(Math.round(needleX - 3), railY - 3, 6, railH + 6);
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(Math.round(needleX - 1.5), railY - 2, 3, railH + 4);
        // 指针下方黄铜三角箭头
        ctx.beginPath();
        ctx.moveTo(needleX, railY + railH + 1);
        ctx.lineTo(needleX - 6, railY + railH + 10);
        ctx.lineTo(needleX + 6, railY + railH + 10);
        ctx.closePath();
        ctx.fillStyle = '#efc75a';
        ctx.fill();
        ctx.strokeStyle = '#07060c';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // 落锤瞬闪蒙层
        if (uiState.flashAlpha > 0.01) {
            ctx.fillStyle = uiState.flashColor;
            ctx.globalAlpha = uiState.flashAlpha * 0.32;
            ctx.fillRect(0, 0, W, H);
            ctx.globalAlpha = 1;
        }

        ctx.restore();
        uiState.rafId = requestAnimationFrame(drawFrame);
    };

    renderDom();
    uiState.rafId = requestAnimationFrame(drawFrame);
    return true;
}
