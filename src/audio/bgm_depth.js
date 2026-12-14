const distances = {
    front: { send: 0.18, dry: 1, highpass: 360, cutoff: 12000, delay: 0, width: 0.18 },
    mid: { send: 0.22, dry: 0.95, highpass: 280, cutoff: 9000, delay: 0.005, width: 0.31 },
    rear: { send: 0.26, dry: 0.86, highpass: 320, cutoff: 6800, delay: 0.011, width: 0.46 },
};

export class BgmDepthRouter {
    constructor(ctx, { mix, own = node => mix.own(node), quality }) {
        this.mix = mix;
        this.quality = quality;
        this.sends = {};
        for (const [name, settings] of Object.entries(distances)) {
            const hp = own(ctx.createBiquadFilter());
            hp.type = 'highpass';
            hp.frequency.value = settings.highpass;
            if (settings.delay) {
                const delay = own(ctx.createDelay(0.04));
                delay.delayTime.value = settings.delay;
                hp.connect(delay);
                delay.connect(mix.space);
            } else hp.connect(mix.space);
            for (const group of name === 'rear' ? ['rearFixed', 'rearMotion'] : [name]) {
                const send = own(ctx.createGain());
                send.gain.value = settings.send;
                send.connect(hp);
                this.sends[group] = send;
            }
        }
        this.echo = own(ctx.createGain());
        this.echo.gain.value = 0.15;
        this.echo.connect(mix.delaySend);
        this.viola = own(ctx.createBiquadFilter());
        this.viola.type = 'highpass';
        this.viola.frequency.value = 210;
        this.viola.connect(mix.motion);
    }

    routeFor(note) {
        if (this.disposed) return null;
        const { role, textureId, fixed, depth } = note;
        const name = fixed ? 'rear' : depth ?? (role === 'brass' ? 'front' : 'mid');
        const group = name === 'rear' ? (fixed ? 'rearFixed' : 'rearMotion') : name;
        const out = fixed ? this.mix.fixed : textureId === 'violaInner' ? this.viola :
            role === 'cello' ? this.mix.celloBodyBus : this.mix.motion;
        return { ...distances[name], out, input: this.sends[group],
            echo: role === 'pluck' || role === 'bell' ? this.echo : null };
    }

    setProfile(profile, when) {
        if (this.disposed) return;
        this.profile = profile.id;
        this.setVeil(this.veil, when);
    }
    setVeil(enabled, when) {
        if (this.disposed) return;
        this.veil = !!enabled;
        for (const [name, send] of Object.entries(this.sends)) {
            const amount = (distances[name] ?? distances.rear).send;
            const scale = name === 'rearFixed' ? 0.76 : 0.0001;
            send.gain.setTargetAtTime(enabled ? amount * scale : amount, when, 0.035);
        }
        this.echo.gain.setTargetAtTime(enabled ? 0 : 0.15, when, 0.035);
    }
    getDiagnostics() {
        if (this.disposed) return { profile: this.profile, veil: this.veil, sends: {} };
        return { profile: this.profile, veil: this.veil,
            sends: Object.fromEntries(Object.entries(this.sends).map(([k,v]) => [k,v.gain.value])) };
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        // BgmMix owns and disconnects the shared graph exactly once.
        this.sends = {};
        this.echo = this.viola = this.mix = null;
    }
}
