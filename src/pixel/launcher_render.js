/**
 * src/pixel/launcher_render.js — 像素模式的发射器与子弹
 *
 * 炮管按实际发射口的整数像素端点生成。子弹与尾迹共用同一帧的世界到像素变换。
 * 候弹轨、炮膛与符文座共享本帧的旋转中心。
 * @module pixel/launcher_render
 */
import { drawChamber, drawReloadTransfer } from './emplacement_metal.js';
import { paintEmplacement, paintMountedSockets, paintRuneEntry, drawBreechWindowAndLcd } from './emplacement.js';
import { RAMPS, INK } from './palette.js';
import { Raster } from './raster.js';
import { shadeStone, maskFromShapes, rivet } from './materials.js';
import { ATTRIBUTE_STYLE } from './icons.js';
import { getAmmoAppearance } from '../utils/ammo_readability.js';
import { ammoSprite } from './ammo_token.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { EMITTER_PORT_OFFSET_Y } from '../bitmap_icons.js';
import { projectToBuffer } from './blit.js';
// [Ver 17.1] 五阶专精 / 浓缩转化：像素拖尾与弹体半径的单一事实源
import {
    STACKABLE_ATTR_KEYS,
    readAttrLayers,
    getCondensedState,
    getAttrMasteryTier,
    MAX_BULLET_ATTR_LAYERS,
} from '../combat/attribute_scaling.js';

// [Ver 17.2] 50 层上限与 [1,10,20,35,50] 五阶门槛（引擎未升级时用本地同源阀值，避免读成旧 25/50/100）
const ATTR_LAYER_CAP = 50;
const MASTERY_STOPS_172 = Object.freeze([1, 10, 20, 35, 50]);
const STACKABLE_ATTR_LAYERS_CAP = Number(MAX_BULLET_ATTR_LAYERS);

function localMasteryTier(stacks, condensedRank = 0) {
    const n = Math.min(ATTR_LAYER_CAP, Math.max(0, Number(stacks) || 0));
    const rank = Math.max(0, Math.min(4, Math.floor(Number(condensedRank) || 0)));
    let raw = 0;
    for (let i = 0; i < MASTERY_STOPS_172.length; i++) if (n >= MASTERY_STOPS_172[i]) raw = i + 1;
    if (n > 0 || rank > 0) raw = Math.max(1, raw + rank);
    return Math.max(0, Math.min(5, raw));
}

const _cache = new Map();
function cached(key, make) {
    let c = _cache.get(key);
    if (!c) {
        c = make();
        _cache.set(key, c);
        if (_cache.size > 200) _cache.delete(_cache.keys().next().value);
    }
    return c;
}

function octagon(cx, cy, r) {
    const c = Math.round(r * 0.42);
    return [[cx - r + c, cy - r], [cx + r - c, cy - r], [cx + r, cy - r + c], [cx + r, cy + r - c], [cx + r - c, cy + r], [cx - r + c, cy + r], [cx - r, cy + r - c], [cx - r, cy - r + c]];
}

function buildBase(size) {
    const r = new Raster(size, size);
    const c = size >> 1;
    const R = c - 1;
    const mask = maskFromShapes(size, size, [{ poly: octagon(c, c, R) }]);
    shadeStone(r, mask, { ramp: 'slate', base: 3, seed: 41, bevel: 1, cluster: 6 });
    // 黄铜环
    const B = RAMPS.brass;
    const ringR = Math.round(R * 0.62);
    for (let y = -ringR; y <= ringR; y++) {
        for (let x = -ringR; x <= ringR; x++) {
            const d = Math.sqrt(x * x + y * y);
            if (d <= ringR && d > ringR - 2) r.set(c + x, c + y, (x + y) < 0 ? B[5] : B[2]);
            else if (d <= ringR - 2) r.set(c + x, c + y, RAMPS.slate[1]);
        }
    }
    for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2;
        rivet(r, Math.round(c + Math.cos(a) * R * 0.82) - 1, Math.round(c + Math.sin(a) * R * 0.82) - 1);
    }
    r.outline();
    return r.toCanvas();
}

