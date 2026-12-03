/** The published build uses the synthesizer. Audition ignored local WAVs and
 * a locally installed clip loader by opening the game with ?localAudio=1. */
export function localAudioEnabled(search = globalThis.location?.search || '') {
    return new URLSearchParams(search).get('localAudio') === '1';
}
