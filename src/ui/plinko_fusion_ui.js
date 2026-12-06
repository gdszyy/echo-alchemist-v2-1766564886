/**
 * src/ui/plinko_fusion_ui.js — [v10.2] 炼金倍率熔炉：清晰主/副选弹仪式 + 原生像素元素弹珠样式 + 三段式合成演出
 *
 * 演出流程：
 *   1) 选弹仪式（picking）：顶部【主弹炉膛(金)】⟵+【副弹炉膛(紫)】清晰展示原生弹珠图标与拆解预览，
 *      点击任一炉膛再点下方弹匣即可指定主弹/副弹（也支持一键互换）。
 *   2) 拆解演出（dissolving, ~0.6s）：副弹原生大弹珠飞入顶部熔炉口震颤蓄能并炸裂成彩色元素弹珠。
 *   3) 倍率滚落与汇聚注入（dropping）：属性弹珠以原生元素球体+像素纹章样式（零汉字）逐颗落入 8 行金字塔，
 *      命中 ×1/×2/×3/×4 槽位后发射彩色能量弧线飞向主弹炉膛，实时触发主弹脉冲升级。
 *   4) 锻成定格（settled）：主弹炉膛金色高光展示产物，点击「装入弹匣并出战」完成提交。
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
import { getAttrMeta, buildBulletCardModel } from './bullet_card.js';
import { getAmmoAppearance } from '../utils/ammo_readability.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { getAttributeIcon, getIcon } from '../pixel/icons.js';
import { RAMPS } from '../pixel/palette.js';
import { showToast } from '../entities.js';

const activeSessions = new WeakMap();

const BUCKET_THEME = {
    0: { fill: '#141c2b', border: '#475569', text: '#64748b', glow: 'rgba(100,116,139,0.22)' },
    1: { fill: '#063b2b', border: '#34d399', text: '#6ee7b7', glow: 'rgba(52,211,153,0.48)' },
    2: { fill: '#572d08', border: '#fbbf24', text: '#fde047', glow: 'rgba(251,191,36,0.58)' },
    3: { fill: '#43146b', border: '#e879f9', text: '#f5d0fe', glow: 'rgba(232,121,249,0.68)' },
    4: { fill: '#5b1236', border: '#fb7185', text: '#ffe4e6', glow: 'rgba(251,113,133,0.78)' },
};

const MARBLE_VISUAL_MAP = {
    pyro:       { ramp: 'fire',   icon: 'flame',   rim: '#fb923c', core: '#fef08a' },
    cryo:       { ramp: 'ice',    icon: 'snow',    rim: '#67e8f9', core: '#ecfeff' },
    lightning:  { ramp: 'volt',   icon: 'bolt',    rim: '#c4b5fd', core: '#fef9c3' },
    venom:      { ramp: 'venom',  icon: 'drop',    rim: '#86efac', core: '#dcfce7' },
    bounce:     { ramp: 'mint',   icon: 'bounce',  rim: '#34d399', core: '#d1fae5' },
    pierce:     { ramp: 'blood',  icon: 'arrow',   rim: '#f87171', core: '#fee2e2' },
    scatter:    { ramp: 'brass',  icon: 'trident', rim: '#facc15', core: '#fef9c3' },
    laser:      { ramp: 'cyan',   icon: 'beam',    rim: '#38bdf8', core: '#e0f2fe' },
    multicast:  { ramp: 'brass',  icon: 'star',    rim: '#fde047', core: '#ffffff' },
    damage:     { ramp: 'slate',  icon: 'gem',     rim: '#e2e8f0', core: '#ffffff' },
};

const _orbDataUrlCache = new Map();
const _marbleSpriteCache = new Map();

function getBucketTheme(mult) {
    return BUCKET_THEME[Math.min(4, Math.max(0, mult))] || BUCKET_THEME[0];
}

/**
 * 生成原生像素子弹 Sprite 的 DataURL（供顶部主/副炉膛与选弹条展示，零文字替代图形）
 */
