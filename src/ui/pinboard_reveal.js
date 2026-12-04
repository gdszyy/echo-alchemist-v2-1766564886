import { CONFIG } from '../config.js';
import { EVENT_TYPES, eventBus } from '../event_bus.js';
import { isCircularPeg, orderPegsZigzag } from '../pinboard_geometry.js';
export { isCircularPeg, orderPegsZigzag };
const INITIAL_TYPES = ['bounce', 'damage', 'pierce'], SEEN_KEY = 'echo-alchemist.pinboard-reveal.initial.v1', SEEN_LIMIT = 12;
const PANEL_SELECTOR = '#phase-gathering #workshop-hud .workshop-main';
const controllers = new WeakMap();
const visualViews = new WeakMap();
let styleLink = null;
const INITIAL_COPY = {
    bounce: { name: '弹性钉', text: '弹珠撞中后，这发弹药多反弹一次。' },
    damage: { name: '增幅钉', text: '弹珠撞中后，这发弹药的基础伤害增加。' },
    pierce: { name: '穿透钉', text: '弹珠撞中后，这发弹药多一次穿透。' },
};
const finitePoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y);
// Successful transactions return stable module coordinates, not live references.
function resolveBoardPeg(item, board) {
    if (board.includes(item)) return item;
    if (board.includes(item?.peg)) return item.peg;
    if (!item || item.pos) return null;
    const indexed = Number.isInteger(item.moduleSlotIdx) && Number.isInteger(item.modulePegIdx);
    const candidates = board.filter(peg => indexed
        ? peg.moduleSlotIdx === item.moduleSlotIdx && peg.modulePegIdx === item.modulePegIdx
        : finitePoint(item) && Math.abs(peg.pos?.x - item.x) < 0.01 && Math.abs(peg.pos?.y - item.y) < 0.01);
    if (candidates.length !== 1) return null;
    const peg = candidates[0];
    if (item.type && item.type !== peg.type) return null;
    if (item.level != null && item.level !== peg.level) return null;
    if (finitePoint(item) && (Math.abs(peg.pos.x - item.x) > 0.01 || Math.abs(peg.pos.y - item.y) > 0.01)) return null;
    return peg;
}
export function validateInitialReveal(input, fallbackPegs) {
    const id = typeof input?.id === 'string' ? input.id.trim() : '';
    const pegs = Array.isArray(input?.pegs) ? input.pegs : fallbackPegs;
    const specialPegs = Array.isArray(input?.specialPegs)
        ? input.specialPegs.map(item => resolveBoardPeg(item, pegs || [])) : [];
    if (!id) return { ok: false, reason: '初盘 ID 无效' };
    if (!Array.isArray(pegs) || specialPegs.length < 3) return { ok: false, reason: '初盘至少需要三枚属性钉' };
    if (specialPegs.length !== new Set(specialPegs).size
        || specialPegs.some(peg => !isCircularPeg(peg))) return { ok: false, reason: '属性钉必须是三枚以上不同的真实圆钉' };
    const pegsSet = new Set(pegs);
    if (specialPegs.some(peg => !pegsSet.has(peg))) return { ok: false, reason: '属性钉不属于本次盘面' };
    const byType = new Set(specialPegs.map(peg => peg.type));
    if (specialPegs.some(peg => !INITIAL_TYPES.includes(peg.type))
        || INITIAL_TYPES.some(type => !byType.has(type))) return { ok: false, reason: '属性钉必须包含弹性、增幅、穿透各至少一枚' };
    const order = orderPegsZigzag(pegs, CONFIG.physics?.pegRadius || 4);
    const specialSet = new Set(specialPegs);
    const stopTypes = new Set();
    const stops = order.map((peg, index) => ({ peg, index })).filter(item => {
        if (!specialSet.has(item.peg) || stopTypes.has(item.peg.type)) return false;
        stopTypes.add(item.peg.type);
        return true;
    });
    return { ok: true, id, pegs, specialPegs, order, stops };
}
export function resolveAffectedPegs(affected, pegs) {
    const board = Array.isArray(pegs) ? pegs : [];
    const boardSet = new Set(board);
    if (affected === 0) return { ok: true, pegs: [] };
    if (typeof affected !== 'object' || affected == null) return { ok: false, reason: '成功事件未交付受影响钉引用' };
    if (typeof affected === 'number') return { ok: false, reason: '成功事件未交付受影响钉引用' };
    const candidates = affected instanceof Set ? [...affected] : (Array.isArray(affected) ? affected : (affected ? [affected] : []));
    const resolved = [];
    for (const item of candidates) {
        const peg = resolveBoardPeg(item, board);
        if (!peg || !boardSet.has(peg)) return { ok: false, reason: '受影响钉引用不属于本次盘面' };
        if (!resolved.includes(peg)) resolved.push(peg);
    }
    return { ok: true, pegs: resolved };
}
export function pegsReachedByWave(affected, center, radiusProgress) {
    const distance = Math.max(0, Number(radiusProgress) || 0);
    if (!finitePoint(center)) return [];
    return (Array.isArray(affected) ? affected : []).filter(peg => isCircularPeg(peg) && Math.hypot(peg.pos.x - center.x, peg.pos.y - center.y) <= distance + 1e-6);
}
export const scanTrailCount = quality => quality === 'high' ? 3 : (quality === 'medium' ? 1 : 0);
export function empowermentSummary(element, count, details = {}) {
    if (count === 0) return '这次没有白钉改变，已消耗 1 枚符文。';
    const name = CONFIG.ui?.attributeDisplay?.[element]?.name || element || '同属性';
    const guarantee = Number.isInteger(details.guaranteedCount) ? `保底 ${details.guaranteedCount} 颗；` : '';
    const extra = Number.isFinite(details.extraProbability)
        ? `其余白钉 ${Math.round(details.extraProbability * 100)}% 额外；` : '';
    return `${guarantee}${extra}本次共 ${count} 枚白钉变为${name}钉。`;
}
function whiteView(peg) {
    if (!isCircularPeg(peg)) return peg;
    let view = visualViews.get(peg);
    if (!view) {
        view = Object.create(peg);
        Object.defineProperties(view, { type: { value: 'normal', writable: true }, level: { value: 1, writable: true }, lit: { value: false, writable: true } });
        visualViews.set(peg, view);
    }
    return view;
}
function readSeen(doc) {
    try {
        const storage = doc?.defaultView?.sessionStorage || globalThis.sessionStorage;
        const parsed = JSON.parse(storage?.getItem(SEEN_KEY) || '[]');
        return new Set(Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string').slice(-SEEN_LIMIT) : []);
    } catch { return new Set(); }
}
function writeSeen(doc, seen) {
    try {
        const storage = doc?.defaultView?.sessionStorage || globalThis.sessionStorage;
        storage?.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-SEEN_LIMIT)));
    } catch { /* Session storage is optional; memory de-duplication remains authoritative. */ }
}
function ensureStyles(doc) {
    if (!doc?.head || doc.getElementById?.('pinboard-reveal-styles')) return;
    const link = doc.createElement('link');
    Object.assign(link, { id: 'pinboard-reveal-styles', rel: 'stylesheet', href: new URL('../styles/pinboard_reveal.css', import.meta.url).href });
    doc.head.appendChild(link);
    styleLink = link;
}
class PinboardRevealController {
    // @perf-impact: one scan point plus a quality-gated 3/1/0 dot tail, or one stroked ring;
    // no shadowBlur, gradients, particle allocation, or CONFIG additions.
    constructor(game, options = {}) {
        this.game = game;
        this.options = options;
        this.doc = options.document || globalThis.document || null;
        this.canvas = options.canvas || game.canvas || null;
        this._now = options.now || (() => globalThis.performance?.now?.() ?? Date.now());
        this._raf = options.requestAnimationFrame || globalThis.requestAnimationFrame?.bind(globalThis);
        this._cancelRaf = options.cancelAnimationFrame || globalThis.cancelAnimationFrame?.bind(globalThis);
        const media = options.matchMedia || this.doc?.defaultView?.matchMedia || globalThis.matchMedia;
        this._motionQuery = media?.('(prefers-reduced-motion: reduce)') || null;
        Object.assign(this, {
            _seenInitial: readSeen(this.doc), _seenIds: new Set(), _eventPayloads: new WeakSet(),
            _reduced: false, _kind: null, _id: null, _phase: 'idle', _section: null,
            _panelHost: null, _observer: null, _rafId: null, _lastTick: null, _restoreFocus: null,
        });
        ensureStyles(this.doc);
        this._bindEvents();
    }
    get active() { return Boolean(this._kind); }
    get kind() { return this._kind; }
    _bindEvents() {
        this._eventOffs = [
            eventBus.on('pinboard:infused', payload => this._onInfused(payload)),
            eventBus.on('workshop:launched', () => this.cancel('launched')),
            eventBus.on(EVENT_TYPES.PHASE_CHANGED, payload => {
                if (payload?.to && payload.to !== 'gathering') this.cancel('phase');
            }),
            eventBus.on('module-editor:opened', () => this.cancel('editor')),
            eventBus.on('pinboard:editor-open', () => this.cancel('editor')),
        ];
        if (this.doc?.addEventListener) {
            this._visibilityHandler = () => { this._lastTick = null; };
            this.doc.addEventListener('visibilitychange', this._visibilityHandler);
        }
        this._resizeHandler = () => { if (this.active) this._render(); };
        this.doc?.defaultView?.addEventListener?.('resize', this._resizeHandler);
        if (this._motionQuery?.addEventListener) {
            this._motionHandler = () => { if (this._motionQuery.matches) this._reduceMotion(); };
            this._motionQuery.addEventListener('change', this._motionHandler);
        }
    }
    _prefersReduced() { return this._motionQuery?.matches === true; }
    _quality() { return ['high', 'medium', 'low'].includes(this.game.perfQualityLevel) ? this.game.perfQualityLevel : 'high'; }
    _isStatic() { return this._reduced || this._prefersReduced() || this._quality() === 'low'; }
    _canStart() {
        if (this.active) return { ok: false, reason: '已有钉盘说明正在播放' };
        if (this.game.phase && this.game.phase !== 'gathering') return { ok: false, reason: '只允许在研磨阶段播放' };
        if (this.game._moduleEditorActive) return { ok: false, reason: '钉板编辑器已打开' };
        const statuses = [this.game.workshopStatus, this.game.workshopState?.status].filter(Boolean);
        if (statuses.some(status => status !== 'ready')) return { ok: false, reason: '工坊尚未回到投珠前空闲状态' };
        if (this.game.workshop_trialActive?.()) return { ok: false, reason: '试射正在进行' };
        const balls = Array.isArray(this.game.dropBalls) ? this.game.dropBalls : [];
        if (balls.some(ball => ball && ball.active !== false && ball.destroyed !== true)) return { ok: false, reason: '已有弹珠正在运动' };
        return { ok: true };
    }
    showInitial({ id, pegs, specialPegs, bounceChance, restored = false } = {}) {
        const checked = validateInitialReveal({ id, pegs, specialPegs }, this.game.pegs);
        if (!checked.ok) return checked;
        const allowed = this._canStart();
        if (!allowed.ok) return allowed;
        if (restored || this._seenInitial.has(checked.id)) {
            this._rememberInitial(checked.id);
            return { ok: true, skipped: true, restored: Boolean(restored) };
        }
        this._rememberInitial(checked.id);
        this._begin('initial', checked.id);
        this._initial = { ...checked, bounceChance, travel: 0, cursor: 0, distanceAt: [] };
        this._affectedSet = new Set(checked.specialPegs);
        let total = 0;
        checked.order.forEach((peg, index) => {
            if (index > 0) total += Math.hypot(peg.pos.x - checked.order[index - 1].pos.x, peg.pos.y - checked.order[index - 1].pos.y);
            this._initial.distanceAt[index] = total;
        });
        this._initial.totalDistance = total;
        this._initial.nextSite = 0;
        this._revealed = new Set();
        this._phase = 'white';
        this._whiteUntil = this._now() + 160;
        this._render();
        if (!this._raf) this._enterStaticInitial();
        else this._scheduleTick();
        return { ok: true, stops: checked.stops, totalSpecialPegs: checked.specialPegs.length };
    }
    showEmpowerment({ id, center, radius, element, affected, affectedPegs, guaranteedCount, extraProbability, pegs } = {}) {
        const affectedResult = resolveAffectedPegs(affectedPegs ?? affected, pegs || this.game.pegs);
        if (!affectedResult.ok) return affectedResult;
        if (typeof affected === 'number' && affected !== affectedResult.pegs.length) return { ok: false, reason: '赋能计数与实际钉清单不一致' };
        if (guaranteedCount != null && (!Number.isInteger(guaranteedCount)
            || guaranteedCount < 0 || guaranteedCount > affectedResult.pegs.length)) {
            return { ok: false, reason: '赋能保底数与真实钉清单不一致' };
        }
        if (extraProbability != null && (!Number.isFinite(extraProbability)
            || extraProbability < 0 || extraProbability > 1)) {
            return { ok: false, reason: '赋能额外概率无效' };
        }
        if (!finitePoint(center) || !(Number(radius) > 0) || !element) return { ok: false, reason: '赋能结果字段不完整' };
        if (id && this._seenIds.has(id)) return { ok: true, skipped: true };
        const allowed = this._canStart();
        if (!allowed.ok) return allowed;
        if (id) this._seenIds.add(id);
        this._begin('empowerment', id || 'pinboard:infused');
        this._empowerment = {
            center: { x: center.x, y: center.y }, radius: Number(radius), element,
            affected: affectedResult.pegs, guaranteedCount, extraProbability,
        };
        this._affectedSet = new Set(affectedResult.pegs);
        this._revealed = new Set();
        this._phase = 'wave';
        this._waveStarted = this._now();
        this._render();
        if (this._isStatic() || !affectedResult.pegs.length) this._completeWave();
        else this._scheduleTick();
        return { ok: true, affected: affectedResult.pegs.length };
    }
    visualPeg(peg) {
        if (!this.active || !isCircularPeg(peg)) return peg;
        if (this._kind === 'initial') return this._revealed?.has(peg) ? peg : whiteView(peg);
        return this._affectedSet?.has(peg) && !this._revealed?.has(peg) ? whiteView(peg) : peg;
    }
    continue() {
        if (this._phase === 'result') return this._finish('continue');
        if (this._kind !== 'initial' || this._phase !== 'stop') return false;
        const next = this._initial.stops[++this._initial.cursor];
        if (next) {
            if (this._isStatic()) this._showInitialStop();
            else { this._phase = 'travel'; this._render(); this._scheduleTick(); }
            return true;
        }
        this._initial.cursor = Infinity;
        if (!this._raf || this._isStatic()) {
            this._initial.specialPegs.forEach(peg => this._revealed.add(peg));
            return this._finish('complete');
        }
        this._revealInitialThrough(this._initial.travel);
        if (this._initial.travel >= this._initial.totalDistance - 1e-6) return this._finish('complete');
        this._phase = 'tail';
        this._render();
        this._scheduleTick();
        return true;
    }
    skip() {
        if (!this.active) return false;
        if (this._kind === 'empowerment') { this._completeWave(); return true; }
        this._initial?.specialPegs.forEach(peg => this._revealed.add(peg));
        this._finish('skip');
        return true;
    }
    cancel(reason = 'cancel') {
        if (!this.active) return false;
        return this._finish(reason);
    }
    _rememberInitial(id) {
        if (this._seenInitial.has(id)) return false;
        this._seenInitial.add(id);
        writeSeen(this.doc, this._seenInitial);
        return true;
    }
    _begin(kind, id) {
        Object.assign(this, { _kind: kind, _id: id || null, _restoreFocus: this.doc?.activeElement || null });
        this._observeHost();
        eventBus.emit('pinboard:reveal-state', { active: true, kind, id: this._id });
    }
    _enterStaticInitial() {
        this._cancelTick(); this._initial.cursor = 0;
        return this._initial.stops.length ? this._showInitialStop() : this._finish('complete');
    }
    _showInitialStop() {
        this._cancelTick();
        const stop = this._initial.stops[this._initial.cursor];
        if (!stop) return this.continue();
        this._phase = 'stop';
        this._stopStarted = this._now();
        this._initial.travel = this._initial.distanceAt[stop.index] || 0;
        this._revealInitialThrough(this._initial.travel);
        this._render(true);
    }
    _revealInitialThrough(distance) {
        const scan = this._initial;
        while (scan.nextSite < scan.order.length && scan.distanceAt[scan.nextSite] <= distance + 1e-6) {
            const peg = scan.order[scan.nextSite++];
            if (this._affectedSet.has(peg)) this._revealed.add(peg);
        }
    }
    _scheduleTick() {
        if (this._rafId != null || !this._raf || !this.active) return;
        this._rafId = this._raf(stamp => this._tick(stamp));
    }
    _cancelTick() {
        if (this._rafId != null && this._cancelRaf) this._cancelRaf(this._rafId);
        this._rafId = null; this._lastTick = null;
    }
    _tick(stamp) {
        this._rafId = null;
        if (!this.active) return;
        const now = Number.isFinite(stamp) ? stamp : this._now();
        if (this.doc?.hidden) { this._lastTick = null; this._scheduleTick(); return; }
        if (this._isStatic()) {
            if (this._kind === 'initial' && this._phase === 'white' && now < this._whiteUntil) this._scheduleTick();
            else this._reduceMotion();
            return;
        }
        const elapsed = this._lastTick == null ? 0 : Math.min(64, Math.max(0, now - this._lastTick));
        this._lastTick = now;
        if (this._kind === 'initial') this._advanceInitial(elapsed, now);
        else if (this._kind === 'empowerment') this._advanceWave(now);
        if (this.active && this._phase !== 'stop' && this._phase !== 'result') this._scheduleTick();
    }
    _advanceInitial(elapsed, now) {
        if (this._phase === 'white') {
            if (now < this._whiteUntil) return;
            this._phase = 'travel';
            if (this._initial.stops[0]?.index === 0) return this._showInitialStop();
        }
        if (this._phase !== 'travel' && this._phase !== 'tail') return;
        const speed = this._initial.totalDistance / 2000;
        this._initial.travel = Math.min(this._initial.totalDistance, this._initial.travel + speed * elapsed);
        if (this._phase === 'travel') {
            const next = this._initial.stops[this._initial.cursor];
            if (next && (this._initial.distanceAt[next.index] || 0) <= this._initial.travel + 1e-6) {
                return this._showInitialStop();
            }
        }
        this._revealInitialThrough(this._initial.travel);
        if (this._initial.travel >= this._initial.totalDistance - 1e-6) this._finish('complete');
    }
    _advanceWave(now) {
        const elapsed = Math.max(0, now - this._waveStarted);
        const progress = Math.min(1, elapsed / 450);
        const reached = pegsReachedByWave(this._empowerment.affected, this._empowerment.center, this._empowerment.radius * progress);
        reached.forEach(peg => this._revealed.add(peg));
        this._waveRadius = this._empowerment.radius * progress;
        if (progress >= 1) this._completeWave();
    }
    _completeWave() {
        if (!this._empowerment) return;
        this._cancelTick();
        this._empowerment.affected.forEach(peg => this._revealed.add(peg));
        this._phase = 'result';
        this._render(true);
    }
    _finish(reason) {
        const { _kind: kind, _id: id } = this;
        this._cancelTick();
        this._cleanupDom();
        Object.assign(this, {
            _kind: null, _id: null, _phase: 'idle', _initial: null,
            _empowerment: null, _affectedSet: null, _revealed: null,
        });
        eventBus.emit('pinboard:reveal-state', { active: false, kind, id, reason });
        return true;
    }
    _text() {
        if (this._kind === 'empowerment') {
            const name = CONFIG.ui?.attributeDisplay?.[this._empowerment.element]?.name || this._empowerment.element;
            if (this._phase === 'result') return {
                title: `${name}赋能已结算`,
                text: empowermentSummary(this._empowerment.element, this._empowerment.affected.length, this._empowerment),
            };
            return { title: `${name}赋能`, text: '观察细波经过的钉；只有真实受影响的白钉会改变。' };
        }
        if (this._phase === 'stop') {
            const copy = INITIAL_COPY[this._initial.stops[this._initial.cursor]?.peg.type];
            return copy ? { title: copy.name, text: copy.text } : { title: '属性钉', text: '碰中后会改变这发弹药。' };
        }
        if (this._phase === 'tail') {
            return { title: '继续扫光', text: '看看剩下的白钉还能扫出哪些属性。' };
        }
        return {
            title: '初始钉盘',
            text: Number.isFinite(this._initial?.bounceChance)
                ? `保底三种属性钉。光扫过其余白钉时，每颗有 ${Math.round(100 * this._initial.bounceChance)}% 的机会变成弹性钉。`
                : '跟着光点看，每种属性钉首次出现时会停下来。',
        };
    }
    _render(focusContinue = false) {
        if (!this.active || !this.doc) return;
        const host = this._resolvePanelHost();
        if (!host) return;
        if (this._panelHost && this._panelHost !== host) this._panelHost.classList.remove('pinboard-reveal-active');
        (this._panelHost = host).classList.add('pinboard-reveal-active');
        const section = this._ensureSection();
        if (section.parentNode !== host) host.appendChild(section);
        const { title, text } = this._text();
        Object.assign(section.dataset, { kind: this._kind, phase: this._phase });
        section.querySelector('[data-reveal-title]').textContent = title;
        section.querySelector('[data-reveal-text]').textContent = text;
        const canContinue = this._phase === 'stop' || this._phase === 'result';
        const continueButton = section.querySelector('[data-action="continue"]');
        continueButton.hidden = false;
        continueButton.disabled = !canContinue;
        section.querySelector('[data-action="skip"]').hidden = false;
        section.querySelector('[data-action="skip"]').textContent = this._kind === 'empowerment' ? '跳过细波' : '跳过扫光';
        const motion = section.querySelector('[data-action="motion"]');
        motion.disabled = this._reduced || this._prefersReduced();
        motion.textContent = motion.disabled ? '已减少动态' : '减少动态';
        this._positionCard();
        if (focusContinue && canContinue) continueButton.focus?.({ preventScroll: true });
    }
    _positionCard() {
        const stage = this.doc?.getElementById?.('phase-gathering');
        const hud = this.doc?.getElementById?.('workshop-hud');
        if (!stage || !hud || !this.canvas?.getBoundingClientRect) return;
        const target = this._phase === 'stop'
            ? this._initial?.stops[this._initial.cursor]?.peg.pos : this._empowerment?.center;
        if (!target) { this._floating?.remove(); this._floating = null; return; }
        const canvas = this.canvas.getBoundingClientRect(), bounds = hud.getBoundingClientRect();
        const x = canvas.left + target.x / this.game.width * canvas.width;
        const y = canvas.top + target.y / this.game.height * canvas.height;
        const margin = 12;
        if (x < bounds.left - margin || x > bounds.right + margin || y < bounds.top - margin || y > bounds.bottom + margin) {
            this._floating?.remove(); this._floating = null; return;
        }
        const floating = this._floating || this.doc.createElement('div');
        floating.className = 'pinboard-reveal-floating';
        const stageBox = stage.getBoundingClientRect();
        floating.style.top = `${Math.max(8, canvas.top - stageBox.top + 8)}px`;
        if (!floating.isConnected) stage.appendChild(floating);
        floating.appendChild(this._section);
        this._floating = floating;
    }
    _resolvePanelHost() {
        if (!this.doc) return null;
        const configured = this.options.panelHost;
        const target = typeof configured === 'function' ? configured(this.game) : configured;
        if (target && typeof target === 'string') return this.doc.querySelector(target);
        if (target?.nodeType) return target;
        return this.doc.querySelector(this.options.panelSelector || PANEL_SELECTOR);
    }
    _ensureSection() {
        if (this._section) return this._section;
        this.doc.querySelectorAll?.('[data-pinboard-reveal]').forEach(section => section.remove());
        const section = this.doc.createElement('section');
        Object.assign(section, { className: 'pinboard-reveal', innerHTML: '<div class="pinboard-reveal-copy"><span class="pinboard-reveal-kicker">钉盘读图</span><strong data-reveal-title></strong><p data-reveal-text></p></div><div class="pinboard-reveal-actions"><button type="button" class="pinboard-reveal-primary" data-action="continue">继续</button><button type="button" data-action="motion">减少动态</button><button type="button" data-action="skip">跳过扫光</button></div>' });
        section.dataset.pinboardReveal = '';
        section.setAttribute('aria-label', '钉盘教学');
        section.setAttribute('aria-live', 'polite');
        section.addEventListener('click', event => {
            const action = event.target.closest?.('[data-action]')?.dataset.action;
            if (action === 'continue') this.continue();
            else if (action === 'skip') this.skip();
            else if (action === 'motion') this._reduceMotion();
        });
        this._section = section;
        this._observeHost();
        return section;
    }
    _reduceMotion() {
        if (!this.active) return;
        this._reduced = true;
        if (this._kind === 'initial') {
            if (this._phase === 'white' || this._phase === 'travel') this._showInitialStop();
            else if (this._phase === 'tail') this._finish('reduced');
        } else if (this._kind === 'empowerment' && this._phase === 'wave') this._completeWave();
        this._render();
    }
    _observeHost() {
        if (this._observer || !this.doc?.body || !globalThis.MutationObserver) return;
        this._observer = new MutationObserver(() => {
            if (!this.active) return;
            if (this.doc.getElementById?.('module-editor-layer')) return this.cancel('editor');
            if (!this._section || !this._section.isConnected) this._render(this._phase === 'stop' || this._phase === 'result');
        });
        this._observer.observe(this.doc.body, { childList: true, subtree: true });
    }
    _cleanupDom() {
        this._observer?.disconnect();
        this._section?.remove();
        this._floating?.remove(); this._floating = null;
        Object.assign(this, { _observer: null, _section: null });
        this._panelHost?.classList.remove('pinboard-reveal-active');
        this._panelHost = null;
        if (this._restoreFocus?.isConnected) this._restoreFocus.focus?.({ preventScroll: true });
        this._restoreFocus = null;
    }
    draw(ctx = this.canvas?.getContext?.('2d')) {
        if (!ctx || !this.active) return false;
        if (this._isStatic()) {
            if (this._kind !== 'initial' || this._phase !== 'stop') return false;
            const peg = this._initial.stops[this._initial.cursor].peg;
            ctx.save(); ctx.shadowBlur = 0;
            ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(peg.pos.x, peg.pos.y, 9, 0, Math.PI * 2); ctx.stroke();
            this._drawGlyph(ctx, peg); ctx.restore();
            return true;
        }
        if (this._kind === 'initial' && this._phase !== 'white') return this._drawScan(ctx);
        if (this._kind === 'empowerment' && this._phase === 'wave') return this._drawWave(ctx);
        return false;
    }
    _drawScan(ctx) {
        let point;
        const distance = this._initial.travel;
        if (this._phase === 'white') point = this._initial.order[0];
        else if (this._phase === 'stop') point = this._initial.stops[this._initial.cursor]?.peg;
        else point = this._pointAtDistance(distance);
        if (!point) return false;
        const trail = this._phase === 'stop' ? 0 : scanTrailCount(this._quality());
        ctx.save();
        ctx.shadowBlur = 0;
        for (let index = trail; index > 0; index--) {
            const behind = this._pointAtDistance(Math.max(0, distance - index * 15));
            if (!behind) continue;
            ctx.globalAlpha = 0.12 + (trail - index + 1) * 0.16;
            ctx.fillStyle = '#f8fafc';
            ctx.beginPath(); ctx.arc(behind.pos.x, behind.pos.y, 1.8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(point.pos.x, point.pos.y, 3.2, 0, Math.PI * 2); ctx.fill();
        if (this._phase === 'stop') this._drawGlyph(ctx, point);
        ctx.restore();
        return true;
    }
    _pointAtDistance(distance) {
        if (!this._initial?.order?.length) return null;
        let index = 0;
        while (index + 1 < this._initial.order.length && this._initial.distanceAt[index + 1] <= distance) index++;
        if (index + 1 >= this._initial.order.length) return this._initial.order.at(-1);
        const from = this._initial.order[index];
        const to = this._initial.order[index + 1];
        const span = this._initial.distanceAt[index + 1] - this._initial.distanceAt[index];
        const t = span > 0 ? (distance - this._initial.distanceAt[index]) / span : 0;
        return { pos: { x: from.pos.x + (to.pos.x - from.pos.x) * t, y: from.pos.y + (to.pos.y - from.pos.y) * t } };
    }
    _drawGlyph(ctx, peg) {
        const { x, y } = peg.pos;
        // One local 180ms unfold; low/reduced motion retains the final static glyph.
        const progress = this._isStatic() ? 1 : Math.min(1, Math.max(0, (this._now() - this._stopStarted) / 180));
        ctx.save();
        if (progress < 1) {
            const scale = 0.4 + 0.6 * progress;
            ctx.translate(x, y); ctx.scale(scale, scale); ctx.translate(-x, -y);
        }
        Object.assign(ctx, { strokeStyle: '#0f172a', lineWidth: 1.5 }); ctx.beginPath();
        if (peg.type === 'bounce') {
            ctx.moveTo(x - 6, y + 3); ctx.lineTo(x - 6, y - 4); ctx.lineTo(x + 4, y - 4);
            ctx.lineTo(x + 4, y + 2); ctx.lineTo(x + 1, y - 1); ctx.moveTo(x + 4, y + 2); ctx.lineTo(x + 7, y - 1);
        } else if (peg.type === 'damage') {
            ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7);
        } else {
            ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y); ctx.moveTo(x + 4, y - 3); ctx.lineTo(x + 8, y); ctx.lineTo(x + 4, y + 3);
            ctx.moveTo(x - 2, y - 7); ctx.lineTo(x - 2, y + 7);
        }
        ctx.stroke();
        ctx.restore();
    }
    _drawWave(ctx) {
        if ((CONFIG.performance?.[this._quality()]?.shockwaveLimit || 0) <= 0) return false;
        const progress = Math.max(0, Math.min(1, (this._now() - this._waveStarted) / 450));
        const radius = this._empowerment.radius * progress;
        const color = CONFIG.ui?.attributeDisplay?.[this._empowerment.element]?.color || '#ffffff';
        ctx.save();
        Object.assign(ctx, { shadowBlur: 0, globalAlpha: 0.82, strokeStyle: color, lineWidth: this._quality() === 'high' ? 2 : 1.5 });
        ctx.beginPath();
        ctx.arc(this._empowerment.center.x, this._empowerment.center.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return true;
    }
    _onInfused(payload) {
        if (!payload || typeof payload !== 'object' || this._eventPayloads.has(payload)) return;
        this._eventPayloads.add(payload);
        const enqueue = this.options.queueMicrotask || globalThis.queueMicrotask;
        enqueue(() => {
            if (controllers.get(this.game) !== this) return;
            this.showEmpowerment({ ...payload, pegs: payload.pegs || this.game.pegs });
        });
    }
    destroy() {
        if (this.active) this.cancel('destroy');
        this._eventOffs?.forEach(off => off?.()); this._eventOffs = [];
        if (this._visibilityHandler) this.doc?.removeEventListener?.('visibilitychange', this._visibilityHandler);
        this.doc?.defaultView?.removeEventListener?.('resize', this._resizeHandler);
        if (this._motionHandler) this._motionQuery?.removeEventListener?.('change', this._motionHandler);
        if (styleLink?.remove) styleLink.remove();
        if (this.game.pinboardReveal === this) this.game.pinboardReveal = null;
        controllers.delete(this.game);
    }
}
export function attachPinboardReveal(game, options = {}) {
    if (!game || typeof game !== 'object') throw new TypeError('attachPinboardReveal requires a game object');
    const existing = controllers.get(game);
    if (existing) return existing;
    const controller = new PinboardRevealController(game, options);
    controllers.set(game, controller);
    game.pinboardReveal = controller;
    return controller;
}
