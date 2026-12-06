/**
 * src/ui/gacha_ceremony.js — [v11.0-M4] 遗物解锁弹珠池 + 扭蛋弹珠机三选一抽奖演出 + 向下运镜转场至钉盘
 *
 * 流程：
 *  1) 遗物主导弹珠解锁池：默认池仅含基础核心弹珠 + 玩家已持有遗物解锁的属性弹珠；
 *     未解锁的稀有属性弹珠保留 2.5% 极低概率触发「✦ 奇迹突破出货」并播放专属金色爆发庆祝演出；
 *  2) 完整扭蛋机抽奖过程：黄铜炼金摇奖球舱内 22 颗复合属性弹珠剧烈翻滚碰撞 → 摇臂拉下 → 依次喷出 3 颗结果珠；
 *  3) 向下运镜转场：点击「⬇ 落入钉盘投掷」后，3 颗弹珠沿底槽坠落，整个抽奖幕布平滑向上滑出（模拟镜头下移），
 *     无缝衔接下方已就位的研磨钉盘！
 */
import { RELIC_DB } from '../config.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { getAttrMeta } from './bullet_card.js';
import { showToast } from '../utils/math_utils.js';

export const MIRACLE_UNLOCK_CHANCE = 0.025; // 未解锁稀有弹珠 2.5% 奇迹出货率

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
    // 兼容已有的 unlockedWeights 显式解锁权重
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
 * 按遗物解锁池抽取 N 颗弹珠；未解锁稀有属性享有 2.5% 极低概率「奇迹突破出货」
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
 * 全屏「炼金扭蛋弹珠机」抽奖演出 + 向下运镜滑入钉盘（严格适配 375×667）
 */
