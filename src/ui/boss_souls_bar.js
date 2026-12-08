/**
 * src/ui/boss_souls_bar.js — [Ver 16.1] 魂系首领大血条（Dark Souls Boss HP Bar）
 *
 * 特性：
 *  - Boss 在场时于顶栏正下方渲染专属暗金框魂系大血条（pointer-events: none，不遮挡操作）；
 *  - 显示：Boss 称号 · 当前/下回合行动意图 · 移动倒计时 · 鲜红主血条 + 琥珀金延迟削血残影；
 *  - 主血条加厚到 11px 外框（1px 描边 → 9px 实际填充），血量与延迟差一眼可读；
 *  - 真·魂系「停留—急坠」两段延迟条：受伤后延迟条锁定在受伤前宽度 260ms，
 *    随后以 ~1.8 满条/秒的速率干脆急坠到当前血量（不再依赖 CSS 全局慢平滑）；
 *  - 全 10 位 Boss 阶段刻度 notch（Arche 65%/30%；Custos 50%；其余半血 50% + 全 Boss 狂暴阈值）；
 *  - 护盾 / 流光护盾副条 + 破绽蓄积 / 破绽暴露闪光副条；
 *  - 脏检查缓存避免 60fps 无效 DOM 重写，无头测试环境安全。
 */

import { CONFIG } from '../config.js';

const STYLE_ID = 'boss-souls-bar-styles';
const BAR_ID = 'boss-souls-bar';

let _lastSig = '';

/* ── 阶段刻度表 ───────────────────────────────────────────────────────────
 * 每个 notch 都对应真实机制阈值，不臆造：
 *  - 0.20：CONFIG.balance.bossEnrageHpRatio（全 Boss 狂暴线，combat_system 结算用）；
 *  - 0.65 / 0.30：CONFIG.balance.bossConfigs.arche.phases[].hpThreshold（二/三阶段）；
 *  - 0.50：Custos 半血进入 P2 封印轮换（entities/enemy.js: `hp <= maxHp * 0.5`）；
 *  - 其余 Boss 的 0.50：半血狂暴视觉档（pixel/enemy_abilities.js: `hp < maxHp * 0.5` 触发赤红脉动）。
 * 说明：此表只做「显示」，不参与任何战斗结算；解析时还会合并 CONFIG 里真实存在的 phases。
 */
const BOSS_PHASE_NOTCH_TABLE = Object.freeze({
    ignis: Object.freeze([{ pct: 50, label: '半血' }]),
    glacies: Object.freeze([{ pct: 50, label: '半血' }]),
    mikro: Object.freeze([{ pct: 50, label: '半血' }]),
    devourer: Object.freeze([{ pct: 50, label: '半血' }]),
    viridis: Object.freeze([{ pct: 50, label: '半血' }]),
    tesla: Object.freeze([{ pct: 50, label: '半血' }]),
    chimera: Object.freeze([{ pct: 50, label: '半血' }]),
    ouroboros: Object.freeze([{ pct: 50, label: '半血' }]),
    custos: Object.freeze([{ pct: 50, label: '二阶段·封印轮换' }]),
    arche: Object.freeze([
        { pct: 65, label: '二阶段·脉网失控' },
        { pct: 30, label: '三阶段·记忆奇点' },
    ]),
});

/* 魂系延迟条节奏 */
const TRAIL_HOLD_MS = 260;              // 受伤后延迟条停留时长
const TRAIL_DECAY_PCT_PER_SEC = 180;    // 停留结束后的急坠速率（≈1.8 满条/秒）
const TRAIL_LERP = 0.38;                // 每帧额外兜底插值，保证大落差“急坠”手感

let _trailState = { key: '', pct: 100, hpPct: 100, holdUntil: 0, lastTick: 0 };

function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
}

/**
 * 推进延迟条（纯显示层）：受伤 → 停留 260ms 锁定受伤前宽度 → 急坠到当前血量。
 * @returns {number} 延迟条应显示的百分比（恒 >= 当前血量百分比）
 */
function stepBossTrail(key, hpPct, now) {
    const st = _trailState;
    if (st.key !== key) {
        _trailState = { key, pct: hpPct, hpPct, holdUntil: 0, lastTick: now };
        return hpPct;
    }
    if (!(st.lastTick > 0) || now < st.lastTick) st.lastTick = now;
    const dt = Math.min(0.05, Math.max(0, (now - st.lastTick) / 1000));
    st.lastTick = now;

    // 血量回升（回血 / 存档恢复 / 换阶段）→ 延迟条立刻贴回当前血量
    if (hpPct >= st.pct - 0.05) {
        st.pct = hpPct;
        st.hpPct = hpPct;
        st.holdUntil = 0;
        return st.pct;
    }
    // 每一次新的掉血都重新计时 260ms 停留（连续命中时延迟条完全不掉）
    if (hpPct < st.hpPct - 0.05) st.holdUntil = now + TRAIL_HOLD_MS;
    st.hpPct = hpPct;
    if (now < st.holdUntil) return st.pct;

    const byTime = st.pct - TRAIL_DECAY_PCT_PER_SEC * dt;
    const byLerp = st.pct + (hpPct - st.pct) * TRAIL_LERP;
    st.pct = Math.max(hpPct, Math.min(byLerp, byTime));
    return st.pct;
}

function ensureBossSoulsBarStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        #${BAR_ID} {
            position: absolute;
            top: 25px;
            left: 50%;
            transform: translateX(-50%);
            width: min(92%, 376px);
            padding: 2px 9px 3px;
            background: linear-gradient(90deg, rgba(6, 7, 13, 0.10) 0%, rgba(8, 10, 18, 0.84) 14%, rgba(8, 10, 18, 0.86) 86%, rgba(6, 7, 13, 0.10) 100%);
            pointer-events: none;
            z-index: 42;
            display: none;
            flex-direction: column;
            gap: 1.5px;
            box-sizing: border-box;
            user-select: none;
            -webkit-user-select: none;
            font-family: var(--font-pixel, "Microsoft YaHei", "PingFang SC", sans-serif);
        }
        #${BAR_ID}.is-visible {
            display: flex;
        }
        #${BAR_ID} .bsb-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 6px;
            min-width: 0;
        }
        #${BAR_ID} .bsb-name {
            font-size: 11px;
            font-weight: 900;
            line-height: 1.15;
            color: #f5e6c8;
            letter-spacing: 0.04em;
            text-shadow: 0 1px 2px #000, 0 0 6px rgba(180, 130, 50, 0.35);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        #${BAR_ID} .bsb-meta {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
            font-size: 9.5px;
            font-weight: 800;
            font-variant-numeric: tabular-nums;
            color: #e2e8f0;
            text-shadow: 0 1px 2px #000;
        }
        #${BAR_ID} .bsb-intent {
            color: #fde68a;
            white-space: nowrap;
        }
        #${BAR_ID} .bsb-intent.is-exposed {
            color: #67e8f9;
        }
        #${BAR_ID} .bsb-hp-num {
            color: #fecaca;
            white-space: nowrap;
        }
        #${BAR_ID} .bsb-track-wrap {
            position: relative;
            width: 100%;
            height: 11px;
            box-sizing: border-box;
            background: #14090c;
            border: 1px solid #9c7a3c;
            box-shadow: 0 0 0 1px #05060b, inset 0 1px 2px rgba(0, 0, 0, 0.85);
            overflow: hidden;
        }
        #${BAR_ID} .bsb-cap-left,
        #${BAR_ID} .bsb-cap-right {
            position: absolute;
            top: 50%;
            width: 7px;
            height: 7px;
            background: #efc75a;
            border: 1px solid #05060b;
            transform: translateY(-50%) rotate(45deg);
            z-index: 4;
        }
        #${BAR_ID} .bsb-cap-left { left: -4px; }
        #${BAR_ID} .bsb-cap-right { right: -4px; }
        #${BAR_ID} .bsb-trail {
            position: absolute;
            inset: 0 auto 0 0;
            background: linear-gradient(90deg, #b45309 0%, #f59e0b 100%);
            /* 不设 transition：停留/急坠节奏完全由 JS 驱动，避免 CSS 慢平滑糊平落差 */
            z-index: 1;
        }
        #${BAR_ID} .bsb-fill {
            position: absolute;
            inset: 0 auto 0 0;
            background: linear-gradient(180deg, #ef4444 0%, #b91c1c 58%, #7f1d1d 100%);
            box-shadow: inset 0 1px 0 rgba(254, 202, 202, 0.42);
            transition: width 0.12s linear;
            z-index: 2;
        }
        #${BAR_ID}.is-enraged .bsb-fill {
            background: linear-gradient(180deg, #fb923c 0%, #dc2626 55%, #7f1d1d 100%);
        }
        #${BAR_ID} .bsb-notch {
            position: absolute;
            top: 0;
            bottom: 0;
            width: 2px;
            background: linear-gradient(180deg, rgba(253, 230, 138, 0.95) 0%, rgba(154, 108, 42, 0.85) 100%);
            box-shadow: 0 0 0 1px rgba(5, 6, 11, 0.75);
            z-index: 3;
        }
        #${BAR_ID} .bsb-sub-row {
            display: flex;
            align-items: center;
            gap: 6px;
            height: 3px;
        }
        #${BAR_ID} .bsb-sub-track {
            flex: 1 1 0;
            height: 3px;
            background: rgba(15, 23, 42, 0.85);
            border: 1px solid rgba(51, 65, 85, 0.7);
            overflow: hidden;
            position: relative;
        }
        #${BAR_ID} .bsb-sub-shield {
            height: 100%;
            background: linear-gradient(90deg, #38bdf8 0%, #c084fc 100%);
        }
        #${BAR_ID} .bsb-sub-vuln {
            height: 100%;
            background: linear-gradient(90deg, #ca8a04 0%, #facc15 100%);
        }
    `;
    document.head.appendChild(style);
}

function getOrCreateBarEl() {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById(BAR_ID);
    if (el) return el;
    const parent = document.getElementById('game-container') || document.body;
    if (!parent || typeof document.createElement !== 'function') return null;
    ensureBossSoulsBarStyles();
    el = document.createElement('div');
    el.id = BAR_ID;
    el.dataset.bossSoulsBar = 'hidden';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
        <div class="bsb-head">
            <span class="bsb-name"></span>
            <span class="bsb-meta">
                <span class="bsb-intent"></span>
                <span class="bsb-hp-num"></span>
            </span>
        </div>
        <div class="bsb-track-wrap">
            <span class="bsb-cap-left"></span>
            <span class="bsb-cap-right"></span>
            <div class="bsb-trail" style="width:100%;"></div>
            <div class="bsb-fill" style="width:100%;"></div>
            <div class="bsb-notches"></div>
        </div>
        <div class="bsb-sub-row">
            <div class="bsb-sub-track" data-bsb-shield-track><div class="bsb-sub-shield" style="width:0%;"></div></div>
            <div class="bsb-sub-track" data-bsb-vuln-track><div class="bsb-sub-vuln" style="width:0%;"></div></div>
        </div>
    `;
    parent.appendChild(el);
    return el;
}

