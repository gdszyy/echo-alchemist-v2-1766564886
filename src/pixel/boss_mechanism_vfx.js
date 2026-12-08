/**
 * src/pixel/boss_mechanism_vfx.js — [Ver 16.0] 全 10 位 Boss 纯视觉机制表现与世界空间关联连线
 *
 * 原则：
 *  - 零长文说教：全部机制通过敌人本体状态部件、粒子/蒸汽/电弧/裂纹/连线光束直观呈现。
 *  - 严格低性能兼容：全程零 shadowBlur，low 档位自动缩减装饰细节但保留核心机制信号。
 */
import { CONFIG } from '../config.js';
import { RAMPS } from './palette.js';
import { addLine } from './shot_effects.js';

function pxLine(g, x1, y1, x2, y2, color, width = 1) {
    g.beginPath();
    addLine(g, Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2), width);
    g.fillStyle = color;
    g.fill();
}

function tickDownTimer(enemy, key) {
    if ((enemy[key] || 0) > 0) enemy[key] = Math.max(0, enemy[key] - 1);
}

/**
 * 机身附着级纯视觉机制覆盖层（在 pxDrawEnemy 内调用，坐标系为物理像素空间）
 */
export function drawBossMechanismBodyOverlay(ctx, enemy, game, bx, by, w, h, tick, quality = 'high') {
    if (!enemy || enemy.type !== 'boss') return;
    const bossType = enemy.bossType;
    const low = quality === 'low';
    const cx = bx + w * 0.5;
    const cy = by + h * 0.5;
    const phase = Math.floor(tick / 140) & 3;

    tickDownTimer(enemy, '_ignisVentTimer');
    tickDownTimer(enemy, '_glaciesSeverTimer');
    tickDownTimer(enemy, '_custosBackfireTimer');
    tickDownTimer(enemy, '_archeMemoryGrantTimer');
    tickDownTimer(enemy, '_archePhaseBurstTimer');

    // Boss 每回合战术蓄力预警符阵 + 紧凑招式名牌（telegraphing 时脉冲）
    if (enemy.actionPhase === 'telegraphing') {
        const pulse = (Math.floor(tick / 90) & 1) === 0;
        const telCol = enemy.telegraphIntent?.color || RAMPS.brass[5];
        const ringR = Math.round(Math.max(w, h) * (pulse ? 0.58 : 0.53));
        ctx.strokeStyle = telCol;
        ctx.lineWidth = pulse ? 2 : 1;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
        if (!low) {
            for (let i = 0; i < 4; i++) {
                const a = tick * 0.0045 + i * (Math.PI / 2);
                const sx = Math.round(cx + Math.cos(a) * (ringR + 3));
                const sy = Math.round(cy + Math.sin(a) * (ringR + 3));
                ctx.fillStyle = telCol;
                ctx.fillRect(sx - 1, sy - 1, 3, 3);
            }
        }
        const intentLabel = enemy.telegraphIntent?.label || enemy.telegraphIntent?.name || '';
        if (intentLabel) {
            ctx.save();
            ctx.font = 'bold 9px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const pillW = Math.min(w + 26, Math.max(44, ctx.measureText(intentLabel).width + 10));
            const px = Math.round(cx - pillW * 0.5);
            const py = Math.round(by - 20);
            ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
            ctx.fillRect(px, py, pillW, 12);
            ctx.strokeStyle = telCol;
            ctx.lineWidth = 1;
            ctx.strokeRect(px, py, pillW, 12);
            ctx.fillStyle = telCol;
            ctx.fillText(intentLabel, cx, py + 6, pillW - 4);
            ctx.restore();
        }
    }

    // Boss 每回合签名动作释放冲击双环 + 10 位首领专属机制光效（零 shadowBlur）
    if (enemy._bossActionFx && enemy._bossActionFx.timer > 0) {
        const fx = enemy._bossActionFx;
        const prog = 1 - fx.timer / Math.max(1, fx.maxTimer || 42);
        const fxCol = fx.color || RAMPS.brass[6];
        const ringR = Math.round(Math.max(w, h) * (0.45 + prog * 0.65));
        ctx.save();
        ctx.globalAlpha = Math.max(0.12, 1 - prog);
        ctx.strokeStyle = fxCol;
        ctx.lineWidth = Math.max(1, Math.round((1 - prog) * 3));
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
        if (!low && prog < 0.75) {
            ctx.strokeStyle = '#fef3c7';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(4, ringR * 0.68), 0, Math.PI * 2);
            ctx.stroke();
        }
        // 专属首领释放特征爆纹
        const rays = low ? 4 : 8;
        if (bossType === 'ignis' || bossType === 'chimera') {
            for (const dir of [-1, 1]) {
                pxLine(ctx, cx + dir * (w * 0.25), by + h * 0.4, cx + dir * (w * 0.35 + prog * 14), by - prog * 16, RAMPS.fire[5], 2);
            }
        } else if (bossType === 'glacies') {
            for (let i = 0; i < rays; i++) {
                const a = (i * Math.PI * 2) / rays;
                pxLine(ctx, cx + Math.cos(a) * (ringR * 0.5), cy + Math.sin(a) * (ringR * 0.5), cx + Math.cos(a) * (ringR + 7), cy + Math.sin(a) * (ringR + 7), RAMPS.ice[5], 1.5);
            }
        } else if (bossType === 'tesla') {
            for (let i = 0; i < 4; i++) {
                const a = (i * Math.PI) / 2 + 0.35;
                const mx = cx + Math.cos(a) * (ringR * 0.65) + (i % 2 ? 4 : -4);
                const my = cy + Math.sin(a) * (ringR * 0.65);
                pxLine(ctx, cx, cy, mx, my, RAMPS.volt[5], 1.5);
                pxLine(ctx, mx, my, cx + Math.cos(a) * (ringR + 8), cy + Math.sin(a) * (ringR + 8), RAMPS.cyan[5], 1);
            }
        } else if (bossType === 'devourer') {
            const pullR = Math.max(4, Math.round(Math.max(w, h) * 0.68 * (1 - prog)));
            ctx.strokeStyle = RAMPS.blood[5];
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, pullR, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            for (let i = 0; i < rays; i++) {
                const a = (i * Math.PI * 2) / rays + prog * 0.8;
                ctx.fillStyle = fxCol;
                ctx.fillRect(Math.round(cx + Math.cos(a) * (ringR + 3)) - 1, Math.round(cy + Math.sin(a) * (ringR + 3)) - 1, 3, 3);
            }
        }
        ctx.restore();
        fx.timer = Math.max(0, fx.timer - 1);
    }

    // 通用破绽暴露：全身金色易伤裂纹闪烁
    if ((enemy._bossVulnerabilityExposedTurns || 0) > 0) {
        const crackCol = (Math.floor(tick / 110) & 1) ? RAMPS.brass[6] : RAMPS.brass[4];
        pxLine(ctx, bx + w * 0.24, by + h * 0.28, cx, cy, crackCol, 1);
        pxLine(ctx, cx, cy, bx + w * 0.76, by + h * 0.72, crackCol, 1);
        pxLine(ctx, bx + w * 0.74, by + h * 0.26, cx, cy, crackCol, 1);
    }

    switch (bossType) {
        case 'ignis': {
            const thresh = Math.max(1, enemy.furnacePressureThreshold || CONFIG.balance?.bossConfigs?.ignis?.furnacePressureThreshold || 45);
            const ratio = Math.max(0, Math.min(1, (enemy.furnacePressure || 0) / thresh));
            const colH = Math.max(6, Math.round(h * 0.44));
            const fillH = Math.round(colH * ratio);
            for (const sx of [bx + 3, bx + w - 6]) {
                const topY = Math.round(by + h * 0.28);
                ctx.fillStyle = RAMPS.slate[0];
                ctx.fillRect(sx, topY, 3, colH);
                if (fillH > 0) {
                    ctx.fillStyle = ratio > 0.75 ? RAMPS.fire[6] : RAMPS.fire[4];
                    ctx.fillRect(sx, topY + colH - fillH, 3, fillH);
                }
            }
            if ((enemy._ignisVentTimer || 0) > 0) {
                const vp = enemy._ignisVentTimer / 24;
                const jetLen = Math.round((1 - vp) * 14 + 4);
                for (const dir of [-1, 1]) {
                    pxLine(ctx, cx + dir * w * 0.2, by + 2, cx + dir * (w * 0.2 + jetLen), by - jetLen, RAMPS.ice[5], 2);
                }
            }
            break;
        }
        case 'glacies': {
            if ((enemy._glaciesSeverTimer || 0) > 0) {
                for (let i = 0; i < (low ? 2 : 4); i++) {
                    const a = (i * Math.PI) / 2 + 0.4;
                    pxLine(ctx, cx, cy, cx + Math.cos(a) * 12, cy + Math.sin(a) * 12, RAMPS.ice[5], 1);
                }
            }
            break;
        }
        case 'mikro': {
            const clones = (game?.enemies || []).filter(o => o && o.active && o !== enemy && o.isClone && (o.bossOwnerId === enemy.id || o.bossType === 'mikro'));
            const lit = Math.min(5, clones.length);
            for (let i = 0; i < 5; i++) {
                const a = -Math.PI * 0.8 + (i * Math.PI * 1.6) / 4;
                const vx = Math.round(cx + Math.cos(a) * (w * 0.42));
                const vy = Math.round(cy + Math.sin(a) * (h * 0.42));
                ctx.fillStyle = i < lit ? RAMPS.arcane[5] : RAMPS.slate[2];
                ctx.fillRect(vx - 1, vy - 1, 3, 3);
            }
            break;
        }
        case 'devourer': {
            if (enemy.devourState === 'OPENING' || enemy.devourState === 'DEVOURING') {
                const r = Math.round(Math.min(w, h) * (0.48 + (phase % 2) * 0.05));
                for (let i = 0; i < (low ? 4 : 8); i++) {
                    const a = (i * Math.PI * 2) / (low ? 4 : 8) + (tick * 0.002);
                    pxLine(ctx, cx + Math.cos(a) * (r + 5), cy + Math.sin(a) * (r + 5), cx + Math.cos(a) * r, cy + Math.sin(a) * r, RAMPS.blood[4], 1);
                }
            }
            break;
        }
        case 'viridis': {
            const maxBloom = CONFIG.balance?.bossConfigs?.viridis?.sporeBloomMax || 18;
            const buds = Math.min(6, Math.ceil(6 * ((enemy.viridisSporeBloom || 0) / Math.max(1, maxBloom))));
            for (let i = 0; i < buds; i++) {
                const bxBud = Math.round(bx + w * (0.2 + i * 0.12));
                const byBud = Math.round(by + 3 + (i % 2) * 2);
                ctx.fillStyle = RAMPS.venom[5];
                ctx.fillRect(bxBud, byBud, 3, 3);
            }
            break;
        }
        case 'tesla': {
            const grounded = (enemy._teslaGroundedTurns || 0) > 0;
            if (grounded) {
                for (const off of [-0.28, 0, 0.28]) {
                    const gx = Math.round(cx + w * off);
                    pxLine(ctx, gx, by + h - 2, gx, by + h + 6, RAMPS.brass[5], 2);
                    ctx.fillStyle = RAMPS.cyan[5];
                    ctx.fillRect(gx - 1, by + h + 5, 3, 2);
                }
            } else {
                const maxP = Math.max(1, enemy.teslaFieldPowerMax || CONFIG.balance?.bossConfigs?.tesla?.teslaFieldPowerMax || 36);
                const rings = Math.ceil(4 * ((enemy.teslaFieldPower || 0) / maxP));
                for (let i = 0; i < rings; i++) {
                    const ry = Math.round(by + h * (0.25 + i * 0.14));
                    pxLine(ctx, bx + 2, ry, bx + w - 2, ry + (phase % 2 ? 1 : -1), RAMPS.volt[5], 1);
                }
            }
            break;
        }
        case 'chimera': {
            const frostLv = Math.min(4, enemy.chimeraFrostStacks || 0);
            const heatLv = Math.min(4, enemy.chimeraHeatStacks || 0);
            for (let i = 0; i < frostLv; i++) {
                pxLine(ctx, bx + 2, by + h * (0.28 + i * 0.14), bx - 5 - i * 2, by + h * (0.24 + i * 0.14), RAMPS.ice[5], 2);
            }
            for (let i = 0; i < heatLv; i++) {
                pxLine(ctx, bx + w - 2, by + h * (0.28 + i * 0.14), bx + w + 5 + i * 2, by + h * (0.24 + i * 0.14), RAMPS.fire[5], 2);
            }
            break;
        }
        case 'ouroboros': {
            // 12 点钟高亮古铜共鸣卡口框
            const sx = Math.round(cx - 6);
            const sy = Math.round(by - 2);
            ctx.strokeStyle = RAMPS.brass[6];
            ctx.lineWidth = 1;
            ctx.strokeRect(sx, sy, 12, 12);
            break;
        }
        case 'custos': {
            const pct = Math.max(0, Math.min(1, (enemy.repairIntegrity || 0) / 100));
            const segs = Math.round(pct * (low ? 8 : 16));
            const rad = Math.min(w, h) * 0.44;
            const ringColor = (enemy._custosBackfireTimer || 0) > 0 ? RAMPS.cyan[5] : RAMPS.brass[5];
            for (let i = 0; i < segs; i++) {
                const a = -Math.PI / 2 + (i * Math.PI * 2) / (low ? 8 : 16);
                ctx.fillStyle = ringColor;
                ctx.fillRect(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), 2, 2);
            }
            break;
        }
        case 'arche': {
            const pPhase = Math.max(1, Math.min(3, Math.floor(Number(enemy.archePhase) || 1)));
            const r = Math.min(w, h) * 0.47;
            if (pPhase === 1) {
                ctx.strokeStyle = RAMPS.ice[5];
                ctx.lineWidth = 1;
                ctx.strokeRect(bx + 1, by + 1, w - 2, h - 2);
            } else if (pPhase === 2) {
                for (let i = 0; i < (low ? 4 : 6); i++) {
                    const a = (i * Math.PI) / 3 + phase * 0.2;
                    pxLine(ctx, cx, cy, cx + Math.cos(a) * r, cy + Math.sin(a) * r, RAMPS.rose[5], 1);
                }
            } else {
                const count = low ? 6 : 12;
                for (let i = 0; i < count; i++) {
                    const a = (tick * 0.004) + (i * Math.PI * 2) / count;
                    ctx.fillStyle = i % 2 === 0 ? RAMPS.brass[6] : RAMPS.arcane[5];
                    ctx.fillRect(Math.round(cx + Math.cos(a) * (r + 3)), Math.round(cy + Math.sin(a) * (r + 3)), 2, 2);
                }
            }
            if ((enemy._archeMemoryGrantTimer || 0) > 0) {
                pxLine(ctx, cx, cy, cx, by + h + 18, RAMPS.volt[5], 2);
            }
            break;
        }
    }
}

