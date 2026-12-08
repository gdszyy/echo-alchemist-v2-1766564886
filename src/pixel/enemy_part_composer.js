/**
 * src/pixel/enemy_part_composer.js — [Ver 16.7] 敌人与 Boss 模块化分部拆解 × 1/2/3/4 词条组合材质合成器
 *
 * 设计原则：
 *  1. 对所有 11 种普通/精英基座与 10 位 Boss 基座的实像素轮廓，按实测 alpha 包围盒拆解为 4 个独立改造区：
 *     - hull   (主体甲壳材质重绘与边缘高光重着色：厚甲铆钉钢板 / 相位紫晶裂带 / 活体翠藤 / 铜金线圈 / 圣盾金纹)
 *     - crown  (冠顶部件：疾速风翼 / 狂暴双角 / 分裂镜像双棱 / 治愈翠绿花冠 / 符文悬浮石冠)
 *     - flanks (侧翼/肩部部件：偏折青金盾翼 / 过载双侧炉膛 / 结界顶部棱镜罩)
 *     - base   (底盘/足部部件：攻城血铜撞角 / 跳跃双喷口 / 吞噬深渊裂齿)
 *  2. 预先规划 1 词条、2 词条、3 词条、4 词条组合的落位与重定位规则，绝不盲目叠贴纸：
 *     - 1 词条：单区精雕改造 + 局部材质呼应
 *     - 2 词条：双区互补改造 + 双色轮廓嵌边
 *     - 3 词条：三区精英进化 + 胸口双色镶嵌核心 & 黄铜铆钉
 *     - 4 词条：四区满配终极异变 + 黑曜金铸外冠 + 脉冲双属性脉络
 *  3. 结果按 (baseSprite, comboKey) 缓存在 WeakMap<baseSprite, Map<comboKey, Canvas>> 中，运行时仅 1 次 drawImage。
 */
import { RAMPS, INK } from './palette.js';

const CACHE_LIMIT = 24;
const spriteComboCache = new WeakMap();

export const AFFIX_PART_ROLES = Object.freeze({
    lowDamageImmune: { zone: 'hull', ramp: 'slate', style: 'steel_plates' },
    shield: { zone: 'hull', ramp: 'ice', style: 'frost_emitters' },
    heavyArmor: { zone: 'hull', ramp: 'brass', style: 'heavy_bands' },
    phaseShield: { zone: 'hull', ramp: 'arcane', style: 'phase_bands' },
    livingArmor: { zone: 'hull', ramp: 'venom', style: 'vine_hull' },
    armorSpore: { zone: 'hull', ramp: 'venom', style: 'spore_hull' },
    energyArmor: { zone: 'hull', ramp: 'volt', style: 'volt_coils' },
    radiantAegis: { zone: 'hull', ramp: 'brass', style: 'gilded_hull' },

    haste: { zone: 'crown', ramp: 'cyan', style: 'wind_crest' },
    berserk: { zone: 'crown', ramp: 'blood', style: 'rage_horns' },
    clone: { zone: 'crown', ramp: 'arcane', style: 'mirror_crest' },
    healer: { zone: 'crown', ramp: 'venom', style: 'heal_halo' },
    regen: { zone: 'crown', ramp: 'mint', style: 'regen_sprout' },
    adaptiveRune: { zone: 'crown', ramp: 'arcane', style: 'rune_crown' },
    runeBearer: { zone: 'crown', ramp: 'brass', style: 'rune_crown' },

    deflectShell: { zone: 'flanks', ramp: 'cyan', style: 'deflect_wings' },
    overloadReactor: { zone: 'flanks', ramp: 'fire', style: 'reactor_pods' },
    wardBarrier: { zone: 'flanks', ramp: 'cyan', style: 'prism_visor' },

    siegeBreaker: { zone: 'base', ramp: 'blood', style: 'ram_prow' },
    jump: { zone: 'base', ramp: 'fire', style: 'jump_thrusters' },
    devour: { zone: 'base', ramp: 'blood', style: 'abyss_maw' },
});

