/** Indexed art drawn on a 38-pixel bust. The four primary organs have independent attachment bones. */
import { CONFIG } from '../config.js';
import { Raster } from './raster.js';
import { INK, RAMPS } from './palette.js';

const S = RAMPS.stone,
    B = RAMPS.brass,
    K = INK;
const sourceCache = new Map(),
    entityCache = new WeakMap();

function facets(r, pts, inside, edge, light) {
    r.poly(pts, inside);
    for (let i = 0; i < pts.length; i++) {
        const [x, y] = pts[i],
            [xx, yy] = pts[(i + 1) % pts.length];
        r.line(x, y, xx, yy, i < 2 ? light : edge);
    }
}

function armorBust(r) {
    const poly = (pts, face, edge = S[1], light = S[5]) => facets(r, pts, face, edge, light);
    // The break between arm, pauldron, gorget and breastplate stays visible at game size.
    poly(
        [
            [9, 15],
            [16, 11],
            [24, 12],
            [30, 16],
            [29, 28],
            [24, 35],
            [14, 35],
            [8, 29],
        ],
        S[2],
    );
    for (const flip of [false, true]) {
        const u = (x) => (flip ? 37 - x : x);
        const plate = (pts, f, edge = S[1], light = S[5]) =>
            poly(
                pts.map(([x, y]) => [u(x), y]),
                f,
                edge,
                light,
            );
        plate(
            [
                [4, 16],
                [8, 14],
                [10, 18],
                [8, 26],
                [5, 31],
                [2, 30],
                [2, 24],
            ],
            S[3],
        );
        plate(
            [
                [2, 27],
                [5, 24],
                [8, 25],
                [7, 30],
                [6, 33],
                [2, 33],
                [1, 31],
            ],
            S[4],
        );
        r.line(u(3), 30, u(4), 28, S[6]);
        plate(
            [
                [2, 17],
                [4, 12],
                [9, 9],
                [13, 10],
                [14, 14],
                [10, 18],
                [4, 20],
            ],
            S[3],
            S[1],
            S[6],
        );
        plate(
            [
                [3, 16],
                [6, 12],
                [10, 11],
                [12, 12],
                [9, 15],
                [5, 17],
            ],
            S[4],
            S[3],
            S[6],
        );
        r.line(u(4), 19, u(10), 16, B[3]);
        r.set(u(4), 16, B[5]);
        plate(
            [
                [8, 20],
                [12, 16],
                [16, 16],
                [18, 20],
                [17, 25],
                [14, 28],
                [11, 24],
            ],
            S[4],
            S[1],
            S[5],
        );
        r.line(u(10), 21, u(15), 25, B[3]);
        r.line(u(10), 20, u(12), 22, B[5]);
        plate(
            [
                [11, 27],
                [15, 29],
                [17, 31],
                [17, 34],
                [13, 33],
                [11, 31],
            ],
            S[2],
        );
        r.line(u(13), 30, u(16), 32, S[5]);
    }
    poly(
        [
            [13, 11],
            [16, 8],
            [22, 8],
            [25, 12],
            [23, 16],
            [20, 19],
            [17, 19],
            [13, 15],
        ],
        S[2],
        S[0],
        B[3],
    );
    // Closed sallet with a central ridge and a deep V-shaped slit.
    poly(
        [
            [13, 7],
            [15, 3],
            [18, 2],
            [22, 3],
            [24, 6],
            [24, 10],
            [21, 14],
            [18, 15],
            [14, 12],
        ],
        S[3],
        S[1],
        S[6],
    );
    r.poly(
        [
            [15, 5],
            [18, 3],
            [19, 4],
            [18, 9],
            [15, 10],
        ],
        S[5],
    );
    r.line(19, 3, 19, 9, S[7]);
    r.line(21, 5, 22, 8, S[4]);
    r.line(14, 9, 18, 11, K);
    r.line(19, 11, 24, 8, K);
    r.line(16, 11, 16, 12, B[3]);
    r.line(19, 12, 19, 14, S[6]);
    r.line(22, 10, 22, 12, B[3]);
    poly(
        [
            [15, 23],
            [18, 20],
            [21, 22],
            [22, 25],
            [19, 29],
            [17, 28],
        ],
        B[2],
        S[0],
        B[4],
    );
    r.poly(
        [
            [17, 24],
            [19, 22],
            [20, 24],
            [18, 27],
        ],
        S[5],
    );
    r.set(18, 24, S[7]);
}

