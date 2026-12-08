/** 战斗载具、飞剑与风系场物。所有几何均在同一世界矩阵投影后落在整数缓冲像素上。 */
import { CONFIG } from '../config.js';
import { projectToBuffer } from './blit.js';
import { INK, RAMPS } from './palette.js';
import { addLine, pigment } from './shot_effects.js';
import { drawPixelTrail } from './launcher_render.js';
import { drawPixelText } from './pixel_font.js';

const { slate, brass, blood, ice, mint, cyan, arcane } = RAMPS;

// @perf-impact: 局部点按原矩阵投影。线段合并整数行，每环最多 96 段，复用现有实体预算。
class Grid {
    constructor(ctx, pos, angle = 0) {
        this.ctx = ctx;
        this.world = ctx.getTransform();
        ctx.save();
        ctx.translate(pos.x, pos.y);
        if (angle) ctx.rotate(angle);
        this.m = ctx.getTransform();
        this.s = Math.hypot(this.m.a, this.m.b);
        ctx.resetTransform();
    }

    line(x, y, u, v, ink, width = 1) {
        const a = projectToBuffer(this.m, x, y), b = projectToBuffer(this.m, u, v);
        const ctx = this.ctx;
        ctx.fillStyle = ink;
        ctx.beginPath();
        addLine(ctx, a.x, a.y, b.x, b.y, Math.max(1, Math.round(width * this.s)));
        ctx.fill();
    }

    polygon(points, ink) {
        // 凸面扫描线，左右尖端另外用阶梯描边封合。
        const pts = points.map(([x,y]) => projectToBuffer(this.m,x,y));
        const ctx = this.ctx;
        ctx.fillStyle = ink;
        const low = Math.ceil(Math.min(...pts.map(p => p.y)));
        const high = Math.floor(Math.max(...pts.map(p => p.y)));
        ctx.beginPath();
        for (let y = low; y <= high; y++) {
            let left = Infinity, right = -Infinity;
            for (let i=0,j=pts.length-1;i<pts.length;j=i++) {
                const a = pts[i], b = pts[j];
                if ((a.y > y) === (b.y > y)) continue;
                const x = a.x + (y-a.y)*(b.x-a.x)/(b.y-a.y);
                left = Math.min(left,x); right = Math.max(right,x);
            }
            if (right >= left) ctx.rect(Math.round(left),y,Math.round(right)-Math.round(left)+1,1);
        }
        ctx.fill();
    }

    ring(rx, ry, ink, start = 0, end = 2*Math.PI) {
        const n = Math.max(4, Math.min(96, Math.ceil(Math.max(rx, ry)*this.s*(end-start)*0.55)));
        const ctx = this.ctx;
        let last = projectToBuffer(this.m,rx*Math.cos(start),ry*Math.sin(start));
        ctx.fillStyle = ink;
        ctx.beginPath();
        for (let i=1;i<=n;i++) {
            const angle = start + (end-start)*i/n;
            const p = projectToBuffer(this.m,rx*Math.cos(angle),ry*Math.sin(angle));
            addLine(ctx,last.x,last.y,p.x,p.y,1);
            last = p;
        }
        ctx.fill();
    }

    finish() { this.ctx.restore(); }
}

function quality() { return globalThis.game?.perfQualityLevel || 'high'; }

function trail(grid, entity, ramp, radius = 2, tier = 0) {
    const head = projectToBuffer(grid.world,entity.pos.x,entity.pos.y);
    const budget = (CONFIG.performance[quality()] || CONFIG.performance.high).pixelTrailSteps;
    drawPixelTrail(grid.ctx, entity, grid.world, head, ramp, radius, budget, Math.max(0, Math.min(5, tier)));
}

/** 子剑视觉阶位（1..5）→ 主色阶；随 level / 精炼 / 浓缩阶位升级。 */
function sonSwordRamp(tier) {
    if (tier >= 5) return brass;
    if (tier >= 4) return fire;
    if (tier >= 3) return blood;
    if (tier >= 2) return arcane;
    return ice;
}

