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

// ── [Ver 17.0 B2] 头顶意图面板几何常量（去圆角 + 抬升避让破绽裂纹）──
// 面板中心距 Boss 头顶 54px（原 42），高度收紧到 40px（原 48）：
// 底边随之上抬 16px，彻底不再压住头顶破绽裂纹与本体易伤标记。
const BOSS_INTENT_PANEL_Y_OFFSET = 54;
const BOSS_INTENT_PANEL_H = 40;
const BOSS_INTENT_RIVET = '#e8cf8e';
const BOSS_INTENT_DANGER = '#f87171';

// 空间地面预警分组（纯形状编码，不单靠颜色）
const BOSS_VOLLEY_INTENT_RE = /volley|barrage|弹幕/;
const BOSS_GRAVITY_INTENT_RE = /summon|pull|devour|maw|spawn/;
const BOSS_AURA_INTENT_RE = /buff|rally|heal|regen|stitch|orbit|guard|surge|mend/;

function bossIntentTag(intent) {
    return `${intent?.kind || ''} ${intent?.key || ''}`.toLowerCase();
}

/** 吞噬/巨口类标记：按完整词元匹配，避免 devourer_abyss_pull 被误升为必杀级危险条 */
function isBossDevourIntent(intent) {
    const tag = `${intent?.kind || ''}_${intent?.key || ''}`.toLowerCase();
    return /(^|_)(devour|thermal_devour|maw|maw_feed)(_|$)/.test(tag);
}

function bossIntentSeverity(intent) {
    const raw = Math.floor(Number(intent?.severity));
    return Number.isFinite(raw) && raw >= 1 ? Math.max(1, Math.min(4, raw)) : 2;
}

/** 蓄力剩余比例 1 -> 0：越接近读招结束，地面预警越亮（0.12 + 0.18 * (1 - progress)） */
function bossTelegraphProgress(enemy) {
    const duration = Math.max(1, Number(CONFIG?.enemyRender?.telegraphDuration) || 48);
    const remain = Math.max(0, Math.min(duration, Number(enemy?.telegraphTimer) || 0));
    return remain / duration;
}

/**
 * 按意图类型画空间地面/区域预警（弹幕横排目标格 / 向心离心箭头 / 同心双环）
 * 纯形状计数编码，色弱玩家仅靠“几格 / 几箭头 / 几环”即可读威胁。
 */
function drawBossGroundTelegraph(g, intent, bx, by, w, h, tick, low, severity, color, progress) {
    const tag = bossIntentTag(intent);
    if (!tag.trim()) return;
    const alpha = 0.12 + 0.18 * (1 - Math.max(0, Math.min(1, progress)));
    const cx = bx + w * 0.5;
    const flash = (Math.floor(tick / 120) & 1) === 0;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.strokeStyle = color;
    g.lineWidth = 1;

    if (BOSS_VOLLEY_INTENT_RE.test(tag)) {
        // 弹幕：Boss 前方 3 个 4×4 对齐目标格横排 + 1px 同相闪烁框
        const cell = 4;
        const gap = 2;
        const rowY = Math.round(by + h + 4);
        const startX = Math.round(cx - (cell * 3 + gap * 2) / 2);
        for (let i = 0; i < 3; i++) {
            g.fillRect(startX + i * (cell + gap), rowY, cell, cell);
        }
        if (flash && !low) {
            g.strokeRect(startX - 1, rowY - 1, cell * 3 + gap * 2 + 2, cell + 2);
        }
    } else if (BOSS_GRAVITY_INTENT_RE.test(tag)) {
        // 召唤/牽引/吞噬：目标区域向心（pull/devour）或离心（summon） 8 箭头折线
        const inward = /pull|devour|maw/.test(tag);
        const ax = Math.round(cx);
        const ay = Math.round(by + h + 12);
        const radius = low ? 7 : 9;
        const arms = low ? 4 : 8;
        const tip = inward ? 4 : 5;
        for (let i = 0; i < arms; i++) {
            const a = (i * Math.PI * 2) / arms + (inward ? 0 : Math.PI / 8);
            const ox = Math.round(ax + Math.cos(a) * radius);
            const oy = Math.round(ay + Math.sin(a) * radius);
            const tx = Math.round(ax + Math.cos(a) * (radius - tip));
            const ty = Math.round(ay + Math.sin(a) * (radius - tip));
            pxLine(g, ox, oy, tx, ty, color, 1);
            const nx = Math.round(Math.cos(a + Math.PI / 2) * 2);
            const ny = Math.round(Math.sin(a + Math.PI / 2) * 2);
            pxLine(g, tx, ty, tx + nx, ty + ny, color, 1);
            pxLine(g, tx, ty, tx - nx, ty - ny, color, 1);
        }
    } else if (BOSS_AURA_INTENT_RE.test(tag)) {
        // 增益/治疗/编织/环绕：同心双环 r=8 / 14 点划（按体型缩放适配）
        const span = Math.max(w, h);
        const r1 = Math.max(6, Math.round(span * 0.17));
        const r2 = Math.round(r1 * 1.75);
        const ay = Math.round(by + h * 0.5);
        const rings = [[r1, low ? 6 : 10], [r2, low ? 8 : 14]];
        for (const [r, dots] of rings) {
            for (let i = 0; i < dots; i++) {
                const a = (i * Math.PI * 2) / dots + tick * 0.002;
                g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(ay + Math.sin(a) * r), 1, 1);
            }
        }
    }

    // severity 4 额外：目标区四角 2×2 危险钉（形状上多一层“四个尖”）
    if (severity >= 4) {
        g.fillStyle = BOSS_INTENT_DANGER;
        const ry = Math.round(by + h + 4);
        g.fillRect(Math.round(bx) - 1, ry, 2, 2);
        g.fillRect(Math.round(bx + w) - 1, ry, 2, 2);
    }
    g.restore();
}

