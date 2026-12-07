const REGRIND_ACTIONS = {
    open: 'workshop_openRegrind',
    reserve: 'workshop_reserveRegrind',
    cancel: 'workshop_cancelRegrindReservation',
    pack: 'workshop_openPendingPack',
};

export function readRegrindEntry(game) {
    if (game.phase !== 'combat' || typeof game.workshop_getRegrindAvailability !== 'function') {
        return null;
    }
    const state = game.workshop_getRegrindAvailability();
    if (!state) return null;
    return {
        ...state,
        canOpen: state.canOpen === true && typeof game[REGRIND_ACTIONS.open] === 'function',
        canReserve: state.canReserve === true && !state.reserved
            && typeof game[REGRIND_ACTIONS.reserve] === 'function',
        canCancel: state.reserved === true
            && typeof game[REGRIND_ACTIONS.cancel] === 'function',
        canOpenPack: state.canOpenPack === true
            && typeof game[REGRIND_ACTIONS.pack] === 'function',
    };
}

export function useRegrindEntry(game, action) {
    const entry = readRegrindEntry(game);
    if (!entry || game.isPaused || game.gameOver) return false;
    if (action === 'open' && entry.canOpen) return game[REGRIND_ACTIONS.open]() === true;
    if (action === 'reserve' && entry.canReserve) return game[REGRIND_ACTIONS.reserve]() === true;
    if (action === 'cancel' && entry.canCancel) return game[REGRIND_ACTIONS.cancel]() === true;
    if (action === 'pack' && entry.canOpenPack) return game[REGRIND_ACTIONS.pack]() === true;
    return false;
}

function sourceChoice(entry, round) {
    if (entry.canOpen) return { action: 'open', label: '借磨一发', status: '' };
    if (entry.reserved) return { status: '' };
    if (entry.canReserve) return { action: 'reserve', label: '预约下轮借磨', status: '' };
    if (entry.mode === 'missing_origin') return { status: '这批旧弹缺少原料记录' };
    if (entry.mode === 'unavailable') return { status: '本局不能借磨' };
    return { status: entry.readyAt > round
        ? `借磨 · 第 ${entry.readyAt} 回合可用`
        : '借磨 · 等待安全待瞄' };
}

export function createRegrindEntry(game, document, events) {
    let expanded = false;
    let cancelFailed = false;
    let touchRepeat = null;
    const battlefield = document.getElementById('game-container');
    const controls = Array.from(document.querySelectorAll('[data-regrind]')).map(root => ({
        root,
        collapsed: root.querySelector('[data-regrind-collapsed]'),
        expanded: root.querySelector('[data-regrind-expanded]'),
        toggle: root.querySelector('[data-regrind-command="toggle"]'),
        arrived: root.querySelector('[data-regrind-arrived]'),
        back: root.querySelector('[data-regrind-command="back"]'),
        pack: root.querySelector('[data-regrind-command="pack"]'),
        packStatus: root.querySelector('[data-regrind-pack-status]'),
        source: root.querySelector('[data-regrind-command="source"]'),
        cancel: root.querySelector('[data-regrind-command="cancel"]'),
        marbles: root.querySelector('[data-regrind-command="marbles"]'),
        merchant: root.querySelector('[data-regrind-command="merchant"]'),
        sourceStatus: root.querySelector('[data-regrind-source-status]'),
        speed: root.querySelector('[data-regrind-command="speed"]'),
    }));

    function setText(node, text) {
        if (node.textContent !== text) node.textContent = text;
    }

    function update() {
        // [Ver 15.1] 战斗顶栏不再挂载「弹珠商店 / 借磨研磨台」额外工具条，入口已收归炼金工坊大厅第 4 席位。
        // 保持旧 DOM 永远隐藏、绝不触发 body.regrind-mobile 占走画布上方空间。
        expanded = false;
        cancelFailed = false;
        touchRepeat = null;
        if (battlefield && battlefield.inert) battlefield.inert = false;
        document.body?.classList?.remove('regrind-mobile', 'is-regrind-choice-open');
        for (const control of controls) {
            control.root.hidden = true;
            control.root.setAttribute?.('aria-hidden', 'true');
            if (control.collapsed) control.collapsed.hidden = true;
            if (control.expanded) control.expanded.hidden = true;
            if (control.marbles) control.marbles.hidden = true;
            if (control.toggle) control.toggle.hidden = true;
        }
    }

    for (const control of controls) {
        control.root.addEventListener('keydown', event => {
            if (!expanded) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                control.back.click();
            } else if (event.key === 'Tab' && control.root.dataset.regrind === 'mobile') {
                const targets = [...control.expanded.querySelectorAll('button:not([disabled]):not([hidden])')];
                const first = targets[0];
                const last = targets.at(-1);
                if (event.target === (event.shiftKey ? first : last)) {
                    event.preventDefault();
                    (event.shiftKey ? last : first)?.focus();
                }
            }
        });
        control.root.addEventListener('click', event => {
            const button = event.target.closest('button[data-regrind-command]');
            if (!button || game.isPaused || game.gameOver) return;
            const command = button.dataset.regrindCommand;
            if (command === 'toggle') {
                expanded = true;
                update();
                control.back.focus({ preventScroll: true });
            } else if (command === 'back') {
                expanded = false;
                cancelFailed = false;
                update();
                control.toggle.focus({ preventScroll: true });
            } else if (command === 'speed' || command === 'pause') {
                document.getElementById(command === 'speed' ? 'speed-btn' : 'settings-btn')?.click();
                update();
            } else if (command === 'marbles') {
                game.ui_openMarbleShop?.({ returnFocus: button });
            } else if (command === 'merchant') {
                if (game.sys_getRunShopScheduleState?.()?.isActive) {
                    button.focus({ preventScroll: true });
                    document.getElementById('run-shop-status-open')?.click();
                }
            } else {
                const action = command === 'source' ? button.dataset.action : command;
                const touch = event.pointerType === 'touch';
                if (touch && touchRepeat?.action === action && event.timeStamp < touchRepeat.until) return;
                const applied = useRegrindEntry(game, action);
                if (action === 'cancel') cancelFailed = !applied;
                if (applied && (action === 'open' || action === 'pack')) expanded = false;
                if (applied && touch && (action === 'reserve' || action === 'cancel')) {
                    // The next action occupies the same spot after a successful tap.
                    // Suppress a second touch in the same double-tap gesture.
                    touchRepeat = { action: action === 'cancel' ? 'reserve' : 'cancel', until: event.timeStamp + 400 };
                }
                update();
                if (action === 'cancel' && expanded) {
                    const next = !control.cancel.hidden ? control.cancel
                        : control.source.dataset.action === 'reserve' ? control.source : control.back;
                    next.focus({ preventScroll: true });
                } else if (applied && action === 'reserve' && expanded) {
                    (control.cancel.hidden ? control.back : control.cancel).focus({ preventScroll: true });
                }
            }
        });
    }
    events.on('workshop:availability', update);
    update();
    return { update };
}
