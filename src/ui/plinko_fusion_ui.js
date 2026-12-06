/**
 * src/ui/plinko_fusion_ui.js — [v10.0] 全屏移动端「炼金倍率熔炉」交互界面与 60fps 物理动效
 *
 * 彻底取代原生 <dialog> + <select> 表单：
 *   - 顶部：3 枚统一可视化弹药卡（点选主弹/副弹 + 互换主副）+ 彩色副弹拆珠预览条
 *   - 中部：独立深曜石金字塔 8 行标准 Plinko 物理画布（每颗属性珠真实弹跳落入对应倍率槽）
 *   - 底部：磁场偏移控制（天赋解锁）+ 实时增益汇总 + 「🔥 投入熔炉 / ⚡ 瞬间结算 / ✅ 装入弹匣并出战」
 */
import {
    buildPlinkoBoardConfig,
    commitPlinkoFusion,
    dissolveDonorToMarbles,
    getPlinkoFusionContext,
    readPlinkoTalents,
    simulatePlinkoFusion,
    summarizeMarbles,
} from '../plinko_fusion.js';
import { getAttrMeta, renderBulletCardHtml } from './bullet_card.js';
import { showToast } from '../entities.js';

const activeSessions = new WeakMap();

const BUCKET_THEME = {
    0: { fill: '#161e2e', border: '#475569', text: '#64748b', glow: 'rgba(100,116,139,0.25)' },
    1: { fill: '#063d2d', border: '#34d399', text: '#6ee7b7', glow: 'rgba(52,211,153,0.45)' },
    2: { fill: '#572d08', border: '#fbbf24', text: '#fde047', glow: 'rgba(251,191,36,0.55)' },
    3: { fill: '#43146b', border: '#e879f9', text: '#f5d0fe', glow: 'rgba(232,121,249,0.65)' },
    4: { fill: '#5b1236', border: '#fb7185', text: '#ffe4e6', glow: 'rgba(251,113,133,0.75)' },
};

function getBucketTheme(mult) {
    return BUCKET_THEME[Math.min(4, Math.max(0, mult))] || BUCKET_THEME[0];
}

// 轻量 WebAudio 弹珠清脆音效（完全不阻塞主线程，静音/无权限自动降级）
let _audioCtx = null;
function playPlinkoTone(freq, duration = 0.06, type = 'triangle', gainVal = 0.06) {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!_audioCtx) _audioCtx = new Ctx();
        if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {});
        const now = _audioCtx.currentTime;
        const osc = _audioCtx.createOscillator();
        const gain = _audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.01);
    } catch { /* ignore */ }
}

function firstValidPair(context) {
    const valid = context.slots
        .map((slot, idx) => ({ idx, ok: !slot.reason }))
        .filter(x => x.ok)
        .map(x => x.idx);
    if (valid.length < 2) return null;
    return { primary: valid[0], donor: valid[1] };
}

export function closePlinkoFusion(game) {
    const session = activeSessions.get(game);
    if (!session) return;
    activeSessions.delete(game);
    if (session.rafId) cancelAnimationFrame(session.rafId);
    session.root.remove();
    if (session.pause != null) game.sys_releasePauseLease?.(session.pause);
}

/**
 * 打开全屏移动端「炼金倍率熔炉」
 */
