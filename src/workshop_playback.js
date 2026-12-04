/** Real-time playback changes step scheduling, never the simulation timestep. */
export const WORKSHOP_PLAYBACK_RATE = 0.7;
export function workshopPlaybackSteps(clock, now, { identity, rate = WORKSHOP_PLAYBACK_RATE, paused = false, skip = false } = {}) {
    if (clock.identity !== identity || !Number.isFinite(clock.at)) {
        clock.identity = identity;
        clock.at = now;
        clock.credit = 0;
        return 0;
    }
    const elapsed = Math.max(0, now - clock.at);
    clock.at = now;
    if (paused || elapsed > 250) return 0;
    if (skip) return 24;
    clock.credit += Math.min(100, elapsed) * 60 / 1000 * rate;
    const steps = Math.min(18, Math.floor(clock.credit + 1e-8));
    clock.credit -= steps;
    return steps;
}