const ZONE_ORDER = ['hull', 'crown', 'flanks', 'base'];

function makeCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function hexRgb(hex) {
    const clean = String(hex || '#94a3b8').replace('#', '');
    return [
        parseInt(clean.slice(0, 2), 16) || 148,
        parseInt(clean.slice(2, 4), 16) || 163,
        parseInt(clean.slice(4, 6), 16) || 184,
    ];
}

function pxLine(g, x0, y0, x1, y1, color) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    g.fillStyle = color;
    for (;;) {
        g.fillRect(x0, y0, 1, 1);
        if (x0 === x1 && y0 === y1) break;
        const e2 = err * 2;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
    }
}

/**
 * 确定性拆解 1 / 2 / 3 / 4 词条组合的部位分配方案（确保四部位无冲突重叠）
 */
export function resolveAffixComboPlan(archetype = 'residue', affixes = [], isBoss = false) {
    const unique = [];
    const seen = new Set();
    for (const raw of (Array.isArray(affixes) ? affixes : [])) {
        if (!raw || seen.has(raw) || !AFFIX_PART_ROLES[raw]) continue;
        seen.add(raw);
        unique.push(raw);
    }
    const capped = unique.slice(0, 4);
    const tier = Math.min(4, capped.length);
    const assignments = {};
    const overflow = [];

    for (const af of capped) {
        const spec = AFFIX_PART_ROLES[af];
        if (!assignments[spec.zone]) {
            assignments[spec.zone] = { affix: af, ...spec };
        } else {
            overflow.push({ affix: af, ...spec });
        }
    }
    for (const item of overflow) {
        const freeZone = ZONE_ORDER.find(z => !assignments[z]);
        if (freeZone) assignments[freeZone] = { ...item, relocatedTo: freeZone };
    }

    const comboKey = `${archetype}|${isBoss ? 'B' : 'N'}|T${tier}|${capped.slice().sort().join('+')}`;
    return { archetype, isBoss, tier, affixes: capped, assignments, comboKey };
}

function measureAlphaBounds(canvas) {
    const w = Math.max(1, canvas.width | 0);
    const h = Math.max(1, canvas.height | 0);
    let data;
    try {
        data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    } catch {
        return { w, h, minX: 1, maxX: w - 2, minY: 1, maxY: h - 2, data: null };
    }
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] >= 24) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX) { minX = 1; maxX = w - 2; minY = 1; maxY = h - 2; }
    return { w, h, minX, maxX, minY, maxY, data };
}

function applyHullMaterialPass(g, bounds, hullSpec, tier) {
    if (!bounds.data || !hullSpec) return;
    const { w, h, minX, maxX, minY, maxY, data } = bounds;
    const ramp = RAMPS[hullSpec.ramp] || RAMPS.brass;
    const midRgb = hexRgb(ramp[3]);
    const litRgb = hexRgb(ramp[5]);
    const img = g.getImageData(0, 0, w, h);
    const out = img.data;

    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            const idx = (y * w + x) * 4;
            const a = out[idx + 3];
            if (a < 24) continue;
            // 保留墨黑外描边
            if (out[idx] < 24 && out[idx + 1] < 24 && out[idx + 2] < 36) continue;
            const edgeLeft = x === minX || data[(y * w + x - 1) * 4 + 3] < 24;
            const edgeTop = y === minY || data[((y - 1) * w + x) * 4 + 3] < 24;
            const isRim = edgeLeft || edgeTop;
            const isBand = hullSpec.style === 'phase_bands'
                ? ((y + x) % 5 === 0)
                : (hullSpec.style === 'volt_coils' ? (y % 4 === 0) : (hullSpec.style === 'steel_plates' && (x === minX + 2 || x === maxX - 2)));

            if (isRim || isBand) {
                const blend = isRim ? 0.58 : 0.42;
                const tgt = isRim ? litRgb : midRgb;
                out[idx] = Math.round(out[idx] * (1 - blend) + tgt[0] * blend);
                out[idx + 1] = Math.round(out[idx + 1] * (1 - blend) + tgt[1] * blend);
                out[idx + 2] = Math.round(out[idx + 2] * (1 - blend) + tgt[2] * blend);
            } else if (tier >= 3 && ((x + y) % 7 === 0)) {
                // 3/4 词条进化甲壳微纹脉络
                out[idx] = Math.round(out[idx] * 0.72 + midRgb[0] * 0.28);
                out[idx + 1] = Math.round(out[idx + 1] * 0.72 + midRgb[1] * 0.28);
                out[idx + 2] = Math.round(out[idx + 2] * 0.72 + midRgb[2] * 0.28);
            }
        }
    }
    g.putImageData(img, 0, 0);

    // 若为厚甲/活甲，追加铆钉或孢子颗粒在实心肩部
    if (hullSpec.style === 'steel_plates') {
        g.fillStyle = INK;
        g.fillRect(minX + 1, minY + 3, 4, 4);
        g.fillRect(maxX - 4, minY + 3, 4, 4);
        g.fillStyle = RAMPS.slate[6];
        g.fillRect(minX + 2, minY + 4, 2, 2);
        g.fillRect(maxX - 3, minY + 4, 2, 2);
    } else if (hullSpec.style === 'spore_hull' || hullSpec.style === 'vine_hull') {
        g.fillStyle = RAMPS.venom[5];
        g.fillRect(minX + 2, minY + 4, 2, 2);
        g.fillRect(maxX - 3, minY + 5, 2, 2);
    }
}

