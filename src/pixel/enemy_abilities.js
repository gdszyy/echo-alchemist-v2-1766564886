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
    // @section:affix_parts - 词缀装配与受击标记
    if (aff.includes('deflectShell')) {
        for (let i = 0; i < 3; i++) {
            const a = (((Math.floor(tick / 95) % 12) + i * 4) * Math.PI) / 6;
            line(
                0.5 + 0.43 * Math.cos(a),
                0.5 + 0.39 * Math.sin(a),
                0.5 + 0.43 * Math.cos(a + 0.5),
                0.5 + 0.39 * Math.sin(a + 0.5),
                RAMPS.cyan[4]
            );
        }
    }
    if (aff.includes('energyArmor')) bars(0.36, 0.25, 4, e.energyArmorShield > 0 ? 4 : 0, 'volt');
    if (aff.includes('overloadReactor')) {
        const step=Math.max(1,e.maxHp*(CONFIG.balance.affixes.overloadStepPct||.2));
        const lit=Math.min(3,Math.floor((e._overloadDamageThisTurn||0)/step));
        bars(.29,.32,3,lit,'fire');
        if(lit<3 && e._overloadDamageThisTurn%step>step*.5)dot(.29+lit*.08,.32,RAMPS.fire[3]);
    }
    if (aff.includes('lowDamageImmune')) for (const a of [0.14, 0.72]) line(a, 0.62, a + 0.12, 0.61, RAMPS.slate[6]);
    if (aff.includes('siegeBreaker')) for (const a of [0.21, 0.75]) line(a, 0.8, a + 0.03, 0.95, RAMPS.brass[5]);
    if (aff.includes('armorSpore')) for (const a of [0.22, 0.72]) dot(a, 0.31, RAMPS.venom[4], 2);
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
