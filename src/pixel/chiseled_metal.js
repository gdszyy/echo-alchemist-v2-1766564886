import { RAMPS } from './palette.js';
import { hash2 } from './raster.js';

const lookup = new Map();
const pack = (h) =>
    (parseInt(h.slice(1, 3), 16) |
        (parseInt(h.slice(3, 5), 16) << 8) |
        (parseInt(h.slice(5, 7), 16) << 16) |
        0xff000000) >>>
    0;
for (const [name, ramp] of Object.entries(RAMPS)) {
    const packed = ramp.map(pack);
    for (let i = 0; i < packed.length; i++) lookup.set(packed[i], { name, i, ramp: packed });
}

// One-time material pass: contiguous castings receive a broad machined bevel, contact shadow and a worn ridge.
// Preserve tiny jewels and drawn seams; no texture lookup or lighting work in the frame loop.
export function finishBossMetal(r, seed) {
    if (r.w < 24 || r.h < 22) return;
    const src = r.px.slice(),
        w = r.w,
        h = r.h;
    const rim = Math.max(1, Math.min(4, Math.round(Math.min(w, h) / 24)));
    const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? src[y * w + x] : 0);
    for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
            const n = y * w + x,
                mat = lookup.get(src[n]);
            if (!mat || mat.i === 0 || mat.i >= mat.ramp.length - 1) continue;
            const base = src[n],
                above = at(x - 1, y - 1),
                below = at(x + 1, y + 1);
            const broad = at(x - rim, y - rim) !== base && at(x + rim, y + rim) === base;
            let shift = 0;
            if (above !== base && below === base) shift = 2;
            else if (broad) shift = 1;
            else if (above === base && below !== base) shift = -2;
            else if (at(x + rim, y + rim) !== base && above === base) shift = -1;
            else if (above === base && below === base) {
                const brush = (Math.floor(y / 3) + Math.floor(x / 7)) % 17;
                const grain = hash2(x >> 2, y >> 1, seed);
                if (mat.name === 'stone' || mat.name === 'slate') {
                    if (brush === 0 && grain > 0.65) shift = 1;
                    if (brush === 9 && grain > 0.69) shift = -1;
                } else if (brush === 1 && grain > 0.34) shift = 1;
            }
            if (shift) r.px[n] = mat.ramp[Math.max(0, Math.min(mat.ramp.length - 1, mat.i + shift))];
        }
}
