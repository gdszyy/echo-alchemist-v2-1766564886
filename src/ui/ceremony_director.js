/**
 * src/ui/ceremony_director.js — Ver 15.3 独立演出总线 (Ceremony Director)
 *
 * 职责：
 * - 统一调度全站过场/仪式演出（Boss 登场、Boss 破绽击破、Boss 狂暴、终局结算前演出等）
 * - 严格分层：挂载 document.body，带 data-ceremony-overlay="true"，zIndex 强制钳位在 [7100, 7400]
 * - G3 全事件止泡 + 80ms 尾窗吸收，防止穿透至 Canvas 或底层 UI
 * - grand 级演出默认带 120ms 防误触窗，随后支持轻点 / Esc / Space / Enter 即时跳过并幂等执行 onCommit()
 * - PauseLease 自动申请与 finally 释放，BGM 闪避配对调用，prefers-reduced-motion 自动压缩至 <=450ms
 */

import { Z_INDEX } from './kit/tokens.js';
import { audio } from '../audio.js';

export const CEREMONY_TIER = Object.freeze({
    MICRO: 'micro',
    MID: 'mid',
    GRAND: 'grand',
});

export const CEREMONY_PRIORITY = Object.freeze({
    AMBIENT: 10,
    ROUND: 30,
    MERCHANT: 40,
    COMBAT_PEAK: 60,
    BOSS: 80,
    FINALE: 100,
});

const Z_MIN = 7100;
const Z_MAX = 7400;
const TAIL_ABSORB_MS = 80;
const DEFAULT_SKIP_GUARD_MS = 120;
const REDUCED_MOTION_CAP_MS = 450;

function clampZIndex(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return Z_INDEX.CEREMONY_STAGE || 7250;
    return Math.max(Z_MIN, Math.min(Z_MAX, Math.round(n)));
}