function buildBarrel(mx, my) {
    const len = Math.hypot(mx, my) || 1;
    const size = Math.max(Math.abs(mx), Math.abs(my)) * 2 + 11;
    const r = new Raster(size, size);
    const c = size >> 1;
    const dx = mx / len;
    const dy = my / len;
    const B = RAMPS.brass;
    // 三条平行线组成 3px 宽炮管：上侧亮、中间主色、下侧暗（光从左上）
    const nx = -dy;
    const ny = dx;
    const lit = (nx * -1 + ny * -1) > 0; // 法线朝左上的一侧更亮
    for (let k = -1; k <= 1; k++) {
        const ox = Math.round(nx * k);
        const oy = Math.round(ny * k);
        let col = B[3];
        if (k !== 0) col = ((k === -1) === lit) ? B[2] : B[5];
        r.line(c + ox, c + oy, Math.round(c + dx * len) + ox, Math.round(c + dy * len) + oy, col);
    }
    // 收束线圈、散热铜箍与炮口。沿炮轴取样，朝向变化不会旋转重采样位图。
    for (const t of [0.31, 0.40, 0.49, 0.66, 0.85, 1]) {
        const x = c + Math.round(mx * t), y = c + Math.round(my * t);
        const width = t < 0.5 ? 3 : 2;
        for (let k = -width; k <= width; k++) {
            r.set(x + Math.round(nx * k), y + Math.round(ny * k), k === 0 && t < 1 ? RAMPS.cyan[4] : B[k < 0 ? 5 : 3]);
        }
    }
    r.outline();
    return r.toCanvas();
}

export function ammoRamp(recipe) {
    // [Ver 17.0 B1] scatter rounds keep their elemental colour identity instead of flattening to scatter brass
    const isScatterRound = (recipe && recipe.scatter || 0) > 0 || recipe?.isScatterChild || recipe?._scatterRole;
    if (isScatterRound) {
        const elementRamp = elementalRampName(recipe);
        if (elementRamp) return elementRamp;
    }
    return ATTRIBUTE_STYLE[getAmmoAppearance(recipe).kind]?.ramp || 'slate';
}

/**
 * [Ver 17.0 B1] 元素身份优先的像素色阶（散射暖金只在纯物理散射弹上生效）。
 * 优先级与画布渲染器一致：火 < 冰 < 电 < 风 < 毒（后 push 者胜），激光/飞剑整体改用青阶。
 * @returns {string|null} RAMPS 中已存在的色阶名；无元素身份时返回 null
 */
function elementalRampName(recipe) {
    const cfg = recipe || {};
    const windRank = Number(cfg?._refine?.forms?.wind?.rank) || 0;
    const swordRank = Number(cfg?._refine?.forms?.sword?.rank) || 0;
    let name = null;
    if (cfg.isLaser === true) name = 'cyan';
    if (cfg.type === 'flying_sword' || (cfg.flying_sword || 0) > 0 || swordRank > 0) name = 'cyan';
    if ((cfg.pyro || 0) > 0) name = 'fire';
    if ((cfg.cryo || 0) > 0) name = 'cyan';
    if ((cfg.lightning || 0) > 0) name = 'volt';
    if ((cfg.wind || 0) > 0 || windRank > 0) name = 'mint';
    if ((cfg.venom || 0) > 0) name = 'venom';
    return name;
}

/**
 * 发射器底座 + 炮管（替代 render_combat_launcherEmitterBase）。
 */
