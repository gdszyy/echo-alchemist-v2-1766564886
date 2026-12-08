/** Sculpted pixel bosses. The normalized silhouettes follow spawn_spawnBoss's collision profiles. */
import { finishBossMetal } from './chiseled_metal.js';
import { Raster } from './raster.js';
import { RAMPS, INK } from './palette.js';
import { maskFromShapes, shadeStone, gem, roundSocket } from './materials.js';

export const BOSS_RAMP = Object.freeze({
    ignis: 'fire',
    glacies: 'ice',
    mikro: 'cyan',
    devourer: 'blood',
    viridis: 'venom',
    tesla: 'volt',
    chimera: 'arcane',
    ouroboros: 'rose',
    custos: 'brass',
    arche: 'arcane',
});

const BODIES = {
    ignis: [[10, 99], [30, 1], [70, 1], [90, 99]],
    glacies: [[50, 1], [90, 40], [80, 99], [20, 99], [10, 40]],
    devourer: [[8, 16], [40, 4], [84, 12], [96, 48], [82, 90], [50, 99], [12, 84], [2, 48]],
    viridis: [[10, 99], [20, 50], [50, 10], [80, 50], [90, 99]],
    tesla: [[50, 1], [70, 50], [50, 99], [30, 50]],
    chimera: [[20, 20], [80, 20], [90, 80], [50, 99], [10, 80]],
    mikro: Array.from({ length: 12 }, (_, i) => [
        50 + 32 * Math.cos((i * Math.PI) / 6),
        50 + 46 * Math.sin((i * Math.PI) / 6),
    ]),
    custos: [[22, 6], [78, 6], [96, 30], [96, 72], [76, 96], [24, 96], [4, 72], [4, 30]],
    arche: [[50, 4], [86, 26], [94, 62], [70, 95], [30, 95], [6, 62], [14, 26]],
};

function furnace({ plate, line, jewel }) {
    plate([[30, 5], [68, 5], [64, 17], [34, 21]], 'brass', 3);
    plate([[27, 22], [42, 19], [37, 73], [15, 93]], 'stone', 4);
    plate([[65, 18], [73, 23], [85, 90], [65, 72]], 'slate', 3);
    plate([[35, 31], [60, 23], [71, 46], [65, 80], [33, 84], [28, 67]], 'brass', 2);
    plate([[38, 34], [58, 30], [65, 47], [61, 74], [36, 76], [33, 61]], 'fire', 3);
    for (const x of [39, 47, 55]) {
        line([[x, 35], [x - 2, 71]], 'fire', 5);
        line([[x + 2, 36], [x, 72]], 'stone', 1);
    }
    for (const x of [31, 68]) {
        for (const y of [27, 43, 60, 77]) {
            plate([[x - 4, y], [x + 3, y - 1], [x + 3, y + 5], [x - 4, y + 6]], 'slate', 4);
            line([[x - 2, y + 1], [x + 1, y + 1]], 'brass', 4);
        }
    }
    for (const y of [40, 54, 68])
        line([[36, y], [63, y - 3]], 'slate', 3);
    plate([[24, 86], [70, 81], [76, 90], [24, 96]], 'stone', 3);
    for (const x of [33, 43, 53, 63])
        line([[x, 87], [x - 2, 92]], 'fire', 3);
    for (const x of [24, 74]) {
        jewel(x, 62, 0.055, 'brass', 'hex');
        line([[x - 4, 83], [x + 3, 79]], 'brass', 4);
    }
}

