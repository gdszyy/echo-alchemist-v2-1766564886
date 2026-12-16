import { CONFIG } from './config.js';
import { getAmmoTokenCanvas } from './pixel/ammo_token.js';
import { TRIAL_CANNONS, TRIAL_CANNON_Y, TRIAL_HEIGHT, TRIAL_WIDTH, trialAim } from './workshop_trial.js';

const BRASS = '#c99b49';
const GOLD = '#ffcf7f';
const RED = '#ffb09d';
const GREEN = '#c4f59b';
const BLUE = '#9ae7ff';

function rect(ctx, color, x, y, width, height) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
}

function label(ctx, text, x, y, color = '#fff1d4', size = 15) {
    ctx.fillStyle = color;
    ctx.font = '700 ' + size + 'px "Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y);
}

function paintBackdrop(ctx) {
    rect(ctx, '#090d16', 0, 0, TRIAL_WIDTH, TRIAL_HEIGHT);
    rect(ctx, '#1d2536', 13, 14, 334, 608);
    rect(ctx, '#111824', 26, 26, 308, 508);
    for (let x = 34; x < 330; x += 26) rect(ctx, '#1b2433', x, 26, 1, 501);
    for (let y = 30; y < 534; y += 26) rect(ctx, '#1b2433', 27, y, 306, 1);
    rect(ctx, BRASS, 9, 13, 342, 2);
    for (let x = 24; x <= 336; x += 13) {
        rect(ctx, x === 180 ? GOLD : BRASS, x, 15, 1, (x - 24) % 52 ? 4 : 10);
    }
    for (const x of [9, 341]) {
        rect(ctx, '#36292b', x, 15, 10, 605);
        rect(ctx, '#8f6142', x + 3, 15, 3, 605);
        for (let y = 54; y < 610; y += 55) rect(ctx, '#bd9261', x + 2, y, 5, 5);
    }
    rect(ctx, '#482e25', 13, 528, 334, 77);
    rect(ctx, '#6d4b33', 13, 529, 334, 5);
    rect(ctx, '#241b1a', 20, 593, 320, 24);
    rect(ctx, '#91704d', 20, 607, 320, 4);
    for (let x = 23; x < 332; x += 14) rect(ctx, '#a17348', x, 609, 7, 4);
}

function paintTarget(ctx, arena, enemy) {
    const x = enemy.pos.x, y = enemy.pos.y;
    const status = arena.targetStatus(enemy);
    rect(ctx, '#34272a', x - 3, y + 13, 7, 40);
    rect(ctx, '#6d4b37', x - 19, y + 51, 38, 5);
    if (!enemy.active) {
        rect(ctx, '#463739', x - 11, y + 10, 22, 10);
        rect(ctx, '#82584a', x - 7, y + 6, 14, 4);
        label(ctx, '击毁', x, y - 6, '#ccc0b0');
        return;
    }
    const isHot = status.temp >= 100;
    const isCold = status.temp <= -80;
    const isPoisoned = status.poison > 0;
    const hue = isHot ? '#ff965c' : isCold ? BLUE : isPoisoned ? GREEN : '#e4ad71';
    rect(ctx, '#1a1016', x - 23, y - 23, 46, 46);
    rect(ctx, '#8d6953', x - 22, y - 17, 44, 34);
    rect(ctx, '#5c4244', x - 16, y - 22, 32, 44);
    rect(ctx, '#c58b59', x - 14, y - 16, 28, 32);
    rect(ctx, '#332e3c', x - 12, y - 13, 24, 26);
    rect(ctx, '#252130', x - 8, y - 9, 16, 18);
    rect(ctx, hue, x - 5, y - 4, 10, 9);
    rect(ctx, '#fff3bf', x - 2, y - 2, 4, 4);
    for (const dx of [-16, 12]) {
        rect(ctx, '#ead2ae', x + dx, y - 17, 4, 4);
        rect(ctx, '#402e32', x + dx, y + 13, 4, 4);
    }

    rect(ctx, '#08080b', x - 35, y - 36, 70, 9);
    rect(ctx, '#5a3938', x - 34, y - 35, 68, 7);
    rect(ctx, '#f88569', x - 34, y - 35, Math.floor(68 * status.life / status.max), 7);
    label(ctx, status.life + '/' + status.max, x, y - 41, '#fce7cb', 18);
    const tags = [];
    if (isPoisoned) tags.push('中毒 ' + status.poison + ' 层');
    if (status.temp) tags.push('温度 ' + status.temp + '°');
    if (tags.length) label(ctx, tags.join(' · '), x, y + 38, hue, 14);
    if (status.demoLabel) label(ctx, status.demoLabel, x, y + 57, '#d9c6b0', 13);
}