// @perf-impact: 复用子剑数量门与弹丸尾迹预算，无独立动画对象。
// patrol：清晰的巡回剑身 + 贴身流光；dive：破风双线 + 加粗长弧拖尾；recalling：黄铜尾羽回鞘。
export function drawSonSword(ctx, sword) {
    const state = sword.state;
    const embedded = state === 'stuck', recalling = state === 'recalling', diving = state === 'dive';
    const pos = embedded && sword.stuckHost?.active
        ? {x:sword.stuckHost.pos.x+sword.stuckOffset.x,y:sword.stuckHost.pos.y+sword.stuckOffset.y}
        : sword.pos;
    const g = new Grid(ctx, pos, sword.angle);
    const tier = Math.max(1, Math.min(5, Math.floor(Number(sword.masteryTier) || Number(sword.level) || 1)));
    const steel = sonSwordRamp(tier);
    const aura = tier >= 4 ? brass : steel;
    // 1. 长弧拖尾（俯冲 / 母剑更粗，阶位越高尾色越亮）
    if (!embedded) trail(g,sword,recalling ? brass : (diving ? steel : aura), diving || sword.isMotherBlade ? 3 : 2, tier - 1);
    const tip = embedded ? 2 : (sword.isMotherBlade ? 21 : 15);
    // 2. 巡回剑身：统一 INK 描边 + 石板刃面 + 亮脊
    g.line(-9,0,tip,0,INK,5);
    if (!embedded) {
        g.polygon([[-2,-2],[tip,0],[-2,3]],slate[6]);
        g.line(-2,0,tip,0,slate[9]);
        if (tier >= 3) g.line(-4,-1,tip-5,-1,slate[8]);
        if (tier >= 5) g.line(-6,1,tip-8,1,brass[6]);
    }
    // 3. 护手 / 剑柄（阶位越高护手越亮）
    g.line(-2,-5,-2,5,steel[2],3);
    g.line(-3,-5,-3,4,steel.at(-2));
    g.line(-9,0,-4,0,brass[3],2);
    g.line(-11,0,-9,0,steel.at(-1),3);
    // 4. 回收尾羽 / 冲刺破风双线 / 穿刺标记
    if (recalling) {
        g.line(-12,-2,-16,-5,brass[5],2);
        g.line(-12,2,-16,5,brass[5],2);
    } else if (diving) {
        for (const side of [-1,1]) {
            g.line(-4,side*3,-18,side*7,aura.at(-2),2);
            g.line(-2,side*5,-12,side*9,steel.at(-1),1);
        }
    } else if (!embedded && sword.passingThroughEnemy) {
        g.line(0,-4,7,-3,steel.at(-2));
        g.line(0,4,7,3,steel.at(-2));
    }
    // 5. 流光剑穗：母剑恒有，≥2 阶普通子剑同样飘动
    if (sword.isMotherBlade) {
        const pommel = projectToBuffer(g.m,-11,0), drop = Math.max(3,Math.round(12*g.s));
        ctx.fillStyle = blood[4];
        ctx.beginPath(); addLine(ctx,pommel.x,pommel.y,pommel.x+1,pommel.y+drop,2); ctx.fill();
        const flick = Math.max(2,Math.round((diving ? 5 : 4)*g.s));
        ctx.fillStyle = blood[5];
        ctx.beginPath(); addLine(ctx,pommel.x+1,pommel.y+drop,pommel.x+(diving?3:2),pommel.y+drop+flick,2); ctx.fill();
    } else if (!embedded && tier >= 2) {
        const sway = Math.sin((Number(sword.vfxPulse) || 0) + (Number(sword.orbitClock) || 0) * 0.18) * (diving ? 2 : 1.2);
        const pommel = projectToBuffer(g.m,-11,0), drop = Math.max(2,Math.round(9*g.s));
        ctx.fillStyle = steel.at(-2);
        ctx.beginPath(); addLine(ctx,pommel.x,pommel.y,pommel.x+Math.round(sway),pommel.y+drop,1); ctx.fill();
        if (tier >= 4) {
            ctx.fillStyle = brass[5];
            ctx.beginPath();
            addLine(ctx,pommel.x+Math.round(sway),pommel.y+drop,pommel.x+Math.round(sway*1.6),pommel.y+drop+Math.max(2,Math.round(4*g.s)),1);
            ctx.fill();
        }
    }
    if (!sword.isMotherBlade && !recalling) g.line(-11,0,-15,3,steel[3],2);
    g.finish();
}

export function drawSwordQi(ctx, qi) {
    const g = new Grid(ctx,qi.pos,Math.atan2(qi.vel.y,qi.vel.x));
    const r = qi.width/2;
    ctx.globalAlpha *= Math.min(1,qi.life/8);
    // 两瓣向后的尖梢与前缘亮脊组成横向开刃的弯月，中间镂空。
    for (const side of [-1,1]) {
        g.polygon([[0,0],[-0.10*r,side*0.40*r],[-0.47*r,side*r],[0.09*r,side*0.64*r],[0.27*r,side*0.22*r],[0.28*r,0]],cyan[3]);
        g.line(-0.47*r,side*r,0.09*r,side*0.64*r,ice[4],2);
        g.line(0.09*r,side*0.64*r,0.28*r,side*0.14*r,cyan[6],2);
    }
    g.line(0.28*r,-0.14*r,0.28*r,0.14*r,cyan[6],2);
    g.finish();
}