/**
 * 解析某位 Boss 的阶段刻度：独立 notch 表 + CONFIG 真实 phases + 全 Boss 狂暴线。
 * @returns {Array<{pct:number,label:string}>} 由高到低、去重后的 notch 列表
 */
function getPhaseNotches(bossType) {
    const key = String(bossType || '');
    const out = [];
    const push = (pct, label) => {
        const p = Math.round(Number(pct));
        if (!Number.isFinite(p) || p <= 0 || p >= 100) return;
        if (out.some(n => Math.abs(n.pct - p) <= 1)) return;
        out.push({ pct: p, label: label || '' });
    };

    for (const n of (BOSS_PHASE_NOTCH_TABLE[key] || [])) push(n.pct, n.label);

    const phases = CONFIG.balance?.bossConfigs?.[key]?.phases;
    if (Array.isArray(phases)) {
        for (const ph of phases) {
            const ratio = Number(ph?.hpThreshold);
            if (Number.isFinite(ratio) && ratio > 0 && ratio < 1) {
                push(Math.round(ratio * 100), ph.label || '');
            }
        }
    }

    const enrageRatio = Number(CONFIG.balance?.bossEnrageHpRatio ?? 0.2);
    if (Number.isFinite(enrageRatio) && enrageRatio > 0 && enrageRatio < 1) {
        push(Math.round(enrageRatio * 100), '狂暴');
    }

    out.sort((a, b) => b.pct - a.pct);
    return out;
}

export function hideBossSoulsBar() {
    if (typeof document === 'undefined') return false;
    const el = document.getElementById(BAR_ID);
    if (!el) return false;
    if (el.dataset.bossSoulsBar !== 'hidden') {
        el.classList?.remove?.('is-visible');
        el.dataset.bossSoulsBar = 'hidden';
        _lastSig = '';
    }
    return true;
}

