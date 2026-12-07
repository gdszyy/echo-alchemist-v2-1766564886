/**
 * src/pixel/hud_hotspots.js — 画布 HUD 的透明 DOM 热区
 *
 * 画布负责外观；可点区域生成同位置的透明 <button>：
 * - 键盘可聚焦、带 aria-label（不可用时 aria-disabled + 原因）；
 * - 点击复用原有处理函数：target 选择器 → 触发原 DOM 按钮的 click()，或直接调用 action；
 * - mousedown / touchstart 不冒泡，避免同时触发画布瞄准。
 * 只有可操作项生成按钮；纯信息项（info）仅用于读屏摘要。
 * @module pixel/hud_hotspots
 */

let _root = null;
const _nodes = new Map();
let _lastSig = '';

function ensureRoot() {
    if (_root && _root.isConnected) return _root;
    const container = typeof document !== 'undefined' ? document.getElementById('game-container') : null;
    if (!container) return null;
    _root = document.createElement('div');
    _root.id = 'px-hud-hotspots';
    _root.setAttribute('aria-label', '战斗操作');
    container.appendChild(_root);
    return _root;
}

function makeButton(item) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'px-hotspot';
    // [v9] 炮台区域手势分流：不再在 mousedown/touchstart 粗暴阻断冒泡导致无法拖拽瞄准，
    // 仅当位移 < 8px 时识别为短按点击，拖出 >= 8px 时自动吞掉误触 click 让画布瞄准接管。
    let downX = 0, downY = 0, dragged = false, activePointer = false;
    const isCannonArea = () => {
        const id = b.__item?.id || '';
        return id === 'chamber' || id === 'chamberGlass' || id === 'cycleAmmo' || id === 'nextBulletDetail';
    };
    const forwardToCanvas = (type, clientX, clientY, buttons = 1) => {
        const canvas = document.getElementById('gameCanvas');
        if (!canvas) return;
        try {
            canvas.dispatchEvent(new MouseEvent(type, {
                clientX, clientY, buttons, bubbles: false, cancelable: true,
            }));
        } catch { /* ignore synthetic event failure */ }
    };
    const cleanupWin = () => {
        activePointer = false;
        window.removeEventListener('mousemove', onWinMove);
        window.removeEventListener('mouseup', onWinUp);
        window.removeEventListener('touchmove', onWinTouchMove);
        window.removeEventListener('touchend', onWinUp);
        window.removeEventListener('touchcancel', onWinUp);
    };
    const promoteToDrag = (cx, cy, buttons = 1) => {
        if (dragged) return;
        dragged = true;
        // #px-hud-hotspots 是 #gameCanvas 兄弟节点：仅在真实拖拽 >=8px 时才把起手交给画布，短按仍纯走按钮点击
        forwardToCanvas('mousedown', downX, downY, buttons);
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, buttons, bubbles: false }));
    };
    const onWinMove = (e) => {
        if (!activePointer) return;
        if (!e.buttons) { cleanupWin(); return; }
        if (Math.hypot(e.clientX - downX, e.clientY - downY) >= 8) {
            promoteToDrag(e.clientX, e.clientY, e.buttons);
            cleanupWin();
        }
    };
    const onWinTouchMove = (e) => {
        if (!activePointer) return;
        const t = e.touches?.[0];
        if (!t) return;
        if (Math.hypot(t.clientX - downX, t.clientY - downY) >= 8) {
            promoteToDrag(t.clientX, t.clientY, 1);
            cleanupWin();
        }
    };
    const onWinUp = () => cleanupWin();

    b.addEventListener('mousedown', (e) => {
        downX = e.clientX; downY = e.clientY; dragged = false;
        if (!isCannonArea()) {
            e.stopPropagation();
        } else {
            activePointer = true;
            window.addEventListener('mousemove', onWinMove);
            window.addEventListener('mouseup', onWinUp);
        }
    });
    b.addEventListener('touchstart', (e) => {
        const t = e.touches?.[0];
        if (t) { downX = t.clientX; downY = t.clientY; dragged = false; }
        if (!isCannonArea()) {
            e.stopPropagation();
        } else if (t) {
            activePointer = true;
            window.addEventListener('touchmove', onWinTouchMove, { passive: true });
            window.addEventListener('touchend', onWinUp);
            window.addEventListener('touchcancel', onWinUp);
        }
    }, { passive: true });
    b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dragged) { dragged = false; return; }
        const cur = b.__item;
        if (!cur || cur.disabled) return;
        if (typeof cur.action === 'function') {
            cur.action(e);
        } else if (cur.target) {
            const el = document.querySelector(cur.target);
            if (el) el.click();
        }
    });
    return b;
}