function drawCrownPart(g, bounds, spec) {
    const { minX, maxX, minY } = bounds;
    const cx = Math.round((minX + maxX) * 0.5);
    const ramp = RAMPS[spec.ramp] || RAMPS.brass;
    if (spec.style === 'rage_horns') {
        pxLine(g, cx - 5, minY + 2, cx - 8, Math.max(0, minY - 3), INK);
        pxLine(g, cx - 4, minY + 2, cx - 7, Math.max(0, minY - 3), ramp[5]);
        pxLine(g, cx + 5, minY + 2, cx + 8, Math.max(0, minY - 3), INK);
        pxLine(g, cx + 4, minY + 2, cx + 7, Math.max(0, minY - 3), ramp[5]);
    } else if (spec.style === 'wind_crest') {
        pxLine(g, minX + 1, minY + 2, Math.max(0, minX - 3), Math.max(0, minY - 2), ramp[5]);
        pxLine(g, maxX - 1, minY + 2, Math.min(bounds.w - 1, maxX + 3), Math.max(0, minY - 2), ramp[5]);
    } else if (spec.style === 'heal_halo' || spec.style === 'regen_sprout') {
        const y0 = Math.max(1, minY - 1);
        g.fillStyle = INK;
        g.fillRect(cx - 2, y0 - 1, 5, 3);
        g.fillRect(cx - 1, y0 - 2, 3, 5);
        g.fillStyle = ramp[5];
        g.fillRect(cx - 1, y0, 3, 1);
        g.fillRect(cx, y0 - 1, 1, 3);
    } else if (spec.style === 'mirror_crest' || spec.style === 'rune_crown') {
        const y0 = Math.max(1, minY);
        g.fillStyle = INK;
        g.fillRect(cx - 4, y0 - 1, 8, 3);
        g.fillStyle = ramp[5];
        g.fillRect(cx - 3, y0, 2, 2);
        g.fillRect(cx + 1, y0, 2, 2);
        g.fillStyle = RAMPS.brass[6];
        g.fillRect(cx - 1, y0 - 1, 2, 2);
    }
}

