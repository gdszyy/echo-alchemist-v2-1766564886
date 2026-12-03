import { Raster } from './raster.js';
import { RAMPS } from './palette.js';
import { MODULE_PLANS } from '../data/pixel_module_plans.js';

const PEG_COLOR = { pink: 'rose', cryo: 'ice', pyro: 'fire', lightning: 'volt', rune: 'arcane', golden: 'brass' };
export function drawModulePortrait(id, trim = 'slate') {
    const p = MODULE_PLANS[id];
    if (!p) return null;
    const r = new Raster(32, 32);
    const [l,t,right,bottom] = p.bounds;
    const edge = RAMPS[trim] || RAMPS.slate;
    r.rect(l-1,t-1,right-l+3,bottom-t+3,RAMPS.stone[0]);
    r.rect(l,t,right-l+1,bottom-t+1,RAMPS.slate[1]);
    r.line(l,t,right,t,edge[3]); r.line(l,t,l,bottom,edge[2]);
    for (const [x,y,type] of p.dots) {
        const metal = RAMPS[PEG_COLOR[type] || 'slate'];
        r.rect(x-1,y,3,2,metal[2]); r.rect(x-1,y-1,2,2,metal[4]);
    }
    for (const [x,y,xx,yy,type] of p.rails) {
        r.line(x,y+1,xx,yy+1,RAMPS.stone[0]);
        r.line(x,y,xx,yy,(RAMPS[PEG_COLOR[type] || 'brass'])[4]);
    }
    for (const [x,y,xx,yy,type] of p.gates) {
        const cx = Math.round((x+xx)/2), cy = Math.round((y+yy)/2);
        r.line(x,y,xx,yy,RAMPS.cyan[3]);
        if (type.includes('wheel')) r.ring(cx,cy,3,RAMPS.brass[4]);
        else if (type === 'launcher') r.poly([[cx-2,cy+2],[cx,cy-2],[cx+2,cy+2]],RAMPS.fire[4]);
        else r.rect(cx-1,cy-1,3,3,RAMPS.arcane[4]);
    }
    return r;
}