export function pxDrawLauncher(ctx, x, y, isCharging, chargeProgress, reloadProgress, rotation, game, fireFx, now) {
    const matrix = ctx.getTransform();
    const p = projectToBuffer(matrix, x, y);
    const size = Math.max(24, Math.round(64 * p.s) | 1);
    const base = cached(`base|${size}`, () => buildBase(size));
    const bx = Math.round(p.x);
    const by = Math.round(p.y);
    const ang = rotation;
    const muzzle = projectToBuffer(matrix, x + Math.cos(ang) * EMITTER_PORT_OFFSET_Y, y + Math.sin(ang) * EMITTER_PORT_OFFSET_Y);
    const mx = Math.round(muzzle.x) - bx, my = Math.round(muzzle.y) - by;
    const barrel = cached(`barrel|${mx}|${my}`, () => buildBarrel(mx, my));
    const curNow = Number.isFinite(now) ? now : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    let cannonRecoil = 0;
    if (game && typeof game === 'object') {
        const prevNow = Number.isFinite(game._cannonRecoilLastNow) ? game._cannonRecoilLastNow : curNow;
        const dt = Math.min(0.05, Math.max(0.001, (curNow - prevNow) / 1000));
        game._cannonRecoilLastNow = curNow;
        let rPos = Number(game._cannonRecoil) || 0;
        let rVel = Number(game._cannonRecoilVel) || 0;
        if (Math.abs(rPos) > 0.01 || Math.abs(rVel) > 0.01) {
            const accel = -220 * rPos - 24 * rVel;
            rVel += accel * dt;
            rPos += rVel * dt;
            if (Math.abs(rPos) < 0.05 && Math.abs(rVel) < 0.25) {
                rPos = 0;
                rVel = 0;
            }
            game._cannonRecoil = rPos;
            game._cannonRecoilVel = rVel;
            cannonRecoil = Math.max(0, rPos);
        } else {
            game._cannonRecoil = 0;
            game._cannonRecoilVel = 0;
        }
    }
    const reloadShake = reloadProgress > 0 ? Math.sin(reloadProgress * Math.PI) * 2 : 0;
    const recoil = Math.round(cannonRecoil + reloadShake);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const head = paintEmplacement(ctx, game, bx, by, now);
    ctx.drawImage(base, bx - (base.width >> 1), by - (base.height >> 1));
    // Six charging points are on the moving bearing. Runes sit on the outer cast rim.
    const lit = isCharging ? Math.round(Math.max(0, Math.min(1, chargeProgress)) * 6) : 0;
    const rr = Math.round(size * 0.42);
    for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * (Math.PI / 3);
        const rx = Math.round(bx + Math.cos(a) * rr);
        const ry = Math.round(by + Math.sin(a) * rr);
        ctx.fillStyle = INK;
        ctx.fillRect(rx - 1, ry - 1, 3, 3);
        ctx.fillStyle = i < lit ? RAMPS.cyan[5] : RAMPS.slate[3];
        ctx.fillRect(rx, ry, 1, 1);
    }
    const dx = Math.round(-Math.cos(ang) * recoil);
    const dy = Math.round(-Math.sin(ang) * recoil);
    // 两侧液压制退活塞（随 cannonRecoil + reloadShake 反向后坐并复位）
    const bLen = Math.hypot(mx, my) || 1;
    const bux = mx / bLen;
    const buy = my / bLen;
    const bnx = -buy;
    const bny = bux;
    const pistonSlide = Math.round(recoil * 0.78);
    const pistonOffset = Math.max(4, Math.round(5 * p.s));
    const pistonLen = Math.max(6, Math.round(bLen * 0.44));
    for (const side of [-1, 1]) {
        const sx0 = Math.round(bx + bnx * side * pistonOffset - bux * pistonSlide * 0.35);
        const sy0 = Math.round(by + bny * side * pistonOffset - buy * pistonSlide * 0.35);
        const sx1 = Math.round(sx0 + bux * (pistonLen - pistonSlide * 0.45));
        const sy1 = Math.round(sy0 + buy * (pistonLen - pistonSlide * 0.45));
        ctx.fillStyle = INK;
        ctx.fillRect(sx0 - 1, sy0 - 1, 3, 3);
        ctx.fillRect(sx1 - 1, sy1 - 1, 3, 3);
        ctx.strokeStyle = RAMPS.brass[recoil > 2 ? 5 : 3];
        ctx.lineWidth = Math.max(1.5, 2 * p.s);
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
    }
    ctx.drawImage(barrel, bx - (barrel.width >> 1) + dx, by - (barrel.height >> 1) + dy);
    // 炮口制退器侧向 ±90° 对称喷气泄压火舌（开火后 ~110ms 内触发，low 档跳过）
    const brakeAge = Number.isFinite(game?._cannonBrakeFlashAt) ? (curNow - game._cannonBrakeFlashAt) : -1;
    if (game?.perfQualityLevel !== 'low' && brakeAge >= 0 && brakeAge <= 110) {
        const t = 1 - brakeAge / 110;
        const brakeX = bx + Math.round(mx * 0.86) + dx;
        const brakeY = by + Math.round(my * 0.86) + dy;
        const ventLen = Math.max(3, Math.round((7 + 5 * t) * p.s));
        for (const side of [-1, 1]) {
            for (let k = 1; k <= ventLen; k++) {
                const vx = Math.round(brakeX + bnx * side * k);
                const vy = Math.round(brakeY + bny * side * k);
                const w = k < ventLen * 0.45 ? 3 : (k < ventLen * 0.8 ? 2 : 1);
                ctx.fillStyle = k < ventLen * 0.35 ? RAMPS.brass[6] : (k < ventLen * 0.7 ? RAMPS.fire[4] : RAMPS.fire[2]);
                ctx.fillRect(vx - (w >> 1), vy - (w >> 1), w, w);
            }
        }
    }
    // [Ver 15.1] 炮管膛壳保留旋转金属机械轮廓；Slot 0 实效弹珠与 7 段 LCD 统一由中央琉璃炮膛视窗清晰放大渲染
    drawChamber(ctx, bx, by, mx, my, null, recoil, isCharging, head.load.burstsLeft, head.cycle);
    paintMountedSockets(ctx, head);
    if (game?._legacyCanvasEmplacement === true && !head.mechSwap?.active) {
        drawReloadTransfer(ctx, head, bx, by, mx, my);
    }
    drawBreechWindowAndLcd(ctx, game, head, bx, by, ang, recoil, now);
    paintRuneEntry(ctx, head);
    // @perf-impact: 最多四次真实发射，每次按炮口方向画有限方簇，退火后即清掉队列项。
    if (fireFx) {
        for (let i = fireFx.length - 1; i >= 0; i--) {
            const fx = fireFx[i];
            const age = now - fx.born;
            if (age >= fx.life) { fireFx.splice(i, 1); continue; }
            if (age < 0) continue;
            const m = projectToBuffer(matrix, x + fx.dir.x * EMITTER_PORT_OFFSET_Y, y + fx.dir.y * EMITTER_PORT_OFFSET_Y);
            const fxX = Math.round(m.x), fxY = Math.round(m.y);
            const d = Math.hypot(m.x - p.x, m.y - p.y) || 1;
            const ux = (m.x - p.x) / d, uy = (m.y - p.y) / d;
            const ramp = RAMPS[fx.pixelRamp] || RAMPS.fire;
            if (age < fx.flashLife) {
                const length = Math.max(2, Math.round((fx.charged ? 14 : 10) * (1 - age / fx.flashLife)));
                for (let k = 0; k < length; k++) {
                    const width = k < length / 2 ? 3 : 1;
                    ctx.fillStyle = k < length / 3 ? ramp.at(-1) : ramp.at(-2);
                    ctx.fillRect(fxX + Math.round(k * ux) - (width >> 1), fxY + Math.round(k * uy) - (width >> 1), width, width);
                }
            } else {
                ctx.fillStyle = ramp[age < fx.life * 0.6 ? 3 : 1];
                ctx.fillRect(fxX, fxY, 1, 1);
            }
        }
    }
    ctx.restore();
}

