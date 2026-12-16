/**
 * src/pixel/enemy_render.js — 像素模式下的敌人绘制（替代 Enemy.draw 的位图/矢量路径）
 *
 * 本体：普通及精英基底、八位首领的专属合金轮廓、随从与释放端口。
 * 动态：全部整像素——待机 1px 起伏、受击白闪 + 1px 抖动、预警抖动、跳跃整像素抬升 + 像素阴影。
 * 状态覆层：冻结（冰色抖动罩 + 冰壳描边）、过热（橙色描边闪烁 + 火星）、剧毒（绿色滴落）。
 * 生命：从本体的心核、甲片、导管、巢室和环形线圈读取，按真实 HP 回填。
 * 读数（固定四角，不叠字，docs/design/pixel_art_mode.md §5）：
 *   左上   = 防御（护盾层 / 光耀 / 能量 / 活体护甲，最多 2 个）
 *   右侧列 = 状态（热 / 寒 / 毒）+ 随机词条图标（合计最多按高度排）
 *   右上   = 行动倒计时（重甲、首领：_moveCooldown）
 *   头顶   = 敌方回合预警意图（只在 telegraphing 时）
 * @module pixel/enemy_render
 */
import { RAMPS, INK, UI } from './palette.js';
import { carveHpWindows, getEnemySprite, getSilhouetteInteriorSpans, hasEnemyArchetype } from './enemy_sprites.js';
import { getIcon } from './icons.js';
import { getPixelTextCanvas } from './pixel_font.js';
import { drawDefenseContacts } from './enemy_defenses.js';
import { drawEnemyStates } from './enemy_states.js';
import { drawEquipment } from './enemy_abilities.js';
import { getBossPlates } from './enemy_boss_plates.js';
import { graftEnemySprite } from './enemy_grafts.js';
import { composeEnemyAffixVariant } from './enemy_part_composer.js';
import { getRetinueSprite } from './enemy_retinue.js';
import { livingPlate } from './enemy_vitality.js';
import { hash2 } from './raster.js';
import { drawEnemyReadouts } from './enemy_readouts.js';
import { drawLivingMaterials, drawPersistentShieldMembranes } from './enemy_materials.js';
import { drawTransformedEnemyBody, drawBossCrush } from './enemy_transitions.js';
import { drawBossMechanismBodyOverlay } from './boss_mechanism_vfx.js';

const _silhouette = new WeakMap();
const lastLivingBody = new WeakMap();

// @perf-impact: 仅有伤害飘字的帧收集一次已绘制的读数区，复用本体缓存，三档均不重绘文字。
export function collectDamageReadoutRows(enemies) {
    const rows = [];
    for (const enemy of enemies) {
        const body = lastLivingBody.get(enemy);
        if (enemy.active && body?.readoutBottom != null) rows.push(body);
    }
    return rows.sort((a, b) => b.readoutBottom - a.readoutBottom);
}

// 飘字和敌人不共用震屏/抬升变换。在缓冲像素中留出 5×7 字、描边、阴影和底板的净空。
export function placePixelDamageText(text, matrix, rows) {
    const owner = lastLivingBody.get(text._floatingDamageOwner);
    if (owner?.damageStartY == null || !(matrix.d > 0)) return;
    const { x, y } = text.pos;
    const px = Math.round(matrix.a * x + matrix.c * y + matrix.e);
    const py = matrix.b * x + matrix.d * y + matrix.f;
    // 每个数字至多占 6px（含间距），两侧各留 2px 描边和衬底。
    const halfWidth = Math.max(text.iconImg ? 14 : 0, String(text.text).length * 3 + 2);
    let start = owner.damageStartY;
    let ceiling = 8;
    for (const row of rows) {
        if (row === owner || row.readoutTop >= start + 7) continue;
        if (px + halfWidth <= row.frameX || px - halfWidth >= row.frameX + row.w) continue;
        if (row.readoutBottom + 8 <= start) {
            ceiling = Math.max(ceiling, row.readoutBottom + 8);
            break;
        }
        // 连底板都放不下的窄缝不能作为出生点，继续向上一排寻找。
        start = row.readoutTop - 7;
    }
    // 仅在靠近上一排或画布顶边时减速淡出，远处的敌人不改变原有上浮速度。
    const easeDistance = Math.min(16, Math.max(0, start - ceiling));
    const nextY = Math.min(start, Math.max(py, ceiling + easeDistance * text.life ** 2));
    // 回写飘字自身的起点，下一帧从安全位置上浮，而不是把前十几帧钉在边界上。
    text.pos.y += (nextY - py) / matrix.d;
}

function makeCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

/** 精灵的纯色剪影（白闪 / 冰罩用），按 (精灵, 颜色) 缓存 */
function silhouette(sprite, color) {
    let byColor = _silhouette.get(sprite);
    if (!byColor) { byColor = new Map(); _silhouette.set(sprite, byColor); }
    let c = byColor.get(color);
    if (c) return c;
    c = makeCanvas(sprite.width, sprite.height);
    const g = c.getContext('2d');
    g.drawImage(sprite, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    byColor.set(color, c);
    return c;
}

/** 冰罩：剪影上的 50% 有序抖动 */
function frostOverlay(sprite) {
    let byColor = _silhouette.get(sprite);
    if (!byColor) { byColor = new Map(); _silhouette.set(sprite, byColor); }
    let c = byColor.get('__frost');
    if (c) return c;
    c = makeCanvas(sprite.width, sprite.height);
    const g = c.getContext('2d');
    g.drawImage(silhouette(sprite, RAMPS.ice[4]), 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height);
    for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
            if (((x + y) & 1) === 0) id.data[(y * c.width + x) * 4 + 3] = 0;
        }
    }
    g.putImageData(id, 0, 0);
    byColor.set('__frost', c);
    return c;
}

function archetypeOf(enemy) {
    if (enemy.type === 'boss') return 'boss';
    if (enemy.baseArchetype && hasEnemyArchetype(enemy.baseArchetype)) return enemy.baseArchetype;
    if (enemy.type === 'elite' || enemy.isElite) return 'eliteGolem';
    return 'residue';
}

function resolveBody(enemy, scale, scaleY = scale) {
    // 与接触材质共用原生尺寸。蛇环也受实际高度约束，不再按外径向下扩框。
    const inset = 0;
    const w = Math.max(8, Math.round((enemy.width - 2) * scale));
    const h = Math.max(8, Math.round((enemy.height - 2) * scaleY));
    const seed = Math.floor((enemy.visualSeed || .37) * 9973);
    const arch = archetypeOf(enemy);
    const plates = enemy.type === 'boss' ? getBossPlates(enemy, w, h) : null;
    const base = plates || getRetinueSprite(enemy, w, h, seed) || getEnemySprite({
        archetype: arch, w, h, seed, elite: enemy.type === 'elite' || !!enemy.isElite,
        theme: enemy.bossType || enemy.bossId
    });
    const grafted = graftEnemySprite(enemy, base, arch);
    const physical = composeEnemyAffixVariant(enemy, grafted, arch);
    const interior = getSilhouetteInteriorSpans(physical);
    const plate = livingPlate(enemy, physical, base, arch);
    const rotation = enemy.bossType === 'ouroboros'
        ? (Math.round((enemy.gapAngle || 0) * 4 / Math.PI) + 2) * Math.PI / 4 : null;
    const sprite = carveHpWindows(plate, interior, arch, rotation, !!plates);
    return { sprite, material: physical, interior, w, h, seed, inset };
}

