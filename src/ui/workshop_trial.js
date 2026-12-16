import { shotDescription } from '../combat/emplacement_load.js';
import { createWorkshopTrial, isTrialTrigger, TRIAL_CANNONS, TRIAL_CANNON_Y, TRIAL_HEIGHT, TRIAL_WIDTH, trialAim, trialRecipeLimit } from '../workshop_trial.js';
import { drawWorkshopTrial } from '../workshop_trial_render.js';

const sessions = new WeakMap();
const FIXED_FRAME_MS = 1000 / 60;
const NORMAL_SPEED = 1.0;
const FAST_SPEED = 2.5;
const SKIP_STEPS = 24;
const OLD_BOARD_EXIT_MS = 140;
const TRIAL_BOARD_ENTRY_MS = 220;
const FLIP_FALLBACK_MS = 120;
const STYLESHEET_DEADLINE_MS = 6000;
const STYLESHEET_ALERT_ID = 'workshop-trial-load-alert';
const TRIAL_ENTRY_SELECTOR = '#workshop-hud [data-workshop-action="regrind-trial"]';
const formatDamage = value => String(Math.round(value * 10) / 10);
const selected = (button, value) => button.setAttribute('aria-pressed', String(value));

function addStylesheet() {
    const previous = document.getElementById('workshop-trial-css');
    if (previous && previous.dataset.failed !== 'true') return previous;
    const attempt = Number(previous?.dataset.attempt || 0) + 1;
    previous?.remove();
    const link = document.createElement('link');
    link.id = 'workshop-trial-css';
    link.rel = 'stylesheet';
    const href = new URL('./workshop_trial.css', import.meta.url);
    if (attempt > 1) href.searchParams.set('retry', String(attempt));
    link.href = href.href;
    link.dataset.attempt = String(attempt);
    link.addEventListener('error', () => { link.dataset.failed = 'true'; }, { once: true });
    document.head.append(link);
    return link;
}

function stopStylesheetWait(session) {
    session.styleWait?.abort();
    session.styleWait = null;
    if (session.styleDeadline != null) {
        clearTimeout(session.styleDeadline);
        session.styleDeadline = null;
    }
}

function handleStylesheetFailure(session, game, stylesheet) {
    if (sessions.get(game) !== session) return;
    stylesheet.dataset.failed = 'true';
    game.workshop_closeTrial();
    const fusionEntry = session.invoker?.isConnected && session.invoker.matches?.('[data-fusion="trial"], .ammo-fusion-entry');
    const entry = fusionEntry ? session.invoker : document.querySelector(TRIAL_ENTRY_SELECTOR);
    if (!entry) return;
    const alert = document.createElement('p');
    alert.id = STYLESHEET_ALERT_ID;
    alert.className = 'workshop-hint';
    alert.setAttribute('role', 'alert');
    alert.textContent = '试射台未加载，请重试。';
    (entry.closest('.workshop-actions') || entry).before(alert);
}

function captureGrindingBoard(source) {
    const rect = source?.getBoundingClientRect?.();
    if (!source?.width || !source.height || !rect?.width || !rect.height) return null;
    const snapshot = document.createElement('canvas');
    snapshot.className = 'workshop-trial__flip-snapshot';
    snapshot.setAttribute('aria-hidden', 'true');
    snapshot.width = source.width;
    snapshot.height = source.height;
    Object.assign(snapshot.style, {
        left: rect.left + 'px',
        top: rect.top + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
    });
    const ctx = snapshot.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0);
    return snapshot;
}

function finishFlip(session) {
    if (!session.flipPending) return;
    session.flipPending = false;
    session.snapshot?.remove();
    session.root.removeAttribute('data-flipping');
    session.controls.slots[session.arena.slot]?.focus({ preventScroll: true });
}

function applyFlip(session) {
    const { root, snapshot } = session;
    if (!snapshot) return;
    root.setAttribute('data-flipping', '');
    root.style.setProperty('--trial-flip-out', OLD_BOARD_EXIT_MS + 'ms');
    root.style.setProperty('--trial-flip-in', TRIAL_BOARD_ENTRY_MS + 'ms');
    root.append(snapshot);
    snapshot.addEventListener('animationend', () => snapshot.remove(), { once: true });
    root.querySelector('.workshop-trial__stage').addEventListener('animationend', () => finishFlip(session), { once: true });
}