/** 瞄准轨迹逐段消费碰撞预测器的原始折点。在同一条美术网格线上点出行进方向。 */
export function pxDrawAimPath(ctx, points, main) {
    if (points.length < 2) return;
    const matrix = ctx.getTransform();
    let a = projectToBuffer(matrix, points[0].x, points[0].y);
    ctx.save();
    ctx.resetTransform();
    ctx.fillStyle = main ? RAMPS.slate[7] : RAMPS.brass[4];
    ctx.globalAlpha *= main ? 0.78 : 0.55;
    const gap = main ? 6 : 9;
    for (let i = 1; i < points.length; i++) {
        const b = projectToBuffer(matrix, points[i].x, points[i].y);
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        for (let k = 2; k < d; k += gap) {
            ctx.fillRect(Math.round(a.x + dx * k / d), Math.round(a.y + dy * k / d), 1, 1);
            if (main && k + 1 < d) ctx.fillRect(Math.round(a.x + dx * (k + 1) / d), Math.round(a.y + dy * (k + 1) / d), 1, 1);
        }
        a = b;
    }
    ctx.restore();
}

/**
 * [Ver 17.1] 配方五阶专精（0..5）：九大可堆叠属性取最高阶，含浓缩加持。
 * 只读，零分配以外的副作用；像素拖尾的步数 / 粗度 / 色阶都由它分档。
 */
function masteryTierOfRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return 0;
    // [Ver 17.2] 引擎未升级到 50 层契约前，用本层同源阀值 [1,10,20,35,50]
    const useContract = Number(STACKABLE_ATTR_LAYERS_CAP) === 50;
    let tier = 0;
    for (const key of STACKABLE_ATTR_KEYS) {
        const raw = Math.min(ATTR_LAYER_CAP, readAttrLayers(recipe, key));
        const rank = getCondensedState(recipe, key).rank;
        const t = useContract
            ? getAttrMasteryTier(raw, rank)
            : localMasteryTier(raw, rank);
        if (t > tier) tier = t;
    }
    return Math.max(0, Math.min(5, tier));
}

// @perf-impact: 每弹一张缓存精灵，尾迹按 CONFIG.performance 的美术像素步数封顶。
export function drawPixelTrail(ctx, proj, m, head, ramp, radius, budget, tier = 0) {
    const tierN = Math.max(0, Math.min(5, Math.floor(Number(tier) || 0)));
    let x = Math.round(head.x), y = Math.round(head.y);
    let drawn = 0;
    const remaining = Math.min(3, Math.ceil(proj.piercesLeft || 0) + Math.ceil(proj.bouncesLeft || 0));
    // 从弹心沿真实运动历史向后走，保留拐点；所有采样点共用同一帧矩阵。
    for (let i = proj.trail.length - 1; i >= 0 && drawn < budget; i--) {
        const point = proj.trail[i];
        const t = projectToBuffer(m, point.x, point.y);
        const dx = Math.round(t.x) - x, dy = Math.round(t.y) - y;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        const count = Math.min(steps, budget - drawn);
        for (let j = 1; j <= count; j++) {
            const fraction = (drawn + j) / budget;
            // [Ver 17.1] 0..5 阶：头段粗度随阶位加厚（Ⅳ/Ⅴ 阶 4px 起笔），余段仍保持 1px 硬边
            const headBand = 0.12 + tierN * 0.05;
            const size = (fraction < headBand && radius >= 3) ? (tierN >= 4 ? 4 : 3) : 1;
            const tone = Math.max(1, Math.round((1 - fraction) * Math.min(ramp.length - 2, 2 + tierN)));
            // Each lit notch survives while this physical round still has a direct hit after its next one.
            const distance = drawn + j;
            const notch = distance >= radius + 1 && (distance - radius - 1) % 3 === 0 && distance < radius + 1 + remaining * 3;
            ctx.fillStyle = notch ? ramp.at(-2) : ramp[tone];
            const px = x + Math.round(dx * j / steps) - (size >> 1);
            const py = y + Math.round(dy * j / steps) - (size >> 1);
            ctx.fillRect(px, py, size, size);
            // [Ver 17.1] Ⅳ 阶以上：每 3 步补 1px 高温芯点，色阶随阶位升到 ramp 高亮段
            if (tierN >= 4 && (drawn + j) % 3 === 0) {
                ctx.fillStyle = ramp[Math.min(ramp.length - 1, 4 + tierN)];
                ctx.fillRect(px, py, 1, 1);
            }
        }
        drawn += count;
        x += dx; y += dy;
    }
}