/** World placement of the material pixels. Attachments cast with the body; detached effects do not. */
export function getEnemyContactFrame(enemy) {
    const last = lastLivingBody.get(enemy);
    if (last) return last;
    const host = enemy.combatHost ?? globalThis.window?.game;
    const layout = host?.pixelLayout;
    if (!layout?.sx || !layout.sy) return null;
    const body = resolveBody(enemy, layout.sx, layout.sy);
    body.scale = layout.sx;
    body.scaleY = layout.sy;
    body.offsetX = Math.round(enemy.pos.x * layout.sx - body.w / 2) / layout.sx - enemy.pos.x;
    body.offsetY = Math.round(enemy.pos.y * layout.sy - body.h / 2) / layout.sy - enemy.pos.y;
    lastLivingBody.set(enemy, body);
    return body;
}

/** The exact unlabelled body drawn while alive, retained as a source for material fracture at death. */
export function captureEnemyDeathBody(enemy, scale) {
    if (!enemy || !(enemy.width > 0 && enemy.height > 0)) return null;
    if (!(scale > 0 && Number.isFinite(scale))) {
        const game = globalThis.window?.game;
        scale = (game?.ctx?.canvas?.width / game?.width) || 2 / 3;
    }
    const last = lastLivingBody.get(enemy);
    const dying = !enemy.active || enemy.hp <= 0;
    if (dying && last) return {canvas:last.sprite, worldWidth:last.w / last.scale, worldHeight:last.h / last.scaleY};
    const {sprite, w, h} = resolveBody(enemy, scale);
    return {canvas:sprite, worldWidth:w / scale, worldHeight:h / scale};
}

function digits(g, text, x, y, color, font = '5x7', align = 'left') {
    const c = getPixelTextCanvas(String(text), { font, color, outline: INK });
    let px = x;
    if (align === 'center') px -= c.width >> 1;
    else if (align === 'right') px -= c.width;
    g.drawImage(c, px | 0, y | 0);
    return c.width;
}

function fmt(n) {
    n = Math.max(0, Math.ceil(n || 0));
    if (n >= 10000) return `${Math.floor(n / 1000)}K`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
    return String(n);
}

function defenseItems(enemy) {
    const items = [];
    const affixes = enemy.affixes || [];
    const layers = Math.max(0, Math.floor(enemy.shieldCharges || 0));
    if (layers > 0) {
        const phase = affixes.includes('phaseShield');
        items.push({ kind: phase ? 'phaseShield' : 'shield', icon: 'hex', ramp: phase ? (enemy.phaseShieldDisabledThisTurn ? 'slate' : 'arcane') : 'ice', value: layers });
    }
    if ((enemy.radiantAegis || 0) > 0 && !enemy.radiantAegisBroken) items.push({ kind: 'radiantAegis', icon: 'hex', ramp: 'brass', value: enemy.radiantAegis });
    if ((enemy.energyArmorShield || 0) > 0) items.push({ kind: 'energyArmor', icon: 'shield', ramp: 'volt', value: enemy.energyArmorShield });
    if ((enemy.livingArmorHp || 0) > 0 && !enemy.livingArmorBroken) items.push({ kind: 'livingArmor', icon: 'shield', ramp: 'venom', value: enemy.livingArmorHp });
    if ((enemy.wardBarrier || 0) > 0) items.push({ kind: 'deflectionWard', icon: 'slant', ramp: 'cyan', value: enemy.wardBarrier });
    return items;
}

function sideIcons(enemy) {
    const out = [];
    const t = enemy.temp || 0;
    if (t >= 24) out.push(getIcon('flame', 'fire', { dim: t < 34 }));
    else if (t <= -24) out.push(getIcon('snow', 'ice', { dim: t > -34 }));
    // Venom has a dedicated amount/turn row; stacks are not damage.
    return out;
}

const REVEAL_FRAMES = 24; // 60 Hz 战斗时钟，停火后约 400ms 淡回

function isLosingHp(enemy) {
    return enemy.hitTimer > 0 || enemy._hitImpact > 0.05
        || enemy.delayedHp > enemy.displayHp + 0.5 || enemy.displayHp > enemy.hp + 0.5;
}