function buildDialog() {
    const root = document.createElement('dialog');
    root.id = 'workshop-trial';
    root.className = 'workshop-trial';
    root.setAttribute('aria-labelledby', 'workshop-trial-title');
    root.innerHTML = `
        <header class="workshop-trial__header">
            <h2 id="workshop-trial-title">试射台</h2>
            <div class="workshop-trial__meters" role="group" aria-label="本次试射，含自动结算伤害">
                <span>总伤<strong data-view="damage">0</strong></span>
                <span>命中<strong data-view="hits">0</strong></span>
                <span><span data-view="delta-label">新 − 旧</span><strong data-view="delta">—</strong></span>
            </div>
            <button type="button" data-trial="close">返回结算</button>
        </header>
        <div class="workshop-trial__body">
            <div class="workshop-trial__stage">
                <canvas width="${TRIAL_WIDTH}" height="${TRIAL_HEIGHT}" tabindex="0"
                    aria-label="试射盘面。点盘面按方向试射，方向键瞄准，空格或回车试射。"></canvas>
                <div class="workshop-trial__cannons" role="group" aria-label="点击炮位试射">
                    ${TRIAL_CANNONS.map((_, index) => `
                        <button type="button" data-trial="slot" data-slot="${index}">
                            <span class="workshop-trial__slot-trait"><b>${index + 1}</b><span data-slot-view="trait"></span></span>
                            <span class="workshop-trial__slot-stats" data-slot-view="stats"></span>
                            <span class="workshop-trial__slot-burst" data-slot-view="burst"></span>
                        </button>`).join('')}
                </div>
            </div>
            <div class="workshop-trial__rail">
                <div class="workshop-trial__selection">
                    <div class="workshop-trial__row" role="group" aria-label="对比配方">
                        <button type="button" data-trial="use-new">新弹</button>
                        <button type="button" data-trial="use-old">旧弹</button>
                    </div>
                    <div class="workshop-trial__row" role="group" aria-label="靶场操作">
                        <button type="button" class="workshop-trial__scan" data-trial="wave">结算波</button>
                        <button type="button" data-trial="demo">毒火示范</button>
                        <button type="button" data-trial="reset">重置靶</button>
                    </div>
                </div>
                <p class="workshop-trial__status" role="status" data-view="status"></p>
                <details class="workshop-trial__recipe">
                    <summary data-view="recipe-title"></summary>
                    <div class="workshop-trial__recipe-body">
                        <p data-view="recipe"></p>
                        <p class="workshop-trial__compare" data-view="compare" hidden></p>
                    </div>
                </details>
                <div class="workshop-trial__row workshop-trial__playback" role="group" aria-label="播放控制">
                    <button type="button" data-trial="speed" aria-pressed="false">1×</button>
                    <button type="button" data-trial="pause" aria-pressed="false">暂停</button>
                    <button type="button" data-trial="skip">跳过</button>
                </div>
            </div>
        </div>
        <footer class="workshop-trial__row workshop-trial__decisions" hidden>
            <button type="button" class="workshop-trial__scan" data-trial="confirm">装填新弹</button>
            <button type="button" data-trial="keep">保留旧弹</button>
        </footer>`;
    for (const button of root.querySelectorAll('button')) button.classList.add('alch-btn');
    root.querySelector('.workshop-trial__recipe').open = window.matchMedia('(min-width: 581px) and (min-height: 640px)').matches;
    return root;
}

function summarize(session) {
    const { arena, hint } = session;
    if (hint) return hint;
    if (arena.activity === 'wave') return '正在结算靶上状态';
    if (arena.activity === 'shot') return '第 ' + (arena.firedSourceSlot + 1) + ' 槽试射中 · 点炮位或盘面可重射';
    if (!arena.enemies.some(enemy => enemy.active)) return '靶已全部击毁 · 再次试射自动补靶';
    if (arena.lastWave) {
        const outcome = arena.lastWave
            .filter(result => result.poison || result.burn)
            .map(result => result.target + ' 号靶 ' + [result.poison && '剧毒 −' + formatDamage(result.poison),
                result.burn && '灼烧 −' + formatDamage(result.burn)].filter(Boolean).join('、'));
        if (outcome.length) return outcome.join(' · ');
        if (!arena.autoWave) return '本轮无持续伤害';
    }
    if (!session.shot) return '点炮位试射，或拖动瞄准后松开发射';
    if (session.shot.incomplete) return '30 秒观察结束 · 余剑未结算';
    if (!session.shot.hits) return '未命中 · 重新瞄准试射';
    return arena.stats.blocked ? '护盾吸收 ' + formatDamage(arena.stats.blocked) : '试射完成 · 点炮位可再次试射';
}

