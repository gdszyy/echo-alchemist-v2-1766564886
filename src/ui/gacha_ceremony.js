/**
 * src/ui/gacha_ceremony.js — [v11.1] 纯 2D 刚体物理炼金摇奖机（遗物池 + 1/40 物理奇迹金珠）+ 向下运镜滑入钉盘
 *
 * 物理概率设计（绝非预设脚本动画）：
 *  1) 球舱内投入 40 颗真实 2D 刚体弹珠：若存在遗物尚未解锁的稀有属性，则投入恰好 1 颗金色封印「奇迹珠」
 *     （单颗物理出球概率自然 = 1/40 = 2.5%），其余 39 颗按遗物已解锁池均匀配比；
 *  2) 中央三叶黄铜搅拌桨旋转拍击 + 全对全弹性球球碰撞 + 圆形玻璃内壁反弹 + 真实重力；
 *  3) 搅拌完成后底部黄铜闸门物理滑开：真正滚落穿过底部闸口滑入导轨的 3 颗物理弹珠，即为本轮真实抽中的 3 枚弹珠，
 *     并在转场结束后实时写回工坊弹珠队列（点「跳过」也会同步跑完同一物理引擎直到 3 颗弹珠真正出舱）。
 */
import { RELIC_DB } from '../config.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { getAttrMeta } from './bullet_card.js';
import { showToast } from '../utils/math_utils.js';

export const MIRACLE_UNLOCK_CHANCE = 0.025; // 未解锁稀有弹珠 2.5% 物理出货率（40 颗球舱含 1 颗奇迹珠）
const CHAMBER_BALL_COUNT = 40;

const BASE_STARTER_POOL = ['white', 'damage', 'bounce'];
const ALL_ELEMENTAL_POOL = [
    'pyro', 'cryo', 'lightning', 'venom', 'pierce', 'bounce',
    'scatter', 'laser', 'echo', 'damage',
];

const MARBLE_NAMES = {
    white: '纯净胚珠',
    damage: '赤裂增伤珠',
    bounce: '粉弹回弹珠',
    pierce: '紫锋穿透珠',
    pyro: '炽焰火种珠',
    cryo: '霜晶冰核珠',
    lightning: '金弧雷霆珠',
    venom: '翠蚀剧毒珠',
    scatter: '簇叠散射珠',
    laser: '虹核激光珠',
    echo: '幻影回响珠',
    explosive: '高爆火药珠',
    resonance: '共鸣星尘珠',
    rainbow: '七彩棱镜珠',
    matryoshka: '嵌套魔偶珠',
};

/**
 * 解析当前局内「遗物已解锁」与「未解锁稀有」两个弹珠池
 */
export function resolveRelicMarblePools(game) {
    const unlocked = new Set(BASE_STARTER_POOL);
    const owned = new Set(Array.isArray(game?.ownedRelics) ? game.ownedRelics : []);
    for (const relic of (RELIC_DB || [])) {
        if (relic?.effect === 'unlock_marble' && relic.marbleType && owned.has(relic.id)) {
            unlocked.add(relic.marbleType);
        }
    }
    if (game?.unlockedWeights && typeof game.unlockedWeights === 'object') {
        for (const [k, w] of Object.entries(game.unlockedWeights)) {
            if (Number(w) > 0 && ALL_ELEMENTAL_POOL.includes(k)) unlocked.add(k);
        }
    }
    const unlockedList = Array.from(unlocked);
    const lockedList = ALL_ELEMENTAL_POOL.filter(t => !unlocked.has(t));
    return { unlockedList, lockedList };
}

/**
 * 兜底无头抽取函数（保留导出供纯逻辑/单测或跳过 UI 路径调用）
 */