export function drawSwordCut(ctx, cut, kind) {
    const g = new Grid(ctx,cut.pos || cut,cut.angle);
    const color = pigment(cut.color).color;
    const len = kind === 'hit' ? 50*cut.scale : cut.length/2;
    const spread = kind === 'pierce' ? 1 + Math.sin(Math.PI*cut.life)*cut.openScale : Math.max(2,len*0.12*cut.life);
    ctx.globalAlpha *= Math.max(0,cut.life);
    for (const sign of [-1,1]) {
        const gap = kind === 'pierce' ? sign*spread*0.3 : 0;
        g.polygon([[-len,0],[-len*0.22,sign*spread],[len,0],[0,gap]],color);
    }
    if (kind === 'pierce') {
        for (const chip of cut.chips) g.line(chip.along,chip.side*chip.lift,chip.along+chip.size,chip.side*(chip.lift+1),brass[5]);
    } else {
        g.line(-len*0.82,0,len,0,slate[9],2);
        if (kind === 'hit') g.line(-len*0.16,-spread*1.8,len*0.12,spread*1.8,slate[8]);
    }
    g.finish();
}

export function drawCloneSpore(ctx, spore) {
    const g = new Grid(ctx,spore.pos,spore.progress*Math.PI*2);
    g.polygon([[-7,-1],[-3,-6],[4,-5],[7,0],[2,6],[-3,6]],arcane[3]);
    g.line(-3,-4,2,-4,arcane.at(-1),2);
    for (const a of [0,2.1,4.2]) g.line(4*Math.cos(a),4*Math.sin(a),8*Math.cos(a),8*Math.sin(a),arcane[4],2);
    g.finish();
}

export function drawPotionOrb(ctx, carrier) {
    const g = new Grid(ctx,carrier.pos);
    const r = carrier.radius, fill = pigment(carrier.color).color;
    const ramp = Object.values(RAMPS).find(r => r.includes(fill)) || cyan;
    trail(g,carrier,ramp);
    g.polygon([[-r,-r*0.42],[-r*0.42,-r],[r*0.42,-r],[r,-r*0.42],[r,r*0.42],[r*0.42,r],[-r*0.42,r],[-r,r*0.42]],slate[2]);
    g.polygon([[-r*0.78,0],[0,-r*0.85],[r*0.76,0],[0,r*0.79]],fill);
    g.ring(r,r*0.43,brass[5]);
    const turn = Math.sin(carrier.age*0.18);
    g.ring(r*(0.12+Math.abs(turn)*0.48),r,brass[3]);
    g.line(-r*0.46,-r*0.31,-r*0.18,-r*0.55,slate[9],2);
    g.finish();
}

/** 即时结算的药瓶在抛物线上占用原有的一枚残影粒子。瓶口、塞子与药液共用原粒子寿命。 */
export function drawBottleSample(ctx, particle) {
    const g = new Grid(ctx,particle.pos,0.45+(1-particle.life)*0.7);
    ctx.globalAlpha *= Math.max(0,particle.life);
    g.polygon([[-3,-8],[3,-8],[3,-4],[7,0],[7,6],[4,8],[-4,8],[-7,6],[-7,0],[-3,-4]],slate[7]);
    g.polygon([[-5,0],[5,0],[5,5],[3,6],[-4,6],[-5,4]],pigment(particle.color).color);
    g.line(-3,-9,3,-9,brass[4],3);
    g.line(-5,-1,-5,3,slate[9]);
    g.finish();
}