function writeText(node, text) {
    if (node.textContent !== text) node.textContent = text;
}

// 仅整枪完成后保留对照值。手动结算波和中途被替换的残弹都不计入下一枪。
function updateMeters(session) {
    const { arena, shot, views, history, comparison } = session;
    if (shot && !shot.finished) {
        const wave = arena.autoWave ? arena.wave?.results || arena.lastWave : null;
        const statusLoss = wave?.reduce((sum, target) => sum + target.poison + target.burn, 0) || 0;
        shot.damage = arena.stats.damage + statusLoss;
        shot.hits = arena.stats.hits;
        if (!arena.busy) {
            shot.finished = true;
            shot.incomplete = arena.result[arena.side]?.incomplete;
            if (!shot.incomplete) history[arena.side][shot.sourceSlot] = shot;
        }
    }
    writeText(views.damage, formatDamage(shot?.damage || 0));
    writeText(views.hits, String(shot?.hits || 0));
    let delta = null;
    if (shot && !shot.incomplete && comparison) {
        const difference = arena.side === 'new' ? shot.damage - comparison.damage : comparison.damage - shot.damage;
        delta = Math.round(difference * 10) / 10;
    }
    writeText(views.delta, delta == null ? '—' : (delta > 0 ? '+' : '') + delta);
    const sign = delta > 0 ? 'gain' : delta < 0 ? 'loss' : '';
    if (views.delta.dataset.sign !== sign) views.delta.dataset.sign = sign;
}

function renderControls(session) {
    const { arena, controls, pause, skip, views } = session;
    selected(controls['use-new'], arena.side === 'new');
    selected(controls['use-old'], arena.side === 'old');
    writeText(controls['use-new'], (arena.side === 'new' ? '✓ ' : '') + session.sideNames.new);
    writeText(controls['use-old'], (arena.side === 'old' ? '✓ ' : '') + session.sideNames.old);
    controls['use-new'].disabled = !arena.slots.new.some(Boolean);
    controls['use-old'].disabled = !arena.slots.old.some(Boolean);
    const noTargets = !arena.enemies.some(enemy => enemy.active);
    controls.wave.disabled = arena.busy || noTargets;
    controls.skip.disabled = !arena.busy || skip;
    controls.pause.textContent = pause ? '继续' : '暂停';
    selected(controls.pause, pause);
    controls.speed.textContent = session.speed === NORMAL_SPEED ? '1×' : '快进 ' + FAST_SPEED + '×';
    controls.speed.setAttribute('aria-label', session.speed === NORMAL_SPEED ? '当前 1 倍，切换快进 2.5 倍' : '当前 2.5 倍，恢复 1 倍');
    selected(controls.speed, session.speed !== NORMAL_SPEED);
    controls.slots.forEach((button, index) => {
        const shot = arena.currentSlots[index];
        const number = (shot?.sourceSlot ?? index) + 1;
        const enabled = isTrialTrigger(shot);
        const carrier = shot?.releasesWith;
        const traitText = carrier == null ? '空槽' : '内芯 · 随' + (carrier + 1) + '槽';
        const description = '第 ' + number + ' 槽，' + (enabled ? shotDescription(shot) : traitText);
        button.disabled = !enabled;
        selected(button, arena.slot === index);
        const action = enabled ? '试射' + description : description;
        button.setAttribute('aria-label', action);
        button.title = action;
        writeText(button.querySelector('b'), String(number));
        const { trait = traitText, stats, burst } = shot?.compact || {};
        writeText(button.querySelector('[data-slot-view="trait"]'), trait);
        const statsView = button.querySelector('[data-slot-view="stats"]');
        statsView.hidden = !stats;
        writeText(statsView, stats || '');
        const burstView = button.querySelector('[data-slot-view="burst"]');
        burstView.hidden = !burst;
        writeText(burstView, burst || '');
    });
    const shot = arena.currentSlots[arena.slot];
    const limit = trialRecipeLimit(shot, arena);
    writeText(views['recipe-title'], shot ? '配方详情' : '空槽');
    writeText(views.recipe, shot ? [shotDescription(shot), limit].filter(Boolean).join('。') : '');
    const otherSide = arena.side === 'new' ? 'old' : 'new';
    const other = session.history[otherSide][shot?.sourceSlot];
    session.comparison = other;
    views.compare.hidden = !other;
    if (other) writeText(views.compare, session.sideNames[otherSide] + '同槽上次总伤 ' + formatDamage(other.damage) + ' · 重置靶后可从满血比较');
    updateMeters(session);
    writeText(views.status, summarize(session));
}

