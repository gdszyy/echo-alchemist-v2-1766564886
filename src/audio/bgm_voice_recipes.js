// role: range, nominal gain, velocity exponent, ADSR, detune, glide, excitation, body resonances
function recipe(range, gain, gamma, adsr, cents, glide, noise, body, scenes) {
    return { range, gain, gamma, adsr, cents, glide, noise, body, scenes };
}
export const VOICE_RECIPES = {
    bass: recipe(
        [28, 48],
        0.58,
        1.25,
        [0.008, 0.1, 0.62, 0.1],
        0,
        0.018,
        [160, 0.012, 0.015],
        [[175, 1.1, 1.4]],
        [
            [1.5, 650, 0, 1.1],
            [0.5, 1050, 0, 1.3],
            [-3, 850, 0, 1.15],
            [1, 1350, 0, 1.42],
        ]
    ),
    cello: recipe(
        [36, 60],
        0.36,
        1.35,
        [0.034, 0.16, 0.72, 0.18],
        5.5,
        0.047,
        [1650, 0.035, 0.055],
        [
            [285, 2.2, 3],
            [520, 2.8, 1.6],
        ],
        [
            [-3, 2100, 0.15, 1.13],
            [1.5, 3700, 0.16, 1.26],
            [-1, 3300, 0.21, 1.22],
            [1, 4200, 0.11, 1.35],
        ]
    ),
    strings: recipe(
        [48, 84],
        0.29,
        1.2,
        [0.12, 0.32, 0.76, 0.44],
        7,
        0.095,
        [3200, 0.085, 0.032],
        [
            [420, 1.6, 1.6],
            [2100, 1.2, 1.2],
        ],
        [
            [-2, 3000, 0.24, 1.08],
            [-1, 4500, 0.19, 1.15],
            [2.5, 6200, 0.27, 1.17],
            [0, 5100, 0.15, 1.23],
        ]
    ),
    pluck: recipe(
        [48, 88],
        0.28,
        1.55,
        [0.003, 0.095, 0.16, 0.12],
        6,
        0.02,
        [3400, 0.012, 0.12],
        [
            [880, 1.8, 2.5],
            [1650, 2.4, 1.1],
        ],
        [
            [1, 4000, 0.14, 1.1],
            [0, 6200, 0.12, 1.18],
            [-2, 6600, 0.16, 1.15],
            [-1.5, 7200, 0.08, 1.26],
        ]
    ),
    bell: recipe(
        [60, 96],
        0.22,
        1.65,
        [0.008, 0.55, 0.08, 0.65],
        5.5,
        0.004,
        [5500, 0.006, 0.045],
        [
            [2300, 3.2, 1.2],
            [4600, 2.4, 0.75],
        ],
        [
            [0, 5800, 0.25, 1.04],
            [-3, 7900, 0.18, 1.06],
            [0.5, 9200, 0.31, 1.08],
            [-2, 9800, 0.14, 1.12],
        ]
    ),
    brass: recipe(
        [40, 72],
        0.34,
        1.5,
        [0.035, 0.17, 0.72, 0.19],
        6.5,
        0.04,
        [1250, 0.04, 0.04],
        [
            [760, 1.8, 3],
            [1650, 2.2, 2],
        ],
        [
            [-Infinity, 0, 0, 1],
            [-7, 3200, 0.13, 1.24],
            [2, 5100, 0.21, 1.36],
            [0.5, 5400, 0.12, 1.55],
        ]
    ),
    choir: recipe(
        [48, 79],
        0.3,
        1.1,
        [0.14, 0.3, 0.78, 0.55],
        7.5,
        0.145,
        [2800, 0.1, 0.03],
        [
            [420, 1.9, 5.5],
            [960, 2, 4.2],
            [2450, 2, 4],
        ],
        [
            [-2, 2700, 0.28, 1.06],
            [-3, 3500, 0.21, 1.09],
            [2.5, 4300, 0.32, 1.11],
            [0, 3900, 0.18, 1.16],
        ]
    ),
    perc: recipe(
        [0, 127],
        0.65,
        1.75,
        [0.003, 0.085, 0.06, 0.07],
        2,
        0.075,
        [2800, 0.009, 0.07],
        [
            [185, 1.4, 2.4],
            [3300, 1.8, 2],
        ],
        [
            [-8, 5200, 0.04, 1.06],
            [0.5, 9600, 0.07, 1.14],
            [-1, 8400, 0.09, 1.12],
            [1.5, 10800, 0.05, 1.2],
        ]
    ),
};

const layers = [
    [20, 1.65, 0.55, 0.82, 0.45],
    [55, 1.28, 0.76, 0.92, 0.68],
    [85, 1, 1, 1, 1],
    [110, 0.78, 1.17, 1.05, 1.18],
    [124, 0.62, 1.32, 1.08, 1.32],
];

export function resolveVoiceRecipe(role, profile, velocity = 85, rate = 48000, note = {}) {
    const r = VOICE_RECIPES[role];
    if (!r) throw new RangeError('Unknown instrument: ' + role);
    const index = ['sanctuary', 'combat', 'boss_calm', 'boss_rage'].indexOf(profile.scene);
    const [db, cutoff, send, drive] = r.scenes[Math.max(0, index)];
    const v = Math.max(1, Math.min(127, velocity));
    const right = layers.find((row) => row[0] >= v) ?? layers.at(-1);
    const left = layers.findLast((row) => row[0] <= v) ?? layers[0];
    const fraction = (v - left[0]) / (right[0] - left[0] || 1);
    const at = (i) => left[i] + (right[i] - left[i]) * fraction;
    const bow = note.bow;
    const theme = note.theme ? profile.theme : null;
    const body = theme ? [[theme.formant, 3, 6], ...r.body.slice(1)] : r.body;
    const articulation = note.articulation;
    const muted = articulation === 'muted';
    const transient = articulation === 'grace' || articulation === 'ghost';
    const adsr = bow ? [bow.attack, bow.decay, bow.sustain, bow.release] :
        transient ? [0.003, 0.022, 0.12, 0.036] : muted ? [0.006, 0.05, 0.2, 0.07] : r.adsr;
    return {
        ...r,
        body, adsr,
        drive: theme?.drive ?? drive,
        send,
        gain: r.gain * 10 ** (db / 20) * (v / 127) ** r.gamma,
        attack: bow?.attack ?? adsr[0] * at(1),
        cutoff: Math.min(rate * 0.42, theme?.cutoff ?? Infinity, cutoff * at(2) * (muted ? 0.65 : 1)),
        detune: (role === 'strings' ? profile.detune : r.cents) * at(3),
        excitation: at(4) * (bow?.noise ?? 1),
    };
}
