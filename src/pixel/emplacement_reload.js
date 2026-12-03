import { readEmplacement } from '../combat/emplacement_load.js';
import { isPixelArtMode } from '../render/art_mode.js';

// Only manual, successful magazine rotations have a visible transfer. The shot queue remains authoritative.
const rotations = new WeakMap();
const motion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)');
const DURATION = 840;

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
    return { ...cycle, progress: Math.max(0,progress) };
}