function spore(r) {
    const v = RAMPS.venom,
        m = RAMPS.mint;
    facets(
        r,
        [
            [1, 14],
            [3, 10],
            [6, 10],
            [8, 7],
            [11, 8],
            [13, 4],
            [16, 3],
            [17, 1],
            [20, 1],
            [21, 4],
            [18, 7],
            [16, 11],
            [13, 13],
            [11, 18],
            [8, 22],
            [5, 21],
            [3, 18],
        ],
        v[1],
        S[1],
        v[4],
    );
    for (const [x, y, size] of [
        [4, 14, 3],
        [8, 11, 3],
        [11, 9, 2],
        [14, 6, 3],
        [17, 4, 2],
        [10, 16, 3],
        [6, 19, 2],
        [7, 24, 2],
    ]) {
        r.disc(x, y, size, v[2]);
        r.line(x - size + 1, y - 1, x, y - size, v[4]);
        r.disc(x, y, Math.max(1, size - 1), v[0]);
        r.set(x + 1, y + 1, m[2]);
    }
    r.line(12, 12, 15, 9, v[4]);
    r.set(15, 8, v[5]);
}

function jumpJets(r) {
    for (const right of [false, true]) {
        const x = (n) => (right ? 37 - n : n);
        const p = (a, c, light) =>
            facets(
                r,
                a.map(([xx, yy]) => [x(xx), yy]),
                c,
                K,
                light,
            );
        p(
            [
                [2, 2],
                [5, 3],
                [8, 8],
                [8, 12],
                [5, 12],
                [2, 7],
            ],
            RAMPS.ice[2],
            RAMPS.slate[6],
        );
        r.line(x(3), 4, x(6), 8, RAMPS.ice[4]);
        r.line(x(4), 7, x(2), 8, B[4]);
        r.line(x(6), 10, x(4), 11, B[3]);
        r.line(x(1), 2, x(2), 3, RAMPS.ice[5]);
        r.set(x(8), 10, RAMPS.ice[5]);
        p(
            [
                [3, 23],
                [5, 21],
                [7, 23],
                [6, 26],
                [4, 27],
                [2, 26],
            ],
            RAMPS.slate[3],
            RAMPS.ice[3],
        );
    }
    r.rect(15, 9, 2, 2, RAMPS.ice[4]);
    r.set(15, 9, RAMPS.ice[5]);
    r.rect(21, 9, 2, 2, RAMPS.ice[4]);
}

function hasteBlades(r) {
    for (const right of [false, true]) {
        const x = (n) => (right ? 37 - n : n);
        const v = RAMPS.brass;
        facets(
            r,
            [
                [0, 12],
                [3, 15],
                [8, 17],
                [10, 20],
                [8, 22],
                [4, 21],
                [1, 17],
            ].map(([xx, yy]) => [x(xx), yy]),
            v[2],
            S[0],
            v[5],
        );
        facets(
            r,
            [
                [0, 20],
                [3, 22],
                [8, 22],
                [9, 24],
                [7, 26],
                [4, 25],
                [1, 23],
            ].map(([xx, yy]) => [x(xx), yy]),
            v[2],
            S[0],
            v[4],
        );
        r.line(x(1), 15, x(5), 19, v[5]);
        r.line(x(1), 21, x(6), 24, v[3]);
        r.line(x(11), 18, x(16), 22, v[5]);
        r.line(x(13), 24, x(16), 27, v[3]);
        r.line(x(4), 28, x(1), 31, v[4]);
    }
    r.line(14, 9, 18, 11, B[5]);
    r.line(19, 11, 24, 8, B[5]);
    r.line(17, 10, 19, 10, B[6]);
}

function berserkFissure(r) {
    const f = RAMPS.blood,
        h = RAMPS.fire;
    facets(
        r,
        [
            [20, 12],
            [22, 7],
            [25, 4],
            [26, 0],
            [27, 3],
            [26, 7],
            [29, 6],
            [28, 10],
            [25, 14],
            [23, 17],
        ],
        f[1],
        S[1],
        f[3],
    );
    r.line(21, 13, 24, 8, h[3]);
    r.line(24, 8, 26, 4, f[4]);
    r.set(23, 10, h[5]);
    for (const [x, y, n] of [
        [27, 15, 3],
        [30, 15, 5],
        [32, 18, 4],
        [30, 23, 3],
    ]) {
        facets(
            r,
            [
                [x - 1, y],
                [x + n, y - n - 2],
                [x + n - 1, y - 1],
                [x, y + 2],
            ],
            f[2],
            S[0],
            f[3],
        );
        r.set(x, y, h[3]);
    }
    r.line(22, 16, 24, 20, f[4]);
    r.line(24, 20, 21, 24, h[3]);
    r.line(22, 21, 27, 19, f[3]);
    r.line(21, 24, 23, 28, f[3]);
}