export function pxDrawProjectile(ctx, proj, budget) {
    const matrix = ctx.getTransform();
    const head = projectToBuffer(matrix, proj.pos.x, proj.pos.y);
    // [Ver 17.1] 世界半径唯一权威 = proj.visualRadius（由 computeProjectileSizeProfile 写入，
    // 已含散射副弹 scale），旧存档/旧实例才回退 proj.radius。像素上限放宽到 16px。
    const worldRadius = (Number.isFinite(proj.visualRadius) && proj.visualRadius > 0)
        ? proj.visualRadius
        : (Number(proj.radius) || 3);
    const hasVisualRadius = Number.isFinite(proj.visualRadius) && proj.visualRadius > 0;
    const baseRadius = Math.max(3, Math.min(16, Math.round(worldRadius * head.s)));
    // [Ver 17.0 B1] 旧路径（无 visualRadius）才按 _scatterRole 分档补差；新路径绝不二次缩小副弹
    const scatterRole = proj.config && proj.config._scatterRole;
    let radius = baseRadius;
    if (!hasVisualRadius) {
        if (scatterRole === 'full') {
            radius = Math.max(3, Math.round(baseRadius * 0.90));
        } else if (scatterRole === 'half') {
            radius = Math.max(3, Math.min(Math.round(baseRadius * 0.66), baseRadius - 2));
        } else if (scatterRole === 'partial') {
            // [Ver 17.2] 20%/层散射的 partial 副弹：0.2/0.4/0.6/0.8 继承 → 尺寸 0.56 + 0.34 × share
            const share = Math.max(0, Math.min(0.8, Number(proj.config?._scatterInheritRatio) || 0));
            const scale = 0.56 + 0.34 * share;
            radius = Math.max(3, Math.round(baseRadius * scale));
        }
    }
    const appearance = getAmmoAppearance(proj.config);
    const isScatterRound = !!scatterRole || (proj.config && proj.config.scatter || 0) > 0 || !!proj.config?.isScatterChild;
    // [Ver 17.0 B1] 火/冰/电/毒/风/飞剑等元素散射弹保留元素色阶，不被散射暖黄覆盖
    const rampName = (isScatterRound && elementalRampName(proj.config))
        || ATTRIBUTE_STYLE[appearance.kind]?.ramp
        || 'slate';
    const ramp = RAMPS[rampName] || RAMPS.slate;
    const angle = Math.atan2(matrix.b * proj.vel.x + matrix.d * proj.vel.y,
        matrix.a * proj.vel.x + matrix.c * proj.vel.y);
    // 弹体半径与主弹同基准；只有旧路径（无 visualRadius）的 half 再收紧 2px
    const bodyRadius = (!hasVisualRadius && (scatterRole === 'half' || scatterRole === 'partial'))
        ? Math.max(3.2, Math.min(radius * 1.08, Math.max(4.2, baseRadius * 1.08) - 2))
        : Math.max(4.2, radius * 1.08);
    ctx.save();
    ctx.resetTransform();
    ctx.imageSmoothingEnabled = false;
    // [Ver 17.1] 像素拖尾接入 0..5 阶专精：阶位越高 → 步数越多、笔画越粗、色阶越亮
    const trailTier = Math.max(appearance.tier, masteryTierOfRecipe(proj.config));
    const trailBudget = Math.max(budget, Math.min(budget + 8, Math.round(budget * (1 + trailTier * 0.20))));
    drawPixelTrail(ctx, proj, matrix, head, ramp, radius, trailBudget, trailTier);
    // [v11.0-M3] 使用 10 大属性复合分层渲染器绘制飞行弹体（红裂纹/粉紫穿透箭头/激光光球/毒绿描边/黄电弧/火舌/冰晶/回响虚影）
    drawCompositeAmmo(ctx, proj.config, {
        x: Math.round(head.x),
        y: Math.round(head.y),
        radius: bodyRadius,
        angle,
        time: performance.now() / 1000,
        animated: true,
    });
    // [Ver 17.0 B1] 散射主弹 1px 暖金导引芯（副弹不画），与卡片/炮台/画布路径同一身份
    if (scatterRole === 'main') {
        ctx.fillStyle = (RAMPS.brass && RAMPS.brass[5]) || '#efc75a';
        ctx.fillRect(Math.round(head.x), Math.round(head.y), 1, 1);
    }
    ctx.restore();
}