function isReducedMotion() {
    try {
        return typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

class CeremonyDirector {
    constructor() {
        this._active = null;
        this._seq = 0;
        this._tailOverlays = new Set();
    }

    hasActiveCeremony(game = null) {
        if (!this._active) return false;
        if (game && this._active.game && this._active.game !== game) return false;
        return !this._active.settled;
    }

    dismissAll(game = null, reason = 'dismiss') {
        const cur = this._active;
        if (cur && (!game || !cur.game || cur.game === game)) {
            cur.finish(reason, { skipped: reason !== 'complete', suppressCommit: reason === 'reset' });
        }
        if (typeof document !== 'undefined') {
            for (const el of Array.from(this._tailOverlays)) {
                try { el.remove?.(); } catch { /* ignore */ }
                this._tailOverlays.delete(el);
            }
            if (typeof document.querySelectorAll === 'function') {
                document.querySelectorAll('[data-ceremony-overlay="true"]').forEach((el) => {
                    if (el?.dataset?.ceremonyClosing === 'true') return;
                    try { el.remove?.(); } catch { /* ignore */ }
                });
            }
        }
    }

    /**
     * 播放一次独立演出。
     * @param {Object|null} game
     * @param {Object} spec
     * @returns {Object|null} 演出句柄
     */
    play(game, spec = {}) {
        const tier = spec.tier || CEREMONY_TIER.MID;
        const priority = Number.isFinite(Number(spec.priority)) ? Number(spec.priority) : CEREMONY_PRIORITY.COMBAT_PEAK;
        const id = spec.id || `ceremony-${++this._seq}`;

        // 优先级仲裁：若当前有更高优先级且未结束的演出，拒绝低优先级抢占
        if (this._active && !this._active.settled) {
            if (priority < this._active.priority) {
                return null;
            }
            this._active.finish('preempted', { skipped: true });
        }

        const reduced = isReducedMotion();
        const rawDuration = Math.max(180, Number(spec.durationMs) || (tier === CEREMONY_TIER.GRAND ? 1650 : 900));
        const durationMs = reduced ? Math.min(rawDuration, REDUCED_MOTION_CAP_MS) : rawDuration;
        const skipGuardMs = spec.skipGuardMs != null
            ? Math.max(0, Number(spec.skipGuardMs))
            : (tier === CEREMONY_TIER.GRAND ? DEFAULT_SKIP_GUARD_MS : 0);
        const skippable = spec.skippable != null ? !!spec.skippable : (tier === CEREMONY_TIER.GRAND);
        const shouldPause = spec.pause != null ? !!spec.pause : (tier === CEREMONY_TIER.GRAND);
        const shouldDuck = spec.duckBgm !== false && (tier === CEREMONY_TIER.GRAND || spec.duckBgm === true);

        const defaultZ = tier === CEREMONY_TIER.MICRO
            ? (Z_INDEX.CEREMONY_COMBAT_FX || 7150)
            : (Z_INDEX.CEREMONY_STAGE || 7250);
        const zIndex = clampZIndex(spec.zIndex ?? defaultZ);

        // 幂等提交回调
        let committed = false;
        const commitOnce = (meta = {}) => {
            if (committed) return;
            committed = true;
            if (typeof spec.onCommit === 'function') {
                try {
                    spec.onCommit(meta);
                } catch (err) {
                    console.warn('[ceremonyDirector] onCommit error:', err);
                }
            }
        };

        // 无 DOM 环境兜底（如 Node 单测或极简 mock）
        if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function' || typeof document.body.appendChild !== 'function') {
            if (spec.commitOnHeadless !== false) {
                commitOnce({ skipped: false, headless: true, reason: 'headless' });
            }
            return {
                id,
                tier,
                priority,
                dismiss: (reason = 'dismiss') => commitOnce({ skipped: true, reason }),
            };
        }

        const token = `ceremony:${id}:${++this._seq}`;
        let pauseToken = null;
        if (shouldPause && game && typeof game.sys_acquirePauseLease === 'function') {
            try {
                pauseToken = game.sys_acquirePauseLease(token);
            } catch {
                pauseToken = null;
            }
        }

        if (shouldDuck && typeof audio?.acquireCeremonyDuck === 'function') {
            try {
                audio.acquireCeremonyDuck(token, {
                    targetGain: spec.duckGain ?? (tier === CEREMONY_TIER.GRAND ? 0.32 : 0.5),
                    cutoffHz: spec.duckCutoffHz ?? 1600,
                });
            } catch { /* ignore */ }
        }

        const overlay = document.createElement('div');
        overlay.className = `alch-ceremony-overlay is-tier-${tier} ${spec.className || ''}`.trim();
        if (!overlay.dataset) overlay.dataset = {};
        overlay.dataset.ceremonyOverlay = 'true';
        overlay.dataset.ceremonyId = String(id);
        overlay.dataset.ceremonyTier = tier;
        overlay.setAttribute?.('role', spec.blocking === false ? 'status' : 'dialog');
        overlay.setAttribute?.('aria-live', 'assertive');
        if (overlay.style) {
            overlay.style.cssText = [
                'position:fixed',
                'inset:0',
                `z-index:${zIndex}`,
                'display:flex',
                'align-items:center',
                'justify-content:center',
                `pointer-events:${spec.blocking === false && !skippable ? 'none' : 'auto'}`,
                'user-select:none',
                '-webkit-user-select:none',
                'opacity:0',
                `transition:opacity ${reduced ? 80 : 140}ms ease`,
            ].join(';');
        }

        if (typeof spec.render === 'function') {
            const content = spec.render({ overlay, tier, reduced, durationMs });
            if (typeof content === 'string') {
                overlay.innerHTML = content;
            } else if (typeof Node !== 'undefined' && content instanceof Node) {
                overlay.appendChild(content);
            }
        } else {
            overlay.innerHTML = buildDefaultCeremonyHtml(spec, skippable);
        }

        document.body.appendChild(overlay);
        // 触发进场淡入
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                if (!state.settled && overlay.style) overlay.style.opacity = '1';
            });
        } else if (overlay.style) {
            overlay.style.opacity = '1';
        }

        const startedAt = Date.now();
        let autoTimer = null;
        let tailTimer = null;

        const releaseResources = () => {
            if (autoTimer) {
                clearTimeout(autoTimer);
                autoTimer = null;
            }
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('keydown', onKeyDown, true);
            }
            try {
                if (shouldDuck && typeof audio?.releaseCeremonyDuck === 'function') {
                    audio.releaseCeremonyDuck(token);
                }
            } catch { /* ignore */ }
            try {
                if (pauseToken && game && typeof game.sys_releasePauseLease === 'function') {
                    game.sys_releasePauseLease(pauseToken);
                }
            } finally {
                pauseToken = null;
            }
        };

        const state = {
            id,
            game,
            tier,
            priority,
            settled: false,
            finish: (reason = 'complete', opts = {}) => {
                if (state.settled) return;
                state.settled = true;
                if (this._active === state) {
                    this._active = null;
                }

                try {
                    if (!opts.suppressCommit) {
                        if (opts.skipped && typeof spec.onSkip === 'function') {
                            try {
                                spec.onSkip({ reason });
                            } catch (err) {
                                console.warn('[ceremonyDirector] onSkip error:', err);
                            }
                        }
                        commitOnce({ skipped: !!opts.skipped, reason });
                    }
                } finally {
                    releaseResources();
                }

                // G3 80ms 尾窗吸收：淡出并继续吞掉尾部误触，80ms 后彻底移除
                overlay.dataset.ceremonyClosing = 'true';
                overlay.style.opacity = '0';
                overlay.style.transition = `opacity ${TAIL_ABSORB_MS}ms ease`;
                this._tailOverlays.add(overlay);
                tailTimer = setTimeout(() => {
                    tailTimer = null;
                    this._tailOverlays.delete(overlay);
                    try { overlay.remove(); } catch { /* ignore */ }
                }, TAIL_ABSORB_MS);
            },
        };

        const canSkipNow = () => skippable && (Date.now() - startedAt >= skipGuardMs);

        const onKeyDown = (e) => {
            if (state.settled) return;
            if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
                if (!canSkipNow()) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                state.finish('skip_key', { skipped: true });
            }
        };

        // G3 全事件止泡
        const stopLeak = (e) => {
            e.stopPropagation();
        };
        overlay.addEventListener?.('pointerdown', (e) => {
            stopLeak(e);
            if (state.settled) return;
            if (canSkipNow()) {
                e.preventDefault();
                state.finish('skip_pointer', { skipped: true });
            }
        });
        overlay.addEventListener?.('pointerup', stopLeak);
        overlay.addEventListener?.('mousedown', stopLeak);
        overlay.addEventListener?.('mouseup', stopLeak);
        overlay.addEventListener?.('touchstart', stopLeak, { passive: true });
        overlay.addEventListener?.('touchend', stopLeak, { passive: true });
        overlay.addEventListener?.('click', (e) => {
            stopLeak(e);
            if (state.settled) return;
            if (canSkipNow()) {
                e.preventDefault();
                state.finish('skip_click', { skipped: true });
            }
        });

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && skippable) {
            window.addEventListener('keydown', onKeyDown, true);
        }

        this._active = state;
        autoTimer = setTimeout(() => {
            state.finish('complete', { skipped: false });
        }, durationMs);

        return {
            id,
            tier,
            priority,
            dismiss: (reason = 'dismiss') => state.finish(reason, { skipped: reason !== 'complete' }),
        };
    }
}

