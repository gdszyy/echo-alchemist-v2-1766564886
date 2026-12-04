/** Indexed idle plates, painted from the recovered June furnace, shell, crystal and ring mechanisms. */
import { isPixelArtMode } from '../render/art_mode.js';
const IDS = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'ouroboros'];
const TILE_W = 112,
    TILE_H = 86;
const frames = new Map();
let image;
if (typeof Image !== 'undefined' && isPixelArtMode()) {
    image = new Image();
    image.src = new URL('./enemy_boss_plates.png', import.meta.url).href;
}

// @perf-impact: one 24 KB indexed texture; 6 idle poses cached at board resolution. Low holds a single pose.
export function getBossPlates(e, w, h) {
    const index = IDS.indexOf(e.bossType);
    if (index < 0 || !image?.complete || !image.naturalWidth) return null;
    const host = e.combatHost ?? globalThis.window?.game;
    const low = host?.perfQualityLevel === 'low';
    const tick = low || e.isFrozen ? 0 : Math.floor(performance.now() / 167 + (e.visualSeed || 0) * 6) % 6;
    const wheel = e.bossType === 'ouroboros';
    const angle = wheel ? (Math.round(((e.gapAngle || 0) * 4) / Math.PI) + 2) % 8 : 0;
    const key = [index, w, h, tick, angle].join('/');
    let stamp = frames.get(key);
    if (stamp) return stamp;
    stamp = document.createElement('canvas');
    stamp.width = w;
    stamp.height = h;
    const ctx = stamp.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (wheel) {
        // The recovered top socket follows the current orbit anchor. Rotations occur only on game turns.
        const side = Math.min(w, h);
        ctx.translate(w / 2, h / 2);
        ctx.rotate((angle * Math.PI) / 4);
        ctx.drawImage(
            image,
            tick * TILE_W + 14,
            index * TILE_H,
            84,
            TILE_H,
            -side / 2,
            -side / 2,
            side,
            side,
        );
    } else {
        ctx.drawImage(image, tick * TILE_W, index * TILE_H, TILE_W, TILE_H, 0, 0, w, h);
    }
    frames.set(key, stamp);
    if (frames.size > 140) frames.delete(frames.keys().next().value);
    return stamp;
}