export function updateBossSoulsBar(game) {
    if (typeof document === 'undefined') return false;
    if (!game || game.phase !== 'combat' || game.gameOver) {
        hideBossSoulsBar();
        return false;
    }
    const boss = Array.isArray(game.enemies)
        ? game.enemies.find((e) => e && e.active && e.type === 'boss' && (e.hp || 0) > 0)
        : null;
    if (!boss) {
        hideBossSoulsBar();
        return false;
    }

    const el = getOrCreateBarEl();
    if (!el) return false;

    const maxHp = Math.max(1, Number(boss.maxHp) || 1);
    const hp = Math.max(0, Math.min(maxHp, Number(boss.hp) || 0));
    const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    // 延迟条走本地「停留—急坠」状态机（boss.delayedHp 由 enemy.js 每帧 lerp 0.25，
    // 已被糊平且没有停留期，不再直接用于大血条渲染）。
    const trailKey = `${boss.id || ''}|${boss.bossType || 'boss'}|${Math.round(maxHp)}`;
    const trailPct = Math.max(hpPct, Math.min(100, stepBossTrail(trailKey, hpPct, nowMs())));
    const enrageRatio = CONFIG.balance?.bossEnrageHpRatio ?? 0.2;
    const enraged = Boolean(boss.berserked || (hp / maxHp) < enrageRatio);

    const shieldVal = Math.max(0, Number(boss.shieldCharges) || 0) + Math.max(0, Number(boss.radiantAegis) || 0);
    const shieldRef = Math.max(8, Math.ceil(maxHp * 0.15));
    const shieldPct = shieldVal > 0 ? Math.min(100, Math.max(8, (shieldVal / shieldRef) * 100)) : 0;

    const exposed = (boss._bossVulnerabilityExposedTurns || 0) > 0;
    const vulnProg = Math.max(0, Number(boss.bossVulnerabilityProgress) || 0);
    const vulnThresh = Math.max(1, Number(boss.bossVulnerabilityThreshold) || 3);
    const vulnPct = exposed ? 100 : Math.min(100, (vulnProg / vulnThresh) * 100);

    const cfg = CONFIG.balance?.bossConfigs?.[boss.bossType];
    const bossName = cfg?.name || boss.name || '深渊首领';
    const moveCd = Math.max(0, Math.floor(Number(boss._moveCooldown) || 0));
    const moveTag = moveCd <= 0 ? '👣下回移动' : `👣${moveCd + 1}回`;
    const actIcon = boss.actionIcon || boss._lastBossActionIcon || '⚔️';
    const actName = boss.actionName || boss._lastBossActionName || '蓄势';
    const intentLabel = exposed ? '⚡破绽暴露' : `${actIcon}${actName}·${moveTag}`;

    const sig = `${boss.bossType}|${Math.ceil(hp)}|${Math.ceil(maxHp)}|${Math.round(trailPct)}|${Math.round(shieldPct)}|${Math.round(vulnPct)}|${intentLabel}|${enraged ? 1 : 0}`;
    if (sig === _lastSig && el.dataset.bossSoulsBar === 'visible') {
        return true;
    }
    _lastSig = sig;

    el.classList?.add?.('is-visible');
    el.classList?.toggle?.('is-enraged', enraged);
    el.dataset.bossSoulsBar = 'visible';
    el.dataset.bossType = String(boss.bossType || 'boss');

    const nameEl = el.querySelector('.bsb-name');
    const intentEl = el.querySelector('.bsb-intent');
    const hpNumEl = el.querySelector('.bsb-hp-num');
    const fillEl = el.querySelector('.bsb-fill');
    const trailEl = el.querySelector('.bsb-trail');
    const notchesEl = el.querySelector('.bsb-notches');
    const shieldEl = el.querySelector('.bsb-sub-shield');
    const vulnEl = el.querySelector('.bsb-sub-vuln');

    if (nameEl) {
        nameEl.textContent = bossName;
        // 名称被 ellipsis 截断时用 title 兜底完整称号
        nameEl.setAttribute?.('title', bossName);
        nameEl.title = bossName;
    }
    if (intentEl) {
        intentEl.textContent = intentLabel;
        intentEl.classList?.toggle?.('is-exposed', exposed);
    }
    if (hpNumEl) hpNumEl.textContent = `${Math.ceil(hp)}/${Math.ceil(maxHp)}`;
    if (fillEl) fillEl.style.width = `${hpPct.toFixed(2)}%`;
    if (trailEl) trailEl.style.width = `${trailPct.toFixed(2)}%`;
    if (shieldEl) shieldEl.style.width = `${shieldPct.toFixed(1)}%`;
    if (vulnEl) vulnEl.style.width = `${vulnPct.toFixed(1)}%`;

    const notchKey = String(boss.bossType || '');
    if (notchesEl && notchesEl.dataset.bossType !== notchKey) {
        notchesEl.dataset.bossType = notchKey;
        const notches = getPhaseNotches(notchKey);
        notchesEl.innerHTML = notches.map((n) => (
            `<span class="bsb-notch" data-notch-pct="${n.pct}" data-notch-label="${n.label}" style="left:${n.pct}%;"></span>`
        )).join('');
        const trackEl = el.querySelector('.bsb-track-wrap');
        if (trackEl) {
            trackEl.setAttribute?.('title', notches.length
                ? `阶段阈值：${notches.map(n => `${n.pct}%${n.label ? ` ${n.label}` : ''}`).join(' / ')}`
                : '阶段阈值');
        }
    }
    return true;
}
