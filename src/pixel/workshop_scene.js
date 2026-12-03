/** Cached press-room backplates. All positions are native artwork pixels. */
import { RAMPS, INK } from './palette.js';

const GLASS = [
    '...ttttt...',
    '..tbbbbbT..',
    '...tnnnt...',
    '...tdgnt...',
    '...tdgnt...',
    '..tdgggnt..',
    '.tdgggggnt.',
    'tdggnnnggnt',
    'tdgglllgGnt',
    'tdlllllGGnt',
    '.tnnGGGGnt.',
    '..tbbbbbT..',
    '...ttttt...',
];

const GRATE = [
    '...ttttt...',
    '..tbBBBbt..',
    '.tbnNNNnbt.',
    'tbnglglgnbt',
    'tbnglglgnbt',
    'tbnglGlgnbt',
    'tbnglGlgnbt',
    'tbnglGlgnbt',
    'tbnGlGlGnbt',
    'tbnnNNNnnbt',
    '.tbBBBbbbt.',
    '..ttttttt..',
    '...ttttt...',
];

const GATHERING = {
    id: 'workshop.condenser', rows: GLASS, light: RAMPS.cyan,
    // One shared set of discrete illuminance bands. Shadows stay colder than glass.
    floor: ['#101b24', '#132831', '#17343b', '#204348'],
    metal: ['#132029', '#24303a', '#394141', '#51504a'],
};

const COMBAT = {
    id: 'workshop.furnace', rows: GRATE, light: RAMPS.fire,
    floor: ['#171822', '#272127', '#382a29', '#49322c'],
    metal: ['#1a1720', '#332c30', '#4c3932', '#665044'],
};

export const WORKSHOP_SCENES = Object.freeze({ gathering: GATHERING, combat: COMBAT });

function stamp(r, x, y, scene) {
    const metal = scene.metal;
    const light = scene.light;
    const inks = { t: INK, b: metal[2], B: metal[3], T: RAMPS.brass[2],
        n: metal[0], N: metal[1], d: metal[3], g: light[1], G: light[2], l: light[3] };
    scene.rows.forEach((row, dy) => {
        for (let dx = 0; dx < row.length; dx++) {
            if (row[dx] !== '.') r.set(x + dx, y + dy, inks[row[dx]]);
        }
    });
}

// Static side channels carry illumination along the slab. The middle stays clear for flight.
function paintChannel(r, x, y, scene, side) {
    const colour = scene.metal;
    const reach = Math.min(46, Math.floor(r.w / 5));
    for (let dy = -39; dy <= 46; dy++) {
        for (let dx = 0; dx < reach; dx++) {
            const distance = dx * 1.4 + Math.abs(dy) * 0.85;
            if (distance >= reach) continue;
            const band = Math.min(3, Math.floor((reach - distance) / (reach / 4)));
            if ((y + dy) % 11 === 0) continue; // recesses between the masonry courses
            r.paint(x + side * dx, y + dy, scene.floor[band]);
        }
    }
    const pipeX = side === 1 ? x - 3 : x + 1;
    r.rect(pipeX, y - 34, 3, 74, colour[0]);
    r.rect(pipeX + 1, y - 34, 1, 74, colour[2]);
    for (const offset of [-33, -18, 19, 37]) {
        r.rect(pipeX - 1, y + offset, 5, 2, colour[1]);
        r.set(pipeX, y + offset, colour[3]);
    }
    stamp(r, x - 5, y - 6, scene);
}

// A pressed maker's seal, below play pieces in both rooms. Its footprint is decorative.
function engraveSeal(r, phase, scene, cx, cy) {
    const unit = Math.max(1, Math.min(3, Math.round(r.w / 115)));
    const outline = scene.floor[2];
    const lip = scene.floor[3];
    function stroke(points, colour) {
        for (let i = 1; i < points.length; i++) {
            const [ax, ay] = points[i - 1];
            const [bx, by] = points[i];
            r.line(cx + ax * unit, cy + ay * unit, cx + bx * unit, cy + by * unit, colour);
        }
    }
    // The notched octagon is the machine housing. Its broken contour avoids suggesting a target zone.
    stroke([[-23, 10], [-27, 6], [-27, -7], [-16, -18], [-7, -18]], outline);
    stroke([[7, -18], [16, -18], [27, -7], [27, 6], [23, 10]], outline);
    stroke([[-19, 13], [-14, 18], [14, 18], [19, 13]], outline);
    if (phase === 'gathering') {
        stroke([[-5, -13], [5, -13], [5, -11], [3, -11], [3, -3],
            [12, 7], [12, 10], [10, 12], [-10, 12], [-12, 10], [-12, 7],
            [-3, -3], [-3, -11], [-5, -11], [-5, -13]], lip);
        stroke([[-8, 5], [-3, 5], [0, 4], [3, 5], [8, 5]], outline);
        stroke([[-7, 9], [5, 9]], outline);
    } else {
        stroke([[0, -13], [10, -1], [10, 4], [0, 13], [-10, 4], [-10, -1], [0, -13]], lip);
        stroke([[0, -8], [0, 8]], outline);
        stroke([[-7, 0], [0, 3], [7, 0]], outline);
        stroke([[-18, -4], [-15, -1], [-15, 5], [-18, 8]], outline);
        stroke([[18, -4], [15, -1], [15, 5], [18, 8]], outline);
    }
}

// @perf-impact: Lights and scene props are rasterized only when a background cache entry is built.
/** Paint once inside world_render's per-layout cache. Has no access to simulation state. */
export function paintWorkshopRoom(r, phase, centreY) {
    const scene = WORKSHOP_SCENES[phase];
    if (!scene) return;
    engraveSeal(r, phase, scene, r.w >> 1, Math.round(centreY));
    const edge = Math.max(9, Math.round(r.w * 0.102));
    for (const fraction of [0.39, 0.74]) {
        const y = Math.round(r.h * fraction);
        paintChannel(r, edge, y, scene, 1);
        paintChannel(r, r.w - 1 - edge, y, scene, -1);
    }
}
