import { CONFIG } from '../config.js';
import { readEnemyRelicCarrier } from '../loot_system.js';
import { RAMPS, INK } from './palette.js';
import { getIcon, AFFIX_STYLE, ATTRIBUTE_STYLE } from './icons.js';
import { drawEnemyRelic } from './enemy_relic.js';

function pixelLine(g, x1, y1, x2, y2, color) {
    let x = Math.round(x1),
        y = Math.round(y1);
    const endX = Math.round(x2),
        endY = Math.round(y2);
    const dx = Math.abs(endX - x),
        dy = -Math.abs(endY - y),
        sx = x < endX ? 1 : -1,
        sy = y < endY ? 1 : -1;
    let err = dx + dy;
    g.fillStyle = color;
    for (;;) {
        g.fillRect(x, y, 1, 1);
        if (x === endX && y === endY) break;
        const e = 2 * err;
        if (e >= dy) {
            err += dy;
            x += sx;
        }
        if (e <= dx) {
            err += dx;
            y += sy;
        }
    }
}

const SLOT_STYLE = {
    aegis: ['shield', 'ice'],
    graft: ['cross', 'mint'],
    brood: ['clone', 'arcane'],
    stride: ['speed', 'volt'],
    maw: ['maw', 'blood'],
    surge: ['bolt', 'arcane'],
};
const WEAK_POINTS = {
    ignis: [0.47, 0.49],
    glacies: [0.51, 0.64],
    mikro: [0.49, 0.46],
    devourer: [0.52, 0.49],
    viridis: [0.5, 0.53],
    tesla: [0.5, 0.48],
    chimera: [0.5, 0.49],
    ouroboros: [0.5, 0.1],
    custos: [0.5, 0.50],
    arche: [0.5, 0.48],
};

function attachmentSlots(g, e, cx, cy, radius) {
    const slots = e._getOuroborosAttachments?.() || [];
    const active = e.rotationIndex || 0;
    for (const [i, slot] of slots.entries()) {
        const a = (e.gapAngle || 0) + ((i - active) * Math.PI * 2) / slots.length;
        const x = Math.round(cx + Math.cos(a) * radius),
            y = Math.round(cy + Math.sin(a) * radius);
        const [shape, ramp] = SLOT_STYLE[slot.id] || ['hex', 'brass'];
        const off = e.ouroborosOrbitStates?.[i]?.disabledTurns > 0;
        g.fillStyle = i === active && !off ? RAMPS.brass[5] : RAMPS.stone[1];
        g.fillRect(x - 4, y - 4, 9, 9);
        g.drawImage(getIcon(shape, off ? 'slate' : ramp, { dim: off }), x - 4, y - 4);
        if (off) pixelLine(g, x - 3, y + 3, x + 3, y - 3, RAMPS.stone[4]);
    }
}