function buildDefaultCeremonyHtml(spec, skippable) {
    const accent = spec.accent || '#d4a644';
    const kicker = escapeHtml(spec.kicker || '炼金仪式');
    const title = escapeHtml(spec.title || '');
    const subtitle = escapeHtml(spec.subtitle || '');
    const badge = spec.badge ? `<div style="display:inline-block;padding:3px 10px;border:1px solid ${accent};background:#141923;color:${accent};font-size:11px;font-weight:700;letter-spacing:0.12em;margin-bottom:8px;">${escapeHtml(spec.badge)}</div>` : '';
    const skipHint = skippable
        ? '<div style="margin-top:12px;font-size:11px;color:#cbd3dc;letter-spacing:0.08em;">轻点屏幕 / Space / Esc 跳过</div>'
        : '';

    return `
        <div style="position:relative;max-width:min(92vw,420px);width:100%;padding:20px 22px;background:linear-gradient(180deg,rgba(20,25,35,0.96),rgba(12,11,20,0.98));border:2px solid ${accent};box-shadow:0 0 36px rgba(0,0,0,0.85),inset 0 1px 0 rgba(253,233,166,0.18);text-align:center;color:#f0f3f5;">
            ${badge}
            <div style="font-size:11px;color:#f3dfaa;letter-spacing:0.22em;text-transform:uppercase;margin-bottom:6px;">${kicker}</div>
            <div style="font-size:22px;font-weight:800;color:#f0f3f5;letter-spacing:0.06em;line-height:1.25;text-shadow:0 2px 10px rgba(0,0,0,0.85);">${title}</div>
            ${subtitle ? `<div style="margin-top:8px;font-size:13px;color:#cbd3dc;line-height:1.45;">${subtitle}</div>` : ''}
            ${skipHint}
        </div>
    `;
}

export const ceremonyDirector = new CeremonyDirector();

/**
 * Boss 登场大仪式演出
 */
