import { readEmplacement } from '../combat/emplacement_load.js';
import { isPixelArtMode } from '../render/art_mode.js';

// Only manual, successful magazine rotations have a visible transfer. The shot queue remains authoritative.
const rotations = new WeakMap();
const motion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)');
const DURATION = 840;
export const MECH_SWAP_DURATION_MS = 260;

function _clamp01(v) {
    return Math.max(0, Math.min(1, Number(v) || 0));
}

function _easeOutCubic(t) {
    const k = 1 - _clamp01(t);
    return 1 - k * k * k;
}

function _easeInOutCubic(t) {
    const x = _clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function captureChamberBeforeCycle(game) {
    if (!isPixelArtMode() || motion?.matches) return null;
    return readEmplacement(game);
}

export function beginChamberCycle(game, previous) {
    rotations.delete(game);
    if (!previous?.current || motion?.matches) return;
    const incoming = readEmplacement(game).current;
    if (!incoming) return;
    rotations.set(game, {
        outgoing: previous.current, waiting: previous.next, incoming,
        fromCore: previous.current.payloads[0] === incoming.raw,
        started: performance.now(), queue: game.ammoQueue, epoch: game._runLifecycleEpoch,
        round: game.round, pause: game._pauseLeaseSequence
    });
}

export function readChamberCycle(game, now) {
    const cycle = rotations.get(game);
    if (!cycle) return null;
    const progress = (now - cycle.started) / DURATION;
    if (progress >= 1 || motion?.matches || game.isPaused || game.gameOver ||
        game.phase !== 'combat' || game.isEnemyTurn || game.enemyWaveActive ||
        game.isDragging || game.isChargingShot || game.pendingFireVelocity ||
        game.projectiles?.length || game.burstQueue?.length || game._continuousLaserFiring ||
        game.round !== cycle.round || game._runLifecycleEpoch !== cycle.epoch ||
        game._pauseLeaseSequence !== cycle.pause || game.ammoQueue !== cycle.queue ||
        game.ammoQueue[0] !== cycle.incoming.raw) {
        rotations.delete(game);
        return null;
    }
    return { ...cycle, progress: Math.max(0, progress) };
}

/**
 * [Ver 15.1] 启动 260ms 沉浸式黄铜机械供弹导轨换弹动画（齿轮旋动 + 候补弹沿左右导轨滑入炮膛 + 暖金锁扣光 + LCD 刷新闪烁）
 */
export function beginMechSwapAnim(game, opts = {}) {
    if (!game) return null;
    const fromSlot = Math.max(1, Math.floor(Number(opts.fromSlot) || 1));
    const startMs = Number.isFinite(opts.startMs)
        ? opts.startMs
        : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const durationMs = Math.max(60, Number(opts.durationMs) || MECH_SWAP_DURATION_MS);
    const reduced = Boolean(motion?.matches);
    const fromRecipe = opts.fromRecipe || null;
    const toRecipe = opts.toRecipe || null;
    const anim = {
        active: !reduced,
        fromSlot,
        fromRecipe,
        toRecipe,
        outgoingRecipe: fromRecipe,
        incomingRecipe: toRecipe,
        startMs,
        durationMs,
        gearDir: fromSlot === 1 ? 1 : -1,
    };
    game._mechSwapAnim = anim;
    return anim;
}

/**
 * [Ver 15.1] 读取当前帧机械换弹动画插值状态；超过 durationMs 自动收口并将 active 置 false。
 */
export function readMechSwapAnim(game, now = null) {
    const anim = game?._mechSwapAnim;
    if (!anim || !anim.active) return null;
    const tNow = Number.isFinite(now)
        ? now
        : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (motion?.matches || game.isPaused || game.gameOver ||
        (game.phase && game.phase !== 'combat') || game.isEnemyTurn || game.enemyWaveActive ||
        game.isChargingShot || game.pendingFireVelocity || game._continuousLaserFiring ||
        (Array.isArray(game.projectiles) && game.projectiles.length > 0) ||
        (Array.isArray(game.burstQueue) && game.burstQueue.length > 0)) {
        anim.active = false;
        return null;
    }
    const dur = Math.max(1, Number(anim.durationMs) || MECH_SWAP_DURATION_MS);
    const elapsed = Math.max(0, tNow - (Number(anim.startMs) || 0));
    if (elapsed >= dur) {
        anim.active = false;
        return null;
    }
    const progress = _clamp01(elapsed / dur);
    const eased = _easeInOutCubic(progress);
    const dir = anim.gearDir || (anim.fromSlot === 1 ? 1 : -1);
    const gearAngleRad = dir * ((Math.PI * 2) / 3) * _easeOutCubic(progress);
    const outProgress = _easeInOutCubic(_clamp01(progress / 0.60));
    const inProgress = _easeOutCubic(_clamp01((progress - 0.10) / 0.76));
    const pawlOpen = progress < 0.34
        ? _easeOutCubic(progress / 0.34)
        : progress < 0.58
            ? 1
            : Math.max(0, 1 - _easeOutCubic((progress - 0.58) / 0.24));
    const lockFlash = progress >= 0.72
        ? Math.sin(((progress - 0.72) / 0.28) * Math.PI)
        : 0;
    const lcdFlash = progress >= 0.68
        ? Math.max(0, 1 - Math.abs((progress - 0.80) / 0.18))
        : 0;
    return {
        ...anim,
        active: true,
        elapsed,
        progress,
        eased,
        outProgress,
        inProgress,
        gearAngleRad,
        pawlOpen,
        lockFlash,
        lcdFlash,
    };
}