function getRecipeSpriteDataUrl(recipe, size = 24) {
    if (!recipe) return '';
    try {
        const appearance = getAmmoAppearance(recipe);
        const key = `r|${appearance.kind}|${appearance.accent}|${appearance.tier}|${size}`;
        if (_orbDataUrlCache.has(key)) return _orbDataUrlCache.get(key);
        const canvas = getAmmoTokenCanvas(recipe, size);
        const url = typeof canvas?.toDataURL === 'function' ? canvas.toDataURL() : '';
        if (url) _orbDataUrlCache.set(key, url);
        return url;
    } catch {
        return '';
    }
}

/**
 * 构建单个属性弹珠的离屏像素风格球体 Canvas（球体色阶 + 高光 + 内嵌原生像素纹章，绝不画汉字）
 */
function getElementalMarbleCanvas(attrKey, isConcentrated = false) {
    const cacheKey = `${attrKey}|${isConcentrated ? 2 : 1}`;
    if (_marbleSpriteCache.has(cacheKey)) return _marbleSpriteCache.get(cacheKey);

    const spec = MARBLE_VISUAL_MAP[attrKey] || MARBLE_VISUAL_MAP.damage;
    const ramp = RAMPS[spec.ramp] || RAMPS.slate;
    const size = isConcentrated ? 26 : 22;
    const cx = size / 2;
    const cy = size / 2;
    const r = isConcentrated ? 10 : 8.5;

    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // 浓缩双倍珠：外圈金环光晕
    if (isConcentrated) {
        g.beginPath();
        g.arc(cx, cy, r + 2.2, 0, Math.PI * 2);
        g.strokeStyle = '#fde047';
        g.lineWidth = 1.6;
        g.stroke();
    }

    // 立体属性玻璃球渐变
    const grad = g.createRadialGradient(cx - r * 0.32, cy - r * 0.35, 1, cx, cy, r);
    grad.addColorStop(0, spec.core);
    grad.addColorStop(0.38, ramp[ramp.length - 1] || spec.rim);
    grad.addColorStop(0.78, ramp[Math.max(1, Math.floor(ramp.length * 0.45))] || spec.rim);
    grad.addColorStop(1, ramp[0] || '#0f172a');
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = isConcentrated ? '#fef08a' : spec.rim;
    g.lineWidth = 1.25;
    g.stroke();

    // 居中叠加原生 7×7 像素属性纹章（无汉字）
    try {
        const iconCanvas = (attrKey === 'multicast' || attrKey === 'damage')
            ? getIcon(spec.icon, spec.ramp, { outline: true })
            : getAttributeIcon(attrKey, { outline: true });
        if (iconCanvas) {
            const iw = iconCanvas.width;
            const ih = iconCanvas.height;
            g.drawImage(iconCanvas, Math.round(cx - iw / 2), Math.round(cy - ih / 2));
        }
    } catch { /* ignore */ }

    // 左上角玻璃高光点
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.arc(cx - r * 0.35, cy - r * 0.38, 1.8, 0, Math.PI * 2);
    g.fill();

    _marbleSpriteCache.set(cacheKey, c);
    return c;
}

function getElementalMarbleDataUrl(attrKey, isConcentrated = false) {
    const key = `m|${attrKey}|${isConcentrated ? 2 : 1}`;
    if (_orbDataUrlCache.has(key)) return _orbDataUrlCache.get(key);
    const url = getElementalMarbleCanvas(attrKey, isConcentrated).toDataURL();
    _orbDataUrlCache.set(key, url);
    return url;
}