/**
 * 世界空间 Boss 关联连线层（在 render_system.js 中于逻辑坐标空间调用）
 */
export function drawBossMechanismWorldLinks(ctx, game, quality = 'high') {
    if (!ctx || !game || !Array.isArray(game.enemies)) return;
    const bosses = game.enemies.filter(e => e && e.active && e.type === 'boss');
    if (bosses.length === 0) return;

    const low = quality === 'low';
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    ctx.save();

    for (const boss of bosses) {
        if (!boss.pos) continue;
        if (boss.bossType === 'glacies') {
            for (const other of game.enemies) {
                if (!other || !other.active || other === boss || (other.frostSeamTurns || 0) <= 0 || !other.pos) continue;
                pxLine(ctx, boss.pos.x, boss.pos.y, other.pos.x, other.pos.y, 'rgba(103, 232, 249, 0.45)', 1);
            }
        } else if (boss.bossType === 'mikro') {
            for (const other of game.enemies) {
                if (!other || !other.active || other === boss || !other.isClone || !other.pos) continue;
                pxLine(ctx, other.pos.x, other.pos.y, boss.pos.x, boss.pos.y, 'rgba(192, 132, 252, 0.48)', 1);
            }
        } else if (boss.bossType === 'tesla' && (boss._teslaGroundedTurns || 0) <= 0) {
            for (const other of game.enemies) {
                if (!other || !other.active || other === boss || (other._teslaChargedTurns || 0) <= 0 || !other.pos) continue;
                const midX = (boss.pos.x + other.pos.x) * 0.5 + ((Math.floor(now / 90) & 1) ? 4 : -4);
                const midY = (boss.pos.y + other.pos.y) * 0.5;
                pxLine(ctx, boss.pos.x, boss.pos.y, midX, midY, RAMPS.volt[5], 1);
                pxLine(ctx, midX, midY, other.pos.x, other.pos.y, RAMPS.volt[5], 1);
            }
        } else if (boss.bossType === 'custos' || boss.bossType === 'arche') {
            const terrains = Array.isArray(game.crystalTerrains) ? game.crystalTerrains : [];
            for (const t of terrains) {
                if (!t || !t.active || (t.hp !== null && t.hp <= 0)) continue;
                if (t.typeId === 'eternity_auth_pylon' || t.typeId === 'alpha_collector_conduit_net' || t.typeId === 'echo_memory_pillar') {
                    const col = t.convertedByPlayer ? RAMPS.cyan[5] : (t.typeId === 'echo_memory_pillar' ? RAMPS.volt[5] : RAMPS.brass[4]);
                    if (!low || t.convertedByPlayer) {
                        pxLine(ctx, t.x, t.y, boss.pos.x, boss.pos.y, col, 1);
                    }
                }
            }
        }
    }
    ctx.restore();
}