export function openCombatRunes(game, event) {
    if (game.phase !== 'combat' || game.isPaused || game.gameOver) return false;
    const trigger = event?.currentTarget;
    trigger?.focus({ preventScroll: true });
    game.ui_openRuneLauncher();
    const pc = document.body.classList.contains('pc-mode');
    if (pc) {
        const panel = document.getElementById('phase-rune-launcher');
        if (panel && trigger) {
            const returnFromPanel = key => {
                if (key.key !== 'Escape') return;
                key.preventDefault();
                trigger.focus({ preventScroll: true });
            };
            const clearOnLeave = focus => {
                if (panel.contains(focus.relatedTarget)) return;
                panel.removeEventListener('keydown', returnFromPanel);
                panel.removeEventListener('focusout', clearOnLeave);
            };
            panel.addEventListener('keydown', returnFromPanel);
            panel.addEventListener('focusout', clearOnLeave);
        }
        document.getElementById('rune-tab-launcher')?.focus({ preventScroll: true });
    } else if (event?.detail > 0) {
        // A second touch at the old button position can now hit the dialog.
        const { clientX, clientY } = event;
        const events = ['pointerdown', 'touchstart', 'click'];
        const suppressRepeat = repeat => {
            const dialog = document.getElementById('phase-rune-launcher');
            const point = repeat.changedTouches?.[0] || repeat;
            if (dialog?.getAttribute('aria-hidden') !== 'false' || (repeat.detail === 0 && repeat.type === 'click')
                || Math.hypot(point.clientX - clientX, point.clientY - clientY) > 14) return;
            repeat.preventDefault();
            repeat.stopImmediatePropagation();
        };
        events.forEach(type => document.addEventListener(type, suppressRepeat, { capture: true, passive: false }));
        window.setTimeout(() => {
            events.forEach(type => document.removeEventListener(type, suppressRepeat, true));
        }, 350);
    }
    return true;
}

/**
 * @param {object} game
 * @param {Array<{id:string,x:number,y:number,w:number,h:number,label:string,target?:string,action?:Function,disabled?:boolean,info?:boolean}>} items 缓冲像素坐标
 */
export function syncHotspots(game, items) {
    const root = ensureRoot();
    if (!root) return;
    const width = game.canvas.width;
    const height = game.canvas.height;
    const actionable = items.filter((it) => !it.info);
    const sig = `${width}x${height}|` + actionable.map((it) => `${it.id}:${it.x},${it.y},${it.w},${it.h},${it.disabled ? 1 : 0},${it.label}`).join('|');
    // 每帧刷新 action 闭包（技能对象可能换了），位置/文案只在变化时写 DOM
    for (const it of actionable) {
        const node = _nodes.get(it.id);
        if (node) node.__item = it;
    }
    if (sig === _lastSig) return;
    _lastSig = sig;
    const keep = new Set();
    for (const it of actionable) {
        keep.add(it.id);
        let node = _nodes.get(it.id);
        if (!node) {
            node = makeButton(it);
            _nodes.set(it.id, node);
            root.appendChild(node);
        }
        node.__item = it;
        node.style.left = `${it.x / width * 100}%`;
        node.style.top = `${it.y / height * 100}%`;
        node.style.width = `${it.w / width * 100}%`;
        node.style.height = `${it.h / height * 100}%`;
        node.setAttribute('aria-label', it.label);
        node.title = it.label;
        node.setAttribute('aria-disabled', it.disabled ? 'true' : 'false');
        node.dataset.hotspot = it.id;
    }
    for (const [id, node] of _nodes) {
        if (!keep.has(id)) {
            node.remove();
            _nodes.delete(id);
        }
    }
}
