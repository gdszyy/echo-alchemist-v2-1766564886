/**
 * src/ui/plinko_fusion_ui.js — [v11.1] 纯 2D 刚体物理炼金倍率熔炉 + 合成进化对比演出
 *
 * 演出流程：
 *   1) 选弹仪式（picking）：顶部【主弹炉膛(金)】⟵+【副弹炉膛(紫)】，优先从弹药库存挑副弹。
 *   2) 拆解演出（dissolving, ~0.48s）：副弹飞入顶部漏斗裂变为彩色属性弹珠。
 *   3) 纯 2D 刚体物理滚落（dropping）：真实重力 + 柔和倾台侧向重力 + 55 颗圆钉弹性碰撞 + 12 道底部舱口隔板
 *      碰撞与弹跳，落入哪一槽完全由真实概率物理轨迹决定（瞬间结算同样跑完同一物理引擎）。
 *   4) 进化融合演出（evolving, ~1.35s）：落槽属性球环绕汇聚并撞入原主弹，主弹由原 M3 形态视觉升级为新 M3 形态。
 *   5) 属性对比结算（settled）：展示「原形态 → 新形态」外观对比与完整「原属性 → 新属性 (+增益)」面板。
 */
import {
    buildPlinkoBoardConfig,
    commitPlinkoFusion,
    createPlinkoPhysicsLayout,
    dissolveDonorToMarbles,
    finalizePlinkoFusion,
    getPlinkoFusionContext,
    readPlinkoTalents,
    spawnPlinkoPhysicsBall,
    stepPlinkoPhysicsBall,
    summarizeMarbles,
} from '../plinko_fusion.js';
import { getAttrMeta, buildBulletCardModel } from './bullet_card.js';
import {
    getAmmoAppearance,
    getExtraMulticast,
    MULTICAST_RULE_EXPLAINER,
} from '../utils/ammo_readability.js';
import { ammoSprite, getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { getAttributeIcon, getIcon } from '../pixel/icons.js';
import { RAMPS } from '../pixel/palette.js';
import { showToast } from '../entities.js';
import { ensureAmmoVault } from '../combat/ammo_vault.js';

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
    lightning:  { ramp: 'volt',   icon: 'bolt',    rim: '#facc15', core: '#fef9c3' },
    venom:      { ramp: 'venom',  icon: 'drop',    rim: '#4ade80', core: '#dcfce7' },
    bounce:     { ramp: 'rose',   icon: 'bounce',  rim: '#f472b6', core: '#fce7f3' },
    pierce:     { ramp: 'arcane', icon: 'arrow',   rim: '#a855f7', core: '#f3e8ff' },
    scatter:    { ramp: 'brass',  icon: 'trident', rim: '#d97706', core: '#fef3c7' },
    laser:      { ramp: 'cyan',   icon: 'beam',    rim: '#38bdf8', core: '#e0f2fe' },
    echo:       { ramp: 'slate',  icon: 'rings',   rim: '#cbd5e1', core: '#ffffff' },
    multicast:  { ramp: 'brass',  icon: 'star',    rim: '#fde047', core: '#ffffff' },
    damage:     { ramp: 'blood',  icon: 'gem',     rim: '#ef4444', core: '#fee2e2' },
};

const _orbDataUrlCache = new Map();
const _marbleSpriteCache = new Map();

function getBucketTheme(mult) {
    return BUCKET_THEME[Math.min(4, Math.max(0, mult))] || BUCKET_THEME[0];
}

const _tokenCanvasUrlCache = new WeakMap();

/**
 * 生成 10 大属性复合分层弹药图标的 DataURL（直接复用 getAmmoTokenCanvas 完整属性缓存）
 */