export function rollRelicGatedMarbles(game, count = 3, rng = Math.random) {
    const { unlockedList, lockedList } = resolveRelicMarblePools(game);
    const results = [];
    for (let i = 0; i < count; i++) {
        const isMiracle = lockedList.length > 0 && rng() < MIRACLE_UNLOCK_CHANCE;
        if (isMiracle) {
            const pick = lockedList[Math.floor(rng() * lockedList.length)];
            results.push({ type: pick, miracle: true, name: MARBLE_NAMES[pick] || pick });
        } else {
            const pick = unlockedList[Math.floor(rng() * unlockedList.length)] || 'white';
            results.push({ type: pick, miracle: false, name: MARBLE_NAMES[pick] || pick });
        }
    }
    return results;
}

function makePreviewRecipe(type) {
    const base = { damage: 1, _marbleType: type };
    if (type === 'damage') base.damage = 3;
    else if (type === 'laser') { base.laser = 1; base.isLaser = true; }
    else if (type !== 'white') base[type] = 2;
    return base;
}

let _gachaAudioCtx = null;
function playGachaTone(freq, dur = 0.055, type = 'triangle', vol = 0.045) {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!_gachaAudioCtx) _gachaAudioCtx = new Ctx();
        if (_gachaAudioCtx.state === 'suspended') _gachaAudioCtx.resume().catch(() => {});
        const now = _gachaAudioCtx.currentTime;
        const osc = _gachaAudioCtx.createOscillator();
        const gain = _gachaAudioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        osc.connect(gain);
        gain.connect(_gachaAudioCtx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.01);
    } catch { /* ignore */ }
}

/**
 * 构建 40 颗物理球舱实体池（含 1 颗未解锁稀有奇迹金珠，单颗物理概率恰好 2.5%）
 */
function buildPhysicalChamberBalls(game, domeR) {
    const { unlockedList, lockedList } = resolveRelicMarblePools(game);
    const entries = [];
    const hasLocked = lockedList.length > 0;
    const normalCount = hasLocked ? CHAMBER_BALL_COUNT - 1 : CHAMBER_BALL_COUNT;

    for (let i = 0; i < normalCount; i++) {
        const type = unlockedList[i % unlockedList.length] || 'white';
        entries.push({ type, miracle: false, name: MARBLE_NAMES[type] || type });
    }
    if (hasLocked) {
        const miracleType = lockedList[Math.floor(Math.random() * lockedList.length)];
        entries.push({ type: miracleType, miracle: true, name: MARBLE_NAMES[miracleType] || miracleType });
    }

    // Fisher-Yates 随机打乱，确保每颗球在球舱里的初始位置完全随机公平
    for (let i = entries.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = entries[i];
        entries[i] = entries[j];
        entries[j] = tmp;
    }

    const r = Math.max(6.2, Math.min(7.8, domeR * 0.105));
    const maxPlaceR = Math.max(18, domeR - r - 5);
    return entries.map((entry, idx) => {
        const ring = Math.sqrt((idx + 0.5) / entries.length) * maxPlaceR;
        const ang = idx * 2.39996 + Math.random() * 0.45; // 黄金角均匀分布避免初始重叠
        return {
            ...entry,
            id: idx,
            recipe: makePreviewRecipe(entry.type),
            r,
            x: Math.cos(ang) * ring,
            y: Math.sin(ang) * ring * 0.85 - 6,
            vx: (Math.random() - 0.5) * 140,
            vy: (Math.random() - 0.5) * 120,
            state: 'dome', // 'dome' | 'chute' | 'collected'
            chuteT: 0,
            slotIdx: -1,
        };
    });
}

/**
 * 全屏「纯 2D 刚体物理炼金摇奖机」抽奖演出 + 向下运镜滑入钉盘（严格适配 375×667）
 * @param {object} game
 * @param {Array} fallbackOrCount - 目标抽取数量（或旧版预抽数组，仅取长度）
 * @param {object} opts - { onComplete(physicallyDrawnMarbles) }
 */