export function openGachaDrawCeremony(game, drawnMarbles = [], { onComplete = null } = {}) {
    if (typeof document === 'undefined' || !drawnMarbles.length) {
        onComplete?.();
        return false;
    }
    document.getElementById('gacha-draw-overlay')?.remove();

    const hasMiracle = drawnMarbles.some(m => m.miracle);
    const { unlockedList } = resolveRelicMarblePools(game);

    const root = document.createElement('div');
    root.id = 'gacha-draw-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '炼金扭蛋弹珠机');

    // G3 门禁：阻断全部底层穿透事件
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopLeak, { passive: true });
    });

    root.innerHTML = `
        <div class="gacha-shell">
            <div class="gacha-header">
                <div class="pf-title"><span>🎰 炼金弹珠摇奖机</span><span class="pf-ev-badge">遗物池 ${unlockedList.length} 种</span></div>
                <button type="button" class="pf-mini-btn" data-gacha-skip>跳过</button>
            </div>
            <div class="gacha-subtitle" data-gacha-sub>正在摇动炼金球舱，抽取本轮 3 枚弹珠…</div>
            <div class="gacha-stage">
                <canvas id="gacha-machine-canvas"></canvas>
            </div>
            <div class="gacha-reveal-row" data-gacha-row>
                ${drawnMarbles.map((_, i) => `
                    <div class="gacha-pedestal" data-gacha-slot="${i}">
                        <div class="gacha-slot-badge">#${i + 1}</div>
                        <div class="gacha-slot-orb" data-gacha-orb="${i}">?</div>
                        <div class="gacha-slot-name" data-gacha-name="${i}">摇奖中…</div>
                    </div>
                `).join('')}
            </div>
            <div class="pf-footer-actions">
                <button type="button" class="pf-btn-primary" data-gacha-go style="background:#f59e0b;color:#0f172a;border:2px solid #fde68a;" disabled>⏳ 扭蛋摇奖中…</button>
            </div>
        </div>
    `;

    const canvas = root.querySelector('#gacha-machine-canvas');
    const subEl = root.querySelector('[data-gacha-sub]');
    const goBtn = root.querySelector('[data-gacha-go]');
    const skipBtn = root.querySelector('[data-gacha-skip]');

    // 球舱内 20 颗翻滚装饰弹珠
    const domeBalls = [];
    for (let i = 0; i < 20; i++) {
        const type = ALL_ELEMENTAL_POOL[i % ALL_ELEMENTAL_POOL.length];
        const ang = (Math.PI * 2 * i) / 20;
        domeBalls.push({
            recipe: makePreviewRecipe(type),
            x: Math.cos(ang) * 32,
            y: Math.sin(ang) * 32,
            vx: (Math.random() - 0.5) * 6,
            vy: (Math.random() - 0.5) * 6,
        });
    }

    let phase = 'spinning'; // 'spinning' | 'revealing' | 'ready' | 'panning'
    let elapsed = 0;
    let revealedCount = 0;
    let lastTick = 0;
    let rafId = null;
    let lastTs = 0;
    let done = false;
    const sparks = [];

    const revealSlot = (idx) => {
        const item = drawnMarbles[idx];
        if (!item) return;
        const slotEl = root.querySelector(`[data-gacha-slot="${idx}"]`);
        const orbEl = root.querySelector(`[data-gacha-orb="${idx}"]`);
        const nameEl = root.querySelector(`[data-gacha-name="${idx}"]`);
        const recipe = makePreviewRecipe(item.type);
        const tokenCanvas = getAmmoTokenCanvas(recipe, 28);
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
        playGachaTone(item.miracle ? 880 : 520 + idx * 110, item.miracle ? 0.24 : 0.1, 'triangle', item.miracle ? 0.08 : 0.055);
        for (let k = 0; k < (item.miracle ? 26 : 10); k++) {
            const a = (Math.PI * 2 * k) / (item.miracle ? 26 : 10);
            sparks.push({
                x: 0,
                y: 64,
                vx: Math.cos(a) * (1.5 + Math.random() * 3.5),
                vy: Math.sin(a) * (1.5 + Math.random() * 3.5) - 1.2,
                life: 1,
                color: item.miracle ? '#fde047' : (meta.color || '#34d399'),
            });
        }
    };

    const finishRevealAll = () => {
        while (revealedCount < drawnMarbles.length) {
            revealSlot(revealedCount++);
        }
        phase = 'ready';
        if (subEl) {
            subEl.textContent = hasMiracle
                ? '✨ 奇迹突破！极低概率抽中未解锁稀有弹珠！点击落入钉盘'
                : '🎉 3 枚弹珠已出舱！点击下方镜头下移至钉盘投掷';
            if (hasMiracle) subEl.style.color = '#fde047';
        }
        if (goBtn) {
            goBtn.disabled = false;
            goBtn.textContent = '⬇ 落入钉盘投掷';
        }
        if (hasMiracle) showToast('✦ 奇迹突破出货！未解锁稀有弹珠现身！');
    };

    const triggerDownwardPanAndExit = () => {
        if (done) return;
        done = true;
        phase = 'panning';
        if (rafId) cancelAnimationFrame(rafId);
        // 向下运镜：扭蛋幕布整体向上滑出，模拟摄像机平滑向下平移进入下方钉盘
        root.classList.add('is-panning-down');
        setTimeout(() => {
            root.remove();
            onComplete?.();
        }, 420);
    };

    skipBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (phase !== 'ready') finishRevealAll();
        else triggerDownwardPanAndExit();
    });
    goBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (phase === 'ready') triggerDownwardPanAndExit();
    });
    root.querySelector('.gacha-stage')?.addEventListener('click', () => {
        if (phase === 'spinning' || phase === 'revealing') finishRevealAll();
    });

    const draw = (ts) => {
        if (done) return;
        const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;
        elapsed += dt;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(240, Math.round(canvas.clientWidth || 330));
        const H = Math.max(150, Math.round(canvas.clientHeight || 210));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }

        if (phase === 'spinning') {
            if (elapsed - lastTick > 0.11) {
                lastTick = elapsed;
                playGachaTone(240 + Math.random() * 180, 0.035, 'square', 0.02);
            }
            if (elapsed >= 0.72) {
                phase = 'revealing';
                elapsed = 0;
            }
        } else if (phase === 'revealing') {
            const targetRev = Math.min(drawnMarbles.length, Math.floor(elapsed / 0.26) + 1);
            while (revealedCount < targetRev) {
                revealSlot(revealedCount++);
            }
            if (revealedCount >= drawnMarbles.length && elapsed >= drawnMarbles.length * 0.26 + 0.12) {
                finishRevealAll();
            }
        }

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);

        const cx = W / 2;
        const domeR = Math.min(W * 0.30, H * 0.38, 76);
        const cy = H * 0.44;
        const shakeX = phase === 'spinning' ? (Math.random() - 0.5) * 4.5 : 0;
        const shakeY = phase === 'spinning' ? (Math.random() - 0.5) * 3.5 : 0;

        ctx.translate(cx + shakeX, cy + shakeY);

        // 奇迹金色光柱背景
        if (hasMiracle && phase === 'ready') {
            const rayG = ctx.createRadialGradient(0, 0, domeR * 0.3, 0, 0, domeR * 2.2);
            rayG.addColorStop(0, 'rgba(253, 224, 71, 0.35)');
            rayG.addColorStop(1, 'rgba(253, 224, 71, 0)');
            ctx.fillStyle = rayG;
            ctx.beginPath();
            ctx.arc(0, 0, domeR * 2.2, 0, Math.PI * 2);
            ctx.fill();
        }

        // 黄铜底座与出球滑道
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-domeR * 0.78, domeR * 0.62, domeR * 1.56, domeR * 0.58, 10);
        ctx.fill();
        ctx.stroke();

        // 出球口黑槽
        ctx.fillStyle = '#020617';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-22, domeR * 0.76, 44, 22, 6);
        ctx.fill();
        ctx.stroke();

        // 右侧黄铜摇臂
        const leverAngle = phase === 'spinning' ? Math.sin(ts * 0.025) * 0.6 : (phase === 'ready' ? 0.55 : -0.35);
        ctx.save();
        ctx.translate(domeR * 0.80, domeR * 0.82);
        ctx.rotate(leverAngle);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(20, -18);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(20, -18, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 玻璃球舱背底
        const domeBg = ctx.createRadialGradient(-domeR * 0.25, -domeR * 0.25, 4, 0, 0, domeR);
        domeBg.addColorStop(0, 'rgba(30, 58, 95, 0.75)');
        domeBg.addColorStop(1, 'rgba(6, 11, 24, 0.94)');
        ctx.fillStyle = domeBg;
        ctx.beginPath();
        ctx.arc(0, 0, domeR, 0, Math.PI * 2);
        ctx.fill();

        // 舱内疯狂翻滚的复合属性弹珠
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, domeR - 3, 0, Math.PI * 2);
        ctx.clip();
        const speedBoost = phase === 'spinning' ? 2.4 : (phase === 'revealing' ? 1.2 : 0.28);
        for (const b of domeBalls) {
            b.x += b.vx * speedBoost;
            b.y += b.vy * speedBoost;
            if (phase === 'spinning') {
                b.vx += (Math.random() - 0.5) * 1.4;
                b.vy += (Math.random() - 0.5) * 1.4;
            } else {
                b.vy += 0.14;
                b.vx *= 0.96;
                b.vy *= 0.96;
            }
            const dist = Math.hypot(b.x, b.y);
            const maxD = domeR - 11;
            if (dist > maxD) {
                const nx = b.x / dist, ny = b.y / dist;
                b.x = nx * maxD;
                b.y = ny * maxD;
                const dot = b.vx * nx + b.vy * ny;
                b.vx -= 1.8 * dot * nx;
                b.vy -= 1.8 * dot * ny;
            }
            drawCompositeAmmo(ctx, b.recipe, {
                x: b.x,
                y: b.y,
                radius: 7.5,
                angle: Math.atan2(b.vy, b.vx),
                time: ts / 1000,
                animated: false,
            });
        }
        ctx.restore();

        // 球舱玻璃高光与黄铜外圈
        ctx.strokeStyle = hasMiracle && phase === 'ready' ? '#fde047' : '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, domeR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, domeR - 6, -Math.PI * 0.78, -Math.PI * 0.38);
        ctx.stroke();

        // 出球粒子爆发
        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.x += s.vx;
            s.y += s.vy;
            s.vy += 0.08;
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