function paintCannon(ctx, arena, slot, aim, lastAim) {
    const x = TRIAL_CANNONS[slot], y = TRIAL_CANNON_Y;
    const shot = arena.currentSlots[slot];
    const active = arena.slot === slot;
    const chosenAim = active ? aim : lastAim?.slot === slot ? lastAim.aim : null;
    const rotation = chosenAim ? Math.atan2(chosenAim.velocity.y, chosenAim.velocity.x) + Math.PI / 2 : 0;
    rect(ctx, '#1b1216', x - 42, y + 15, 84, 42);
    rect(ctx, '#533a36', x - 35, y + 10, 70, 46);
    rect(ctx, active ? GOLD : '#94694c', x - 37, y + 16, 74, 5);
    rect(ctx, '#783e34', x - 26, y + 7, 52, 44);
    rect(ctx, '#201a23', x - 22, y + 21, 44, 25);
    rect(ctx, '#cb8c58', x - 33, y + 28, 6, 7);
    rect(ctx, '#cb8c58', x + 27, y + 28, 6, 7);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    rect(ctx, '#211b20', -13, -39, 26, 49);
    rect(ctx, shot ? '#8c5f48' : '#57454b', -10, -38, 20, 45);
    rect(ctx, '#d3a166', -10, -37, 4, 42);
    rect(ctx, '#28222e', -13, -36, 26, 8);
    rect(ctx, active ? GOLD : BRASS, -13, -37, 26, 3);
    ctx.restore();
    if (shot) ctx.drawImage(getAmmoTokenCanvas(shot.projectile || shot.fired || shot.raw, 23), x - 11, y - 1, 23, 23);
}

// 仅提示瞄准线段穿过的第一块靶，不预测反弹、散射或追踪。
function firstAimedTarget(enemies, muzzle, point) {
    let first = null;
    let nearest = Infinity;
    const dx = point.x - muzzle.x;
    const dy = point.y - muzzle.y;
    for (const enemy of enemies) {
        if (!enemy.active) continue;
        const x = enemy.pos.x - muzzle.x;
        const y = enemy.pos.y - muzzle.y;
        const halfWidth = enemy.width / 2;
        const halfHeight = enemy.height / 2;
        if ((!dx && Math.abs(x) > halfWidth) || (!dy && Math.abs(y) > halfHeight)) continue;
        const enterX = dx ? (x - Math.sign(dx) * halfWidth) / dx : 0;
        const exitX = dx ? (x + Math.sign(dx) * halfWidth) / dx : 1;
        const enterY = dy ? (y - Math.sign(dy) * halfHeight) / dy : 0;
        const exitY = dy ? (y + Math.sign(dy) * halfHeight) / dy : 1;
        const enter = Math.max(0, enterX, enterY);
        if (enter <= Math.min(1, exitX, exitY) && enter < nearest) {
            first = enemy;
            nearest = enter;
        }
    }
    return first;
}

function paintTargetBracket(ctx, x, y, color) {
    for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
            rect(ctx, color, x + side * 26, y + end * 26, -side * 11, -end * 3);
            rect(ctx, color, x + side * 26, y + end * 26, -side * 3, -end * 11);
        }
    }
}

// @perf-impact: 三档共用一条虚线和固定数量的角标，无新增粒子、模糊或逐帧渐变。
function paintAim(ctx, aim, pointer, enemies) {
    if (!aim || !pointer) return;
    const target = firstAimedTarget(enemies, aim.muzzle, pointer);
    const tint = target ? '#6ef6ca' : GOLD;
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(aim.muzzle.x, aim.muzzle.y);
    ctx.lineTo(pointer.x, pointer.y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (target) paintTargetBracket(ctx, target.pos.x, target.pos.y, tint);
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, 10, 0, Math.PI * 2);
    ctx.stroke();
    rect(ctx, tint, pointer.x - 5, pointer.y - 1, 10, 2);
    rect(ctx, tint, pointer.x - 1, pointer.y - 5, 2, 10);
    ctx.restore();
}