function clearTrial(session, resetTargets = false, demo = false) {
    const { arena } = session;
    const { enemies, frames, combatRandom } = arena;
    // 引擎 reset 统一清除连射、派生剑、延时任务和激光。换炮时保留活靶和模拟时钟，
    // 已击毁的靶由引擎 fire 在下一枪前按原位补回。
    const hasTargets = enemies.some(enemy => enemy.active);
    if (resetTargets || arena.busy || !hasTargets) {
        arena.reset(demo);
        if (!resetTargets && hasTargets) {
            arena.enemies = enemies;
            arena.frames = frames;
            arena.combatRandom = combatRandom;
        }
    }
    session.shot = null;
    session.skip = false;
    session.accumulator = 0;
    session.lastAim = null;
}

function useSlot(session, slot) {
    if (!isTrialTrigger(session.arena.currentSlots[slot])) return;
    fire(session, session.arena.aimPoint(slot, session.manualPoint), slot);
}

function pointOnCanvas(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX >= rect.right
        || event.clientY < rect.top || event.clientY >= rect.bottom) return null;
    return {
        x: (event.clientX - rect.left) * TRIAL_WIDTH / rect.width,
        y: (event.clientY - rect.top) * TRIAL_HEIGHT / rect.height,
    };
}

function fire(session, point, slot = session.arena.slot) {
    const { arena } = session;
    if (session.pause || session.flipPending || !isTrialTrigger(arena.currentSlots[slot])) return;
    const aim = trialAim(slot, point);
    session.point = point;
    if (!aim) {
        session.hint = '点上方试射';
        renderControls(session);
        return;
    }
    clearTrial(session);
    session.hint = '';
    if (arena.fireFromSlot(slot, point)?.fired) {
        session.shot = { sourceSlot: arena.firedSourceSlot };
        session.lastAim = { slot, aim };
    }
    renderControls(session);
}

function bindPointer(session) {
    const { canvas } = session;
    let pressed = null;
    let leftStage = false;
    canvas.addEventListener('pointerdown', event => {
        if (session.flipPending || session.pause || !event.isPrimary || event.button !== 0 || pressed !== null) return;
        const point = pointOnCanvas(canvas, event);
        if (!point) return;
        pressed = event.pointerId;
        leftStage = false;
        canvas.setPointerCapture(pressed);
        session.point = point;
    });
    canvas.addEventListener('pointermove', event => {
        if (!event.isPrimary) return;
        if (event.pointerType === 'mouse' || pressed === event.pointerId) {
            const point = pointOnCanvas(canvas, event);
            if (!point && pressed === event.pointerId) leftStage = true;
            session.point = point;
        }
    });
    canvas.addEventListener('pointerleave', () => {
        if (pressed === null) session.point = session.arena.aimPoint(session.arena.slot, session.manualPoint);
    });
    canvas.addEventListener('pointerup', event => {
        if (pressed !== event.pointerId) return;
        pressed = null;
        const point = pointOnCanvas(canvas, event);
        if (!point || leftStage || session.pause) return;
        const cannon = TRIAL_CANNONS.findIndex(x => Math.abs(point.x - x) <= 42 && point.y >= TRIAL_CANNON_Y - 20);
        if (cannon >= 0) return useSlot(session, cannon);
        if (trialAim(session.arena.slot, point)) session.manualPoint = point;
        fire(session, point);
    });
    const cancel = event => {
        if (pressed !== event.pointerId) return;
        pressed = null;
        session.point = null;
    };
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
}

