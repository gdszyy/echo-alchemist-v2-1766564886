import { eventBus, EVENT_TYPES } from '../event_bus.js';
import {
    hasSeenFeatureTip, isOnboardingActive, markFeatureTipSeen, plainTipText,
} from '../ui/progressive_disclosure.js';

let game = null;
let active = null;
let subscriptions = [];

function cleanText(value, limit) {
    return Array.from(plainTipText(value)).slice(0, limit).join('');
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
}

export function dismissActive() {
    if (!active) return;
    const previous = active;
    active = null;
    previous.cleanup?.();
    previous.layer.remove();
}

export function unmount() {
    dismissActive();
    for (const unsubscribe of subscriptions) unsubscribe();
    subscriptions = [];
    game = null;
}

export function mount(nextGame) {
    if (game === nextGame && isOnboardingActive(game)) return onboardingDirector;
    unmount();
    if (!isOnboardingActive(nextGame)) return null;
    game = nextGame;
    subscriptions = [
        eventBus.on(EVENT_TYPES.UI_AMMO_FIRED, () => {
            if (active?.kind === 'ribbon' && active.round === 1) dismissActive();
        }),
        eventBus.on(EVENT_TYPES.PHASE_CHANGED, dismissActive),
    ];
    return onboardingDirector;
}

function present(id, kind, content) {
    const round = Number(game?.round) || 1;
    const key = 'onboarding:' + id;
    if (!isOnboardingActive(game) || round >= 5) {
        dismissActive();
        return false;
    }
    if (!id || hasSeenFeatureTip(game, key)) return false;
    dismissActive();
    const layer = element('div', 'alch-onboard-layer');
    layer.dataset.onboardId = id;
    layer.setAttribute('role', 'status');
    layer.append(content);
    document.body.append(layer);
    active = { layer, kind, round };
    markFeatureTipSeen(game, key, { persist: false });
    return true;
}

function addAction(panel, label, callback) {
    const text = cleanText(label, 10);
    if (!text) return;
    const button = element('button', 'alch-onboard-action', text);
    button.type = 'button';
    for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup']) {
        button.addEventListener(type, event => event.stopPropagation());
    }
    button.addEventListener('click', event => {
        event.stopPropagation();
        if (!active?.layer.contains(button)) return;
        dismissActive();
        callback?.();
    });
    panel.append(button);
}

export function showRibbon({ id, text, actionLabel = null, onAction = null, placement = 'top' }) {
    const message = cleanText(text, 28);
    if (!message || typeof document === 'undefined' || !document.body) return false;
    const ribbon = element('aside', 'alch-onboard-ribbon');
    if (placement === 'bottom') ribbon.classList.add('is-bottom');
    ribbon.append(element('span', 'alch-onboard-copy', message));
    addAction(ribbon, actionLabel, onAction);
    return present(id, 'ribbon', ribbon);
}

function emblem() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M12 2 21 8v8l-9 6-9-6V8z M12 6l4 6-4 6-4-6z');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', '#e5be67');
    path.setAttribute('stroke-width', '1.6');
    svg.append(path);
    return svg;
}

export function showUnlockPlaque({ id, title, body, actionLabel = null, onAction = null, durationMs = 2500 }) {
    if (typeof document === 'undefined' || !document.body) return false;
    const plaque = element('aside', 'alch-onboard-plaque');
    const copy = element('div', 'alch-onboard-copy');
    copy.append(element('strong', 'alch-onboard-title', cleanText(title, 18)),
        element('span', 'alch-onboard-body', cleanText(body, 40)));
    plaque.append(emblem(), copy);
    addAction(plaque, actionLabel, onAction);
    if (!present(id, 'plaque', plaque)) return false;
    const timer = setTimeout(dismissActive, durationMs);
    active.cleanup = () => clearTimeout(timer);
    return true;
}

export function showBeacon({ id, targetSelector, note, maxChars = 18 }) {
    if (typeof document === 'undefined' || !document.body || !targetSelector) return false;
    const target = document.querySelector(targetSelector);
    const rect = target?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return false;
    const ring = element('div', 'alch-onboard-beacon');
    const paper = element('span', 'alch-onboard-note', cleanText(note, Math.min(18, maxChars)));
    if (!paper.textContent || !present(id, 'beacon', ring)) return false;
    const { layer } = active;
    layer.append(paper);

    // The fixed layer already starts below the safe inset. All offsets are local to it.
    const position = () => {
        if (active?.layer !== layer) return;
        const box = target.getBoundingClientRect();
        if (!target.isConnected || !box.width || !box.height) return dismissActive();
        const bounds = layer.getBoundingClientRect();
        const top = box.top - bounds.top;
        const left = box.left - bounds.left;
        const bottom = top + box.height;
        layer.style.visibility = bottom <= 0 || top >= bounds.height || left >= bounds.width
            || left + box.width <= 0 ? 'hidden' : 'visible';
        Object.assign(ring.style, {
            left: left + 'px', top: top + 'px', width: box.width + 'px', height: box.height + 'px',
        });
        let floor = bounds.height - 8;
        for (const hud of document.querySelectorAll('.awh-footer, #combat-bottom-dock, .rune-reforge-actions, #rune-anvil-entry-bar')) {
            const edge = hud.getBoundingClientRect();
            if (edge.height && edge.top > bounds.top + bounds.height / 2) floor = Math.min(floor, edge.top - bounds.top - 6);
        }
        const above = top - paper.offsetHeight - 10;
        const x = left + (box.width - paper.offsetWidth) / 2;
        paper.style.left = Math.max(6, Math.min(x, bounds.width - paper.offsetWidth - 6)) + 'px';
        paper.style.top = Math.max(6, Math.min(above >= 6 ? above : bottom + 10, floor - paper.offsetHeight)) + 'px';
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null;
    observer?.observe(target);
    observer?.observe(layer);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    active.cleanup = () => {
        observer?.disconnect();
        window.removeEventListener('resize', position);
        window.removeEventListener('scroll', position, true);
    };
    position();
    return true;
}

export function notifyRuneSlotted(source, { colIndex, affinityMatched } = {}) {
    if (source !== game || active?.round !== 3 || active.kind === 'plaque'
        || colIndex !== 0 || !affinityMatched) return false;
    dismissActive();
    return true;
}

export const onboardingDirector = Object.freeze({
    mount, unmount, dismissActive, showBeacon, showRibbon, showUnlockPlaque, notifyRuneSlotted,
});
export default onboardingDirector;