let _audioCtx = null;
function playPlinkoTone(freq, duration = 0.06, type = 'triangle', gainVal = 0.055) {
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
        pickingSlot: 'donor', // 点击哪个炉膛，下方点选弹匣就填哪个炉膛
        bias: 0,
        state: 'picking',     // 'picking' | 'dissolving' | 'dropping' | 'settled'
        dissolveTimer: 0,
        dissolveDuration: 0.58,
        simulation: null,
        balls: [],
        infusionBeams: [],    // 从倍率槽飞向顶部主弹槽的能量流光
        particles: [],
        floatTexts: [],
        shockwaves: [],
        pegFlashes: new Map(),
        bucketFlashes: new Map(),
        liveGains: {},
        landedCount: 0,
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
                    <div class="pf-subtitle" data-pf="sub">先选定主弹与副弹，再将副弹拆成属性珠投入倍率机</div>
                </div>
                <div class="pf-top-actions">
                    <button type="button" class="pf-mini-btn" data-pf="cancel">返回</button>
                </div>
            </div>

            <!-- 顶部双炼金炉膛：主弹（金框强化） ⟵+ 副弹（紫框拆解） -->
            <div class="pf-altar-row" data-pf="altar"></div>

            <!-- 弹匣快速指派条（picking 阶段选主/副弹；演出阶段显示拆解出的彩色元素弹珠队列） -->
            <div class="pf-tray-bar" data-pf="tray"></div>

            <!-- 中部独立深曜石 8 行标准倍率弹珠机舞台 -->
            <div class="pf-stage-wrap">
                <canvas id="plinko-fusion-canvas"></canvas>
            </div>

            <div class="pf-magnet-row" data-pf="magnet-row"></div>
            <div class="pf-tally-box" data-pf="tally"></div>

            <div class="pf-footer-actions">
                <button type="button" class="pf-btn-primary" data-pf="action" style="background:#f59e0b;color:#0f172a;border:2px solid #fde68a;">🔥 开始拆解并投入熔炉</button>
            </div>
        </div>
    `;

    const els = {
        ev: root.querySelector('[data-pf="ev"]'),
        sub: root.querySelector('[data-pf="sub"]'),
        cancel: root.querySelector('[data-pf="cancel"]'),
        altar: root.querySelector('[data-pf="altar"]'),
        tray: root.querySelector('[data-pf="tray"]'),
        canvas: root.querySelector('#plinko-fusion-canvas'),
        magnetRow: root.querySelector('[data-pf="magnet-row"]'),
        tally: root.querySelector('[data-pf="tally"]'),
        action: root.querySelector('[data-pf="action"]'),
    };
    session.els = els;

    const getPegPos = (row, col, W, H) => {
        const topY = H * 0.16;
        const botY = H * 0.78;
        const rowH = (botY - topY) / board.rows;
        const colSpacing = Math.min((W - 34) / board.bucketCount, 39);
        const y = topY + row * rowH;
        const rowWidth = row * colSpacing;
        const x = W / 2 - rowWidth / 2 + col * colSpacing;
        return { x, y, colSpacing, rowH, topY, botY };
    };

    const getBucketRect = (bucketIdx, W, H) => {
        const colSpacing = Math.min((W - 22) / board.bucketCount, 39);
        const totalW = colSpacing * board.bucketCount;
        const startX = (W - totalW) / 2;
        const y = H * 0.82;
        const h = Math.max(36, H * 0.15);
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
        const h = Math.max(200, Math.round(rect.height || 300));
        if (els.canvas.width !== Math.round(w * dpr) || els.canvas.height !== Math.round(h * dpr)) {
            els.canvas.width = Math.round(w * dpr);
            els.canvas.height = Math.round(h * dpr);
        }
        return { W: w, H: h, dpr };
    };

    const pulseMainSocket = () => {
        const mainEl = els.altar.querySelector('.pf-socket-main');
        if (!mainEl) return;
        mainEl.classList.remove('is-pulsing');
        void mainEl.offsetWidth;
        mainEl.classList.add('is-pulsing');
    };

    const renderAltarSockets = () => {
        const isPicking = session.state === 'picking';
        els.cancel.disabled = session.state === 'dissolving' || session.state === 'dropping';

        const basePrimary = context.slots[session.primary]?.recipe;
        const donorRecipe = context.slots[session.donor]?.recipe;
        // 实时合成中的主弹展示（累加已入槽的 liveGains；结算后展示最终 product）
        let displayPrimary = basePrimary;
        if (session.state === 'settled' && session.simulation?.product) {
            displayPrimary = session.simulation.product;
        } else if (session.state === 'dropping' && basePrimary) {
            displayPrimary = { ...basePrimary };
            for (const [k, v] of Object.entries(session.liveGains)) {
                displayPrimary[k] = (Number(displayPrimary[k]) || 0) + v;
                if (k === 'laser') displayPrimary.isLaser = true;
            }
        }

        const pm = buildBulletCardModel(displayPrimary, session.primary);
        const dm = buildBulletCardModel(donorRecipe, session.donor);
        const pImg = getRecipeSpriteDataUrl(displayPrimary, 26);
        const dImg = getRecipeSpriteDataUrl(donorRecipe, 26);
        const donorMarbles = dissolveDonorToMarbles(donorRecipe, talents);
        const donorSpent = session.state === 'dropping' || session.state === 'settled';

        const renderMiniPills = (m) => {
            const list = m.traits.slice(0, 3).map(e => {
                const am = getAttrMeta(e.key);
                const orbUrl = getElementalMarbleDataUrl(e.key, false);
                return `<span class="pf-mini-attr" style="color:${am.color};border-color:${am.border};background:${am.bg};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>${e.value}</span>`;
            });
            return list.length ? list.join('') : `<span class="pf-mini-attr" style="color:#cbd5e1;border-color:rgba(148,163,184,0.4);">纯胚</span>`;
        };

        els.altar.innerHTML = `
            <button type="button" class="pf-socket pf-socket-main ${isPicking && session.pickingSlot === 'primary' ? 'is-focused' : ''} ${session.state === 'settled' ? 'is-forged' : ''}" data-pf-focus="primary" ${isPicking ? '' : 'disabled'}>
                <div class="pf-socket-tag pf-tag-main">${session.state === 'settled' ? '✨ 锻成主弹' : '主弹 · 保留强化'}</div>
                <div class="pf-socket-body">
                    <img src="${pImg}" alt="" class="pf-sprite-orb" />
                    <div class="pf-socket-info">
                        <div class="pf-socket-name">${pm.shapeLabel}${pm.tier > 0 ? ` <span class="vbc-tier">★${pm.tier}</span>` : ''}</div>
                        <div class="pf-socket-dmg">${pm.statsBadge}</div>
                    </div>
                </div>
                <div class="pf-socket-attrs">${renderMiniPills(pm)}</div>
            </button>

            <div class="pf-altar-mid">
                <span class="pf-flow-arrow">⟵</span>
                <button type="button" class="pf-swap-circle" data-pf="swap" ${isPicking ? '' : 'disabled'} title="互换主弹与副弹">⇄</button>
            </div>

            <button type="button" class="pf-socket pf-socket-donor ${isPicking && session.pickingSlot === 'donor' ? 'is-focused' : ''} ${donorSpent ? 'is-consumed' : ''}" data-pf-focus="donor" ${isPicking ? '' : 'disabled'}>
                <div class="pf-socket-tag pf-tag-donor">${donorSpent ? '已拆解 · 补纯净胚珠' : '副弹 · 拆解消耗'}</div>
                <div class="pf-socket-body">
                    <img src="${dImg}" alt="" class="pf-sprite-orb ${donorSpent ? 'is-ghost' : ''}" />
                    <div class="pf-socket-info">
                        <div class="pf-socket-name">${donorSpent ? '纯净胚珠' : dm.shapeLabel}</div>
                        <div class="pf-socket-dmg">${donorSpent ? '维持 3 槽弹匣' : `拆出 ${donorMarbles.length} 颗珠`}</div>
                    </div>
                </div>
                <div class="pf-socket-attrs">${donorSpent ? '<span class="pf-mini-attr" style="color:#94a3b8;border-color:rgba(148,163,184,0.3);">待借磨</span>' : renderMiniPills(dm)}</div>
            </button>
        `;

        if (isPicking) {
            els.altar.querySelectorAll('[data-pf-focus]').forEach(btn => {
                btn.addEventListener('click', () => {
                    session.pickingSlot = btn.dataset.pfFocus;
                    renderAltarSockets();
                    renderTrayBar();
                });
            });
            els.altar.querySelector('[data-pf="swap"]')?.addEventListener('click', () => {
                const tmp = session.primary;
                session.primary = session.donor;
                session.donor = tmp;
                renderAllDom();
            });
        }
    };

    const renderTrayBar = () => {
        const donorRecipe = context.slots[session.donor]?.recipe;
        const marbles = dissolveDonorToMarbles(donorRecipe, talents);
        const summary = summarizeMarbles(marbles);

        if (session.state === 'picking') {
            const slotBtns = context.slots.map((slot, idx) => {
                const isMain = idx === session.primary;
                const isDonor = idx === session.donor;
                const m = buildBulletCardModel(slot.recipe, idx);
                const imgUrl = getRecipeSpriteDataUrl(slot.recipe, 20);
                const tag = isMain ? '主' : (isDonor ? '副' : `槽${idx + 1}`);
                return `<button type="button" class="pf-mag-chip ${isMain ? 'is-main' : ''} ${isDonor ? 'is-donor' : ''}" data-mag-idx="${idx}" ${slot.reason ? 'disabled' : ''}>
                    <img src="${imgUrl}" alt="" class="pf-mag-sprite" />
                    <span class="pf-mag-meta"><b>${tag}</b> ${m.statsBadge}</span>
                </button>`;
            }).join('');

            const orbPreview = summary.groups.map(g => {
                const url = getElementalMarbleDataUrl(g.key, false);
                const am = getAttrMeta(g.key);
                return `<span class="pf-orb-count" style="color:${am.color};"><img src="${url}" alt="" class="pf-micro-orb"/>×${g.weight}</span>`;
            }).join('');

            els.tray.innerHTML = `
                <div class="pf-mag-strip">${slotBtns}</div>
                <div class="pf-orb-strip">
                    <span style="color:#f0abfc;font-weight:800;font-size:10.5px;">拆解弹珠(${summary.totalCount})：</span>
                    ${orbPreview}
                </div>
            `;

            els.tray.querySelectorAll('[data-mag-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.dataset.magIdx);
                    if (context.slots[idx]?.reason) return;
                    if (session.pickingSlot === 'primary') {
                        if (idx === session.donor) {
                            session.donor = session.primary;
                        }
                        session.primary = idx;
                    } else {
                        if (idx === session.primary) {
                            session.primary = session.donor;
                        }
                        session.donor = idx;
                    }
                    renderAllDom();
                });
            });
            return;
        }

        // 演出/结算阶段：直观展示所有拆出的彩色属性珠及状态
        const orbPreview = summary.groups.map(g => {
            const url = getElementalMarbleDataUrl(g.key, false);
            const am = getAttrMeta(g.key);
            return `<span class="pf-orb-count" style="color:${am.color};"><img src="${url}" alt="" class="pf-micro-orb"/>×${g.weight}</span>`;
        }).join('');
        els.tray.innerHTML = `
            <div class="pf-orb-strip" style="justify-content:center;">
                <span style="color:#6ee7b7;font-weight:800;font-size:11px;">${session.state === 'dissolving' ? '⚡ 副弹拆解中…' : (session.state === 'dropping' ? `🎰 属性珠滚落 (${session.landedCount}/${summary.totalCount})` : '✨ 熔炼完成')}</span>
                ${orbPreview}
            </div>
        `;
    };

    const renderMagnetRow = () => {
        els.ev.textContent = `期望 ×${board.expectedMultiplier.toFixed(2)}`;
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
                    ? `✨ 熔炉天赋生效：${activeTalents.join(' · ')}`
                    : '💡 局外商店「熔炉天赋」可扩宽倍率槽、解锁熔渣回收与磁场偏移'
            }</span>`;
        }
    };

    const renderTallyAndAction = () => {
        if (session.state === 'picking') {
            const donorRecipe = context.slots[session.donor]?.recipe;
            const marbles = dissolveDonorToMarbles(donorRecipe, talents);
            els.tally.innerHTML = `<span>主弹保留全部能力 · 副弹拆出 ${marbles.length} 颗属性珠投入倍率槽</span>`;
            els.action.textContent = `🔥 开始拆解并投入熔炉（${marbles.length} 颗珠）`;
            els.action.disabled = false;
            return;
        }
        if (session.state === 'dissolving' || session.state === 'dropping') {
            const total = session.simulation?.drops?.length || 0;
            const gainChips = Object.entries(session.liveGains).map(([key, val]) => {
                const m = getAttrMeta(key);
                const orbUrl = getElementalMarbleDataUrl(key, false);
                return `<span class="pf-orb-count" style="color:${m.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>+${val}</span>`;
            }).join('');
            els.tally.innerHTML = `
                <span>${session.state === 'dissolving' ? '⚡ 副弹拆解中…' : `已注入 ${session.landedCount}/${total}`}</span>
                <div class="pf-tally-gains">${gainChips || '<span style="color:#94a3b8;">等待命中倍率槽…</span>'}</div>
            `;
            els.action.textContent = '⚡ 瞬间结算';
            els.action.disabled = false;
            return;
        }

        const sim = session.simulation;
        const gainChips = Object.entries(sim.gains || {}).map(([key, val]) => {
            const m = getAttrMeta(key);
            const orbUrl = getElementalMarbleDataUrl(key, false);
            return `<span class="pf-orb-count" style="color:${m.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>+${val}</span>`;
        }).join('');
        const extras = [];
        if (sim.refundedFragments > 0) extras.push(`熔渣+${sim.refundedFragments}碎片`);
        if (sim.salvaged?.length > 0) extras.push(`挽救${sim.salvaged.length}颗`);
        if (sim.critBonusDamage > 0) extras.push(`过载伤+${sim.critBonusDamage}`);
        if (sim.critBonusSp > 0) extras.push(`+1 SP`);
        els.tally.innerHTML = `
            <div class="pf-tally-gains">
                <strong style="color:#6ee7b7;">注入收益：</strong>
                ${gainChips || '<span style="color:#94a3b8;">全落熔渣（主弹完好保留）</span>'}
                ${extras.length ? `<span style="color:#fcd34d;font-size:10.5px;">· ${extras.join(' ')}</span>` : ''}
            </div>
        `;
        els.action.textContent = '✅ 装入弹匣并出战';
        els.action.disabled = false;
    };

    const renderAllDom = () => {
        renderAltarSockets();
        renderTrayBar();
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
            playPlinkoTone(baseFreq, drop.multiplier >= 2 ? 0.16 : 0.09, drop.multiplier >= 2 ? 'sine' : 'triangle', 0.075);
            spawnParticles(rect.cx, rect.y + 4, theme.border, drop.multiplier >= 2 ? 18 : 10, drop.multiplier >= 2 ? 3.8 : 2.2);
            if (drop.multiplier >= 2) {
                session.shockwaves.push({ x: rect.cx, y: rect.y + 6, r: 8, maxR: 46, color: theme.border, life: 1 });
            }
            // 发射彩色能量流光弧线飞向画布左上方（主弹炉膛）
            session.infusionBeams.push({
                sx: rect.cx,
                sy: rect.y + 4,
                tx: W * 0.24,
                ty: 6,
                cx: rect.cx + (W * 0.24 - rect.cx) * 0.35 + (rect.cx > W / 2 ? 28 : -28),
                cy: H * 0.42,
                t: 0,
                dur: 0.36,
                color: meta.color,
            });
            session.floatTexts.push({
                x: rect.cx,
                y: rect.y - 6,
                text: drop.multiplier >= 2 ? `×${drop.multiplier}! +${drop.gain}` : `+${drop.gain}`,
                color: theme.text,
                life: 1.0,
                scale: drop.multiplier >= 2 ? 1.25 : 1.0,
            });
        } else {
            playPlinkoTone(165, 0.05, 'sawtooth', 0.022);
            spawnParticles(rect.cx, rect.y + 6, '#64748b', 5, 1.4);
            session.floatTexts.push({
                x: rect.cx,
                y: rect.y - 4,
                text: '×0',
                color: '#64748b',
                life: 0.72,
                scale: 0.9,
            });
        }

        renderAltarSockets();
        renderTrayBar();
        renderTallyAndAction();

        if (session.landedCount >= session.simulation.drops.length) {
            session.state = 'settled';
            session.shockwaves.push({ x: W * 0.24, y: 12, r: 10, maxR: 95, color: '#fbbf24', life: 1 });
            els.sub.textContent = session.simulation.maxHitMultiplier >= 2
                ? `🎉 命中 ×${session.simulation.maxHitMultiplier} 高倍率暴击！主弹已进化`
                : '✨ 熔炼完成！主弹已吸收倍率精华';
            renderAllDom();
            pulseMainSocket();
        }
    };

    const finishInstant = () => {
        if ((session.state !== 'dropping' && session.state !== 'dissolving') || !session.simulation) return;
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
                if (drop.gain > 0) session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + drop.gain;
                session.landedCount += 1;
            }
        }
        session.balls = [];
        session.infusionBeams = [];
        session.state = 'settled';
        session.shockwaves.push({ x: W / 2, y: H * 0.35, r: 12, maxR: 120, color: '#fbbf24', life: 1 });
        playPlinkoTone(session.simulation.maxHitMultiplier >= 2 ? 780 : 520, 0.14, 'triangle', 0.07);
        renderAllDom();
        pulseMainSocket();
    };

    const startCeremony = () => {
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
        session.state = 'dissolving';
        session.dissolveTimer = 0;
        session.balls = [];
        session.infusionBeams = [];
        session.liveGains = {};
        session.landedCount = 0;
        session.dropElapsed = 0;
        session.nextSpawnIndex = 0;
        playPlinkoTone(280, 0.22, 'sine', 0.06);
        els.sub.textContent = '⚡ 副弹拆解中… 即将投下属性弹珠';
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

    els.cancel.addEventListener('click', () => {
        if (session.state === 'dissolving' || session.state === 'dropping') return;
        closePlinkoFusion(game);
        if (typeof options.onCancel === 'function') options.onCancel();
    });
    els.action.addEventListener('click', () => {
        if (session.state === 'picking') startCeremony();
        else if (session.state === 'dissolving' || session.state === 'dropping') finishInstant();
        else if (session.state === 'settled') confirmAndExit();
    });

    const drawFrame = (ts) => {
        if (!activeSessions.has(game)) return;
        const dt = session.lastTs ? Math.min(0.05, (ts - session.lastTs) / 1000) : 0.016;
        session.lastTs = ts;

        const { W, H, dpr } = syncCanvasSize();
        const ctx = els.canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        ctx.clearRect(0, 0, W, H);
        const apex = getPegPos(0, 0, W, H);
        const leftBase = getBucketRect(0, W, H);
        const rightBase = getBucketRect(board.bucketCount - 1, W, H);

        // 1. 金字塔棱镜背线
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.10)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(W / 2, apex.topY - 22);
        ctx.lineTo(leftBase.x, leftBase.y);
        ctx.lineTo(rightBase.x + rightBase.w, rightBase.y);
        ctx.closePath();
        ctx.stroke();

        // 2. 顶部发射漏斗
        const funnelY = apex.topY - 22;
        const funnelX = W / 2 + session.bias * 12;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = session.state === 'dissolving' ? '#e879f9' : (session.bias !== 0 ? '#34d399' : '#fbbf24');
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(funnelX - 18, funnelY - 11);
        ctx.lineTo(funnelX + 18, funnelY - 11);
        ctx.lineTo(funnelX + 7, funnelY + 5);
        ctx.lineTo(funnelX - 7, funnelY + 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 3. 演出阶段 1：副弹拆解裂变动画（0.58s）
        if (session.state === 'dissolving' && session.simulation) {
            session.dissolveTimer += dt;
            const p = Math.min(1, session.dissolveTimer / session.dissolveDuration);
            const donorRecipe = context.slots[session.donor]?.recipe;
            if (p < 0.72) {
                // 副弹大球在漏斗上方震颤充能并收缩
                const shakeX = (Math.random() - 0.5) * 6 * p;
                const shakeY = (Math.random() - 0.5) * 6 * p;
                const orbY = funnelY - 4 + (1 - p) * -10;
                const sprite = ammoSprite(getAmmoAppearance(donorRecipe), 28, -Math.PI / 2);
                const scale = 1.25 - p * 0.35;
                ctx.save();
                ctx.translate(funnelX + shakeX, orbY + shakeY);
                ctx.scale(scale, scale);
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
                ctx.restore();
                ctx.beginPath();
                ctx.arc(funnelX, orbY, 16 + p * 12, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(232, 121, 249, ${0.8 - p * 0.5})`;
                ctx.lineWidth = 2;
                ctx.stroke();
            } else if (session.shockwaves.length === 0) {
                // 砰！炸裂为彩色元素弹珠
                session.shockwaves.push({ x: funnelX, y: funnelY - 2, r: 6, maxR: 56, color: '#e879f9', life: 1 });
                spawnParticles(funnelX, funnelY - 2, '#f0abfc', 16, 3.2);
                playPlinkoTone(620, 0.14, 'triangle', 0.08);
            }
            if (p >= 1) {
                session.state = 'dropping';
                els.sub.textContent = '属性弹珠滚落中… 命中倍率槽将注入主弹';
                renderTrayBar();
                renderTallyAndAction();
            }
        }

        // 4. 演出阶段 2：逐颗投珠
        if (session.state === 'dropping' && session.simulation) {
            session.dropElapsed += dt;
            const spawnInterval = 0.145;
            while (session.nextSpawnIndex < session.simulation.drops.length
                && session.dropElapsed >= session.nextSpawnIndex * spawnInterval) {
                const drop = session.simulation.drops[session.nextSpawnIndex++];
                session.balls.push({
                    drop,
                    row: -1,
                    col: 0,
                    segT: 0,
                    segDur: 0.125,
                    landed: false,
                    trail: [],
                });
                playPlinkoTone(330 + (drop.id % 6) * 24, 0.04, 'sine', 0.028);
            }
        }

        // 5. 更新弹珠分段物理路径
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
                    playPlinkoTone(420, 0.032, 'triangle', 0.024);
                } else if (ball.row < board.rows - 1) {
                    const step = ball.drop.steps[ball.row];
                    ball.row += 1;
                    ball.col += step;
                    session.pegFlashes.set(`${ball.row}:${ball.col}`, 1.0);
                    playPlinkoTone(420 + ball.row * 34, 0.032, 'triangle', 0.022);
                } else {
                    ball.landed = true;
                    onBallLanded(ball, W, H);
                    continue;
                }
            }
        }

        // 6. 绘制 8 行正三角形圆钉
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
                ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
                ctx.fillStyle = flash > 0.1 ? '#ecfdf5' : '#94a3b8';
                ctx.fill();
                ctx.strokeStyle = flash > 0.1 ? '#34d399' : '#334155';
                ctx.lineWidth = 1.2;
                ctx.stroke();
            }
        }

        // 7. 绘制底部 9 个倍率舱口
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

        // 8. 绘制飞行中的原生视觉元素弹珠（零汉字！）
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
                x = from.x + (toX - from.x) * (1 - Math.pow(1 - t, 1.6));
                const arcHop = Math.sin(t * Math.PI) * 9;
                y = (from.y - 6) + (toY - (from.y - 6)) * (t * t) - arcHop;
            }

            ball.trail.push({ x, y });
            if (ball.trail.length > 7) ball.trail.shift();
            for (let k = 0; k < ball.trail.length; k++) {
                const pt = ball.trail[k];
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 3.5 + k * 0.4, 0, Math.PI * 2);
                ctx.fillStyle = meta.color;
                ctx.globalAlpha = ((k + 1) / ball.trail.length) * 0.36;
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            const orbCanvas = getElementalMarbleCanvas(ball.drop.key, ball.drop.weight > 1);
            ctx.drawImage(orbCanvas, Math.round(x - orbCanvas.width / 2), Math.round(y - orbCanvas.height / 2));
        }

        // 9. 能量流光弧线：从倍率槽飞向主弹炉膛，抵达时触发主弹脉冲
        for (let i = session.infusionBeams.length - 1; i >= 0; i--) {
            const bm = session.infusionBeams[i];
            bm.t += dt / bm.dur;
            if (bm.t >= 1) {
                session.infusionBeams.splice(i, 1);
                pulseMainSocket();
                spawnParticles(bm.tx, bm.ty + 4, bm.color, 6, 2.0);
                continue;
            }
            const u = 1 - bm.t;
            const px = u * u * bm.sx + 2 * u * bm.t * bm.cx + bm.t * bm.t * bm.tx;
            const py = u * u * bm.sy + 2 * u * bm.t * bm.cy + bm.t * bm.t * bm.ty;
            ctx.save();
            ctx.shadowColor = bm.color;
            ctx.shadowBlur = 10;
            ctx.fillStyle = bm.color;
            ctx.beginPath();
            ctx.arc(px, py, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(px, py, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 10. 冲击波、粒子与倍率飘字
        for (let i = session.shockwaves.length - 1; i >= 0; i--) {
            const sw = session.shockwaves[i];
            sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 8);
            sw.life -= dt * 2.4;
            if (sw.life <= 0) { session.shockwaves.splice(i, 1); continue; }
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
            ctx.strokeStyle = sw.color;
            ctx.globalAlpha = Math.max(0, sw.life * 0.8);
            ctx.lineWidth = 2.2;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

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
