// Combat notices share the desktop enemy panel. On touch, prefer the stage's
// letterbox; a short viewport can instead use a clear band above the defence line.
let current = null;

function placeHint(hint, game, stage) {
    const sidebar = document.getElementById('pc-left-combat');
    const host = sidebar?.clientWidth && sidebar.clientHeight ? sidebar : document.body;
    if (hint.parentNode !== host) host.appendChild(hint);
    if (host === sidebar) {
        hint.style.width = '';
        return;
    }
    const board = stage.getBoundingClientRect();
    const width = Math.max(1, Math.min(460, board.width - 12));
    const left = board.left + (board.width - width) / 2;
    hint.style.width = width + 'px';
    hint.style.left = left + 'px';
    const h = hint.offsetHeight;
    let y;
    if (board.top >= h + 4) {
        y = board.top - h - 2;
    } else if (window.innerHeight - board.bottom >= h + 4) {
        y = board.bottom + 2;
    } else {
        const sx = board.width / game.width, sy = board.height / game.height;
        const first = board.top + Math.max(44, (game.combatGridTopY - game.enemyHeight / 2) * sy);
        const last = Math.max(first, board.top + game.defeatLineY * sy - h - 8);
        const occupied = (game.enemies || []).filter(e => e.active && !e.isDead && e.hp > 0).map(e => ({
            left: board.left + (e.pos.x - e.width / 2) * sx,
            right: board.left + (e.pos.x + e.width / 2) * sx,
            top: board.top + (e.pos.y - e.height / 2) * sy,
            bottom: board.top + (e.pos.y + e.height / 2) * sy,
        }));
        const controls = Array.from(document.querySelectorAll('[data-hotspot]'), el => el.getBoundingClientRect())
            .filter(r => r.width && r.height && r.left < left + width && r.right > left);
        const toast = document.getElementById('toast');
        if (toast && Number(getComputedStyle(toast).opacity) > 0) controls.push(toast.getBoundingClientRect());
        let bestArea = Infinity;
        const candidates = [first, last, ...[...occupied, ...controls].flatMap(r => [r.top - h - 4, r.bottom + 4])];
        for (const pos of candidates) {
            if (pos < first || pos > last) continue;
            if (controls.some(r => r.top < pos + h && r.bottom > pos)) continue;
            const area = occupied.reduce((sum, r) =>
                sum + Math.max(0, Math.min(left + width, r.right) - Math.max(left, r.left))
                    * Math.max(0, Math.min(pos + h, r.bottom) - Math.max(pos, r.top)), 0);
            if (area < bestArea) { bestArea = area; y = pos; }
            if (!area) break;
        }
        if (y === undefined) {
            hint.hidden = true; // Keep the reading time for when controls leave the band.
            return;
        }
    }
    hint.style.top = Math.round(y) + 'px';
}

export function showCombatHint(game, text) {
    const stage = typeof document !== 'undefined' && document.getElementById('gameCanvas');
    if (!stage?.getBoundingClientRect || !document.body?.appendChild) return;
    const epoch = game._runLifecycleEpoch;
    if (current && (current.game !== game || current.epoch !== epoch)) current.close();
    if (current) {
        current.queue.push(text);
        return;
    }
    const hint = document.createElement('div');
    hint.className = 'formation-hint';
    hint.setAttribute('role', 'status');
    hint.hidden = true;
    const queue = [text];
    let remaining = 0, lastTick = performance.now();
    const close = () => {
        clearInterval(timer);
        hint.remove();
        current = null;
    };
    const tick = () => {
        const now = performance.now();
        if (!hint.hidden) remaining -= now - lastTick;
        lastTick = now;
        if (game._runLifecycleEpoch !== epoch || game.gameOver || (remaining <= 0 && !queue.length)) {
            close();
            return;
        }
        if (!['combat', 'training'].includes(game.phase) || game.isPaused || game._roundStartBannerActive) {
            hint.hidden = true;
            return;
        }
        if (remaining <= 0) {
            hint.textContent = queue.shift();
            remaining = Math.max(3500, hint.textContent.length * 125);
        }
        hint.hidden = false;
        placeHint(hint, game, stage);
    };
    const timer = setInterval(tick, 250);
    current = { game, epoch, queue, close };
    // Row generation may still add enemies later in the same turn.
    queueMicrotask(() => { if (current?.close === close) tick(); });
}
