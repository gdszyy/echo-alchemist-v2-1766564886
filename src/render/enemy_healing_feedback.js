import { readEnemyHealing } from '../combat/enemy_healing.js';

// @perf-impact: one source mark and one recipient mark per entity, constant fillRect work; never queued or dropped.
export function drawEnemyHealingFeedback(ctx, enemy, game) {
    if (!game || !enemy.active || enemy.isDead || enemy.hp <= 0) return;
    const state = readEnemyHealing(enemy, game);
    if (!state.receiveFrames && !state.sendFrames) return;
    const x = enemy.pos.x + (enemy._blastOffsetX || 0);
    const y = enemy.pos.y + (enemy.bumpOffsetY || 0) + (enemy._blastOffsetY || 0);
    const right = x + enemy.width / 2 - 3;
    const bottom = y + enemy.height / 2 - 6;
    const left = x - enemy.width / 2 + 3;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    // Bottom rim leaves the centre, top intent and impact-side shield membrane clear.
    ctx.fillStyle = '#071b14';
    if (state.receiveFrames > 0) ctx.fillRect(right - 5, bottom - 4, 9, 9);
    if (state.sendFrames > 0) ctx.fillRect(left - 3, bottom - 4, 10, 9);
    ctx.fillStyle = '#b4f4cb';
    if (state.receiveFrames > 0) {
        ctx.fillRect(right - 3, bottom, 5, 1);
        ctx.fillRect(right - 1, bottom - 2, 1, 5);
    }
    if (state.sendFrames > 0) {
        ctx.fillRect(left, bottom - 2, 1, 5);
        ctx.fillRect(left + 3, bottom - 3, 1, 2);
        ctx.fillRect(left + 3, bottom + 2, 1, 2);
        ctx.fillRect(left + 4, bottom - 1, 1, 3);
    }
    ctx.restore();
}