export function playBossEntranceCeremony(game, boss, { onSkipDrop } = {}) {
    if (!boss) return null;
    const isBig = !!boss.isBigBoss;
    const bossName = boss.bossName || '深渊首领';
    const bossId = boss.bossType || boss.bossId || 'boss';

    try {
        audio.playBossEntrance?.(bossId, isBig);
    } catch { /* ignore */ }

    return ceremonyDirector.play(game, {
        id: `boss-entrance-${bossId}`,
        tier: CEREMONY_TIER.GRAND,
        priority: CEREMONY_PRIORITY.BOSS,
        zIndex: Z_INDEX.CEREMONY_STAGE,
        durationMs: isBig ? 1750 : 1350,
        skipGuardMs: 120,
        skippable: true,
        pause: true,
        duckBgm: true,
        accent: isBig ? '#ef4444' : '#d4a644',
        badge: isBig ? '终局巨像降临' : '区域首领降临',
        kicker: isBig ? 'GRAND BOSS AWAKENING' : 'BOSS ENCOUNTER',
        title: bossName,
        subtitle: isBig ? '深渊炼金炉沸腾，警惕多段词缀与狂暴反扑' : '锁定弱点属性，击破首领破绽护甲',
        onSkip: () => {
            if (typeof onSkipDrop === 'function') {
                onSkipDrop();
            }
        },
        onCommit: ({ skipped } = {}) => {
            if (skipped && typeof onSkipDrop === 'function') {
                onSkipDrop();
            }
        },
    });
}

/**
 * Boss 破绽击破演出
 */
export function playBossBreakCeremony(game, boss) {
    if (!boss) return null;
    const bossName = boss.bossName || '首领';
    return ceremonyDirector.play(game, {
        id: `boss-break-${boss.bossType || 'boss'}`,
        tier: CEREMONY_TIER.MID,
        priority: CEREMONY_PRIORITY.COMBAT_PEAK,
        zIndex: Z_INDEX.CEREMONY_COMBAT_FX,
        durationMs: 820,
        skippable: false,
        blocking: false,
        pause: false,
        duckBgm: true,
        duckGain: 0.48,
        accent: '#fde047',
        badge: '破甲 · 禁疗',
        kicker: 'VULNERABILITY SHATTERED',
        title: `${bossName} 破绽击破！`,
        subtitle: '护盾瓦解，弱点完全暴露',
    });
}

/**
 * Boss 半血/狂暴演出
 */
export function playBossEnrageCeremony(game, boss) {
    if (!boss) return null;
    const bossName = boss.bossName || '首领';
    return ceremonyDirector.play(game, {
        id: `boss-enrage-${boss.bossType || 'boss'}`,
        tier: CEREMONY_TIER.MID,
        priority: CEREMONY_PRIORITY.BOSS,
        zIndex: Z_INDEX.CEREMONY_COMBAT_FX,
        durationMs: 920,
        skippable: false,
        blocking: false,
        pause: false,
        duckBgm: true,
        duckGain: 0.42,
        accent: '#ef4444',
        badge: '狂暴阶段',
        kicker: 'BERSERK OVERDRIVE',
        title: `${bossName} 陷入狂暴！`,
        subtitle: '词缀威能剧增，即刻反击',
    });
}

/**
 * 终局结算前仪式演出（胜利/败北）
 */
export function playRunFinaleCeremony(game, { victory = false, round = 1, onCommit } = {}) {
    const safeRound = Math.max(1, Number(round) || 1);
    try {
        audio.playRunFinale?.(victory ? 'victory' : 'defeat');
    } catch { /* ignore */ }

    return ceremonyDirector.play(game, {
        id: `run-finale-${victory ? 'victory' : 'defeat'}`,
        tier: CEREMONY_TIER.GRAND,
        priority: CEREMONY_PRIORITY.FINALE,
        zIndex: Z_INDEX.CEREMONY_STAGE,
        durationMs: victory ? 1600 : 1200,
        skipGuardMs: 120,
        skippable: true,
        pause: false,
        duckBgm: true,
        duckGain: 0.28,
        accent: victory ? '#f4c856' : '#e8685c',
        badge: victory ? '试炼大成' : '防线陷落',
        kicker: victory ? 'ALCHEMICAL TRIUMPH' : 'SANCTUARY BREACHED',
        title: victory ? `第 ${safeRound} 回合 · 凯旋清算` : `止步第 ${safeRound} 回合`,
        subtitle: victory ? '炼金余烬归炉，正在封存战利品…' : '记录本局炼金轨迹，正在生成战报…',
        onCommit,
    });
}