// Physical components. Each pattern is a separately drawn part with its own sockets, voids and bevel.
const ORGANS = {
    shield: [
        'ice',
        'arm',
        [
            '...2344.',
            '..233341',
            '.2333341',
            '23333341',
            '23324331',
            '23334331',
            '.233331.',
            '..2331..',
            '...21...',
        ],
    ],
    regen: [
        'mint',
        'chest',
        [
            '.232..232',
            '2342.2342',
            '2321.2321',
            '.2312321.',
            '..23231..',
            '...241...',
            '...232...',
            '..232....',
        ],
    ],
    healer: [
        'rose',
        'back',
        [
            '...2.2...',
            '.233.332.',
            '234313432',
            '.2343432.',
            '..23332..',
            '...141...',
            '...242...',
            '..242....',
            '..23.....',
        ],
    ],
    clone: [
        'arcane',
        'back',
        ['.232..232.', '2343123431', '2353123531', '.232..232.', '..231231..', '...2321...', '...231....'],
    ],
    devour: [
        'blood',
        'chest',
        [
            '..222222...',
            '.34434442..',
            '241.4.4412.',
            '21......12.',
            '21..3...12.',
            '.242.4.42..',
            '..344443...',
            '...2222....',
        ],
    ],
    radiantAegis: [
        'brass',
        'back',
        ['...4.4.4.', '..343434.', '.2323234.', '23432343.', '.2343432.', '..23332..', '...221...'],
    ],
    livingArmor: [
        'venom',
        'arm',
        [
            '....2344..',
            '..2334432.',
            '.23443321.',
            '..2233444.',
            '..23443321',
            '...223444.',
            '...234321.',
            '....231...',
        ],
    ],
    siegeBreaker: [
        'brass',
        'jaw',
        [
            '..2222..',
            '.234332.',
            '23343321',
            '.2234321',
            '...23432',
            '....2343',
            '.....234',
            '......24',
            '.......4',
        ],
    ],
    deflectShell: [
        'cyan',
        'arm',
        [
            '......234',
            '....23432',
            '..2343321',
            '23343321.',
            '2343321..',
            '233321...',
            '.2321....',
            '..21.....',
        ],
    ],
    energyArmor: [
        'volt',
        'back',
        [
            '..3..3...',
            '.232232..',
            '.343343..',
            '.232232..',
            '.454454..',
            '.232232..',
            '.343343..',
            '..2222...',
        ],
    ],
    phaseShield: [
        'arcane',
        'arm',
        [
            '..34..34.',
            '.232.232.',
            '232.232..',
            '231.231..',
            '231.231..',
            '.232.232.',
            '..23..23.',
            '...2...2.',
        ],
    ],
    overloadReactor: [
        'fire',
        'back',
        [
            '.333.333.',
            '232123212',
            '134113411',
            '243224322',
            '.3222322.',
            '..24442..',
            '..23232..',
            '...222...',
        ],
    ],
    lowDamageImmune: [
        'slate',
        'jaw',
        ['..334443..', '.34444432.', '3443334432', '2432222342', '2332222332', '.23344332.', '..222222..'],
    ],
    runeBearer: [
        'arcane',
        'chest',
        ['...33...', '..3432..', '.343322.', '23424321', '.234342.', '..2342..', '...22...'],
    ],
    adaptiveRune: ['cyan', 'chest', ['..3443..', '.342243.', '24234231', '.342243.', '..3443..', '...22...']],
};
// Coordinates are the socket where an organ emerges from the host. Core combinations reserve four separate sites.
const SOCKETS = {
    back: [1, 4],
    arm: [1, 17],
    jaw: [25, 23],
    chest: [13, 16],
    right: [27, 12],
    lower: [7, 25],
    crown: [15, 1],
};
const RELOCATE = {
    back: ['back', 'right', 'crown', 'arm'],
    arm: ['arm', 'right', 'lower', 'jaw'],
    jaw: ['jaw', 'lower', 'chest', 'right'],
    chest: ['chest', 'crown', 'lower', 'jaw'],
};
const ORDER = Object.keys(ORGANS);
const PRIMARY = ['jump', 'armorSpore', 'haste', 'berserk'];
const CORE_DRAW = { jump: jumpJets, armorSpore: spore, haste: hasteBlades, berserk: berserkFissure };
const SLOT_FOR_CORE = { jump: 'back', armorSpore: 'arm', haste: 'lower', berserk: 'right' };

function organ(r, id, x, y, scale = 1) {
    const [ramp, , rows] = ORGANS[id],
        c = RAMPS[ramp];
    const colors = [null, K, c[1], c[3], c[4], c[c.length - 1]];
    for (let j = 0; j < rows.length; j++)
        for (let i = 0; i < rows[j].length; i++) {
            const mark = Number(rows[j][i]);
            if (mark) {
                const u = Math.round(i * scale),
                    v = Math.round(j * scale);
                r.rect(
                    x + u,
                    y + v,
                    Math.round((i + 1) * scale) - u,
                    Math.round((j + 1) * scale) - v,
                    colors[mark],
                );
            }
        }
}