export function openPlinkoFusion(game, invoker = null, options = {}) {
    if (activeSessions.has(game) || game.isPaused || game.workshop_trialActive?.()) return false;
    const context = getPlinkoFusionContext(game, options);
    if (!context || context.reason) return false;
    const pair = firstValidPair(context);
    if (!pair) return false;

    const talents = readPlinkoTalents(game);
    const seed = (game.round || 1) * 13 + (game._ammoFusionSeq || 0) * 7 + (game._runLifecycleEpoch || 0);
    const board = buildPlinkoBoardConfig(talents, seed);

    const root = document.createElement('div');
    root.id = 'plinko-fusion-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '炼金倍率熔炉');

    const session = {
        game,
        context,
        options,
        invoker,
        root,
        talents,
        seed,
        board,
        primary: pair.primary,
        donor: pair.donor,
        bias: 0,
        state: 'picking', // 'picking' | 'dropping' | 'settled'
        simulation: null,
        balls: [],
        particles: [],
        floatTexts: [],
        pegFlashes: new Map(),
        bucketFlashes: new Map(),
        liveGains: {},
        landedCount: 0,
        zeroLanded: 0,
        rafId: null,
        lastTs: 0,
        dropElapsed: 0,
        nextSpawnIndex: 0,
        pause: null,
    };

    const container = document.getElementById('game-container') || document.body;
    root.innerHTML = `
        <div class="pf-shell">
            <div class="pf-topbar">
                <div class="pf-title-group">
                    <div class="pf-title">
                        <span>🎰 炼金倍率熔炉</span>
                        <span class="pf-ev-badge" data-pf="ev"></span>
                    </div>
                    <div class="pf-subtitle" data-pf="sub">点选主弹与副弹：副弹属性打散为弹珠落入倍率槽</div>
                </div>
                <div class="pf-top-actions">
                    <button type="button" class="pf-mini-btn" data-pf="swap">⇄ 互换</button>
                    <button type="button" class="pf-mini-btn" data-pf="cancel">返回</button>
                </div>
            </div>

            <div class="pf-picker-grid" data-pf="picker"></div>
            <div class="pf-dissolve-bar" data-pf="dissolve"></div>

            <div class="pf-stage-wrap">
                <canvas id="plinko-fusion-canvas"></canvas>
            </div>

            <div class="pf-magnet-row" data-pf="magnet-row"></div>
            <div class="pf-tally-box" data-pf="tally"></div>

            <div class="pf-footer-actions">
                <button type="button" class="pf-btn-primary" data-pf="action" style="background:#f59e0b;color:#0f172a;border:2px solid #fde68a;">🔥 投入熔炉</button>
            </div>
        </div>
    `;

    const els = {
        ev: root.querySelector('[data-pf="ev"]'),
        sub: root.querySelector('[data-pf="sub"]'),
        swap: root.querySelector('[data-pf="swap"]'),
        cancel: root.querySelector('[data-pf="cancel"]'),
        picker: root.querySelector('[data-pf="picker"]'),
        dissolve: root.querySelector('[data-pf="dissolve"]'),
        canvas: root.querySelector('#plinko-fusion-canvas'),
        magnetRow: root.querySelector('[data-pf="magnet-row"]'),
        tally: root.querySelector('[data-pf="tally"]'),
        action: root.querySelector('[data-pf="action"]'),
    };
    session.els = els;

    const getPegPos = (row, col, W, H) => {
        const topY = H * 0.14;
        const botY = H * 0.77;
        const rowH = (botY - topY) / (board.rows);
        const colSpacing = Math.min((W - 36) / (board.bucketCount), 40);
        const y = topY + row * rowH;
        const rowWidth = row * colSpacing;
        const x = W / 2 - rowWidth / 2 + col * colSpacing;
        return { x, y, colSpacing, rowH, topY, botY };
    };

    const getBucketRect = (bucketIdx, W, H) => {
        const colSpacing = Math.min((W - 24) / board.bucketCount, 40);
        const totalW = colSpacing * board.bucketCount;
        const startX = (W - totalW) / 2;
        const y = H * 0.815;
        const h = Math.max(38, H * 0.155);
        return {
            x: startX + bucketIdx * colSpacing + 1.5,
            y,
            w: colSpacing - 3,
            h,
            cx: startX + (bucketIdx + 0.5) * colSpacing,
        };
    };

    const syncCanvasSize = () => {
        const rect = els.canvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(260, Math.round(rect.width || 350));
        const h = Math.max(220, Math.round(rect.height || 320));
        if (els.canvas.width !== Math.round(w * dpr) || els.canvas.height !== Math.round(h * dpr)) {
            els.canvas.width = Math.round(w * dpr);
            els.canvas.height = Math.round(h * dpr);
        }
        return { W: w, H: h, dpr };
    };

    const renderPicker = () => {
        const disabledPick = session.state !== 'picking';
        els.swap.disabled = disabledPick;
        els.cancel.disabled = session.state === 'dropping';

        els.picker.innerHTML = context.slots.map((slot, idx) => {
            const isPrimary = idx === session.primary;
            const isDonor = idx === session.donor;
            const recipe = (session.state === 'settled' && isPrimary && session.simulation?.product)
                ? session.simulation.product
                : slot.recipe;
            const role = isPrimary ? 'primary' : (isDonor ? 'donor' : '');
            const badgeText = isPrimary ? (session.state === 'settled' ? '产物' : '主弹')
                : (isDonor ? '拆解' : '备选');
            return renderBulletCardHtml(recipe, {
                index: idx,
                role,
                badgeText,
                compact: true,
                disabled: !!slot.reason || disabledPick,
                disabledReason: slot.reason || '',
                dataAttrs: `data-slot-idx="${idx}"`,
            });
        }).join('');

        if (!disabledPick) {
            els.picker.querySelectorAll('[data-slot-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.dataset.slotIdx);
                    if (context.slots[idx]?.reason) return;
                    if (idx === session.primary) return;
                    if (idx === session.donor) {
                        const tmp = session.primary;
                        session.primary = session.donor;
                        session.donor = tmp;
                    } else {
                        session.donor = idx;
                    }
                    renderAllDom();
                });
            });
        }
    };

    const renderDissolveBar = () => {
        const donorRecipe = context.slots[session.donor]?.recipe;
        const marbles = dissolveDonorToMarbles(donorRecipe, talents);
        const summary = summarizeMarbles(marbles);
        const chips = summary.groups.map(g => {
            const meta = getAttrMeta(g.key);
            const cloneMark = g.cloned > 0 ? `+${g.cloned}克` : '';
            return `<span class="pf-marble-chip" style="color:${meta.color};background:${meta.bg};border-color:${meta.border};">${meta.icon}${meta.short}×${g.weight}${cloneMark ? `(${cloneMark})` : ''}</span>`;
        }).join('');
        els.dissolve.innerHTML = `
            <span class="pf-dissolve-label">拆解 ${summary.totalCount} 颗珠：</span>
            ${chips}
        `;
    };

    const renderMagnetRow = () => {
        const evText = `期望 ×${board.expectedMultiplier.toFixed(2)}`;
        els.ev.textContent = evText;

        if (talents.magnetBias > 0) {
            const pct = Math.round(board.magnetMaxBias * 100);
            const dis = session.state !== 'picking' ? 'disabled' : '';
            els.magnetRow.innerHTML = `
                <span class="pf-talent-hint">🧲 偏折磁场（±${pct}%）</span>
                <div class="pf-magnet-btns">
                    <button type="button" class="pf-magnet-btn ${session.bias === -1 ? 'is-active' : ''}" data-bias="-1" ${dis}>◀ 左偏</button>
                    <button type="button" class="pf-magnet-btn ${session.bias === 0 ? 'is-active' : ''}" data-bias="0" ${dis}>居中</button>
                    <button type="button" class="pf-magnet-btn ${session.bias === 1 ? 'is-active' : ''}" data-bias="1" ${dis}>右偏 ▶</button>
                </div>
            `;
            els.magnetRow.querySelectorAll('[data-bias]').forEach(btn => {
                btn.addEventListener('click', () => {
                    if (session.state !== 'picking') return;
                    session.bias = Number(btn.dataset.bias) || 0;
                    renderMagnetRow();
                });
            });
        } else {
            const activeTalents = [];
            if (talents.slotWiden > 0) activeTalents.push(`扩口Lv${talents.slotWiden}`);
            if (talents.slagSalvage > 0) activeTalents.push(`回收Lv${talents.slagSalvage}`);
            if (talents.essenceClone > 0) activeTalents.push(`增殖Lv${talents.essenceClone}`);
            if (talents.critOverload > 0) activeTalents.push(`过载Lv${talents.critOverload}`);
            els.magnetRow.innerHTML = `<span class="pf-talent-hint">${
                activeTalents.length > 0
                    ? `✨ 已激活熔炉天赋：${activeTalents.join(' · ')}`
                    : '💡 局外商店「熔炉天赋」可扩宽倍率槽、解锁熔渣回收与偏折磁场'
            }</span>`;
        }
    };

    const renderTallyAndAction = () => {
        if (session.state === 'picking') {
            const donorRecipe = context.slots[session.donor]?.recipe;
            const marbles = dissolveDonorToMarbles(donorRecipe, talents);
            els.tally.innerHTML = `<span>主弹保留全部能力 · 副弹槽自动补纯净胚珠（维持 3 槽）</span>`;
            els.action.textContent = `🔥 投入熔炉（投下 ${marbles.length} 颗属性珠）`;
            els.action.disabled = false;
            return;
        }

        if (session.state === 'dropping') {
            const total = session.simulation?.drops?.length || 0;
            const gainChips = Object.entries(session.liveGains).map(([key, val]) => {
                const m = getAttrMeta(key);
                return `<span class="pf-marble-chip" style="color:${m.color};background:${m.bg};border-color:${m.border};">${m.icon}+${val}</span>`;
            }).join('');
            els.tally.innerHTML = `
                <span>落槽 ${session.landedCount}/${total}</span>
                <div class="pf-tally-gains">${gainChips || '<span style="color:#94a3b8;">等待命中倍率槽…</span>'}</div>
            `;
            els.action.textContent = '⚡ 瞬间结算';
            els.action.disabled = false;
            return;
        }

        // settled
        const sim = session.simulation;
        const gainChips = Object.entries(sim.gains || {}).map(([key, val]) => {
            const m = getAttrMeta(key);
            return `<span class="pf-marble-chip" style="color:${m.color};background:${m.bg};border-color:${m.border};">${m.icon}${m.short}+${val}</span>`;
        }).join('');
        const extras = [];
        if (sim.refundedFragments > 0) extras.push(`熔渣+${sim.refundedFragments}碎片`);
        if (sim.salvaged?.length > 0) extras.push(`余烬挽救${sim.salvaged.length}颗`);
        if (sim.critBonusDamage > 0) extras.push(`过载伤+${sim.critBonusDamage}`);
        if (sim.critBonusSp > 0) extras.push(`+1 SP`);
        els.tally.innerHTML = `
            <div class="pf-tally-gains">
                <strong style="color:#6ee7b7;">结果：</strong>
                ${gainChips || '<span style="color:#94a3b8;">全落熔渣（主弹完好保留）</span>'}
                ${extras.length ? `<span style="color:#fcd34d;font-size:10.5px;">· ${extras.join(' ')}</span>` : ''}
            </div>
        `;
        els.action.textContent = '✅ 装入弹匣并出战';
        els.action.disabled = false;
    };

    const renderAllDom = () => {
        renderPicker();
        renderDissolveBar();
        renderMagnetRow();
        renderTallyAndAction();
    };

    const spawnParticles = (x, y, color, count = 10, power = 2.6) => {
        for (let i = 0; i < count; i++) {
            const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
            const spd = (0.5 + Math.random() * 0.9) * power;
            session.particles.push({
                x, y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 1.1,
                life: 1,
                color,
                size: 2 + Math.random() * 2.5,
            });
        }
    };

    const onBallLanded = (ball, W, H) => {
        const drop = ball.drop;
        session.landedCount += 1;
        session.bucketFlashes.set(drop.bucket, 1.0);
        const rect = getBucketRect(drop.bucket, W, H);
        const meta = getAttrMeta(drop.key);
        const theme = getBucketTheme(drop.multiplier);

        if (drop.gain > 0) {
            session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + drop.gain;
            const baseFreq = drop.multiplier >= 3 ? 880 : (drop.multiplier >= 2 ? 660 : 520);
            playPlinkoTone(baseFreq, drop.multiplier >= 2 ? 0.16 : 0.09, drop.multiplier >= 2 ? 'sine' : 'triangle', 0.08);
            spawnParticles(rect.cx, rect.y + 4, theme.border, drop.multiplier >= 2 ? 18 : 10, drop.multiplier >= 2 ? 3.8 : 2.2);
            session.floatTexts.push({
                x: rect.cx,
                y: rect.y - 6,
                text: `${meta.icon}+${drop.gain}${drop.multiplier >= 2 ? ` (×${drop.multiplier}!)` : ''}`,
                color: theme.text,
                life: 1.0,
                scale: drop.multiplier >= 2 ? 1.25 : 1.0,
            });
        } else {
            session.zeroLanded += 1;
            playPlinkoTone(170, 0.05, 'sawtooth', 0.025);
            spawnParticles(rect.cx, rect.y + 6, '#64748b', 5, 1.4);
            session.floatTexts.push({
                x: rect.cx,
                y: rect.y - 4,
                text: '×0',
                color: '#64748b',
                life: 0.75,
                scale: 0.9,
            });
        }

        renderTallyAndAction();

        if (session.landedCount >= session.simulation.drops.length) {
            session.state = 'settled';
            els.sub.textContent = session.simulation.maxHitMultiplier >= 2
                ? `🎉 命中 ×${session.simulation.maxHitMultiplier} 高倍率暴击！确认后装入弹匣`
                : '熔炼完成，确认后立即装入弹匣';
            renderAllDom();
        }
    };

    const finishInstant = () => {
        if (session.state !== 'dropping' || !session.simulation) return;
        const { W, H } = syncCanvasSize();
        while (session.nextSpawnIndex < session.simulation.drops.length) {
            const drop = session.simulation.drops[session.nextSpawnIndex++];
            const rect = getBucketRect(drop.bucket, W, H);
            session.bucketFlashes.set(drop.bucket, 1.0);
            if (drop.gain > 0) {
                session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + drop.gain;
                spawnParticles(rect.cx, rect.y + 4, getBucketTheme(drop.multiplier).border, 8, 2.4);
            }
            session.landedCount += 1;
        }
        for (const ball of session.balls) {
            if (!ball.landed) {
                ball.landed = true;
                const drop = ball.drop;
                session.bucketFlashes.set(drop.bucket, 1.0);
                if (drop.gain > 0) {
                    session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + drop.gain;
                }
                session.landedCount += 1;
            }
        }
        session.balls = [];
        session.state = 'settled';
        playPlinkoTone(session.simulation.maxHitMultiplier >= 2 ? 780 : 520, 0.14, 'triangle', 0.07);
        renderAllDom();
    };

    const startDropping = () => {
        if (session.state !== 'picking') return;
        const primaryRecipe = context.slots[session.primary]?.recipe;
        const donorRecipe = context.slots[session.donor]?.recipe;
        if (!primaryRecipe || !donorRecipe) return;

        session.simulation = simulatePlinkoFusion({
            primaryRecipe,
            donorRecipe,
            talents,
            bias: session.bias,
            seed,
            round: game.round || 1,
        });
        session.state = 'dropping';
        session.balls = [];
        session.liveGains = {};
        session.landedCount = 0;
        session.zeroLanded = 0;
        session.dropElapsed = 0;
        session.nextSpawnIndex = 0;
        els.sub.textContent = '属性弹珠滚落中… 可随时点击「瞬间结算」';
        renderAllDom();
    };

    const confirmAndExit = () => {
        if (session.state !== 'settled' || !session.simulation) return;
        const res = commitPlinkoFusion(game, context, session.primary, session.donor, session.simulation);
        if (res !== 'ok') {
            showToast('合成提交失败，请重试');
            return;
        }
        closePlinkoFusion(game);
        if (typeof options.onDone === 'function') {
            options.onDone('ok', session.simulation);
            return;
        }
        if (context.comparing) game.ui_renderReplaceAmmoUI?.();
        else game.workshop_renderHud?.();
    };

    // 绑定按钮事件
    els.swap.addEventListener('click', () => {
        if (session.state !== 'picking') return;
        const tmp = session.primary;
        session.primary = session.donor;
        session.donor = tmp;
        renderAllDom();
    });
    els.cancel.addEventListener('click', () => {
        if (session.state === 'dropping') return;
        closePlinkoFusion(game);
        if (typeof options.onCancel === 'function') options.onCancel();
    });
    els.action.addEventListener('click', () => {
        if (session.state === 'picking') startDropping();
        else if (session.state === 'dropping') finishInstant();
        else if (session.state === 'settled') confirmAndExit();
    });

    // 60fps 独立倍率弹珠机渲染循环
    const drawFrame = (ts) => {
        if (!activeSessions.has(game)) return;
        const dt = session.lastTs ? Math.min(0.05, (ts - session.lastTs) / 1000) : 0.016;
        session.lastTs = ts;

        const { W, H, dpr } = syncCanvasSize();
        const ctx = els.canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        // 1. 深曜石金字塔背景与棱镜装饰线
        ctx.clearRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.08)';
        ctx.lineWidth = 1;
        const apex = getPegPos(0, 0, W, H);
        const leftBase = getBucketRect(0, W, H);
        const rightBase = getBucketRect(board.bucketCount - 1, W, H);
        ctx.beginPath();
        ctx.moveTo(W / 2, apex.topY - 22);
        ctx.lineTo(leftBase.x, leftBase.y);
        ctx.lineTo(rightBase.x + rightBase.w, rightBase.y);
        ctx.closePath();
        ctx.stroke();

        // 2. 顶部发射漏斗 + 磁场光束指示
        const funnelY = apex.topY - 20;
        const funnelX = W / 2 + session.bias * 12;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = session.bias !== 0 ? '#34d399' : '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(funnelX - 18, funnelY - 12);
        ctx.lineTo(funnelX + 18, funnelY - 12);
        ctx.lineTo(funnelX + 7, funnelY + 4);
        ctx.lineTo(funnelX - 7, funnelY + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 3. 逐颗发射逻辑（间隔 150ms）
        if (session.state === 'dropping' && session.simulation) {
            session.dropElapsed += dt;
            const spawnInterval = 0.145;
            while (session.nextSpawnIndex < session.simulation.drops.length
                && session.dropElapsed >= session.nextSpawnIndex * spawnInterval) {
                const drop = session.simulation.drops[session.nextSpawnIndex++];
                session.balls.push({
                    drop,
                    row: -1, // -1 表示从漏斗落向第 0 行顶钉
                    col: 0,
                    segT: 0,
                    segDur: 0.13,
                    landed: false,
                    trail: [],
                });
                playPlinkoTone(330 + (drop.id % 6) * 24, 0.04, 'sine', 0.03);
            }
        }

        // 4. 更新弹珠分段物理路径（精确碰撞每行圆钉并落入二项分布目标槽）
        for (const ball of session.balls) {
            if (ball.landed) continue;
            ball.segT += dt / ball.segDur;
            if (ball.segT >= 1) {
                ball.segT = 0;
                if (ball.row < 0) {
                    ball.row = 0;
                    ball.col = 0;
                    ball.segDur = 0.145;
                    session.pegFlashes.set(`0:0`, 1.0);
                    playPlinkoTone(420, 0.035, 'triangle', 0.028);
                } else if (ball.row < board.rows - 1) {
                    const step = ball.drop.steps[ball.row];
                    ball.row += 1;
                    ball.col += step;
                    session.pegFlashes.set(`${ball.row}:${ball.col}`, 1.0);
                    playPlinkoTone(420 + ball.row * 34, 0.035, 'triangle', 0.025);
                } else {
                    // 离开最后一行进入目标倍率槽
                    ball.landed = true;
                    onBallLanded(ball, W, H);
                    continue;
                }
            }
        }

        // 5. 绘制 8 行标准正三角形圆钉（每行 r 有 r+1 颗钉子）
        for (let r = 0; r < board.rows; r++) {
            for (let c = 0; c <= r; c++) {
                const p = getPegPos(r, c, W, H);
                const key = `${r}:${c}`;
                const flash = session.pegFlashes.get(key) || 0;
                if (flash > 0) {
                    session.pegFlashes.set(key, Math.max(0, flash - dt * 3.8));
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, 4.5 + flash * 6, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(110, 231, 183, ${flash * 0.42})`;
                    ctx.fill();
                }
                ctx.beginPath();
                ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
                ctx.fillStyle = flash > 0.1 ? '#ecfdf5' : '#94a3b8';
                ctx.fill();
                ctx.strokeStyle = flash > 0.1 ? '#34d399' : '#334155';
                ctx.lineWidth = 1.2;
                ctx.stroke();
            }
        }

        // 6. 绘制底部 9 个倍率舱口（0..8）
        const upgradedSet = new Set(board.upgradedIndices || []);
        for (let i = 0; i < board.bucketCount; i++) {
            const mult = board.buckets[i];
            const theme = getBucketTheme(mult);
            const r = getBucketRect(i, W, H);
            const flash = session.bucketFlashes.get(i) || 0;
            if (flash > 0) session.bucketFlashes.set(i, Math.max(0, flash - dt * 2.8));

            const popY = flash * 3;
            ctx.save();
            if (flash > 0.05 || mult >= 2) {
                ctx.shadowColor = theme.glow;
                ctx.shadowBlur = flash > 0.05 ? 14 * flash : (mult >= 3 ? 8 : 4);
            }
            ctx.fillStyle = theme.fill;
            ctx.strokeStyle = flash > 0.1 ? '#ffffff' : theme.border;
            ctx.lineWidth = flash > 0.1 ? 2.2 : (upgradedSet.has(i) ? 1.8 : 1.2);
            ctx.beginPath();
            ctx.roundRect(r.x, r.y + popY, r.w, r.h, 6);
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = theme.text;
            ctx.font = `900 ${r.w >= 34 ? 13 : 11}px "Microsoft YaHei", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`×${mult}`, r.cx, r.y + popY + r.h * 0.50);

            if (upgradedSet.has(i)) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 8px sans-serif';
                ctx.fillText('▲', r.cx, r.y + popY + 8);
            }
        }

        // 7. 绘制飞行中的彩色属性弹珠与尾迹
        for (const ball of session.balls) {
            if (ball.landed) continue;
            const meta = getAttrMeta(ball.drop.key);
            let x, y;
            if (ball.row < 0) {
                const startX = funnelX;
                const startY = funnelY + 4;
                const target = getPegPos(0, 0, W, H);
                const t = ball.segT;
                x = startX + (target.x - startX) * t;
                y = startY + (target.y - 6 - startY) * (t * t);
            } else {
                const from = getPegPos(ball.row, ball.col, W, H);
                const step = ball.drop.steps[ball.row];
                let toX, toY;
                if (ball.row < board.rows - 1) {
                    const nextPeg = getPegPos(ball.row + 1, ball.col + step, W, H);
                    toX = nextPeg.x;
                    toY = nextPeg.y - 6;
                } else {
                    const bucket = getBucketRect(ball.drop.bucket, W, H);
                    toX = bucket.cx;
                    toY = bucket.y + 8;
                }
                const t = ball.segT;
                // 真实撞钉弹跳弧线：先微微弹起再加速下落
                x = from.x + (toX - from.x) * (1 - Math.pow(1 - t, 1.6));
                const arcHop = Math.sin(t * Math.PI) * 9;
                y = (from.y - 6) + (toY - (from.y - 6)) * (t * t) - arcHop;
            }

            ball.trail.push({ x, y });
            if (ball.trail.length > 7) ball.trail.shift();
            for (let k = 0; k < ball.trail.length; k++) {
                const pt = ball.trail[k];
                const alpha = ((k + 1) / ball.trail.length) * 0.38;
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 4 + k * 0.4, 0, Math.PI * 2);
                ctx.fillStyle = meta.color;
                ctx.globalAlpha = alpha;
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            const rad = ball.drop.weight > 1 ? 8.5 : 7;
            ctx.beginPath();
            ctx.arc(x, y, rad, 0, Math.PI * 2);
            ctx.fillStyle = meta.color;
            ctx.fill();
            ctx.strokeStyle = ball.drop.weight > 1 ? '#fef08a' : '#ffffff';
            ctx.lineWidth = ball.drop.weight > 1 ? 2 : 1.2;
            ctx.stroke();

            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 8.5px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(ball.drop.weight > 1 ? `${meta.short}2` : meta.short, x, y + 0.5);
        }

        // 8. 粒子与飘字
        for (let i = session.particles.length - 1; i >= 0; i--) {
            const p = session.particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.14;
            p.life -= dt * 2.1;
            if (p.life <= 0) { session.particles.splice(i, 1); continue; }
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        for (let i = session.floatTexts.length - 1; i >= 0; i--) {
            const ft = session.floatTexts[i];
            ft.y -= dt * 32;
            ft.life -= dt * 1.15;
            if (ft.life <= 0) { session.floatTexts.splice(i, 1); continue; }
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.4));
            ctx.font = `900 ${Math.round(12 * ft.scale)}px "Microsoft YaHei", sans-serif`;
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 3;
            ctx.strokeText(ft.text, ft.x, ft.y);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, ft.x, ft.y);
            ctx.restore();
        }

        ctx.restore();
        session.rafId = requestAnimationFrame(drawFrame);
    };

    activeSessions.set(game, session);
    session.pause = game.sys_acquirePauseLease?.('plinko_fusion');
    container.appendChild(root);
    renderAllDom();
    session.rafId = requestAnimationFrame(drawFrame);
    return true;
}