export function openGachaDrawCeremony(game, fallbackOrCount = 3, { onComplete = null } = {}) {
    const targetCount = Array.isArray(fallbackOrCount)
        ? Math.max(1, fallbackOrCount.length)
        : Math.max(1, Math.floor(Number(fallbackOrCount) || 3));

    if (typeof document === 'undefined') {
        const fallback = Array.isArray(fallbackOrCount) ? fallbackOrCount : rollRelicGatedMarbles(game, targetCount);
        onComplete?.(fallback);
        return false;
    }
    document.getElementById('gacha-draw-overlay')?.remove();

    const { unlockedList, lockedList } = resolveRelicMarblePools(game);

    const root = document.createElement('div');
    root.id = 'gacha-draw-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '炼金物理摇奖机');

    // G3 门禁：阻断全部底层穿透事件
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopLeak, { passive: true });
    });

    root.innerHTML = `
        <div class="gacha-shell">
            <div class="gacha-header">
                <div class="pf-title">
                    <span>🎰 炼金物理摇奖机</span>
                    <span class="pf-ev-badge">池 ${unlockedList.length} 种${lockedList.length > 0 ? ' · ✦1金球' : ''}</span>
                </div>
                <button type="button" class="pf-mini-btn" data-gacha-skip>跳过</button>
            </div>
            <div class="gacha-subtitle" data-gacha-sub>搅拌桨物理搅动 40 颗弹珠中… 随后开启底闸自然落球</div>
            <div class="gacha-stage">
                <canvas id="gacha-machine-canvas"></canvas>
            </div>
            <div class="gacha-reveal-row" data-gacha-row>
                ${Array.from({ length: targetCount }, (_, i) => `
                    <div class="gacha-pedestal" data-gacha-slot="${i}">
                        <div class="gacha-slot-badge">#${i + 1}</div>
                        <div class="gacha-slot-orb" data-gacha-orb="${i}">?</div>
                        <div class="gacha-slot-name" data-gacha-name="${i}">待出舱…</div>
                    </div>
                `).join('')}
            </div>
            <div class="pf-footer-actions">
                <button type="button" class="pf-btn-primary" data-gacha-go style="background:#f59e0b;color:#0f172a;border:2px solid #fde68a;" disabled>⏳ 物理搅拌出球中…</button>
            </div>
        </div>
    `;

    const canvas = root.querySelector('#gacha-machine-canvas');
    const subEl = root.querySelector('[data-gacha-sub]');
    const goBtn = root.querySelector('[data-gacha-go]');
    const skipBtn = root.querySelector('[data-gacha-skip]');

    let domeR = 72;
    let balls = buildPhysicalChamberBalls(game, domeR);
    const drawnResults = [];
    let hasMiracle = false;

    let phase = 'mixing'; // 'mixing' | 'dispensing' | 'ready' | 'panning'
    let elapsed = 0;
    let paddleAngle = Math.random() * Math.PI * 2;
    let gateCooldown = 0;
    let gateOpenAnim = 0;
    let leverPull = 0;
    let lastClink = 0;
    let rafId = null;
    let lastTs = 0;
    let done = false;
    const sparks = [];
    const shockwaves = [];

    const revealSlot = (idx, item) => {
        if (!item) return;
        const slotEl = root.querySelector(`[data-gacha-slot="${idx}"]`);
        const orbEl = root.querySelector(`[data-gacha-orb="${idx}"]`);
        const nameEl = root.querySelector(`[data-gacha-name="${idx}"]`);
        const recipe = makePreviewRecipe(item.type);
        const tokenCanvas = getAmmoTokenCanvas(recipe, 30);
        const url = typeof tokenCanvas?.toDataURL === 'function' ? tokenCanvas.toDataURL() : '';
        const meta = getAttrMeta(item.type);

        if (orbEl) {
            orbEl.innerHTML = url ? `<img src="${url}" alt="" class="gacha-orb-img"/>` : '●';
        }
        if (nameEl) {
            nameEl.textContent = item.miracle ? `✦ ${item.name}` : item.name;
            nameEl.style.color = item.miracle ? '#fde047' : (meta.color || '#f8fafc');
        }
        if (slotEl) {
            slotEl.classList.add('is-revealed');
            if (item.miracle) slotEl.classList.add('is-miracle');
        }
        playGachaTone(item.miracle ? 880 : 520 + idx * 110, item.miracle ? 0.28 : 0.11, 'triangle', item.miracle ? 0.085 : 0.055);
        if (item.miracle) {
            setTimeout(() => playGachaTone(1174, 0.24, 'sine', 0.075), 110);
            shockwaves.push({ x: 0, y: domeR * 0.92, r: 8, maxR: domeR * 1.65, color: '#fde047', life: 1 });
        }
        const count = item.miracle ? 28 : 12;
        for (let k = 0; k < count; k++) {
            const a = (Math.PI * 2 * k) / count + Math.random() * 0.25;
            sparks.push({
                x: (idx - 1) * 26,
                y: domeR * 0.96,
                vx: Math.cos(a) * (1.8 + Math.random() * 3.6),
                vy: Math.sin(a) * (1.8 + Math.random() * 3.6) - 1.5,
                life: 1,
                color: item.miracle ? '#fde047' : (meta.color || '#34d399'),
            });
        }
    };

    const markReady = () => {
        if (phase === 'ready' || phase === 'panning') return;
        phase = 'ready';
        if (subEl) {
            subEl.textContent = hasMiracle
                ? '✨ 物理奇迹突破！封印金球滚出舱门！点击落入钉盘'
                : '🎉 3 枚物理出舱弹珠已就位！点击下方运镜落入钉盘';
            if (hasMiracle) subEl.style.color = '#fde047';
        }
        if (goBtn) {
            goBtn.disabled = false;
            goBtn.textContent = '⬇ 落入钉盘投掷';
        }
        if (hasMiracle) showToast('✦ 奇迹突破出货！未解锁稀有金球滚出舱门！');
    };

    /**
     * 核心 2D 刚体搅拌与出闸物理引擎（实时渲染与跳过结算复用同一套物理引擎）
     */
    const stepGachaPhysics = (dt, emitEffects = true) => {
        const SUBSTEPS = 2;
        const subDt = dt / SUBSTEPS;
        const GRAVITY = 410;
        const omega = phase === 'mixing' ? 5.8 : (phase === 'dispensing' ? 3.4 : 0.65);
        const gateHalfW = Math.max(12.5, domeR * 0.21);
        const paddleLen = domeR * 0.78;
        const paddleThick = 4.2;

        if (gateCooldown > 0) gateCooldown = Math.max(0, gateCooldown - dt);
        const gateIsOpen = phase === 'dispensing' && drawnResults.length < targetCount && gateCooldown <= 0;
        gateOpenAnim += ((gateIsOpen ? 1 : 0) - gateOpenAnim) * Math.min(1, dt * 14);
        leverPull += (((phase === 'dispensing' || phase === 'ready') ? 1 : 0) - leverPull) * Math.min(1, dt * 8);

        for (let s = 0; s < SUBSTEPS; s++) {
            paddleAngle += omega * subDt;

            // 1) 更新在球舱内的刚体球
            const activeDome = [];
            for (let i = 0; i < balls.length; i++) {
                const b = balls[i];
                if (b.state !== 'dome') continue;
                activeDome.push(b);

                b.vy += GRAVITY * subDt;
                // 搅拌期间额外施加温和旋涡扰动防止底部死锁
                if (phase === 'mixing') {
                    const swirl = 42;
                    b.vx += (-b.y / domeR) * swirl * subDt;
                    b.vy += (b.x / domeR) * swirl * subDt;
                }
                const drag = Math.pow(0.992, subDt * 60);
                b.vx *= drag;
                b.vy *= drag;
                const spd = Math.hypot(b.vx, b.vy);
                if (spd > 360) {
                    b.vx = (b.vx / spd) * 360;
                    b.vy = (b.vy / spd) * 360;
                }
                b.x += b.vx * subDt;
                b.y += b.vy * subDt;

                // 与 3 片旋转黄铜搅拌桨的线段刚体碰撞
                if (phase === 'mixing' || phase === 'dispensing') {
                    for (let p = 0; p < 3; p++) {
                        const a = paddleAngle + (Math.PI * 2 * p) / 3;
                        const dx = Math.cos(a);
                        const dy = Math.sin(a);
                        const proj = Math.max(8, Math.min(paddleLen, b.x * dx + b.y * dy));
                        const cx = dx * proj;
                        const cy = dy * proj;
                        const rx = b.x - cx;
                        const ry = b.y - cy;
                        const distSq = rx * rx + ry * ry;
                        const minD = b.r + paddleThick;
                        if (distSq < minD * minD && distSq > 1e-6) {
                            const dist = Math.sqrt(distSq);
                            const nx = rx / dist;
                            const ny = ry / dist;
                            b.x += nx * (minD - dist + 0.15);
                            b.y += ny * (minD - dist + 0.15);
                            // 搅拌桨该点线速度 v = omega × r
                            const pvx = -dy * omega * proj;
                            const pvy = dx * omega * proj;
                            const rvx = b.vx - pvx;
                            const rvy = b.vy - pvy;
                            const vn = rvx * nx + rvy * ny;
                            if (vn < 0) {
                                b.vx -= 1.55 * vn * nx;
                                b.vy -= 1.55 * vn * ny;
                            }
                        }
                    }
                }

                // 圆形玻璃球舱内壁 + 底部物理闸门判定
                const dist = Math.hypot(b.x, b.y);
                const wallLimit = domeR - b.r - 2;
                const inGateZone = gateIsOpen
                    && b.y > domeR * 0.55
                    && Math.abs(b.x) < gateHalfW - b.r * 0.25;

                if (inGateZone && b.y >= domeR - b.r * 0.55 && drawnResults.length < targetCount) {
                    // 真实物理出舱！！该弹珠即刻锁定为抽中结果
                    const slotIdx = drawnResults.length;
                    b.state = 'chute';
                    b.slotIdx = slotIdx;
                    b.chuteT = 0;
                    const resultItem = { type: b.type, miracle: b.miracle, name: b.name };
                    drawnResults.push(resultItem);
                    if (b.miracle) hasMiracle = true;
                    gateCooldown = 0.28; // 机械擒纵间隔，一次放行 1 颗
                    if (emitEffects) {
                        playGachaTone(320 + slotIdx * 90, 0.08, 'sine', 0.055);
                    }
                    continue;
                }

                if (dist > wallLimit && !inGateZone) {
                    const nx = b.x / (dist || 1);
                    const ny = b.y / (dist || 1);
                    b.x = nx * wallLimit;
                    b.y = ny * wallLimit;
                    const vn = b.vx * nx + b.vy * ny;
                    if (vn > 0) {
                        b.vx -= 1.58 * vn * nx;
                        b.vy -= 1.58 * vn * ny;
                    }
                }
            }

            // 2) 全对全真实球-球弹性碰撞
            for (let i = 0; i < activeDome.length; i++) {
                const a = activeDome[i];
                for (let j = i + 1; j < activeDome.length; j++) {
                    const b = activeDome[j];
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const minD = a.r + b.r;
                    const distSq = dx * dx + dy * dy;
                    if (distSq < minD * minD && distSq > 1e-6) {
                        const dist = Math.sqrt(distSq);
                        const nx = dx / dist;
                        const ny = dy / dist;
                        const overlap = (minD - dist) * 0.52;
                        a.x -= nx * overlap;
                        a.y -= ny * overlap;
                        b.x += nx * overlap;
                        b.y += ny * overlap;

                        const rvx = b.vx - a.vx;
                        const rvy = b.vy - a.vy;
                        const vn = rvx * nx + rvy * ny;
                        if (vn < 0) {
                            const imp = -0.82 * vn;
                            a.vx -= imp * nx;
                            a.vy -= imp * ny;
                            b.vx += imp * nx;
                            b.vy += imp * ny;
                        }
                    }
                }
            }
        }

        // 3) 推进已掉出底闸、沿导轨滚入托盘的弹珠
        let allCollected = drawnResults.length >= targetCount;
        for (const b of balls) {
            if (b.state !== 'chute') continue;
            allCollected = false;
            b.chuteT += dt / 0.34;
            if (b.chuteT >= 1) {
                b.state = 'collected';
                revealSlot(b.slotIdx, drawnResults[b.slotIdx]);
            }
        }
        if (allCollected && drawnResults.length >= targetCount && phase === 'dispensing') {
            markReady();
        }
    };

    const finishInstantPhysics = () => {
        if (phase === 'ready' || phase === 'panning') return;
        phase = 'dispensing';
        gateCooldown = 0;
        let guard = 0;
        // 同步步进同一 2D 物理引擎，直到 3 颗物理弹珠自然滚出底闸
        while (drawnResults.length < targetCount && guard < 1800) {
            gateCooldown = 0;
            stepGachaPhysics(1 / 60, false);
            guard++;
        }
        // 极罕见超时保护：直接选取距底闸最近的在舱物理弹珠
        while (drawnResults.length < targetCount) {
            const candidate = balls
                .filter(b => b.state === 'dome')
                .sort((a, b) => Math.hypot(a.x, a.y - domeR) - Math.hypot(b.x, b.y - domeR))[0];
            if (!candidate) break;
            const slotIdx = drawnResults.length;
            candidate.state = 'collected';
            candidate.slotIdx = slotIdx;
            const item = { type: candidate.type, miracle: candidate.miracle, name: candidate.name };
            drawnResults.push(item);
            if (item.miracle) hasMiracle = true;
        }
        for (const b of balls) {
            if (b.state === 'chute') b.state = 'collected';
        }
        for (let i = 0; i < drawnResults.length; i++) {
            revealSlot(i, drawnResults[i]);
        }
        markReady();
    };

    const triggerDownwardPanAndExit = () => {
        if (done) return;
        done = true;
        phase = 'panning';
        if (rafId) cancelAnimationFrame(rafId);
        root.classList.add('is-panning-down');
        setTimeout(() => {
            root.remove();
            onComplete?.(drawnResults.slice());
        }, 420);
    };

    skipBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (phase !== 'ready') finishInstantPhysics();
        else triggerDownwardPanAndExit();
    });
    goBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (phase === 'ready') triggerDownwardPanAndExit();
    });
    root.querySelector('.gacha-stage')?.addEventListener('click', () => {
        if (phase === 'mixing') {
            phase = 'dispensing';
            if (subEl) subEl.textContent = '底闸已物理滑开！等待 3 枚弹珠自然滚落出舱…';
        } else if (phase === 'dispensing') {
            finishInstantPhysics();
        }
    });

    const draw = (ts) => {
        if (done) return;
        const dt = lastTs ? Math.min(0.04, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;
        elapsed += dt;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(240, Math.round(canvas.clientWidth || 330));
        const H = Math.max(165, Math.round(canvas.clientHeight || 225));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }
        const targetDomeR = Math.min(W * 0.31, H * 0.37, 78);
        if (Math.abs(targetDomeR - domeR) > 3) {
            domeR = targetDomeR;
        }

        if (phase === 'mixing') {
            if (elapsed - lastClink > 0.11) {
                lastClink = elapsed;
                playGachaTone(240 + Math.random() * 190, 0.03, 'triangle', 0.02);
            }
            if (elapsed >= 0.85) {
                phase = 'dispensing';
                if (subEl) subEl.textContent = '底闸已物理开启！滚出底口的 3 枚弹珠即为本轮手牌';
                playGachaTone(420, 0.09, 'sine', 0.05);
            }
        }

        stepGachaPhysics(dt, true);

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);

        const cx = W / 2;
        const cy = H * 0.43;
        const shakeX = phase === 'mixing' ? (Math.random() - 0.5) * 2.4 : 0;
        const shakeY = phase === 'mixing' ? (Math.random() - 0.5) * 1.8 : 0;
        ctx.translate(cx + shakeX, cy + shakeY);

        // 1. 奇迹旋转圣光放射束
        if (hasMiracle && phase === 'ready') {
            ctx.save();
            ctx.rotate(ts * 0.0007);
            for (let r = 0; r < 10; r++) {
                const a = (Math.PI * 2 * r) / 10;
                ctx.fillStyle = 'rgba(253, 224, 71, 0.12)';
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, domeR * 2.1, a, a + 0.18);
                ctx.closePath();
                ctx.fill();
            }
            ctx.restore();
        }

        // 2. 重工黄铜机台底座 + 螺栓装饰 + 底部透明出球滑道
        const baseGrad = ctx.createLinearGradient(0, domeR * 0.58, 0, domeR * 1.24);
        baseGrad.addColorStop(0, '#334155');
        baseGrad.addColorStop(0.45, '#1e293b');
        baseGrad.addColorStop(1, '#0b1120');
        ctx.fillStyle = baseGrad;
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-domeR * 0.82, domeR * 0.56, domeR * 1.64, domeR * 0.66, 11);
        ctx.fill();
        ctx.stroke();

        // 黄铜铆钉
        ctx.fillStyle = '#fbbf24';
        for (const rx of [-domeR * 0.68, domeR * 0.68]) {
            for (const ry of [domeR * 0.72, domeR * 1.08]) {
                ctx.beginPath();
                ctx.arc(rx, ry, 2.3, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // 透明出球导轨窗口（可见弹珠滑落轨迹）
        ctx.fillStyle = '#020617';
        ctx.strokeStyle = gateOpenAnim > 0.2 ? '#34d399' : '#b45309';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-24, domeR * 0.72, 48, domeR * 0.42, 7);
        ctx.fill();
        ctx.stroke();

        // 右侧机械黄铜拉杆（随开启阶段下压）
        const leverAng = phase === 'mixing'
            ? -0.45 + Math.sin(ts * 0.022) * 0.22
            : -0.45 + leverPull * 1.15;
        ctx.save();
        ctx.translate(domeR * 0.84, domeR * 0.84);
        ctx.rotate(leverAng);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(20, -18);
        ctx.stroke();
        const knobGrad = ctx.createRadialGradient(18, -20, 1, 20, -18, 6.5);
        knobGrad.addColorStop(0, '#fca5a5');
        knobGrad.addColorStop(0.5, '#ef4444');
        knobGrad.addColorStop(1, '#7f1d1d');
        ctx.fillStyle = knobGrad;
        ctx.beginPath();
        ctx.arc(20, -18, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3. 球舱深海玻璃背底
        const domeBg = ctx.createRadialGradient(-domeR * 0.26, -domeR * 0.28, 4, 0, 0, domeR);
        domeBg.addColorStop(0, 'rgba(30, 64, 108, 0.78)');
        domeBg.addColorStop(0.68, 'rgba(12, 22, 42, 0.92)');
        domeBg.addColorStop(1, 'rgba(4, 8, 18, 0.98)');
        ctx.fillStyle = domeBg;
        ctx.beginPath();
        ctx.arc(0, 0, domeR, 0, Math.PI * 2);
        ctx.fill();

        // 4. 球舱内旋转三叶黄铜搅拌桨 + 40 颗真实物理复合弹珠
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, domeR - 2, 0, Math.PI * 2);
        ctx.clip();

        // 搅拌桨叶片
        ctx.save();
        ctx.rotate(paddleAngle);
        for (let p = 0; p < 3; p++) {
            ctx.rotate((Math.PI * 2) / 3);
            const pGrad = ctx.createLinearGradient(0, -3, domeR * 0.78, 3);
            pGrad.addColorStop(0, '#f59e0b');
            pGrad.addColorStop(1, 'rgba(180, 83, 9, 0.65)');
            ctx.fillStyle = pGrad;
            ctx.beginPath();
            ctx.roundRect(6, -3.2, domeR * 0.72, 6.4, 3);
            ctx.fill();
            ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
            ctx.lineWidth = 0.8;
            ctx.stroke();
        }
        // 中央轴承
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 渲染球舱内 40 颗真实物理弹珠（奇迹金珠带璀璨金环脉冲，一眼可见它正在舱内翻滚！）
        for (const b of balls) {
            if (b.state !== 'dome') continue;
            if (b.miracle) {
                const pulse = 0.65 + 0.35 * Math.sin(ts * 0.012);
                ctx.save();
                ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
                ctx.shadowColor = '#fde047';
                ctx.shadowBlur = 10;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.r + 2.2, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            drawCompositeAmmo(ctx, b.recipe, {
                x: b.x,
                y: b.y,
                radius: b.r,
                angle: Math.atan2(b.vy, b.vx),
                time: ts / 1000,
                animated: false,
            });
        }
        ctx.restore();

        // 5. 物理滑门闸口视觉（左右双扇黄铜闸片向两侧滑开）
        const gateHalfW = Math.max(12.5, domeR * 0.21);
        const slide = gateOpenAnim * gateHalfW;
        ctx.fillStyle = gateOpenAnim > 0.2 ? '#34d399' : '#f59e0b';
        ctx.fillRect(-gateHalfW - slide, domeR - 3, gateHalfW, 5.5);
        ctx.fillRect(slide, domeR - 3, gateHalfW, 5.5);

        // 6. 沿导轨掉出舱口的物理弹珠
        for (const b of balls) {
            if (b.state !== 'chute') continue;
            const targetX = (b.slotIdx - (targetCount - 1) / 2) * 52;
            const startY = domeR - 2;
            const endY = domeR * 1.24;
            const t = Math.min(1, b.chuteT);
            const px = targetX * (t * t);
            const py = startY + (endY - startY) * t;
            if (b.miracle) {
                ctx.save();
                ctx.strokeStyle = '#fde047';
                ctx.shadowColor = '#fde047';
                ctx.shadowBlur = 14;
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.arc(px, py, b.r + 3, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            drawCompositeAmmo(ctx, b.recipe, {
                x: px,
                y: py,
                radius: b.r * 1.12,
                angle: Math.PI / 2,
                time: ts / 1000,
                animated: true,
            });
        }

        // 7. 玻璃球舱双层黄铜外圈与曲面玻璃高光
        ctx.strokeStyle = hasMiracle && phase === 'ready' ? '#fde047' : '#d97706';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, domeR + 1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, domeR - 1.5, 0, Math.PI * 2);
        ctx.stroke();

        // 玻璃弯月高光
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, domeR - 7, -Math.PI * 0.78, -Math.PI * 0.42);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, domeR - 7, Math.PI * 0.12, Math.PI * 0.32);
        ctx.stroke();

        // 8. 冲击波与粒子
        for (let i = shockwaves.length - 1; i >= 0; i--) {
            const sw = shockwaves[i];
            sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 6);
            sw.life -= dt * 1.8;
            if (sw.life <= 0) { shockwaves.splice(i, 1); continue; }
            ctx.strokeStyle = sw.color;
            ctx.globalAlpha = Math.max(0, sw.life);
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.x += s.vx;
            s.y += s.vy;
            s.vy += 0.1;
            s.life -= dt * 1.8;
            if (s.life <= 0) { sparks.splice(i, 1); continue; }
            ctx.globalAlpha = Math.max(0, s.life);
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();

        rafId = requestAnimationFrame(draw);
    };

    document.body.appendChild(root);
    rafId = requestAnimationFrame(draw);
    return true;
}