// @perf-impact: 仅由战斗步进推进，暂停、补帧、同一帧多次绘制都不改变淡回速度。
export function tickEnemyHpReveal(enemy, timeScale) {
    if (isLosingHp(enemy)) {
        enemy._hpRevealTimer = REVEAL_FRAMES;
        enemy._hpReveal = Math.min(1, (enemy._hpReveal || 0) + timeScale / 3);
    } else if (enemy._hpRevealTimer > 0) {
        enemy._hpRevealTimer = Math.max(0, enemy._hpRevealTimer - timeScale);
        const t = enemy._hpRevealTimer / REVEAL_FRAMES;
        enemy._hpReveal = Math.min(enemy._hpReveal, t * t * (3 - 2 * t));
    }
}

const HP_BORDER = '#090b12';
const HP_EMPTY = '#11131d';
const HP_TICK = '#1d2132';
const HP_HEAL = '#51df90';
const HP_EMBER = { body: '#c86d35', surface: '#ffd89b', wall: '#8a411c' };
const NORMAL_HP = { deep: '#6e1925', mid: '#a62637', bright: '#cf3848', surface: '#ff9c8a', wall: '#4d1019' };
const ELITE_HP = { deep: '#561840', mid: '#8a2460', bright: '#b8387d', surface: '#f3a6d4', wall: '#3c0e2d' };
export const BOSS_HP = { deep: '#5c1125', mid: '#961a3b', bright: '#c72e55', surface: '#f5d98a', wall: '#400c1a' };

function hpHeight(hp, maxHp, height) {
    if (!(hp > 0)) return 0;
    return Math.max(1, Math.round(height * Math.min(1, hp / maxHp)));
}

// [from, to) 与轮廓区间求交。各行可有多个独立片段，不跨越蛇环、叉臂或尖柱之间的空隙。
function hpBand(ctx, rows, x, y, from, to, color, wall) {
    for (let row = from; row < to;) {
        const { spans, end } = rows[row];
        const next = Math.min(end, to);
        for (let i = 0; i < spans.length; i += 2) {
            const left = spans[i], right = spans[i + 1];
            ctx.fillStyle = color;
            ctx.fillRect(x + left, y + row, right - left, next - row);
            if (wall && right - left >= 3) {
                ctx.fillStyle = wall;
                ctx.fillRect(x + left, y + row, 1, next - row);
                ctx.fillRect(x + right - 1, y + row, 1, next - row);
            }
        }
        row = next;
    }
}

// @perf-impact: 三档共用缓存扫描线，只绘制有效内腔的整数色带，无外框、渐变、发光或粒子。
export function drawHpBackground(ctx, enemy, x, y, interior, bossPalette = BOSS_HP) {
    const { top, bottom, rows } = interior;
    if (!(enemy.maxHp > 0) || bottom <= top) return;
    const palette = enemy.type === 'boss' ? bossPalette : (enemy.type === 'elite' || enemy.isElite ? ELITE_HP : NORMAL_HP);
    const height = bottom - top;
    const fill = hpHeight(enemy.displayHp ?? enemy.hp, enemy.maxHp, height);
    const surface = bottom - fill;
    const heal = Math.min(surface, bottom - hpHeight(enemy.greenHp, enemy.maxHp, height));
    const ember = Math.min(heal, bottom - hpHeight(enemy.delayedHp, enemy.maxHp, height));
    hpBand(ctx, rows, x, y, top, ember, HP_EMPTY);
    for (let quarter = 1; quarter <= 3; quarter++) {
        const tick = top + Math.floor(height * quarter / 4);
        if (tick >= ember) break;
        const { spans } = rows[tick];
        if (!spans.length) continue;
        ctx.fillStyle = HP_TICK;
        ctx.fillRect(x + spans[0], y + tick, 1, 1);
        ctx.fillRect(x + spans[spans.length - 1] - 1, y + tick, 1, 1);
    }
    if (ember < heal) {
        hpBand(ctx, rows, x, y, ember, ember + 1, HP_EMBER.surface, HP_EMBER.wall);
        hpBand(ctx, rows, x, y, ember + 1, heal, HP_EMBER.body, HP_EMBER.wall);
    }
    hpBand(ctx, rows, x, y, heal, surface, HP_HEAL);
    if (!fill) return;
    if (surface > top && surface - heal !== 1 && surface - ember !== 1) {
        hpBand(ctx, rows, x, y, surface - 1, surface, HP_BORDER);
    }
    const mid = surface + 1 + Math.floor((fill - 1) / 3);
    const deep = bottom - Math.ceil((fill - 1) / 3);
    hpBand(ctx, rows, x, y, surface, surface + 1, palette.surface, palette.wall);
    hpBand(ctx, rows, x, y, surface + 1, mid, palette.bright, palette.wall);
    hpBand(ctx, rows, x, y, mid, deep, palette.mid, palette.wall);
    hpBand(ctx, rows, x, y, deep, bottom, palette.deep, palette.wall);
}

