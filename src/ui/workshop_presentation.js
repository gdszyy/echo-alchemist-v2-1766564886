import { CONFIG } from '../config.js';
import { workshopMarbleDisplay } from '../workshop_flow.js';
import { getAttrMeta } from './bullet_card.js';

const CAPTURE_STEPS = 42;
const NUMBERS = ['①', '②', '③'];

function attributeCounts(items = []) {
    const counts = {};
    for (const item of items) {
        const key = typeof item === 'string' ? item : item?.type;
        if (key) counts[key] = (counts[key] || 0) + (typeof item === 'string' ? 1 : Number(item.level) || 1);
    }
    return counts;
}

export function workshopSettlementStage(state) {
    const count = state?.recipes?.length || 0;
    // [v9] 成品默认一屏全部展开，不再强制逐枚点 4 个按钮阻塞首枪
    if (state?.presentation?.reveal == null) return count;
    return Math.max(0, Math.min(count, Math.floor(state.presentation.reveal)));
}

export const workshop_presentation_system = {
    workshop_startPresentationThrow() {
        const state = this.workshopState;
        if (!state?.active || state.status !== 'ready' || this.pinboardReveal?.active || !this.marbleQueue?.length) return false;
        // Tutorial playback uses the same deterministic scheduler without claiming ordinary opportunities.
        this.pegs?.forEach(peg => peg.resetCooldown());
        state.status = 'launched';
        state.contacts = [];
        state.trajectory = [];
        state.physics = { seed: Math.floor(Math.random() * 0x100000000), width: this.width, height: this.height, mode: 'manual' };
        this._workshopPlayback = null;
        this._workshopPlaybackPaused = false;
        this._workshopPhysicsFrame = 0;
        this._workshopClock = {};
        if (!this.sys_saveRunState()) {
            state.status = 'ready';
            delete state.physics;
            return false;
        }
        return this.workshop_resumeRegrindThrow();
    },

    workshop_preparePresentation() {
        const state = this.workshopState;
        if (!state?.active) return;
        this.workshop_preloadTrial?.();
        if (!document.getElementById('workshop-presentation-style')) {
            const link = document.createElement('link');
            link.id = 'workshop-presentation-style';
            link.rel = 'stylesheet';
            link.href = new URL('../styles/workshop_presentation.css', import.meta.url).href;
            document.head.append(link);
        }
        if (state.status !== 'ready' && state.status !== 'launched') return;
        for (const zone of this.bottomRewardZones || []) {
            if (zone.workshopDevice) continue;
            const oldY = zone.y;
            const nextY = Math.min(oldY, Math.max(150, this.height * 0.56));
            const dy = nextY - oldY;
            zone.y = nextY;
            zone.workshopDevice = true;
            for (const peg of this.pegs || []) {
                if (peg.layoutRole !== 'bottom_reward_gate' || peg.rewardLaneType !== zone.type
                    || !peg.segment || Math.abs(peg.segment.y1 - oldY) > 1
                    || (Math.abs(peg.pos.x - zone.x) > 1 && Math.abs(peg.pos.x - zone.x - zone.w) > 1)) continue;
                peg.segment.y1 += dy;
                peg.segment.y2 += dy;
                peg.pos.y += dy;
            }
        }
    },

    workshop_captureReward(ball, type) {
        if (!this._workshopUsesGuides || this.workshopState?.status !== 'launched' || ball._workshopCapture?.remaining > 0) return;
        const zone = (this.bottomRewardZones || []).find(entry => entry.type === type
            && ball.pos.x >= entry.x && ball.pos.x <= entry.x + entry.w
            && ball.pos.y >= entry.y && ball.pos.y <= entry.y + entry.h);
        if (!zone) return;
        ball._workshopCapturedZones ??= new Set();
        if (ball._workshopCapturedZones.has(zone.id)) return;
        ball._workshopCapturedZones.add(zone.id);
        ball._workshopDeviceTypes ??= new Set();
        ball._workshopDeviceTypes.add(type);
        const capture = { remaining: CAPTURE_STEPS, type, zoneId: zone.id, x: zone.x + zone.w / 2,
            y: zone.y + zone.h / 2, vx: ball.vel.x, vy: ball.vel.y };
        ball._workshopCapture = capture;
        const update = ball.update;
        ball.update = function (...args) {
            if (capture.remaining > 0) {
                this.pos.x = capture.x;
                this.pos.y = capture.y;
                capture.remaining--;
                return;
            }
            this.update = update;
            this.vel.x = capture.vx;
            this.vel.y = Math.max(2, capture.vy);
            return update.apply(this, args);
        };
        this.workshop_noteContact?.(ball.session?.marbleIndex, type, 'device');
    },

    workshop_beginPresentationStep() {
        if (this._workshopPresentationIdentity !== this.workshopState?.physics) {
            this._workshopPresentationIdentity = this.workshopState?.physics;
            this._workshopLiveGains = new WeakMap();
            this._workshopInitialGains = new WeakMap();
            this._workshopGainFeedback = null;
        }
        for (const session of this.gatheringSessions || []) {
            if (!this._workshopLiveGains.has(session)) {
                this._workshopLiveGains.set(session, { counts: attributeCounts(session.collected), multicast: session.multicast });
                this._workshopInitialGains.set(session, { counts: attributeCounts(session.collected), multicast: session.multicast });
            }
        }
    },

    workshop_finalizePresentation(sessions) {
        if (!this.workshopState?.active) return;
        const gains = sessions.map(session => {
            const initial = this._workshopInitialGains?.get(session);
            if (!initial) return null;
            const counts = attributeCounts(session.collected);
            const attributes = Object.fromEntries(Object.entries(counts)
                .map(([type, amount]) => [type, Math.max(0, amount - (initial.counts[type] || 0))])
                .filter(([, amount]) => amount > 0));
            return { attributes, multicast: Math.max(0, session.multicast - initial.multicast) };
        });
        this.workshopState.presentation = { ...this.workshopState.presentation, gains };
    },

    workshop_liveEssenceSummary() {
        const totals = new Map();
        for (const session of this.gatheringSessions || []) {
            for (const [key, amount] of Object.entries(attributeCounts(session.collected))) {
                if (key === 'white' || key === 'normal' || amount <= 0) continue;
                totals.set(key, (totals.get(key) || 0) + amount);
            }
        }
        return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([key, amount]) => {
            const { short, color } = getAttrMeta(key);
            return { key, short, color, amount };
        });
    },

    workshop_updatePresentation() {
        const state = this.workshopState;
        if (!this._workshopUsesGuides || state?.status !== 'launched') return;
        this._workshopLiveGains ??= new WeakMap();
        let changed = false;
        for (const session of this.gatheringSessions || []) {
            const counts = attributeCounts(session.collected);
            const last = this._workshopLiveGains.get(session) || { counts: {}, multicast: 0 };
            const gains = Object.keys(counts).filter(key => counts[key] > (last.counts[key] || 0));
            changed ||= gains.length > 0 || Object.keys(last.counts).some(key => counts[key] !== last.counts[key]);
            if (gains.length || session.multicast > last.multicast) {
                const gained = gains.map(key => `${workshopMarbleDisplay(key).attributeName}+${counts[key] - (last.counts[key] || 0)}`);
                if (session.multicast > last.multicast) gained.push(`连射+${session.multicast - last.multicast}`);
                this._workshopGainFeedback = { text: `${NUMBERS[session.marbleIndex] || ''} 获得 ${gained.join(' · ')}`,
                    step: this._workshopPhysicsFrame, index: session.marbleIndex };
            }
            this._workshopLiveGains.set(session, { counts, multicast: session.multicast });
        }
        const indicator = document.querySelector('[data-workshop-contact]');
        const xp = document.querySelector('[data-workshop-live-xp]');
        if (xp && (changed || !xp.hasChildNodes())) {
            const chips = this.workshop_liveEssenceSummary().map(({ short, color, amount }) => {
                const chip = document.createElement('b');
                chip.style.setProperty('--xp-color', color);
                chip.textContent = `${short}+${amount}`;
                return chip;
            });
            xp.replaceChildren(chips.length ? '经验' : '经验 0', ...chips);
        }
        if (indicator && this._workshopGainFeedback) {
            indicator.textContent = this.workshop_contactFeedback();
        }
    },

    workshop_contactFeedback() {
        const gain = this._workshopGainFeedback;
        const last = this.workshopState?.contacts?.at(-1);
        if (gain && this._workshopPhysicsFrame - gain.step < 56) {
            const same = last?.index === gain.index && Math.abs(last.step - gain.step) <= 36;
            return gain.text + (same && last.combo > 1 ? ` · ${last.combo} 连击` : '');
        }
        if (!last) return '0.7× · 弹珠下落中';
        const name = last.guide === 'volley' ? '穿过连射槽'
            : last.type === 'normal' ? '碰到普通钉' : `碰到${workshopMarbleDisplay(last.type).attributeName}钉`;
        return `${NUMBERS[last.index] || ''} ${name}${last.combo > 1 ? ` · ${last.combo} 连击` : ''}`;
    },

    // @perf-impact: At most existing reward devices plus three fixed-path capture rings; no particles, blur or gradients. Low uses CONFIG.performance.pegGlowHalo=false to omit rotating ticks.
    workshop_drawPresentation(ctx) {
        const state = this.workshopState;
        if (!ctx || !this._workshopUsesGuides || !['ready', 'launched'].includes(state?.status)) return;
        const detail = CONFIG.performance[this.perfQualityLevel || 'high']?.pegGlowHalo !== false;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const zone of this.bottomRewardZones || []) {
            if (!zone.workshopDevice) continue;
            const x = zone.x + zone.w / 2, y = zone.y + zone.h / 2;
            const radius = Math.max(19, zone.w / 2 + 5);
            const captured = (this.dropBalls || []).find(ball => ball._workshopCapture?.remaining > 0
                && ball._workshopCapture.zoneId === zone.id);
            const charge = captured ? 1 - captured._workshopCapture.remaining / CAPTURE_STEPS : 0;
            ctx.fillStyle = '#152422';
            ctx.globalAlpha = 0.38;
            ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = 1;
            ctx.strokeStyle = zone.color || '#ffe8a1'; ctx.lineWidth = 2;
            ctx.stroke();
            ctx.beginPath(); ctx.arc(x, y, radius + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge); ctx.stroke();
            const ticks = detail ? 8 : 4;
            for (let n = 0; n < ticks; n++) {
                const angle = n * Math.PI * 2 / ticks + (captured ? charge * 0.7 : 0);
                ctx.beginPath(); ctx.moveTo(x + Math.cos(angle) * (radius - 4), y + Math.sin(angle) * (radius - 4));
                ctx.lineTo(x + Math.cos(angle) * (radius + 2), y + Math.sin(angle) * (radius + 2)); ctx.stroke();
            }
            ctx.fillStyle = '#f5edd6'; ctx.font = 'bold 12px sans-serif';
            // Mechanical claws and foot remain legible with glow disabled.
            for (const sign of [-1, 1]) {
                ctx.fillStyle = '#9f8251'; ctx.fillRect(x + sign * (radius + 2) - 3, y - 9, 6, 18);
                ctx.fillRect(x - radius - 6, y + radius + 5, radius * 2 + 12, 4);
            }
            ctx.fillStyle = '#715a3d';
            ctx.fillRect(zone.x - 4, zone.y, 8, zone.h);
            ctx.fillRect(zone.x + zone.w - 4, zone.y, 8, zone.h);
            ctx.strokeStyle = zone.color || '#ffe8a1';
            if (zone.type === 'laser') {
                ctx.strokeRect(x - 7, y - 12, 4, 24); ctx.strokeRect(x + 3, y - 12, 4, 24);
            } else if (zone.type === 'overcharge') {
                ctx.strokeRect(x - 10, y - 10, 20, 20); ctx.fillRect(x - 3, y - 15, 6, 4);
            } else {
                for (const sign of [-1, 1]) { ctx.strokeRect(x + sign * 9 - 3, y - 7, 6, 14); }
            }
            ctx.font = 'bold 15px sans-serif';
            const label = captured ? '充能' : zone.label;
            const labelWidth = ctx.measureText(label).width + 12;
            ctx.fillStyle = '#102422'; ctx.fillRect(x - labelWidth / 2, y - radius - 28, labelWidth, 22);
            ctx.fillStyle = '#fff2c9';
            ctx.fillText(label, x, y - radius - 17);
            if (captured) captured.draw(ctx, this.boardTilt.current);
        }
        // The marker is backed by the already-granted device material and follows this actual ball until it settles.
        for (const ball of this.dropBalls || []) {
            if (!ball.active || !ball._workshopDeviceTypes?.size) continue;
            const x = ball.pos.x, y = ball.pos.y, r = Math.max(6, ball.radius || 6);
            ctx.lineWidth = 2;
            if (ball._workshopDeviceTypes.has('explosive')) {
                ctx.strokeStyle = '#efb76f';
                for (let sector = 0; sector < 4; sector++) {
                    ctx.beginPath();
                    ctx.arc(x, y, r + 2, sector * Math.PI / 2 + 0.12, sector * Math.PI / 2 + 1.35);
                    ctx.stroke();
                }
            }
            if (ball._workshopDeviceTypes.has('laser')) {
                ctx.strokeStyle = '#d6ffff';
                ctx.beginPath(); ctx.moveTo(x, y - r + 1); ctx.lineTo(x, y + r - 1); ctx.stroke();
                ctx.fillStyle = '#70e6fa'; ctx.fillRect(x - 3, y - 1, 6, 2);
            }
            if (ball._workshopDeviceTypes.has('overcharge')) {
                ctx.fillStyle = '#fff3ac';
                ctx.fillRect(x - 2, y - r - 3, 4, 3); ctx.fillRect(x - 2, y + r, 4, 3);
            }
        }
        const feedback = this._workshopGainFeedback;
        if (feedback && this._workshopPhysicsFrame - feedback.step < 56) {
            const ball = (this.dropBalls || []).find(entry => entry.session?.marbleIndex === feedback.index);
            if (ball && !(ball._workshopCapture?.remaining > 0)) {
                ctx.font = 'bold 12px sans-serif';
                const x = Math.max(85, Math.min(this.width - 85, ball.pos.x));
                const y = Math.max(103, Math.min(this.height - 100, ball.pos.y - 28));
                const text = feedback.text.slice(0, 23);
                const width = Math.min(this.width - 16, ctx.measureText(text).width + 14);
                ctx.fillStyle = '#102a27'; ctx.fillRect(x - width / 2, y - 11, width, 22);
                ctx.fillStyle = '#fff2c9'; ctx.fillText(text, x, y);
            }
        }
        ctx.restore();
    },

    workshop_advanceSettlement() {
        const state = this.workshopState;
        if (state?.status !== 'settled') return false;
        state.presentation = { ...state.presentation, reveal: Math.min(state.recipes.length, workshopSettlementStage(state) + 1) };
        this.workshop_renderHud();
        this.sys_saveRunState?.();
        return true;
    },
};