function getRecipeSpriteDataUrl(recipe, size = 24) {
    if (!recipe) return '';
    try {
        const canvas = getAmmoTokenCanvas(recipe, size);
        if (!canvas || typeof canvas.toDataURL !== 'function') return '';
        if (_tokenCanvasUrlCache.has(canvas)) return _tokenCanvasUrlCache.get(canvas);
        const url = canvas.toDataURL();
        if (url) _tokenCanvasUrlCache.set(canvas, url);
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

function pulseHaptic(pattern) {
    try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(pattern);
        }
    } catch { /* ignore */ }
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

function firstValidPair(context, vault = []) {
    const validMag = (context.slots || [])
        .map((slot, idx) => ({ source: 'mag', index: idx, ok: !slot.reason }))
        .filter(x => x.ok);
    const validVault = (vault || []).map((_, idx) => ({ source: 'vault', index: idx }));
    const all = [...validMag, ...validVault];
    if (all.length < 2) return null;
    // [v11.0-M2] 主弹默认取现役弹匣 1 号槽；副弹优先从弹药库存抽取（不破坏现役 3 槽！）
    const primary = validMag[0] || validVault[0];
    const donor = validVault.find(v => !(v.source === primary.source && v.index === primary.index))
        || validMag.find(m => !(m.source === primary.source && m.index === primary.index));
    if (!primary || !donor) return null;
    return {
        primary: { source: primary.source, index: primary.index },
        donor: { source: donor.source, index: donor.index },
        defaultTab: validVault.length > 0 ? 'vault' : 'mag',
    };
}

function sameRef(a, b) {
    return !!a && !!b && a.source === b.source && a.index === b.index;
}

export function closePlinkoFusion(game) {
    const session = activeSessions.get(game);
    if (!session) return;
    activeSessions.delete(game);
    if (session.rafId) cancelAnimationFrame(session.rafId);
    if (typeof session.cleanupTilt === 'function') session.cleanupTilt();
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
    const vault = ensureAmmoVault(game);
    const pair = firstValidPair(context, vault);
    if (!pair) return false;

    const talents = readPlinkoTalents(game);
    const seed = (game.round || 1) * 31 + (game._ammoFusionSeq || 0) * 17 + (game._runLifecycleEpoch || 0) * 7 + (Date.now() % 97);
    const board = buildPlinkoBoardConfig(talents, seed);

    const root = document.createElement('div');
    root.id = 'plinko-fusion-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '炼金倍率熔炉');

    const session = {
        game,
        context,
        vault,
        options,
        invoker,
        root,
        talents,
        seed,
        board,
        primary: pair.primary,
        donor: pair.donor,
        pickerTab: pair.defaultTab, // 'vault' | 'mag'（库存优先）
        pickingSlot: 'donor', // 点击哪个炉膛，下方点选即填哪个炉膛
        bias: 0,
        liveTilt: 0,          // 当前 3D 物理倾台平滑值 ∈ [-1, 1]
        targetTilt: 0,        // 目标倾台值（触控滑条 / 按住左右 / 陀螺仪 / 键盘）
        gyroEnabled: false,
        gyroTilt: 0,
        manualTilt: 0,
        isManualDragging: false,
        keyTilt: 0,
        state: 'picking',     // 'picking' | 'dissolving' | 'dropping' | 'evolving' | 'settled'
        dissolveTimer: 0,
        dissolveDuration: 0.48,
        evoTimer: 0,
        evoDuration: 1.35,
        evoBurstPlayed: false,
        evoOrbs: [],
        beforeRecipe: null,
        pendingMarbles: [],
        completedDrops: [],
        simulation: null,
        balls: [],
        infusionBeams: [],    // 从倍率槽飞向顶部主弹槽的能量流光
        particles: [],
        floatTexts: [],
        shockwaves: [],
        pegFlashes: new Map(),
        railFlashes: new Map(),
        bucketFlashes: new Map(),
        liveGains: {},
        landedCount: 0,
        rafId: null,
        lastTs: 0,
        dropElapsed: 0,
        nextSpawnIndex: 0,
        pause: null,
        cleanupTilt: null,
    };

    // [v11.0-M1] 挂载至 document.body 独占完整 100dvh 视口，彻底解决 375×667 下被 #game-container 裁切上下空间的问题
    const container = document.body;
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

            <!-- 中部独立深曜石 10 行物理倍率弹珠机 3D 倾台舞台 + 合成进化对比板 -->
            <div class="pf-stage-wrap pf-board-stage" data-pf="stage">
                <div class="pf-board-3d" data-pf="cabinet">
                    <canvas id="plinko-fusion-canvas"></canvas>
                    <div class="pf-glass-sheen" data-pf="sheen"></div>
                </div>
                <div class="pf-evo-panel" data-pf="evo-panel" hidden></div>
            </div>

            <!-- 3D 倾台操控栏：触控/滑条水平仪 + 陀螺仪体感开关 -->
            <div class="pf-tilt-dock" data-pf="tilt-dock">
                <button type="button" class="pf-tilt-btn" data-pf-tilt-btn="-1" aria-label="向左倾斜">◀</button>
                <div class="pf-tilt-track" data-pf="tilt-track" role="slider" aria-label="左右倾台操控" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
                    <div class="pf-tilt-center-mark"></div>
                    <div class="pf-tilt-fill" data-pf="tilt-fill"></div>
                    <div class="pf-tilt-bubble" data-pf="tilt-bubble"></div>
                    <span class="pf-tilt-readout" data-pf="tilt-readout">左右滑动/倾斜操控 · 0°</span>
                </div>
                <button type="button" class="pf-tilt-btn" data-pf-tilt-btn="1" aria-label="向右倾斜">▶</button>
                <button type="button" class="pf-gyro-btn" data-pf="gyro-btn" title="开启手机重力感应倾台">📱体感</button>
            </div>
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
        stage: root.querySelector('[data-pf="stage"]'),
        cabinet: root.querySelector('[data-pf="cabinet"]'),
        sheen: root.querySelector('[data-pf="sheen"]'),
        evoPanel: root.querySelector('[data-pf="evo-panel"]'),
        canvas: root.querySelector('#plinko-fusion-canvas'),
        tiltDock: root.querySelector('[data-pf="tilt-dock"]'),
        tiltTrack: root.querySelector('[data-pf="tilt-track"]'),
        tiltFill: root.querySelector('[data-pf="tilt-fill"]'),
        tiltBubble: root.querySelector('[data-pf="tilt-bubble"]'),
        tiltReadout: root.querySelector('[data-pf="tilt-readout"]'),
        gyroBtn: root.querySelector('[data-pf="gyro-btn"]'),
        tally: root.querySelector('[data-pf="tally"]'),
        action: root.querySelector('[data-pf="action"]'),
    };
    session.els = els;

    // G3 门禁：阻断浮层内一切指针/鼠标/触控事件向底层画布或 window 冒泡
    const stopOverlayLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopOverlayLeak, { passive: true });
    });

    const syncTargetTilt = () => {
        if (session.isManualDragging || session.keyTilt !== 0) {
            session.targetTilt = Math.max(-1, Math.min(1, session.isManualDragging ? session.manualTilt : session.keyTilt));
        } else if (session.gyroEnabled) {
            session.targetTilt = Math.max(-1, Math.min(1, session.gyroTilt));
        } else {
            session.targetTilt = 0;
        }
    };

    const setTrackTiltFromClientX = (clientX) => {
        const rect = els.tiltTrack.getBoundingClientRect();
        if (!rect.width) return;
        const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
        session.manualTilt = Math.max(-1, Math.min(1, norm));
        session.isManualDragging = true;
        syncTargetTilt();
    };

    // 水平仪滑条拖动操控
    let trackPointerId = null;
    els.tiltTrack.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        trackPointerId = e.pointerId;
        els.tiltTrack.setPointerCapture?.(e.pointerId);
        setTrackTiltFromClientX(e.clientX);
    });
    els.tiltTrack.addEventListener('pointermove', (e) => {
        if (trackPointerId !== e.pointerId) return;
        setTrackTiltFromClientX(e.clientX);
    });
    const endTrackDrag = (e) => {
        if (trackPointerId !== null && e.pointerId !== undefined && e.pointerId !== trackPointerId) return;
        trackPointerId = null;
        session.isManualDragging = false;
        session.manualTilt = 0;
        syncTargetTilt();
    };
    els.tiltTrack.addEventListener('pointerup', endTrackDrag);
    els.tiltTrack.addEventListener('pointercancel', endTrackDrag);

    // 直接在倍率台画布上左右拖动也能倾斜台面
    let boardDragStartX = null;
    let boardPointerId = null;
    els.stage.addEventListener('pointerdown', (e) => {
        boardPointerId = e.pointerId;
        boardDragStartX = e.clientX;
        els.stage.setPointerCapture?.(e.pointerId);
    });
    els.stage.addEventListener('pointermove', (e) => {
        if (boardPointerId !== e.pointerId || boardDragStartX === null) return;
        const dx = e.clientX - boardDragStartX;
        if (Math.abs(dx) > 4) {
            session.manualTilt = Math.max(-1, Math.min(1, dx / 95));
            session.isManualDragging = true;
            syncTargetTilt();
        }
    });
    const endBoardDrag = (e) => {
        if (boardPointerId !== null && e.pointerId !== undefined && e.pointerId !== boardPointerId) return;
        boardPointerId = null;
        boardDragStartX = null;
        session.isManualDragging = false;
        session.manualTilt = 0;
        syncTargetTilt();
    };
    els.stage.addEventListener('pointerup', endBoardDrag);
    els.stage.addEventListener('pointercancel', endBoardDrag);

    // 左右按住倾台键
    root.querySelectorAll('[data-pf-tilt-btn]').forEach(btn => {
        const dir = Number(btn.dataset.pfTiltBtn) || 0;
        const holdStart = (e) => {
            e.preventDefault();
            session.manualTilt = dir;
            session.isManualDragging = true;
            btn.classList.add('is-held');
            syncTargetTilt();
        };
        const holdEnd = () => {
            session.isManualDragging = false;
            session.manualTilt = 0;
            btn.classList.remove('is-held');
            syncTargetTilt();
        };
        btn.addEventListener('pointerdown', holdStart);
        btn.addEventListener('pointerup', holdEnd);
        btn.addEventListener('pointerleave', holdEnd);
        btn.addEventListener('pointercancel', holdEnd);
    });

    // 真机陀螺仪重力感应监听（含 iOS 13+ 显式授权）
    const onDeviceOrientation = (e) => {
        if (!session.gyroEnabled) return;
        const gamma = Number(e?.gamma);
        if (!Number.isFinite(gamma)) return;
        const maxDeg = 28;
        const clamped = Math.max(-maxDeg, Math.min(maxDeg, gamma));
        session.gyroTilt = Math.abs(clamped) < 2.5 ? 0 : clamped / maxDeg;
        syncTargetTilt();
    };
    window.addEventListener('deviceorientation', onDeviceOrientation);

    // 如果全局陀螺仪已启用，默认自动联动体感
    if (game?.boardTilt?.enabled) {
        session.gyroEnabled = true;
        els.gyroBtn.classList.add('is-active');
    }
    els.gyroBtn.addEventListener('click', async () => {
        if (session.gyroEnabled) {
            session.gyroEnabled = false;
            session.gyroTilt = 0;
            els.gyroBtn.classList.remove('is-active');
            syncTargetTilt();
            showToast('已关闭重力感应（仍可拖动滑条倾台）');
            return;
        }
        try {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                const perm = await DeviceOrientationEvent.requestPermission();
                if (perm !== 'granted') {
                    showToast('未授予陀螺仪权限，请拖动滑条倾台');
                    return;
                }
            }
            session.gyroEnabled = true;
            if (game?.boardTilt) game.boardTilt.enabled = true;
            els.gyroBtn.classList.add('is-active');
            showToast('📱 重力感应倾台已开启：左右倾斜手机操控弹珠！');
        } catch {
            showToast('当前设备不支持陀螺仪，请拖动滑条倾台');
        }
    });

    // PC 键盘 A/D / ←→ 倾台操控
    const keysDown = new Set();
    const updateKeyTilt = () => {
        const left = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
        const right = keysDown.has('ArrowRight') || keysDown.has('KeyD');
        session.keyTilt = (right ? 1 : 0) - (left ? 1 : 0);
        syncTargetTilt();
    };
    const onKeyDown = (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
            keysDown.add(e.code);
            updateKeyTilt();
        }
    };
    const onKeyUp = (e) => {
        if (keysDown.delete(e.code)) updateKeyTilt();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    session.cleanupTilt = () => {
        window.removeEventListener('deviceorientation', onDeviceOrientation);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
    };

    const getRecipeByRef = (ref) => {
        if (!ref) return null;
        if (ref.source === 'vault') return session.vault[ref.index] || null;
        return context.slots[ref.index]?.recipe || null;
    };

    const getPegPos = (row, col, W, H) => {
        const topY = H * 0.135;
        const botY = H * 0.785;
        const rowH = (botY - topY) / board.rows;
        const colSpacing = Math.min((W - 18) / board.bucketCount, 33);
        const y = topY + row * rowH;
        const rowWidth = row * colSpacing;
        const x = W / 2 - rowWidth / 2 + col * colSpacing;
        return { x, y, colSpacing, rowH, topY, botY };
    };

    const getBucketRect = (bucketIdx, W, H) => {
        const colSpacing = Math.min((W - 12) / board.bucketCount, 33);
        const totalW = colSpacing * board.bucketCount;
        const startX = (W - totalW) / 2;
        const y = H * 0.82;
        const h = Math.max(32, H * 0.15);
        return {
            x: startX + bucketIdx * colSpacing + 1.2,
            y,
            w: colSpacing - 2.4,
            h,
            cx: startX + (bucketIdx + 0.5) * colSpacing,
        };
    };

    const syncCanvasSize = () => {
        // 使用 clientWidth/clientHeight 避免 3D rotateY 投影导致 getBoundingClientRect 宽度抖动
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(260, Math.round(els.canvas.clientWidth || 350));
        const h = Math.max(200, Math.round(els.canvas.clientHeight || 280));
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
        els.cancel.disabled = session.state === 'dissolving' || session.state === 'dropping' || session.state === 'evolving';

        const basePrimary = getRecipeByRef(session.primary);
        const donorRecipe = getRecipeByRef(session.donor);
        // 实时合成中的主弹展示（累加已入槽的 liveGains；进化中/结算后展示最终 product）
        let displayPrimary = basePrimary;
        if ((session.state === 'settled' || (session.state === 'evolving' && session.evoBurstPlayed)) && session.simulation?.product) {
            displayPrimary = session.simulation.product;
        } else if ((session.state === 'dropping' || session.state === 'evolving') && basePrimary) {
            displayPrimary = { ...basePrimary };
            for (const [k, v] of Object.entries(session.liveGains)) {
                displayPrimary[k] = (Number(displayPrimary[k]) || 0) + v;
                if (k === 'laser') displayPrimary.isLaser = true;
            }
        }

        const pm = buildBulletCardModel(displayPrimary, session.primary.index);
        const dm = buildBulletCardModel(donorRecipe, session.donor.index);
        const pImg = getRecipeSpriteDataUrl(displayPrimary, 26);
        const dImg = getRecipeSpriteDataUrl(donorRecipe, 26);
        const donorMarbles = dissolveDonorToMarbles(donorRecipe, talents);
        const donorSpent = session.state === 'dropping' || session.state === 'evolving' || session.state === 'settled';
        const pOriginTag = session.primary.source === 'vault' ? `库存#${session.primary.index + 1}` : `出战#${session.primary.index + 1}`;
        const dOriginTag = session.donor.source === 'vault' ? `库存#${session.donor.index + 1}` : `出战#${session.donor.index + 1}`;
        const donorSpentTag = session.donor.source === 'vault' ? '库存已拆解 · 不占弹匣' : '已拆解 · 补纯净胚珠';
        const donorSpentName = session.donor.source === 'vault' ? '已出库消耗' : '纯净胚珠';
        const donorSpentSub = session.donor.source === 'vault' ? '现役 3 槽完好' : '维持 3 槽弹匣';

        const renderMiniPills = (m) => {
            const list = m.traits.slice(0, 3).map(e => {
                const am = getAttrMeta(e.key);
                const orbUrl = getElementalMarbleDataUrl(e.key, false);
                return `<span class="pf-mini-attr" style="color:${am.color};border-color:${am.border};background:${am.bg};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>${e.value}</span>`;
            });
            if (list.length === 0 && m.extraMulticast > 0) {
                const am = getAttrMeta('multicast');
                const orbUrl = getElementalMarbleDataUrl('multicast', false);
                return `<span class="pf-mini-attr" style="color:${am.color};border-color:${am.border};background:${am.bg};" title="${MULTICAST_RULE_EXPLAINER}"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>+${m.extraMulticast}连</span>`;
            }
            return list.length ? list.join('') : `<span class="pf-mini-attr" style="color:#cbd5e1;border-color:rgba(148,163,184,0.4);">纯胚</span>`;
        };

        els.altar.innerHTML = `
            <button type="button" class="pf-socket pf-socket-main ${isPicking && session.pickingSlot === 'primary' ? 'is-focused' : ''} ${session.state === 'settled' ? 'is-forged' : ''}" data-pf-focus="primary" ${isPicking ? '' : 'disabled'}>
                <div class="pf-socket-tag pf-tag-main">${session.state === 'settled' ? '✨ 锻成主弹' : `主弹(${pOriginTag})`}</div>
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
                <div class="pf-socket-tag pf-tag-donor">${donorSpent ? donorSpentTag : `副弹(${dOriginTag})`}</div>
                <div class="pf-socket-body">
                    <img src="${dImg}" alt="" class="pf-sprite-orb ${donorSpent ? 'is-ghost' : ''}" />
                    <div class="pf-socket-info">
                        <div class="pf-socket-name">${donorSpent ? donorSpentName : dm.shapeLabel}</div>
                        <div class="pf-socket-dmg">${donorSpent ? donorSpentSub : `拆出 ${donorMarbles.length} 颗珠`}</div>
                    </div>
                </div>
                <div class="pf-socket-attrs">${donorSpent ? '<span class="pf-mini-attr" style="color:#94a3b8;border-color:rgba(148,163,184,0.3);">已入炉</span>' : renderMiniPills(dm)}</div>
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
        const donorRecipe = getRecipeByRef(session.donor);
        const marbles = dissolveDonorToMarbles(donorRecipe, talents);
        const summary = summarizeMarbles(marbles);

        if (session.state === 'picking') {
            const tabVault = session.pickerTab === 'vault';
            const listItems = tabVault
                ? session.vault.map((recipe, idx) => ({ ref: { source: 'vault', index: idx }, recipe, disabled: false, label: `库${idx + 1}` }))
                : context.slots.map((slot, idx) => ({ ref: { source: 'mag', index: idx }, recipe: slot.recipe, disabled: !!slot.reason, label: `槽${idx + 1}` }));

            const slotBtns = listItems.length > 0
                ? listItems.map((item) => {
                    const isMain = sameRef(item.ref, session.primary);
                    const isDonor = sameRef(item.ref, session.donor);
                    const m = buildBulletCardModel(item.recipe, item.ref.index);
                    const imgUrl = getRecipeSpriteDataUrl(item.recipe, 20);
                    const tag = isMain ? '主' : (isDonor ? '副' : item.label);
                    return `<button type="button" class="pf-mag-chip ${isMain ? 'is-main' : ''} ${isDonor ? 'is-donor' : ''}" data-pick-src="${item.ref.source}" data-pick-idx="${item.ref.index}" ${item.disabled ? 'disabled' : ''}>
                        <img src="${imgUrl}" alt="" class="pf-mag-sprite" />
                        <span class="pf-mag-meta"><b>${tag}</b> ${m.statsBadge}</span>
                    </button>`;
                }).join('')
                : '<span style="font-size:10.5px;color:#94a3b8;padding:0 6px;">库存暂无弹药，可点「出战」选现役槽</span>';

            const orbPreview = summary.groups.map(g => {
                const url = getElementalMarbleDataUrl(g.key, false);
                const am = getAttrMeta(g.key);
                return `<span class="pf-orb-count" style="color:${am.color};"><img src="${url}" alt="" class="pf-micro-orb"/>×${g.weight}</span>`;
            }).join('');

            els.tray.innerHTML = `
                <div class="pf-picker-row">
                    <div class="pf-src-tabs">
                        <button type="button" class="pf-src-tab ${tabVault ? 'is-active' : ''}" data-pf-tab="vault">库存(${session.vault.length})</button>
                        <button type="button" class="pf-src-tab ${!tabVault ? 'is-active' : ''}" data-pf-tab="mag">出战(${context.slots.length})</button>
                    </div>
                    <div class="pf-mag-strip pf-mag-scroll">${slotBtns}</div>
                </div>
                <div class="pf-orb-strip">
                    <span style="color:#f0abfc;font-weight:800;font-size:10px;">拆珠(${summary.totalCount})：</span>
                    ${orbPreview}
                </div>
            `;

            els.tray.querySelectorAll('[data-pf-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    session.pickerTab = btn.dataset.pfTab === 'vault' ? 'vault' : 'mag';
                    renderTrayBar();
                });
            });
            els.tray.querySelectorAll('[data-pick-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const ref = { source: btn.dataset.pickSrc, index: Number(btn.dataset.pickIdx) };
                    if (ref.source === 'mag' && context.slots[ref.index]?.reason) return;
                    if (session.pickingSlot === 'primary') {
                        if (sameRef(ref, session.donor)) session.donor = session.primary;
                        session.primary = ref;
                    } else {
                        if (sameRef(ref, session.primary)) session.primary = session.donor;
                        session.donor = ref;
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
                <span style="color:#6ee7b7;font-weight:800;font-size:11px;">${
                    session.state === 'dissolving' ? '⚡ 副弹拆解中…'
                    : session.state === 'dropping' ? `🎰 物理滚落 (${session.landedCount}/${summary.totalCount})`
                    : session.state === 'evolving' ? '✨ 属性球合入主弹进化中…'
                    : '✨ 进化锻成'
                }</span>
                ${orbPreview}
            </div>
        `;
    };

    const renderMagnetRow = () => {
        const mutCount = (board.mutatedIndices || []).length;
        els.ev.textContent = mutCount > 0 ? `期望 ×${board.expectedMultiplier.toFixed(2)} · 变异+${mutCount}` : `期望 ×${board.expectedMultiplier.toFixed(2)}`;
        if (session.state === 'picking' && els.sub) {
            els.sub.textContent = mutCount > 0
                ? `🎲 11 槽动态盘面：本轮 ${mutCount} 处倍率槽升级（★标记）！倾台瞄准高倍槽`
                : '11 槽动态倍率台：优先从库存挑副弹拆珠，滚落时可 3D 倾台导向';
        }
    };

    const renderTallyAndAction = () => {
        if (session.state === 'picking') {
            const donorRecipe = getRecipeByRef(session.donor);
            const marbles = dissolveDonorToMarbles(donorRecipe, talents);
            const activeTalents = [];
            if (talents.slotWiden > 0) activeTalents.push(`扩口Lv${talents.slotWiden}`);
            if (talents.slagSalvage > 0) activeTalents.push(`回收Lv${talents.slagSalvage}`);
            if (talents.magnetBias > 0) activeTalents.push(`倾台增幅+${Math.round(board.magnetMaxBias * 100)}%`);
            if (talents.essenceClone > 0) activeTalents.push(`增殖Lv${talents.essenceClone}`);
            if (talents.critOverload > 0) activeTalents.push(`过载Lv${talents.critOverload}`);
            els.tally.innerHTML = `<span>副弹拆出 ${marbles.length} 颗属性珠 · 滚落时可左右倾斜台面导向高倍槽${activeTalents.length ? ` · ✨${activeTalents.join('/')}` : ''}</span>`;
            els.action.textContent = `🔥 开始拆解并投入熔炉（${marbles.length} 颗珠）`;
            els.action.disabled = false;
            return;
        }
        if (session.state === 'dissolving' || session.state === 'dropping') {
            const total = session.pendingMarbles?.length || 0;
            const gainChips = Object.entries(session.liveGains).map(([key, val]) => {
                const m = getAttrMeta(key);
                const orbUrl = getElementalMarbleDataUrl(key, false);
                return `<span class="pf-orb-count" style="color:${m.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>+${val}</span>`;
            }).join('');
            els.tally.innerHTML = `
                <span>${session.state === 'dissolving' ? '⚡ 副弹拆解中…' : `操控倾台！已落槽 ${session.landedCount}/${total}`}</span>
                <div class="pf-tally-gains">${gainChips || '<span style="color:#94a3b8;">微调倾台，靠物理弹跳导向高倍槽！</span>'}</div>
            `;
            els.action.textContent = '⚡ 瞬间物理结算';
            els.action.disabled = false;
            return;
        }
        if (session.state === 'evolving') {
            els.tally.innerHTML = `<span style="color:#fde68a;font-weight:800;">✨ 属性珠正在合入主弹并重构弹丸形态…</span>`;
            els.action.textContent = '⏩ 直接查看属性面板';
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

    const EVO_COMPARE_KEYS = [
        { key: 'damage', label: '伤害', color: '#ef4444' },
        { key: 'pierce', label: '穿透', color: '#c084fc' },
        { key: 'bounce', label: '弹射', color: '#f472b6' },
        { key: 'pyro', label: '火焰', color: '#fb923c' },
        { key: 'cryo', label: '冰霜', color: '#67e8f9' },
        { key: 'lightning', label: '闪电', color: '#facc15' },
        { key: 'venom', label: '剧毒', color: '#4ade80' },
        { key: 'scatter', label: '散射', color: '#f59e0b' },
        { key: 'echo', label: '回响', color: '#818cf8' },
        { key: 'laser', label: '激光', color: '#38bdf8' },
        { key: 'multicast', label: '连射', color: '#fde047' },
    ];

    const renderEvolutionComparisonPanel = () => {
        if (!els.evoPanel || !session.simulation) return;
        const before = session.beforeRecipe || getRecipeByRef(session.primary) || {};
        const after = session.simulation.product || before;
        const beforeImg = getRecipeSpriteDataUrl(before, 42);
        const afterImg = getRecipeSpriteDataUrl(after, 48);
        const beforeModel = buildBulletCardModel(before, session.primary.index);
        const afterModel = buildBulletCardModel(after, session.primary.index);

        const diffRows = [];
        for (const item of EVO_COMPARE_KEYS) {
            const oldVal = item.key === 'laser'
                ? (Number(before.laser) || (before.isLaser ? 1 : 0))
                : (item.key === 'multicast'
                    ? getExtraMulticast(before, { respectSingleLock: false })
                    : Math.round(Number(before[item.key]) || 0));
            const newVal = item.key === 'laser'
                ? (Number(after.laser) || (after.isLaser ? 1 : 0))
                : (item.key === 'multicast'
                    ? getExtraMulticast(after, { respectSingleLock: false })
                    : Math.round(Number(after[item.key]) || 0));
            const delta = newVal - oldVal;
            // 单发子弹（multicast === 0 -> 0）绝不进入进化对比表的连射行
            if (oldVal > 0 || newVal > 0 || item.key === 'damage') {
                diffRows.push({ ...item, oldVal, newVal, delta });
            }
        }
        // 新增或提升的属性排在前面，方便一眼阅读
        diffRows.sort((a, b) => {
            if (a.key === 'damage') return -1;
            if (b.key === 'damage') return 1;
            if ((b.delta > 0) !== (a.delta > 0)) return (b.delta > 0 ? 1 : 0) - (a.delta > 0 ? 1 : 0);
            return b.delta - a.delta || b.newVal - a.newVal;
        });

        const rowsHtml = diffRows.slice(0, 8).map((r) => {
            const up = r.delta > 0;
            const orbUrl = getElementalMarbleDataUrl(r.key, false);
            const isMc = r.key === 'multicast';
            const oldText = isMc ? (r.oldVal > 0 ? `+${r.oldVal}` : '单发') : String(r.oldVal);
            const newText = isMc ? `+${r.newVal}(${1 + r.newVal}发)` : String(r.newVal);
            const tipAttr = isMc ? ` title="${MULTICAST_RULE_EXPLAINER}"` : '';
            return `
                <div class="pf-evo-stat ${up ? 'is-up' : ''}"${tipAttr}>
                    <span class="pf-evo-stat-name" style="color:${r.color};"><img src="${orbUrl}" alt="" class="pf-micro-orb"/>${r.label}</span>
                    <span class="pf-evo-stat-vals">
                        <span class="pf-evo-old">${oldText}</span>
                        <span class="pf-evo-arrow">→</span>
                        <strong class="pf-evo-new" style="color:${up ? r.color : '#cbd5e1'};">${newText}</strong>
                        ${up ? `<span class="pf-evo-delta">+${r.delta}</span>` : ''}
                    </span>
                </div>
            `;
        }).join('');

        const bonuses = [];
        const afterMc = getExtraMulticast(after, { respectSingleLock: false });
        if (afterMc > 0) bonuses.push(`连射+${afterMc}（共 ${1 + afterMc} 连发 · 单发不算连射）`);
        if (session.simulation.refundedFragments > 0) bonuses.push(`熔渣回收 +${session.simulation.refundedFragments} 碎片`);
        if (session.simulation.critBonusDamage > 0) bonuses.push(`过载暴击 伤+${session.simulation.critBonusDamage}`);
        if (session.simulation.critBonusSp > 0) bonuses.push(`过载充能 +1 SP`);

        els.evoPanel.innerHTML = `
            <div class="pf-evo-card">
                <div class="pf-evo-head">✨ 炼金进化完成 · 属性对比</div>
                <div class="pf-evo-morph-row">
                    <div class="pf-evo-unit">
                        <div class="pf-evo-orb-box is-old"><img src="${beforeImg}" alt="" /></div>
                        <div class="pf-evo-unit-label">原形态 · ${beforeModel.shapeLabel}</div>
                    </div>
                    <div class="pf-evo-morph-arrow">━━▶</div>
                    <div class="pf-evo-unit">
                        <div class="pf-evo-orb-box is-new"><img src="${afterImg}" alt="" /></div>
                        <div class="pf-evo-unit-label is-new">新形态 · ${afterModel.shapeLabel}${afterModel.tier > 0 ? ` ★${afterModel.tier}` : ''}</div>
                    </div>
                </div>
                <div class="pf-evo-grid">${rowsHtml}</div>
                ${bonuses.length ? `<div class="pf-evo-bonus">${bonuses.join(' · ')}</div>` : ''}
            </div>
        `;
        els.evoPanel.hidden = false;
    };

    const completeEvolutionToSettled = (W, H) => {
        session.state = 'settled';
        session.evoBurstPlayed = true;
        session.shockwaves.push({ x: W * 0.5, y: H * 0.42, r: 12, maxR: 110, color: '#fbbf24', life: 1 });
        els.sub.textContent = session.simulation?.maxHitMultiplier >= 2
            ? `🎉 命中 ×${session.simulation.maxHitMultiplier} 高倍率！主弹已完成形态进化`
            : '✨ 熔炼完成！请检视主弹的原属性与新属性对比';
        renderEvolutionComparisonPanel();
        renderAllDom();
        pulseMainSocket();
    };

    const beginEvolutionCeremony = (W, H, instant = false) => {
        const primaryRecipe = getRecipeByRef(session.primary);
        const donorRecipe = getRecipeByRef(session.donor);
        session.beforeRecipe = primaryRecipe ? { ...primaryRecipe } : {};
        session.simulation = finalizePlinkoFusion({
            primaryRecipe,
            donorRecipe,
            board,
            marbles: session.pendingMarbles,
            drops: session.completedDrops,
            bias: session.liveTilt,
            round: game.round || 1,
        });

        // 构建环绕飞入主弹的属性融合球队列（按实际落槽增益生成，纯熔渣时生成金色回响火星）
        const orbs = [];
        const entries = Object.entries(session.simulation.gains || {});
        if (entries.length > 0) {
            let idx = 0;
            for (const [key, val] of entries) {
                const count = Math.min(4, Math.max(1, val));
                for (let k = 0; k < count; k++) {
                    orbs.push({ key, idx: idx++, startAngle: 0 });
                }
            }
        } else {
            for (let k = 0; k < 4; k++) orbs.push({ key: 'damage', idx: k, startAngle: 0 });
        }
        orbs.forEach((o, i) => {
            o.startAngle = (Math.PI * 2 * i) / orbs.length - Math.PI / 2;
        });
        session.evoOrbs = orbs;
        session.evoTimer = 0;
        session.evoBurstPlayed = false;

        if (instant) {
            completeEvolutionToSettled(W, H);
            return;
        }
        session.state = 'evolving';
        els.sub.textContent = '✨ 落槽属性球正在汇入主弹，触发形态升级…';
        playPlinkoTone(440, 0.16, 'sine', 0.06);
        renderAllDom();
    };

    // ==================== 纯 2D 刚体物理 Plinko 引擎（与 src/plinko_fusion.js 单测完全共用） ====================
    const getPlinkoLayout = (W, H) => createPlinkoPhysicsLayout(W, H, board);

    const spawnPhysicsBall = (marble, layout) => spawnPlinkoPhysicsBall(marble, layout);

    const stepPhysicsBall = (ball, dt, layout, tilt, emitEffects = true) => stepPlinkoPhysicsBall(ball, dt, layout, tilt, {
        board,
        onPegHit: emitEffects ? (peg, hitBall) => {
            session.pegFlashes.set(peg.key, 1.0);
            if (hitBall.hitCooldown <= 0) {
                hitBall.hitCooldown = 0.045;
                playPlinkoTone(410 + peg.r * 34 + (Math.random() - 0.5) * 18, 0.03, 'triangle', 0.022);
            }
        } : null,
        onRailHit: emitEffects ? (railOrBumper, hitBall) => {
            const flashKey = railOrBumper.key || railOrBumper.side;
            session.railFlashes.set(flashKey, 1.0);
            if (railOrBumper.side) session.railFlashes.set(railOrBumper.side, 0.9);
            if (hitBall.hitCooldown <= 0) {
                hitBall.hitCooldown = 0.05;
                playPlinkoTone(295 + (Math.random() - 0.5) * 14, 0.036, 'sine', 0.024);
            }
        } : null,
    });

    const onBallLanded = (ball, W, H) => {
        const bucket = Math.max(0, Math.min(board.bucketCount - 1, ball.bucket));
        const multiplier = board.buckets[bucket] ?? 0;
        const gain = (ball.marble.weight || 1) * multiplier;
        const drop = {
            id: ball.marble.id,
            key: ball.marble.key,
            weight: ball.marble.weight || 1,
            cloned: !!ball.marble.cloned,
            steps: [],
            bucket,
            multiplier,
            gain,
        };
        ball.drop = drop;
        session.completedDrops.push(drop);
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
                pulseHaptic([12, 22, 16]);
            } else {
                pulseHaptic(6);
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

        if (session.landedCount >= session.pendingMarbles.length) {
            beginEvolutionCeremony(W, H, false);
        }
    };

    const finishInstant = () => {
        if (session.state !== 'dropping' && session.state !== 'dissolving') return;
        const { W, H } = syncCanvasSize();
        const layout = getPlinkoLayout(W, H);
        // 1) 未出膛的弹珠生成真实物理刚体
        while (session.nextSpawnIndex < session.pendingMarbles.length) {
            const marble = session.pendingMarbles[session.nextSpawnIndex++];
            session.balls.push(spawnPhysicsBall(marble, layout));
        }
        // 2) 对所有未落槽弹珠同步跑完同一套 2D 刚体物理引擎（绝不用脚本假随机替代）
        for (const ball of session.balls) {
            if (ball.landed) continue;
            let guard = 0;
            while (!ball.landed && guard < 450) {
                stepPhysicsBall(ball, 1 / 60, layout, session.liveTilt, false);
                guard++;
            }
            if (!ball.landed) {
                const rawIdx = Math.floor((ball.x - layout.startX) / layout.colSpacing);
                ball.bucket = Math.max(0, Math.min(board.bucketCount - 1, rawIdx));
                ball.landed = true;
            }
            const bucket = ball.bucket;
            const multiplier = board.buckets[bucket] ?? 0;
            const gain = (ball.marble.weight || 1) * multiplier;
            const drop = { id: ball.marble.id, key: ball.marble.key, weight: ball.marble.weight || 1, cloned: !!ball.marble.cloned, steps: [], bucket, multiplier, gain };
            session.completedDrops.push(drop);
            session.bucketFlashes.set(bucket, 1.0);
            if (gain > 0) {
                session.liveGains[drop.key] = (session.liveGains[drop.key] || 0) + gain;
                const rect = getBucketRect(bucket, W, H);
                spawnParticles(rect.cx, rect.y + 4, getBucketTheme(multiplier).border, 8, 2.4);
            }
            session.landedCount += 1;
        }
        session.balls = [];
        session.infusionBeams = [];
        // 进入合成进化演出（而不是直接干巴巴跳出文字）
        beginEvolutionCeremony(W, H, false);
        playPlinkoTone(session.simulation.maxHitMultiplier >= 2 ? 780 : 520, 0.14, 'triangle', 0.07);
    };

    const startCeremony = () => {
        if (session.state !== 'picking') return;
        const primaryRecipe = getRecipeByRef(session.primary);
        const donorRecipe = getRecipeByRef(session.donor);
        if (!primaryRecipe || !donorRecipe) return;

        if (els.evoPanel) els.evoPanel.hidden = true;
        session.pendingMarbles = dissolveDonorToMarbles(donorRecipe, board.talents);
        session.completedDrops = [];
        session.simulation = null;
        session.beforeRecipe = { ...primaryRecipe };
        session.state = 'dissolving';
        session.dissolveTimer = 0;
        session.evoTimer = 0;
        session.evoBurstPlayed = false;
        session.evoOrbs = [];
        session.balls = [];
        session.infusionBeams = [];
        session.railFlashes.clear();
        session.liveGains = {};
        session.landedCount = 0;
        session.dropElapsed = 0;
        session.nextSpawnIndex = 0;
        playPlinkoTone(280, 0.22, 'sine', 0.06);
        els.sub.textContent = '⚡ 副弹拆解中… 准备用微倾台面引导物理滚落！';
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
        if (session.state === 'dissolving' || session.state === 'dropping' || session.state === 'evolving') return;
        closePlinkoFusion(game);
        if (typeof options.onCancel === 'function') options.onCancel();
    });
    els.action.addEventListener('click', () => {
        if (session.state === 'picking') startCeremony();
        else if (session.state === 'dissolving' || session.state === 'dropping') finishInstant();
        else if (session.state === 'evolving') {
            const { W, H } = syncCanvasSize();
            completeEvolutionToSettled(W, H);
        }
        else if (session.state === 'settled') confirmAndExit();
    });

    const drawFrame = (ts) => {
        if (!activeSessions.has(game)) return;
        const dt = session.lastTs ? Math.min(0.05, (ts - session.lastTs) / 1000) : 0.016;
        session.lastTs = ts;

        const { W, H, dpr } = syncCanvasSize();

        // 0. 实时 3D 物理倾台平滑插值与 3D 机台视觉驱动
        const spring = Math.min(1, dt * 11);
        session.liveTilt += (session.targetTilt - session.liveTilt) * spring;
        if (Math.abs(session.liveTilt) < 0.002 && session.targetTilt === 0) session.liveTilt = 0;
        const tilt = session.liveTilt;
        if (els.cabinet) {
            const rotY = (tilt * 8.5).toFixed(2);
            const rotX = (Math.abs(tilt) * 2.4).toFixed(2);
            const rotZ = (tilt * 1.8).toFixed(2);
            els.cabinet.style.transform = `rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`;
            // 3D 机台侧框景深厚度阴影（克制倾角，保持稳重质感）
            const rimL = tilt > 0 ? Math.round(tilt * 4) : 0;
            const rimR = tilt < 0 ? Math.round(-tilt * 4) : 0;
            els.cabinet.style.boxShadow = `${(-tilt * 12).toFixed(1)}px 10px 24px rgba(0,0,0,0.6), inset ${rimL}px 0 0 rgba(16,185,129,0.24), inset ${-rimR}px 0 0 rgba(16,185,129,0.24), inset 0 0 22px rgba(16,185,129,${(0.06 + Math.abs(tilt) * 0.12).toFixed(2)})`;
        }
        if (els.sheen) {
            els.sheen.style.transform = `translateX(${(tilt * 34).toFixed(1)}%) skewX(-16deg)`;
            els.sheen.style.opacity = String((0.16 + Math.abs(tilt) * 0.34).toFixed(2));
        }
        // 统计当前处于中段倾台微调窗口（Row 2.0 ~ 7.5 且未超时）的活跃弹珠状态
        const liveBalls = session.balls.filter(b => !b.landed);
        let activeTiltBalls = 0;
        let topZoneBalls = 0;
        let maxTiltFactor = 0;
        for (let i = 0; i < liveBalls.length; i++) {
            const b = liveBalls[i];
            if ((b.tiltFactor || 0) > 0.05) {
                activeTiltBalls += 1;
                if (b.tiltFactor > maxTiltFactor) maxTiltFactor = b.tiltFactor;
            } else if (b.tiltPhase === 'top') {
                topZoneBalls += 1;
            }
        }
        let tiltWindowState = 'standby';
        if (session.state === 'dropping') {
            if (activeTiltBalls > 0) tiltWindowState = 'active';
            else if (topZoneBalls > 0 || session.nextSpawnIndex < session.pendingMarbles.length) tiltWindowState = 'waiting';
            else tiltWindowState = 'locked';
        } else if (session.state === 'evolving' || session.state === 'settled') {
            tiltWindowState = 'locked';
        }

        if (els.tiltBubble && els.tiltFill && els.tiltReadout) {
            const pct = 50 + tilt * 44;
            els.tiltBubble.style.left = `${pct.toFixed(1)}%`;
            els.tiltTrack.setAttribute('aria-valuenow', String(Math.round(tilt * 100)));
            if (els.tiltDock) els.tiltDock.dataset.tiltWindow = tiltWindowState;
            els.tiltTrack.dataset.tiltWindow = tiltWindowState;
            if (tilt >= 0) {
                els.tiltFill.style.left = '50%';
                els.tiltFill.style.width = `${(tilt * 44).toFixed(1)}%`;
            } else {
                els.tiltFill.style.left = `${(50 + tilt * 44).toFixed(1)}%`;
                els.tiltFill.style.width = `${(-tilt * 44).toFixed(1)}%`;
            }
            const deg = Math.round(Math.abs(tilt) * 9);
            const dirText = deg <= 0 ? '0°' : (tilt < 0 ? `◀左${deg}°` : `右${deg}°▶`);
            if (tiltWindowState === 'active') {
                els.tiltTrack.style.borderColor = '#34d399';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.75), 0 0 10px rgba(52,211,153,0.45)';
                els.tiltBubble.style.opacity = '1';
                els.tiltFill.style.opacity = '1';
                els.tiltReadout.style.color = '#6ee7b7';
                els.tiltReadout.textContent = deg > 0
                    ? `⚡中段微调生效 · ${dirText}`
                    : '⚡中段微调窗口开启 · 左右倾台!';
            } else if (tiltWindowState === 'waiting') {
                els.tiltTrack.style.borderColor = 'rgba(251, 191, 36, 0.55)';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.78)';
                els.tiltBubble.style.opacity = '0.72';
                els.tiltFill.style.opacity = '0.55';
                els.tiltReadout.style.color = '#fde68a';
                els.tiltReadout.textContent = `⏳ 顶部入阵(待生效) · ${dirText}`;
            } else if (tiltWindowState === 'locked') {
                els.tiltTrack.style.borderColor = 'rgba(100, 116, 139, 0.42)';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.82)';
                els.tiltBubble.style.opacity = '0.38';
                els.tiltFill.style.opacity = '0.28';
                els.tiltReadout.style.color = '#94a3b8';
                els.tiltReadout.textContent = session.state === 'dropping'
                    ? '🔒 底部落槽区 · 倾台力已归零'
                    : '🔒 落槽已定 · 倾台锁定';
            } else {
                els.tiltTrack.style.borderColor = 'rgba(148, 163, 184, 0.38)';
                els.tiltTrack.style.boxShadow = 'inset 0 2px 6px rgba(0,0,0,0.78)';
                els.tiltBubble.style.opacity = '0.9';
                els.tiltFill.style.opacity = '0.85';
                els.tiltReadout.style.color = '#e2e8f0';
                els.tiltReadout.textContent = deg <= 0
                    ? (session.gyroEnabled ? '📱 体感水平 · 0° (中段生效)' : '微倾台面 · 0° (中段生效)')
                    : `${dirText} · 落入中段生效`;
            }
        }

        const ctx = els.canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        ctx.clearRect(0, 0, W, H);
        const layout = getPlinkoLayout(W, H);
        const apex = { x: W / 2, y: layout.topY, topY: layout.topY };
        const leftBase = getBucketRect(0, W, H);
        const rightBase = getBucketRect(board.bucketCount - 1, W, H);
        const tz = layout.tiltZone;

        // 0.5 倾台侧向重力流场微光提示（仅在有效微调中段高度区间亮起绿金流光 + 动态重力导向箭头）
        if (Math.abs(tilt) > 0.04) {
            const zoneGlowScale = session.state === 'dropping'
                ? (tiltWindowState === 'active' ? Math.max(0.55, maxTiltFactor) : 0.14)
                : 0.35;
            const sideW = W * 0.32 * Math.abs(tilt);
            const gGrad = tilt < 0
                ? ctx.createLinearGradient(0, 0, sideW, 0)
                : ctx.createLinearGradient(W, 0, W - sideW, 0);
            gGrad.addColorStop(0, `rgba(52, 211, 153, ${(Math.abs(tilt) * 0.28 * zoneGlowScale).toFixed(2)})`);
            gGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
            ctx.fillStyle = gGrad;
            ctx.fillRect(tilt < 0 ? 0 : W - sideW, tz.yStart, sideW, Math.max(20, tz.yEnd - tz.yStart));

            if (Math.abs(tilt) > 0.18 && zoneGlowScale > 0.2) {
                const chev = tilt < 0 ? '«' : '»';
                const pulse = 0.24 + 0.20 * Math.sin(ts * 0.008);
                ctx.save();
                ctx.fillStyle = `rgba(110, 231, 183, ${(pulse * Math.abs(tilt) * zoneGlowScale).toFixed(2)})`;
                ctx.font = '900 16px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const cxChev = tilt < 0 ? 18 : W - 18;
                for (let k = 0; k < 3; k++) {
                    ctx.fillText(chev, cxChev, tz.yStart + ((tz.yEnd - tz.yStart) * (0.2 + k * 0.3)));
                }
                ctx.restore();
            }
        }

        // 1. 中段倾台生效区间可视化带（Row 2.0 ~ Row 7.5，明确标示顶部/底部衰减归零边界）
        // @perf-impact: 轻量单次多边形与两段虚线绘制，无阴影/渐变重建，低档性能无开销
        if (tz) {
            const activeAlpha = tiltWindowState === 'active'
                ? (0.12 + 0.04 * Math.sin(ts * 0.009))
                : 0.045;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(tz.leftStartX, tz.yStart);
            ctx.lineTo(tz.rightStartX, tz.yStart);
            ctx.lineTo(tz.rightEndX, tz.yEnd);
            ctx.lineTo(tz.leftEndX, tz.yEnd);
            ctx.closePath();
            ctx.fillStyle = tiltWindowState === 'active'
                ? `rgba(16, 185, 129, ${activeAlpha.toFixed(3)})`
                : `rgba(148, 163, 184, ${activeAlpha.toFixed(3)})`;
            ctx.fill();

            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            ctx.strokeStyle = tiltWindowState === 'active'
                ? 'rgba(52, 211, 153, 0.52)'
                : 'rgba(148, 163, 184, 0.24)';
            ctx.beginPath();
            ctx.moveTo(tz.leftStartX, tz.yStart);
            ctx.lineTo(tz.rightStartX, tz.yStart);
            ctx.moveTo(tz.leftEndX, tz.yEnd);
            ctx.lineTo(tz.rightEndX, tz.yEnd);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = tiltWindowState === 'active' ? 'rgba(110, 231, 183, 0.85)' : 'rgba(148, 163, 184, 0.45)';
            ctx.font = '700 8.5px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tiltWindowState === 'active' ? '⚡ 倾台微调区 ⚡' : '倾台微调区', W / 2, tz.yStart + 7);
            ctx.restore();
        }

        // 1.5 两侧三角形黄铜玻璃物理斜导流护栏（与物理引擎 layout.rails / railBumpers 100% 重合）
        // @perf-impact: 静态 2 条护栏金属描边 + 少量黄铜凸铆，低开销无每帧离屏分配
        if (layout.rails) {
            const drawGuardrail = (rail) => {
                const flash = session.railFlashes.get(rail.side) || 0;
                if (flash > 0) session.railFlashes.set(rail.side, Math.max(0, flash - dt * 4.2));

                ctx.save();
                // 玻璃导流外槽背衬
                ctx.lineCap = 'round';
                ctx.strokeStyle = flash > 0.08
                    ? `rgba(110, 231, 183, ${(0.28 + flash * 0.45).toFixed(2)})`
                    : 'rgba(148, 163, 184, 0.22)';
                ctx.lineWidth = 6.2;
                ctx.beginPath();
                ctx.moveTo(rail.x1, rail.y1);
                ctx.lineTo(rail.x2, rail.y2);
                ctx.lineTo(rail.x2, layout.bucketTopY);
                ctx.stroke();

                // 黄铜主体导流护栏
                const brassGrad = ctx.createLinearGradient(rail.x1, rail.y1, rail.x2, rail.y2);
                brassGrad.addColorStop(0, '#b45309');
                brassGrad.addColorStop(0.32, '#fbbf24');
                brassGrad.addColorStop(0.65, '#fef08a');
                brassGrad.addColorStop(1, '#d97706');
                ctx.strokeStyle = flash > 0.15 ? '#ecfdf5' : brassGrad;
                ctx.lineWidth = 2.8;
                ctx.beginPath();
                ctx.moveTo(rail.x1, rail.y1);
                ctx.lineTo(rail.x2, rail.y2);
                ctx.lineTo(rail.x2, layout.bucketTopY);
                ctx.stroke();

                // 护栏顶部与转折处黄铜端帽铆钉
                for (const [rx, ry] of [[rail.x1, rail.y1], [rail.x2, rail.y2]]) {
                    ctx.fillStyle = '#fef08a';
                    ctx.strokeStyle = '#78350f';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.arc(rx, ry, 2.7, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.restore();
            };
            drawGuardrail(layout.rails.left);
            drawGuardrail(layout.rails.right);

            // 绘制护栏内壁黄铜导流凸铆
            for (let bi = 0; bi < (layout.railBumpers || []).length; bi++) {
                const bmp = layout.railBumpers[bi];
                const bFlash = session.railFlashes.get(bmp.key) || 0;
                if (bFlash > 0) session.railFlashes.set(bmp.key, Math.max(0, bFlash - dt * 4.5));
                ctx.beginPath();
                ctx.arc(bmp.x, bmp.y, bmp.radius, 0, Math.PI * 2);
                ctx.fillStyle = bFlash > 0.1 ? '#fef9c3' : '#d97706';
                ctx.fill();
                ctx.strokeStyle = bFlash > 0.1 ? '#34d399' : '#78350f';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }

        // 2. 顶部发射漏斗（严格居中，出漏斗口不受倾台偏移作弊影响）
        const funnelY = apex.topY - 22;
        const funnelX = W / 2;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = session.state === 'dissolving' ? '#e879f9' : (tiltWindowState === 'active' ? '#34d399' : '#fbbf24');
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(funnelX - 18, funnelY - 11);
        ctx.lineTo(funnelX + 18, funnelY - 11);
        ctx.lineTo(funnelX + 7, funnelY + 5);
        ctx.lineTo(funnelX - 7, funnelY + 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 3. 演出阶段 1：副弹拆解裂变动画（0.56s）
        if (session.state === 'dissolving' && session.pendingMarbles.length > 0) {
            session.dissolveTimer += dt;
            const p = Math.min(1, session.dissolveTimer / session.dissolveDuration);
            const donorRecipe = getRecipeByRef(session.donor);
            if (p < 0.72) {
                const shakeX = (Math.random() - 0.5) * 6 * p;
                const shakeY = (Math.random() - 0.5) * 6 * p;
                const orbY = funnelY - 4 + (1 - p) * -10;
                const sprite = getAmmoTokenCanvas(donorRecipe, 28);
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
                session.shockwaves.push({ x: funnelX, y: funnelY - 2, r: 6, maxR: 56, color: '#e879f9', life: 1 });
                spawnParticles(funnelX, funnelY - 2, '#f0abfc', 16, 3.2);
                playPlinkoTone(620, 0.14, 'triangle', 0.08);
            }
            if (p >= 1) {
                session.state = 'dropping';
                els.sub.textContent = '左右倾斜机台操控落点！冲向两侧高倍槽';
                renderTrayBar();
                renderTallyAndAction();
            }
        }

        // 4. 演出阶段 2：逐颗投放真实 2D 刚体属性弹珠（物理重力 + 碰撞决定最终落槽）
        if (session.state === 'dropping' && session.pendingMarbles.length > 0) {
            session.dropElapsed += dt;
            const spawnInterval = 0.22;
            while (session.nextSpawnIndex < session.pendingMarbles.length
                && session.dropElapsed >= session.nextSpawnIndex * spawnInterval) {
                const marble = session.pendingMarbles[session.nextSpawnIndex++];
                session.balls.push(spawnPhysicsBall(marble, layout));
                playPlinkoTone(330 + (marble.id % 6) * 24, 0.04, 'sine', 0.028);
            }
        }

        // 5. 纯 2D 刚体物理步进（绝非预设路线插值）
        for (const ball of session.balls) {
            if (ball.landed) continue;
            const justLanded = stepPhysicsBall(ball, dt, layout, tilt, true);
            if (justLanded) {
                onBallLanded(ball, W, H);
            }
        }

        // 6. 绘制 10 行正三角形圆钉（含随 3D 倾角移动的立体投影）
        const shadowDx = -tilt * 5.0;
        const shadowDy = 2.8;
        for (let i = 0; i < layout.pegs.length; i++) {
            const p = layout.pegs[i];
            const flash = session.pegFlashes.get(p.key) || 0;
            if (flash > 0) {
                session.pegFlashes.set(p.key, Math.max(0, flash - dt * 3.8));
                ctx.beginPath();
                ctx.arc(p.x, p.y, layout.pegR + 1.5 + flash * 5.5, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(110, 231, 183, ${flash * 0.42})`;
                ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(p.x + shadowDx * 0.55, p.y + shadowDy, layout.pegR + 0.3, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(p.x, p.y, layout.pegR, 0, Math.PI * 2);
            ctx.fillStyle = flash > 0.1 ? '#ecfdf5' : '#cbd5e1';
            ctx.fill();
            ctx.strokeStyle = flash > 0.1 ? '#34d399' : '#334155';
            ctx.lineWidth = 1.1;
            ctx.stroke();
        }

        // 7. 绘制底部 11 个动态随机倍率舱口 + 12 道物理金属隔板与圆顶帽
        const upgradedSet = new Set(board.upgradedIndices || []);
        const mutatedSet = new Set(board.mutatedIndices || []);
        for (let i = 0; i < board.bucketCount; i++) {
            const mult = board.buckets[i];
            const theme = getBucketTheme(mult);
            const r = getBucketRect(i, W, H);
            const flash = session.bucketFlashes.get(i) || 0;
            if (flash > 0) session.bucketFlashes.set(i, Math.max(0, flash - dt * 2.8));

            const popY = flash * 3;
            const isMutated = mutatedSet.has(i);
            const wingBiasBoost = mult > 0 && ((tilt < -0.2 && i <= 3) || (tilt > 0.2 && i >= board.bucketCount - 4))
                ? Math.abs(tilt)
                : 0;
            ctx.save();
            if (flash > 0.05 || mult >= 2 || wingBiasBoost > 0 || isMutated) {
                ctx.shadowColor = isMutated ? '#fde047' : theme.glow;
                ctx.shadowBlur = flash > 0.05 ? 14 * flash : (isMutated ? 8 : (mult >= 3 ? 8 + wingBiasBoost * 8 : 4 + wingBiasBoost * 7));
            }
            ctx.fillStyle = theme.fill;
            ctx.strokeStyle = flash > 0.1 ? '#ffffff' : (isMutated ? '#fde047' : (wingBiasBoost > 0.45 ? theme.text : theme.border));
            ctx.lineWidth = flash > 0.1 ? 2.2 : (isMutated || wingBiasBoost > 0.45 || upgradedSet.has(i) ? 1.8 : 1.15);
            ctx.beginPath();
            ctx.roundRect(r.x, r.y + popY, r.w, r.h, 5);
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = theme.text;
            ctx.font = `900 ${r.w >= 30 ? 12 : 10.5}px "Microsoft YaHei", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`×${mult}`, r.cx, r.y + popY + r.h * (isMutated || upgradedSet.has(i) ? 0.58 : 0.50));

            if (isMutated || upgradedSet.has(i)) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 8px sans-serif';
                ctx.fillText(isMutated ? '★' : '▲', r.cx, r.y + popY + 7);
            }
        }
        // 绘制 12 道物理隔板与圆顶铜帽（明确物理落槽边界）
        for (let d = 0; d <= board.bucketCount; d++) {
            const divX = layout.startX + d * layout.colSpacing;
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(divX, layout.bucketTopY);
            ctx.lineTo(divX, layout.bucketTopY + layout.bucketH);
            ctx.stroke();
            ctx.fillStyle = '#fde68a';
            ctx.beginPath();
            ctx.arc(divX, layout.bucketTopY, 2.2, 0, Math.PI * 2);
            ctx.fill();
        }

        // 8. 绘制真实物理运动中的元素弹珠
        for (const ball of session.balls) {
            if (ball.landed) continue;
            const meta = getAttrMeta(ball.marble.key);
            const x = ball.x;
            const y = ball.y;

            ball.trail.push({ x, y });
            if (ball.trail.length > 8) ball.trail.shift();
            for (let k = 0; k < ball.trail.length; k++) {
                const pt = ball.trail[k];
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 2.8 + k * 0.42, 0, Math.PI * 2);
                ctx.fillStyle = meta.color;
                ctx.globalAlpha = ((k + 1) / ball.trail.length) * 0.36;
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            ctx.beginPath();
            ctx.ellipse(x + shadowDx, y + shadowDy + 3, 7.5, 4.5, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
            ctx.fill();

            // 处于中段倾台微调窗且玩家正在倾台时，为弹珠叠加清脆绿金微调光环
            if ((ball.tiltFactor || 0) > 0.1 && Math.abs(tilt) > 0.06) {
                ctx.beginPath();
                ctx.arc(x, y, layout.ballR + 3.2, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(52, 211, 153, ${(ball.tiltFactor * 0.72).toFixed(2)})`;
                ctx.lineWidth = 1.4;
                ctx.stroke();
            }

            const orbCanvas = getElementalMarbleCanvas(ball.marble.key, ball.marble.weight > 1);
            const drawSz = Math.round(layout.ballR * 3.05);
            ctx.drawImage(orbCanvas, Math.round(x - drawSz / 2), Math.round(y - drawSz / 2), drawSz, drawSz);
        }

        // 8.5 演出阶段 3：属性球汇入主弹 -> 形态蜕变升级演出（evolving）
        if (session.state === 'evolving') {
            session.evoTimer += dt;
            const p = Math.min(1, session.evoTimer / session.evoDuration);
            const cx = W * 0.5;
            const cy = H * 0.46;

            // 暗金炼金阵背景蒙层
            ctx.save();
            ctx.fillStyle = `rgba(3, 7, 18, ${Math.min(0.84, p * 2.8)})`;
            ctx.fillRect(0, 0, W, H);

            // 旋转炼金阵双环
            ctx.translate(cx, cy);
            ctx.rotate(ts * 0.0014);
            ctx.strokeStyle = p >= 0.56 ? 'rgba(251, 191, 36, 0.72)' : 'rgba(56, 189, 248, 0.5)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, 62, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.arc(0, 0, 44, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            // 阶段 A (0..0.56)：原主弹居中，落槽属性球螺旋加速撞入主弹
            if (p < 0.56) {
                const mergeP = p / 0.56;
                const ease = mergeP * mergeP;
                const shake = mergeP > 0.7 ? (Math.random() - 0.5) * 5 * mergeP : 0;
                drawCompositeAmmo(ctx, session.beforeRecipe || {}, {
                    x: cx + shake,
                    y: cy + shake,
                    radius: 19 + mergeP * 3,
                    time: ts * 0.004,
                    angle: -Math.PI / 2,
                    animated: true,
                });

                for (const orb of session.evoOrbs) {
                    const ang = orb.startAngle + mergeP * Math.PI * 2.6;
                    const dist = (1 - ease) * 86;
                    const ox = cx + Math.cos(ang) * dist;
                    const oy = cy + Math.sin(ang) * dist;
                    const am = getAttrMeta(orb.key);
                    ctx.save();
                    ctx.strokeStyle = am.color;
                    ctx.globalAlpha = 0.55;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(ox, oy);
                    ctx.lineTo(cx + Math.cos(ang - 0.35) * (dist + 16), cy + Math.sin(ang - 0.35) * (dist + 16));
                    ctx.stroke();
                    ctx.restore();
                    const orbCanvas = getElementalMarbleCanvas(orb.key, false);
                    ctx.drawImage(orbCanvas, Math.round(ox - 10), Math.round(oy - 10), 20, 20);
                }
            } else {
                // 撞击瞬间：爆发金光冲击波 + 主弹蜕变为新形态！
                if (!session.evoBurstPlayed) {
                    session.evoBurstPlayed = true;
                    session.shockwaves.push({ x: cx, y: cy, r: 8, maxR: 118, color: '#fde047', life: 1 });
                    session.shockwaves.push({ x: cx, y: cy, r: 4, maxR: 78, color: '#38bdf8', life: 1 });
                    spawnParticles(cx, cy, '#fde047', 26, 4.4);
                    spawnParticles(cx, cy, '#f472b6', 14, 3.2);
                    playPlinkoTone(587, 0.16, 'triangle', 0.08);
                    setTimeout(() => playPlinkoTone(880, 0.24, 'sine', 0.085), 90);
                    pulseHaptic([16, 20, 26]);
                    renderAltarSockets();
                    pulseMainSocket();
                }
                const revealP = (p - 0.56) / 0.44;
                const popScale = 1 + Math.sin(Math.min(1, revealP * 1.4) * Math.PI) * 0.34;
                // 闪光晕圈
                const flashA = Math.max(0, 1 - revealP * 2.2);
                if (flashA > 0) {
                    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 92);
                    g.addColorStop(0, `rgba(254, 249, 195, ${flashA * 0.92})`);
                    g.addColorStop(0.5, `rgba(251, 191, 36, ${flashA * 0.45})`);
                    g.addColorStop(1, 'rgba(251, 191, 36, 0)');
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
                    ctx.fill();
                }
                drawCompositeAmmo(ctx, session.simulation?.product || session.beforeRecipe || {}, {
                    x: cx,
                    y: cy,
                    radius: 23 * popScale,
                    time: ts * 0.006,
                    angle: -Math.PI / 2,
                    animated: true,
                });
                ctx.save();
                ctx.fillStyle = '#fef08a';
                ctx.font = '900 13px "Microsoft YaHei", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('✦ 形态进化升级 ✦', cx, cy + 54);
                ctx.restore();
            }

            if (p >= 1) {
                completeEvolutionToSettled(W, H);
            }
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