// @perf-impact: 每个敌人每帧 1 次精灵 drawImage + 0–3 次剪影覆层 + 读数小画布（均缓存）；无渐变、无 shadowBlur、无粒子。
/**
 * 在当前上下文（逻辑坐标变换）下绘制敌人；内部转到缓冲像素空间。
 */
export function pxDrawEnemy(ctx, enemy) {
    if (!enemy.active) return;
    // 与原 draw 内的视觉计时器保持同步递减
    if (enemy.scanFeedbackTimer > 0) enemy.scanFeedbackTimer = Math.max(0, enemy.scanFeedbackTimer - 0.05);
    if (enemy._rotationFlashTimer > 0) enemy._rotationFlashTimer--;

    const m = ctx.getTransform();
    const s = Math.hypot(m.a, m.b) || 1;
    const cxL = enemy.pos.x + (enemy._blastOffsetX || 0);
    const cyL = enemy.pos.y + (enemy.bumpOffsetY || 0) + (enemy._blastOffsetY || 0);
    const cx = m.a * cxL + m.c * cyL + m.e;
    const cy = m.b * cxL + m.d * cyL + m.f;
    const body = resolveBody(enemy, s, Math.hypot(m.c, m.d) || s);
    const {sprite, w:wA, h:hA, seed} = body;
    const now = performance.now();

    // 整像素动态 + Boss 专属程序化动作（待机呼吸、蓄力后坐、齐射前扑、护盾鼓胀、虚弱踉跄）
    let dx = 0;
    let dy = 0;
    let poseScaleX = 1;
    let poseScaleY = 1;
    let poseTilt = 0;
    const frozen = !!enemy.isFrozen || (enemy.temp || 0) <= -80;
    if (!frozen && enemy.actionPhase === 'idle' && !(enemy.hitTimer > 0)) {
        if (enemy.type === 'boss') {
            const br = Math.sin(now * 0.0032 + seed);
            dy = Math.round(br * 1.5);
            poseScaleX = 1 + br * 0.025;
            poseScaleY = 1 - br * 0.025;
        } else {
            dy = (Math.floor(now / 520 + seed * 0.37) & 1) ? 0 : -1;
        }
    }
    if (enemy.hitTimer > 0 || enemy._hitImpact > 0.05 || enemy._laserHitIntensity > 0.1 || enemy.actionPhase === 'telegraphing') {
        dx = (Math.floor(now / 50) & 1) ? 1 : -1;
        if (enemy.type === 'boss' && enemy.actionPhase === 'telegraphing') {
            dy -= 2;
            poseScaleX = 1.04;
            poseScaleY = 0.94;
        }
    }
    if (enemy.type === 'boss' && enemy._bossAnimPose && enemy._bossAnimPose.timer > 0) {
        const pose = enemy._bossAnimPose;
        const p = 1 - pose.timer / Math.max(1, pose.maxTimer || 32);
        const snap = Math.sin(p * Math.PI);
        if (pose.kind === 'volley') {
            dy += Math.round(snap * 8);
            poseScaleX = 1 - snap * 0.08;
            poseScaleY = 1 + snap * 0.12;
        } else if (pose.kind === 'buff' || pose.kind === 'rally' || pose.kind === 'stitch') {
            dy -= Math.round(snap * 4);
            poseScaleX = 1 + snap * 0.12;
            poseScaleY = 1 + snap * 0.08;
        } else if (pose.kind === 'summon' || pose.kind === 'orbit') {
            dy -= Math.round(snap * 7);
            poseTilt = Math.sin(p * Math.PI * 2) * 0.07;
        } else if (pose.kind === 'pull' || pose.kind === 'devour') {
            poseScaleX = 1 + snap * 0.10;
            poseScaleY = 1 - snap * 0.10;
        }
        pose.timer = Math.max(0, pose.timer - 1);
    }
    if (enemy.type === 'boss' && (enemy._bossVulnerabilityExposedTurns || 0) > 0) {
        poseTilt += Math.sin(now * 0.008) * 0.05;
    }
    let lift = 0;
    if (enemy._jumpFxTimer > 0 && enemy._jumpFxDuration > 0) {
        const p = 1 - enemy._jumpFxTimer / enemy._jumpFxDuration;
        const arc = Math.sin(Math.max(0, Math.min(1, p)) * Math.PI);
        lift = Math.round(Math.min(hA * 0.42, (18 + (enemy._jumpFxRows || 1) * 5) * s) * arc);
    }

    const bx = Math.round(cx - wA / 2) + dx;
    const by = Math.round(cy - hA / 2) + dy - lift;
    body.scale = s;
    body.scaleY = Math.hypot(m.c, m.d) || s;
    body.offsetX = cxL - enemy.pos.x + (bx - cx) / s;
    body.offsetY = cyL - enemy.pos.y + (by - cy) / body.scaleY;
    lastLivingBody.set(enemy, body);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const alpha = Number.isFinite(enemy.alpha) ? Math.max(0, Math.min(1, enemy.alpha)) : 1;
    ctx.globalAlpha = alpha;

    if (lift > 0) {
        // 像素阴影：两行深色
        ctx.fillStyle = INK;
        const sw = Math.round(wA * 0.6);
        ctx.globalAlpha = alpha * 0.5;
        ctx.fillRect(Math.round(cx - sw / 2), Math.round(cy + hA / 2) - 1, sw, 2);
        ctx.globalAlpha = alpha;
    }
    if (enemy.type === 'boss') drawBossCrush(ctx, enemy, enemy.combatHost ?? globalThis.window?.game, m,
        (enemy.combatHost ?? globalThis.window?.game)?.perfQualityLevel || 'high');
    const frameX = bx, frameY = by, frameW = wA, frameH = hA;

    // @perf-impact: 仅本体、装备与状态材质透视。闪白也要衰减，避免重复叠色盖住延迟条。
    const reveal = enemy._hpReveal ?? (isLosingHp(enemy) ? 1 : 0);
    const bodyAlpha = alpha * (1 - 0.58 * reveal);
    const overlayAlpha = bodyAlpha * (1 - 0.8 * reveal);
    ctx.save();
    const hasBossPose = enemy.type === 'boss' && (poseScaleX !== 1 || poseScaleY !== 1 || poseTilt !== 0);
    if (hasBossPose) {
        ctx.save();
        // 阶段动作中血槽与装甲使用同一变换，外沿不超出实体占位。
        ctx.beginPath();
        ctx.rect(bx, by, wA, hA);
        ctx.clip();
        ctx.translate(Math.round(bx + wA * 0.5), Math.round(by + hA * 0.5));
        if (poseTilt !== 0) ctx.rotate(poseTilt);
        ctx.scale(poseScaleX, poseScaleY);
        ctx.translate(-Math.round(wA * 0.5), -Math.round(hA * 0.5));
    }
    const drawX = hasBossPose ? 0 : bx, drawY = hasBossPose ? 0 : by;
    drawHpBackground(ctx, enemy, drawX, drawY, body.interior);
    ctx.globalAlpha = bodyAlpha;
    if (!drawTransformedEnemyBody(ctx, enemy, enemy.combatHost ?? globalThis.window?.game, sprite, drawX, drawY, wA, hA))
        ctx.drawImage(sprite, drawX, drawY);
    if (hasBossPose) ctx.restore();
    ctx.globalAlpha = bodyAlpha;

    // 状态覆层
    const t = enemy.temp || 0;
    if (frozen || t <= -67) {
        ctx.globalAlpha = overlayAlpha;
        ctx.drawImage(frostOverlay(sprite), bx, by);
    }
    if (t >= 100 && (Math.floor(now / 160) & 1)) {
        ctx.globalAlpha = overlayAlpha * 0.55;
        ctx.drawImage(silhouette(sprite, RAMPS.fire[4]), bx, by);
        ctx.globalAlpha = bodyAlpha;
    }
    if (t >= 34) {
        // 火星：每帧确定性几颗
        const n = t >= 67 ? 4 : 2;
        for (let i = 0; i < n; i++) {
            const ph = (now / 900 + hash2(i, seed, 3)) % 1;
            const ex = bx + Math.round(hash2(i, seed, 7) * wA);
            const ey = by + Math.round(hA * (1 - ph)) - 2;
            ctx.fillStyle = ph < 0.5 ? RAMPS.fire[5] : RAMPS.fire[3];
            ctx.fillRect(ex, ey, 1, 1);
        }
    }
    if ((enemy.venomStacks || 0) > 0) {
        for (let i = 0; i < Math.min(3, enemy.venomStacks); i++) {
            const ph = (now / 700 + hash2(i, seed, 11)) % 1;
            const ex = bx + 3 + Math.round(hash2(i, seed, 13) * (wA - 6));
            ctx.fillStyle = RAMPS.venom[4];
            ctx.fillRect(ex, by + hA - 2 + Math.round(ph * 4), 1, 2);
        }
    }
    // 受击白闪（前 2 帧）
    const shieldInterception = enemy.shieldHitTimer > 0 || enemy._wardBlockTimer > 0
        || enemy._phaseShieldBlockTimer > 0 || enemy._radiantAegisPulseTimer > 0
        || enemy._livingArmorHitTimer > 0 || enemy._energyArmorBlockTimer > 0;
    ctx.globalAlpha = overlayAlpha;
    if (!shieldInterception && enemy.hitTimer > 0 && (enemy.hitTimer > (enemy._hitFlashFrames || 8) - 3)) {
        ctx.drawImage(silhouette(sprite, '#ffffff'), bx, by);
    } else if (!shieldInterception && enemy._hitImpact > 0.25) {
        ctx.globalAlpha = overlayAlpha * 0.6;
        ctx.drawImage(silhouette(sprite, '#ffffff'), bx, by);
        ctx.globalAlpha = bodyAlpha;
    }
    // 预警：剪影闪边
    if (enemy.actionPhase === 'telegraphing' && (Math.floor(now / 120) & 1)) {
        ctx.globalAlpha = overlayAlpha * 0.35;
        ctx.drawImage(silhouette(sprite, (enemy.telegraphIntent && enemy.telegraphIntent.color) || '#ffffff'), bx, by);
        ctx.globalAlpha = bodyAlpha;
    }

    ctx.globalAlpha = bodyAlpha;
    const quality = enemy.combatHost?.perfQualityLevel || globalThis.window?.game?.perfQualityLevel || 'high';
    drawEquipment(ctx, enemy, bx, by, wA, hA, frozen ? 0 : now, quality, s, sprite, m);
    drawBossMechanismBodyOverlay(ctx, enemy, enemy.combatHost ?? globalThis.window?.game, bx, by, wA, hA, frozen ? 0 : now, quality);
    drawLivingMaterials(ctx, enemy, sprite, bx, by, wA, hA, quality, enemy.combatHost ?? globalThis.window?.game);
    drawPersistentShieldMembranes(ctx, enemy, bx, by, wA, hA, frozen ? 0 : now, quality);
    ctx.restore();
    ctx.globalAlpha = alpha;
    drawEnemyStates(ctx, enemy, bx, by, wA, hA, s, quality);
    drawDefenseContacts(ctx, enemy, bx, by, wA, hA, quality);

    // 左上：防御
    let ly = frameY + 2;
    const defenses = defenseItems(enemy).slice(0, 2);
    defenses.forEach((it) => {
        ctx.drawImage(getIcon(it.icon, it.ramp), frameX + 1, ly);
        digits(ctx, fmt(it.value), frameX + 10, ly + 2, RAMPS[it.ramp][RAMPS[it.ramp].length - 1], '3x5');
        ly += 10;
    });
    // 右侧列：状态 + 词条
    const side = sideIcons(enemy);
    const maxSide = Math.max(1, Math.floor((frameH - 12) / 10));
    side.slice(0, maxSide).forEach((it, i) => {
        const iy = frameY + 2 + i * 10;
        if (it.icon) {
            ctx.drawImage(it.icon, frameX + frameW - 10, iy);
            digits(ctx, it.n, frameX + frameW - 11, iy + 2, RAMPS.venom[5], '3x5', 'right');
        } else {
            ctx.drawImage(it, frameX + frameW - 10, iy);
        }
    });
    if (side.length > maxSide) digits(ctx, `+${side.length - maxSide}`, frameX + frameW - 2, frameY + 2 + maxSide * 10, UI.textSub, '3x5', 'right');
    // 右上（列下方）：行动倒计时
    const affixes = enemy.affixes || [];
    if ((enemy.type === 'boss' || affixes.includes('heavyArmor')) && Number.isFinite(enemy._moveCooldown)) {
        const willMove = enemy._willMoveThisTurn === true || enemy._moveCooldown <= 0;
        const iy = frameY - 9;
        ctx.drawImage(getIcon(willMove ? 'down' : 'hourglass', willMove ? 'blood' : 'slate'), frameX + frameW - 18, iy);
        if (!willMove) digits(ctx, enemy._moveCooldown, frameX + frameW - 8, iy + 1, UI.textMain);
    }
    // 头顶：预警意图
    if (enemy.actionPhase === 'telegraphing') {
        const intent = enemy.telegraphIntent || {};
        const key = String(intent.key || '');
        let iconName = 'eye';
        let ramp = 'blood';
        if (/heal|regen/.test(key)) { iconName = 'cross'; ramp = 'venom'; } else if (/haste/.test(key)) { iconName = 'speed'; ramp = 'volt'; } else if (/jump/.test(key)) { iconName = 'up'; ramp = 'ice'; } else if (/clone/.test(key)) { iconName = 'clone'; ramp = 'arcane'; } else if (/devour|maw/.test(key)) { iconName = 'maw'; ramp = 'blood'; } else if (/berserk/.test(key)) { iconName = 'flame'; ramp = 'blood'; }
        const ix = Math.round(cx) - 5;
        const iy = frameY - 12 - ((Math.floor(now / 240) & 1) ? 1 : 0);
        ctx.fillStyle = INK;
        ctx.fillRect(ix - 2, iy - 2, 13, 13);
        ctx.fillStyle = RAMPS[ramp][1];
        ctx.fillRect(ix - 1, iy - 1, 11, 11);
        ctx.drawImage(getIcon(iconName, ramp), ix, iy);
    }
    // drawEnemyReadouts 底边 1px + HP 最多 9px，毒伤折行时向上再占 16px（含图标黑边）。
    body.frameX = frameX;
    body.readoutBottom = frameY + frameH;
    body.readoutTop = body.readoutBottom - (enemy.venomDamage > 0 || enemy.venomStacks > 0 ? 26 : 10);
    body.damageStartY = Math.min(frameY + Math.floor(frameH * 0.3), body.readoutTop - 7);
    drawEnemyReadouts(ctx, enemy, enemy.combatHost ?? globalThis.window?.game, frameX, frameY, frameW, frameH);
    ctx.restore();
    enemy._echoRippleEffect?.draw(ctx);
}