function glacier({ plate, line, jewel }) {
    plate([[50, 1], [61, 29], [52, 55], [44, 37]], 'ice', 4);
    plate([[47, 9], [43, 39], [24, 68], [13, 42]], 'ice', 2);
    plate([[58, 18], [88, 40], [67, 65], [53, 53]], 'slate', 4);
    plate([[36, 51], [43, 66], [32, 93], [22, 96]], 'slate', 4);
    plate([[62, 51], [77, 66], [78, 95], [66, 86]], 'ice', 2);
    for (const s of [-1, 1]) {
        const x = 50 + s * 25;
        plate([[x - 4, 56], [x + 5, 53], [x + 8, 61], [x + 3, 68], [x - 4, 65]], 'slate', 3);
        jewel(x, 60, 0.053, 'cyan', 'hex');
        line([[50 + s * 7, 16], [50 + s * 11, 29], [50 + s * 7, 44]], 'ice', 4);
        line([[50 + s * 24, 73], [50 + s * 20, 85], [50 + s * 24, 93]], 'ice', 3);
    }
    jewel(51, 64, 0.105, 'ice');
    line([[25, 48], [34, 46], [37, 51], [43, 47], [47, 51]], 'ice', 5);
    line([[54, 73], [60, 72], [57, 79], [67, 85]], 'cyan', 4);
}

function mother({ plate, line, jewel }) {
    plate([[24, 29], [41, 9], [67, 17], [73, 35], [60, 28], [36, 36]], 'slate', 4);
    plate([[21, 48], [35, 42], [43, 72], [59, 88], [45, 92], [30, 79]], 'cyan', 2);
    for (const s of [-1, 1]) {
        line([[50 + s * 11, 12], [50 + s * 19, 20], [50 + s * 24, 43], [50 + s * 25, 64], [50 + s * 12, 82]], 'slate', 5);
        line([[50 + s * 8, 13], [50 + s * 14, 23], [50 + s * 20, 38]], 'mint', 2);
    }
    jewel(49, 46, 0.18, 'cyan', 'round');
    for (const [x, y] of [[36, 22], [67, 32], [68, 66], [49, 81], [27, 58]]) {
        line([[49, 46], [x, y]], 'cyan', 3);
        jewel(x, y, 0.065, 'mint', 'round');
    }
}

function stomach({ plate, line, jewel }) {
    plate([[8, 18], [37, 6], [73, 13], [85, 24], [72, 34], [44, 23], [21, 39]], 'blood', 2);
    plate([[10, 48], [32, 31], [65, 28], [86, 41], [80, 61], [53, 78], [25, 70]], 'stone', 0);
    plate([[14, 62], [31, 68], [51, 76], [76, 62], [87, 49], [81, 77], [54, 93], [25, 81]], 'blood', 3);
    for (const [x, y, d] of [[24, 37, 12], [39, 32, 10], [55, 32, 9], [70, 35, 12], [31, 67, -8], [48, 73, -12], [66, 65, -9]]) {
        plate([[x - 3, y], [x + 4, y - 1], [x, y + d]], 'stone', 6);
    }
    // Lamellar throat behind the teeth reads as a deep aperture across both open and closed poses.
    plate([[29, 48], [43, 37], [64, 36], [74, 45], [66, 57], [48, 65], [32, 59]], 'blood', 1);
    plate([[36, 48], [48, 42], [62, 42], [67, 47], [59, 55], [47, 58], [37, 54]], 'stone', 0);
    line([[32, 49], [45, 39], [62, 38], [71, 44]], 'blood', 3);
    line([[37, 57], [47, 61], [63, 56], [68, 50]], 'blood', 2);
    line([[61, 47], [54, 45], [46, 48], [44, 52], [51, 54], [57, 50]], 'blood', 3);
    for (const [x, y] of [[16, 27], [25, 22], [35, 17], [46, 14], [65, 17], [77, 20], [23, 73], [39, 81], [57, 83], [73, 75]]) {
        line([[x - 3, y + 2], [x, y - 2], [x + 4, y - 1]], 'blood', 4);
    }
    jewel(81, 32, 0.042, 'fire', 'round');
}