/**
 * 头顶意图面板：直角暗黑炼金铜板（fillRect + strokeRect + 四角 2×2 铆钉），零圆角。
 * 可数节拍段数严格等于真 severity（1..4）；severity 4 / 吞噬额外 2px 危险条 + 8px 警告三角。
 */
function drawBossIntentPlate(g, intent, bx, by, w, h, tick, low, severity, color, label) {
    const text = String(label || '');
    const cx = bx + w * 0.5;
    let textW = 0;
    g.save();
    if (typeof g.measureText === 'function') {
        g.font = 'bold 9px sans-serif';
        textW = Number(g.measureText(text).width) || 0;
    }
    const plateW = Math.round(Math.max(w + 12, Math.min(w + 34, textW + 20)));
    const plateH = BOSS_INTENT_PANEL_H;
    const plateX = Math.round(cx - plateW * 0.5);
    const plateY = Math.round(by - BOSS_INTENT_PANEL_Y_OFFSET - plateH * 0.5);

    // 面板本体：直角铜板（无圆角）
    g.fillStyle = 'rgba(9, 13, 22, 0.92)';
    g.fillRect(plateX, plateY, plateW, plateH);
    g.strokeStyle = RAMPS.brass[3];
    g.lineWidth = 1;
    g.strokeRect(plateX + 0.5, plateY + 0.5, plateW - 1, plateH - 1);
    g.strokeStyle = color;
    g.strokeRect(plateX + 2.5, plateY + 2.5, plateW - 5, plateH - 5);

    // 四角 2×2 黄铜铆钉
    g.fillStyle = BOSS_INTENT_RIVET;
    const rivets = [
        [plateX + 1, plateY + 1],
        [plateX + plateW - 3, plateY + 1],
        [plateX + 1, plateY + plateH - 3],
        [plateX + plateW - 3, plateY + plateH - 3],
    ];
    for (const [rx, ry] of rivets) g.fillRect(rx, ry, 2, 2);

    // 底边中心 3px 铜舌：只指向头顶空隙，不覆盖本体破绽裂纹
    g.fillStyle = color;
    g.fillRect(Math.round(cx) - 1, plateY + plateH, 2, 3);

    // 招式名
    if (text && typeof g.fillText === 'function') {
        g.font = 'bold 9px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = severity >= 4 ? '#fecaca' : '#f5e9c8';
        g.fillText(text, cx, plateY + 10, plateW - 8);
    }

    // severity 可数节拍：4 槽中严格点亮 severity 段（2px 矮刻而不与环形粒子混淆）
    const segGap = 2;
    const segW = Math.max(3, Math.round((plateW - 12 - segGap * 3) / 4));
    const segY = Math.round(plateY + plateH - 11);
    for (let i = 0; i < 4; i++) {
        g.fillStyle = i < severity ? color : RAMPS.slate[3];
        g.fillRect(plateX + 6 + i * (segW + segGap), segY, segW, 2);
    }

    // severity 4 / 吞噬：底边 2px 危险条 + 8px 警告三角
    const danger = severity >= 4 || isBossDevourIntent(intent);
    if (danger) {
        g.fillStyle = BOSS_INTENT_DANGER;
        g.fillRect(plateX, plateY + plateH - 2, plateW, 2);
        const tx = plateX + plateW - 11;
        const ty = plateY + 4;
        g.beginPath();
        g.moveTo(tx + 4, ty);
        g.lineTo(tx + 8, ty + 8);
        g.lineTo(tx, ty + 8);
        g.closePath();
        g.fillStyle = BOSS_INTENT_DANGER;
        g.fill();
    }
    g.restore();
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
        const intent = enemy.telegraphIntent || {};
        const sev = bossIntentSeverity(intent);
        const progress = bossTelegraphProgress(enemy);
        // 1) 空间地面/区域预警（形状编码：横排目标格 / 向心离心箭头 / 同心双环）
        drawBossGroundTelegraph(ctx, intent, bx, by, w, h, tick, low, sev, telCol, progress);
        // 2) 直角暗黑炼金铜板意图面板（零圆角 + 抬升避让破绽裂纹 + 可数 severity 节拍）
        drawBossIntentPlate(ctx, intent, bx, by, w, h, tick, low, sev, telCol, intentLabel);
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