// @perf-impact: Real sword positions use bounded rectangles; tails consume the current pixelTrailSteps budget.
function paintSword(ctx, sword, quality, mother = false) {
    const budget = CONFIG.performance[quality] || CONFIG.performance.low;
    const color = sword.level >= 3 || sword.config?.level >= 3 ? '#f48ca0'
        : sword.level >= 2 || sword.config?.level >= 2 ? '#baabff' : BLUE;
    const stuck = sword.state === 'stuck';
    if (!stuck) {
        ctx.globalAlpha = 0.42;
        for (const point of sword.trail.slice(-budget.pixelTrailSteps)) rect(ctx, color, point.x - 1, point.y - 1, 3, 3);
        ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(sword.pos.x, sword.pos.y);
    ctx.rotate(mother ? Math.atan2(sword.vel.y, sword.vel.x) : sword.angle);
    const length = mother ? 27 : 17;
    rect(ctx, '#172337', -10, -3, length + 10, 6);
    if (!stuck) {
        rect(ctx, '#d2e7ee', -2, -2, length - 4, 4);
        rect(ctx, '#ffffff', 1, -1, length - 5, 2);
    }
    rect(ctx, color, -4, -6, 3, 12);
    rect(ctx, BRASS, -10, -2, 6, 4);
    rect(ctx, color, -13, -3, 3, 6);
    ctx.restore();
}

function paintProjectile(ctx, projectile, quality) {
    if (projectile.config.type === 'flying_sword') return paintSword(ctx, projectile, quality, true);
    const budget = CONFIG.performance[quality] || CONFIG.performance.low;
    const trail = projectile.trail.slice(-budget.pixelTrailSteps);
    ctx.globalAlpha = 0.48;
    for (let i = 0; i < trail.length; i++) {
        const { x, y } = trail[i];
        rect(ctx, '#f2c88b', x - 1, y - 1, 2 + Math.floor(i / 4), 2 + Math.floor(i / 4));
    }
    ctx.globalAlpha = 1;
    const token = getAmmoTokenCanvas(projectile.config, 23);
    const size = Math.max(13, projectile.radius * 2);
    ctx.drawImage(token, projectile.pos.x - size / 2, projectile.pos.y - size / 2, size, size);
}

function paintEffect(ctx, event, reduced) {
    const fade = event.life / event.duration;
    if (event.type === 'beam') {
        if (!event.points?.length) return;
        ctx.globalAlpha = Math.min(1, fade * 2);
        for (const [color, width] of [[event.color, event.width || 7], ['#fff5d0', Math.max(2, event.width / 3)]]) {
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            event.points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        return;
    }
    if (event.type === 'explosion') {
        ctx.globalAlpha = fade;
        ctx.strokeStyle = event.color || RED;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(event.x, event.y, event.radius * (reduced ? 1 : 1 - fade * 0.7), 0, 2 * Math.PI);
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
    }
    if (event.type === 'fire' || event.type === 'wind') {
        rect(ctx, event.type === 'fire' ? GOLD : GREEN, event.x - 3, event.y - 3, 6, 6);
        return;
    }
    const tint = event.type === 'poison' ? GREEN : event.type === 'burn' ? GOLD : RED;
    if (event.type === 'hit' && fade > 0.6) paintTargetBracket(ctx, event.x, event.y, '#fff1ba');
    const feedback = event.damage > 0 ? '−' + (Math.round(event.damage * 10) / 10) : '';
    const prefix = event.type === 'poison' ? '剧毒 ' : event.type === 'burn' ? '灼烧 ' : '';
    const blocked = event.blocked ? '吸收 ' + event.blocked : '';
    const rise = reduced ? 0 : (1 - fade) * 28;
    label(ctx, [prefix + feedback, blocked].filter(Boolean).join(' · '), event.x, event.y - 57 - rise, tint, 17);
    rect(ctx, tint, event.x - 3, event.y - 3, 6, 6);
}

export function drawWorkshopTrial(ctx, arena, point, lastAim, reduced) {
    ctx.imageSmoothingEnabled = false;
    paintBackdrop(ctx);
    const aim = trialAim(arena.slot, point);
    if (arena.waveY != null) {
        const y = arena.waveY;
        rect(ctx, '#2f685e', 18, y - 4, 324, 8);
        rect(ctx, '#b8fbdc', 18, y - 1, 324, 2);
    }
    arena.enemies.forEach(enemy => paintTarget(ctx, arena, enemy));
    paintAim(ctx, aim, point, arena.enemies);
    TRIAL_CANNONS.forEach((_, slot) => paintCannon(ctx, arena, slot, aim, lastAim));
    arena.projectiles.forEach(projectile => paintProjectile(ctx, projectile, arena.perfQualityLevel));
    arena.sonSwords.forEach(sword => paintSword(ctx, sword, arena.perfQualityLevel));
    arena.swordQis.forEach(qi => rect(ctx, BLUE, qi.pos.x - 6, qi.pos.y - 4, 12, 8));
    arena.effects.forEach(event => paintEffect(ctx, event, reduced));
}
