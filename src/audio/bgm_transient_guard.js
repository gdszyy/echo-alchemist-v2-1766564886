const states = [
    { db: 0, band: 0, attack: 0.11, hold: 0, release: 0.11 },
    { db: -1.5, band: -1.5, attack: 0.01, hold: 0.045, release: 0.11 },
    { db: -3, band: -2.5, attack: 0.006, hold: 0.075, release: 0.16 },
    { db: -4.5, band: -3.5, attack: 0.004, hold: 0.1, release: 0.22 },
    { db: -4, band: -3, attack: 0.005, hold: 0.18, release: 0.24 },
];

export class BgmTransientGuard {
    constructor({ ctx, mix }) {
        this.ctx = ctx;
        this.mix = mix;
        this.events = [];
        this.level = 0;
        this.until = 0;
        this.criticalUntil = -1;
    }
    observe({ id, type, priority = 0, when = this.ctx.currentTime } = {}) {
        if (this.disposed) return this.state;
        if (priority >= 100 || type === 'bossWarning') this.criticalUntil = when + 0.18;
        else if (id == null || !this.events.some((e) => e.id === id && when - e.when <= 0.18)) {
            this.events.push({ id, when });
            if (this.events.length > 64) this.events.shift();
        }
        return this.update(when);
    }
    update(now = this.ctx.currentTime) {
        while (this.events.length && now - this.events[0].when > 0.180001) this.events.shift();
        const recent = this.events.filter((e) => now - e.when <= 0.120001).length;
        const density = this.events.length >= 12 ? 3 : recent >= 7 ? 2 : recent >= 4 ? 1 : 0;
        if (density >= this.level || now >= this.until) {
            this.level = density;
            this.until = now + 0.24;
        }
        const target = this.criticalUntil > now && this.level < 3 ? 4 : this.level;
        if (this.current !== target) {
            const previous = this.state;
            this.current = target;
            const next = this.state;
            this.mix.setDuck('guard', {
                gain: 10 ** (next.db / 20),
                band: next.band,
                when: now,
                tau: next.db < previous.db ? next.attack / 3 : previous.release / 3,
            });
        }
        return this.state;
    }
    get state() {
        return states[this.current ?? 0];
    }
    reset() {
        this.events.length = 0;
        this.level = this.current = 0;
        this.until = this.criticalUntil = -1;
        this.mix.releaseDuck('guard', this.ctx.currentTime);
    }
    dispose() {
        this.reset();
        this.disposed = true;
    }
}