function blossom({ plate, line, jewel }) {
    for (const [x, y, dx, dy] of [[50, 12, -13, 27], [40, 30, -19, 22], [60, 31, 16, 24], [37, 53, -20, 37], [63, 54, 20, 36]]) {
        plate([[x, y], [x + dx * 0.36, y + dy * 0.65], [x + dx, y + dy], [x + dx * 0.75, y + dy * 0.36]], 'mint', 2);
    }
    for (const s of [-1, 1]) {
        line([[50, 25], [50 + 10 * s, 46], [50 + 6 * s, 56], [50 + 19 * s, 70], [50 + 29 * s, 94]], 'venom', 4);
        jewel(50 + 23 * s, 73, 0.065, 'rose', 'round');
    }
    plate([[50, 37], [62, 52], [58, 67], [48, 73], [39, 61], [40, 47]], 'brass', 2);
    for (const s of [-1, 1])
        for (let i = 0; i < 4; i++) {
            const x = 50 + s * (12 + i * 4),
                y = 39 + i * 12;
            plate([[x, y], [x + s * 7, y - 7], [x + s * 6, y + 3], [x, y + 7]], 'venom', 3);
            line([[x, y + 6], [x + s * 5, y - 2]], 'mint', 4);
        }
    jewel(50, 53, 0.12, 'venom', 'hex');
}

function conductor({ plate, line, jewel }) {
    plate([[50, 1], [56, 32], [51, 48], [45, 34]], 'slate', 6);
    plate([[50, 94], [43, 67], [49, 57], [56, 65]], 'brass', 4);
    line([[50, 8], [48, 34], [52, 58], [50, 89]], 'volt', 4);
    for (let i = 0; i < 5; i++) {
        const y = 29 + i * 10,
            wide = 9 + Math.min(i, 4 - i) * 4;
        plate([[50 - wide, y + 2], [50 + wide, y - 3], [50 + wide - 2, y + 2], [50 - wide + 1, y + 8]], 'brass', 3);
    }
    for (let i = 0; i < 4; i++) {
        const y = 33 + i * 10;
        line([[45, y + 2], [59, y - 2]], 'brass', 5);
        line([[44, y + 7], [55, y + 5]], 'slate', 2);
    }
    jewel(50, 48, 0.085, 'volt', 'diamond');
}

function chimera({ plate, line, jewel }) {
    plate([[22, 23], [47, 26], [51, 43], [40, 60], [17, 73]], 'slate', 4);
    plate([[55, 24], [77, 24], [84, 52], [67, 62], [53, 51]], 'blood', 2);
    plate([[17, 78], [37, 62], [51, 74], [49, 93]], 'arcane', 2);
    plate([[53, 75], [68, 62], [86, 77], [53, 95]], 'brass', 2);
    for (let i = 0; i < 4; i++) {
        const x = 18 + i * 4;
        line([[x, 72], [x + 4, 61], [x + 9, 62]], 'slate', 5);
        line([[67 + i * 3, 59], [70 + i * 3, 62], [68 + i * 3, 69]], 'fire', 3);
    }
    jewel(34, 47, 0.126, 'cyan', 'hex');
    jewel(66, 46, 0.143, 'fire', 'round');
    line([[49, 25], [54, 37], [48, 49], [54, 61], [49, 76]], 'arcane', 4);
    for (let i = 0; i < 4; i++)
        line([[47, 38 + i * 8], [54, 34 + i * 8]], 'brass', 5);
}

function custosGate({ plate, line, jewel }) {
    plate([[22, 8], [78, 8], [92, 32], [92, 70], [74, 92], [26, 92], [8, 70], [8, 32]], 'slate', 2);
    plate([[28, 16], [72, 16], [82, 36], [82, 66], [68, 84], [32, 84], [18, 66], [18, 36]], 'brass', 3);
    for (const s of [-1, 1]) {
        const x = 50 + s * 34;
        plate([[x - 6, 32], [x + 6, 32], [x + 6, 68], [x - 6, 68]], 'brass', 4);
        line([[x, 22], [x, 78]], 'cyan', 4);
    }
    line([[32, 26], [68, 26], [74, 50], [68, 74], [32, 74], [26, 50], [32, 26]], 'brass', 5);
    jewel(50, 50, 0.13, 'brass', 'hex');
}