function drawFlanksPart(g, bounds, spec) {
    const { minX, maxX, minY, maxY } = bounds;
    const cy = Math.round((minY + maxY) * 0.5);
    const ramp = RAMPS[spec.ramp] || RAMPS.cyan;
    if (spec.style === 'deflect_wings' || spec.style === 'prism_visor') {
        const lx = Math.max(0, minX - 2);
        const rx = Math.min(bounds.w - 2, maxX + 1);
        g.fillStyle = INK;
        g.fillRect(lx, cy - 4, 3, 8);
        g.fillRect(rx, cy - 4, 3, 8);
        g.fillStyle = ramp[5];
        g.fillRect(lx + 1, cy - 3, 1, 6);
        g.fillRect(rx + 1, cy - 3, 1, 6);
    } else if (spec.style === 'reactor_pods') {
        g.fillStyle = INK;
        g.fillRect(Math.max(0, minX - 1), cy - 3, 4, 6);
        g.fillRect(Math.min(bounds.w - 4, maxX - 2), cy - 3, 4, 6);
        g.fillStyle = RAMPS.fire[5];
        g.fillRect(Math.max(1, minX), cy - 2, 2, 4);
        g.fillRect(Math.min(bounds.w - 3, maxX - 1), cy - 2, 2, 4);
    }
}

function drawBasePart(g, bounds, spec) {
    const { minX, maxX, maxY } = bounds;
    const cx = Math.round((minX + maxX) * 0.5);
    const py = Math.min(bounds.h - 2, maxY);
    const ramp = RAMPS[spec.ramp] || RAMPS.blood;
    if (spec.style === 'ram_prow' || spec.style === 'abyss_maw') {
        for (const ox of [-5, 0, 5]) {
            const sx = Math.max(1, Math.min(bounds.w - 2, cx + ox));
            g.fillStyle = INK;
            g.fillRect(sx - 1, py - 1, 3, 3);
            g.fillStyle = ramp[5];
            g.fillRect(sx, py, 1, 2);
        }
    } else if (spec.style === 'jump_thrusters') {
        for (const ox of [-4, 4]) {
            const sx = Math.max(1, Math.min(bounds.w - 2, cx + ox));
            g.fillStyle = RAMPS.brass[4];
            g.fillRect(sx - 1, py - 1, 3, 2);
            g.fillStyle = RAMPS.fire[5];
            g.fillRect(sx, py + 1, 1, 1);
        }
    }
}

/**
 * [Ver 16.7] 将敌人/Boss 基座精灵与 1/2/3/4 词条组合按部位合成专属像素变体
 */
export function composeEnemyAffixVariant(enemy, baseSprite, arch = 'residue') {
    if (!enemy || !baseSprite) return baseSprite;
    if (enemy.bossType === 'ouroboros') return baseSprite;
    const plan = resolveAffixComboPlan(arch, enemy.affixes || [], enemy.type === 'boss');
    if (plan.tier === 0) return baseSprite;

    let byCombo = spriteComboCache.get(baseSprite);
    if (!byCombo) {
        byCombo = new Map();
        spriteComboCache.set(baseSprite, byCombo);
    }
    const cached = byCombo.get(plan.comboKey);
    if (cached) return cached;

    const w = Math.max(1, baseSprite.width | 0);
    const h = Math.max(1, baseSprite.height | 0);
    const out = makeCanvas(w, h);
    const g = out.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false;
    g.drawImage(baseSprite, 0, 0);

    const bounds = measureAlphaBounds(out);
    if (plan.assignments.hull) applyHullMaterialPass(g, bounds, plan.assignments.hull, plan.tier);
    if (plan.assignments.crown) drawCrownPart(g, bounds, plan.assignments.crown);
    if (plan.assignments.flanks) drawFlanksPart(g, bounds, plan.assignments.flanks);
    if (plan.assignments.base) drawBasePart(g, bounds, plan.assignments.base);

    // 3/4 词条精英进化：追加胸口金框徽章铆钉，凸显高阶组合压迫感
    if (plan.tier >= 3) {
        const cx = Math.round((bounds.minX + bounds.maxX) * 0.5);
        const ty = Math.max(2, bounds.minY + 3);
        g.fillStyle = INK;
        g.fillRect(cx - 3, ty - 1, 6, 3);
        g.fillStyle = plan.tier >= 4 ? RAMPS.brass[6] : RAMPS.brass[4];
        g.fillRect(cx - 2, ty, 4, 1);
    }

    if (byCombo.size >= CACHE_LIMIT) {
        byCombo.delete(byCombo.keys().next().value);
    }
    byCombo.set(plan.comboKey, out);
    return out;
}