function makeTorso(aff, humanoid) {
    const r = new Raster(38, 38),
        occupied = new Set();
    if (humanoid) armorBust(r);
    for (const tag of PRIMARY)
        if (aff.includes(tag)) {
            CORE_DRAW[tag](r);
            occupied.add(SLOT_FOR_CORE[tag]);
        }
    for (const tag of ORDER)
        if (aff.includes(tag)) {
            const slot =
                RELOCATE[ORGANS[tag][1]].find((s) => !occupied.has(s)) ||
                Object.keys(SOCKETS).find((s) => !occupied.has(s));
            if (!slot) continue;
            let [x, y] = SOCKETS[slot];
            const size = aff.length === 1 ? 1.62 : aff.length === 2 ? 1.35 : 1.12;
            if (slot === 'back') {
                x = 2;
                y = 4;
            }
            if (slot === 'jaw') {
                x = 21;
                y = 19;
            }
            if (slot === 'arm') {
                x = 1;
                y = 14;
            }
            if (slot === 'chest') {
                x = 11;
                y = 13;
            }
            // The mounting foot grows out of a pauldron, breast or jaw even with a hollow stamp.
            if (humanoid) {
                const mx = x + Math.round(ORGANS[tag][2][0].length * size * 0.5),
                    my = y + Math.round(ORGANS[tag][2].length * size * 0.7);
                const socketX =
                    slot === 'back' || slot === 'arm' ? 9 : slot === 'jaw' || slot === 'right' ? 27 : 18;
                r.line(mx, my, socketX, 20, S[1]);
                r.line(mx + 1, my, socketX + 1, 20, B[2]);
            }
            organ(r, tag, x, y, size);
            occupied.add(slot);
        }
    r.outline();
    return r.toCanvas();
}

// @perf-impact: one cached composite for the actual affix set; regeneration happens only after a change of body/state.
export function graftEnemySprite(enemy, base, arch) {
    const e = enemy,
        raw = e.affixes || [];
    // Ouroboros' center is a physical hole. Its six orbit attachments carry the rotating affixes.
    if (e.bossType === 'ouroboros') return base;
    const humanoid =
        arch === 'eliteGolem' &&
        !e.baseArchetype &&
        !e.bossOwnerId &&
        !e._isHiveLarva &&
        !e._isCarrierDrone &&
        e.collisionShape !== 'polygon';
    if (!humanoid && !raw.length) return base;
    const prev = entityCache.get(e),
        signature = raw.join('|');
    if (prev && prev.base === base && prev.signature === signature && prev.humanoid === humanoid)
        return prev.canvas;
    // An original boss already carries its native organs. A devourer can still visibly acquire extra parts.
    const innate = e.type === 'boss' ? CONFIG.balance.bossConfigs[e.bossType]?.affixes || [] : [];
    const aff = [...PRIMARY, ...ORDER].filter(
        (t) => raw.includes(t) && !innate.includes(t) && !(arch === 'maw' && t === 'devour'),
    );
    if (!humanoid && !aff.length) return base;
    const key = Number(humanoid) + aff.join(',');
    let stamp = sourceCache.get(key);
    if (!stamp) {
        stamp = makeTorso(aff, humanoid);
        sourceCache.set(key, stamp);
        if (sourceCache.size > 192) sourceCache.delete(sourceCache.keys().next().value);
    }
    const w = base.width,
        h = base.height,
        canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (humanoid) g.drawImage(stamp, 0, 0, w, h);
    else {
        g.drawImage(base, 0, 0);
        // A carrier's chassis is U-shaped; its attachments stay inside the solid top beam.
        const carrier = e.baseArchetype === 'carrier',
            large = !!e.baseArchetype || !!e.bossType;
        const orbit = e.bossOwnerId === 'ouroboros' && e.visualAssetKey?.startsWith('orbitEcho:');
        const unit = Math.round(Math.min(w, h) * (orbit ? 0.71 : carrier ? 0.55 : large ? 0.66 : 1));
        const ox = large ? Math.round((w - unit) * 0.5) : (w - unit) >> 1;
        const oy = orbit
            ? Math.round(0.58 * h)
            : carrier
              ? 0
              : Math.round((h - unit) * (large ? 0.16 : 0.35));
        g.drawImage(stamp, ox, oy, unit, unit);
        // Keep the geometry of the rolled retinue, including projected corners and empty bays.
        g.globalCompositeOperation = 'destination-in';
        g.drawImage(base, 0, 0);
    }
    entityCache.set(e, { signature, base, humanoid, canvas });
    return canvas;
}