function bindKeys(session) {
    const leftOrRight = { ArrowLeft: -1, ArrowRight: 1 };
    const upOrDown = { ArrowUp: -1, ArrowDown: 1 };
    session.root.addEventListener('keydown', event => {
        event.stopPropagation();
        if (session.flipPending && event.key !== 'Escape') {
            event.preventDefault();
            return;
        }
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        if (/^[1-3]$/.test(event.key)) {
            event.preventDefault();
            if (event.repeat) return;
            const slot = Number(event.key) - 1;
            useSlot(session, slot);
            if (!session.controls.slots[slot].disabled) session.controls.slots[slot].focus({ preventScroll: true });
            return;
        }
        if (event.key in leftOrRight || event.key in upOrDown) {
            event.preventDefault();
            const aim = session.point || session.arena.aimPoint();
            if (!aim) return;
            const x = Math.max(18, Math.min(TRIAL_WIDTH - 18, aim.x + (leftOrRight[event.key] || 0) * 16));
            const y = Math.max(64, Math.min(TRIAL_CANNON_Y - 28, aim.y + (upOrDown[event.key] || 0) * 16));
            session.point = { x, y };
            session.manualPoint = session.point;
            return;
        }
        const slotControl = event.target.matches('[data-trial="slot"]');
        const aimControl = event.target === session.canvas || slotControl;
        if (aimControl && (event.key === ' ' || event.key === 'Enter')) {
            event.preventDefault();
            if (event.repeat) return;
            if (slotControl) useSlot(session, Number(event.target.dataset.slot));
            else fire(session, session.point || session.arena.aimPoint());
        }
    });
}

function bindControls(session, game, options) {
    const { arena, root } = session;
    function switchSide(side) {
        if (arena.side === side) return;
        clearTrial(session);
        arena.selectSide(side);
        session.point = arena.aimPoint(arena.slot, session.manualPoint);
    }
    const actions = {
        close: () => game.workshop_closeTrial(),
        'use-new': () => switchSide('new'),
        'use-old': () => switchSide('old'),
        slot: control => useSlot(session, Number(control.dataset.slot)),
        wave: () => arena.startWave(),
        reset: () => clearTrial(session, true),
        demo: () => { clearTrial(session, true, true); session.hint = '三个靶分别预置中毒、过热与冰冻中毒'; },
        speed: () => { session.speed = session.speed === NORMAL_SPEED ? FAST_SPEED : NORMAL_SPEED; },
        pause: () => {
            session.pause = !session.pause;
            session.accumulator = 0;
            const hint = summarize(session);
            if (session.pause) session.hint = '已暂停 · ' + hint;
        },
        skip: () => { if (arena.busy) { session.skip = true; session.pause = false; } },
        confirm: () => game.workshop_closeTrial(options.onConfirm),
        keep: () => game.workshop_closeTrial(options.onKeep),
    };
    root.querySelector('[data-trial="confirm"]').hidden = !options.onConfirm;
    root.querySelector('[data-trial="keep"]').hidden = !options.onKeep || !arena.slots.old.some(Boolean);
    root.querySelector('.workshop-trial__decisions').hidden = !options.onConfirm && !options.onKeep;
    root.addEventListener('click', event => {
        const button = event.target.closest('button[data-trial]');
        if (!button || button.disabled) return;
        if (session.flipPending && button.dataset.trial !== 'close') return;
        session.hint = '';
        actions[button.dataset.trial]?.(button);
        if (sessions.get(game) === session) renderControls(session);
    });
    root.addEventListener('cancel', event => {
        event.preventDefault();
        game.workshop_closeTrial();
    });
    root.addEventListener('close', () => { if (sessions.get(game) === session) game.workshop_closeTrial(); });
    bindKeys(session);
    bindPointer(session);
}

function animate(session, timestamp) {
    if (!session.root.open) return;
    if (session.flipPending && timestamp >= session.flipDeadline) finishFlip(session);
    const delta = session.previous == null ? 0 : Math.min(80, timestamp - session.previous);
    session.previous = timestamp;
    const before = session.arena.activity;
    if (!session.pause) {
        session.accumulator += delta * session.speed;
        const steps = session.skip ? SKIP_STEPS : Math.floor(session.accumulator / FIXED_FRAME_MS);
        session.accumulator %= FIXED_FRAME_MS;
        for (let i = 0; i < steps; i++) {
            session.arena.step();
            if (session.skip && !session.arena.busy) break;
        }
    }
    if (!session.arena.busy) session.skip = false;
    if (before !== session.arena.activity) renderControls(session);
    else if (session.arena.busy && !session.pause) updateMeters(session);
    drawWorkshopTrial(session.ctx, session.arena, session.point, session.lastAim, session.reduceMotion);
    session.frame = requestAnimationFrame(next => animate(session, next));
}