export function drawPotionTower(ctx, tower) {
    const g = new Grid(ctx,tower.pos);
    const w = tower.width/2, h = tower.height;
    const sealed = tower.slotType === 'death', color = pigment(tower.color).color;
    g.polygon([[-w,0],[-w,-h*0.12],[-w*0.72,-h*0.18],[-w*0.50,-h*0.65],[w*0.5,-h*0.65],[w*0.72,-h*0.18],[w,-h*0.12],[w,0]],slate[3]);
    g.line(-w*0.54,-h*0.58,-w*0.73,-h*0.16,slate[6],3);
    for (const y of [0.15,0.40,0.57]) g.line(-w*0.64,-h*y,w*0.64,-h*y,brass[4],3);
    g.line(-w,-2,w,-2,slate[7],3);
    const top = -h*0.78;
    g.polygon([[0,-h],[w*0.65,top],[0,-h*0.58],[-w*0.65,top]],color);
    if (sealed) {
        g.line(-w*0.65,top-3,w*0.65,top+4,blood[1],4);
        g.line(-w*0.65,top+4,w*0.65,top-3,blood[4],3);
    } else {
        const charge = 1 - tower.pulseTimer/tower.pulseInterval;
        g.line(-w*0.92,-h*0.90,-w*0.70,-h*0.61,brass[5],3);
        g.line(w*0.92,-h*0.90,w*0.70,-h*0.61,brass[5],3);
        g.line(0,top+2,0,top-3,(charge>0.72 || tower.pulseTimer===tower.pulseInterval) ? slate[9] : brass[5],3);
    }
    const hp = Math.max(0, Math.min(1,tower.hp/tower.maxHp));
    g.line(-w,7,w,7,INK,6);
    if (hp>0) g.line(-w,7,-w+2*w*hp,7,sealed ? blood[4] : mint[4],3);
    g.finish();
}

export function drawPulseRing(ctx, wave, tier) {
    const g = new Grid(ctx,wave);
    ctx.globalAlpha *= wave.alpha;
    const r = wave.radius, color = pigment(wave.color).color;
    g.ring(r,r,color);
    if (wave.kind === 'assimilation') {
        const count = tier === 'low' ? 3 : (tier === 'medium' ? 4 : 6);
        for (let i=0;i<count;i++) {
            const a = i*2*Math.PI/count+wave.glyphRotation;
            const dx=Math.cos(a),dy=Math.sin(a);
            g.line(dx*r*0.62,dy*r*0.62,dx*r*0.84,dy*r*0.84,slate[8],2);
        }
    }
    g.finish();
}

export function drawWindCircle(ctx, circle) {
    const g = new Grid(ctx,circle.center,(1-circle.startAnim/60)*Math.PI);
    const r = 40+20*(1-circle.startAnim/60);
    ctx.globalAlpha *= Math.sin(Math.PI*(1-circle.startAnim/60))*0.86;
    g.ring(r,r,mint[3]);
    for(let i=0;i<4;i++) {
        const c=Math.cos(i*Math.PI/2),s=Math.sin(i*Math.PI/2);
        const wing=[[0,0],[0.45,-0.35],[1.24,-0.34],[1.48,-0.04],[0.75,0.18]];
        g.polygon(wing.map(([x,y])=>[r*(x*c-y*s),r*(x*s+y*c)]),mint[2]);
        g.line(0,0,r*1.22*c,r*1.22*s,mint[5]);
    }
    g.finish();
}

export function drawWindBlade(ctx, blade) {
    const g = new Grid(ctx,blade.pos,Math.atan2(blade.vel.y,blade.vel.x));
    const r=blade.size, spread=r*(0.16+0.50*Math.abs(Math.cos(blade.angle)));
    const cfg=blade.bulletConfig || {};
    const edge=cfg.cryo ? ice : cfg.pyro ? RAMPS.fire : cfg.lightning ? arcane : mint;
    for(const side of [-1,1]){
        g.polygon([[-1.6*r,0],[-r*0.42,side*spread],[r*0.68,side*spread*0.6],[r*1.6,0],[0,side*spread*0.35]],edge[3]);
        g.line(-r,side*spread*0.5,r,side*spread*0.28,edge.at(-2));
    }
    g.line(-0.4*r,0,1.6*r,0,slate[9]);
    g.finish();
}

export function drawStormCore(ctx, core) {
    const g = new Grid(ctx,core.pos);
    ctx.globalAlpha *= core.alpha;
    const r=core.radius, ratio=Math.min(1,(core.energy+core.chargeTimer/60)/core.energyRequired);
    g.ring(r,r,mint[2]);
    if (ratio>0) g.ring(r,r,mint[5],-Math.PI/2,-Math.PI/2+2*Math.PI*ratio);
    const swirl = Math.min(14,r*0.50);
    for(let i=0;i<3;i++){
        const a=core.pulsePhase+i*2*Math.PI/3;
        g.line(0,0,swirl*0.5*Math.cos(a),swirl*0.5*Math.sin(a),mint[4],3);
        g.line(swirl*0.5*Math.cos(a),swirl*0.5*Math.sin(a),swirl*Math.cos(a-0.8),swirl*Math.sin(a-0.8),mint[5],2);
    }
    g.finish();
    drawPixelText(ctx,`${core.energy}/${core.energyRequired}`,core.pos.x,core.pos.y+r+5,{font:'3x5',color:mint[5],align:'center',alpha:core.alpha});
}