function archeCore({ plate, line, jewel }) {
    plate([[50, 6], [82, 28], [88, 60], [66, 90], [34, 90], [12, 60], [18, 28]], 'slate', 5);
    plate([[50, 16], [74, 34], [76, 60], [60, 80], [40, 80], [24, 60], [26, 34]], 'ice', 4);
    plate([[50, 28], [64, 42], [62, 62], [50, 72], [38, 62], [36, 42]], 'arcane', 3);
    for (const s of [-1, 1]) {
        line([[50 + s * 16, 18], [50 + s * 28, 48], [50 + s * 18, 78]], 'cyan', 4);
        jewel(50 + s * 24, 48, 0.05, 'arcane', 'diamond');
    }
    jewel(50, 48, 0.125, 'rose', 'hex');
}

const ANATOMY = {
    ignis: furnace,
    glacies: glacier,
    mikro: mother,
    devourer: stomach,
    viridis: blossom,
    tesla: conductor,
    chimera,
    custos: custosGate,
    arche: archeCore,
};

function wheel(r, w, h) {
    // A single closed band. Its six moving attachments are drawn from live orbit state.
    const cx = w >> 1,
        cy = h >> 1,
        radius = Math.max(3, Math.min(cx, cy) - 2);
    const thick = Math.max(2, Math.round(radius * 0.27));
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const dx = x - cx,
                dy = y - cy,
                dist = Math.hypot(dx, dy);
            if (dist > radius || dist < radius - thick) continue;
            const a = ((Math.atan2(dy, dx) + Math.PI) * 6) / Math.PI;
            const bevel = dist > radius - 1.1 || dist < radius - thick + 1;
            const depth = (dist - radius + thick) / Math.max(1, thick);
            const tooth = (a + depth * 0.48) % 1;
            r.set(
                x,
                y,
                bevel
                    ? RAMPS.brass[dy < 0 ? 5 : 2]
                    : tooth < 0.045
                      ? RAMPS.brass[4]
                      : tooth < 0.11
                        ? RAMPS.rose[3]
                        : RAMPS.stone[depth < 0.15 ? 2 : depth > 0.83 ? 3 : tooth < 0.52 ? 5 : 4]
            );
        }
    finishBossMetal(r, 17);
    r.outline();
}

export function buildBoss(w, h, seed, _elite, id = 'ignis') {
    // Older portrait callers pass the ramp. Ramp names here are unique across boss IDs.
    if (!BOSS_RAMP[id]) id = Object.keys(BOSS_RAMP).find((key) => BOSS_RAMP[key] === id) || 'ignis';
    const r = new Raster(w, h);
    if (id === 'ouroboros') {
        wheel(r, w, h);
        return r;
    }
    const px = (n) => Math.round((n * (w - 1)) / 100),
        py = (n) => Math.round((n * (h - 1)) / 100);
    const points = (coords) => coords.map(([x, y]) => [px(x), py(y)]);
    const mask = maskFromShapes(w, h, [{ poly: points(BODIES[id]) }]);
    shadeStone(r, mask, { seed, ramp: 'stone', base: 3, bevel: 1, cluster: 6 });
    const line = (coords, ramp, level) => {
        const pts = points(coords);
        for (let i = 1; i < pts.length; i++) r.line(...pts[i - 1], ...pts[i], RAMPS[ramp][level]);
    };
    const plate = (coords, ramp, level) => {
        const pts = points(coords),
            colors = RAMPS[ramp];
        r.poly(pts, colors[level]);
        r.line(...pts[0], ...pts[1], colors[Math.min(level + 2, colors.length - 1)]);
        r.line(...pts[pts.length - 2], ...pts[pts.length - 1], colors[Math.max(0, level - 2)]);
    };
    const jewel = (x, y, size, ramp, shape = 'diamond') => {
        const rad = Math.max(1, Math.round(Math.min(w, h) * size));
        roundSocket(r, px(x), py(y), rad + 1);
        gem(r, px(x), py(y), rad, ramp, shape);
    };
    ANATOMY[id]({ plate, line, jewel });
    for (let i = 0; i < r.px.length; i++) if (!mask.px[i]) r.px[i] = 0;
    finishBossMetal(r, seed);
    r.outline(INK);
    return r;
}