// @perf-impact: equipment, six live orbit slots, and timed effects are drawn in art pixels without new simulation objects.
export function drawEquipment(g, e, x, y, w, h, tick, quality, scale, body, transform) {
    const aff = e.affixes || [];
    const cx = x + (w >> 1),
        cy = y + (h >> 1),
        phase = Math.floor(tick / 155) & 3;
    const line = (a, b, c, d, color) => pixelLine(g, x + w * a, y + h * b, x + w * c, y + h * d, color);
    const dot = (a, b, color, size = 1) => {
        g.fillStyle = color;
        g.fillRect(Math.round(x + w * a), Math.round(y + h * b), size, size);
    };
    const bars = (a, b, count, lit, ramp) => {
        for (let i = 0; i < count; i++) dot(a + i * 0.08, b, RAMPS[ramp][i < lit ? 4 : 1], 2);
    };
    // @section:defense_sockets - 盾层与活甲完整度
    // The top is open: a projectile arriving from above bypasses the normal shield.
    if (e.shieldCharges > 0) {
        const double = aff.includes('phaseShield'),
            off = double && e.phaseShieldDisabledThisTurn;
        const c = off ? RAMPS.slate : double ? RAMPS.arcane : RAMPS.ice;
        for (const sign of [-1, 1]) {
            const a = sign === -1 ? 0.06 : 0.94,
                b = sign === -1 ? 0.17 : 0.83;
            line(a, 0.48, a, 0.69, c[off ? 2 : 3]);
            line(a, 0.69, b, 0.84, c[off ? 3 : 4]);
            if (!off) line(b, 0.84, 0.5 + sign * 0.12, 0.87, c[2]);
            if (double && !off) line(a - sign * 0.06, 0.66, b - sign * 0.06, 0.8, c[4]);
        }
    }
    if (e.wardBarrier > 0) {
        line(0.2, 0.09, 0.79, 0.09, RAMPS.cyan[3]);
        line(0.21, 0.1, 0.33, 0.1, RAMPS.cyan[5]);
    }
    // Persistent bark and the complete translucent aegis now follow the actual body alpha in enemy_materials.
    // @section:affix_parts - 词缀装配与受击标记（高辨识度像素象征部件）
    if (aff.includes('healer') || aff.includes('regen')) {
        // 治愈/再生：飘浮翠绿十字徽 + 上升生机微粒
        const hy = Math.round(y - 3 + Math.sin(tick * 0.005) * 1.5);
        const hx = Math.round(x + w * 0.16);
        g.fillStyle = INK;
        g.fillRect(hx - 2, hy - 1, 7, 3);
        g.fillRect(hx, hy - 3, 3, 7);
        g.fillStyle = RAMPS.venom[5];
        g.fillRect(hx - 1, hy, 5, 1);
        g.fillRect(hx + 1, hy - 2, 1, 5);
    }
    if (aff.includes('haste')) {
        // 疾速：左右金色-青色风翼双折线
        const wy = Math.round(cy - 1 + (phase % 2 ? -1 : 0));
        pixelLine(g, x - 3, wy - 2, x + 2, wy, RAMPS.cyan[5]);
        pixelLine(g, x - 2, wy + 2, x + 2, wy, RAMPS.brass[5]);
        pixelLine(g, x + w + 2, wy - 2, x + w - 3, wy, RAMPS.cyan[5]);
        pixelLine(g, x + w + 1, wy + 2, x + w - 3, wy, RAMPS.brass[5]);
    }
    if (aff.includes('berserk')) {
        // 狂暴：低血加速脉动的赤红双角火气
        const rage = e.hp < e.maxHp * 0.5;
        const rCol = rage ? RAMPS.blood[5] : RAMPS.blood[3];
        const lift = (Math.floor(tick / (rage ? 90 : 180)) & 1) ? 1 : 0;
        pixelLine(g, x + w * 0.24, y + 3, x + w * 0.14, y - 4 - lift, rCol);
        pixelLine(g, x + w * 0.76, y + 3, x + w * 0.86, y - 4 - lift, rCol);
    }
    if (aff.includes('deflectShell')) {
        for (let i = 0; i < 3; i++) {
            const a = (((Math.floor(tick / 85) % 12) + i * 4) * Math.PI) / 6;
            pixelLine(
                g,
                cx + w * 0.48 * Math.cos(a),
                cy + h * 0.44 * Math.sin(a),
                cx + w * 0.48 * Math.cos(a + 0.65),
                cy + h * 0.44 * Math.sin(a + 0.65),
                i === 0 ? RAMPS.brass[5] : RAMPS.cyan[5]
            );
        }
    }
    if (aff.includes('energyArmor')) bars(0.34, 0.23, 4, e.energyArmorShield > 0 ? 4 : 0, 'volt');
    if (aff.includes('overloadReactor')) {
        const step = Math.max(1, e.maxHp * (CONFIG.balance.affixes.overloadStepPct || 0.2));
        const lit = Math.min(3, Math.floor((e._overloadDamageThisTurn || 0) / step));
        bars(0.28, 0.30, 3, lit, 'fire');
        if (lit >= 2) {
            // 蓄能临界预警红环
            g.strokeStyle = (Math.floor(tick / 100) & 1) ? RAMPS.fire[6] : RAMPS.blood[4];
            g.lineWidth = 1;
            g.strokeRect(Math.round(x + w * 0.23), Math.round(y + h * 0.25), Math.round(w * 0.46), 6);
        } else if (lit < 3 && (e._overloadDamageThisTurn || 0) % step > step * 0.5) {
            dot(0.28 + lit * 0.08, 0.30, RAMPS.fire[3], 2);
        }
    }
    if (aff.includes('lowDamageImmune')) {
        // 厚甲减免：左右双肩铆钉厚钢盾牌块（一望即知硬甲抵挡低伤）
        for (const sx of [Math.round(x + 1), Math.round(x + w - 6)]) {
            const sy = Math.round(y + h * 0.46);
            g.fillStyle = INK;
            g.fillRect(sx - 1, sy - 1, 7, 7);
            g.fillStyle = RAMPS.slate[4];
            g.fillRect(sx, sy, 5, 5);
            g.fillStyle = RAMPS.slate[6];
            g.fillRect(sx, sy, 5, 1);
            g.fillRect(sx, sy + 1, 1, 3);
        }
    }
    if (aff.includes('siegeBreaker')) {
        // 攻城重锤：底部锋利铜红尖刺撞角
        for (const ax of [0.22, 0.5, 0.78]) {
            const px = Math.round(x + w * ax);
            const py = Math.round(y + h - 2);
            pixelLine(g, px - 2, py, px, py + 4, RAMPS.blood[5]);
            pixelLine(g, px + 2, py, px, py + 4, RAMPS.brass[5]);
        }
    }
    if (aff.includes('armorSpore')) {
        // 毒孢囊：肩部脉动翠绿孢子囊
        const pod = 2 + (phase & 1);
        for (const ax of [0.20, 0.76]) {
            g.fillStyle = INK;
            g.fillRect(Math.round(x + w * ax) - 1, Math.round(y + h * 0.28) - 1, pod + 2, pod + 2);
            g.fillStyle = RAMPS.venom[5];
            g.fillRect(Math.round(x + w * ax), Math.round(y + h * 0.28), pod, pod);
        }
    }
    if (aff.includes('clone')) {
        // 分裂词条：本体右侧淡紫残影轮廓提示
        g.fillStyle = 'rgba(192, 132, 252, 0.28)';
        g.fillRect(Math.round(x + w + 1), Math.round(y + h * 0.25), 3, Math.round(h * 0.5));
    }
    if (aff.includes('devour')) {
        // 吞噬词条：胸口脉动暗红裂口核心
        const open = (phase & 1) ? 2 : 1;
        g.fillStyle = RAMPS.blood[4];
        g.fillRect(Math.round(cx - 3), Math.round(cy - open), 6, open * 2);
    }
    if (aff.includes('adaptiveRune') || aff.includes('runeBearer')) {
        const ramp = ATTRIBUTE_STYLE[e.adaptiveRuneElement]?.ramp || 'arcane';
        g.drawImage(getIcon('runestone', ramp), Math.round(cx) - 4, y - 2);
        if (e._runeBearerTempAffix && AFFIX_STYLE[e._runeBearerTempAffix]) {
            const glyph = AFFIX_STYLE[e._runeBearerTempAffix];
            g.drawImage(getIcon(glyph.icon, glyph.ramp), Math.round(cx) + 3, y - 3, 6, 6);
        }
    }
    if (readEnemyRelicCarrier(e)) {
        drawEnemyRelic(g, e, x, y, w, h, body, transform);
    }
    if (
        e._armorSporeTrailTimer > 0 &&
        Number.isFinite(e._armorSporeTrailFromX) &&
        Number.isFinite(e._armorSporeTrailFromY)
    ) {
        const dx = (e._armorSporeTrailFromX - e.pos.x) * scale,
            dy = (e._armorSporeTrailFromY - e.pos.y) * scale;
        const remain = e._armorSporeTrailTimer / Math.max(1, e._armorSporeTrailDuration);
        for (let i = 0; i < (quality === 'low' ? 1 : 3); i++) {
            const t = Math.min(1, remain + i * 0.08);
            g.fillStyle = i === 0 ? RAMPS.venom[5] : RAMPS.mint[2];
            g.fillRect(Math.round(cx + dx * t), Math.round(cy + dy * t - 4 * Math.sin(t * Math.PI)), 2, 2);
        }
    }
    if (e._shieldAssimilationTimer > 0) {
        const a = e._shieldAssimilationTimer / Math.max(1, e._shieldAssimilationDuration);
        const dx = e._shieldAssimilationFromX || 0,
            dy = e._shieldAssimilationFromY || 0;
        line(0.5 + dx * a * 0.65, 0.5 + dy * a * 0.65, 0.5 + dx * a * 0.42, 0.5 + dy * a * 0.42, RAMPS.brass[5]);
    }
    // Local movement follows the original moving part; retained on low where it carries a state.
    // @section:body_actions - 基底及首领机构动作
    switch (e.bossType || e.baseArchetype) {
        case 'bastion':
            for (const a of [0.33, 0.66]) dot(a, 0.46, RAMPS.brass[phase === 1 ? 5 : 3]);
            break;
        case 'deflector':
            if (e.wardBarrier > 0) dot(0.32 + phase * 0.1, 0.08, RAMPS.cyan[5], 2);
            break;
        case 'echoSpire':
            dot(0.5, 0.68 - phase * 0.12, RAMPS.arcane[5], 2);
            break;
        case 'maw':
        case 'gravityWell': {
            if(e.baseArchetype==='gravityWell'){
                const radius=Math.min(w,h)*.46;
                for(let i=0;i<(quality==='low'?2:4);i++){
                    const u=(tick/950+i*.37)%1,a=i*1.57+u*.9,near=radius*(1-.5*u);
                    pixelLine(g,cx+Math.cos(a)*near,cy+Math.sin(a)*near,cx+Math.cos(a+.15)*(near-3),cy+Math.sin(a+.15)*(near-3),RAMPS.arcane[3]);
                }
            }
            for (let i = 0; i < 3; i++) {
                const a = phase * 0.22 + i * 2.1,
                    rad = 0.16;
                dot(
                    0.5 + Math.cos(a) * rad,
                    0.5 + Math.sin(a) * rad,
                    e.baseArchetype === 'maw' ? RAMPS.blood[3] : RAMPS.arcane[4]
                );
            }
            break;
        }
        case 'prism':
            line(0.47, 0.3 + phase * 0.11, 0.54, 0.34 + phase * 0.11, RAMPS.ice[5]);
            break;
        case 'hive':
            dot([0.3, 0.7, 0.45, 0.28][phase], [0.22, 0.3, 0.5, 0.75][phase], RAMPS.venom[4], 2);
            break;
        case 'siege':
            for (let i = 0; i < 4; i++) dot(0.13 + i * 0.2 + phase * 0.015, 0.85, RAMPS.slate[5], 2);
            break;
        case 'carrier':
            for (const a of [0.17, 0.83]) dot(a, 0.4 + phase * 0.06, RAMPS.cyan[4]);
            break;
        case 'ignis':
            bars(.36,.60,4,Math.ceil(4*(e.furnacePressure||0)/Math.max(1,e.furnacePressureThreshold||CONFIG.balance.bossConfigs.ignis.furnacePressureThreshold)),'fire');
            line(
                0.36 + phase * 0.04,
                0.68,
                0.38 + phase * 0.04,
                0.51,
                RAMPS.fire[e._furnacePressurePulseTimer > 0 ? 6 : 4]
            );
            break;
        case 'glacies':
            line(0.5, 0.26 + phase * 0.04, 0.54, 0.33 + phase * 0.04, RAMPS.ice[4]);
            break;
        case 'mikro':
            dot([0.36, 0.67, 0.68, 0.27][phase], [0.22, 0.32, 0.66, 0.58][phase], RAMPS.mint[4], 2);
            break;
        case 'devourer': {
            const open = e.devourState === 'DEVOURING' || e._devourerMawPulseTimer > 0;
            const d = open ? 0.11 : e.devourState === 'OPENING' ? 0.075 : 0.028;
            line(0.42, 0.5 - d, 0.58, 0.5 - d, RAMPS.blood[3]);
            line(0.43, 0.5 + d, 0.56, 0.5 + d, RAMPS.blood[4]);
            break;
        }
        case 'viridis':
            for(let i=0;i<Math.ceil(4*(e.viridisSporeBloom||0)/(CONFIG.balance.bossConfigs.viridis.sporeBloomMax||18));i++)
                dot(.32+i*.09,.40+Math.sin(i*2.3)*.08,RAMPS.venom[4],3);
            dot(0.42, 0.71 - phase * 0.09, RAMPS.venom[4], 2);
            break;
        case 'tesla':
            bars(.34,.56,4,Math.ceil(4*(e.teslaFieldPower||0)/Math.max(1,e.teslaFieldPowerMax||CONFIG.balance.bossConfigs.tesla.teslaFieldPowerMax)),'volt');
            line(0.48, 0.34 + phase * 0.09, 0.55, 0.31 + phase * 0.09, RAMPS.volt[e._teslaShockTimer > 0 ? 5 : 4]);
            break;
        case 'chimera':
            for(let i=0;i<Math.min(3,e.chimeraHeatStacks||0);i++)dot(.34-i*.04,.54-i*.09,RAMPS.fire[4],3);
            for(let i=0;i<Math.min(3,e.chimeraFrostStacks||0);i++)dot(.64+i*.04,.54-i*.09,RAMPS.ice[4],3);
            dot(0.5, 0.35 + phase * 0.1, e._chimeraMawPulseTimer > 0 ? RAMPS.fire[5] : RAMPS.arcane[4], 2);
            break;
        case 'ouroboros':
            attachmentSlots(g, e, cx, cy, e.collisionData?.radius * scale || h * 0.4);
            break;
    }
    // @section:boss_intent_body_outline - [Ver 17.0 B2] 本体直角描边 + 可数 severity 角标
    // 形状编码：点亮第 1..severity 个 L 形角标（左上→右上→右下→左下），色弱玩家数角标即可读威胁；
    // 角标只占四角，绝不侵入本体中心破绽裂纹（WEAK_POINTS）。
    if (e.type === 'boss' && e.actionPhase === 'telegraphing') {
        const intent = e.telegraphIntent || {};
        const rawSev = Math.floor(Number(intent.severity));
        const sev = Number.isFinite(rawSev) && rawSev >= 1 ? Math.max(1, Math.min(4, rawSev)) : 1;
        const col = intent.color || RAMPS.brass[4];
        const lit = (Math.floor(tick / 110) & 1) === 0;
        const ox0 = Math.round(x) - 1;
        const oy0 = Math.round(y) - 1;
        const ow = Math.round(w) + 2;
        const oh = Math.round(h) + 2;
        // 1px 直角描边（四边，零圆角）
        g.fillStyle = col;
        g.fillRect(ox0, oy0, ow, 1);
        g.fillRect(ox0, oy0 + oh - 1, ow, 1);
        g.fillRect(ox0, oy0, 1, oh);
        g.fillRect(ox0 + ow - 1, oy0, 1, oh);
        // severity 角标：点亮数量严格等于真 severity（1..4）
        const arm = Math.min(4, Math.max(3, Math.round(Math.min(ow, oh) * 0.28)));
        for (let i = 0; i < sev; i++) {
            const right = i === 1 || i === 2;
            const bottom = i >= 2;
            const hx = right ? ox0 + ow - arm : ox0;
            const hy = bottom ? oy0 + oh - 1 : oy0;
            const vx = right ? ox0 + ow - 1 : ox0;
            const vy = bottom ? oy0 + oh - arm : oy0;
            g.fillStyle = lit && i === sev - 1 ? '#e8cf8e' : col;
            g.fillRect(hx, hy, arm, 1);
            g.fillRect(vx, vy, 1, arm);
        }
        if (sev >= 4) {
            // 必杀级：底边 2px 危险条（与头顶铜板同一危险色）
            g.fillStyle = '#f87171';
            g.fillRect(ox0, oy0 + oh, ow, 2);
        }
    }
    const point = WEAK_POINTS[e.bossType];
    if (!point) return;
    const exposed = e._bossVulnerabilityExposedTurns > 0;
    const ratio = Math.max(
        e._bossVulnerabilityVisualRatio || 0,
        (e._bossVulnerabilityProgress || 0) / Math.max(1, e._bossVulnerabilityThreshold || 1)
    );
    if (exposed || ratio > 0.02 || e._bossVulnerabilityRecoverTimer > 0) {
        const wx = x + w * point[0],
            wy = y + h * point[1],
            r = 2 + Math.round(Math.min(1, ratio) * 3) + (exposed ? 2 : 0);
        const color = exposed ? RAMPS.brass[6] : e._bossVulnerabilityRecoverTimer > 0 ? RAMPS.slate[5] : RAMPS.brass[3];
        for (const sign of [-1, 1]) {
            pixelLine(g, wx + sign * (r + 2), wy - r, wx + sign * r, wy - r, color);
            pixelLine(g, wx + sign * r, wy - r, wx + sign * r, wy - 1, color);
            pixelLine(g, wx + sign * r, wy + 2, wx + sign * r, wy + r, color);
        }
        // 纯视觉破绽属性图标提示（零汉字说明，直接以像素属性徽标指明克制属性）
        const vulnAttrs = typeof e._getBossVulnerabilityProfile === 'function'
            ? (e._getBossVulnerabilityProfile()?.attrs || [])
            : (CONFIG?.balance?.bossConfigs?.[e.bossType]?.vulnerability?.attrs || []);
        const showAttrs = vulnAttrs.filter(a => ATTRIBUTE_STYLE[a]).slice(0, 2);
        showAttrs.forEach((attrKey, idx) => {
            const st = ATTRIBUTE_STYLE[attrKey];
            const iconCanvas = getIcon(st.icon, st.ramp, { dim: !exposed && ratio < 0.15 });
            if (iconCanvas) {
                const ix = Math.round(wx - (showAttrs.length * 8) / 2 + idx * 9);
                const iy = Math.round(wy - r - 9);
                g.drawImage(iconCanvas, ix, iy, 7, 7);
            }
        });
    }
}