function presentTrial(session, game) {
    if (sessions.get(game) !== session) return;
    const { root, arena, ctx, reduceMotion } = session;
    stopStylesheetWait(session);
    session.snapshot = reduceMotion ? null : captureGrindingBoard(game.canvas);
    session.flipPending = !!session.snapshot;
    session.flipDeadline = performance.now() + OLD_BOARD_EXIT_MS + TRIAL_BOARD_ENTRY_MS + FLIP_FALLBACK_MS;
    applyFlip(session);
    document.body.append(root);
    renderControls(session);
    drawWorkshopTrial(ctx, arena, session.point, session.lastAim, reduceMotion);
    root.showModal();
    if (!session.flipPending) session.controls.slots[arena.slot]?.focus({ preventScroll: true });
    session.frame = requestAnimationFrame(timestamp => animate(session, timestamp));
}

export const workshop_trial_system = {
    workshop_preloadTrial() {
        if (typeof document !== 'undefined') addStylesheet();
    },

    workshop_openTrial(options = {}) {
        if (sessions.has(this)) return false;
        const arena = createWorkshopTrial(this, options);
        if (!arena.available || typeof document === 'undefined') return false;
        document.getElementById(STYLESHEET_ALERT_ID)?.remove();
        const stylesheet = addStylesheet();
        const root = buildDialog();
        if (options.fusion) root.querySelector('[data-trial="close"]').textContent = '返回合成';
        const canvas = root.querySelector('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        const controls = Object.fromEntries([...root.querySelectorAll('[data-trial]')].map(control => [control.dataset.trial, control]));
        controls.slots = [...root.querySelectorAll('[data-trial="slot"]')];
        const views = Object.fromEntries([...root.querySelectorAll('[data-view]')].map(view => [view.dataset.view, view]));
        if (options.fusion) views['delta-label'].textContent = '后 − 前';
        const invoker = document.activeElement;
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const session = {
            root, canvas, ctx, arena, controls, views, invoker, onClose: options.onClose,
            sideNames: options.fusion ? { new: '合成后', old: '合成前' } : { new: '新弹', old: '旧弹' },
            speed: NORMAL_SPEED, pause: false, skip: false, previous: null, accumulator: 0,
            history: { new: [], old: [] }, shot: null, comparison: null,
            point: arena.aimPoint(), manualPoint: null, lastAim: null, hint: '',
            reduceMotion,
        };
        bindControls(session, this, options);
        sessions.set(this, session);
        session.pauseToken = this.sys_acquirePauseLease?.('workshop_trial');
        if (stylesheet.sheet) {
            presentTrial(session, this);
        } else {
            session.styleWait = new AbortController();
            const listener = { once: true, signal: session.styleWait.signal };
            const fail = () => handleStylesheetFailure(session, this, stylesheet);
            stylesheet.addEventListener('load', () => presentTrial(session, this), listener);
            stylesheet.addEventListener('error', fail, listener);
            session.styleDeadline = setTimeout(fail, STYLESHEET_DEADLINE_MS);
        }
        return true;
    },

    workshop_closeTrial(afterClose) {
        const session = sessions.get(this);
        if (!session) return false;
        sessions.delete(this);
        stopStylesheetWait(session);
        if (session.frame != null) cancelAnimationFrame(session.frame);
        if (session.root.open) session.root.close();
        session.root.remove();
        if (session.pauseToken != null) this.sys_releasePauseLease?.(session.pauseToken);
        session.onClose?.();
        if (!afterClose) {
            const returnControl = session.invoker?.isConnected ? session.invoker
                : document.querySelector(TRIAL_ENTRY_SELECTOR);
            returnControl?.focus({ preventScroll: true });
        }
        afterClose?.();
        return true;
    },

    workshop_trialActive() {
        return sessions.has(this);
    },
};
