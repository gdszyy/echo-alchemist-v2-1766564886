/** Follow the polygon actually rolled by the director; summoned units retain their own construction. */
import { Raster } from './raster.js';
import { RAMPS } from './palette.js';
import { maskFromShapes, shadeStone, chamferRect, gem, roundSocket } from './materials.js';
import { BOSS_RAMP, buildBoss } from './boss_sprites.js';

const cache = new WeakMap();

export function getRetinueSprite(enemy, w, h, seed) {
    const larva = enemy._isHiveLarva,
        drone = enemy._isCarrierDrone;
    const vertices = enemy.collisionShape === 'polygon' ? enemy.collisionData?.vertices : undefined;
    if (enemy.type === 'boss' || enemy.baseArchetype || !(larva || drone || vertices || enemy.bossOwnerId)) return null;
    const prev = cache.get(enemy),
        id = enemy.bossOwnerId;
    const orbitSlot=id==='ouroboros' && enemy.visualAssetKey?.startsWith('orbitEcho:') ? enemy.visualAssetKey.slice(10) : '';
    if (
        prev &&
        prev.w === w &&
        prev.h === h &&
        prev.vertices === vertices &&
        prev.id === id &&
        prev.orbitSlot === orbitSlot &&
        prev.elite === enemy.type
    )
        return prev.canvas;
    const r = new Raster(w, h),
        cx = w >> 1,
        cy = h >> 1,
        unit = Math.min(w, h),
        core = Math.max(2, Math.round(unit * 0.12));
    let poly;
    if (vertices?.length >= 3)
        poly = vertices.map((v) => [
            Math.round(cx + (v.x * (w - 2)) / enemy.width),
            Math.round(cy + (v.y * (h - 2)) / enemy.height),
        ]);
    else if (larva)
        poly = [[2, cy], [cx - 3, 2], [cx + 3, 1], [w - 3, cy - 1], [w - 5, h - 5], [cx, h - 2], [4, h - 5]];
    else if (drone)
        poly = [[1, 3], [cx - 2, 5], [cx, 2], [w - 2, 2], [w - 2, h - 5], [cx + 2, h - 2], [2, h - 5]];
    else poly = chamferRect(1, 1, w - 3, h - 3, Math.max(2, (unit * 0.12) | 0));
    const mask = maskFromShapes(w, h, [{ poly }]);
    shadeStone(r, mask, { seed, base: 3, bevel: 1, cluster: 4 });
    const tint = BOSS_RAMP[id] || (larva ? 'venom' : drone ? 'cyan' : 'fire');
    for (const [i, p] of poly.entries()) {
        if (i % 2 === 0) r.poly([p, poly[(i + 1) % poly.length], [cx, cy]], RAMPS.stone[i % 4 === 0 ? 4 : 2]);
        r.line(...p, cx, cy, RAMPS.stone[1]);
    }
    if (larva) {
        for (let n = -1; n <= 1; n++)
            r.line(cx - core * 2, cy + n * core, cx + core, cy + n * core - 2, RAMPS.venom[2]);
    } else if (drone) {
        for (const s of [-1, 1]) r.rect(cx + s * (core * 2 + 1), cy - core, 2, core * 3, RAMPS.brass[4]);
    } else if (enemy.type === 'elite') {
        for (let i = 0; i < poly.length; i += 2) {
            const [ax, ay] = poly[i],
                [bx, by] = poly[(i + 1) % poly.length];
            r.line(ax, ay, Math.round((ax + bx) / 2), Math.round((ay + by) / 2), RAMPS.brass[4]);
        }
    }
    roundSocket(r, cx, cy, core + 1);
    gem(r, cx, cy, core, tint, larva ? 'round' : drone ? 'hex' : 'diamond');
    // The facing plate carries a scaled relief from the same workshop as the owner.
    // The rolled polygon underneath remains the projectile contact outline.
    if (BOSS_RAMP[id] && !orbitSlot) {
        const embossW = Math.max(10, Math.round(w * 0.8));
        const embossH = Math.max(9, Math.round(h * 0.77));
        r.blit(buildBoss(embossW, embossH, seed, false, id), (w - embossW) >> 1, Math.max(1, (h - embossH) >> 2));
    }
    // Retinue in rectangular slots still show the machinery of their owner.
    const rail = (x1, y1, x2, y2, color) => r.line(x1 * w, y1 * h, x2 * w, y2 * h, color);
    const bolt = (x, y, ramp, size = core) => gem(r, Math.round(w * x), Math.round(h * y), size, ramp, 'round');
    switch (id) {
        case 'ignis':
            for (const a of [0.37, 0.5, 0.63]) rail(a, 0.37, a - 0.04, 0.63, RAMPS.fire[4]);
            rail(0.32, 0.55, 0.67, 0.51, RAMPS.brass[3]);
            break;
        case 'glacies':
            rail(0.23, 0.48, 0.44, 0.28, RAMPS.ice[4]);
            rail(0.44, 0.28, 0.54, 0.42, RAMPS.ice[5]);
            rail(0.54, 0.42, 0.77, 0.33, RAMPS.ice[3]);
            break;
        case 'mikro':
            for (const [a, b] of [[0.31, 0.4], [0.67, 0.37], [0.55, 0.72]])
                bolt(a, b, 'mint', Math.max(1, core >> 1));
            break;
        case 'devourer':
            for (const x of [0.28, 0.44, 0.61]) {
                r.poly(
                    [[x * w, 0.41 * h], [(x + 0.11) * w, 0.4 * h], [(x + 0.05) * w, 0.56 * h]],
                    RAMPS.stone[6]
                );
            }
            rail(0.27, 0.62, 0.68, 0.58, RAMPS.blood[3]);
            break;
        case 'viridis':
            for (const sign of [-1, 1]) {
                rail(0.5 + sign * 0.09, 0.3, 0.5 + sign * 0.25, 0.49, RAMPS.venom[3]);
                rail(0.5 + sign * 0.25, 0.49, 0.5 + sign * 0.17, 0.68, RAMPS.mint[4]);
            }
            break;
        case 'tesla':
            for (const y of [0.36, 0.5, 0.64]) rail(0.34, y + 0.06, 0.65, y - 0.06, RAMPS.brass[5]);
            break;
        case 'chimera':
            bolt(0.33, 0.48, 'ice', Math.max(1, core - 1));
            bolt(0.66, 0.46, 'fire', Math.max(1, core - 1));
            rail(0.54, 0.34, 0.47, 0.65, RAMPS.rose[4]);
            break;
        case 'ouroboros':
            r.ring(cx, cy, Math.max(3, core + 2), RAMPS.brass[3]);
            bolt(0.68, 0.48, 'rose', Math.max(1, core >> 1));
            break;
    }
    if (orbitSlot) {
        const key=.235*Math.min(w,h), d=Math.max(3,Math.round(key));
        const x=cx, y=Math.round(h*.36);
        roundSocket(r,x,y,d+2);
        switch(orbitSlot){
            case 'aegis':
                r.poly([[x-d,y-d],[x+d,y-d],[x+d,y],[x,y+d],[x-d,y]],RAMPS.ice[3]);
                r.poly([[x-d,y-d],[x,y-d],[x,y+d],[x-d,y]],RAMPS.ice[2]);
                r.line(x-d,y-d,x+d,y-d,RAMPS.ice[5]);r.line(x,y-d,x,y+d-1,RAMPS.ice[4]);break;
            case 'graft':
                for(const sign of [-1,1]){
                    r.poly([[x,y+d],[x+sign*d,y],[x+sign*d,y-d],[x+sign*3,y-2]],RAMPS.mint[3]);
                    r.line(x,y+d,x+sign*(d-2),y-d+2,RAMPS.mint[5]);
                }break;
            case 'brood':
                for(const sign of [-1,1]){
                    roundSocket(r,x+sign*(d-2),y,d-1);
                    gem(r,x+sign*(d-2),y,d-3,'arcane','round');
                }break;
            case 'stride':
                for(const sign of [-1,1]){
                    r.poly([[x+sign*2,y+d],[x+sign*(d+3),y-d],[x+sign*3,y-3],[x,y+2]],RAMPS.brass[3]);
                    r.line(x+sign*2,y+d,x+sign*(d+3),y-d,RAMPS.brass[5]);
                }break;
            case 'maw':
                r.rect(x-d,y-d,2*d,d*2,RAMPS.blood[1]);
                for(const sign of [-1,1])r.poly([[x+sign*d,y-d],[x+sign,y-d],[x+sign*2,y+1]],RAMPS.stone[6]);break;
            case 'surge':
                for(let i=-1;i<2;i++)r.line(x-d,y+i*3+1,x+d,y+i*3-1,RAMPS.volt[4]);break;
        }
    }
    for (let i = 0; i < r.px.length; i++) if (!mask.px[i]) r.px[i] = 0;
    r.outline();
    const canvas = r.toCanvas();
    cache.set(enemy, { w, h, vertices, id, orbitSlot, elite: enemy.type, canvas });
    return canvas;
}
