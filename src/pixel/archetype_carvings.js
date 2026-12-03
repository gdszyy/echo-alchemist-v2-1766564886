/** Internal plates, teeth, ports and wiring. The outside contour is owned by the base sprite. */
import { RAMPS } from './palette.js';
import { Raster } from './raster.js';

const CUTS = {
    bastion(d) {
        for (const x of [0.04, 0.71]) {
            d.plate([[x, 0.17], [x + 0.24, 0.17], [x + 0.17, 0.34], [x + 0.05, 0.44]], 'slate', 4);
            d.plate([[x + 0.04, 0.71], [x + 0.23, 0.55], [x + 0.22, 0.76], [x + 0.1, 0.87]], 'stone', 2);
            d.path([[x + 0.04, 0.48], [x + 0.11, 0.47], [x + 0.16, 0.39]], 'brass', 2);
        }
    },
    maw(d) {
        for (let i = 0; i < 9; i++) {
            const a = (i * 2 * Math.PI) / 9,
                p = (r, t) => [0.5 + Math.cos(a + t) * r, 0.5 + Math.sin(a + t) * r];
            d.plate([p(0.41, -0.28), p(0.44, 0.12), p(0.26, 0.28), p(0.3, -0.02)], 'blood', i % 2 ? 2 : 1);
            d.plate([p(0.3, -0.13), p(0.29, 0.16), p(0.21, 0.01)], 'stone', 5);
        }
    },
    deflector(d) {
        for (let i = 0; i < 4; i++) {
            const x = 0.12 + 0.18 * i;
            d.plate([[x, 0.67], [x + 0.12, 0.27], [x + 0.23, 0.24], [x + 0.11, 0.67]], 'slate', 3);
            d.path([[x + 0.01, 0.65], [x + 0.13, 0.3], [x + 0.17, 0.28]], 'cyan', 3);
        }
    },
    echoSpire(d) {
        d.plate([[0.5, 0.05], [0.67, 0.2], [0.58, 0.34], [0.5, 0.39]], 'arcane', 2);
        for (const s of [-1, 1])
            d.path([[0.5 + s * 0.24, 0.79], [0.5 + s * 0.19, 0.7], [0.5 + s * 0.19, 0.43], [0.5 + s * 0.09, 0.33]], 'slate', 5);
    },
    prism(d) {
        d.plate([[0.51, 0.08], [0.87, 0.51], [0.58, 0.43]], 'ice', 2);
        d.plate([[0.49, 0.08], [0.42, 0.44], [0.11, 0.5]], 'arcane', 2);
        d.plate([[0.14, 0.54], [0.44, 0.61], [0.49, 0.91]], 'cyan', 2);
        d.path([[0.86, 0.51], [0.59, 0.57], [0.5, 0.91]], 'volt', 3);
    },
    hive(d) {
        for (const [x, y] of [[0.33, 0.22], [0.7, 0.3], [0.45, 0.5], [0.28, 0.75], [0.7, 0.72]]) {
            d.path([[x - 0.16, y + 0.02], [x - 0.12, y + 0.09], [x, y + 0.13], [x + 0.14, y + 0.07]], 'mint', 2);
        }
        d.path([[0.16, 0.1], [0.52, 0.16], [0.46, 0.32], [0.59, 0.4], [0.55, 0.67], [0.47, 0.82]], 'stone', 5);
    },
    siege(d) {
        d.plate([[0.21, 0.12], [0.69, 0.11], [0.57, 0.34], [0.25, 0.43]], 'slate', 4);
        d.plate([[0.68, 0.31], [0.88, 0.23], [0.91, 0.52], [0.72, 0.6]], 'stone', 2);
        for (let i = 0; i < 3; i++)
            d.path([[0.24 + i * 0.07, 0.47], [0.21 + i * 0.07, 0.62]], 'fire', 3);
    },
    carrier(d) {
        d.plate([[0.04, 0.11], [0.39, 0.07], [0.34, 0.21], [0.14, 0.3]], 'slate', 4);
        d.plate([[0.64, 0.09], [0.95, 0.13], [0.86, 0.29], [0.68, 0.21]], 'slate', 3);
        for (const s of [-1, 1])
            for (let i = 0; i < 3; i++) {
                const a = 0.5 + s * 0.32,
                    b = 0.38 + i * 0.16;
                d.path([[a - s * 0.07, b], [a, b + 0.05], [a + s * 0.06, b + 0.02]], 'brass', 3);
            }
    },
    gravityWell(d) {
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4,
                p = (r, t) => [0.5 + Math.cos(a + t) * r, 0.5 + Math.sin(a + t) * r];
            d.plate([p(0.43, -0.2), p(0.43, 0.13), p(0.36, 0.3), p(0.33, 0.09)], 'slate', i % 2 ? 4 : 3);
            d.path([p(0.39, -0.1), p(0.34, 0.1), p(0.33, 0.22)], 'arcane', 3);
        }
    },
};

export function carveArchetype(r, id) {
    if (!CUTS[id]) return r;
    const layer = new Raster(r.w, r.h);
    const coords = (points) => points.map(([x, y]) => [Math.round(x * (r.w - 1)), Math.round(y * (r.h - 1))]);
    const path = (points, ramp, level) => {
        const pts = coords(points);
        for (let i = 1; i < pts.length; i++) layer.line(...pts[i - 1], ...pts[i], RAMPS[ramp][level]);
    };
    const plate = (points, ramp, level) => {
        const pts = coords(points);
        layer.poly(pts, RAMPS[ramp][level]);
        layer.line(...pts[0], ...pts[1], RAMPS[ramp][Math.min(level + 1, RAMPS[ramp].length - 1)]);
    };
    CUTS[id]({ plate, path });
    for (let i = 0; i < layer.px.length; i++) if (layer.px[i] && r.px[i]) r.px[i] = layer.px[i];
    return r;
}
